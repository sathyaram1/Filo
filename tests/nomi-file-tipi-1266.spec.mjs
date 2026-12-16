// #1266 — «Dai un nome sensato» oltre #950: foto HEIC, TIFF e video si leggono (o Filo dice perché no), i nomi di serie
// delle app di scansione si riconoscono, ogni file lasciato com'è compare col perché, e la rinomina che il disco
// rifiuta ha il suo avviso con «Riprova». Il modello dei nomi è finto: per un testo risponde con le prime righe, per
// un'immagine con «Foto prova N» o «Video prova N».

import { test, expect } from './fixtures/electron.mjs';
import { createServer } from 'node:http';
import { existsSync, writeFileSync, rmSync, readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { cartellaInCasa } from './helpers/percorsi.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { confirmText } from './helpers/confirm.mjs';
import { livelloAutonomia } from './helpers/autonomia.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { pdf } from './helpers/documentiFinti.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');

async function modelloDeiNomi(app) {
  await app.evaluate(async () => {
    const C = globalThis.SN_CONST;
    await globalThis.SN_STORAGE.updateSettings({
      useDefaultModels: false,
      apiKeys: { openrouter: 'k-test' },
      models: { [C.ACTIONS.FILE_NAME]: 'gemma', [C.ACTIONS.FILO_CHAT]: 'deepseek-flash' },
      modelRegistry: globalThis.SN_TEST_MODELS.registry,
    });
    globalThis.__nomiVisti = [];
    let n = 0;
    globalThis.SN_PROVIDERS.completeWithFallback = async ({ attempts, messages }) => {
      const u = messages.find((m) => m.role === 'user');
      const testo = typeof u.content === 'string' ? u.content : u.content.map((p) => p.text || '').join('\n');
      const immagine = Array.isArray(u.content) && u.content.some((p) => p.type === 'image_url');
      globalThis.__nomiVisti.push({ testo, immagine });
      n += 1;
      let text = 'NESSUN NOME';
      if (immagine) text = /è un video/.test(testo) ? `Video prova ${n}` : `Foto prova ${n}`;
      else {
        const m = /Nome attuale:[^\n]*\n\n([^\n]+)\n([^\n]+)/.exec(testo);
        if (m) text = `${m[1]} ${m[2]}`;
      }
      return { text, model: attempts[0].model, provider: attempts[0].provider, usage: {} };
    };
  });
}

// Una TIFF RGB senza compressione: quella che uno scanner salva quando non gli si chiede altro.
function tiff(width, height) {
  const dati = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) { dati[i * 3] = 200; dati[i * 3 + 1] = (i * 7) & 255; dati[i * 3 + 2] = 40; }
  const voci = [[256, 3, width], [257, 3, height], [258, 3, 8], [259, 3, 1], [262, 3, 2], [273, 4, 8], [277, 3, 3],
    [278, 3, height], [279, 4, dati.length]];
  const ifd = Buffer.alloc(2 + voci.length * 12 + 4);
  ifd.writeUInt16LE(voci.length, 0);
  voci.forEach(([id, tipo, v], i) => {
    const e = 2 + i * 12;
    ifd.writeUInt16LE(id, e); ifd.writeUInt16LE(tipo, e + 2); ifd.writeUInt32LE(1, e + 4);
    if (tipo === 3) ifd.writeUInt16LE(v, e + 8); else ifd.writeUInt32LE(v, e + 8);
  });
  const testa = Buffer.from([0x49, 0x49, 42, 0, 0, 0, 0, 0]);
  testa.writeUInt32LE(8 + dati.length, 4);
  return Buffer.concat([testa, dati, ifd]);
}

// Un video vero, registrato da Chromium stesso (MP4 se sa farlo, se no WebM): niente file binari nel repo.
async function videoDiProva(app) {
  return app.evaluate(async () => {
    const { BrowserWindow } = process.mainModule.require('electron');
    const w = new BrowserWindow({ show: false, width: 64, height: 64, webPreferences: { sandbox: true, partition: 'prova-video-1266', backgroundThrottling: false } });
    try {
      await w.loadURL('data:text/html;charset=utf-8,<body></body>');
      return await w.webContents.executeJavaScript(`(async () => {
        const c = document.createElement('canvas'); c.width = 96; c.height = 64;
        const x = c.getContext('2d');
        const tipo = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp8', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
        const r = new MediaRecorder(c.captureStream(10), { mimeType: tipo });
        const pezzi = [];
        r.ondataavailable = (e) => pezzi.push(e.data);
        r.start();
        for (let i = 0; i < 15; i++) {
          x.fillStyle = 'hsl(' + (i * 20) + ',80%,50%)'; x.fillRect(0, 0, 96, 64);
          x.fillStyle = '#fff'; x.fillRect(10 + i * 3, 20, 20, 20);
          await new Promise((o) => setTimeout(o, 80));
        }
        r.stop();
        await new Promise((o) => { r.onstop = o; });
        const b = new Uint8Array(await new Blob(pezzi).arrayBuffer());
        let s = '';
        for (const v of b) s += String.fromCharCode(v);
        return { ext: tipo.startsWith('video/mp4') ? '.mp4' : '.webm', b64: btoa(s) };
      })()`);
    } finally { await new Promise((ok) => { w.once('closed', ok); w.close(); }); }
  });
}

// La finta HEIC: l'intestazione di una foto dell'iPhone e niente immagine dentro, come una foto rovinata.
const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic\0\0\0\0mif1heic', 'latin1'), Buffer.alloc(64)]);
// Una HEIC vera e un MOV dell'iPhone in HEVC: qui (Linux) il sistema non li apre, Filo sì (D-368).
const HEIC_VERA = readFileSync(join(process.cwd(), 'tests', 'fixtures', 'provenienza', 'xmp-ai.heic'));
const MOV_HEVC = readFileSync(join(process.cwd(), 'tests', 'fixtures', 'nomi-file', 'IMG_4521.MOV'));

test('in chat, una cartella con HEIC, TIFF, un video e scansioni di CamScanner e Adobe Scan: ogni file ha un nome nuovo o il suo perché', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo'); // il popup di un costo 2 si prova a Conservativo (#530)
  test.setTimeout(150_000);
  const dir = cartellaInCasa('filo-nomi-1266-');
  const video = await videoDiProva(app);
  const nomeVideo = `VID_20260301_101233${video.ext}`;
  writeFileSync(join(dir, 'IMG_1234.HEIC'), HEIC_VERA);
  writeFileSync(join(dir, 'scan0001.tif'), tiff(120, 160));
  writeFileSync(join(dir, nomeVideo), Buffer.from(video.b64, 'base64'));
  writeFileSync(join(dir, 'CamScanner 03-01-2026 10.12.pdf'), pdf([['Ricevuta farmacia', 'Marzo 2026']]));
  writeFileSync(join(dir, 'Adobe Scan 1 mar 2026.pdf'), pdf([['Contratto palestra', 'Anno 2026']]));
  writeFileSync(join(dir, 'scan_00231.pdf'), pdf([['Bolletta gas', 'Febbraio 2026']]));
  writeFileSync(join(dir, 'Contratto affitto 2026.pdf'), pdf([['Contratto affitto', 'Via Roma 12']]));
  writeFileSync(join(dir, 'archivio.zip'), 'PK');
  try {
    await modelloFinto(app, [
      { text: 'Ti ho preparato i nomi nuovi.', toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    const t0 = Date.now();
    await chiedi(page, 'rinomina i file in quella cartella con nomi che abbiano senso');
    await expect.poll(() => confirmText(page), { timeout: 60000 }).toContain('«Adobe Scan 1 mar 2026.pdf» → «Contratto palestra Anno 2026.pdf»');
    console.log(`[misura] elenco dei nomi per 8 file: ${Date.now() - t0} ms`);
    const testo = await confirmText(page);
    await page.screenshot({ path: join(SHOTS, 'nomi-1266-conferma.png') });
    expect(testo).toContain('«CamScanner 03-01-2026 10.12.pdf» → «Ricevuta farmacia Marzo 2026.pdf»');
    expect(testo).toContain('«scan_00231.pdf» → «Bolletta gas Febbraio 2026.pdf»');
    // La TIFF e il video si leggono anche dove il sistema non li apre (qui Linux): la TIFF in pixel, il video da Chromium.
    expect(testo).toMatch(/«scan0001\.tif» → «Foto prova \d+\.tif»/);
    expect(testo).toMatch(new RegExp(`«${nomeVideo.replace('.', '\\.')}» → «Video prova \\d+\\${video.ext}»`));
    // La HEIC la apre Filo stesso: prende un nome anche dove il sistema non la sa aprire.
    expect(testo).toMatch(/«IMG_1234\.HEIC» → «Foto prova \d+\.HEIC»/);
    // I file lasciati com'è si vedono, col perché.
    expect(testo).toContain('«Contratto affitto 2026.pdf»: ha già un nome che dice cos\'è');
    expect(testo).toContain('«archivio.zip»: Filo non sa ancora leggere i file .zip');
    expect(readdirSync(dir)).toHaveLength(8);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

// #1829 — dove il sistema non le apre (qui Linux) si leggono anche le TIFF da fax e quelle in JPEG; un MOV dell'iPhone in
// HEVC dal suo primo fotogramma; un video che nessuno decodifica prende il nome da data e ora scritte nel file.
const TIFF_G4 = 'SUkqABYAAAAmoL85H/j5ff/4wAQAQA0AAAEDAAEAAAAQAAAAAQEDAAEAAAAMAAAAAgEDAAEAAAABAAAAAwEDAAEAAAAEAAAABgEDAAEAAAABAAAACgEDAAEAAAABAAAAEQEEAAEAAAAIAAAAEgEDAAEAAAABAAAAFQEDAAEAAAABAAAAFgEDAAEAAAAMAAAAFwEEAAEAAAAOAAAAHAEDAAEAAAABAAAAKQEDAAIAAAAAAAEAAAAAAA==';
const TIFF_JPEG = 'SUkqALYAAAD/2P/AABEIABAAGANSEQBHEQBCEQD/2gAMA1IARwBCAAA/APJP+EB/6ZfpXhH/AAi//TP9K5b+3/8Ab/Wj/hAf+mX6Uf8ACL/9M/0o/t//AG/1o/4QH/pl+lH/AAi//TP9KP7f/wBv9a+tf+EB/wCmX6V7r/wi/wD0z/SvJf7f/wBuj/hAf+mX6Uf8Iv8A9M/0o/t//bo/4QH/AKZfpR/wi/8A0z/Sj+3/APbr/9kQAAABAwABAAAAGAAAAAEBAwABAAAAEAAAAAIBAwADAAAAfAEAAAMBAwABAAAABwAAAAYBAwABAAAAAgAAAAoBAwABAAAAAQAAABEBBAABAAAACAAAABIBAwABAAAAAQAAABUBAwABAAAAAwAAABYBAwABAAAAEAAAABcBBAABAAAArgAAABwBAwABAAAAAQAAACkBAwACAAAAAAABAD4BBQACAAAA1AIAAD8BBQAGAAAApAIAAFsBBwAhAQAAggEAAAAAAAAIAAgACAD/2P/bAEMABgQFBgUEBgYFBgcHBggKEAoKCQkKFA4PDBAXFBgYFxQWFhodJR8aGyMcFhYgLCAjJicpKikZHy0wLSgwJSgpKP/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/ZAIXrUQAAAIAAw/WoAAAAAALNzEwAAAAAAc3MTAAAAIAAzcxMAAAAAAKPwvUAAAAAEDcaoAAAAAACK4cKAAAAIAA=';
function movSenzaImmagine() {
  const scatola = (tipo, corpo) => { const h = Buffer.alloc(8); h.writeUInt32BE(8 + corpo.length, 0); h.write(tipo, 4, 'latin1'); return Buffer.concat([h, corpo]); };
  const mvhd = Buffer.alloc(100);
  const quando = Date.UTC(2026, 2, 1, 12, 0, 0) / 1000 + 2082844800;
  mvhd.writeUInt32BE(quando, 4); mvhd.writeUInt32BE(quando, 8); mvhd.writeUInt32BE(600, 12); mvhd.writeUInt32BE(600 * 42, 16);
  return Buffer.concat([scatola('ftyp', Buffer.from('qt  \0\0\0\0qt  ', 'latin1')), scatola('mdat', Buffer.alloc(4096, 9)), scatola('moov', scatola('mvhd', mvhd))]);
}

test('in chat, TIFF da fax, TIFF in JPEG, un MOV in HEVC e un MOV che non si apre prendono un nome anche dove il sistema non li legge', async ({ app }) => {
  await livelloAutonomia(app, 'conservativo');
  test.setTimeout(120_000);
  const dir = cartellaInCasa('filo-nomi-1829-');
  writeFileSync(join(dir, 'scan0001.tif'), Buffer.from(TIFF_G4, 'base64'));
  writeFileSync(join(dir, 'IMG_0002.tiff'), Buffer.from(TIFF_JPEG, 'base64'));
  writeFileSync(join(dir, 'IMG_4521.MOV'), movSenzaImmagine());
  writeFileSync(join(dir, 'IMG_4522.MOV'), MOV_HEVC);
  try {
    await modelloFinto(app, [
      { text: 'Ecco i nomi.', toolCalls: [{ id: 'r1', name: 'RINOMINA_FILE', arguments: JSON.stringify({ cartella: dir }) }] },
    ]);
    await modelloDeiNomi(app);
    // Il video arriva come testo: data e durata, e il modello ne fa il nome.
    await app.evaluate(() => {
      const prima = globalThis.SN_PROVIDERS.completeWithFallback;
      globalThis.SN_PROVIDERS.completeWithFallback = async (o) => {
        const u = o.messages.find((m) => m.role === 'user');
        if (typeof u.content === 'string' && /Girato il 1 marzo 2026/.test(u.content) && /video non si apre/.test(u.content)) {
          return { text: 'Video 1 marzo 2026', model: o.attempts[0].model, provider: o.attempts[0].provider, usage: {} };
        }
        return prima(o);
      };
    });
    const page = await home(app);
    await chiedi(page, 'rinomina i file in quella cartella');
    await expect.poll(() => confirmText(page), { timeout: 60000 }).toContain('«IMG_4521.MOV» → «Video 1 marzo 2026.MOV»');
    const testo = await confirmText(page);
    expect(testo).toMatch(/«scan0001\.tif» → «Foto prova \d+\.tif»/);
    expect(testo).toMatch(/«IMG_0002\.tiff» → «Foto prova \d+\.tiff»/);
    expect(testo).toMatch(/«IMG_4522\.MOV» → «Video prova \d+\.MOV»/);
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

test('tasto destro su foto HEIC, TIFF e video trovati in chat: c\'è «Dai un nome sensato», e dove non si legge lo dice', async ({ app }) => {
  test.setTimeout(120_000);
  const dir = cartellaInCasa('filo-nomi-1266-tasto-');
  const video = await videoDiProva(app);
  const file = {
    heic: join(dir, 'IMG_1234.HEIC'), rotta: join(dir, 'IMG_9999.HEIC'), tif: join(dir, 'scan0001.tif'), vid: join(dir, `VID_20260301_101233${video.ext}`),
  };
  writeFileSync(file.heic, HEIC_VERA);
  writeFileSync(file.rotta, HEIC);
  writeFileSync(file.tif, tiff(120, 160));
  writeFileSync(file.vid, Buffer.from(video.b64, 'base64'));
  try {
    await modelloFinto(app, [
      { text: 'Eccoli.', toolCalls: Object.entries(file).map(([k, p]) => ({ id: k, name: 'APRI_FILE', arguments: JSON.stringify({ percorso: p, etichetta: p.split(/[\\/]/).pop() }) })) },
    ]);
    await modelloDeiNomi(app);
    const page = await home(app);
    await chiedi(page, 'trova le foto e il video di marzo');
    for (const p of Object.values(file)) {
      await expect(page.locator('.dash-file-btn', { hasText: p.split(/[\\/]/).pop() })).toBeVisible({ timeout: 15000 });
    }

    const vid = page.locator('.dash-file-btn', { hasText: 'VID_20260301_101233' });
    await vid.click({ button: 'right' });
    await expect(menuDi(page).voce('Dai un nome sensato')).toHaveCount(1);
    const t0 = Date.now();
    await menuDi(page).scegli('Dai un nome sensato');
    await expect(page.locator('.sn-rinomina-campo')).toHaveValue(/^Video prova \d+$/, { timeout: 20000 });
    console.log(`[misura] nome di un video dal tasto destro: ${Date.now() - t0} ms`);
    await expect(page.locator('.sn-rinomina-ext')).toHaveText(video.ext);
    await page.screenshot({ path: join(SHOTS, 'nomi-1266-video.png') });
    await page.keyboard.press('Escape');

    const tif = page.locator('.dash-file-btn', { hasText: 'scan0001.tif' });
    await tif.click({ button: 'right' });
    await menuDi(page).scegli('Dai un nome sensato');
    await expect(page.locator('.sn-rinomina-campo')).toHaveValue(/^Foto prova \d+$/, { timeout: 20000 });
    await page.keyboard.press('Escape');

    const heic = page.locator('.dash-file-btn', { hasText: 'IMG_1234.HEIC' });
    await heic.click({ button: 'right' });
    await expect(menuDi(page).voce('Dai un nome sensato')).toHaveCount(1);
    const t1 = Date.now();
    await menuDi(page).scegli('Dai un nome sensato');
    // La HEIC vera la apre Filo, anche qui dove il sistema non sa farlo.
    await expect(page.locator('.sn-rinomina-campo')).toHaveValue(/^Foto prova \d+$/, { timeout: 20000 });
    console.log(`[misura] nome di una foto HEIC dal tasto destro: ${Date.now() - t1} ms`);
    await page.keyboard.press('Escape');

    await page.locator('.dash-file-btn', { hasText: 'IMG_9999.HEIC' }).click({ button: 'right' });
    await menuDi(page).scegli('Dai un nome sensato');
    // Una HEIC rovinata non si apre: il riquadro dice perché e lascia scrivere il nome a mano.
    const riquadro = page.locator('.sn-rinomina');
    await expect(riquadro).toContainText('rovinata', { timeout: 20000 });
    await expect(riquadro.locator('.sn-rinomina-campo')).toBeVisible();
    await page.screenshot({ path: join(SHOTS, 'nomi-1266-heic.png') });
  } finally {
    await ripristina(app);
    rmSync(dir, { recursive: true, force: true });
  }
});

async function scarica(nome, corpo, { shell, openTab, testServer }) {
  const srv = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Length': corpo.length, 'Content-Disposition': `attachment; filename="${nome}"` });
    res.end(corpo);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://sito-pubblico.test:${srv.address().port}/${encodeURIComponent(nome)}`;
  const page = await testServer.openReady(openTab, `<!doctype html><html><body style="padding:40px"><a id="dl" href="${url}">Scarica</a></body></html>`, { pubblico: true });
  await page.locator('#dl').click();
  let rec = null;
  await expect.poll(async () => {
    const r = await shell.evaluate(() => window.filoShell.downloads.list());
    rec = ((r && r.items) || []).find((it) => it.url === url) || null;
    return rec ? rec.state : null;
  }, { timeout: 20000 }).toBe('completed');
  return { rec, chiudi: async () => { try { srv.closeAllConnections?.(); } catch (_) {} await new Promise((r) => srv.close(r)); } };
}

// Il disco che rifiuta il nome (Windows con il file aperto nel lettore PDF): qui la rinomina fallisce come lì, «occupato».
const discoOccupato = (app, pezzo) => app.evaluate((_e, pezzo) => {
  const fsp = process.mainModule.require('node:fs/promises');
  if (!globalThis.__originaliFs) globalThis.__originaliFs = { link: fsp.link, rename: fsp.rename };
  const o = globalThis.__originaliFs;
  const occupato = (p) => pezzo && String(p).includes(pezzo);
  const rifiuta = () => { const e = new Error('EBUSY: resource busy or locked'); e.code = 'EBUSY'; throw e; };
  fsp.link = async (a, b) => (occupato(a) ? rifiuta() : o.link(a, b));
  fsp.rename = async (a, b) => (occupato(a) ? rifiuta() : o.rename(a, b));
}, pezzo);

test('col nome automatico acceso, la rinomina che il disco rifiuta ha l\'avviso con «Riprova», che poi la dà', async ({ app, shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  await modelloDeiNomi(app);
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.locator('#nomiSensatiScaricamenti').check();
  await expect.poll(() => app.evaluate(async () => !!(await globalThis.SN_STORAGE.getSettings()).nomiSensati?.scaricamenti)).toBe(true);
  await discoOccupato(app, 'scan_00777');
  const { rec, chiudi } = await scarica('scan_00777.pdf', pdf([['Bolletta luce Enel', 'Marzo 2026']]), { shell, openTab, testServer });
  try {
    const vista = await avvisi();
    const carta = vista.locator('.shell-notif', { hasText: 'Nessun nome dato a scan_00777.pdf' });
    await expect(carta).toBeVisible({ timeout: 30000 });
    await expect(carta).toContainText('aperto in un altro programma');
    const riprova = carta.locator('.shell-notif-action', { hasText: 'Riprova' });
    await expect(riprova).toBeVisible();
    await expect(carta.locator('.shell-notif-action', { hasText: 'Dai un nome' })).toBeVisible();
    await vista.screenshot({ path: join(SHOTS, 'nomi-1266-riprova.png') });
    expect(existsSync(rec.savePath)).toBe(true);
    const chiamate = (await app.evaluate(() => globalThis.__nomiVisti.length));

    // Chiuso il lettore, «Riprova» dà il nome già letto: il modello non si richiama.
    await discoOccupato(app, '');
    await riprova.click();
    const nuovo = join(dirname(rec.savePath), 'Bolletta luce Enel Marzo 2026.pdf');
    await expect.poll(() => existsSync(nuovo) && !existsSync(rec.savePath), { timeout: 15000 }).toBe(true);
    await expect(vista.locator('.shell-notif', { hasText: 'Nome dato: Bolletta luce Enel Marzo 2026.pdf' })).toBeVisible({ timeout: 10000 });
    expect(await app.evaluate(() => globalThis.__nomiVisti.length)).toBe(chiamate);
  } finally {
    await discoOccupato(app, '');
    await chiudi();
  }
});

// L'avviso con «Riprova» resta aperto: chi intanto dà il nome a mano non se lo vede sovrascrivere da quello letto prima.
test('col nome automatico acceso, dopo l\'avviso «Nessun nome dato» il nome dato a mano resta anche premendo «Riprova»', async ({ app, shell, openTab, testServer, avvisi }) => {
  test.setTimeout(120_000);
  await modelloDeiNomi(app);
  const pref = await openTab('filo://preferences/preferences.html');
  await pref.locator('#nomiSensatiScaricamenti').check();
  await expect.poll(() => app.evaluate(async () => !!(await globalThis.SN_STORAGE.getSettings()).nomiSensati?.scaricamenti)).toBe(true);
  await discoOccupato(app, 'scan_00778');
  const { rec, chiudi } = await scarica('scan_00778.pdf', pdf([['Bolletta gas Hera', 'Aprile 2026']]), { shell, openTab, testServer });
  try {
    const vista = await avvisi();
    const carta = vista.locator('.shell-notif', { hasText: 'Nessun nome dato a scan_00778.pdf' });
    await expect(carta).toBeVisible({ timeout: 30000 });
    await discoOccupato(app, '');
    const dl = await openTab('filo://downloads/downloads.html');
    await dl.waitForFunction(() => !!window.SN_MSG, null, { timeout: 10_000 });
    const mano = await dl.evaluate((m) => new Promise((r) => chrome.runtime.sendMessage(m, r)), { type: 'file_rinomina', downloadId: rec.id, nome: 'Gas aprile scelto da me' });
    expect(mano.ok).toBe(true);
    const scelto = join(dirname(rec.savePath), 'Gas aprile scelto da me.pdf');
    await expect.poll(() => existsSync(scelto), { timeout: 10000 }).toBe(true);
    await carta.locator('.shell-notif-action', { hasText: 'Riprova' }).click();
    await expect(vista.locator('.shell-notif', { hasText: 'ha già un nome nuovo' })).toBeVisible({ timeout: 10000 });
    expect(existsSync(scelto)).toBe(true);
    expect(existsSync(join(dirname(rec.savePath), 'Bolletta gas Hera Aprile 2026.pdf'))).toBe(false);
  } finally {
    await discoOccupato(app, '');
    await chiudi();
  }
});
