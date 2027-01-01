// #4298, verifica giro 1: una spiegazione lunga nella riga del nome esce tagliata sopra e sotto.
import { test, expect } from '../../fixtures/electron.mjs';
import { fotoInRisposta } from '../../helpers/chatImmagini.mjs';

const nella = (p, id) => p.locator(`.gp-app[data-id="${id}"]`);
const aperta = (p) => p.evaluate(() => document.documentElement.classList.contains('pd-aperto'));
const pronta = (p) => expect.poll(() => p.evaluate(() => !!window.SN_FOTO_RITOCCO?.attiva()?.pronta()), { timeout: 15_000 }).toBe(true);
async function barra(p) {
  if (!await aperta(p)) await p.locator('.pd-striscia').click();
  await expect(nella(p, 'copri')).toBeInViewport({ ratio: 1 });
}

test('r4 il perché di uno strumento spento si legge intero, o si vede che è accorciato', async ({ app, openTab }) => {
  const { page, imgs } = await fotoInRisposta(app, openTab);
  await app.evaluate(() => globalThis.SN_EXECUTE_FILO_ACTION({ type: 'PANNELLO_APP', app: 'foto', operazione: 'aggiungi', elemento: 'Mostra nella cartella' }));
  await imgs.first().click();
  await pronta(page);
  await barra(page);
  await nella(page, 'cartella').hover();
  const nome = page.locator('.gp-nome');
  await expect(nome).toContainText('Mostra nella cartella');
  const r = await nome.evaluate((n) => {
    const t = document.createRange();
    t.selectNodeContents(n);
    const [a, b] = [t.getBoundingClientRect(), n.getBoundingClientRect()];
    return { puntini: getComputedStyle(n).textOverflow === 'ellipsis' || getComputedStyle(n).webkitLineClamp !== 'none', intera: a.top >= b.top - 1 && a.bottom <= b.bottom + 1 };
  });
  expect(r.puntini || r.intera).toBe(true);
});
