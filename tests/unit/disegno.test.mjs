// #3488: chi prende un primo lavoro riceve il passo di disegno già pronto (fascicolo e prompt per l'agente che scrive la
// pagina), se serve la consegna con `deliver pagina` prima del codice, e la pagina torna a chi riprende e a chi verifica, mai a
// chi riallinea. Il fascicolo lo prepara la consegna vera (emit); il canale parla con un server finto.

import '../helpers/senzaSessione.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { ruoloConsegnato } from '../helpers/ruoloConsegnato.mjs';
import '../../src/shared/consegna.js';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ruolo = (nome) => readFileSync(resolve(REPO, 'routines', 'roles', nome), 'utf8');

const CASA = cartellaTemporanea('filo-disegno-');
const g = (...a) => execFileSync('git', a, { cwd: CASA, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const salva = (f, t) => { writeFileSync(join(CASA, f), t); g('add', '-A'); g('commit', '-qm', f); };
g('init', '-q', '-b', 'main');
g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
salva('.gitignore', 'stato/\n.claude/\n');
g('remote', 'add', 'origin', CASA);
g('checkout', '-q', '-b', 'worker/3488');
g('fetch', '-q', 'origin');

Object.assign(process.env, {
  FILO_REPO_ROOT: CASA, FILO_DISPATCH_STATE_DIR: join(CASA, 'stato'), FILO_NO_BEAT: '1',
  CLAUDE_CONFIG_DIR: cartellaTemporanea('filo-claude-utente-'),
});
delete process.env.FILO_TOOLS_ROOT;
const { emit, buildPayload } = await import('../../scripts/dispatch.mjs');
const { cartellaConsegna } = await import('../../scripts/lib/consegna-file.mjs');
const { FILE_FASCICOLO_DISEGNO, FILE_PAGINA, passoDaPreparare } = await import('../../scripts/lib/dispatch-disegno.mjs');
const { commitGiaFatti } = await import('../../scripts/lib/piano-e-pagina.mjs');
const DIR = cartellaConsegna(CASA);
after(() => { togliCartella(DIR); togliCartella(CASA); });

const CODICE = 'a1b2c3d4e5f60718';
const PAGINA = '1. Vuole girare una foto storta.\n6. Un tasto Raddrizza, dietro il «+».';
const FEEDBACK = { name: 'Foto storte', text: 'Vorrei raddrizzare una foto', documents: [{ text: `Una spec allegata. ${'riga. '.repeat(6000)}FINE DELLA SPEC` }] };

function consegna(bucket, ctx) {
  let stampa = '';
  const vera = process.stdout.write;
  process.stdout.write = (s) => { stampa += s; return true; };
  try { emit(bucket, ctx); } finally { process.stdout.write = vera; }
  const out = JSON.parse(stampa);
  return { payload: out.payload, istruzioni: ruoloConsegnato(out) };
}
const primoLavoro = (ctx = {}) => consegna({ role: 'new-work', id: 'fid-3488', num: '#3488' }, { feedback: FEEDBACK, codiceBusta: CODICE, ...ctx });

test('un primo lavoro riceve il passo di disegno pronto: il prompt porta a un fascicolo con le istruzioni e la richiesta', () => {
  const { istruzioni, payload } = primoLavoro();
  const fascicolo = join(DIR, FILE_FASCICOLO_DISEGNO);
  assert.match(istruzioni, /## Prima del codice, la pagina di disegno/);
  assert.match(istruzioni, /## Il passo di disegno, già pronto/);
  assert.ok(istruzioni.includes(`> Leggi per intero il file \`${fascicolo}\``), 'il prompt da copiare nomina il fascicolo');
  assert.ok(istruzioni.includes(join(CASA, 'src', 'shared', 'capabilities.js')), 'e il manifesto del progetto su cui si lavora');
  assert.ok(istruzioni.includes(join(DIR, FILE_PAGINA)), 'e dove finisce la pagina');

  const testo = readFileSync(fascicolo, 'utf8');
  assert.ok(testo.startsWith('# Ruolo: passo di disegno'));
  assert.ok(testo.includes('10. Le scelte che non puoi prendere tu'), 'le istruzioni ci sono intere, inclusioni sciolte');
  assert.doesNotMatch(testo, /<!-- includi:/);
  assert.ok(testo.includes('Vorrei raddrizzare una foto'));
  assert.ok(testo.includes(CODICE), 'il codice della busta viaggia con la richiesta');
  // L'allegato lungo è uscito in un file: il fascicolo dice dove, e lì c'è fino in fondo. La richiesta è scritta in
  // JSON, che raddoppia le barre rovesciate di un percorso di Windows.
  const esterno = Object.values(payload.fileEsterni || {}).find((f) => testo.includes(JSON.stringify(f)));
  assert.ok(esterno, 'il fascicolo nomina il file dell\'allegato lungo');
  assert.ok(readFileSync(esterno, 'utf8').includes('FINE DELLA SPEC'));
});

test('la pagina già consegnata arriva a chi riprende, e il passo non si rifà', () => {
  writeFileSync(join(DIR, FILE_PAGINA), 'pagina di un altro lavoro');
  primoLavoro();
  assert.equal(existsSync(join(DIR, FILE_PAGINA)), false, 'una pagina rimasta da prima non passa per quella di questo lavoro');

  const { istruzioni, payload } = primoLavoro({ pagina: PAGINA });
  assert.equal(payload.pagina, PAGINA);
  assert.doesNotMatch(istruzioni, /## Il passo di disegno, già pronto/);
  assert.equal(existsSync(join(DIR, FILE_FASCICOLO_DISEGNO)), false);
});

test('correzioni, riallineamenti, verifica e controllo di sicurezza non la rifanno', () => {
  for (const r of ['fixer', 'verifier', 'secaudit', 'perizia', 'compito', 'risposta']) assert.equal(passoDaPreparare(r, {}), false, r);
  assert.equal(passoDaPreparare('new-work', { pagina: '  ' }), true);
  const riall = consegna({ role: 'fixer', id: 'fid-3488', num: '#3488', branch: 'worker/3488' }, { feedback: FEEDBACK, critique: 'riallinea', pagina: PAGINA });
  assert.doesNotMatch(riall.istruzioni, /passo di disegno, già pronto/);
  assert.equal('pagina' in riall.payload, false, 'chi riallinea non la riceve');
});

test('chi riprende e chi verifica ricevono la pagina, chi verifica anche le differenze dichiarate', () => {
  const scostamenti = [{ cosa: 'Il tasto sta in vista', perche: 'Dietro il «+» non si trovava' }];
  const b = { id: 'fid-3488', num: '#3488', branch: 'worker/3488' };
  const ctx = { feedback: FEEDBACK, pagina: PAGINA, scostamenti };
  const ripresa = buildPayload({ ...b, role: 'fixer' }, { ...ctx, ripresa: { domanda: 'a?', risposta: 'b' } });
  assert.equal(ripresa.pagina, PAGINA);
  assert.equal('scostamenti' in ripresa, false);
  const verifica = buildPayload({ ...b, role: 'verifier' }, ctx);
  assert.equal(verifica.pagina, PAGINA);
  assert.deepEqual(verifica.scostamenti, scostamenti);
  const audit = buildPayload({ ...b, role: 'secaudit' }, { ...ctx, diff: 'x' });
  assert.equal('pagina' in audit || 'scostamenti' in audit, false);
});

test('i quattro controlli stanno nel ruolo di chi lavora e in ogni verifica che legge la pagina', async () => {
  const { espandiInclusioni } = await import('../../scripts/lib/role-text.mjs');
  const controlli = ruolo('_controlli-pagina.md').trim();
  assert.ok(controlli.includes('payload.pagina') && controlli.includes('payload.scostamenti'));
  for (const f of ['resolver.md', 'verifier.md', 'verifier-corto.md']) {
    assert.ok(espandiInclusioni(ruolo(f), resolve(REPO, 'routines', 'roles')).includes(controlli), f);
  }
});

const esegui = (argv, port) => new Promise((r) => {
  execFile(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), 'deliver', 'b'.repeat(43), ...argv], {
    env: { ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_SERVER_CLONE: join(CASA, 'nessun-clone') },
  }, (err, so, se) => r({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') }));
});

test('deliver pagina manda la pagina intera e quanti commit ha già il ramo; storta non parte', async (t) => {
  const ricevuti = [];
  const srv = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => { ricevuti.push({ url: req.url, body: JSON.parse(corpo || '{}') }); res.setHeader('Content-Type', 'application/json'); res.end('{"ok":true}'); });
  });
  await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
  t.after(() => srv.close());
  const { port } = srv.address();
  const file = join(cartellaTemporanea('filo-pagina-'), 'pagina.md');
  t.after(() => togliCartella(dirname(file)));

  writeFileSync(file, PAGINA);
  const consegne = () => ricevuti.filter((x) => x.url.includes('routineDeliver')).map((x) => x.body);
  let r = await esegui(['pagina', '--pagina', file], port);
  assert.equal(r.code, 0, r.se);
  assert.equal(consegne()[0].intent, 'pagina');
  assert.deepEqual(consegne()[0].data, { pagina: PAGINA, commitPrima: 0, contratto: globalThis.SN_CONSEGNA.CONTRATTO });

  salva('codice.js', 'const x = 1;\n');
  r = await esegui(['pagina', '--pagina', file], port);
  assert.equal(consegne()[1].data.commitPrima, 1, 'dopo il primo commit di codice il numero lo dice');

  assert.match((await esegui(['pagina', '--pagina', file, '--notes', 'x'], port)).se, /vuole solo --pagina/);
  assert.match((await esegui(['note', '--notes', 'x', '--pagina', file], port)).se, /--pagina vale solo con deliver pagina/);
  assert.match((await esegui(['pagina', '--pagina'], port)).se, /--pagina vuole il percorso di un file .*\.md/);
  writeFileSync(file, ' \n');
  assert.match((await esegui(['pagina', '--pagina', file], port)).se, /La pagina in .* è vuota/);
  assert.equal(consegne().length, 2, 'niente di storto è arrivato al server');
});

test('i commit già fatti contano anche il clone del server, solo se sta sullo stesso ramo', (t) => {
  const server = cartellaTemporanea('filo-server-finto-');
  t.after(() => togliCartella(server));
  const s = (...a) => execFileSync('git', a, { cwd: server, stdio: 'ignore' });
  s('clone', '-q', CASA, '.');
  s('config', 'user.email', 't@t'); s('config', 'user.name', 't'); s('config', 'commit.gpgsign', 'false');
  s('checkout', '-q', '-B', 'worker/3488', 'origin/main');
  s('commit', '--allow-empty', '-qm', 'server');
  const app = commitGiaFatti(CASA);
  assert.equal(commitGiaFatti(CASA, server), app + 1);
  s('checkout', '-q', '-b', 'altro');
  assert.equal(commitGiaFatti(CASA, server), app);
  assert.equal(commitGiaFatti(join(CASA, 'che-non-c-e')), null, 'un numero che non si sa non è zero');
});

test('nella consegna uno scostamento dichiarato porta dove e perché', () => {
  createRequire(import.meta.url)('../../src/shared/consegna.js');
  const { validaConsegna } = globalThis.SN_CONSEGNA;
  const diScostamenti = (scostamenti) => validaConsegna({ scostamenti }).filter((m) => m.includes('scostament'));
  assert.deepEqual(diScostamenti([{ cosa: 'Il tasto sta in vista', perche: 'Dietro il «+» non si trovava' }]), []);
  assert.deepEqual(diScostamenti(undefined), []);
  assert.match(diScostamenti([{ cosa: 'Il tasto', perche: 'boh' }])[0], /scostamento 1: manca il motivo/);
  assert.match(diScostamenti([{ perche: 'Dietro il «+» non si trovava' }])[0], /scostamento 1: manca dove/);
  assert.match(diScostamenti('tutto')[0], /è un elenco/);
});
