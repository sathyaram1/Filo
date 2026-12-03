// Verifica #2798.1, giro 1: il menu del tasto destro resta durante uno scorrimento di Filo anche quando l'utente
// preme una sua voce. Il clic sulla voce non è uno scorrimento: il menu non deve sparire sotto il dito.
import { test, expect } from '../../fixtures/electron.mjs';
import { join, resolve, dirname } from 'node:path';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SHOTS = join(ROOT, 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });

async function casaBassa(app) {
  await homeIntera(app);
  const page = await home(app);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito).setContentSize(1280, 520));
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#input')).toBeVisible({ timeout: 10_000 });
  return page;
}

test('r1 la chat che segue la risposta: premere una voce del menu non lo fa sparire, e la voce agisce', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casaBassa(app);
  await modelloFinto(app, [{ text: 'x' }]);
  // Un modello che scrive a lungo, una riga ogni 80 ms: la chat scorre da sola per seguirlo.
  await app.evaluate(() => {
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      let tutto = '';
      for (let i = 1; i <= 150; i++) {
        const pezzo = `Riga numero ${i} della risposta lunga.\n\n`;
        tutto += pezzo;
        try { onDelta && onDelta(pezzo); } catch (_) {}
        await new Promise((r) => setTimeout(r, 80));
      }
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: tutto, toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
  await chiedi(page, 'scrivimi una risposta lunga');
  const bolle = page.locator('#bubbles');
  // La chat ha già cominciato a scorrere da sola.
  await expect.poll(() => bolle.evaluate((b) => b.scrollTop), { timeout: 15_000 }).toBeGreaterThan(50);

  const r = await bolle.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await page.waitForTimeout(700);
  await expect(menu.principale).toBeVisible();

  const voce = menu.primaVoce;
  await expect(voce).toBeVisible();
  // L'ascolto del clic si mette prima di premere: messo a tasto giù arrivava dopo il rilascio (giro 2).
  await voce.evaluate((v) => {
    window.__voceCliccata = false;
    v.addEventListener('click', () => { window.__voceCliccata = true; }, { once: true });
  });
  const b = await voce.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(SHOTS, '2798-1-g1-voce-premuta-chat.png') });
  // Mentre il dito è sulla voce la chat continua a scorrere da sola: il menu resta, e la voce riceve il clic.
  await expect(menu.principale).toBeVisible();
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__voceCliccata), { timeout: 2000 }).toBe(true);
  await ripristina(app);
});
