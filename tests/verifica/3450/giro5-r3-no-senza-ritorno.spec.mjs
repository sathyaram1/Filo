// «No» sta accanto a «Fallo»: un clic sbagliato si deve poter disfare, dalla voce o dal suo tasto destro.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';
import { impara, prepara, visita, aVuoto, rifletti } from './aiuto.mjs';

test('r3 una proposta a cui si è detto No si può riprendere', async ({ app }) => {
  test.setTimeout(90_000);
  await prepara(app, [[impara('bollette = enel energia')]], { settings: { autonomia: { livello: 'conservativo' } } });
  await visita(app, 'Enel Energia, la tua fornitura');
  await aVuoto(app, 'bollette');
  const casa = await home(app);
  await rifletti(app);
  const riga = casa.locator('.dash-riflessione');
  await riga.locator('.dash-pagine-testa').click();
  const voce = riga.locator('.dash-riflessione-voce');
  await voce.getByRole('button', { name: 'No' }).click();
  await expect(voce).toContainText('lasciato stare');
  const tasti = await voce.getByRole('button').allInnerTexts();
  await voce.click({ button: 'right' });
  await expect.poll(() => menuDi(casa).scritte()).toEqual(expect.arrayContaining(['Perché']));
  const voci = await menuDi(casa).scritte();
  expect([...tasti, ...voci].filter((x) => /fallo|rifai|annulla|riprendi|ripensa/i.test(x)), `tasti: ${tasti}; menu: ${voci}`).not.toEqual([]);
});
