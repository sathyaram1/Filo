// #2939.1 giro 1: l'annuncio di prontezza con la home a schermo, dopo un guasto e in raffica.
import { test, expect } from '../../fixtures/electron.mjs';

const CARTA = '#tieni .dash-carta[data-tipo="suggerimenti"]';
const salva = (app, url, title) => app.evaluate((_e, p) => globalThis.SN_SAVED_PAGES.save(p), { url, title });
const annuncia = (app, ready = true) => app.evaluate((_e, pronto) => {
  const rq = process.mainModule.require;
  rq(rq('node:path').join(process.cwd(), 'src/main/services/handlers.js'))
    .broadcastToTabs({ type: globalThis.SN_MSG.MSG.FILO_READY_CHANGED, ready: pronto });
}, ready);

async function home(app, openTab) {
  await salva(app, 'https://tesi.test/', 'Riprendi la tesi');
  const h = await openTab('filo://newtab/');
  await expect(h.locator(`${CARTA} .dash-carta-voce`, { hasText: 'Riprendi la tesi' })).toBeVisible({ timeout: 15_000 });
  await h.evaluate((sel) => {
    window.__stati = [];
    new MutationObserver(() => {
      const st = document.querySelector(`${sel} .dash-carta-stato`);
      if (st) window.__stati.push(st.textContent);
    }).observe(document.getElementById('tieni'), { childList: true, subtree: true, characterData: true });
  }, CARTA);
  return h;
}

test('dopo un annuncio caduto su un guasto, il successivo porta i suggerimenti nuovi', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const h = await home(app, openTab);
  await app.evaluate(() => {
    const mem = globalThis.SN_FILO_MEMORY;
    globalThis.__gcVero = mem.gcTimers;
    globalThis.__fallite = 0;
    mem.gcTimers = async () => { globalThis.__fallite += 1; throw new Error('guasto di prova'); };
  });
  await salva(app, 'https://tesi.test/due', 'Rileggi il capitolo due');
  await annuncia(app, true);
  await expect.poll(() => app.evaluate(() => globalThis.__fallite)).toBeGreaterThan(0);
  await h.waitForTimeout(500);
  await expect(h.locator(`${CARTA} .dash-carta-voce`, { hasText: 'Riprendi la tesi' })).toBeVisible();
  await app.evaluate(() => { globalThis.SN_FILO_MEMORY.gcTimers = globalThis.__gcVero; });
  await annuncia(app, true);
  await expect(h.locator(`${CARTA} .dash-carta-voce`, { hasText: 'Rileggi il capitolo due' })).toBeVisible({ timeout: 10_000 });
  await expect(h.locator(`${CARTA} .dash-carta-voce`, { hasText: 'Riprendi la tesi' })).toBeVisible();
  expect(await h.evaluate(() => window.__stati)).not.toContain('…');
});

test('annunci in raffica mentre cambiano i suggerimenti: alla fine c\'è l\'ultima lista, mai «…»', async ({ app, openTab }) => {
  test.setTimeout(60_000);
  const h = await home(app, openTab);
  const giri = [];
  for (let i = 1; i <= 4; i += 1) {
    giri.push(salva(app, `https://tesi.test/${i}`, `Capitolo ${i}`).then(() => annuncia(app, i % 2 === 1)));
  }
  await Promise.all(giri);
  await annuncia(app, true);
  for (let i = 1; i <= 4; i += 1) {
    await expect(h.locator(`${CARTA}`)).toContainText(`Capitolo ${i}`, { timeout: 10_000 }).catch(async () => {
      // La carta ne mostra un numero limitato: un capitolo può stare dietro «Mostra tutti».
      await expect(h.locator(`${CARTA}`)).toContainText('Mostra tutti');
    });
  }
  expect(await h.evaluate(() => window.__stati)).not.toContain('…');
  await h.locator(CARTA).screenshot({ path: 'tests/.shots/2939.1-raffica.png' });
});
