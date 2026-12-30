import { test, expect } from '../../fixtures/electron.mjs';
import { propone } from './aiuto.mjs';

const tutte = (frasi, v) => Object.fromEntries(frasi.map((f) => [f, v]));

test('r1 un comando seguito da «non so come aprirlo» resta una richiesta, e la proposta compare', async ({ app }) => {
  test.setTimeout(120_000);
  const richieste = ['mostrami il qr code della pagina, non so come aprirlo', 'mostrami il qr code della pagina, non so dove trovarlo',
    'come secondo passo vorrei vedere il qr code della pagina'];
  expect(await propone(app, richieste)).toEqual(tutte(richieste, true));
});
