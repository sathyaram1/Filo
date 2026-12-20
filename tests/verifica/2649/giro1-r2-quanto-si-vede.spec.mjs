// #2649 giro 1, rilievo 2: chi sceglie lo sfondo nelle Preferenze ne regola anche quanto si vede da lì (cursore nella
// sezione o voce del suo tasto destro), senza passare dalla lista dei token o dalla chat.
import { test, expect } from '../../fixtures/electron.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

test('r2 nelle Preferenze, scelta l\'immagine, si regola quanto si vede', async ({ openTab }) => {
  test.setTimeout(60_000);
  const prefs = await openTab('filo://preferences/preferences.html');
  const b64 = await prefs.evaluate(async () => {
    const cv = new OffscreenCanvas(800, 500);
    const g = cv.getContext('2d');
    g.fillStyle = '#2b6cb0'; g.fillRect(0, 0, 800, 500);
    const blob = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  const sezione = prefs.locator('#sec-sfondo-home');
  await sezione.locator('#sfondoHomeFile').setInputFiles({ name: 'cielo.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(b64, 'base64') });
  await expect(sezione.locator('#sfondoHomeAnteprima')).toBeVisible({ timeout: 10_000 });
  if (await sezione.locator('input[type="range"]').count()) return;
  await prefs.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 10_000 });
  await sezione.locator('#sfondoHomeAnteprima').click({ button: 'right' });
  const m = menuDi(prefs);
  await expect(m.principale).toBeVisible({ timeout: 8000 });
  const voci = await m.voci.evaluateAll((vs) => vs.map((v) => (v.getAttribute('aria-label') || v.title || v.textContent || '').trim()));
  expect(voci.some((v) => /si vede|opacit|traspar|velo/i.test(v))).toBe(true);
});
