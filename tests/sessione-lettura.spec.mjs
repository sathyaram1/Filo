// #349.1 — una pagina lasciata a metà resta a metà dopo un riavvio di Filo: la sessione salva fin dove era arrivata la
// lettura (e il video o l'audio lungo), la pagina riaperta riparte da lì e il giudizio della riapertura lo riceve.

import { electron } from './helpers/electronAlTurno.mjs';
import { rmSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect, argomentiScala, chiudiApp, aspettaFinestra } from './fixtures/electron.mjs';
import { cartellaTemporanea } from './helpers/percorsi.mjs';
import { primaFinestra } from './helpers/primaFinestra.mjs';

const RADICE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const paragrafi = Array.from({ length: 120 }, (_, i) => `<p>Paragrafo ${i + 1} dell'articolo lungo, letto con calma.</p>`).join('');
const ARTICOLO = `<title>Articolo lungo</title><body style="margin:0;font:18px serif">${paragrafi}</body>`;
// Un audio di 80 secondi fatto dalla pagina stessa (WAV muto, 8 kHz a 8 bit): niente file da servire.
const ASCOLTO = `<title>Puntata lunga</title><body><h1>Puntata</h1><audio id="a" controls></audio><script>
  const n = 8000 * 80, b = new ArrayBuffer(44 + n), v = new DataView(b), s = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true);
  new Uint8Array(b, 44).fill(128);
  document.getElementById('a').src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
</script></body>`;

const lancia = (userData) => electron.launch({
  args: [...argomentiScala, '.'],
  cwd: RADICE,
  env: { ...process.env, FILO_USER_DATA: userData, NODE_ENV: 'test' },
});

const statoScheda = (app, host) => app.evaluate(async ({ BrowserWindow }, h) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)?._filoTabs;
  const t = tm && tm.tabs.find((x) => { try { return new URL(x.url).hostname === h; } catch (_) { return false; } });
  if (!t) return null;
  const [giudizio] = await tm._gatherTriageInput([t]);
  return { scrollPct: t.scrollPct, mediaPct: t.mediaPct ?? null, giudizio };
}, host);

// Quello che il giudizio della riapertura manda al modello per questa scheda: il modello qui non risponde, conta l'invio.
const rigaAlModello = (app, host) => app.evaluate(async ({ BrowserWindow }, h) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  const t = tm.tabs.find((x) => { try { return new URL(x.url).hostname === h; } catch (_) { return false; } });
  const P = globalThis.SN_PROVIDERS;
  const prima = P.completeWithFallback;
  let testo = '';
  P.completeWithFallback = async (o) => {
    testo = o.messages.map((m) => String(m.content || '')).join('\n');
    return { text: '{"decisions":[]}', provider: o.attempts[0].provider, model: o.attempts[0].model, usage: {} };
  };
  try {
    await globalThis.__filoHandlers.runTabTriageDecision({ tabs: await tm._gatherTriageInput([t]), trigger: 'reopen' }).catch(() => null);
  } finally { P.completeWithFallback = prima; }
  return testo.split('\n').find((r) => /^#0\s/.test(r)) || '';
}, host);

// Prima sessione: modelli finti pronti per il giudizio, ma niente pulizia automatica che chiuda la scheda da sola.
async function primaSessione(app) {
  await app.evaluate(async () => {
    const T = globalThis.SN_TEST_MODELS;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { ...T.models },
      modelRegistry: T.registry,
      monthlyLimitEur: 5,
      autoArchive: { enabled: false, onClose: false, onIdle: false, idleHours: 6 },
    });
  });
}

const posizione = (pagina) => pagina.evaluate(() => Math.round(scrollY / (document.documentElement.scrollHeight - innerHeight) * 100));

// Le pagine del server di prova hanno tutte lo stesso host: qui la scheda si cerca per indirizzo.
const schedaPer = (app, url) => app.evaluate(async ({ BrowserWindow }, u) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)?._filoTabs;
  const t = tm && tm.tabs.find((x) => x.url === u);
  if (!t) return null;
  const [giudizio] = await tm._gatherTriageInput([t]);
  return { id: t.id, scrollPct: giudizio.scrollPct };
}, url);

// Ogni pagina aperta su quell'indirizzo arriva al punto atteso (una copia e l'originale sono due pagine).
const pagineSu = (app, url) => app.windows().filter((w) => !w.isClosed() && w.url() === url);
async function tutteAl(app, url, atteso, quante = 1) {
  await expect.poll(() => pagineSu(app, url).length, { message: `${quante} pagine su ${url}` }).toBe(quante);
  for (const w of pagineSu(app, url)) {
    await w.waitForLoadState('load');
    await expect.poll(() => posizione(w), { message: `la pagina deve ripartire da ${atteso}%` }).toBeGreaterThanOrEqual(atteso - 3);
    expect(await posizione(w)).toBeLessThanOrEqual(atteso + 3);
  }
}

// Ferma in cima: aspetta anche il secondo tentativo del ritorno al punto, mezzo secondo dopo il caricamento.
async function inCima(app, url) {
  const w = await aspettaFinestra(app, (x) => x.url() === url, `la pagina ${url}`);
  await w.waitForLoadState('load');
  await new Promise((r) => setTimeout(r, 1500));
  expect(await posizione(w), 'la pagina nuova non deve saltare al punto della pagina di prima').toBe(0);
}

// Apre l'articolo e lo porta a metà, come una lettura; torna fin dove Filo sa che è arrivata.
async function leggiAMeta(app, shell, url) {
  await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
  const pagina = await aspettaFinestra(app, (w) => w.url() === url, 'l’articolo');
  await pagina.waitForLoadState('load');
  await pagina.evaluate(() => scrollTo(0, (document.documentElement.scrollHeight - innerHeight) / 2));
  await expect.poll(async () => (await schedaPer(app, url))?.scrollPct, { message: 'Filo deve sapere che è a metà' })
    .toBeGreaterThanOrEqual(40);
  return (await schedaPer(app, url)).scrollPct;
}

async function riavvia(app, userData, shell) {
  await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
  await new Promise((r) => setTimeout(r, 1000));
  await chiudiApp(app);
  const nuova = await lancia(userData);
  await primaFinestra(nuova);
  return nuova;
}

test('un articolo letto a metà riparte da lì dopo il riavvio, e la pulizia lo sa', async ({ testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html(ARTICOLO);
  const host = new URL(url).hostname;
  const userData = cartellaTemporanea('filo-lettura-');
  let app;
  try {
    app = await lancia(userData);
    const shell = await primaFinestra(app);
    await primaSessione(app);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    const pagina = await aspettaFinestra(app, (w) => new URL(w.url()).hostname === host, 'la pagina dell’articolo');
    await pagina.waitForLoadState('load');
    await pagina.mouse.move(200, 200);
    const meta = await pagina.evaluate(() => (document.documentElement.scrollHeight - innerHeight) / 2);
    for (let fatto = 0; fatto < meta; fatto += 400) await pagina.mouse.wheel(0, Math.min(400, meta - fatto));
    await expect.poll(async () => (await statoScheda(app, host))?.scrollPct, { message: 'Filo deve sapere che è a metà' })
      .toBeGreaterThanOrEqual(40);
    const letta = (await statoScheda(app, host)).scrollPct;
    expect(letta).toBeLessThanOrEqual(60);
    // Un'altra scheda in primo piano, come nei passi della segnalazione: l'articolo resta dietro.
    await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
    await new Promise((r) => setTimeout(r, 1000));
    await chiudiApp(app);
    app = null;

    app = await lancia(userData);
    await primaFinestra(app);
    await expect.poll(() => statoScheda(app, host), { timeout: 30_000 }).not.toBeNull();
    expect((await statoScheda(app, host)).giudizio.scrollPct).toBe(letta);
    expect(await rigaAlModello(app, host)).toContain(`scroll ${letta}%`);

    await app.evaluate(({ BrowserWindow }, h) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.activate(tm.tabs.find((x) => new URL(x.url).hostname === h).id);
    }, host);
    const riaperta = await aspettaFinestra(app, (w) => new URL(w.url()).hostname === host, 'l’articolo riaperto');
    await riaperta.waitForLoadState('load');
    await expect.poll(() => posizione(riaperta), { message: 'l’articolo deve ripartire dal punto in cui era' })
      .toBeGreaterThanOrEqual(letta - 3);
    expect(await posizione(riaperta)).toBeLessThanOrEqual(letta + 3);
    expect((await statoScheda(app, host)).giudizio.scrollPct).toBe(letta);

    // Toccata dall'utente, la posizione che conta torna quella vera.
    await riaperta.mouse.move(200, 200);
    for (let i = 0; i < 30; i++) await riaperta.mouse.wheel(0, -400);
    await expect.poll(async () => (await statoScheda(app, host)).giudizio.scrollPct).toBeLessThan(5);
  } finally {
    if (app) await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

test('un audio o un video ascoltato a metà arriva al giudizio della riapertura con fin dove era arrivato', async ({ testServer }) => {
  test.setTimeout(120_000);
  const url = testServer.html(ASCOLTO);
  const host = new URL(url).hostname;
  const userData = cartellaTemporanea('filo-visione-');
  let app;
  try {
    app = await lancia(userData);
    const shell = await primaFinestra(app);
    await primaSessione(app);
    await shell.evaluate((u) => window.filoShell.tabs.open(u), url);
    const pagina = await aspettaFinestra(app, (w) => new URL(w.url()).hostname === host, 'la pagina dell’audio');
    await pagina.waitForFunction(() => document.getElementById('a').duration > 60);
    await pagina.evaluate(() => { document.getElementById('a').currentTime = 40; });
    await expect.poll(async () => (await statoScheda(app, host))?.mediaPct, { message: 'Filo deve sapere che è a metà' }).toBe(50);
    expect(await rigaAlModello(app, host)).toContain('riprodotto fino al 50%');
    await shell.evaluate(() => window.filoShell.tabs.open('filo://newtab/'));
    await new Promise((r) => setTimeout(r, 1000));
    await chiudiApp(app);
    app = null;

    app = await lancia(userData);
    await primaFinestra(app);
    await expect.poll(() => statoScheda(app, host), { timeout: 30_000 }).not.toBeNull();
    expect((await statoScheda(app, host)).giudizio.mediaPct).toBe(50);
    expect(await rigaAlModello(app, host)).toContain('riprodotto fino al 50%');
    // Ricaricata, la pagina riparte da zero senza suonare: la posizione resta quella salvata anche dopo un clic.
    await app.evaluate(({ BrowserWindow }, h) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.activate(tm.tabs.find((x) => new URL(x.url).hostname === h).id);
    }, host);
    const riaperta = await aspettaFinestra(app, (w) => new URL(w.url()).hostname === host, 'la pagina riaperta');
    await riaperta.waitForLoadState('load');
    await riaperta.mouse.click(400, 20);
    await new Promise((r) => setTimeout(r, 1200));
    expect((await statoScheda(app, host)).giudizio.mediaPct).toBe(50);
  } finally {
    if (app) await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

// #349.4 — la scheda riaperta portata su un'altra pagina senza toccarla salvava la pagina nuova come letta fin lì, e al
// riavvio dopo la pagina nuova saltava a metà.
test('una pagina nuova nella scheda riaperta non eredita la lettura di quella di prima', async ({ testServer }) => {
  test.setTimeout(180_000);
  const [primo, secondo, nuova, altra] = ['Primo', 'Secondo', 'Nuova', 'Altra'].map((t) => testServer.html(ARTICOLO.replace('Articolo lungo', t)));
  const userData = cartellaTemporanea('filo-lettura-altrove-');
  let app;
  try {
    app = await lancia(userData);
    const shell = await primaFinestra(app);
    await primaSessione(app);
    const letta = await leggiAMeta(app, shell, primo);
    await leggiAMeta(app, shell, secondo);
    app = await riavvia(app, userData, shell);

    // Riaperta e tornata al punto, poi un altro indirizzo scritto nella barra: niente gesti nella pagina.
    await expect.poll(() => schedaPer(app, secondo), { timeout: 30_000 }).not.toBeNull();
    const { id: idPrimo } = await schedaPer(app, primo);
    await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(id), idPrimo);
    await tutteAl(app, primo, letta);
    await app.evaluate(({ BrowserWindow }, [id, u]) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.navigate(id, u), [idPrimo, nuova]);
    await inCima(app, nuova);
    expect((await schedaPer(app, nuova)).scrollPct, 'della pagina nuova non si sa fin dove è letta').toBeNull();
    // Ancora in attesa di caricarsi, portata altrove: la pagina che arriva non salta al punto di quella salvata.
    const { id: idSecondo } = await schedaPer(app, secondo);
    await app.evaluate(({ BrowserWindow }, [id, u]) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.navigate(id, u), [idSecondo, altra]);
    await inCima(app, altra);
    expect((await schedaPer(app, altra)).scrollPct).toBeNull();

    app = await riavvia(app, userData, await primaFinestra(app));
    await expect.poll(() => schedaPer(app, nuova), { timeout: 30_000 }).not.toBeNull();
    expect((await schedaPer(app, nuova)).scrollPct, 'la pulizia non la deve credere letta a metà').toBeNull();
    expect((await schedaPer(app, altra)).scrollPct).toBeNull();
    const { id: idNuova } = await schedaPer(app, nuova);
    await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.activate(id), idNuova);
    await inCima(app, nuova);
  } finally {
    if (app) await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

// #2944 — sotto carico lo script del ritorno al punto arrivava alla pagina quando la scheda aveva già il documento dopo,
// e lo faceva saltare a metà. Qui il ritardo è fisso: gli script restano in coda finché la pagina dopo non ha caricato.
test('il ritorno al punto arrivato in ritardo non sposta la pagina dopo nella stessa scheda', async ({ testServer }) => {
  test.setTimeout(90_000);
  const [primo, nuova] = ['Primo', 'Nuova'].map((t) => testServer.html(ARTICOLO.replace('Articolo lungo', t)));
  const userData = cartellaTemporanea('filo-lettura-in-ritardo-');
  let app;
  try {
    app = await lancia(userData);
    await primaFinestra(app);
    await app.evaluate(({ BrowserWindow }, [u, dopo]) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const id = tm.openTab(u, { restoreScrollPct: 50 });
      const wc = tm.tabs.find((t) => t.id === id).view.webContents;
      const esegui = wc.executeJavaScript.bind(wc);
      const inCoda = [];
      globalThis.__ritorniTrattenuti = 0;
      wc.executeJavaScript = (js, ...resto) => {
        if (!/scrollTo\(/.test(js)) return esegui(js, ...resto);
        globalThis.__ritorniTrattenuti += 1;
        return new Promise((ok) => inCoda.push(() => esegui(js, ...resto).then(ok, ok)));
      };
      wc.once('did-finish-load', () => setImmediate(() => {
        wc.once('did-finish-load', () => { wc.executeJavaScript = esegui; inCoda.splice(0).forEach((f) => f()); });
        tm.navigate(id, dopo);
      }));
    }, [primo, nuova]);
    await inCima(app, nuova);
    expect(await app.evaluate(() => globalThis.__ritorniTrattenuti), 'il ritorno al punto della prima pagina è partito').toBeGreaterThan(0);
  } finally {
    if (app) await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

// #2944.1 — come un sito di documentazione: l'ancora segue la lettura e il resto dell'articolo arriva dopo il
// caricamento. Il primo tentativo cambia l'ancora; il secondo, quello per il testo arrivato tardi, deve partire lo stesso.
const DOCUMENTAZIONE = `<title>Documentazione</title><body style="margin:0;font:18px serif">${paragrafi}<script>
  addEventListener('scroll', () => history.replaceState(null, '', '#y' + Math.round(scrollY)));
  addEventListener('load', () => setTimeout(() => document.body.insertAdjacentHTML('beforeend', ${JSON.stringify(paragrafi)}), 150));
</script></body>`;
test('la pagina che segna l\'ancora mentre la si scorre torna al punto anche col testo arrivato dopo', async ({ testServer }) => {
  test.setTimeout(90_000);
  const url = testServer.html(DOCUMENTAZIONE);
  const userData = cartellaTemporanea('filo-lettura-ancora-');
  let app;
  try {
    app = await lancia(userData);
    await primaFinestra(app);
    await app.evaluate(({ BrowserWindow }, u) => {
      BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.openTab(u, { restoreScrollPct: 50 });
    }, url);
    const w = await aspettaFinestra(app, (x) => x.url().startsWith(url), 'la documentazione');
    await w.waitForLoadState('load');
    await expect.poll(() => w.evaluate(() => location.hash), { message: 'il primo tentativo ha cambiato l\'ancora' }).toMatch(/^#y\d+/);
    await new Promise((r) => setTimeout(r, 1500));
    const pos = await posizione(w);
    expect(pos, 'riaperta a metà, resta a metà anche dopo il testo arrivato tardi').toBeGreaterThanOrEqual(47);
    expect(pos).toBeLessThanOrEqual(53);
  } finally {
    if (app) await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});

// #349.4 — le strade che dopo la riapertura riusano la lettura salvata: se una tornasse alla posizione della pagina
// ricaricata (in cima, o ancora da caricare) l'articolo ripartirebbe dall'inizio.
test('chiusa, archiviata dalla pulizia o duplicata mentre si carica, la scheda riaperta riparte dal punto', async ({ testServer }) => {
  test.setTimeout(180_000);
  const [chiusa, archiviata, copiata] = ['Chiusa', 'Archiviata', 'Copiata'].map((t) => testServer.html(ARTICOLO.replace('Articolo lungo', t)));
  const userData = cartellaTemporanea('filo-lettura-strade-');
  let app;
  try {
    app = await lancia(userData);
    const shell = await primaFinestra(app);
    await primaSessione(app);
    const lette = {};
    for (const u of [chiusa, archiviata, copiata]) lette[u] = await leggiAMeta(app, shell, u);
    app = await riavvia(app, userData, shell);
    await expect.poll(() => schedaPer(app, copiata), { timeout: 30_000 }).not.toBeNull();

    // La pulizia della riapertura archivia l'articolo senza che sia stato toccato; riaperto dall'archivio torna al punto.
    await app.evaluate(async ({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      globalThis.SN_TAB_TRIAGE_DECIDE = async ({ tabs }) => ({
        decisions: tabs.map((t, i) => ({ i, action: t.url === u ? 'archive' : 'keep', reason: 'test' })),
      });
      return tm.runAutoTriage({ trigger: 'reopen' });
    }, archiviata);
    expect(await schedaPer(app, archiviata)).toBeNull();
    expect(await schedaPer(app, chiusa)).not.toBeNull();
    const nellArchivio = () => app.evaluate(async (_, u) => (await globalThis.SN_ARCHIVED_TABS.list()).find((x) => x.url === u)?.scrollPosition ?? null, archiviata);
    await expect.poll(nellArchivio, { message: 'l’archivio tiene fin dove era arrivata la lettura' }).toBe(lette[archiviata]);
    await app.evaluate(async ({ BrowserWindow }, u) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      const e = (await globalThis.SN_ARCHIVED_TABS.list()).find((x) => x.url === u);
      return tm.riapriDallArchivio(e);
    }, archiviata);
    await tutteAl(app, archiviata, lette[archiviata]);

    // Chiusa prima di essere aperta e riaperta con «Riapri scheda chiusa».
    const { id: idChiusa } = await schedaPer(app, chiusa);
    await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.closeTab(id), idChiusa);
    await expect.poll(() => pagineSu(app, chiusa).length, { message: 'la scheda chiusa se ne va' }).toBe(0);
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.riapriChiusa());
    await tutteAl(app, chiusa, lette[chiusa]);

    // Aperta e duplicata subito, mentre la pagina si sta ancora caricando: la copia parte dallo stesso punto.
    const { id: idCopiata } = await schedaPer(app, copiata);
    await app.evaluate(async ({ BrowserWindow }, id) => {
      const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
      tm.activate(id);
      return tm.duplicateTab(id);
    }, idCopiata);
    await tutteAl(app, copiata, lette[copiata], 2);
  } finally {
    if (app) await chiudiApp(app);
    rmSync(userData, { recursive: true, force: true });
  }
});
