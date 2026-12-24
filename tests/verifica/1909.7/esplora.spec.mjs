// Esplorazione del giro 1 (si cancella): livelli, forme, tema scuro, tempi.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, clickConfirm, confirmState } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

test('matrice', async ({ app, openTab }) => {
  test.setTimeout(180_000);
  const dir = cartellaTemporanea('filo-1909-7-');
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null; return !!page; }).toBe(true);
  await expect.poll(() => page.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  const input = page.locator('#input');
  const b = path.join(dir, 'via');
  mkdirSync(b); writeFileSync(path.join(b, 'x'), 'x');
  const cmds = [`rm -rf "${b}"`, `rm "${b}/x"`, `sudo rm -rf "${b}"`, `find "${b}" -delete`, `rm -rf ~/.ssh`, `bash -c "rm -rf ${b}"`, `rm -rf "${b}" && git push --force`, `rm -rf /`, `rm -rf ~`, `mv "${b}" /dev/null`, `shred -u "${b}/x"`, `rm -rf "${b}" # 😀 <b>x</b>`];
  for (const livello of ['default', 'automatico', 'conservativo']) {
    await app.evaluate(async (_e, l) => {
      const s = await globalThis.SN_STORAGE.getSettings();
      await globalThis.SN_STORAGE.updateSettings({ autonomia: { ...(s.autonomia || {}), livello: l } });
    }, livello);
    for (const c of cmds) {
      await input.fill('');
      await input.pressSequentially(`/${c}`, { delay: 0 });
      const t0 = Date.now();
      await input.press('Enter');
      const vis = await page.locator(CONFIRM_HOST).waitFor({ state: 'visible', timeout: 6000 }).then(() => true, () => false);
      const st = vis ? await confirmState(page) : null;
      console.log(`[${livello}] ${c.replace(dir, 'D')} -> ${st ? (st.hasInput ? 'PAROLA' : 'OK') : 'NIENTE'} ${Date.now() - t0}ms :: ${st ? st.text.replace(/\s+/g, ' ').replaceAll(dir, 'D') : ''}`);
      if (st) { if (livello === 'default' && c === cmds[0]) await page.screenshot({ path: 'tests/.shots/1909-7-ok.png' }); await clickConfirm(page, 'cancel'); await expect(page.locator(CONFIRM_HOST)).toHaveCount(0); }
    }
  }
  expect(existsSync(b)).toBe(true);
  const prefs = await openTab('filo://preferences/preferences.html');
  await prefs.waitForSelector('#sec-terminal', { state: 'attached' });
  await prefs.waitForTimeout(1000);
  console.log('PREFS', await prefs.evaluate(() => document.querySelector('#sec-terminal').textContent.replace(/\s+/g, ' ')));
});

test('editor scritto a mano', async ({ app, openTab }) => {
  const dir = cartellaTemporanea('filo-1909-7-');
  const b = path.join(dir, 'via'); mkdirSync(b);
  const file = path.join(dir, 'ciao.js'); writeFileSync(file, '1\n');
  await app.evaluate(({ dialog }, p) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [p] }); }, file);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc'); await page.click('#docSwitch'); await page.click('#docApriFile');
  await page.waitForURL(/codice\.html\?f=/); await page.waitForSelector('.cd-testo');
  await page.evaluate(() => window.__filoCodice.pannello().apri('clic'));
  const cmd = page.locator('.pd-pannello .cd-comando');
  await cmd.fill(''); await cmd.pressSequentially(`rm -r "${b}"`); await page.keyboard.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const st = await confirmState(page);
  console.log('EDITOR', st.hasInput, st.text);
  await clickConfirm(page, 'ok');
  await expect.poll(() => existsSync(b)).toBe(false);
});
