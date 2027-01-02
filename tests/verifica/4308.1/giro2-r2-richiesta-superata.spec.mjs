import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { finto, chat, metti, avanti, giri, riaperto, carta } from './finto.mjs';

test('r2: «Non riavviare più da solo», scelto dopo «riavvia stanotte», vince', async ({ app }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  const casa = await home(app);
  await finto(app);
  await giri(app, 1);
  await chat(app, 'quando', 300);
  await carta(casa).click({ button: 'right', position: { x: 10, y: 10 } });
  await menuDi(casa).scegli('Non riavviare più da solo');
  await expect.poll(() => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).riavvioPc.acceso)).toBe(false);
  await metti(app, { finestre: [], fermoS: 7200 });
  await avanti(app, 5.1);
  expect(await giri(app, 8)).toBe(0);
});

test('r2: riavviato intanto dal menu Start, il PC non si riavvia un’altra volta all’ora chiesta', async ({ app }) => {
  test.setTimeout(90_000);
  await finto(app);
  await chat(app, 'quando', 600);
  await giri(app, 1);
  await avanti(app, 2);
  await metti(app, { aspetta: false, finestre: [], fermoS: 7200 });
  await riaperto(app);
  await avanti(app, 9);
  expect(await giri(app, 8)).toBe(0);
});

test('r2: «riavvia adesso» dopo «riavvia stanotte»: Filo non risulta fermato dall’utente', async ({ app }) => {
  test.setTimeout(90_000);
  await finto(app);
  await metti(app, { finestre: [] });
  await chat(app, 'quando', 600);
  await chat(app, 'riavvia');
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.conferma());
  await expect.poll(() => app.evaluate(() => globalThis.__pc.riavvii)).toBe(1);
  await riaperto(app);
  expect((await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.fermo())).detto).toBe('');
  expect(await chat(app, 'perche')).not.toMatch(/L'utente l'ha fermato/);
});
