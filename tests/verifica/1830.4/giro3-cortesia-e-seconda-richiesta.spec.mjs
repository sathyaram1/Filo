// Il riallineamento ha messo insieme la cortesia (#1830.4) e il conto delle parti del messaggio (#2371.2): nell'app vera
// una seconda richiesta a parole riceve risposta, e la sola cortesia non costa un giro in più.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, chiamateAlModello, ripristina } from '../../helpers/chatFinta.mjs';

const SECONDO = 'Ecco la risposta del secondo giro.';
const timer = (id, secondi, etichetta) => ({ id, name: 'TIMER', arguments: JSON.stringify({ secondi, etichetta }) });

let giro = 0;
async function giri(app, frase, toolCalls) {
  const page = await home(app);
  await page.reload();
  await expect(page.locator('#input')).toBeVisible();
  // La conversazione resta fra una frase e l'altra: ogni giro ha la sua parola, e si conta quella.
  giro += 1;
  const fatto = `Fatto, giro ${giro}.`;
  const secondo = `${SECONDO} Giro ${giro}.`;
  await modelloFinto(app, [{ text: fatto, toolCalls }, { text: secondo }]);
  await chiedi(page, frase);
  await expect(page.getByText(new RegExp(`${fatto}|${secondo}`)).last()).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.dash-activity').last()).toHaveAttribute('data-phase', 'done', { timeout: 15_000 });
  await expect(page.locator('#sendBtn')).toBeVisible({ timeout: 15_000 });
  const n = (await chiamateAlModello(app)).length;
  const visto = await page.locator('.dash-bubble-filo', { hasText: secondo }).count();
  await ripristina(app);
  return { n, visto };
}

test('una seconda richiesta accanto a un comando cortese riceve risposta', async ({ app }) => {
  test.setTimeout(120_000);
  for (const frase of ['se è possibile metti un timer di 10 minuti, quanti video ho visto?', 'metti un timer di 10 minuti e consigliami un film',
    'se puoi metti un timer di 10 minuti e consigliami un film', 'metti un timer di 10 minuti, se è possibile, e racconta una barzelletta']) {
    expect(await giri(app, frase, [timer('t1', 600, 'Tè')]), frase).toEqual({ n: 2, visto: 1 });
  }
});

test('la sola cortesia non richiama il modello', async ({ app }) => {
  test.setTimeout(120_000);
  for (const [frase, calls] of [['se è possibile metti un timer di 10 minuti', [timer('t1', 600, 'Tè')]], ['metti un timer di 10 minuti, se puoi', [timer('t1', 600, 'Tè')]],
    ['se è possibile metti un timer di 10 minuti e metti un timer di 5 minuti', [timer('t1', 600, 'Tè'), timer('t2', 300, 'Uova')]]]) {
    expect(await giri(app, frase, calls), frase).toEqual({ n: 1, visto: 0 });
  }
});
