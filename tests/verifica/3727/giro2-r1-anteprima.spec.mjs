// #3727, giro 2 — «Anteprima» manda il testo al server per farselo formattare e non lo pubblica: chiuso il riquadro, o
// aperta un'altra pagina, il commento non pubblicato deve tornare.
import { test, expect } from '../../fixtures/electron.mjs';
import { apreEScrive, dopoRicarica, pronta, riquadro, TENUTO } from '../../helpers/riquadroCommenti.mjs';

test.describe.configure({ mode: 'parallel' });
const BOTTONI = '<button id="a">Anteprima</button><button id="p">Pubblica</button><a id="l" href="?altra=1">Il regolamento</a>';
const GESTI = `su('a', async () => { await spedisci(leggi()); stato('Anteprima pronta'); });`;

for (const campo of ['editor', 'textarea']) {
  const conAnteprima = async (f) => {
    const page = await apreEScrive(f, riquadro(campo, BOTTONI, GESTI));
    await page.locator('#a').click();
    await expect(page.locator('#stato')).toHaveText('Anteprima pronta');
    await page.waitForTimeout(1500);
    return page;
  };
  test(`r1 ${campo}: vista l'anteprima, un clic fuori chiude il riquadro: il commento torna`, async ({ app, openTab, testServer }) => {
    const page = await conAnteprima({ app, openTab, testServer });
    await page.locator('#fuori').click();
    expect(await dopoRicarica(page, app)).toEqual(TENUTO);
  });
  test(`r1 ${campo}: vista l'anteprima, un collegamento apre un'altra pagina: tornando il commento c'è`, async ({ app, openTab, testServer }) => {
    const page = await conAnteprima({ app, openTab, testServer });
    const partenza = page.url();
    await page.locator('#l').click();
    await expect.poll(() => page.url()).toContain('altra=1');
    await pronta(page);
    expect(await dopoRicarica(page, app, async () => { await page.goto(partenza); await pronta(page); })).toEqual(TENUTO);
  });
}
