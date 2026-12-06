// Lo sguardo dal canale (#2506), la strada per cui un lavoro visibile arriva in revisione: si chiede solo da una cartella
// pulita, porta al server la punta, la consegna letta come alla messa in revisione e le prove, e scrive il compito che
// riceve; l'esito si registra col biglietto passato a mano e coi soli campi ammessi. Server finto.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { consegnaBuona, fileConsegna } from '../helpers/consegnaDiProva.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIGLIETTO = 'biglietto-di-prova-sguardo-2506';
const COMPITO = '# Lo sguardo\n\nIl compito scritto dal server.';

function fintoServer(reply) {
  const ricevuti = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let j = {};
      try { j = body ? JSON.parse(body) : {}; } catch (_) { /* lo dicono gli assert */ }
      ricevuti.push({ url: req.url, body: j });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, reply }));
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, ricevuti, port: srv.address().port })));
}

function ramo({ interfaccia = false } = {}) {
  const casa = cartellaTemporanea('filo-sguardo-canale-');
  const g = (...a) => execFileSync('git', a, { cwd: casa, encoding: 'utf8' }).trim();
  const scrivi = (f, t) => { mkdirSync(dirname(join(casa, f)), { recursive: true }); writeFileSync(join(casa, f), t); };
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't');
  scrivi('.gitignore', 'stato/\n');
  scrivi('src/conto.mjs', 'export const doppio = (n) => n;\n');
  g('add', '-A'); g('commit', '-qm', 'base');
  g('update-ref', 'refs/remotes/origin/main', 'main');
  g('checkout', '-qb', 'worker/2506');
  scrivi('src/conto.mjs', 'export const doppio = (n) => n * 2;\n');
  if (interfaccia) scrivi('src/pages/home/home.js', 'export const x = 1;\n');
  g('add', '-A'); g('commit', '-qm', 'lavoro');
  return { casa, g };
}

function schermata() {
  const d = cartellaTemporanea('filo-sguardo-shots-');
  writeFileSync(join(d, 'dopo.png'), 'png');
  return join(d, 'dopo.png');
}

function esegui(argv, port, casa) {
  return new Promise((r) => execFile(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), ...argv], {
    cwd: casa,
    env: { ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_TOOLS_ROOT: casa, FILO_NO_BEAT: '1', FILO_DISPATCH_STATE_DIR: join(casa, 'stato') },
  }, (err, so, se) => r({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') })));
}

const visibile = () => consegnaBuona({ classe: { valore: 'visibile', motivo: 'Si vede appena si apre la pagina.' }, provaTest: { app: { casi: [] } } });
const chiamate = (ricevuti) => ricevuti.filter((x) => String(x.url).includes('routineDeliver'));

test('con la cartella non pulita lo sguardo non si chiede e il server non viene chiamato', async () => {
  const { srv, ricevuti, port } = await fintoServer({ outcome: 'sguardo', sha: 'a'.repeat(40), compito: COMPITO });
  const { casa } = ramo();
  try {
    writeFileSync(join(casa, 'src', 'conto.mjs'), 'export const doppio = (n) => n * 3;\n');
    const r = await esegui(['sguardo', '--ticket', BIGLIETTO, '--consegna', fileConsegna(visibile()), '--schermate', schermata()], port, casa);
    assert.equal(r.code, 1);
    assert.match(r.se, /Non ho chiesto lo sguardo: vale per un commit/);
    assert.equal(chiamate(ricevuti).length, 0);
  } finally { srv.close(); togliCartella(casa); }
});

test('la consegna si legge come alla messa in revisione: un lavoro sull\'interfaccia senza elementi non va allo sguardo', async () => {
  const { srv, ricevuti, port } = await fintoServer({ outcome: 'sguardo', sha: 'a'.repeat(40), compito: COMPITO });
  const { casa } = ramo({ interfaccia: true });
  try {
    const r = await esegui(['sguardo', '--ticket', BIGLIETTO, '--consegna', fileConsegna(visibile()), '--schermate', schermata()], port, casa);
    assert.equal(r.code, 1);
    assert.match(r.se, /manca l'elenco degli elementi nuovi/);
    assert.equal(chiamate(ricevuti).length, 0);
  } finally { srv.close(); togliCartella(casa); }
});

test('una richiesta buona porta punta, consegna senza prova dei test, schermate e la riga dell\'esito; il compito finisce in un file', async () => {
  const { srv, ricevuti, port } = await fintoServer({ outcome: 'sguardo', sha: 'a'.repeat(40), codice: 'c'.repeat(18), no: 0, compito: COMPITO });
  const { casa, g } = ramo();
  const shot = schermata();
  try {
    const r = await esegui(['sguardo', '--ticket', BIGLIETTO, '--consegna', fileConsegna(visibile()), '--schermate', shot], port, casa);
    assert.equal(r.code, 0, r.se);
    const c = chiamate(ricevuti);
    assert.equal(c.length, 1);
    assert.equal(c[0].body.intent, 'sguardo');
    assert.equal(c[0].body.ticket, BIGLIETTO);
    const d = c[0].body.data;
    assert.equal(d.sha, g('rev-parse', 'HEAD'));
    assert.equal('provaTest' in d.consegna, false, 'lo sguardo non giudica la prova dei test nuovi');
    assert.equal(d.consegna.classe.valore, 'visibile');
    assert.deepEqual(d.schermate, [shot]);
    assert.match(d.comando, new RegExp(`^node "/[A-Za-z0-9._/-]{1,300}/scripts/routine-channel\\.mjs" sguardo-esito --ticket ${BIGLIETTO}$`));
    const file = (r.so.match(/sta in (\S+?sguardo\.md)/) || [])[1];
    assert.ok(file && existsSync(file), r.so);
    assert.equal(readFileSync(file, 'utf8'), `${COMPITO}\n`);
    assert.match(r.so, /subagent_type: routine-sguardo/);
  } finally { srv.close(); togliCartella(casa); }
});

test('l\'esito si registra col biglietto passato a mano e coi soli campi ammessi', async () => {
  const { srv, ricevuti, port } = await fintoServer({ outcome: 'no', sha: 'a'.repeat(40), no: 1, verifica: false });
  const { casa } = ramo();
  try {
    const estraneo = await esegui(['sguardo-esito', '--ticket', BIGLIETTO, '--codice', 'c'.repeat(18), '--esito', 'si', '--notes', 'x'], port, casa);
    assert.equal(estraneo.code, 1);
    assert.match(estraneo.se, /vuole solo --codice, --esito, --manca/);
    assert.equal(chiamate(ricevuti).length, 0);
    const r = await esegui(['sguardo-esito', '--ticket', BIGLIETTO, '--codice', 'c'.repeat(18), '--esito', 'no', '--manca', 'la schermata del menu'], port, casa);
    assert.equal(r.code, 0, r.se);
    const c = chiamate(ricevuti);
    assert.equal(c.length, 1);
    assert.equal(c[0].body.intent, 'esitoSguardo');
    assert.equal(c[0].body.ticket, BIGLIETTO);
    assert.deepEqual(c[0].body.data, { codice: 'c'.repeat(18), esito: 'no', manca: 'la schermata del menu' });
    assert.match(r.so, /dice no sul commit aaaaaaaaaaaa \(1 di 2\)/);
  } finally { srv.close(); togliCartella(casa); }
});
