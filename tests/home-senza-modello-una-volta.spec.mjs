// #1908.2 — senza un modello, la frase che dice perché si legge una volta sola nella schermata: nella risposta appena
// data, o nella riga fissa sopra la casella quando una risposta che la dice non c'è.
import { test, expect } from './fixtures/electron.mjs';

const FRASE = /preparando il tuo accesso/i;

async function senzaChiave(app) {
  await app.evaluate(async () => {
    await globalThis.SN_STORAGE.updateSettings({ apiKeys: { openrouter: '' }, openWeightsOnly: false });
  });
}
// Quante volte la frase si legge a schermo, contando solo ciò che è visibile.
const volte = (home) => home.locator('#homeMessage:visible, #bubbles .dash-bubble-filo:visible')
  .evaluateAll((l) => l.filter((e) => /preparando il tuo accesso/i.test(e.textContent)).length);

test('senza modello, «ciao» in chat fa leggere la frase una volta sola, col rimedio accanto', async ({ app, openTab }) => {
  test.setTimeout(90_000);
  await senzaChiave(app);
  const home = await openTab('filo://newtab/');
  const riga = home.locator('#homeMessage');
  await expect(riga).toContainText(FRASE, { timeout: 30_000 });
  await expect(riga).toBeVisible();

  await home.fill('#input', 'ciao');
  await home.press('#input', 'Enter');
  const bolla = home.locator('#bubbles .dash-bubble-filo').last();
  await expect(bolla).toContainText(FRASE, { timeout: 15_000 });
  await home.screenshot({ path: 'tests/.shots/senza-modello-dopo-ciao.png' });
  await expect.poll(() => volte(home)).toBe(1);
  await expect(riga).toBeHidden();
  await expect(bolla.getByRole('button', { name: /Riprova/ })).toBeVisible();

  // Mentre il secondo giro corre la riga non ricompare: si contano le volte che torna visibile.
  await home.evaluate(() => {
    const r = document.getElementById('homeMessage');
    window.__comparsa = 0;
    new MutationObserver(() => { if (!r.hidden) window.__comparsa += 1; }).observe(r, { attributes: true, attributeFilter: ['hidden'] });
  });
  await bolla.getByRole('button', { name: /Riprova/ }).click();
  await expect(home.locator('#bubbles .dash-bubble-filo').last()).toContainText(FRASE, { timeout: 15_000 });
  await home.fill('#input', 'ci sei?');
  await home.press('#input', 'Enter');
  await expect(home.locator('#bubbles .dash-bubble-user')).toHaveCount(2, { timeout: 15_000 });
  await expect(home.locator('#bubbles .dash-bubble-filo').last()).toContainText(FRASE, { timeout: 15_000 });
  await expect(riga).toBeHidden();
  expect(await home.evaluate(() => window.__comparsa)).toBe(0);

  // Un comando del terminale non è una risposta: la frase è ancora in quella prima, e la riga non torna.
  await expect.poll(() => home.evaluate(() => window.SN_DASH_TERMINALE?.isEnabled?.() === true), { timeout: 8_000 }).toBe(true);
  await home.fill('#input', '/echo prova');
  await home.press('#input', 'Enter');
  await expect(home.locator('#bubbles .dash-term').last()).toContainText('prova', { timeout: 15_000 });
  await home.screenshot({ path: 'tests/.shots/senza-modello-dopo-terminale.png' });
  await expect(riga).toBeHidden();
  expect(await home.evaluate(() => window.__comparsa)).toBe(0);

  // Tolta la risposta, la riga torna: senza, la home non direbbe più perché Filo tace.
  await home.evaluate(() => document.getElementById('bubbles').replaceChildren());
  await expect(riga).toBeVisible();
  await expect(riga).toContainText(FRASE);
});
