// I file di prova che leggono la sessione restano verdi anche lanciati da soli con `node --test` dentro una sessione
// vera, routine o locale: il lanciatore degli unit toglie l'identità (#949.1), chi corre un file a mano no (#1109.1).
// La regola sta in tests/helpers/senzaSessione.mjs.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ambientePerITest } from '../../scripts/run-unit-tests.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { figlioDiProva } from '../helpers/figliDiProva.mjs';
import { FETTE, UNIT as QUI, daSoli, nomiRossi, rossiDiSessione } from '../helpers/proveDaSole.mjs';

test('ogni fetta dei file che leggono la sessione ha il suo file di prova', () => {
  const fette = readdirSync(QUI).flatMap((f) => (f.match(/^proveDaSoleInSessione(\d+)\.test\.mjs$/) || [])[1] || []).map(Number);
  assert.deepEqual(fette.sort(), Array.from({ length: FETTE }, (_, i) => i + 1));
});

test('una sessione al lavoro nel suo clone di filo-security non fa rosso chi prova `aspetta`, da solo o dal lanciatore (#2562)', { skip: process.platform !== 'linux' && 'i processi si leggono da /proc' }, async () => {
  const conAspetta = readdirSync(QUI).filter((f) => {
    const t = readFileSync(join(QUI, f), 'utf8');
    return f.endsWith('.test.mjs') && /routine-channel\.mjs/.test(t) && /'aspetta'/.test(t);
  });
  assert.ok(['aspettaCartella.test.mjs', 'sottoAgentiInSottofondo.test.mjs'].every((f) => conAspetta.includes(f)), conAspetta.join(', '));
  const casa = cartellaTemporanea('filo-prove-clone-server-');
  const clone = join(casa, 'filo-security');
  mkdirSync(clone);
  // La suite del server che il worker fa girare in sottofondo, nel clone dove `aspetta` guarda.
  const suite = figlioDiProva(['-e', 'setInterval(() => {}, 1000)'], { cwd: clone, detached: true, stdio: 'ignore' });
  suite.unref();
  try {
    const r = await daSoli(conAspetta.map((f) => join(QUI, f)), { FILO_SERVER_CLONE: clone }, { casa });
    assert.equal(r.fermo, null, r.fermo);
    assert.deepEqual(nomiRossi(r.stdout), [], String(r.stderr || '').slice(-4000));
    assert.notEqual(ambientePerITest({ FILO_SERVER_CLONE: clone }, casa).FILO_SERVER_CLONE, clone, 'il lanciatore non passa il clone vero');
    assert.ok(ambientePerITest({}, casa).FILO_SERVER_CLONE.startsWith(casa), 'nemmeno quello di ripiego, sotto la sua cartella');
  } finally {
    try { process.kill(suite.pid); } catch (_) { /* già uscito */ }
    togliCartella(casa);
  }
});

test('un rosso che il file ha anche senza sessione non è di questa prova; uno che solo la sessione accende sì (#2174)', async () => {
  const casa = cartellaTemporanea('filo-prove-da-sole-propri-');
  try {
    const sempre = join(casa, 'sempre.test.mjs');
    writeFileSync(sempre, "import { test } from 'node:test';\ntest('rosso di suo', () => { throw new Error('rotto'); });\ntest('verde', () => {});\n");
    const legge = join(casa, 'legge.test.mjs');
    writeFileSync(legge, "import { test } from 'node:test';\ntest('legge la sessione', () => { if (process.env.FILO_ROUTINE) throw new Error('sessione'); });\n");
    const soloSuo = await rossiDiSessione([sempre], { FILO_ROUTINE: '1' }, { casa, radice: casa });
    assert.equal(soloSuo.fermo, null, soloSuo.fermo);
    assert.deepEqual(soloSuo.soloInSessione, []);
    const entrambi = await rossiDiSessione([sempre, legge], { FILO_ROUTINE: '1' }, { casa, radice: casa });
    assert.deepEqual(entrambi.soloInSessione, ['legge la sessione']);
  } finally {
    togliCartella(casa);
  }
});

test('la corsa va avanti oltre il tetto finché avanza; ferma, è un rosso col nome del file e il tempo (#1214)', async () => {
  const casa = cartellaTemporanea('filo-prove-da-sole-tetto-');
  try {
    // Dieci passi da 400 ms in fila durano più del tetto, e nessuno lo sfiora: un tetto sulla durata la taglierebbe.
    const tetto = 3000;
    const lento = join(casa, 'lento.test.mjs');
    writeFileSync(lento, "import { test } from 'node:test';\nfor (let i = 0; i < 10; i++) test(`passo ${i}`, () => new Promise((r) => setTimeout(r, 400)));\n");
    const r = await daSoli([lento], {}, { casa, tetto });
    assert.equal(r.fermo, null, r.fermo);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal((r.stdout.match(/^ok \d+ - passo \d$/gm) || []).length, 10, r.stdout);

    const fermo = join(casa, 'fermo.test.mjs');
    writeFileSync(fermo, "import { test } from 'node:test';\ntest('prima di fermarsi', () => {});\nsetInterval(() => {}, 1000);\n");
    const f = await daSoli([fermo], {}, { casa, tetto });
    assert.match(String(f.fermo), /fermo\.test\.mjs non è andato avanti per 3 secondi/);
    assert.notEqual(f.status, 0);
  } finally {
    togliCartella(casa);
  }
});
