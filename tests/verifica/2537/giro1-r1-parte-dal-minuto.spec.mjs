// #2537, giro 1 — la pubblicità senza «Salta» col blocco acceso, e il video che dopo parte dal punto e coi comandi scelti da chi guarda.
import { test as base, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:https';
import { certificato } from '../../helpers/immagineFirmata.mjs';

const YT = 'www.youtube.com';
base.use({
  hostInPiu: [YT],
  argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'],
});

// `ordine`: quando il lettore toglie il segno di pubblicità rispetto al cambio di filmato. `t`: il secondo da cui il video deve partire.
const lettore = (q) => `<!doctype html><meta charset="utf-8"><title>Prova - YouTube</title>
<div id="movie_player" class="html5-video-player" style="position:relative;width:480px;height:270px">
<video id="v" playsinline style="width:480px;height:270px"></video></div>
<script>
(function () {
  var p = document.getElementById('movie_player'), v = document.getElementById('v');
  var ordine = ${JSON.stringify(q.get('ordine') || 'prima')}, t0 = ${Number(q.get('t')) || 0}, rate = ${Number(q.get('rate')) || 1};
  var s = window.__s = { inizio: performance.now(), durata: 0, finita: 0 };
  function wav(sec) {
    var sr = 8000, n = sr * sec, b = new ArrayBuffer(44 + n), d = new DataView(b), u = new Uint8Array(b, 44);
    var t = function (o, x) { for (var i = 0; i < x.length; i++) d.setUint8(o + i, x.charCodeAt(i)); };
    t(0, 'RIFF'); d.setUint32(4, 36 + n, true); t(8, 'WAVE'); t(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true);
    d.setUint16(22, 1, true); d.setUint32(24, sr, true); d.setUint32(28, sr, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true);
    t(36, 'data'); d.setUint32(40, n, true);
    for (var i = 0; i < n; i++) u[i] = 128 + 60 * Math.sin(i * 0.35);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  var pub = wav(20), video = wav(120);
  function via() { p.classList.remove('ad-showing'); s.durata = performance.now() - s.inizio; s.finita = performance.now(); }
  function parti() { v.src = video; v.playbackRate = rate; }
  p.classList.add('ad-showing');
  v.src = pub;
  v.addEventListener('ended', function () {
    if (!p.classList.contains('ad-showing')) return;
    v.addEventListener('loadedmetadata', function () { if (t0) v.currentTime = t0; v.playbackRate = rate; v.play(); }, { once: true });
    if (ordine === 'prima') { via(); parti(); }
    else if (ordine === 'insieme') { parti(); via(); }
    else { v.addEventListener('loadstart', via, { once: true }); parti(); }
  });
  v.play();
})();
</script>`;

const test = base.extend({
  youtube: async ({}, use) => {
    const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: YT, usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const servite = [];
    const srv = createServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      const u = new URL(req.url, 'https://x');
      if (u.pathname !== '/watch') { res.writeHead(404); res.end(); return; }
      servite.push(req.url);
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': "require-trusted-types-for 'script'" });
      res.end(lettore(u.searchParams));
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    await use({ url: (p) => `https://${YT}:${srv.address().port}${p}`, servite });
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  },
});

const leggi = (page) => page.evaluate(() => {
  const v = document.getElementById('v');
  return { ...window.__s, ora: performance.now(), velocita: v.playbackRate, adesso: v.currentTime, muto: v.muted, fermo: v.paused };
});
const dopoLaPubblicita = async (page) => {
  await expect.poll(async () => (await leggi(page)).durata, { timeout: 30_000 }).toBeGreaterThan(0);
  await page.waitForTimeout(2000);
  return leggi(page);
};

for (const ordine of ['prima', 'insieme', 'dopo']) {
  test(`r1 un video aperto dal secondo 10 parte da lì anche dopo una pubblicità veloce (${ordine})`, async ({ openTab, youtube }) => {
    const page = await openTab(youtube.url(`/watch?v=a&t=10&ordine=${ordine}`));
    const s = await dopoLaPubblicita(page);
    console.log(ordine, JSON.stringify(s));
    expect(s.durata).toBeLessThan(6_000);
    expect(s.adesso, 'il video è tornato indietro').toBeGreaterThan(10);
    expect(s).toMatchObject({ velocita: 1, muto: false, fermo: false });
  });
}

test('col blocco acceso una pubblicità che arriva lo stesso passa veloce, senza ricariche; la velocità scelta resta', async ({ app, openTab, youtube }) => {
  await app.evaluate(() => globalThis.__filoBloccoYouTube.impostaListePerTest(['www.youtube.com##+js(set, ytInitialPlayerResponse.adPlacements, undefined)']));
  const page = await openTab(youtube.url('/watch?v=b&rate=1.5'));
  const s = await dopoLaPubblicita(page);
  console.log('blocco', JSON.stringify(s));
  expect(s.durata).toBeLessThan(6_000);
  expect(s).toMatchObject({ velocita: 1.5, muto: false, fermo: false });
  await page.waitForTimeout(9000);
  expect(youtube.servite.length, 'la guardia non scambia la corsa per un blocco rotto').toBe(1);
  expect(await app.evaluate(() => globalThis.__filoBloccoYouTube.status().spente)).toBe(0);
  expect((await leggi(page)).adesso).toBeGreaterThan(12);
});
