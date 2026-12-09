// Verifica #2385 giro 7: esplorazione (finestra nascosta, scheda davanti a lungo, window.close della pagina).
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const CONTATORE = '<body style="margin:12px;font:15px system-ui"><button id="b">+1</button> <span id="n">0</span>'
  + '<script>let n=0;document.getElementById("b").onclick=()=>{document.getElementById("n").textContent=++n;};</script></body>';

const aperte = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.pagineBolle.aperte());
const nellaPagina = (app, id, js) => app.evaluate(({ BrowserWindow }, [i, codice]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return v && v.wc && !v.wc.isDestroyed() ? v.wc.executeJavaScript(codice) : null;
}, [id, js]);
const clic = (app, id, sel) => app.evaluate(async ({ BrowserWindow }, [i, s]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w._filoTabs.pagineBolle.vive.get(i);
  const r = await v.wc.executeJavaScript(`(() => { const b = document.querySelector(${JSON.stringify(s)}).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
  v.wc.focus();
  v.wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  v.wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
}, [id, sel]);
const stato = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w._filoTabs.pagineBolle.vive.get(i);
  if (!v) return { viva: false };
  return { viva: true, ferma: v.ferma, wc: !!(v.wc && !v.wc.isDestroyed()), cornice: !!v.cornice, visibile: !!(v.cornice && v.cornice.getVisible()) };
}, id);

test('finestra nascosta 9 secondi: la pagina resta viva col suo stato', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', CONTATORE, 'Contatore')));
    await chiedi(page, 'fammi un contatore');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await page.waitForTimeout(1500);
    await clic(app, id, '#b');
    await expect.poll(() => nellaPagina(app, id, 'document.getElementById("n").textContent')).toBe('1');
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).hide());
    await new Promise((r) => setTimeout(r, 9000));
    console.log('[esplora] durante nascosta', JSON.stringify(await stato(app, id)));
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito).show());
    await page.waitForTimeout(2500);
    console.log('[esplora] dopo nascosta', JSON.stringify(await stato(app, id)), await page.locator('.dash-pagina-ferma').count(), await nellaPagina(app, id, 'document.getElementById("n").textContent'));
  } finally {
    await ripristina(app);
  }
});

test('un sito davanti per 9 secondi: tornando la pagina ha ancora il suo stato', async ({ app, openTab, testServer }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', CONTATORE, 'Contatore')));
    await chiedi(page, 'fammi un contatore');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await page.waitForTimeout(1500);
    await clic(app, id, '#b');
    await expect.poll(() => nellaPagina(app, id, 'document.getElementById("n").textContent')).toBe('1');
    const idHome = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activeId);
    await openTab(testServer.html('<h1>sito</h1>'));
    await new Promise((r) => setTimeout(r, 9000));
    console.log('[esplora] sito davanti', JSON.stringify(await stato(app, id)));
    await app.evaluate(({ BrowserWindow }, t) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activate(t), idHome);
    await page.waitForTimeout(2500);
    console.log('[esplora] tornati', JSON.stringify(await stato(app, id)), await page.locator('.dash-pagina-ferma').count(), await nellaPagina(app, id, 'document.getElementById("n").textContent'));
  } finally {
    await ripristina(app);
  }
});

test('la pagina che chiama window.close', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<body><p>chiudo</p><script>setTimeout(() => window.close(), 800);</script></body>', 'Chiude')));
    await chiedi(page, 'una pagina');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await page.waitForTimeout(8000);
    console.log('[esplora] dopo close', JSON.stringify(await stato(app, id)), await page.locator('.dash-pagina-ferma').count(), JSON.stringify(await aperte(app)));
    await page.screenshot({ path: 'tests/.shots/giro7-close.png' });
  } finally {
    await ripristina(app);
  }
});
