// Verifica #1826 giro 1: le strade del pacchetto rifatte con varianti diverse da quelle delle prove del lavoro.
import { test, expect } from '../../fixtures/electron.mjs';
import { guardiaAccesa } from '../../helpers/guardia.mjs';

async function modo(openTab, m) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="fp-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="fp-mode"][value="${m}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

const FNV = `window.fnv = (a) => { let h = 2166136261; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ (typeof a === 'string' ? a.charCodeAt(i) : a[i]), 16777619) >>> 0; return h; };`;

// Finestra vuota: canvas creato nel documento della finestra e letto coi suoi metodi; finestra della stessa origine
// letta subito; toString dei sostituti visto dalla finestra.
function paginaPopup(stessa) {
  return `<title>V_POPUP</title><script>${FNV}
  function disegna(c) { const x = c.getContext('2d'); x.fillStyle = '#3a7'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#902'; x.font = '14px serif'; x.fillText('verifica popup', 2, 16); return x; }
  window.esito = null;
  function vai() {
    const out = {};
    const w = window.open('');
    const c = w.document.createElement('canvas'); c.width = 120; c.height = 24; disegna(c);
    out.suaTela = fnv(c.toDataURL());
    out.toString = w.Function.prototype.toString.call(HTMLCanvasElement.prototype.toDataURL);
    w.close();
    const p = document.createElement('canvas'); p.width = 120; p.height = 24; disegna(p);
    out.pagina = fnv(p.toDataURL());
    const s = window.open(${JSON.stringify(stessa)});
    if (s) {
      const q = document.createElement('canvas'); q.width = 120; q.height = 24; disegna(q);
      out.stessaOrigine = fnv(s.HTMLCanvasElement.prototype.toDataURL.call(q));
      s.close();
    }
    window.esito = out;
  }
  </script><button id="vai" onclick="vai()" style="width:200px;height:40px">vai</button>`;
}

async function popup(page) {
  await page.click('#vai');
  await page.waitForFunction(() => !!window.esito, null, { timeout: 10_000 });
  return page.evaluate(() => window.esito);
}

test('finestra vuota: un canvas creato nel suo documento ha il rumore della pagina; toString nativo', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const stessa = testServer.html('<title>V_STESSA</title><p>x</p>');
  const url = testServer.html(paginaPopup(stessa));
  let page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await popup(page);
  await modo(openTab, 'off');
  page = await openTab(`${url}?off`);
  await page.waitForFunction(() => typeof window.vai === 'function');
  const off = await popup(page);
  test.info().annotations.push({ type: 'stessa origine letta subito', description: `on ${on.stessaOrigine} off ${off.stessaOrigine} pagina ${on.pagina}` });
  expect(on.toString).toBe('function toDataURL() { [native code] }');
  expect(on.pagina).not.toBe(off.pagina);
  expect(on.suaTela).not.toBe(off.suaTela);
  expect(on.suaTela).toBe(on.pagina);
});

// Worker da un file dello stesso sito e worker modulo; il worker resta funzionante (importScripts, errori).
const DENTRO = `
  const fnv = (a) => { let h = 2166136261; for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a[i], 16777619) >>> 0; return h; };
  function impronta() {
    const c = new OffscreenCanvas(100, 30); const x = c.getContext('2d');
    x.fillStyle = '#d2691e'; x.fillRect(0, 0, 100, 30); x.fillStyle = '#000'; x.font = '13px sans-serif'; x.fillText('worker file', 3, 18);
    return fnv(x.getImageData(0, 0, 100, 30).data);
  }`;

test('worker da file e worker modulo: rumore diverso da Off, e il worker funziona ancora', async ({ openTab, testServer }) => {
  test.setTimeout(90_000);
  const lib = testServer.asset('self.libOk = 42;', 'text/javascript');
  const classico = testServer.asset(`${DENTRO} importScripts(${JSON.stringify(lib)}); postMessage({ h: impronta(), lib: self.libOk });`, 'text/javascript');
  const modulo = testServer.asset(`${DENTRO} postMessage({ h: impronta() });`, 'text/javascript');
  const rotto = testServer.asset('postMessage(1; ', 'text/javascript');
  const url = testServer.html(`<title>V_WORKER</title><script>
    const r = (w) => new Promise((ok) => { w.onmessage = (e) => ok(e.data); w.onerror = (e) => { e.preventDefault(); ok({ errore: true }); }; });
    window.prova = async () => ({
      classico: await r(new Worker(${JSON.stringify(classico)})),
      modulo: await r(new Worker(${JSON.stringify(modulo)}, { type: 'module' })),
      rotto: await r(new Worker(${JSON.stringify(rotto)})),
    });
  </script><p>ok</p>`);
  let page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  const on = await page.evaluate(() => window.prova());
  await modo(openTab, 'off');
  page = await openTab(`${url}?off`);
  await page.waitForFunction(() => typeof window.prova === 'function');
  const off = await page.evaluate(() => window.prova());
  expect(on.classico.lib).toBe(42);
  expect(on.rotto).toEqual({ errore: true });
  expect(on.classico.h).not.toBe(off.classico.h);
  expect(on.modulo.h).not.toBe(off.modulo.h);
  expect(on.modulo.h).toBe(on.classico.h);
});

// Il rumore rileggendo resta lo stesso; audio muto resta muto; la sonda non chiama apply/call della pagina.
test('rumore stabile alla rilettura, audio muto, sonda silenziosa con apply e call riscritti', async ({ openTab, testServer }) => {
  const url = testServer.html(`<title>V_RUMORE</title><script>
    window.conta = [];
    const oA = Function.prototype.apply, oC = Function.prototype.call;
    Function.prototype.apply = function (t, a) { window.conta.push('apply ' + this.name); return Reflect.apply(this, t, a || []); };
    Function.prototype.call = function (t, ...a) { window.conta.push('call ' + this.name); return Reflect.apply(this, t, a); };
    const f = () => {};
    window.conta.length = 0;
    document.addEventListener('click', f);
    document.addEventListener('contextmenu', f, { passive: true });
    document.removeEventListener('click', f);
    window.contaAscolti = window.conta.slice();
    Function.prototype.apply = oA; Function.prototype.call = oC;
  </script><p>ok</p>`);
  const page = await openTab(url);
  await page.waitForFunction(guardiaAccesa, null, { timeout: 6_000 });
  expect(await page.evaluate(() => window.contaAscolti)).toEqual([]);
  const r = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 80; c.height = 20;
    const x = c.getContext('2d'); x.fillStyle = '#5a3'; x.fillRect(0, 0, 80, 20); x.fillStyle = '#fff'; x.fillText('rilettura', 2, 14);
    const a = Array.from(x.getImageData(0, 0, 80, 20).data);
    for (let i = 0; i < 3; i++) x.putImageData(x.getImageData(0, 0, 80, 20), 0, 0);
    const b = Array.from(x.getImageData(0, 0, 80, 20).data);
    const ac = new OfflineAudioContext(1, 2000, 44100);
    const buf = await ac.startRendering();
    return { uguali: a.join() === b.join(), nonZero: Array.from(buf.getChannelData(0)).filter((v) => v !== 0).length };
  });
  expect(r.uguali).toBe(true);
  expect(r.nonZero).toBe(0);
});

// Chiudere una finestra intera con una pagina di un sito (debugger agganciato) non fa cadere Filo.
test('chiudere una finestra con una pagina di un sito lascia Filo vivo', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(`<title>V_CHIUDI</title><script>new Worker(URL.createObjectURL(new Blob(['postMessage(1)'])));</script><p>x</p>`);
  const ids = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoIncognito).map((w) => w.id));
  const prima = await ids();
  await shell.evaluate(() => window.filoShell.openIncognito());
  let id = null;
  await expect.poll(async () => { id = (await ids()).find((x) => !prima.includes(x)) ?? null; return id; }, { timeout: 15_000 }).not.toBeNull();
  await app.evaluate(({ BrowserWindow }, a) => { BrowserWindow.fromId(a.id)._filoTabs.openTab(a.url); }, { id, url });
  await expect.poll(() => app.evaluate(({ webContents }, u) => webContents.getAllWebContents().some((w) => w.getURL() === u), url), { timeout: 15_000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, i) => { BrowserWindow.fromId(i).close(); }, id);
  await expect.poll(async () => (await ids()).includes(id), { timeout: 15_000 }).toBe(false);
  const dopo = await openTab(testServer.html('<title>DOPO</title><p>viva</p>'));
  await expect(dopo.locator('p')).toHaveText('viva');
});
