// #3727 giro 1, r4 — la richiesta riuscita ha portato il testo al sito, e il riquadro si chiude: il commento non ricompare,
// qualunque sia il pulsante premuto o il gesto venuto dopo.
import { test, expect } from '../../fixtures/electron.mjs';
import { ricarica } from '../../helpers/editorDelSito.mjs';
import { apreEScrive, dopoRicarica, riquadro, T, valore } from './_riquadro.mjs';

test.describe.configure({ mode: 'parallel' });
const PARTITO = { campo: '', tenuti: 0 };

for (const campo of ['editor', 'textarea']) {
  test(`r4 ${campo}: mandato con «Invia e chiudi»`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Invia e chiudi</button>',
      `su('p', async () => { const t = leggi(); await dorme(200); await spedisci(t); pubblica(t); chiudi(); });`));
    await page.locator('#p').click();
    await expect(page.locator('#mandati li')).toHaveText(T);
    expect(await dopoRicarica(page, app)).toEqual(PARTITO);
  });
  test(`r4 ${campo}: mandato, e il riquadro chiuso con la ✕ mentre sta partendo`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button><button id="x">✕</button>',
      `su('x', chiudi); su('p', async () => { const t = leggi(); await dorme(1200); await spedisci(t); pubblica(t); });`));
    await page.locator('#p').click();
    await page.waitForTimeout(300);
    await page.locator('#x').click();
    await expect(page.locator('#mandati li')).toHaveText(T);
    expect(await dopoRicarica(page, app)).toEqual(PARTITO);
  });
  test(`r4 ${campo}: il sito risponde dopo più di quindici secondi`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>',
      `su('p', async () => { const t = leggi(); await dorme(17000); await spedisci(t); pubblica(t); chiudi(); });`));
    await page.locator('#p').click();
    await expect(page.locator('#mandati li')).toHaveText(T, { timeout: 25000 });
    expect(await dopoRicarica(page, app)).toEqual(PARTITO);
  });
}
test('r4 textarea: la bozza che il sito aveva rimesso, mandata senza ritoccarla dal pulsante con la sola icona', async ({ app, openTab, testServer }) => {
  const page = await apreEScrive({ app, openTab, testServer }, riquadro('textarea', '<button id="p">➤</button>',
    `metti(localStorage.getItem('b') || ''); box().addEventListener('input', () => localStorage.setItem('b', leggi()));
     su('p', async () => { const t = leggi(); localStorage.removeItem('b'); await dorme(200); await spedisci(t); pubblica(t); chiudi(); });`));
  await ricarica(page);
  await page.locator('#apri').click();
  await page.waitForTimeout(2500);
  expect(await valore(page)).toBe(T);
  await page.locator('#p').click();
  await expect(page.locator('#mandati li')).toHaveText(T);
  expect(await dopoRicarica(page, app)).toEqual(PARTITO);
});
