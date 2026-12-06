// Giro 4 di verifica di #2385: esplorazione delle porte non ancora provate.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm } from '../../helpers/confirm.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const W = `BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)`;
const aperte = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const nellaPagina = (app, id, js) => app.evaluate(({ BrowserWindow }, [i, codice]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return v && v.wc ? Promise.race([v.wc.executeJavaScript(codice), new Promise((r) => setTimeout(() => r('__bloccata'), 2000))]) : null;
}, [id, js]);
const visibile = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return !!(v && v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0);
}, id);
const evento = (app, id, ev) => app.evaluate(({ BrowserWindow }, [i, e]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w._filoTabs.pagineBolle.vive.get(i);
  v.wc.focus();
  for (const x of e) v.wc.sendInputEvent(x);
}, [id, ev]);
const esiti = (app, id) => nellaPagina(app, id, 'JSON.parse(JSON.stringify(window.__esiti || {}))');
const sfondo = (app) => app.evaluate(async () => ((await globalThis.SN_STORAGE.getSettings()).themeTokens || {}).background || null);

test('markup nel titolo e nel messaggio della pagina non gira nella home', async ({ app }) => {
  const XSS = `<!doctype html><body><input id="campo"><button id="vai" style="width:200px;height:40px">Cerca</button>
<button id="chiedi" style="width:200px;height:40px">Chiedi</button><script>
window.__esiti = {};
document.getElementById('vai').onclick = async () => { window.__esiti.vai = await filo.azione('scheda', { azione: 'apri', url: 'https://esempio.invalid/?q=' + document.getElementById('campo').value }); };
document.getElementById('chiedi').onclick = async () => { window.__esiti.chiedi = await filo.chiedi('<img src=x onerror="window.__xss2=1">ciao <b>grassetto</b>'); };
</script></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', XSS, '<img src=x onerror="window.__xss=1">Titolo')));
    await chiedi(page, 'una pagina');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    const pos = await nellaPagina(app, id, `(() => { const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; }; return { vai: r('#vai'), chiedi: r('#chiedi'), campo: r('#campo') }; })()`);
    const clicIn = (p) => [{ type: 'mouseDown', x: p.x, y: p.y, button: 'left', clickCount: 1 }, { type: 'mouseUp', x: p.x, y: p.y, button: 'left', clickCount: 1 }];
    await evento(app, id, clicIn(pos.chiedi));
    await expect(page.locator('.dash-bubble-dalla-pagina')).toBeVisible({ timeout: 10000 });
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await evento(app, id, clicIn(pos.campo));
    await app.evaluate(({ BrowserWindow }, i) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito); w._filoTabs.pagineBolle.vive.get(i).wc.insertText('abc'); }, id);
    await evento(app, id, clicIn(pos.vai));
    await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 10000 });
    const testo = (await confirmState(page)).text;
    console.log('[esplora] conferma:', testo);
    console.log('[esplora] bolla:', await page.locator('.dash-bubble-dalla-pagina').innerHTML());
    const xss = await app.evaluate(async ({ webContents }) => {
      const out = [];
      for (const wc of webContents.getAllWebContents()) {
        try { const v = await wc.executeJavaScript('[window.__xss, window.__xss2]'); out.push([wc.getURL().slice(0, 40), v]); } catch (_) {}
      }
      return out;
    });
    console.log('[esplora] xss:', JSON.stringify(xss));
    await clickConfirm(page, 'cancel');
    expect(xss.filter(([, v]) => v && (v[0] || v[1]))).toEqual([]);
  } finally {
    await ripristina(app);
  }
});

test('alert e confirm della pagina non aprono finestre di dialogo', async ({ app }) => {
  const DIALOGO = `<!doctype html><body><p>dialogo</p><script>
window.__esiti = {};
setTimeout(() => { window.__esiti.prima = 1; window.print(); window.__esiti.alert = 1; }, 500);
</script></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', DIALOGO, 'Dialogo')));
    await chiedi(page, 'una pagina');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await new Promise((r) => setTimeout(r, 2000));
    const { execFileSync } = await import('node:child_process');
    try { execFileSync('import', ['-window', 'root', 'tests/.shots/giro4-stampa-schermo.png']); } catch (e) { console.log('[esplora] import:', e.message); }
    await new Promise((r) => setTimeout(r, 7000));
    try { execFileSync('import', ['-window', 'root', 'tests/.shots/giro4-stampa-dopo.png']); } catch (e) { console.log('[esplora] import:', e.message); }
    console.log('[esplora] ferme:', await page.locator('.dash-pagina-ferma').count());
    const r = await esiti(app, id);
    console.log('[esplora] dialoghi:', JSON.stringify(r), 'aperte:', JSON.stringify(await aperte(app)));
    expect(r && r.alert, 'alert non resta appeso a una finestra di dialogo').toBe(1);
  } finally {
    await ripristina(app);
  }
});

test('solo un clic sinistro vale: rotella, movimento, tasto destro e tasti fuori dai campi no; un clic, un\'azione; il clic scade', async ({ app }) => {
  const INGRESSI = `<!doctype html><body style="margin:0;height:300px"><p id="vuoto" style="height:200px">area</p><script>
window.__esiti = { ordine: [] };
const az = (k, c) => filo.azione('impostazioni', { azione: 'aspetto', token: 'background', valore: c }).then((r) => { window.__esiti[k] = r.ok; window.__esiti.ordine.push(k + ':' + r.ok); });
let w = 0, m = 0, k = 0;
addEventListener('wheel', () => { if (!w++) az('rotella', '#111111'); });
addEventListener('mousemove', () => { if (!m++) az('movimento', '#222222'); });
addEventListener('contextmenu', (e) => { az('destro', '#333333'); });
addEventListener('keydown', (e) => { if (!k++) az('tasto', '#444444'); });
window.__dopo = (ms) => setTimeout(() => az('ritardato', '#555555'), ms);
window.__due = () => { az('primo', '#666666').then(() => az('secondo', '#777777')); };
</script></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', INGRESSI, 'Ingressi')));
    await chiedi(page, 'una pagina');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await evento(app, id, [{ type: 'mouseMove', x: 50, y: 50 }, { type: 'mouseMove', x: 60, y: 60 }]);
    await evento(app, id, [{ type: 'mouseWheel', x: 60, y: 60, deltaX: 0, deltaY: -40 }]);
    await new Promise((r) => setTimeout(r, 1500));
    await evento(app, id, [{ type: 'keyDown', keyCode: 'a' }, { type: 'char', keyCode: 'a' }, { type: 'keyUp', keyCode: 'a' }]);
    await new Promise((r) => setTimeout(r, 1500));
    console.log('[esplora] senza clic:', JSON.stringify(await esiti(app, id)), await sfondo(app));
    await evento(app, id, [{ type: 'mouseDown', x: 60, y: 60, button: 'right', clickCount: 1 }, { type: 'mouseUp', x: 60, y: 60, button: 'right', clickCount: 1 }]);
    await new Promise((r) => setTimeout(r, 2000));
    console.log('[esplora] tasto destro:', JSON.stringify(await esiti(app, id)), await sfondo(app));
    await page.keyboard.press('Escape');
    // Un clic sinistro in un punto vuoto, poi l'azione parte da sola dopo 8 secondi.
    await nellaPagina(app, id, 'window.__dopo(8000), 1');
    await evento(app, id, [{ type: 'mouseDown', x: 60, y: 60, button: 'left', clickCount: 1 }, { type: 'mouseUp', x: 60, y: 60, button: 'left', clickCount: 1 }]);
    await new Promise((r) => setTimeout(r, 9500));
    console.log('[esplora] ritardato:', JSON.stringify(await esiti(app, id)), await sfondo(app));
    await evento(app, id, [{ type: 'mouseDown', x: 60, y: 60, button: 'left', clickCount: 1 }, { type: 'mouseUp', x: 60, y: 60, button: 'left', clickCount: 1 }]);
    await nellaPagina(app, id, 'window.__due(), 1');
    await new Promise((r) => setTimeout(r, 3000));
    const r = await esiti(app, id);
    console.log('[esplora] due azioni:', JSON.stringify(r), await sfondo(app));
    expect(r.rotella, 'rotella').not.toBe(true);
    expect(r.movimento, 'movimento').not.toBe(true);
    expect(r.secondo, 'secondo').not.toBe(true);
  } finally {
    await ripristina(app);
  }
});

test('cambiando scheda la pagina sparisce e torna', async ({ app, testServer }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body style="height:300px;background:#fde"><p>ciao</p></body>', 'Scheda')));
    await chiedi(page, 'una pagina');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    const altra = testServer.html('<p>altra</p>');
    const homeId = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activeId);
    await app.evaluate(({ BrowserWindow }, u) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.openTab(u), altra);
    await expect.poll(() => visibile(app, id), { timeout: 5000, message: 'la pagina non resta sopra un\'altra scheda' }).toBe(false);
    await app.evaluate(({ BrowserWindow }, h) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.activate(h), homeId);
    await expect.poll(async () => (await aperte(app)).length, { timeout: 10000 }).toBe(1);
    const [id2] = await aperte(app);
    await expect.poll(() => visibile(app, id2), { timeout: 10000, message: 'tornati sulla home la pagina ricompare' }).toBe(true);
  } finally {
    await ripristina(app);
  }
});

test('una pagina che chiede il fuoco non lo toglie alla casella della chat', async ({ app }) => {
  const FUOCO = `<!doctype html><body><input id="campo"><script>
window.__esiti = { tasti: '' };
document.getElementById('campo').addEventListener('input', (e) => { window.__esiti.tasti = e.target.value; });
setInterval(() => { window.focus(); document.getElementById('campo').focus(); }, 100);
</script></body>`;
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', FUOCO, 'Fuoco')));
    await chiedi(page, 'una pagina');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await page.locator('#input').click();
    await new Promise((r) => setTimeout(r, 1000));
    const fuoco = await app.evaluate(({ BrowserWindow }, i) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const tm = w._filoTabs;
      const t = tm.tabs.find((x) => x.id === tm.activeId);
      return { home: t.view.webContents.isFocused(), pagina: tm.pagineBolle.vive.get(i).wc.isFocused() };
    }, id);
    console.log('[esplora] fuoco:', JSON.stringify(fuoco));
    expect(fuoco.pagina, 'la pagina non si prende il fuoco da sola').toBe(false);
  } finally {
    await ripristina(app);
  }
});

test('una pagina vuota non lascia una bolla muta', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '   ', 'Vuota')));
    await chiedi(page, 'una pagina');
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await new Promise((r) => setTimeout(r, 1500));
    console.log('[esplora] vuota:', await page.locator('#bubbles').innerText(), JSON.stringify(await aperte(app)));
    console.log('[esplora] risultato al modello:', JSON.stringify((await app.evaluate(() => globalThis.__chatFinta_calls || [])).at(-1)?.filter((m) => m.role === 'tool')));
  } finally {
    await ripristina(app);
  }
});
