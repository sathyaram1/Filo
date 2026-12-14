// Verifica #3069.1 giro 1, rilievo 1: «solo al passaggio», la riga ancora aperta non deve mostrare il testo a riposo
// (il titolo della scheda) mentre si richiude o fra due icone: su main si richiudeva con l'ultimo nome.
import { test, expect } from '../../fixtures/electron.mjs';
import { tastoDestro } from '../../helpers/menuLinguetta.mjs';
import { menuAperto } from '../../helpers/barra.mjs';

const PAGINA = '<!doctype html><title>Ricette di casa</title><body><p>x</p></body>';

const puntatore = (app, ev) => app.evaluate(({ BrowserWindow }, ev) => {
  const m = BrowserWindow.getAllWindows().find((w) => !w.isDestroyed() && w.isVisible() && w.webContents.getURL().startsWith('data:text/html'));
  m.webContents.sendInputEvent(ev);
}, ev);

test('r1 «solo al passaggio»: uscito il puntatore, la riga si richiude senza passare dal titolo della scheda', async ({ app, shell, testServer, openTab }) => {
  await testServer.openReady(openTab, PAGINA);
  await app.evaluate(() => globalThis.__filoHandlers.applySettingsUpdate({ menuIcone: { nome: 'passaggio' } }));
  const id = await shell.evaluate(() => [...document.querySelectorAll('.tab')].find((t) => /Ricette/.test(t.textContent))?.getAttribute('data-id'));
  await tastoDestro(shell, `.tab[data-id="${id}"]`);
  const m = await menuAperto(app);
  expect(m, 'il menu della linguetta non si è aperto').toBeTruthy();
  await m.waitForFunction(() => document.querySelectorAll('.cella').length > 1);
  const s = await m.evaluate(() => {
    const r = document.querySelector('.cella').getBoundingClientRect();
    const menu = document.querySelector('.menu').getBoundingClientRect();
    // Ogni volta che la riga cambia, si annota cosa dice e se si vede.
    window.__visto = [];
    const annota = () => {
      const n = document.querySelector('.nome');
      if (n) window.__visto.push({ testo: n.textContent, vista: n.getBoundingClientRect().height > 0 });
    };
    new MutationObserver(annota).observe(document.querySelector('.menu'), { subtree: true, childList: true, characterData: true, attributes: true });
    return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2),
      bx: Math.max(1, Math.round(menu.left) - 3), by: Math.max(1, Math.round(menu.top) - 3) };
  });
  await puntatore(app, { type: 'mouseMove', x: s.x, y: s.y });
  await expect.poll(() => m.evaluate(() => document.querySelector('.nome').getBoundingClientRect().height)).toBeGreaterThan(0);
  await puntatore(app, { type: 'mouseMove', x: s.bx, y: s.by });
  await expect.poll(() => m.evaluate(() => document.querySelector('.nome').getBoundingClientRect().height), { timeout: 3000 }).toBe(0);
  const visto = await m.evaluate(() => window.__visto);
  expect(visto.some((v) => v.vista && v.testo !== 'Ricette di casa'), `la riga non si è mai vista con un nome: ${JSON.stringify(visto)}`).toBe(true);
  expect(visto.filter((v) => v.vista && v.testo === 'Ricette di casa'), 'la riga aperta ha detto il titolo della scheda prima di chiudersi').toEqual([]);
});
