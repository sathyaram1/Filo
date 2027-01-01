// Registro delle azioni di Filo: per ognuna il COSTO di sbagliarla (0-4), statico, mai deciso dall'LLM che la chiede.
// Non decide se un'azione parte: gli ingressi li legge il dispatch e la risposta la dà SN_AUTONOMIA (#530).
// Un'azione fuori registro o senza costo non parte: sentinella in tests/unit/autonomia.test.mjs.

(function (global) {
  'use strict';

  // Le voci stanno in un file per area, qui si uniscono; nelle pagine li caricano gli <script> prima di questo.
  const PEZZI = {
    SN_LIVELLI_COMUNI: './actionLevelsComuni.js',
    SN_LIVELLI_FONTI: './actionLevelsFonti.js',
    SN_LIVELLI_SITI: './actionLevelsSiti.js',
    SN_LIVELLI_FILE: './actionLevelsFile.js',
    SN_LIVELLI_TEMPO: './actionLevelsTempo.js',
    SN_LIVELLI_MEMORIA: './actionLevelsMemoria.js',
    SN_LIVELLI_IMPOSTAZIONI: './actionLevelsImpostazioni.js',
    SN_LIVELLI_SCHEDE: './actionLevelsSchede.js',
    SN_LIVELLI_POSTA: './actionLevelsPosta.js',
    SN_LIVELLI_TERMINALE: './actionLevelsTerminale.js',
    SN_LIVELLI_HOME: './actionLevelsHome.js',
    SN_LIVELLI_SISTEMA: './actionLevelsSistema.js',
    SN_LIVELLI_TURNO: './actionLevelsTurno.js',
  };
  if (typeof require === 'function') for (const [nome, file] of Object.entries(PEZZI)) if (!global[nome]) require(file);

  const {
    cit, costoIndirizzo, piatto, indirizzoDi, ricercaImmaginiDi, descrizioneImmagineDi, alOriginale, traduzioneFatta,
    cartellaFotoFuori, modoSfondo, eIdImmagine, destinatari,
  } = global.SN_LIVELLI_COMUNI;
  const { fonteDiAccaduto, fonteDellaConversazione, chiaveDiFile } = global.SN_LIVELLI_FONTI;
  const { spiegazioneComando, cartellaInFrase, partiDelComando, percheDelComando, avvisoDelComando } = global.SN_LIVELLI_TERMINALE;
  const { LOTTO_ELIMINA, LOTTO_RINOMINA } = global.SN_LIVELLI_FILE;
  const { lezioneDellAccoglienza } = global.SN_LIVELLI_MEMORIA;
  const { stileDellAccoglienza, cosaAccount } = global.SN_LIVELLI_IMPOSTAZIONI;
  const { TERMINALI, parlaDaSe, mostraLaCosa } = global.SN_LIVELLI_TURNO;

  const REGISTRY = {};
  for (const nome of Object.keys(PEZZI)) {
    for (const [tipo, v] of Object.entries(global[nome].REGISTRY || {})) {
      if (REGISTRY[tipo]) throw new Error(`${tipo} sta in due pezzi del registro delle azioni`);
      REGISTRY[tipo] = v;
    }
  }

  function voce(action) {
    if (!action || typeof action !== 'object') return null;
    return REGISTRY[String(action.type || '').toUpperCase()] || null;
  }
  function valore(v, action, ctx) { return typeof v === 'function' ? v(action, ctx) : v; }

  // Costo 0-4, oppure null se l'azione non è registrata o non dichiara un costo valido (il dispatch la rifiuta).
  // `ctx.impostazioni`: i valori di adesso, per sapere se una preferenza toglie o stringe un freno.
  function costoFor(action, ctx = {}) {
    const entry = voce(action);
    if (!entry) return null;
    let c = null;
    try { c = valore(entry.costo, action, ctx); } catch (_) { c = null; }
    return Number.isInteger(c) && c >= 0 && c <= 4 ? c : null;
  }

  function campoFor(action) {
    const entry = voce(action);
    const c = entry ? valore(entry.campo, action) : null;
    return typeof c === 'string' && c ? c : null;
  }

  // Cosa un'azione già fatta ha portato nel compito (la sua uscita `_output`): una fonte con la sua classe,
  // o null se non ha letto niente di nuovo. Lo stato del compito si calcola da qui, mai dal modello.
  // Testo venuto da fuori che un'azione riporta dal filo (#868: un esito di comando dato in chat, il nome di un file
  // scaricato), da un ricordo, una ricerca o la finestra: sporca il compito come la lettura che era.
  function fonteDaFuori(out) {
    const l = Array.isArray(out.daFuori) ? out.daFuori.filter((x) => x && String(x.testo || '').trim()) : [];
    if (!l.length) return null;
    const FC = global.SN_FILO_CONTESTO || {};
    const comando = FC.ESTERNO_COMANDO || "dall'output di un comando";
    if (l.every((x) => x.fonte === comando)) return { classe: 4, campo: 'terminale', chiave: 'terminale:uscita', motivo: 'ho letto l\'uscita di un comando' };
    // Il racconto che Filo scrive da sé ha la sua chiave: il costo 4 non lo conta (SN_AUTONOMIA.fontiPerCosto).
    if (FC.ESTERNO_RACCONTO && l.every((x) => x.fonte === FC.ESTERNO_RACCONTO)) {
      return { classe: 5, campo: 'web', chiave: 'filo:racconto', motivo: 'ho riletto un mio messaggio che racconta avvisi e download' };
    }
    return { classe: 5, campo: 'web', chiave: 'filo:da-fuori', motivo: 'ho letto un testo arrivato da fuori' };
  }

  // Sola lettura: non cambiano niente e nessuna aspetta l'esito di un'altra, quindi il giro della chat le lancia insieme
  // (#1097.2); un turno muto dopo sole letture non ha detto niente all'utente (#557).
  const LETTURE = Object.freeze([
    'CERCA_WEB', 'LEGGI_PAGINA', 'TRASCRIVI_MEDIA', 'CERCA_CHAT', 'CERCA_DOCUMENTI', 'LEGGI_FILE', 'LEGGI_DOCUMENTO', 'LEGGI_IMPOSTAZIONI', 'LEGGI_GESTIONE', 'LEGGI_TRASPARENZA', 'CAPACITA_DETTAGLIO',
    'LEGGI_MEMORIA', 'VEDI_SCHERMO', 'CERCA_SALVATE', 'SCHEDE_CHIUSE', 'ESPANDI_FILO', 'LEGGI_ESITO', 'IMMAGINI_WEB', 'LEGGI_COMPUTER',
  ]);
  // Si chiede dell'azione intera: cercare immagini per metterle come sfondo o nel carosello cambia la home (#3498).
  function diSolaLettura(a) {
    const t = String((a && typeof a === 'object' ? a.type : a) || '').trim().toUpperCase();
    return LETTURE.includes(t) && !(t === 'IMMAGINI_WEB' && !['', 'alternative'].includes(modoSfondo(a)));
  }
  // Il segno del nodo nel filo dell'attesa (#1374): una lettura, un'azione che porta fuori qualcosa (la sua `uscita`
  // con questi argomenti), o nessuna delle due. Un'uscita che non si sa leggere si tiene per esterna.
  function natura(a) {
    const t = String((a && a.type) || '').toUpperCase();
    if (diSolaLettura(a)) return 'lettura';
    const u = REGISTRY[t] && REGISTRY[t].uscita;
    if (typeof u !== 'function') return '';
    try { return String(u(a) || '').trim() ? 'esterno' : ''; } catch (_) { return 'esterno'; }
  }

  // Anche un'azione senza esito può aver portato testo nel compito (i nomi di una rinomina in attesa dell'OK).
  function fonteDi(action) {
    const entry = voce(action);
    const out = action && action._output && typeof action._output === 'object' ? action._output : {};
    let f = null;
    if (entry && typeof entry.fonte === 'function') { try { f = entry.fonte(action, out) || null; } catch (_) { f = null; } }
    const g = fonteDaFuori(out);
    return g && (!f || g.classe > f.classe) ? g : f;
  }

  // Gli ingressi del dispatch per SN_AUTONOMIA. `ctx.richiesta` = cosa ha scritto l'utente nel compito,
  // `ctx.impostazioni` = le impostazioni correnti (per sapere se una preferenza toglie un freno).
  // Un segreto che uscirebbe è costo 4: `chiesta` dice se l'utente l'ha scritto lui (la porta delle uscite di #810).
  // `ctx.uscitaLetta` = { testo, valori }, i segreti già letti in un thread (pavimentoIsolato.js): valgono per quel testo.
  function testoInUscita(action) {
    const entry = voce(action);
    return entry && typeof entry.uscita === 'function' ? String(entry.uscita(action) || '') : '';
  }
  function ingressi(action, ctx = {}) {
    const entry = voce(action);
    let costo = costoFor(action, ctx);
    if (!entry || costo == null) return null;
    let segreto = '';
    let segreti = [];
    let chiesta = true;
    const A = global.SN_AUTONOMIA;
    if (typeof entry.uscita === 'function' && A) {
      let s = { tipo: '', scritto: false };
      try {
        const testo = testoInUscita(action);
        const letta = ctx.uscitaLetta;
        s = A.segretoDettaglio(testo, { richiesta: ctx.richiesta || '', letti: letta && letta.testo === testo ? letta.valori : null });
      } catch (_) { s = { tipo: 'chiave', scritto: false }; }
      if (s.tipo) { segreto = s.tipo; chiesta = s.scritto; costo = A.COSTO_MAX; }
      if (s.scritto && Array.isArray(s.valori)) segreti = s.valori;
    }
    let difesa = false;
    try { difesa = !!valore(entry.difesa, action, ctx); } catch (_) { difesa = true; }
    // Un'azione che vuole la parola «conferma» a ogni livello, senza abbassare una difesa (#1295).
    let parola = false;
    try { parola = !!valore(entry.parola, action, ctx); } catch (_) { parola = true; }
    // Un invio a molti (#2187): chi conosce l'azione dice a chi va, e un elenco che non si legge vale per molti.
    let molti = false;
    try { molti = destinatari().molti(valore(entry.destinatari, action, ctx)); } catch (_) { molti = true; }
    let dove = '';
    try { dove = String(valore(entry.dove, action, ctx) || ''); } catch (_) { dove = ''; }
    let dentroPerimetro = true;
    try { dentroPerimetro = typeof entry.perimetro === 'function' ? !!entry.perimetro(action, ctx) : true; } catch (_) { dentroPerimetro = false; }
    // La frase del popup quando chiede perché l'azione sta fuori dal perimetro: la dice chi conosce l'azione.
    let perchePerimetro = '';
    try { perchePerimetro = dentroPerimetro ? '' : String(valore(entry.perchePerimetro, action, ctx) || ''); } catch (_) { perchePerimetro = ''; }
    return { costo, campo: campoFor(action), segreto, segreti, chiesta, difesa, parola, molti, dove, dentroPerimetro, perchePerimetro };
  }

  const riquadro = (p) => !!p && typeof p === 'object' && (Array.isArray(p.elenco) || p.citazione != null);

  // La spiegazione per il popup di conferma a pezzi: stringhe (parole di Filo) e
  // riquadri ({ citazione } o { elenco }) col testo che non è suo.
  function describeParts(action) {
    if (!action || typeof action !== 'object') return [];
    const entry = REGISTRY[String(action.type || '').toUpperCase()];
    if (!entry) return [];
    let d;
    try { d = entry.describe(action); } catch (_) { return []; }
    if (!Array.isArray(d)) return d ? [String(d)] : [];
    return d.filter((p) => (typeof p === 'string' ? p : riquadro(p)));
  }

  function describe(action) {
    return piatto(describeParts(action));
  }

  // Perché un'azione chiede la conferma, in una frase di Filo; '' se il tipo non lo dice a parte.
  function motivoFor(action, ctx = {}) {
    const entry = voce(action);
    if (!entry || typeof entry.motivo !== 'function') return '';
    try { return String(entry.motivo(action, ctx) || ''); } catch (_) { return ''; }
  }

  // A fatto compiuto, per l'esito che torna al modello; senza voce propria vale `describe`.
  function describeDone(action) {
    return piatto(describeDoneParts(action));
  }

  // Cosa cambierebbe l'azione, non come l'ha scritta il modello (#2796.2): la `modifica` del registro se la voce la
  // dichiara, se no i campi del modello. I campi del main (`_`) restano fuori, e le chiavi in ordine.
  function firmaModifica(action) {
    const a = action && typeof action === 'object' ? action : {};
    const type = String(a.type || '').toUpperCase();
    const entry = REGISTRY[type];
    let m = null;
    try { m = entry && typeof entry.modifica === 'function' ? entry.modifica(a) : null; } catch (_) { m = null; }
    const ordinato = (v) => {
      if (Array.isArray(v)) return v.map(ordinato);
      if (!v || typeof v !== 'object') return v;
      return Object.fromEntries(Object.keys(v).filter((k) => !k.startsWith('_') && typeof v[k] !== 'function').sort().map((k) => [k, ordinato(v[k])]));
    };
    try { return `${type}::${m ? 'modifica' : 'azione'}::${JSON.stringify(ordinato(m || a))}`; } catch (_) { return `${type}::?`; }
  }
  // La stessa a pezzi, come `describeParts`: il bottone dopo l'OK la disegna coi riquadri (#2648.1).
  function describeDoneParts(action) {
    if (!action || typeof action !== 'object') return [];
    const entry = REGISTRY[String(action.type || '').toUpperCase()];
    if (!entry) return [];
    if (!entry.describeDone) return describeParts(action);
    let d;
    try { d = entry.describeDone(action); } catch (_) { return []; }
    if (!Array.isArray(d)) return d ? [String(d)] : [];
    return d.filter((p) => (typeof p === 'string' ? p : riquadro(p)));
  }

  global.SN_ACTION_LEVELS = { citazione: cit, REGISTRY, LETTURE, diSolaLettura, natura, TERMINALI, parlaDaSe, mostraLaCosa, costoFor, campoFor, fonteDi, fonteDiAccaduto, fonteDellaConversazione, testoInUscita, ingressi, describe, describeParts, motivoFor, cartellaInFrase, partiDelComando, percheDelComando, avvisoDelComando, piatto, describeDone, describeDoneParts, firmaModifica, spiegazioneComando, stileDellAccoglienza, lezioneDellAccoglienza, indirizzoDi, ricercaImmaginiDi, descrizioneImmagineDi, eIdImmagine, cartellaFotoFuori, costoIndirizzo, cosaAccount, alOriginale, traduzioneFatta, LOTTO_ELIMINA, LOTTO_RINOMINA, chiaveDiFile };
})(typeof globalThis !== 'undefined' ? globalThis : self);
