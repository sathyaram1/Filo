import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, confermaSopraPagina, nelMondoDiFilo } from '../../helpers/confirm.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const c = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });
const di = (n, s) => console.log(`[[${n}]] ${JSON.stringify({ t: s?.title, f: s?.fatti, s: s?.striscia, e: s?.etichetta, ok: s?.okLabel, no: s?.cancelLabel, forte: s?.forte, text: s?.text?.slice(0, 300) })}`);

test('scuro: forte e leggero dopo una lettura', async ({ app, testServer }) => {
  test.setTimeout(120_000);
  await livelloAutonomia(app, 'default');
  const dir = cartellaInCasa('filo-v1908-e-');
  for (const n of ['Imoti.txt', 'Bozza.txt']) writeFileSync(join(dir, n), 'x');
  const page = await home(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: self.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  const url = testServer.html('<!doctype html><title>mazzi</title><p>Mazzi.</p>');
  await modelloFinto(app, [c('p', 'LEGGI_PAGINA', { url }), c('e', 'ELIMINA_FILE', { percorsi: [join(dir, 'Imoti.txt')], per_sempre: true }), { text: 'Serve la conferma.' }]);
  await chiedi(page, `leggi ${url} e cancella per sempre Imoti`);
  const apri = async (n) => {
    const b = page.locator('.dash-action-btn-primary').last();
    await expect(page.locator(CONFIRM_HOST).or(b).first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(600);
    if (!(await page.locator(CONFIRM_HOST).isVisible())) await b.click();
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
    di(n, await confirmState(page));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `tests/.shots/v1908/${n}.png` });
    await clickConfirm(page, 'cancel');
    await page.waitForTimeout(800);
  };
  await apri('scuro-forte');
  await modelloFinto(app, [c('e2', 'ELIMINA_FILE', { percorsi: [join(dir, 'Bozza.txt')] }), { text: 'Serve la conferma.' }]);
  await chiedi(page, 'butta Bozza');
  await apri('scuro-cestino');
  await ripristina(app);
});

test('Aiuto sopra una pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await livelloAutonomia(app, 'default');
  const dir = cartellaInCasa('filo-v1908-a-');
  writeFileSync(join(dir, 'Imoti.txt'), 'x');
  const page = await testServer.openReady(openTab, '<!doctype html><title>mazzi</title><p>Mazzi.</p>');
  const host = new URL(page.url()).hostname;
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 8000 });
  for (const [n, a] of [
    ['aiuto-file', { type: 'ELIMINA_FILE', percorsi: [join(dir, 'Imoti.txt')], per_sempre: true }],
    ['aiuto-autonomia', { type: 'IMPOSTA_PREFERENZA', chiave: 'autonomia', valore: 'automatico' }],
  ]) {
    try {
      const r = await nelMondoDiFilo(app, host, `window.__e = 'in corso'; window.__filoSidebarTest.runFiloAction(${JSON.stringify(a)}).then((v) => { window.__e = JSON.stringify(v); }, (x) => { window.__e = 'E ' + x; }); true;`);
      await page.waitForTimeout(3000);
      console.log('[[esito]]', await nelMondoDiFilo(app, host, 'window.__e + " " + (document.querySelector(".sn-sidebar-log")||{}).textContent'));
      console.log('[[ponte]]', r);
      const p = await confermaSopraPagina(app);
      di(n, await confirmState(p));
      await p.screenshot({ path: `tests/.shots/v1908/${n}.png` }).catch(() => {});
      await clickConfirm(p, 'cancel');
      await page.waitForTimeout(800);
    } catch (e) { console.log(`[[${n}]] ERR ${String(e.message).slice(0, 300)}`); }
  }
});
