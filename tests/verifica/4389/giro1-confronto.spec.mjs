import { test } from '../../fixtures/electron.mjs';
import { apriScheda } from '../../helpers/gestione.mjs';
const t0 = Date.now();
const mk = (i, s, c) => ({ _id: 'f' + i, seq: i, subSeq: 0, name: `Titolo della segnalazione ${i}`, text: 'Testo', createdAt: new Date(t0 - i * 1e4).toISOString(), images: [], status: s, ...c });
const FBS = [
  mk(6001, 'unlabeled', { clientId: 'anon-1', mittenteClasse: 'utente' }),
  mk(6002, 'unlabeled', { clientId: 'routine:manutentore', senderProof: 'server', mittenteClasse: 'routine', mittenteRuolo: 'manutentore' }),
  mk(6004, 'unlabeled', { clientId: 'owner:me', senderProof: 'admin', mittenteClasse: 'owner' }),
  mk(6005, 'unlabeled', { clientId: 'local:claude', senderProof: 'admin', mittenteClasse: 'sessione_locale' }),
];
test('confronto', async ({ openTab }) => {
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => window.__mgTest && window.__mgTest.whenReady);
  await page.evaluate(() => window.__mgTest.whenReady());
  await page.evaluate((l) => { window.__mgTest.setAdmin(true); window.__mgTest.setData(l); window.__mgTest.setTab('inbox'); window.__mgTest.openDetail('f6001'); }, FBS);
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/conf4389-lista.png' });
  await apriScheda(page, 'fbstats');
  await page.evaluate((d) => window.__mgTest.setFsData(d), { feedbacks: FBS, workerLog: [] });
  await page.locator('[data-fs-range="30g"]').click();
  await page.locator('[data-fs-id="ricevuti"]').click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: 'tests/.shots/conf4389-stat.png' });
});
