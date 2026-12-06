// Verifica #2385 giro 3: link con target, ancore interne, copia col tasto.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState } from '../../helpers/confirm.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const aperte = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  return w ? w._filoTabs.pagineBolle.aperte() : [];
});
const nellaPagina = (app, id, js) => app.evaluate(({ BrowserWindow }, [i, codice]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return v && v.wc ? v.wc.executeJavaScript(codice) : null;
}, [id, js]);
const visibile = (app, id) => app.evaluate(({ BrowserWindow }, i) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  return !!(v && v.cornice && v.cornice.getVisible() && v.cornice.getBounds().height > 0);
}, id);
const clic = (app, id, selettore) => app.evaluate(async ({ BrowserWindow }, [i, sel]) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const v = w && w._filoTabs.pagineBolle.vive.get(i);
  const r = await v.wc.executeJavaScript(`(() => { const b = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; })()`);
  v.wc.focus();
  v.wc.sendInputEvent({ type: 'mouseDown', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  v.wc.sendInputEvent({ type: 'mouseUp', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  return r;
}, [id, selettore]);
const schedaCon = (app, url) => app.evaluate(({ BrowserWindow }, m) => BrowserWindow.getAllWindows()
  .some((w) => w._filoTabs && w._filoTabs.tabs.some((t) => t.url === m)), url);

test('j1: un link con target _blank cliccato si apre come un link in chat', async ({ app, testServer }) => {
  const meta = testServer.html('<p>destinazione blank</p>');
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', `<!doctype html><body style="font:15px system-ui"><a id="l" target="_blank" href="${meta}">fonte</a></body>`, 'Fonti')));
    await chiedi(page, 'una pagina con una fonte');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await clic(app, id, '#l');
    await expect.poll(async () => ((await page.locator(CONFIRM_HOST).count()) ? `conferma: ${(await confirmState(page)).text}` : await schedaCon(app, meta)), { timeout: 10000 }).toBe(true);
  } finally {
    await ripristina(app);
  }
});

test('j2: un\'ancora interna fa scorrere la pagina e non apre niente', async ({ app }) => {
  const page = await home(app);
  try {
    const html = `<!doctype html><body style="font:15px system-ui;margin:0"><a id="l" href="#fondo">vai in fondo</a><div style="height:2000px"></div><h2 id="fondo">fondo</h2></body>`;
    await modelloFinto(app, giri(pagina('p1', html, 'Ancore')));
    await chiedi(page, 'una pagina lunga');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    const schede = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : [])).length);
    await clic(app, id, '#l');
    await expect.poll(() => nellaPagina(app, id, 'Math.round(window.scrollY)'), { timeout: 5000 }).toBeGreaterThan(500);
    await new Promise((r) => setTimeout(r, 1000));
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs : [])).length)).toBe(schede);
    expect(await page.locator(CONFIRM_HOST).count()).toBe(0);
  } finally {
    await ripristina(app);
  }
});

test('j3: un testo selezionato nella pagina si copia col tasto', async ({ app }) => {
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', '<!doctype html><body style="font:15px system-ui"><p id="r">7,46 miglia</p></body>', 'Risultato')));
    await chiedi(page, 'un risultato');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    const [id] = await aperte(app);
    await expect(page.locator('.dash-bubble-filo').filter({ hasText: 'Ecco.' }).last()).toBeVisible({ timeout: 15000 });
    await expect.poll(() => visibile(app, id), { timeout: 10000 }).toBe(true);
    await app.evaluate(({ clipboard }) => clipboard.writeText('prima'));
    await clic(app, id, '#r');
    await nellaPagina(app, id, 'const s = getSelection(); const r = document.createRange(); r.selectNodeContents(document.getElementById("r")); s.removeAllRanges(); s.addRange(r); true');
    await app.evaluate(({ BrowserWindow }, i) => {
      const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
      const wc = w._filoTabs.pagineBolle.vive.get(i).wc;
      wc.focus();
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'C', modifiers: ['control'] });
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'C', modifiers: ['control'] });
    }, id);
    await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText()), { timeout: 5000 }).toBe('7,46 miglia');
  } finally {
    await ripristina(app);
  }
});
