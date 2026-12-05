// Verifica di #1814, giro 1: maschere di Chrome, client hints solo dove li manda Chrome, hint dettagliati chiesti.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:http';

const html = (res, corpo, extra = {}) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...extra }); res.end(corpo); };

async function sito(rispondi) {
  const viste = [];
  const server = createServer((req, res) => {
    viste.push({ host: String(req.headers.host || '').split(':')[0], url: req.url, h: { ...req.headers } });
    rispondi(req, res, server.address().port);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    port: server.address().port,
    viste,
    di: (host, inizio) => viste.filter((v) => v.host === host && v.url.startsWith(inizio)).pop(),
    async chiudi() { try { server.closeAllConnections?.(); } catch (_) {} await new Promise((r) => server.close(r)); },
  };
}

// Ogni passo di uno stack nella pagina è della pagina o nativo: nessun altro sorgente.
const PAGINA_SONDE = `<title>SONDE</title><p>ok</p><script>
function prepara(chiama) {
  var n = 0, prima, e1;
  Error.prepareStackTrace = function (e, s) { n++; return 'P'; };
  try { chiama(); } catch (e) { prima = n; e1 = e; }
  void (e1 && e1.stack);
  var dopo = n;
  Error.prepareStackTrace = undefined;
  return [prima, dopo];
}
function forma(chiama) {
  try { chiama(); } catch (e) {
    var d = Object.getOwnPropertyDescriptor(e, 'stack');
    return d ? Object.keys(d).sort().join(',') + '|' + typeof d.get + '|' + typeof d.value : 'nessuno';
  }
  return 'niente';
}
var RIF = function () { [].reduce(function () {}); };
var MASCHERATE = {
  toString: function () { Function.prototype.toString.call(1); },
  connect: function () { chrome.runtime.connect(); },
  append: function () { document.body.appendChild(null); },
};
function esiti() {
  var r = { rifPrepara: prepara(RIF), rifForma: forma(RIF), prepara: {}, forma: {} };
  for (var k in MASCHERATE) { r.prepara[k] = prepara(MASCHERATE[k]); r.forma[k] = forma(MASCHERATE[k]); }
  return r;
}
function richiami() {
  var out = {};
  return new Promise(function (fine) {
    window.addEventListener('sonda', function () { out.evento = new Error('x').stack; });
    window.dispatchEvent(new Event('sonda'));
    document.body.addEventListener('click', function () { out.clic = new Error('x').stack; });
    document.body.click();
    new MutationObserver(function () { out.mutazione = new Error('x').stack; }).observe(document.body, { childList: true });
    document.body.appendChild(document.createElement('span'));
    Promise.resolve().then(function () { out.promessa = new Error('x').stack; });
    setTimeout(function () { out.timer = new Error('x').stack; }, 0);
    requestAnimationFrame(function () { out.quadro = new Error('x').stack; });
    setTimeout(function () { fine(out); }, 400);
  });
}
</script>`;

function passiEstranei(stack, pagina) {
  return String(stack).split('\n').slice(1).filter((l) => {
    const m = l.match(/\((.*):\d+:\d+\)$/) || l.match(/^ {4}at (.*):\d+:\d+$/);
    return m && !m[1].startsWith(pagina) && !/UtilityScript|eval at evaluate/.test(l);
  });
}

test('r1 il prepareStackTrace della pagina si chiama quando la pagina legge lo stack, come per un errore nativo', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA_SONDE);
  const r = await page.evaluate(() => window.esiti());
  // Riferimento: un errore nativo della pagina prepara lo stack solo alla lettura.
  expect(r.rifPrepara).toEqual([0, 1]);
  expect(r.prepara, 'preparazioni prima e dopo la lettura').toEqual({ toString: r.rifPrepara, connect: r.rifPrepara, append: r.rifPrepara });
});

test('forma della proprietà stack uguale al nativo', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA_SONDE);
  const r = await page.evaluate(() => window.esiti());
  for (const k of Object.keys(r.forma)) expect(r.forma[k], k).toBe(r.rifForma);
});

test('gli stack presi dentro i richiami della pagina non hanno passi di Filo', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA_SONDE);
  const pagina = new URL(page.url()).origin;
  const r = await page.evaluate(() => window.richiami());
  for (const [k, s] of Object.entries(r)) expect(passiEstranei(s, pagina), `${k}:\n${s}`).toEqual([]);
});

test('r2 le promesse rifiutate dalle funzioni mascherate non hanno passi di Filo', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, `<title>PROMESSE</title><p>ok</p><script>
  function stackDi(p) {
    var t = new Promise(function (ok) { setTimeout(function () { ok('in sospeso'); }, 2000); });
    return Promise.race([t, Promise.resolve(p).then(function () { return 'risolta'; }, function (e) { return String(e && e.stack); })]);
  }
  function rifiuti() {
    var out = {};
    var prove = {
      permessi: function () { return navigator.permissions.query({ name: 'nessuno' }); },
      permessiFuori: function () { return Permissions.prototype.query.call(navigator.permissions, 1); },
      play: function () { return new Audio().play(); },
      credenziali: function () { return navigator.credentials.get({ publicKey: 1 }); },
      schermo: function () { return navigator.mediaDevices.getDisplayMedia({ video: 1, audio: 'x', preferCurrentTab: 'x' }); },
    };
    var ks = Object.keys(prove);
    return Promise.all(ks.map(function (k) { try { return stackDi(prove[k]()); } catch (e) { return 'lanciata: ' + e.stack; } }))
      .then(function (v) { ks.forEach(function (k, i) { out[k] = v[i]; }); return out; });
  }
  </script>`);
  const pagina = new URL(page.url()).origin;
  const r = await page.evaluate(() => window.rifiuti());
  const estranei = Object.fromEntries(Object.entries(r).map(([k, s]) => [k, passiEstranei(s, pagina)]).filter(([, v]) => v.length));
  expect(estranei, JSON.stringify(r, null, 1)).toEqual({});
});

test('window.chrome anche nei riquadri vuoti nati per altre vie', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>VIE</title><p>ok</p>');
  const r = await page.evaluate(async () => {
    const descrivi = (w) => {
      const c = w.chrome || {};
      return { chiavi: Object.keys(c), runtime: Object.keys(c.runtime || {}), app: Object.keys(c.app || {}),
        suo: !w.chrome || w === window || w.chrome !== window.chrome };
    };
    const out = { pagina: descrivi(window) };
    const a = document.body.appendChild(document.createElement('iframe'));
    const b = a.contentDocument.body.appendChild(a.contentDocument.createElement('iframe'));
    out.annidato = descrivi(b.contentWindow);
    const box = document.body.appendChild(document.createElement('div'));
    box.innerHTML = '<iframe></iframe>';
    out.innerHTML = descrivi(box.firstChild.contentWindow);
    const blob = document.createElement('iframe');
    blob.src = URL.createObjectURL(new Blob(['<p>blob</p>'], { type: 'text/html' }));
    await new Promise((ok) => { blob.onload = ok; document.body.appendChild(blob); });
    out.blob = descrivi(blob.contentWindow);
    const torna = document.createElement('iframe');
    torna.src = location.href;
    await new Promise((ok) => { torna.onload = ok; document.body.appendChild(torna); });
    await new Promise((ok) => { torna.onload = ok; torna.src = 'about:blank'; });
    out.tornato = descrivi(torna.contentWindow);
    return out;
  });
  const diversi = ['annidato', 'innerHTML', 'blob', 'tornato'].filter((k) => JSON.stringify(r[k]) !== JSON.stringify(r.pagina));
  expect(diversi, JSON.stringify(r, null, 1)).toEqual([]);
});

const ACCEPT_CH = 'Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-UA-Full-Version, Sec-CH-UA-Full-Version-List, Sec-CH-UA-Model, '
  + 'Sec-CH-UA-Platform-Version, Sec-CH-UA-WoW64';

test('hint dettagliati: valori uguali alla pagina, anche in una scheda nuova e solo quelli chiesti', async ({ openTab }) => {
  const s = await sito((req, res) => {
    if (req.url.startsWith('/solo-arch')) return html(res, '<title>ARCH</title>', { 'Accept-CH': 'sec-ch-ua-arch' });
    html(res, '<title>ACCESSO</title><p>ok</p>', req.url.startsWith('/accesso') ? { 'Accept-CH': ACCEPT_CH } : {});
  });
  try {
    const p = await openTab(`http://127.0.0.1:${s.port}/accesso`);
    const v = await p.evaluate(() => navigator.userAgentData.getHighEntropyValues(['architecture', 'bitness', 'model', 'platformVersion', 'uaFullVersion', 'fullVersionList', 'wow64']));
    await p.evaluate(() => fetch('/avanti', { method: 'POST', body: 'email=x' }).then((r) => r.text()));
    const h = s.di('127.0.0.1', '/avanti').h;
    const lista = v.fullVersionList.map((b) => `"${b.brand}";v="${b.version}"`).join(', ');
    expect({
      arch: h['sec-ch-ua-arch'], bit: h['sec-ch-ua-bitness'], full: h['sec-ch-ua-full-version'], lista: h['sec-ch-ua-full-version-list'],
      model: h['sec-ch-ua-model'], pv: h['sec-ch-ua-platform-version'], wow: h['sec-ch-ua-wow64'],
    }).toEqual({
      arch: `"${v.architecture}"`, bit: `"${v.bitness}"`, full: `"${v.uaFullVersion}"`, lista, model: `"${v.model}"`,
      pv: `"${v.platformVersion}"`, wow: v.wow64 ? '?1' : '?0',
    });
    // Chrome tiene l'Accept-CH per origine: la prima richiesta di una scheda nuova li porta già.
    await openTab(`http://127.0.0.1:${s.port}/altra-scheda`);
    await expect.poll(() => s.di('127.0.0.1', '/altra-scheda')?.h['sec-ch-ua-arch'], { timeout: 6000 }).toBe(`"${v.architecture}"`);
    // Un nuovo Accept-CH con un hint solo: dalla richiesta dopo, solo quello.
    const q = await openTab(`http://localhost:${s.port}/solo-arch`);
    await q.evaluate(() => fetch('/dopo').then((r) => r.text()));
    const d = s.di('localhost', '/dopo').h;
    expect(d['sec-ch-ua-arch']).toBe(`"${v.architecture}"`);
    expect(d['sec-ch-ua-bitness']).toBeUndefined();
    expect(d['sec-ch-ua-model']).toBeUndefined();
  } finally { await s.chiudi(); }
});

test('hint di base: *.localhost li riceve, un riquadro in chiaro dentro una pagina locale no', async ({ openTab }) => {
  const s = await sito((req, res, port) => {
    if (req.url.startsWith('/madre')) return html(res, `<title>MADRE</title><iframe src="http://sito-pubblico.test:${port}/figlio"></iframe>`);
    html(res, '<title>X</title><p>ok</p>');
  });
  try {
    const p = await openTab(`http://app.localhost:${s.port}/locale`);
    expect(await p.evaluate(() => [window.isSecureContext, typeof navigator.userAgentData])).toEqual([true, 'object']);
    expect(s.di('app.localhost', '/locale').h['sec-ch-ua']).toMatch(/Chromium/);
    await openTab(`http://127.0.0.1:${s.port}/madre`);
    await expect.poll(() => !!s.di('sito-pubblico.test', '/figlio'), { timeout: 6000 }).toBe(true);
    expect(s.di('sito-pubblico.test', '/figlio').h['sec-ch-ua']).toBeUndefined();
  } finally { await s.chiudi(); }
});
