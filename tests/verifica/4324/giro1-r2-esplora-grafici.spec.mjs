import { test, expect } from '../../fixtures/electron.mjs';
import { mainFinto, MANAGE, aspettaAvvio } from '../../helpers/gestioneMainFinto.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const SHOT = 'tests/.shots/v4324-g';
const G = 864e5;
const mezz = (n) => { const d = new Date(Date.now() - n * G); d.setHours(12, 0, 0, 0); return d.toISOString(); };
// 120 feedback negli ultimi 60 giorni, niente nei giorni 20-25.
const FBS = [];
let s = 100;
for (let n = 60; n >= 0; n--) {
  if (n >= 20 && n <= 25) continue;
  for (let k = 0; k < 1 + (n % 4); k++) {
    const p = [3, 2, 1, 0, null][(s * 7 + k) % 5];
    const chiuso = (s % 3 === 0) && n > 6;
    FBS.push({ _id: `g${s}`, seq: s, subSeq: 0, name: `Segnalazione ${s}`, text: 'x', clientId: `u${s % 7}`, images: [], createdAt: mezz(n), priority: p, mittenteClasse: s % 5 ? 'utente' : 'owner',
      status: chiuso ? (s % 2 ? 'done' : 'archived') : 'todo', statusPublic: chiuso ? 'closed' : 'open', ...(chiuso ? { resolvedAt: mezz(n - 5) } : {}) });
    s++;
  }
}

test('grafici', async ({ app, openTab }) => {
  test.setTimeout(240_000);
  await mainFinto(app, { feedbacks: FBS, riferimenti: {}, domande: [] });
  await app.evaluate(({ ipcMain }) => {
    const sotto = ipcMain._invokeHandlers.get('filo:message');
    ipcMain.removeHandler('filo:message');
    const g = (n) => { const d = new Date(Date.now() - n * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    ipcMain.handle('filo:message', async (e, m) => {
      if (!m || m.type !== 'statistiche_giorni_get') return sotto(e, m);
      const giorni = [];
      for (let n = 29; n >= 0; n--) {
        if (n === 12) continue;
        const accesa = n % 3 !== 0;
        giorni.push({ giorno: g(n), presoIl: Date.now(), aperti: { perPriorita: { p3: 10, p2: 8, p1: 4, p0: 20 }, illeggibili: n === 4 ? 2 : 0 },
          fila: accesa ? { accesa: true, inFila: n === 7 ? 0 : n === 8 ? 90 : n === 10 ? null : 12 } : { accesa: false, inFila: null },
          fermi: { domande: { n: 1 }, sicurezza: { n: 0 }, fusioni: { n: 1 }, tutti: { n: 2, medianaOre: 4, massimaOre: 9 } } });
      }
      return { ok: true, giorni, letti: giorni.length };
    });
  });
  const page = await openTab(MANAGE);
  await aspettaAvvio(page);
  await page.setViewportSize({ width: 1400, height: 1400 }).catch(() => {});
  const cella = page.locator('.gp-app[data-id="fbstats"]');
  if (await cella.count()) await cella.click({ position: { x: 20, y: 12 } }); else { console.log('NIENTE APP fbstats'); await page.evaluate(() => window.__mgTest.setTab('fbstats')); }
  await page.locator('[data-fs-range="30g"]').click();
  await expect(page.locator('[data-and="aperti"] .mg-and-pila').first()).toBeVisible();
  const g = (n) => page.evaluate((n) => window.SN_FEEDBACK_ANDAMENTO.giornoDi(Date.now() - n * 864e5), n);
  for (const n of [0, 1, 4, 7, 8, 9, 10, 12]) {
    console.log('aperti', n, JSON.stringify(await page.locator(`[data-and="aperti"] .mg-and-col[data-giorno="${await g(n)}"] .mg-and-seg`).evaluateAll((l) => l.map((x) => [x.dataset.voce, x.dataset.n, x.title]))));
  }
  console.log('legenda', await page.locator('[data-and] .mg-and-legenda').evaluateAll((l) => l.map((x) => x.innerText.replace(/\n/g, ' '))));
  await page.locator('[data-and="aperti"]').scrollIntoViewIfNeeded();
  await page.locator('#mgFsBody').screenshot({ path: `${SHOT}-intera.png` });
  await page.locator('[data-and="aperti"]').screenshot({ path: `${SHOT}-aperti.png` });
  await page.locator('[data-and="priorita"]').screenshot({ path: `${SHOT}-prio.png` });

  for (const lett of ['aperti', 'arrivati']) {
    const t0 = Date.now();
    await page.locator(`[data-and-lettura="${lett}"]`).click();
    await expect(page.locator(`[data-and-lettura="${lett}"]`)).toHaveAttribute('aria-pressed', 'true');
    console.log('interruttore ms', Date.now() - t0);
    const sb = await page.evaluate(() => {
      const male = [];
      const cols = [...document.querySelectorAll('[data-and="priorita"] .mg-and-col')];
      for (const c of cols) {
        const q = [...c.querySelectorAll('.mg-and-seg')].map((x) => Number(/\(([\d,.]+)%\)/.exec(x.title)[1].replace(',', '.')));
        if (q.length && Math.abs(q.reduce((a, b) => a + b, 0) - 100) > 1e-6) male.push([c.dataset.giorno, q]);
      }
      return { n: cols.length, male, vuoti: cols.filter((c) => c.querySelector('.mg-and-zero')).map((c) => c.querySelector('.mg-and-zero').title.replace(/\n/g, ' / ')) };
    });
    console.log(lett, JSON.stringify(sb));
    for (const n of [0, 1, 6, 19, 27]) {
      const col = page.locator(`[data-and="priorita"] .mg-and-col[data-giorno="${await g(n)}"]`);
      for (const voce of ['p3', 'p2', 'p1', 'p0', 'senza']) {
        const seg = col.locator(`.mg-and-seg[data-voce="${voce}"]`);
        if (!await seg.count()) continue;
        const num = Number(await seg.getAttribute('data-n'));
        const box = await seg.boundingBox();
        if (box.height < 2) { console.log('fascia sottile', box.height); continue; }
        await seg.click();
        await expect(page.locator('#mgFsDrill')).toBeVisible();
        const righe = await page.locator('#mgFsDrillList .mg-fs-drill-row').count();
        const tit = await page.locator('#mgFsDrillTitle').innerText();
        if (righe !== num || n < 2) console.log(lett, n, voce, 'n', num, 'righe', righe, tit, '|', (await seg.getAttribute('title')).replace(/\n/g, ' / '));
      }
    }
    await page.locator('#mgFsDrill').screenshot({ path: `${SHOT}-elenco-${lett}.png` });
    await page.locator('[data-and="priorita"]').screenshot({ path: `${SHOT}-prio-${lett}.png` });
  }
  // Tasto destro.
  const col = page.locator(`[data-and="priorita"] .mg-and-col[data-giorno="${await g(1)}"] .mg-and-seg`).first();
  await col.click({ button: 'right' });
  console.log('menu', await menuDi(page).vociScritte());
  await page.screenshot({ path: `${SHOT}-menu.png` });
  await page.keyboard.press('Escape');
  await page.locator(`[data-and="aperti"] .mg-and-col[data-giorno="${await g(1)}"] .mg-and-seg`).first().click({ button: 'right' });
  await page.waitForTimeout(300);
  console.log('menu aperti', await menuDi(page).vociScritte().catch(() => 'nessuno'));
  await page.keyboard.press('Escape');
  await page.locator('[data-and="priorita"] h4').hover();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${SHOT}-spiega.png` });
  for (const r of await page.locator('[data-fs-range]').evaluateAll((l) => l.map((x) => x.dataset.fsRange))) {
    await page.locator(`[data-fs-range="${r}"]`).click();
    await page.waitForTimeout(200);
    console.log(r, await page.locator('[data-and="priorita"] .mg-and-col').count(), await page.locator('[data-and="priorita"] .mg-and-asse').innerText());
  }
  await page.locator('[data-and="priorita"]').screenshot({ path: `${SHOT}-prio-ultima.png` });
});
