// #2406, giro 1, rilievo 2 — il volume scelto da Filo per una scheda regge una pausa su un lettore che sfuma.
import { test, expect } from '../../fixtures/electron.mjs';
import { computerFinto, togliComputer, wav, AUDIO } from './aiuti.mjs';

test.use({ argomentiInPiu: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
test.afterEach(async ({ app }) => { await togliComputer(app); });
const comanda = (app, q) => app.evaluate((_, r) => globalThis.SN_COMANDI_SISTEMA.comanda({ cosa: 'volume', ...r }), q);

test('r2 un lettore che sfuma alla pausa e alla ripresa resta al volume scelto, e la riga non dice 0%', async ({ app, openTab, testServer }) => {
  await computerFinto(app, { audio: { ...AUDIO, sessioni: [] } });
  const src = testServer.asset(wav(120), 'audio/wav');
  const page = await testServer.openReady(openTab, `<!doctype html><title>Lofi radio</title><body style="padding:30px">
    <button id="b" style="padding:20px">play/pausa</button><audio id="a" src="${src}" loop></audio><script>
    let t = null; a.volume = 0.8;
    function sfuma(da, fino, poi) {
      clearInterval(t); let n = 0;
      t = setInterval(() => { n += 1; a.volume = Math.max(0, Math.min(1, da + (fino - da) * n / 10)); if (n >= 10) { clearInterval(t); if (poi) poi(); } }, 30);
    }
    b.onclick = () => { if (a.paused) { a.volume = 0; a.play(); sfuma(0, 0.8); } else sfuma(a.volume, 0, () => a.pause()); };
  </script></body>`);
  await page.locator('#b').click();
  await expect.poll(async () => ((await comanda(app, { elenca: true })).audio.programmi[0] || {}).volume, { timeout: 10_000 }).toBe(80);
  expect((await comanda(app, { programma: 'lofi', livello: 30 })).ok).toBe(true);
  await page.waitForTimeout(1500);
  await page.locator('#b').click();
  await expect.poll(() => page.evaluate(() => a.paused)).toBe(true);
  await page.waitForTimeout(1200);
  await page.locator('#b').click();
  await page.waitForTimeout(2000);
  const riga = (await comanda(app, { elenca: true })).audio.programmi[0];
  const vero = Math.round((await page.evaluate(() => a.volume)) * 100);
  expect.soft(vero, 'la scheda torna al volume che l\'utente le aveva dato').toBe(30);
  expect(riga.volume, 'la riga dice il volume che si sente').toBe(vero);
});
