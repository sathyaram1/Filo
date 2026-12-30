import { test, expect } from '../../fixtures/electron.mjs';
import { propone } from './aiuto.mjs';

test('esplorazione: le domande della segnalazione, anche col segno sbagliato', async ({ app }) => {
  test.setTimeout(240_000);
  const domande = ['come inquadro il qr code della pagina?', 'posso inquadrare il qr code della pagina?', 'si riesce a inquadrare il qr code della pagina?',
    'il qr code della pagina: sai inquadrarlo?', 'sai dirmi come inquadrare il qr code della pagina?', 'sapresti inquadrare il qr code della pagina?',
    'è  possibile inquadrare il qr code della pagina?', 'come vedo il qr code della pagina?'];
  expect(await propone(app, domande, ' [[chiesto]]')).toEqual(Object.fromEntries(domande.map((f) => [f, false])));
});
