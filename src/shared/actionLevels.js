// Registro delle azioni di Filo: per ognuna il COSTO di sbagliarla (0-4), statico, mai deciso dall'LLM che la chiede.
// Non decide se un'azione parte: gli ingressi li legge il dispatch e la risposta la dà SN_AUTONOMIA (#530).
// Un'azione fuori registro o senza costo non parte: sentinella in tests/unit/autonomia.test.mjs.

(function (global) {
  'use strict';

  // Le voci stanno in un file per area, qui si uniscono; nelle pagine li caricano gli <script> prima di questo.
  const PEZZI = {
    SN_LIVELLI_COMUNI: './actionLevelsComuni.js',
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

  // Gli ingressi del dispatch per SN_AUTONOMIA. `ctx.richiesta` = cosa ha scritto l'utente nel compito,
  // `ctx.impostazioni` = le impostazioni correnti (per sapere se una preferenza toglie un freno).
  // Un segreto che uscirebbe, un freno tolto (`difesa`) e un invio a molti valgono 4, qualunque sia il costo dell'azione.
  // `consenso`: perché l'utente la concede ogni volta, in una frase. `ignota`: il codice non sa che cosa fa, e il costo lo rivede il guardiano,
  // mai sotto `minimo`, quanto vale la parte che il codice riconosce.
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
    const A = global.SN_AUTONOMIA;
    if (typeof entry.uscita === 'function' && A) {
      let s = { tipo: 'chiave', valori: [] };
      try {
        const testo = testoInUscita(action);
        const letta = ctx.uscitaLetta;
        s = A.segretoDettaglio(testo, { richiesta: ctx.richiesta || '', letti: letta && letta.testo === testo ? letta.valori : null });
      } catch (_) { /* non si è potuto guardare: conta come una chiave */ }
      if (s.tipo) { segreto = s.tipo; segreti = s.valori; }
    }
    // Un segreto che Filo ha letto e che l'azione porterebbe fuori: lo riconosce la porta delle uscite, mai l'LLM.
    if (!segreto && action._segretoLetto) segreto = A ? A.tipoDiSegreto(action._segretoLetto) : 'chiave';
    // Una regola che si rompe vale per la più stretta.
    const vale = (campo) => { try { return !!valore(entry[campo], action, ctx); } catch (_) { return true; } };
    const difesa = vale('difesa');
    let molti = false;
    try { molti = destinatari().molti(valore(entry.destinatari, action, ctx)); } catch (_) { molti = true; }
    if (segreto || difesa || molti) costo = 4;
    let consenso = 'Te lo chiedo sempre prima.';
    try { consenso = String(valore(entry.consenso, action, ctx) || ''); } catch (_) { /* resta da chiedere */ }
    const ignota = costo === 3 && vale('ignota');
    let minimo = 0;
    try { minimo = ignota ? Number(valore(entry.minimo, action, ctx)) || 0 : 0; } catch (_) { minimo = costo; }
    return { costo, segreto, segreti, difesa, molti, consenso, ignota, minimo };
  }

  // Le righe che il programma sa per certo di questa azione, per il guardiano: mai parole del modello.
  function fattiFor(action) {
    const entry = voce(action);
    if (!entry || typeof entry.fatti !== 'function') return [];
    try { return entry.fatti(action).filter(Boolean); } catch (_) { return []; }
  }

  const riquadro = (p) => !!p && typeof p === 'object' && (Array.isArray(p.elenco) || p.citazione != null);

  // La spiegazione per il popup di conferma a pezzi: stringhe (parole di Filo) e
  // riquadri ({ citazione } o { elenco }) col testo che non è suo.
  // `_effetto`: che cosa succede secondo il guardiano. È una frase nata anche da scritte di altri, quindi sta in un riquadro;
  // subito sotto la cosa da fare, prima dei dettagli, perché è ciò su cui si decide.
  function describeParts(action) {
    const parti = partiDi(action);
    const effetto = parti.length && action._effetto ? String(action._effetto.motivo || '').trim() : '';
    if (!effetto) return parti;
    const i = parti.findIndex((p, n) => n > 0 && typeof p === 'string' && p.startsWith('\n\n'));
    const dove = i < 0 ? parti.length : i;
    return [...parti.slice(0, dove), '\n\nChe cosa succede:\n', cit(effetto), ...parti.slice(dove)];
  }
  function partiDi(action) {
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
    if (!entry.describeDone) return partiDi(action);
    let d;
    try { d = entry.describeDone(action); } catch (_) { return []; }
    if (!Array.isArray(d)) return d ? [String(d)] : [];
    return d.filter((p) => (typeof p === 'string' ? p : riquadro(p)));
  }

  global.SN_ACTION_LEVELS = { citazione: cit, REGISTRY, LETTURE, diSolaLettura, natura, TERMINALI, parlaDaSe, mostraLaCosa, costoFor, testoInUscita, ingressi, fattiFor, describe, describeParts, motivoFor, cartellaInFrase, partiDelComando, percheDelComando, avvisoDelComando, piatto, describeDone, describeDoneParts, firmaModifica, spiegazioneComando, stileDellAccoglienza, lezioneDellAccoglienza, indirizzoDi, ricercaImmaginiDi, descrizioneImmagineDi, eIdImmagine, cartellaFotoFuori, costoIndirizzo, cosaAccount, alOriginale, traduzioneFatta, LOTTO_ELIMINA, LOTTO_RINOMINA };
})(typeof globalThis !== 'undefined' ? globalThis : self);
