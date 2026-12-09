// Scacchissimi (#1378): i modelli che si possono sfidare nel gioco e la forma di una richiesta, per la pagina del gioco
// e per il main che la fa passare dal cancello. Il main accetta solo un modello di questo elenco. Logica pura;
// prove in tests/unit/scacchissimi.test.mjs.

(function (global) {
  'use strict';

  // L'elenco del gioco (arthropod-arena, js/constants.js): `inEvidenza` sono i pulsanti grandi del menu.
  const MODELLI = Object.freeze([
    { id: 'z-ai/glm-5.3-flash', nome: 'GLM 5.3 Flash', produttore: 'Z.ai', nota: 'Il miglior rapporto qualità/prezzo', inEvidenza: true },
    { id: 'deepseek/deepseek-v4.1-flash', nome: 'DeepSeek V4.1 Flash', produttore: 'DeepSeek', nota: 'Forte, veloce ed economico', inEvidenza: true },
    { id: 'xiaomi/mimo-v2.6-pro', nome: 'MiMo 2.6 Pro', produttore: 'Xiaomi', nota: 'Il più forte, ma ha un solo host: a volte non risponde', inEvidenza: true },
    { id: 'z-ai/glm-5.3', nome: 'GLM 5.3', produttore: 'Z.ai', nota: 'Fortissimo, più caro', inEvidenza: true },
    { id: 'z-ai/glm-5.2:free', nome: 'GLM 5.2', produttore: 'Z.ai', nota: 'Gratis', inEvidenza: true },
    { id: 'xiaomi/mimo-v2.6-flash', nome: 'MiMo 2.6 Flash', produttore: 'Xiaomi', nota: 'Economico, un solo host' },
    { id: 'moonshotai/kimi-k3', nome: 'Kimi K3', produttore: 'Moonshot', nota: 'Fortissimo ma costoso e lento' },
    { id: 'qwen/qwen3.8-27b', nome: 'Qwen 3.8 27B', produttore: 'Qwen', nota: 'Piccolo ma solido' },
    { id: 'minimax/minimax-m3', nome: 'MiniMax M3', produttore: 'MiniMax', nota: 'Una via di mezzo' },
    { id: 'google/gemma-4-31b-it', nome: 'Gemma 4 31B', produttore: 'Google', nota: 'Piccolo ed economico' },
    { id: 'openai/gpt-oss-120b', nome: 'gpt-oss 120B', produttore: 'OpenAI', nota: 'Il più economico, il più debole' },
  ].map((m) => Object.freeze(m)));

  // Le richieste del gioco: la mossa dell'avversario e la chat d'aiuto. Tetti larghi (il prompt di sistema del gioco è
  // sui 10.000 caratteri, lo stato di una partita di rado passa i 30.000): oltre, il rifiuto dice il numero.
  const TIPI = Object.freeze(['mossa', 'aiuto']);
  const TETTI = Object.freeze({ sistema: 60000, utente: 400000 });

  function modelloAmmesso(id) {
    return MODELLI.some((m) => m.id === id);
  }

  // → { ok: true, richiesta } oppure { ok: false, errore } con una frase che dice cosa non va.
  function richiestaValida(msg) {
    const m = msg && typeof msg === 'object' ? msg : {};
    const tipo = String(m.tipo || '');
    if (!TIPI.includes(tipo)) return { ok: false, errore: 'Richiesta del gioco non riconosciuta.' };
    const modello = m.modello == null || m.modello === '' ? '' : String(m.modello);
    if (tipo === 'mossa' && !modello) return { ok: false, errore: 'Manca il modello da sfidare.' };
    if (modello && !modelloAmmesso(modello)) return { ok: false, errore: 'Questo modello non è fra quelli che il gioco può sfidare.' };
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

  global.SN_SCACCHISSIMI = { MODELLI, TIPI, TETTI, modelloAmmesso, richiestaValida, messaggi, dalGioco };
})(typeof globalThis !== 'undefined' ? globalThis : self);
