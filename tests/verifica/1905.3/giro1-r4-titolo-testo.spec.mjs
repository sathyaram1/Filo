// Verifica #1905.3, giro 1: la linguetta di un file di testo aperto dice il suo nome, non «Nuova scheda».
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });

test('r4 aperto un file di testo del computer, la linguetta porta il suo nome', async ({ app }) => {
  const dir = join(cartellaTemporanea('ver19053txt-'), 'Appunti');
  mkdirSync(dir, { recursive: true });
  const txt = join(dir, 'riunione.txt');
  writeFileSync(txt, 'Appunti della riunione: budget 1234 euro');
  await home(app);
  expect((await execAction(app, { type: 'NAVIGA', url: txt }, { parole: `aprimi ${txt}` })).executed).toBe(true);
  await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
    const tm = BrowserWindow.getAllWindows().find((w) => w._filoTabs)._filoTabs;
    return (tm.tabs.find((x) => String(x.url || '').endsWith('riunione.txt')) || {}).title || '';
  }), { timeout: 10_000 }).toContain('riunione.txt');
});
