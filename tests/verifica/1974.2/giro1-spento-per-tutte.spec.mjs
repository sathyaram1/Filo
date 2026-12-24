// #1974.2 giro 1 — la richiesta coi passi dell'utente (video che restano fermi, uno per scheda) su un lettore finto sotto
// l'indirizzo di YouTube; e cosa succede alle altre schede quando il blocco si spegne per tutte.

import { test, expect } from '../../fixtures/electron.mjs';
import { createServer } from 'node:https';
import { certificato } from '../../helpers/immagineFirmata.mjs';

const YT = 'www.youtube.com';
const NOCOOKIE = 'www.youtube-nocookie.com';
test.use({ hostInPiu: [YT, NOCOOKIE], argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server'] });
test.setTimeout(120_000);
test.describe.configure({ retries: 0 });

const RISPOSTA = { playabilityStatus: { status: 'OK' }, adPlacements: [{ adPlacementRenderer: {} }], adSlots: [{ adSlotRenderer: {} }], videoDetails: { videoId: 'abc' } };
const REGOLE = [
  'www.youtube.com,youtube-nocookie.com##+js(set, ytInitialPlayerResponse.adPlacements, undefined)',
  'www.youtube.com,youtube-nocookie.com##+js(set, ytInitialPlayerResponse.adSlots, undefined)',
].join('\n');

// `fermo`: senza pubblicità il video non parte mai. `pronto`: il video c'è ma nessuno l'ha avviato. `ok`: parte.
const lettore = (modo) => `<!doctype html><title>Prova - YouTube</title>
<script>var ytInitialPlayerResponse = ${JSON.stringify(RISPOSTA)};</script>
<div id="movie_player"><video id="v" muted playsinline style="width:320px;height:180px"></video></div>
<script>
// La casella dei commenti di YouTube: testo modificabile che nasce da script, che un ricaricamento non rimette.
var casella = document.createElement('div');
casella.id = 'commento'; casella.contentEditable = 'true'; casella.style.cssText = 'min-height:40px;border:1px solid';
document.body.appendChild(casella);
(function () {
  var r = ytInitialPlayerResponse, modo = ${JSON.stringify(modo)};
  window.__pubblicita = !!((r.adPlacements && r.adPlacements.length) || (r.adSlots && r.adSlots.length));
  function wav(sec) {
    var sr = 8000, n = sr * sec, b = new ArrayBuffer(44 + n), d = new DataView(b);
    var s = function (o, t) { for (var i = 0; i < t.length; i++) d.setUint8(o + i, t.charCodeAt(i)); };
    s(0, 'RIFF'); d.setUint32(4, 36 + n, true); s(8, 'WAVE'); s(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true);
    d.setUint16(22, 1, true); d.setUint32(24, sr, true); d.setUint32(28, sr, true); d.setUint16(32, 1, true); d.setUint16(34, 8, true);
    s(36, 'data'); d.setUint32(40, n, true); new Uint8Array(b, 44).fill(128);
    return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
  }
  var v = document.getElementById('v');
  if (!window.__pubblicita && modo === 'fermo') { v.play().catch(function () {}); return; }
  if (modo !== 'pronto') v.addEventListener('loadedmetadata', function () { v.play().catch(function () {}); }, { once: true });
  v.src = wav(90);
})();
</script>`;

async function siti(t) {
  const visite = [];
  const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: YT, usi: [] });
  const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  const server = createServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
    const u = new URL(req.url, 'http://x');
    visite.push(u.pathname + u.search);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (u.pathname === '/articolo') {
      return res.end(`<title>Articolo</title><p>articolo con due video</p>
<iframe width="400" height="260" allow="autoplay" src="https://${NOCOOKIE}:${porta}/embed/guardato?modo=ok"></iframe>
<iframe width="400" height="260" src="https://${NOCOOKIE}:${porta}/embed/nonaperto?modo=pronto"></iframe>`);
    }
    res.end(lettore(u.searchParams.get('modo') || 'ok'));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const porta = server.address().port;
  t.chiudi = () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
  return {
    url: (p) => `https://${YT}:${porta}${p}`,
    articolo: `https://sito-pubblico.test:${porta}/articolo`,
    quante: (inizio) => visite.filter((x) => x.startsWith(inizio)).length,
  };
}

const liste = (app, testo) => app.evaluate((_e, x) => globalThis.__filoBloccoYouTube.impostaListePerTest(x), testo);
const stato = (app) => app.evaluate(() => globalThis.__filoBloccoYouTube.status());
const secondi = (page) => page.evaluate(() => document.getElementById('v').currentTime);
const rompi = async (s, openTab, id) => {
  await openTab(s.url(`/watch?v=${id}&modo=fermo`));
  await expect.poll(() => s.quante(`/watch?v=${id}`), { timeout: 15_000, message: 'la scheda col video fermo si ricarica' }).toBe(2);
};

test('un video per scheda, tutti fermi: aspettano le prime due, dalla terza partono subito; lo spegnimento resta su disco', async ({ app, openTab }, t) => {
  const s = await siti(t);
  try {
    await liste(app, REGOLE);
    await rompi(s, openTab, 'uno');
    expect((await stato(app)).perTutte).toBe(false);
    await rompi(s, openTab, 'due');
    await expect.poll(async () => (await stato(app)).perTutte, { timeout: 5_000 }).toBe(true);
    for (const id of ['tre', 'quattro', 'cinque']) {
      const da = Date.now();
      const p = await openTab(s.url(`/watch?v=${id}&modo=fermo`));
      await expect.poll(() => secondi(p), { timeout: 5_000, message: `il video «${id}» parte subito` }).toBeGreaterThan(0.2);
      console.log(`scheda ${id}: video partito in ${Date.now() - da} ms`);
      await p.waitForTimeout(500);
      expect(s.quante(`/watch?v=${id}`), 'nessuna ricarica').toBe(1);
    }
    const suDisco = await app.evaluate(async ({ app: a }) => {
      const fs = process.getBuiltinModule('node:fs');
      return JSON.parse(fs.readFileSync(`${a.getPath('userData')}/adblock/youtube.json`, 'utf8'));
    });
    expect(suDisco.versioneSpenta).toBe((await stato(app)).versione);
    expect(suDisco.insieme.regole.length, 'le regole restano sul computer').toBeGreaterThan(0);
  } finally { await t.chiudi(); }
});

test('r1 un articolo con un video che si sta guardando e uno mai avviato: spegnendo per tutte, quello guardato non riparte da capo', async ({ app, openTab }, t) => {
  const s = await siti(t);
  try {
    await liste(app, REGOLE);
    await openTab(s.articolo);
    await new Promise((r) => setTimeout(r, 6000));
    expect(s.quante('/embed/guardato')).toBe(1);
    await rompi(s, openTab, 'uno');
    expect(s.quante('/embed/guardato'), 'fin qui nessuno lo tocca').toBe(1);
    await rompi(s, openTab, 'due');
    await new Promise((r) => setTimeout(r, 3000));
    expect(s.quante('/embed/guardato'), 'il video guardato è ripartito da capo').toBe(1);
  } finally { await t.chiudi(); }
});

test('r1 una scheda col video non ancora avviato e un commento a metà: spegnendo per tutte, il commento resta', async ({ app, openTab }, t) => {
  const s = await siti(t);
  try {
    await liste(app, REGOLE);
    const scrive = await openTab(s.url('/watch?v=scrive&modo=pronto'));
    await scrive.click('#commento');
    await scrive.keyboard.type('un commento lungo scritto a metà');
    await rompi(s, openTab, 'uno');
    await rompi(s, openTab, 'due');
    await new Promise((r) => setTimeout(r, 3000));
    expect(await scrive.evaluate(() => document.getElementById('commento').value), 'il commento a metà è sparito').toBe('un commento lungo scritto a metà');
    expect(s.quante('/watch?v=scrive')).toBe(1);
  } finally { await t.chiudi(); }
});
