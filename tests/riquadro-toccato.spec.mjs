// #1438, #1560.1 — Un riquadro dello stesso sito che la pagina (o Filo stesso) tocca mentre carica eredita la finestra
// del suo documento vuoto iniziale e il preload non riparte: dentro, tasto destro e Alt+E erano muti. Qui ogni strada lo
// tocca prima che arrivi, e dopo il suo load il menu di Filo si apre lì dentro. Regole: patterns/riquadri-incorporati-iframe-filo-gira-anche-li.md.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { riquadriInRitardo } from './helpers/riquadriInRitardo.mjs';

const RIQUADRO = `<!doctype html><html><body style="margin:0;padding:16px;font:16px sans-serif">
  <p id="dentro">Testo dentro il riquadro toccato prima che arrivasse, lungo abbastanza da selezionarlo.</p>
</body></html>`;

// La pagina crea il riquadro e lo tocca subito, nel modo detto da `strada`.
const CORNICE = (strada) => `<!doctype html><html><body style="margin:0;padding:12px;font:16px sans-serif">
  <p id="fuori">Testo della pagina, fuori dal riquadro.</p>
  <script>
    const f = document.createElement('iframe');
    f.id = 'embed'; f.src = '/riquadro/1'; f.width = 600; f.height = 300;
    document.body.appendChild(f);
    const strada = ${JSON.stringify(strada)};
    if (strada === 'contentWindow') window.__tocco = typeof f.contentWindow.document;
    if (strada === 'contentDocument') window.__tocco = f.contentDocument.readyState;
    if (strada === 'postMessage') f.contentWindow.postMessage('ciao', '*');
    if (strada === 'perIndice') window.__tocco = typeof window.frames[0].document;
  </script>
</body></html>`;

async function apri(openTab, sito) {
  const page = await openTab(sito.url);
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
  expect(sito.serviti(), 'il riquadro doveva essere ancora in volo').toBe(0);
  sito.apri();
  await expect.poll(() => page.frames().find((f) => f.url().includes('/riquadro'))
    ?.evaluate(() => document.readyState).catch(() => '') ?? '', { timeout: 10_000 }).toBe('complete');
  return page;
}

for (const strada of ['contentWindow', 'contentDocument', 'postMessage', 'perIndice']) {
  test(`riquadro dello stesso sito toccato con ${strada} prima che arrivi: dentro il tasto destro apre il menu di Filo`, async ({ openTab }) => {
    const sito = await riquadriInRitardo(CORNICE(strada), RIQUADRO);
    try {
      const page = await apri(openTab, sito);
      const frame = page.frameLocator('#embed');
      await frame.locator('#dentro').click({ button: 'right' });
      const menu = menuDi(frame).locator('.sn-menu');
      await expect(menu).toBeVisible();
      await expect(menu.getByText('Invia feedback', { exact: true })).toBeAttached();
    } finally { await sito.chiudi(); }
  });
}
