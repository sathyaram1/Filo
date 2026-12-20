// #2649 giro 1, rilievo 1: lo sfondo della home si sceglie anche dal tasto destro, dove l'utente lo cerca: sul fondo
// della home e su un'immagine di un sito.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { menuDi } from '../../helpers/menuContestuale.mjs';

const vociDi = (m) => m.voci.evaluateAll((vs) => vs.map((v) => (v.getAttribute('aria-label') || v.title || v.textContent || '').trim()));

test('r1 il tasto destro sul fondo della home offre di cambiare lo sfondo', async ({ app }) => {
  const casa = await home(app);
  const { W, H } = await casa.evaluate(() => ({ W: innerWidth, H: innerHeight }));
  // Il fondo libero a destra, a metà altezza: lì la home ha solo la sua griglia vuota.
  await casa.mouse.click(W - 30, Math.round(H / 2), { button: 'right' });
  const m = menuDi(casa);
  await expect(m.principale).toBeVisible({ timeout: 8000 });
  expect((await vociDi(m)).some((v) => /sfondo/i.test(v))).toBe(true);
});

test('r1 il tasto destro su un\'immagine di un sito offre di metterla come sfondo della home', async ({ openTab, testServer }) => {
  const svg = '<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22300%22><rect width=%22400%22 height=%22300%22 fill=%22%23f60%22/></svg>';
  const page = await testServer.openReady(openTab, `<h1>foto</h1><img id="f" width="400" height="300" src="data:image/svg+xml;utf8,${svg}">`);
  await page.locator('#f').click({ button: 'right' });
  const m = menuDi(page);
  await expect(m.principale).toBeVisible({ timeout: 8000 });
  expect((await vociDi(m)).some((v) => /sfondo/i.test(v))).toBe(true);
});
