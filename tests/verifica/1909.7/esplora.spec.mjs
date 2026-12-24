// Esplorazione del giro 2: si cancella prima della critica.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

test.setTimeout(240_000);

async function home(app) {
  let win = null;
  await expect.poll(() => { win = app.windows().find((w) => w.url().startsWith('filo://newtab')) || null; return !!win; }, { timeout: 10_000 }).toBe(true);
  await expect(win.locator('#input')).toBeVisible({ timeout: 8_000 });
  await expect.poll(() => win.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  return win;
}
function bersaglio() {
  const dir = cartellaTemporanea('filo-1909-7-');
  const b = path.join(dir, 'via');
  mkdirSync(b);
  writeFileSync(path.join(dir, 'ciao.js'), 'console.log(1);\n');
  return { dir, b };
}
const appunti = (app, t) => app.evaluate(({ clipboard }, x) => clipboard.writeText(x), t);
async function chiede(page, campo) {
  await campo.press('Enter');
  try { await expect.poll(() => confirmState(page), { timeout: 8000 }).toBeTruthy(); } catch (_) { return { niente: true }; }
  const s = await confirmState(page);
  return { digita: s.hasInput, testo: s.text };
}
async function annulla(page) { if (await page.locator(CONFIRM_HOST).count()) { await clickConfirm(page, 'cancel'); await expect(page.locator(CONFIRM_HOST)).toHaveCount(0); } }

test('home', async ({ app }) => {
  const { b } = bersaglio();
  const page = await home(app);
  const input = page.locator('#input');
  const cmd = `/rm -rf "${b}"`;
  await input.pressSequentially(cmd);
  await appunti(app, ' xyz');
  await page.keyboard.press('Control+V');
  await page.keyboard.press('Control+Z');
  console.log('[home] incollo per sbaglio e annullo', await input.inputValue(), JSON.stringify(await chiede(page, input)));
  await annulla(page);
});

test('editor', async ({ app, openTab }) => {
  const { dir, b } = bersaglio();
  const file = path.join(dir, 'ciao.js');
  await app.evaluate(({ dialog }, pp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: pp }); }, [file]);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.click('#docSwitch');
  await page.click('#docApriFile');
  await page.waitForURL(/codice\.html\?f=/);
  await page.waitForSelector('.cd-testo');
  const cmd = page.locator('.pd-pannello .cd-comando');
  const apri = async () => { await page.evaluate(() => window.__filoCodice.pannello().apri('clic')); await expect(cmd).toBeVisible({ timeout: 8000 }); };
  await apri();
  const log = (n, r) => console.log(`[editor] ${n}:`, JSON.stringify(r));
  const c = 'rm -r "via"';

  await cmd.fill('');
  await appunti(app, c);
  await cmd.focus();
  await page.keyboard.press('Control+V');
  await page.locator('.pd-pannello [data-c="via"]').click();
  await expect.poll(() => confirmState(page), { timeout: 8000 }).toBeTruthy();
  log('bottone', await confirmState(page));
  await page.screenshot({ path: 'tests/.shots/1909-7-editor.png' });
  await annulla(page);

  await apri();
  await cmd.focus();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('rm -rf "via"');
  await expect(cmd).toHaveValue('rm -rf "via"');
  log('seleziono tutto e riscrivo a mano', await chiede(page, cmd));
  await annulla(page);
  await page.reload();
  await page.waitForSelector('.cd-testo');
  await apri();
  log(`riaperto «${await cmd.inputValue()}»`, await chiede(page, cmd));
  await annulla(page);

  // Incollato con un comando che non cancella ma è rischioso.
  await apri();
  await cmd.fill('');
  await appunti(app, 'chmod 700 via');
  await cmd.focus();
  await page.keyboard.press('Control+V');
  log('chmod incollato', await chiede(page, cmd));
  await annulla(page);

  // Trascinato davvero dal campo Cerca.
  await apri();
  await page.evaluate(() => { window.__tipi = []; document.querySelector('.pd-pannello .cd-comando').addEventListener('input', (e) => window.__tipi.push(e.inputType)); });
  await cmd.fill('');
  const cerca = page.locator('.pd-pannello [data-sr="find"]');
  if (await cerca.count()) {
    await cerca.fill(c);
    await cerca.selectText();
    const da = await cerca.boundingBox();
    const a = await cmd.boundingBox();
    if (da && a) {
      await page.mouse.move(da.x + 20, da.y + da.height / 2);
      await page.mouse.down();
      await page.mouse.move(da.x + 40, da.y + 10, { steps: 5 });
      await page.mouse.move(a.x + 20, a.y + a.height / 2, { steps: 10 });
      await page.mouse.up();
      await page.waitForTimeout(500);
    }
  }
  console.log('[editor] trascinato:', await cmd.inputValue(), JSON.stringify(await page.evaluate(() => window.__tipi)));
  if ((await cmd.inputValue()).startsWith('rm')) log('trascinato', await chiede(page, cmd));
  await annulla(page);

  // Svuotato, uscito, rientrato e Annulla.
  await apri();
  await cmd.fill('');
  await appunti(app, c);
  await cmd.focus();
  await page.keyboard.press('Control+V');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Delete');
  await page.keyboard.press('Control+Z');
  console.log('[editor] annulla:', await cmd.inputValue());
  if ((await cmd.inputValue()).includes('rm')) log('annullato', await chiede(page, cmd));
  await annulla(page);
  expect(existsSync(b)).toBe(true);
});
