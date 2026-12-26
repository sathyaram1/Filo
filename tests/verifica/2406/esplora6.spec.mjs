import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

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
const stato = (page) => page.evaluate(() => [document.getElementById('volumeApp').hidden, document.getElementById('volumeApp').childElementCount, document.getElementById('right').dataset.app, document.activeElement.className || document.activeElement.id]);
test.afterEach(async ({ app }) => { await ripristina(app).catch(() => {}); });

test('Esc in ogni punto', async ({ app }) => {
  await finto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8000 });
  const apri = async () => { if (await voce(page).isVisible()) await voce(page).click(); await expect(vol(page).locator('[data-id="spotify"]')).toBeVisible(); await page.waitForTimeout(600); };
  await apri();
  await vol(page).locator('[data-id="spotify"] input').focus();
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  console.log('Esc dal cursore', JSON.stringify(await stato(page)));
  await apri();
  await vol(page).locator('[data-id="spotify"] .dash-vol-nome').click({ button: 'right' });
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(SHOTS, 'e6-menu.png') });
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  console.log('Esc col menu', JSON.stringify(await stato(page)));
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  console.log('Esc dopo il menu', JSON.stringify(await stato(page)));
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  console.log('Esc ancora', JSON.stringify(await stato(page)));
});

test('chat: passo, muto, errori', async ({ app }) => {
  await finto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8000 });
  await modelloFinto(app, [
    { toolCalls: [{ id: 'b', name: 'VOLUME', arguments: JSON.stringify({ programma: 'Spotify', verso: 'giu' }) }] },
    { toolCalls: [{ id: 'c', name: 'VOLUME', arguments: JSON.stringify({ programma: 'boh', verso: 'giu' }) }] },
    { text: 'Fatto.' },
    { toolCalls: [{ id: 'd', name: 'VOLUME', arguments: JSON.stringify({ elenca: true }) }] },
    { text: 'Suonano Spotify e Zoom.' },
  ]);
  await chiedi(page, 'abbassa spotify');
  await page.waitForTimeout(5000);
  await page.screenshot({ path: join(SHOTS, 'e6-chat1.png') });
  console.log('CHIAMATE', JSON.stringify(await app.evaluate(() => globalThis.__chiamate)));
  await chiedi(page, 'cosa sta suonando?');
  await page.waitForTimeout(5000);
  await page.screenshot({ path: join(SHOTS, 'e6-chat2.png') });
  const c = await chiamateAlModello(app);
  console.log('ESITI', JSON.stringify(c.at(-1).filter((m) => m.role === 'tool'), null, 1));
});

test('due home e due finestre: una sola ascolta', async ({ app }) => {
  await finto(app);
  const page = await home(app);
  await expect(voce(page)).toBeVisible({ timeout: 8000 });
  // Il volume chiesto a parole ad app aperta si vede nell'app.
  await voce(page).click();
  await expect(vol(page).locator('[data-id="spotify"]')).toBeVisible();
  await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', livello: 88 }));
  await expect(vol(page).locator('.dash-vol-tutto .dash-sis-valore')).toHaveText('88%', { timeout: 3000 });
  await app.evaluate(() => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', programma: 'spotify', livello: 12 }));
  await expect(vol(page).locator('[data-id="spotify"] .dash-sis-valore')).toHaveText('12%', { timeout: 5000 });
  // Doppio clic su un'uscita, e due clic in fretta su due uscite.
  await vol(page).locator('[data-id="cuffie"]').dblclick();
  await page.waitForTimeout(500);
  await vol(page).locator('[data-id="monitor"]').click();
  await vol(page).locator('[data-id="casse"]').click();
  await page.waitForTimeout(3000);
  console.log('USCITE', JSON.stringify(await app.evaluate(() => [globalThis.__chiamate.filter(([c]) => c === 'uscita'), globalThis.__audio.uscite.find((u) => u.attuale).id])), await vol(page).locator('.dash-vol-disp.dash-sis-attuale').count());
  await vol(page).locator('[data-id="zoom"] .dash-vol-nome').click({ button: 'right' });
  await page.waitForTimeout(500);
  await expect(menuDi(page).voce('Riporta sull\'uscita del computer').first()).toBeVisible();
  await page.keyboard.press('Escape');
  // Tasto destro sul titolo della sezione e sul microfono
  await vol(page).locator('[data-id="interno"]').click({ button: 'right' });
  await page.waitForTimeout(500);
  console.log('MENU MIC', JSON.stringify(await page.evaluate(() => 0)));
});
