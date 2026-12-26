// #3727, giro 4 — il sito toglie il testo appena si preme e poi lo respinge: il commento si ritrova riaprendo il riquadro
// (o nel campo rimasto lì), senza dover ricaricare, e quello che si scrive intanto non lo cancella.
import { test, expect } from '../../fixtures/electron.mjs';
import { elenco, quanti } from '../../helpers/editorDelSito.mjs';
import { apreEScrive, riquadro, T, TENUTO, valore } from '../../helpers/riquadroCommenti.mjs';

test.describe.configure({ mode: 'parallel' });
const PUBBLICA = '<button id="p">Pubblica</button>';
const respinto = (prima) => `su('p', async () => { const t = leggi(); ${prima}; await dorme(1500); await spedisci(t, NO); stato('Non pubblicato, riprova'); });`;

for (const campo of ['editor', 'textarea']) {
  test(`r2 ${campo}: il riquadro si chiude, il sito respinge, lo si riapre senza ricaricare: il commento c'è`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, respinto('chiudi()')));
    await page.locator('#p').click();
    await expect(page.locator('#stato')).toHaveText('Non pubblicato, riprova');
    await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(1);
    await page.locator('#apri').click();
    await expect.poll(() => valore(page), { timeout: 9000 }).toBe(T);
  });

  test(`r2 ${campo}: il campo si svuota, il sito respinge: il commento torna nel campo vuoto`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, respinto("metti('')")));
    await page.locator('#p').click();
    await expect(page.locator('#stato')).toHaveText('Non pubblicato, riprova');
    await page.waitForTimeout(6000);
    expect({ campo: await valore(page), tenuti: await quanti(app) }).toEqual(TENUTO);
  });

  test(`r2 ${campo}: respinto, riaperto il riquadro vuoto e scritta una parola: il commento respinto non si perde`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, PUBBLICA, respinto('chiudi()')));
    await page.locator('#p').click();
    await expect(page.locator('#stato')).toHaveText('Non pubblicato, riprova');
    await expect.poll(() => quanti(app), { timeout: 5000 }).toBe(1);
    await page.locator('#apri').click();
    await page.waitForTimeout(6000);
    await page.locator('#box').click();
    await page.keyboard.press('End');
    await page.keyboard.type(' riprovo');
    await page.waitForTimeout(1500);
    expect((await elenco(app)).join('\n')).toContain(T);
  });
}
