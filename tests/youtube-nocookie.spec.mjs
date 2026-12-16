// #755 / #755.1 — i video di YouTube dentro gli altri siti partono direttamente verso youtube-nocookie.com, una volta
// sola, con la provenienza; anche quelli comandati dai pulsanti del sito. YouTube vero dal contenitore non si raggiunge:
// youtube.com e youtube-nocookie.com sono un server finto in https (host-resolver-rules), che tiene il registro delle
// richieste. La riproduzione vera di un video non si prova da qui.

import { test, expect } from './fixtures/electron.mjs';
import { createServer as createHttpsServer } from 'node:https';
import { certificato } from './helpers/immagineFirmata.mjs';

const YT = 'www.youtube.com';
const NC = 'www.youtube-nocookie.com';

test.use({
  hostInPiu: [YT, NC],
  // In https Chromium passerebbe dal proxy dell'ambiente, che il server locale non lo raggiunge.
  argomentiInPiu: ['--ignore-certificate-errors', '--no-proxy-server'],
});

// Il lettore finto: risponde ai messaggi dell'API di YouTube come quello vero (listening → onReady, command →
// onStateChange) verso l'origine che la pagina gli ha dato; dice se può andare a schermo intero (permessi di allow).
const LETTORE = `<!doctype html><meta charset="utf-8"><title>lettore</title><body style="background:#222"><script>
window.__schermoIntero = document.fullscreenEnabled;
var q = new URLSearchParams(location.search), dest = q.get('origin') || '*', id = null;
addEventListener('message', function (e) {
  var d; try { d = JSON.parse(e.data); } catch (_) { return; }
  if (d.event === 'listening') { id = d.id; parent.postMessage(JSON.stringify({ event: 'onReady', id: id, channel: 'widget' }), dest); }
  if (d.event === 'command') {
    var st = d.func === 'playVideo' ? 1 : d.func === 'pauseVideo' ? 2 : -1;
    parent.postMessage(JSON.stringify({ event: 'onStateChange', info: st, id: id, channel: 'widget' }), dest);
  }
});
</script></body>`;

const fixture = test.extend({
  youtube: async ({}, use) => {
    const { der, privateKey } = certificato({ organizzazione: 'Filo test', nomeComune: YT, usi: [] });
    const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
    const registro = [];
    const srv = createHttpsServer({ key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert }, (req, res) => {
      const host = String(req.headers.host || '').split(':')[0];
      registro.push({ host, url: req.url, referer: req.headers.referer || null });
      if (!/^\/embed\//.test(req.url)) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(LETTORE);
    });
    await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    const porta = srv.address().port;
    const embed = (id, q = '') => `https://${YT}:${porta}/embed/${id}${q}`;
    // Le richieste di un video: chi le ha ricevute, con che indirizzo e che provenienza.
    const di = (id) => registro.filter((r) => r.url.startsWith(`/embed/${id}`));
    await use({ porta, embed, registro, di, origineYT: `https://${YT}:${porta}` });
    try { srv.closeAllConnections?.(); } catch (_) {}
    await new Promise((r) => srv.close(r));
  },
});

async function setMode(openTab, mode) {
  const sec = await openTab('filo://security/');
  await sec.waitForSelector('input[name="cookie-mode"]', { timeout: 8_000 });
  await sec.locator(`input[name="cookie-mode"][value="${mode}"]`).check();
  await expect(sec.locator('#savedHint')).toHaveClass(/sn-show/, { timeout: 4_000 });
}

// Un riquadro di un altro sito vive in un suo processo: lo si legge dal main, che i frame li vede tutti.
const nelRiquadro = (app, pezzo, codice) => app.evaluate(async ({ webContents }, [p, c]) => {
  for (const wc of webContents.getAllWebContents()) {
    const f = wc.mainFrame.framesInSubtree.find((x) => x.url.includes(p));
    if (f) return f.executeJavaScript(c).catch((e) => `errore: ${e.message}`);
  }
  return null;
}, [pezzo, codice]);

// I cinque modi in cui un video arriva in un sito, più uno che non vuole mandare la provenienza.
function articolo({ testServer, youtube }) {
  const annidato = testServer.html(`<!doctype html><title>dentro</title><iframe src="${youtube.embed('ccc')}"></iframe>`, { pubblico: true });
  return testServer.html(`<!doctype html><title>Articolo</title>
<iframe id="a" width="320" height="180" src="${youtube.embed('aaa', '?start=30&rel=0')}"></iframe>
<iframe id="c" width="360" height="220" src="${annidato}"></iframe>
<iframe id="d" width="320" height="180" src="${youtube.embed('ddd', '?si=xyz')}" title="YouTube video player" frameborder="0"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
  referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
<iframe id="f" width="320" height="180" referrerpolicy="no-referrer" src="${youtube.embed('fff')}"></iframe>
<div style="height:3000px"></div>
<iframe id="b" width="320" height="180" data-src="${youtube.embed('bbb', '?start=7')}"></iframe>
<script>
  new IntersectionObserver(function (voci, io) {
    voci.forEach(function (v) { if (v.isIntersecting) { v.target.src = v.target.dataset.src; io.unobserve(v.target); } });
  }).observe(document.getElementById('b'));
  addEventListener('load', function () {
    setTimeout(function () {
      var f = document.createElement('iframe');
      f.id = 'e';
      f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      f.src = ${JSON.stringify(youtube.embed('eee', '?start=5'))};
      document.body.insertBefore(f, document.body.firstChild);
    }, 200);
  });
</script>`);
}

async function caricaArticolo({ app, openTab, testServer, youtube }) {
  const url = articolo({ testServer, youtube });
  const page = await openTab(url);
  await page.waitForFunction(() => !!document.getElementById('e'), null, { timeout: 10_000 });
  await page.evaluate(() => document.getElementById('b').scrollIntoView());
  return { page, origine: new URL(url).origin };
}

const IDS = ['aaa', 'bbb', 'ccc', 'ddd', 'eee', 'fff'];

async function aspettaTutti(youtube) {
  await expect.poll(() => IDS.filter((id) => youtube.di(id).length > 0), { timeout: 15_000 }).toEqual(IDS);
  // Un secondo caricamento arriverebbe dopo il primo: si lascia il tempo di vederlo.
  await new Promise((r) => setTimeout(r, 1500));
}

function deviati(youtube, origine) {
  for (const id of IDS) {
    const r = youtube.di(id);
    expect(r.map((x) => x.host), `${id}: una richiesta sola, a youtube-nocookie`).toEqual([NC]);
  }
  expect(youtube.registro.filter((r) => r.host === YT), 'nessuna richiesta a youtube.com').toEqual([]);
  expect(youtube.di('aaa')[0].url).toBe('/embed/aaa?start=30&rel=0');
  expect(youtube.di('bbb')[0].url).toBe('/embed/bbb?start=7');
  expect(youtube.di('ddd')[0].url).toBe('/embed/ddd?si=xyz');
  expect(youtube.di('eee')[0].url).toBe('/embed/eee?start=5');
  for (const id of ['aaa', 'ddd', 'bbb', 'eee']) expect(youtube.di(id)[0].referer, `${id}: la provenienza`).toBe(`${origine}/`);
  expect(youtube.di('ccc')[0].referer, 'annidato: la provenienza è il sito che lo contiene').toMatch(/^http:\/\/sito-pubblico\.test:\d+\/$/);
  expect(youtube.di('fff')[0].referer, 'no-referrer: il sito non la manda, e nemmeno Filo').toBe(null);
}

fixture('Automatico: ogni video parte una volta sola verso youtube-nocookie, con query e provenienza', async ({ app, openTab, testServer, youtube }) => {
  const { page, origine } = await caricaArticolo({ app, openTab, testServer, youtube });
  await aspettaTutti(youtube);
  deviati(youtube, origine);
  // Quello già nell'HTML lo devia la rete: la pagina non lo riscrive, e quindi non lo ricarica.
  expect(await page.evaluate(() => document.getElementById('a').getAttribute('src'))).toContain(`${YT}:`);
  // Quello aggiunto dopo parte già sull'indirizzo nuovo, e il lettore ha i permessi che la pagina gli ha dato.
  expect(await page.evaluate(() => document.getElementById('e').src)).toContain(`${NC}:`);
  await expect.poll(() => nelRiquadro(app, '/embed/eee', 'window.__schermoIntero'), { timeout: 8_000 }).toBe(true);
});

fixture('Privacy: anche qui i video partono deviati', async ({ app, openTab, testServer, youtube }) => {
  await setMode(openTab, 'privacy');
  const { origine } = await caricaArticolo({ app, openTab, testServer, youtube });
  await aspettaTutti(youtube);
  deviati(youtube, origine);
});

fixture('Manuale: niente cambia; tornando ad Automatico la deviazione riparte senza riavvio', async ({ app, openTab, testServer, youtube }) => {
  await setMode(openTab, 'manual');
  const { page } = await caricaArticolo({ app, openTab, testServer, youtube });
  await aspettaTutti(youtube);
  for (const id of IDS) expect(youtube.di(id).map((x) => x.host), `${id}: resta su youtube.com`).toEqual([YT]);
  expect(youtube.registro.filter((r) => r.host === NC)).toEqual([]);
  expect(await page.evaluate(() => document.getElementById('e').src)).toContain(`${YT}:`);

  await setMode(openTab, 'default');
  youtube.registro.length = 0;
  const { origine } = await caricaArticolo({ app, openTab, testServer, youtube });
  await aspettaTutti(youtube);
  deviati(youtube, origine);
});

// La pagina comanda il lettore come fa l'API di YouTube: scrive a www.youtube.com e accetta solo le risposte che ne
// arrivano, dal riquadro del lettore.
const API = `
  window.__lettori = {};
  window.comanda = function (el, host) {
    var stato = { stati: [], pronto: false }, id = el.id;
    window.__lettori[id] = stato;
    var manda = function (o) { o.id = id; o.channel = 'widget'; el.contentWindow.postMessage(JSON.stringify(o), host); };
    var t = setInterval(function () { manda({ event: 'listening' }); }, 150);
    addEventListener('message', function (e) {
      if (e.origin !== host || e.source !== el.contentWindow) return;
      var d; try { d = JSON.parse(e.data); } catch (_) { return; }
      if (d.id !== id) return;
      if (d.event === 'onReady' && !stato.pronto) { stato.pronto = true; clearInterval(t); manda({ event: 'command', func: 'playVideo', args: [] }); }
      if (d.event === 'onStateChange') stato.stati.push(d.info);
    });
    stato.pausa = function () { manda({ event: 'command', func: 'pauseVideo', args: [] }); };
  };
  window.nuovoLettore = function (id, src, host) {
    var f = document.createElement('iframe');
    f.id = id; f.width = 320; f.height = 180;
    f.setAttribute('src', src);
    document.body.appendChild(f);
    comanda(f, host);
  };`;

fixture('#755.1: i lettori comandati dal sito sono deviati, e play, pausa ed eventi arrivano', async ({ app, openTab, testServer, youtube }) => {
  const url = testServer.html('<!doctype html><title>Notizie</title>');
  const origine = new URL(url).origin;
  const q = `?enablejsapi=1&origin=${encodeURIComponent(origine)}`;
  const pagina = testServer.html(`<!doctype html><title>Notizie</title>
<iframe id="ggg" width="320" height="180" src="${youtube.embed('ggg', q)}"></iframe>
<script>${API}
  comanda(document.getElementById('ggg'), ${JSON.stringify(youtube.origineYT)});
  addEventListener('load', function () { nuovoLettore('hhh', ${JSON.stringify(youtube.embed('hhh', q))}, ${JSON.stringify(youtube.origineYT)}); });
</script>`);
  const page = await openTab(pagina);
  for (const id of ['ggg', 'hhh']) {
    await expect.poll(() => page.evaluate((x) => (window.__lettori[x] || {}).stati, id), { timeout: 10_000, message: `${id}: il play arriva e l'evento torna` }).toEqual([1]);
    await page.evaluate((x) => window.__lettori[x].pausa(), id);
    await expect.poll(() => page.evaluate((x) => window.__lettori[x].stati, id), { timeout: 5_000 }).toEqual([1, 2]);
    expect(youtube.di(id).map((x) => x.host), `${id}: solo youtube-nocookie`).toEqual([NC]);
    expect(youtube.di(id)[0].url).toBe(`/embed/${id}${q}`);
  }
  expect(youtube.registro.filter((r) => r.host === YT)).toEqual([]);
});

fixture('#755.1: dove la pagina non ha l\'adattamento il lettore comandato resta su youtube.com, e funziona', async ({ app, openTab, testServer, youtube }) => {
  // Aperta in Manuale e passata ad Automatico senza ricaricarla: il canale della pagina è quello di prima.
  await setMode(openTab, 'manual');
  const pagina = testServer.html(`<!doctype html><title>Statistiche</title><script>${API}</script>`);
  const origine = new URL(pagina).origin;
  const q = `?enablejsapi=1&origin=${encodeURIComponent(origine)}`;
  const page = await openTab(pagina);
  await setMode(openTab, 'default');
  await page.evaluate(([src, host, libero]) => {
    nuovoLettore('kkk', src, host);
    const f = document.createElement('iframe');
    f.src = libero;
    document.body.appendChild(f);
  }, [youtube.embed('kkk', q), youtube.origineYT, youtube.embed('lll')]);
  await expect.poll(() => page.evaluate(() => (window.__lettori.kkk || {}).stati), { timeout: 10_000 }).toEqual([1]);
  expect(youtube.di('kkk').map((x) => x.host), 'il lettore comandato resta su youtube.com').toEqual([YT]);
  await expect.poll(() => youtube.di('lll').map((x) => x.host), { timeout: 8_000, message: 'quello non comandato è deviato' }).toEqual([NC]);
});
