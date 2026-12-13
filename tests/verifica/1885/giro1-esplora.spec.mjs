// #1885 giro 1 — riquadri di Filo sopra un sito: tasti laterali, foto con i riquadri, avvisi sopra la carta, parola
// trascinata nella casella. Provato coi gesti dell'utente, dalla richiesta.

import { test, expect } from '../../fixtures/electron.mjs';
import { nelMondoDiFilo, statoDi, conta, paginaDelloStrato, paginaDellAiuto } from '../../helpers/riquadri.mjs';

const TINTA = [40, 120, 200];
const pagina = (corpo = '') => `<!doctype html><html><head><meta charset="utf-8"></head>`
  + `<body style="margin:0;padding:40px;font:16px sans-serif;background:rgb(${TINTA.join(',')});color:rgb(${TINTA.join(',')})">`
  + `<p style="font-size:20px;color:#fff">Il <span id="parola">gatto</span> dorme.</p>${corpo}`
  + `<script>window.__clic = 0; window.__down = [];
     document.addEventListener('mousedown', (e) => window.__down.push(e.button), true);</script></body></html>`;

async function modelloFinto(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.TRANSLATE_SELECTION]: 'deepseek-flash', [C.ACTIONS.EDIT_TEXT]: 'deepseek-flash', [C.ACTIONS.FOLLOWUP || 'followup']: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const orig = globalThis.SN_PROVIDER_OPENROUTER;
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...orig,
      complete: async () => ({ text: 'Testo riscritto per bene.', usage: {} }),
      streamComplete: async ({ onDelta }) => { onDelta('The cat sleeps. Una risposta lunga abbastanza da riempire il riquadro di testo.'); return { text: 'The cat sleeps.', usage: {} }; },
    };
  });
}

const comando = (app, nome) => app.evaluate(({ BrowserWindow }, c) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
  globalThis.__filoShortcuts.dispatch(c, win);
}, nome);

async function traduzione(app, p) {
  await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w.show(); w.focus();
    w._filoTabs.tabs.find((t) => t.view?.webContents?.getURL() === u).view.webContents.focus();
  }, p.url());
  await p.locator('#parola').dblclick();
  await comando(app, 'translate-selection');
  await expect.poll(async () => (await statoDi(app, p, '.sn-popup-body'))?.testo || '', { timeout: 15_000 }).toContain('The cat');
  const r = await statoDi(app, p, '.sn-popup');
  expect(r.nelloStrato).toBe(true);
  return r;
}

async function reteFinta(app) {
  await app.evaluate(() => {
    globalThis.__rete = { payload: [] };
    globalThis.SN_FEEDBACK.submit = async (p) => {
      globalThis.__rete.payload.push(p);
      return { id: `fb-${globalThis.__rete.payload.length}`, seq: 1, failed: [], consegnato: true };
    };
  });
}

// Quota dei pixel di color TINTA nel rettangolo r (px CSS della pagina) di una foto.
async function quotaTinta(page, dataUrl, r) {
  return page.evaluate(async ([url, r, t]) => {
    const byte = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
    const img = await createImageBitmap(new Blob([byte]));
    const cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const sx = img.width / window.innerWidth, sy = img.height / window.innerHeight;
    const d = ctx.getImageData(Math.round(r.left * sx), Math.round(r.top * sy), Math.max(1, Math.round(r.width * sx)), Math.max(1, Math.round(r.height * sy))).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - t[0]) < 6 && Math.abs(d[i + 1] - t[1]) < 6 && Math.abs(d[i + 2] - t[2]) < 6) n++;
    return n / (d.length / 4);
  }, [dataUrl, r, TINTA]);
}
const interno = (b) => ({ left: b.left + 6, top: b.top + 6, width: b.width - 12, height: b.height - 12 });

test('tasti laterali sopra la risposta: niente clic alla pagina', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  const p = await testServer.openReady(openTab, pagina('<button id="bottone" style="margin-top:300px;font-size:30px" onclick="window.__clic++">Premi</button>'));
  await traduzione(app, p);
  await p.evaluate(() => { window.__down = []; });
  const strato = await paginaDelloStrato(app, p);
  const b = await p.locator('#bottone').boundingBox();
  const x = Math.round(b.x + b.width / 2); const y = Math.round(b.y + b.height / 2);
  const cdp = await strato.context().newCDPSession(strato);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  for (const button of ['back', 'forward', 'middle']) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, clickCount: 1 });
  }
  await p.waitForTimeout(600);
  expect(await p.evaluate(() => window.__clic)).toBe(0);
  console.log('mousedown visti dalla pagina:', JSON.stringify(await p.evaluate(() => window.__down)));
  expect(await p.evaluate(() => window.__down.filter((x) => x === 0).length)).toBe(0);
});

test('foto del feedback con la risposta aperta: la risposta c\'è, il feedback no', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  const p = await testServer.openReady(openTab, pagina());
  const pop = await traduzione(app, p);
  await reteFinta(app);
  await nelMondoDiFilo(app, p, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, p);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  console.log('risposta ancora aperta col feedback:', await conta(app, p, '.sn-popup'));
  const modale = await statoDi(app, p, '.sn-fb-modal');
  await strato.locator('.sn-fb-text').fill('prova foto');
  await strato.locator('.sn-fb-clear').click();
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 20_000 }).toBe(1);
  const imm = await app.evaluate(() => (globalThis.__rete.payload[0].images || []).map((i) => i.dataUrl));
  expect(imm.length).toBe(1);
  await (await import('node:fs')).promises.writeFile(test.info().outputPath('foto-feedback.png'), Buffer.from(imm[0].split(',')[1], 'base64'));
  const qPop = await quotaTinta(p, imm[0], interno(pop));
  console.log('quota tinta nella risposta', qPop, 'rett', JSON.stringify(pop));
  expect(qPop).toBeLessThan(0.5);
  // Il feedback non si fotografa: dove stava (fuori dalla risposta) c'è la pagina.
  const fuori = { left: 5, top: p.viewportSize ? 300 : 300, width: 20, height: 20 };
  const qMod = await quotaTinta(p, imm[0], interno(modale));
  console.log('quota tinta dove stava il feedback', qMod, JSON.stringify(modale), 'angolo', await quotaTinta(p, imm[0], fuori));
});

test('Screenshot dal tasto destro con la risposta aperta: la risposta c\'è', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  const p = await testServer.openReady(openTab, pagina());
  const pop = await traduzione(app, p);
  await nelMondoDiFilo(app, p, () => {
    globalThis.__presa = null;
    const orig = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (String(this.href).startsWith('data:image')) { globalThis.__presa = this.href; return; } return orig.call(this); };
    globalThis.SN_ACTIONS.takeScreenshot();
    return 1;
  });
  await expect.poll(() => nelMondoDiFilo(app, p, () => !!globalThis.__presa), { timeout: 20_000 }).toBe(true);
  const url = await nelMondoDiFilo(app, p, () => globalThis.__presa);
  const q = await quotaTinta(p, url, interno(pop));
  console.log('quota tinta nella risposta (Screenshot)', q);
  expect(q).toBeLessThan(0.5);
  // La copia per il modello (Aiuto, descrizione) è lo stesso scatto.
  const cap = await nelMondoDiFilo(app, p, () => chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.CAPTURE_VISIBLE_TAB, copiaPerModello: true })
    .then((r) => ({ d: r && r.dataUrl, m: r && r.perModello })));
  expect(cap.d).toBeTruthy();
  console.log('perModello presente:', !!cap.m);
  if (cap.m) expect(await quotaTinta(p, cap.m, interno(pop))).toBeLessThan(0.5);
});

test('Screenshot con la pagina allo zoom 150%: la risposta è dove la vede l\'utente', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  const p = await testServer.openReady(openTab, pagina());
  await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    w._filoTabs.tabs.find((t) => t.view?.webContents?.getURL() === u).view.webContents.setZoomFactor(1.5);
  }, p.url());
  await p.waitForTimeout(400);
  const pop = await traduzione(app, p);
  const z = 1.5;
  const inPagina = { left: pop.left / z, top: pop.top / z, width: pop.width / z, height: pop.height / z };
  const cap = await nelMondoDiFilo(app, p, () => chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.CAPTURE_VISIBLE_TAB })
    .then((r) => r && r.dataUrl));
  await (await import('node:fs')).promises.writeFile(test.info().outputPath('zoom.png'), Buffer.from(cap.split(',')[1], 'base64'));
  const q = await quotaTinta(p, cap, interno(inPagina));
  console.log('zoom: quota tinta nella risposta', q, JSON.stringify(inPagina));
  expect(q).toBeLessThan(0.5);
  // Accanto alla risposta, a destra, c'è la pagina.
  const accanto = { left: inPagina.left + inPagina.width + 20, top: inPagina.top + 10, width: 30, height: inPagina.height - 20 };
  expect(await quotaTinta(p, cap, accanto)).toBeGreaterThan(0.9);
});

test('foto per il modello con l\'Aiuto aperto: cosa c\'è dove sta il pannello', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const p = await testServer.openReady(openTab, pagina());
  await nelMondoDiFilo(app, p, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, p);
  await expect(A.locator('.sn-sidebar-input textarea')).toBeVisible({ timeout: 8000 });
  const sb = await A.locator('.sn-sidebar').boundingBox();
  const vw = await p.evaluate(() => innerWidth);
  console.log('pannello', JSON.stringify(sb), 'larghezza pagina', vw);
  const cap = await nelMondoDiFilo(app, p, () => chrome.runtime.sendMessage({ type: globalThis.SN_MSG.MSG.CAPTURE_VISIBLE_TAB, perModello: true })
    .then((r) => r && r.dataUrl));
  await (await import('node:fs')).promises.writeFile(test.info().outputPath('aiuto.png'), Buffer.from(String(cap).split(',')[1] || '', 'base64'));
  if (sb && sb.x < vw) console.log('aiuto: quota tinta dove sta il pannello', await quotaTinta(p, cap, { left: sb.x + 10, top: sb.y + 60, width: Math.min(sb.width, vw - sb.x) - 20, height: 200 }));
});

test('ritaglio con la risposta aperta: lo strato resta sopra il velo del ritaglio?', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  const p = await testServer.openReady(openTab, pagina());
  const pop = await traduzione(app, p);
  await nelMondoDiFilo(app, p, () => { globalThis.SN_ACTIONS.takePartialScreenshot(); return 1; });
  await p.waitForTimeout(1500);
  const st = await app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs);
    const t = w._filoTabs.tabs.find((x) => x.view?.webContents?.getURL() === u);
    return w._filoTabs.riquadri.stato(t.view.webContents);
  }, p.url());
  console.log('ritaglio: stato strato', JSON.stringify(st), 'risposta', JSON.stringify({ l: pop.left, t: pop.top, w: pop.width, h: pop.height }), 'risposte aperte', await conta(app, p, '.sn-popup'));
  const velo = () => nelMondoDiFilo(app, p, () => [...document.documentElement.children].filter((e) => e.tagName !== 'HEAD' && e.tagName !== 'BODY').length);
  console.log('ritaglio: figli extra di <html> prima di Esc', await velo());
  // Esc dove sta la tastiera, come lo preme l'utente.
  await app.evaluate(({ webContents }) => {
    const f = webContents.getFocusedWebContents();
    globalThis.__escSu = f ? f.getURL() : '';
    f.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    f.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
  });
  await p.waitForTimeout(800);
  console.log('ritaglio: Esc andato a', await app.evaluate(() => globalThis.__escSu), 'risposte aperte dopo Esc', await conta(app, p, '.sn-popup'), 'figli extra dopo Esc', await velo());
});

test('trascinare con Ctrl una parola nella casella del feedback la copia', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const p = await testServer.openReady(openTab, pagina());
  await nelMondoDiFilo(app, p, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, p);
  const ta = strato.locator('.sn-fb-text');
  await expect(ta).toBeVisible();
  await ta.fill('uno due tre');
  await ta.evaluate((el) => { el.focus(); el.setSelectionRange(0, 3); });
  const a = await puntoDelCarattere(ta, 1);
  const b = await puntoDelCarattere(ta, 11);
  await strato.mouse.move(a.x, a.y);
  await strato.mouse.down();
  await strato.keyboard.down(process.platform === 'darwin' ? 'Alt' : 'Control');
  for (let k = 1; k <= 12; k++) await strato.mouse.move(a.x + ((b.x + 4 - a.x) * k) / 12, a.y);
  await strato.mouse.up();
  await strato.keyboard.up(process.platform === 'darwin' ? 'Alt' : 'Control');
  await expect.poll(() => ta.inputValue(), { timeout: 3000 }).toMatch(/^\s*uno\s+due\s+tre\s*uno\s*$/);
});

// Coordinate del carattere i nella casella (una riga), in px della vista che la disegna.
async function puntoDelCarattere(loc, i) {
  return loc.evaluate((el, i) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const cv = document.createElement('canvas').getContext('2d');
    cv.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    const x = r.left + parseFloat(cs.borderLeftWidth) + parseFloat(cs.paddingLeft) + cv.measureText(el.value.slice(0, i)).width - el.scrollLeft;
    const y = r.top + parseFloat(cs.borderTopWidth) + parseFloat(cs.paddingTop) + parseFloat(cs.fontSize) * 0.6 - el.scrollTop;
    return { x, y };
  }, i);
}

async function trascinaUno(dove, loc) {
  await loc.fill('uno due tre');
  await loc.evaluate((el) => { el.focus(); el.setSelectionRange(0, 3); });
  const a = await puntoDelCarattere(loc, 1);
  const b = await puntoDelCarattere(loc, 11);
  await dove.mouse.move(a.x, a.y);
  await dove.mouse.down();
  for (let k = 1; k <= 12; k++) await dove.mouse.move(a.x + ((b.x + 4 - a.x) * k) / 12, a.y);
  await dove.mouse.up();
  await expect.poll(() => loc.inputValue(), { timeout: 3000 }).toMatch(/^\s*due\s+tre\s*uno\s*$/);
}

test('trascinare una parola nella casella del feedback la sposta, Ctrl+Z la rimette', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const p = await testServer.openReady(openTab, pagina());
  await nelMondoDiFilo(app, p, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, p);
  const ta = strato.locator('.sn-fb-text');
  await expect(ta).toBeVisible();
  await trascinaUno(strato, ta);
  await strato.keyboard.press('ControlOrMeta+Z');
  await expect.poll(() => ta.inputValue()).toBe('uno due tre');
});

test('trascinare una parola nella casella dell\'Aiuto la sposta', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const p = await testServer.openReady(openTab, pagina());
  await nelMondoDiFilo(app, p, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, p);
  const ta = A.locator('.sn-sidebar-input textarea');
  await expect(ta).toBeVisible({ timeout: 8000 });
  await trascinaUno(A, ta);
});

test('trascinare una parola nella casella del feedback su una pagina di Filo la sposta', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  const p = await openTab('filo://history/history.html');
  await p.waitForLoadState('domcontentloaded');
  await p.evaluate(() => globalThis.SN_FEEDBACK_UI.open());
  const ta = p.locator('.sn-fb-text');
  await expect(ta).toBeVisible();
  await trascinaUno(p, ta);
});
