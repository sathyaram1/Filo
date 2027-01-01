import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { windowsFinto, giorni, passi, chiedi, bolla } from './windowsFinto.mjs';

const usaOpera = (app) => app.evaluate(() => { const g = globalThis.__w; g.uso = [...g.uso, { nome: '{6D80}\\Opera\\opera.exe', quando: g.adesso }]; });

test('r4 Opera aperto fra la proposta e il sì non si toglie senza chiedere', async ({ app }) => {
  await windowsFinto(app);
  const casa = await home(app);
  await chiedi(app, {});
  await giorni(app, 0.4);
  await usaOpera(app);
  await bolla(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  await expect(bolla(casa, 'resoconto')).toContainText('Ho installato', { timeout: 15_000 });
  expect(await passi(app)).not.toContain('p-opera');
});

test('r4 Opera usato per tre settimane, «Riprova» non lo toglie senza chiedere', async ({ app }) => {
  await windowsFinto(app);
  const casa = await home(app);
  await app.evaluate(() => { const g = globalThis.__w; g.veri = globalThis.SN_SALUTE_MAIN; g.no = true; });
  await app.evaluate(() => {
    const g = globalThis.__w;
    globalThis.SN_SALUTE_MAIN.imposta({ poteri: async () => (g.no ? { ok: false, causa: 'rifiutato' } : { ok: true, chiudi() {}, async passo({ fai, id }) { g.passi.push(id || fai); return { ok: true, letto: true, ora: { versione: '31.0.2.2', inf: 'oem2.inf' } }; } }) });
  });
  await chiedi(app, {});
  await bolla(casa, 'proposta').getByRole('button', { name: 'Sistema tutto' }).click();
  const r = bolla(casa, 'resoconto');
  await expect(r).toContainText('hai detto no', { timeout: 15_000 });
  await giorni(app, 21);
  await usaOpera(app);
  await app.evaluate(() => { globalThis.__w.no = false; });
  await r.getByRole('button', { name: 'Riprova' }).click();
  await expect(r).toContainText('Ho installato', { timeout: 15_000 });
  expect(await passi(app)).not.toContain('p-opera');
});
