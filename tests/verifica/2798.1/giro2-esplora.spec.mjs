// Verifica #2798.1, giro 2: esplorazione (si cancella prima del verdetto).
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

async function rispostaLunga(app, page) {
  await modelloFinto(app, [{ text: 'x' }]);
  await app.evaluate(() => {
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, onDelta }) => {
      let tutto = '';
      for (let i = 1; i <= 200; i++) {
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
  await expect.poll(() => bolle.evaluate((b) => b.scrollTop), { timeout: 15_000 }).toBeGreaterThan(50);
  return bolle;
}

function registra(page) {
  return page.evaluate(() => {
    window.__ev = [];
    const d = (t) => (t && t.closest ? (t.closest('.sn-menu-row-btn, .sn-menu-item') ? 'VOCE:' + (t.closest('.sn-menu-row-btn, .sn-menu-item').getAttribute('data-sn-verbo') || t.closest('.sn-menu-row-btn, .sn-menu-item').textContent.trim().slice(0, 20)) : (t.id || t.className || t.tagName)) : String(t));
    for (const tipo of ['pointerdown', 'mousedown', 'mouseup', 'click', 'pointerup']) {
      document.addEventListener(tipo, (e) => window.__ev.push(tipo + '>' + d(e.target) + ' menu=' + !!document.querySelector('.sn-menu')), true);
    }
  });
}

test('controllo: senza scorrimento, premere la prima voce le dà il clic', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casaBassa(app);
  const bolle = page.locator('#bubbles');
  const r = await bolle.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await page.waitForTimeout(700);
  await registra(page);
  const b = await menu.primaVoce.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(250);
  await page.mouse.up();
  await page.waitForTimeout(500);
  console.log('CONTROLLO', JSON.stringify(await page.evaluate(() => window.__ev)));
  await page.screenshot({ path: join(SHOTS, '2798-1-g2-controllo.png') });
});

test('chat che segue: premere la prima voce', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casaBassa(app);
  const bolle = await rispostaLunga(app, page);
  const r = await bolle.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  const s0 = await bolle.evaluate((b) => b.scrollTop);
  await page.waitForTimeout(700);
  const s1 = await bolle.evaluate((b) => b.scrollTop);
  console.log('SCROLL durante menu', s0, s1);
  await registra(page);
  const b = await menu.primaVoce.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(250);
  console.log('dopo down visibile', await menu.principale.isVisible());
  await page.mouse.up();
  await page.waitForTimeout(500);
  console.log('SEGUE', JSON.stringify(await page.evaluate(() => window.__ev)));
  await page.screenshot({ path: join(SHOTS, '2798-1-g2-segue.png') });
  await ripristina(app);
});

test('chat che segue: rotella sopra il menu, poi rotella sulla chat', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casaBassa(app);
  const bolle = await rispostaLunga(app, page);
  const r = await bolle.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  const m = await menu.principale.boundingBox();
  await page.mouse.move(m.x + m.width / 2, m.y + m.height / 2);
  await page.mouse.wheel(0, 120);
  await page.waitForTimeout(800);
  console.log('ROTELLA SUL MENU visibile', await menu.principale.isVisible());
  await page.mouse.move(r.x + 30, r.y + r.height - 30);
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(800);
  console.log('ROTELLA SULLA CHAT visibile', await menu.principale.isVisible());
  await ripristina(app);
});

test('chat che segue: scorrimento col dito sulla chat chiude il menu', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casaBassa(app);
  const bolle = await rispostaLunga(app, page);
  const r = await bolle.boundingBox();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  const menu = menuDi(page);
  await expect(menu.principale).toBeVisible();
  await page.waitForTimeout(700);
  console.log('prima del dito visibile', await menu.principale.isVisible());
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.synthesizeScrollGesture', { x: Math.round(r.x + 40), y: Math.round(r.y + r.height - 40), yDistance: 200, gestureSourceType: 'touch', speed: 800 });
  await page.waitForTimeout(800);
  console.log('DITO visibile', await menu.principale.isVisible());
  await ripristina(app);
});

test('il «+» della home: apri, chiudi, tasto destro subito', async ({ app }) => {
  test.setTimeout(90_000);
  const page = await casaBassa(app);
  for (const id of ['bacheca', 'impostazioni', 'profilo', 'cronologia']) {
    await page.locator(`#altro .dash-altro-app[data-tasto="1"][data-id="${id}"]`).first().focus();
    await page.keyboard.press('Delete');
  }
  const piu = page.locator('#altroPiu');
  await expect(piu).toHaveText(/4/);
  const col = page.locator('#right');
  const esiti = [];
  for (const attesa of [0, 30, 80, 150]) {
    await col.evaluate((c) => { c.scrollTop = 0; });
    await page.waitForTimeout(300);
    await piu.click();
    await page.waitForTimeout(attesa);
    await piu.click();
    const b = await piu.boundingBox();
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
    const s0 = await col.evaluate((c) => c.scrollTop);
    await page.waitForTimeout(700);
    const s1 = await col.evaluate((c) => c.scrollTop);
    const vis = await menuDi(page).principale.isVisible();
    esiti.push({ attesa, s0, s1, vis });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
  }
  // E col «+» appena aperto, tasto destro mentre la colonna sale.
  await col.evaluate((c) => { c.scrollTop = 0; });
  await page.waitForTimeout(300);
  await piu.click();
  const b = await piu.boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2, { button: 'right' });
  const s0 = await col.evaluate((c) => c.scrollTop);
  await page.waitForTimeout(700);
  const s1 = await col.evaluate((c) => c.scrollTop);
  esiti.push({ aperto: true, s0, s1, vis: await menuDi(page).principale.isVisible() });
  await page.screenshot({ path: join(SHOTS, '2798-1-g2-piu.png') });
  // L'utente scorre con la rotella sulla colonna: il menu si chiude.
  const c = await col.boundingBox();
  await page.mouse.move(c.x + 10, c.y + 10);
  await page.mouse.wheel(0, -150);
  await page.waitForTimeout(600);
  esiti.push({ rotellaUtente: true, vis: await menuDi(page).principale.isVisible() });
  console.log('PIU', JSON.stringify(esiti));
});
