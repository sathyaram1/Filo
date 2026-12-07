// Aiuti comuni alle prove del giro di #737.16: le schede, la scheda davanti e i due clic su «paga».
import { expect } from '../../fixtures/electron.mjs';

export const schede = (app) => app.evaluate(({ BrowserWindow }) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  return tm.tabs.map((t) => {
    try { return { titolo: t.view.webContents.getTitle(), attiva: t.id === tm.activeId }; } catch (_) { return { titolo: '', attiva: false }; }
  });
});
const davanti = (app, u) => app.evaluate(({ BrowserWindow }, url) => {
  const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
  tm.activate(tm.tabs.find((x) => x.view.webContents.getURL() === url).id);
}, u);
export const attiva = async (app) => (await schede(app)).find((s) => s.attiva)?.titolo;
export const bordo = { selettore: '#a', position: { x: 5, y: 5 } };
const premi = (page, dove) => (typeof dove === 'string' ? page.click(dove) : page.click(dove.selettore, { position: dove.position }));

// Primo clic apre il pagamento, si torna al negozio, secondo clic: davanti deve esserci `atteso`.
export async function dueClic(app, page, primo, secondo, atteso) {
  await premi(page, primo);
  await expect.poll(async () => (await schede(app)).find((s) => s.titolo === 'PAGAMENTO')?.attiva, { timeout: 8000 }).toBe(true);
  await davanti(app, page.url());
  await page.waitForTimeout(600);
  expect(await attiva(app)).toBe('NEGOZIO');
  await premi(page, secondo);
  if (atteso === 'PAGAMENTO') await expect.poll(() => attiva(app), { timeout: 6000 }).toBe('PAGAMENTO');
  else { await page.waitForTimeout(1500); expect(await attiva(app), 'il clic fuori da «paga» resta sul negozio').toBe('NEGOZIO'); }
}

export const etichetta = (stileRiquadro) => `<div id="a" style="padding:20px;background:#e8711c;${stileRiquadro}"><span id="s" style="background:#fff;padding:6px 12px">Paga ora</span></div>`;
