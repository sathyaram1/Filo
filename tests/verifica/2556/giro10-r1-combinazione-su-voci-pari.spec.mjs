// Verifica #2556, giro 10: in un file di dati «Copia» sta nel menu, ma la sua combinazione dice che lì non si può.
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test('r1 la combinazione di «Copia» su un valore di un file JSON lo copia', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-2556-'), 'dati.json');
  writeFileSync(file, '{\n  "nome": "Filo",\n  "porta": 8080\n}\n');
  await app.evaluate(async (_e, p) => {
    const rq = process.mainModule.require;
    const win = rq('electron').BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    await rq(rq('node:path').join(process.cwd(), 'src/main/services/fileCodice.js')).apriInSchede([p], win);
  }, file);
  const page = await aspettaFinestra(app, (w) => /codice\.html\?f=/.test(w.url()), 'la scheda del file non è nata');
  await page.waitForFunction(() => window.__filoCodice && window.__filoCodice.vista());
  await app.evaluate(async ({ clipboard }) => {
    clipboard.writeText('prima');
    await globalThis.__filoHandlers.applySettingsUpdate({ combinazioni: { copy: 'Alt+K' } }, { scelta: true });
  });
  await page.getByText('8080').first().hover();
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito);
    const wc = w._filoTabs.tabs.find((t) => t.id === w._filoTabs.activeId).view.webContents;
    wc.focus();
    for (const type of ['keyDown', 'keyUp']) wc.sendInputEvent({ type, keyCode: 'K', modifiers: ['alt'] });
  });
  await expect.poll(() => app.evaluate(({ clipboard }) => clipboard.readText())).toBe('8080');
});
