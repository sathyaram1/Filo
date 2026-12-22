// Verifica #1908 giro 1, porta chiusa: cancellare per sempre un file col nome che comincia col punto (.env, .git) fa scrivere il
// suo nome, sottolineato nel titolo, non «elimina questo», che non c'è nel titolo e non dice cosa si cancella.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

test.skip(process.platform === 'win32', 'comandi della shell di Linux e Mac');

test('cancellare per sempre .env con un comando fa scrivere il nome del file', async ({ app }) => {
  const dir = cartellaInCasa('filo-ver1908-punto-');
  const file = join(dir, '.env');
  writeFileSync(file, 'CHIAVE=1\n');
  const r = await app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando: `rm "${file}"` });
  expect(r.needsConfirm, JSON.stringify(r)).toBe(3);
  const dati = r.riquadro.titolo.filter((x) => typeof x !== 'string').map((x) => x.dato);
  expect(r.riquadro.parole).not.toBe('elimina questo');
  expect(r.riquadro.parole.toLowerCase()).toContain('env');
  expect(dati.join(' ').toLowerCase(), 'la parola da scrivere è quella sottolineata nel titolo').toContain(r.riquadro.parole.split(' ').slice(1).join(' ').toLowerCase());
});
