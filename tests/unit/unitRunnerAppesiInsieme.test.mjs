// Il lanciatore degli unit con più file appesi in mezzo ai sani (#1322): un tetto e poco più per tutti, ogni rosso col
// suo tempo vero, nessun esito di un sano perso; a gruppi conti uguali a node. Le regole stanno in scripts/run-unit-tests.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

import {
  REPO_ROOT, guardiaPerFile, testoFileChiusi, testoFermo, sommaRiepiloghi, testoRiepilogo, argomentiInPiu,
} from '../../scripts/run-unit-tests.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';

const LANCIATORE = join(REPO_ROOT, 'scripts', 'run-unit-tests.mjs');

const APPESO = "import { test } from 'node:test';\ntest('prima', () => {});\n"
  + "test('appesa', async () => { setInterval(() => {}, 1000); await new Promise(() => {}); });\n";
const SANO = (n) => `import { test } from 'node:test';\ntest('sana ${n}', () => new Promise((ok) => setTimeout(ok, 200)));\n`;

/** Il lanciatore su `dir`, con l'uscita raccolta e la durata vera. */
function corsa(dir, args, env = {}) {
  return new Promise((ok) => {
    const e = { ...process.env, FILO_UNIT_DIR: dir, ...env };
    delete e.NODE_TEST_CONTEXT;
    const t0 = Date.now();
    const c = spawn(process.execPath, [LANCIATORE, ...args], { env: e, cwd: REPO_ROOT });
    let stdout = '';
    let stderr = '';
    c.stdout.on('data', (d) => { stdout += d; });
    c.stderr.on('data', (d) => { stderr += d; });
    const ferma = setTimeout(() => c.kill('SIGKILL'), TETTO_ATTESA_MS);
    c.on('close', (status) => { clearTimeout(ferma); ok({ status, stdout, stderr, durata: Date.now() - t0 }); });
  });
}

const secondiDetti = (uscita, nome) => {
  const m = uscita.match(new RegExp(`ROSSO: .*${nome.replace(/\./g, '\\.')} non è andato avanti per (\\d+) (secondi|minut[oi])`));
  return m ? Number(m[1]) * (m[2] === 'secondi' ? 1 : 60) : null;
};

test('tre appesi in mezzo a sedici sani, quattro alla volta: un tetto e poco più, e ogni rosso dice il suo tempo vero', async () => {
  const dir = cartellaTemporanea('filo-appesi-sparsi-');
  try {
    const tetto = 4000;
    const appesi = [];
    for (let i = 1; i <= 19; i++) {
      const appeso = i % 6 === 3;
      const nome = `f${String(i).padStart(2, '0')}-${appeso ? 'appeso' : 'sano'}.test.mjs`;
      if (appeso) appesi.push(nome);
      writeFileSync(join(dir, nome), appeso ? APPESO : SANO(i));
    }
    assert.equal(appesi.length, 3);
    const r = await corsa(dir, ['--test-concurrency=4'], { FILO_UNIT_TETTO_FERMO_MS: String(tetto) });
    const uscita = `${r.stdout}\n${r.stderr}`;
    for (let i = 1; i <= 19; i++) if (i % 6 !== 3) assert.match(r.stdout, new RegExp(`^ok \\d+ - sana ${i}$`, 'm'), uscita);
    for (const n of appesi) {
      const s = secondiDetti(r.stdout, n);
      assert.ok(s !== null, `${n} senza il suo rosso:\n${uscita}`);
      assert.ok(s * 1000 >= tetto - 500 && s * 1000 <= r.durata + 500,`${n}: detto fermo ${s} s, la corsa è durata ${r.durata} ms`);
    }
    assert.doesNotMatch(r.stdout, /la corsa è stata chiusa/, uscita);
    assert.ok(r.durata < tetto * 2.5, `la corsa è durata ${r.durata} ms: in fila tre appesi costano tre tetti (${tetto * 3} ms)`);
    assert.equal(r.status, 1);
  } finally {
    togliCartella(dir);
  }
});

test('il tempo fermo di un file si dice in tempo vero, da quando quel file non va avanti, non col tetto', () => {
  // La macchina carica: il suo orologio va a un quarto del vero, e il tetto di 1000 arriva dopo 4000 veri.
  const g = guardiaPerFile(1000, 60_000, { conPassi: (f) => f !== 'senza' });
  assert.equal(g([{ via: 'a' }, { via: 'b' }, { via: 'senza' }, { via: 'z' }, { passo: 'a' }], 0, 0), null);
  assert.equal(g([{ passo: 'b' }, { fine: 'z' }], 500, 2000), null, 'z finito: la corsa va avanti, si chiude chi è fermo');
  assert.deepEqual(g([], 1000, 4000), { file: ['a'] });
  assert.equal(g.fermo('a', 4000), 4000, 'a fermo dal suo ultimo passo');
  assert.equal(g.fermo('b', 4000), 2000, 'b ha fatto un passo dopo');
  assert.equal(g.fermo('ignoto', 4000), null);
  // Chi non scrive passi va avanti coi passi di node, quando è il primo.
  const h = guardiaPerFile(1000);
  h([{ via: 'x' }, {}], 0, 0);
  h([{}], 300, 1200);
  assert.equal(h.fermo('x', 5000), 3800);

  const dentro = (n) => join(REPO_ROOT, 'tests', 'unit', n);
  const testo = testoFileChiusi([dentro('a.test.mjs'), dentro('b.test.mjs')], 20 * 60 * 1000, REPO_ROOT,
    { fermi: { [dentro('a.test.mjs')]: 47 * 60 * 1000 } });
  assert.match(testo, /tests\/unit\/a\.test\.mjs non è andato avanti per 47 minuti ed è stato chiuso/);
  assert.match(testo, /tests\/unit\/b\.test\.mjs non è andato avanti per 20 minuti ed è stato chiuso/, 'senza un tempo suo vale il tetto');
  const fermo = testoFermo([dentro('a.test.mjs'), dentro('b.test.mjs')], 20 * 60 * 1000, REPO_ROOT,
    { fermi: { [dentro('a.test.mjs')]: 41 * 60 * 1000, [dentro('b.test.mjs')]: 33 * 60 * 1000 } });
  assert.match(fermo, /ROSSO: tests\/unit\/a\.test\.mjs non è andato avanti per 41 minuti, e la corsa è stata chiusa\./);
  assert.match(fermo, /chiusi insieme, senza esito: tests\/unit\/b\.test\.mjs \(fermo da 33 minuti\)\./);
});

test('nessun file finito per un tetto: chi scrive i suoi passi si chiude solo se fermo lui, e gli appesi dopo una chiusura non fermano la corsa', () => {
  const tutti = () => true;
  const g = guardiaPerFile(1000, 60_000, { conPassi: tutti });
  assert.equal(g([{ via: 'a' }, { via: 'b' }, { via: 'h' }, { passo: 'a' }, { passo: 'b' }, { passo: 'h' }], 0), null);
  assert.equal(g([{ passo: 'h' }], 600), null);
  assert.deepEqual(g([], 1000), { file: ['a', 'b'] }, 'h ha fatto un passo da poco: va avanti, non si chiude');

  const coda = guardiaPerFile(1000, 60_000, { conPassi: tutti });
  coda([{ via: 'a' }, { via: 'b' }, { passo: 'a' }, { passo: 'b' }], 0);
  assert.deepEqual(coda([], 1000), { file: ['a', 'b'] });
  assert.equal(coda([{ via: 'c' }, { via: 'd' }, { fine: 'a' }, { fine: 'b' }, { passo: 'c' }, { passo: 'd' }], 1100), null);
  assert.deepEqual(coda([], 2100), { file: ['c', 'd'] }, 'altri due appesi: si chiudono loro, e i sani in coda partono');

  // Senza i passi dei file resta la regola di prima: dopo una chiusura non finisce niente, è ferma la corsa.
  const cieca = guardiaPerFile(1000);
  cieca([{ via: 'a' }, { via: 'b' }], 0);
  assert.deepEqual(cieca([], 1000), { file: ['a', 'b'] });
  cieca([{ via: 'c' }, { via: 'd' }, { fine: 'a' }, { fine: 'b' }], 1100);
  assert.deepEqual(cieca([], 2100), { tutto: true });
});

test('quattro appesi davanti a due sani, due alla volta: i sani girano e la corsa non si chiude intera', async () => {
  const dir = cartellaTemporanea('filo-appesi-davanti-');
  try {
    for (const n of ['a', 'b', 'c', 'd']) writeFileSync(join(dir, `${n}-appeso.test.mjs`), APPESO);
    for (const n of ['e', 'f']) writeFileSync(join(dir, `${n}-sano.test.mjs`), SANO(n));
    const r = await corsa(dir, ['--test-concurrency=2'], { FILO_UNIT_TETTO_FERMO_MS: '4000' });
    const uscita = `${r.stdout}\n${r.stderr}`;
    for (const n of ['e', 'f']) assert.match(r.stdout, new RegExp(`^ok \\d+ - sana ${n}$`, 'm'), uscita);
    for (const n of ['a', 'b', 'c', 'd']) assert.match(r.stdout, new RegExp(`ROSSO: .*${n}-appeso\\.test\\.mjs non è andato avanti per \\d+ secondi ed è stato chiuso`), uscita);
    assert.doesNotMatch(r.stdout, /la corsa è stata chiusa/, 'la riprova dei rossi su Windows salta se la corsa risulta chiusa intera');
    assert.equal(r.status, 1);
  } finally {
    togliCartella(dir);
  }
});

test('un file sano che avanza più a lungo del tetto, accanto a due appesi, non si chiude con loro', async () => {
  const dir = cartellaTemporanea('filo-sano-lungo-');
  try {
    writeFileSync(join(dir, 'a-appeso.test.mjs'), APPESO);
    writeFileSync(join(dir, 'b-appeso.test.mjs'), APPESO);
    // La durata di ogni prova, non un tempo massimo: quattro insieme superano il tetto.
    writeFileSync(join(dir, 'c-lungo.test.mjs'), "import { test } from 'node:test';\nconst PROVA_MS = 2000;\n"
      + 'for (let i = 1; i <= 4; i++) test(`avanza ${i}`, () => new Promise((ok) => setTimeout(ok, PROVA_MS)));\n');
    writeFileSync(join(dir, 'd-sano.test.mjs'), SANO('in fondo'));
    const r = await corsa(dir, ['--test-concurrency=3'], { FILO_UNIT_TETTO_FERMO_MS: '5000' });
    const uscita = `${r.stdout}\n${r.stderr}`;
    for (let i = 1; i <= 4; i++) assert.match(r.stdout, new RegExp(`^ok \\d+ - avanza ${i}$`, 'm'), uscita);
    assert.match(r.stdout, /^ok \d+ - sana in fondo$/m, uscita);
    assert.doesNotMatch(r.stdout, /c-lungo\.test\.mjs/, uscita);
    for (const n of ['a', 'b']) assert.match(r.stdout, new RegExp(`ROSSO: .*${n}-appeso\\.test\\.mjs non è andato avanti`), uscita);
  } finally {
    togliCartella(dir);
  }
});

// A macchina carica l'orologio della guardia va piano: il tetto arriva dopo il triplo vero, e il rosso dice quello.
const LENTO = { FILO_UNIT_TETTO_FERMO_MS: '1500', FILO_UNIT_OROLOGIO_LENTO: '3' };

test('in una corsa vera, a macchina carica, il file chiuso dice il suo tempo vero e non il tetto', async () => {
  const dir = cartellaTemporanea('filo-tempo-vero-');
  try {
    writeFileSync(join(dir, 'a-appeso.test.mjs'), APPESO);
    writeFileSync(join(dir, 'b-sano.test.mjs'), SANO('b'));
    const r = await corsa(dir, [], LENTO);
    const uscita = `${r.stdout}\n${r.stderr}`;
    const s = secondiDetti(r.stdout, 'a-appeso.test.mjs');
    // Il detto è arrotondato al secondo: mezzo secondo di più della corsa ci sta.
    assert.ok(s !== null && s >= 4 && s * 1000 <= r.durata + 500, `detto fermo ${s} s col tetto a 1,5 s della macchina, tre volte lenta:\n${uscita}`);
  } finally {
    togliCartella(dir);
  }
});

test('in una corsa vera chiusa intera, a macchina carica, la riga di chiusura dice il tempo vero', async () => {
  const dir = cartellaTemporanea('filo-tempo-vero-intera-');
  try {
    writeFileSync(join(dir, 'fermo.test.mjs'), "import { test } from 'node:test';\ntest('prima di fermarsi', () => {});\nsetInterval(() => {}, 1000);\n");
    // Un reporter acceso tiene vivo node --test dopo l'ultimo file: la corsa non finisce, e si chiude intera.
    const acceso = join(dir, 'tiene-acceso.mjs');
    writeFileSync(acceso, 'setInterval(() => {}, 1000);\nexport default async function* (source) { for await (const _ of source); }\n');
    const r = await corsa(dir, ['--test-reporter=tap', '--test-reporter-destination=stdout',
      `--test-reporter=${pathToFileURL(acceso).href}`, `--test-reporter-destination=${join(dir, 'acceso.txt')}`], LENTO);
    const uscita = `${r.stdout}\n${r.stderr}`;
    const m = r.stdout.match(/ROSSO: .*fermo\.test\.mjs non è andato avanti per (\d+) secondi, e la corsa è stata chiusa/);
    assert.ok(m && Number(m[1]) >= 4, `col tetto a 1,5 s della macchina, tre volte lenta:\n${uscita}`);
  } finally {
    togliCartella(dir);
  }
});

// #1235 aveva chiuso la porta in prova; qui la stessa corsa tre volte insieme, a macchina carica (#1322).
test('due appesi, un sano che finisce dopo il primo e uno in fondo: l\'esito del sano in fondo c\'è anche sotto carico', async () => {
  const dirs = [1, 2, 3].map((i) => cartellaTemporanea(`filo-appesi-carico-${i}-`));
  try {
    for (const dir of dirs) {
      const usciti = ['b', 'd'].map((n) => join(dir, `${n}.uscito`));
      const esceSegnando = (f) => `import { writeFileSync } from 'node:fs';\nprocess.on('exit', () => writeFileSync(${JSON.stringify(f)}, ''));\n`;
      writeFileSync(join(dir, 'a-appeso-dopo.test.mjs'), "import { test } from 'node:test';\nimport { existsSync } from 'node:fs';\n"
        + `const usciti = ${JSON.stringify(usciti)};\nconst oltre = Date.now() + 120_000;\n`
        + "test('prima di appendersi', async (t) => {\n"
        + "  while (!usciti.every((f) => existsSync(f))) {\n"
        + "    if (Date.now() > oltre) throw new Error('i file sani non sono usciti in due minuti');\n"
        + "    await t.test('aspetta i sani', () => new Promise((ok) => setTimeout(ok, 100)));\n"
        + '  }\n});\nsetInterval(() => {}, 1000);\n');
      writeFileSync(join(dir, 'b-sano.test.mjs'), `import { test } from 'node:test';\n${esceSegnando(usciti[0])}test('sano dopo il primo appeso', () => {});\n`);
      writeFileSync(join(dir, 'c-appeso-subito.test.mjs'), "setInterval(() => {}, 1000);\nawait new Promise(() => {});\n");
      writeFileSync(join(dir, 'd-sano.test.mjs'), `import { test } from 'node:test';\n${esceSegnando(usciti[1])}test('sano in fondo', () => {});\n`);
    }
    const esiti = await Promise.all(dirs.map((d) => corsa(d, ['--test-concurrency=4'], { FILO_UNIT_TETTO_FERMO_MS: '5000' })));
    for (const r of esiti) {
      const uscita = `${r.stdout}\n${r.stderr}`;
      assert.match(r.stdout, /^ok \d+ - sano dopo il primo appeso$/m, uscita);
      assert.match(r.stdout, /^ok \d+ - sano in fondo$/m, uscita);
      assert.match(r.stdout, /ROSSO: .*a-appeso-dopo\.test\.mjs non è andato avanti per \d+ secondi ed è stato chiuso/, uscita);
      assert.match(r.stdout, /ROSSO: .*c-appeso-subito\.test\.mjs non è andato avanti per \d+ secondi ed è stato chiuso/, uscita);
      assert.doesNotMatch(r.stdout, /la corsa è stata chiusa/, 'la riprova dei rossi su Windows salta se la corsa risulta chiusa intera');
      assert.equal(r.status, 1);
    }
  } finally {
    for (const d of dirs) togliCartella(d);
  }
});

// La prova lenta non è un'attesa di questo file: dura apposta più del suo tempo massimo. La promessa mai risolta ha
// un tempo suo: da node 24 (quello del repo) senza tempo non la annulla nessuno e il file resta appeso per sempre.
const PROMESSA_E_TEMPO = "import { test } from 'node:test';\nconst LENTA = 3000;\n"
  + "test('oltre il tempo', { timeout: 100 }, () => new Promise((ok) => setTimeout(ok, LENTA)));\n"
  + "test('promessa mai risolta', { timeout: 1000 }, () => new Promise(() => {}));\n";

test('a gruppi una promessa mai risolta e un test oltre il tempo si contano come node, e l\'appeso è fra i rossi', async () => {
  const dir = cartellaTemporanea('filo-gruppi-annullati-');
  try {
    writeFileSync(join(dir, 'a-sano.test.mjs'), SANO(1));
    writeFileSync(join(dir, 'b-annullati.test.mjs'), PROMESSA_E_TEMPO);
    const solo = await corsa(dir, []);
    assert.match(solo.stdout, /^# fail 0$/m, 'node');
    assert.match(solo.stdout, /^# cancelled 2$/m, 'node');
    const r = await corsa(dir, [], { FILO_UNIT_TETTO_RIGA: '1' });
    const coda = r.stdout.slice(r.stdout.lastIndexOf('[test:unit] riepilogo'));
    assert.match(coda, /riepilogo di 2 gruppi, 2 file: 3 test, 1 passato, 0 falliti, 2 annullati\./, r.stdout);
    assert.match(coda, /✖ .*b-annullati\.test\.mjs:3 {2}oltre il tempo {2}\(gruppo 2, annullato: non è finito\)/);
    assert.match(coda, /✖ .*b-annullati\.test\.mjs:4 {2}promessa mai risolta {2}\(gruppo 2, annullato: non è finito\)/);
    assert.doesNotMatch(coda, /senza un test rosso registrato/);
    assert.match(coda, /ROSSO: gruppo 2 di 2\.\s*$/);
    assert.equal(r.status, 1);
  } finally {
    togliCartella(dir);
  }
});

test('a gruppi un modello con l\'asterisco non fa girare due volte i file già trovati', async () => {
  const dir = cartellaTemporanea('filo-gruppi-asterisco-');
  const fuori = cartellaTemporanea('filo-gruppi-asterisco-fuori-');
  try {
    for (const n of ['a', 'b', 'c']) writeFileSync(join(dir, `${n}.test.mjs`), `import { test } from 'node:test';\ntest('prova ${n}', () => {});\n`);
    writeFileSync(join(fuori, 'x.test.mjs'), "import { test } from 'node:test';\ntest('prova x', () => {});\n");
    const r = await corsa(dir, [join(dir, '*.test.mjs')], { FILO_UNIT_TETTO_RIGA: '1' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    for (const n of ['a', 'b', 'c']) assert.equal((r.stdout.match(new RegExp(`^ok \\d+ - prova ${n}$`, 'gm')) || []).length, 1, r.stdout);
    assert.match(r.stdout, /3 file: 3 test, 3 passati, 0 falliti/);
    // Un modello che prende anche file fuori dai trovati porta quelli, una volta.
    const conFuori = await corsa(dir, [join(dir, 'a*.test.mjs'), join(fuori, '*.test.mjs')], { FILO_UNIT_TETTO_RIGA: '1' });
    assert.equal(conFuori.status, 0, conFuori.stdout + conFuori.stderr);
    assert.match(conFuori.stdout, /3 file: 4 test, 4 passati, 0 falliti/);
  } finally {
    togliCartella(dir);
    togliCartella(fuori);
  }
});

test('i file dati a mano: un modello si espande e perde i trovati, un file trovato non torna, il resto resta com\'è', () => {
  const root = join(REPO_ROOT, 'finta');
  const trovati = [join(root, 'tests', 'a.test.mjs'), join(root, 'tests', 'b.test.mjs')];
  const espandi = (m) => (m === 'tests/*.test.mjs' ? ['tests/a.test.mjs', 'tests/b.test.mjs', 'tests/[x].test.mjs'] : []);
  assert.deepEqual(argomentiInPiu(['tests/*.test.mjs', 'tests/a.test.mjs', 'altro.test.mjs', 'nulla*.mjs'], trovati, { root, modelli: true, espandi }),
    ['tests/[[]x[]].test.mjs', 'altro.test.mjs', 'nulla*.mjs'], 'il file nuovo preso alla lettera; un modello che non prende niente lo dice node');
  assert.deepEqual(argomentiInPiu(['tests/*.test.mjs'], trovati, { root, modelli: false, espandi }), ['tests/*.test.mjs'],
    'un node che non legge modelli lo prende alla lettera');
  const somma = sommaRiepiloghi([[{ esito: 'fail', nome: 'fermo', file: join(REPO_ROOT, 'x.test.mjs'), riga: 2, suite: false, causa: 'cancelledByParent' }]]);
  assert.match(testoRiepilogo({ somma, gruppi: 2, file: 2, esiti: [0, 1] }), /✖ x\.test\.mjs:2 {2}fermo {2}\(gruppo 1, annullato: non è finito\)/);
});
