// #1830.1, giro 2 — una foto del telefono oltre i 4 MB sta nella chat rimpicciolita e col suo percorso: indicata in tutti e
// due i modi deve comparire una volta, come una foto piccola.

import { statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';
import { CONFIRM_HOST, confirmState, clickConfirm, aspettaConfermaPronta } from '../../helpers/confirm.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

async function doppia(app, w, h, qualita) {
  const b64 = await app.evaluate(({ nativeImage }, { w, h, qualita }) => {
    const buf = Buffer.alloc(w * h * 4);
    for (let i = 0; i < buf.length; i++) buf[i] = (i % 4 === 3) ? 255 : Math.floor(Math.random() * 256);
    return nativeImage.createFromBitmap(buf, { width: w, height: h }).toJPEG(qualita).toString('base64');
  }, { w, h, qualita });
  const foto = join(cartellaTemporanea('filo-foto-doppia-'), 'IMG_2041.jpg');
  writeFileSync(foto, Buffer.from(b64, 'base64'));
  const page = await home(app);
  await page.evaluate(() => {
    document.body.append(Object.assign(document.createElement('input'), { type: 'file', id: '__dalPc' }));
  });
  await page.locator('#__dalPc').setInputFiles(foto);
  await page.evaluate(() => {
    const i = document.getElementById('__dalPc');
    const dt = new DataTransfer();
    dt.items.add(i.files[0]);
    i.remove();
    document.getElementById('inputForm').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await expect(page.locator('#imgPreviews .dash-img-preview img')).toHaveCount(1, { timeout: 15_000 });
  await modelloFinto(app, [
    { text: '', toolCalls: [{ id: 'f1', name: 'INVIA_FEEDBACK', arguments: JSON.stringify({ titolo: 'Zoom rotto', testo: 'Non va.', allegati: ['1', foto] }) }] },
    { text: 'Va bene.' }]);
  await chiedi(page, 'segnala con questa foto');
  await expect(page.locator(CONFIRM_HOST)).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await confirmState(page))?.allegati?.length).toBeGreaterThan(0);
  const ids = (await confirmState(page)).allegati.map((v) => v.id);
  await page.screenshot({ path: 'tests/.shots/1830.1-foto-doppia.png' });
  await aspettaConfermaPronta(page);
  await clickConfirm(page, 'cancel');
  await ripristina(app);
  return { ids, foto, byte: statSync(foto).size };
}

test('la stessa foto piccola indicata due volte compare una volta', async ({ app }) => {
  test.setTimeout(90_000);
  expect((await doppia(app, 300, 200, 90)).ids).toEqual(['immagine:1']);
});

test('r4 la stessa foto oltre i 4 MB indicata due volte compare una volta', async ({ app }) => {
  test.setTimeout(120_000);
  const r = await doppia(app, 2600, 2000, 95);
  expect(r.byte).toBeGreaterThan(4 * 1024 * 1024);
  expect(r.ids).toHaveLength(1);
});
