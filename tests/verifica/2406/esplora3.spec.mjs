import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const wav = (() => { const sr = 8000, n = sr * 120, w = Buffer.alloc(44 + n * 2); w.write('RIFF', 0); w.writeUInt32LE(36 + n * 2, 4); w.write('WAVEfmt ', 8); w.writeUInt32LE(16, 16); w.writeUInt16LE(1, 20); w.writeUInt16LE(1, 22); w.writeUInt32LE(sr, 24); w.writeUInt32LE(sr * 2, 28); w.writeUInt16LE(2, 32); w.writeUInt16LE(16, 34); w.write('data', 36); w.writeUInt32LE(n * 2, 40); for (let i = 0; i < n; i += 1) w.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), 44 + i * 2); return w; })();
const foto = (page, n) => page.screenshot({ path: join('tests', '.shots', `g3d-${n}.png`) });

async function computer(app) {
  await app.evaluate(async () => {
    globalThis.__pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    const S = (id, nome, x = {}) => ({ pid: 100, id, nome, volume: 60, muto: false, attivo: true, uscita: 'casse', flussi: [1], ...x });
    globalThis.__audio = { ok: true, porta: true,
      uscite: [{ id: 'casse', nome: 'Fake Default Audio Output', breve: 'Casse', icona: 'casse', attuale: true }, { id: 'cuffie', nome: 'Fake Audio Output 1', breve: 'WH-1000XM4', icona: 'cuffie' }],
      ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }], sessioni: [S('spotify', 'Spotify'), S('zoom', 'Zoom', { uscita: 'cuffie' }), S('vlc', 'VLC', { attivo: false })] };
    globalThis.__chiamate = [];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; }, async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { return JSON.parse(JSON.stringify(globalThis.__audio)); },
      async volume(p) { globalThis.__chiamate.push(['pc', p.livello, p.passo]); const v = globalThis.__pc.volume; const prima = v.livello; if (p.livello != null) v.livello = p.livello; if (p.muto != null) v.muto = p.muto; return { ok: true, volume: v.livello, muto: v.muto, prima }; },
      async audioProgramma(p) { globalThis.__chiamate.push(['prog', p.programma, p.livello, p.muto]); const x = globalThis.__audio.sessioni.find((y) => y.id === p.programma); if (!x) return { ok: false, errore: 'programma-muto' }; const prima = x.volume; if (p.livello != null) x.volume = p.livello; if (p.muto != null) x.muto = p.muto; return { ok: true, volume: x.volume, muto: x.muto, prima }; },
      async audioUscita(p) { globalThis.__chiamate.push(['usc', p.programma, p.uscita]); if (!p.programma) for (const x of globalThis.__audio.uscite) x.attuale = x.id === p.uscita; return { ok: true }; },
    });
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  });
}
const versoHome = (app) => app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.activate(tm.tabs.find((t) => t.view.webContents.getURL().startsWith('filo://newtab')).id); });

test('tastiera, scheda chiusa, apri e chiudi, scuro', async ({ app, openTab, testServer }) => {
  test.setTimeout(120000);
  await computer(app);
  const src = testServer.asset(wav, 'audio/wav');
  const sito = await testServer.openReady(openTab, `<!doctype html><title>lofi hip hop radio, beats to relax/study to - YouTube</title><audio id=a autoplay src="${src}"></audio>`);
  await versoHome(app);
  const page = await home(app);
  const voce = page.locator('#altro .dash-sis-voce[data-voce="volume"]');
  await expect(voce).toBeVisible();
  // apri e chiudi in fretta
  for (let i = 0; i < 6; i += 1) { await voce.click(); await page.keyboard.press('Escape'); }
  await expect(voce).toBeVisible();
  await voce.click();
  const app_ = page.locator('#volumeApp');
  await expect(app_.locator('.dash-vol-prog')).toHaveCount(4);
  // tastiera: freccia giu e su su un cursore di programma
  const cur = app_.locator('.dash-vol-riga[data-id="spotify"] input');
  await cur.focus();
  const foc = () => page.evaluate(() => { const a = document.activeElement; return `${a.tagName}.${a.className} ${a.getAttribute('aria-label') || a.title} = ${a.value ?? ''}`; });
  for (const t of ['ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab', 'Tab', 'ArrowDown', 'ArrowDown']) { await page.keyboard.press(t); await page.waitForTimeout(200); console.log(t, '→', await foc()); }
  console.log(JSON.stringify(await app.evaluate(() => globalThis.__chiamate)));
  await page.evaluate(() => chrome.runtime.sendMessage({ type: window.SN_MSG.MSG.UPDATE_SETTINGS, settings: { theme: 'dark' } }));
  await page.waitForTimeout(800);
  await foto(page, 'scuro');
  // La scheda si sposta su un altro sito mentre l'app è aperta, poi si chiude.
  const r = app_.locator('.dash-vol-prog', { hasText: 'lofi' });
  const b = await r.locator('input').boundingBox();
  await page.mouse.click(b.x + b.width * 0.3, b.y + b.height / 2);
  await page.waitForTimeout(600);
  console.log('volume del sito', await sito.evaluate(() => a.volume));
  await sito.evaluate(() => { document.title = 'Altro brano'; });
  await expect(app_.locator('.dash-vol-prog', { hasText: 'Altro brano' })).toBeVisible({ timeout: 6000 });
  await sito.reload();
  await page.waitForTimeout(2500);
  console.log('dopo la ricarica', await sito.evaluate(() => [a.volume, a.paused]), await app_.locator('.dash-vol-prog .dash-vol-nome').allTextContents());
  await app.evaluate(({ BrowserWindow }) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; tm.closeTab(tm.tabs.find((t) => t.url.startsWith('http')).id); });
  await page.mouse.move(400, 300);
  await expect(app_.locator('.dash-vol-prog')).toHaveCount(3, { timeout: 6000 });
  // Un programma che si chiude prima del comando.
  await app.evaluate(() => { globalThis.__audio.sessioni = globalThis.__audio.sessioni.filter((x) => x.id !== 'zoom'); });
  await app_.locator('.dash-vol-riga[data-id="zoom"] .dash-vol-muto').click();
  await page.waitForTimeout(600);
  console.log('errore:', await app_.locator('.dash-sis-errore:visible').allTextContents());
  await foto(page, 'errore');
  await page.mouse.move(400, 300);
  await page.waitForTimeout(3000);
  console.log('errore dopo:', await app_.locator('.dash-sis-errore:visible').allTextContents(), await app_.locator('.dash-vol-prog .dash-vol-nome').allTextContents());
  // Niente uscite, niente microfoni, niente programmi.
  await app.evaluate(() => { Object.assign(globalThis.__audio, { uscite: [], ingressi: [], sessioni: [] }); });
  await page.waitForTimeout(3000);
  await foto(page, 'vuota');
  console.log('vuota:', await app_.innerText());
});
