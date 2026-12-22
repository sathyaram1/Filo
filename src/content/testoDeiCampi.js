// Il testo scritto nei campi dei siti che non si perde (#2378): segue i campi e gli editor dove scrive l'utente e, alla
// nascita della pagina, rimette nei vuoti quello che il main ha tenuto. Se e cosa tenere lo decide il main; mai password,
// carte, codici, ricerche, moduli d'accesso, documenti. Regole: src/shared/testoDeiCampi.js.

(function (global) {
  'use strict';
  if (global.SN_TESTO_CAMPI_PAGINA) return;
  if (!/^https?:$/.test(location.protocol)) return;
  const R = global.SN_TESTO_CAMPI;
  const S = global.SN_CAMPI_SEGRETI;
  const E = global.SN_EDITOR_SITO;
  const chrome = global.chrome;
  if (!R || !S || !E || !chrome || !chrome.runtime) return;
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
  // Un cambio dell'editor entro tanto da un gesto dell'utente che può averlo causato è opera sua; dopo un invio di più,
  // perché il sito svuota quando il server risponde.
  const MANO_MS = 1500;
  const INVIO_MS = 15000;
  // Quanto testo sopra un editor si guarda per ritrovare quello che c'era: in una chat, i messaggi arrivati dopo.
  const SOPRA_LETTERE = 20000;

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

  const { eRadice, radice: radiceEditor, testo: testoEditor, intervallo } = E;
  const pieno = (el) => /\S/.test(testoEditor(el));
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
  // pagina, fatto di un editor per paragrafo, o dentro un editor di codice. I paragrafi hanno tutti sopra la stessa cosa;
  // i commenti aperti sotto più post, ognuno il suo.
  function sembraUnDocumento(el) {
    if (E.diCodice(el) || el.closest('[role="document"]')) return true;
    const r = el.getBoundingClientRect();
    if (r.height >= Math.max(400, innerHeight * 0.5) && r.width >= Math.max(400, innerWidth * 0.4)) return true;
    let mio = null;
    let p = el.parentElement;
    for (let i = 0; p && i < 3; i++, p = p.parentElement) {
      const radici = [...p.querySelectorAll('[contenteditable]')].filter(eRadice);
      if (radici.length < 3) continue;
      mio ??= contestoDi(el);
      const qui = radici.indexOf(el);
      let uguali = 1;
      for (const x of radici.slice(Math.max(0, qui - 6), qui + 7)) {
        if (x !== el && R.stesseParole(mio, contestoDi(x)) && ++uguali >= 3) return true;
      }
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
      const testo = testoEditor(el);
      if (Segreti.editorSegreto(el, testo)) return false;
      // La regola delle caselle di ricerca, letta come per una casella di una riga.
      const Ric = global.SN_RICERCA_CAMPO;
      if (Ric && Ric.eRicerca({ ...Ric.trattiDi(el), tag: 'INPUT', tipo: 'text', nome: '', etichetta: etichettaDi(el), lunghezza: testo.trim().length })) return false;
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

  // Il testo che precede la casella, dal più vicino, salendo finché basta (#2378.1): fra più caselle con lo stesso nome
  // dice a quale messaggio rispondeva. Mai il testo dei campi, dei pulsanti o di Filo.
  // `tetto` più largo: tutto il testo che precede nel riquadro dove basta, non oltre (la lista delle altre conversazioni).
  const NON_CONTESTO = 'input, textarea, select, option, button, script, style, noscript, template, [data-sn-ui]';
  function contestoDi(el, tetto = R.CONTESTO_LETTERE) {
    const nodi = tetto > R.CONTESTO_LETTERE ? 5000 : 500;
    const pezzi = [];
    let lettere = 0;
    let ref = el;
    for (let livello = 0; livello < 16 && lettere < R.CONTESTO_LETTERE; livello++) {
      const su = ref.parentNode;
      if (!su || su.nodeType === 9) break;
      try {
        const w = document.createTreeWalker(su, NodeFilter.SHOW_TEXT);
        w.currentNode = ref;
        for (let t = w.previousNode(), giri = 0; t && giri < nodi && lettere < tetto; t = w.previousNode(), giri++) {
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
  function nomiDi(campi) {
    return new Map(campi.map((x) => [x, { tag: tagDi(x), tipo: tipoDi(x), id: x.id || '', nome: nomeDi(x), etichetta: etichettaDi(x) }]));
  }
  function solaDi(el, nomi, nata) {
    const mio = nomi.get(el);
    return mio ? R.solaFra(mio, [...nomi.values()].filter((x) => x !== mio), nata) : '';
  }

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
    return R.firmaPulita({
      tag, tipo, id: el.id || '', nome: nomeDi(el), etichetta: etichettaDi(el), ordine, contesto: contestoDi(el),
      sola: solaDi(el, nomiDi(tuttiICampi(document)), aperta(el)),
    });
  }

  // La firma per l'abbinamento: contesto, gemelle e testo sopra costano un giro nella pagina, e si calcolano solo se li
  // chiede. `pagina` { tutti, nomi } è la fotografia comune a chi ne fa più d'una.
  function firmaPigra(el, ordine, pagina) {
    const firma = R.firmaPulita({ tag: tagDi(el), tipo: tipoDi(el), id: el.id || '', nome: nomeDi(el), etichetta: etichettaDi(el), ordine });
    if (!firma) return null;
    const pigro = (k, fai) => { let v = null; Object.defineProperty(firma, k, { enumerable: true, get: () => (v ??= fai()) }); };
    pigro('contesto', () => R.contestoPulito(contestoDi(el)));
    pigro('sola', () => solaDi(el, (pagina.nomi ??= nomiDi(pagina.tutti)), false));
    if (eEditor(el)) pigro('sopra', () => contestoDi(el, SOPRA_LETTERE));
    return firma;
  }
  const fotoPagina = () => ({ tutti: tuttiICampi(document), nomi: null });
  function haGemello(el, pagina) {
    const io = firmaPigra(el, 0, pagina);
    return pagina.tutti.some((x) => x !== el && eEditor(x) && R.gemelli(io, firmaPigra(x, 0, pagina)));
  }
  const paginaQui = () => R.chiavePagina(location.href);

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
    const c = seguiti.get(el);
    if (c) {
      // Ricominciato da vuoto è un testo nuovo: in una chat, dopo l'invio, sopra ci sono altri messaggi.
      if (typeof c.ultimo === 'string' && !/\S/.test(c.ultimo)) {
        c.firma = firmaDi(el) || c.firma;
        c.ultimo = null;
      }
      return c;
    }
    const firma = data || firmaDi(el);
    if (!firma) return null;
    const s = { firma, ultimo, pagina: paginaQui() };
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
    const qui = paginaQui();
    for (const [el, s] of seguiti) {
      if (!el.isConnected) {
        seguiti.delete(el);
        if (eEditor(el) && sparito(el, s, qui)) campi.push({ firma: s.firma, valore: '' });
        continue;
      }
      const v = valoreDi(el);
      if (v === s.ultimo) continue;
      const vuoto = !/\S/.test(v);
      // Il sito ha svuotato da sé quello che aveva messo da sé: il testo tenuto non c'entra, e aspetta ancora.
      if (vuoto && s.voce && !suo(el)) { seguiti.delete(el); ritorna(s.voce); continue; }
      s.ultimo = v;
      // Svuotato da un cambio di conversazione (l'indirizzo è un altro): il testo resta alla sua, e qui non si toglie
      // quello che la nuova ha già.
      const da = s.pagina;
      s.pagina = qui;
      if (vuoto && da !== qui) { if (inviato(el, true)) partitoDa(da, s.firma); continue; }
      // Un numero di carta scritto in un campo qualunque lo diventa solo a metà: il campo si riguarda a ogni spedizione.
      let segreto = true;
      try { segreto = eEditor(el) ? Segreti.editorSegreto(el, v) : Segreti.campoSegreto(el); } catch (_) {}
      campi.push({ firma: s.firma, valore: segreto ? '' : v });
    }
    if (!seguiti.size && controllo) { clearInterval(controllo); controllo = null; }
    // Anche senza niente di nuovo: la chiusura della scheda che aspetta questo testo deve sapere che non c'è altro.
    if (campi.length || eraSospeso) send({ fase: 'scrivi', campi }).then(dopoScrittura);
  }

  const partitoDa = (pagina, firma) => send({ fase: 'partito', pagina, firme: [firma] });

  // Un editor seguito che non c'è più: vero se il suo messaggio è partito da questa pagina. Se il sito l'ha solo
  // ridisegnato si segue quello nuovo, o l'invio da lì lascerebbe il testo sul disco.
  function sparito(el, s, qui) {
    const v = testoEditor(el) || s.ultimo || '';
    const nuovo = /\S/.test(v) && tuttiICampi(document).find((x) => eEditor(x) && !seguiti.has(x) && testoEditor(x) === v);
    if (nuovo) {
      Object.assign(segue(nuovo, s.ultimo, s.firma) || {}, { voce: s.voce, pagina: s.pagina });
      if (invii.has(el)) invii.set(nuovo, invii.get(el));
      return false;
    }
    if (inviato(el, s.pagina !== qui)) {
      if (s.pagina === qui) return true;
      partitoDa(s.pagina, s.firma);
    } else if (s.voce) ritorna(s.voce);
    return false;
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

  // --- L'invio da un editor (#2378.2) -------------------------------------------------------------------------------
  // Un editor non ha un modulo che parte: che il messaggio è andato lo dice quello che il sito gli fa dopo un Invio o un
  // clic su un pulsante lì accanto (lo svuota, lo chiude, ne mette uno nuovo). Editor → { quando, certo }: `certo` se il
  // gesto dice da sé che manda; solo allora vale anche con l'indirizzo cambiato, che può essere un'altra conversazione.
  const invii = new WeakMap();
  const inviato = (el, certo = false) => {
    const i = invii.get(el);
    return !!i && Date.now() - i.quando < INVIO_MS && (i.certo || !certo);
  };
  const CONTROLLO = 'button, a, label, summary, select, [onclick], [tabindex="0"], input:is([type="submit"], [type="button"], [type="image"], [type="checkbox"], [type="radio"]), '
    + ['button', 'link', 'menuitem', 'tab', 'option', 'checkbox', 'switch', 'radio'].map((r) => `[role="${r}"]`).join(', ');
  // Un collegamento porta altrove, e questi aprono, scelgono o accendono qualcosa: nessuno manda.
  const NON_MANDA = 'label, summary, select, [aria-haspopup]:not([aria-haspopup="false"]), [aria-expanded], [aria-pressed], [role="tab"], [role="link"], '
    + '[role="menuitem"], [role="option"], [role="checkbox"], [role="switch"], [role="radio"], [type="checkbox"], [type="radio"], '
    + 'a[href]:not([href=""], [href^="#"], [href^="javascript:"])';
  const MANDA = /invia|pubblica|rispondi|commenta|\b(send|post|reply|comment|submit|tweet|publish)\b|enviar|publicar|responder|comentar|envoyer|publier|r[ée]pondre|senden|posten|antworten|kommentieren/i;
  const RINUNCIA = /^[\s×✕✖✗x]*$|annull|chiud|scart|elimin|indietro|cancel|\b(close|discard|dismiss|delete|back)\b|abbrech|schlie(ß|ss)|verwerf|fermer|annul|supprim|cerrar|descart|fechar/i;
  // Il testo attorno a editor e pulsante oltre cui non stanno più nello stesso riquadro: in mezzo c'è un altro post.
  const ACCANTO_LETTERE = 400;

  // Quello che l'utente ha premuto, se fa qualcosa: un clic sul testo della pagina no.
  function premuto(e) {
    let p = [];
    try { p = e.composedPath(); } catch (_) {}
    for (const n of p) {
      if (n.nodeType !== 1) continue;
      if (eRadice(n)) return null;
      if (n.matches(CONTROLLO)) return n;
    }
    try { return p[0] && p[0].nodeType === 1 && getComputedStyle(p[0]).cursor === 'pointer' ? p[0] : null; } catch (_) { return null; }
  }

  function segnaInvio(e) {
    if (e.type === 'keydown') {
      if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.isComposing || e.keyCode === 229) return;
      const el = radiceEditor(bersaglio(e));
      if (el) invii.set(el, { quando: Date.now(), certo: true });
      return;
    }
    const c = premuto(e);
    if (!c) return;
    const detto = `${c.getAttribute('aria-label') || c.getAttribute('title') || c.value || c.textContent || ''}`.trim().slice(0, 80);
    // Un pulsante con la sola icona non dice niente di sé: conta per dove sta.
    const rinuncia = !!detto && RINUNCIA.test(detto);
    for (const el of seguiti.keys()) {
      if (!eEditor(el)) continue;
      if (rinuncia || c.closest(NON_MANDA)) { invii.delete(el); continue; }
      const comune = e.composedPath().find((n) => n.nodeType === 1 && n.contains(el));
      if (!comune || comune.textContent.length - el.textContent.length > ACCANTO_LETTERE) continue;
      const delModulo = !!(c.form && c.type === 'submit' && c.form.contains(el));
      invii.set(el, { quando: Date.now(), certo: delModulo || MANDA.test(detto) });
    }
  }

  // Lo svuotamento si legge subito: molte chat, appena inviato, cambiano indirizzo, e il testo resterebbe sul disco della
  // pagina di partenza.
  function dopoUnInvio(e) {
    if (!e.isTrusted || !seguiti.size || (e.type !== 'click' && e.key !== 'Enter')) return;
    segnaInvio(e);
    setTimeout(manda, 60);
  }
  for (const tipo of ['keydown', 'click']) window.addEventListener(tipo, dopoUnInvio, true);

  // L'ultimo gesto che può aver cambiato un editor: scriverci o cliccarci dentro, Invio, un controllo della pagina.
  let azione = { quando: 0, editor: null };
  function segnaAzione(e) {
    const editor = radiceEditor(bersaglio(e));
    if (editor || (e.type === 'keydown' && e.key === 'Enter') || ((e.type === 'pointerdown' || e.key === ' ') && premuto(e))) {
      azione = { quando: Date.now(), editor };
    }
  }
  const agito = (el) => Date.now() - azione.quando < MANO_MS && (!azione.editor || azione.editor === el);
  const suo = (el) => inviato(el) || agito(el);

  // Un editor scartato non si rimisura a ogni tasto: un documento ne riceve migliaia.
  const scartati = new WeakMap();

  function onInput(e) {
    if (!segui || rimettendo) return;
    let el = bersaglio(e);
    if (el && el.nodeType === 1 && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) {
      if (e.type !== 'input') return;
    } else {
      // Molti editor fermano l'input e scrivono da sé: di loro arriva solo il beforeinput, e di un incolla nemmeno quello.
      el = radiceEditor(el);
      if (!el) return;
      if (e.isTrusted) { inAttesa.delete(el); daTogliere.delete(el); smettiVeglia(el); invii.delete(el); }
      if (!seguiti.has(el) && scartati.get(el) > Date.now()) return;
    }
    // Lo scrive l'utente, o Filo per lui (Incolla, dettatura) nel campo dove sta: un valore messo dalla pagina no.
    if (!e.isTrusted && attivo() !== el) return;
    if (!seguiti.has(el) && !idoneo(el)) {
      if (eEditor(el)) scartati.set(el, Date.now() + 5000);
      return;
    }
    // Un incolla può non scrivere niente (un'immagine che diventa allegato): parte solo se il testo cambia.
    const incollato = e.type === 'paste' || e.type === 'drop';
    const s = segue(el, incollato ? valoreDi(el) : null);
    if (!s) return;
    s.voce = null;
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
  function onDatiModulo(e) { partiti(e.target); }

  // --- Il ritorno ---------------------------------------------------------------------------------------------------
  let rimasti = [];
  let rimettendo = false;
  let osservatore = null;
  let fineAttesa = 0;
  let prossimo = null;
  // La pagina a cui appartengono i `rimasti`: una chat cambia conversazione senza ricaricare.
  let letta = '';

  function tuttiICampi(radice, out = [], prof = 0) {
    try {
      for (const el of radice.querySelectorAll('input, textarea, [contenteditable]')) {
        if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || eRadice(el)) out.push(el);
      }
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
  function prestabile(forza, senzaFinestra = false) {
    if (!forza && !senzaFinestra && !document.hasFocus()) return false;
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
  // L'editor a cui il fuoco è prestato mentre Filo ci scrive: lui i suoi eventi li riceve, o il sito non prende il testo.
  let prestatoA = null;
  const dentro = (el, n) => !!n && !!n.nodeType && (n === el || el.contains(n));
  for (const tipo of ['focus', 'blur', 'focusin', 'focusout']) {
    window.addEventListener(tipo, (e) => {
      if (prestito || (prestatoA && e.target !== window && !dentro(prestatoA, bersaglio(e)))) e.stopImmediatePropagation();
    }, true);
  }
  // Quello che il prestito restituisce, per le caselle e per gli editor: il fuoco, il testo evidenziato (o il cursore in un
  // editor) e lo scorrimento.
  function fotoFuoco() {
    const prima = attivo();
    let pezzo = null;
    try {
      const s = document.getSelection();
      if (s && s.rangeCount && (!s.isCollapsed || (prima && prima.isContentEditable))) pezzo = s.getRangeAt(0).cloneRange();
    } catch (_) {}
    return { prima, pezzo, x: window.scrollX, y: window.scrollY, dal: Date.now(), finestra: document.hasFocus() };
  }
  function rendiFuoco({ prima, pezzo, x, y, finestra }, scorri = true) {
    try {
      const ora = attivo();
      const vera = prima && prima !== document.body && prima !== document.documentElement && prima.isConnected;
      if (vera) { if (ora !== prima) prima.focus({ preventScroll: true }); } else if (ora && ora !== document.body) ora.blur();
      const s = document.getSelection();
      // Senza la finestra a fuoco la selezione l'ha messa solo Filo.
      if (pezzo || !finestra) s.removeAllRanges();
      if (pezzo) s.addRange(pezzo);
      if (scorri && (window.scrollX !== x || window.scrollY !== y)) window.scrollTo(x, y);
    } catch (_) {}
  }
  function conPrestito(fai) {
    const f = fotoFuoco();
    prestito = true;
    try { fai(); rendiFuoco(f); } finally { prestito = false; }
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
    if (confermando || prestito || prestatoA || !daConfermare.size || !prestabile(forza)) return;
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

  // --- Il ritorno negli editor (#2378.2) ----------------------------------------------------------------------------
  // Editor → { valore, firma, voce, pagina, giri, dal, colFuoco }: abbinato, vuoto, in attesa che la bozza del sito arrivi
  // prima. `colFuoco`: senza la finestra a fuoco non ha preso il testo.
  const inAttesa = new Map();
  // Editor → { nostro, c, oss, fine }: scritto da Filo; una bozza del sito che arriva dopo lo toglie.
  const vegliati = new Map();
  // Editor → il testo di Filo da togliere, appena nessuno scrive altrove.
  const daTogliere = new Map();
  let giroEditor = null;
  let scrivendo = false;
  // L'ultimo tasto o clic dell'utente, ovunque: una scrittura di Filo in corso si ferma, e il fuoco resta dove l'ha messo.
  let ultimaMano = 0;
  let ultimaRotella = 0;
  const mano = (e) => { if (e.isTrusted) { ultimaMano = Date.now(); prestatoA = null; segnaAzione(e); } };
  for (const t of ['keydown', 'pointerdown', 'paste', 'drop', 'compositionstart']) window.addEventListener(t, mano, true);
  window.addEventListener('wheel', () => { ultimaRotella = Date.now(); }, { capture: true, passive: true });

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

  // Il fuoco in prestito a un editor dura qualche decimo di secondo, perché l'editor risponde dopo: { prima, dal, … } dice
  // cosa restituire. Restituito, chi aspettava (i campi da confermare) riprova.
  function prendiFuoco(el) {
    let pezzo = null;
    try {
      const s = document.getSelection();
      if (s && s.rangeCount && !s.isCollapsed) pezzo = s.getRangeAt(0).cloneRange();
    } catch (_) {}
    prestatoA = el;
    return { prima: attivo(), pezzo, x: window.scrollX, y: window.scrollY, dal: Date.now() };
  }
  function lasciaFuoco(el, f) {
    try {
      if (ultimaMano > f.dal || !dentro(el, attivo())) return;
      if (dentro(el, f.prima)) return;
      if (f.prima && f.prima.isConnected && f.prima !== document.body && f.prima !== document.documentElement) {
        try { f.prima.focus({ preventScroll: true }); } catch (_) {}
      } else el.blur();
      if (f.pezzo) { try { const s = document.getSelection(); s.removeAllRanges(); s.addRange(f.pezzo); } catch (_) {} }
      if (ultimaRotella < f.dal && (window.scrollX !== f.x || window.scrollY !== f.y)) window.scrollTo(f.x, f.y);
    } finally {
      prestatoA = null;
      scrivendo = false;
      conferma();
      programmaEditor();
    }
  }

  // Il fuoco è già lì, o si può prestare senza togliere niente a chi usa la pagina.
  const scrivibileOra = (el) => document.hasFocus() && (dentro(el, attivo()) || prestabile(false));

  // Un testo letto da un po' può essere stato tolto in Preferenze: si chiede di nuovo.
  async function ancoraTenuto(c) {
    if (Date.now() - c.letto < 5000) return true;
    const r = await send({ fase: 'leggi' });
    const v = r && Array.isArray(r.campi) && r.campi.find((x) => R.stessaFirma(x.firma, c.firma));
    if (!v) return false;
    c.valore = v.valore;
    c.letto = Date.now();
    return true;
  }

  async function scriviEditor(el, c) {
    scrivendo = true;
    if (!(await ancoraTenuto(c))) { scrivendo = false; programmaEditor(); return; }
    if (!scrivibileOra(el) || c.pagina !== paginaQui()) { scrivendo = false; aspettaEditor(el, c); return; }
    const f = prendiFuoco(el);
    const { dal } = f;
    let scritto = false;
    const smette = () => ultimaMano > dal || !el.isConnected || c.pagina !== paginaQui() || /\S/.test(testoEditor(el));
    try {
      for (const modo of [incolla, batti]) {
        if (smette()) break;
        rimettendo = true;
        try { el.focus({ preventScroll: true }); selezionaTutto(el); } catch (_) {} finally { rimettendo = false; }
        // La selezione arriva all'editor col suo evento, dopo.
        await pausa(40);
        // Una battuta va dove sta il fuoco: se la pagina l'ha spostato, finirebbe in un altro campo.
        if (smette() || !dentro(el, attivo())) break;
        let preso = false;
        rimettendo = true;
        try { preso = modo(el, c.valore); scritto = true; } catch (_) {} finally { rimettendo = false; }
        // Chi ha preso l'incolla può scrivere dopo: lo si aspetta un po' prima di battere, o il testo verrebbe doppio.
        for (let t = 0; t < (preso ? 400 : 150) && !/\S/.test(testoEditor(el)); t += 50) await pausa(50);
        if (/\S/.test(testoEditor(el))) break;
      }
      const adesso = el.isConnected ? testoEditor(el) : '';
      if (!scritto) {
        // Fermato prima di scrivere: da un clic o da un'altra conversazione si aspetta ancora, da un sito che si riprende
        // il fuoco solo poche volte.
        if (!/\S/.test(adesso) && (ultimaMano > dal || c.pagina !== paginaQui() || ++c.giri <= TENTATIVI)) aspettaEditor(el, c);
        return;
      }
      // Non l'ha preso: il testo resta sul disco per la prossima volta.
      if (!/\S/.test(adesso)) return;
      segue(el, adesso, c.firma);
      veglia(el, adesso, c);
    } finally { lasciaFuoco(el, f); }
  }

  async function togliNostro(el, nostro) {
    scrivendo = true;
    const f = prendiFuoco(el);
    const { dal } = f;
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
      if (ultimaMano > dal || !el.isConnected || !dentro(el, attivo())) return;
      rimettendo = true;
      try { (el.ownerDocument || document).execCommand('delete', false); } catch (_) {} finally { rimettendo = false; }
      await pausa(100);
    } finally { lasciaFuoco(el, f); }
  }

  function aspettaEditor(el, c) {
    c.dal = Date.now();
    inAttesa.set(el, c);
    programmaEditor();
  }

  // Un editor sparito prima della scrittura (la pagina l'ha ridisegnato), o passato a un'altra conversazione: il testo
  // torna fra i rimasti, che prima di tornare si rileggono per la pagina di adesso.
  function ritorna(c) {
    if (!segui) return;
    rimasti.push(c.voce);
    if (Date.now() >= fineAttesa) return;
    osserva();
    if (!prossimo) prossimo = setTimeout(rimetti, 150);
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
      if (!el.isConnected || c.pagina !== paginaQui()) { inAttesa.delete(el); ritorna(c); continue; }
      // La bozza del sito, o l'utente, è arrivata prima: Filo non tocca niente.
      if (/\S/.test(testoEditor(el))) { inAttesa.delete(el); continue; }
      if (scrivendo || ora - c.dal < ATTESA_EDITOR_MS || !scrivibileOra(el)) continue;
      inAttesa.delete(el);
      // Nel frattempo è comparso un altro editor uguale (un secondo commento aperto): non si sa più quale fosse.
      if (haGemello(el)) { rimasti.push(c.voce); continue; }
      scriviEditor(el, c);
    }
    for (const [el, nostro] of [...daTogliere]) {
      if (!el.isConnected || R.dopoIlSito(nostro, testoEditor(el)).esito !== 'togli') { daTogliere.delete(el); continue; }
      if (scrivendo || !scrivibileOra(el)) continue;
      daTogliere.delete(el);
      togliNostro(el, nostro);
    }
    programmaEditor();
  }

  function onSubmit(e) {
    conferma(true);
    const form = e.target;
    setTimeout(() => { if (!e.defaultPrevented) partiti(form); }, 0);
  }

  // La casella nascosta finché non la si apre (la risposta a un messaggio) torna quando la si apre o ci si entra.
  function suApertura(e) {
    if (!rimasti.length || !e.isTrusted || prestito || prestatoA) return;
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
      letta = paginaQui();
      const r = await send({ fase: 'leggi' });
      chiedendo = false;
      if (!r) return;
      if (r.segui === false) { smetti(); rimasti = []; fermaAttesa(); return; }
      const vivi = Array.isArray(r.campi) ? r.campi : [];
      rimasti = rimasti.map((x) => vivi.find((c) => R.stessaFirma(c.firma, x.firma))).filter(Boolean);
      fatti = abbinati();
    }
    for (const { el, valore, da } of fatti) {
      // Un editor aspetta vuoto un momento: la bozza del sito, se c'è, arriva prima e Filo non scrive.
      if (eEditor(el)) {
        aspettaEditor(el, { valore, firma: R.firmaPulita(rimasti[da].firma), voce: rimasti[da], pagina: letta, letto: Date.now(), giri: 0 });
        continue;
      }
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
    const tutti = tuttiICampi(document);
    let nomi = null;
    for (const el of tutti) {
      const tag = tagDi(el);
      const tipo = tipoDi(el);
      let radice = null;
      try { radice = el.getRootNode(); } catch (_) {}
      const perRadice = contati.get(radice) || new Map();
      contati.set(radice, perRadice);
      const ordine = perRadice.get(`${tag}|${tipo}`) || 0;
      perRadice.set(`${tag}|${tipo}`, ordine + 1);
      if (seguiti.has(el) || inAttesa.has(el) || vegliati.has(el)) continue;
      const v = valoreDi(el);
      if (eEditor(el) ? /\S/.test(v) : v !== '') continue;
      const firma = R.firmaPulita({ tag, tipo, id: el.id || '', nome: nomeDi(el), etichetta: etichettaDi(el), ordine });
      if (!firma) continue;
      // Contesto e gemelle costano un giro nella pagina: si calcolano solo se l'abbinamento li chiede.
      let contesto = null;
      let sola = null;
      Object.defineProperty(firma, 'contesto', { enumerable: true, get: () => (contesto ??= R.contestoPulito(contestoDi(el))) });
      Object.defineProperty(firma, 'sola', { enumerable: true, get: () => (sola ??= solaDi(el, (nomi ??= nomiDi(tutti)), false)) });
      presenti.push({ firma, indice: campi.length });
      campi.push(el);
    }
    // Solo i campi abbinati passano il controllo intero (segreti, ricerca, aspetto): è il pezzo che costa. Uno nascosto
    // resta fra i rimasti, e torna quando lo si apre.
    const uguali = (da) => {
      const k = chiaveEditor(R.firmaPulita(rimasti[da].firma));
      return rimasti.filter((x) => { const f = R.firmaPulita(x.firma); return f && f.tag === R.EDITOR && chiaveEditor(f) === k; }).length;
    };
    return R.abbina(rimasti, presenti).map(({ indice, valore, da }) => ({ el: campi[indice], valore, da }))
      .filter((f) => idoneo(f.el) && (!eEditor(f.el) || (uguali(f.da) === 1 && !haGemello(f.el))));
  }

  function fermaAttesa() {
    if (osservatore) { try { osservatore.disconnect(); } catch (_) {} osservatore = null; }
  }

  // Per un po' la pagina che si disegna (campi nuovi, caselle che si aprono) si guarda tutta; dopo restano il clic e il
  // fuoco, che dicono quando l'utente apre una casella.
  function osserva() {
    if (osservatore) return;
    try {
      osservatore = new MutationObserver(() => {
        if (Date.now() > fineAttesa) { fermaAttesa(); return; }
        if (!prossimo) prossimo = setTimeout(rimetti, 150);
      });
      osservatore.observe(document.documentElement, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['style', 'class', 'hidden', 'open'],
      });
    } catch (_) {}
    setTimeout(() => { if (Date.now() >= fineAttesa) fermaAttesa(); }, Math.max(0, fineAttesa - Date.now()) + 50);
  }

  async function nascita() {
    letta = paginaQui();
    const r = await send({ fase: 'leggi' });
    if (!r || r.segui === false) { smetti(); return; }
    rimasti = (Array.isArray(r.campi) ? r.campi : []).filter((c) => c && c.firma && typeof c.valore === 'string' && c.valore);
    if (!rimasti.length) return;
    const parti = () => {
      fineAttesa = Date.now() + ATTESA_CAMPI_MS;
      rimetti(true);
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
