// Verifica #3492 giro 7, rilievo 17: passando su «Ripeti …» il pezzo si accende sull'onda anche se è già stato suonato,
// che è sempre il caso quando la proposta compare.
import { join } from 'node:path';
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { musica, scriviAudio } from '../../helpers/audioDiProva.mjs';
import { apri } from './lettore.mjs';

test('r17 l\'hover su «Ripeti …» fa vedere il pezzo sull\'onda', async ({ app }) => {
  const p = await apri(app, scriviAudio(join(cartellaTemporanea('filo-brano-'), 'Brano.wav'), musica(60)));
  const o = await p.locator('#onda').boundingBox();
  const proposta = p.locator('[data-proposta="ripeti"]');
  for (let i = 0; i < 5 && !(await proposta.count()); i++) { await p.mouse.click(o.x + o.width * 0.5, o.y + o.height / 2); await p.waitForTimeout(4000); }
  await expect(proposta).toBeVisible();
  await p.locator('#play').click();
  await p.mouse.move(o.x + 200, o.y + o.height + 120);
  await p.waitForTimeout(300);
  // I tre secondi centrali del pezzo, lontano dal cursore: quanti punti cambiano in modo che l'occhio lo veda.
  const foto = async () => p.evaluate(async (dati) => {
    const b = await createImageBitmap(await (await fetch(`data:image/png;base64,${dati}`)).blob());
    const c = new OffscreenCanvas(b.width, b.height).getContext('2d');
    c.drawImage(b, 0, 0);
    return [...c.getImageData(0, 0, b.width, b.height).data];
  }, (await p.screenshot({ clip: { x: o.x + o.width * 0.505, y: o.y + 60, width: o.width * 0.035, height: 40 } })).toString('base64'));
  const spento = await foto();
  await proposta.hover();
  await p.waitForTimeout(500);
  const acceso = await foto();
  const cambiati = spento.filter((v, i) => Math.abs(v - acceso[i]) > 25).length / spento.length;
  expect(cambiati, 'il pezzo non si distingue da ciò che è già suonato').toBeGreaterThan(0.1);
});
