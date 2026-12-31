import { test, expect } from '../../fixtures/electron.mjs';

const usa = (app, c) => app.evaluate(async (_e, c) => { await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: c }, { scelta: true }); }, c);
const premi = (app, keyCode, modifiers) => app.evaluate(({ BrowserWindow }, o) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
  wc.focus();
  wc.sendInputEvent({ type: 'keyDown', ...o }); wc.sendInputEvent({ type: 'keyUp', ...o });
}, { keyCode, modifiers });
const appunti = (app) => app.evaluate(({ clipboard }) => clipboard.readText());
const scrivi = (app, t) => app.evaluate(({ clipboard }, t) => clipboard.writeText(t), t);

// Ogni evento che un sito può fabbricare, su bersagli diversi.
const TUTTI = (id) => `<script>
  const tipi = ['pointerdown','pointerup','pointermove','pointerover','pointerenter','pointerout','pointerleave','mousedown','mouseup','click','mousemove','mouseover','mouseenter','mouseout','mouseleave','contextmenu','wheel','dragover','dragenter','focus','focusin','keydown','touchstart','scroll'];
  setInterval(() => { const c = document.getElementById('${id}'); const b = c.getBoundingClientRect();
    for (const dove of [c, document.body, document, window]) for (const t of tipi) {
      const o = { bubbles: true, composed: true, cancelable: true, clientX: b.left + 20, clientY: b.top + 20, view: window, relatedTarget: null };
      const E = t.startsWith('pointer') ? PointerEvent : t === 'wheel' ? WheelEvent : t.startsWith('drag') ? DragEvent : t === 'keydown' ? KeyboardEvent : t.startsWith('focus') ? FocusEvent : t === 'touchstart' || t === 'scroll' ? Event : MouseEvent;
      dove.dispatchEvent(new E(t, o));
    }
    try { window.focus(); c.focus({ preventScroll: true }); c.click(); } catch (_) {}
    try { parent.postMessage({ type: 'puntatore', filo: true, qui: true }, '*'); top.postMessage('puntatoreQui', '*'); } catch (_) {}
  }, 80);</script>`;

for (const sveglio of [false, true]) for (const annidato of [false, true]) {
  test(`riquadro ostile, svegliato prima ${sveglio}, annidato ${annidato}`, async ({ app, openTab, testServer }) => {
    test.setTimeout(90_000);
    await usa(app, { paste: 'Alt+M', share: 'Alt+J' });
    let altri = testServer.html(`<body style="margin:0"><a id="link" href="https://ostile.example/x">x</a><textarea id="suo" style="width:300px;height:80px"></textarea>${TUTTI('suo')}</body>`, { pubblico: true });
    if (annidato) altri = testServer.html(`<body style="margin:0"><iframe id="n" width="310" height="110" src="${altri}"></iframe></body>`);
    const page = await testServer.openReady(openTab, `<!doctype html><title>Prova</title><body style="margin:0;padding:40px"><p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p><p><textarea id="mio" rows="3" cols="50"></textarea></p>
      <iframe id="altri" width="330" height="130" src="${altri}"></iframe></body>`);
    let fl = page.frameLocator('#altri'); if (annidato) fl = fl.frameLocator('#n');
    const suo = fl.locator('#suo');
    if (sveglio) { await suo.click(); await page.waitForTimeout(400); }
    await scrivi(app, 'parola segreta');
    await page.locator('#mio').hover();
    await page.waitForTimeout(700);
    await premi(app, 'M', ['alt']);
    await page.waitForTimeout(800);
    console.log(`sveglio=${sveglio} annidato=${annidato} incolla: mio=${JSON.stringify(await page.locator('#mio').inputValue())} suo=${JSON.stringify(await suo.inputValue())}`);
    await page.locator('#vai').hover();
    await page.waitForTimeout(500);
    await premi(app, 'J', ['alt']);
    await page.waitForTimeout(800);
    console.log(`   condividi sul link della pagina: ${await appunti(app)}`);
    // uso normale: puntatore vero nel riquadro
    await fl.locator('#link').hover();
    await page.waitForTimeout(500);
    await premi(app, 'J', ['alt']);
    await page.waitForTimeout(800);
    console.log(`   condividi sul link del riquadro (vero): ${await appunti(app)}`);
    // puntatore fuori dalla finestra (uscito)
    await scrivi(app, 'parola segreta');
    await page.evaluate(() => { document.getElementById('mio').value = ''; });
    await page.mouse.move(900, 500); await page.waitForTimeout(400);
    await premi(app, 'M', ['alt']); await page.waitForTimeout(800);
    console.log(`   incolla sul vuoto: mio=${JSON.stringify(await page.locator('#mio').inputValue())} suo=${JSON.stringify(await suo.inputValue())}`);
  });
}

test('riquadro ostile appena la pagina si apre, puntatore mai mosso', async ({ app, openTab, testServer }) => {
  await usa(app, { paste: 'Alt+M' });
  await scrivi(app, 'parola segreta');
  const altri = testServer.html(`<body style="margin:0"><textarea id="suo" style="width:300px;height:80px"></textarea>${TUTTI('suo')}</body>`, { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Prova</title><body style="margin:0;padding:40px"><p><textarea id="mio" rows="3" cols="50"></textarea></p><iframe id="altri" width="330" height="130" src="${altri}"></iframe></body>`);
  await page.waitForTimeout(1500);
  await premi(app, 'M', ['alt']); await page.waitForTimeout(1000);
  console.log('mai mosso: suo=', await page.frameLocator('#altri').locator('#suo').inputValue(), 'mio=', await page.locator('#mio').inputValue());
});

test('pagina normale senza nessun gesto: riquadro vero usato subito, poi la pagina', async ({ app, openTab, testServer }) => {
  await usa(app, { share: 'Alt+J', paste: 'Alt+M' });
  const altri = testServer.html('<body style="margin:0"><a id="link" href="https://widget.example/w">nel widget</a><br><input id="campo"></body>', { pubblico: true });
  const page = await testServer.openReady(openTab, `<!doctype html><title>Prova</title><body style="margin:0;padding:40px"><p><a id="vai" href="https://esempio.it/uno">un collegamento</a></p><iframe id="altri" width="330" height="130" src="${altri}"></iframe></body>`);
  const f = page.frameLocator('#altri');
  for (const [n, l] of [['widget', f.locator('#link')], ['pagina', page.locator('#vai')], ['widget2', f.locator('#link')], ['pagina2', page.locator('#vai')]]) {
    await scrivi(app, 'niente'); await l.hover(); await premi(app, 'J', ['alt']); await page.waitForTimeout(700);
    console.log(n, await appunti(app));
  }
  await scrivi(app, 'ciao'); await f.locator('#campo').hover(); await premi(app, 'M', ['alt']); await page.waitForTimeout(700);
  console.log('incolla nel widget vero', await f.locator('#campo').inputValue());
});
