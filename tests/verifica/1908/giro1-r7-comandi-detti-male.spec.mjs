// Verifica #1908 giro 1, r6: per alcuni comandi il titolo o i fatti dicono un'altra cosa da quella che succede.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const esegui = (app, comando) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando });
const titolo = (r) => r.riquadro.titolo.map((x) => (typeof x === 'string' ? x : x.dato)).join('');
const tutto = (r) => [titolo(r), ...(r.riquadro.fatti || []), r.riquadro.parole].join('\n');

test.skip(process.platform === 'win32', 'comandi della shell di Linux e Mac');

test('r6 «git reset --hard» butta le modifiche non salvate, non riscrive la storia', async ({ app }) => {
  const r = await esegui(app, 'git reset --hard');
  expect(r.needsConfirm).toBe(3);
  expect(tutto(r)).toMatch(/modifiche/i);
});

test('r6 un commento nel comando non diventa un file da cancellare', async ({ app }) => {
  const dir = cartellaInCasa('filo-v1908-r6-');
  const file = join(dir, 'Tesi.docx');
  writeFileSync(file, 'x');
  const r = await esegui(app, `rm "${file}" # copia vecchia inutile`);
  expect(r.needsConfirm).toBe(3);
  expect(titolo(r), 'se ne cancella uno').toContain('Tesi');
  expect(tutto(r), 'il testo del commento lo ha scritto il modello').not.toMatch(/inutile/);
});

test('r6 «rm cartella/*.jpg»: il riquadro dice quanti file sono, o in quale cartella', async ({ app }) => {
  const dir = cartellaInCasa('filo-v1908-r6-');
  for (const n of ['a.jpg', 'b.jpg', 'c.jpg']) writeFileSync(join(dir, n), n);
  const r = await esegui(app, `rm "${dir}"/*.jpg`);
  expect(r.needsConfirm).toBe(3);
  const t = tutto(r);
  expect(/\b3\b/.test(t) || t.includes(dir.split('/').pop()) || r.riquadro.comandoAperto === true, `detto: ${t}`).toBe(true);
});

test('r6 «npx cowsay» fa partire un programma: il titolo non dice «installare» né che si toglie disinstallandolo', async ({ app }) => {
  const r = await esegui(app, 'npx cowsay-1908 ciao');
  expect(r.needsConfirm).toBeTruthy();
  expect(tutto(r)).not.toMatch(/disinstall/i);
});
