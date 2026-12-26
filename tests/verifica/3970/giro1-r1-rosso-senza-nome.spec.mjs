// Verifica #3970, giro 1, rilievo 1: prove del server rosse per il ramo, con main verde, che la corsa non sa nominare o
// confrontare. La critica deve portarle al server come rosse; oggi parte come se fossero verdi.
import { test, expect } from './../../fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { provaDelServer } from '../../../scripts/lib/prove-del-server.mjs';
import { lavoroServer, proveServerPerIlVerdetto } from '../../../scripts/lib/registro-prove-server.mjs';

const RAMO = 'worker/w1';
const git = (dir, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: dir, encoding: 'utf8' }).trim();
const scrivi = (dir, rel, testo) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), testo); };
const salva = (dir, msg) => { git(dir, 'add', '-A'); git(dir, 'commit', '-q', '--no-verify', '-m', msg); };
const PROVA = "require('node:test').test('buona', () => {});\n";
// Come legge i nomi il server: file dal posto, titolo dalla riga «not ok».
const REGOLA = `const fileDi = (p) => p.slice(p.lastIndexOf('/functions/') + 1);
exports.rossiDalRegistro = (t) => [...t.matchAll(/^not ok \\d+ - (.*)\\n[\\s\\S]*?location: '(.*?):\\d+:\\d+'/gm)].map((m) => fileDi(m[2]) + ' › ' + m[1]);
exports.confrontaRossi = (ramo, main) => ({ nuovi: ramo.filter((x) => !main.includes(x)), ereditati: ramo.filter((x) => main.includes(x)) });
`;

/** Un lavoro server finto: main verde, sul ramo i file di `sulRamo`. Ritorna cosa porta la critica. */
function criticaCon(sulRamo, corri) {
  const base = cartellaTemporanea('filo-3970-g1-');
  try {
    const app = join(base, 'app');
    const clone = join(base, 'filo-security');
    mkdirSync(app); mkdirSync(clone);
    git(app, 'init', '-q', '-b', RAMO);
    scrivi(app, 'src/a.js', '1\n');
    salva(app, 'lavoro');
    git(app, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(clone, 'init', '-q', '-b', 'main');
    scrivi(clone, '.gitignore', 'node_modules\n');
    scrivi(clone, 'functions/package.json', JSON.stringify({ name: 'finto', scripts: { test: 'node --require ./test/fixtures/comune.js --test' }, engines: { node: process.versions.node.split('.')[0] } }));
    scrivi(clone, 'functions/src/routine/rossiEreditati.js', REGOLA);
    scrivi(clone, 'functions/tools/server-fondi.js', '');
    scrivi(clone, 'functions/test/fixtures/comune.js', '');
    scrivi(clone, 'functions/test/buona.test.js', PROVA);
    salva(clone, 'main');
    mkdirSync(join(clone, 'functions/node_modules'));
    git(clone, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
    git(clone, 'checkout', '-q', '-b', RAMO);
    for (const [f, t] of Object.entries(sulRamo)) scrivi(clone, `functions/${f}`, t);
    salva(clone, 'parte server');
    const lavoro = lavoroServer(app, { cartella: () => join(clone, 'functions'), marcatore: () => ({ principale: base }) });
    const punta = git(app, 'rev-parse', 'HEAD');
    const esito = provaDelServer({ root: app, app: punta, lavoro, ...(corri ? { corri } : {}) });
    const { campo } = proveServerPerIlVerdetto(app, punta, { lavoro }) || {};
    return { rosso: esito.rosso, testo: esito.testo, rossi: (campo && campo.rossi) || [] };
  } finally { togliCartella(base); }
}

test('r1 controllo: una prova che fallisce col suo nome arriva alla critica', () => {
  const c = criticaCon({ 'test/buona.test.js': "require('node:test').test('buona', () => { throw new Error('no'); });\n" });
  expect(c.rosso, c.testo).toBe(true);
  expect(c.rossi.length).toBe(1);
});

test('r1 il ramo rompe l’aiuto comune delle prove: rosse tutte, senza un nome nell’uscita', () => {
  const c = criticaCon({ 'test/fixtures/comune.js': "throw new Error('rotto dal ramo');\n" });
  expect(c.rosso, c.testo).toBe(true);
  expect(c.rossi.length).toBeGreaterThan(0);
});

test('r1 fallisce la chiusura del file di prova: il nome porta la cartella della copia, e il rosso passa per non ripetuto', () => {
  const c = criticaCon({ 'test/buona.test.js': `const t = require('node:test');\nt.after(() => { throw new Error('chiusura'); });\n${PROVA}` });
  expect(c.rosso, c.testo).toBe(true);
  expect(c.rossi.length).toBeGreaterThan(0);
});

test('r1 sul ramo le prove non finiscono mai, su main sì', () => {
  const c = criticaCon({ 'src/x.js': '' }, ({ dir }) => {
    if (git(dir, 'ls-files', 'functions/src/x.js')) throw new Error('npm test: ferma oltre 20 minuti');
    return { verde: true, uscita: '', errori: '' };
  });
  expect(c.rosso, c.testo).toBe(true);
  expect(c.rossi.length).toBeGreaterThan(0);
});
