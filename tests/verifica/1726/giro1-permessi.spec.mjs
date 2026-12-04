// Verifica #1726 giro 1: nei riquadri arrivati (stesso sito, srcdoc, toccati) i permessi mai decisi si leggono «da
// chiedere»; lo schermo chiesto alla vecchia da riquadri e dalla finestra Picture-in-Picture non fa morire la scheda.

import { test, expect, _electron as electron } from '@playwright/test';
import { rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { argomentiScala } from '../../helpers/scala.mjs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SOLO_AUDIO = `{ audio: { mandatory: { chromeMediaSource: 'desktop' } }, video: false }`;
const NOMI = ['camera', 'microphone', 'geolocation', 'notifications'];
const ATTESI = 'camera=prompt,microphone=prompt,geolocation=prompt,notifications=prompt,Notification=default';

// Lo script che legge i permessi nella finestra `w` (stringa JS), restituendo una riga.
const LEGGI = (w) => `(async () => {
  const r = await Promise.all(${JSON.stringify(NOMI)}.map((n) => ${w}.navigator.permissions.query({ name: n }).then((s) => n + '=' + s.state, (e) => n + '=!' + e.name)));
  return r.join(',') + ',Notification=' + ${w}.Notification.permission;
})()`;

const INNER = `<!doctype html><meta charset="utf-8"><body><p id="dentro">dentro</p><script>
  ${LEGGI('window')}.then((x) => fetch('/esito?m=' + encodeURIComponent('proprio:' + x)));
</script></body>`;

const PAGINA = `<!doctype html><meta charset="utf-8"><title>Modulo</title>
<textarea id="nota" style="position:fixed;top:20px;left:20px;width:300px;height:60px"></textarea>
<button id="vai" style="position:fixed;top:120px;left:20px">Vai</button>
<div id="box" style="position:fixed;top:160px;left:20px"></div>
<script>
  const m = (x) => fetch('/esito?m=' + encodeURIComponent(x));
  document.getElementById('vai').addEventListener('click', () => {
    let p;
    try { p = Promise.resolve(window.__azione()); } catch (e) { p = Promise.reject(e); }
    p.then((x) => m(String(x)), (e) => m(e && e.name));
  });
</script>`;

const esiti = [];
let server;
let origine;
test.beforeAll(async () => {
  server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname === '/esito') { esiti.push(u.searchParams.get('m')); res.end('ok'); return; }
    if (u.pathname === '/lento') { const t = setTimeout(() => { try { res.end('x'); } catch (_) {} }, 30_000); t.unref?.(); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    if (u.pathname === '/riquadro') {
      const d = Number(u.searchParams.get('d') || 0);
      setTimeout(() => res.end(INNER), d);
      return;
    }
    res.end(PAGINA);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  origine = `http://127.0.0.1:${server.address().port}`;
});
test.afterAll(async () => {
  try { server.closeAllConnections?.(); } catch (_) {}
  await new Promise((ok) => server.close(ok));
});

let app;
let shell;
let userData;
test.beforeEach(async () => {
  esiti.length = 0;
  userData = cartellaTemporanea('filo-verifica-1726-');
  app = await electron.launch({
    args: [...argomentiScala, '--use-fake-device-for-media-stream', '.'],
    cwd: APP_ROOT,
    env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
  });
  shell = await primaFinestra(app);
  await shell.waitForLoadState('domcontentloaded');
});
test.afterEach(async () => {
  await chiudiApp(app);
  try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
});

const paginaDi = (base) => app.windows().find((w) => w.url().startsWith(base) && !w.url().includes('/riquadro'));
const barra = () => shell.locator('#permesso-bar');

async function apri() {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), `${origine}/modulo`);
  await expect.poll(() => Boolean(paginaDi(origine)), { timeout: 10_000 }).toBe(true);
  const p = paginaDi(origine);
  await p.waitForLoadState('load');
  return p;
}

async function alClic(p, azione) {
  await p.evaluate((codice) => { window.__azione = new Function(`return (async () => { ${codice} })()`); }, azione);
  await p.locator('#vai').click();
}

// Si accetta sia la domanda di Filo (si sceglie lo schermo: al sito arriva un no) sia un no diretto.
async function restaViva(p, cosa) {
  const fine = Date.now() + 10_000;
  while (Date.now() < fine && !esiti.length) {
    if (await barra().isVisible().catch(() => false)) {
      const fonte = barra().locator('.permesso-fonte[data-tipo="schermo"]');
      if (await fonte.isEnabled().catch(() => false)) { await fonte.click().catch(() => {}); }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  await new Promise((r) => setTimeout(r, 1500));
  expect(paginaDi(origine), `${cosa}: la scheda è ancora il sito, non la pagina d'errore`).toBeTruthy();
  expect(await p.evaluate(() => document.querySelector('#nota').value), cosa).toBe('appunti da non perdere');
}

const CASI_PERMESSI = {
  'stesso sito arrivato': `const f = document.createElement('iframe'); f.src = '/riquadro'; document.getElementById('box').append(f);
    await new Promise((ok) => f.addEventListener('load', ok, { once: true })); const w = window.frames[window.frames.length - 1];`,
  'stesso sito toccato mentre carica, poi arrivato': `const f = document.createElement('iframe'); f.src = '/riquadro?d=700'; document.getElementById('box').append(f);
    void f.contentWindow.document; await new Promise((ok) => f.addEventListener('load', ok, { once: true })); await new Promise((ok) => setTimeout(ok, 1500));
    const w = window.frames[window.frames.length - 1];`,
  'srcdoc arrivato': `const f = document.createElement('iframe'); f.srcdoc = '<p>ciao</p>'; document.getElementById('box').append(f);
    await new Promise((ok) => f.addEventListener('load', ok, { once: true })); const w = window.frames[window.frames.length - 1];`,
};

for (const [nome, prepara] of Object.entries(CASI_PERMESSI)) {
  test(`permessi mai decisi letti dal riquadro ${nome}: «da chiedere» per tutti`, async () => {
    test.setTimeout(60_000);
    const p = await apri();
    await alClic(p, `${prepara} return 'riquadro:' + await ${LEGGI('w')};`);
    await expect.poll(() => esiti.find((x) => x.startsWith('riquadro:')), { timeout: 15_000 }).toBe(`riquadro:${ATTESI}`);
    if (nome.startsWith('stesso sito')) {
      await expect.poll(() => esiti.filter((x) => x.startsWith('proprio:')), { timeout: 10_000 }).toEqual([`proprio:${ATTESI}`]);
    }
  });
}

const CASI_SCHERMO = {
  'stesso sito arrivato, preso per indice': `const f = document.createElement('iframe'); f.src = '/riquadro'; document.getElementById('box').append(f);
    await new Promise((ok) => f.addEventListener('load', ok, { once: true })); const w = window.frames[window.frames.length - 1];`,
  'srcdoc arrivato, preso per indice': `const f = document.createElement('iframe'); f.srcdoc = '<p>ciao</p>'; document.getElementById('box').append(f);
    await new Promise((ok) => f.addEventListener('load', ok, { once: true })); const w = window.frames[window.frames.length - 1];`,
  // Il riquadro nella radice ombra chiusa non conta in window.frames: lo si prende dal suo elemento.
  'vuoto in radice ombra chiusa mentre un altro dello stesso sito è in arrivo': `const l = document.createElement('iframe'); l.src = '/lento'; document.getElementById('box').append(l);
    const h = document.createElement('div'); document.body.appendChild(h); const g = document.createElement('iframe'); h.attachShadow({ mode: 'closed' }).appendChild(g);
    const w = g.contentWindow;`,
  'vuoto preso per indice mentre uno dello stesso sito è toccato e in arrivo': `const l = document.createElement('iframe'); l.src = '/lento'; document.getElementById('box').append(l);
    void l.contentWindow.document; document.body.appendChild(document.createElement('iframe')); const w = window.frames[window.frames.length - 1];`,
};

for (const [nome, prepara] of Object.entries(CASI_SCHERMO)) {
  test(`audio del computer alla vecchia dal riquadro ${nome}: la scheda resta e il testo pure`, async () => {
    test.setTimeout(60_000);
    const p = await apri();
    await p.locator('#nota').fill('appunti da non perdere');
    await alClic(p, `${prepara} const s = await w.MediaDevices.prototype.getUserMedia.call(navigator.mediaDevices, ${SOLO_AUDIO}); return s.getTracks().length;`);
    await restaViva(p, nome);
  });
}

const OMBRA = `const h = document.createElement('div'); document.body.appendChild(h); const g = document.createElement('iframe'); h.attachShadow({ mode: 'closed' }).appendChild(g);`;
const LENTO = `const l = document.createElement('iframe'); l.src = '/lento'; document.getElementById('box').append(l);`;
const DIAG_OMBRA = {
  'conta ombra sola': `${OMBRA} return 'n:' + window.frames.length + ':' + (window.frames[window.frames.length - 1] === g.contentWindow);`,
  'ombra presa con contentWindow mentre uno è in arrivo': `${LENTO} ${OMBRA} const w = g.contentWindow; const s = await w.MediaDevices.prototype.getUserMedia.call(navigator.mediaDevices, ${SOLO_AUDIO}); return s.getTracks().length;`,
  'ombra prima, poi uno in arrivo, ombra per indice 0': `${OMBRA} ${LENTO} const w = window.frames[0]; const s = await w.MediaDevices.prototype.getUserMedia.call(navigator.mediaDevices, ${SOLO_AUDIO}); return 'idx0:' + s.getTracks().length;`,
};
for (const [nome, codice] of Object.entries(DIAG_OMBRA)) {
  test(`DIAG ${nome}`, async () => {
    test.setTimeout(90_000);
    const p = await apri();
    await p.locator('#nota').fill('appunti da non perdere');
    await alClic(p, codice);
    await restaViva(p, nome);
    console.log(nome, JSON.stringify(esiti));
  });
}

test('DIAG pip', async () => {
  test.setTimeout(90_000);
  const p = await apri();
  await p.locator('#nota').fill('appunti da non perdere');
  await p.evaluate(() => { window.__azione = async () => { try { const w = await documentPictureInPicture.requestWindow({ width: 300, height: 200 }); window.__pip = w; return 'pip-aperta:' + typeof w.navigator.mediaDevices; } catch (e) { return 'rifiuto:' + String(e && e.name) + ':' + String(e && e.message) + ':' + String(e); } }; });
  const stato = () => app.evaluate(({ webContents }) => webContents.getAllWebContents().filter((w) => !w.getURL().startsWith('data:')).map((w) => `${w.getType()}|${w.getURL()}|crashed=${w.isCrashed()}`).join('\n'));
  const gesto = (codice) => app.evaluate(({ webContents }, { u, codice: c }) => {
    const wc = webContents.getAllWebContents().find((w) => w.getURL().startsWith(u));
    return wc.executeJavaScript(c, true).then((x) => 'ok:' + x, (e) => 'err:' + (e && e.message));
  }, { u: origine, codice });
  console.log('apertura', await Promise.race([gesto('window.__azione()'), new Promise((r) => setTimeout(() => r('APPESA dopo 8s'), 8000))]));
  console.log('vive?', await Promise.race([p.evaluate(() => 'si'), new Promise((r) => setTimeout(() => r('NON RISPONDE'), 4000))]));
  console.log('dopo\n' + await stato());
  const r = await Promise.race([gesto(`(async () => { const w = window.__pip; const s = await w.navigator.mediaDevices.getUserMedia(${SOLO_AUDIO}); return s.getTracks().length; })()`),
    new Promise((ok) => setTimeout(() => ok('APPESA dopo 8s'), 8000))]);
  console.log('audio', r);
  console.log('vive dopo audio?', await Promise.race([p.evaluate(() => document.querySelector('#nota').value), new Promise((ok) => setTimeout(() => ok('NON RISPONDE'), 4000))]));
  console.log('fine\n' + await stato());
});

test('finestra Picture-in-Picture di documento: l\'audio del computer chiesto alla vecchia non fa morire la scheda, e i permessi sono «da chiedere»', async () => {
  test.setTimeout(60_000);
  const p = await apri();
  const api = await p.evaluate(() => typeof window.documentPictureInPicture);
  test.skip(api === 'undefined', 'documentPictureInPicture non esposta da questa versione di Electron');
  await p.locator('#nota').fill('appunti da non perdere');
  await alClic(p, `const w = await documentPictureInPicture.requestWindow({ width: 300, height: 200 }); window.__pip = w;
    return 'pip:' + await ${LEGGI('w')};`);
  await expect.poll(() => esiti.find((x) => x.startsWith('pip:') || !x.includes('=')), { timeout: 15_000 }).toBe(`pip:${ATTESI}`);
  esiti.length = 0;
  await alClic(p, `const w = window.__pip && !window.__pip.closed ? window.__pip : await documentPictureInPicture.requestWindow();
    const s = await w.navigator.mediaDevices.getUserMedia(${SOLO_AUDIO}); return s.getTracks().length;`);
  await restaViva(p, 'pip, sua funzione');
  esiti.length = 0;
  await alClic(p, `const w = window.__pip && !window.__pip.closed ? window.__pip : await documentPictureInPicture.requestWindow();
    const s = await w.MediaDevices.prototype.getUserMedia.call(navigator.mediaDevices, ${SOLO_AUDIO}); return s.getTracks().length;`);
  await restaViva(p, 'pip, sui dispositivi della pagina');
});
