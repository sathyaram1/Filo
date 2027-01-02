// Le azioni su un file scaricato, per il suo stato, coi loro nomi: il pannello degli scaricamenti e la pagina
// Scaricamenti, pulsanti e tasto destro, le prendono da qui (#2817.1). Logica pura: chi mostra lega ogni id alla sua
// funzione. I nomi delle voci di rinomina li tiene il riquadro del nome (rinominaUi.js). Regole: tests/unit/azioniScaricamento.test.mjs.

(function (global) {
  'use strict';

  const NOMI = Object.freeze({
    scarica: 'Scarica', nonScaricare: 'Non scaricare', riprendi: 'Riprendi', pausa: 'Pausa', annulla: 'Annulla',
    apriComunque: 'Apri comunque', lasciaStare: 'Annulla', apriFile: 'Apri file', apriCartella: 'Apri cartella',
    copiaPercorso: 'Copia percorso', riprova: 'Riprova', riscarica: 'Ri-scarica', rimuovi: 'Rimuovi',
    copiaLink: 'Copia link', mostraNellaPagina: 'Mostra negli Scaricamenti', riprovaAdesso: 'Riprova adesso',
  });
  // «Annulla» nomina due azioni: il verbo accanto dice quale. L'indirizzo è Condividi (patterns/il-tasto-destro-e-a-icone.md).
  const VERBI = Object.freeze({ annulla: 'cancel', lasciaStare: 'close', copiaLink: 'share', mostraNellaPagina: 'show' });
  // Fermo finché l'utente non fa qualcosa (#4307): il pulsante che lo porta dove serve.
  const RIMEDI = Object.freeze({
    spazio: 'Apri cartella', accesso: 'Accedi', sparito: 'Apri la pagina', modulo: 'Apri la pagina', rifiuti: 'Riprova', disco: 'Riprova',
  });
  // Il sì che si arma dopo un attimo: un clic arrivato con la riga appena comparsa non risponde per l'utente.
  const SI = new Set(['scarica', 'apriComunque']);

  // `riprova`: la ripresa da sola è spenta, e anche per lo spazio l'ultima parola è dell'utente.
  function rimedio(r) {
    if (r.state !== 'interrupted' || !Object.hasOwn(RIMEDI, r.causa || '')) return null;
    if (r.causa === 'spazio' && r.aMano) return { id: 'riprova', label: NOMI.riprova };
    const label = RIMEDI[r.causa];
    return label === NOMI.riprova ? { id: 'riprova', label } : { id: 'rimedia', label, ...(r.rimedio ? { indirizzo: r.rimedio } : {}) };
  }
  const attivo = (r) => r.state === 'progressing' || r.state === 'paused' || r.state === 'waiting';
  // Non ancora finito: anche la domanda «scaricarlo?» aspetta. Gli stati li sa solo questo elenco (#2097).
  const nonFinito = (r) => attivo(r) || r.state === 'pending';
  // «Svuota» toglie i conclusi: uno fermo per lo spazio o per un accesso finisce da solo appena può.
  const svuotabile = (r) => !nonFinito(r) && !(r.state === 'interrupted' && (r.causa === 'spazio' || r.causa === 'accesso'));
  // Si rifà da dove era venuto: un indirizzo web, o il video del computer da cui è stata tagliata una clip (#3076.1).
  const rifacibile = (r) => /^https?:/i.test(String(r.url || '')) || (r.via === 'clip' && /^file:/i.test(String(r.url || '')));
  // Gli scaricamenti «a mano» (Salva immagine/video come…) non si mettono in pausa: meglio nessuna voce che una muta.
  const pausa = (r) => (r.canPause === false && r.state === 'progressing' ? [] : [r.state === 'paused' ? 'riprendi' : 'pausa']);
  const dinuovo = (r) => (!rifacibile(r) ? [] : [r.state === 'interrupted' ? 'riprova' : 'riscarica']);
  // Accanto al rimedio resta «Riprova» per chi ha già rimediato da sé; un modulo, rifatto da qui, tornerebbe fermo.
  const perRiaverlo = (r) => { const c = rimedio(r); return !c ? dinuovo(r) : c.id === 'riprova' || r.causa === 'modulo' ? [c] : [c, 'riprova']; };
  // Il percorso c'è già mentre il file scende.
  const percorso = (r) => (r.savePath ? ['copiaPercorso'] : []);
  // L'indirizzo da cui scende, solo se è del web (#2097). La riga nella pagina Scaricamenti la offre chi non ci sta già
  // (il pannello): chi lega le azioni tiene solo quelle che sa fare.
  const link = (r) => (/^https?:/i.test(String(r.url || '')) ? ['copiaLink'] : []);

  // `o.domandaApri`: la domanda «è un programma: aprirlo?» aperta sulla riga. `o.rinominabile`: Filo sa dare un nome a
  // quel file adesso.
  function tasto(r, o = {}) {
    if (r.state === 'pending') return ['scarica', 'nonScaricare', ...link(r), 'mostraNellaPagina', 'rimuovi'];
    if (attivo(r)) return [...(r.state === 'waiting' ? ['riprovaAdesso'] : []), ...pausa(r), 'annulla', ...link(r), ...percorso(r), 'mostraNellaPagina', 'rimuovi'];
    if (o.domandaApri) return ['apriComunque', 'apriCartella', ...link(r), 'mostraNellaPagina', 'lasciaStare'];
    const presente = r.state === 'completed' && !r.missing;
    return [
      ...(presente ? ['apriFile'] : []),
      // Fermo per lo spazio, la stessa voce la porta il rimedio.
      ...(rimedio(r)?.label === NOMI.apriCartella ? [] : ['apriCartella']),
      ...(presente && o.rinominabile && !r.exe ? ['daiNome'] : []),
      ...(presente && r.nomeOriginale ? ['rimettiNome'] : []),
      ...link(r),
      ...percorso(r),
      ...perRiaverlo(r),
      'mostraNellaPagina',
      'rimuovi',
    ];
  }

  // I pulsanti della riga: le azioni che servono più spesso; l'elenco intero sta nel tasto destro. Togliere una voce
  // in attesa o in corso lo fanno già «Non scaricare» e «Annulla».
  function pulsanti(r, o = {}) {
    if (r.state === 'pending') return ['scarica', 'nonScaricare'];
    if (attivo(r)) return [...pausa(r), 'annulla'];
    if (o.domandaApri) return ['apriComunque', 'apriCartella', 'lasciaStare'];
    // Senza il file la cosa utile è riaverlo; la cartella resta nel tasto destro.
    if (r.state === 'completed' && !r.missing) return ['apriFile', 'apriCartella', 'rimuovi'];
    return [...perRiaverlo(r).slice(0, 1), 'rimuovi'];
  }

  function voce(id) {
    if (typeof id === 'object') return id;
    const R = global.SN_RINOMINA_UI || {};
    const label = id === 'daiNome' ? R.VOCE : id === 'rimettiNome' ? R.VOCE_RIMETTI : NOMI[id];
    return { id, label: label || '', ...(VERBI[id] ? { verbo: VERBI[id] } : {}), ...(SI.has(id) ? { si: true } : {}) };
  }
  const voci = (ids) => ids.map(voce).filter((v) => v.label);

  const api = {
    NOMI, nonFinito: (r) => nonFinito(r || {}), svuotabile: (r) => svuotabile(r || {}), rimedio: (r) => rimedio(r || {}),
rifacibile: (r) => rifacibile(r || {}), tasto: (r, o) => voci(tasto(r || {}, o)), pulsanti: (r, o) => voci(pulsanti(r || {}, o)),
  };
  global.SN_AZIONI_SCARICAMENTO = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
