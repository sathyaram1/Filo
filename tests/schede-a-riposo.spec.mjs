// Le schede ferme lasciano la memoria e tornano com'erano quando servono (src/main/tabs/riposo.js).
import { test, expect, argomentiScala, chiudiApp, aspettaFinestraDelleSchede } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const N = 8;

async function server() {
  const viste = {};
  const s = createServer((req, res) => {
    const m = /^\/p\/(\w+)$/.exec(req.url);
    if (!m) { res.writeHead(404); res.end(); return; }
    viste[m[1]] = (viste[m[1]] || 0) + 1;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><title>Pagina ${m[1]}</title><body style="height:6000px"><h1>pagina ${m[1]}</h1><textarea id="t"></textarea>
      <script>sessionStorage.nata ||= 'visita ' + Math.random();</script></body>`);
  });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const origine = `http://127.0.0.1:${s.address().port}`;
  return { url: (n) => `${origine}/p/${n}`, viste, chiudi: () => new Promise((r) => { s.closeAllConnections?.(); s.close(r); }) };
}

async function apri(srv, impostazioni) {
  const dati = cartellaTemporanea('filo-riposo-');
  const tabs = Array.from({ length: N }, (_, i) => srv.url(i));
  writeFileSync(join(dati, 'storage.json'), JSON.stringify({
    filo_onboarding: { done: true },
    ...(impostazioni ? { settings: impostazioni } : {}),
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

test('spento, nessuna scheda riposa', async () => {
  const srv = await server();
  const { app, chiudi } = await apri(srv, { schedeFerme: { attivo: false } });
  try {
    await expect.poll(async () => (await stato(app)).filter((t) => t.processo).length, { timeout: 50_000 }).toBe(N);
    await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm._giroRiposo(); return new Promise((r) => { setTimeout(r, 4000); }); });
    expect((await stato(app)).map((t) => [t.processo, t.riposa])).toEqual(Array.from({ length: N }, () => [true, false]));
  } finally { await chiudi(); await srv.chiudi(); }
});
