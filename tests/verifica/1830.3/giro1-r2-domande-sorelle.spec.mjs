import { test, expect } from '../../fixtures/electron.mjs';
import { propone } from './aiuto.mjs';

test('r2 «potrei», «riesco a» e «posso» senza punto interrogativo sono domande come «posso…?»', async ({ app }) => {
  test.setTimeout(120_000);
  const domande = ['potrei inquadrare il qr code della pagina?', 'riesco a inquadrare il qr code della pagina?',
    'posso inquadrare il qr code della pagina', 'si riesce a inquadrare il qr code della pagina'];
  expect(await propone(app, domande, ' [[chiesto]]')).toEqual(Object.fromEntries(domande.map((f) => [f, false])));
});
