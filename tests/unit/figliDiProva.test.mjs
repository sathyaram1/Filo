// #2864: i figli che una prova tiene vivi non le sopravvivono, e non nascono nel clone dove «aspetta» e il rilascio
// contano il lavoro vivo. La regola sta in tests/helpers/figliDiProva.mjs.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFileSync, readdirSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { aspettaChe } from '../helpers/attese.mjs';
import { figlioDiProva } from '../helpers/figliDiProva.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const REPO = resolve(import.meta.dirname, '..', '..');
const AIUTO = pathToFileURL(join(REPO, 'tests', 'helpers', 'figliDiProva.mjs')).href;
// Uno zombie adottato da un init che non raccoglie è già morto.
const zombie = (pid) => { try { return readFileSync(`/proc/${pid}/stat`, 'utf8').replace(/^.*\) /s, '').startsWith('Z'); } catch (_) { return false; } };
const vivo = (pid) => { try { process.kill(pid, 0); } catch (e) { return e.code === 'EPERM'; } return !zombie(pid); };

/** Una prova finta che lancia un figlio eterno (con l'aiuto, o con `spawn` nudo come prima di #2864), dice il suo pid e poi fa `dopo`. */
async function provaConFiglio(dopo = 'setInterval(() => {}, 1000);', { nudo = false } = {}) {
  const lancio = nudo
    ? "const { spawn } = await import('node:child_process'); const f = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });"
    : `const { figlioDiProva } = await import(${JSON.stringify(AIUTO)}); const f = figlioDiProva(['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });`;
  const prova = figlioDiProva(['--input-type=module', '-e', `${lancio}\nconsole.log('figlio ' + f.pid); ${dopo}`], { stdio: ['ignore', 'pipe', 'inherit'] });
  const uscita = once(prova, 'exit');
  let letto = '';
  const pid = await new Promise((ok, ko) => {
    prova.stdout.on('data', (b) => { letto += b; const m = /figlio (\d+)/.exec(letto); if (m) ok(Number(m[1])); });
    prova.once('exit', () => ko(new Error(`la prova finta è uscita senza lanciare il figlio: ${letto}`)));
  });
  return { prova, pid, uscita };
}

const SENZA_PADRE = process.platform === 'win32' && 'su Windows il padre di un processo non cambia quando muore';

/** Chiude la prova finta con `segnale` e dice se il figlio è sopravvissuto `restoMs` dopo. */
async function chiudiLaProva(segnale, { nudo = false, restoMs = 2000 } = {}) {
  const { prova, pid, uscita } = await provaConFiglio(undefined, { nudo });
  try {
    assert.ok(vivo(pid), 'il figlio parte vivo');
    prova.kill(segnale);
    await uscita;
    if (!nudo) await aspettaChe(() => !vivo(pid), { cosa: `il figlio ${pid} è sopravvissuto alla prova chiusa con ${segnale}` });
    else await new Promise((ok) => setTimeout(ok, restoMs));
    return vivo(pid);
  } finally {
    try { process.kill(pid, 'SIGKILL'); } catch (_) { /* già morto */ }
  }
}

test('la prova chiusa con SIGTERM, come fanno node --test e il lanciatore: il figlio muore con lei', { skip: SENZA_PADRE }, async () => {
  assert.equal(await chiudiLaProva('SIGTERM'), false);
});

test('la prova chiusa con SIGKILL, come il tetto per file: il figlio muore con lei', { skip: SENZA_PADRE }, async () => {
  assert.equal(await chiudiLaProva('SIGKILL'), false);
});

test('il controllo: lanciato con spawn nudo, il figlio sopravvive alla prova chiusa, ed è l\'orfano di #2864', { skip: SENZA_PADRE }, async () => {
  assert.equal(await chiudiLaProva('SIGTERM', { nudo: true }), true, 'senza la guardia il figlio dovrebbe restare: la prova qui sopra non proverebbe niente');
});

test('la prova che esce da sé, anche rossa e senza chiudere i figli: il figlio esce con lei', async () => {
  const { pid, uscita } = await provaConFiglio('setTimeout(() => process.exit(1), 100);');
  try {
    const [codice] = await uscita;
    assert.equal(codice, 1);
    await aspettaChe(() => !vivo(pid), { cosa: `il figlio ${pid} è sopravvissuto alla prova rossa` });
  } finally {
    try { process.kill(pid, 'SIGKILL'); } catch (_) { /* già morto */ }
  }
});

test('senza una cartella data il figlio lavora nella temporanea, non nel clone', { skip: process.platform !== 'linux' && 'la cartella di un processo si legge da /proc' }, async () => {
  const f = figlioDiProva(['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  const uscito = once(f, 'exit');
  try {
    const partito = () => { try { return readFileSync(`/proc/${f.pid}/cmdline`, 'utf8').includes('setInterval'); } catch (_) { return false; } };
    await aspettaChe(partito, { cosa: 'il figlio non è partito' });
    const cartella = readlinkSync(`/proc/${f.pid}/cwd`);
    assert.equal(cartella, realpathSync(tmpdir()));
    assert.ok(!cartella.startsWith(realpathSync(REPO)), cartella);
  } finally {
    f.kill('SIGKILL');
    await uscito;
  }
});

/** Corre un file di prova che fallisce coi figli ancora vivi: → codice, millisecondi e pid dei figli. */
async function fileRosso(corpo) {
  const dir = cartellaTemporanea('filo-figli-rossi-');
  const pids = join(dir, 'pids');
  try {
    const file = join(dir, 'rossa.test.mjs');
    writeFileSync(file, "import { test } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { spawn } from 'node:child_process';\n"
      + "import { appendFileSync, existsSync, readFileSync } from 'node:fs';\n"
      + `import { figlioDiProva } from ${JSON.stringify(AIUTO)};\nconst PIDS = ${JSON.stringify(pids)};\n${corpo}`);
    const env = { ...process.env };
    // Con questa il file si crede una sotto-prova di chi lo lancia, ed esce verde anche da rosso.
    delete env.NODE_TEST_CONTEXT;
    const inizio = Date.now();
    const corsa = figlioDiProva(['--test', '--test-reporter=tap', file], { env, stdio: ['ignore', 'pipe', 'inherit'] });
    let detto = '';
    corsa.stdout.on('data', (b) => { detto += b; });
    const [codice] = await Promise.race([once(corsa, 'close'), new Promise((ok) => setTimeout(ok, APPESO_MS, ['appeso']).unref())]);
    const figli = readFileSync(pids, 'utf8').trim().split('\n').map(Number);
    const rimasti = figli.filter(vivo);
    for (const pid of figli) try { process.kill(pid, 'SIGKILL'); } catch (_) { /* già morto */ }
    return { codice, ms: Date.now() - inizio, figli, rimasti, detto };
  } finally {
    togliCartella(dir);
  }
}
// Il figlio è eterno: senza la chiusura a fine prova il file non esce mai, quindi un tetto largo non confonde i due casi.
const APPESO_MS = 60_000;

test('una prova rossa col figlio ancora vivo finisce da sé, rossa, e il file va avanti (#2864)', async () => {
  const r = await fileRosso("test('rossa', async () => {\n  const f = figlioDiProva(['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });\n"
    + "  appendFileSync(PIDS, f.pid + '\\n');\n  await new Promise((ok) => f.once('spawn', ok));\n  assert.equal(1, 2);\n});\n"
    + "test('verde col figlio staccato e slegato', () => {\n  const f = figlioDiProva(['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore', detached: true });\n"
    + "  f.unref();\n  appendFileSync(PIDS, f.pid + '\\n');\n});\n");
  assert.equal(r.codice, 1, `il file è rimasto appeso al figlio: ${r.detto}`);
  assert.match(r.detto, /^\s*not ok \d+ - rossa$/m);
  assert.match(r.detto, /^\s*ok \d+ - verde col figlio staccato e slegato$/m);
  assert.equal(r.figli.length, 2);
  assert.deepEqual(r.rimasti, []);
});

test('un figlio staccato muore col suo gruppo: non resta il processo che ha lanciato lui', { skip: process.platform === 'win32' && 'su Windows un figlio staccato non ha un gruppo' }, async () => {
  const dentro = "const n = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });"
    + "require('node:fs').appendFileSync(process.argv[1], n.pid + '\\n'); setInterval(() => {}, 1000);";
  const r = await fileRosso(`test('rossa', async () => {\n  figlioDiProva(['-e', ${JSON.stringify(dentro)}, PIDS], { stdio: 'ignore', detached: true });\n`
    + "  while (!existsSync(PIDS) || !readFileSync(PIDS, 'utf8').endsWith('\\n')) await new Promise((ok) => setTimeout(ok, 20));\n  assert.equal(1, 2);\n});\n");
  assert.equal(r.codice, 1, r.detto);
  assert.equal(r.figli.length, 1);
  assert.deepEqual(r.rimasti, [], 'il nipote è rimasto vivo');
});

/** `src` con stringhe, template e commenti vuotati a lunghezza uguale: quello che resta è codice. */
function soloCodice(src) {
  const fuori = [...src];
  const vuota = (da, a) => { for (let k = da; k < a; k += 1) if (fuori[k] !== '\n') fuori[k] = ' '; };
  // Le graffe aperte dentro ogni `${…}`: a zero si torna nel template.
  const template = [];
  let i = 0;
  const nelTemplate = () => {
    const da = i;
    while (i < src.length && src[i] !== '`' && !src.startsWith('${', i)) i += src[i] === '\\' ? 2 : 1;
    vuota(da, i);
    if (src[i] === '`') i += 1;
    else { template.push(0); i += 2; }
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "'" || c === '"') {
      const da = i + 1;
      for (i = da; i < src.length && src[i] !== c && src[i] !== '\n'; i += 1) if (src[i] === '\\') i += 1;
      vuota(da, i);
      i += 1;
    } else if (src.startsWith('//', i) || src.startsWith('/*', i)) {
      const fine = src[i + 1] === '/' ? src.indexOf('\n', i) : src.indexOf('*/', i) + 2;
      const a = fine < i ? src.length : fine;
      vuota(i, a);
      i = a;
    } else if (c === '/' && /[(,=:[!&|?{};\n]\s*$/.test(src.slice(Math.max(0, i - 20), i))) {
      // Un'espressione regolare: le virgolette che contiene non aprono una stringa.
      let classe = false;
      for (i += 1; i < src.length && src[i] !== '\n' && (classe || src[i] !== '/'); i += 1) {
        if (src[i] === '\\') i += 1;
        else if (src[i] === '[') classe = true;
        else if (src[i] === ']') classe = false;
      }
      i += 1;
    } else if (c === '`') { i += 1; nelTemplate(); }
    else if (c === '{' && template.length) { template[template.length - 1] += 1; i += 1; }
    else if (c === '}' && template.length) {
      i += 1;
      if (template[template.length - 1] === 0) { template.pop(); nelTemplate(); } else template[template.length - 1] -= 1;
    } else i += 1;
  }
  return fuori.join('');
}

/** Le righe (da 1) dove `src` lancia da sé un programma node scritto nella prova (`-e`), l'unica forma che può non uscire mai. */
function lanciNudi(src) {
  const codice = soloCodice(src);
  return [...src.matchAll(/\b(?:spawn|execFile)\(\s*process\.execPath,\s*\[\s*(?:'[^'\n]*',\s*)*'(?:-e|--eval)'/g)]
    .filter((m) => /^(?:spawn|execFile)\(/.test(codice.slice(m.index)))
    .map((m) => src.slice(0, m.index).split('\n').length);
}

test('ogni programma scritto in una prova nasce dall\'aiuto: nessuno resta vivo nel clone dopo test:unit (#2864)', () => {
  const trovati = [];
  for (const dir of ['unit', 'helpers']) {
    for (const f of readdirSync(join(REPO, 'tests', dir)).filter((n) => /\.m?js$/.test(n))) {
      for (const riga of lanciNudi(readFileSync(join(REPO, 'tests', dir, f), 'utf8'))) trovati.push(`tests/${dir}/${f}:${riga}`);
    }
  }
  assert.deepEqual(trovati, [], 'si lanciano con figlioDiProva (tests/helpers/figliDiProva.mjs)');
});

test('i processi eterni che sono un file, non un programma scritto nella prova, nascono dall\'aiuto anche loro', () => {
  const leggi = (...p) => readFileSync(join(REPO, 'tests', ...p), 'utf8');
  assert.match(leggi('helpers', 'server-finto.mjs'), /figlioDiProva\(\[SERVER\]/);
  assert.match(leggi('unit', 'cartelleTemporaneeSiTolgono.test.mjs'), /figlioDiProva\(\[join\(RADICE, 'scripts', 'run-unit-tests\.mjs'\)\]/);
  for (const f of ['server-finto.mjs', '../unit/cartelleTemporaneeSiTolgono.test.mjs', '../unit/processoUcciso.test.mjs']) {
    assert.doesNotMatch(leggi('helpers', f), /\bspawn\(/, f);
  }
});

test('la sentinella vede il lancio nudo nel codice e non quello scritto in un file di prova finto o in un commento', () => {
  const nudo = "spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);";
  assert.deepEqual(lanciNudi(`const a = 1;\n${nudo}\n`), [2]);
  assert.deepEqual(lanciNudi("const p = spawn(process.execPath, [\n  '--input-type=module', '-e', `x`]);"), [1]);
  assert.deepEqual(lanciNudi(`const RE = /['"\`]/;\nconst t = \`a \${{ b: '}' }.b} \`;\n${nudo}`), [3], 'dopo virgolette in una regex e un template');
  assert.deepEqual(lanciNudi(`const t = \`\${${nudo.slice(0, -1)}}\`;`), [1], 'dentro un `${…}` è codice');
  for (const finto of [`writeFileSync(f, ${JSON.stringify(nudo)});`, `const t = \`\n${nudo}\n\`;`, `// ${nudo}`, `/*\n${nudo}\n*/`,
    "spawn(process.execPath, [CANALE, 'aspetta']);"]) assert.deepEqual(lanciNudi(finto), [], finto);
});
