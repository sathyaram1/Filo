// Verifica #4295, giro 1, rilievo 1: ogni punto del riquadro è una frase corta sola, il primo compreso.
import { test, expect } from '@playwright/test';
import { controllaNovita } from '../../../scripts/redattore.mjs';

const manifesto = Object.assign(new Map([['x', { id: 'x', title: 'X', invoke: '', inChat: true }]]), { STRUMENTO: {}, SOLO_A_MANO: '' });
const esito = (testo) => controllaNovita({ versione: '0.3.81', punti: [{ testo, da: [1], capacita: 'x', importanza: 3 }] },
  { blocco: { version: '0.3.81', features: ['Una riga'], fixes: [] }, manifesto });

test('r1 il primo punto lungo due frasi e oltre trecento caratteri si rifiuta, uno corto passa', () => {
  expect(esito('L’editor tiene anche l’ultima frase che scrivi.').ok).toBe(true);
  const lungo = `${'Adesso la home mostra una tua foto come sfondo e la adatta ai colori del tema che hai scelto '.repeat(2).trim()}. ${'Poi la cambi quando vuoi, anche ogni giorno, e torni a quella di prima '.repeat(2).trim()}.`;
  expect(lungo.length).toBeGreaterThan(300);
  expect(esito(lungo).ok).toBe(false);
});
