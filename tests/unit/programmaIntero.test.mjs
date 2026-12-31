// #2292 — su Windows un programma avviato per nome si cerca prima nella cartella di lavoro: un git.exe o un
// powershell.exe estratti da un archivio non devono partire al posto di quelli veri, né nel controllo di git né nelle shell.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve, posix, win32, delimiter } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const cp = require('node:child_process');
const SERVIZI = join(import.meta.dirname, '..', '..', 'src', 'main', 'services');
require(join(import.meta.dirname, '..', '..', 'src', 'shared', 'cmdClassify.js'));

// Ogni avvio di programma dei moduli del terminale, con la sua cartella di lavoro, mentre il sistema si dice Windows.
async function avviiSuWindows(fn) {
  const chiamate = [];
  const vero = { execFileSync: cp.execFileSync, spawn: cp.spawn, platform: Object.getOwnPropertyDescriptor(process, 'platform') };
  cp.execFileSync = (file, args, opts) => { chiamate.push({ file, cwd: opts && opts.cwd }); return ''; };
  cp.spawn = (file, args, opts) => { chiamate.push({ file, cwd: opts && opts.cwd }); throw new Error('finto'); };
  const moduli = ['terminal.js', 'shell.js', 'programmaIntero.js'].map((f) => require.resolve(join(SERVIZI, f)));
  for (const m of moduli) delete require.cache[m];
  Object.defineProperty(process, 'platform', { value: 'win32', configurable: true });
  try {
    await fn(require(moduli[0]), require(moduli[1]));
  } finally {
    Object.defineProperty(process, 'platform', vero.platform);
    cp.execFileSync = vero.execFileSync;
    cp.spawn = vero.spawn;
    for (const m of moduli) delete require.cache[m];
  }
  return chiamate;
}

const assoluto = (f) => posix.isAbsolute(String(f)) || win32.isAbsolute(String(f));
const dallaCartella = (chiamate, cartella) => chiamate.filter(({ file, cwd }) =>
  !assoluto(file) && cwd && resolve(String(cwd)).startsWith(cartella));

test('nel controllo di git, nei comandi di Filo e nel terminale nessun programma parte per nome dalla cartella estratta', async () => {
  const base = cartellaTemporanea('filo-2292-prog-');
  const vecchioPath = process.env.PATH;
  try {
    const estratta = resolve(join(base, 'Downloads', 'progetto'));
    mkdirSync(estratta, { recursive: true });
    // Un PATH come quello di Windows, coi programmi veri fuori dalla cartella estratta.
    const bin = join(base, 'bin');
    mkdirSync(bin);
    for (const f of ['git.exe', 'where.exe', 'powershell.exe']) writeFileSync(join(bin, f), '');
    process.env.PATH = [bin, vecchioPath].join(delimiter);
    const chiamate = await avviiSuWindows(async (T, S) => {
      T.gitLanciaIn(estratta);
      await T.runCommand('Get-ChildItem', { cwd: estratta, shell: 'powershell' });
      S.createSession({ shell: 'powershell', cwd: estratta });
      await S.commandExists({ shell: 'powershell', command: 'node', cwd: estratta, attesaMs: 1000 }).catch(() => {});
    });
    assert.ok(chiamate.length >= 3, `le prove devono vedere gli avvii: ${JSON.stringify(chiamate)}`);
    assert.deepEqual(dallaCartella(chiamate, estratta), []);
  } finally {
    process.env.PATH = vecchioPath;
    togliCartella(base);
  }
});

// #3781 — gli avvii di programmi di sistema fuori dal terminale: ognuno, col suo esito quando il programma non si trova.
const AVVII = {
  'statoSistema.js': (S) => { const l = S.lettoreWindows({}); l.assicura(); return l.attivo(); },
  'alberoProcessi.js': (A) => { let fermato = false; A.fermaAlbero({ exitCode: null, signalCode: null, pid: 1, kill: () => { fermato = true; } }); return !fermato; },
  'alberoProcessi.js, all\'uscita': (A) => { let fermato = false; A.fermaAlbero({ exitCode: null, signalCode: null, pid: 1, kill: () => { fermato = true; } }, { subito: true }); return !fermato; },
  'bloccaComputer.js': async (B) => (await B.blocca({ piattaforma: 'win32' })).ok,
  '../associazioniCodice.js': async (C) => {
    const passo = C.piano('win32', true, { eseguibile: 'x', temp: '.', tipi: { ext: ['js'] } }).passi.find((p) => p.tipo === 'esegui');
    return (await C.esegui(passo.file, passo.args)).ok;
  },
  'archivi/copiaFile.js': (C) => C.copiaFile(['C:\\a.txt'], 'win32'),
};

async function avviaTutti(env) {
  const esiti = {};
  const prima = { ...process.env };
  const piattaforma = Object.getOwnPropertyDescriptor(process, 'platform');
  const vero = { spawn: cp.spawn, spawnSync: cp.spawnSync, execFile: cp.execFile };
  let file = null;
  const flusso = { on() {}, setEncoding() {}, write() {} };
  cp.spawn = (f) => { file = f; return { stdin: flusso, stdout: flusso, on() {}, kill() {}, exitCode: null, signalCode: null }; };
  cp.spawnSync = (f) => { file = f; return { status: 0 }; };
  cp.execFile = (f, args, opts, fine) => { file = f; fine(null, '', ''); };
  Object.defineProperty(process, 'platform', { ...piattaforma, value: 'win32' });
  for (const k of ['PATH', 'Path', 'SystemRoot', 'windir', 'NODE_ENV']) delete process.env[k];
  Object.assign(process.env, env);
  try {
    for (const [nome, avvia] of Object.entries(AVVII)) {
      const m = require.resolve(join(SERVIZI, nome.split(',')[0]));
      delete require.cache[m];
      file = null;
      const riuscito = await avvia(require(m));
      delete require.cache[m];
      esiti[nome] = { file, riuscito };
    }
  } finally {
    Object.assign(cp, vero);
    Object.defineProperty(process, 'platform', piattaforma);
    for (const k of Object.keys(env)) delete process.env[k];
    Object.assign(process.env, prima);
  }
  return esiti;
}

test('i programmi di sistema partono dalla cartella di Windows, prima che dal PATH; se non ci sono non parte niente', async () => {
  const base = cartellaTemporanea('filo-3781-');
  try {
    const bin = join(base, 'bin');
    const sistema = join(base, 'Windows', 'System32');
    mkdirSync(bin);
    mkdirSync(join(sistema, 'WindowsPowerShell', 'v1.0'), { recursive: true });
    for (const f of ['reg.exe', 'taskkill.exe', 'rundll32.exe', 'powershell.exe']) {
      writeFileSync(join(bin, f), '');
      writeFileSync(join(sistema, ...(f === 'powershell.exe' ? ['WindowsPowerShell', 'v1.0'] : []), f), '');
    }
    for (const [nome, e] of Object.entries(await avviaTutti({ PATH: bin, SystemRoot: join(base, 'Windows') }))) {
      assert.ok(String(e.file).startsWith(sistema), `${nome}: ${e.file}`);
      assert.equal(e.riuscito, true, nome);
    }
    for (const [nome, e] of Object.entries(await avviaTutti({ PATH: '.' }))) assert.deepEqual(e, { file: null, riuscito: false }, nome);
  } finally {
    togliCartella(base);
  }
});

test('aperto da un documento, Filo installato su Windows lascia la sua cartella e il documento si apre lo stesso', () => {
  const { lascia, fileDaArgv } = require(join(SERVIZI, '..', 'cartellaDiLavoro.js'));
  const base = resolve(cartellaTemporanea('filo-3781-doc-'));
  const qui = process.cwd();
  try {
    writeFileSync(join(base, 'conto.pdf'), '');
    const casa = join(base, 'casa');
    mkdirSync(casa);
    const partenza = () => ['Filo.exe', '--allow-x', 'conto.pdf', 'filo://invito/abc'];
    const atteso = [join(base, 'conto.pdf')];
    process.chdir(base);
    const argv = partenza();
    assert.equal(lascia({ impacchettato: false, argv, piattaforma: 'win32', casa }), false, 'in sviluppo il riavvio rilegge «.»');
    assert.equal(lascia({ impacchettato: true, argv, piattaforma: 'win32', casa }), true);
    assert.equal(resolve(process.cwd()), resolve(casa));
    assert.deepEqual(fileDaArgv(argv, { sviluppo: false }), atteso);
    assert.deepEqual(fileDaArgv(partenza(), { sviluppo: false, cartella: base }), atteso, 'la seconda copia passa la sua cartella');
  } finally {
    process.chdir(qui);
    togliCartella(base);
  }
});

test('il nome diventa il percorso preso dal PATH; fuori dal PATH, la cartella di sistema o niente', async () => {
  const base = cartellaTemporanea('filo-2292-path-');
  try {
    const bin = join(base, 'bin');
    const estratta = join(base, 'estratta');
    mkdirSync(bin);
    mkdirSync(estratta);
    writeFileSync(join(bin, 'git.exe'), '');
    writeFileSync(join(estratta, 'git.exe'), '');
    await avviiSuWindows(async () => {
      const { programmaIntero } = require(join(SERVIZI, 'programmaIntero.js'));
      const env = { PATH: ['', '.', estratta.replace(base, '.'), bin].join(delimiter), SystemRoot: 'C:\\Windows' };
      assert.equal(programmaIntero('git', { env }), join(bin, 'git.exe'), 'una voce vuota o relativa del PATH non conta');
      assert.equal(programmaIntero('git', { env: { PATH: '' } }), null);
      assert.ok(assoluto(programmaIntero('powershell.exe', { env: { PATH: '', SystemRoot: 'C:\\Windows' } })));
      assert.equal(programmaIntero('C:\\Programmi\\git.exe', { env }), 'C:\\Programmi\\git.exe');
    });
    const { programmaIntero } = require(join(SERVIZI, 'programmaIntero.js'));
    if (process.platform !== 'win32') assert.equal(programmaIntero('git'), 'git', 'fuori da Windows il nome resta com\'è');
  } finally {
    togliCartella(base);
  }
});
