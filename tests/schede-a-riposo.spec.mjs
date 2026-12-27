// Le schede ferme lasciano la memoria e tornano com'erano quando servono (src/main/tabs/riposo.js).
import { test, expect, argomentiScala, chiudiApp, aspettaFinestraDelleSchede } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { clickTranslateIcon, stubTranslationProvider } from './helpers/traduzione.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const N = 8;
// Venti secondi di silenzio.
const SUONO = (() => {
  const n = 20 * 8000;
  const b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24); b.writeUInt32LE(8000, 28); b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return `data:audio/wav;base64,${b.toString('base64')}`;
})();

async function server() {
  const viste = {};
  const s = createServer((req, res) => {
    if (req.method === 'POST') {
      req.resume();
      if (req.url === '/lento') return; // un caricamento che non finisce
      if (req.url === '/niente') { viste.respinti = (viste.respinti || 0) + 1; res.writeHead(500); res.end(); return; }
      viste.ordini = (viste.ordini || 0) + 1;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Ordine fatto</title><h1>Ordine fatto</h1>');
      return;
    }
    const m = /^\/p\/(\w+)(?:\?rotto)?$/.exec(req.url);
    if (!m) { res.writeHead(404); res.end(); return; }
    viste[m[1]] = (viste[m[1]] || 0) + 1;
    if (srvLento.ms) { setTimeout(() => rispondi(res, m[1]), srvLento.ms); return; }
    rispondi(res, m[1]);
  });
  const srvLento = { ms: 0 };
  const rispondi = (res, n) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    const intera = INTERE[n.replace(/\d+$/, '')];
    if (intera) { res.end(`<!doctype html><html lang="en"><title>Pagina ${n}</title><body>${intera}</body></html>`); return; }
    res.end(`<!doctype html><title>Pagina ${n}</title><body style="height:6000px"><h1>pagina ${n}</h1><textarea id="t"></textarea>${n === 'film' ? `<audio src="${SUONO}"></audio>` : ''}${/^modulo/.test(n) ? MODULO + SCRIPT_MODULO : ''}${n === 'dase' ? DA_SE : ''}${n === 'cornice' ? `<iframe src="http://localhost:${s.address().port}/p/modulo" width="600" height="300"></iframe>` : ''}
      <script>sessionStorage.nata ||= 'visita ' + Math.random();</script></body>`);
  };
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const origine = `http://127.0.0.1:${s.address().port}`;
  return { url: (n) => `${origine}/p/${n}`, viste, lento: srvLento, chiudi: () => new Promise((r) => { s.closeAllConnections?.(); s.close(r); }) };
}

async function apri(srv, impostazioni, altro = {}) {
  const dati = cartellaTemporanea('filo-riposo-');
  const tabs = Array.from({ length: N }, (_, i) => srv.url(i));
  writeFileSync(join(dati, 'storage.json'), JSON.stringify({
    filo_onboarding: { done: true },
    ...(impostazioni ? { settings: impostazioni } : {}),
    ...altro,
    sn_open_tabs: {
      tabs, colors: tabs.map(() => null), activeIndex: 0, letture: tabs.map((_, i) => (i === 6 ? 50 : null)),
      storie: tabs.map((_, i) => (i === 6 ? { prima: [{ url: srv.url('prima'), titolo: 'Prima' }], dopo: [] } : null)),
      usate: tabs.map((_, i) => new Date(Date.now() - (i + 1) * 3_600_000).toISOString()),
    },
  }));
  const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: { ...process.env, FILO_USER_DATA: dati, NODE_ENV: 'test' } });
  await aspettaFinestraDelleSchede(app);
  return { app, chiudi: async () => { await chiudiApp(app); rmSync(dati, { recursive: true, force: true }); } };
}

// Per scheda: riposa, ha un processo vivo, titolo. Il processo si guarda dal sistema, non dal segno di Filo.
const stato = (app) => app.evaluate(({ app: a, BrowserWindow }) => {
  const vivi = new Set(a.getAppMetrics().map((m) => m.pid));
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => ({ id: t.id, titolo: t.title, url: t.url, riposa: !!t._riposa, processo: vivi.has(t.view.webContents.getOSProcessId()), attiva: t.id === tm.activeId }));
});
const sullaScheda = (app, i, codice) => app.evaluate(({ BrowserWindow }, { i, codice }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs[i].view.webContents.executeJavaScript(codice);
}, { i, codice });
const attiva = (app, i) => app.evaluate(({ BrowserWindow }, i) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs[i].id);
}, i);

test('riaperte e mai guardate lasciano la memoria; aperte tornano al punto, con la loro cronologia', async () => {
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    // Le tre usate per ultime restano pronte, le altre cinque non hanno più un processo.
    await expect.poll(async () => (await stato(app)).map((t) => t.riposa), { timeout: 50_000 })
      .toEqual([false, false, false, true, true, true, true, true]);
    await expect.poll(async () => (await stato(app)).map((t) => t.processo)).toEqual([true, true, true, false, false, false, false, false]);
    const prima = await stato(app);
    expect(prima.map((t) => t.titolo)).toEqual(Array.from({ length: N }, (_, i) => `Pagina ${i}`));
    expect(prima.map((t) => t.url)).toEqual(Array.from({ length: N }, (_, i) => srv.url(i)));

    await attiva(app, 6);
    await expect.poll(() => sullaScheda(app, 6, 'document.querySelector("h1")?.textContent'), { timeout: 20_000 }).toBe('pagina 6');
    await expect.poll(() => sullaScheda(app, 6, 'Math.round(scrollY/(document.documentElement.scrollHeight-innerHeight)*100)'), { timeout: 10_000 }).toBe(50);
    expect((await stato(app))[6]).toMatchObject({ riposa: false, processo: true, attiva: true });
    // Indietro porta alla pagina di prima, non a una d'errore.
    await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.goBack(tm.activeId); });
    await expect.poll(async () => (await stato(app))[6].titolo, { timeout: 20_000 }).toBe('Pagina prima');
  } finally { await chiudi(); await srv.chiudi(); }
});

test('una scheda messa a riposo dopo l\'uso tiene i dati della visita; dove c\'è del testo scritto non riposa', async () => {
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  const addormenta = (i) => app.evaluate(({ BrowserWindow }, i) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; return tm.addormenta(tm.tabs[i].id); }, i);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    const nata = await sullaScheda(app, 1, 'scrollTo(0, 3000); sessionStorage.nata');
    await sullaScheda(app, 2, 'document.getElementById("t").value = "non ancora mandato"');
    expect(await addormenta(0)).toBe(false);
    expect(await addormenta(2)).toBe(false);
    expect(await addormenta(1)).toBe(true);
    await expect.poll(async () => (await stato(app))[1].processo).toBe(false);
    // Chi le chiede qualcosa da dietro (la chat, lo schermo) la sveglia e riceve la risposta.
    expect(await sullaScheda(app, 1, 'sessionStorage.nata')).toBe(nata);
    expect((await stato(app))[1]).toMatchObject({ riposa: false, processo: true, attiva: false });
    expect(await sullaScheda(app, 2, 'document.getElementById("t").value')).toBe('non ancora mandato');
  } finally { await chiudi(); await srv.chiudi(); }
});

const MODULO = `<form id="ordine" action="/ordine" method="post"><label><input type="checkbox" id="c" name="c"> Imballo</label>
  <select id="s" name="s"><option value="">Scegli</option><option value="blu">Blu</option><option value="rosso">Rosso</option></select>
  <button id="manda">Manda</button></form>
  <form id="iscriviti"><label><input type="checkbox" id="news"> Novità</label><button id="ajax">Iscrivimi</button></form>
  <div id="r" role="radio" aria-checked="false" tabindex="0">Ritiro</div>`;
// Una pagina che si sceglie da sé una tendina e una spunta, come fanno molti siti: nessuno l'ha toccata.
const DA_SE = '<input type="checkbox" id="c"><select id="s"><option>Uno</option><option>Due</option></select><script>c.checked = true; s.selectedIndex = 1;</script>';
const SCRIPT_MODULO = `<script>r.onclick = () => r.setAttribute('aria-checked', 'true');
  iscriviti.onsubmit = (e) => { e.preventDefault(); if (e.submitter && news.checked) fetch(location.search === '?rotto' ? '/niente' : '/iscrizione', { method: 'POST', body: JSON.stringify({ news: news.checked }) }); };</script>`;
const RIGHE = Array.from({ length: 200 }, (_, i) => `<p>riga ${i}</p>`).join('');
// Le pagine di una prova sola, servite intere.
const INTERE = {
  componente: `<div id="h"></div><script>h.attachShadow({ mode: 'open' }).innerHTML = '<form id="f"><input type="checkbox" id="x" name="regalo"><select id="s"><option>Blu</option><option>Rosso</option></select><input type="range" id="v" value="10"></form>';
    h.shadowRoot.getElementById('f').onsubmit = (e) => { e.preventDefault(); fetch('/iscrizione', { method: 'POST', body: 'regalo=1' }); };</script>`,
  taglia: `<button aria-pressed="false">S</button><button id="x" aria-pressed="false">M</button><ul><li class="tinta" onclick="this.classList.toggle('scelta')">Verde</li></ul>
    <button id="menu" class="tasto" aria-expanded="false" onclick="this.classList.toggle('acceso')">Menu</button>
    <script>for (const b of document.querySelectorAll('[aria-pressed]')) b.onclick = () => { for (const c of document.querySelectorAll('[aria-pressed]')) c.setAttribute('aria-pressed', String(c === b && c.getAttribute('aria-pressed') !== 'true')); };</script>`,
  firma: `<canvas id="x" width="200" height="100"></canvas><script>const c = x.getContext('2d'); x.onpointermove = (e) => { if (e.buttons) c.fillRect(e.offsetX, e.offsetY, 4, 4); };</script>`,
  fermato: `<form id="f"><input type="checkbox" id="x" name="imballo"><button id="b">Invia</button></form><p id="e"></p>
    <script>f.onsubmit = (e) => { e.preventDefault(); fetch('/statistica', { method: 'POST', body: 'evento=clic' }); e.target.nextElementSibling.textContent = 'Accetta le condizioni'; };</script>`,
  articolo: '<h1 id="t">The end of an era in European football</h1><p id="p">First paragraph of the body text, long enough to be picked up by the translation.</p>',
  elenco: '<a id="l" href="/p/lunga">L\'articolo</a>',
  lunga: RIGHE,
  riquadro: `<style>html,body{height:100%;margin:0;overflow:hidden}#x{height:100%;overflow:auto}</style><div id="x">${RIGHE}</div>`,
  tardi: `<div id="x"></div><script>setTimeout(() => { x.innerHTML = ${JSON.stringify(RIGHE)}; }, 1500);</script>`,
};

async function alModulo(app, srv, i, n = 'modulo') {
  await attiva(app, i);
  await app.evaluate(({ BrowserWindow }, { i, url }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs[i].view.webContents.loadURL(url), { i, url: srv.url(n) });
  await expect.poll(() => sullaScheda(app, i, 'document.documentElement.dataset.filoReady'), { timeout: 15_000 }).toBe('1');
  return app.windows().find((w) => { try { return w.url() === srv.url(n); } catch (_) { return false; } });
}
// In una scheda sua: su una già andata a riposo Playwright non sa più cliccare, il suo processo per lui è caduto.
async function nuova(app, srv, n) {
  const i = await app.evaluate(({ BrowserWindow }, url) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const id = tm.openTab(url);
    return tm.tabs.findIndex((t) => t.id === id);
  }, srv.url(n));
  expect(i).toBeGreaterThanOrEqual(0);
  await expect.poll(() => sullaScheda(app, i, 'document.documentElement?.dataset.filoReady'), { timeout: 15_000 }).toBe('1');
  return { i, pagina: app.windows().find((w) => { try { return w.url() === srv.url(n); } catch (_) { return false; } }) };
}
// Ore dopo: le schede `quali` sono le meno usate, e Filo fa il suo giro.
const oreDopo = (app, quali) => app.evaluate(async ({ BrowserWindow }, quali) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs[0].id);
  for (const t of tm.tabs) t.lastActiveAt = Date.now();
  for (const i of quali) {
    const alle = Date.now() - 5 * 3_600_000;
    Object.assign(tm.tabs[i], { lastActiveAt: alle, _lasciataAlle: alle, lastInteractionAt: alle, _lettaDaFilo: 0, openedAt: new Date(alle).toISOString() });
  }
  tm._giroRiposo();
}, quali);
const riposa = async (app, i) => (await stato(app))[i].riposa;

test('una spunta e una tendina scelte senza scrivere tengono sveglia la scheda, e al ritorno sono ancora lì', async () => {
  test.setTimeout(150_000);
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    const modulo = await alModulo(app, srv, 1);
    await modulo.locator('#c').click();
    await modulo.locator('#s').focus();
    await modulo.keyboard.press('r');
    await expect(modulo.locator('#s')).toHaveValue('rosso');
    const sola = await alModulo(app, srv, 2, 'modulo2');
    await sola.locator('#r').click();
    // Guardata, mai toccata, con le scelte fatte dalla pagina: riposa come le altre.
    await alModulo(app, srv, 3, 'dase');
    // Senza la protezione qui le tre schede si spegnevano insieme.
    await expect.poll(async () => { await oreDopo(app, [1, 2, 3]); return riposa(app, 3); }, { timeout: 20_000 }).toBe(true);
    await oreDopo(app, [1, 2, 3]);
    await new Promise((r) => { setTimeout(r, 2_500); });
    expect([await riposa(app, 1), await riposa(app, 2)]).toEqual([false, false]);

    await attiva(app, 1);
    expect(await sullaScheda(app, 1, '[c.checked, s.value]')).toEqual([true, 'rosso']);
    expect(await sullaScheda(app, 2, 'r.getAttribute("aria-checked")')).toBe('true');
    expect(srv.viste.modulo).toBe(1);

    // La pagina cambia: di quelle scelte non resta niente da tenere.
    await alModulo(app, srv, 2, 'altra');
    await expect.poll(async () => { await oreDopo(app, [1, 2]); return riposa(app, 2); }, { timeout: 20_000 }).toBe(true);
    expect(await riposa(app, 1)).toBe(false);
  } finally { await chiudi(); await srv.chiudi(); }
});

test('un modulo mandato dalla pagina senza cambiarla lascia riposare la scheda solo se il sito l\'ha ricevuto', async () => {
  test.setTimeout(150_000);
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    const arrivato = await alModulo(app, srv, 1);
    const respinto = await alModulo(app, srv, 2, 'modulo2?rotto');
    await attiva(app, 1);
    await arrivato.locator('#news').click();
    await arrivato.locator('#ajax').click();
    await expect.poll(() => srv.viste.ordini).toBe(1);
    await attiva(app, 2);
    await respinto.locator('#news').click();
    await respinto.locator('#ajax').click();
    await expect.poll(() => srv.viste.respinti).toBe(1);
    await expect.poll(async () => { await oreDopo(app, [1, 2]); return riposa(app, 1); }, { timeout: 20_000 }).toBe(true);
    expect(await riposa(app, 2)).toBe(false);
  } finally { await chiudi(); await srv.chiudi(); }
});

// Le `sveglie` restano com'erano mentre `ferma`, che non ha niente da perdere, si addormenta.
async function restanoSveglie(app, sveglie, ferma) {
  await expect.poll(async () => { await oreDopo(app, [...sveglie, ferma]); return riposa(app, ferma); }, { timeout: 20_000 }).toBe(true);
  await oreDopo(app, sveglie);
  await new Promise((r) => { setTimeout(r, 2_500); });
  expect((await stato(app)).filter((t, i) => sveglie.includes(i) && t.riposa).map((t) => t.titolo)).toEqual([]);
}
const siAddormenta = (app, i) => expect.poll(async () => { await oreDopo(app, [i]); return riposa(app, i); }, { timeout: 20_000 }).toBe(true);

test('una scelta in un componente o con un pulsante, una firma, un modulo fermato dal sito tengono sveglia la scheda', async () => {
  test.setTimeout(180_000);
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    const spunta = await nuova(app, srv, 'componente');
    await spunta.pagina.locator('#x').click();
    const cursore = await nuova(app, srv, 'componente2');
    await cursore.pagina.locator('#v').focus();
    await cursore.pagina.keyboard.press('ArrowRight');
    const taglia = await nuova(app, srv, 'taglia');
    await taglia.pagina.locator('#x').click();
    const tinta = await nuova(app, srv, 'taglia2');
    await tinta.pagina.locator('.tinta').click();
    const firma = await nuova(app, srv, 'firma');
    const b = await firma.pagina.locator('#x').boundingBox();
    await firma.pagina.mouse.move(b.x + 10, b.y + 10);
    await firma.pagina.mouse.down();
    await firma.pagina.mouse.move(b.x + 90, b.y + 60, { steps: 6 });
    await firma.pagina.mouse.up();
    const fermato = await nuova(app, srv, 'fermato');
    await fermato.pagina.locator('#x').click();
    await fermato.pagina.locator('#b').click();
    await expect(fermato.pagina.locator('#e')).toHaveText('Accetta le condizioni');
    await expect.poll(() => srv.viste.ordini).toBe(1);
    // Una taglia messa e tolta e un menu aperto non sono una scelta da tenere.
    const niente = await nuova(app, srv, 'taglia3');
    await niente.pagina.locator('#x').click();
    await niente.pagina.locator('#x').click();
    await niente.pagina.locator('#menu').click();
    await restanoSveglie(app, [spunta, cursore, taglia, tinta, firma, fermato].map((s) => s.i), niente.i);
    expect(await sullaScheda(app, spunta.i, 'h.shadowRoot.getElementById("x").checked')).toBe(true);
    expect(await sullaScheda(app, cursore.i, 'h.shadowRoot.getElementById("v").value')).toBe('11');
    expect(await sullaScheda(app, taglia.i, 'x.getAttribute("aria-pressed")')).toBe('true');
    expect(await sullaScheda(app, tinta.i, 'document.querySelector(".tinta").className')).toBe('tinta scelta');
    expect(await sullaScheda(app, firma.i, 'c.getImageData(0, 0, 200, 100).data.some((v) => v > 0)')).toBe(true);
    expect(await sullaScheda(app, fermato.i, 'x.checked')).toBe(true);
    // Mandato al sito, il modulo del componente non trattiene più niente.
    await sullaScheda(app, spunta.i, 'h.shadowRoot.getElementById("f").requestSubmit(); 1');
    await expect.poll(() => srv.viste.ordini).toBe(2);
    await siAddormenta(app, spunta.i);
  } finally { await chiudi(); await srv.chiudi(); }
});

test('la pagina tradotta, lo stile chiesto a Filo, la posta che cambia titolo e chi manda notifiche restano svegli', async () => {
  test.setTimeout(180_000);
  const srv = await server();
  const conNotifiche = srv.url('posta').replace('127.0.0.1', 'localhost');
  const { app, chiudi } = await apri(srv, null, { sitePermissions: { [`${new URL(conNotifiche).origin}|notifiche`]: true } });
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    await stubTranslationProvider(app);
    const articolo = await alModulo(app, srv, 1, 'articolo');
    await clickTranslateIcon(app);
    await expect(articolo.locator('#p')).toHaveText(/^IT /, { timeout: 15_000 });
    await alModulo(app, srv, 2, 'articolo2');
    const stile = (cosa, ...a) => app.evaluate(({ BrowserWindow }, { cosa, a }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      return tm[cosa](...a, tm.tabs[2]);
    }, { cosa, a });
    expect((await stile('applyPageStyle', 'h1 { font-weight: 100 }')).ok).toBe(true);
    await alModulo(app, srv, 3, 'posta');
    await attiva(app, 0);
    await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs[3]._caricataAlle -= 11_000; });
    await sullaScheda(app, 3, 'document.title = "(1) Posta"; 1');
    await attiva(app, 4);
    await app.evaluate(({ BrowserWindow }, url) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs[4].view.webContents.loadURL(url), conNotifiche);
    await alModulo(app, srv, 5, 'modulo5');
    await restanoSveglie(app, [1, 2, 3, 4], 5);
    expect(await sullaScheda(app, 1, 'p.textContent')).toMatch(/^IT /);
    expect(await sullaScheda(app, 2, 'getComputedStyle(t).fontWeight')).toBe('100');
    // Tolti lo stile e la traduzione, non c'è più niente da tenere.
    await stile('clearPageStyle');
    await siAddormenta(app, 2);
    await attiva(app, 1);
    await clickTranslateIcon(app);
    await expect(articolo.locator('#p')).toHaveText(/^First /, { timeout: 15_000 });
    await siAddormenta(app, 1);
  } finally { await chiudi(); await srv.chiudi(); }
});

test('svegliata, una pagina torna al suo punto anche se ci si era arrivati da un link, se scorre un riquadro o se il testo arriva tardi', async () => {
  test.setTimeout(150_000);
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    const elenco = await alModulo(app, srv, 1, 'elenco');
    await elenco.locator('#l').click();
    await expect.poll(async () => (await stato(app))[1].titolo).toBe('Pagina lunga');
    await alModulo(app, srv, 2, 'riquadro');
    await alModulo(app, srv, 3, 'tardi');
    await expect.poll(() => sullaScheda(app, 3, 'x.children.length')).toBe(200);
    const vai = { 1: 'scrollTo(0, 2400); scrollY', 2: 'x.scrollTop = 2400; x.scrollTop', 3: 'scrollTo(0, 2400); scrollY' };
    for (const i of [1, 2, 3]) expect(await sullaScheda(app, i, vai[i])).toBe(2400);
    for (const i of [1, 2, 3]) await siAddormenta(app, i);
    for (const i of [1, 2, 3]) {
      await attiva(app, i);
      await expect.poll(() => sullaScheda(app, i, i === 2 ? 'x.scrollTop' : 'scrollY'), { timeout: 10_000 }).toBe(2400);
    }
    // Chi scorre appena tornato resta dove si è messo.
    await sullaScheda(app, 3, 'scrollTo(0, 600); 1');
    await new Promise((r) => { setTimeout(r, 1_000); });
    expect(await sullaScheda(app, 3, 'scrollY')).toBe(600);
  } finally { await chiudi(); await srv.chiudi(); }
});

test('una spunta in un riquadro di un altro sito, o rimessa dal browser tornando Indietro, tiene sveglia la scheda', async () => {
  test.setTimeout(150_000);
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    const cornice = await alModulo(app, srv, 1, 'cornice');
    await cornice.frameLocator('iframe').locator('#c').click();
    await expect(cornice.frameLocator('iframe').locator('#c')).toBeChecked();
    const tornata = await alModulo(app, srv, 2);
    await tornata.locator('#c').click();
    await sullaScheda(app, 2, 'location.href = "/p/altra"; 1');
    await expect.poll(async () => (await stato(app))[2].titolo).toBe('Pagina altra');
    await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.goBack(tm.tabs[2].id); });
    await expect.poll(() => sullaScheda(app, 2, 'globalThis.c?.checked')).toBe(true);
    // Una terza, mai toccata, dice che il giro è passato.
    await alModulo(app, srv, 3, 'modulo3');
    await expect.poll(async () => { await oreDopo(app, [1, 2, 3]); return riposa(app, 3); }, { timeout: 20_000 }).toBe(true);
    await new Promise((r) => { setTimeout(r, 2_500); });
    expect([await riposa(app, 1), await riposa(app, 2)]).toEqual([false, false]);
  } finally { await chiudi(); await srv.chiudi(); }
});

test('una scheda a cui si sta chiedendo qualcosa non riposa finché non ha risposto', async () => {
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    // Con la pagina spenta a metà la risposta non arrivava mai, e chi leggeva restava appeso.
    const esito = await app.evaluate(async ({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const t = tm.tabs[1];
      const domanda = t.view.webContents.executeJavaScript('new Promise((r) => setTimeout(() => r("ecco"), 1500))');
      const durante = await tm.addormenta(t.id);
      const risposta = await Promise.race([domanda, new Promise((r) => { setTimeout(() => r('muta'), 6000); })]);
      return { durante, risposta, dopo: await tm.addormenta(t.id) };
    });
    expect(esito).toEqual({ durante: false, risposta: 'ecco', dopo: true });
  } finally { await chiudi(); await srv.chiudi(); }
});

test('fermandosi col puntatore su una linguetta la sua scheda si ricarica prima del clic, e attraversandola no', async () => {
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    const shell = app.windows().find((w) => w.url().startsWith('filo://shell/shell.html'));
    const ids = (await stato(app)).map((t) => t.id);
    const centro = async (i) => { const b = await shell.locator(`.tab[data-id="${ids[i]}"]`).boundingBox(); return [b.x + b.width / 3, b.y + b.height / 2]; };
    const [da, a] = [await centro(3), await centro(7)];
    await shell.mouse.move(...da);
    await shell.mouse.move(...a, { steps: 6 });
    await expect.poll(async () => (await stato(app))[7], { timeout: 20_000 }).toMatchObject({ riposa: false, processo: true, attiva: false });
    expect((await stato(app)).slice(4, 7).map((t) => t.riposa)).toEqual([true, true, true]);
  } finally { await chiudi(); await srv.chiudi(); }
});

test('dietro e mai guardata, o appena lasciata, una scheda resta sveglia i suoi 30 minuti', async () => {
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    const esito = await app.evaluate(async ({ BrowserWindow }, url) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const vecchia = tm.tabs[0]; // davanti da due ore
      vecchia.lastActiveAt = Date.now() - 2 * 3_600_000;
      vecchia.lastInteractionAt = vecchia.lastActiveAt;
      const id = tm.openTab(url, { activate: false });
      const dietro = tm.tabs.find((t) => t.id === id);
      await new Promise((r) => { dietro.view.webContents.once('did-stop-loading', r); });
      for (const i of [1, 2, 3]) { tm.activate(tm.tabs[i].id); await new Promise((r) => { setTimeout(r, 300); }); }
      await new Promise((r) => { setTimeout(r, 2500); });
      tm._giroRiposo();
      await new Promise((r) => { setTimeout(r, 3000); });
      return { vecchia: !!vecchia._riposa, dietro: !!dietro._riposa };
    }, srv.url('dietro'));
    expect(esito).toEqual({ vecchia: false, dietro: false });
    expect(srv.viste.dietro).toBe(1);
  } finally { await chiudi(); await srv.chiudi(); }
});

test('non riposa dove ricaricare farebbe danni: la risposta a un modulo, un caricamento in corso, una pagina che chiede di non lasciarla', async () => {
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  const addormenta = (i) => app.evaluate(({ BrowserWindow }, i) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; const t = tm.tabs[i]; t._daPerdereAlle = 0; return tm.addormenta(t.id); }, i);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    await sullaScheda(app, 1, 'const f = document.createElement("form"); f.method = "post"; f.action = "/ordine"; document.body.append(f); f.submit(); 1');
    await expect.poll(async () => (await stato(app))[1].titolo, { timeout: 20_000 }).toBe('Ordine fatto');
    expect(await addormenta(1)).toBe(false);
    expect(srv.viste.ordini).toBe(1);

    await sullaScheda(app, 2, 'window.x = new AbortController(); fetch("/lento", { method: "POST", body: new Blob([new Uint8Array(200000)]), signal: x.signal }).catch(() => {}); new Promise((r) => setTimeout(r, 300))');
    expect(await addormenta(2)).toBe(false);

    await attiva(app, 3);
    await expect.poll(() => sullaScheda(app, 3, 'document.readyState'), { timeout: 20_000 }).toBe('complete');
    await sullaScheda(app, 3, 'addEventListener("beforeunload", (e) => { if (!window.salvato) e.preventDefault(); }); 1');
    await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const wc = tm.tabs[3].view.webContents;
      for (const type of ['mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: 300, y: 300, button: 'left', clickCount: 1 });
    });
    await expect.poll(() => sullaScheda(app, 3, 'navigator.userActivation.hasBeenActive')).toBe(true);
    await attiva(app, 0);
    expect(await addormenta(3)).toBe(false);
    await sullaScheda(app, 3, 'window.salvato = true');
    expect(await addormenta(3)).toBe(true);
  } finally { await chiudi(); await srv.chiudi(); }
});

test('svegliata dal puntatore, una pagina non fa partire i suoi media, e senza clic torna a riposare', async () => {
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    const parte = await app.evaluate(async ({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const t = tm.tabs[7];
      const fine = new Promise((r) => { t.view.webContents.once('did-stop-loading', r); });
      tm.svegliaPer(t.id);
      await fine;
      return t.view.webContents.executeJavaScript(`new Promise((r) => {
        const a = new Audio(); document.body.append(a); let fermata = 0; const p = a.pause.bind(a); a.pause = () => { fermata += 1; p(); };
        a.dispatchEvent(new Event('play')); setTimeout(() => r(fermata), 100); })`);
    });
    expect(parte).toBe(1);
    const riposa = await app.evaluate(({ BrowserWindow }) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const t = tm.tabs[7];
      const subito = tm._protettaDalRiposo(t);
      t._sfiorataAlle -= 61_000;
      return { subito, dopo: tm._protettaDalRiposo(t) };
    });
    expect(riposa).toEqual({ subito: true, dopo: false });
  } finally { await chiudi(); await srv.chiudi(); }
});

test('un video in pausa a metà ritrova il suo punto, e resta in pausa', async () => {
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBe(5);
    await sullaScheda(app, 1, 'location.href = "/p/film"; 1');
    await expect.poll(async () => (await stato(app))[1].titolo, { timeout: 20_000 }).toBe('Pagina film');
    await sullaScheda(app, 1, 'new Promise((r) => { const v = document.querySelector("audio"); const m = () => { v.addEventListener("seeked", r, { once: true }); v.currentTime = 14; }; if (v.readyState) m(); else v.onloadedmetadata = m; }).then(() => 1)');
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; return tm.addormenta(tm.tabs[1].id); }), { timeout: 20_000 }).toBe(true);
    await attiva(app, 1);
    await expect.poll(() => sullaScheda(app, 1, 'Math.round(document.querySelector("audio")?.currentTime || 0)'), { timeout: 20_000 }).toBe(14);
    expect(await sullaScheda(app, 1, 'document.querySelector("audio").paused')).toBe(true);
  } finally { await chiudi(); await srv.chiudi(); }
});

test('aperta mentre si ricarica si vede la sua anteprima, che sparisce quando la pagina compare o si cambia scheda', async () => {
  const srv = await server();
  const f = await apri(srv);
  const foto = () => f.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs).webContents
    .executeJavaScript(`(() => { const q = document.getElementById('foto-scheda'); return q ? { larga: q.naturalWidth, top: q.getBoundingClientRect().top, w: q.getBoundingClientRect().width } : null; })()`));
  const davanti = (i) => f.app.evaluate(({ BrowserWindow }, i) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    tm.activate(tm.tabs[i].id);
    return { sfondo: tm.tabs[i].view._filoSfondo, area: tm.tabs[i].view.getBounds() };
  }, i);
  const sfondo = (i) => f.app.evaluate(({ BrowserWindow }, i) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs[i].view._filoSfondo, i);
  try {
    await expect.poll(async () => (await stato(f.app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBeGreaterThanOrEqual(4);
    const ferme = (await stato(f.app)).map((t, i) => (t.riposa ? i : -1)).filter((i) => i >= 0);
    srv.lento.ms = 3_000;
    const d = await davanti(ferme[0]);
    expect(d.sfondo).toBe('#00000000');
    await expect.poll(async () => (await foto())?.larga || 0, { timeout: 1_500 }).toBeGreaterThan(100);
    const q = await foto();
    // Si vede davvero: al centro c'è il bianco della pagina fotografata, non lo sfondo della finestra.
    const centro = () => f.app.evaluate(async ({ BrowserWindow }) => {
      const img = await BrowserWindow.getAllWindows().find((w) => w._filoTabs).webContents.capturePage();
      const { width, height } = img.getSize();
      return [...img.toBitmap().subarray((Math.floor(height / 2) * width + Math.floor(width / 2)) * 4).subarray(0, 3)];
    });
    await expect.poll(async () => Math.min(...await centro()), { timeout: 1_500 }).toBeGreaterThan(250);
    expect([q.top, q.w]).toEqual([d.area.y, d.area.width]);
    // La pagina è arrivata: niente foto, e il suo bianco.
    await expect.poll(foto, { timeout: 15_000 }).toBeNull();
    expect(await sfondo(ferme[0])).toBe('#ffffff');
    expect(await sullaScheda(f.app, ferme[0], 'document.querySelector("h1").textContent')).toContain('pagina');
    // Lasciata prima che arrivi: la foto non resta sotto un'altra scheda.
    await davanti(ferme[1]);
    await expect.poll(foto, { timeout: 1_500 }).not.toBeNull();
    await davanti(ferme[0]);
    await expect.poll(foto, { timeout: 1_500 }).toBeNull();
    expect(await sfondo(ferme[1])).toBe('#ffffff');
  } finally { await f.chiudi(); await srv.chiudi(); }
});

test('una scheda svegliata dietro non toglie la tastiera a chi scrive, e un menu aperto resta aperto', async () => {
  test.setTimeout(120_000);
  const srv = await server();
  const { app, chiudi } = await apri(srv);
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.riposa).length, { timeout: 60_000 }).toBeGreaterThan(2);
    const esiti = await app.evaluate(async ({ app: x, BrowserWindow, webContents }) => {
      const R = process.getBuiltinModule('node:module').createRequire(`${x.getAppPath()}/`);
      const Menu = R('./src/main/popup-menu.js');
      const m = BrowserWindow.getAllWindows().find((w) => w._filoTabs);
      const T = m._filoTabs;
      const attendi = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
      const chi = () => webContents.getFocusedWebContents()?.id;
      const giro = async (prendi) => {
        await prendi(); await attendi(400);
        const prima = chi();
        const dorme = T.tabs.find((t) => t._riposa);
        await T.sveglia(dorme); await attendi(400);
        return { sveglia: !dorme._riposa, resta: chi() === prima, prima };
      };
      const barra = await giro(async () => { m.focus(); m.webContents.focus(); });
      const menu = await giro(async () => { Menu.showPopupMenu(m, [{ label: 'Voce di prova', action: 'prova' }], 40, 40, () => {}); });
      return { barra: { ...barra, eraLei: barra.prima === m.webContents.id }, menu, aperto: !!Menu.menuAperto(m) };
    });
    expect(esiti.barra).toMatchObject({ sveglia: true, resta: true, eraLei: true });
    expect(esiti.menu).toMatchObject({ sveglia: true, resta: true });
    expect(esiti.aperto).toBe(true);
  } finally { await chiudi(); await srv.chiudi(); }
});

test('spento, nessuna scheda riposa', async () => {
  const srv = await server();
  const { app, chiudi } = await apri(srv, { schedeFerme: { attivo: false } });
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.processo).length, { timeout: 50_000 }).toBe(N);
    await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm._giroRiposo(); return new Promise((r) => { setTimeout(r, 4000); }); });
    expect((await stato(app)).map((t) => [t.processo, t.riposa])).toEqual(Array.from({ length: N }, () => [true, false]));
  } finally { await chiudi(); await srv.chiudi(); }
});
