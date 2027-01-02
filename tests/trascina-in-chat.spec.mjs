// #1708 — Trascinare in chat: un'immagine presa da una pagina entra come allegato (#1623.1), le foto grandi hanno subito
// il loro segnaposto e Invio le aspetta tutte (#1623.4 A), una .jfif è un'immagine anche sulla fila delle schede
// (#1623.4 B), una carta della home arriva come riferimento col suo contenuto (#870.1). Trascinamenti veri, via DevTools.

import { test, expect } from './fixtures/electron.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { neiRiquadri, nelMondoDiFilo, paginaDellAiuto } from './helpers/riquadri.mjs';
import { chiamateAlModello, ripristina } from './helpers/chatFinta.mjs';
import { conLeCarteSotto } from './helpers/tastiHome.mjs';
import { chiudiLaRete } from './helpers/reteChiusa.mjs';

const SHOTS = 'tests/.shots';

// Una foto con una misura vera; `rumore` la fa pesare come una del telefono (oltre la soglia dei 4 MB).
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
  const dir = cartellaInCasa('filo-test-trascina-');
  return nomi.map((n) => { const p = join(dir, n); writeFileSync(p, byte); return p; });
}

async function trascina(page, { x, y, files = [], items = [] }, fasi = ['dragEnter', 'dragOver', 'drop']) {
  const s = await page.context().newCDPSession(page);
  const data = { items, files, dragOperationsMask: 1 };
  for (const type of fasi) await s.send('Input.dispatchDragEvent', { type, x, y, data });
  await s.detach().catch(() => {});
}

// Un'immagine della pagina presa col mouse come fa l'utente: il dragstart parte davvero nella pagina (che lo segnala a
// Filo) e Chromium consegna i dati del trascinamento, che poi si lasciano dove si vuole.
async function prendiImmagine(page, sel) {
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
}));

// Il modello finto dell'Aiuto: risponde subito e tiene quello che gli arriva.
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
const immaginiDellUltima = (p) => {
  const ultimo = p.history[p.history.length - 1];
  return (Array.isArray(ultimo.content) ? ultimo.content : []).filter((c) => c.type === 'image_url');
};

async function laHome(app) {
  let page = null;
  await expect.poll(() => { page = app.windows().find((w) => w.url().startsWith('filo://newtab')); return Boolean(page); }, { timeout: 10_000 }).toBe(true);
  await page.waitForLoadState('domcontentloaded');
  await expect(page.locator('#input')).toBeVisible();
  return page;
}

// La chat della home col modello finto: l'utente è già stato accolto, e ogni messaggio mandato al modello resta.
async function modelloDellaHome(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await chrome.storage.local.set({ filo_onboarding: { done: true } });
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false, apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' }, modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const orig = globalThis.SN_PROVIDERS.streamCompleteWithFallback;
    globalThis.__chatFinta_restore = () => { globalThis.SN_PROVIDERS.streamCompleteWithFallback = orig; };
    globalThis.__chatFinta_calls = [];
    globalThis.SN_PROVIDERS.streamCompleteWithFallback = async ({ attempts, messages, onDelta }) => {
      globalThis.__chatFinta_calls.push(JSON.parse(JSON.stringify(messages)));
      try { onDelta && onDelta('Ricevuto.'); } catch (_) {}
      return { model: attempts[0].model, provider: attempts[0].provider, usage: {}, text: 'Ricevuto.', toolCalls: [], reasoningDetails: [], finishReason: 'stop' };
    };
  });
}
const ultimaDomanda = (chiamate) => {
  const m = chiamate[chiamate.length - 1].filter((x) => x.role === 'user').pop();
  return m;
};
const testoDi = (m) => (typeof m.content === 'string' ? m.content : m.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n'));
const immaginiDi = (m) => (typeof m.content === 'string' ? [] : m.content.filter((c) => c.type === 'image_url'));

const conImmagine = (src) => `<!doctype html><html><head><meta charset="utf-8"><title>Gatti</title></head>
  <body style="margin:0;height:100vh;font:16px sans-serif"><p>Un gatto.</p>
  <img id="foto" src="${src}" alt="gatto" style="position:fixed;left:40px;top:80px;width:160px;height:100px"></body></html>`;

test('#1623.1 Aiuto: un’immagine presa dalla pagina e lasciata sull’Aiuto aperto entra con l’anteprima', async ({ app, openTab, testServer }) => {
  // Per l'Aiuto di un sito Filo non scarica dalla rete di casa (#1822): pagina e immagine hanno un nome e un indirizzo pubblici.
  await chiudiLaRete(app);
  const src = testServer.asset(await foto(app), 'image/png').replace(testServer.origin, testServer.originPubblico);
  const page = await testServer.openReady(openTab, conImmagine(src), { pubblico: true });
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea');
  const dati = await prendiImmagine(page, '#foto');
  expect(dati.items.map((i) => i.mimeType)).toContain('text/uri-list');
  const conv = await A.locator('.sn-sidebar-conv').boundingBox();
  const prima = Date.now();
  await trascina(A, { x: conv.x + conv.width / 2, y: conv.y + conv.height / 2, items: dati.items });
  await expect.poll(async () => (await statoAiuto(app, page)).allegati.length, { timeout: 8_000 }).toBe(1);
  test.info().annotations.push({ type: 'attesa', description: `immagine dalla pagina all'Aiuto in ${Date.now() - prima} ms` });
  expect((await statoAiuto(app, page)).allegati[0].byte).toBeGreaterThan(100);
  await A.screenshot({ path: `${SHOTS}/trascina-aiuto-immagine-pagina.png` });

  // Sulla casella entra lo stesso, e l'indirizzo non finisce scritto nel testo.
  const casella = await A.locator('.sn-sidebar-input textarea').boundingBox();
  await trascina(A, { x: casella.x + 20, y: casella.y + casella.height / 2, items: dati.items });
  await expect.poll(async () => (await statoAiuto(app, page)).allegati.length, { timeout: 8_000 }).toBe(2);
  expect(await A.locator('.sn-sidebar-input textarea').inputValue()).toBe('');

  // Un indirizzo che non risponde non sparisce in silenzio: un avviso dice perché, e il segnaposto se ne va.
  const rotta = [{ mimeType: 'text/uri-list', data: `${testServer.originPubblico}/non-c-e.png` }];
  await trascina(A, { x: conv.x + conv.width / 2, y: conv.y + conv.height / 2, items: rotta });
  await expect.poll(async () => (await A.locator('.sn-toast').last().textContent().catch(() => '')) || '', { timeout: 8_000 })
    .toMatch(/non si è scaricata: .+\. Puoi riprovare/);
  expect(await statoAiuto(app, page)).toMatchObject({ inPreparazione: 0 });
  expect((await statoAiuto(app, page)).allegati).toHaveLength(2);
});

test('#1623.1 home: un’immagine presa da una pagina entra come allegato, sul campo e fuori dal campo', async ({ app, shell, openTab, testServer }) => {
  const src = testServer.asset(await foto(app), 'image/png');
  const page = await testServer.openReady(openTab, conImmagine(src));
  const dati = await prendiImmagine(page, '#foto');
  await shell.locator('.tab').first().click();
  const casa = await laHome(app);
  const campo = await casa.locator('#input').boundingBox();
  await trascina(casa, { x: campo.x + 30, y: campo.y + campo.height / 2, items: dati.items });
  await expect(casa.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 8_000 });
  expect(await casa.locator('#input').inputValue()).toBe('');
  await trascina(casa, { x: 120, y: 120, items: dati.items });
  await expect(casa.locator('#imgPreviews .dash-img-preview img')).toHaveCount(2, { timeout: 8_000 });
  await expect(casa.locator('#imgPreviews .dash-img-attesa')).toHaveCount(0);
  await casa.screenshot({ path: `${SHOTS}/trascina-home-immagine-pagina.png` });
});

test('#1623.4 B: una .jfif lasciata sulla fila delle schede entra nell’Aiuto come immagine con anteprima', async ({ app, shell, openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<!doctype html><html><body style="margin:0;height:100vh"><p>Un sito.</p></body></html>');
  const [jfif] = sulDisco(await foto(app, { jpeg: true }), ['vacanza.jfif']);
  const box = await shell.locator('.tab').last().boundingBox();
  await trascina(shell, { x: box.x + box.width + 260, y: box.y + box.height / 2, files: [jfif] });
  await expect.poll(async () => (await statoAiuto(app, page)).allegati.map((a) => a.nome), { timeout: 8_000 }).toEqual(['vacanza.jfif']);
  expect(await nelMondoDiFilo(app, page, () => document.querySelector('.sn-toast')?.textContent || '')).not.toContain('non è un’immagine');
});

test('#1623.4 A Aiuto: tre foto grandi hanno subito il segnaposto, e Invio le manda tutte con la domanda', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  const page = await testServer.openReady(openTab, '<!doctype html><html><body style="margin:0;height:100vh"><p>Un sito.</p></body></html>');
  const grande = await foto(app, { w: 2600, h: 1900, rumore: true });
  expect(grande.length).toBeGreaterThan(4 * 1024 * 1024);
  const tre = sulDisco(grande, ['uno.png', 'due.png', 'tre.png']);
  await nelMondoDiFilo(app, page, () => { globalThis.SN_SIDEBAR.open(); return 1; });
  const A = await paginaDellAiuto(app, page);
  await A.waitForSelector('.sn-sidebar-input textarea');
  await neiRiquadri(app, page, AGENTE);
  await A.click('.sn-sidebar-input textarea');
  await A.keyboard.type('cosa sono?');
  // Il rimpicciolimento di qui è veloce: rallentato, Invio cade di sicuro mentre le foto sono ancora in preparazione.
  await nelMondoDiFilo(app, page, () => {
    const I = globalThis.SN_IMMAGINI_CHAT;
    const vero = I.perLaChat;
    I.perLaChat = async (...a) => { await new Promise((ok) => setTimeout(ok, 1200)); return vero(...a); };
    return 1;
  });
  const prima = Date.now();
  await trascina(page, { x: 200, y: 200, files: tre });
  // Un segnaposto per foto, subito: prima che la prima sia pronta.
  await expect.poll(async () => (await statoAiuto(app, page)).inPreparazione, { timeout: 5_000, intervals: [20] }).toBe(3);
  await A.screenshot({ path: `${SHOTS}/trascina-aiuto-segnaposti.png` });
  await A.click('.sn-sidebar-input textarea');
  await A.keyboard.press('Enter');
  const tasto = A.locator('.sn-sidebar-input button[type="submit"]');
  await expect(tasto).toHaveAttribute('data-modo', 'aspetta');
  expect(await neiRiquadri(app, page, () => globalThis.__richieste.length)).toBe(0);
  await A.screenshot({ path: `${SHOTS}/trascina-aiuto-invio-aspetta.png` });
  await expect.poll(() => neiRiquadri(app, page, () => globalThis.__richieste.length), { timeout: 30_000 }).toBe(1);
  test.info().annotations.push({ type: 'attesa', description: `tre foto da ${(grande.length / 1048576).toFixed(1)} MB: domanda partita dopo ${Date.now() - prima} ms` });
  const [p] = await neiRiquadri(app, page, () => globalThis.__richieste);
  expect(immaginiDellUltima(p)).toHaveLength(3);
  expect(JSON.stringify(p.history[p.history.length - 1].content)).toContain('cosa sono?');
  expect(await statoAiuto(app, page)).toMatchObject({ allegati: [], inPreparazione: 0 });
});

test('#1623.4 A home: le foto in preparazione hanno il loro posto, e Invio aspetta e le manda tutte', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await laHome(app);
  await modelloDellaHome(app);
  try {
    const grande = (await foto(app, { w: 2600, h: 1900, rumore: true })).toString('base64');
    await casa.locator('#input').fill('cosa sono?');
    await casa.evaluate(() => {
      const I = window.SN_IMMAGINI_CHAT;
      const vero = I.perLaChat;
      I.perLaChat = async (...a) => { await new Promise((ok) => setTimeout(ok, 1200)); return vero(...a); };
    });
    await casa.evaluate((b64) => {
      const bin = atob(b64);
      const byte = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      for (let i = 0; i < 3; i++) {
        document.getElementById('inputForm').dispatchEvent(new CustomEvent('filo:paste-image', { bubbles: true, cancelable: true, detail: { blob: new Blob([byte], { type: 'image/png' }) } }));
      }
    }, grande);
    await expect(casa.locator('#imgPreviews .dash-img-attesa')).toHaveCount(3, { timeout: 2_000 });
    await casa.screenshot({ path: `${SHOTS}/trascina-home-segnaposti.png` });
    await casa.locator('#input').press('Enter');
    await expect(casa.locator('#sendBtn')).toHaveAttribute('data-modo', 'aspetta');
    expect((await chiamateAlModello(app)).length).toBe(0);
    await casa.screenshot({ path: `${SHOTS}/trascina-home-invio-aspetta.png` });
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 30_000 }).toBeGreaterThan(0);
    const m = ultimaDomanda(await chiamateAlModello(app));
    expect(immaginiDi(m)).toHaveLength(3);
    expect(testoDi(m)).toContain('cosa sono?');
    await expect(casa.locator('.dash-bubble-user .dash-bubble-img')).toHaveCount(3);
  } finally {
    await ripristina(app);
  }
});

test('#870.1 home: le carte trascinate nel campo sono riferimenti in grassetto, col contenuto all’hover e per il modello', async ({ app }) => {
  test.setTimeout(60_000);
  let casa = await laHome(app);
  await app.evaluate(async () => {
    const giorno = (n) => new Date(Date.now() - n * 864e5).toISOString();
    const file = (id, title, quando) => ({ id, meta: { title, created: quando, modified: quando, version: 1 }, modules: [], content: {} });
    await chrome.storage.local.set({
      'filo.editor.collection': { version: 1, activeId: 'a', files: [file('a', 'Lista della spesa', giorno(2)), file('b', 'Lettera al condominio', giorno(0)), file('c', 'Appunti riunione', giorno(1))] },
    });
  });
  await casa.reload();
  casa = await conLeCarteSotto(app, await laHome(app));
  await modelloDellaHome(app);
  try {
    await casa.evaluate(() => new Promise((ok) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.FILO_ADD_TIMER, label: 'Pasta', seconds: 900 }, ok)));
    const timer = casa.locator('#accade .dash-carta[data-tipo="timer"]', { hasText: 'Pasta' });
    await expect(timer).toBeVisible({ timeout: 10_000 });
    const editor = casa.locator('#tieni .dash-carta[data-tipo="editor"]');
    await expect(editor.locator('.dash-carta-stato')).toHaveText('3 documenti', { timeout: 10_000 });
    const mazzi = casa.locator('#tieni .dash-carta[data-tipo="mazzi"]');
    const seconda = (await mazzi.count()) ? mazzi : editor;

    await seconda.dragTo(casa.locator('#input'));
    await timer.dragTo(casa.locator('#input'));
    if (seconda !== editor) await editor.dragTo(casa.locator('#input'));
    const rif = casa.locator('#imgPreviews .dash-rif');
    await expect(rif).toHaveCount(seconda !== editor ? 3 : 2, { timeout: 5_000 });
    await expect(rif.locator('b').first()).toHaveCSS('font-weight', '700');
    expect(await rif.locator('b').allTextContents()).toEqual(expect.arrayContaining(['Pasta', 'Editor', ...(seconda !== editor ? ['Mazzi'] : [])]));
    expect(await casa.locator('#input').inputValue()).toBe('');

    const rifEditor = rif.filter({ hasText: 'Editor' });
    await rifEditor.hover();
    await expect(rifEditor.locator('.dash-rif-anteprima')).toBeVisible();
    await expect(rifEditor.locator('.dash-rif-anteprima')).toContainText('Lista della spesa');
    await expect(rifEditor.locator('.dash-rif-anteprima')).toContainText('Appunti riunione');
    await casa.screenshot({ path: `${SHOTS}/trascina-home-riferimenti.png` });

    await casa.locator('#input').fill('di cosa si tratta?');
    await casa.locator('#sendBtn').click();
    await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15_000 }).toBeGreaterThan(0);
    const testo = testoDi(ultimaDomanda(await chiamateAlModello(app)));
    expect(testo).toContain('di cosa si tratta?');
    expect(testo).toContain('Riferimento «Pasta»');
    expect(testo).toMatch(/Scade alle \d{2}:\d{2}:\d{2}\./);
    expect(testo).toContain('Lettera al condominio');
    expect(testo).toContain('Lista della spesa');
    // Nella bolla i riferimenti restano gettoni, il testo è solo quello scritto.
    const bolla = casa.locator('.dash-bubble-user').last();
    await expect(bolla.locator('.dash-rif')).toHaveCount(seconda !== editor ? 3 : 2);
    await expect(bolla).not.toContainText('trascinato dall');
    await expect(casa.locator('#imgPreviews .dash-rif')).toHaveCount(0);
    await bolla.locator('.dash-rif', { hasText: 'Editor' }).hover();
    await expect(bolla.locator('.dash-rif', { hasText: 'Editor' }).locator('.dash-rif-anteprima')).toContainText('Appunti riunione');
    await casa.screenshot({ path: `${SHOTS}/trascina-home-riferimenti-inviati.png` });
  } finally {
    await ripristina(app);
  }
});
