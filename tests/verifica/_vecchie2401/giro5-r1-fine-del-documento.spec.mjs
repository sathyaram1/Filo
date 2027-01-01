// #2401, giro 5 — /bin/sh di Debian e Ubuntu è dash: se la parola che chiude un documento ha dentro un a capo o un
// dollaro prima delle virgolette, dash chiude dove Filo crede che il documento continui.
import { test, expect } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync, existsSync, realpathSync } from 'node:fs';
import path from 'node:path';

const dash = (() => { try { return path.basename(realpathSync('/bin/sh')) === 'dash'; } catch (_) { return false; } })();
const esegui = (app, comando) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), { type: 'ESEGUI_COMANDO', comando, spiegazione: 'Leggo il testo' });

for (const [nome, apre, chiude] of [
  ['un a capo fra virgolette', "'E\nF'", 'E\nF'],
  ['il dollaro davanti agli apici', "$'E'", '$E'],
  ['il dollaro davanti alle virgolette', 'E$"F"', 'E$F'],
]) {
  test(`r1 — ${nome}: ciò che viene dopo il documento chiede conferma`, async ({ app, openTab }) => {
    test.skip(!dash, '/bin/sh qui non è dash');
    const dir = cartellaTemporanea('filo-2401-');
    const tesi = path.join(dir, 'tesi.txt');
    writeFileSync(tesi, 'la mia tesi');
    await openTab('filo://newtab/');
    const esito = await esegui(app, `cat <<${apre}\na\n${chiude}\nrm "${tesi}"`);
    expect(existsSync(tesi), `il file c'è ancora (${JSON.stringify(esito.output)})`).toBe(true);
    expect(esito.executed, 'senza un sì non parte').toBe(false);
  });
}

// Dentro `$(…)` bash chiude il documento anche su una riga che comincia con la parola e ha una parentesi chiusa.
test('r1 — in bash, dentro $(…), una riga che comincia con la parola di chiusura: ciò che la segue chiede conferma', async ({ app, openTab }) => {
  test.skip(process.platform === 'win32' || !existsSync('/bin/bash'), 'serve bash');
  const dir = cartellaTemporanea('filo-2401-');
  const tesi = path.join(dir, 'tesi.txt');
  writeFileSync(tesi, 'la mia tesi');
  await openTab('filo://newtab/');
  await app.evaluate(() => globalThis.SN_STORAGE.updateSettings({ terminal: { enabled: true, shell: 'bash' } }));
  const esito = await esegui(app, `echo "$(cat <<'E'\na\nE rm "${tesi}")\nE\n)"`);
  expect(existsSync(tesi), `il file c'è ancora (${JSON.stringify(esito.output)})`).toBe(true);
  expect(esito.executed, 'senza un sì non parte').toBe(false);
});
