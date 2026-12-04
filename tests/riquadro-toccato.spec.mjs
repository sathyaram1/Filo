// #1438, #1560.1 — Un riquadro dello stesso sito che la pagina (o Filo stesso) tocca mentre carica eredita la finestra
// del suo documento vuoto iniziale e il preload non riparte: dentro, tasto destro e Alt+E erano muti. Qui ogni strada lo
// tocca prima che arrivi, e dopo il suo load il menu di Filo si apre lì dentro. Regole: patterns/riquadri-incorporati-iframe-filo-gira-anche-li.md.

import { test, expect } from './fixtures/electron.mjs';
import { menuDi } from './helpers/menuContestuale.mjs';
import { nelMondoDiFilo } from './helpers/riquadri.mjs';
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
  if (process.env.SONDA) page.on('console', (m) => console.log('CONS', m.type(), m.text().slice(0, 600)));
  await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
  expect(sito.serviti(), 'il riquadro doveva essere ancora in volo').toBe(0);
  sito.apri();
  await expect.poll(() => page.frames().find((f) => f.url().includes('/riquadro'))
    ?.evaluate(() => document.readyState).catch(() => '') ?? '', { timeout: 10_000 }).toBe('complete');
  return page;
}

test('SONDA', async ({ app, openTab }) => {
  const sito = await riquadriInRitardo(CORNICE('contentWindow'), RIQUADRO);
  try {
    const page = await openTab(sito.url);
    page.on('console', (m) => console.log('CONS', m.type(), m.text().slice(0, 400)));
    await page.waitForFunction(() => document.documentElement.dataset.filoContentReady === '1', null, { timeout: 15_000 });
    sito.apri();
    await new Promise((r) => setTimeout(r, 3000));
    await page.frameLocator('#embed').locator('#dentro').click({ button: 'right' });
    await new Promise((r) => setTimeout(r, 2000));
    const s = await page.context().newCDPSession(page);
    const contesti = [];
    s.on('Runtime.executionContextCreated', ({ context }) => contesti.push(context));
    await s.send('Runtime.enable');
    for (const c of contesti) {
      const { result } = await s.send('Runtime.evaluate', { contextId: c.id, returnByValue: true,
        expression: 'JSON.stringify({h: location.href, menu: typeof globalThis.__snMenuDelSito, ui: typeof globalThis.SN_FILO_UI, arr: typeof globalThis.SN_RIQUADRI_IN_ARRIVO, ready: document.documentElement.dataset.filoContentReady, cs: typeof globalThis.__snSetContextMenuHandler, menuUI: typeof globalThis.SN_MENU, n: Object.keys(globalThis).filter(k=>/^(SN_|__sn)/.test(k)).length})' }).catch((e) => ({ result: { value: String(e) } }));
      console.log('CTX', JSON.stringify(c.auxData), c.name, c.origin, result.value);
    }
    const r = await nelMondoDiFilo(app, page, () => {
      const w = document.getElementById('embed').contentWindow;
      const out = { stessoF: w.Function === Function, doc: w.document === document.getElementById('embed').contentDocument };
      try { out.dentro = w.Function('return [location.href, typeof SN_CONST, typeof globalThis.SN_CONST, document.body.innerText.slice(0,20)]')(); } catch (e) { out.err = String(e); }
      try { w.__prova = 1; } catch (e) { out.err2 = String(e); }
      return out;
    });
    console.log('HOST', JSON.stringify(r));
    for (const c of contesti) {
      const { result } = await s.send('Runtime.evaluate', { contextId: c.id, returnByValue: true, expression: 'location.href + " " + typeof globalThis.__prova' }).catch((e) => ({ result: { value: String(e) } }));
      console.log('CTX2', c.name, result.value);
    }
  } finally { await sito.chiudi(); }
});

for (const strada of ['nessuna', 'contentWindow', 'contentDocument', 'postMessage', 'perIndice']) {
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
