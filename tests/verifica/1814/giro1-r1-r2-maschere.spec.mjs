// Verifica di #1814, giro 1: gli errori che passano dalle funzioni mascherate non devono tradire Filo, né con passi
// suoi nello stack né preparando lo stack prima che la pagina lo legga. Il riferimento è un errore nativo della pagina.

import { test, expect } from '../../fixtures/electron.mjs';

const PAGINA = `<title>SONDE</title><p>ok</p><script>
function prepara(chiama) {
  var n = 0, prima, e1;
  Error.prepareStackTrace = function (e, s) { n++; return 'P'; };
  try { chiama(); } catch (e) { prima = n; e1 = e; }
  void (e1 && e1.stack);
  var dopo = n;
  Error.prepareStackTrace = undefined;
  return [prima, dopo];
}
var RIF = function () { [].reduce(function () {}); };
function preparazioni() {
  return {
    rif: prepara(RIF),
    toString: prepara(function () { Function.prototype.toString.call(1); }),
    connect: prepara(function () { chrome.runtime.connect(); }),
    append: prepara(function () { document.body.appendChild(null); }),
  };
}
function stackDi(p) {
  var t = new Promise(function (ok) { setTimeout(function () { ok('in sospeso'); }, 2000); });
  return Promise.race([t, Promise.resolve(p).then(function () { return 'risolta'; }, function (e) { return String(e && e.stack); })]);
}
function rifiuti() {
  var prove = {
    credenziali: function () { return navigator.credentials.get({ publicKey: 1 }); },
    permessi: function () { return navigator.permissions.query({ name: 'nessuno' }); },
  };
  var ks = Object.keys(prove), out = {};
  return Promise.all(ks.map(function (k) { try { return stackDi(prove[k]()); } catch (e) { return 'lanciata: ' + e.stack; } }))
    .then(function (v) { ks.forEach(function (k, i) { out[k] = v[i]; }); return out; });
}
</script>`;

// I passi che non sono né della pagina né nativi (quelli di Playwright che chiama la pagina non contano).
function passiEstranei(stack, pagina) {
  return String(stack).split('\n').slice(1).filter((l) => {
    const m = l.match(/\((.*):\d+:\d+\)$/) || l.match(/^ {4}at (.*):\d+:\d+$/);
    return m && !m[1].startsWith(pagina) && !/UtilityScript|eval at evaluate/.test(l);
  });
}

test('r1 il prepareStackTrace della pagina si chiama quando la pagina legge lo stack, come per un errore nativo', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const r = await page.evaluate(() => window.preparazioni());
  expect(r.rif, 'un errore nativo prepara lo stack solo alla lettura').toEqual([0, 1]);
  expect({ toString: r.toString, connect: r.connect, append: r.append }, 'preparazioni prima e dopo la lettura')
    .toEqual({ toString: r.rif, connect: r.rif, append: r.rif });
});

test('r2 le promesse rifiutate dalle funzioni mascherate non hanno passi di Filo nello stack', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, PAGINA);
  const pagina = new URL(page.url()).origin;
  const r = await page.evaluate(() => window.rifiuti());
  expect(r.credenziali).toMatch(/^TypeError: /);
  expect(r.permessi).toMatch(/^TypeError: /);
  const estranei = Object.fromEntries(Object.entries(r).map(([k, s]) => [k, passiEstranei(s, pagina)]).filter(([, v]) => v.length));
  expect(estranei, JSON.stringify(r, null, 1)).toEqual({});
});

test('r3 window.chrome anche nel riquadro blob che la pagina si crea', async ({ openTab, testServer }) => {
  const page = await testServer.openReady(openTab, '<title>BLOB</title><p>ok</p>');
  const r = await page.evaluate(async () => {
    const chiavi = (w) => Object.keys(w.chrome || {});
    const blob = document.createElement('iframe');
    blob.src = URL.createObjectURL(new Blob(['<p>blob</p>'], { type: 'text/html' }));
    await new Promise((ok) => { blob.onload = ok; document.body.appendChild(blob); });
    return { pagina: chiavi(window), blob: chiavi(blob.contentWindow) };
  });
  expect(r.blob).toEqual(r.pagina);
});
