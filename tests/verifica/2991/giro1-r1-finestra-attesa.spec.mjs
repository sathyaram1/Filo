// Verifica #2991 giro 1, rilievo 1: la prova «Aiuto su un sito» legge la finestra delle schede senza aspettarla.
// La fixture `app` non aspetta la prima finestra (la aspetta `shell`): appena avviato Filo, il primo tentativo cade
// con «Cannot read properties of undefined (reading '_filoTabs')», come in finish:check.
import { test, expect } from '../../fixtures/electron.mjs';

test('r1 appena avviato Filo, la finestra delle schede che la prova cerca può ancora mancare', async ({ app }) => {
  // Lo stesso istante della prova, che chiede solo `app`: la sua prima riga utile cerca la finestra delle schede.
  const finestra = await app.evaluate(({ BrowserWindow }) => Boolean(BrowserWindow.getAllWindows().find((w) => w._filoTabs)));
  // Se la finestra c'è sempre già a questo punto, la prova non può cadere: questa asserzione deve reggere.
  expect(finestra, 'la fixture `app` consegna Filo prima della sua finestra: chi la legge deve aspettarla (fixture `shell`)').toBe(true);
});

test('r1 la prova «Aiuto su un sito» aspetta la finestra prima di leggerne le schede', async () => {
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const src = readFileSync(fileURLToPath(new URL('../../feedback-owner-firma-ovunque.spec.mjs', import.meta.url)), 'utf8');
  const inizio = src.indexOf("test('Aiuto su un sito");
  expect(inizio, 'la prova «Aiuto su un sito» non si trova').toBeGreaterThan(-1);
  const firma = src.slice(inizio, src.indexOf('=>', inizio));
  const corpo = src.slice(inizio, src.indexOf('\n});', inizio));
  const leggeLaFinestra = /getAllWindows\(\)\.find\([^)]*_filoTabs\)\._filoTabs/.test(corpo);
  expect(!leggeLaFinestra || /\bshell\b/.test(firma) || /primaFinestra|firstWindow|expect\.poll/.test(corpo),
    'legge la finestra delle schede senza aspettarla: con la sola fixture `app` può non esserci ancora').toBe(true);
});
