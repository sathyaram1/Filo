// Protezione anti-fingerprinting (src/main/services/fingerprint.js +
// src/preload/fingerprint-guard.js, iniettato dal page-preload nel main world).
//
// I test asseriscono il COMPORTAMENTO: con la protezione attiva i segnali ad
// alta entropia (canvas) vengono perturbati di 1 LSB su ~una frazione dei
// pixel — invisibile a occhio ma cambia l'hash — mentre il canale alpha resta
// intatto e il rumore è deterministico per sito (stesso sito → stessa lettura,
// niente flicker). La controprova "Off" verifica che senza protezione i pixel
// tornano esatti (un test che, rimosso il fix, diventerebbe verde anche con la
// protezione accesa e quindi NON maschera regressioni).

import { test, expect, argomentiScala, chiudiApp } from './fixtures/electron.mjs';
import { guardiaAccesa } from './helpers/guardia.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { createServer } from 'node:http';
import { rmSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

// Disegna un rettangolo a tinta unita e rilegge i pixel via getImageData (la
// chiamata che gli script di fingerprinting usano per hashare il canvas).
const PROBE = `(() => {
  const W = 200, H = 60, R = 120, G = 60, B = 200;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgb(' + R + ',' + G + ',' + B + ')';
  ctx.fillRect(0, 0, W, H);
  const read = () => Array.from(ctx.getImageData(0, 0, W, H).data);
  const a = read();
  const b = read();
  let deviating = 0, alphaViolations = 0, maxDev = 0, identical = true;
  for (let i = 0; i < a.length; i += 4) {
    const dr = Math.abs(a[i] - R), dg = Math.abs(a[i+1] - G), db = Math.abs(a[i+2] - B);
    if (dr || dg || db) deviating++;
    maxDev = Math.max(maxDev, dr, dg, db);
    if (a[i+3] !== 255) alphaViolations++;
  }
  for (let i = 0; i < a.length; i++) { if (a[i] !== b[i]) { identical = false; break; } }
  return { total: (W*H), deviating, alphaViolations, maxDev, identical,
           guard: deviating > 0 };
})()`;

async function setFpMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
  return sec;
}

test('default: il canvas viene perturbato (1 LSB), alpha intatto, deterministico', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>FP_ON</title><p>ok</p>');
  // La guardia deve essere stata iniettata nel main world.
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const r = await page.evaluate(PROBE);
  // Rumore applicato: qualche pixel deviato, ma NON tutti (perturbazione mirata).
  expect(r.deviating).toBeGreaterThan(0);
  expect(r.deviating).toBeLessThan(r.total);
  // Impercettibile: solo 1 LSB di scarto.
  expect(r.maxDev).toBeLessThanOrEqual(1);
  // L'alpha non viene mai toccato (altrimenti si vedrebbe).
  expect(r.alphaViolations).toBe(0);
  // Deterministico per sito: due letture identiche (nessun flicker).
  expect(r.identical).toBe(true);
});

test('off: i pixel del canvas tornano esatti (controprova)', async ({ openTab, testServer }) => {
  await setFpMode(openTab, 'off');
  const page = await testServer.openReady(openTab, '<title>FP_OFF</title><p>ok</p>');
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  const r = await page.evaluate(PROBE);
  // Nessun rumore: ogni pixel è esattamente il colore di riempimento.
  expect(r.deviating).toBe(0);
  expect(r.maxDev).toBe(0);
  expect(r.alphaViolations).toBe(0);
  expect(r.guard).toBe(false);
});

test('toDataURL: stabile su letture ripetute, non lancia eccezioni', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>FP_DATA</title><p>ok</p>');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const r = await page.evaluate(`(() => {
    const c = document.createElement('canvas');
    c.width = 80; c.height = 40;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1e90ff'; ctx.fillRect(0, 0, 80, 40);
    ctx.fillStyle = '#000'; ctx.font = '16px sans-serif'; ctx.fillText('filo', 4, 24);
    const u1 = c.toDataURL();
    const u2 = c.toDataURL();
    // Dopo toDataURL il canvas a schermo deve essere ripristinato: rileggendo
    // un pixel "di testo" non deve restare alterato in modo visibile.
    return { stable: u1 === u2, looksPng: u1.startsWith('data:image/png'), len: u1.length };
  })()`);
  expect(r.looksPng).toBe(true);
  expect(r.stable).toBe(true);
  expect(r.len).toBeGreaterThan(100);
});

test('seed per-origine: deterministico, coerente fra sottodomini, scorrelato fra siti', async ({ app }) => {
  const r = await app.evaluate(() => {
    const F = globalThis.__filoFingerprint;
    return {
      googleLogin: F.seedForHref('https://accounts.google.com/'),
      googleSearch: F.seedForHref('https://www.google.com/'),
      bbcNews: F.seedForHref('https://news.bbc.co.uk/'),
      bbcWww: F.seedForHref('https://www.bbc.co.uk/'),
      bbcAltro: F.seedForHref('https://bbc.com/'),
      plain: F.seedForHref('https://example.com/'),
      githubAlice: F.configForHref('https://alice.github.io/').seed,
      githubBob: F.configForHref('https://bob.github.io/').seed,
      levelHttps: F.configForHref('https://x.example.com/').level,
      levelInternal: F.configForHref('filo://newtab/').level,
      levelFile: F.configForHref('file:///tmp/x.html').level,
      seedA1: F.configForHref('https://www.example.com/a').seed,
      seedA2: F.configForHref('https://shop.example.com/b').seed,
      seedB: F.configForHref('https://other-site.org/').seed,
    };
  });
  // Il sito è quello dei cookie: sottodomini insieme, suffisso nazionale a due livelli, due pagine su github.io separate.
  expect(r.googleLogin).toBe(r.googleSearch);
  expect(r.bbcNews).toBe(r.bbcWww);
  expect(r.bbcNews).not.toBe(r.bbcAltro);
  expect(r.plain).toBe(r.seedA1);
  expect(r.githubAlice).not.toBe(r.githubBob);
  // Solo http/https sono protette; pagine interne e file:// no.
  expect(r.levelHttps).toBe(1);
  expect(r.levelInternal).toBe(0);
  expect(r.levelFile).toBe(0);
  // Stesso eTLD+1 (sottodomini diversi) → stesso seed; sito diverso → diverso.
  expect(r.seedA1).toBe(r.seedA2);
  expect(r.seedA1).not.toBe(r.seedB);
  expect(r.seedA1).toBeGreaterThan(0);
});

// #796 — Lo stesso script di tracciamento su due siti diversi legge due impronte diverse anche sotto un suffisso
// nazionale a due livelli o su due IP; le pagine dello stesso sito ne leggono una sola. Il sito è quello dei cookie, e
// in Privacy il vaso persistente di un sito fidato è del sito anche quando la voce è un suffisso o un sottodominio.
// I nomi arrivano al server locale con host-resolver-rules: la rete vera non serve.

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const NOMI = ['shop.com.tw', 'www.shop.com.tw', 'altro.com.tw', 'negozio.co.id', 'toko.co.id', 'tienda.com.co', 'otra.com.co', '192.168.1.10', '10.0.1.10'];
// Nomi inventati sotto co.uk: bbc.co.uk e argos.co.uk da Electron 44 stanno nella lista HSTS e si aprono solo in https.
const NOMI_FIDATI = ['www.giornale.co.uk', 'www.negozio.co.uk', 'webmail.libero.it', 'www.libero.it'];

const testSiti = test.extend({
  app: async ({}, use) => {
    const userData = cartellaTemporanea('filo-fp-siti-');
    const app = await electron.launch({
      args: [...argomentiScala, `--host-resolver-rules=${[...NOMI, ...NOMI_FIDATI].map((n) => `MAP ${n} 127.0.0.1`).join(', ')}`, '.'],
      cwd: APP_ROOT,
      env: { ...process.env, FILO_USER_DATA: userData, FILO_DOWNLOAD_DIR: join(userData, 'downloads'), NODE_ENV: 'test' },
    });
    await use(app);
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  },
});

// Quello che fa uno script di fingerprinting: disegna una scena fissa e ne legge i pixel.
const IMPRONTA = () => {
  const c = document.createElement('canvas');
  c.width = 80; c.height = 40;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#1e90ff'; ctx.fillRect(0, 0, 80, 40);
  ctx.fillStyle = '#000'; ctx.font = '16px sans-serif'; ctx.fillText('filo', 4, 24);
  const url = c.toDataURL();
  if (!url.startsWith('data:image/png')) return url;
  // Su http non c'è crypto.subtle: basta un FNV-1a a 32 bit, preso due volte con semi diversi.
  const fnv = (s, h) => { for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; };
  return [fnv(url, 2166136261), fnv(url, 33554467)].map((h) => h.toString(16).padStart(8, '0')).join('');
};

testSiti('due siti diversi leggono impronte diverse, due pagine dello stesso sito la stessa', async ({ openTab, testServer }) => {
  testSiti.setTimeout(90_000);
  const porta = new URL(testServer.origin).port;
  const impronte = {};
  for (const nome of NOMI) {
    const id = new URL(testServer.html(`<title>FP ${nome}</title><p>${nome}</p>`)).pathname;
    const page = await openTab(`http://${nome}:${porta}${id}`);
    await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
    impronte[nome] = await page.evaluate(IMPRONTA);
    expect(impronte[nome]).toMatch(/^[0-9a-f]{16}$/);
  }
  expect(impronte['www.shop.com.tw']).toBe(impronte['shop.com.tw']);
  expect(impronte['altro.com.tw']).not.toBe(impronte['shop.com.tw']);
  expect(impronte['toko.co.id']).not.toBe(impronte['negozio.co.id']);
  expect(impronte['otra.com.co']).not.toBe(impronte['tienda.com.co']);
  expect(impronte['10.0.1.10']).not.toBe(impronte['192.168.1.10']);
});

// ─── Siti fidati in Privacy: il vaso persistente è del sito ───────────────────
testSiti.describe('siti fidati in Privacy', () => {

  const CONNESSO = 'C=sess=abc';
  let server;
  let port;

  testSiti.beforeAll(async () => {
    server = createServer((req, res) => {
      const u = new URL(req.url, 'http://x');
      const head = { 'Content-Type': 'text/html; charset=utf-8' };
      if (u.pathname === '/accedi') head['Set-Cookie'] = 'sess=abc; Max-Age=86400; Path=/';
      res.writeHead(200, head);
      res.end(`<!doctype html><meta charset="utf-8"><script>document.title = 'C=' + ${JSON.stringify(req.headers.cookie || '-')};</script>`);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    port = server.address().port;
  });

  testSiti.afterAll(async () => {
    try { server.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => server.close(r));
  });


  async function privacy(app, shell, trustedSites) {
    await shell.evaluate((t) => window.filoShell.message({
      type: 'update_settings', settings: { security: { cookies: { mode: 'privacy', trustedSites: t } } },
    }), trustedSites);
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()
      .some((w) => w._filoTabs && w._filoTabs.cookieMode === 'privacy')), { timeout: 5000 }).toBe(true);
  }

  async function apri(app, shell, nome, percorso) {
    const url = `http://${nome}:${port}${percorso}`;
    const { id } = await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    let s = null;
    await expect.poll(async () => {
      s = await app.evaluate(({ BrowserWindow }, tabId) => {
        for (const w of BrowserWindow.getAllWindows()) {
          const t = w._filoTabs && w._filoTabs.tabs.find((x) => x.id === tabId);
          if (t) return { url: t.view.webContents.getURL(), titolo: t.view.webContents.getTitle(), carica: t.view.webContents.isLoading(), partizione: t.partition || null };
        }
        return null;
      }, id);
      return !!s && s.url === url && !s.carica && s.titolo.startsWith('C=');
    }, { timeout: 10_000 }).toBe(true);
    await shell.evaluate((t) => window.filoShell.tabs.close(t), id);
    return s;
  }

  testSiti('una voce fidata salvata come suffisso tiene connessi i siti sotto di lei, ognuno nel suo vaso', async ({ app, shell }) => {
    testSiti.setTimeout(90_000);
    await privacy(app, shell, ['co.uk']);
    const giornale = await apri(app, shell, 'www.giornale.co.uk', '/accedi');
    const negozio = await apri(app, shell, 'www.negozio.co.uk', '/');
    expect(giornale.partizione).toMatch(/^persist:/);
    expect(negozio.partizione).toMatch(/^persist:/);
    expect(negozio.partizione, 'due siti, due vasi: il negozio non vede il cookie del giornale').not.toBe(giornale.partizione);
    expect(negozio.titolo).toBe('C=-');
    // Un giro sull'elenco dei fidati spazza i vasi orfani: quello di un sito coperto dalla voce resta.
    await privacy(app, shell, ['co.uk', 'esempio.it']);
    await new Promise((r) => setTimeout(r, 1500));
    expect((await apri(app, shell, 'www.giornale.co.uk', '/torno')).titolo).toBe(CONNESSO);
  });

  testSiti('un sito fidato scritto col suo sottodominio resta connesso su tutto il sito', async ({ app, shell }) => {
    testSiti.setTimeout(90_000);
    await privacy(app, shell, ['webmail.libero.it']);
    const a = await apri(app, shell, 'webmail.libero.it', '/accedi');
    expect(a.partizione).toMatch(/^persist:/);
    await privacy(app, shell, ['webmail.libero.it', 'esempio.it']);
    await new Promise((r) => setTimeout(r, 1500));
    expect((await apri(app, shell, 'webmail.libero.it', '/torno')).titolo).toBe(CONNESSO);
    expect((await apri(app, shell, 'www.libero.it', '/')).partizione).toBe(a.partizione);
  });
});

// ---- Porte laterali: canvas WebGL esportato, OffscreenCanvas, canvas senza contesto (#799) ----
// Stessa pagina letta prima con la protezione (Automatico) e poi senza (Off). Le immagini esportate
// si decodificano nella pagina Off, dove nessuna guardia aggiunge rumore alla decodifica.

async function protettaPoiOff(openTab, testServer, probe, arg) {
  const page = await testServer.openReady(openTab, '<title>FP_ON</title><p>ok</p>');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(probe, arg);
  await setFpMode(openTab, 'off');
  await page.goto(testServer.html('<title>FP_OFF</title><p>ok</p>'));
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1', null, { timeout: 8_000 });
  expect(await page.evaluate(guardiaAccesa)).toBe(false);
  const off = await page.evaluate(probe, arg);
  return { page, on, off };
}

async function decodifica(page, urls) {
  return page.evaluate(async (list) => {
    const out = [];
    for (const u of list) {
      const img = new Image();
      img.src = u;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0);
      out.push(Array.from(x.getImageData(0, 0, c.width, c.height).data));
    }
    return out;
  }, urls);
}

function scarto(a, b) {
  let maxRGB = 0, alpha = 0, diversi = 0;
  for (let i = 0; i < a.length; i += 4) {
    const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
    if (d) diversi++;
    maxRGB = Math.max(maxRGB, d);
    if (a[i + 3] !== b[i + 3]) alpha++;
  }
  return { lunghezze: a.length === b.length, maxRGB, alpha, diversi, pixel: a.length / 4 };
}

function attesoRumore(on, off) {
  const s = scarto(on, off);
  expect(s.lunghezze).toBe(true);
  expect(s.diversi).toBeGreaterThan(0);
  expect(s.diversi).toBeLessThan(s.pixel);
  expect(s.maxRGB).toBeLessThanOrEqual(1);
  expect(s.alpha).toBe(0);
}

// readPixels parte dalla riga in basso, l'immagine esportata da quella in alto.
function capovolgi(px, W, H) {
  const out = new Array(px.length);
  for (let r = 0; r < H; r++) {
    for (let k = 0; k < W * 4; k++) out[r * W * 4 + k] = px[(H - 1 - r) * W * 4 + k];
  }
  return out;
}

// Una scena 3D opaca con colori diversi per pixel, esportata come fa un fingerprint della scheda
// grafica: tutto nello stesso compito, prima che il buffer venga presentato.
async function scenaGL({ W, H }) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const gl = c.getContext('webgl', { antialias: false });
  if (!gl) return { webgl: false };
  const sh = (tipo, src) => { const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, 'precision mediump float; void main(){ vec2 q = gl_FragCoord.xy; gl_FragColor = vec4(fract(q.x / 17.0), fract(q.y / 13.0), fract((q.x + 2.0 * q.y) / 23.0), 1.0); }'));
  gl.linkProgram(pr);
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 0.6, -1, 0.6, 1, -1, 1, 0.6]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.clearColor(0.2, 0.4, 0.6, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLES, 0, 6);
  const read = () => { const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); return Array.from(px); };
  const u1 = c.toDataURL();
  const u2 = c.toDataURL();
  const r1 = read();
  const r2 = read();
  const blob = await new Promise((res) => c.toBlob(res));
  const fr = new FileReader();
  const ub = await new Promise((res) => { fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  return { webgl: true, u1, u2, r1, r2, ub, ctxDopo: !!c.getContext('webgl') };
}

test('WebGL: toDataURL, toBlob e readPixels escono col rumore, uguali fra loro e stabili', async ({ openTab, testServer }) => {
  const W = 96, H = 48;
  const { page, on, off } = await protettaPoiOff(openTab, testServer, scenaGL, { W, H });
  expect(off.webgl).toBe(true);
  expect(on.webgl).toBe(true);
  expect(on.u1).not.toBe(off.u1);
  expect(on.u1).toBe(on.u2);
  expect(on.ctxDopo).toBe(true);
  const [imgOn, imgOff, blobOn, blobOff] = await decodifica(page, [on.u1, off.u1, on.ub, off.ub]);
  // La decodifica è esatta: senza protezione immagine e readPixels coincidono.
  expect(scarto(capovolgi(off.r1, W, H), imgOff).diversi).toBe(0);
  attesoRumore(imgOn, imgOff);
  attesoRumore(blobOn, blobOff);
  expect(scarto(blobOn, imgOn).diversi).toBe(0);
  attesoRumore(on.r1, off.r1);
  expect(on.r1).toEqual(on.r2);
  // Lo stesso pixel ha lo stesso rumore da readPixels e dall'immagine esportata.
  expect(scarto(capovolgi(on.r1, W, H), imgOn).diversi).toBe(0);
});

async function scenaOffscreen({ W, H }) {
  const oc = new OffscreenCanvas(W, H);
  const x = oc.getContext('2d');
  for (let i = 0; i < 6; i++) {
    x.fillStyle = `rgb(${40 * i},${200 - 30 * i},${90 + 20 * i})`;
    x.fillRect(Math.floor(i * W / 6), 0, Math.ceil(W / 6), H);
  }
  const g1 = Array.from(x.getImageData(0, 0, W, H).data);
  const g2 = Array.from(x.getImageData(0, 0, W, H).data);
  const ritaglio = Array.from(x.getImageData(10, 5, 20, 10).data);
  const blob = await oc.convertToBlob();
  const fr = new FileReader();
  const ub = await new Promise((res) => { fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  return { g1, g2, ritaglio, ub };
}

test('OffscreenCanvas: getImageData e convertToBlob escono col rumore, stabili', async ({ openTab, testServer }) => {
  const W = 90, H = 30;
  const { page, on, off } = await protettaPoiOff(openTab, testServer, scenaOffscreen, { W, H });
  attesoRumore(on.g1, off.g1);
  expect(on.g1).toEqual(on.g2);
  const regione = [];
  for (let y = 5; y < 15; y++) regione.push(...on.g1.slice((y * W + 10) * 4, (y * W + 30) * 4));
  expect(on.ritaglio).toEqual(regione);
  const [blobOn, blobOff] = await decodifica(page, [on.ub, off.ub]);
  expect(scarto(blobOff, off.g1).diversi).toBe(0);
  attesoRumore(blobOn, blobOff);
  expect(scarto(blobOn, on.g1).diversi).toBe(0);
});

async function senzaContesto({ W, H }) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const vuoto = c.toDataURL();
  const blob = await new Promise((res) => c.toBlob(res));
  const fr = new FileReader();
  const vuotoBlob = await new Promise((res) => { fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
  const gl = c.getContext('webgl');
  let disegnato = false;
  if (gl) {
    gl.clearColor(0.5, 0.25, 0.75, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const px = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    disegnato = px[3] === 255;
  }
  return { vuoto, vuotoBlob, webgl: !!gl, disegnato };
}

test('canvas esportato prima di avere un contesto: esce com\'è e può ancora diventare WebGL', async ({ openTab, testServer }) => {
  const { on, off } = await protettaPoiOff(openTab, testServer, senzaContesto, { W: 40, H: 20 });
  expect(off.webgl).toBe(true);
  expect(on.webgl).toBe(true);
  expect(on.disegnato).toBe(true);
  expect(on.vuoto).toBe(off.vuoto);
  expect(on.vuotoBlob).toBe(off.vuotoBlob);
});

// Uno script può cercare la guardia ispezionando le funzioni sostituite: con la protezione accesa
// devono rispondere come le native di Off, a ogni domanda (#799).
async function profiloFunzioni() {
  const fnTs = Function.prototype.toString;
  const voci = {
    getContext: HTMLCanvasElement.prototype.getContext,
    toDataURL: HTMLCanvasElement.prototype.toDataURL,
    toBlob: HTMLCanvasElement.prototype.toBlob,
    getImageData: CanvasRenderingContext2D.prototype.getImageData,
    offGetContext: OffscreenCanvas.prototype.getContext,
    offGetImageData: OffscreenCanvasRenderingContext2D.prototype.getImageData,
    convertToBlob: OffscreenCanvas.prototype.convertToBlob,
    readPixels: WebGLRenderingContext.prototype.readPixels,
    readPixels2: WebGL2RenderingContext.prototype.readPixels,
    startRendering: OfflineAudioContext.prototype.startRendering,
    renderedBuffer: Object.getOwnPropertyDescriptor(OfflineAudioCompletionEvent.prototype, 'renderedBuffer').get,
    fnToString: Function.prototype.toString,
    // #1826: le strade nuove (fotogramma video, bitmap, flusso del canvas, finestra vuota).
    videoFrame: VideoFrame,
    createImageBitmap: window.createImageBitmap,
    captureStream: HTMLCanvasElement.prototype.captureStream,
    open: window.open,
  };
  const desc = (o, k) => { const d = Object.getOwnPropertyDescriptor(o, k); return d && Object.keys(d).map((x) => x + ':' + (typeof d[x] === 'function' ? 'fn' : d[x] === VideoFrame.prototype ? 'proto' : String(d[x]))).join(','); };
  const extra = {
    finestra: ['VideoFrame', 'createImageBitmap', 'open'].map((k) => desc(window, k)),
    prototipo: desc(VideoFrame, 'prototype'),
    costruttore: VideoFrame.prototype.constructor === VideoFrame,
    costruttoreDescr: desc(VideoFrame.prototype, 'constructor'),
    chiaviFinestra: Object.getOwnPropertyNames(window).filter((k) => ['VideoFrame', 'createImageBitmap', 'open'].includes(k)).join(','),
  };
  const out = {};
  for (const [k, f] of Object.entries(voci)) {
    let nuovo;
    try { new f(); nuovo = 'ok'; } catch (e) { nuovo = e.constructor.name; }
    out[k] = {
      testo: fnTs.call(f), testoDiretto: String(f), nome: f.name, lunghezza: f.length,
      proprie: Object.getOwnPropertyNames(f).sort().join(','), prototype: 'prototype' in f, nuovo,
    };
  }
  out.fnTsSuSeStesso = fnTs.call(fnTs);
  const rb = Object.getOwnPropertyDescriptor(OfflineAudioCompletionEvent.prototype, 'renderedBuffer');
  out.renderedBufferDescrittore = {
    enumerable: rb.enumerable, configurable: rb.configurable, set: typeof rb.set,
    ordine: Object.getOwnPropertyNames(OfflineAudioCompletionEvent.prototype).join(','),
  };
  try { rb.get.call({}); out.renderedBufferSuAltro = 'ok'; } catch (e) { out.renderedBufferSuAltro = e.constructor.name; }
  out.extra = extra;
  return out;
}

test('le funzioni sostituite dalla guardia sono indistinguibili dalle native', async ({ openTab, testServer }) => {
  const { on, off } = await protettaPoiOff(openTab, testServer, profiloFunzioni);
  expect(on).toEqual(off);
});

// ---- Audio: l'impronta di OfflineAudioContext come la calcola fingerprintjs2 (#797) ----
// Lo script sta inline nel <head>: prova anche che la guardia arriva prima degli script della pagina.
// Chromium consegna lo stesso buffer al gestore dell'evento complete, che gira prima di ogni .then.
const PAGINA_AUDIO = `<!doctype html><html><head><title>FP_AUDIO</title><script>
(function () {
  function scena() {
    var ctx = new OfflineAudioContext(1, 44100, 44100);
    var osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(10000, ctx.currentTime);
    var comp = ctx.createDynamicsCompressor();
    [['threshold', -50], ['knee', 40], ['ratio', 12], ['attack', 0], ['release', 0.25]].forEach(function (p) {
      comp[p[0]].setValueAtTime(p[1], ctx.currentTime);
    });
    osc.connect(comp); comp.connect(ctx.destination); osc.start(0);
    return ctx;
  }
  function somma(buf) { var d = buf.getChannelData(0), s = 0; for (var i = 4500; i < 5000; i++) s += Math.abs(d[i]); return s; }
  var out = {}, mancano = 4;
  function fatto(k, v) { out[k] = v; if (--mancano === 0) window.__fpAudio = out; }
  var a = scena(); a.startRendering(); a.oncomplete = function (e) { fatto('evento', somma(e.renderedBuffer)); };
  var b = scena(); b.addEventListener('complete', function (e) { fatto('ascolto', somma(e.renderedBuffer)); }); b.startRendering();
  var c = scena(); c.startRendering().then(function (buf) { fatto('promessa', somma(buf)); });
  var d = scena(), dd = {};
  d.oncomplete = function (e) { dd.evento = somma(e.renderedBuffer); dd.buffer = e.renderedBuffer; };
  d.startRendering().then(function (buf) {
    fatto('entrambi', { evento: dd.evento, promessa: somma(buf), riletto: somma(dd.buffer), stessoBuffer: dd.buffer === buf });
  });
  // Un evento costruito dalla pagina col suo buffer: i campioni restano quelli che ha scritto lei.
  var mio = new AudioBuffer({ length: 6000, sampleRate: 44100 }), m = mio.getChannelData(0);
  for (var i = 0; i < m.length; i++) m[i] = Math.sin(i / 7) * 0.5;
  out.sintetico = somma(new OfflineAudioCompletionEvent('complete', { renderedBuffer: mio }).renderedBuffer);
})();
</script></head><body><p>audio</p></body></html>`;

async function impronteAudio(page) {
  await page.waitForFunction(() => !!window.__fpAudio, null, { timeout: 15_000 });
  return page.evaluate(() => ({ ...window.__fpAudio, guardia: !!window.__filoFpGuard }));
}

test('audio: l\'impronta letta nel gestore complete esce col rumore, uguale a quella della promessa, una volta sola', async ({ openTab, testServer }) => {
  const page = await openTab(testServer.html(PAGINA_AUDIO));
  const on = await impronteAudio(page);
  await page.reload();
  const on2 = await impronteAudio(page);
  await setFpMode(openTab, 'off');
  await page.reload();
  const off = await impronteAudio(page);
  expect(on.guardia).toBe(true);
  expect(off.guardia).toBe(false);
  // Senza protezione le quattro strade leggono lo stesso numero: è l'impronta vera della macchina.
  expect([off.ascolto, off.promessa, off.entrambi.evento, off.entrambi.promessa]).toEqual(Array(4).fill(off.evento));
  expect(off.entrambi.stessoBuffer).toBe(true);
  expect(on.evento).not.toBe(off.evento);
  expect(Math.abs(on.evento - off.evento)).toBeLessThan(1e-4);
  expect(on2.evento).toBe(on.evento);
  expect(on.ascolto).toBe(on.evento);
  expect(on.promessa).toBe(on.evento);
  expect(on.entrambi).toEqual({ evento: on.evento, promessa: on.evento, riletto: on.evento, stessoBuffer: true });
  expect(on.sintetico).toBe(off.sintetico);
  expect(on2).toEqual(on);
});

// La pagina riscrive per un istante ciò che la guardia legge dopo il nativo (dimensioni, canali, then, un valueOf che
// cambia risposta): le letture restano col rumore, uguali a quelle senza trucco.
async function trucchi() {
  const fnv = (s) => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); };
  const hashPx = (a) => fnv(Array.prototype.join.call(a, ','));
  const disegna = () => {
    const c = document.createElement('canvas'); c.width = 80; c.height = 40;
    const x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24);
    return [c, x];
  };
  const perUnIstante = (P, nome, desc, fn) => { const d = Object.getOwnPropertyDescriptor(P, nome); Object.defineProperty(P, nome, { ...desc, configurable: true }); try { return fn(); } finally { Object.defineProperty(P, nome, d); } };
  const out = {};
  { const [c, x] = disegna(); out.toDataURL = fnv(c.toDataURL()); out.px = hashPx(x.getImageData(0, 0, 80, 40).data); }
  { const [c] = disegna(); Object.defineProperty(c, 'width', { value: 0 }); out.toDataURLLarghezza = fnv(c.toDataURL()); }
  { const [c] = disegna(); out.toDataURLAltezzaProto = perUnIstante(HTMLCanvasElement.prototype, 'height', { get() { return 1e9; } }, () => fnv(c.toDataURL())); }
  { const [, x] = disegna(); out.pxLarghezza = hashPx(perUnIstante(ImageData.prototype, 'width', { get() { return 0; } }, () => x.getImageData(0, 0, 80, 40)).data); }
  { const [, x] = disegna(); let n = 0; const sw = { valueOf() { return n++ ? 1e6 : 80; } }; out.pxValueOf = hashPx(x.getImageData(0, 0, sw, 40).data); }
  const gc = document.createElement('canvas'); gc.width = 32; gc.height = 16;
  const gl = gc.getContext('webgl', { preserveDrawingBuffer: true });
  if (gl) {
    gl.clearColor(0.2, 0.4, 0.6, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const leggi = (w) => { const px = new Uint8Array(32 * 16 * 4); gl.readPixels(0, 0, w, 16, gl.RGBA, gl.UNSIGNED_BYTE, px); return hashPx(px); };
    out.gl = leggi(32);
    let n = 0; out.glValueOf = leggi({ valueOf() { return n++ ? 0 : 32; } });
  }
  const suono = async (trucco) => {
    const ctx = new OfflineAudioContext(1, 4410, 44100);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 1000; o.connect(ctx.destination); o.start(0);
    let buf;
    if (trucco === 'canali') {
      const P = AudioBuffer.prototype, d = Object.getOwnPropertyDescriptor(P, 'numberOfChannels');
      Object.defineProperty(P, 'numberOfChannels', { get() { return 0; }, configurable: true });
      try { buf = await ctx.startRendering(); } finally { Object.defineProperty(P, 'numberOfChannels', d); }
    }
    else if (trucco === 'then') {
      const oThen = Promise.prototype.then;
      Promise.prototype.then = function () { Promise.prototype.then = oThen; return this; };
      const p = ctx.startRendering();
      Promise.prototype.then = oThen;
      buf = await p;
    } else buf = await ctx.startRendering();
    return hashPx(new Uint8Array(buf.getChannelData(0).buffer));
  };
  out.audio = await suono(null);
  out.audioCanali = await suono('canali');
  out.audioThen = await suono('then');
  return out;
}

test('riscrivere per un istante dimensioni, canali, then o argomenti non toglie il rumore', async ({ openTab, testServer }) => {
  const url = testServer.html('<title>FP_TRUCCHI</title><p>ok</p>');
  let page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(trucchi);
  await setFpMode(openTab, 'off');
  page = await openTab(url + '?off');
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 8_000 });
  const off = await page.evaluate(trucchi);
  expect(on.toDataURL).not.toBe(off.toDataURL);
  expect(on.audio).not.toBe(off.audio);
  for (const [k, base] of [['toDataURLLarghezza', 'toDataURL'], ['toDataURLAltezzaProto', 'toDataURL'],
    ['pxLarghezza', 'px'], ['pxValueOf', 'px'], ['glValueOf', 'gl'], ['audioCanali', 'audio'], ['audioThen', 'audio']]) {
    if (on[base] === undefined) continue;
    expect.soft(off[k], `${k}: con Off uguale alla lettura senza trucco`).toBe(off[base]);
    expect.soft(on[k], `${k}: col rumore`).toBe(on[base]);
  }
});

// ---- #798.2: un errore che attraversa una funzione sostituita ha la pila che avrebbe con Off ----
// Ogni funzione e getter dei prototipi che la protezione tocca, chiamati su un oggetto qualunque, nella pagina e in un
// suo riquadro vuoto: stessa riga di codice, quindi con Off e con la protezione la pila deve essere identica.
function pileDegliErrori() {
  const out = {};
  const prova = (k, f) => { try { f(); out[k] = 'nessun errore'; } catch (e) { out[k] = `${e && e.name}|${e && e.message}|${e && e.stack}`; } };
  const giro = (W, pre) => {
    prova(pre + 'inserimento', () => W.document.body.appendChild(null));
    prova(pre + 'toDataURL', () => W.HTMLCanvasElement.prototype.toDataURL.call({}));
    prova(pre + 'finestra del riquadro', () => Object.getOwnPropertyDescriptor(W.HTMLIFrameElement.prototype, 'contentWindow').get.call({}));
    for (const n of ['HTMLCanvasElement', 'OffscreenCanvas', 'CanvasRenderingContext2D', 'OffscreenCanvasRenderingContext2D',
      'WebGLRenderingContext', 'WebGL2RenderingContext', 'OfflineAudioContext', 'OfflineAudioCompletionEvent',
      'HTMLIFrameElement', 'HTMLFrameElement', 'HTMLObjectElement', 'HTMLEmbedElement', 'Node', 'Element', 'Document',
      'DocumentFragment', 'CharacterData', 'DocumentType', 'ShadowRoot', 'Range']) {
      const P = W[n] && W[n].prototype;
      if (!P) continue;
      for (const k of Object.getOwnPropertyNames(P)) {
        const d = Object.getOwnPropertyDescriptor(P, k);
        if (k !== 'constructor' && typeof d.value === 'function') prova(`${pre}${n}.${k}()`, () => d.value.call({}, 1, 2));
        if (d.get) prova(`${pre}${n}.get ${k}`, () => d.get.call({}));
        if (d.set) prova(`${pre}${n}.set ${k}`, () => d.set.call({}, 1));
      }
    }
    for (const k of ['length', 'frames']) prova(`${pre}window.get ${k}`, () => Object.getOwnPropertyDescriptor(W, k).get.call({}));
    prova(pre + 'Function.prototype.toString', () => W.Function.prototype.toString.call(1));
    prova(pre + 'VideoFrame senza new', () => W.VideoFrame());
    prova(pre + 'VideoFrame da un oggetto', () => new W.VideoFrame({}));
    // Destinatari veri, argomenti sbagliati: V8 scrive la prima riga della pila senza «Failed to execute» (#1883).
    const c = W.document.createElement('canvas'), x = c.getContext('2d');
    const g2 = W.document.createElement('canvas').getContext('webgl2');
    prova(pre + 'getImageData senza argomenti', () => x.getImageData());
    prova(pre + 'toBlob senza richiamata', () => c.toBlob());
    prova(pre + 'toDataURL con un simbolo', () => c.toDataURL(Symbol('x')));
    prova(pre + 'readPixels con due argomenti', () => g2.readPixels(0, 0));
    prova(pre + 'getBufferSubData senza argomenti', () => g2.getBufferSubData());
  };
  const rifiuti = async (W, pre) => {
    const attendi = async (k, f) => { try { await f(); out[k] = 'nessun errore'; } catch (e) { out[k] = `${e && e.name}|${e && e.message}|${e && e.stack}`; } };
    await attendi(pre + 'convertToBlob a zero', () => new W.OffscreenCanvas(0, 0).convertToBlob());
    await attendi(pre + 'createImageBitmap di un oggetto', () => W.createImageBitmap({}));
    const a = new W.OfflineAudioContext(1, 128, 44100);
    a.startRendering();
    await attendi(pre + 'startRendering due volte', () => a.startRendering());
  };
  giro(window, '');
  const f = document.createElement('iframe');
  document.body.appendChild(f);
  giro(f.contentWindow, 'riquadro: ');
  return rifiuti(window, '').then(() => rifiuti(f.contentWindow, 'riquadro: ')).then(() => out);
}

test('con la protezione accesa gli errori delle funzioni sostituite hanno la stessa pila che con Off', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html('<!doctype html><title>FP_PILA</title><body><p>ok</p></body>');
  const page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
  const leggi = () => page.evaluate(pileDegliErrori);
  const auto = await leggi();
  await setFpMode(openTab, 'privacy');
  await page.goto(url + '?privacy');
  await page.waitForFunction(guardiaAccesa, null, { timeout: 8_000 });
  const massima = await leggi();
  await setFpMode(openTab, 'off');
  await page.goto(url + '?off');
  await page.waitForFunction(() => document.readyState === 'complete', null, { timeout: 8_000 });
  expect(await page.evaluate(guardiaAccesa)).toBe(false);
  const off = await leggi();

  for (const k of ['inserimento', 'toDataURL', 'finestra del riquadro', 'riquadro: toDataURL']) {
    expect(off[k], k).toMatch(/^TypeError\|/);
    // Il nome dato da Filo alla sua sorgente (una parola a caso) non compare mai in una riga della pila.
    expect(auto[k], k).not.toMatch(/\(v[0-9a-z]{10}:\d+:\d+\)/);
  }
  expect(Object.keys(off).length).toBeGreaterThan(500);
  for (const k of Object.keys(off)) {
    expect.soft(auto[k], `Automatico, ${k}`).toBe(off[k]);
    expect.soft(massima[k], `Privacy massima, ${k}`).toBe(off[k]);
  }
});

// ---- #798.5: le funzioni d'esportazione prese da un riquadro poi passato altrove escono col rumore ----
async function presePrimaDelViaggio(altro) {
  const fnv = (s) => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); };
  const c = document.createElement('canvas'); c.width = 80; c.height = 40;
  const x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24);
  const carico = (f) => new Promise((r) => { f.addEventListener('load', r, { once: true }); setTimeout(r, 5000); });
  const blob = (tb) => new Promise((res) => tb.call(c, (b) => { const fr = new FileReader(); fr.onload = () => res(fnv(fr.result)); fr.readAsDataURL(b); }));
  const viaggio = async (dove, conBlob, prima) => {
    const f = document.createElement('iframe');
    if (prima) f.src = prima;
    document.body.appendChild(f);
    if (prima) await carico(f);
    const P = f.contentWindow.HTMLCanvasElement.prototype, td = P.toDataURL, tb = P.toBlob;
    f.src = dove;
    await carico(f);
    try { return conBlob ? await blob(tb) : fnv(td.call(c)); } catch (e) { return 'errore ' + e.message; }
  };
  const data = 'data:text/html,<p>altrove</p>';
  return {
    pagina: fnv(c.toDataURL()),
    paginaBlob: await blob(HTMLCanvasElement.prototype.toBlob),
    data: await viaggio(data),
    dataBlob: await viaggio(data, true),
    altroSito: await viaggio(altro),
    altroSitoBlob: await viaggio(altro, true),
    stessoSitoPoiAltroSito: await viaggio(altro, false, location.href + '?stesso'),
  };
}

test('toDataURL e toBlob presi da un riquadro che poi passa a un\'altra origine escono col rumore della pagina', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const altro = testServer.html('<p>un altro sito</p>', { pubblico: true });
  const { on, off } = await protettaPoiOff(openTab, testServer, presePrimaDelViaggio, altro);
  expect(on.pagina).not.toBe(off.pagina);
  expect(on.paginaBlob).toBe(on.pagina);
  for (const k of ['data', 'dataBlob', 'altroSito', 'altroSitoBlob', 'stessoSitoPoiAltroSito']) {
    expect.soft(on[k], `${k}: col rumore della pagina`).toBe(on.pagina);
    expect.soft(off[k], `${k}: con Off come la pagina`).toBe(off.pagina);
  }
});

// ---- #798.5: WebGL2, i pixel letti in un buffer della scheda grafica e poi copiati in un array ----
function bufferDiLettura() {
  const fnv = (a) => { let h = 2166136261; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619) >>> 0; return h.toString(16); };
  const W = 40, H = 24, N = W * H * 4;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const gl = c.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
  if (!gl) return { webgl2: false };
  gl.clearColor(0.2, 0.4, 0.6, 1); gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.SCISSOR_TEST); gl.scissor(5, 3, 17, 9); gl.clearColor(0.9, 0.15, 0.35, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
  const out = { webgl2: true };
  const diretto = new Uint8Array(N);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, diretto);
  out.diretto = fnv(diretto);
  const pb = gl.createBuffer();
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, N, gl.STREAM_READ);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  const tutto = new Uint8Array(N);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, tutto);
  out.buffer = fnv(tutto);
  // Una parte sola, da una riga in mezzo.
  const parte = new Uint8Array(W * 4 * 5);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, W * 4 * 6, parte);
  out.parte = fnv(parte);
  out.parteAttesa = fnv(diretto.subarray(W * 4 * 6, W * 4 * 11));
  // Copiato in un altro buffer prima di leggerlo.
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  const cp = gl.createBuffer();
  gl.bindBuffer(gl.COPY_WRITE_BUFFER, cp);
  gl.bufferData(gl.COPY_WRITE_BUFFER, N, gl.STREAM_READ);
  gl.copyBufferSubData(gl.PIXEL_PACK_BUFFER, gl.COPY_WRITE_BUFFER, 0, 0, N);
  const copiato = new Uint8Array(N);
  gl.getBufferSubData(gl.COPY_WRITE_BUFFER, 0, copiato);
  out.copiato = fnv(copiato);
  // La pagina riscrive la prima riga prima di leggere: quella resta sua, il resto ha il rumore.
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  const sua = new Uint8Array(W * 4).fill(200);
  gl.bufferSubData(gl.PIXEL_PACK_BUFFER, 0, sua);
  const riscritto = new Uint8Array(N);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, riscritto);
  const atteso = diretto.slice(); atteso.set(sua, 0);
  out.riscritto = fnv(riscritto);
  out.riscrittoAtteso = fnv(atteso);
  // Una regione con offset, righe più lunghe, salti e allineamento: la stessa disposizione della lettura diretta.
  gl.pixelStorei(gl.PACK_ROW_LENGTH, W + 3); gl.pixelStorei(gl.PACK_SKIP_ROWS, 2); gl.pixelStorei(gl.PACK_SKIP_PIXELS, 1);
  gl.pixelStorei(gl.PACK_ALIGNMENT, 8);
  const M = 64 + N * 2;
  const regDiretta = new Uint8Array(M);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
  gl.readPixels(3, 4, 21, 13, gl.RGBA, gl.UNSIGNED_BYTE, regDiretta, 64);
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, pb);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, M, gl.STREAM_READ);
  gl.readPixels(3, 4, 21, 13, gl.RGBA, gl.UNSIGNED_BYTE, 64);
  const regBuffer = new Uint8Array(M);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, regBuffer);
  out.regione = fnv(regBuffer);
  out.regioneDiretta = fnv(regDiretta);
  gl.pixelStorei(gl.PACK_ROW_LENGTH, 0); gl.pixelStorei(gl.PACK_SKIP_ROWS, 0); gl.pixelStorei(gl.PACK_SKIP_PIXELS, 0);
  gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
  // Una lettura che fallisce (buffer troppo piccolo) lascia i dati della pagina come sono.
  const dati = new Uint8Array(64).map((_, i) => (i * 37) & 255);
  gl.bufferData(gl.PIXEL_PACK_BUFFER, dati, gl.STREAM_READ);
  gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, 0);
  out.erroreFallita = gl.getError();
  const rimasti = new Uint8Array(64);
  gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, rimasti);
  out.rimasti = fnv(rimasti);
  out.datiPagina = fnv(dati);
  out.errori = gl.getError();
  return out;
}

test('WebGL2: i pixel letti in un buffer della scheda grafica escono col rumore della lettura diretta', async ({ openTab, testServer }) => {
  const { on, off } = await protettaPoiOff(openTab, testServer, bufferDiLettura);
  expect(on.webgl2, 'WebGL2 disponibile').toBe(true);
  expect(on.diretto).not.toBe(off.diretto);
  for (const r of [on, off]) {
    expect.soft(r.buffer, 'tutto il buffer').toBe(r.diretto);
    expect.soft(r.parte, 'una parte del buffer').toBe(r.parteAttesa);
    expect.soft(r.copiato, 'copiato in un altro buffer').toBe(r.diretto);
    expect.soft(r.riscritto, 'la riga riscritta dalla pagina resta sua').toBe(r.riscrittoAtteso);
    expect.soft(r.regione, 'regione con offset e passi').toBe(r.regioneDiretta);
    expect.soft(r.rimasti, 'una lettura fallita non tocca i dati').toBe(r.datiPagina);
    expect.soft(r.errori, 'nessun errore della scheda in più').toBe(0);
  }
  expect(on.erroreFallita).toBe(off.erroreFallita);
  expect(on.regioneDiretta).not.toBe(off.regioneDiretta);
});

// ---- #798.4: un riquadro vuoto entrato con un'opzione assegnata per posizione a un menu a tendina ----
// Tutto nella stessa riga di script: la finestra presa per indice ha già il rumore (e Filo) della pagina.
function opzioniPerPosizione() {
  const fnv = (s) => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); };
  const c = document.createElement('canvas'); c.width = 80; c.height = 40;
  const x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24);
  const opzione = () => { const o = document.createElement('option'); o.appendChild(document.createElement('iframe')); return o; };
  const menu = () => { const s = document.createElement('select'); document.body.appendChild(s); return s; };
  const leggi = (W) => ({ px: fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)), chrome: typeof W.chrome === typeof window.chrome });
  const out = { pagina: fnv(c.toDataURL()) };
  { const s = menu(); s.options[0] = opzione(); out.elencoOpzioni = leggi(window[window.length - 1]); }
  { const s = menu(); s[0] = opzione(); out.menuPerIndice = leggi(window[window.length - 1]); }
  { const s = menu(); s.appendChild(document.createElement('option')); s.options[0] = opzione(); out.sostituita = leggi(window[window.length - 1]); }
  { const s = menu(); s.options[0] = opzione(); out.perFrames = leggi(frames[frames.length - 1]); }
  // Per indice noto, senza contare: da self e da parent sì; da window[i] diretto nessuna via lo vede.
  { const s = menu(); s.options[0] = opzione(); out.perSelf = leggi(self[4]); }
  { const s = menu(); s[0] = opzione(); out.perParent = leggi(parent[5]); }
  return out;
}

test('un riquadro vuoto entrato in un menu a tendina con un\'opzione assegnata per posizione ha subito il rumore della pagina', async ({ openTab, testServer }) => {
  const { on, off } = await protettaPoiOff(openTab, testServer, opzioniPerPosizione);
  expect(on.pagina).not.toBe(off.pagina);
  for (const k of ['elencoOpzioni', 'menuPerIndice', 'sostituita', 'perFrames', 'perSelf', 'perParent']) {
    expect.soft(on[k].px, `${k}: col rumore della pagina`).toBe(on.pagina);
    expect.soft(off[k].px, `${k}: con Off come la pagina`).toBe(off.pagina);
    expect.soft(on[k].chrome, `${k}: Filo c'è anche lì`).toBe(true);
    expect.soft(off[k].chrome, `${k}: Filo c'è anche lì, con Off`).toBe(true);
  }
});

// #1883.1: chi conta le finestre ripassa i riquadri solo se ne è entrata o uscita una. Anche quando ne esce una ed
// entra l'altra nella stessa riga, e il conto resta uguale, la nuova presa per indice ha il rumore della pagina.
function unaEsceUnaEntra() {
  const fnv = (s) => { let a = 2166136261; for (let i = 0; i < s.length; i++) a = Math.imul(a ^ s.charCodeAt(i), 16777619) >>> 0; return a.toString(16); };
  const c = document.createElement('canvas'); c.width = 80; c.height = 40;
  const x = c.getContext('2d'); x.fillStyle = '#1e90ff'; x.fillRect(0, 0, 80, 40); x.fillStyle = '#000'; x.font = '16px sans-serif'; x.fillText('filo', 4, 24);
  const opzione = () => { const o = document.createElement('option'); o.appendChild(document.createElement('iframe')); return o; };
  const menu = () => { const s = document.createElement('select'); document.body.appendChild(s); return s; };
  const leggi = (W) => ({ px: fnv(W.HTMLCanvasElement.prototype.toDataURL.call(c)), chrome: typeof W.chrome === typeof window.chrome });
  const out = { pagina: fnv(c.toDataURL()) };
  { const s = menu(); s.appendChild(opzione()); const n = self.length; s.options[0] = opzione(); out.sostituita = leggi(self[n - 1]); }
  {
    const f = document.createElement('iframe'); document.body.appendChild(f);
    const n = frames.length; f.remove();
    const s = menu(); s.options[0] = opzione(); out.toltaEAggiunta = leggi(frames[n - 1]);
  }
  {
    const f = document.createElement('iframe'); document.body.appendChild(f);
    const W = f.contentWindow, n = W.parent.length;
    const s = menu(); s.options[0] = opzione(); out.dalRiquadro = leggi(W.parent[n]);
  }
  return out;
}

test('un riquadro che esce e uno che entra nella stessa riga: quello nuovo, preso per indice, ha il rumore della pagina', async ({ openTab, testServer }) => {
  const { on, off } = await protettaPoiOff(openTab, testServer, unaEsceUnaEntra);
  expect(on.pagina).not.toBe(off.pagina);
  for (const k of ['sostituita', 'toltaEAggiunta', 'dalRiquadro']) {
    expect.soft(on[k].px, `${k}: col rumore della pagina`).toBe(on.pagina);
    expect.soft(off[k].px, `${k}: con Off come la pagina`).toBe(off.pagina);
    expect.soft(on[k].chrome, `${k}: Filo c'è anche lì`).toBe(true);
    expect.soft(off[k].chrome, `${k}: Filo c'è anche lì, con Off`).toBe(true);
  }
});

// Leggere self o parent è il modo in cui molti siti raggiungono la finestra, anche mentre la pagina si carica a pezzi:
// il costo non cresce con la pagina. Prima di #1883.1, qui: 940 ms il primo ciclo e da 1,3 a 2,4 s il secondo.
function tempiDelleLetture() {
  const box = document.createElement('div'); document.body.appendChild(box);
  for (let i = 0; i < 3000; i++) box.appendChild(document.createElement('span'));
  for (let i = 0; i < 5; i++) document.body.appendChild(document.createElement('iframe'));
  let t = performance.now();
  for (let i = 0; i < 2000; i++) { box.appendChild(document.createElement('b')); if (!self.document || parent !== window || !frames.length) break; }
  const mutando = performance.now() - t;
  t = performance.now();
  let n = 0;
  for (let i = 0; i < 200000; i++) if (self) n++;
  return { mutando: Math.round(mutando), letture: Math.round(performance.now() - t), n };
}

test('leggere self, parent e frames non rallenta la pagina, con la protezione accesa e con Off', async ({ openTab, testServer }) => {
  const { on, off } = await protettaPoiOff(openTab, testServer, tempiDelleLetture);
  // Qui, dopo #1883.1: circa 30 e 220 ms con la protezione, 12 e 80 ms con Off. Il margine è per le macchine lente.
  for (const [stato, r] of [['accesa', on], ['Off', off]]) {
    expect(r.n).toBe(200000);
    expect.soft(r.mutando, `${stato}: 2000 giri che aggiungono un elemento e leggono self, parent e frames`).toBeLessThan(150);
    expect.soft(r.letture, `${stato}: 200.000 letture di self`).toBeLessThan(1000);
  }
});
