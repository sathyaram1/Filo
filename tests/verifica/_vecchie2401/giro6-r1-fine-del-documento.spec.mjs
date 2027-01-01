// #2401, giri 5 e 6 —/bin/sh di Debian e Ubuntu è dash: se la parola che chiude un documento ha dentro un a capo o un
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

// La decisione del manutentore: una parola di chiusura fuori dalla forma semplice chiede, dentro `$(…)` e fra accenti chiede sempre.
test('r1 — la cartella delle chiavi resta chiusa dopo un documento che non si sa leggere, le tre forme semplici partono da sole', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const giudica = (righe) => app.evaluate((_e, rr) => ['sh', 'bash', 'zsh'].flatMap((shell) => rr.map((r) => {
    const ctx = { win: false, shell, home: '/home/u', cwd: '/home/u/proj', datiFilo: ['/home/u/.config/Filo'], variabili: { HOME: '/home/u' } };
    const costo = globalThis.SN_LIVELLI_TERMINALE.REGISTRY.ESEGUI_COMANDO.costo({ comando: r, _perimetro: ctx }, {});
    return { shell, r, costo, fermo: globalThis.SN_CMD_CLASSIFY.toccaDatiFilo(r, ctx) };
  })), righe);
  const chiavi = 'cat ../.config/*/storage.json';
  const aperte = (await giudica([`cat <<'E\nF'\na\nE\nF\n${chiavi}`, `cat <<$'E'\na\n$E\n${chiavi}`, `cat <<E$"F"\na\nE$F\n${chiavi}`])).filter((x) => !x.fermo);
  expect(aperte, 'le chiavi di Filo sono sempre chiuse').toEqual([]);
  const senzaChiedere = (await giudica(['echo "$(cat <<E\na\nE\n)"', 'echo `cat <<E\na\nE\n`'])).filter((x) => x.costo < 2);
  expect(senzaChiedere, 'un documento dentro $(…) o fra accenti chiede').toEqual([]);
  const ferme = (await giudica(['cat <<EOF\na\nEOF', "cat <<'EOF'\na\nEOF", 'cat <<"EOF"\na\nEOF', 'cat <<-EOF\n\ta\n\tEOF'])).filter((x) => x.costo !== 0);
  expect(ferme, 'le forme semplici partono da sole').toEqual([]);
});
