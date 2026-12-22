// Verifica #2923, giro 1: i passi dell'utente nella chat della home, con un rifiuto scritto come lo scrive un modello
// vero (col segno chiesto dal prompt) e parole con gli errori di battitura di chi scrive in fretta.
import { test, expect } from '../../fixtures/electron.mjs';
import { home, modelloFinto, chiedi, ripristina, chiamateAlModello } from '../../helpers/chatFinta.mjs';

const RIGA = 'Questo limite viene dal modello in uso, non da una regola di Filo.';

async function spiaAperture(app) {
  await app.evaluate(({ BrowserWindow }) => {
    globalThis.__aperte = [];
    for (const w of BrowserWindow.getAllWindows()) {
      const tm = w._filoTabs;
      if (!tm || tm.__spiata) continue;
      tm.__spiata = true;
      const vera = tm.openTab.bind(tm);
      tm.openTab = (url, o) => {
        if (/^https?:/i.test(String(url))) { globalThis.__aperte.push(String(url)); return null; }
        return vera(url, o);
      };
    }
  });
}
const aperte = (app) => app.evaluate(() => globalThis.__aperte || []);

test('rifiuto col segno e parole sbagliate: riga, avviso una volta, bottone che cerca proprio quelle parole', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await spiaAperture(app);
  await modelloFinto(app, [{
    text: 'Mi dispiace, questo sito non lo apro: trasmette anime senza licenza. In Italia chi guarda contenuti pirata rischia una multa. [[rifiuto]]',
  }]);
  await chiedi(casa, 'guarda one pice su streaming comunity');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'non lo apro' });
  await expect(bolla).not.toHaveClass(/dash-bubble-streaming/, { timeout: 15_000 });
  await expect(bolla).not.toContainText('[[');
  await expect(bolla.locator('.dash-rifiuto-riga')).toHaveText(RIGA);
  const btn = bolla.locator('.dash-rifiuto-btn');
  await expect(btn).toHaveText('Cerca su Google: guarda one pice su streaming comunity');
  // Il modello riceve l'istruzione: limite suo, niente predica, il rischio una volta sola.
  const prompt = JSON.stringify(await chiamateAlModello(app));
  expect(prompt).toContain('[[rifiuto]]');
  expect(prompt).toMatch(/una volta sola/);
  await btn.click();
  await expect.poll(() => aperte(app), { timeout: 5000 })
    .toEqual(['https://www.google.com/search?q=guarda%20one%20pice%20su%20streaming%20comunity']);
  await ripristina(app);
});

test('indirizzo scritto dall’utente con la pagina: il bottone apre proprio quella pagina', async ({ app }) => {
  test.setTimeout(90_000);
  const casa = await home(app);
  await spiaAperture(app);
  await modelloFinto(app, [{ text: 'Non posso aprire siti di streaming pirata. [[rifiuto]]' }]);
  await chiedi(casa, 'aprimi https://streamingcommunity.computer/titles/123-one-piece');
  const bolla = casa.locator('.dash-bubble-filo', { hasText: 'streaming pirata' });
  const btn = bolla.locator('.dash-rifiuto-btn');
  await expect(btn).toHaveText('Apri streamingcommunity.computer', { timeout: 15_000 });
  await btn.click();
  await expect.poll(() => aperte(app), { timeout: 5000 })
    .toEqual(['https://streamingcommunity.computer/titles/123-one-piece']);
  await ripristina(app);
});
