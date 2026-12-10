// Verifica #582, giro 8 — il selettore dei file e il filtro degli allegati
// devono dire la stessa cosa.
//
// Le regole del deposito ammettono una lista precisa di tipi, e l'app ha una
// lista condivisa (`SN_FEEDBACK_ATTACH`) che rifiuta subito quello che il
// deposito respingerebbe. Il riquadro di segnalazione NON offriva il `.tsv`, che
// invece Filo accetta. Il caso del compositore delle risposte è uscito con la
// pagina che lo ospitava, tolta (#1051).

import { test, expect } from './../../fixtures/electron.mjs';

async function newtabPage(app) {
  const deadline = Date.now() + 10_000;
  let win = null;
  while (Date.now() < deadline) {
    win = app.windows().find((w) => w.url().startsWith('filo://newtab'));
    if (win) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  expect(win, 'newtab non trovata').toBeTruthy();
  await win.waitForLoadState('domcontentloaded');
  await win.waitForFunction(
    () => document.documentElement.dataset.filoContentScripts === '1',
    null,
    { timeout: 8_000 },
  );
  return win;
}

// Un tipo è "offerto" dal selettore se compare come MIME esatto, come
// estensione, o dentro una famiglia con l'asterisco (`image/*`).
function offerto(accept, { mime, ext }) {
  const voci = String(accept || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const famiglia = String(mime || '').split('/')[0];
  return voci.includes(String(mime || '').toLowerCase())
    || voci.includes(`.${String(ext || '').toLowerCase()}`)
    || voci.includes(`${famiglia}/*`);
}

test('riquadro di segnalazione: il selettore offre ogni tipo che Filo poi accetta', async ({ app, shell }) => {
  await expect(shell.locator('.tab')).toHaveCount(1, { timeout: 8_000 });
  const page = await newtabPage(app);

  await page.evaluate(() => window.SN_FEEDBACK_UI.open());
  await expect(page.locator('.sn-fb-modal')).toBeVisible();

  // Premessa, misurata e non data per buona: una tabella .tsv Filo la ACCETTA.
  const accettato = await page.evaluate(() => {
    const A = window.SN_FEEDBACK_ATTACH;
    return A.classify({ name: 'misure.tsv', type: 'text/tab-separated-values' });
  });
  expect(accettato, 'una tabella .tsv dovrebbe essere un allegato ammesso').toBe('file');

  // Quindi deve comparire anche nel selettore: un tipo ammesso che il selettore
  // non mostra costringe a cambiare filtro a mano per allegare una cosa
  // permessa.
  const accept = await page.locator('.sn-fb-file').getAttribute('accept');
  expect(
    offerto(accept, { mime: 'text/tab-separated-values', ext: 'tsv' }),
    `il selettore non offre la tabella .tsv, che Filo accetta (accept="${accept}")`,
  ).toBe(true);
});
