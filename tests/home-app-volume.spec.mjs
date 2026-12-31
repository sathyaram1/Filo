// #2406 — il volume è un'app della colonna destra della home: il cursore del computer, da dove esce il suono, un cursore
// per ogni programma e scheda di Filo che suona, il microfono col livello che si muove. Il computer è finto nel main;
// sopra, la strada vera. Il microfono è quello finto del motore, che fa un bip al secondo.

import { join } from 'node:path';
import { test, expect } from './fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from './helpers/chatFinta.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });

const SHOTS = join('tests', '.shots');
const PARTENZA = {
  batteria: { livello: 70, inCarica: false, collegata: false },
  rete: { online: true, tipo: 'wifi', nome: 'Casa' },
  bluetooth: { acceso: true, dispositivi: [] },
  volume: { livello: 40, muto: false },
  wifi: { acceso: true },
};
const AUDIO = {
  uscite: [
    { id: 'casse', nome: 'Altoparlanti (Realtek Audio)', breve: 'Altoparlanti', icona: 'casse', attuale: true },
    { id: 'cuffie', nome: 'Cuffie (WH-1000XM4)', breve: 'WH-1000XM4', icona: 'cuffie', bluetooth: true },
    { id: 'monitor', nome: 'LG HDR 4K (NVIDIA)', breve: 'LG HDR 4K', icona: 'schermo' },
  ],
  ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }, { id: 'webcam', nome: 'Microfono della webcam' }],
  sessioni: [
    { pid: 71, id: 'vlc', nome: 'VLC media player', volume: 50, muto: false, attivo: false, uscita: 'casse', flussi: [2] },
    { pid: 70, id: 'spotify', nome: 'Spotify', volume: 70, muto: false, attivo: true, uscita: 'casse', flussi: [1] },
    { pid: 72, id: 'zoom', nome: 'Zoom <b>riunione</b>', volume: 100, muto: false, attivo: true, uscita: 'cuffie', flussi: [3] },
  ],
};

async function computerFinto(app, { audio = AUDIO, stato = PARTENZA } = {}) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = JSON.parse(JSON.stringify(a.stato));
    globalThis.__audio = { ok: true, porta: true, ...JSON.parse(JSON.stringify(a.audio)) };
    globalThis.__chiamate = [];
    globalThis.__letture = null;
    const traccia = (...x) => globalThis.__chiamate.push(x);
    const A = () => globalThis.__audio;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() {
        const l = globalThis.__letture;
        if (l) { l.cominciate += 1; await new Promise((r) => setTimeout(r, l.ms)); l.finite += 1; }
        return JSON.parse(JSON.stringify(A()));
      },
      async volume(p) {
        traccia('volume', p.livello ?? null, p.muto ?? null);
        const pc = globalThis.__pc.volume;
        const prima = pc.livello;
        if (p.livello != null) pc.livello = p.livello;
        if (p.muto != null) pc.muto = p.muto;
        return { ok: true, volume: pc.livello, muto: pc.muto, prima };
      },
      async audioProgramma(p) {
        traccia('programma', p.programma, p.livello ?? null, p.muto ?? null);
        const s = A().sessioni.find((x) => x.id === p.programma);
        if (!s) return { ok: false, errore: 'programma-muto' };
        const prima = s.volume;
        if (p.livello != null) s.volume = p.livello;
        if (p.muto != null) s.muto = p.muto; else if (p.livello > 0) s.muto = false;
        return { ok: true, volume: s.volume, muto: s.muto, prima };
      },
      async audioUscita(p) {
        traccia('uscita', p.programma || '', p.uscita, p.flusso);
        if (p.programma) A().sessioni.find((x) => x.id === p.programma).uscita = p.uscita || 'casse';
        else for (const x of p.flusso === 'ingresso' ? A().ingressi : A().uscite) x.attuale = x.id === p.uscita;
        return { ok: true };
      },
    });
    globalThis.SN_COMANDI_SISTEMA._perProve.usaPiattaformaPannelli('win32');
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, { audio, stato });
}

const chiamate = (app) => app.evaluate(() => globalThis.__chiamate);
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="volume"]');
const appVol = (page) => page.locator('#volumeApp');
const riga = (page, id) => appVol(page).locator(`.dash-vol-riga[data-id="${id}"]`);
const nomi = (page) => appVol(page).locator('.dash-vol-nome').allTextContents();

test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaPiattaformaPannelli(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});

async function apri(page) {
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await expect(appVol(page)).toBeVisible();
  await expect(riga(page, 'spotify')).toBeVisible();
}
async function porta(page, cursore, valore) {
  const b = await cursore.boundingBox();
  await page.mouse.click(b.x + 8 + (b.width - 16) * (valore / 100), b.y + b.height / 2);
}
const vicino = (n, atteso) => expect(Math.abs(n - atteso)).toBeLessThanOrEqual(3);

test('#2406 il clic sulla voce Volume dà la colonna all\'app: uscite, chi suona sopra chi è in pausa, microfono; Esc torna alla griglia, il tasto destro resta il riquadro rapido', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await page.waitForTimeout(500);
  const t0 = Date.now();
  await voce(page).click();
  await expect(riga(page, 'spotify')).toBeVisible();
  const ms = Date.now() - t0;
  test.info().annotations.push({ type: 'apertura dell\'app Volume', description: `${ms} ms` });
  expect(ms).toBeLessThan(1500);
  await expect(page.locator('#right')).toHaveAttribute('data-app', 'volume');
  await expect(page.locator('#altro')).toBeHidden();

  await expect(appVol(page).locator('.dash-sis-titolo')).toHaveText(['Esce da', 'Chi suona', 'Microfono']);
  await expect(appVol(page).locator('.dash-vol-tutto input')).toHaveValue('40');
  await expect(appVol(page).locator('.dash-vol-tutto .dash-sis-valore')).toHaveText('40%');
  await expect(riga(page, 'casse')).toHaveClass(/dash-sis-attuale/);
  await expect(riga(page, 'monitor').locator('.dash-sis-disp-nome')).toHaveText('LG HDR 4K');
  // Chi è in pausa sta sotto e più chiaro; un nome con l'HTML resta testo.
  expect(await nomi(page)).toEqual(['Spotify', 'Zoom <b>riunione</b>', 'VLC media player']);
  await expect(riga(page, 'vlc')).toHaveClass(/dash-vol-pausa/);
  expect(Number(await riga(page, 'vlc').evaluate((n) => getComputedStyle(n).opacity))).toBeLessThan(0.8);
  await expect(riga(page, 'zoom').locator('.dash-sis-disp-vero')).toHaveText('WH-1000XM4');
  // Il livello del microfono si muove da solo.
  const livello = () => riga(page, 'interno').locator('.dash-vol-livello > span').evaluate((n) => Number((n.style.transform.match(/scaleX\(([\d.]+)\)/) || [])[1] || 0));
  await expect.poll(livello, { timeout: 8_000, intervals: [60] }).toBeGreaterThan(0.2);

  await page.mouse.move(640, 400);
  for (const t of ['light', 'dark']) {
    await page.evaluate((x) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: x } }), t);
    await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS, `2406-app-volume-${t}.png`) });
    await appVol(page).screenshot({ path: join(SHOTS, `2406-app-volume-colonna-${t}.png`) });
  }

  await page.keyboard.press('Escape');
  await expect(appVol(page)).toBeHidden();
  await expect(page.locator('#altro')).toBeVisible();
  await expect(page.locator('#input')).toBeFocused();

  await voce(page).click({ button: 'right' });
  const box = page.locator('.sn-select-pop.dash-sis-box');
  await expect(box).toBeVisible();
  await expect(appVol(page)).toBeHidden();
  await expect(box.locator('input[type="range"]')).toHaveValue('40');
  await box.locator('.sn-select-option', { hasText: 'Metti muto' }).click();
  await expect.poll(() => app.evaluate(() => globalThis.__pc.volume.muto)).toBe(true);
  await page.keyboard.press('Escape');

  // La X chiude come Esc.
  await apri(page);
  await expect(appVol(page).locator('.dash-vol-tutto .dash-vol-muto')).toHaveAttribute('aria-pressed', 'true');
  await appVol(page).locator('.dash-pannello-x').click();
  await expect(appVol(page)).toBeHidden();
});

test('#2406 il cursore di una riga cambia solo quel programma, il muto pure; quello in alto il computer', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);

  await porta(page, riga(page, 'spotify').locator('input'), 30);
  await expect.poll(async () => (await chiamate(app)).length).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  const fatte = await chiamate(app);
  expect(fatte.every(([c, id]) => c === 'programma' && id === 'spotify')).toBe(true);
  vicino(await app.evaluate(() => globalThis.__audio.sessioni.find((s) => s.id === 'spotify').volume), 30);
  const scritto = await riga(page, 'spotify').locator('.dash-sis-valore').textContent();
  vicino(parseInt(scritto, 10), 30);

  await riga(page, 'zoom').locator('.dash-vol-muto').click();
  await expect(riga(page, 'zoom').locator('.dash-vol-muto')).toHaveAttribute('aria-pressed', 'true');
  expect(await app.evaluate(() => globalThis.__audio.sessioni.find((s) => s.id === 'zoom').muto)).toBe(true);
  expect(await app.evaluate(() => globalThis.__pc.volume)).toEqual({ livello: 40, muto: false });

  // Trascinando, il suono segue il dito.
  await app.evaluate(() => { globalThis.__chiamate.length = 0; });
  const c = appVol(page).locator('.dash-vol-tutto input');
  const b = await c.boundingBox();
  const x = (p) => b.x + 8 + (b.width - 16) * (p / 100);
  await page.mouse.move(x(40), b.y + b.height / 2);
  await page.mouse.down();
  for (const p of [50, 60, 70, 80]) { await page.mouse.move(x(p), b.y + b.height / 2); await page.waitForTimeout(80); }
  const durante = (await chiamate(app)).length;
  await page.mouse.up();
  expect(durante, 'il volume si sente cambiare mentre si trascina').toBeGreaterThan(1);
  await expect.poll(async () => Math.abs((await app.evaluate(() => globalThis.__pc.volume.livello)) - 80)).toBeLessThanOrEqual(3);
});

test('#2406 un\'uscita col clic diventa quella del computer; dal menu di una riga il programma va su un\'altra e torna', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await riga(page, 'cuffie').click();
  await expect(riga(page, 'cuffie')).toHaveClass(/dash-sis-attuale/);
  await expect(riga(page, 'casse')).not.toHaveClass(/dash-sis-attuale/);
  expect(await chiamate(app)).toEqual([['uscita', '', 'cuffie', 'uscita']]);

  await riga(page, 'spotify').locator('.dash-vol-nome').click({ button: 'right' });
  const m = menuDi(page);
  await expect(m.voce('Porta su «LG HDR 4K»').first()).toBeVisible();
  for (const v of ['Volume allo 0%', 'Volume al 50%', 'Metti muto', 'Impostazioni audio del sistema']) await expect(m.voce(v)).not.toHaveCount(0);
  // #2406.1: il muto si riconosce dal disegno, non è la graffetta degli allegati.
  await expect(m.voce('Metti muto').first().locator('svg')).toHaveAttribute('data-ic', 'volumeMute');
  await expect(m.voce('Porta su «WH-1000XM4»')).toHaveCount(0);
  await page.screenshot({ path: join(SHOTS, '2406-menu-riga.png') });
  await m.voce('Porta su «LG HDR 4K»').first().click();
  await expect(riga(page, 'spotify').locator('.dash-sis-disp-vero')).toHaveText('LG HDR 4K');
  await expect.poll(async () => (await chiamate(app)).at(-1)).toEqual(['uscita', 'spotify', 'monitor', 'uscita']);

  // I tre puntini aprono le stesse voci del tasto destro.
  await riga(page, 'spotify').locator('.dash-bt-piu').click();
  await menuDi(page).voce('Riporta sull\'uscita del computer').first().click();
  await expect.poll(async () => (await chiamate(app)).at(-1).slice(0, 2)).toEqual(['uscita', 'spotify']);

  await riga(page, 'monitor').click({ button: 'right' });
  await menuDi(page).voce('Usa questa uscita').first().click();
  await expect(riga(page, 'monitor')).toHaveClass(/dash-sis-attuale/);

  // Il microfono: il clic lo cambia, e il livello passa alla riga scelta.
  await riga(page, 'webcam').click();
  await expect(riga(page, 'webcam')).toHaveClass(/dash-sis-attuale/);
  await expect(riga(page, 'webcam').locator('.dash-vol-livello')).toBeVisible();
  await expect(riga(page, 'interno').locator('.dash-vol-livello')).toHaveCount(0);
});

test('#2406 la colonna si aggiorna da sola: chi suona, chi si ferma, cuffie staccate; le righe restano gli stessi nodi', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await riga(page, 'spotify').evaluate((n) => { n.dataset.segno = 'stesso'; });
  await page.mouse.move(400, 300);
  await app.evaluate(() => {
    const a = globalThis.__audio;
    a.uscite = a.uscite.filter((u) => u.id !== 'cuffie');
    a.sessioni.find((s) => s.id === 'spotify').volume = 15;
    a.sessioni.find((s) => s.id === 'spotify').attivo = false;
    a.sessioni = a.sessioni.filter((s) => s.id !== 'vlc');
    globalThis.__pc.volume = { livello: 62, muto: false };
  });
  await expect(riga(page, 'cuffie')).toHaveCount(0, { timeout: 8_000 });
  await expect(riga(page, 'vlc')).toHaveCount(0);
  expect(await nomi(page)).toEqual(['Zoom <b>riunione</b>', 'Spotify']);
  await expect(riga(page, 'spotify')).toHaveClass(/dash-vol-pausa/);
  await expect(riga(page, 'spotify').locator('.dash-sis-valore')).toHaveText('15%');
  await expect(riga(page, 'spotify')).toHaveAttribute('data-segno', 'stesso');
  await expect(appVol(page).locator('.dash-vol-tutto .dash-sis-valore')).toHaveText('62%', { timeout: 15_000 });
});

test('#2406 un nome lungo lascia vedere dove suona, che si accorcia a sua volta e si legge intero all\'hover', async ({ app }) => {
  const lunghe = [
    { pid: 90, id: 'lofi', nome: 'lofi hip hop radio, beats to relax/study to - YouTube', volume: 60, muto: false, attivo: true, uscita: 'cuffie', flussi: [9] },
    { pid: 91, id: 'giro', nome: 'Un altro titolo che da solo riempie la riga intera', volume: 60, muto: false, attivo: true, uscita: 'soggiorno', flussi: [8] },
  ];
  const soggiorno = { id: 'soggiorno', nome: 'Impianto del soggiorno al piano di sotto', breve: 'Impianto del soggiorno al piano di sotto' };
  await computerFinto(app, { audio: { ...AUDIO, uscite: [...AUDIO.uscite, soggiorno], sessioni: [...AUDIO.sessioni, ...lunghe] } });
  const page = await home(app);
  await apri(page);
  await expect(riga(page, 'lofi').locator('.dash-sis-disp-vero')).toHaveText('WH-1000XM4');
  const misure = (id) => riga(page, id).evaluate((r) => {
    const [nome, dove, valore] = ['.dash-vol-nome', '.dash-sis-disp-vero', '.dash-sis-valore'].map((s) => r.querySelector(s));
    const largo = (n) => n.getBoundingClientRect().width;
    return { nome: largo(nome), dove: largo(dove), doveIntero: dove.scrollWidth <= dove.clientWidth, valoreDentro: valore.getBoundingClientRect().right <= r.getBoundingClientRect().right + 0.5 };
  });
  const lofi = await misure('lofi');
  expect(lofi.doveIntero).toBe(true);
  expect(lofi.valoreDentro).toBe(true);
  const giro = await misure('giro');
  expect(giro.nome).toBeGreaterThan(50);
  expect(giro.dove).toBeGreaterThan(50);
  expect(giro.valoreDentro).toBe(true);
  await riga(page, 'giro').locator('.dash-vol-nome').hover();
  await expect(page.locator('[data-sn-fumetto] .tip')).toHaveText(`${lunghe[1].nome}\n${soggiorno.nome}`);
  await page.mouse.move(400, 300);
  await appVol(page).screenshot({ path: join(SHOTS, '2406-nomi-lunghi.png') });
});

const conFuoco = (page) => page.evaluate(() => {
  const n = document.activeElement;
  return `${(n.closest('.dash-vol-riga') || { dataset: {} }).dataset.id || ''} ${n.tagName}`.trim();
});

test('#2406 dalla tastiera il fuoco resta sulla riga: il muto premuto, un riordino, il programma che smette', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await page.mouse.move(400, 300);
  const muto = riga(page, 'zoom').locator('.dash-vol-muto');
  await muto.focus();
  await page.keyboard.press('Space');
  await expect(muto).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Space');
  await expect(muto).toHaveAttribute('aria-pressed', 'false');
  expect(await conFuoco(page)).toBe('zoom BUTTON');

  await riga(page, 'vlc').locator('input').focus();
  await app.evaluate(() => { for (const s of globalThis.__audio.sessioni) s.attivo = s.id === 'vlc'; });
  await expect(riga(page, 'spotify')).toHaveClass(/dash-vol-pausa/, { timeout: 8_000 });
  expect(await nomi(page)).toEqual(['VLC media player', 'Spotify', 'Zoom <b>riunione</b>']);
  expect(await conFuoco(page)).toBe('vlc INPUT');

  await app.evaluate(() => { globalThis.__audio.sessioni = globalThis.__audio.sessioni.filter((s) => s.id !== 'vlc'); });
  await expect(riga(page, 'vlc')).toHaveClass(/dash-vol-sparita/, { timeout: 8_000 });
  expect(await conFuoco(page)).toBe('vlc INPUT');
  await riga(page, 'spotify').locator('input').focus();
  await expect(riga(page, 'vlc')).toHaveCount(0);
  expect(await conFuoco(page)).toBe('spotify INPUT');
});

test('#2406 sotto il puntatore niente si sposta: chi sparisce resta spento al suo posto, e tutto si sistema quando il puntatore se ne va', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  // La colonna entra scivolando: si misura da ferma.
  await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect.getComputedTiming().endTime < 5000).map((a) => a.finished.catch(() => {}))));
  const muto = riga(page, 'zoom').locator('.dash-vol-muto');
  const b = await muto.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  // Sopra cambia tutto insieme: se ne va un programma, arriva un'uscita, un programma torna a suonare.
  await app.evaluate(() => {
    const a = globalThis.__audio;
    a.sessioni = a.sessioni.filter((s) => s.id !== 'spotify');
    a.sessioni.find((s) => s.id === 'vlc').attivo = true;
    a.uscite = [{ id: 'nuova', nome: 'Cassa nuova', breve: 'Cassa nuova' }, ...a.uscite.filter((u) => u.id !== 'monitor')];
  });
  await expect(riga(page, 'spotify')).toHaveClass(/dash-vol-sparita/, { timeout: 8_000 });
  await expect(riga(page, 'monitor')).toHaveClass(/dash-vol-sparita/);
  await expect(riga(page, 'nuova')).toHaveCount(0);
  expect(await muto.boundingBox()).toEqual(b);
  await page.mouse.down();
  await page.mouse.up();
  await expect(muto).toHaveAttribute('aria-pressed', 'true');
  expect(await app.evaluate(() => globalThis.__audio.sessioni.filter((s) => s.muto).map((s) => s.id))).toEqual(['zoom']);

  // Un guasto non spinge giù le righe finché il puntatore è lì.
  await app.evaluate(() => { globalThis.__buono = globalThis.__audio; globalThis.__audio = { ok: false, errore: 'tempo-comando' }; });
  await expect(riga(page, 'zoom')).toHaveClass(/dash-vol-sparita/, { timeout: 8_000 });
  await expect(appVol(page).locator('.dash-vol-avviso')).toBeHidden();
  expect(await muto.boundingBox()).toEqual(b);
  await page.mouse.move(400, 300);
  await expect(appVol(page).locator('.dash-vol-avviso .dash-sis-errore')).toBeVisible();
  await expect(appVol(page).locator('.dash-vol-sparita')).toHaveCount(0);

  await app.evaluate(() => { globalThis.__audio = globalThis.__buono; });
  await appVol(page).locator('.sn-select-option', { hasText: 'Rileggi' }).click();
  await expect(riga(page, 'nuova')).toBeVisible();
  await expect(riga(page, 'monitor')).toHaveCount(0);
  expect(await nomi(page)).toEqual(expect.arrayContaining(['Zoom <b>riunione</b>', 'VLC media player']));
  await expect(riga(page, 'spotify')).toHaveCount(0);
});

// Quante volte la pagina ha acceso il microfono; `nega`: il sistema lo rifiuta.
const contaMicrofono = (page, nega = false) => page.evaluate((no) => {
  const vero = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  window.__acceso = 0;
  navigator.mediaDevices.getUserMedia = async (c) => {
    window.__acceso += 1;
    if (no) throw new DOMException('Permission denied by system', 'NotAllowedError');
    const flusso = await vero(c);
    window.__tracce = [...(window.__tracce || []), ...flusso.getTracks()];
    return flusso;
  };
}, nega);
const acceso = (page) => page.evaluate(() => window.__acceso);
// Quanti microfoni sono aperti adesso: quello che il computer mostra con la sua spia.
const aperti = (page) => page.evaluate(() => (window.__tracce || []).filter((t) => t.readyState === 'live').length);
// La home davanti o dietro un'altra scheda: Playwright tiene visibile ogni pagina, quindi lo si dice alla pagina.
const inVista = (page, si) => page.evaluate((x) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (x ? 'visible' : 'hidden') });
  document.dispatchEvent(new Event('visibilitychange'));
}, si);
const allaHome = (app) => app.evaluate(({ BrowserWindow }) => {
  for (const w of BrowserWindow.getAllWindows()) {
    const t = w._filoTabs?.tabs.find((y) => y.view.webContents.getURL().startsWith('filo://newtab'));
    if (t) w._filoTabs.activate(t.id);
  }
});
// Il computer che impiega `ms` a dire chi suona, e quante letture ha cominciato e finito.
const rallenta = (app, ms) => app.evaluate((_, n) => { globalThis.__letture = { ms: n, cominciate: 0, finite: 0 }; }, ms);
const letture = (app) => app.evaluate(() => globalThis.__letture);
const barra = (page, id) => riga(page, id).locator('.dash-vol-livello > span').evaluate((n) => Number((n.style.transform.match(/scaleX\(([\d.]+)\)/) || [])[1] || 0));

test('#2406 un microfono Bluetooth non si accende da sé, che toglierebbe lo stereo alle cuffie: il livello parte col clic', async ({ app }) => {
  const cuffie = { id: 'mic-cuffie', nome: 'WH-1000XM4', bluetooth: true, vivavoce: true };
  await computerFinto(app, { audio: { ...AUDIO, ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }, cuffie] } });
  const page = await home(app);
  await contaMicrofono(page);
  await apri(page);
  await expect.poll(() => barra(page, 'interno'), { timeout: 8_000, intervals: [60] }).toBeGreaterThan(0.2);
  expect(await acceso(page)).toBe(1);

  // Sceglierlo lo rende quello del computer, senza accenderlo.
  await riga(page, 'mic-cuffie').click();
  await expect(riga(page, 'mic-cuffie')).toHaveClass(/dash-sis-attuale/);
  await expect(riga(page, 'mic-cuffie')).not.toHaveAttribute('aria-disabled', 'true');
  await expect(riga(page, 'mic-cuffie')).toHaveAttribute('title', /Clic per vedere il livello/);
  await page.waitForTimeout(2500);
  expect(await acceso(page), 'una rilettura non lo accende').toBe(1);
  expect(await barra(page, 'mic-cuffie')).toBe(0);

  await riga(page, 'mic-cuffie').click();
  await expect.poll(() => barra(page, 'mic-cuffie'), { timeout: 8_000, intervals: [60] }).toBeGreaterThan(0.2);
  expect(await acceso(page)).toBe(2);

  // Riaperta con le cuffie già in uso, aspetta di nuovo.
  await page.keyboard.press('Escape');
  await apri(page);
  await expect(riga(page, 'mic-cuffie')).toHaveClass(/dash-sis-attuale/);
  await page.waitForTimeout(1000);
  expect(await acceso(page)).toBe(2);
});

test('#2406 se il sistema deve ancora chiedere il permesso del microfono la domanda arriva col clic; se lo nega l\'app lo dice', async ({ app }) => {
  await computerFinto(app);
  const vera = await app.evaluate(({ systemPreferences }) => {
    const p = process.platform;
    Object.defineProperty(process, 'platform', { value: 'darwin' });
    systemPreferences.getMediaAccessStatus = () => 'not-determined';
    return p;
  });
  try {
    const page = await home(app);
    await contaMicrofono(page, true);
    await apri(page);
    await expect(riga(page, 'interno')).toHaveAttribute('title', /Clic per vedere il livello/);
    await page.waitForTimeout(2500);
    expect(await acceso(page)).toBe(0);
    await expect(appVol(page).locator('.dash-sis-errore:visible')).toHaveCount(0);

    await riga(page, 'interno').click();
    await expect(appVol(page).locator('.dash-sis-errore:visible')).toContainText('Il computer non lascia usare il microfono a Filo.');
    expect(await acceso(page)).toBe(1);
  } finally {
    await app.evaluate((_, p) => { Object.defineProperty(process, 'platform', { value: p }); }, vera);
  }
});

test('#2406 una scheda di Filo che suona è una riga col suo nome, e il suo cursore abbassa solo lei', async ({ app, openTab, testServer }) => {
  await computerFinto(app, { audio: { ...AUDIO, sessioni: [AUDIO.sessioni[1]] } });
  const page = await home(app);
  const sr = 8000;
  const n = sr * 60;
  const wav = Buffer.alloc(44 + n * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + n * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sr, 24); wav.writeUInt32LE(sr * 2, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) wav.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), 44 + i * 2);
  const src = testServer.asset(wav, 'audio/wav');
  const sito = await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><audio id="a" src="${src}" autoplay></audio>`);
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const t = w._filoTabs?.tabs.find((y) => y.view.webContents.getURL().startsWith('filo://newtab'));
      if (t) w._filoTabs.activate(t.id);
    }
  });
  await apri(page);
  const r = appVol(page).locator('.dash-vol-prog', { hasText: 'Lofi radio' });
  await expect(r).toBeVisible({ timeout: 8_000 });
  await porta(page, r.locator('input'), 25);
  await expect.poll(() => sito.evaluate(() => Math.abs(document.getElementById('a').volume - 0.25)), { timeout: 5_000 }).toBeLessThan(0.04);
  expect(await app.evaluate(() => globalThis.__audio.sessioni[0].volume)).toBe(70);
  await r.locator('.dash-vol-muto').click();
  await expect(r.locator('.dash-vol-muto')).toHaveAttribute('aria-pressed', 'true');
  await expect(r, 'una scheda muta che suona resta fra chi suona').not.toHaveClass(/dash-vol-pausa/);

  // «Vai alla scheda» c'è solo dove c'è una scheda, ed è la prima voce, dal tasto destro come dai tre puntini.
  const m = menuDi(page);
  await riga(page, 'spotify').locator('.dash-vol-nome').click({ button: 'right' });
  await expect(m.voce('Volume al 50%').first()).toBeVisible();
  await expect(m.voce('Vai alla scheda')).toHaveCount(0);
  await page.keyboard.press('Escape');
  for (const t of ['light', 'dark']) {
    await page.evaluate((x) => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: x } }), t);
    await expect(page.locator('html')).toHaveAttribute('data-sn-theme', t);
    await r.locator('.dash-vol-nome').click({ button: 'right' });
    await expect(m.voce('Vai alla scheda').first()).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS, `2406-vai-alla-scheda-${t}.png`) });
    await page.keyboard.press('Escape');
    await expect(m.voce('Vai alla scheda')).toHaveCount(0);
  }
  await r.locator('.dash-bt-piu').click();
  await m.voce('Vai alla scheda').first().click();
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().flatMap((w) => (w._filoTabs ? w._filoTabs.tabs.filter((t) => t.id === w._filoTabs.activeId).map((t) => t.title) : [])))).toEqual(['Lofi radio']);

  // Chiusa nel frattempo, lo dice, e la riga se ne va.
  await allaHome(app);
  await expect(r).toBeVisible();
  await r.locator('.dash-bt-piu').click();
  await expect(m.voce('Vai alla scheda').first()).toBeVisible();
  await sito.close();
  await m.voce('Vai alla scheda').first().click();
  await expect(appVol(page).locator('.dash-sis-errore:visible')).toHaveText(/Quella scheda non c'è più/);
  await page.mouse.move(400, 300);
  await expect(r).toHaveCount(0, { timeout: 8_000 });
});

test('#2406.2 il microfono si spegne chiudendo l\'app con Esc, con la X, aprendone un\'altra e passando a un\'altra scheda anche a metà di una lettura; tornando riparte', async ({ app, openTab, testServer }) => {
  await computerFinto(app);
  await testServer.openReady(openTab, '<!doctype html><title>Altra</title><p>altro');
  await vaiA(app);
  const page = await home(app);
  await contaMicrofono(page);
  const chiusure = {
    Esc: () => page.keyboard.press('Escape'),
    'la X': () => appVol(page).locator('.dash-pannello-x').click(),
    'un\'altra app': () => page.evaluate(() => window.SN_DASH_BLUETOOTH.apri()),
  };
  for (const [come, chiudi] of Object.entries(chiusure)) {
    await apri(page);
    await expect.poll(() => aperti(page), { message: `aperta, prima di: ${come}` }).toBe(1);
    await chiudi();
    await expect(appVol(page)).toBeHidden();
    await expect.poll(() => aperti(page), { message: come }).toBe(0);
  }
  await page.keyboard.press('Escape');

  await apri(page);
  await expect.poll(() => aperti(page)).toBe(1);
  await rallenta(app, 700);
  await expect.poll(async () => { const l = await letture(app); return l.cominciate - l.finite; }, { timeout: 8_000, intervals: [30] }).toBe(1);
  await inVista(page, false);
  await page.waitForTimeout(1500);
  expect(await aperti(page), 'finita la lettura, dietro un\'altra scheda').toBe(0);
  await inVista(page, true);
  await expect.poll(() => aperti(page), { timeout: 8_000 }).toBe(1);
});

test('#2406.2 il primo clic sulla voce trova l\'elenco già letto, anche se il computer ci mette secondi a darlo', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await rallenta(app, 3000);
  await page.reload();
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await expect.poll(async () => (await letture(app)).finite, { timeout: 10_000, message: 'la home in vista legge da sé' }).toBeGreaterThan(0);
  await page.waitForTimeout(200);
  await voce(page).click();
  await expect(riga(page, 'spotify')).toBeVisible({ timeout: 1_000 });
});

test('#2406 quando il sistema non risponde l\'app lo dice, tiene il volume del computer e «Rileggi» la riporta', async ({ app }) => {
  await computerFinto(app);
  await app.evaluate(() => { globalThis.__buono = globalThis.__audio; globalThis.__audio = { ok: false, errore: 'tempo-comando' }; });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await expect(appVol(page).locator('.dash-vol-avviso .dash-sis-errore')).toBeVisible();
  await expect(appVol(page).locator('.dash-vol-avviso .dash-sis-errore')).toContainText('le uscite audio e i programmi che suonano');
  await expect(appVol(page).locator('.dash-vol-tutto .dash-sis-valore')).toHaveText('40%');
  await expect(appVol(page).locator('.dash-sis-titolo:visible')).toHaveCount(0);
  await expect(appVol(page).locator('.dash-sis-attesa')).toBeHidden();
  await appVol(page).screenshot({ path: join(SHOTS, '2406-guasto.png') });
  await app.evaluate(() => { globalThis.__audio = globalThis.__buono; });
  await appVol(page).locator('.sn-select-option', { hasText: 'Rileggi' }).click();
  await expect(riga(page, 'spotify')).toBeVisible();
  await expect(appVol(page).locator('.dash-vol-avviso')).toBeHidden();
});

test('#2406 in chat «abbassa Spotify» e «metti Zoom sulle casse» toccano solo loro; la riga si annulla col tasto destro', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  const rigaChat = async (testo) => {
    const conRiga = { has: page.locator('.dash-activity-row', { hasText: testo }) };
    const blocco = page.locator('#bubbles .dash-activity').filter(conRiga).last();
    await expect(blocco).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
    if (await blocco.getAttribute('data-filo') === 'gomitolo') await blocco.locator('.dash-activity-head').click();
    const r = blocco.locator('.dash-activity-row', { hasText: testo }).first();
    if (!(await r.isVisible())) await blocco.locator('.dash-activity-seg').filter(conRiga).last().locator('.dash-activity-seg-head').click();
    await expect(r).toBeVisible();
    return r;
  };
  // Un id arrivato col modello non sposta il bersaglio: vale il nome che la riga dirà.
  await modelloFinto(app, [
    { toolCalls: [{ id: 'v1', name: 'VOLUME', arguments: JSON.stringify({ programma: 'Spotify', livello: 20, idProgramma: 'zoom' }) }] },
    { text: 'Spotify è al 20%.' },
  ]);
  await chiedi(page, 'abbassa Spotify al 20');
  await expect.poll(async () => (await chiamate(app)).filter(([c]) => c === 'programma')).toEqual([['programma', 'spotify', 20, null]]);
  await (await rigaChat('Spotify: volume al 20%')).click({ button: 'right' });
  await menuDi(page).voce('Annulla · Rimetti il volume al 70%').first().click();
  await expect.poll(async () => (await chiamate(app)).at(-1)).toEqual(['programma', 'spotify', 70, null]);
  expect(await app.evaluate(() => globalThis.__pc.volume.livello), 'il computer resta com\'era').toBe(40);

  await modelloFinto(app, [
    { toolCalls: [{ id: 'v2', name: 'VOLUME', arguments: JSON.stringify({ programma: 'zoom', uscita: 'monitor' }) }] },
    { text: 'Zoom esce dal monitor.' },
  ]);
  await chiedi(page, 'metti Zoom sul monitor');
  await expect.poll(async () => (await chiamate(app)).at(-1)).toEqual(['uscita', 'zoom', 'monitor', 'uscita']);
  await (await rigaChat('audio su LG HDR 4K')).click({ button: 'right' });
  await menuDi(page).voce('Annulla · Riporta l\'audio su «WH-1000XM4»').first().click();
  await expect.poll(async () => (await chiamate(app)).at(-1)).toEqual(['uscita', 'zoom', 'cuffie', 'uscita']);

  // Uscita, volume e muto chiesti insieme tornano insieme, con un «Annulla» solo.
  const zoom = () => app.evaluate(() => { const s = globalThis.__audio.sessioni.find((x) => x.id === 'zoom'); return [s.uscita, s.volume, s.muto]; });
  await app.evaluate(() => { globalThis.__audio.sessioni.find((x) => x.id === 'zoom').muto = true; });
  await modelloFinto(app, [
    { toolCalls: [{ id: 'v3', name: 'VOLUME', arguments: JSON.stringify({ programma: 'zoom', uscita: 'monitor', livello: 30 }) }] },
    { text: 'Zoom esce dal monitor, al 30%.' },
  ]);
  await chiedi(page, 'metti Zoom sul monitor al 30%');
  await expect.poll(zoom).toEqual(['monitor', 30, false]);
  await (await rigaChat('volume al 30%')).click({ button: 'right' });
  await menuDi(page).voce('Annulla · Riporta l\'audio su «WH-1000XM4», rimetti il volume al 100%, muto').first().click();
  await expect.poll(zoom).toEqual(['cuffie', 100, true]);
});

test('#2406 una riga trascinata nella chat porta nome, volume e stato', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await riga(page, 'spotify').locator('.dash-vol-nome').dragTo(page.locator('#input'));
  await expect(page.locator('#input')).toHaveValue(/Spotify, volume 70%/);
  await riga(page, 'casse').dragTo(page.locator('#input'));
  await expect(page.locator('#input')).toHaveValue(/Altoparlanti, uscita audio in uso/);
});
