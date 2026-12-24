// #3727 giro 1, r1 — «Pubblica» premuto ma niente è arrivato al sito: Filo conserva il testo, in un editor e in una casella.
import { test, expect } from '../../fixtures/electron.mjs';
import { apreEScrive, dopoRicarica, quanti, riquadro, T, valore } from './_riquadro.mjs';

test.describe.configure({ mode: 'parallel' });
const TENUTO = { campo: T, tenuti: 1 };

const tornaDallAccesso = async (page, app) => {
  const partenza = page.url();
  await page.locator('#p').click();
  await expect.poll(() => page.url(), { timeout: 5000 }).toContain('accedi=1');
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.waitForTimeout(1500);
  const tenuti = await quanti(app);
  await page.goto(partenza);
  await page.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await page.locator('#apri').click();
  await page.waitForTimeout(4500);
  return { campo: await valore(page), tenuti };
};

for (const campo of ['editor', 'textarea']) {
  test(`r1 ${campo}: «Pubblica» senza essere connessi porta alla pagina d'accesso, e tornando il commento c'è`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>',
      `su('p', () => setTimeout(() => { location.href = location.pathname + '?accedi=1'; }, 300));`));
    expect(await tornaDallAccesso(page, app)).toEqual(TENUTO);
  });
  test(`r1 ${campo}: il server rifiuta il commento e il sito porta alla pagina d'accesso, e tornando il commento c'è`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>',
      `su('p', async () => { const r = await spedisci(leggi(), '/non-connesso'); if (!r.ok) location.href = location.pathname + '?accedi=1'; });`));
    expect(await tornaDallAccesso(page, app)).toEqual(TENUTO);
  });
  test(`r1 ${campo}: la pagina ferma «Pubblica» con un avviso, poi un clic fuori chiude il riquadro: il commento resta`, async ({ app, openTab, testServer }) => {
    const page = await apreEScrive({ app, openTab, testServer }, riquadro(campo, '<button id="p">Pubblica</button>', `su('p', () => stato('Prima accetta il regolamento'));`));
    await page.locator('#p').click();
    await expect(page.locator('#stato')).toHaveText('Prima accetta il regolamento');
    await page.waitForTimeout(2000);
    await page.locator('#fuori').click();
    expect(await dopoRicarica(page, app)).toEqual(TENUTO);
  });
}
