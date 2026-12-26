import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const SHOTS = join('tests', '.shots');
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
    { pid: 72, id: 'zoom', nome: 'Zoom', volume: 100, muto: true, attivo: true, uscita: 'cuffie', flussi: [3] },
  ],
};
async function finto(app, audio = AUDIO) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    globalThis.__audio = { ok: true, porta: true, ...a };
    globalThis.__chiamate = [];
    const t = (...x) => globalThis.__chiamate.push(x);
    const A = () => globalThis.__audio;
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { return JSON.parse(JSON.stringify(A())); },
      async volume(p) { t('volume', p); const v = globalThis.__pc.volume; const prima = v.livello; if (p.passo) v.livello += p.passo; if (p.livello != null) v.livello = p.livello; if (p.muto != null) v.muto = p.muto; return { ok: true, volume: v.livello, muto: v.muto, prima }; },
      async audioProgramma(p) { t('programma', p); const s = A().sessioni.find((x) => x.id === p.programma); if (!s) return { ok: false, errore: 'programma-muto' }; const prima = s.volume; if (p.passo) s.volume = Math.max(0, Math.min(100, s.volume + p.passo)); if (p.livello != null) s.volume = p.livello; if (p.muto != null) s.muto = p.muto; return { ok: true, volume: s.volume, muto: s.muto, prima }; },
      async audioUscita(p) { t('uscita', p); if (p.programma) A().sessioni.find((x) => x.id === p.programma).uscita = p.uscita || 'casse'; else for (const x of p.flusso === 'ingresso' ? A().ingressi : A().uscite) x.attuale = x.id === p.uscita; return { ok: true }; },
    });
    globalThis.SN_COMANDI_SISTEMA._perProve.usaPiattaformaPannelli('win32');
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, audio);
}
const vol = (p) => p.locator('#volumeApp');
const voce = (p) => p.locator('#altro .dash-sis-voce[data-voce="volume"]');
test.afterEach(async ({ app }) => { await ripristina(app).catch(() => {}); });

test('esplora: molti programmi, finestra bassa, tastiera, menu ed Esc', async ({ app }) => {
  const tanti = Array.from({ length: 22 }, (_, i) => ({ pid: 100 + i, id: `p${i}`, nome: i === 3 ? '   ' : i === 4 ? '🎧'.repeat(30) : `Programma ${i}`, volume: i * 4, muto: i % 5 === 0, attivo: i < 14, uscita: i % 3 ? 'casse' : 'cuffie', flussi: [i] }));
  await finto(app, { ...AUDIO, sessioni: tanti });
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8000 });
  await voce(page).focus();
  await page.keyboard.press('Enter');
  await expect(vol(page).locator('[data-id="p1"]')).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, 'e5-tanti.png') });
  const m = await vol(page).evaluate((n) => { let x = n; const out = []; while (x) { const s = getComputedStyle(x); out.push([x.id || x.className, s.overflowY, x.scrollHeight, x.clientHeight]); x = x.parentElement; } return out; });
  console.log('SCROLL', JSON.stringify(m));
  await vol(page).locator('[data-id="webcam"]').scrollIntoViewIfNeeded();
  await page.screenshot({ path: join(SHOTS, 'e5-tanti-giu.png') });
  await vol(page).locator('[data-id="p1"] input').focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  console.log('FRECCIA', JSON.stringify(await app.evaluate(() => globalThis.__chiamate)));
  await vol(page).locator('[data-id="p1"] .dash-vol-nome').click({ button: 'right' });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(SHOTS, 'e5-menu.png') });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  console.log('ESC col menu: app aperta?', await vol(page).isVisible());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  console.log('ESC 2: app aperta?', await vol(page).isVisible(), await page.evaluate(() => document.activeElement.id || document.activeElement.className));
});

test('esplora: niente che suona, un solo ingresso, nessun microfono, tema scuro', async ({ app }) => {
  await finto(app, { ...AUDIO, ingressi: [], sessioni: [] });
  const page = await home(app);
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await expect(voce(page)).toBeVisible({ timeout: 8000 });
  await voce(page).click();
  await expect(vol(page).locator('[data-id="casse"]')).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: join(SHOTS, 'e5-vuoto-scuro.png') });
  await app.evaluate((_, a) => { Object.assign(globalThis.__audio, a); }, AUDIO);
  await expect(vol(page).locator('[data-id="spotify"]')).toBeVisible({ timeout: 6000 });
  await page.waitForTimeout(700);
  await page.screenshot({ path: join(SHOTS, 'e5-pieno-scuro.png') });
  // apri/chiudi in fretta e passaggio fra app della colonna
  for (let i = 0; i < 6; i += 1) { await page.keyboard.press('Escape'); await voce(page).click(); }
  await expect(vol(page).locator('[data-id="spotify"]')).toBeVisible();
  console.log('righe doppie', await vol(page).locator('[data-id="spotify"]').count());
});

test('esplora: chat, elenco, abbassa, uscita e peso della riga', async ({ app }) => {
  await finto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8000 });
  await voce(page).click();
  await expect(vol(page).locator('[data-id="spotify"]')).toBeVisible();
  await modelloFinto(app, [
    { toolCalls: [{ id: 'a', name: 'VOLUME', arguments: JSON.stringify({ elenca: true }) }] },
    { toolCalls: [{ id: 'b', name: 'VOLUME', arguments: JSON.stringify({ programma: 'spotify', verso: 'giu' }) }] },
    { toolCalls: [{ id: 'c', name: 'VOLUME', arguments: JSON.stringify({ programma: 'boh', verso: 'giu' }) }] },
    { text: 'Fatto.' },
  ]);
  await chiedi(page, 'abbassa spotify');
  await expect.poll(async () => (await app.evaluate(() => globalThis.__chiamate)).filter(([c]) => c === 'programma').length, { timeout: 15000 }).toBe(1);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(SHOTS, 'e5-chat.png') });
  const c = await chiamateAlModello(app);
  console.log('ESITI', JSON.stringify(c.at(-1).filter((m) => m.role === 'tool'), null, 1));
  console.log('CHIAMATE', JSON.stringify(await app.evaluate(() => globalThis.__chiamate)));
});

test('esplora: riga di una scheda toccata dalla home, che peso ha per il messaggio dopo', async ({ app }) => {
  await finto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8000 });
  await voce(page).click();
  await expect(vol(page).locator('[data-id="spotify"]')).toBeVisible();
  await vol(page).locator('[data-id="spotify"] .dash-vol-muto').click();
  await vol(page).locator('[data-id="monitor"]').click();
  await page.waitForTimeout(800);
  await modelloFinto(app, [{ text: 'Ok.' }]);
  await chiedi(page, 'ciao');
  await expect.poll(async () => (await chiamateAlModello(app)).length, { timeout: 15000 }).toBeGreaterThan(0);
  const u = (await chiamateAlModello(app))[0].filter((m) => m.role === 'user').pop();
  console.log('MESSAGGIO', typeof u.content === 'string' ? u.content.slice(0, 1500) : JSON.stringify(u.content).slice(0, 2500));
});
