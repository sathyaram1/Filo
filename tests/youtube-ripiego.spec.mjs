// #1974.1 — il ripiego al solo «Salta» quando le regole di YouTube non reggono, sul lettore finto servito sotto
// l'indirizzo di YouTube (regole scritte qui, senza rete): due video in un articolo, il video dopo dentro YouTube con le
// regole nuove arrivate, un video aperto a pochi secondi dalla fine.

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:https';
import { certificato } from './helpers/immagineFirmata.mjs';

const YT = 'www.youtube.com';
const NOCOOKIE = 'www.youtube-nocookie.com';
test.use({
  hostInPiu: [YT, NOCOOKIE],
  // In https Chromium passerebbe dal proxy dell'ambiente, che il server locale non lo raggiunge.
  argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server'],
});
test.setTimeout(90_000);

const RISPOSTA = {
  responseContext: {}, playabilityStatus: { status: 'OK' }, streamingData: {},
  adPlacements: [{ adPlacementRenderer: { config: { kind: 'AD_PLACEMENT_KIND_START' } } }],
  adSlots: [{ adSlotRenderer: {} }], videoDetails: { videoId: 'abc', lengthSeconds: '60' },
};

const REGOLE = [
  'www.youtube.com,youtube-nocookie.com##+js(set, ytInitialPlayerResponse.adPlacements, undefined)',
  'www.youtube.com,youtube-nocookie.com##+js(set, ytInitialPlayerResponse.adSlots, undefined)',
  'www.youtube.com,youtube-nocookie.com##+js(json-prune-fetch-response, adPlacements adSlots, , propsToMatch, /\\/player(\\?|$)/)',
].join('\n');

// Il lettore: con la risposta senza pubblicità, `avviso` fa comparire l'avviso di YouTube sui blocchi; `inizio` apre il
// video a quel secondo, come un indirizzo con «&t=». `__videoDopo` è il passaggio al video dopo come lo fa YouTube: cambia
// l'indirizzo e chiede la risposta del lettore, senza ricaricare la pagina. `fermo` senza pubblicità non parte mai.
const lettore = (modo, inizio) => `<!doctype html><title>Prova - YouTube</title>
<script>var ytInitialPlayerResponse = ${JSON.stringify(RISPOSTA)};</script>
<div id="movie_player"><video id="v" muted playsinline style="width:320px;height:180px"></video></div>
<script>
(function () {
  var conPub = function (j) { return !!(j && ((j.adPlacements && j.adPlacements.length) || (j.adSlots && j.adSlots.length))); };
  window.__esito = { iniziale: conPub(ytInitialPlayerResponse) };
  window.__videoDopo = function (id) {
    history.pushState({}, '', '/watch?v=' + id);
    return fetch('/youtubei/v1/player?prettyPrint=false', { method: 'POST', body: JSON.stringify({ videoId: id }) })
      .then(function (r) { return r.json(); }).then(conPub);
  };
  function wav(sec) {
    var sr = 8000, n = sr * sec, b = new ArrayBuffer(44 + n), d = new DataView(b);
    var s = function (o, t) { for (var i = 0; i < t.length; i++) d.setUint8(o + i, t.charCodeAt(i)); };
    s(0, 'RIFF'); d.setUint32(4, 36 + n, true); s(8, 'WAVE'); s(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true);
    d.setUint16(22, 1, true); d.setUint32(24, sr, true); d.setUint32(28, sr, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true);
    s(36, 'data'); d.setUint32(40, n, true); new Uint8Array(b, 44).fill(128);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  var v = document.getElementById('v');
  if (!window.__esito.iniziale && ${JSON.stringify(modo)} === 'avviso') setTimeout(function () { document.body.appendChild(document.createElement('ytd-enforcement-message-view-model')); }, 800);
  v.addEventListener('loadedmetadata', function () { if (${Number(inizio) || 0}) v.currentTime = ${Number(inizio) || 0}; v.play().catch(function () {}); }, { once: true });
  if (!window.__esito.iniziale && ${JSON.stringify(modo)} === 'fermo') v.play().catch(function () {});
  else v.src = wav(60);
})();
</script>`;

async function siti(t) {
  const visite = [];
  const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: YT, usi: [] });
  const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  const server = createServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/youtubei/v1/player')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(RISPOSTA));
      return;
    }
    visite.push(u.pathname + u.search);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (u.pathname === '/articolo') {
      return res.end(`<title>Articolo</title><p>articolo con due video</p>
<script>sessionStorage.aperture = String(Number(sessionStorage.aperture || 0) + 1);</script>
<iframe width="400" height="240" src="https://${NOCOOKIE}:${porta}/embed/uno?modo=avviso"></iframe>
<iframe width="400" height="240" src="https://${NOCOOKIE}:${porta}/embed/due?modo=avviso"></iframe>`);
    }
    res.end(lettore(u.searchParams.get('modo') || 'ok', u.searchParams.get('inizio')));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const porta = server.address().port;
  t.chiudi = () => new Promise((r) => { try { server.closeAllConnections?.(); } catch (_) {} server.close(r); });
  return {
    url: (p) => `https://${YT}:${porta}${p}`,
    articolo: `https://sito-pubblico.test:${porta}/articolo`,
    quante: (inizioPercorso) => visite.filter((x) => x.startsWith(inizioPercorso)).length,
  };
}

const liste = (app, testo) => app.evaluate((_e, x) => globalThis.__filoBloccoYouTube.impostaListePerTest(x), testo);
const stato = (app) => app.evaluate(() => globalThis.__filoBloccoYouTube.status());
const RIPIEGO = 'Oggi il blocco delle pubblicità su YouTube non funziona';
async function avvisoVisto(app) {
  for (const w of app.windows()) {
    try { if ((await w.evaluate(() => (document.body ? document.body.innerText : ''))).includes(RIPIEGO)) return true; } catch (_) {}
  }
  return false;
}
// Il riquadro di un altro sito vive in un suo processo: lo si legge dal main, che i frame li vede tutti.
const nelRiquadro = (app, pezzo) => app.evaluate(async ({ webContents }, p) => {
  for (const wc of webContents.getAllWebContents()) {
    const f = wc.mainFrame.framesInSubtree.find((x) => x.url.includes(p));
    if (f) return f.executeJavaScript('window.__esito || null').catch(() => null);
  }
  return null;
}, pezzo);

test('due video incorporati nello stesso articolo, regole che non reggono: si ricaricano tutti e due col solo «Salta», l\'articolo no', async ({ app, openTab }, t) => {
  const s = await siti(t);
  try {
    await liste(app, REGOLE);
    const articolo = await openTab(s.articolo);
    await expect.poll(() => avvisoVisto(app), { timeout: 15_000 }).toBe(true);
    await expect.poll(() => s.quante('/embed/uno'), { timeout: 10_000 }).toBe(2);
    await expect.poll(() => nelRiquadro(app, '/embed/uno'), { timeout: 10_000 }).toEqual({ iniziale: true });
    await expect.poll(() => s.quante('/embed/due'), { timeout: 10_000, message: 'il secondo riquadro resta col blocco rotto' }).toBe(2);
    await expect.poll(() => nelRiquadro(app, '/embed/due'), { timeout: 10_000 }).toEqual({ iniziale: true });
    await articolo.waitForTimeout(1500);
    expect(s.quante('/embed/'), 'una ricarica sola per riquadro').toBe(4);
    expect(await articolo.evaluate(() => sessionStorage.aperture), 'l\'articolo non si ricarica').toBe('1');
  } finally { await t.chiudi(); }
});

test('dopo un ripiego, con le regole nuove arrivate, il video dopo aperto dentro YouTube parte senza pubblicità', async ({ app, openTab }, t) => {
  const s = await siti(t);
  try {
    await liste(app, REGOLE);
    const page = await openTab(s.url('/watch?v=primo&modo=avviso'));
    await expect.poll(() => avvisoVisto(app), { timeout: 15_000 }).toBe(true);
    await expect.poll(() => s.quante('/watch?v=primo'), { timeout: 10_000 }).toBe(2);
    await expect.poll(() => page.evaluate(() => window.__esito && window.__esito.iniziale), { timeout: 10_000 }).toBe(true);
    expect(await page.evaluate(() => window.__videoDopo('ancora')), 'spenta, il video dopo ha la sua pubblicità').toBe(true);
    // Escono le regole nuove: la scheda torna al blocco, senza ricaricarsi.
    await liste(app, `${REGOLE}\nwww.youtube.com##+js(set, playerResponse.adPlacements, undefined)`);
    expect((await stato(app)).spente).toBe(0);
    // L'utente clicca il video dopo: YouTube non ricarica la pagina, chiede solo la risposta del lettore.
    await expect.poll(() => page.evaluate(() => window.__videoDopo('dopo')), { timeout: 10_000, message: 'il video dopo arriva ancora con la pubblicità' }).toBe(false);
    expect(s.quante('/watch?v=primo'), 'la pagina non si è ricaricata').toBe(2);
  } finally { await t.chiudi(); }
});

test('alla seconda scheda rotta il blocco si spegne per tutte: chi aspettava riparte subito, chi va non si interrompe, le nuove partono in una volta e senza avviso', async ({ app, openTab }, t) => {
  const s = await siti(t);
  const avanti = (page) => page.evaluate(() => document.getElementById('v').currentTime);
  try {
    await liste(app, REGOLE);
    const va = await openTab(s.url('/watch?v=va&modo=ok'));
    await expect.poll(() => avanti(va), { timeout: 10_000 }).toBeGreaterThan(0.5);

    await openTab(s.url('/watch?v=rotta1&modo=avviso'));
    await expect.poll(() => s.quante('/watch?v=rotta1'), { timeout: 10_000 }).toBe(2);
    expect((await stato(app)).perTutte, 'una scheda sola può essere la rete lenta').toBe(false);

    await openTab(s.url('/watch?v=aspetta&modo=fermo'));
    expect(s.quante('/watch?v=aspetta')).toBe(1);
    await openTab(s.url('/watch?v=rotta2&modo=avviso'));
    await expect.poll(() => s.quante('/watch?v=rotta2'), { timeout: 10_000 }).toBe(2);
    expect((await stato(app)).perTutte).toBe(true);
    await expect.poll(() => s.quante('/watch?v=aspetta'), { timeout: 4_000, message: 'la scheda ferma dietro aspetta ancora' }).toBe(2);
    await expect.poll(() => avvisoVisto(app), { timeout: 20_000, message: 'il secondo avviso se ne va da sé' }).toBe(false);

    const nuova = await openTab(s.url('/watch?v=nuova&modo=avviso'));
    await expect.poll(() => nuova.evaluate(() => window.__esito && window.__esito.iniziale), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => avanti(nuova), { timeout: 5_000, message: 'il video parte subito' }).toBeGreaterThan(0.5);
    await nuova.waitForTimeout(2000);
    expect(s.quante('/watch?v=nuova'), 'una visita sola, nessuna ricarica').toBe(1);
    expect(await avvisoVisto(app), 'terzo avviso').toBe(false);

    expect(s.quante('/watch?v=va'), 'il video che andava non si è interrotto').toBe(1);
    expect(await avanti(va)).toBeGreaterThan(1);
    // Il video dopo, dentro YouTube: la scheda lascia anche lei il blocco, prima di provarci.
    await va.evaluate(() => window.__videoDopo('prossimo').then(() => { const v = document.getElementById('v'); v.pause(); v.play().catch(() => {}); })).catch(() => {});
    await expect.poll(() => s.quante('/watch?v=prossimo'), { timeout: 5_000 }).toBe(1);

    // Le regole nuove rimettono il blocco a chi apre un video.
    await liste(app, `${REGOLE}\nwww.youtube.com##+js(set, playerResponse.adPlacements, undefined)`);
    const dopo = await openTab(s.url('/watch?v=dopo&modo=ok'));
    await expect.poll(() => dopo.evaluate(() => window.__esito && window.__esito.iniziale), { timeout: 10_000 }).toBe(false);
  } finally { await t.chiudi(); }
});

test('un video aperto a pochi secondi dalla fine, con il blocco che regge, non manda la scheda al solo «Salta»', async ({ app, openTab }, t) => {
  const s = await siti(t);
  try {
    await liste(app, REGOLE);
    const page = await openTab(s.url('/watch?v=finale&modo=ok&inizio=57'));
    await expect.poll(() => page.evaluate(() => window.__esito && window.__esito.iniziale), { timeout: 10_000 }).toBe(false);
    await expect.poll(() => page.evaluate(() => document.getElementById('v').currentTime), { timeout: 10_000 }).toBeGreaterThan(57);
    // Arriva alla fine da sé, a passo normale: tre secondi, più margine.
    await expect.poll(() => page.evaluate(() => document.getElementById('v').ended), { timeout: 10_000 }).toBe(true);
    await page.waitForTimeout(1500);
    expect(await avvisoVisto(app), 'avviso di blocco rotto su un video che andava').toBe(false);
    expect(s.quante('/watch?v=finale'), 'la scheda si è ricaricata').toBe(1);
    expect((await stato(app)).spente).toBe(0);
  } finally { await t.chiudi(); }
});
