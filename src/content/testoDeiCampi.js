// Il testo scritto nei campi dei siti che non si perde (#2378): segue i campi dove scrive l'utente e, alla nascita della
// pagina, rimette nei campi vuoti quello che il main ha tenuto. Se e cosa tenere lo decide il main; mai password,
// carte, codici, ricerche, moduli d'accesso. Regole: src/shared/testoDeiCampi.js.

(function (global) {
  'use strict';
  if (global.SN_TESTO_CAMPI_PAGINA) return;
  if (!/^https?:$/.test(location.protocol)) return;
  const R = global.SN_TESTO_CAMPI;
  const S = global.SN_CAMPI_SEGRETI;
  const chrome = global.chrome;
  if (!R || !S || !chrome || !chrome.runtime) return;
  global.SN_TESTO_CAMPI_PAGINA = true;

  const MSG = (global.SN_MSG && global.SN_MSG.MSG) || {};
  const T = MSG.TESTO_CAMPI || 'testo_campi';
  const RIPOSO_MS = 400;
  const CONTROLLO_MS = 2000;
  // La pagina può disegnare i suoi campi tardi (un sito fatto di script): li si aspetta per un po', non per sempre.
  const ATTESA_CAMPI_MS = 15000;

  let Segreti = null;
  try {
    Segreti = S.crea(window, (t) => !!global.SN_GUARDIANO_STATICO?.cartaValida?.(t), { ricorda: true, etichette: S.etichette?.() || '' });
  } catch (_) { return; }

  let segui = true;
  // Scritto e non ancora spedito: il main lo sa, e la chiusura della scheda aspetta.
  let sospeso = false;
  // Campo → { firma, ultimo }: l'ultimo valore che il main conosce.
  const seguiti = new Map();
  let riposo = null;
  let controllo = null;

  function send(msg) {
    return new Promise((ok) => {
      try {
        Promise.resolve(chrome.runtime.sendMessage({ type: T, ...msg })).then(ok, () => ok(null));
      } catch (_) { ok(null); }
    });
  }

  // I riquadri e i menu di Filo nella pagina non sono del sito: il loro testo parte o si butta con loro. Lo dice il
  // marchio che mette chi li disegna, anche oltre il confine di un'ombra aperta.
  function diFilo(el) {
    const U = global.SN_FILO_UI;
    for (let n = el, giri = 0; n && U && giri < 16; giri++) {
      if (U.inside(n)) return true;
      const radice = n.getRootNode && n.getRootNode();
      n = radice && radice.host ? radice.host : null;
    }
    return false;
  }

  function tipoDi(el) {
    return el.tagName === 'TEXTAREA' ? '' : String(el.getAttribute('type') || 'text').toLowerCase();
  }

  // Gli editor dei siti (codice, documenti) ricevono i tasti in una casella minuscola o trasparente e tengono il testo
  // altrove: rimettere lì dentro scriverebbe nell'editor, sopra il salvataggio suo.
  function sembraUnaCasella(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 10) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && Number(cs.opacity) >= 0.1;
  }

  function idoneo(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA') return false;
    if (el.tagName === 'INPUT' && !R.TIPI.test(tipoDi(el))) return false;
    if (el.disabled || el.readOnly) return false;
    try {
      if (!sembraUnaCasella(el)) return false;
      // Un modulo con la password è un accesso o un'iscrizione: niente di quello che c'è dentro.
      if (el.form && el.form.querySelector('input[type=password]')) return false;
      if (Segreti.campoSegreto(el)) return false;
      const Ric = global.SN_RICERCA_CAMPO;
      if (Ric && Ric.eRicerca(Ric.trattiDi(el))) return false;
    } catch (_) { return false; }
    return !diFilo(el);
  }

  function etichettaDi(el) {
    let t = el.getAttribute('aria-label') || el.getAttribute('placeholder') || '';
    if (!t) { try { const l = el.labels && el.labels[0]; if (l) t = l.textContent || ''; } catch (_) {} }
    return String(t).replace(/\s+/g, ' ').trim();
  }

  // Il testo che precede la casella, dal più vicino, salendo finché basta (#2378.1): fra più caselle con lo stesso nome
  // dice a quale messaggio rispondeva. Mai il testo dei campi, dei pulsanti o di Filo.
  const NON_CONTESTO = 'input, textarea, select, option, button, script, style, noscript, template, [data-sn-ui]';
  function contestoDi(el) {
    const pezzi = [];
    let lettere = 0;
    let ref = el;
    for (let livello = 0; livello < 16 && lettere < R.CONTESTO_LETTERE; livello++) {
      const su = ref.parentNode;
      if (!su || su.nodeType === 9) break;
      try {
        const w = document.createTreeWalker(su, NodeFilter.SHOW_TEXT);
        w.currentNode = ref;
        for (let t = w.previousNode(), giri = 0; t && giri < 500 && lettere < R.CONTESTO_LETTERE; t = w.previousNode(), giri++) {
          const p = t.parentElement;
          const s = String(t.nodeValue || '').replace(/\s+/g, ' ').trim();
          if (!s || !p || p.isContentEditable || p.closest(NON_CONTESTO)) continue;
          pezzi.push(s);
          lettere += s.replace(/[^\p{L}]/gu, '').length;
        }
      } catch (_) {}
      ref = su.nodeType === 11 ? su.host : su;
      if (!ref || ref === document.documentElement) break;
    }
    return pezzi.reverse().join(' ');
  }

  // Le caselle che la pagina aveva prima del primo gesto dell'utente, e dove stavano: una nata o spostata dopo può essere
  // la risposta aperta sotto un messaggio, e il suo nome da solo non dice quale (#3377). Una foto sola, al primo gesto.
  let nate = null;
  function catena(el) {
    const out = [];
    for (let n = el.parentNode || el.host; n; n = n.parentNode || n.host) out.push(n);
    return out;
  }
  function fotografa(e) {
    if (nate || !e.isTrusted) return;
    nate = new WeakMap();
    for (const el of tuttiICampi(document)) nate.set(el, catena(el));
  }
  for (const tipo of ['pointerdown', 'keydown']) window.addEventListener(tipo, fotografa, true);
  function aperta(el) {
    if (!nate) return false;
    const prima = nate.get(el);
    const ora = catena(el);
    return !prima || prima.length !== ora.length || prima.some((n, i) => n !== ora[i]);
  }

  // Quale nome della casella basta a riconoscerla, contate le altre della pagina.
  function solaDi(el, nata) {
    const nomi = (x) => ({ tag: x.tagName.toLowerCase(), tipo: tipoDi(x), id: x.id || '', nome: x.getAttribute('name') || '', etichetta: etichettaDi(x) });
    return R.solaFra(nomi(el), tuttiICampi(document).filter((x) => x !== el).map(nomi), nata);
  }

  function firmaDi(el) {
    const tag = el.tagName.toLowerCase();
    const tipo = tipoDi(el);
    let ordine = 0;
    try {
      const radice = el.getRootNode();
      for (const x of radice.querySelectorAll(tag)) {
        if (x === el) break;
        if (tipoDi(x) === tipo) ordine++;
      }
    } catch (_) {}
    return R.firmaPulita({
      tag, tipo, id: el.id || '', nome: el.getAttribute('name') || '', etichetta: etichettaDi(el), ordine, contesto: contestoDi(el),
      sola: solaDi(el, aperta(el)),
    });
  }

  function bersaglio(e) {
    try {
      const p = e.composedPath();
      if (p && p[0] && p[0].nodeType === 1) return p[0];
    } catch (_) {}
    return e.target;
  }

  function attivo() {
    let a = document.activeElement;
    while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement;
    return a;
  }

  function segue(el, ultimo, data = null) {
    if (seguiti.has(el)) return seguiti.get(el);
    const firma = data || firmaDi(el);
    if (!firma) return null;
    const s = { firma, ultimo };
    seguiti.set(el, s);
    if (!controllo) controllo = setInterval(manda, CONTROLLO_MS);
    return s;
  }

  // Quello che è cambiato dall'ultima volta, svuotato compreso: la pagina che toglie il testo dopo l'invio lo toglie
  // anche dal disco.
  function manda() {
    if (!segui) return;
    const eraSospeso = sospeso;
    sospeso = false;
    const campi = [];
    for (const [el, s] of seguiti) {
      if (!el.isConnected) { seguiti.delete(el); continue; }
      const v = String(el.value || '');
      if (v === s.ultimo) continue;
      s.ultimo = v;
      // Un numero di carta scritto in un campo qualunque lo diventa solo a metà: il campo si riguarda a ogni spedizione.
      let segreto = true;
      try { segreto = Segreti.campoSegreto(el); } catch (_) {}
      campi.push({ firma: s.firma, valore: segreto ? '' : v });
    }
    if (!seguiti.size && controllo) { clearInterval(controllo); controllo = null; }
    // Anche senza niente di nuovo: la chiusura della scheda che aspetta questo testo deve sapere che non c'è altro.
    if (campi.length || eraSospeso) send({ fase: 'scrivi', campi }).then(dopoScrittura);
  }

  let avvisato = false;
  function dopoScrittura(r) {
    if (r && r.segui === false) { smetti(); return; }
    // Un testo oltre un tetto non si conserva affatto: chi scrive deve saperlo, una volta per pagina.
    if (r && r.troppo > 0 && !avvisato) {
      avvisato = true;
      const n = (x) => x.toLocaleString('it-IT', { useGrouping: true });
      const perche = r.motivo === 'totale'
        ? `i testi conservati dai siti arrivano già a ${n(R.TOTALE_MAX)} caratteri (li cancelli in Preferenze)`
        : r.motivo === 'pagina' ? `in questa pagina ci sono già ${n(R.CAMPI_PER_PAGINA)} campi conservati`
          : `supera ${n(R.VALORE_MAX)} caratteri`;
      try { global.SN_POPUP?.showToast?.(`Questo testo non si conserva: ${perche}. Se la pagina si chiude non lo ritrovi.`, { duration: 8000 }); } catch (_) {}
    }
  }

  function smetti() {
    segui = false;
    seguiti.clear();
    if (controllo) { clearInterval(controllo); controllo = null; }
  }

  function aRiposo() {
    clearTimeout(riposo);
    riposo = setTimeout(manda, RIPOSO_MS);
  }

  function onInput(e) {
    if (!segui || rimettendo) return;
    const el = bersaglio(e);
    // Lo scrive l'utente, o Filo per lui (Incolla, dettatura) nel campo dove sta: un valore messo dalla pagina no.
    if (!e.isTrusted && attivo() !== el) return;
    if (!seguiti.has(el) && !idoneo(el)) return;
    if (!segue(el, null)) return;
    if (!sospeso) {
      sospeso = true;
      send({ fase: 'sospeso' }).then((r) => { if (r && r.segui === false) smetti(); });
    }
    aRiposo();
  }

  // Il modulo che parte si porta via il suo testo: tornando sulla pagina (spesso la stessa) non deve ricomparire.
  function partiti(form) {
    if (!form || !seguiti.size) return;
    const campi = [];
    for (const [el, s] of seguiti) {
      if (el.form !== form && !(form.contains && form.contains(el))) continue;
      s.ultimo = String(el.value || '');
      campi.push({ firma: s.firma, valore: '' });
    }
    if (campi.length && segui) send({ fase: 'scrivi', campi });
  }
  function onDatiModulo(e) { partiti(e.target); }

  // --- Il ritorno ---------------------------------------------------------------------------------------------------
  let rimasti = [];
  let rimettendo = false;
  let osservatore = null;
  let fineAttesa = 0;
  let prossimo = null;

  function tuttiICampi(radice, out = [], prof = 0) {
    try {
      for (const el of radice.querySelectorAll('input, textarea')) out.push(el);
      if (prof < 8) for (const n of radice.querySelectorAll('*')) if (n.shadowRoot) tuttiICampi(n.shadowRoot, out, prof + 1);
    } catch (_) {}
    return out;
  }

  // Il testo rimesso deve contare per il sito come scritto (#2052): la regola del correttore prende il fuoco del campo.
  // Lo prende subito solo se nessun elemento della pagina ce l'ha (#2052.4): chi scrive, o tiene aperto un menu, non lo
  // perde. Altrimenti il testo si vede subito e conta come scritto al primo momento in cui il fuoco si può prestare.
  const daConfermare = new Map();

  function libero() {
    const a = document.activeElement;
    return document.hasFocus() && (!a || a === document.body || a === document.documentElement);
  }

  // Il fuoco si presta da nessuno, o da un elemento che non è un campo dove si scrive (la regola unica di
  // src/shared/campoTesto.js); `forza` (il modulo che parte: chi scriveva ha finito) anche da un campo. Mai da un
  // riquadro, da Filo o da un'ombra chiusa: lì dentro non si vede dove restituirlo.
  function prestabile(forza) {
    if (!forza && !document.hasFocus()) return false;
    const a = attivo();
    if (!a || a === document.body || a === document.documentElement) return true;
    if (/^(IFRAME|FRAME|OBJECT|EMBED)$/.test(a.tagName) || diFilo(a)) return false;
    if (!a.hasAttribute('tabindex') && a.tabIndex < 0 && !a.isContentEditable) return false;
    if (forza) return true;
    const C = global.SN_CAMPO_TESTO;
    return !!C && C.scriveQui(document) === false;
  }

  // Il prestito non si vede: i suoi eventi di fuoco si fermano qui, in cattura sulla finestra prima del sito, e
  // scorrimento e selezione tornano com'erano. Un menu che si chiude quando perde il fuoco resta aperto.
  let prestito = false;
  for (const tipo of ['focus', 'blur', 'focusin', 'focusout']) {
    window.addEventListener(tipo, (e) => { if (prestito) e.stopImmediatePropagation(); }, true);
  }
  function conPrestito(fai) {
    const prima = attivo();
    const x = window.scrollX;
    const y = window.scrollY;
    let pezzo = null;
    try {
      const s = document.getSelection();
      if (prima && prima.isContentEditable && s && s.rangeCount) pezzo = s.getRangeAt(0).cloneRange();
    } catch (_) {}
    prestito = true;
    try {
      fai();
      const ora = attivo();
      if (prima && prima !== document.body && prima !== document.documentElement && prima.isConnected) {
        if (ora !== prima) { try { prima.focus({ preventScroll: true }); } catch (_) {} }
        if (pezzo) { try { const s = document.getSelection(); s.removeAllRanges(); s.addRange(pezzo); } catch (_) {} }
      } else if (ora && ora !== document.body) { try { ora.blur(); } catch (_) {} }
    } finally { prestito = false; }
    if (window.scrollX !== x || window.scrollY !== y) { try { window.scrollTo(x, y); } catch (_) {} }
  }

  // Vero se il campo ha ricevuto il testo; `presta` dice se il fuoco si può prendere per farlo contare come scritto.
  function scriviNelCampo(el, valore, presta) {
    const qui = attivo() === el;
    let ok = false;
    rimettendo = true;
    try {
      const scrivi = (fuoco) => { ok = !!global.SN_SPELLCHECK?.scriviNellaCasella?.(el, { start: 0, end: String(el.value || '').length }, valore, { fuoco }); };
      if (qui) scrivi(true);
      else if (presta) conPrestito(() => scrivi(true));
      else scrivi(false);
      if (!ok) return false;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      if (qui || presta) daConfermare.delete(el); else daConfermare.set(el, valore);
      return true;
    } finally { rimettendo = false; }
  }

  // Si riscrive da vuoto: lo stesso testo sopra sé stesso per il browser non è una battuta. Un campo che l'utente ha
  // già toccato non serve: le sue battute hanno dato al sito il testo intero.
  let confermando = false;
  function conferma(forza = false) {
    if (confermando || prestito || !daConfermare.size || !prestabile(forza)) return;
    confermando = true;
    try {
      for (const [el, valore] of daConfermare) {
        if (!el.isConnected || String(el.value || '') !== valore) { daConfermare.delete(el); continue; }
        try { el.setRangeText('', 0, valore.length); } catch (_) { continue; }
        scriviNelCampo(el, valore, true);
        if (String(el.value || '') !== valore) { el.value = valore; daConfermare.delete(el); }
      }
    } finally { confermando = false; }
  }
  // Il fuoco che arriva su un pulsante (un clic su «Invia» lo dà prima di partire), quello che esce nel vuoto (un
  // pulsante che il fuoco non lo prende), il ritorno alla finestra, e il modulo che parte da tastiera (#2052.4).
  document.addEventListener('focusin', () => conferma(), true);
  document.addEventListener('focusout', (e) => { if (!e.relatedTarget) conferma(); }, true);
  window.addEventListener('focus', (e) => { if (e.target === window && daConfermare.size) setTimeout(() => conferma(), 0); });

  function onSubmit(e) {
    conferma(true);
    const form = e.target;
    setTimeout(() => { if (!e.defaultPrevented) partiti(form); }, 0);
  }

  // La casella nascosta finché non la si apre (la risposta a un messaggio) torna quando la si apre o ci si entra.
  function suApertura(e) {
    if (!rimasti.length || !e.isTrusted || prestito) return;
    if (e.type === 'focusin') { rimetti(); return; }
    if (!prossimo) prossimo = setTimeout(rimetti, 250);
  }
  document.addEventListener('focusin', suApertura, true);
  document.addEventListener('click', suApertura, true);

  // Un testo letto alla nascita può essere stato tolto in Preferenze mentre la casella era chiusa (#3377): prima di
  // rimetterlo, e solo quando c'è una casella che lo aspetta, si chiede al main se c'è ancora. `subito`: letto adesso.
  let chiedendo = false;
  let ancora = false;
  async function rimetti(subito) {
    clearTimeout(prossimo);
    prossimo = null;
    if (!segui || !rimasti.length) { fermaAttesa(); return; }
    if (chiedendo) { ancora = true; return; }
    let fatti = abbinati();
    if (!fatti.length) return;
    if (subito !== true) {
      chiedendo = true;
      const r = await send({ fase: 'leggi' });
      chiedendo = false;
      if (!r) return;
      if (r.segui === false) { smetti(); rimasti = []; fermaAttesa(); return; }
      const vivi = Array.isArray(r.campi) ? r.campi : [];
      rimasti = rimasti.map((x) => vivi.find((c) => R.stessaFirma(c.firma, x.firma))).filter(Boolean);
      fatti = abbinati();
    }
    for (const { el, valore, da } of fatti) {
      scriviNelCampo(el, valore, libero());
      // Il testo rimesso è ancora dell'utente: resta seguito con la firma con cui è stato tenuto, che così si aggiorna.
      segue(el, String(el.value || ''), R.firmaPulita(rimasti[da].firma));
    }
    const usati = new Set(fatti.map((f) => f.da));
    rimasti = rimasti.filter((_, i) => !usati.has(i));
    if (!rimasti.length) fermaAttesa();
    else if (ancora && !prossimo) prossimo = setTimeout(rimetti, 0);
    ancora = false;
  }

  // Le caselle vuote della pagina con il testo che le aspetta: [{ el, valore, da }], `da` la posizione in `rimasti`.
  function abbinati() {
    const presenti = [];
    const campi = [];
    // L'ordine si conta in un giro solo, per radice: un campo alla volta costerebbe un giro della pagina ciascuno.
    const contati = new Map();
    for (const el of tuttiICampi(document)) {
      const tag = el.tagName.toLowerCase();
      const tipo = tipoDi(el);
      let radice = null;
      try { radice = el.getRootNode(); } catch (_) {}
      const perRadice = contati.get(radice) || new Map();
      contati.set(radice, perRadice);
      const ordine = perRadice.get(`${tag}|${tipo}`) || 0;
      perRadice.set(`${tag}|${tipo}`, ordine + 1);
      if (seguiti.has(el) || String(el.value || '') !== '') continue;
      const firma = R.firmaPulita({ tag, tipo, id: el.id || '', nome: el.getAttribute('name') || '', etichetta: etichettaDi(el), ordine });
      if (!firma) continue;
      // Il contesto costa un giro nel testo della pagina: lo si calcola solo se l'abbinamento lo chiede.
      let contesto = null;
      Object.defineProperty(firma, 'contesto', { enumerable: true, get: () => (contesto ??= R.contestoPulito(contestoDi(el))) });
      presenti.push({ firma, indice: campi.length });
      campi.push(el);
    }
    if (!presenti.length) return;
    // Solo i campi abbinati passano il controllo intero (segreti, ricerca, aspetto): è il pezzo che costa. Uno nascosto
    // resta fra i rimasti, e torna quando lo si apre.
    const fatti = R.abbina(rimasti, presenti).filter((f) => idoneo(campi[f.indice]));
    for (const { indice, valore, da } of fatti) {
      const el = campi[indice];
      scriviNelCampo(el, valore, libero());
      // Il testo rimesso è ancora dell'utente: resta seguito con la firma con cui è stato tenuto, che così si aggiorna.
      segue(el, String(el.value || ''), R.firmaPulita(rimasti[da].firma));
    }
    const usati = new Set(fatti.map((f) => f.da));
    rimasti = rimasti.filter((_, i) => !usati.has(i));
    if (!rimasti.length) fermaAttesa();
  }

  function fermaAttesa() {
    if (osservatore) { try { osservatore.disconnect(); } catch (_) {} osservatore = null; }
  }

  // Per un po' la pagina che si disegna (campi nuovi, caselle che si aprono) si guarda tutta; dopo restano il clic e il
  // fuoco, che dicono quando l'utente apre una casella.
  function aspettaCampi() {
    fineAttesa = Date.now() + ATTESA_CAMPI_MS;
    try {
      osservatore = new MutationObserver(() => {
        if (Date.now() > fineAttesa) { fermaAttesa(); return; }
        if (!prossimo) prossimo = setTimeout(rimetti, 150);
      });
      osservatore.observe(document.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden', 'open'],
      });
    } catch (_) {}
    setTimeout(() => { if (Date.now() >= fineAttesa) fermaAttesa(); }, ATTESA_CAMPI_MS + 50);
  }

  async function nascita() {
    const r = await send({ fase: 'leggi' });
    if (!r || r.segui === false) { smetti(); return; }
    rimasti = (Array.isArray(r.campi) ? r.campi : []).filter((c) => c && c.firma && typeof c.valore === 'string' && c.valore);
    if (!rimasti.length) return;
    const parti = () => { rimetti(); if (rimasti.length) aspettaCampi(); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', parti, { once: true });
    else parti();
  }

  window.addEventListener('input', onInput, true);
  window.addEventListener('submit', onSubmit, true);
  window.addEventListener('formdata', onDatiModulo, true);
  // Una scheda chiusa o una pagina lasciata entro il riposo: l'ultimo tasto parte adesso.
  window.addEventListener('pagehide', () => { clearTimeout(riposo); manda(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { clearTimeout(riposo); manda(); } });
  // La scheda che si chiude esce di vista senza eventi della pagina: lo dice il main, e aspetta la spedizione.
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === (MSG.TAB_IN_VISTA || 'tab_in_vista') && msg.inVista === false) { clearTimeout(riposo); manda(); }
    });
  } catch (_) {}
  nascita();
})(typeof globalThis !== 'undefined' ? globalThis : self);
