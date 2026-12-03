// Esplorazione: foto di «Aperti per dopo» prima e dopo una rimozione, chiaro e scuro. Si cancella prima del verdetto.
import { test, expect } from '../../fixtures/electron.mjs';

const HOME = 'filo://home/home.html';
const voce = (id, ore) => ({ id, url: `https://sito-${id}.example/pagina`, title: `Pagina salvata ${id.toUpperCase()}`, favicon: '', thumbnail: '', savedAt: new Date(Date.parse('2026-11-20T10:00:00Z') - ore * 3600e3).toISOString(), category: 'Cucina' });

for (const tema of ['light', 'dark']) {
  test(`foto ${tema}`, async ({ openTab }) => {
    const home = await openTab(HOME);
    await home.evaluate(async (t) => {
      await chrome.storage.local.set({ savedPages: [
        { id: 'a', url: 'https://sito-a.example/p', title: 'Pagina salvata A', favicon: '', thumbnail: '', savedAt: '2026-11-20T09:00:00Z', category: 'Cucina' },
        { id: 'b', url: 'https://sito-b.example/p', title: 'Pagina salvata B', favicon: '', thumbnail: '', savedAt: '2026-11-20T08:00:00Z', category: 'Viaggi' },
        { id: 'c', url: 'https://sito-c.example/p', title: 'Pagina salvata C', favicon: '', thumbnail: '', savedAt: '2026-11-20T07:00:00Z' },
      ], savedPagesTolte: [] });
      await window.SN_STORAGE.updateSettings({ theme: t });
    }, tema);
    await home.reload();
    await expect(home.locator('#grid .sn-card').first()).toBeVisible();
    await home.mouse.move(2, 2);
    await home.screenshot({ path: `tests/.shots/v1282-lista-${tema}.png` });
    await home.locator('#grid .sn-card').first().locator('.sn-card-action').click();
    await home.waitForTimeout(600);
    await home.screenshot({ path: `tests/.shots/v1282-tolta-${tema}.png` });
    const tolte = home.locator('#openTolte');
    if (await tolte.count() && await tolte.isVisible()) {
      await tolte.click();
      await home.waitForTimeout(400);
      await home.screenshot({ path: `tests/.shots/v1282-vista-tolte-${tema}.png` });
    }
    void voce;
  });
}
