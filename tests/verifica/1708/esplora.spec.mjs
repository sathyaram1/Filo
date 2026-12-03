// Esplorazione della verifica di #1708 giro 1: casi ai bordi del trascinamento in chat.

import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { neiRiquadri, nelMondoDiFilo, paginaDellAiuto } from '../../helpers/riquadri.mjs';
import { barraPage, comandaBarra, pannelloFermo } from '../../helpers/barra.mjs';

const SHOTS = 'tests/.shots';

const foto = (app, { w = 160, h = 100, rumore = false, jpeg = false } = {}) => app.evaluate(({ nativeImage }, o) => {
  const px = Buffer.alloc(o.w * o.h * 4);
  for (let i = 0; i < o.w * o.h; i++) {
    if (o.rumore) px.set([(Math.random() * 256) | 0, (Math.random() * 256) | 0, (Math.random() * 256) | 0, 255], i * 4);
    else px.set(i % o.w < o.w / 2 ? [200, 90, 60, 255] : [60, 140, 90, 255], i * 4);
  }
  const im = nativeImage.createFromBitmap(px, { width: o.w, height: o.h });
  return (o.jpeg ? im.toJPEG(90) : im.toPNG()).toString('base64');
}, { w, h, rumore, jpeg }).then((b64) => Buffer.from(b64, 'base64'));

function sulDisco(byte, nomi) {
  const dir = cartellaInCasa('filo-test-esplora-');
  return nomi.map((n) => { const p = join(dir, n); writeFileSync(p, byte); return p; });
}

function ico(png) {
  const h = Buffer.alloc(22);
  h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  h.writeUInt8(64, 6); h.writeUInt8(64, 7); h.writeUInt8(0, 8); h.writeUInt8(0, 9);
  h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, png]);
}

async function trascina(page, { x, y, files = [], items = [] }, fasi = ['dragEnter', 'dragOver', 'drop']) {
  const s = await page.context().newCDPSession(page);
  const data = { items, files, dragOperationsMask: 1 };
  for (const type of fasi) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.detach().catch(() => {});
}

async function prendi(page, sel) {
  const s = await page.context().newCDPSession(page);
  await s.send('Input.setInterceptDrags', { enabled: true });
  const r = await page.locator(sel).boundingBox();
  const x = r.x + r.width / 2;
  const y = r.y + r.height / 2;
  const preso = new Promise((ok) => s.once('Input.dragIntercepted', (e) => ok(e.data)));
  await s.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await s.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + 30, y: y + 30, button: 'left', buttons: 1 });
  const data = await preso;
  await s.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + 30, y: y + 30, button: 'left', buttons: 0, clickCount: 1 });
  await s.send('Input.setInterceptDrags', { enabled: false }).catch(() => {});
  await s.detach().catch(() => {});
  return data;
}

const statoAiuto = (app, page) => neiRiquadri(app, page, () => ({
  aperto: !!globalThis.SN_SIDEBAR?.isOpen?.(),
  allegati: globalThis.__filoSidebarTest?.allegati?.() || [],
  inPreparazione: globalThis.__filoSidebarTest?.inPreparazione?.() || 0,
  toast: [...document.querySelectorAll('.sn-toast')].map((t) => t.textContent).join(' | '),
}));

const AGENTE = () => {
  globalThis.__richieste = [];
  const orig = chrome.runtime.sendMessage.bind(chrome.runtime);
  chrome.runtime.sendMessage = (m, ...r) => {
    if (m && m.type === globalThis.SN_MSG.MSG.AI_REQUEST && m.action === globalThis.SN_CONST.ACTIONS.HELP) {
      globalThis.__richieste.push(m.payload);
      return Promise.resolve({ ok: true, text: '{"text":"Ricevute.","status":"done"}' });
    }
    return orig(m, ...r);
  };
  return 1;
};

async function laHome(app) {
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith('filo://newtab')); return Boolean(page); }, { timeout: 10_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#input')).toBeVisible();
  return page;
}

const SITO = (src, link) => `<!doctype html><html><head><meta charset="utf-8"><title>Gatti</title></head>
  <body style="margin:0;height:100vh;font:16px sans-serif"><p>Un gatto.</p>
  <a id="link" href="${link}" style="position:fixed;left:300px;top:40px;font-size:24px">Una pagina</a>
  <a id="conlink" href="${link}"><img id="fotolink" src="${src}" style="position:fixed;left:40px;top:220px;width:160px;height:100px"></a>
  <img id="foto" src="${src}" alt="gatto" style="position:fixed;left:40px;top:80px;width:160px;height:100px"></body></html>`;

test('link di pagina sulla home e sull’Aiuto; immagine dentro un collegamento', async ({ app, shell, openTab, testServer }) => {
  const src = testServer.asset(await foto(app), 'image/png');
  const altra = testServer.html('<!doctype html><html><body>altra</body></html>');
  const page = await testServer.openReady(openTab, SITO(src, altra));
  const conLink = await prendi(page, '#fotolink');
  console.log('preso conlink');
  const p2 = await testServer.openReady(openTab, SITO(src, altra));
  const link = await prendi(p2, '#link');
  console.log('preso link');
  await shell.locator('.tab').nth(1).click();
  console.log('LINK', JSON.stringify(link.items.map((i) => [i.mimeType, i.data.slice(0, 160)])));
  console.log('CONLINK', JSON.stringify(conLink.items.map((i) => [i.mimeType, i.data.slice(0, 160)])));

  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea');
  const conv = await A.locator('.sn-sidebar-conv').boundingBox();
  await trascina(A, { x: conv.x + conv.width / 2, y: conv.y + conv.height / 2, items: conLink.items });
  await expect.poll(async () => (await statoAiuto(app, page)).allegati.length, { timeout: 8_000 }).toBe(1);
  const casella = await A.locator('.sn-sidebar-input textarea').boundingBox();
  await trascina(A, { x: casella.x + 20, y: casella.y + casella.height / 2, items: link.items });
  await new Promise((r) => setTimeout(r, 1500));
  const s = await statoAiuto(app, page);
  console.log('AIUTO dopo link', JSON.stringify({ ...s, testo: await A.locator('.sn-sidebar-input textarea').inputValue() }));
  expect(s.allegati.length).toBe(1);
  expect(s.toast).not.toMatch(/scaricat|immagine/);

  await shell.locator('.tab').first().click();
  const casa = await laHome(app);
  const campo = await casa.locator('#input').boundingBox();
  await trascina(casa, { x: campo.x + 30, y: campo.y + campo.height / 2, items: link.items });
  await new Promise((r) => setTimeout(r, 1500));
  console.log('HOME dopo link', JSON.stringify({ testo: await casa.locator('#input').inputValue(), prev: await casa.locator('#imgPreviews > *').count(), toast: await casa.locator('.sn-toast').allTextContents() }));
  await expect(casa.locator('#imgPreviews .dash-img-preview, #imgPreviews .dash-img-attesa')).toHaveCount(0);
  await trascina(casa, { x: campo.x + 30, y: campo.y + campo.height / 2, items: conLink.items });
  await expect(casa.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 8_000 });
});

test('immagine da pagina sulla fila delle schede: sito davanti va all’Aiuto, home davanti va alla home', async ({ app, shell, openTab, testServer }) => {
  const src = testServer.asset(await foto(app), 'image/png');
  const page = await testServer.openReady(openTab, SITO(src, testServer.html('x')));
  const dati = await prendi(page, '#foto');
  const box = await shell.locator('.tab').last().boundingBox();
  console.log('DATI', JSON.stringify(dati.items.map((i) => [i.mimeType, i.data.slice(0, 120)])), JSON.stringify(box));
  await trascina(shell, { x: box.x + box.width + 260, y: box.y + box.height / 2, items: dati.items });
  await new Promise((r) => setTimeout(r, 3000));
  console.log('FILA', await shell.locator('.tab').count(), JSON.stringify(await statoAiuto(app, page)),
    await shell.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? `${e.localName}.${e.className}#${e.id}` : 'nulla'; }, [box.x + box.width + 260, box.y + box.height / 2]));
  await expect.poll(async () => (await statoAiuto(app, page)).allegati.length, { timeout: 8_000 }).toBe(1);
});

test('immagine da pagina sulla barra laterale va all’Aiuto; sulla fila con la home davanti va alla home', async ({ app, shell, openTab, testServer }) => {
  const src = testServer.asset(await foto(app), 'image/png');
  const page = await testServer.openReady(openTab, SITO(src, testServer.html('x')));
  const dati = await prendi(page, '#foto');
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  const pb = await barra.locator('#pannello').boundingBox();
  await trascina(barra, { x: pb.x + pb.width / 2, y: pb.y + pb.height / 2, items: dati.items });
  await new Promise((r) => setTimeout(r, 3000));
  console.log('BARRA', await shell.locator('.tab').count(), JSON.stringify(await statoAiuto(app, page)));
  await expect.poll(async () => (await statoAiuto(app, page)).allegati.length, { timeout: 8_000 }).toBe(1);
  await comandaBarra(app, 'chiudi');

  await shell.locator('.tab').first().click();
  const casa = await laHome(app);
  const b2 = await shell.locator('.tab').last().boundingBox();
  await trascina(shell, { x: b2.x + b2.width + 260, y: b2.y + b2.height / 2, items: dati.items });
  await expect(casa.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 8_000 });
});

test('immagine grande (oltre 4 MB) presa da una pagina: entra rimpicciolita nell’Aiuto', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const grande = await foto(app, { w: 2600, h: 1900, rumore: true });
  const src = testServer.asset(grande, 'image/png');
  const page = await testServer.openReady(openTab, SITO(src, testServer.html('x')));
  const dati = await prendi(page, '#foto');
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea');
  const conv = await A.locator('.sn-sidebar-conv').boundingBox();
  const t0 = Date.now();
  await trascina(A, { x: conv.x + conv.width / 2, y: conv.y + conv.height / 2, items: dati.items });
  await expect.poll(async () => (await statoAiuto(app, page)).allegati.length, { timeout: 30_000 }).toBe(1);
  console.log('GRANDE ms', Date.now() - t0, JSON.stringify((await statoAiuto(app, page)).allegati));
  expect((await statoAiuto(app, page)).allegati[0].byte).toBeLessThan(4 * 1024 * 1024 * 4 / 3);
});

test('.ico, .apng e .JFIF sulla fila delle schede con la home davanti entrano in anteprima', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const casa = await laHome(app);
  const png = await foto(app, { w: 64, h: 64 });
  const [i1] = sulDisco(ico(png), ['favicon.ico']);
  const [i2] = sulDisco(png, ['anim.apng']);
  const [i3] = sulDisco(await foto(app, { jpeg: true }), ['VACANZA.JFIF']);
  const box = await shell.locator('.tab').last().boundingBox();
  await trascina(shell, { x: box.x + box.width + 260, y: box.y + box.height / 2, files: [i1, i2, i3] });
  await expect(casa.locator('#imgPreviews .dash-img-preview img')).toHaveCount(3, { timeout: 8_000 });
  await expect(casa.locator('#imgPreviews .dash-file-chip')).toHaveCount(0);
  await casa.screenshot({ path: `${SHOTS}/esplora-ico-apng-jfif-home.png` });
});

test('.ico e .apng lasciate sul sito entrano nell’Aiuto', async ({ app, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><body style="margin:0;height:100vh"><p>Un sito.</p></body></html>');
  const png = await foto(app, { w: 64, h: 64 });
  const [i1] = sulDisco(ico(png), ['favicon.ico']);
  const [i2] = sulDisco(png, ['anim.apng']);
  await trascina(page, { x: 200, y: 200, files: [i1, i2] });
  await expect.poll(async () => (await statoAiuto(app, page)).allegati.map((a) => a.nome).sort(), { timeout: 8_000 }).toEqual(['anim.apng', 'favicon.ico']);
});

test('Aiuto: due foto grandi buone e una rovinata, Invio subito: partono le due, niente attesa infinita', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, '<!doctype html><html><body style="margin:0;height:100vh"><p>Un sito.</p></body></html>');
  const grande = await foto(app, { w: 2600, h: 1900, rumore: true });
  const buone = sulDisco(grande, ['uno.png', 'due.png']);
  const [rotta] = sulDisco(Buffer.alloc(5 * 1024 * 1024, 7), ['rotta.png']);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea');
  await neiRiquadri(app, page, AGENTE);
  await A.click('.sn-sidebar-input textarea');
  await A.keyboard.type('cosa sono?');
  await trascina(page, { x: 200, y: 200, files: [buone[0], rotta, buone[1]] });
  await A.click('.sn-sidebar-input textarea');
  await A.keyboard.press('Enter');
  await expect.poll(() => neiRiquadri(app, page, () => globalThis.__richieste.length), { timeout: 30_000 }).toBe(1);
  const [p] = await neiRiquadri(app, page, () => globalThis.__richieste);
  const ultimo = p.history[p.history.length - 1];
  const imm = (Array.isArray(ultimo.content) ? ultimo.content : []).filter((c) => c.type === 'image_url');
  console.log('ROTTA', imm.length, JSON.stringify(await statoAiuto(app, page)));
  expect(imm).toHaveLength(2);
  expect((await statoAiuto(app, page)).inPreparazione).toBe(0);
});

test('home: foto rovinata in preparazione con Invio: partono le buone e il tasto torna', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await laHome(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await chrome.storage.local.set({ filo_onboarding: { done: true } });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chatFinta_calls = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      globalThis.__chatFinta_calls.push(JSON.parse(JSON.stringify(messages)));
      try { onDelta && onDelta('Ricevuto.'); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'Ricevuto.', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
  const grande = (await foto(app, { w: 2600, h: 1900, rumore: true })).toString('base64');
  await casa.locator('#input').fill('cosa sono?');
  await casa.evaluate((b64) => {
    const byte = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const rotta = new Uint8Array(5 * 1024 * 1024).fill(7);
    const manda = (b) => document.getElementById('inputForm').dispatchEvent(new CustomEvent('filo:paste-image', { bubbles: true, cancelable: true, detail: { blob: new Blob([b], { type: 'image/png' }) } }));
    manda(byte); manda(rotta); manda(byte);
  }, grande);
  await casa.locator('#input').press('Enter');
  await expect.poll(() => app.evaluate(() => globalThis.__chatFinta_calls.length), { timeout: 30_000 }).toBeGreaterThan(0);
  const calls = await app.evaluate(() => globalThis.__chatFinta_calls);
  const m = calls[calls.length - 1].filter((x) => x.role === 'user').pop();
  const imm = typeof m.content === 'string' ? [] : m.content.filter((c) => c.type === 'image_url');
  console.log('HOME ROTTA', imm.length, await casa.locator('.sn-toast, .dash-toast').allTextContents());
  expect(imm).toHaveLength(2);
  await expect(casa.locator('#imgPreviews .dash-img-attesa')).toHaveCount(0);
});

test('carta lasciata sulla conversazione, fuori dal campo', async ({ app }) => {
  const casa = await laHome(app);
  await casa.evaluate(() => new Promise((ok) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.FILO_ADD_TIMER, label: 'Pasta', seconds: 900 }, ok)));
  const timer = casa.locator('#accade .dash-carta[data-tipo="timer"]', { hasText: 'Pasta' });
  await expect(timer).toBeVisible({ timeout: 10_000 });
  await timer.dragTo(casa.locator('body'), { targetPosition: { x: 640, y: 300 } });
  await new Promise((r) => setTimeout(r, 1500));
  console.log('FUORI', await casa.locator('#imgPreviews .dash-rif').count(), await casa.locator('#input').inputValue());
});

test('Aiuto: Invio due volte mentre le foto si preparano manda una domanda sola', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, '<!doctype html><html><body style="margin:0;height:100vh"><p>Un sito.</p></body></html>');
  const grande = await foto(app, { w: 2600, h: 1900, rumore: true });
  const due = sulDisco(grande, ['uno.png', 'due.png']);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea');
  await neiRiquadri(app, page, AGENTE);
  await nelMondoDiFilo(app, page, () => {
    const I = globalThis.SN_IMMAGINI_CHAT;
    const vero = I.perLaChat;
    I.perLaChat = async (...a) => { await new Promise((ok) => setTimeout(ok, 1500)); return vero(...a); };
    return 1;
  });
  await A.click('.sn-sidebar-input textarea');
  await A.keyboard.type('cosa sono?');
  await trascina(page, { x: 200, y: 200, files: due });
  await A.click('.sn-sidebar-input textarea');
  await A.keyboard.press('Enter');
  await A.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 6000));
  const n = await neiRiquadri(app, page, () => globalThis.__richieste.length);
  console.log('DOPPIO INVIO', n);
  expect(n).toBe(1);
});

test('home: Invio due volte mentre le foto si preparano manda un messaggio solo', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await laHome(app);
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await chrome.storage.local.set({ filo_onboarding: { done: true } });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__chatFinta_calls = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      globalThis.__chatFinta_calls.push(JSON.parse(JSON.stringify(messages)));
      try { onDelta && onDelta('Ricevuto.'); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'Ricevuto.', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
  const grande = (await foto(app, { w: 2600, h: 1900, rumore: true })).toString('base64');
  await casa.locator('#input').fill('cosa sono?');
  await casa.evaluate(() => {
    const I = window.SN_IMMAGINI_CHAT;
    const vero = I.perLaChat;
    I.perLaChat = async (...a) => { await new Promise((ok) => setTimeout(ok, 1500)); return vero(...a); };
  });
  await casa.evaluate((b64) => {
    const byte = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    for (let i = 0; i < 2; i++) document.getElementById('inputForm').dispatchEvent(new CustomEvent('filo:paste-image', { bubbles: true, cancelable: true, detail: { blob: new Blob([byte], { type: 'image/png' }) } }));
  }, grande);
  await casa.locator('#input').press('Enter');
  await casa.locator('#input').press('Enter');
  await new Promise((r) => setTimeout(r, 6000));
  const calls = await app.evaluate(() => globalThis.__chatFinta_calls.length);
  console.log('HOME DOPPIO', calls, await casa.locator('.dash-bubble-user').count());
  await expect(casa.locator('.dash-bubble-user')).toHaveCount(1);
});

test('carte: testo già scritto resta, e il riferimento sopravvive alla ricarica della home', async ({ app }) => {
  test.setTimeout(60_000);
  let casa = await laHome(app);
  await casa.evaluate(() => new Promise((ok) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.FILO_ADD_TIMER, label: 'Pasta', seconds: 900 }, ok)));
  const timer = casa.locator('#accade .dash-carta[data-tipo="timer"]', { hasText: 'Pasta' });
  await expect(timer).toBeVisible({ timeout: 10_000 });
  console.log('CARTE', JSON.stringify(await casa.locator('.dash-carta').evaluateAll((a) => a.map((n) => `${n.dataset.tipo}:${n.textContent.slice(0, 40)}`))));
  await casa.locator('#input').fill('ciao');
  await timer.dragTo(casa.locator('#input'));
  await expect(casa.locator('#imgPreviews .dash-rif')).toHaveCount(1, { timeout: 5_000 });
  expect(await casa.locator('#input').inputValue()).toBe('ciao');
  await casa.screenshot({ path: `${SHOTS}/esplora-carta-con-testo.png` });
  await new Promise((r) => setTimeout(r, 1500));
  await casa.reload();
  casa = await laHome(app);
  await new Promise((r) => setTimeout(r, 1500));
  console.log('DOPO RICARICA', await casa.locator('#input').inputValue(), await casa.locator('#imgPreviews .dash-rif').count());
  await expect(casa.locator('#imgPreviews .dash-rif')).toHaveCount(1, { timeout: 5_000 });
});
