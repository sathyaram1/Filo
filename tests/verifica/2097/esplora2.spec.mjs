// Esplorazione del giro 9 coi gesti veri del sistema: non resta nel ramo.
import { test, expect } from '../../fixtures/electron.mjs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { clic, finestraASchermo } from '../../helpers/gestiVeri.mjs';

const SHOTS = join(process.cwd(), 'tests', '.shots');
mkdirSync(SHOTS, { recursive: true });
const MUOVI = '/tmp/claude-0/-home-user-Filo/5b7a48b0-f70a-57f8-a7a0-65fa215e283e/scratchpad/muovi.py';
const muovi = (...p) => execFileSync('python3', ['-I', MUOVI, ...p.map(String)], { env: process.env });
const foto = (nome) => { try { execFileSync('import', ['-window', 'root', join(SHOTS, nome)], { env: process.env }); } catch (e) { console.log('foto no'); } };
const pagina = (titolo, corpo = '') => `<!doctype html><html><head><title>${titolo}</title></head>
  <body style="margin:0;padding:80px 40px;font:16px sans-serif;height:1400px"><h1>${titolo}</h1><input id="i">${corpo}</body></html>`;
const stato = (app) => app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
  const tm = w._filoTabs; const f = tm.filaSchermoIntero; const t = tm.tabs.find((x) => x.id === tm.activeId);
  return JSON.stringify({ giu: !!(f && f.mostrata()), n: tm.tabs.length, attiva: t && t.title, intero: tm.contentFullscreen, page: tm.pageFullscreen, y: t && t.view && t.view.getBounds().y });
});
async function intero(app, page) {
  await finestraASchermo(app);
  muovi(400, 400, 401, 401);
  await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs.setContentFullscreen(true); });
  await page.waitForTimeout(900);
}
async function giu(app, page) {
  muovi(500, 300, 500, 100, 500, 0, 501, 0);
  await page.waitForTimeout(900);
  let fila = null;
  await expect.poll(() => { fila = app.windows().find((w) => { try { return w.url().startsWith('filo://shell/fila-schermo-intero.html'); } catch (_) { return false; } }); return !!fila; }).toBe(true);
  return fila;
}

test('w1 scuro, cinque X di fretta, permesso a schermo intero', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(120_000);
  const page = await testServer.openReady(openTab, pagina('Davanti', '<button id="m">mic</button><script>m.onclick=()=>navigator.mediaDevices.getUserMedia({audio:true}).catch(()=>{})</script>'));
  await shell.evaluate(() => window.filoShell.message({ type: 'update_settings', settings: { theme: 'dark' } }));
  await app.evaluate(({ BrowserWindow }, u) => { const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; const a = tm.activeId; for (let i = 0; i < 5; i++) tm.openTab(`${u}?${i}`, { activate: false }); tm.activate(a); }, page.url());
  await page.waitForTimeout(3000);
  await finestraASchermo(app);
  foto('w1-scuro-normale.png');
  await intero(app, page);
  const fila = await giu(app, page);
  foto('w1-scuro-intero.png');
  const x = await fila.locator('.tab .close').nth(2).boundingBox();
  console.log('prima', await stato(app), x);
  for (let i = 0; i < 4; i++) clic({ x: Math.round(x.x + x.width / 2), y: Math.round(x.y + x.height / 2) }, 30);
  await page.waitForTimeout(900);
  console.log('quattro X', await stato(app));
  await page.locator('#m').click();
  await page.waitForTimeout(1500);
  foto('w1-permesso.png');
  console.log('permesso', await stato(app));
  await giu(app, page);
  foto('w1-permesso-giu.png');
  console.log('permesso giu', await stato(app));
});

test('w2 a parole', async ({ app, shell, openTab, testServer }) => {
  test.setTimeout(90_000);
  await testServer.openReady(openTab, pagina('Davanti'));
  const fa = (a) => app.evaluate(async (_e, a) => { const r = await globalThis.SN_EXECUTE_FILO_ACTION(a); return JSON.stringify(r).slice(0, 400); }, a);
  const metti = (v) => app.evaluate(async (_e, v) => { await globalThis.SN_STORAGE.setRaw('filo_timers', v); globalThis.SN_BROADCAST_LIVE?.(); }, v);
  const leggi = () => app.evaluate(async () => JSON.stringify(((await globalThis.SN_STORAGE.getRaw('filo_timers')) || []).map((t) => ({ l: t.label, fra: Math.round((Date.parse(t.endsAt) - Date.now()) / 1000), p: t.paused, r: t.remainingMs, s: t.ringing, d: t.durataMs, ora: t.endsAt }))));
  const passato = new Date(Date.now() - 1000).toISOString();
  const base = { kind: 'timer', startedAt: passato, paused: false };
  await metti([{ ...base, id: 'a', label: 'Pasta', endsAt: passato, ringing: true, suonaDa: passato, durataMs: 600000 }, { ...base, id: 'b', label: 'Forno', endsAt: new Date(Date.now() + 2400000).toISOString(), durataMs: 2400000 }]);
  console.log(await fa({ type: 'MODIFICA_SVEGLIA', posponi: 5 }), await leggi());
  console.log(await fa({ type: 'MODIFICA_SVEGLIA', etichetta: 'forno', posponi: 5 }), await leggi());
  console.log(await fa({ type: 'MODIFICA_SVEGLIA', etichetta: 'forno', riparti: true }), await leggi());
  console.log(await fa({ type: 'MODIFICA_SVEGLIA', etichetta: 'niente', posponi: 5 }));
  console.log(await fa({ type: 'MODIFICA_SVEGLIA', etichetta: 'pasta', posponi: -5 }), await leggi());
  await metti([{ id: 's', kind: 'alarm', label: 'Palestra', time: '07:00', repeat: 'daily', startedAt: passato, endsAt: new Date(Date.now() + 80000000).toISOString(), ringing: true, suonaDa: passato, paused: false }]);
  console.log('sveglia', await fa({ type: 'MODIFICA_SVEGLIA', posponi: 10 }), await leggi());
  console.log('sveglia rip', await fa({ type: 'MODIFICA_SVEGLIA', riparti: true }), await leggi());
});
