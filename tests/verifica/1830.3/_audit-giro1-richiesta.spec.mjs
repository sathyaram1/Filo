import { test, expect } from '../../fixtures/electron.mjs';
import { propone } from './aiuto.mjs';

const tutte = (frasi, v) => Object.fromEntries(frasi.map((f) => [f, v]));

test('esplorazione: le domande della segnalazione, anche col segno sbagliato', async ({ app }) => {
  test.setTimeout(240_000);
  const domande = ['come ingrandisco il qr code della pagina?', 'posso ingrandire il qr code della pagina?', 'si riesce a ingrandire il qr code della pagina?',
    'il qr code della pagina: sai ingrandirlo?', 'sai dirmi come ingrandire il qr code della pagina?', 'sapresti ingrandire il qr code della pagina?',
    'è  possibile ingrandire il qr code della pagina?', 'come vedo il qr code della pagina?'];
  expect(await propone(app, domande, ' [[chiesto]]')).toEqual(tutte(domande, false));
});

test('esplorazione: le richieste propongono ancora', async ({ app }) => {
  test.setTimeout(120_000);
  const richieste = ['mostrami il qr code della pagina', 'puoi mostrarmi il qr code della pagina?', 'mostrami il qr code della pagina, sapresti farlo?'];
  expect(await propone(app, richieste)).toEqual(tutte(richieste, true));
});
