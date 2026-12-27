// #2406 giro 7 — esplorazione, si cancella.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const SHOTS = join('tests', '.shots');

async function finto(app, audio, attesaMs = 0) {
  await app.evaluate(async (_, a) => {
    globalThis.__pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    globalThis.__audio = { ok: true, porta: true, ...a.audio };
    globalThis.__c = [];
    const A = () => globalThis.__audio;
    const dorme = () => new Promise((r) => setTimeout(r, a.attesaMs));
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; },
      async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { const x = JSON.parse(JSON.stringify(A())); await dorme(); return x; },
      async volume(p) { globalThis.__c.push(['volume', p.livello ?? null, p.muto ?? null]); await dorme(); const pc = globalThis.__pc.volume; const prima = pc.livello; if (p.livello != null) pc.livello = p.livello; if (p.muto != null) pc.muto = p.muto; return { ok: true, volume: pc.livello, muto: pc.muto, prima }; },
      async audioProgramma(p) { globalThis.__c.push(['programma', p.programma, p.livello ?? null, p.muto ?? null]); await dorme(); const s = A().sessioni.find((x) => x.id === p.programma); if (!s) return { ok: false, errore: 'programma-muto' }; const prima = s.volume; if (p.livello != null) s.volume = p.livello; if (p.muto != null) s.muto = p.muto; return { ok: true, volume: s.volume, muto: s.muto, prima }; },
      async audioUscita(p) { globalThis.__c.push(['uscita', p.programma || '', p.uscita, p.flusso]); await dorme(); if (globalThis.__rifiuta) return { ok: false, errore: 'uscita-non-cambiata' }; if (p.programma) A().sessioni.find((x) => x.id === p.programma).uscita = p.uscita || 'casse'; else for (const x of p.flusso === 'ingresso' ? A().ingressi : A().uscite) x.attuale = x.id === p.uscita; return { ok: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  }, { audio, attesaMs });
}
const USCITE = [
  { id: 'casse', nome: 'Altoparlanti (Realtek Audio)', breve: 'Altoparlanti', icona: 'casse', attuale: true },
  { id: 'cuffie', nome: 'Cuffie (WH-1000XM4)', breve: 'WH-1000XM4', icona: 'cuffie', bluetooth: true },
  { id: 'monitor', nome: 'LG HDR 4K (NVIDIA)', breve: 'LG HDR 4K', icona: 'schermo' }];
const INGRESSI = [{ id: 'interno', nome: 'Microfono interno', attuale: true }, { id: 'webcam', nome: 'Microfono della webcam' }];
const S = (id, nome, piu = {}) => ({ pid: 100, id, nome, volume: 60, muto: false, attivo: true, uscita: 'casse', flussi: [1], ...piu });
const vol = (page) => page.locator('#volumeApp');
const riga = (page, id) => vol(page).locator(`.dash-vol-riga[data-id="${id}"]`);
async function apri(page) {
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click();
  await expect(vol(page)).toBeVisible();
}

test('molte righe, oltre 100, tema, finestra piccola', async ({ app }) => {
  const sessioni = Array.from({ length: 14 }, (_, i) => S(`p${i}`, `Programma numero ${i}`, { volume: i === 0 ? 130 : i * 7, attivo: i < 8 }));
  await finto(app, { uscite: [...USCITE, { id: 'x4', nome: 'Televisore del soggiorno', icona: 'schermo' }], ingressi: INGRESSI, sessioni });
  const page = await home(app);
  await page.screenshot({ path: join(SHOTS, 'g7-home.png') });
  await apri(page);
  await expect(riga(page, 'p0')).toBeVisible();
  console.log('p0', await riga(page, 'p0').locator('.dash-sis-valore').textContent(), await riga(page, 'p0').locator('input').inputValue());
  await page.screenshot({ path: join(SHOTS, 'g7-molte.png') });
  const m = await vol(page).evaluate((n) => ({ sh: n.scrollHeight, ch: n.clientHeight, r: n.closest('.dash-right').scrollHeight, rc: n.closest('.dash-right').clientHeight, corpo: [...n.querySelectorAll('*')].filter((x) => x.scrollHeight > x.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(x).overflowY)).map((x) => x.className) }));
  console.log('scroll', JSON.stringify(m));
  const ultima = riga(page, 'webcam');
  await ultima.scrollIntoViewIfNeeded();
  console.log('webcam visibile', JSON.stringify(await ultima.boundingBox()), await page.evaluate(() => innerHeight));
  await page.screenshot({ path: join(SHOTS, 'g7-molte-giu.png') });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(700, 520));
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(SHOTS, 'g7-piccola.png') });
});

test('cursore trascinato con comandi e letture lente non torna indietro', async ({ app }) => {
  await finto(app, { uscite: USCITE, ingressi: INGRESSI, sessioni: [S('spotify', 'Spotify')] }, 400);
  const page = await home(app);
  await apri(page);
  await expect(riga(page, 'spotify')).toBeVisible();
  for (const id of ['spotify', null]) {
    const c = id ? riga(page, id).locator('input') : vol(page).locator('.dash-vol-tutto input');
    const b = await c.boundingBox();
    await page.mouse.move(b.x + b.width * 0.5, b.y + b.height / 2);
    await page.mouse.down();
    const visti = [];
    for (let i = 5; i <= 9; i += 1) { await page.mouse.move(b.x + b.width * (i / 10), b.y + b.height / 2); await page.waitForTimeout(700); visti.push(await c.inputValue()); }
    await page.mouse.up();
    for (let i = 0; i < 12; i += 1) { await page.waitForTimeout(250); visti.push(await c.inputValue()); }
    console.log(id, visti.join(' '), JSON.stringify(await app.evaluate(() => [globalThis.__pc.volume.livello, globalThis.__audio.sessioni[0].volume])));
  }
});

test('uscita rifiutata, doppio clic, apri e chiudi in fretta', async ({ app }) => {
  await finto(app, { uscite: USCITE, ingressi: INGRESSI, sessioni: [S('spotify', 'Spotify')] }, 300);
  const page = await home(app);
  await apri(page);
  await expect(riga(page, 'spotify')).toBeVisible();
  await app.evaluate(() => { globalThis.__rifiuta = true; });
  await riga(page, 'cuffie').click();
  await expect(vol(page).locator('.dash-sis-errore:visible')).toBeVisible();
  console.log('errore', await vol(page).locator('.dash-sis-errore:visible').allTextContents(), await riga(page, 'cuffie').getAttribute('aria-disabled'), await riga(page, 'casse').getAttribute('class'));
  await vol(page).screenshot({ path: join(SHOTS, 'g7-errore.png') });
  await app.evaluate(() => { globalThis.__rifiuta = false; });
  await riga(page, 'cuffie').dblclick();
  await expect(riga(page, 'cuffie')).toHaveClass(/dash-sis-attuale/);
  await expect(vol(page).locator('.dash-sis-errore:visible')).toHaveCount(0);
  console.log('chiamate', JSON.stringify(await app.evaluate(() => globalThis.__c)));
  for (let i = 0; i < 6; i += 1) { await page.keyboard.press('Escape'); await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click(); }
  await expect(riga(page, 'spotify')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(vol(page)).toBeHidden();
  // Tastiera: Invio sulla voce, poi frecce sul cursore.
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').focus();
  await page.keyboard.press('Enter');
  await expect(vol(page)).toBeVisible();
  const c = riga(page, 'spotify').locator('input');
  await c.focus();
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(1200);
  console.log('frecce', await c.inputValue());
  await page.goBack().catch(() => {});
  await page.waitForTimeout(400);
  console.log('dopo indietro', await vol(page).isVisible(), page.url());
});

test('in chat programma e microfono insieme, e la risposta', async ({ app }) => {
  await finto(app, { uscite: USCITE, ingressi: INGRESSI, sessioni: [S('zoom', 'Zoom')] });
  const page = await home(app);
  await modelloFinto(app, [
    { toolCalls: [{ id: 'v1', name: 'VOLUME', arguments: JSON.stringify({ programma: 'Zoom', uscita: 'cuffie', microfono: 'webcam' }) }] },
    { text: 'Fatto.' }]);
  await chiedi(page, 'metti Zoom sulle cuffie e usa il microfono della webcam');
  await page.waitForTimeout(3000);
  console.log('CHIAMATE', JSON.stringify(await app.evaluate(() => globalThis.__c)));
  console.log('ESITO', JSON.stringify(await app.evaluate(() => (globalThis.__chatFinta_calls.at(-1) || []).slice(-2))).slice(0, 2500));
  await page.screenshot({ path: join(SHOTS, 'g7-chat.png') });
  await ripristina(app);
});
