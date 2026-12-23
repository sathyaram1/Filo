// #2508 dopo il riallineamento: i controlli «non richiesti» restano nella scheda Statistiche, spostata da main in file suoi.
import { test, expect } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';

const g = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString();
const lavoro = (seq, esito, titolo) => ({
  _id: `v-${seq}`, seq, subSeq: 0, clientId: 'tester@example.com', createdAt: g(2), status: 'done', text: 'testo', name: titolo, images: [],
  livelli: { l4: { esito } }, resolvedAt: g(1), statusUpdatedAt: g(1),
});

test('i controlli non richiesti si contano nel riquadro, nella sua divisione e nel loro elenco', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady && window.filo);
  await page.evaluate(async () => { await window.__mgTest.whenReady(); await window.__mgTest.setAdmin(true); await window.__mgTest.setData([]); });
  await apriScheda(page, 'fbstats');
  await page.evaluate((d) => window.__mgTest.setFsData(d), {
    feedbacks: [lavoro(1, 'non_richiesto', 'Fidato uno'), lavoro(2, 'non_richiesto', 'Fidato due')],
    workerLog: [{ role: 'verifier', startedAt: g(1), num: '1' }, { role: 'verifier', startedAt: g(1), num: '2' }],
  });
  const riquadro = page.locator('[data-fs-id="audit"]');
  await expect(riquadro).toContainText('2 non richiesti');
  // Anche coi soli «non richiesti» il riquadro si apre: è la somma che decide se è un pulsante.
  await riquadro.click();
  const riga = page.locator('[data-fs-bargroup="audit"][data-fs-bar="non_richiesto"]');
  await expect(riga).toContainText('Non richiesti (fidati)');
  await riga.click();
  await expect(page.locator('#mgFsBody')).toContainText('Controllo di sicurezza non richiesto');
  await expect(page.locator('#mgFsBody')).toContainText('Fidato due');
  await page.screenshot({ path: 'tests/.shots/v2508-statistiche.png' });
});
