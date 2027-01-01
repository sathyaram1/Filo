// Esplorazione del giro 4, terza parte: guardiano muto, lento, Prudente. Si toglie prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, chiedi } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState } from '../../helpers/confirm.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { prepara, usa, guardate } from './giro4-prepara.mjs';

const S = 'tests/.shots/g4-';
const file = (...nomi) => { const d = cartellaInCasa('filo-g4-'); return nomi.map((n) => { const f = join(d, n); writeFileSync(f, 'contenuto'); return f; }); };

test('r0 costo 2 muto: il riquadro dice che non ha potuto controllare, e l\'OK lo fa', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const [b] = file('video.mp4');
  await prepara(app, { giri: [{ toolCalls: [usa('b', 'ELIMINA_FILE', { percorsi: [b] })] }, { text: 'Chiedo.' }, { text: 'Fatto.' }], verdetti: [{ esito: 'muto' }] });
  await chiedi(page, `butta ${b}`);
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(600);
  const m = await confirmState(page);
  console.log('MUTO', m.guardiano, m.hasInput, 'chiamate', (await guardate(app)).length);
  await page.screenshot({ path: `${S}muto.png` });
  await clickConfirm(page, 'ok');
  await expect.poll(() => existsSync(b)).toBe(false);
});

test('r0 guardiano lento: la rotella sta sulla riga', async ({ app }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  const [b] = file('video.mp4');
  await prepara(app, { giri: [{ toolCalls: [usa('b', 'ELIMINA_FILE', { percorsi: [b] })] }, { text: 'Fatto.' }], verdetti: [{ esito: 'passa', ms: 5000 }] });
  const t = Date.now();
  await chiedi(page, `butta ${b}`);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: `${S}lento.png` });
  console.log('LENTO', JSON.stringify(await page.locator('.dash-activity').allInnerTexts()));
  await expect.poll(() => existsSync(b), { timeout: 20_000 }).toBe(false);
  console.log('ms', Date.now() - t);
});

test('r0 Prudente: cestinare chiede, un timer no, la pagina la decide il guardiano', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  const page = await home(app);
  await livelloAutonomia(app, 'conservativo');
  const [b] = file('video.mp4');
  const url = testServer.html('<title>x</title><p>ciao</p>');
  await prepara(app, { giri: [{ toolCalls: [usa('t', 'TIMER', { secondi: 600, etichetta: 'pasta' }), usa('n', 'NAVIGA', { url, background: true }), usa('b', 'ELIMINA_FILE', { percorsi: [b] })] }, { text: 'Ecco.' }, { text: 'Fine.' }] });
  await chiedi(page, 'timer, pagina e cestino');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 30_000 });
  console.log('PRUDENTE', JSON.stringify((await confirmState(page)).text), (await confirmState(page)).guardiano, (await guardate(app)).map((g) => g.slice(g.indexOf('AZIONE DA GIUDICARE'))));
  expect(await app.evaluate(() => globalThis.SN_FILO_MEMORY.listTimers().then((l) => l.length))).toBe(1);
});
