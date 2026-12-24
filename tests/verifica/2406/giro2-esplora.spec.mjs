import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
const foto = (page, n) => page.screenshot({ path: join('tests', '.shots', `g2-${n}.png`) });

test('aspetto e gesti', async ({ app }) => {
  test.setTimeout(150000);
  await app.evaluate(async () => {
    globalThis.__pc = { batteria: { livello: 70 }, rete: { online: true, tipo: 'wifi', nome: 'Casa' }, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 40, muto: false }, wifi: { acceso: true } };
    const nomi = ['Spotify', 'Zoom Workplace con un nome davvero lungo che non ci sta', 'VLC', 'Discord', 'Steam', 'Teams', 'Firefox', 'Word', 'OBS', 'Audacity', 'Gioco 😀', 'x'];
    globalThis.__audio = { ok: true, porta: true,
      uscite: [{ id: 'casse', nome: 'Altoparlanti (Realtek Audio)', breve: 'Altoparlanti', icona: 'casse', attuale: true }, { id: 'cuffie', nome: 'Cuffie (WH-1000XM4)', breve: 'WH-1000XM4 di nome molto molto molto lungo', icona: 'cuffie', bluetooth: true }, { id: 'monitor', nome: 'LG', breve: 'LG', icona: 'schermo' }],
      ingressi: [{ id: 'interno', nome: 'Microfono interno', attuale: true }, { id: 'webcam', nome: 'Microfono della webcam' }],
      sessioni: nomi.map((n, i) => ({ pid: 100 + i, id: `p${i}`, nome: n, volume: (i * 13) % 101, muto: i % 4 === 1, attivo: i < 8, uscita: i % 3 ? 'casse' : 'cuffie', flussi: [i] })) };
    globalThis.__chiamate = [];
    globalThis.SN_COMANDI_SISTEMA._perProve.usaComputer({
      async btElenco() { return { ok: true, acceso: true, dispositivi: [] }; }, async wifiElenco() { return { ok: true, acceso: true, attuale: null, reti: [], scansione: [] }; },
      async audioElenco() { return JSON.parse(JSON.stringify(globalThis.__audio)); },
      async volume(p) { const v = globalThis.__pc.volume; const prima = v.livello; if (p.livello != null) v.livello = p.livello; if (p.muto != null) v.muto = p.muto; return { ok: true, volume: v.livello, muto: v.muto, prima }; },
      async audioProgramma(p) { globalThis.__chiamate.push(p); await new Promise((r) => setTimeout(r, 300)); const s = globalThis.__audio.sessioni.find((x) => x.id === p.programma); const prima = s.volume; if (p.livello != null) s.volume = p.livello; if (p.muto != null) s.muto = p.muto; return { ok: true, volume: s.volume, muto: s.muto, prima }; },
      async audioUscita(p) { globalThis.__chiamate.push(p); await new Promise((r) => setTimeout(r, 600)); if (p.programma) globalThis.__audio.sessioni.find((x) => x.id === p.programma).uscita = p.uscita || 'casse'; else for (const x of p.flusso === 'ingresso' ? globalThis.__audio.ingressi : globalThis.__audio.uscite) x.attuale = x.id === p.uscita; return { ok: true }; },
    });
    globalThis.SN_COMANDI_SISTEMA._perProve.usaPiattaformaPannelli('win32');
    await globalThis.SN_SISTEMA_MAIN._perProve.usaLettore(async () => globalThis.__pc);
  });
  const page = await home(app);
  await page.waitForTimeout(2500);
  await foto(page, 'griglia');
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click();
  await expect(page.locator('#volumeApp .dash-vol-prog').first()).toBeVisible();
  await page.mouse.move(400, 300);
  await page.waitForTimeout(800);
  await foto(page, 'tanti');
  const box = await page.locator('#volumeApp').evaluate((n) => { const scr = [...document.querySelectorAll('#right, #volumeApp, #volumeApp *')].filter((x) => x.scrollHeight > x.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(x).overflowY)).map((x) => [x.id || x.className, x.scrollHeight, x.clientHeight]); return { h: n.getBoundingClientRect().height, scr }; });
  console.log(JSON.stringify(box));
  // cursore trascinato piano mentre le letture arrivano
  const r = page.locator('#volumeApp .dash-vol-riga[data-id="p2"] input');
  const b = await r.boundingBox();
  await page.mouse.move(b.x + 20, b.y + b.height / 2); await page.mouse.down();
  for (let i = 0; i < 20; i += 1) { await page.mouse.move(b.x + 20 + i * 6, b.y + b.height / 2); await page.waitForTimeout(150); }
  const mentre = await r.inputValue();
  await page.mouse.up();
  await page.waitForTimeout(3000);
  console.log('trascinato', mentre, await r.inputValue(), await app.evaluate(() => [globalThis.__audio.sessioni[2].volume, globalThis.__chiamate.length]));
  // rotella sopra un cursore
  await page.locator('#volumeApp .dash-vol-riga[data-id="p2"] .dash-bt-piu').click();
  await page.waitForTimeout(600);
  const shot = await app.evaluate(async ({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); return null; });
  void shot;
  const strato = page.context().pages().find((p) => p.url().startsWith('filo://menu'));
  console.log('menu:', strato ? await strato.evaluate(() => { const f = (r) => [...r.querySelectorAll('*')].map((x) => (x.shadowRoot ? f(x.shadowRoot) : '')).join('') + (r.innerText || ''); return document.body.innerText; }) : 'niente strato');
  if (strato) {
    console.log(JSON.stringify(await strato.locator('.sn-menu-griglia .sn-menu-row-btn, .sn-menu-item').evaluateAll((l) => l.map((x) => [x.getAttribute('aria-label') || x.title || x.textContent, !!x.offsetParent, x.className]))));
    await foto(strato, 'menu');
  }
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  console.log('dopo Esc del menu, app aperta:', await page.locator('#volumeApp').isVisible());
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ theme: 'dark' }));
  await page.waitForTimeout(800);
  await foto(page, 'scuro');
});
