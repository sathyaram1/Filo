// Giro 1, esplorazione: i dieci punti rifatti coi passi dell'utente.
import { join } from 'node:path';
import { readFileSync, mkdirSync } from 'node:fs';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { menuDi, superficieDelMenu } from '../../helpers/menuContestuale.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const SHOTS = process.env.FOTO || join('tests', '.shots', 'v2406-2');
mkdirSync(SHOTS, { recursive: true });

async function computer(app) {
  await app.evaluate(async () => {
    globalThis.__a = {
      ok: true, porta: true,
      uscite: [
        { id: 'casse', nome: 'Altoparlanti (Realtek Audio)', breve: 'Casse', icona: 'casse', attuale: true, volume: 45, muto: false },
        { id: 'tv', nome: 'Televisore LG (NVIDIA)', breve: 'Televisore LG', icona: 'schermo', volume: 60, muto: false },
        { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'Cuffie Sony', icona: 'cuffie', bluetooth: true, volume: 50, muto: false },
      ],
      ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }, { id: 'btmic', nome: 'Microfono Cuffie Sony', bluetooth: true }],
      sessioni: [{ pid: 70, id: 'spotify', nome: 'Spotify', volume: 40, muto: true, attivo: true, uscita: 'casse', flussi: [1] }],
    };
    globalThis.__mute = [];
    const A = () => globalThis.__a;
    const inUso = () => A().uscite.find((x) => x.attuale);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { if (globalThis.__lento) await new Promise((r) => setTimeout(r, globalThis.__lento)); return JSON.parse(JSON.stringify(A())); },
      async volume(p) {
        const u = inUso();
        const era = { prima: u.volume, primaMuto: u.muto };
        if (p.livello != null) u.volume = p.livello; else if (p.passo) u.volume = Math.max(0, Math.min(100, u.volume + p.passo));
        if (p.muto != null) u.muto = p.muto; else if (p.livello > 0 || p.passo > 0) u.muto = false;
        return { ok: true, volume: u.volume, muto: u.muto, ...era };
      },
      async audioProgramma(p) {
        const s = A().sessioni.find((x) => x.id === p.programma);
        if (!s) return { ok: false, errore: 'programma-muto' };
        const prima = s.volume;
        if (p.livello != null) s.volume = p.livello; else if (p.passo) s.volume = Math.max(0, Math.min(100, s.volume + p.passo));
        if (p.muto != null) s.muto = p.muto; else if (p.livello > 0 || p.passo > 0) s.muto = false;
        return { ok: true, volume: s.volume, muto: s.muto, prima };
      },
      async audioUscita(p) {
        if (p.uscita && p.flusso !== 'ingresso' && !A().uscite.some((x) => x.id === p.uscita)) return { ok: false, errore: 'uscita-non-cambiata' };
        if (p.programma) A().sessioni.find((x) => x.id === p.programma).uscita = p.uscita || inUso().id;
        else for (const x of p.flusso === 'ingresso' ? A().ingressi : A().uscite) x.attuale = x.id === p.uscita;
        return { ok: true };
      },
    });
    globalThis.SN_COMANDI_SISTEMA._perProve.usaPiattaformaPannelli('win32');
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => ({
      batteria: { livello: 70, inCarica: false, collegata: false }, rete: { online: true, tipo: 'wifi', nome: 'Casa' },
      bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: inUso().volume, muto: inUso().muto }, wifi: { acceso: true },
    }));
  });
}
test.afterEach(async ({ app }) => {
  await app.evaluate(() => {
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer(null);
    globalThis.SN_COMANDI_SISTEMA._perProve.usaPiattaformaPannelli(null);
    globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(null);
  }).catch(() => {});
  await ripristina(app).catch(() => {});
});
const stato = (app) => app.evaluate(() => {
  const a = globalThis.__a; const s = a.sessioni[0] || {};
  return { esce: a.uscite.find((x) => x.attuale).id, volumi: a.uscite.map((u) => `${u.id} ${u.volume}${u.muto ? 'm' : ''}`).join(', '), spotify: `${s.volume}${s.muto ? 'm' : ''} ${s.uscita}` };
});
const appVol = (page) => page.locator('#volumeApp');
const voce = (page) => page.locator('#altro .dash-sis-voce[data-voce="volume"]');
async function apri(page) {
  await expect(voce(page)).toBeVisible({ timeout: 8_000 });
  await voce(page).click();
  await expect(appVol(page).locator('.dash-vol-riga[data-id="spotify"]')).toBeVisible();
}
async function ultimaRiga(page) {
  const blocco = page.locator('#bubbles .dash-activity').last();
  await expect(blocco).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
  if (await blocco.getAttribute('data-filo') === 'gomitolo') await blocco.locator('.dash-activity-head').click();
  const r = blocco.locator('.dash-activity-row').last();
  if (!(await r.isVisible())) await blocco.locator('.dash-activity-seg').last().locator('.dash-activity-seg-head').click();
  await expect(r).toBeVisible();
  return r;
}
const nomiMenu = async (page) => {
  const sup = superficieDelMenu(page);
  await sup.locator('.sn-menu').first().waitFor({ timeout: 5000 });
  await page.waitForTimeout(250);
  return sup.locator('.sn-menu-item, .sn-menu-row-btn:not(.sn-menu-row-overflow)').evaluateAll((n) => n.map((x) => x.getAttribute('aria-label') || x.textContent.trim()));
};

test('chat: la tabella degli annulli', async ({ app }) => {
  test.setTimeout(180_000);
  await computer(app);
  const page = await home(app);
  const casi = [
    ['alza Spotify al 90', { programma: 'Spotify', livello: 90 }],
    ['metti muto Spotify', { programma: 'Spotify', muto: true }],
    ['audio sul televisore al 30%', { uscita: 'televisore', livello: 30 }],
    ['audio sulle casse al 30%', { uscita: 'casse', livello: 30 }],
    ['alza Spotify', { programma: 'Spotify', verso: 'su' }],
    ['Spotify sulle cuffie', { programma: 'Spotify', uscita: 'bluetooth' }],
    ['audio sul bluetooth', { uscita: 'bluetooth' }],
    ['cassa bluetooth', { uscita: 'cassa bluetooth' }],
    ['usa il microfono bluetooth', { microfono: 'bluetooth' }],
    ['metti il computer in muto', { muto: true }],
  ];
  let i = 0;
  for (const [detto, args] of casi) {
    i += 1;
    const prima = await stato(app);
    await modelloFinto(app, [{ toolCalls: [{ id: `v${i}`, name: 'VOLUME', arguments: JSON.stringify(args) }] }, { text: 'Fatto.' }]);
    const t0 = Date.now();
    await chiedi(page, detto);
    const r = await ultimaRiga(page);
    const ms = Date.now() - t0;
    const dopo = await stato(app);
    const mess = (await chiamateAlModello(app)).at(-1);
    const esito = JSON.stringify(mess.filter((m) => m.role === 'tool').at(-1)?.content);
    await r.click({ button: 'right' });
    const voci = await nomiMenu(page);
    console.log(`\n### ${detto} (${ms} ms)\n prima ${JSON.stringify(prima)}\n dopo  ${JSON.stringify(dopo)}\n riga: ${await r.textContent()}\n al modello: ${esito}\n menu: ${voci.join(' | ')}`);
    if (i <= 3) { await page.screenshot({ path: join(SHOTS, `chat-${i}.png`) }); await superficieDelMenu(page).screenshot({ path: join(SHOTS, `chat-menu-${i}.png`) }); }
    const a = voci.find((v) => /^Annulla ·/.test(v));
    if (a) {
      await menuDi(page).voce(a).first().click();
      await expect.poll(() => stato(app)).toEqual(prima);
      console.log(' annullato: torna tutto');
    } else await page.keyboard.press('Escape');
    await ripristina(app);
  }
});

test('chat: annullo con programma chiuso o uscita staccata', async ({ app }) => {
  await computer(app);
  const page = await home(app);
  await modelloFinto(app, [{ toolCalls: [{ id: 'x1', name: 'VOLUME', arguments: JSON.stringify({ uscita: 'televisore', livello: 30 }) }] }, { text: 'Fatto.' }]);
  await chiedi(page, 'audio sul televisore al 30%');
  let r = await ultimaRiga(page);
  await app.evaluate(() => { globalThis.__a.uscite = globalThis.__a.uscite.filter((x) => x.id !== 'casse'); });
  await r.click({ button: 'right' });
  await menuDi(page).voce((await nomiMenu(page)).find((v) => /^Annulla ·/.test(v))).first().click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(SHOTS, 'annullo-uscita-staccata.png') });
  console.log('staccata', JSON.stringify(await app.evaluate(() => globalThis.__a.uscite)), await page.locator('.dash-sis-errore:visible').allTextContents());
  await page.keyboard.press('Escape');
  await modelloFinto(app, [{ toolCalls: [{ id: 'x2', name: 'VOLUME', arguments: JSON.stringify({ programma: 'Spotify', livello: 90 }) }] }, { text: 'Fatto.' }]);
  await chiedi(page, 'alza Spotify al 90');
  r = await ultimaRiga(page);
  await app.evaluate(() => { globalThis.__a.sessioni = []; });
  await r.click({ button: 'right' });
  await menuDi(page).voce((await nomiMenu(page)).find((v) => /^Annulla ·/.test(v))).first().click();
  await page.waitForTimeout(1200);
  await page.screenshot({ path: join(SHOTS, 'annullo-programma-chiuso.png') });
  console.log('chiuso', await page.locator('.dash-sis-errore:visible').allTextContents());
});

const spia = (page) => page.evaluate(() => {
  window.__t = [];
  const vero = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (c) => { const s = await vero(c); if (window.__ritardo) await new Promise((r) => setTimeout(r, window.__ritardo)); window.__t.push(...s.getTracks()); return s; };
});
const aperti = (page) => page.evaluate(() => window.__t.filter((t) => t.readyState === 'live').length);

test('microfono: cambio scheda vero 14 volte, clic fuori, Indietro, clic su Prova', async ({ app, openTab, testServer }) => {
  test.setTimeout(150_000);
  await computer(app);
  const page = await home(app);
  await spia(page);
  const url = testServer.html('<!doctype html><title>Altra</title><p>altra');
  await openTab(url);
  const vai = (inizio) => app.evaluate(({ BrowserWindow }, u) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && x._filoTabs.tabs.length);
    w._filoTabs.activate(w._filoTabs.tabs.find((t) => t.view.webContents.getURL().startsWith(u)).id);
  }, inizio);
  await vai('filo://newtab');
  await apri(page);
  await expect.poll(() => aperti(page)).toBe(1);
  await vai(url);
  await page.waitForTimeout(800);
  const vis = await page.evaluate(() => document.visibilityState);
  console.log('visibilità dietro, dal vero:', vis, 'aperti', await aperti(page));
  await vai('filo://newtab');
  await app.evaluate(() => { globalThis.__lento = 500; });
  const v = (si) => page.evaluate((x) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (x ? 'visible' : 'hidden') }); document.dispatchEvent(new Event('visibilitychange')); }, si);
  let male = 0;
  for (let i = 0; i < 14; i += 1) {
    await v(true);
    await page.waitForTimeout(300 + i * 190);
    await page.evaluate((n) => { window.__ritardo = n % 3 === 0 ? 300 : 0; }, i);
    await v(false);
    await page.waitForTimeout(1300);
    if (await aperti(page)) male += 1;
  }
  console.log('riaccesi su 14:', male);
  expect(male).toBe(0);
  await v(true);
  await app.evaluate(() => { globalThis.__lento = 0; });
  await page.evaluate(() => { window.__ritardo = 0; });
  await expect.poll(() => aperti(page), { timeout: 6000 }).toBe(1);
  // clic fuori
  await page.mouse.click(420, 300);
  await expect(appVol(page)).toBeHidden();
  await expect.poll(() => aperti(page)).toBe(0);
  // Chiusa mentre il microfono sta ancora rispondendo.
  await page.evaluate(() => { window.__ritardo = 900; });
  await apri(page);
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(1500);
  expect(await aperti(page)).toBe(0);
  await page.evaluate(() => { window.__ritardo = 0; });
  // Bluetooth: solo a richiesta, e poi via.
  await app.evaluate(() => { for (const x of globalThis.__a.ingressi) x.attuale = x.id === 'btmic'; });
  await apri(page);
  await page.waitForTimeout(1500);
  expect(await aperti(page), 'il Bluetooth aspetta il clic').toBe(0);
  await appVol(page).locator('.dash-vol-riga[data-id="btmic"]').click();
  await expect.poll(() => aperti(page)).toBe(1);
  await v(false);
  await page.waitForTimeout(500);
  expect(await aperti(page)).toBe(0);
  await v(true);
  await page.waitForTimeout(3000);
  expect(await aperti(page), 'tornando resta spento').toBe(0);
});

test('Vai alla scheda: seconda finestra, incognito, colonna e menu', async ({ app, openTab, testServer, shell }) => {
  test.setTimeout(150_000);
  await computer(app);
  const page = await home(app);
  const video = testServer.asset(readFileSync(join('giochi', 'scacchissimi', 'tutorial', 'generale.mp4')), 'video/mp4');
  const html = (t) => `<!doctype html><title>${t}</title><h1>${t}</h1><input id="ordine"><video id="v" src="${video}" loop autoplay controls width="500"></video>`;
  const uno = await testServer.openReady(openTab, html('Lezione di chimica'));
  await uno.locator('#ordine').fill('12 matite');
  await uno.evaluate(() => { const v = document.querySelector('#v'); v.muted = false; return v.play(); });
  await app.evaluate(async ({ BrowserWindow }, u) => {
    const rq = process.mainModule.require;
    const w = rq(rq('node:path').join(process.cwd(), 'src/main/window.js')).createMainWindow();
    for (let i = 0; i < 100 && !(w._filoTabs && w._filoTabs.tabs.length); i += 1) await new Promise((r) => setTimeout(r, 100));
    w._filoTabs.openTab(u, { activate: true });
    w._filoTabs.openTab('https://127.0.0.1:1/x', { activate: false });
    globalThis.__seconda = w.id;
  }, testServer.html(html('Concerto')));
  await shell.evaluate(() => window.filoShell.openIncognito());
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((x) => x._filoTabs && x._filoIncognito && x._filoTabs.tabs.length)), { timeout: 15000 }).toBe(true);
  await app.evaluate(({ BrowserWindow }, u) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs && x._filoIncognito)._filoTabs.openTab(u, { activate: true }); }, testServer.html(html('Cosa segreta')));
  const attiva = (nome) => app.evaluate(({ BrowserWindow }, n) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs).map((w) => ({ f: w.id, inc: !!w._filoIncognito, attiva: (w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId) || {}).title, fuoco: w.isFocused() })), nome);
  await page.waitForTimeout(3000);
  const seconda = await app.evaluate(() => globalThis.__seconda);
  const casa = () => app.evaluate(({ BrowserWindow }, s) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito && x.id !== s && x._filoTabs.tabs.some((t) => t.title === 'Lezione di chimica'));
    w._filoTabs.activate(w._filoTabs.tabs.find((t) => t.view.webContents.getURL().startsWith('filo://newtab')).id); w.focus();
    w._filoTabs.tabs.find(() => true);
  }, await app.evaluate(() => globalThis.__seconda));
  await casa();
  await apri(page);
  await expect(appVol(page).locator('.dash-vol-prog')).toHaveCount(4, { timeout: 10000 });
  await page.screenshot({ path: join(SHOTS, 'colonna.png') });
  console.log(await appVol(page).locator('.dash-vol-nome').allTextContents());
  for (const n of ['Lezione di chimica', 'Concerto', 'Scheda in incognito']) {
    await casa();
    const r = appVol(page).locator('.dash-vol-prog', { hasText: n });
    await r.locator('.dash-vol-nome').click({ button: 'right' });
    const nomi = await nomiMenu(page);
    console.log(n, 'menu:', nomi.join(' | '));
    if (n === 'Concerto') { await superficieDelMenu(page).screenshot({ path: join(SHOTS, 'menu-vai.png') }); await menuDi(page).voce('Vai alla scheda').first().hover(); await page.waitForTimeout(700); await superficieDelMenu(page).screenshot({ path: join(SHOTS, 'menu-vai-hover.png') }); }
    const t0 = Date.now();
    await menuDi(page).voce('Vai alla scheda').first().click();
    await page.waitForTimeout(500);
    console.log(' ->', Date.now() - t0, 'ms', JSON.stringify(await attiva()));
  }
  expect(await uno.locator('#ordine').inputValue()).toBe('12 matite');
  expect(await uno.evaluate(() => document.querySelector('#v').paused)).toBe(false);
});

test('cuffie spente: video vero nella scheda davanti, anche in un riquadro; poi un altro sito', async ({ app, openTab, testServer }) => {
  test.setTimeout(120_000);
  await computer(app);
  const comanda = (q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);
  const video = testServer.asset(readFileSync(join('giochi', 'scacchissimi', 'tutorial', 'generale.mp4')), 'video/mp4');
  const dentro = testServer.html(`<!doctype html><video id="v" src="${video}" loop autoplay controls width="400"></video>`);
  const page = await testServer.openReady(openTab, `<!doctype html><title>Lezione di chimica</title><h1>Lezione</h1><iframe id="f" src="${dentro}" width="500" height="400" allow="autoplay"></iframe>`);
  const f = page.frameLocator('#f').locator('#v');
  await f.evaluate((v) => { v.muted = false; return v.play(); });
  await expect.poll(async () => (await comanda({ elenca: true })).audio.programmi.map((p) => p.nome)).toContain('Lezione di chimica');
  const r = await comanda({ programma: 'Lezione di chimica', uscita: 'bluetooth' });
  console.log('porta', JSON.stringify(r));
  expect(r.ok).toBe(true);
  expect(await f.evaluate((v) => v.sinkId)).not.toBe('');
  await app.evaluate(() => { globalThis.__a.uscite = globalThis.__a.uscite.filter((x) => x.id !== 'cuffie'); });
  const t0 = Date.now();
  await expect.poll(() => f.evaluate((v) => v.sinkId), { timeout: 12000, intervals: [100] }).toBe('');
  console.log('tornata in', Date.now() - t0, 'ms; in pausa?', await f.evaluate((v) => v.paused));
  expect(await f.evaluate((v) => v.paused)).toBe(false);
});
