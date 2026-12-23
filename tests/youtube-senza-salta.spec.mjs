// #2537 — una pubblicità di YouTube senza «Salta» passa in pochi secondi e in silenzio, poi il video va alla sua velocità.
// Il lettore è finto, servito in https sotto l'indirizzo di YouTube, ma il video suona davvero: qui si misura il tempo.

import { test as base, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:https';
import { certificato } from './helpers/immagineFirmata.mjs';

const YT = 'www.youtube.com';
const NOCOOKIE = 'www.youtube-nocookie.com';
base.use({
  hostInPiu: [YT, NOCOOKIE],
  // In https Chromium passerebbe dal proxy dell'ambiente, che il server locale non lo raggiunge.
  argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server', '--autoplay-policy=no-user-gesture-required'],
});

const PUB_S = 30;

// `staccata`: le pubblicità (due di fila) hanno un filmato loro, poi parte il video. `cucita`: pubblicità e video sono un
// flusso solo, come nell'inserimento lato server.
const lettore = (modo) => `<!doctype html><meta charset="utf-8"><title>Prova - YouTube</title>
<div id="movie_player" class="html5-video-player" style="position:relative;width:480px;height:270px">
  <video id="v" playsinline style="width:480px;height:270px"></video></div>
<script>
(function () {
  var p = document.getElementById('movie_player'), v = document.getElementById('v'), modo = ${JSON.stringify(modo)};
  var s = window.__s = { inizio: 0, durata: 0, posizione: 0, velocita: 0, viste: 0, velocitaPub: 0, picco: 0 };
  function wav(sec) {
    var sr = 8000, n = sr * sec, b = new ArrayBuffer(44 + n), d = new DataView(b), u = new Uint8Array(b, 44);
    var t = function (o, x) { for (var i = 0; i < x.length; i++) d.setUint8(o + i, x.charCodeAt(i)); };
    t(0, 'RIFF'); d.setUint32(4, 36 + n, true); t(8, 'WAVE'); t(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true);
    d.setUint16(22, 1, true); d.setUint32(24, sr, true); d.setUint32(28, sr, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true);
    t(36, 'data'); d.setUint32(40, n, true);
    for (var i = 0; i < n; i++) u[i] = 128 + 100 * Math.sin(i * 0.35);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  var ctx = new AudioContext(), an = ctx.createAnalyser(), dati = new Float32Array(2048);
  ctx.createMediaElementSource(v).connect(an); an.connect(ctx.destination);
  window.__volume = function () { an.getFloatTimeDomainData(dati); return Math.max.apply(null, Array.from(dati, Math.abs)); };
  function finePub() {
    p.classList.remove('ad-showing');
    s.durata = performance.now() - s.inizio;
    s.finita = performance.now();
    s.posizione = v.currentTime;
  }
  var pub = wav(${PUB_S}), video = modo === 'cucita' ? null : wav(60);
  p.classList.add('ad-showing');
  s.inizio = performance.now();
  v.muted = new URLSearchParams(location.search).has('muto');
  v.src = modo === 'cucita' ? wav(${PUB_S} + 60) : pub;
  v.addEventListener('ended', function () {
    if (!p.classList.contains('ad-showing')) return;
    s.viste++;
    if (s.viste < 2) { v.src = pub; v.play(); return; }
    finePub(); v.src = video; v.play();
  });
  (function giro() {
    if (p.classList.contains('ad-showing')) {
      s.velocitaPub = Math.max(s.velocitaPub, v.playbackRate);
      if (v.playbackRate > 8 && v.currentTime > 10) s.picco = Math.max(s.picco, window.__volume());
      if (modo === 'cucita' && v.currentTime >= ${PUB_S}) finePub();
    }
    setTimeout(giro, 20);
  })();
  v.play();
})();
</script>`;

const test = base.extend({
  youtube: async ({}, use) => {
    const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: YT, usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const srv = createServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      const u = new URL(req.url, 'https://x');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      if (u.pathname === '/articolo') {
        res.end(`<!doctype html><title>Articolo</title><p>articolo</p><iframe allow="autoplay" width="560" height="320" src="https://${NOCOOKIE}:${srv.address().port}/embed/x?modo=staccata"></iframe>`);
        return;
      }
      res.end(lettore(u.searchParams.get('modo') || 'staccata'));
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    await use((host, p) => `https://${host}:${srv.address().port}${p}`);
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  },
});

const impostazioni = (app, settings) => app.evaluate(async (_e, s) => globalThis.SN_HANDLE_MESSAGE({ type: 'update_settings', settings: s },
  { tab: { id: 1, url: 'filo://security/security.html' }, url: 'filo://security/security.html' }), settings);
const leggi = (dove) => dove.evaluate(() => {
  const v = document.getElementById('v');
  return { ...window.__s, ora: performance.now(),velocita: v.playbackRate, adesso: v.currentTime, fermo: v.paused, muto: v.muted, volume: window.__volume() };
});
const passata = async (dove, message) => {
  await expect.poll(async () => (await leggi(dove)).durata, { timeout: 20_000, message }).toBeGreaterThan(0);
  return leggi(dove);
};
const saltateOggi = (app) => app.evaluate(async () => {
  const s = await globalThis.SN_CONTATORI_MAIN.letto();
  return Object.values(s.ore || {}).reduce((n, o) => n + ((((o.homePagina || {}).automatismo_fatto) || {}).pubblicita_saltata || 0), 0);
});

test('due pubblicità di fila senza «Salta», un minuto in tutto, passano in pochi secondi e zitte; il video dopo va e si sente', async ({ app, openTab, youtube }) => {
  const page = await openTab(youtube(YT, '/watch?v=a&modo=staccata'));
  const s = await passata(page, 'la pubblicità è ancora lì');
  expect(s.durata, `un minuto di pubblicità in ${Math.round(s.durata)} ms`).toBeLessThan(10_000);
  expect(s.picco, 'la pubblicità veloce si sente').toBeLessThan(0.01);
  await expect.poll(async () => (await leggi(page)).adesso, { timeout: 5_000 }).toBeGreaterThan(1);
  const dopo = await leggi(page);
  expect(dopo).toMatchObject({ velocita: 1, fermo: false, muto: false });
  await expect.poll(async () => (await leggi(page)).volume, { timeout: 5_000, message: 'il video è rimasto muto' }).toBeGreaterThan(0.1);
  await expect.poll(() => saltateOggi(app), { timeout: 5_000 }).toBe(1);
});

test('la pubblicità cucita nel flusso del video: finita lei il video riparte dal suo inizio, a velocità normale', async ({ openTab, youtube }) => {
  const page = await openTab(youtube(YT, '/watch?v=b&modo=cucita&muto'));
  const s = await passata(page, 'la pubblicità è ancora lì');
  expect(s.durata).toBeLessThan(6_000);
  await page.waitForTimeout(1000);
  const dopo = await leggi(page);
  expect(dopo.velocita).toBe(1);
  expect(dopo.muto, 'il video che l\'utente teneva muto resta muto').toBe(true);
  // Il video vero si vede dall'inizio: niente dei suoi primi secondi è passato veloce.
  const trascorsi = (dopo.ora - s.finita) / 1000;
  expect(dopo.adesso - s.posizione, `in ${trascorsi} s`).toBeLessThan(trascorsi + 0.5);
  expect(dopo.adesso).toBeGreaterThan(s.posizione);
});

test('anche nel video di YouTube incorporato in un altro sito', async ({ openTab, youtube }) => {
  const page = await openTab(youtube('sito-pubblico.test', '/articolo'));
  const dentro = () => page.frames().find((f) => f.url().includes('/embed/x'));
  await expect.poll(() => !!dentro(), { timeout: 10_000 }).toBe(true);
  await dentro().waitForFunction(() => !!window.__s);
  expect((await passata(dentro(), 'la pubblicità incorporata è ancora lì')).durata).toBeLessThan(10_000);
});

test('spento «Salta le pubblicità dei video», o fuori da YouTube, la velocità non si tocca; spento a metà torna normale', async ({ app, openTab, youtube }) => {
  const altrove = await openTab(youtube('sito-pubblico.test', '/watch?modo=staccata'));
  await altrove.waitForTimeout(2500);
  expect(await leggi(altrove)).toMatchObject({ velocitaPub: 1, durata: 0 });

  const page = await openTab(youtube(YT, '/watch?v=c&modo=cucita'));
  await expect.poll(async () => (await leggi(page)).velocita, { timeout: 5_000, intervals: [50] }).toBe(16);
  await impostazioni(app, { security: { adSkip: { enabled: false } } });
  await expect.poll(async () => (await leggi(page)).velocita, { timeout: 5_000, intervals: [50] }).toBe(1);
  expect((await leggi(page)).muto, 'l\'audio torna').toBe(false);

  await page.goto(youtube(YT, '/watch?v=d&modo=staccata'));
  await page.waitForTimeout(2500);
  expect(await leggi(page)).toMatchObject({ velocitaPub: 1, durata: 0 });
});
