// #3131.1 — dalla barra laterale, coi clic dell'utente: nel menu Impostazioni Altro ha i cursori, Preferenze
// l'ingranaggio, nessuna icona doppia, e le due voci portano ancora alle loro pagine. In chiaro e in scuro.

import { test, expect } from '../../fixtures/electron.mjs';
import { barraPage, comandaBarra, pannelloFermo, menuAperto } from '../../helpers/barra.mjs';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), '../../.shots');
mkdirSync(SHOTS, { recursive: true });

async function apriDallaBarra(app) {
  const barra = await barraPage(app);
  await comandaBarra(app, 'clic');
  await pannelloFermo(barra);
  await barra.locator('[data-comando="settings"], [data-id="settings"]').first().click();
  const menu = await menuAperto(app);
  expect(menu, 'il menu Impostazioni si apre dalla barra').toBeTruthy();
  await expect(menu.locator('.menu')).toContainText('Preferenze');
  return menu;
}

for (const tema of ['light', 'dark']) {
  test(`menu Impostazioni dalla barra, tema ${tema}`, async ({ app }) => {
    await app.evaluate(({ nativeTheme }, t) => { nativeTheme.themeSource = t; }, tema);
    for (const [voce, pagina] of [['Altro', 'filo://options/altro.html'], ['Preferenze', 'filo://preferences/preferences.html']]) {
      const menu = await apriDallaBarra(app);
      const icone = await menu.evaluate(() => [...document.querySelectorAll('.item')].map((b) => {
        const s = b.querySelector('svg');
        const r = s && s.getBoundingClientRect();
        return { nome: b.textContent.trim(), d: s ? s.innerHTML : '', w: r ? r.width : 0, cerchi: s ? s.querySelectorAll('circle').length : 0 };
      }));
      expect(icone.length).toBe(6);
      expect(icone.every((i) => i.d && i.w > 8), 'ogni voce mostra la sua icona').toBe(true);
      expect(new Set(icone.map((i) => i.d)).size, 'nessuna icona si ripete').toBe(6);
      expect(icone.find((i) => i.nome.startsWith('Altro')).cerchi, 'Altro: due cursori').toBe(2);
      expect(icone.find((i) => i.nome.startsWith('Preferenze')).cerchi, 'Preferenze: il mozzo dell\'ingranaggio').toBe(1);
      if (voce === 'Altro') await menu.screenshot({ path: resolve(SHOTS, `verifica-3131.1-${tema}.png`) });
      await menu.locator('.item', { hasText: voce }).first().click();
      await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
        const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs && !w._filoIncognito)._filoTabs;
        return tm.tabs.map((t) => t.url).join(' ');
      }), { timeout: 10_000, message: `${voce} apre la sua pagina` }).toContain(pagina);
    }
  });
}
