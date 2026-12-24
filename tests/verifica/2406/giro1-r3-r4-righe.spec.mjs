// #2406, giro 1, rilievi 3 e 4 — le righe dell'app Volume: dicono dove suona anche un nome lungo, e non si muovono sotto
// le mani di chi le usa.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { computerFinto, togliComputer, riga, apri, nomi, AUDIO } from './aiuti.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream'] });
test.afterEach(async ({ app }) => { await togliComputer(app); });

test('r3 una riga dal nome lungo portata su un\'altra uscita dice dove suona', async ({ app }) => {
  const lunga = { pid: 90, id: 'lofi', nome: 'lofi hip hop radio, beats to relax/study to - YouTube', volume: 60, muto: false, attivo: true, uscita: 'cuffie', flussi: [9] };
  await computerFinto(app, { audio: { ...AUDIO, sessioni: [...AUDIO.sessioni, lunga] } });
  const page = await home(app);
  await apri(page);
  const dove = riga(page, 'lofi').locator('.dash-sis-disp-vero');
  await expect(dove).toHaveText('WH-1000XM4');
  await page.screenshot({ path: 'tests/.shots/v2406-r3.png' });
  expect(await dove.evaluate((n) => n.getBoundingClientRect().width)).toBeGreaterThan(30);
});

const attivo = (page) => page.evaluate(() => (document.activeElement.closest('.dash-vol-riga') || { dataset: {} }).dataset.id || document.activeElement.tagName);

test('r4 col cursore di una riga in mano alla tastiera, un riordino non porta via il fuoco', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await page.mouse.move(400, 300);
  await riga(page, 'vlc').locator('input').focus();
  await app.evaluate(() => { for (const s of globalThis.__audio.sessioni) s.attivo = s.id === 'vlc'; });
  await expect(riga(page, 'spotify')).toHaveClass(/dash-vol-pausa/, { timeout: 8_000 });
  await page.waitForTimeout(300);
  expect(await attivo(page)).toBe('vlc');
});

test('r4 il muto premuto da tastiera tiene il fuoco sul suo tasto', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  const m = riga(page, 'zoom').locator('.dash-vol-muto');
  await m.focus();
  await page.keyboard.press('Space');
  await expect(m).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500);
  expect(await attivo(page)).toBe('zoom');
});

test('r4 un programma che se ne va non fa cadere il clic sul programma sotto', async ({ app }) => {
  await computerFinto(app);
  const page = await home(app);
  await apri(page);
  await expect(riga(page, 'spotify')).toBeVisible();
  const b = await riga(page, 'zoom').locator('.dash-vol-muto').boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await app.evaluate(() => { globalThis.__audio.sessioni = globalThis.__audio.sessioni.filter((s) => s.id !== 'spotify'); });
  await page.waitForTimeout(3500);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(500);
  const zitti = await app.evaluate(() => globalThis.__audio.sessioni.filter((s) => s.muto).map((s) => s.id));
  console.log('ESP', await nomi(page), zitti);
  expect(zitti).toEqual(['zoom']);
});
