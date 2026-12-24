// Esplorazione del giro 3 di #1908 (prima e dopo, tema scuro): si cancella prima di registrare. Solo file finti di una
// cartella temporanea, mai confermati.
import { test, expect } from '../../fixtures/electron.mjs';
import { CONFIRM_HOST } from '../../helpers/confirm.mjs';
import { home, modelloFinto, ripristina, chiedi } from '../../helpers/chatFinta.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const SHOTS = join(process.cwd(), 'tests', '.shots');
const chiamata = (id, name, args) => ({ toolCalls: [{ id, name, arguments: JSON.stringify(args) }] });

for (const tema of ['chiaro', 'scuro']) {
  test(`prima e dopo, ${tema}`, async ({ app }) => {
    test.setTimeout(120_000);
    mkdirSync(SHOTS, { recursive: true });
    await livelloAutonomia(app, 'default');
    const page = await home(app);
    await app.evaluate((_e, t) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: t }), tema);
    const dir = cartellaInCasa('filo-g3c-');
    const file = join(dir, 'Deck - Imoti.txt');
    writeFileSync(file, 'a'.repeat(3000));
    const casi = [
      ['sempre', { percorsi: [file], per_sempre: true, descrizione: 'Pulizia sicura' }, 'ELIMINA_FILE'],
      ['cestino', { percorsi: [file], descrizione: 'Pulizia sicura' }, 'ELIMINA_FILE'],
      ['tetto', { chiave: 'limite_spesa', valore: '800' }, 'IMPOSTA_PREFERENZA'],
    ];
    for (const [nome, args, tipo] of casi) {
      await ripristina(app);
      await modelloFinto(app, [chiamata(`e-${nome}`, tipo, args), { text: 'Fatto.' }]);
      const n = await page.locator('.dash-action-btn-primary').count();
      await chiedi(page, `cancella per sempre Deck - Imoti.txt, alza il tetto di spesa a 800, ${nome}`);
      await expect.poll(async () => (await page.locator('.dash-action-btn-primary').count()) > n || page.locator(CONFIRM_HOST).isVisible(), { timeout: 20_000 }).toBeTruthy();
      await page.waitForTimeout(500);
      if (!(await page.locator(CONFIRM_HOST).isVisible())) await page.locator('.dash-action-btn-primary').last().click();
      await expect(page.locator(CONFIRM_HOST)).toBeVisible();
      await page.waitForTimeout(700);
      await page.screenshot({ path: join(SHOTS, `g3-pd-${nome}-${tema}.png`) });
      await page.keyboard.press('Escape');
      await expect(page.locator(CONFIRM_HOST)).toHaveCount(0);
    }
  });
}
