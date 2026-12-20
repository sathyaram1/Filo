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
  const page = await testServer.openReady(openTab, '<h1>foto</h1><img id="f" width="400" height="300" alt="tramonto">');
  // Una foto vera (PNG), non un disegno: è quella che si mette come sfondo.
  await page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 400; c.height = 300;
    const g = c.getContext('2d');
    const cielo = g.createLinearGradient(0, 0, 0, 300);
    cielo.addColorStop(0, '#2b6cb0'); cielo.addColorStop(1, '#f6ad55');
    g.fillStyle = cielo; g.fillRect(0, 0, 400, 300);
    const im = document.getElementById('f');
    im.src = c.toDataURL('image/png');
    await im.decode();
  });
  await page.locator('#f').click({ button: 'right' });
  const m = menuDi(page);
  await expect(m.principale).toBeVisible({ timeout: 8000 });
  expect((await vociDi(m)).some((v) => /sfondo/i.test(v))).toBe(true);
});
