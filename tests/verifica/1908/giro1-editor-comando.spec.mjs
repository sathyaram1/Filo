// Verifica #1908 giro 1, porta chiusa: nell'Editor, «Esegui» con un comando che cancella per sempre deve aprire il riquadro
// forte e, scritte le parole, cancellare; non un avviso «versione di prima» che non lascia mai partire il comando.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, fillConfirmWords } from '../../helpers/confirm.mjs';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

test('nell\'Editor un comando che cancella per sempre chiede le parole e poi cancella', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const dir = cartellaTemporanea('filo-ver1908-ed-');
  const file = join(dir, 'pulisci.sh');
  const vecchio = join(dir, 'vecchio.txt');
  writeFileSync(file, 'echo ciao\n');
  writeFileSync(vecchio, 'x'.repeat(100));
  await livelloAutonomia(app, 'default');
  await app.evaluate(({ dialog }, pp) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: pp }); }, [file]);
  const page = await openTab('filo://editor/editor.html');
  await page.waitForSelector('#doc');
  await page.click('#docSwitch');
  await page.click('#docApriFile');
  await page.waitForURL(/codice\.html\?f=/);
  await page.waitForSelector('.cd-testo');
  await expect(page.locator('.cd-testo')).toHaveValue(readFileSync(file, 'utf8'));
  await page.evaluate(() => window.__filoCodice.pannello().apri('clic'));
  const pannello = page.locator('.pd-pannello');
  const cmd = pannello.locator('.cd-comando');
  await cmd.fill('rm vecchio.txt');
  await cmd.press('Enter');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10_000 });
  const s = await confirmState(page);
  expect(`${s.title}\n${s.text}`, 'il riquadro dice cosa cancella, non che la domanda è di una versione di prima').not.toMatch(/versione di Filo di prima|Da chiedere di nuovo/);
  expect(s.forte, 'cancellare per sempre vuole le parole').toBe(true);
  expect(s.title).toContain('vecchio');
  await fillConfirmWords(page);
  await clickConfirm(page, 'danger');
  await expect.poll(() => existsSync(vecchio), { timeout: 15_000 }).toBe(false);
});
