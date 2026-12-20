// #2649 giro 1, rilievo 3: una foto del telefono (12 MP, sopra i 4 MB) scelta come sfondo non va ridotta alla misura
// delle immagini della chat: la home la stende su tutta la finestra, e su uno schermo grande si vedrebbe sgranata.
import { test, expect } from '../../fixtures/electron.mjs';

const tokensSalvati = (app) => app.evaluate(async () => (await globalThis.SN_STORAGE.getSettings()).themeTokens || {});

test('r3 una foto da 4000 x 3000 scelta nelle Preferenze resta abbastanza grande per uno schermo grande', async ({ app, openTab }) => {
  test.setTimeout(120_000);
  const prefs = await openTab('filo://preferences/preferences.html');
  // Una foto finta con la grana di una vera: sfumatura più rumore, così il JPEG pesa come quello di un telefono.
  const b64 = await prefs.evaluate(async () => {
    const w = 4000, h = 3000;
    const cv = new OffscreenCanvas(w, h);
    const g = cv.getContext('2d');
    const cielo = g.createLinearGradient(0, 0, w, h);
    cielo.addColorStop(0, '#2b6cb0'); cielo.addColorStop(0.6, '#f6ad55'); cielo.addColorStop(1, '#2f855a');
    g.fillStyle = cielo; g.fillRect(0, 0, w, h);
    const d = g.getImageData(0, 0, w, h);
    let s = 12345;
    for (let i = 0; i < d.data.length; i += 4) {
      s = (s * 1103515245 + 12345) & 0x7fffffff;
      const n = (s % 41) - 20;
      d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n;
    }
    g.putImageData(d, 0, 0);
    const blob = await cv.convertToBlob({ type: 'image/jpeg', quality: 0.88 });
    const buf = new Uint8Array(await blob.arrayBuffer());
    let out = '';
    for (let i = 0; i < buf.length; i += 0x8000) out += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(out);
  });
  const foto = Buffer.from(b64, 'base64');
  // La prova vale solo con una foto sopra i 4 MB e sotto il tetto dichiarato dello sfondo (12 MB).
  expect(foto.length).toBeGreaterThan(4 * 1024 * 1024);
  expect(foto.length).toBeLessThan(12 * 1024 * 1024);
  await prefs.locator('#sfondoHomeFile').setInputFiles({ name: 'telefono.jpg', mimeType: 'image/jpeg', buffer: foto });
  await expect(prefs.locator('#sfondoHomeAnteprima')).toBeVisible({ timeout: 30_000 });
  const rif = (await tokensSalvati(app))['home.sfondo'];
  expect(rif).toMatch(/^filo:\/\/icone\//);
  const larga = await prefs.evaluate(async (u) => { const im = new Image(); im.src = u; await im.decode(); return im.naturalWidth; }, rif);
  // Uno schermo 4K è largo 3840 punti: sotto, la foto viene ingrandita e si sgrana.
  expect(larga).toBeGreaterThanOrEqual(3840);
});
