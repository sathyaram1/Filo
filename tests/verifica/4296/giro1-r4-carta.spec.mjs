// #4296 giro 1: la carta «aspetta» non indica una scheda che l'utente ha già chiuso.
import { test, expect } from '../../fixtures/electron.mjs';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { unGiornoDopo } from '../../helpers/unGiornoDopo.mjs';

test.setTimeout(90_000);

test('r4: chiusa la scheda del motivo, la carta non lo dice più', async ({ app, openTab, testServer }) => {
  const cartella = cartellaTemporanea('filo-4296-carta-');
  const cache = join(cartella, 'cache', 'pending');
  mkdirSync(cache, { recursive: true });
  const file = join(cache, 'Filo-Setup.exe');
  writeFileSync(file, 'MZ');
  writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512: createHash('sha512').update('MZ').digest('base64'), isAdminRightsRequired: false }));
  await app.evaluate((_e, c) => { globalThis.__prova = globalThis.__filoUpdater.perProva({ piattaforma: 'win32', versione: '0.2.233', cartella: c }); }, cartella);
  const h = await home(app);
  const url = testServer.html('<title>Modulo</title>ciao');
  await openTab(url);
  const id = await app.evaluate(({ BrowserWindow }, x) => BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs.tabs.find((t) => t.url === x).id, url);
  await app.evaluate((_e, f) => { globalThis.__prova.finto.emit('update-downloaded', { version: '0.2.234', downloadedFile: f }); }, file);
  await app.evaluate(({ BrowserWindow }, i) => {
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.activate(t.tabs[0].id);
    const r = globalThis.__prova.registro;
    r.impedimento = { codice: 'testo', frase: 'c\'è un testo a metà in una scheda', scheda: { id: i, titolo: 'Modulo' } };
    r.fermoDa = 3e6;
    return r.giro();
  }, id);
  await unGiornoDopo(app);
  const carta = h.locator('#accade .dash-carta', { hasText: '0.2.234' });
  await expect(carta).toContainText('un testo a metà');
  await app.evaluate(({ BrowserWindow }, i) => {
    globalThis.__prova.registro.impedimento = null; globalThis.__prova.registro.fermoDa = 0;
    const t = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs; t.closeTab(i); t.activate(t.tabs[0].id);
    return globalThis.__prova.registro.giro();
  }, id);
  await expect(carta).not.toContainText('un testo a metà', { timeout: 8_000 });
});
