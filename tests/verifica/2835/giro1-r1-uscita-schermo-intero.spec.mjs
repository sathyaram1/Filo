// Verifica #2835 giro 1: l'azione che fa uscire dallo schermo intero ha la stessa forma nella barra laterale e nel
// tasto destro della pillola (#2555.6): stesso disegno e stesso nome.
import { test, expect } from '../../fixtures/electron.mjs';
import { aspettaGriglia } from '../../helpers/menuLinguetta.mjs';
import { barraPage } from '../../helpers/barra.mjs';

const PAGINA = `<html><body style="margin:0;background:#16324f;color:#fff;font:16px sans-serif">
<button id="vai" style="position:fixed;left:40px;top:40px;width:240px;height:90px">Guarda a schermo intero</button>
<script>document.getElementById('vai').addEventListener('click', () => document.documentElement.requestFullscreen().catch(() => {}));</script>
</body></html>`;

function vista(app) {
  return app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const v = tm.schermoPieno.vista;
    const b = v && !v.webContents.isDestroyed() ? v.getBounds() : null;
    return { pieno: !!tm.pageFullscreen, b: b && b.width > 0 ? b : null };
  });
}

test('r1 a schermo intero l\'uscita ha lo stesso disegno e lo stesso nome nella barra e nel tasto destro della pillola', async ({ app, openTab, testServer }) => {
  await testServer.openReady(openTab, PAGINA);
  await app.evaluate((_e) => globalThis.SN_STORAGE.updateSettings({ avvisoSchermoPieno: { durataMs: 10000 } }));
  await app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    const wc = tm.tabs.find((t) => t.id === tm.activeId).view.webContents;
    try { wc.focus(); } catch (_) {}
    wc.sendInputEvent({ type: 'mouseMove', x: 120, y: 80 });
    wc.sendInputEvent({ type: 'mouseDown', x: 120, y: 80, button: 'left', clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseUp', x: 120, y: 80, button: 'left', clickCount: 1 });
  });
  await expect.poll(async () => { const s = await vista(app); return s.pieno && !!s.b; }, { timeout: 8000 }).toBe(true);

  const barra = await barraPage(app);
  const ico = barra.locator('#nav .ico[data-id="fullscreen"]');
  await expect(ico).toHaveAttribute('aria-label', /Esci/, { timeout: 8000 });
  const nellaBarra = { nome: await ico.getAttribute('aria-label'), disegno: await ico.locator('svg').innerHTML() };

  const { b } = await vista(app);
  await app.evaluate(({ BrowserWindow }, c) => {
    const v = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.schermoPieno.vista.webContents;
    v.sendInputEvent({ type: 'mouseMove', x: c.x, y: c.y });
    v.sendInputEvent({ type: 'mouseDown', x: c.x, y: c.y, button: 'right', clickCount: 1 });
    v.sendInputEvent({ type: 'mouseUp', x: c.x, y: c.y, button: 'right', clickCount: 1 });
  }, { x: Math.round(b.width / 2), y: Math.round(b.height / 2) - 6 });
  const celle = await aspettaGriglia(app, ['Quanto resta questo avviso…']);
  const esci = celle.find((c) => /^Esci/.test(c.nome));
  expect(esci, 'l\'uscita nel tasto destro della pillola').toBeTruthy();

  const norm = (s) => String(s).replace(/\s(width|height)="[^"]*"/g, '');
  expect(norm(esci.icona), 'stesso disegno').toBe(norm(nellaBarra.disegno));
  expect(esci.nome, 'stesso nome').toBe(nellaBarra.nome);
});
