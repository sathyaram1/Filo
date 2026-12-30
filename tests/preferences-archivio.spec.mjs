// #3523 — un archivio scritto da una versione di prima si rilegge intero: ogni scelta salvata compare nel suo campo delle
// Preferenze. I valori di tests/fixtures/archivio-preferenze.json sono tutti diversi dalla partenza: un campo che perde il
// suo collegamento mostra la partenza, e qui è rosso.
import { test as base, expect, chiudiApp, argomentiScala, aspettaFinestra, aspettaFinestraDelleSchede } from './fixtures/electron.mjs';
import { electron } from './helpers/electronAlTurno.mjs';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from './helpers/percorsi.mjs';

const QUI = dirname(fileURLToPath(import.meta.url));
const ARCHIVIO = JSON.parse(readFileSync(join(QUI, 'fixtures', 'archivio-preferenze.json'), 'utf8'));

const test = base.extend({
  app: async ({}, use) => {
    const userData = cartellaTemporanea('filo-test-');
    writeFileSync(join(userData, 'storage.json'), JSON.stringify(ARCHIVIO));
    const app = await electron.launch({
      args: [...argomentiScala, '.'],
      cwd: resolve(QUI, '..'),
      env: { ...process.env, FILO_USER_DATA: userData, FILO_TEST_ACCOLTO: '1', NODE_ENV: 'test' },
    });
    await aspettaFinestraDelleSchede(app);
    await use(app);
    await chiudiApp(app);
    try { rmSync(userData, { recursive: true, force: true }); } catch (_) {}
  },
  // Con la barra laterale personalizzata la prima finestra a nascere può essere la barra, non la shell.
  shell: async ({ app }, use) => {
    const win = await aspettaFinestra(app, (w) => w.url().startsWith('filo://shell/shell.html'), 'la shell non è nata');
    await win.waitForLoadState('domcontentloaded');
    await use(win);
  },
});

// Le voci fuori dal confronto dipendono dalla macchina: la shell che c'è, le voci installate.
const DELLA_MACCHINA = ['terminalShell', 'ttsVoice', 'ttsModelVoice', 'ttsModelVoiceCustom'];
// I campi che mostrano il valore in un'altra forma.
const IN_ALTRA_FORMA = { agentStylePreset: '__custom__', corsiaSoglia: '100', dictationAutoSend: 'no' };

test('le scelte salvate da una versione di prima si ritrovano tutte nelle Preferenze', async ({ openTab }) => {
  const page = await openTab('filo://preferences/preferences.html');
  const campi = await page.evaluate(() => window.SN_VOCI_IMPOSTAZIONI.campi('preferences'));
  const attesi = {};
  for (const [id, percorso] of Object.entries(campi)) {
    if (DELLA_MACCHINA.includes(id)) continue;
    const salvato = percorso.split('.').reduce((o, k) => (o == null ? undefined : o[k]), ARCHIVIO.settings);
    // Un campo nato dopo questo archivio non ha niente da ritrovare.
    if (salvato === undefined) continue;
    attesi[id] = IN_ALTRA_FORMA[id] ?? (typeof salvato === 'boolean' ? salvato : String(salvato));
  }
  expect(Object.keys(attesi).length).toBeGreaterThan(100);
  await expect.poll(() => page.evaluate((ids) => Object.fromEntries(ids.map((id) => {
    const el = document.getElementById(id);
    return [id, el.type === 'checkbox' ? el.checked : el.value];
  })), Object.keys(attesi)), { timeout: 10_000 }).toEqual(attesi);
  await expect(page.locator('#tok-accent')).toHaveValue('#336699');
});
