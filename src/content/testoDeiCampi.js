// Il testo scritto nei campi dei siti che non si perde (#2378): segue i campi e gli editor dove scrive l'utente e, alla
// nascita della pagina, rimette nei vuoti quello che il main ha tenuto. Se e cosa tenere lo decide il main; mai password,
// carte, codici, ricerche, moduli d'accesso, documenti. Regole: src/shared/testoDeiCampi.js.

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
  // Un editor resta vuoto tanto prima che Filo ci scriva, così la bozza del sito di solito arriva prima (#2378.2); dopo,
  // per VEGLIA_MS, una bozza del sito che arriva toglie quella di Filo.
  const ATTESA_EDITOR_MS = 2000;
  const VEGLIA_MS = 30000;
  const PASSO_EDITOR_MS = 500;
  // Un editor che il sito svuota dopo la scrittura si riprova poche volte: oltre è una lotta col sito.
  const TENTATIVI = 3;
  // Un cambio dell'editor entro tanto da un tasto o un clic dell'utente è opera sua.
  const MANO_MS = 1500;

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

  const eEditor = (el) => el.tagName !== 'INPUT' && el.tagName !== 'TEXTAREA';
  const tagDi = (el) => (eEditor(el) ? R.EDITOR : el.tagName.toLowerCase());

  function tipoDi(el) {
    return el.tagName === 'INPUT' ? String(el.getAttribute('type') || 'text').toLowerCase() : '';
  }

  // La radice di un editor: l'elemento modificabile più esterno. Un documento intero in modifica non è un editor.
  function eRadice(x) {
    return !!x && x.nodeType === 1 && x.isContentEditable && x !== document.body && x !== document.documentElement
      && !(x.parentElement && x.parentElement.isContentEditable);
  }

  function radiceEditor(n) {
    let el = n && n.nodeType === 1 ? n : n && n.parentElement;
    if (!el || !el.isContentEditable) return null;
    while (el.parentElement && el.parentElement.isContentEditable) el = el.parentElement;
    return eRadice(el) ? el : null;
  }

  // Il testo di un editor come testo semplice: un a capo fra i blocchi, la formattazione no. `pezzi` raccoglie dove sta
  // ogni nodo di testo, per ritrovare un tratto nella pagina.
  const BLOCCO = /^(ADDRESS|ARTICLE|ASIDE|BLOCKQUOTE|DD|DIV|DL|DT|FIGCAPTION|FIGURE|FOOTER|H[1-6]|HEADER|HR|LI|MAIN|NAV|OL|P|PRE|SECTION|TABLE|TR|UL)$/;
  const INVISIBILE = /[\u200b\ufeff]/g;
  function testoEditor(el, pezzi = null) {
    let out = '';
    const aCapo = () => { if (out && !out.endsWith('\n')) out += '\n'; };
    const giro = (n, prof) => {
      for (let c = n.firstChild; c; c = c.nextSibling) {
        if (c.nodeType === 3) {
          const t = c.nodeValue.replace(INVISIBILE, '').replace(/\u00a0/g, ' ');
          if (!t) continue;
          if (pezzi) pezzi.push({ nodo: c, da: out.length, a: out.length + t.length });
          out += t;
          continue;
        }
        if (c.nodeType !== 1 || prof > 64) continue;
        // Il segnaposto che alcuni editor scrivono dentro di sé non è testo dell'utente.
        if (c.getAttribute('aria-hidden') === 'true' || c.hasAttribute('data-slate-placeholder')
          || /^(STYLE|SCRIPT|TEMPLATE|NOSCRIPT)$/.test(c.tagName)) continue;
        if (c.tagName === 'BR') { out += '\n'; continue; }
        // Le faccine di molte chat sono immagini col carattere nell'alt.
        if (c.tagName === 'IMG') { const alt = c.getAttribute('alt') || ''; if (alt.length <= 32) out += alt; continue; }
        const blocco = BLOCCO.test(c.tagName);
        if (blocco) aCapo();
        giro(c, prof + 1);
        if (blocco) aCapo();
      }
    };
    giro(el, 0);
    return out.replace(/\s+$/, '');
  }

  const valoreDi = (el) => (eEditor(el) ? testoEditor(el) : String(el.value || ''));

  // Gli editor dei siti (codice, documenti) ricevono i tasti in una casella minuscola o trasparente e tengono il testo
  // altrove: rimettere lì dentro scriverebbe nell'editor, sopra il salvataggio suo.
  function sembraUnaCasella(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 20 || r.height < 10) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && Number(cs.opacity) >= 0.1;
  }

  // Un documento (o del codice) ha il suo salvataggio e una forma che il testo semplice perderebbe: grande quanto la
  // pagina, fatto di un editor per paragrafo, o dentro un editor di codice.
  function sembraUnDocumento(el) {
    if (el.closest('.cm-editor, .CodeMirror, .monaco-editor, .ace_editor, [role="document"]')) return true;
    const r = el.getBoundingClientRect();
    if (r.height >= Math.max(400, innerHeight * 0.5) && r.width >= Math.max(400, innerWidth * 0.4)) return true;
    let p = el.parentElement;
    for (let i = 0; p && i < 3; i++, p = p.parentElement) {
      let n = 0;
      for (const x of p.querySelectorAll('[contenteditable]')) if (eRadice(x) && ++n >= 3) return true;
    }
    return false;
  }

  function idoneoCasella(el) {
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

  function idoneoEditor(el) {
    if (!eRadice(el) || !R.editorAmmesso(location.href) || el.getAttribute('aria-readonly') === 'true') return false;
    try {
      if (!sembraUnaCasella(el) || sembraUnDocumento(el)) return false;
      const form = el.closest('form');
      if (form && form.querySelector('input[type=password]')) return false;
      // La regola delle caselle di ricerca, letta come per una casella di una riga.
      const Ric = global.SN_RICERCA_CAMPO;
      if (Ric && Ric.eRicerca({ ...Ric.trattiDi(el), tag: 'INPUT', tipo: 'text', nome: '', etichetta: etichettaDi(el), lunghezza: testoEditor(el).trim().length })) return false;
    } catch (_) { return false; }
    return !diFilo(el);
  }

  function idoneo(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return idoneoCasella(el);
    return idoneoEditor(el);
  }

  function etichettaDi(el) {
    let t = el.getAttribute('aria-label') || el.getAttribute('placeholder') || '';
    if (!t && eEditor(el)) {
      t = el.getAttribute('aria-placeholder') || el.getAttribute('data-placeholder') || '';
      const ids = !t && (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
      if (ids && ids.length) {
        try {
          const radice = el.getRootNode();
          t = ids.map((id) => (radice.getElementById ? radice.getElementById(id) : document.getElementById(id))?.textContent || '').join(' ');
        } catch (_) {}
      }
    }
    if (!t && !eEditor(el)) { try { const l = el.labels && el.labels[0]; if (l) t = l.textContent || ''; } catch (_) {} }
    return String(t).replace(/\s+/g, ' ').trim();
  }

  // Un editor non ha un nome di modulo: lo fa il segno che il sito gli dà per ritrovarlo.
  const nomeDi = (el) => (eEditor(el) ? el.getAttribute('data-testid') || el.getAttribute('name') || '' : el.getAttribute('name') || '');

  function firmaDi(el) {
    const ed = eEditor(el);
    const tag = tagDi(el);
    const tipo = tipoDi(el);
    let ordine = 0;
    try {
      const radice = el.getRootNode();
      for (const x of radice.querySelectorAll(ed ? '[contenteditable]' : tag)) {
        if (x === el) break;
        if (ed ? eRadice(x) : tipoDi(x) === tipo) ordine++;
      }
    } catch (_) {}
    return R.firmaPulita({ tag, tipo, id: el.id || '', nome: nomeDi(el), etichetta: etichettaDi(el), ordine });
  }

  // Due editor con la stessa chiave (i commenti di un elenco di post) non si distinguono: il testo non ci torna.
  const chiaveEditor = (f) => (f ? `${f.id}|${f.nome}|${f.etichetta}` : '');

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
      const v = valoreDi(el);
      if (v === s.ultimo) continue;
      s.ultimo = v;
      // Un numero di carta scritto in un campo qualunque lo diventa solo a metà: il campo si riguarda a ogni spedizione.
      let segreto = true;
      try { segreto = eEditor(el) ? Segreti.formaDiCarta(v) : Segreti.campoSegreto(el); } catch (_) {}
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
    inAttesa.clear();
    daTogliere.clear();
    for (const el of [...vegliati.keys()]) smettiVeglia(el);
    if (controllo) { clearInterval(controllo); controllo = null; }
  }

  function aRiposo() {
    clearTimeout(riposo);
    riposo = setTimeout(manda, RIPOSO_MS);
  }

  // Un editor scartato non si rimisura a ogni tasto: un documento ne riceve migliaia.
  const scartati = new WeakMap();

  function onInput(e) {
    if (!segui || rimettendo) return;
    let el = bersaglio(e);
    if (el && el.nodeType === 1 && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
      if (e.type !== 'input') return;
    } else {
      // Molti editor fermano l'input e scrivono da sé: di loro arriva solo il beforeinput.
      el = radiceEditor(el);
      if (!el) return;
      if (e.isTrusted) { inAttesa.delete(el); daTogliere.delete(el); smettiVeglia(el); }
      if (!seguiti.has(el) && scartati.get(el) > Date.now()) return;
    }
    // Lo scrive l'utente, o Filo per lui (Incolla, dettatura) nel campo dove sta: un valore messo dalla pagina no.
    if (!e.isTrusted && attivo() !== el) return;
    if (!seguiti.has(el) && !idoneo(el)) {
      if (eEditor(el)) scartati.set(el, Date.now() + 5000);
      return;
    }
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
      s.ultimo = valoreDi(el);
      campi.push({ firma: s.firma, valore: '' });
    }
    if (campi.length && segui) send({ fase: 'scrivi', campi });
  }
  function onSubmit(e) {
    const form = e.target;
    setTimeout(() => { if (!e.defaultPrevented) partiti(form); }, 0);
  }
  function onDatiModulo(e) { partiti(e.target); }

  // --- Il ritorno ---------------------------------------------------------------------------------------------------
  let rimasti = [];
  let rimettendo = false;
  let osservatore = null;
  let fineAttesa = 0;
  let prossimo = null;
  // Le chiavi degli editor salvati, contate una volta: due uguali non si sa a quale editor tornino.
  const salvatiEditor = new Map();

  function tuttiICampi(radice, out = [], prof = 0) {
    try {
      for (const el of radice.querySelectorAll('input, textarea, [contenteditable]')) {
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || eRadice(el)) out.push(el);
      }
      if (prof < 8) for (const n of radice.querySelectorAll('*')) if (n.shadowRoot) tuttiICampi(n.shadowRoot, out, prof + 1);
    } catch (_) {}
    return out;
  }

  // Il testo rimesso deve contare per il sito come scritto (#2052), e per questo la regola del correttore prende il
  // fuoco del campo. Mai a chi sta scrivendo altrove (#2052.1): uscire dal suo campo può chiuderlo o perdergli il
  // cursore. Lì il testo si vede subito e conta come scritto al primo momento in cui nessuno scrive.
  const daConfermare = new Map();

  function scrivibile(a) {
    if (!a || a === document.body || a === document.documentElement) return false;
    if (a.isContentEditable || /^(TEXTAREA|SELECT|IFRAME|FRAME|OBJECT|EMBED)$/.test(a.tagName)) return true;
    return a.tagName === 'INPUT' && !/^(button|submit|reset|checkbox|radio|image|file|range|color|hidden)$/i.test(a.type || '');
  }

  // Un altro riquadro col fuoco (o la finestra lasciata) non si vede da qui: vale come qualcuno che scrive.
  function occupato(el) {
    if (!document.hasFocus()) return true;
    const a = attivo();
    return a !== el && !(a && el.contains(a)) && scrivibile(a);
  }

  function scriviNelCampo(el, valore) {
    const prima = attivo();
    const fuoco = !occupato(el);
    rimettendo = true;
    try {
      if (!global.SN_SPELLCHECK?.scriviNellaCasella?.(el, { start: 0, end: String(el.value || '').length }, valore, { fuoco })) return;
      el.dispatchEvent(new Event('change', { bubbles: true }));
      if (!fuoco) { daConfermare.set(el, valore); return; }
      daConfermare.delete(el);
      if (attivo() !== el || prima === el) return;
      if (prima && prima.isConnected && prima !== document.body) { try { prima.focus({ preventScroll: true }); } catch (_) {} } else el.blur();
    } finally { rimettendo = false; }
  }

  // Si riscrive da vuoto: lo stesso testo sopra sé stesso per il browser non è una battuta. Un campo che l'utente ha
  // già toccato non serve: le sue battute hanno dato al sito il testo intero.
  let confermando = false;
  function conferma() {
    if (confermando) return;
    confermando = true;
    try { confermaTutti(); } finally { confermando = false; }
  }
  function confermaTutti() {
    for (const [el, valore] of daConfermare) {
      if (!el.isConnected || String(el.value || '') !== valore) { daConfermare.delete(el); continue; }
      if (occupato(el)) continue;
      try { el.setRangeText('', 0, valore.length); } catch (_) { continue; }
      scriviNelCampo(el, valore);
      if (String(el.value || '') !== valore) { el.value = valore; daConfermare.delete(el); }
    }
  }
  // Sul fuoco che arriva, subito: un clic su «Invia» lo dà al pulsante prima di partire.
  document.addEventListener('focusin', () => { if (daConfermare.size) conferma(); }, true);
  document.addEventListener('focusout', (e) => { if (daConfermare.size && !e.relatedTarget) setTimeout(conferma, 0); }, true);
  window.addEventListener('focus', () => { if (daConfermare.size) setTimeout(conferma, 0); });

  // --- Il ritorno negli editor (#2378.2) ----------------------------------------------------------------------------
  // Editor → { valore, firma, voce, giri, dal }: abbinato, vuoto, in attesa che la bozza del sito arrivi prima.
  const inAttesa = new Map();
  // Editor → { nostro, c, oss, fine }: scritto da Filo; una bozza del sito che arriva dopo lo toglie.
  const vegliati = new Map();
  // Editor → il testo di Filo da togliere, appena nessuno scrive altrove.
  const daTogliere = new Map();
  let giroEditor = null;
  let scrivendo = false;
  // L'ultimo tasto o clic dell'utente: una scrittura di Filo in corso si ferma, e il fuoco resta dove l'ha messo lui.
  let ultimaMano = 0;
  const mano = (e) => { if (e.isTrusted) ultimaMano = Date.now(); };
  for (const t of ['keydown', 'pointerdown', 'paste', 'drop', 'compositionstart']) window.addEventListener(t, mano, true);

  const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

  function selezioneDi(el) {
    const radice = el.getRootNode();
    return (radice && typeof radice.getSelection === 'function' && radice.getSelection()) || window.getSelection();
  }

  function selezionaTutto(el) {
    const r = document.createRange();
    r.selectNodeContents(el);
    const sel = selezioneDi(el);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  // Il tratto [da, a) del testo semplice, nella pagina. Un estremo su un a capo prende il confine fra i due blocchi.
  function intervallo(el, da, a) {
    const pezzi = [];
    testoEditor(el, pezzi);
    const nelNodo = (p, k) => {
      const raw = p.nodo.nodeValue;
      for (let i = 0, visti = 0; i < raw.length; i++) {
        if (visti === k) return i;
        if (raw[i] !== '\u200b' && raw[i] !== '\ufeff') visti++;
      }
      return raw.length;
    };
    const i = pezzi.findIndex((p) => p.a > da);
    const f = pezzi.findIndex((p) => p.a >= a);
    if (i < 0) return null;
    const r = document.createRange();
    if (pezzi[i].da <= da) r.setStart(pezzi[i].nodo, nelNodo(pezzi[i], da - pezzi[i].da));
    else if (i > 0) r.setStart(pezzi[i - 1].nodo, pezzi[i - 1].nodo.nodeValue.length);
    else r.setStart(pezzi[i].nodo, 0);
    const fine = f < 0 ? pezzi[pezzi.length - 1] : pezzi[f];
    if (f < 0) r.setEnd(fine.nodo, fine.nodo.nodeValue.length);
    else r.setEnd(fine.nodo, fine.da <= a ? nelNodo(fine, a - fine.da) : 0);
    return r;
  }

  // Come lo scrive l'utente: un incolla, che gli editor che tengono il testo da sé prendono; se non lo prende nessuno,
  // una battuta.
  function incolla(el, testo) {
    const dt = new DataTransfer();
    dt.setData('text/plain', testo);
    return !el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true, composed: true }));
  }
  function batti(el, testo) {
    (el.ownerDocument || document).execCommand('insertText', false, testo);
    return false;
  }

  function lasciaFuoco(el, prima, dal) {
    console.log('DBG lascia', ultimaMano > dal, attivo() && attivo().id, prima && prima.tagName);
    if (ultimaMano > dal) return;
    const a = attivo();
    if (a !== el && !(a && el.contains(a))) return;
    if (prima && prima !== el && prima.isConnected && prima !== document.body) { try { prima.focus({ preventScroll: true }); } catch (_) {} } else el.blur();
  }

  async function scriviEditor(el, c) {
    scrivendo = true;
    const prima = attivo();
    const dal = Date.now();
    let scritto = false;
    try {
      for (const modo of [incolla, batti]) {
        if (ultimaMano > dal || !el.isConnected || /\S/.test(testoEditor(el))) break;
        rimettendo = true;
        try { el.focus({ preventScroll: true }); selezionaTutto(el); } catch (_) {} finally { rimettendo = false; }
        // La selezione arriva all'editor col suo evento, dopo.
        await pausa(40);
        if (ultimaMano > dal || !el.isConnected || /\S/.test(testoEditor(el))) break;
        let preso = false;
        rimettendo = true;
        try { preso = modo(el, c.valore); scritto = true; } catch (_) {} finally { rimettendo = false; }
        // Chi ha preso l'incolla può scrivere dopo: lo si aspetta un po' prima di battere, o il testo verrebbe doppio.
        for (let t = 0; t < (preso ? 400 : 150) && !/\S/.test(testoEditor(el)); t += 50) await pausa(50);
        if (/\S/.test(testoEditor(el))) break;
      }
      lasciaFuoco(el, prima, dal);
      const adesso = scritto && el.isConnected ? testoEditor(el) : '';
      // Non l'ha preso: il testo resta sul disco per la prossima volta.
      if (!/\S/.test(adesso)) return;
      segue(el, adesso, c.firma);
      veglia(el, adesso, c);
    } finally {
      scrivendo = false;
      programmaEditor();
    }
  }

  async function togliNostro(el, nostro) {
    scrivendo = true;
    const prima = attivo();
    const dal = Date.now();
    try {
      let d = R.dopoIlSito(nostro, testoEditor(el));
      if (d.esito !== 'togli') return;
      rimettendo = true;
      try { el.focus({ preventScroll: true }); } catch (_) {} finally { rimettendo = false; }
      await pausa(40);
      d = R.dopoIlSito(nostro, testoEditor(el));
      if (d.esito !== 'togli' || ultimaMano > dal || !el.isConnected) return;
      const r = intervallo(el, d.da, d.a);
      if (!r) return;
      rimettendo = true;
      try { const sel = selezioneDi(el); sel.removeAllRanges(); sel.addRange(r); } catch (_) {} finally { rimettendo = false; }
      await pausa(40);
      if (ultimaMano > dal || !el.isConnected) return;
      rimettendo = true;
      try { (el.ownerDocument || document).execCommand('delete', false); } catch (_) {} finally { rimettendo = false; }
      await pausa(100);
    } finally {
      lasciaFuoco(el, prima, dal);
      scrivendo = false;
      programmaEditor();
    }
  }

  function aspettaEditor(el, c) {
    c.dal = Date.now();
    inAttesa.set(el, c);
    programmaEditor();
  }

  // Un editor sparito prima della scrittura (la pagina l'ha ridisegnato) torna fra i testi da rimettere.
  function ritorna(c) {
    if (!segui || Date.now() >= fineAttesa) return;
    rimasti.push(c.voce);
    osserva();
    if (!prossimo) prossimo = setTimeout(rimetti, 150);
  }

  // Nel frattempo è comparso un altro editor uguale (un secondo commento aperto): non si sa più quale fosse.
  function unico(el, chiave) {
    for (const x of tuttiICampi(document)) if (x !== el && eEditor(x) && chiaveEditor(firmaDi(x)) === chiave) return false;
    return true;
  }

  function veglia(el, nostro, c) {
    smettiVeglia(el);
    const v = { nostro, c, oss: null, fine: null };
    vegliati.set(el, v);
    try {
      v.oss = new MutationObserver(() => guardaVeglia(el));
      v.oss.observe(el, { childList: true, subtree: true, characterData: true });
    } catch (_) {}
    v.fine = setTimeout(() => smettiVeglia(el), VEGLIA_MS);
    programmaEditor();
  }

  function smettiVeglia(el) {
    const v = vegliati.get(el);
    if (!v) return;
    vegliati.delete(el);
    try { if (v.oss) v.oss.disconnect(); } catch (_) {}
    clearTimeout(v.fine);
  }

  // Cambiato mentre l'utente non ci scrive è il sito. Appena dopo un suo tasto o clic (un «Invia» che svuota l'editor)
  // è l'utente: il testo è suo, e svuotato se ne va anche dal disco.
  function guardaVeglia(el) {
    const v = vegliati.get(el);
    if (!v || rimettendo) return;
    const d = R.dopoIlSito(v.nostro, el.isConnected ? testoEditor(el) : '');
    if (d.esito === 'resta') return;
    smettiVeglia(el);
    if (Date.now() - ultimaMano < MANO_MS) return;
    if (d.esito === 'ritenta') {
      // Svuotato dal sito: dal disco non se ne va, e torna se l'editor resta vuoto.
      seguiti.delete(el);
      if (++v.c.giri <= TENTATIVI) aspettaEditor(el, v.c);
      return;
    }
    if (d.esito === 'togli') { daTogliere.set(el, v.nostro); programmaEditor(); }
  }

  function programmaEditor() {
    if (!giroEditor && segui && (inAttesa.size || daTogliere.size || vegliati.size)) giroEditor = setTimeout(giraEditor, PASSO_EDITOR_MS);
  }

  function giraEditor() {
    giroEditor = null;
    if (!segui) return;
    for (const [el, v] of [...vegliati]) {
      if (el.isConnected) continue;
      smettiVeglia(el);
      if (++v.c.giri <= TENTATIVI) ritorna(v.c);
    }
    const ora = Date.now();
    for (const [el, c] of [...inAttesa]) {
      if (!el.isConnected) { inAttesa.delete(el); ritorna(c); continue; }
      // La bozza del sito, o l'utente, è arrivata prima: Filo non tocca niente.
      if (/\S/.test(testoEditor(el))) { inAttesa.delete(el); continue; }
      if (scrivendo || ora - c.dal < ATTESA_EDITOR_MS || occupato(el)) continue;
      inAttesa.delete(el);
      if (!unico(el, c.chiave)) continue;
      scriviEditor(el, c);
    }
    for (const [el, nostro] of [...daTogliere]) {
      if (!el.isConnected || R.dopoIlSito(nostro, testoEditor(el)).esito !== 'togli') { daTogliere.delete(el); continue; }
      if (scrivendo || occupato(el)) continue;
      daTogliere.delete(el);
      togliNostro(el, nostro);
    }
    programmaEditor();
  }

  function rimetti() {
    prossimo = null;
    if (!segui || !rimasti.length) { fermaAttesa(); return; }
    const presenti = [];
    const campi = [];
    // L'ordine si conta in un giro solo, per radice: un campo alla volta costerebbe un giro della pagina ciascuno.
    const contati = new Map();
    const chiaviEditor = new Map();
    for (const el of tuttiICampi(document)) {
      const tag = tagDi(el);
      const tipo = tipoDi(el);
      let radice = null;
      try { radice = el.getRootNode(); } catch (_) {}
      const perRadice = contati.get(radice) || new Map();
      contati.set(radice, perRadice);
      const ordine = perRadice.get(`${tag}|${tipo}`) || 0;
      perRadice.set(`${tag}|${tipo}`, ordine + 1);
      const ed = tag === R.EDITOR;
      const v = valoreDi(el);
      const libero = !seguiti.has(el) && !inAttesa.has(el) && !vegliati.has(el) && (ed ? !/\S/.test(v) : v === '');
      if (!ed && !libero) continue;
      const firma = R.firmaPulita({ tag, tipo, id: el.id || '', nome: nomeDi(el), etichetta: etichettaDi(el), ordine });
      if (!firma) continue;
      if (ed) chiaviEditor.set(chiaveEditor(firma), (chiaviEditor.get(chiaveEditor(firma)) || 0) + 1);
      if (!libero) continue;
      presenti.push({ firma, indice: campi.length });
      campi.push(el);
    }
    if (!presenti.length) return;
    // Solo i campi abbinati passano il controllo intero (segreti, ricerca, aspetto): è il pezzo che costa.
    const fatti = R.abbina(rimasti, presenti).filter((f) => {
      const el = campi[f.indice];
      if (!eEditor(el)) return idoneo(el);
      return chiaviEditor.get(chiaveEditor(presenti[f.indice].firma)) === 1
        && salvatiEditor.get(chiaveEditor(R.firmaPulita(rimasti[f.da].firma))) === 1 && idoneo(el);
    });
    for (const { indice, valore, da } of fatti) {
      const el = campi[indice];
      // Un editor aspetta vuoto un momento: la bozza del sito, se c'è, arriva prima e Filo non scrive.
      if (eEditor(el)) {
        aspettaEditor(el, { valore, firma: R.firmaPulita(rimasti[da].firma), chiave: chiaveEditor(presenti[indice].firma), voce: rimasti[da], giri: 0 });
        continue;
      }
      scriviNelCampo(el, valore);
      // Il testo rimesso è ancora dell'utente: resta seguito con la firma con cui è stato tenuto, che così si aggiorna.
      segue(el, String(el.value || ''), R.firmaPulita(rimasti[da].firma));
    }
    const usati = new Set(fatti.map((f) => f.da));
    rimasti = rimasti.filter((_, i) => !usati.has(i));
    if (!rimasti.length) fermaAttesa();
  }

  function fermaAttesa() {
    if (osservatore) { try { osservatore.disconnect(); } catch (_) {} osservatore = null; }
    rimasti = [];
  }

  function osserva() {
    if (osservatore) return;
    try {
      osservatore = new MutationObserver(() => {
        if (Date.now() > fineAttesa) { fermaAttesa(); return; }
        if (!prossimo) prossimo = setTimeout(rimetti, 150);
      });
      osservatore.observe(document.documentElement, { childList: true, subtree: true });
    } catch (_) {}
    setTimeout(() => { if (Date.now() >= fineAttesa) fermaAttesa(); }, Math.max(0, fineAttesa - Date.now()) + 50);
  }

  async function nascita() {
    const r = await send({ fase: 'leggi' });
    if (!r || r.segui === false) { smetti(); return; }
    rimasti = (Array.isArray(r.campi) ? r.campi : []).filter((c) => c && c.firma && typeof c.valore === 'string' && c.valore);
    if (!rimasti.length) return;
    for (const c of rimasti) {
      const f = R.firmaPulita(c.firma);
      if (f && f.tag === R.EDITOR) salvatiEditor.set(chiaveEditor(f), (salvatiEditor.get(chiaveEditor(f)) || 0) + 1);
    }
    const parti = () => {
      fineAttesa = Date.now() + ATTESA_CAMPI_MS;
      rimetti();
      if (rimasti.length) osserva();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', parti, { once: true });
    else parti();
  }

  window.addEventListener('input', onInput, true);
  window.addEventListener('beforeinput', onInput, true);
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
