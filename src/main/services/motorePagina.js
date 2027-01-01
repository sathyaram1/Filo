// Il motore con cui Filo agisce dentro una pagina (#575, #1656): legge il testo visibile coi riferimenti agli elementi,
// clicca, scrive in un campo, scorre, aspetta, anche in una scheda dietro. Quanto costa un clic non lo decide qui: lo
// dicono le regole fisse di src/shared/agirePagina.js, ricopiate nel mondo isolato. Prove: tests/agire-nelle-pagine.spec.mjs.

'use strict';

const fs = require('node:fs');
const path = require('node:path');
const PageRead = require('./pageRead');

// Un mondo isolato di Filo, lo stesso della posta: la pagina non vede i riferimenti né può ridefinire le funzioni del motore.
const { MONDO } = require('./paginaGuidata');
// Una lettura sta in un esito: oltre, il seguito si chiede con `da`, e il taglio si dice.
const PEZZO = 12000;
const SCADENZA_MS = 20000;
const ATTESA_MAX_MS = 20000;
const ATTESA_NAVIGAZIONE_MS = 15000;

// Le regole fisse, quelle comuni sui campi (è una ricerca? è l'utente di un accesso? è l'editor intero?) e a chi va un
// invio, ricopiate come testo.
let sorgenteRegole = null;
function regole() {
  if (sorgenteRegole == null) {
    sorgenteRegole = ['agirePagina.js', 'ricercaCampo.js', 'campoAccesso.js', 'campoCredenziali.js', 'campoTesto.js', 'destinatari.js']
      .map((f) => fs.readFileSync(path.join(__dirname, '..', '..', 'shared', f), 'utf8')).join('\n;');
  }
  return sorgenteRegole;
}
// Il riconoscimento della carta che la regola dei campi segreti vuole accanto, come in campiNeiRiquadri.js.
function aiuti() {
  const G = globalThis.SN_GUARDIANO_STATICO;
  return `var luhn = ${G.luhn}; var cartaValida = ${G.cartaValida};`;
}
let etichette = null;
const etichetteSegrete = () => (etichette == null ? (etichette = globalThis.SN_CAMPI_SEGRETI.etichette()) : etichette);

// Gira dentro la pagina, nel mondo isolato: tutto quello che usa sta qui dentro (si ricopia come testo). Cosa si vede lo
// dice la regola della lettura (`regoleVisibilita`, visibilePagina.js), quali campi sono segreti quella comune (campiSegreti.js).
function motoreNellaPagina(cmd, regoleVisibilita, creaSegreti, cartaValida, etichetteSegrete) {
  const R = globalThis.SN_AGIRE_PAGINA;
  const RIC = globalThis.SN_RICERCA_CAMPO;
  const ACC = globalThis.SN_CAMPO_ACCESSO;
  const S = globalThis.__filoMotore || (globalThis.__filoMotore = { rif: [null], di: new WeakMap() });
  if (!Array.isArray(S.scritti)) S.scritti = [];
  if (!S.segreti) { try { S.segreti = creaSegreti(window, cartaValida, { etichette: etichetteSegrete }); } catch (_) { S.segreti = null; } }
  const V = regoleVisibilita();
  const corto = (s, n) => { const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
  const stile = (el) => { try { return V.stile(el); } catch (_) { return null; } };
  const nascosto = (el) => {
    const cs = stile(el);
    return !!cs && V.spento(cs);
  };
  const tag = (el) => String(el.tagName || '').toLowerCase();
  const tipoDi = (el) => String(el.getAttribute('type') || '').toLowerCase();
  const RUOLI = /^(button|link|tab|menuitem|menuitemcheckbox|menuitemradio|checkbox|radio|switch|option|combobox|textbox|searchbox|slider)$/;
  const interattivo = (el) => {
    const t = tag(el);
    if (t === 'a') return el.hasAttribute('href');
    if (t === 'button' || t === 'select' || t === 'textarea' || t === 'summary' || t === 'video' || t === 'audio') return true;
    if (t === 'input') return tipoDi(el) !== 'hidden';
    if (RUOLI.test(String(el.getAttribute('role') || ''))) return true;
    if (globalThis.SN_CAMPO_TESTO.radiceModificabile(el) === el) return true;
    return el.hasAttribute('onclick');
  };
  const campo = (el) => {
    const t = tag(el);
    return t === 'textarea' || t === 'select' || (t === 'input' && !/^(submit|button|reset|image|checkbox|radio|file|hidden|range|color)$/.test(tipoDi(el)))
      || /^(textbox|searchbox|combobox)$/.test(String(el.getAttribute('role') || '')) || !!el.isContentEditable;
  };
  const etichettaDi = (el) => {
    const a = el.getAttribute('aria-label');
    if (a && a.trim()) return a;
    const lb = el.getAttribute('aria-labelledby');
    if (lb) {
      const t = lb.split(/\s+/).map((id) => { const x = el.ownerDocument.getElementById(id); return x ? x.textContent : ''; }).join(' ');
      if (t.trim()) return t;
    }
    // Una tendina dentro la sua etichetta non è parte del nome: «Persone», non «Persone Scegli124».
    if (el.labels && el.labels.length) return Array.from(el.labels).map((l) => (S.segreti ? S.segreti.testoSenzaCampi(l) : l.textContent)).join(' ');
    const t = tag(el);
    if (t === 'input' && /^(submit|button|reset)$/.test(tipoDi(el))) return el.value || '';
    if (!campo(el)) {
      const testo = el.innerText || el.textContent || '';
      if (testo.trim()) return testo;
      const img = el.querySelector && el.querySelector('img[alt]');
      if (img && img.alt) return img.alt;
      // Un pulsante dentro un componente prende la scritta da fuori, con uno slot: senza, «Acquista» non si legge.
      const infilato = Array.from((el.querySelectorAll && el.querySelectorAll('slot')) || [])
        .flatMap((s) => s.assignedNodes({ flatten: true })).map((n) => n.textContent || '').join(' ');
      if (infilato.trim()) return infilato;
    }
    return el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('name') || el.getAttribute('alt') || '';
  };
  const segretoDiSuo = (c) => { try { return !!(S.segreti && S.segreti.segretoDiSuo(c)); } catch (_) { return false; } };
  // Due campi che da soli non dicono di essere riservati: la scadenza, se accanto c'è la carta, e la risposta di sicurezza.
  const RISPOSTA_SEGRETA = /\b(risposta|domanda|answer|question|respuesta|pregunta|reponse)\b.{0,12}\b(sicurezza|segret[ao]|security|secret|seguridad|secreta|securite)\b|\b(security|secret)\b.{0,6}\b(answer|question)\b/;
  // Com'è chiamata la scadenza di una carta lo sa chi propone le carte salvate (campoCredenziali.js): qui si aggiungono il
  // mese e l'anno detti da soli.
  const scadenza = (c, label) => /^carta\.(scadenza|mese|anno)$/.test(globalThis.SN_CAMPO_CREDENZIALI.tipoDi({ ...ACC.trattiDi(c), label, disabled: false, readOnly: false },location.hostname).tipo);
  const MESE_O_ANNO = /^(mese|anno|month|year|mm|aa|yy|aaaa|yyyy|monat|jahr|mes|ano|mois|annee)\W*$/;
  const segreto = (c) => {
    if (segretoDiSuo(c)) return true;
    if (!campo(c)) return false;
    let vicina = '';
    try { vicina = S.segreti ? S.segreti.etichettaVicina(c) : ''; } catch (_) {}
    const detta = etichettaDi(c) || vicina;
    const nomi = R.norma([detta, vicina, ...['name', 'id', 'placeholder'].map((a) => c.getAttribute(a) || '')].join(' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' '));
    if (tag(c) !== 'select' && RISPOSTA_SEGRETA.test(nomi)) return true;
    if (!scadenza(c, detta) && !MESE_O_ANNO.test(R.norma(detta))) return false;
    return Array.from((moduloDi(c) || document).querySelectorAll('input')).slice(0, 300)
      .some((x) => x !== c && !/^(password|hidden)$/.test(tipoDi(x)) && segretoDiSuo(x));
  };
  const riempitoDaFilo = (c) => { try { return !!(S.segreti && S.segreti.riempitoDaFilo(c)); } catch (_) { return false; } };
  const datiCampo = (c) => {
    const acc = ACC.trattiDi(c);
    return {
      tipo: tag(c) === 'input' ? (tipoDi(c) || 'text') : tag(c),
      auto: String(c.getAttribute('autocomplete') || ''),
      nome: `${c.getAttribute('name') || ''} ${c.id || ''} ${c.getAttribute('placeholder') || ''} ${c.getAttribute('aria-label') || ''}`.trim(),
      visibile: !nascosto(c),
      segreto: segreto(c),
      ricerca: (() => { try { return RIC.eRicerca(RIC.trattiDi(c)); } catch (_) { return false; } })(),
      accesso: acc ? ACC.tipoDiAccesso(acc, location.hostname) : '',
    };
  };
  const moduloDi = (el) => (el.form || (el.closest && el.closest('form')) || null);
  const campiDi = (form) => Array.from(form.querySelectorAll('input, select, textarea')).slice(0, 100).map(datiCampo);
  const datiModulo = (form) => (form ? {
    metodo: String(form.getAttribute('method') || 'get').toLowerCase(),
    azione: String(form.action || ''),
    ruolo: String(form.getAttribute('role') || ''),
    campi: campiDi(form),
    senzaInvio: !form.querySelector('button:not([type]), button[type="submit" i], input[type="submit" i], input[type="image" i]'),
    pulsanti: Array.from(form.querySelectorAll('button, input[type="submit" i], input[type="button" i]')).slice(0, 10)
      .map((b) => corto(b.value || b.innerText || b.textContent || '', 40)),
  } : null);
  // Quello che Filo ha scritto in tutta la pagina e tiene ancora un valore, tranne `el` stesso e le ricerche: dati che
  // un clic qualunque può mandare al sito.
  const scrittiInSospeso = (el) => {
    S.scritti = S.scritti.filter((r) => { const c = r.deref(); return c && c.isConnected; });
    return S.scritti.map((r) => r.deref())
      .filter((c) => c !== el && String((c.isContentEditable ? c.innerText : (/^(checkbox|radio)$/.test(tipoDi(c)) ? (c.checked ? 'x' : '') : c.value)) || '').trim())
      .filter((c) => { const f = moduloDi(c); return !(f && R.moduloDiRicerca(datiModulo(f))); })
      .map(datiCampo)
      .filter((d) => !d.ricerca);
  };
  // Partito col sì, esce dal sospeso solo quello che il clic ha potuto mandare: il modulo inviato, o tutto con un clic che
  // non invia un modulo (un link, un pulsante fuori). Il sì a una scelta non dice se è partito altro: non toglie niente.
  const partiti = (el, tr) => {
    if (tr.campo) return;
    if (!tr.inviaModulo) { S.scritti = []; return; }
    const f = moduloDi(el);
    S.scritti = S.scritti.filter((r) => { const c = r.deref(); return c && moduloDi(c) !== f; });
  };
  const PREZZO_OVUNQUE = new RegExp(R.PREZZO_TESTO.source, 'gi');
  const prezzoIn = (s) => { const m = R.PREZZO_TESTO.exec(String(s || '')); return m ? m[0].trim().slice(0, 40) : ''; };
  // Un'espressione sua: `match` azzera `lastIndex`, e prezziIn scorre PREZZO_OVUNQUE mentre conta.
  const PREZZI_DA_CONTARE = new RegExp(R.PREZZO_TESTO.source, 'gi');
  const quantiPrezzi = (s) => (String(s || '').match(PREZZI_DA_CONTARE) || []).length;
  // Un prezzo che non è quello da pagare: barrato, o nella testata, nel menu, nel piede della pagina.
  const FUORI = 's, del, strike, header, nav, footer, [role="banner"], [role="navigation"], [role="contentinfo"]';
  const barrato = (x) => {
    for (let y = x, i = 0; y && y.nodeType === 1 && i < 6; y = y.parentElement, i++) {
      const cs = stile(y);
      if (cs && /line-through/.test(cs.textDecorationLine || cs.textDecoration || '')) return true;
    }
    return false;
  };
  // Il prezzo di una voce da scegliere («Express 9,90 €» accanto alla sua opzione) è il costo di quella scelta, non
  // l'importo da pagare: senza, un modulo di pagamento col riepilogo accanto dava allo scontrino la spedizione.
  const diUnaScelta = (x) => {
    const s = x.closest && x.closest('label, option, [role="radio"], [role="option"], [role="menuitemradio"]');
    if (!s) return false;
    if (tag(s) !== 'label') return true;
    const c = s.control || s.querySelector('input');
    return !!c && /^(radio|checkbox)$/.test(tipoDi(c));
  };
  // Ogni prezzo scritto in `radice`, con la sua riga: le parole prima di lui nello stesso testo o, se lì non ce ne sono,
  // l'antenato più grande che contiene solo lui («<td>Totale</td><td>55,80 €</td>»). Il genere lo dà la regola fissa.
  const prezziIn = (radice, el) => {
    const out = [];
    const w = document.createTreeWalker(radice, NodeFilter.SHOW_TEXT);
    for (let nodo = w.nextNode(), i = 0; nodo && i < 20000 && out.length < 200; nodo = w.nextNode(), i++) {
      const t = nodo.nodeValue || '';
      if (!/\d/.test(t) || !prezzoIn(t)) continue;
      const padre = nodo.parentElement;
      if (!padre || el.contains(padre) || (padre.closest && padre.closest(FUORI)) || nascosto(padre) || barrato(padre)) continue;
      const prima = !!(padre.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
      const opzione = diUnaScelta(padre);
      PREZZO_OVUNQUE.lastIndex = 0;
      let inizio = 0;
      for (let m = PREZZO_OVUNQUE.exec(t); m; m = PREZZO_OVUNQUE.exec(t)) {
        const fine = m.index + m[0].length;
        let riga = t.slice(inizio, fine);
        inizio = fine;
        if (!/\p{L}{3}/u.test(riga.replace(/\b(eur|euro|usd|gbp|chf|jpy|yen)\b/gi, ''))) {
          for (let a = padre, k = 0; a && a !== radice.parentElement && k < 6; a = a.parentElement, k++) {
            const tx = String(a.textContent || '');
            if (quantiPrezzi(tx) !== 1 || tx.length > 200) break;
            riga = tx;
          }
        }
        out.push({ prezzo: m[0].trim().slice(0, 40), genere: opzione ? 'escluso' : R.generePrezzo(riga), prima });
      }
    }
    return out;
  };
  // Il più vicino al pulsante del genere voluto: prima di lui, se no il primo dopo.
  const vicino = (lista, genere) => {
    const g = lista.filter((p) => p.genere === genere);
    const prima = g.filter((p) => p.prima);
    const x = prima.length ? prima[prima.length - 1] : g.find((p) => !p.prima);
    return x ? x.prezzo : '';
  };
  // In ordine di fiducia: il prezzo scritto sul pulsante, il totale vicino, il prezzo dichiarato dalla pagina, il prezzo
  // vicino; poi gli stessi in tutta la pagina. Subtotali, spedizioni, risparmi e barrati non entrano.
  const prezzi = (el) => {
    const out = [];
    const metti = (s) => { const p = prezzoIn(s); if (p && !out.includes(p)) out.push(p); };
    metti(etichettaDi(el));
    const contenitore = (el.closest && (el.closest('form') || el.closest('section, article, aside, [class*="summary" i], [class*="total" i]'))) || document.body;
    const qui = contenitore ? prezziIn(contenitore, el) : [];
    metti(vicino(qui, 'totale'));
    const meta = document.querySelector('meta[property="product:price:amount"], meta[property="og:price:amount"], [itemprop="price"]');
    if (meta) metti(`${meta.getAttribute('content') || meta.textContent || ''} ${(document.querySelector('meta[property="product:price:currency"], meta[property="og:price:currency"], [itemprop="priceCurrency"]') || { getAttribute: () => '' }).getAttribute('content') || ''}`);
    metti(vicino(qui, 'altro'));
    if (contenitore !== document.body && document.body) {
      const tutta = prezziIn(document.body, el);
      metti(vicino(tutta, 'totale'));
      metti(vicino(tutta, 'altro'));
    }
    return out.slice(0, 6);
  };
  // Dove sta un comando che cambia solo la vista: il lettore di un video, una paginazione, un calendario, un punto di questa
  // stessa pagina. Cosa se ne fa lo dice la regola fissa.
  const vistaDi = (el) => {
    const h = tag(el) === 'a' && !el.hasAttribute('onclick') ? String(el.hash || '').slice(1) : '';
    let nome = h;
    try { nome = decodeURIComponent(h); } catch (_) {}
    if (h && String(el.href).split('#')[0] === location.href.split('#')[0] && (document.getElementById(nome) || document.getElementById(h))) return 'ancora';
    const lettore = el.closest('[class*="player" i], [id*="player" i], [class*="video-js" i]');
    if (lettore && lettore !== document.body && lettore.querySelector('video, audio')) return 'lettore';
    if (el.closest('[role="grid"], [class*="calendar" i], [class*="datepicker" i], [class*="date-picker" i]')) return 'calendario';
    return el.closest('nav, [role="navigation"], [class*="pagin" i], [class*="pager" i]') ? 'paginazione' : '';
  };
  // Un avviso dei cookie è un riquadro corto che li nomina: solo lì «Accetta tutti» parla di loro.
  const avvisoCookie = (el) => {
    const x = el.closest('[id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [role="dialog"], [aria-modal="true"], dialog');
    const testo = x && x !== document.body ? String(x.innerText || '') : '';
    return testo.length < 2500 && /cookie/i.test(testo);
  };
  const tratti = (el) => {
    const form = moduloDi(el);
    const t = tag(el);
    const campiPagina = Array.from(document.querySelectorAll('input, select, textarea')).slice(0, 300).map(datiCampo);
    const metaValuta = document.querySelector('meta[property="product:price:currency"], meta[property="og:price:currency"]');
    const alCambio = (x) => !!x && ['onchange', 'oninput', 'onclick'].some((a) => x.hasAttribute(a));
    return {
      tag: t,
      tipo: tipoDi(el),
      ruolo: String(el.getAttribute('role') || ''),
      testo: corto(etichettaDi(el), 200),
      valore: t === 'input' && /^(submit|button)$/.test(tipoDi(el)) ? corto(el.value, 100) : '',
      href: t === 'a' ? String(el.href || '') : '',
      gestore: el.hasAttribute('onclick') || /^button$/i.test(String(el.getAttribute('role') || '')),
      scarica: el.hasAttribute('download'),
      espande: t === 'summary' || el.hasAttribute('aria-expanded'),
      apreMenu: !/^(false)?$/.test(String(el.getAttribute('aria-haspopup') || '')),
      vista: vistaDi(el),
      cookie: avvisoCookie(el),
      titolo: corto(document.title, 200),
      campo: campo(el) || (t === 'input' && /^(checkbox|radio)$/.test(tipoDi(el))) ? datiCampo(el) : null,
      modulo: datiModulo(form),
      scritti: scrittiInSospeso(el),
      alCambio: (campo(el) || /^(checkbox|radio)$/.test(tipoDi(el))) && (alCambio(el) || (form && ['onchange', 'oninput'].some((a) => form.hasAttribute(a)))),
      inviaModulo: !!form && ((t === 'button' && (tipoDi(el) === '' || tipoDi(el) === 'submit')) || (t === 'input' && /^(submit|image)$/.test(tipoDi(el)))),
      campiPagina,
      riquadri: Array.from(document.querySelectorAll('iframe')).map((f) => String(f.src || '')).filter(Boolean).slice(0, 40),
      url: location.href,
      destinatari: (() => { try { return globalThis.SN_DESTINATARI.nellaPagina(el); } catch (_) { return null; } })(),
      prezzi: prezzi(el),
      valutaPagina: metaValuta ? String(metaValuta.getAttribute('content') || '').toUpperCase().slice(0, 3) : '',
      articolo: corto((document.querySelector('meta[property="og:title"]') || {}).content
        || ((document.querySelector('h1') || {}).innerText) || document.title, 120),
    };
  };
  const rifDi = (el) => {
    let n = S.di.get(el);
    if (!n) { n = S.rif.length; S.rif.push(new WeakRef(el)); S.di.set(el, n); }
    return n;
  };
  const elemento = (n) => {
    const r = S.rif[Number(n)];
    const el = r && r.deref();
    return el && el.isConnected ? el : null;
  };
  const durata = (s) => {
    if (!Number.isFinite(s)) return '—';
    const m = Math.floor(s / 60);
    return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  };
  const media = () => Array.from(document.querySelectorAll('video, audio')).slice(0, 6).map((m) => ({
    rif: rifDi(m), tipo: tag(m), inRiproduzione: !m.paused && !m.ended && m.readyState > 2, inPausa: !!m.paused,
    tempo: durata(m.currentTime), durata: durata(m.duration),
  }));

  // Il testo visibile, con un [n] davanti a ogni cosa che si può cliccare o scrivere.
  const leggi = () => {
    const pezzi = [];
    let n = 0;
    let tagliata = false;
    const moduli = new Map();
    const BLOCCO =/^(address|article|aside|blockquote|dd|details|dialog|div|dl|dt|fieldset|figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|section|summary|table|tr|ul|br)$/;
    const SALTA = /^(script|style|noscript|template|svg|canvas|head|meta|link|picture|datalist|option)$/;
    const scrivi = (s) => { if (n > 400000) { tagliata = true; return; } pezzi.push(s); n += s.length; };
    const descrivi = (el) => {
      const t = tag(el);
      const r = rifDi(el);
      const et = corto(etichettaDi(el), 120);
      if (t === 'video' || t === 'audio') {
        return `[${r} ${t === 'video' ? 'video' : 'audio'}: ${!el.paused && !el.ended ? 'in riproduzione' : 'fermo'} ${durata(el.currentTime)} di ${durata(el.duration)}]`;
      }
      if (/^(input|select|textarea)$/.test(t) && riempitoDaFilo(el)) return `[${r} campo riservato «${et}»: l'ha riempito Filo coi dati dell'utente, il valore non si legge]`;
      if (t === 'select') {
        const voci = Array.from(el.options || []).slice(0, 30).map((o) => `${corto(o.text, 40)}${o.selected ? ' (scelta)' : ''}`).join(' | ');
        return `[${r} tendina${et ? ` «${et}»` : ''}: ${voci}]`;
      }
      if (t === 'input' && /^(checkbox|radio)$/.test(tipoDi(el))) {
        return `[${r} ${tipoDi(el) === 'radio' ? 'opzione' : 'casella'} «${et}»: ${el.checked ? 'scelta' : 'non scelta'}]`;
      }
      if (campo(el)) {
        const f = moduloDi(el);
        if (f && !moduli.has(f)) moduli.set(f, datiModulo(f));
        if (R.credenziale({ campo: datiCampo(el), modulo: f ? moduli.get(f) : null, url: location.href, titolo: document.title })) return `[${r} campo riservato «${et}»: Filo non lo compila, lo scrive l'utente]`;
        const v = el.isContentEditable ? el.innerText : el.value;
        return `[${r} campo${et ? ` «${et}»` : ''}${v ? `: «${corto(v, 80)}»` : ': vuoto'}]`;
      }
      const genere = t === 'a' ? 'link' : 'pulsante';
      return `[${r} ${genere}] ${et}`;
    };
    const visita = (nodo, prof, csPadre, padre) => {
      if (n > 400000 || prof > 300) { tagliata = true; return; }
      if (nodo.nodeType === 3) {
        const t = nodo.nodeValue;
        if (t && /\S/.test(t) && !(csPadre && V.testoInvisibile(csPadre, padre))) scrivi(t.replace(/\s+/g, ' '));
        return;
      }
      if (nodo.nodeType !== 1) return;
      const t = tag(nodo);
      if (SALTA.test(t)) return;
      const cs = stile(nodo);
      if (cs && V.spento(cs)) return;
      if (t === 'iframe' || t === 'frame') {
        let doc = null;
        try { doc = nodo.contentDocument; } catch (_) {}
        if (doc && doc.body) { scrivi('\n'); visita(doc.body, prof + 1); scrivi('\n'); } else if (nodo.src) {
          let host = '';
          try { host = new URL(nodo.src).hostname; } catch (_) {}
          if (host) scrivi(`\n[riquadro di ${host}: il motore non ci entra]\n`);
        }
        return;
      }
      if (t === 'img') { if (nodo.alt && nodo.alt.trim()) scrivi(` ${corto(nodo.alt, 80)} `); return; }
      if (interattivo(nodo)) {
        // Invisibile non si clicca; i figli possono riaccendersi, ma un elemento da cliccare si numera intero.
        if (cs && cs.visibility !== 'visible') return;
        scrivi(` ${descrivi(nodo)} `);
        if (BLOCCO.test(t)) scrivi('\n');
        return;
      }
      const blocco = BLOCCO.test(t);
      if (blocco) scrivi('\n');
      const figli = nodo.shadowRoot ? nodo.shadowRoot.childNodes : nodo.childNodes;
      for (const c of Array.from(figli)) visita(c, prof + 1, cs, nodo);
      if (blocco) scrivi('\n');
    };
    if (document.body) visita(document.body, 0);
    const testo = pezzi.join('').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    return { testo, tagliata };
  };
  const stato = (extra = {}) => {
    const l = leggi();
    const da = Math.max(0, Math.floor(Number(cmd.da) || 0));
    const pezzo = l.testo.slice(da, da + cmd.pezzo);
    return {
      ok: true, url: location.href, titolo: corto(document.title, 200), testo: pezzo, da, totale: l.testo.length,
      restano: Math.max(0, l.testo.length - da - pezzo.length), tagliata: l.tagliata, media: media(), ...extra,
    };
  };

  const op = cmd.op;
  if (op === 'leggi') return stato();
  if (op === 'stato') return { ok: true, url: location.href, titolo: corto(document.title, 200), media: media() };
  if (op === 'scorri') {
    const el = cmd.rif != null ? elemento(cmd.rif) : null;
    if (cmd.rif != null && !el) return { ok: false, errore: 'rif' };
    if (el) el.scrollIntoView({ block: 'center' });
    else {
      const h = Math.max(window.innerHeight || 0, 600);
      const verso = String(cmd.verso || 'giu');
      if (verso === 'inizio') window.scrollTo(0, 0);
      else if (verso === 'fine') window.scrollTo(0, document.documentElement.scrollHeight);
      else window.scrollBy(0, verso === 'su' ? -h * 0.9 : h * 0.9);
    }
    return new Promise((ok) => setTimeout(() => ok(stato()), 400));
  }
  if (op === 'aspetta') {
    const cerca = R.norma(cmd.cerca || '');
    const fine = Date.now() + cmd.ms;
    const c = () => R.norma((document.body && (document.body.innerText || document.body.textContent)) || '').includes(cerca);
    return new Promise((ok) => {
      const giro = () => {
        const trovato = cerca ? c() : false;
        if (trovato || Date.now() >= fine) { ok(stato({ trovato, cercato: !!cerca })); return; }
        setTimeout(giro, 200);
      };
      giro();
    });
  }
  // #757 — quello che copre il contenuto (strati fissi, dialoghi) e i comandi che lo chiudono o espandono il testo.
  // Solo etichette di chiusura o di espansione: chi clicca è `clicca` coi soli generi di `sgombra`, quindi mai invii, accessi né acquisti.
  if (op === 'coperture') {
    const vw = Math.max(1, window.innerWidth || 0);
    const vh = Math.max(1, window.innerHeight || 0);
    const COOKIE = /cookie|consens|consent|gdpr|tracciament|tracking|privacy/i;
    const SEGNO = /modal|overlay|popup|pop-up|consent|cookie|gdpr|paywall|interstitial|newsletter|banner|dialog/i;
    const RIFIUTA = R.RIFIUTA_COOKIE;
    const CHIUDE = /^(?:×|✕|✖|x|chiudi|close|dismiss|no,? grazie|no thanks|non ora|not now|più tardi|maybe later|later|salta|skip|continua|continue|ok|okay|ho capito|capito|got it)$/;
    const ACCETTA = R.ACCETTA_COOKIE;
    const ESPANDE = /^(?:continua a leggere|leggi (?:tutto|di più|l'articolo(?: completo)?|ancora|il resto)|mostra (?:tutto|di più|altro|il resto)|vedi (?:tutto|di più|altro)|read more|continue reading|keep reading|show more|see more|view more|espandi|expand)$/;
    const norma = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').replace(/^[\s"«»'.!:,…›»→-]+|[\s"«»'.!:,…›»→-]+$/g, '').trim();
    const area = (x) => {
      const r = x.getBoundingClientRect();
      return (Math.max(0, Math.min(r.right, vw) - Math.max(r.left, 0)) * Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0))) / (vw * vh);
    };
    const stessoDocumento = (a) => {
      const h = String(a.getAttribute('href') || '');
      if (!h || h.startsWith('#') || /^javascript:/i.test(h)) return true;
      try { const u = new URL(a.href); return u.origin + u.pathname + u.search === location.origin + location.pathname + location.search; } catch (_) { return false; }
    };
    const cliccabili = (radice) => Array.from(radice.querySelectorAll('button, a, [role="button"], input[type="button" i], input[type="submit" i], [onclick], [aria-label]'))
      .filter((x) => !nascosto(x) && (stile(x) || {}).visibility === 'visible' && (tag(x) !== 'a' || stessoDocumento(x)));
    const strati = [];
    for (const x of Array.from(document.querySelectorAll('body *')).slice(0, 12000)) {
      if (strati.some((s) => s.contains(x))) continue;
      const cs = stile(x);
      if (!cs) continue;
      const ruolo = String(x.getAttribute('role') || '');
      const dialogo = /^(dialog|alertdialog)$/.test(ruolo) || x.getAttribute('aria-modal') === 'true' || (tag(x) === 'dialog' && x.open);
      if (!dialogo && !/fixed|sticky/.test(cs.position)) continue;
      if (nascosto(x) || cs.visibility !== 'visible') continue;
      const testo = String(x.innerText || '').replace(/\s+/g, ' ').trim();
      const a = area(x);
      if (!testo && a < 0.3) continue;
      const segnato = dialogo || SEGNO.test(`${x.id} ${typeof x.className === 'string' ? x.className : ''}`) || COOKIE.test(testo);
      if (!segnato && a < 0.15) continue;
      strati.push(x);
    }
    const S2 = S.provati || (S.provati = new WeakSet());
    const candidati = [];
    const datiStrati = [];
    for (const x of strati) {
      const testo = String(x.innerText || '').replace(/\s+/g, ' ').trim();
      const cookie = COOKIE.test(testo);
      const dialogo = /^(dialog|alertdialog)$/.test(String(x.getAttribute('role') || '')) || x.getAttribute('aria-modal') === 'true' || tag(x) === 'dialog';
      // Un avviso è corto e dice di sé cos'è; un'intera app posata in un riquadro fisso è la pagina, non un avviso. Si
      // prova a chiudere anche un riquadro senza nome che copre mezza pagina, ma solo un avviso fa dire «ho visto solo quello».
      const segnato = cookie || dialogo || SEGNO.test(`${x.id} ${typeof x.className === 'string' ? x.className : ''}`);
      const avviso = testo.length < 2500 && segnato;
      datiStrati.push({ lunghezza: testo.length, cookie, avviso, area: Math.round(area(x) * 100) / 100 });
      if (testo.length >= 2500 || (!segnato && area(x) < 0.4)) continue;
      let scelto = null;
      let peso = 0;
      for (const c of cliccabili(x)) {
        if (S2.has(c)) continue;
        const l = norma(etichettaDi(c));
        if (!l || l.length > 60) continue;
        const p = RIFIUTA.test(l) ? 4 : (CHIUDE.test(l) || /^(chiudi|close|dismiss)\b/.test(l)) ? 3 : ACCETTA.test(l) ? 2 : 0;
        if (p > peso) { peso = p; scelto = c; }
      }
      if (scelto) { S2.add(scelto); candidati.push({ rif: rifDi(scelto), etichetta: corto(etichettaDi(scelto), 60), genere: 'chiude' }); }
    }
    for (const c of cliccabili(document.body || document.documentElement).slice(0, 3000)) {
      if (S2.has(c) || strati.some((s) => s.contains(c))) continue;
      if (!ESPANDE.test(norma(etichettaDi(c)))) continue;
      S2.add(c);
      candidati.push({ rif: rifDi(c), etichetta: corto(etichettaDi(c), 60), genere: 'espande' });
      if (candidati.length >= 12) break;
    }
    return { ok: true, url: location.href, strati: datiStrati, candidati };
  }
  // Come un clic vero, senza il gesto: certi menu si aprono alla pressione del mouse, non al clic.
  const premi = (x) => {
    try { x.scrollIntoView({ block: 'center' }); } catch (_) {}
    try { x.focus({ preventScroll: true }); } catch (_) {}
    const pr = { bubbles: true, cancelable: true, composed: true, view: window, button: 0 };
    for (const tipo of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
      try { x.dispatchEvent(tipo.startsWith('pointer') ? new PointerEvent(tipo, { ...pr, pointerType: 'mouse', isPrimary: true }) : new MouseEvent(tipo, pr)); } catch (_) {}
    }
    x.click();
  };
  // #1829 — il pulsante di esportazione, per scritta. Si preme solo se per le regole fisse è un clic libero, e il giudizio
  // sta nello stesso passo del clic; gli altri tornano in `colSi`, per il clic che chiede il sì. `cmd.premi` falso: cerca e basta.
  if (op === 'esporta') {
    const trovati = [];
    const visita = (nodo, prof) => {
      if (!nodo || nodo.nodeType !== 1 || prof > 300 || trovati.length >= 300) return;
      const t = tag(nodo);
      const cs = stile(nodo);
      if (cs && V.spento(cs)) return;
      if (t === 'iframe' || t === 'frame') {
        try { if (nodo.contentDocument) visita(nodo.contentDocument.body, prof + 1); } catch (_) {}
        return;
      }
      // Prima i figli: di due elementi annidati con la stessa scritta si preme quello più dentro.
      for (const c of [...(nodo.shadowRoot ? nodo.shadowRoot.children : []), ...nodo.children]) visita(c, prof + 1);
      if (!interattivo(nodo) || campo(nodo) || /^(video|audio)$/.test(t) || (t === 'input' && !/^(submit|button|image)$/.test(tipoDi(nodo)))) return;
      const r = nodo.getBoundingClientRect();
      if (!cs || cs.visibility !== 'visible' || !(r.width > 0 && r.height > 0)) return;
      const etichetta = corto(etichettaDi(nodo), 201);
      const vista = corto(nodo.innerText, 201) || etichetta;
      const scritte = [vista, etichetta].filter((s) => s && s.length <= 200 && R.ESPORTA_FILE.test(R.norma(s)));
      if (scritte.length) trovati.push({ el: nodo, testo: scritte[0], vista, chiavi: scritte.map(R.norma) });
    };
    visita(document.body, 0);
    // La scritta che si vede e quella per chi non vede possono dire cose diverse: vale il giudizio più caro.
    const giudica = (x) => {
      const tr = tratti(x.el);
      const una = (t) => {
        const g = R.classifica(t);
        return g.genere === 'ignoto' && !R.INTERRUTTORE.test(t.ruolo || '') && R.soloEsporta(t.testo) ? { ...g, genere: 'naviga', costo: 0 } : g;
      };
      return [una(tr), una({ ...tr, testo: x.vista })].sort((a, b) => b.costo - a.costo)[0];
    };
    const conSi = (x) => ({ rif: rifDi(x.el), testo: x.testo });
    const voluto = R.norma(cmd.voluto || '');
    const esatti = voluto ? trovati.filter((x) => x.chiavi.includes(voluto)) : [];
    const gruppo = esatti.length || !voluto || cmd.esatto ? esatti
      : trovati.filter((x) => x.chiavi.some((k) => k.includes(voluto))).sort((a, b) => a.testo.length - b.testo.length);
    const provati = gruppo.slice(0, 12);
    const scelto = provati.find((x) => giudica(x).genere === 'naviga');
    if (!scelto && provati.length) return { ok: true, premuto: false, colSi: [conSi(provati[0])] };
    if (!scelto) {
      const unici = trovati.filter((x, i) => trovati.findIndex((y) => y.testo === x.testo) === i).slice(0, 12).map((x) => ({ x, libero: giudica(x).genere === 'naviga' }));
      return { ok: true, premuto: false, simili: unici.filter((u) => u.libero).map((u) => u.x.testo), colSi: unici.filter((u) => !u.libero).map((u) => conSi(u.x)) };
    }
    const tr = tratti(scelto.el);
    const link = R.linkAltraPagina({ ...tr, gestore: false }) ? tr.href : '';
    const altrove = link && new URL(link).host !== location.host ? link : '';
    const esito = { ok: true, premuto: false, trovato: true, testo: scelto.testo, ...(link ? { link } : {}), ...(altrove ? { altrove } : {}) };
    // Il link può essere cambiato dopo il giudizio della porta e la domanda: un altro sito mai visto non si contatta.
    if (cmd.premi && altrove !== String(cmd.altrove || '')) return { ...esito, cambiata: true };
    // Con dati in sospeso la pagina non vede il clic, come per `clicca`.
    if (!cmd.premi || giudica(scelto).perche === 'link diretto') return esito;
    if (!link) { premi(scelto.el); return { ...esito, premuto: true }; }
    // Se la pagina si prende il clic il link è un pulsante, e il file lo dà la sua azione; se no si scarica l'indirizzo:
    // seguito da qui, un link a un testo porterebbe la scheda via dal sito (#1829, giri 2 e 12).
    let suo = true;
    // Solo il clic sul link: l'azione della pagina ne fa spesso un altro, sul file che ha creato.
    const dopo = (e) => { if (e.composedPath().includes(scelto.el)) { suo = e.defaultPrevented; e.preventDefault(); } };
    const finestra = scelto.el.ownerDocument.defaultView;
    finestra.addEventListener('click', dopo);
    premi(scelto.el);
    finestra.removeEventListener('click', dopo);
    return suo ? { ok: true, premuto: true, trovato: true, testo: scelto.testo } : esito;
  }
  const el = elemento(cmd.rif);
  if (!el) return { ok: false, errore: 'rif' };
  // Tutto ciò che partirebbe premendo `rif`, con le parole della pagina: Filo sul telefono lo scrive nella conferma.
  if (op === 'riassunto') {
    const form = moduloDi(el);
    const valoreDi = (c) => {
      const t = tag(c);
      const k = tipoDi(c);
      if (t === 'input' && /^(submit|button|reset|image|hidden)$/.test(k)) return '';
      if (t === 'input' && /^(checkbox|radio)$/.test(k)) return c.checked ? 'sì' : '';
      if (t === 'input' && k === 'file') return Array.from(c.files || []).map((f) => f.name).join(', ');
      if (t === 'select') return Array.from(c.selectedOptions || []).filter((o) => o.value !== '').map((o) => corto(o.text, 200)).join(', ');
      const v = String((t === 'input' || t === 'textarea' ? c.value : c.innerText) || '').trim();
      return v && (segreto(c) || riempitoDaFilo(c)) ? 'quello che hai scritto tu' : v;
    };
    const valori = [];
    for (const c of (form || document).querySelectorAll('input, select, textarea, [contenteditable]')) {
      if (c === el || (c.isContentEditable && globalThis.SN_CAMPO_TESTO.radiceModificabile(c) !== c)) continue;
      const valore = valoreDi(c);
      if (!valore) continue;
      const gruppo = tipoDi(c) === 'radio' && c.closest('fieldset') && c.closest('fieldset').querySelector('legend');
      valori.push(gruppo ? { etichetta: corto(gruppo.textContent, 80), valore: corto(etichettaDi(c), 200) } : { etichetta: corto(etichettaDi(c), 200), valore });
    }
    let verso = '';
    try { verso = form ? new URL(el.getAttribute('formaction') || form.getAttribute('action') || location.href, document.baseURI).href : ''; } catch (_) {}
    return { ok: true, valori, verso };
  }
  const tr = tratti(el);
  if (op === 'tratti') return { ok: true, tratti: tr, giudizio: R.classifica(tr), credenziale: R.credenziale(tr) };
  // Un sì vale per ciò che l'utente ha letto: scritta, pagina e azione si confrontano qui, nello stesso passaggio del gesto.
  const cambiato = (giudizio) => {
    const adesso = R.impronta(tr, giudizio);
    return cmd.visto && !R.stessaImpronta(cmd.visto, adesso) ? { ok: false, cambiata: true, giudizio, adesso: { ...adesso, etichetta: corto(tr.testo, 80) } } : null;
  };
  if (op === 'clicca') {
    // Fra il sì e il clic la pagina può essere cambiata: non si clicca niente che costi più di quello che si è detto.
    const g = R.classifica(tr);
    const altro = cambiato(g);
    if (altro) return altro;
    if (Array.isArray(cmd.generi) ? !cmd.generi.includes(g.genere) : g.costo > Number(cmd.costoMax || 0)) return { ok: false, cambiata: true, giudizio: g };
    const t = tag(el);
    if (t === 'video' || t === 'audio') {
      const p = el.paused ? el.play() : (el.pause(), null);
      return Promise.resolve(p).then(() => ({ ok: true, giudizio: g }), (e) => ({ ok: false, errore: 'media', dettaglio: String(e && e.message || e) }));
    }
    // Con dati in sospeso un link verso un'altra pagina si segue senza il clic: nessuno script della pagina lo vede.
    if (g.perche === 'link diretto') {
      location.assign(el.href);
      return { ok: true, giudizio: g };
    }
    premi(el);
    // Una scelta fatta senza sì è un dato in sospeso come un testo scritto.
    if (g.costo > 0 && !/^(carrello|ignoto)$/.test(g.genere)) partiti(el, tr);
    else if (tr.campo && /^(checkbox|radio)$/.test(tipoDi(el)) && !S.scritti.some((r) => r.deref() === el)) S.scritti.push(new WeakRef(el));
    return { ok: true, giudizio: g };
  }
  if (op === 'scrivi') {
    if (!campo(el) && !(tag(el) === 'input' && /^(checkbox|radio)$/.test(tipoDi(el)))) return { ok: false, errore: 'non_campo', etichetta: corto(etichettaDi(el), 80) };
    if (R.credenziale(tr)) return { ok: false, credenziale: true, etichetta: corto(etichettaDi(el), 80) };
    // Come per il clic: una scelta diventata un invio dopo la domanda non parte senza il sì.
    const invio = R.sceltaCheInvia(tr);
    const altro = cambiato(invio || { genere: 'scrivi' });
    if (altro) return altro;
    if (invio && invio.costo > Number(cmd.costoMax || 0)) return { ok: false, cambiata: true, giudizio: invio };
    const testo = String(cmd.testo == null ? '' : cmd.testo);
    const t = tag(el);
    if (invio && invio.genere === 'invio') partiti(el, tr);
    else if (!S.scritti.some((r) => r.deref() === el)) S.scritti.push(new WeakRef(el));
    try { el.focus({ preventScroll: true }); } catch (_) {}
    if (t === 'select') {
      const voluto = R.norma(testo);
      const o = Array.from(el.options || []).find((x) => R.norma(x.text) === voluto || R.norma(x.value) === voluto)
        || Array.from(el.options || []).find((x) => R.norma(x.text).includes(voluto));
      if (!o) return { ok: false, errore: 'voce', voci: Array.from(el.options || []).slice(0, 30).map((x) => corto(x.text, 40)) };
      el.value = o.value;
    } else if (t === 'input' && /^(checkbox|radio)$/.test(tipoDi(el))) {
      const vuole = !R.spegne(testo);
      if (el.checked !== vuole) el.click();
      return { ok: true, valore: el.checked ? 'scelta' : 'non scelta' };
    } else if (el.isContentEditable && t !== 'input' && t !== 'textarea') {
      el.textContent = testo;
    } else {
      const proto = Object.getPrototypeOf(el);
      const d = Object.getOwnPropertyDescriptor(proto, 'value');
      if (d && d.set) d.set.call(el, testo); else el.value = testo;
    }
    el.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: testo, inputType: 'insertText' }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    return { ok: true, valore: corto(el.isContentEditable ? el.innerText : el.value, 200) };
  }
  return { ok: false, errore: 'op' };
}

function scadenza(p, ms) {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('scaduto')), ms); })]).finally(() => clearTimeout(t));
}

// Senza il gesto dell'utente (patterns/un-clic-vero-dato-a-una-pagina-e-un-gesto-regalato.md): le schede di Filo lasciano
// partire i video anche senza, e un gesto regalato aprirebbe alla pagina schermo pieno e finestre.
async function nellaPagina(wc, cmd) {
  if (!wc || (wc.isDestroyed && wc.isDestroyed())) return { ok: false, errore: 'scheda' };
  if (typeof wc.isLoading === 'function' && wc.isLoading()) await caricata(wc, ATTESA_NAVIGAZIONE_MS);
  const codice = `${regole()}\n;${aiuti()}\n;(${motoreNellaPagina.toString()})(${JSON.stringify({ pezzo: PEZZO, ...cmd })}, `
    + `${PageRead.regoleVisibilita.toString()}, ${globalThis.SN_CAMPI_SEGRETI.crea.toString()}, cartaValida, ${JSON.stringify(etichetteSegrete())})`;
  const ms = cmd.op === 'aspetta' ? cmd.ms + 5000 : SCADENZA_MS;
  try {
    const r = await PageRead.conMisuraVera(wc, () => scadenza(wc.executeJavaScriptInIsolatedWorld(MONDO, [{ code: codice }], false), ms));
    return r && typeof r === 'object' ? r : { ok: false, errore: 'pagina' };
  } catch (e) {
    return { ok: false, errore: /scaduto/.test(String(e && e.message)) ? 'tempo' : 'pagina', dettaglio: String((e && e.message) || e).slice(0, 200) };
  }
}

function caricata(wc, ms) {
  return new Promise((ok) => {
    const t = setTimeout(ok, ms);
    try { wc.once('did-stop-loading', () => { clearTimeout(t); ok(); }); } catch (_) { clearTimeout(t); ok(); }
  });
}

// Dopo un clic la pagina può cambiare indirizzo: si aspetta che il nuovo documento sia caricato prima di rileggerlo.
function seguiNavigazione(wc) {
  let partita = false;
  const su = (_e, _url, inPagina, mainFrame) => { if (mainFrame !== false && !inPagina) partita = true; };
  try { wc.on('did-start-navigation', su); } catch (_) {}
  return async () => {
    await new Promise((r) => setTimeout(r, 350));
    try { wc.removeListener('did-start-navigation', su); } catch (_) {}
    if (partita || (wc.isLoading && wc.isLoading())) {
      await caricata(wc, ATTESA_NAVIGAZIONE_MS);
      await new Promise((r) => setTimeout(r, 300));
    }
    return partita;
  };
}

async function leggi(wc, { da = 0 } = {}) {
  return nellaPagina(wc, { op: 'leggi', da });
}
async function tratti(wc, rif) {
  return nellaPagina(wc, { op: 'tratti', rif });
}
async function clicca(wc, rif, { costoMax = 0, visto = null } = {}) {
  const dopo = seguiNavigazione(wc);
  const r = await nellaPagina(wc, { op: 'clicca', rif, costoMax, visto });
  const navigata = await dopo();
  if (!r.ok) return r;
  const st = await nellaPagina(wc, { op: 'leggi', da: 0 });
  return { ...st, ok: true, giudizio: r.giudizio, navigata };
}
// → { premuto, trovato, testo, link, altrove, cambiata, simili, colSi: [{ rif, testo }] }. `esatto`: solo quella scritta, non
// un suo pezzo. `altrove`: il link se porta a un altro sito; chi preme ridà quello che la domanda ha mostrato.
async function esporta(wc, { voluto = '', esatto = false, premi = false, altrove = '' } = {}) {
  return nellaPagina(wc, { op: 'esporta', voluto: String(voluto || '').slice(0, 200), esatto: !!esatto, premi: !!premi, altrove: String(altrove || '') });
}
async function scrivi(wc, rif, testo, { costoMax = 0, visto = null } = {}) {
  return nellaPagina(wc, { op: 'scrivi', rif, testo, costoMax, visto });
}
async function scorri(wc, { verso = 'giu', rif = null } = {}) {
  return nellaPagina(wc, { op: 'scorri', verso, rif });
}
async function aspetta(wc, { cerca = '', ms = 8000 } = {}) {
  const tempo = Math.min(ATTESA_MAX_MS, Math.max(500, Number(ms) || 8000));
  return nellaPagina(wc, { op: 'aspetta', cerca: String(cerca || '').slice(0, 200), ms: tempo });
}

async function coperture(wc) {
  return nellaPagina(wc, { op: 'coperture' });
}

// #757 — toglie da una pagina aperta per leggerla quello che copre il contenuto e resta (banner non riconosciuto,
// interstiziale, «continua a leggere»), a giri: un clic può scoprirne un altro. Le etichette le ha scelte
// `coperture`, quindi un «OK» che Filo non riconosce si preme; ciò che invia, accede o compra no.
async function sgombra(wc, { giri = 3 } = {}) {
  const cliccati = [];
  let cop = null;
  for (let i = 0; i < giri; i++) {
    cop = await coperture(wc);
    if (!cop || !cop.ok || !Array.isArray(cop.candidati) || !cop.candidati.length) return { cliccati, coperture: cop };
    let navigata = false;
    for (const c of cop.candidati) {
      const dopo = seguiNavigazione(wc);
      const r = await nellaPagina(wc, { op: 'clicca', rif: c.rif, generi: ['naviga', 'ignoto'] });
      navigata = await dopo();
      if (r && r.ok) cliccati.push(c.etichetta);
      if (navigata) break;
    }
    if (!navigata) await new Promise((r) => setTimeout(r, 400));
  }
  return { cliccati, coperture: await coperture(wc) };
}

module.exports = {
  leggi, tratti, clicca, esporta, scrivi, scorri, aspetta, coperture, sgombra, motoreNellaPagina, PEZZO, ATTESA_MAX_MS,
};
