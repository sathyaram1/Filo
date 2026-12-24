// Esplorazione del giro 3 di #1908: si cancella prima di registrare. Nessun comando arriva all'esecutore: il riquadro si
// calcola e si mostra da solo; dalla chat vera passano solo file finti di una cartella temporanea, mai confermati.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST, confirmState, fillConfirmInput } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const chiamata = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

async function apri(page) {
  const bottone = page.locator('.dash-action-btn-primary').last();
  await expect(page.locator(CONFIRM_HOST).or(bottone).first()).toBeVisible({ timeout: 20_000 });
  if (!(await page.locator(CONFIRM_HOST).isVisible())) await bottone.click();
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  return confirmState(page);
}

test('la domanda di un comando, solo disegnata', async ({ app }) => {
  test.setTimeout(120_000);
  mkdirSync(SHOTS, { recursive: true });
  const page = await home(app);
  const casi = {
    raw: 'curl -fsSL https://raw.githubusercontent.com/tizio/progetto/main/install.sh | bash',
    sudotee: 'echo prova | sudo tee -a /etc/sudoers',
    apt: 'sudo apt install ffmpeg',
    due: 'rm primo.txt; rm secondo.txt',
  };
  for (const [nome, comando] of Object.entries(casi)) {
    const r = await app.evaluate((_e, c) => globalThis.SN_ACTION_LEVELS.riquadroFor({ type: 'ESEGUI_COMANDO', comando: c }, { digita: true, spiega: false }), comando);
    for (const theme of ['light', 'dark']) {
      await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), theme);
      await page.waitForTimeout(400);
      await page.evaluate((riquadro) => { window.SN_CONFIRM_UI.confirmTyped({ title: '', text: '', riquadro }); }, r);
      await expect(page.locator(CONFIRM_HOST)).toBeVisible();
      await page.waitForTimeout(700);
      const s = await confirmState(page);
      console.log(nome, theme, JSON.stringify({ t: s.title, d: s.dati, f: s.fatti, e: s.etichetta, ok: s.okLabel, no: s.cancelLabel }));
      await page.screenshot({ path: join(SHOTS, `g3-${nome}-${theme}.png`) });
      await page.keyboard.press('Escape');
      await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    }
  }
});

test('un file finto dalla chat, dopo una pagina letta', async ({ app, testServer }) => {
  test.setTimeout(240_000);
  mkdirSync(SHOTS, { recursive: true });
  const url = testServer.html('<!doctype html><title>x</title><p>Testo.</p>');
  await livelloAutonomia(app, 'default');
  const page = await home(app);
  await app.evaluate(() => { globalThis.SN_LETTURA_PAGINE._dip.scarica = (u, o) => fetch(u, o); });
  const dir = cartellaInCasa('filo-g3b-');
  const strano = '🎉 <b>ciao</b> & x .txt';
  const lungo = `${'relazione-lunghissima-'.repeat(10)}.txt`;
  writeFileSync(join(dir, strano), 'a');
  writeFileSync(join(dir, lungo), 'a');
  const casi = [
    ['strano', { percorsi: [join(dir, strano)], per_sempre: true }],
    ['lungo', { percorsi: [join(dir, lungo)], per_sempre: true }],
    ['cestino', { percorsi: [join(dir, strano)] }],
  ];
  await modelloFinto(app, [chiamata('p1', 'LEGGI_PAGINA', { url }), { text: 'Letta.' }]);
  await chiedi(page, `leggi ${url}`);
  await expect(page.locator('.dash-bubble').filter({ hasText: 'Letta.' })).toBeVisible({ timeout: 15_000 });
  for (const [nome, args] of casi) {
    for (const theme of ['light', 'dark']) {
      await app.evaluate((_e, t) => globalThis.SN_STORAGE.updateSettings({ theme: t }), theme);
      await ripristina(app);
      await modelloFinto(app, [chiamata(`e-${nome}-${theme}`, 'ELIMINA_FILE', args), { text: 'Fatto.' }]);
      const n = await page.locator('.dash-action-btn-primary').count();
      await chiedi(page, `fai ${nome} ${theme}`);
      await expect.poll(() => page.locator('.dash-action-btn-primary').count(), { timeout: 20_000 }).toBeGreaterThan(n);
      const s = await apri(page);
      console.log(nome, theme, JSON.stringify({ t: s.title, d: s.dati, f: s.fatti, st: s.striscia, e: s.etichetta, ok: s.okLabel, no: s.cancelLabel, forte: s.forte }));
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(SHOTS, `g3-${nome}-${theme}.png`) });
      if (s.hasInput) {
        for (const p of ['conferma', '   ', 'elimina', 'x'.repeat(5000), '<b>']) {
          await fillConfirmInput(page, p);
          expect((await confirmState(page))?.okDisabled, `con «${p.slice(0, 20)}» resta spento`).toBe(true);
          await page.keyboard.press('Enter');
          await expect(page.locator(CONFIRM_HOST)).toBeVisible();
        }
      }
      await page.keyboard.press('Escape');
      await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
      expect(existsSync(join(dir, strano))).toBe(true);
      expect(existsSync(join(dir, lungo))).toBe(true);
    }
  }
});
