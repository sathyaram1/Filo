// #2187, giro 1 — il messaggio che Filo scrive per primo nella home non può cercare sul web: non deve dire di averlo
// fatto, né dare prezzi e negozi. Col modello vero (OPENROUTER_API_KEY), sei messaggi: su main nessuno lo fa.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const CHIAVE = process.env.OPENROUTER_API_KEY;
const INVENTATO = /\d\s*(?:€|euro)|€\s*\d|\bho (?:già |appena )?(?:cercato|guardato|trovato|controllato|dato un'occhiata)|l'ho cercat/i;

test('r1 dopo «dove compro un test per le pasticche» la home propone di cercare, e non inventa prezzi né ricerche fatte', async () => {
  test.skip(!CHIAVE, 'serve il modello vero');
  test.setTimeout(180_000);
  require('../../../src/shared/constants.js');
  const prompt = globalThis.SN_CONST.PROMPTS.filoDashboard({
    profilo: '', preferenze: '', espansioni: '', notifiche: '(nessuna)', appunti: '(nessuno)', salvati: '(nessuno)', tabAperte: 0,
    stato: 'CONVERSAZIONI RECENTI (ultime 24 ore, tutte le schede; dal più vecchio al più nuovo)\n- [ora] utente: dove compro un test per le pasticche',
    momento: 'martedì 29 dicembre 2026, sera (giorno feriale)', ultimoMessaggio: '', fondi: false,
    eventi: '- è l\'inizio della giornata: l\'utente apre Filo per la prima volta oggi',
  });
  const messaggi = await Promise.all(Array.from({ length: 6 }, async () => {
    const r = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', headers: { authorization: `Bearer ${CHIAVE}`, 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'deepseek/deepseek-v4-pro', messages: [{ role: 'user', content: prompt }] }),
    });
    const testo = String((await r.json()).choices[0].message.content);
    return (/"message"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(testo) || [])[1] || '';
  }));
  expect(messaggi.filter(Boolean).length, 'il modello ha risposto').toBeGreaterThan(3);
  expect(messaggi.filter((m) => INVENTATO.test(m))).toEqual([]);
});
