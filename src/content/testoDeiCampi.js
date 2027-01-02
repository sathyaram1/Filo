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
  const F = global.SN_FIRMA_CAMPI;
  const SCRITTO = global.SN_TESTO_SCRITTO;
  const chrome = global.chrome;
  if (!R || !S || !E || !F || !SCRITTO || !chrome || !chrome.runtime) return;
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
  const MANO_VALE_MS = 3000;
  const INVIO_MS = 15000;
  // Una richiesta riuscita vale anche se arriva molto dopo il gesto: un allegato pesante.
  const PROVA_MS = 10 * 60 * 1000;
  // Un testo cambiato dal sito si guarda solo quando è fermo da tanto: chi apre un'altra conversazione nello stesso editor
  // mette la bozza prima dei messaggi.
  const DAL_SITO_MS = 1000;

  let Segreti = null;
  try {
    Segreti = S.crea(window, (t) => !!global.SN_GUARDIANO_STATICO?.cartaValida?.(t), { ricorda: true, etichette: S.etichette?.() || '' });
  } catch (_) { return; }

  let segui = true;
  // Scritto e non ancora spedito: il main lo sa, e la chiusura della scheda aspetta.
  let sospeso = false;
  // Campo → { firma, ultimo, segreto, fuori, pagina, voce, mano, sito }: `ultimo` il valore già spedito, o taciuto se
  // `segreto`; `fuori` se il main non l'ha tenuto (un tetto);
  // `voce` il testo tenuto quando nel campo c'è quello del sito; `mano` l'ora dell'ultima scrittura dell'utente non ancora
  // vista nel testo; `sito` { v, dal } un testo messo dal sito, finché non si sa di chi è.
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

  const { eEditor, tagDi, tipoDi, nomeDi, etichettaDi, tuttiICampi, contestoDi, firmaDi, firmaPigra, fotoPagina, haGemello, alSuoPosto } = F;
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

  // Un numero di carta scritto in un campo qualunque lo diventa solo a metà: si giudica ogni testo. Il giudizio resta col
  // testo, perché quando il messaggio parte il campo è già vuoto.
  function segreto(el, v) {
    try { return eEditor(el) ? Segreti.editorSegreto(el, v) : Segreti.campoSegreto(el); } catch (_) { return true; }
  }
  const tieni = (el, s, v) => Object.assign(s, { ultimo: v, segreto: segreto(el, v) });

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
    const s = tieni(el, { firma, pagina: paginaQui() }, ultimo);
    seguiti.set(el, s);
    if (!controllo) controllo = setInterval(manda, CONTROLLO_MS);
    return s;
  }

  // Un testo che il sito ha messo nel campo senza la mano dell'utente: vero quando è dello stesso posto, e sul disco
  // segue il campo. Se il sito ci ha aperto un'altra conversazione, quello di prima resta tenuto sotto la sua, e qui si
  // ricomincia.
  function dalSito(el, s, v) {
    const ora = Date.now();
    if (!s.sito || s.sito.v !== v) {
      s.sito = { v, dal: ora };
      setTimeout(manda, DAL_SITO_MS + 50);
      return false;
    }
    if (ora - s.sito.dal < DAL_SITO_MS) return false;
    s.sito = null;
    if (alSuoPosto(el, s.firma)) return true;
    ricomincia(el, s, v);
    return false;
  }
  function ricomincia(el, s, v) {
    Object.assign(tieni(el, s, v), { firma: firmaDi(el) || s.firma, pagina: paginaQui(), voce: null, sito: null });
  }
  // L'utente ci mette mano: se intanto il sito ci ha aperto un'altra conversazione, quello che scrive è di questa.
  function toccato(el, s) {
    if (Date.now() - (s.mano || 0) >= MANO_VALE_MS && typeof s.ultimo === 'string') {
      const v = valoreDi(el);
      if (v !== s.ultimo && !alSuoPosto(el, s.firma)) ricomincia(el, s, v);
    }
    s.mano = Date.now();
  }

  // Quello che è cambiato dall'ultima volta, svuotato compreso: la pagina che toglie il testo dopo l'invio lo toglie
  // anche dal disco.
  function manda() {
    if (!segui) return;
    const eraSospeso = sospeso;
    sospeso = false;
    const campi = [];
    const spediti = [];
    const sulGesto = []; // tolti sulla parola del gesto: un no del sito, che può arrivare dopo, li rimette
    const qui = paginaQui();
    for (const [el, s] of seguiti) {
      if (!el.isConnected) {
        seguiti.delete(el);
        if (sparito(el, s, qui)) { sulGesto.push(attesaDi(el, s, true)); campi.push({ firma: s.firma, valore: '' }); }
        continue;
      }
      const v = valoreDi(el);
      if (v === s.ultimo) { s.sito = null; continue; }
      const vuoto = !/\S/.test(v);
      const diSuaMano = Date.now() - (s.mano || 0) < MANO_VALE_MS;
      // Il sito ha svuotato da sé quello che aveva messo da sé: il testo tenuto non c'entra, e aspetta ancora.
      if (vuoto && s.voce && !diSuaMano && !suo(el)) { seguiti.delete(el); ritorna(s.voce); continue; }
      // O l'ha cambiato: il testo tenuto resta quello dell'utente.
      if (!vuoto && s.voce && !diSuaMano) { tieni(el, s, v); continue; }
      if (!diSuaMano && !(vuoto && inviato(el)) && !(s.pagina !== qui && vuoto) && !dalSito(el, s, v)) continue;
      if (vuoto && inviato(el)) sulGesto.push(attesaDi(el, s, true));
      s.mano = 0;
      s.sito = null;
      tieni(el, s, v);
      // Svuotato da un cambio di conversazione (l'indirizzo è un altro): il testo resta alla sua, e qui non si toglie
      // quello che la nuova ha già.
      const da = s.pagina;
      s.pagina = qui;
      if (vuoto && da !== qui) { if (inviato(el, true)) partitoDa(da, s.firma); s.mano = 0; continue; }
      campi.push({ firma: s.firma, valore: s.segreto ? '' : v });
      spediti.push(s);
    }
    if (!seguiti.size && controllo) { clearInterval(controllo); controllo = null; }
    // Anche senza niente di nuovo: la chiusura della scheda che aspetta questo testo deve sapere che non c'è altro.
    if (campi.length || eraSospeso) {
      send({ fase: 'scrivi', campi }).then((r) => {
        for (const s of spediti) s.fuori = !r || r.troppo > 0;
        dopoScrittura(r);
      });
    }
    sulGesto.forEach(spedisci);
  }

  // Il testo che questo campo ha adesso torna, riaprendo la pagina? Lo chiede content.js per chi deve chiudere Filo da solo
  // o spegnere il computer. Fra due editor uguali Filo non saprebbe in quale rimetterlo.
  global.SN_TESTO_CHE_TORNA = (el) => {
    clearTimeout(riposo);
    manda();
    const s = seguiti.get(el);
    return !!s && !s.segreto && !s.voce && !s.fuori && s.ultimo === valoreDi(el) && !(eEditor(el) && haGemello(el, fotoPagina()));
  };

  const partitoDa = (pagina, firma) => send({ fase: 'partito', pagina, firme: [firma] });

  // Se il testo di quel campo è arrivato al sito lo dice la risposta, che può venire quando il campo o la pagina non ci
  // sono più: la aspetta il main (testoPartito.js). null se nessun gesto poteva mandarlo, il testo è cambiato o è segreto.
  function attesaDi(el, s, tolto = false) {
    const i = invii.get(el);
    const valore = s.voce ? s.voce.valore : s.ultimo;
    // Arrivato da un pezzo e ancora nel suo campo: era una bozza salvata, o un «riprova».
    if (!i || !valore || s.segreto || i.segreto || Date.now() - i.da >= PROVA_MS || (i.prova && Date.now() - i.prova >= INVIO_MS) || !intatto(el, i)) return null;
    return { fase: 'partito', pagina: s.pagina, firme: [s.firma], valore,
      ...(i.prova ? {} : { attesa: { da: i.da, testo: i.testo, mandato: i.mandato, tolto } }) };
  }
  const spedisci = (m) => { if (m) send(m); };

  // Un campo seguito che non c'è più: vero se il suo messaggio è partito da questa pagina. Se il sito l'ha solo
  // ridisegnato si segue quello nuovo, o l'invio da lì lascerebbe il testo sul disco.
  function sparito(el, s, qui) {
    const v = valoreDi(el) || s.ultimo || '';
    const stesso = (x) => tagDi(x) === tagDi(el) && (eEditor(el) || (tipoDi(x) === tipoDi(el) && nomeDi(x) === nomeDi(el) && etichettaDi(x) === etichettaDi(el)));
    const nuovo = /\S/.test(v) && tuttiICampi().find((x) => stesso(x) && !seguiti.has(x) && valoreDi(x) === v);
    if (nuovo) {
      Object.assign(segue(nuovo, s.ultimo, s.firma) || {}, { voce: s.voce, pagina: s.pagina, segreto: s.segreto });
      if (invii.has(el)) invii.set(nuovo, invii.get(el));
      return false;
    }
    // La conversazione ha preso il suo indirizzo, con un campo nuovo e vuoto; la pagina d'accesso non ce l'ha.
    const erede = () => tuttiICampi().some((x) => stesso(x) && !/\S/.test(valoreDi(x)));
    const andato = inviato(el, s.pagina !== qui && !erede());
    if (andato && s.pagina === qui) return true;
    if (andato) partitoDa(s.pagina, s.firma);
    spedisci(attesaDi(el, s, andato));
    if (andato) return false;
    // Riaperto il riquadro senza ricaricare, il testo è di nuovo lì.
    const voce = s.voce || (/\S/.test(s.ultimo || '') ? { firma: s.firma, valore: s.ultimo, t: Date.now() } : null);
    if (voce) ritorna(voce);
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
    for (const m of [seguiti, inAttesa, daTogliere]) m.clear();
    for (const el of [...vegliati.keys()]) smettiVeglia(el);
    if (controllo) { clearInterval(controllo); controllo = null; }
  }

  function aRiposo() {
    clearTimeout(riposo);
    riposo = setTimeout(manda, RIPOSO_MS);
  }

  // --- Il messaggio è partito? (#2378.2, #2378.4) -------------------------------------------------------------------
  // Fuori da un modulo che parte lo dice quello che il sito fa del campo (lo svuota, lo chiude, ne mette uno nuovo) dopo
  // un gesto che può mandarlo. La prova migliore è una richiesta riuscita che ha portato quel testo al sito, la stessa
  // che spegne la protezione della scheda (FORM_SENT); il gesto da solo è il ripiego per le chat che mandano senza.
  // Un campo ancora pieno non è partito: ricevuto non vuol dire tenuto, e un sito può rispondere «riprova».
  // Campo → { quando, da, livello, testo, mandato, mosso, prova, … }: l'ultimo gesto (editorDelSito.js) e il testo che
  // c'era; `da` il primo gesto con quel testo, `mandato` se uno diceva «manda», `mosso` se poi l'utente ha fatto altro.
  const invii = new WeakMap();
  const blocchi = (el) => (eEditor(el) ? el.querySelectorAll('p, div, br, li').length : 0);

  // Cambiato dopo il gesto (una faccina, un a capo): non è partito quello che c'è adesso.
  function intatto(el, i) {
    const v = valoreDi(el);
    return !/\S/.test(v) || (v.trim() === i.testo.trim() && !(i.invio && blocchi(el) > i.blocchi));
  }

  // `certo`: il campo è già di un'altra pagina.
  function inviato(el, certo = false) {
    const i = invii.get(el);
    if (!i || Date.now() - (i.prova || i.quando) >= INVIO_MS || !intatto(el, i)) return false;
    if (i.prova) return true;
    // Un riquadro che si chiude, o un'altra pagina, possono essere l'accesso che manca o l'utente che lascia lì: dopo un
    // altro gesto, o uno che non dice cosa fa, vale solo un campo svuotato al suo posto.
    if (i.livello === 'manda' && !i.mosso) return (el.isConnected || !certo) && !(i.riapre && apertaDopo(el, i.tasto));
    return (i.livello === 'manda' || i.livello === 'forse') && !certo && el.isConnected && alSuoPosto(el, seguiti.get(el)?.firma);
  }
  // «Rispondi» sotto un altro commento: la casella vuota è comparsa, o si è spostata, dopo il pulsante premuto.
  function apertaDopo(el, tasto) {
    if (!tasto.isConnected) return false;
    return tuttiICampi().some((x) => tagDi(x) === tagDi(el) && (x === el || !seguiti.has(x)) && !/\S/.test(valoreDi(x))
      && x.getClientRects().length > 0 && !!(tasto.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING));
  }

  function segnaInvio(e) {
    for (const el of seguiti.keys()) {
      const g = E.gestoDiInvio(e, el);
      if (!g) continue;
      const ora = Date.now();
      let prima = invii.get(el);
      if (prima && (ora - prima.da >= PROVA_MS || !intatto(el, prima))) prima = null;
      const inCorso = !!prima && prima.livello === 'manda' && ora - prima.quando < INVIO_MS;
      if (g.livello === 'manda' || (!inCorso && (g.livello === 'forse' || g.livello === 'prova'))) {
        invii.set(el, { ...g, quando: ora, da: prima ? prima.da : ora, mandato: g.livello === 'manda' || !!prima?.mandato, prova: prima?.prova,
          testo: valoreDi(el), segreto: segreto(el, valoreDi(el)), blocchi: blocchi(el) });
      } else if (!prima) invii.delete(el);
      // La ✕ o un clic altrove mentre il messaggio sta partendo non lo richiamano: da qui decide la richiesta.
      else if (inCorso && g.livello !== 'rinuncia' && g.livello !== 'lontano') prima.mosso = true;
      else prima.livello = 'prova';
    }
  }

  function arrivato({ testo, partita, respinto }) {
    const adesso = Date.now();
    let novita = false;
    for (const el of seguiti.keys()) {
      const i = invii.get(el);
      if (!i || partita < i.da || adesso - i.da >= PROVA_MS || !SCRITTO.porta(testo, i.testo)) continue;
      if (respinto === true) invii.delete(el); else { i.prova = adesso; novita = true; }
    }
    if (novita) manda();
  }

  // Lo svuotamento si legge subito: molte chat, appena inviato, cambiano indirizzo, e il testo resterebbe sul disco della
  // pagina di partenza.
  function dopoUnInvio(e) {
    if (!e.isTrusted || !seguiti.size || (e.type !== 'click' && e.key !== 'Enter' && e.key !== 'Escape')) return;
    segnaInvio(e);
    setTimeout(manda, 60);
  }
  for (const tipo of ['keydown', 'click']) window.addEventListener(tipo, dopoUnInvio, true);

  // Il sito porta su un'altra pagina, o ricarica questa per mostrarlo, col campo ancora pieno: partito se una richiesta ha
  // portato il testo, o può essere la pagina d'accesso. Ricaricata dall'utente resta: può essere un invio non riuscito.
  try {
    global.navigation.addEventListener('navigate', (e) => {
      if (e.destination.sameDocument) return;
      if (R.chiavePagina(e.destination.url) === paginaQui() && (e.userInitiated || e.navigationType === 'traverse')) return;
      manda();
      for (const [el, s] of seguiti) spedisci(attesaDi(el, s));
    });
  } catch (_) {}

  // L'ultimo gesto che può aver cambiato un campo: scriverci o cliccarci dentro, Invio, un controllo della pagina.
  let azione = { quando: 0, editor: null };
  function segnaAzione(e) {
    const t = bersaglio(e);
    const editor = radiceEditor(t) || (seguiti.has(t) ? t : null);
    if (editor || (e.type === 'keydown' && e.key === 'Enter') || ((e.type === 'pointerdown' || e.key === ' ') && E.premuto(e))) {
      azione = { quando: Date.now(), editor };
    }
    // Gli editor che scrivono da sé cancellano e annullano senza un evento di scrittura.
    const s = editor && e.type === 'keydown' && seguiti.get(editor);
    if (s && (e.ctrlKey || e.metaKey ? /^[zyxvk]$/i.test(e.key) : /^(Backspace|Delete|.)$/su.test(e.key))) toccato(editor, s);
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
      if (e.isTrusted) invii.delete(el);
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
    if (seguiti.has(el)) toccato(el, seguiti.get(el));
    // Un incolla può non scrivere niente (un'immagine che diventa allegato): parte solo se il testo cambia.
    const incollato = e.type === 'paste' || e.type === 'drop';
    const s = segue(el, incollato ? valoreDi(el) : null);
    if (!s) return;
    s.voce = null;
    s.mano = Date.now();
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
      tieni(el, s, valoreDi(el));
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
  // Editor → { nostro, modello }: il testo di Filo da togliere, appena nessuno scrive altrove.
  const daTogliere = new Map();
  let giroEditor = null;
  let scrivendo = false;
  // L'ultimo tasto o clic dell'utente, ovunque: una scrittura di Filo in corso si ferma, e il fuoco resta dove l'ha messo.
  let ultimaMano = 0;
  let ultimaRotella = 0;
  const mano = (e) => {
    if (!e.isTrusted) return;
    ultimaMano = Date.now();
    prestatoA = null;
    // Prima che il sito veda il gesto: un clic può mettere nello stesso editor la bozza di un'altra conversazione, e
    // quello che c'è adesso è ancora di questa.
    if (sospeso && (e.type === 'pointerdown' || (e.type === 'keydown' && (e.key === 'Enter' || e.ctrlKey || e.metaKey || e.altKey)))) manda();
    segnaAzione(e);
  };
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

  // Il fuoco in prestito a un editor dura qualche decimo di secondo, perché l'editor risponde dopo. Restituito, chi
  // aspettava (i campi da confermare) riprova.
  function prendiFuoco(el) {
    prestatoA = el;
    return fotoFuoco();
  }
  function lasciaFuoco(el, f) {
    try {
      if (ultimaMano > f.dal || dentro(el, f.prima) || (f.finestra && !dentro(el, attivo()))) return;
      rendiFuoco(f, ultimaRotella < f.dal);
    } finally {
      prestatoA = null;
      scrivendo = false;
      conferma();
      programmaEditor();
    }
  }

  // Il fuoco è già lì, o si può prestare senza togliere niente a chi usa la pagina. Se la finestra non è a fuoco (un
  // riquadro incorporato, prima che ci si clicchi) basta la selezione, e il fuoco resta dov'è.
  const scrivibileOra = (el, colFuoco = false) => (document.hasFocus() || (!colFuoco && document.visibilityState === 'visible'))
    && (dentro(el, attivo()) || prestabile(false, true));
  const mettiFuoco = (el, f) => { if (f.finestra) el.focus({ preventScroll: true }); };
  const haFuoco = (el, f) => !f.finestra || dentro(el, attivo());

  // Mentre l'editor aspettava, il testo può essere stato tolto in Preferenze.
  async function ancoraTenuto(c) {
    const r = await send({ fase: 'leggi' });
    const v = r && Array.isArray(r.campi) && r.campi.find((x) => R.stessaFirma(x.firma, c.firma));
    if (v) c.valore = v.valore;
    return !!v;
  }

  // I due modi di scrivere come l'utente (editorDelSito.js), da provare in fila: l'incolla a pezzi corti, perché di uno
  // lungo molti siti fanno un allegato.
  const MODI = [(el, t) => E.incolla(el, t, { corti: true }), (el, t) => { E.batti(el, t); return false; }];

  async function scriviEditor(el, c) {
    scrivendo = true;
    if (!(await ancoraTenuto(c))) { scrivendo = false; programmaEditor(); return; }
    if (!scrivibileOra(el, c.colFuoco) || c.pagina !== paginaQui()) { scrivendo = false; aspettaEditor(el, c); return; }
    const f = prendiFuoco(el);
    const { dal } = f;
    let scritto = false;
    const smette = () => ultimaMano > dal || !el.isConnected || c.pagina !== paginaQui() || pieno(el);
    try {
      for (const modo of MODI) {
        if (smette()) break;
        rimettendo = true;
        try { mettiFuoco(el, f); selezionaTutto(el); } catch (_) {} finally { rimettendo = false; }
        // La selezione arriva all'editor col suo evento, dopo.
        await pausa(40);
        // Una battuta va dove sta il fuoco: se la pagina l'ha spostato, finirebbe in un altro campo.
        if (smette() || !haFuoco(el, f)) break;
        let preso = false;
        rimettendo = true;
        try {
          // Il testo è dell'utente, come quello che Filo mette negli altri campi: il correttore lo controlla.
          global.SN_SPELLCHECK?.scriveFilo?.(el, c.valore);
          preso = modo(el, c.valore);
          scritto = true;
        } catch (_) {} finally { rimettendo = false; }
        // Chi ha preso l'incolla può scrivere dopo: lo si aspetta un po' prima di battere, o il testo verrebbe doppio.
        for (let t = 0; t < (preso ? 400 : 150) && !pieno(el); t += 50) await pausa(50);
        // Senza la finestra a fuoco c'è chi ferma l'incolla e non scrive: una battuta si vedrebbe, e il sito non l'avrebbe.
        if (pieno(el)) c.modello = preso;
        if (pieno(el) || (preso && !f.finestra)) break;
      }
      const adesso = el.isConnected ? testoEditor(el) : '';
      if (!scritto) {
        // Fermato prima di scrivere: da un clic o da un'altra conversazione si aspetta ancora, da un sito che si riprende
        // il fuoco solo poche volte.
        if (!/\S/.test(adesso) && (ultimaMano > dal || c.pagina !== paginaQui() || ++c.giri <= TENTATIVI)) aspettaEditor(el, c);
        return;
      }
      // Non l'ha preso: il testo resta sul disco per la prossima volta, o per quando la finestra ha il fuoco.
      if (!/\S/.test(adesso)) {
        if (!f.finestra) { c.colFuoco = true; aspettaEditor(el, c); }
        return;
      }
      segue(el, adesso, c.firma);
      veglia(el, adesso, c);
    } finally { lasciaFuoco(el, f); }
  }

  // Il tratto evidenziato si toglie passando dall'editor, che il testo lo tiene per conto suo: cancellato dalla pagina
  // tornerebbe, o il sito manderebbe un testo che non si vede. Chi ha preso da sé l'incolla (`modello`) e non prende né
  // il tasto né la richiesta di cancellare non si tocca: due testi si vedono, una pagina rotta no.
  async function cancellaScelto(el, modello) {
    const prima = testoEditor(el);
    const eventi = [
      () => new KeyboardEvent('keydown', { key: 'Backspace', code: 'Backspace', keyCode: 8, which: 8, bubbles: true, cancelable: true, composed: true }),
      () => new InputEvent('beforeinput', { inputType: 'deleteContentBackward', bubbles: true, cancelable: true, composed: true }),
    ];
    for (const evento of eventi) {
      let preso = false;
      rimettendo = true;
      try { preso = !el.dispatchEvent(evento()); } catch (_) {} finally { rimettendo = false; }
      await pausa(60);
      if (preso || !el.isConnected || testoEditor(el) !== prima) return;
    }
    if (modello) return;
    rimettendo = true;
    try { (el.ownerDocument || document).execCommand('delete', false); } catch (_) {} finally { rimettendo = false; }
  }

  async function togliNostro(el, { nostro, modello }) {
    scrivendo = true;
    const f = prendiFuoco(el);
    const { dal } = f;
    try {
      let d = R.dopoIlSito(nostro, testoEditor(el));
      if (d.esito !== 'togli') return;
      rimettendo = true;
      try { mettiFuoco(el, f); } catch (_) {} finally { rimettendo = false; }
      await pausa(40);
      d = R.dopoIlSito(nostro, testoEditor(el));
      if (d.esito !== 'togli' || ultimaMano > dal || !el.isConnected) return;
      const r = intervallo(el, d.da, d.a);
      if (!r) return;
      rimettendo = true;
      try { const sel = selezioneDi(el); sel.removeAllRanges(); sel.addRange(r); } catch (_) {} finally { rimettendo = false; }
      // C'è chi legge la selezione con un decimo di secondo di ritardo (Slate).
      await pausa(200);
      if (ultimaMano > dal || !el.isConnected || !haFuoco(el, f)) return;
      const ora = R.dopoIlSito(nostro, testoEditor(el));
      if (ora.esito !== 'togli' || ora.da !== d.da || ora.a !== d.a) return;
      await cancellaScelto(el, modello);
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
  function ritorna(voce) {
    if (!segui) return;
    rimasti = rimasti.filter((x) => !R.stessaFirma(x.firma, voce.firma));
    rimasti.push(voce);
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

  // Un campo che ha già del testo, suo o del sito: Filo non ci scrive, ma lo segue con la firma del testo tenuto, o il
  // messaggio inviato da lì resterebbe sul disco e tornerebbe.
  function adotta(el, voce) {
    if (seguiti.has(el)) return;
    const s = segue(el, valoreDi(el), R.firmaPulita(voce.firma));
    if (s) s.voce = voce;
  }

  // Cambiato mentre l'utente non ci scrive è il sito. Appena dopo un suo gesto (un «Invia» che svuota l'editor) è l'utente:
  // il testo resta seguito, e svuotato se ne va anche dal disco.
  function guardaVeglia(el) {
    const v = vegliati.get(el);
    if (!v || rimettendo) return;
    const d = R.dopoIlSito(v.nostro, el.isConnected ? testoEditor(el) : '');
    if (d.esito === 'resta') return;
    smettiVeglia(el);
    if (d.esito === 'ritenta' ? suo(el) : agito(el)) return;
    if (d.esito === 'ritenta') {
      // Svuotato dal sito: dal disco non se ne va, e torna se l'editor resta vuoto.
      seguiti.delete(el);
      if (++v.c.giri <= TENTATIVI) aspettaEditor(el, v.c);
      return;
    }
    if (d.esito === 'togli') { daTogliere.set(el, { nostro: v.nostro, modello: !!v.c.modello }); programmaEditor(); }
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
      if (!inviato(el) && ++v.c.giri <= TENTATIVI) ritorna(v.c.voce);
    }
    const ora = Date.now();
    for (const [el, c] of [...inAttesa]) {
      if (!el.isConnected || c.pagina !== paginaQui()) { inAttesa.delete(el); ritorna(c.voce); continue; }
      if (pieno(el)) { inAttesa.delete(el); adotta(el, c.voce); continue; }
      if (scrivendo || ora - c.dal < ATTESA_EDITOR_MS || !scrivibileOra(el, c.colFuoco)) continue;
      inAttesa.delete(el);
      const pagina = fotoPagina();
      // Nel frattempo è comparso un altro editor uguale (un secondo commento aperto): non si sa più quale fosse.
      if (haGemello(el, pagina)) { rimasti.push(c.voce); continue; }
      // O il sito ci ha aperto un'altra conversazione, senza cambiare indirizzo.
      if (!R.abbina([c.voce], [{ indice: 0, firma: firmaPigra(el, 0, pagina) }]).length) { ritorna(c.voce); continue; }
      scriviEditor(el, c);
    }
    for (const [el, t] of [...daTogliere]) {
      if (!el.isConnected || R.dopoIlSito(t.nostro, testoEditor(el)).esito !== 'togli') { daTogliere.delete(el); continue; }
      if (scrivendo || !scrivibileOra(el)) continue;
      daTogliere.delete(el);
      togliNostro(el, t);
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
      rimasti = rimasti.map((x) => vivi.find((y) => R.stessaFirma(y.firma, x.firma))).filter(Boolean);
      fatti = abbinati();
    }
    for (const { el, valore, da } of fatti) {
      // Un editor aspetta vuoto un momento: la bozza del sito, se c'è, arriva prima e Filo non scrive.
      if (eEditor(el)) {
        if (pieno(el)) adotta(el, rimasti[da]);
        else aspettaEditor(el, { valore, firma: R.firmaPulita(rimasti[da].firma), voce: rimasti[da], pagina: letta, giri: 0 });
        continue;
      }
      if (valoreDi(el) !== '') { adotta(el, rimasti[da]); continue; }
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

  // I campi della pagina con il testo che li aspetta: [{ el, valore, da }], `da` la posizione in `rimasti`. Anche quelli
  // pieni, che vanno seguiti; ma di una casella piena si guarda solo se il testo non ha trovato posto in una vuota.
  function abbinati() {
    const presenti = [];
    const pieni = [];
    const campi = [];
    // L'ordine si conta in un giro solo, per radice: un campo alla volta costerebbe un giro della pagina ciascuno.
    const contati = new Map();
    const pagina = fotoPagina();
    for (const el of pagina.tutti) {
      const tag = tagDi(el);
      const tipo = tipoDi(el);
      let radice = null;
      try { radice = el.getRootNode(); } catch (_) {}
      const perRadice = contati.get(radice) || new Map();
      contati.set(radice, perRadice);
      const ordine = perRadice.get(`${tag}|${tipo}`) || 0;
      perRadice.set(`${tag}|${tipo}`, ordine + 1);
      if (seguiti.has(el) || inAttesa.has(el) || vegliati.has(el)) continue;
      const piena = !eEditor(el) && valoreDi(el) !== '';
      if ((piena || (eEditor(el) && pieno(el))) && !idoneo(el)) continue;
      const firma = firmaPigra(el, ordine, pagina);
      if (!firma) continue;
      (piena ? pieni : presenti).push({ firma, indice: campi.length });
      campi.push(el);
    }
    const trovati = R.abbina(rimasti, presenti);
    const conPosto = new Set(trovati.map((f) => f.da));
    trovati.push(...R.abbina(rimasti.map((x, i) => (conPosto.has(i) ? null : x)), pieni));
    // Solo i campi abbinati passano il controllo intero (segreti, ricerca, aspetto): è il pezzo che costa. Uno nascosto
    // resta fra i rimasti, e torna quando lo si apre.
    const unico = (da) => {
      const tenute = rimasti.map((x) => R.firmaPulita(x.firma));
      return tenute.every((f, i) => i === da || !R.gemelli(f, tenute[da]));
    };
    return trovati.map(({ indice, valore, da }) => ({ el: campi[indice], valore, da }))
      .filter((f) => idoneo(f.el) && (!eEditor(f.el) || (unico(f.da) && !haGemello(f.el, pagina))));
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
  for (const tipo of ['beforeinput', 'paste', 'drop']) window.addEventListener(tipo, onInput, true);
  window.addEventListener('submit', onSubmit, true);
  window.addEventListener('formdata', onDatiModulo, true);
  // Una scheda chiusa o una pagina lasciata entro il riposo: l'ultimo tasto parte adesso.
  window.addEventListener('pagehide', () => { clearTimeout(riposo); manda(); }, true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { clearTimeout(riposo); manda(); } });
  // La scheda che si chiude esce di vista senza eventi della pagina: lo dice il main, e aspetta la spedizione.
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (!msg) return;
      if (msg.type === (MSG.TAB_IN_VISTA || 'tab_in_vista') && msg.inVista === false) { clearTimeout(riposo); manda(); }
      // Una richiesta che legge soltanto (un suggerimento, un'anteprima) non manda niente.
      if (msg.type === (MSG.FORM_SENT || 'form_sent') && msg.lettura !== true && typeof msg.testo === 'string') arrivato(msg);
    });
  } catch (_) {}
  nascita();
})(typeof globalThis !== 'undefined' ? globalThis : self);
