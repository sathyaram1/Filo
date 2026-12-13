// #1885 (#1509.4, #1509.9) — I riquadri di Filo nello strato sopra un sito si comportano come quando stavano nella
// pagina: i tasti laterali del mouse non cliccano la pagina sotto, le foto della scheda li vedono dove li vede l'utente,
// i loro avvisi stanno sopra la pila della barra. Regola: patterns/i-riquadri-di-filo-su-un-sito-stanno-sopra-la-scheda.md

import { test, expect } from './fixtures/electron.mjs';
import { nelMondoDiFilo, nelloStrato, statoDi, paginaDelloStrato } from './helpers/riquadri.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SHOTS = 'tests/.shots';

const ROSSO = [200, 30, 30];
const tinta = (c) => `rgb(${c.join(',')})`;

const pagina = (corpo = '') => `<!doctype html><html><head><meta charset="utf-8"><title>Sito</title></head>`
  + `<body style="margin:0;padding:40px;font:16px sans-serif;background:${tinta(ROSSO)};height:100vh;box-sizing:border-box">`
  + `<p style="font-size:20px">Il <span id="parola">gatto</span> dorme.</p>${corpo}`
  + '<script>window.__clic = 0;</script></body></html>';

async function modelloFinto(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.TRANSLATE_SELECTION]: 'deepseek-flash', [C.ACTIONS.EDIT_TEXT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    const orig = globalThis.SN_PROVIDER_OPENROUTER;
    globalThis.SN_PROVIDER_OPENROUTER = {
      ...orig,
      complete: async () => ({ text: 'Testo riscritto per bene.', usage: {} }),
      streamComplete: async ({ onDelta }) => { onDelta('The cat sleeps.'); return { text: 'The cat sleeps.', usage: {} }; },
    };
  });
}

async function reteFinta(app) {
  await app.evaluate(() => {
    globalThis.__rete = { payload: [] };
    globalThis.SN_FEEDBACK.submit = async (p) => {
      globalThis.__rete.payload.push(p);
      return { id: `fb-${globalThis.__rete.payload.length}`, seq: 1, failed: [] };
    };
  });
}

const comando = (app, nome) => app.evaluate(({ BrowserWindow }, c) => {
  const win = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
  globalThis.__filoShortcuts.dispatch(c, win);
}, nome);

// La risposta di Filo (traduzione di una parola) aperta sul sito, nello strato: il suo rettangolo in px della scheda.
async function rispostaAperta(app, p) {
  await p.locator('#parola').dblclick();
  await comando(app, 'translate-selection');
  await expect.poll(async () => (await statoDi(app, p, '.sn-popup-body'))?.testo || '', { timeout: 15_000 }).toContain('The cat');
  const r = await statoDi(app, p, '.sn-popup');
  expect(r.nelloStrato).toBe(true);
  return r;
}

// Quanti pixel del rettangolo r (px della scheda) NON sono del colore della pagina, nell'immagine `url`.
async function pixelNonDellaPagina(p, url, r, colore = ROSSO) {
  return p.evaluate(async ([url, r, c]) => {
    const byte = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (x) => x.charCodeAt(0));
    const img = await createImageBitmap(new Blob([byte]));
    const cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const sx = img.width / window.innerWidth, sy = img.height / window.innerHeight;
    const d = ctx.getImageData(Math.round(r.left * sx), Math.round(r.top * sy), Math.round(r.width * sx), Math.round(r.height * sy)).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (Math.abs(d[i] - c[0]) + Math.abs(d[i + 1] - c[1]) + Math.abs(d[i + 2] - c[2]) > 40) n++;
    }
    return { n, totale: d.length / 4 };
  }, [url, r, colore]);
}

function salva(dataUrl, nome) {
  mkdirSync(SHOTS, { recursive: true });
  writeFileSync(join(SHOTS, nome), Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64'));
}

const dentro = (b) => ({ left: b.left + 4, top: b.top + 4, width: b.width - 8, height: b.height - 8 });

test('con una risposta di Filo aperta i tasti laterali del mouse non cliccano la pagina sotto, e la scheda torna indietro', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  const prima = await testServer.openReady(openTab, '<!doctype html><title>Prima</title><h1>prima</h1>');
  const p = prima;
  await p.goto(testServer.html(pagina('<button id="bottone" style="margin-top:300px;width:600px;height:300px" onclick="window.__clic++">Elimina</button>')));
  await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await rispostaAperta(app, p);
  const strato = await paginaDelloStrato(app, p);
  const b = await p.locator('#bottone').boundingBox();
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  // Il puntatore sopra «Elimina», nel vuoto dello strato: i pulsanti laterali come li manda il sistema.
  const cdp = await strato.context().newCDPSession(strato);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  for (const [button, buttons] of [['back', 8], ['forward', 16]]) {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button, buttons, clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button, buttons: 0, clickCount: 1 });
  }
  await p.waitForTimeout(500);
  expect(await p.evaluate(() => window.__clic), 'un tasto laterale è arrivato alla pagina come clic').toBe(0);
  expect(await statoDi(app, p, '.sn-popup'), 'la risposta resta aperta').not.toBeNull();
  // La navigazione la fa la finestra, col comando che il sistema manda per il tasto Indietro.
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    w.emit('app-command', { preventDefault() {} }, 'browser-backward');
  });
  await expect(p.locator('h1')).toHaveText('prima', { timeout: 10_000 });
  // Il sinistro nello stesso punto invece è della pagina.
  await p.goForward();
  await p.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1');
  await rispostaAperta(app, p);
  const strato2 = await paginaDelloStrato(app, p);
  await strato2.mouse.click(x, y);
  await expect.poll(() => p.evaluate(() => window.__clic)).toBe(1);
});

test('lo screenshot del feedback vede la risposta di Filo aperta sul sito, non il riquadro del feedback', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  await reteFinta(app);
  const p = await testServer.openReady(openTab, pagina());
  const risposta = await rispostaAperta(app, p);
  await nelMondoDiFilo(app, p, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, p);
  await expect(strato.locator('.sn-fb-modal')).toBeVisible();
  const box = await strato.locator('.sn-fb-modal').boundingBox();
  await strato.locator('.sn-fb-text').fill('la risposta copre il testo');
  await strato.locator('.sn-fb-clear').click();
  await expect(strato.locator('.sn-fb-clear')).toHaveAttribute('aria-pressed', 'true');
  await strato.locator('.sn-fb-send').click();
  await expect.poll(() => app.evaluate(() => globalThis.__rete.payload.length), { timeout: 20_000 }).toBe(1);
  const foto = await app.evaluate(() => globalThis.__rete.payload[0].images.find((i) => i.name === 'schermata annotata')?.dataUrl || null);
  expect(foto, 'la schermata deve partire').toMatch(/^data:image\//);
  salva(foto, '1509-4-feedback.png');
  const zona = await pixelNonDellaPagina(p, foto, dentro(risposta));
  expect(zona.n / zona.totale, 'nella zona della risposta la foto mostra la pagina vuota').toBeGreaterThan(0.5);
  // Il riquadro del feedback non finisce nella sua foto: dove stava, fuori dalla risposta, c'è la pagina.
  const fuori = { left: box.x + 4, top: box.y + 4, width: 30, height: 30 };
  const sopraRisposta = fuori.left < risposta.right && risposta.left < fuori.left + fuori.width
    && fuori.top < risposta.bottom && risposta.top < fuori.top + fuori.height;
  if (!sopraRisposta) expect((await pixelNonDellaPagina(p, foto, fuori)).n, 'il riquadro del feedback è nella sua foto').toBe(0);
});

test('lo Screenshot e la foto per l’Aiuto vedono la risposta di Filo aperta sul sito', async ({ app, openTab, testServer }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  const p = await testServer.openReady(openTab, pagina());
  const risposta = await rispostaAperta(app, p);
  const foto = (msg) => app.evaluate(async ({ BrowserWindow }, m) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const tab = tm.tabs.find((t) => t.id === tm.activeId);
    return tab.view.webContents.executeJavaScriptInIsolatedWorld(999, [{ code: `(async () => {
      if (${JSON.stringify(m)} === 'screenshot') {
        HTMLAnchorElement.prototype.click = function () { window.__foto = this.href; };
        window.__foto = null;
        await SN_ACTIONS.takeScreenshot();
        return window.__foto;
      }
      const r = await chrome.runtime.sendMessage({ type: SN_MSG.MSG.CAPTURE_VISIBLE_TAB, perModello: true });
      return r && r.ok ? r.dataUrl : null;
    })()` }], true);
  }, msg);
  for (const via of ['screenshot', 'aiuto']) {
    const url = await foto(via);
    expect(url, `foto da ${via}`).toMatch(/^data:image\//);
    salva(url, `1509-4-${via}.${url.startsWith('data:image/jpeg') ? 'jpg' : 'png'}`);
    const zona = await pixelNonDellaPagina(p, url, dentro(risposta));
    expect(zona.n / zona.totale, `${via}: nella zona della risposta c'è la pagina vuota`).toBeGreaterThan(0.5);
  }
  expect(await statoDi(app, p, '.sn-popup'), 'la risposta resta aperta').not.toBeNull();
});

// Le carte della pila della barra in px della finestra.
async function carteDellaBarra(app, avvisi) {
  const g = await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const v = tm.avvisi.vista;
    return { vista: v && v.getVisible() ? v.getBounds() : null };
  });
  if (!g.vista) return [];
  const rr = await avvisi.evaluate(() => [...document.querySelectorAll('.shell-notif.show')]
    .filter((c) => c.textContent.includes('Scaricato')).map((c) => {
      const b = c.getBoundingClientRect();
      return { x: b.left, y: b.top, r: b.right, b: b.bottom };
    }));
  return rr.map((c) => ({ x: g.vista.x + c.x, y: g.vista.y + c.y, r: g.vista.x + c.r, b: g.vista.y + c.b }));
}

// Gli avvisi dello strato sopra la scheda in px della finestra, col loro testo.
async function avvisiDelloStrato(app, p) {
  const s = await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
    const tab = tm.tabs.find((t) => t.id === tm.activeId);
    const st = tm.riquadri.strati.get(tab.view.webContents);
    return st ? { bounds: tm.riquadri.stato(tab.view.webContents).bounds, cornice: st.cornice.getBounds(), visibile: st.visibile } : null;
  });
  const lista = await nelloStrato(app, p, () => [...document.querySelectorAll('*')].flatMap((el) => (el.shadowRoot
    ? [...el.shadowRoot.querySelectorAll('.sn-toast')] : [])).concat([...document.querySelectorAll('.sn-toast')]).map((t) => {
    const b = t.getBoundingClientRect();
    return { testo: t.textContent, x: b.left, y: b.top, r: b.right, b: b.bottom };
  }));
  if (!s || !lista) return [];
  return lista.map((t) => ({ ...t, x: s.bounds.x + t.x, y: s.bounds.y + t.y, r: s.bounds.x + t.r, b: s.bounds.y + t.b, cornice: s.cornice, visibile: s.visibile }));
}

const interseca = (a, b) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;
const nellaCornice = (t) => t.visibile && t.x >= t.cornice.x - 1 && t.y >= t.cornice.y - 1
  && t.r <= t.cornice.x + t.cornice.width + 1 && t.b <= t.cornice.y + t.cornice.height + 1;

test('«Grazie! Feedback inviato» e il «Copiato» della Modifica stanno sopra la carta del download, non sotto', async ({ app, shell, openTab, testServer, avvisi }) => {
  test.setTimeout(90_000);
  await modelloFinto(app);
  await reteFinta(app);
  const p = await testServer.openReady(openTab, pagina('<textarea id="campo" style="width:400px;height:80px">Un testo con un erore.</textarea>'));
  await shell.evaluate(() => window.filoNotify('Scaricato: fattura-settembre.pdf', { durationSec: 0, actions: [{ label: 'Apri file', onClick: () => {} }] }));
  const vista = await avvisi();
  await expect(vista.locator('.shell-notif.show', { hasText: 'Scaricato' })).toHaveCount(1);
  await expect.poll(async () => (await carteDellaBarra(app, vista)).length).toBe(1);
  const [carta] = await carteDellaBarra(app, vista);

  await nelMondoDiFilo(app, p, () => globalThis.SN_FEEDBACK_UI.open());
  const strato = await paginaDelloStrato(app, p);
  await strato.locator('.sn-fb-text').fill('tutto bene');
  await strato.locator('.sn-fb-send').click();
  let grazie = null;
  await expect.poll(async () => {
    grazie = (await avvisiDelloStrato(app, p)).find((t) => /Grazie|in partenza/.test(t.testo)) || null;
    return !!grazie;
  }, { timeout: 20_000 }).toBe(true);
  await expect.poll(async () => {
    grazie = (await avvisiDelloStrato(app, p)).find((t) => /Grazie|in partenza/.test(t.testo)) || null;
    return grazie && !interseca(grazie, carta) && nellaCornice(grazie);
  }, { message: `l'avviso ${JSON.stringify(grazie)} sta sotto la carta ${JSON.stringify(carta)}` }).toBe(true);

  await p.evaluate(() => { const t = document.querySelector('#campo'); t.focus(); t.select(); });
  await p.locator('#campo').click({ button: 'right' });
  await expect(menuDi(p).locator('.sn-menu')).toBeVisible({ timeout: 10_000 });
  await menuDi(p).locator('.sn-menu .sn-menu-item', { hasText: 'Modifica' }).click();
  await expect.poll(() => statoDi(app, p, '.sn-editbox-instruction')).not.toBeNull();
  await strato.locator('.sn-editbox-instruction').fill('riscrivilo per bene');
  await strato.keyboard.press('Enter');
  await expect.poll(async () => (await statoDi(app, p, '.sn-editbox-proposed'))?.testo || '').toContain('riscritto');
  await strato.locator('.sn-editbox-copy').click();
  let copiato = null;
  await expect.poll(async () => {
    copiato = (await avvisiDelloStrato(app, p)).find((t) => /Copiato/i.test(t.testo)) || null;
    return copiato && !interseca(copiato, carta) && nellaCornice(copiato);
  }, { timeout: 10_000, message: 'il «Copiato» sta sotto la carta' }).toBe(true);
});
