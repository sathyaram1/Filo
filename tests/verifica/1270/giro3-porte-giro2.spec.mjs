// Giro 3 di #1270: con le animazioni tolte il tasto d'invio che aspetta le immagini e il riquadro d'un'immagine in
// preparazione girano ancora, piano, nella home vera; una transizione decorativa della stessa pagina resta ferma.
import { test, expect } from '../../fixtures/electron.mjs';
import { newtabPage } from '../../helpers/copione.mjs';

const estetica = (app, v) => app.evaluate((_e, x) => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'IMPOSTA_ESTETICA', token: 'motion', valore: x }), v);

test('animazioni tolte: nella home il tasto che aspetta le immagini e il segnaposto d\'immagine girano, piano', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);
  expect((await estetica(app, '0')).executed).toBe(true);
  try {
    await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--sn-motion').trim())).toBe('0');
    await page.evaluate(() => {
      const box = document.createElement('div');
      box.id = 'prova-g3';
      box.innerHTML = '<button class="dash-send" data-modo="aspetta" style="display:inline-flex;width:30px;height:30px"></button>'
        + '<div class="dash-img-attesa"><span class="dash-sis-rotella"></span></div>';
      document.body.appendChild(box);
    });
    const letto = await page.evaluate(async () => {
      const tasto = document.querySelector('#prova-g3 .dash-send');
      const rot = document.querySelector('#prova-g3 .dash-sis-rotella');
      const t0 = [getComputedStyle(tasto, '::before').transform, getComputedStyle(rot).transform];
      await new Promise((r) => setTimeout(r, 500));
      const t1 = [getComputedStyle(tasto, '::before').transform, getComputedStyle(rot).transform];
      return {
        durTasto: getComputedStyle(tasto, '::before').animationDuration,
        durRot: getComputedStyle(rot).animationDuration,
        giraTasto: t0[0] !== t1[0],
        giraRot: t0[1] !== t1[1],
        decorativa: getComputedStyle(document.querySelector('#input') || document.body).transitionDuration,
      };
    });
    expect(letto.durTasto, 'il tasto d\'invio che aspetta: 0,8 s di serie, 2,5 volte più lento').toBe('2s');
    expect(letto.giraTasto, 'il tasto d\'invio che aspetta è fermo').toBe(true);
    expect(letto.giraRot, 'il segnaposto dell\'immagine è fermo').toBe(true);
    expect(letto.decorativa.split(',').every((d) => d.trim() === '0s'), `transizione decorativa: ${letto.decorativa}`).toBe(true);
  } finally {
    await estetica(app, 'predefinito');
  }
});
