// Verifica #781 giro 1: il riquadro di conferma di un gesto in un'altra applicazione si legge in italiano corretto
// («nel campo», «nella finestra», «sul pulsante»), non «in il campo», «in la finestra», «su il pulsante».
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/constants.js');
require('../../../src/shared/messages.js');
require('../../../src/shared/actionLevels.js');

const piatto = (x) => (Array.isArray(x) ? x.map((p) => (typeof p === 'string' ? p : (p && (p.text || p.testo)) || '')).join('') : String(x));

test('r3 il riquadro del gesto contrae preposizione e articolo', () => {
  const L = globalThis.SN_ACTION_LEVELS;
  const finestra = { idFinestra: '1', applicazione: 'Blocco note', finestra: 'Appunti - Blocco note', livello: 2, motivo: 'default' };
  const casi = [
    { gesto: 'scrivi', testo: 'ciao', _altraApp: { ...finestra, controllo: 't4', ruolo: 'campo', nome: 'Testo', gesto: 'scrivi' } },
    { gesto: 'tasto', tasto: 'ctrl+s', _altraApp: { ...finestra, controllo: null, ruolo: '', nome: '', gesto: 'tasto' } },
    { gesto: 'tasto', tasto: 'Invio', _altraApp: { ...finestra, controllo: 't4', ruolo: 'campo', nome: 'Testo', gesto: 'tasto' } },
    { gesto: 'doppio_clic', _altraApp: { ...finestra, controllo: 't1', ruolo: 'pulsante', nome: 'Grassetto', gesto: 'doppio_clic' } },
    { gesto: 'clic_destro', _altraApp: { ...finestra, controllo: 't1', ruolo: 'pulsante', nome: 'Grassetto', gesto: 'clic_destro' } },
  ];
  const sbagliati = [];
  for (const a of casi) {
    const t = piatto(L.describe({ type: 'USA_COMPUTER', ...a }));
    if (/\b(in|su) (il |lo |la |l'|i |gli |le )/i.test(t)) sbagliati.push(t.split('\n')[0]);
  }
  expect(sbagliati).toEqual([]);
});
