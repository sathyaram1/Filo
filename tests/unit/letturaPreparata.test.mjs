// #3416: il fascicolo e la ricevuta della lettura del diff li prepara la consegna della verifica, non un comando del
// sotto-agente dopo il verdetto (il classificatore della modalità automatica lo negava). Il lettore legge il file e
// lancia solo il suo verdetto; la registrazione della critica accetta quella ricevuta. Regole: letturaDiff.test.mjs.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { FILE_DIFF, FILE_FASCICOLO, leggiRicevuta, letturaMancante } from '../../scripts/lib/lettura-diff.mjs';
import { cartellaConsegna } from '../../scripts/lib/consegna-file.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['FILO_TOOLS_ROOT', 'FILO_REPO_ROOT', 'FILO_DISPATCH_STATE_DIR'].includes(k)));

/** Un ramo di lavoro con un main da cui staccarsi (origin è il repo stesso) e lo stato locale della verifica. */
function ramoDiLavoro() {
  const casa = cartellaTemporanea('filo-lettura-preparata-');
  const g = (...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: casa, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const scrivi = (f, t) => { mkdirSync(dirname(resolve(casa, f)), { recursive: true }); writeFileSync(resolve(casa, f), t, 'utf8'); };
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
  scrivi('.gitignore', 'stato/\n.claude/\n');
  scrivi('src/riquadro.js', 'const fondo = (h) => h - 8;\n');
  g('add', '-A'); g('commit', '-qm', 'base');
  g('remote', 'add', 'origin', casa);
  g('checkout', '-q', '-b', 'worker/3416');
  scrivi('src/riquadro.js', 'const fondo = (h) => Math.max(0, h - 8);\n');
  scrivi('tests/unit/riquadro.test.mjs', "test('il riquadro resta dentro', () => {});\n");
  g('add', '-A'); g('commit', '-qm', 'lavoro');
  mkdirSync(resolve(casa, 'stato'), { recursive: true });
  writeFileSync(resolve(casa, 'stato', 'fid-3416.json'), JSON.stringify({
    id: 'fid-3416', branch: 'worker/3416', verifierVerdict: null, checkpoints: [{ sha: g('rev-parse', 'HEAD'), by: 'checkout' }],
  }), 'utf8');
  return { casa, g, scrivi };
}

function fintoServer() {
  const ricevuti = [];
  const srv = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(corpo); } catch (_) { /* non JSON */ }
      ricevuti.push({ url: req.url, body });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, ...(req.url.includes('routineDeliver') ? { reply: { outcome: 'pass' } } : {}) }));
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, ricevuti, port: srv.address().port })));
}

const registra = (casa, port, critica) => new Promise((r) => {
  execFile(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--record-verifier', 'fid-3416', critica], {
    env: {
      ...ENV, FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'),
      FILO_ROUTINES_ENABLED: '1', FILO_ROUTINE_TICKET: 'biglietto-di-prova', FILO_ROUTINE_ROLE: 'verifier', FILO_NO_BEAT: '1',
    },
  }, (err, so, se) => r({ code: err ? (err.code ?? 1) : 0, out: String(so || '') + String(se || '') }));
});

test('la consegna della verifica piena prepara fascicolo e ricevuta; il lettore scrive solo il verdetto, e la critica passa', async (t) => {
  const { casa, g } = ramoDiLavoro();
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  const { srv, ricevuti, port } = await fintoServer();
  t.after(() => srv.close());
  Object.assign(process.env, { FILO_REPO_ROOT: casa, FILO_DISPATCH_STATE_DIR: join(casa, 'stato') });
  delete process.env.FILO_TOOLS_ROOT;
  const { emit } = await import('../../scripts/dispatch.mjs');
  let stampa = '';
  const w = process.stdout.write;
  process.stdout.write = (s) => { stampa += s; return true; };
  try {
    emit({ role: 'verifier', id: 'fid-3416', num: '#3416', branch: 'worker/3416' }, { feedback: { name: 'Il riquadro esce', text: 'Il riquadro della risposta esce dal fondo.' } });
  } finally { process.stdout.write = w; }
  const head = g('rev-parse', 'HEAD');

  const file = join(cartellaConsegna(casa), FILE_FASCICOLO);
  const out = JSON.parse(stampa);
  // Il ruolo di chi verifica è lungo: esce intero in un file, e in stampa resta il rimando.
  const ruolo = out.istruzioniFile ? readFileSync(out.istruzioniFile, 'utf8') : out.instructions;
  const blocco = /## La lettura del diff, già pronta([\s\S]*)$/.exec(ruolo);
  assert.ok(blocco, 'il ruolo di chi verifica porta il blocco della lettura già pronta');
  const prompt = (/\n> (.+)/.exec(blocco[1]) || [])[1] || '';
  assert.ok(prompt.includes(file), 'il prompt nomina il fascicolo');
  assert.match(prompt, /in sola lettura: non modifichi file e non fai commit/);
  assert.match(prompt, /scripts\/lettura-diff\.mjs" --verdetto …`/, 'l\'unica scrittura chiesta è il verdetto, col comando degli strumenti fissati');
  assert.doesNotMatch(prompt, /diventa il ruolo che ti stampa|Lancia `node/, 'il lettore non lancia niente per aprire la lettura');

  assert.ok(existsSync(file), 'il fascicolo c\'è prima che il lettore parta');
  const fascicolo = readFileSync(file, 'utf8');
  assert.match(fascicolo, /^# Ruolo: lettura del diff con la richiesta davanti/);
  assert.match(fascicolo, /## La richiesta[\s\S]*Il riquadro della risposta esce dal fondo\./);
  assert.match(fascicolo, /prove aggiunte 1 \(unit 1, spec 0\)/);
  assert.match(readFileSync(join(cartellaConsegna(casa), FILE_DIFF), 'utf8'), /Math\.max\(0, h - 8\)/);
  const ricevuta = leggiRicevuta(casa);
  assert.deepEqual([ricevuta.ramo, ricevuta.head, ricevuta.verdetto], ['worker/3416', head, undefined], 'ricevuta aperta dalla consegna, senza verdetto');
  assert.match(letturaMancante(casa, head), /non ha scritto il suo verdetto/, 'la ricevuta da sola non sblocca la critica');

  const critica = 'Provato il riquadro in fondo alla finestra: resta dentro.\nLettura del diff: prove aggiunte 1 (unit 1, spec 0), toccate 0, tolte 0. Allarga il manutentore: no. Il conto sta in un posto.';
  const fermo = await registra(casa, port, critica);
  assert.equal(fermo.code, 1, fermo.out);
  assert.ok(!ricevuti.some((x) => x.url.includes('routineDeliver')), 'senza il verdetto del lettore la critica non parte');

  const verdetto = spawnSync(process.execPath, [resolve(REPO, 'scripts', 'lettura-diff.mjs'), '--verdetto', 'no'], { env: { ...ENV, FILO_REPO_ROOT: casa }, encoding: 'utf8' });
  assert.equal(verdetto.status, 0, verdetto.stderr);
  assert.match(verdetto.stdout, /Verdetto della lettura scritto: no\. La registrazione della critica lo manda accanto al verdetto di chi verifica, che non cambia\./);
  const ok = await registra(casa, port, critica);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /verifica superata/);
  const consegna = ricevuti.find((x) => x.url.includes('routineDeliver'));
  const dati = (consegna.body && (consegna.body.data || consegna.body.dati || consegna.body)) || {};
  assert.deepEqual(dati.lettura, { verdetto: 'no', voci: [] }, 'la registrazione manda il verdetto della ricevuta preparata dalla consegna');
});

test('un fascicolo che non si prepara dice il perché al lettore, e una ricevuta vecchia non resta valida', (t) => {
  const casa = cartellaTemporanea('filo-lettura-non-preparata-');
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  const dir = cartellaConsegna(casa);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'lettura-richiesta.json'), JSON.stringify({ ramo: '', richiesta: 'esce dal fondo' }), 'utf8');
  writeFileSync(join(dir, 'lettura-fatta.json'), JSON.stringify({ ramo: '', head: 'a'.repeat(40), verdetto: 'no', voci: [] }), 'utf8');
  const r = spawnSync(process.execPath, [resolve(REPO, 'scripts', 'lettura-diff.mjs'), '--prepara'], { env: { ...ENV, FILO_REPO_ROOT: casa }, encoding: 'utf8' });
  assert.equal(r.status, 3, r.stderr);
  assert.match(readFileSync(join(dir, FILE_FASCICOLO), 'utf8'), /^La lettura non si può fare: .+È un guasto dell'ambiente/);
  assert.equal(leggiRicevuta(casa), null, 'la ricevuta di prima non vale per una lettura che non si è preparata');
});

test('chi verifica rifà il fascicolo senza vederne il diff', (t) => {
  const { casa, g } = ramoDiLavoro();
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  const dir = cartellaConsegna(casa);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'lettura-richiesta.json'), JSON.stringify({ ramo: 'worker/3416', richiesta: 'esce dal fondo' }), 'utf8');
  const r = spawnSync(process.execPath, [resolve(REPO, 'scripts', 'lettura-diff.mjs'), '--prepara'], { env: { ...ENV, FILO_REPO_ROOT: casa }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^Fascicolo della lettura pronto: .+lettura-fascicolo\.md\. Il diff non si stampa/);
  assert.doesNotMatch(r.stdout, /Math\.max|# Ruolo/, 'la stampa non porta né diff né ruolo del lettore');
  assert.equal(leggiRicevuta(casa).head, g('rev-parse', 'HEAD'));
});
