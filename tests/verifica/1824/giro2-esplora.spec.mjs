// Verifica #1824 giro 2: esplorazione.

import { test, expect } from '../../fixtures/electron.mjs';

const ZOOM = 'zoommtg://zoom.us/join?confno=8123456789&pwd=abc';
const LINK = `<title>Riunione</title><style>body{margin:0}</style>
  <a id="z" href="${ZOOM}" style="position:fixed;left:0;top:0;width:300px;height:60px;display:block">Partecipa</a>`;
const esterni = (app) => app.evaluate(() => globalThis.__esterni || []);
const nelModello = (shell, testo) => shell.evaluate((t) => [...document.querySelectorAll('#shell-notifs > .shell-notif')]
  .filter((c) => c.dataset.closing !== '1' && c.textContent.includes(t)).length, testo);

test.beforeEach(async ({ app, shell }) => {
  expect(shell).toBeTruthy();
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoPronta);
  await app.evaluate(({ shell: s }) => {
    globalThis.__esterni = [];
    s.openExternal = async (u) => { globalThis.__esterni.push(String(u)); };
  });
});

test('notifiche: Solo questa volta e la pagina le legge concesse', async ({ shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const page = await openTab(testServer.html(`<title>Chat</title><style>body{margin:0}</style>
    <button id="b" style="position:fixed;left:0;top:0;width:300px;height:60px">Attiva</button>
    <script>window.__e=[];document.getElementById('b').onclick=()=>Notification.requestPermission().then((x)=>window.__e.push(x+'/'+Notification.permission));</script>`));
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  const una = barra.getByRole('button', { name: 'Solo questa volta', exact: true });
  await expect(una).toBeEnabled();
  await una.click();
  await expect.poll(() => page.evaluate(() => window.__e), { timeout: 8000 }).toHaveLength(1);
  const e = await page.evaluate(() => window.__e);
  const q = await page.evaluate(async () => (await navigator.permissions.query({ name: 'notifications' })).state);
  console.log('NOTIFICHE', JSON.stringify(e), q);
  expect(e).toEqual(['granted/granted']);
  expect(q).toBe('granted');
});

test('barra degli indirizzi: zoommtg', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const page = await openTab(testServer.html(LINK));
  const id = await shell.evaluate(async () => (await window.filoShell.tabs.snapshot()).activeId);
  await shell.evaluate(async ({ i, u }) => { await window.filoShell.tabs.navigate(i, u); }, { i: id, u: ZOOM });
  await page.waitForTimeout(2000);
  const vis = await shell.locator('#permesso-bar').isVisible();
  const bloccato = await nelModello(shell, 'bloccato per sicurezza');
  console.log('BARRA', vis, 'BLOCCATO', bloccato, 'ESTERNI', JSON.stringify(await esterni(app)));
  expect(vis || (await esterni(app)).length > 0).toBe(true);
});

test('riquadro: chi nomina la domanda', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(60_000);
  const barra = shell.locator('#permesso-bar');
  const dentro = testServer.html(LINK, { pubblico: true });
  const page = await openTab(testServer.html(`<title>Ospite</title><style>body{margin:0}</style>
    <iframe src="${dentro}" style="position:fixed;left:0;top:0;width:400px;height:200px;border:0"></iframe>`));
  await expect.poll(() => page.frames().some((f) => f.url().includes('sito-pubblico.test')), { timeout: 10_000 }).toBe(true);
  await page.waitForTimeout(500);
  await page.mouse.click(40, 30);
  await expect(barra).toBeVisible({ timeout: 8000 });
  const chi = await barra.locator('.permesso-chi').textContent();
  console.log('CHI', chi);
  await barra.getByRole('button', { name: 'Apri sempre', exact: true }).click();
  await expect.poll(() => esterni(app), { timeout: 6000 }).toEqual([ZOOM]);
  const righe = await app.evaluate(() => {
    const rq = process.mainModule.require;
    return rq(rq('node:path').join(process.cwd(), 'src/main/services/permessiPagine.js')).righeRicordate();
  });
  console.log('RIGHE', JSON.stringify(righe));
  expect(chi).toContain('sito-pubblico.test');
});
