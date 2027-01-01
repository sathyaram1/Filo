// #4298, verifica giro 1: «metti Testo accanto a Segna» mette Testo al posto di Segna e manda Segna in fondo.
import { test, expect } from '../../fixtures/electron.mjs';
import { fotoInRisposta } from '../../helpers/chatImmagini.mjs';

const nella = (p, id) => p.locator(`.gp-app[data-id="${id}"]`);
const aperta = (p) => p.evaluate(() => document.documentElement.classList.contains('pd-aperto'));
const pronta = (p) => expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
async function barra(p) {
  if (!await aperta(p)) await p.locator('.pd-striscia').click();
  await expect(nella(p, 'copri')).toBeInViewport({ ratio: 1 });
}

test('r5 chiesto a parole di metterlo accanto, lo strumento nuovo finisce accanto all\'altro', async ({ app, openTab }) => {
  const { page, imgs } = await fotoInRisposta(app, openTab);
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', app: 'foto', operazione: 'aggiungi', elemento: 'Testo', accanto: 'Segna' }));
  await imgs.first().click();
  await pronta(page);
  await barra(page);
  const ids = await page.evaluate(() => [...document.querySelectorAll('.gp-app')].map((n) => n.dataset.id));
  expect(Math.abs(ids.indexOf('testo') - ids.indexOf('segna')), ids.join(' ')).toBe(1);
});
