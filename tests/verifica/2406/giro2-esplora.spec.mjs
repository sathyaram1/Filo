import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test.use({ argomentiInPiu: ['--autoplay-policy=no-user-gesture-required'] });
const sh = (c) => { try { return execSync(c, { encoding: 'utf8' }); } catch (e) { return `ERR ${e.message}`; } };
const ENV = 'XDG_RUNTIME_DIR=/tmp/pulse-prova PULSE_SERVER=unix:/tmp/pulse-prova/s';
const pactl = (a) => sh(`${ENV} pactl ${a}`);
const foto = (page, n) => page.screenshot({ path: join('tests', '.shots', `g2-${n}.png`) });
const dump = (page) => page.locator('#volumeApp').innerText();

function wav(secondi) {
  const sr = 8000; const n = sr * secondi; const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i += 1) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

test('vero pulse', async ({ app, openTab, testServer }) => {
  test.setTimeout(150000);
  await app.evaluate(() => { process.env.NODE_ENV = 'prova-vera'; });
  const src = testServer.asset(wav(120), 'audio/wav');
  const radio = await testServer.openReady(openTab, `<!doctype html><title>Lofi hip hop radio, beats to relax/study to</title><body><script>
    var lettore = document.body.appendChild(new Audio(${JSON.stringify(src)})); lettore.loop = true; lettore.play();</script></body>`);
  await radio.waitForTimeout(1500);
  console.log('FLUSSI', pactl('list short sink-inputs'));
  const page = await home(app).catch(async () => { await openTab('filo://newtab/'); return home(app); });
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); const t = w._filoTabs.tabs.find((x) => x.url.startsWith('filo://newtab')); w._filoTabs.activate(t.id); });
  await page.waitForTimeout(3000);
  let t0 = Date.now();
  await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click();
  await expect(page.locator('#volumeApp .dash-vol-prog').first()).toBeVisible({ timeout: 15000 });
  console.log('apertura', Date.now() - t0);
  await page.waitForTimeout(1500);
  console.log(await dump(page));
  await foto(page, '1');
  console.log('MIC', pactl('list short source-outputs'));
  // uscita
  t0 = Date.now();
  await page.locator('#volumeApp .dash-vol-disp', { hasText: 'WH-1000XM4' }).first().click();
  await expect(page.locator('#volumeApp .dash-vol-disp.dash-sis-attuale').first()).toContainText('WH-1000');
  console.log('cambio uscita', Date.now() - t0, pactl('info | grep Default'), pactl('list short sink-inputs'));
  await page.mouse.move(100, 100);
  await page.waitForTimeout(2500);
  console.log(await dump(page));
  // vlc sul computer
  const vlc = page.locator('#volumeApp .dash-vol-prog', { hasText: 'VLC' });
  await vlc.locator('.dash-vol-testa').click({ button: 'right' });
  await page.waitForTimeout(500);
  const menu = menuDi(page);
  await foto(page, '2-menu');
  console.log('MENU VLC', await app.evaluate(async ({ webContents }) => { const w = webContents.getAllWebContents().find((x) => x.getURL().startsWith('filo://menu')); return w ? w.executeJavaScript('document.body.innerText') : null; }));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  console.log('dopo esc aperta?', await page.locator('#volumeApp').isVisible());
  const com = (q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);
  const p = (r) => console.log(JSON.stringify(r));
  p(await com({ programma: 'vlc', uscita: 'audio interno' }));
  p(await com({ programma: 'vlc', verso: 'giu' }));
  p(await com({ programma: 'spotify', muto: true }));
  p(await com({ programma: 'spotify', verso: 'su' }));
  p(await com({ programma: 'lofi', uscita: 'casse' }));
  await page.waitForTimeout(500);
  console.log(pactl('list short sink-inputs'));
  p(await com({ programma: 'lofi', verso: 'giu' }));
  p(await com({ microfono: 'microfono delle cuffie' }));
  console.log(pactl('info | grep Default'));
  p(await com({ microfono: 'microfono del computer' }));
  p(await com({ uscita: 'casse' }));
  p(await com({ elenca: true }));
  await page.waitForTimeout(2500);
  if (!await page.locator('#volumeApp').isVisible()) await page.locator('#altro .dash-sis-voce[data-voce="volume"]').click();
  await page.waitForTimeout(2500);
  await foto(page, '3');
  console.log(await dump(page));
  await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); const t = w._filoTabs.tabs.find((x) => !x.url.startsWith('filo://newtab')); w._filoTabs.activate(t.id); });
  await page.waitForTimeout(1500);
  console.log('MIC con la home dietro:', pactl('list short source-outputs'));
});
