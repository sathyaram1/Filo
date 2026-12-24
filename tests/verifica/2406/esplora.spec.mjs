import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { computerFinto, togliComputer, chiamate, voce, appVol, riga, nomi, apri, wav, AUDIO } from './aiuti.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const S = (n) => join('tests', '.shots', `v2406-${n}.png`);
test.afterEach(async ({ app }) => { await togliComputer(app); await ripristina(app).catch(() => {}); });
const log = (...a) => console.log('ESP', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));

test('A aspetto base, tanti, vuoto', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await page.waitForTimeout(800);
  await page.screenshot({ path: S('a0-home') });
  await apri(page);
  await expect(riga(page, 'spotify')).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: S('a1-light') });
  await riga(page, 'spotify').hover();
  await page.waitForTimeout(300);
  await page.screenshot({ path: S('a2-hover') });
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.mouse.move(400, 300);
  await page.waitForTimeout(600);
  await page.screenshot({ path: S('a3-dark') });
  await app.evaluate(() => {
    const a = globalThis.__audio;
    for (let i = 0; i < 25; i += 1) a.sessioni.push({ pid: 100 + i, id: `p${i}`, nome: i % 2 ? `Programma dal nome lunghissimo che non sta nella colonna numero ${i}` : `P${i}`, volume: i * 6, muto: i % 5 === 0, attivo: i % 3 !== 0, uscita: 'monitor', flussi: [100 + i] });
    a.uscite.push({ id: 'lunga', nome: 'Uscita dal nome lunghissimo che non sta di sicuro nella colonna destra (Driver)', breve: 'Uscita dal nome lunghissimo che non sta di sicuro nella colonna destra' });
  });
  await expect(riga(page, 'p24')).toHaveCount(1, { timeout: 8000 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: S('a4-tanti') });
  log('scroll', await appVol(page).evaluate((n) => [...[n], ...n.querySelectorAll('*')].filter((x) => x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY)).map((x) => [x.className, x.scrollHeight, x.clientHeight])));
  await app.evaluate(() => { Object.assign(globalThis.__audio, { uscite: [], ingressi: [], sessioni: [] }); });
  await expect(riga(page, 'p24')).toHaveCount(0, { timeout: 8000 });
  await page.screenshot({ path: S('a5-vuoto') });
});

test('B tastiera e riordino', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await expect(riga(page, 'spotify')).toBeVisible();
  const chi = () => page.evaluate(() => { const a = document.activeElement; return `${a.tagName}.${a.className}#${a.id}|${a.getAttribute('aria-label')}`; });
  for (let i = 0; i < 14; i += 1) { log('tab', i, await chi()); await page.keyboard.press('Tab'); }
  await riga(page, 'vlc').locator('input').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(200);
  log('dopo freccia', await chiamate(app), await riga(page, 'vlc').locator('input').inputValue());
  await page.mouse.move(400, 300);
  await app.evaluate(() => { for (const s of globalThis.__audio.sessioni) s.attivo = s.id === 'vlc'; });
  await page.waitForTimeout(3000);
  log('riordino', await nomi(page), await chi());
  // frecce giù dalle righe
  await riga(page, 'cuffie').focus();
  await page.keyboard.press('ArrowDown'); log('giu', await chi());
  await page.keyboard.press('ArrowDown'); log('giu', await chi());
  await page.keyboard.press('ArrowDown'); log('giu', await chi());
  await riga(page, 'vlc').locator('input').focus();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  log('esc da cursore', await appVol(page).isHidden(), await chi());
});

test('C velocita e sequenze con computer lento', async ({ app }) => {
  await computerFinto(app, { ritardo: 700 });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8000 });
  for (let i = 0; i < 5; i += 1) { await voce(page).click(); await page.waitForTimeout(60); await page.keyboard.press('Escape'); await page.waitForTimeout(60); }
  await voce(page).click();
  await page.waitForTimeout(100);
  await page.screenshot({ path: S('c1-attesa') });
  await expect(riga(page, 'spotify')).toBeVisible({ timeout: 8000 });
  await app.evaluate(() => { globalThis.__chiamate.length = 0; });
  // due uscite in fretta
  await riga(page, 'cuffie').click();
  await riga(page, 'monitor').click();
  await page.waitForTimeout(200);
  await page.screenshot({ path: S('c2-due-uscite') });
  await page.waitForTimeout(5000);
  log('uscite', await chiamate(app), await appVol(page).locator('.dash-sis-attuale').evaluateAll((n) => n.map((x) => x.dataset.id)), await app.evaluate(() => globalThis.__audio.uscite.filter((x) => x.attuale).map((x) => x.id)));
  // muto due volte in fretta
  await app.evaluate(() => { globalThis.__chiamate.length = 0; });
  const m = riga(page, 'spotify').locator('.dash-vol-muto');
  await m.click(); await m.click({ force: true }).catch(() => {});
  await page.waitForTimeout(3000);
  log('muto', await chiamate(app), await m.getAttribute('aria-pressed'));
  // trascino con computer lento e guardo che il cursore non torni indietro
  const c = riga(page, 'spotify').locator('input');
  const b = await c.boundingBox();
  await page.mouse.move(b.x + 8 + (b.width - 16) * 0.7, b.y + b.height / 2);
  await page.mouse.down();
  for (const p of [0.6, 0.5, 0.4, 0.3, 0.2]) { await page.mouse.move(b.x + 8 + (b.width - 16) * p, b.y + b.height / 2); await page.waitForTimeout(100); }
  await page.mouse.up();
  const serie = [];
  for (let i = 0; i < 40; i += 1) { serie.push(await c.inputValue()); await page.waitForTimeout(120); }
  log('serie cursore', [...new Set(serie)], await app.evaluate(() => globalThis.__audio.sessioni.find((s) => s.id === 'spotify').volume));
  // il cursore generale
  const g = appVol(page).locator('.dash-vol-tutto input');
  const h = await g.boundingBox();
  await page.mouse.click(h.x + 8 + (h.width - 16) * 0.9, h.y + h.height / 2);
  const s2 = [];
  for (let i = 0; i < 40; i += 1) { s2.push(await g.inputValue()); await page.waitForTimeout(120); }
  log('serie generale', s2.join(','));
  // muto generale
  await appVol(page).locator('.dash-vol-tutto .dash-vol-muto').click();
  await page.waitForTimeout(2500);
  log('muto generale', await appVol(page).locator('.dash-vol-tutto .dash-vol-muto').getAttribute('aria-pressed'), await app.evaluate(() => globalThis.__pc.volume));
});

test('D una lettura sola: una uscita sparisce mentre la clicco; errore', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await expect(riga(page, 'spotify')).toBeVisible();
  await app.evaluate(() => { globalThis.__audio.sessioni = globalThis.__audio.sessioni.filter((s) => s.id !== 'spotify'); });
  await riga(page, 'spotify').locator('.dash-vol-muto').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: S('d1-errore') });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: S('d2-errore-dopo') });
  log('errore resta', await appVol(page).locator('.dash-sis-errore:visible').allTextContents());
});
