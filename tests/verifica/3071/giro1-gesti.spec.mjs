// Esplorazione del giro 1 di #3071: tasto destro col «+», trascinamento vero, bozza che resta, colonna stretta.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi, davanti } from '../../helpers/menuContestuale.mjs';

const SH = '/tmp/filo-lavori/shots-3071';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const fbDi = (o) => ({ _id: 'v3071', seq: 3071, subSeq: 0, text: 'Si vede tutto spostato', name: 'Spostato', clientId: 'tester', createdAt: '2026-12-09T10:00:00Z', status: 'todo', userAgent: UA, ...o });

test('menu, trascinamento, bozza, stretta', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  const url = `${testServer.html('<h1>Prodotto</h1>')}?taglia=42`;
  const page = await openTab('filo://manage/manage.html');
  await page.waitForFunction(() => !!window.__mgTest);
  await page.evaluate((f) => { window.__mgTest.setAdmin(true); window.__mgTest.setData([f]); window.__mgTest.setTab('queue'); window.__mgTest.openDetail(f._id); }, fbDi({ url }));
  const riga = page.locator('.mg-origine');
  await davanti(app, page);
  await riga.click({ button: 'right' });
  const m = menuDi(page);
  await m.locator('.sn-menu-griglia').first().waitFor();
  await page.waitForTimeout(800);
  const voci = () => m.valuta(() => [...document.querySelectorAll('.sn-menu-row-btn, .sn-menu-item')].map((b) => `${b.getAttribute('aria-label') || b.textContent.trim()}${b.dataset.snVarianti ? ' (varianti)' : ''}`));
  console.log('MENU', JSON.stringify(await voci()));
  await m.scegli('Condividi link', { button: 'right' }).catch((e) => console.log('NO', e.message.slice(0, 150)));
  await page.waitForTimeout(500);
  console.log('MENU+VARIANTI', JSON.stringify(await voci()));
  await m.superficie.screenshot({ path: `${SH}/05-varianti.png` });
  await m.locator('.sn-menu-sub .sn-menu-item').first().press('ArrowLeft').catch(() => {});
  await m.scegli('Condividi link').catch((e) => console.log('NO2', e.message.slice(0, 150)));
  await page.waitForTimeout(800);
  console.log('APPUNTI', await app.evaluate(({ clipboard }) => clipboard.readText()));
  await page.screenshot({ path: `${SH}/06-condiviso.png` });

  await page.evaluate(() => window.addEventListener('dragstart', (e) => { const o = {}; for (const t of e.dataTransfer.types) o[t] = e.dataTransfer.getData(t); window.__drag = o; }));
  await davanti(app, page);
  const b = await riga.boundingBox();
  await page.mouse.move(b.x + 20, b.y + 7);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y + 60, { steps: 6 });
  await page.mouse.up();
  console.log('DRAG', JSON.stringify(await page.evaluate(() => window.__drag)));

  await page.locator('#mgUserNoteToggle').click();
  await page.locator('#mgUserNoteText').fill('bozza a metà');
  await page.setViewportSize?.({ width: 760, height: 700 }).catch(() => {});
  await page.screenshot({ path: `${SH}/07-stretta.png` });
  await riga.click();
  await expect.poll(() => app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().flatMap((w) => w._filoTabs?.tabs || []).filter((t) => t.view.webContents.getURL() === u).length, url)).toBe(1);
  console.log('BOZZA', await page.locator('#mgUserNoteText').inputValue(), page.url());
  await page.evaluate((f) => { window.__mgTest.setData([f]); window.__mgTest.openDetail(f._id); }, fbDi({ url: `https://${'sotto.'.repeat(12)}vero-sito.example/un/percorso/lungo/che/non/ci/sta` }));
  await page.evaluate(() => { document.querySelector('#mgDetailHead, .mg-detail-head').style.width = '230px'; });
  await page.screenshot({ path: `${SH}/08-strettissima.png` });
});
