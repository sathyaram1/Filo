// Verifica #1905.3, giro 1: con due file quasi uguali «aprimelo» dice quali sono, come «leggimelo».
import { test, expect } from '../../fixtures/electron.mjs';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const execAction = (app, action, opts) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });

test('r3 due file col nome uguale a meno del trattino: aprire col trattino corto dice quali sono, non «il file non esiste»', async ({ app }) => {
  const dir = join(cartellaTemporanea('ver19053amb-'), 'Piani');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'Piano – uno.html'), '<!doctype html><title>Uno</title>');
  writeFileSync(join(dir, 'Piano — uno.html'), '<!doctype html><title>Due</title>');
  await home(app);
  const scritto = join(dir, 'Piano - uno.html');
  const apri = await execAction(app, { type: 'NAVIGA', url: scritto }, { parole: `aprimi ${scritto}` });
  expect(apri.executed).toBeFalsy();
  // Quello che il modello riceve: deve poter chiedere all'utente quale dei due, come fa la lettura dei documenti.
  const alModello = JSON.stringify(apri.output);
  expect(alModello).toContain('Piano – uno.html');
  expect(alModello).toContain('Piano — uno.html');
});
