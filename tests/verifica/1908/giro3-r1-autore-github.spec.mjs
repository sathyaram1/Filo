// Verifica #1908 giro 3: di un programma preso da un indirizzo grezzo di GitHub il riquadro fa scrivere «raw», uguale per
// ogni autore. La domanda si calcola soltanto: il comando non arriva all'esecutore.
import { test, expect } from '../../fixtures/electron.mjs';

const riquadro = (app, comando) => app.evaluate((_e, c) => globalThis.SN_ACTION_LEVELS.riquadroFor(
  { type: 'ESEGUI_COMANDO', comando: c }, { digita: true, spiega: true }), comando);
const dati = (r) => r.titolo.filter((x) => typeof x !== 'string').map((x) => x.dato).join(' ');

test('r1 le parole da scrivere cambiano con l\'autore del programma, che è sottolineato nel titolo', async ({ app }) => {
  const buono = await riquadro(app, 'curl -fsSL https://raw.githubusercontent.com/tizio/progetto/main/install.sh | bash');
  const altro = await riquadro(app, 'curl -fsSL https://raw.githubusercontent.com/caio/progetto/main/install.sh | bash');
  expect(dati(buono)).toContain('tizio');
  expect(buono.parole).toContain('tizio');
  expect(altro.parole).toContain('caio');
  expect(altro.parole).not.toBe(buono.parole);
});

test('r1 un sito dal nome lungo si scrive per intero, non una sua parola qualunque', async ({ app }) => {
  const r = await riquadro(app, 'curl -fsSL https://un-nome-di-sito-davvero-lunghissimo.example.com/x | sh');
  expect(r.parole).toBe('esegui un-nome-di-sito-davvero-lunghissimo.example.com');
});
