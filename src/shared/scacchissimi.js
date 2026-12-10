// Scacchissimi (#1378): la forma di una richiesta del gioco al cancello di Filo e chi può farla. I modelli che si
// sfidano sono quelli di Filo (il registro), scelti nel gioco: qui nessun nome di modello. Logica pura;
// prove in tests/unit/scacchissimi.test.mjs.

(function (global) {
  'use strict';

  // Le richieste del gioco: la mossa del modello sfidato e la chat d'aiuto. Tetti larghi (il prompt di sistema del
  // gioco è sui 10.000 caratteri, lo stato di una partita di rado passa i 30.000): oltre, il rifiuto dice il numero.
  const TIPI = Object.freeze(['mossa', 'aiuto']);
  const TETTI = Object.freeze({ sistema: 60000, utente: 400000, modello: 220 });

  // → { ok: true, richiesta } oppure { ok: false, errore } con una frase che dice cosa non va. Il modello lo controlla
  // il cancello (registro, politica, crediti), come quello scelto nella Chat pura.
  function richiestaValida(msg) {
    const m = msg && typeof msg === 'object' ? msg : {};
    const tipo = String(m.tipo || '');
    if (!TIPI.includes(tipo)) return { ok: false, errore: 'Richiesta del gioco non riconosciuta.' };
    const modello = typeof m.modello === 'string' ? m.modello.trim() : '';
    if (tipo === 'mossa' && !modello) return { ok: false, errore: 'Manca il modello da sfidare.' };
    if (modello.length > TETTI.modello) return { ok: false, errore: 'Il nome del modello è troppo lungo.' };
    const sistema = typeof m.sistema === 'string' ? m.sistema : '';
    const utente = typeof m.utente === 'string' ? m.utente : '';
    if (!utente.trim()) return { ok: false, errore: 'La richiesta al modello è vuota.' };
    if (sistema.length > TETTI.sistema) {
      return { ok: false, errore: `Le istruzioni per il modello sono troppo lunghe: ${sistema.length} caratteri, il massimo è ${TETTI.sistema}.` };
    }
    if (utente.length > TETTI.utente) {
      return { ok: false, errore: `La richiesta al modello è troppo lunga: ${utente.length} caratteri, il massimo è ${TETTI.utente}.` };
    }
    return { ok: true, richiesta: { tipo, modello, sistema, utente } };
  }

  // I messaggi per il cancello: le istruzioni del gioco come sistema, lo stato della partita come domanda.
  function messaggi({ sistema, utente }) {
    return [
      ...(sistema && sistema.trim() ? [{ role: 'system', content: sistema }] : []),
      { role: 'user', content: utente },
    ];
  }

  // Solo la pagina del gioco: un sito o un'altra pagina di Filo non spende a nome di chi gioca.
  function dalGioco(origin) {
    return /^filo:\/\/scacchissimi(\/|$)/i.test(String(origin || ''));
  }

  // I modelli nel menu del gioco: quello di partenza per primo, poi gli altri del registro nell'ordine di Filo. I primi
  // IN_EVIDENZA sono i pulsanti grandi, gli altri stanno sotto «Altri modelli». `partenza.daChat`: il campo del gioco
  // è vuoto o non può partire, e il primo è quello della chat.
  const IN_EVIDENZA = 4;
  function elencoDelMenu(registro, partenza) {
    const voci = (Array.isArray(registro) ? registro : []).filter((v) => v && typeof v.ref === 'string' && v.ref);
    const primo = partenza && partenza.ref ? voci.findIndex((v) => v.ref === partenza.ref) : -1;
    const ordinate = primo > 0 ? [voci[primo], ...voci.slice(0, primo), ...voci.slice(primo + 1)] : voci;
    const nota = partenza && partenza.daChat ? 'quello della chat di Filo' : 'quello scelto in Filo per Scacchissimi';
    return ordinate.map((v, i) => ({
      id: v.ref,
      name: String(v.nome || v.ref),
      maker: String(v.modello || ''),
      note: i === 0 && primo >= 0 ? nota : '',
      featured: i < IN_EVIDENZA,
      fornitore: String(v.fornitore || 'openrouter'),
      modello: String(v.modello || ''),
    }));
  }

  global.SN_SCACCHISSIMI = { TIPI, TETTI, IN_EVIDENZA, richiestaValida, messaggi, dalGioco, elencoDelMenu };
})(typeof globalThis !== 'undefined' ? globalThis : self);
