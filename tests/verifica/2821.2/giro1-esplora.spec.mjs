// Verifica #2821.2, giro 1: un risultato che compare sotto il puntatore senza un suo movimento non è un passaggio.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = join(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'), '.shots');
mkdirSync(SHOTS, { recursive: true });

async function casa(app) {
  await homeIntera(app);
  const page = await home(app);
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#altroPiu')).toBeVisible({ timeout: 10_000 });
  return page;
}

async function semina(app) {
  await app.evaluate(async () => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const ora = Date.now();
    const iso = (minFa) => new Date(ora - minFa * 60_000).toISOString();
    const ev = [];
    const chat = (id, testi, minFa) => {
      ev.push(E.crea(E.TIPI.CHAT_APERTA, { chat: id }, { ts: iso(minFa), dispositivo: qui }));
      testi.forEach(([role, text], i) => ev.push(E.crea(E.TIPI.MESSAGGIO, { chat: id, msg: { role, text } }, { ts: iso(minFa - i * 0.1), dispositivo: qui, autore: role === 'user' ? 'utente' : 'filo' })));
      ev.push(E.crea(E.TIPI.CHAT_CHIUSA, { chat: id }, { ts: iso(minFa - 0.5), dispositivo: qui }));
    };
    chat('orche', [['user', 'come cacciano le orche?'], ['filo', 'In branco, con le onde.']], 300);
    for (let i = 0; i < 40; i++) chat(`x${i}`, [['user', `riempitivo numero ${i}`], ['filo', `risposta ${i}`]], 200 - i * 4);
    const ts = new Date(ora - 60_000).toISOString();
    ev.push(E.crea(E.TIPI.CHAT_APERTA, { chat: 'orchidee' }, { ts, dispositivo: qui }));
    ev.push(E.crea(E.TIPI.MESSAGGIO, { chat: 'orchidee', msg: { role: 'user', text: 'quando annaffio le orchidee?' } }, { ts, dispositivo: qui, autore: 'utente' }));
    ev.push(E.crea(E.TIPI.CHAT_CHIUSA, { chat: 'orchidee' }, { ts, dispositivo: qui }));
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
  });
}

const trovati = (page) => page.locator('.dash-bubble-user.dash-trovato');

test('frecce col puntatore fermo sopra l’elenco: lo scorrimento non porta il centro sul risultato sotto il puntatore', async ({ app }) => {
  test.setTimeout(90_000);
  await semina(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: 2500 } }));
  const page = await casa(app);
  await page.locator('#altro .dash-altro-app[data-tasto="1"][data-id="cerca"]').click();
  await page.locator('#cercaInput').fill('riempitivo');
  const voci = page.locator('#cercaRisultati .dash-cerca-msg');
  await expect(voci.nth(5)).toBeVisible();
  const n = await voci.count();
  const p = await page.locator('#cercaRisultati').boundingBox();
  const info = await page.locator('#cercaRisultati').evaluate((x) => ({ sh: x.scrollHeight, ch: x.clientHeight }));
  console.log('voci', n, 'pannello', JSON.stringify(p), JSON.stringify(info));
  const v2 = await voci.nth(2).boundingBox();
  await page.mouse.move(v2.x + 30, v2.y + v2.height / 2 - 3);
  await page.mouse.move(v2.x + 40, v2.y + v2.height / 2);
  await page.waitForTimeout(400);
  await page.locator('#cercaInput').focus();
  await page.evaluate(() => {
    window.__segnati = [];
    new MutationObserver((ms) => {
      for (const m of ms) {
        const n = m.target;
        if (n.classList && n.classList.contains('dash-trovato') && !String(m.oldValue || '').includes('dash-trovato')) window.__segnati.push(n.textContent.trim());
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  });
  const sbagli = [];
  for (let k = 0; k < Math.min(n, 30); k++) {
    await page.evaluate(() => { window.__segnati = []; });
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(400);
    const scelta = (await page.locator('#cercaRisultati .dash-cerca-voce.scelta .dash-cerca-titolo').textContent()).trim();
    const segnati = await page.evaluate(() => window.__segnati.filter((t) => t.startsWith('riempitivo')));
    const st = await page.locator('#cercaRisultati').evaluate((x) => x.scrollTop);
    if (segnati.some((t) => t !== scelta)) sbagli.push({ k, scelta, segnati, st });
  }
  console.log('sbagli', JSON.stringify(sbagli));
  await page.screenshot({ path: join(SHOTS, 'v2821-2-frecce.png') });
  expect(sbagli).toEqual([]);
});

test('lo stesso tremito della segnalazione con la home ingrandita al 110%', async ({ app }) => {
  test.setTimeout(60_000);
  await semina(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: 2500 } }));
  const page = await casa(app);
  await app.evaluate(({ webContents }) => { for (const w of webContents.getAllWebContents()) if (w.getURL().startsWith('filo://newtab')) w.setZoomFactor(1.1); });
  await page.waitForTimeout(300);
  await page.locator('#altro .dash-altro-app[data-tasto="1"][data-id="cerca"]').click();
  await page.locator('#cercaInput').fill('orch');
  const orchidee = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' });
  await expect(orchidee).toBeVisible();
  const r = await orchidee.boundingBox();
  const [x, y] = [r.x + r.width / 2 + 0.4, r.y + r.height / 2 + 0.3];
  await page.mouse.move(x, y);
  const bolla = page.locator('.dash-bubble-user', { hasText: 'quando annaffio le orchidee?' });
  await expect(bolla).toHaveClass(/dash-trovato/);
  await page.locator('#cercaInput').press('e');
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(x + 1.3, y + 0.7);
  await expect(orchidee).toHaveCount(0);
  await expect(page.locator('#cercaRisultati .dash-cerca-msg').first()).toBeVisible();
  await page.waitForTimeout(800);
  await expect(trovati(page)).toHaveText(['quando annaffio le orchidee?']);
});

test('tremito che entra nella riga accanto prima che arrivi l’elenco nuovo, poi fermo', async ({ app }) => {
  test.setTimeout(60_000);
  await semina(app);
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ ricercaFilo: { pausaMs: 2500 } }));
  const page = await casa(app);
  await page.locator('#altro .dash-altro-app[data-tasto="1"][data-id="cerca"]').click();
  await page.locator('#cercaInput').fill('orch');
  const orchidee = page.locator('#cercaRisultati .dash-cerca-msg', { hasText: 'orchidee' });
  await expect(orchidee).toBeVisible();
  const r = await orchidee.boundingBox();
  const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
  await page.mouse.move(x, y);
  const bolla = page.locator('.dash-bubble-user', { hasText: 'quando annaffio le orchidee?' });
  await expect(bolla).toHaveClass(/dash-trovato/);
  await page.locator('#cercaInput').press('e');
  await page.mouse.down();
  await page.mouse.up();
  // Esce dalla riga e ci rientra prima che torni la ricerca: il passaggio vero è sulle orchidee stesse.
  await page.mouse.move(x, r.y - 3);
  await page.mouse.move(x, y);
  await expect(orchidee).toHaveCount(0);
  await expect(page.locator('#cercaRisultati .dash-cerca-msg').first()).toBeVisible();
  await page.waitForTimeout(800);
  console.log('centro', JSON.stringify(await trovati(page).allTextContents()));
  await expect(trovati(page)).toHaveText(['quando annaffio le orchidee?']);
});
