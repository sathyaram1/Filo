// #2373 — registra schermo, microfono e telecamera, con i dispositivi finti di Chromium: avvio dalla barra, dal doppio
// Ctrl e R e dalla chat; tre secondi; stop; «solo schermo» lascia un file col video e senza audio, «tutto» due file
// (schermo e telecamera) con l'audio. Permessi mancanti e disco pieno si dicono. Da #2373.1: fermata subito, Scarta e
// Annulla, una finestra, apri e mostra nella cartella, solo microfono, Wayland. Logica: tests/unit/registrazione*.test.mjs.

import { test, expect } from './fixtures/electron.mjs';
import { readdirSync, readFileSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { premiNellaBarra, barraPage, comandaBarra, pannelloFermo } from './helpers/barra.mjs';
import { home, modelloFinto, ripristina, chiedi } from './helpers/chatFinta.mjs';

const SHOTS = 'tests/.shots';
mkdirSync(SHOTS, { recursive: true });

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });

// Il modulo della registrazione e gli scaricamenti, presi dal main come li usa l'app.
test.beforeEach(async ({ app }) => {
  await app.evaluate(({ app: a }) => {
    const rq = process.mainModule.require;
    const p = rq('node:path');
    globalThis.__reg = rq(p.join(a.getAppPath(), 'src', 'main', 'registrazione.js'));
    globalThis.__dl = rq(p.join(a.getAppPath(), 'src', 'main', 'services', 'downloads.js'));
  });
});

async function finestra(app) {
  let p = null;
  await expect.poll(() => { p = app.windows().find((w) => w.url().startsWith('filo://registra/')) || null; return !!p; },
    { timeout: 15_000, message: 'la finestra della registrazione non è comparsa' }).toBe(true);
  return p;
}
const stato = (app) => app.evaluate(() => globalThis.__reg._perProve.stato());
// Un tasto che chiude la finestra la distrugge col proprio clic, a volte prima che Playwright ne abbia la conferma
// (#3010): si tollera solo la pagina chiusa, e si prova che la registrazione e la sua finestra non ci sono più.
async function cliccaEChiudi(app, tasto) {
  await tasto.click().catch((e) => { if (!/has been closed|Target closed/.test(String(e))) throw e; });
  await expect.poll(() => stato(app)).toBeNull();
  await expect.poll(() => app.windows().some((w) => !w.isClosed() && w.url().startsWith('filo://registra/'))).toBe(false);
}
const cartellaDownload = (app) => app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
function registrazioni(dir) {
  try { return readdirSync(dir).filter((n) => n.endsWith('.webm')).sort(); } catch (_) { return []; }
}

// Cosa c'è davvero in un file: lo si fa suonare in Chromium, e si contano i byte di video e di audio decodificati.
const decodifica = (app, file) => app.evaluate(async ({ BrowserWindow }, b64) => {
  const w = new BrowserWindow({ show: false, webPreferences: { backgroundThrottling: false, partition: 'prova-decodifica' } });
  try {
    await w.loadURL('about:blank');
    return await w.webContents.executeJavaScript(`new Promise((ok) => {
      const v = document.createElement('video');
      v.muted = true;
      v.src = 'data:video/webm;base64,${b64}';
      document.body.appendChild(v);
      v.onerror = () => ok({ errore: String(v.error && v.error.message) });
      v.play().catch(() => {});
      setTimeout(() => ok({ video: v.webkitVideoDecodedByteCount, audio: v.webkitAudioDecodedByteCount, larga: v.videoWidth }), 2500);
    })`, true);
  } finally { w.destroy(); }
}, readFileSync(file).toString('base64'));

// Schermo scelto dall'elenco di Filo (nel contenitore non c'è il selettore di macOS), pillola, tre secondi, stop.
async function registraTreSecondi(app, p, { ferma, fonte = '#fonti .fonte[data-tipo="schermo"]' } = {}) {
  await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
  const t0 = Date.now();
  await p.locator(fonte).first().click();
  await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
  const avvio = Date.now() - t0;
  await expect.poll(async () => (await stato(app))?.fase).toBe('registra');
  await p.waitForTimeout(3_000);
  await expect(p.locator('#tempo')).toHaveText(/^0:0[3-9]$/);
  const t1 = Date.now();
  if (ferma) await ferma(); else await p.locator('#ferma').click();
  await expect(p.locator('#fine')).toBeVisible({ timeout: 20_000 });
  const fine = Date.now() - t1;
  console.log(`[registra] dalla scelta all'indicatore ${avvio} ms, dallo stop al riquadro ${fine} ms`);
  expect(avvio).toBeLessThan(8_000);
  expect(fine).toBeLessThan(8_000);
}

test('dalla barra: «solo schermo» lascia un file solo, col video e senza audio, nei Download e nel loro elenco', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await premiNellaBarra(app, 'registra');
  const p = await finestra(app);
  // Il pulsante della barra mentre registra diventa «Ferma la registrazione».
  await p.locator('#fonti .fonte[data-tipo="schermo"]').first().waitFor();
  await p.waitForTimeout(300);
  await p.screenshot({ path: join(SHOTS, 'registra-scelta.png') });
  const barra = await barraPage(app);
  await registraTreSecondi(app, p, {
    ferma: async () => {
      await comandaBarra(app, 'clic');
      await pannelloFermo(barra);
      await expect(barra.locator('#nav .ico[data-id="registra"]')).toHaveAttribute('aria-label', /Ferma la registrazione/);
      await p.screenshot({ path: join(SHOTS, 'registra-indicatore.png') });
      // Il fumetto del tasto sta dentro la finestra dell'indicatore.
      await p.locator('#ferma').hover();
      await p.waitForTimeout(900);
      await p.screenshot({ path: join(SHOTS, 'registra-indicatore-fumetto.png') });
      await barra.locator('#nav .ico[data-id="registra"]').click();
    },
  });
  // L'anteprima trova la durata che MediaRecorder non scrive, e torna all'inizio.
  await expect.poll(() => p.locator('#v-grande').evaluate((v) => (Number.isFinite(v.duration) ? v.duration : -1))).toBeGreaterThan(2.5);
  expect(await p.locator('#v-grande').evaluate((v) => v.duration)).toBeLessThan(6);
  await expect.poll(() => p.locator('#v-grande').evaluate((v) => v.currentTime)).toBe(0);
  await p.screenshot({ path: join(SHOTS, 'registra-riquadro.png') });
  // Le tre tracce si offrono tutte; si tiene solo lo schermo.
  await expect(p.locator('#scelte .scelta')).toHaveCount(3);
  await p.locator('#scelte .scelta[data-traccia="microfono"]').click();
  await p.locator('#scelte .scelta[data-traccia="telecamera"]').click();
  await expect(p.locator('#scelte .scelta[aria-pressed="true"]')).toHaveCount(1);
  await expect(p.locator('#v-grande')).toHaveJSProperty('muted', true);
  await p.locator('#salva').click();
  await expect(p.locator('#salvati')).toBeVisible({ timeout: 20_000 });
  await expect(p.locator('#file .riga')).toHaveCount(1);
  await p.waitForTimeout(400);
  await p.screenshot({ path: join(SHOTS, 'registra-salvati.png') });

  const file = registrazioni(dir);
  expect(file).toHaveLength(1);
  expect(file[0]).toMatch(/^Registrazione schermo \d{4}-\d\d-\d\d \d\d\.\d\d\.\d\d\.webm$/);
  const d = await decodifica(app, join(dir, file[0]));
  expect(d.errore).toBeUndefined();
  expect(d.video).toBeGreaterThan(0);
  expect(d.larga).toBeGreaterThan(0);
  expect(d.audio).toBe(0);
  // Nell'elenco degli scaricamenti, completata, e il riquadro la apre da lì.
  const voce = await app.evaluate(() => globalThis.__dl.list()
    .find((r) => /^Registrazione schermo/.test(r.filename)));
  expect(voce && voce.state).toBe('completed');
  // I file di lavoro non restano.
  expect(await stato(app)).toMatchObject({ fase: 'salvato' });
  await cliccaEChiudi(app, p.locator('#salvati [data-azione="chiudi"]'));
  const lavoro = await app.evaluate(({ app: a }) => {
    const fs = process.mainModule.require('node:fs');
    try { return fs.readdirSync(process.mainModule.require('node:path').join(a.getPath('userData'), 'registrazioni')); } catch (_) { return []; }
  });
  expect(lavoro).toEqual([]);
});

test('dalla chat avvia e ferma; «tutto» lascia schermo e telecamera, tutti e due con l\'audio del microfono', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await modelloFinto(app, [
    // Riuscite, avvio e fermata chiudono il turno da sole (TERMINALI): il modello non viene richiamato in mezzo.
    { text: '', toolCalls: [{ id: 'r1', name: 'REGISTRA_SCHERMO', arguments: '{}' }] },
    { text: '', toolCalls: [{ id: 'r2', name: 'REGISTRA_SCHERMO', arguments: JSON.stringify({ ferma: true }) }] },
    { text: 'Fatto.' },
  ]);
  try {
    const page = await home(app);
    await chiedi(page, 'registra lo schermo');
    const p = await finestra(app);
    await registraTreSecondi(app, p, { ferma: () => chiedi(page, 'ferma la registrazione') });
    // Tutte e tre spuntate di serie.
    await expect(p.locator('#scelte .scelta[aria-pressed="true"]')).toHaveCount(3);
    await expect(p.locator('#v-piccolo')).toBeVisible();
    await p.locator('#salva').click();
    await expect(p.locator('#file .riga')).toHaveCount(2, { timeout: 20_000 });
  } finally { await ripristina(app); }
  const file = registrazioni(dir);
  expect(file.map((n) => n.split(' ')[1])).toEqual(['schermo', 'telecamera']);
  for (const f of file) {
    const d = await decodifica(app, join(dir, f));
    expect(d.video, f).toBeGreaterThan(0);
    expect(d.audio, f).toBeGreaterThan(0);
  }
});

// I tasti come li manda la tastiera alla scheda davanti: «tocco» è Ctrl premuto e lasciato.
const premi = (app, passi) => app.evaluate(async ({ BrowserWindow }, passi) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
  for (const p of passi) {
    if (p === 'tocco') {
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'Control', modifiers: ['control'] });
      await new Promise((r) => setTimeout(r, 40));
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'Control' });
      continue;
    }
    wc.sendInputEvent({ type: p[0], keyCode: p[1] });
  }
}, passi);
const doppioCtrlR = (app) => premi(app, ['tocco', 'tocco', ['keyDown', 'r'], ['keyUp', 'r']]);

test('doppio Ctrl e R avvia, lo stesso gesto la ferma, Esc sul riquadro salva tutto e chiude', async ({ app, openTab, testServer }) => {
  const dir = await cartellaDownload(app);
  await testServer.openReady(openTab, '<!doctype html><title>Pagina</title><h1>Una pagina</h1>');
  await doppioCtrlR(app);
  const p = await finestra(app);
  await registraTreSecondi(app, p, { ferma: () => doppioCtrlR(app) });
  await p.keyboard.press('Escape');
  await expect.poll(() => stato(app), { timeout: 20_000 }).toBeNull();
  expect(registrazioni(dir).map((n) => n.split(' ')[1])).toEqual(['schermo', 'telecamera']);
});

test('microfono negato su Windows: registra il resto, lo dice, e la traccia barrata porta dove si concede', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await app.evaluate(() => {
    globalThis.__aperti = [];
    globalThis.__reg._perProve.sistema({
      piattaforma: 'win32', permessi: { microphone: 'denied', camera: 'granted' }, apri: (u) => globalThis.__aperti.push(u),
    });
  });
  // Col tema scuro, che la finestra prende da Filo.
  await app.evaluate(async () => { await globalThis.__filoHandlers.applySettingsUpdate({ theme: 'dark' }); });
  try {
    await premiNellaBarra(app, 'registra');
    const p = await finestra(app);
    // La scelta arriva con l'elenco: nel contenitore circa dieci secondi, come in registraTreSecondi.
    await expect(p.locator('#tracce-scelta .traccia.manca[data-traccia="microfono"]')).toHaveCount(1, { timeout: 15_000 });
    await expect(p.locator('html')).toHaveAttribute('data-sn-theme', 'dark');
    await registraTreSecondi(app, p, {
      ferma: async () => {
        const mic = p.locator('#tracce-pillola .traccia.manca[data-traccia="microfono"]');
        // Il perché intero sta nella riga dell'indicatore nei primi secondi; il fumetto dell'icona dice cosa fare.
        await expect(p.locator('#avviso')).toContainText('Il sistema non dà il microfono a Filo');
        await expect(mic).toHaveAttribute('title', 'Concedi il microfono');
        await p.screenshot({ path: join(SHOTS, 'registra-indicatore-scuro.png') });
        await mic.click();
        await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual(['ms-settings:privacy-microphone']);
        await p.locator('#ferma').click();
      },
    });
    // Il microfono non si offre; la nota dice perché.
    await expect(p.locator('#scelte .scelta')).toHaveCount(2);
    await expect(p.locator('#nota')).toContainText('microfono');
    await p.screenshot({ path: join(SHOTS, 'registra-riquadro-scuro.png') });
    await p.locator('#salva').click();
    await expect(p.locator('#file .riga')).toHaveCount(2, { timeout: 20_000 });
  } finally {
    await app.evaluate(() => globalThis.__reg._perProve.sistema(null));
  }
  for (const f of registrazioni(dir)) {
    const d = await decodifica(app, join(dir, f));
    expect(d.audio, f).toBe(0);
    expect(d.video, f).toBeGreaterThan(0);
  }
});

test('Mac senza il permesso dello schermo: un riquadro lo dice e porta alle impostazioni, niente registra', async ({ app }) => {
  await app.evaluate(() => {
    globalThis.__aperti = [];
    globalThis.__reg._perProve.sistema({
      piattaforma: 'darwin', selettore: false, permessi: { screen: 'denied', microphone: 'granted', camera: 'granted' },
      apri: (u) => globalThis.__aperti.push(u),
    });
  });
  try {
    await premiNellaBarra(app, 'registra');
    const p = await finestra(app);
    await expect(p.locator('#avviso-riquadro')).toBeVisible();
    await expect(p.locator('#avviso-frase')).toContainText('non lascia registrare lo schermo');
    await p.screenshot({ path: join(SHOTS, 'registra-permesso-mac.png') });
    await p.locator('#apri-impostazioni').click();
    await expect.poll(() => app.evaluate(() => globalThis.__aperti))
      .toEqual(['x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture']);
    await cliccaEChiudi(app, p.locator('#avviso-riquadro [data-azione="chiudi"]'));
  } finally {
    await app.evaluate(() => globalThis.__reg._perProve.sistema(null));
  }
});

test('disco quasi pieno: avvisa prima sull\'indicatore, poi si ferma da sé e tiene quello che ha', async ({ app }) => {
  const dir = await cartellaDownload(app);
  const MB = 1024 * 1024;
  const disco = (liberi) => app.evaluate((_e, l) => {
    globalThis.__reg._perProve.sistema({ liberi: () => l });
  }, liberi);
  try {
    // Già pieno: non parte, e lo dice.
    await disco(10 * MB);
    const r = await app.evaluate(() => globalThis.__reg.avvia({}));
    expect(r).toMatchObject({ ok: false, frase: expect.stringContaining('libera un po\' di spazio') });
    expect(await stato(app)).toBeNull();
    await disco(5000 * MB);
    await premiNellaBarra(app, 'registra');
    const p = await finestra(app);
    await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
    await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
    await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
    await p.waitForTimeout(2_000);
    // A pochi minuti dalla fine dello spazio l'indicatore lo dice.
    await disco(305 * MB);
    await app.evaluate(() => globalThis.__reg._perProve.controllaDisco());
    await expect(p.locator('#avviso')).toContainText('Il disco è quasi pieno: fra circa');
    await p.screenshot({ path: join(SHOTS, 'registra-indicatore-disco.png') });
    await disco(1 * MB);
    await app.evaluate(() => globalThis.__reg._perProve.controllaDisco());
    await expect(p.locator('#fine')).toBeVisible({ timeout: 20_000 });
    await expect(p.locator('#nota')).toContainText('ho fermato la registrazione');
    await disco(5000 * MB);
    await p.locator('#salva').click();
    await expect(p.locator('#file .riga')).toHaveCount(2, { timeout: 20_000 });
  } finally {
    await app.evaluate(() => globalThis.__reg._perProve.sistema(null));
  }
  for (const f of registrazioni(dir)) expect(statSync(join(dir, f)).size).toBeGreaterThan(1000);
});

test('una registrazione interrotta a metà non si perde: la pagina che muore e Filo chiuso di colpo finiscono nei Download', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await premiNellaBarra(app, 'registra');
  const p = await finestra(app);
  await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
  await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
  await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
  // Sotto carico lo schermo consegna il primo fotogramma anche dopo tre secondi (#2972): si aspetta che sia sul disco.
  await expect.poll(async () => { const b = await app.evaluate(() => globalThis.__reg._perProve.byteUtili()); return b.schermo > 0 && b.telecamera > 0; },
    { timeout: 30_000, message: 'schermo e telecamera non hanno scritto un fotogramma' }).toBe(true);
  await uccidiLaPagina(app);
  await expect.poll(() => registrazioni(dir).length, { timeout: 10_000 }).toBe(2);
  // Alla riapertura la copia rimasta si salva anche lei, schermo e telecamera, e la cartella di lavoro si svuota.
  expect(await app.evaluate(() => globalThis.__reg.recupera())).toBe(2);
  expect(registrazioni(dir)).toHaveLength(4);
  for (const f of registrazioni(dir)) {
    const d = await decodifica(app, join(dir, f));
    expect(d.video, f).toBeGreaterThan(0);
  }
  expect(await lavoroRimasto(app)).toEqual([]);
});

// Una copia dei file di lavoro, come li lascerebbe Filo chiuso di colpo; poi la pagina della registrazione muore.
async function uccidiLaPagina(app) {
  const lavoro = (await stato(app)).dir;
  await app.evaluate((_e, d) => { process.mainModule.require('node:fs').cpSync(d, `${d}-rimasta`, { recursive: true }); }, lavoro);
  await app.evaluate(({ BrowserWindow }) => {
    const wc = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('filo://registra/')).webContents;
    process.kill(wc.getOSProcessId(), 'SIGKILL');
  });
  await expect.poll(() => stato(app), { timeout: 20_000 }).toBeNull();
}
const lavoroRimasto = (app) => app.evaluate(({ app: a }) => process.mainModule.require('node:fs')
  .readdirSync(process.mainModule.require('node:path').join(a.getPath('userData'), 'registrazioni')));

// #2972 — Chromium sotto carico consegna per primo un pezzo di un byte. Lo schermo che ha scritto solo quello non ha
// niente da salvare: non deve far perdere la telecamera, né lasciare la cartella di lavoro e scaricamenti annullati.
test('una traccia con un solo byte sul disco non fa perdere le altre: la pagina che muore e la riapertura salvano la telecamera', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await app.evaluate(() => globalThis.__reg._perProve.sistema({ soloPrimoByte: ['schermo'] }));
  try {
    await premiNellaBarra(app, 'registra');
    const p = await finestra(app);
    await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
    await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
    await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
    await expect.poll(async () => { const s = await stato(app); return s.scritti.schermo === 1 && (await app.evaluate(() => globalThis.__reg._perProve.byteUtili())).telecamera > 0; },
      { timeout: 30_000 }).toBe(true);
    await uccidiLaPagina(app);
  } finally {
    await app.evaluate(() => globalThis.__reg._perProve.sistema(null));
  }
  await expect.poll(() => registrazioni(dir).map((n) => n.split(' ')[1]), { timeout: 10_000 }).toEqual(['telecamera']);
  expect(await app.evaluate(() => globalThis.__reg.recupera())).toBe(1);
  expect(registrazioni(dir).map((n) => n.split(' ')[1])).toEqual(['telecamera', 'telecamera']);
  for (const f of registrazioni(dir)) expect((await decodifica(app, join(dir, f))).video, f).toBeGreaterThan(0);
  expect(await lavoroRimasto(app)).toEqual([]);
  expect(await app.evaluate(() => globalThis.__dl.list().filter((r) => r.state !== 'completed').map((r) => `${r.filename} ${r.state}`))).toEqual([]);
});

// ── #2373.1 ──

// Cosa offre il riquadro, spuntato.
const offerte = (p) => p.locator('#scelte .scelta[aria-pressed="true"]').evaluateAll((l) => l.map((b) => b.dataset.traccia));

test('fermata entro il primo secondo: schermo e telecamera offerti finiscono nei Download, col video', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await premiNellaBarra(app, 'registra');
  const p = await finestra(app);
  await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
  await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
  await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
  await p.waitForTimeout(200);
  const t1 = Date.now();
  await p.locator('#ferma').click();
  await expect(p.locator('#fine')).toBeVisible({ timeout: 20_000 });
  console.log(`[registra] fermata subito: dallo stop al riquadro ${Date.now() - t1} ms`);
  expect(await offerte(p)).toEqual(['schermo', 'microfono', 'telecamera']);
  await p.locator('#salva').click();
  await expect(p.locator('#salvati')).toBeVisible({ timeout: 20_000 });
  const salvati = registrazioni(dir);
  expect(salvati.map((n) => n.split(' ')[1])).toEqual(['schermo', 'telecamera']);
  for (const f of salvati) expect((await decodifica(app, join(dir, f))).video, f).toBeGreaterThan(0);
});

async function telecameraNonOfferta(app, sistemaFinto, foto) {
  const dir = await cartellaDownload(app);
  await app.evaluate((_e, s) => globalThis.__reg._perProve.sistema(s), sistemaFinto);
  try {
    await premiNellaBarra(app, 'registra');
    const p = await finestra(app);
    await registraTreSecondi(app, p);
    expect(await offerte(p)).toEqual(['schermo', 'microfono']);
    await expect(p.locator('#nota')).toContainText('La telecamera non ha fatto in tempo a registrare niente.');
    if (foto) await p.screenshot({ path: join(SHOTS, foto) });
    await p.locator('#salva').click();
    await expect(p.locator('#file .riga')).toHaveCount(1, { timeout: 20_000 });
  } finally {
    await app.evaluate(() => globalThis.__reg._perProve.sistema(null));
  }
  expect(registrazioni(dir).map((n) => n.split(' ')[1])).toEqual(['schermo']);
}

test('una traccia che non ha scritto niente non si offre, e il riquadro dice perché', async ({ app }) => {
  await telecameraNonOfferta(app, { senzaPezzi: ['telecamera'] }, 'registra-riquadro-traccia-vuota.png');
});

// #2972: un file col solo primo byte ha byte sul disco ma nessun fotogramma, e vale quanto uno vuoto.
test('una traccia che ha scritto un byte solo non si offre, e il riquadro dice perché', async ({ app }) => {
  await telecameraNonOfferta(app, { soloPrimoByte: ['telecamera'] });
});

// #2972.1 — un file che c'è ma per un attimo non si legge (un antivirus lo tiene aperto) non vale «senza fotogrammi»:
// si offre, il salvataggio fallisce e lo dice, i file di lavoro restano, e riprovando la traccia arriva nei Download.
async function registraConFotogrammi(app) {
  await premiNellaBarra(app, 'registra');
  const p = await finestra(app);
  await expect(p.locator('#scelta')).toBeVisible({ timeout: 15_000 });
  await p.locator('#fonti .fonte[data-tipo="schermo"]').first().click();
  await expect(p.locator('#pillola')).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => { const b = await app.evaluate(() => globalThis.__reg._perProve.byteUtili()); return b.schermo > 0 && b.telecamera > 0; },
    { timeout: 30_000, message: 'schermo e telecamera non hanno scritto un fotogramma' }).toBe(true);
  return p;
}
const bloccaTelecamera = (app, si) => app.evaluate((_e, s) => globalThis.__reg._perProve.sistema(s ? { illeggibili: ['telecamera'] } : null), si);
const tipi = (dir) => registrazioni(dir).map((n) => n.split(' ')[1]);

test('una traccia che per un attimo non si legge si offre lo stesso: il salvataggio lo dice, e riprovando arriva nei Download', async ({ app }) => {
  const dir = await cartellaDownload(app);
  const p = await registraConFotogrammi(app);
  const lavoro = (await stato(app)).dir;
  await bloccaTelecamera(app, true);
  try {
    await p.locator('#ferma').click();
    await expect(p.locator('#fine')).toBeVisible({ timeout: 20_000 });
    expect(await offerte(p)).toEqual(['schermo', 'microfono', 'telecamera']);
    await expect(p.locator('#nota')).not.toContainText('telecamera');
    await p.locator('#salva').click();
    await expect(p.locator('#nota')).toHaveText('Non sono riuscito a salvare: riprova.', { timeout: 20_000 });
    expect(await stato(app)).toMatchObject({ fase: 'fine' });
    expect(readdirSync(lavoro)).toContain('telecamera.webm');
    await expect(p.locator('#salva')).toBeEnabled();
  } finally {
    await bloccaTelecamera(app, false);
  }
  await p.locator('#salva').click();
  await expect(p.locator('#file .riga')).toHaveCount(2, { timeout: 20_000 });
  expect(tipi(dir).filter((t) => t === 'telecamera')).toHaveLength(1);
  for (const f of registrazioni(dir).filter((n) => n.split(' ')[1] === 'telecamera')) expect((await decodifica(app, join(dir, f))).video, f).toBeGreaterThan(0);
  expect(existsSync(lavoro)).toBe(false);
});

test('una traccia che non si legge quando la pagina muore o alla riapertura non si cancella: resta per la volta dopo', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await registraConFotogrammi(app);
  await bloccaTelecamera(app, true);
  try {
    await uccidiLaPagina(app);
    await expect.poll(() => tipi(dir), { timeout: 10_000 }).toEqual(['schermo']);
    // Le due cartelle di lavoro sono rimaste: i loro schermi si salvano, le telecamere no, e le cartelle restano ancora.
    expect(await app.evaluate(() => globalThis.__reg.recupera())).toBe(2);
    expect(await lavoroRimasto(app)).toHaveLength(2);
  } finally {
    await bloccaTelecamera(app, false);
  }
  await app.evaluate(() => globalThis.__reg.recupera());
  const telecamere = registrazioni(dir).filter((n) => n.split(' ')[1] === 'telecamera');
  expect(telecamere).toHaveLength(2);
  for (const f of telecamere) expect((await decodifica(app, join(dir, f))).video, f).toBeGreaterThan(0);
  expect(await lavoroRimasto(app)).toEqual([]);
  expect(await app.evaluate(() => globalThis.__dl.list().filter((r) => r.state !== 'completed' && r.state !== 'cancelled').map((r) => `${r.filename} ${r.state}`))).toEqual([]);
});

test('«Scarta» si annulla dallo stesso tasto e tiene tutto; lasciato andare butta i file di lavoro e non salva niente', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await premiNellaBarra(app, 'registra');
  const p = await finestra(app);
  await registraTreSecondi(app, p);
  const lavoro = (await stato(app)).dir;
  expect(readdirSync(lavoro).filter((n) => n.endsWith('.webm')).length).toBeGreaterThan(0);
  await p.locator('#scarta').click();
  await expect(p.locator('#scarta')).toHaveText('Annulla');
  await expect(p.locator('#salva')).toBeDisabled();
  await p.waitForTimeout(2_000);
  await p.locator('#scarta').click();
  await expect(p.locator('#scarta')).toHaveText('Scarta');
  await expect(p.locator('#salva')).toBeEnabled();
  // Oltre i secondi dello scarto: annullato, la registrazione c'è ancora.
  await p.waitForTimeout(5_500);
  expect(await stato(app)).toMatchObject({ fase: 'fine' });
  expect(readdirSync(lavoro).filter((n) => n.endsWith('.webm')).length).toBeGreaterThan(0);
  await p.locator('#scarta').click();
  await expect.poll(() => stato(app), { timeout: 12_000 }).toBeNull();
  expect(existsSync(lavoro)).toBe(false);
  expect(registrazioni(dir)).toEqual([]);
});

test('una finestra invece dello schermo intero; il file salvato si apre col clic e si mostra nella cartella col tasto destro', async ({ app }) => {
  const dir = await cartellaDownload(app);
  // Una finestra da registrare, come quella di un altro programma.
  await app.evaluate(async ({ BrowserWindow, app: a }) => {
    const w = new BrowserWindow({ width: 500, height: 360, show: true, title: 'Finestra da registrare', backgroundColor: '#c86432' });
    globalThis.__daRegistrare = w;
    await w.loadURL('data:text/html,<title>Finestra da registrare</title><h1>ciao</h1>');
    // Nel contenitore X non ha un gestore delle finestre, e senza non elenca le finestre: l'elenco vero più questa.
    const F = process.mainModule.require(process.mainModule.require('node:path').join(a.getAppPath(), 'src', 'main', 'services', 'fontiSchermo.js'));
    const id = w.getMediaSourceId();
    globalThis.__reg._perProve.sistema({
      fonti: async () => {
        const { schermi, finestre } = await F.elenca({ anteprima: { width: 320, height: 180 } });
        const mia = { id, tipo: 'finestra', nome: 'Finestra da registrare', anteprima: '', sorgente: { id, name: 'Finestra da registrare' } };
        return [...schermi, ...finestre.filter((f) => f.id !== id), mia];
      },
    });
    globalThis.__aperti = [];
    globalThis.__dlVeri = { openFile: globalThis.__dl.openFile, openFolder: globalThis.__dl.openFolder };
    globalThis.__dl.openFile = (id) => { globalThis.__aperti.push(['file', id]); return { ok: true }; };
    globalThis.__dl.openFolder = (id) => { globalThis.__aperti.push(['cartella', id]); return { ok: true }; };
  });
  try {
    await premiNellaBarra(app, 'registra');
    const p = await finestra(app);
    const fonte = '#fonti .fonte[data-tipo="finestra"]:has-text("Finestra da registrare")';
    await expect(p.locator(fonte)).toHaveCount(1, { timeout: 15_000 });
    await registraTreSecondi(app, p, { fonte });
    await p.locator('#scelte .scelta[data-traccia="microfono"]').click();
    await p.locator('#scelte .scelta[data-traccia="telecamera"]').click();
    await p.locator('#salva').click();
    await expect(p.locator('#file .riga')).toHaveCount(1, { timeout: 20_000 });
    const nome = await p.locator('#file .riga .nome').textContent();
    const d = await decodifica(app, join(dir, nome));
    expect(d.video).toBeGreaterThan(0);
    // Larga quanto la finestra, non quanto lo schermo.
    const schermo = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().size.width);
    expect(d.larga).toBeLessThan(schermo);
    const voce = await app.evaluate((_e, n) => globalThis.__dl.list().find((r) => r.filename === n), nome);
    expect(voce.savePath).toBe(join(dir, nome));
    await p.locator('#file .riga').click();
    await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([['file', voce.id]]);
    await p.locator('#file .riga').click({ button: 'right' });
    await expect(p.locator('#menu')).toBeVisible();
    await p.screenshot({ path: join(SHOTS, 'registra-salvati-menu.png') });
    await p.locator('#menu [data-voce="cartella"]').click();
    await expect.poll(() => app.evaluate(() => globalThis.__aperti)).toEqual([['file', voce.id], ['cartella', voce.id]]);
    await expect(p.locator('#menu')).toBeHidden();
  } finally {
    await app.evaluate(() => {
      globalThis.__reg._perProve.sistema(null);
      Object.assign(globalThis.__dl, globalThis.__dlVeri || {});
      try { globalThis.__daRegistrare.destroy(); } catch (_) {}
    });
  }
});

test('il solo microfono: un file audio registrato da Filo, che suona e non ha video', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await premiNellaBarra(app, 'registra');
  const p = await finestra(app);
  await registraTreSecondi(app, p);
  await p.locator('#scelte .scelta[data-traccia="schermo"]').click();
  await p.locator('#scelte .scelta[data-traccia="telecamera"]').click();
  expect(await offerte(p)).toEqual(['microfono']);
  await p.locator('#salva').click();
  await expect(p.locator('#file .riga')).toHaveCount(1, { timeout: 20_000 });
  const file = registrazioni(dir);
  expect(file).toHaveLength(1);
  expect(file[0]).toMatch(/^Registrazione audio /);
  const d = await decodifica(app, join(dir, file[0]));
  expect(d.errore).toBeUndefined();
  expect(d.audio).toBeGreaterThan(0);
  expect(d.video).toBe(0);
});

// #778.4: il sistema che alla prima richiesta delle finestre risponde a vuoto e alla seconda le dà. L'elenco le richiede,
// come Filo che guarda, e l'utente sceglie la finestra senza riaprire la scelta.
test('le finestre tornate vuote alla prima richiesta si richiedono: l\'elenco della registrazione offre quella dell\'altra app', async ({ app }) => {
  await app.evaluate(({ desktopCapturer }) => {
    const vera = desktopCapturer.getSources;
    globalThis.__finestreChieste = 0;
    desktopCapturer.getSources = async (o) => {
      if (!o.types.includes('window')) return vera.call(desktopCapturer, o);
      globalThis.__finestreChieste += 1;
      return globalThis.__finestreChieste === 1 ? [] : [{ id: 'window:4242:0', name: 'Errore - Programma di prova' }];
    };
  });
  await premiNellaBarra(app, 'registra');
  const p = await finestra(app);
  const t0 = Date.now();
  await expect(p.locator('#fonti .fonte[data-tipo="finestra"]', { hasText: 'Errore - Programma di prova' })).toBeVisible({ timeout: 15_000 });
  console.log(`[registra] elenco con la finestra richiesta in ${Date.now() - t0} ms`);
  await expect(p.locator('#fonti .fonte[data-tipo="schermo"]')).toHaveCount(1);
  expect(await app.evaluate(() => globalThis.__finestreChieste)).toBe(2);
  await p.screenshot({ path: join(SHOTS, 'registra-finestre-richieste.png') });
});

test('su Wayland lo schermo si sceglie nel selettore del sistema, con una richiesta sola, e niente elenco di Filo', async ({ app }) => {
  const dir = await cartellaDownload(app);
  await app.evaluate(({ app: a }) => {
    const F = process.mainModule.require(process.mainModule.require('node:path').join(a.getAppPath(), 'src', 'main', 'services', 'fontiSchermo.js'));
    globalThis.__richieste = 0;
    globalThis.__reg._perProve.sistema({
      selettore: 'wayland',
      // Il selettore di Wayland qui (X) non c'è: torna lo schermo, come se l'utente l'avesse scelto. La richiesta unica
      // del selettore vero la prova tests/unit/fontiSchermo.test.mjs; X a volte risponde a vuoto (#778.1), e si richiede.
      dalSelettore: async () => {
        globalThis.__richieste++;
        for (let i = 0; i < 4; i++) {
          const { schermi } = await F.elenca({ anteprima: { width: 1, height: 1 } });
          if (schermi[0]) return schermi[0].sorgente;
          await new Promise((ok) => setTimeout(ok, 500));
        }
        return null;
      },
    });
  });
  try {
    await premiNellaBarra(app, 'registra');
    await expect.poll(async () => (await stato(app))?.fase, { timeout: 15_000 }).toBe('registra');
    const p = await finestra(app);
    await expect(p.locator('#pillola')).toBeVisible();
    expect(await app.evaluate(() => globalThis.__richieste)).toBe(1);
    await p.waitForTimeout(2_000);
    await p.locator('#ferma').click();
    await expect(p.locator('#fine')).toBeVisible({ timeout: 20_000 });
    await p.locator('#salva').click();
    await expect(p.locator('#file .riga')).toHaveCount(2, { timeout: 20_000 });
    // Chiuso senza scegliere: niente parte, niente resta aperto.
    await cliccaEChiudi(app, p.locator('#salvati [data-azione="chiudi"]'));
    await app.evaluate(() => { globalThis.__reg._perProve.sistema({ selettore: 'wayland', dalSelettore: async () => null }); });
    const r = await app.evaluate(() => globalThis.__reg.avvia({}));
    expect(r).toMatchObject({ ok: false, annullata: true });
    expect(await stato(app)).toBeNull();
  } finally {
    await app.evaluate(() => globalThis.__reg._perProve.sistema(null));
  }
  const file = registrazioni(dir);
  expect(file.map((n) => n.split(' ')[1])).toEqual(['schermo', 'telecamera']);
  expect((await decodifica(app, join(dir, file[0]))).video).toBeGreaterThan(0);
});
