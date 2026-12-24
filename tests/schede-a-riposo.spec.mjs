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
      viste.ordini = (viste.ordini || 0) + 1;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><title>Ordine fatto</title><h1>Ordine fatto</h1>');
      return;
    }
    const m = /^\/p\/(\w+)$/.exec(req.url);
    if (!m) { res.writeHead(404); res.end(); return; }
    viste[m[1]] = (viste[m[1]] || 0) + 1;
    if (srvLento.ms) { setTimeout(() => rispondi(res, m[1]), srvLento.ms); return; }
    rispondi(res, m[1]);
  });
  const srvLento = { ms: 0 };
  const rispondi = (res, n) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(`<!doctype html><title>Pagina ${n}</title><body style="height:6000px"><h1>pagina ${n}</h1><textarea id="t"></textarea>${n === 'film' ? `<audio src="${SUONO}"></audio>` : ''}
      <script>sessionStorage.nata ||= 'visita ' + Math.random();</script></body>`);
  };
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const origine = `http://127.0.0.1:${s.address().port}`;
  return { url: (n) => `${origine}/p/${n}`, viste, lento: srvLento, chiudi: () => new Promise((r) => { s.closeAllConnections?.(); s.close(r); }) };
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
