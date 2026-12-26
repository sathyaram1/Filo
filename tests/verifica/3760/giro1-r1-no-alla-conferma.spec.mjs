// #3760, giro 1 — due cose chieste insieme, il modello ne fa una e quella chiede conferma: dopo il sì l'altra parte,
// dopo il no deve partire lo stesso, o Filo deve dire che non l'ha fatta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';
import { clickConfirm, scrollConfirmToEnd, CONFIRM_HOST } from '../../helpers/confirm.mjs';

const tema = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).theme);
const WIFI = { id: 'w1', name: 'computer', arguments: '{"azione":"wifi","acceso":false}' };
const SCURO = { id: 'p1', name: 'impostazioni', arguments: '{"azione":"imposta","chiave":"tema","valore":"scuro"}' };

async function prepara(app) {
  await app.evaluate(async () => {
    globalThis.__radio = [];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async radio(p) { globalThis.__radio.push(p); return { ok: true, acceso: p.acceso }; },
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
    });
    await globalThis.SN_STORAGE.updateSettings({ theme: 'light' });
  });
  const page = await home(app);
  await modelloFinto(app, [{ text: '', toolCalls: [WIFI] }, { text: '', toolCalls: [SCURO] }, { text: 'Tema scuro messo.' }]);
  await chiedi(page, 'spegni il wifi e metti il tema scuro');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  await scrollConfirmToEnd(page);
  await page.waitForTimeout(800);
  return page;
}

test('dopo il sì al Wi-Fi il tema chiesto insieme cambia', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await prepara(app);
  await clickConfirm(page, 'ok');
  await expect.poll(() => tema(app), { timeout: 10_000 }).toBe('dark');
  expect(await app.evaluate(() => globalThis.__radio.length)).toBe(1);
  await ripristina(app);
});

test('r1 dopo il no al Wi-Fi il tema chiesto insieme cambia lo stesso', async ({ app }) => {
  test.setTimeout(60_000);
  const page = await prepara(app);
  await clickConfirm(page, 'cancel');
  await expect.poll(() => tema(app), { timeout: 10_000, message: 'il tema era un\'altra richiesta: il no era solo per il Wi-Fi' }).toBe('dark');
  expect(await app.evaluate(() => globalThis.__radio.length)).toBe(0);
  expect((await chiamateAlModello(app)).length).toBeGreaterThan(1);
  await ripristina(app);
});
