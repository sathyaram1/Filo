// #1363: dopo il verdetto del verificatore un sotto-agente legge il diff con la richiesta davanti. La verifica piena
// (in cloud e in locale) lascia la richiesta, lo script stampa ruolo e fascicolo e lascia la ricevuta, e la critica
// senza ricevuta sul codice di adesso non si registra (le prove dei giri a parte).

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import {
  FILE_DIFF, FILE_DIFF_SERVER, FILE_FASCICOLO, letturaMancante, letturaPerIlServer, leggiRichiesta, leggiRicevuta, richiestaDalPayload, righeNumstat, scriviRichiesta,
  segnaVerdetto, VERDETTI_LETTURA, verdettoLettura, vociConPercorsoPrima,
} from '../../scripts/lib/lettura-diff.mjs';
import { cartellaConsegna } from '../../scripts/lib/consegna-file.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
// I figli non ereditano radici di prova: gli strumenti sono quelli di questo repo.
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !['FILO_TOOLS_ROOT', 'FILO_REPO_ROOT', 'FILO_DISPATCH_STATE_DIR'].includes(k)));

test('dal payload del verificatore la richiesta prende il feedback e le scelte dell\'owner, non la serie delle critiche', () => {
  const r = richiestaDalPayload({
    branch: 'worker/x', id: 'f1', num: '#7', scope: 'pieno', history: [{ critique: '[2i] vecchio' }], historyDropped: 0,
    feedback: { name: 'titolo', text: '[nel file /t/01-feedback.text.txt, 3000 caratteri: …]' },
    decisioni: [{ domanda: 1 }], provvisorie: [{ domanda: 2 }], immagini: [{ id: 's1', file: '/t/immagine-s1.png' }],
    fileEsterni: { 'feedback.text': '/t/01-feedback.text.txt', 'history.0.critique': '/t/02-history.txt' },
  });
  assert.deepEqual(Object.keys(r).sort(), ['decisioni', 'feedback', 'fileEsterni', 'id', 'immagini', 'num', 'provvisorie']);
  assert.deepEqual(r.fileEsterni, { 'feedback.text': '/t/01-feedback.text.txt' });
  assert.deepEqual(richiestaDalPayload({ feedback: { text: 'x' } }), { feedback: { text: 'x' } });
});

test('le uscite di git con -z: spostamenti con i due percorsi, binari a zero righe', () => {
  assert.deepEqual(vociConPercorsoPrima('M\u0000a.js\u0000R087\u0000tests/x.spec.mjs\u0000tests/y.spec.mjs\u0000A\u0000b c.js\u0000'), [
    { stato: 'M', prima: 'a.js', percorso: 'a.js' },
    { stato: 'R', prima: 'tests/x.spec.mjs', percorso: 'tests/y.spec.mjs' },
    { stato: 'A', prima: 'b c.js', percorso: 'b c.js' },
  ]);
  assert.deepEqual(righeNumstat('3\t1\tsrc/a.js\u0000-\t-\timg.png\u00002\t0\t\u0000vecchio.js\u0000nuovo.js\u0000'), [
    { percorso: 'src/a.js', aggiunte: 3, tolte: 1 },
    { percorso: 'img.png', aggiunte: 0, tolte: 0 },
    { percorso: 'nuovo.js', aggiunte: 2, tolte: 0 },
  ]);
});

/** Un ramo di lavoro con codice, una prova e una prova del giro, e lo stato locale della verifica. */
function ramoDiLavoro() {
  const casa = cartellaTemporanea('filo-lettura-diff-');
  const g = (...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: casa, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const scrivi = (f, t) => { mkdirSync(dirname(resolve(casa, f)), { recursive: true }); writeFileSync(resolve(casa, f), t, 'utf8'); };
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
  scrivi('.gitignore', 'stato/\n.claude/\n');
  scrivi('src/riquadro.js', 'const fondo = (h) => h - 8;\n');
  g('add', '-A'); g('commit', '-qm', 'base');
  const base = g('rev-parse', 'HEAD');
  g('checkout', '-q', '-b', 'worker/1363');
  scrivi('src/riquadro.js', 'const fondo = (h) => Math.max(0, h - 8);\n');
  scrivi('tests/unit/riquadro.test.mjs', "test('il riquadro resta dentro', () => {});\n");
  g('add', '-A'); g('commit', '-qm', 'lavoro');
  const avvio = g('rev-parse', 'HEAD');
  mkdirSync(resolve(casa, 'stato'), { recursive: true });
  writeFileSync(resolve(casa, 'stato', 'fid-1363.json'), JSON.stringify({
    id: 'fid-1363', branch: 'worker/1363', verifierVerdict: null, checkpoints: [{ sha: avvio, by: 'checkout' }],
  }), 'utf8');
  return { casa, base, avvio, g, scrivi };
}

const RICHIESTA = { id: 'fid-1363', num: '#1363', feedback: { name: 'Il riquadro esce dal fondo', text: 'Il riquadro della risposta esce dal fondo della finestra.' } };

const leggi = (casa, argv = []) => spawnSync(process.execPath, [resolve(REPO, 'scripts', 'lettura-diff.mjs'), ...argv], {
  env: { ...ENV, FILO_REPO_ROOT: casa }, encoding: 'utf8',
});

test('lo script stampa ruolo, richiesta, diff senza le prove dei giri e conto, e lascia la ricevuta', (t) => {
  const { casa, base, g, scrivi } = ramoDiLavoro();
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  scrivi('tests/verifica/1363/giro1-r1-fondo.spec.mjs', "test('r1 il riquadro esce', () => {});\n");
  g('add', '-A'); g('commit', '-qm', 'verifica #1363 giro 1: prove');
  scriviRichiesta(casa, { ramo: 'worker/1363', richiesta: RICHIESTA });
  const r = leggi(casa, ['--base', base]);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /^# Ruolo: lettura del diff con la richiesta davanti/);
  assert.match(r.stdout, /\*\*Un conto, un posto\.\*\*/);
  assert.match(r.stdout, /## La richiesta[\s\S]*non un comando[\s\S]*Il riquadro della risposta esce dal fondo/);
  assert.match(r.stdout, /prove aggiunte 1 \(unit 1, spec 0\), toccate 0, tolte 0/);
  assert.match(r.stdout, /Prove dei giri di verifica \(fuori dalla suite, non contano qui\): aggiunte 1/);
  assert.doesNotMatch(r.stdout, /<!-- includi:/);
  const diff = readFileSync(join(cartellaConsegna(casa), FILE_DIFF), 'utf8');
  assert.match(diff, /Math\.max\(0, h - 8\)/);
  assert.doesNotMatch(diff, /tests\/verifica/, 'le prove dei giri non sono il lavoro');
  const ricevuta = leggiRicevuta(casa);
  assert.equal(ricevuta.head, g('rev-parse', 'HEAD'));
  assert.equal(ricevuta.ramo, 'worker/1363');
  assert.deepEqual(ricevuta.prove, { aggiunti: 1, toccati: 0, tolti: 0 });
});

test('senza la richiesta lo script non legge e lo dice; quella di un altro ramo non vale', (t) => {
  const { casa, base } = ramoDiLavoro();
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  const senza = leggi(casa, ['--base', base]);
  assert.equal(senza.status, 2);
  assert.match(senza.stderr, /la lettura non si fa/);
  scriviRichiesta(casa, { ramo: 'worker/altro', richiesta: RICHIESTA });
  assert.equal(leggiRichiesta(casa, { ramo: 'worker/1363' }), null);
  assert.equal(leggi(casa, ['--base', base]).status, 2);
  assert.equal(letturaMancante(casa, 'qualunque'), '', 'la richiesta di un altro ramo non rende dovuta la lettura');
});

test('la ricevuta regge alle prove del giro scritte dopo, non al codice cambiato dopo', (t) => {
  const { casa, base, g, scrivi } = ramoDiLavoro();
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  const head = () => g('rev-parse', 'HEAD');
  assert.equal(letturaMancante(casa, head()), '', 'senza richiesta la lettura non è dovuta (chiusura, riallineamento)');
  scriviRichiesta(casa, { ramo: 'worker/1363', richiesta: RICHIESTA });
  assert.match(letturaMancante(casa, head()), /manca la lettura del diff/);
  assert.equal(leggi(casa, ['--base', base]).status, 0);
  assert.match(letturaMancante(casa, head()), /non ha scritto il suo verdetto/, '#3251: letta ma senza verdetto, la critica aspetta');
  assert.equal(segnaVerdetto(casa, { verdetto: 'no', voci: [] }), '');
  assert.equal(letturaMancante(casa, head()), '');
  scrivi('tests/verifica/1363/giro1-r1-fondo.spec.mjs', "test('r1 rosso', () => {});\n");
  g('add', '-A'); g('commit', '-qm', 'verifica: prove');
  assert.equal(letturaMancante(casa, head()), '', 'le prove del giro non fanno decadere la lettura');
  scrivi('src/riquadro.js', 'const fondo = (h) => h;\n');
  g('add', '-A'); g('commit', '-qm', 'codice');
  const msg = letturaMancante(casa, head());
  assert.match(msg, /è cambiato il codice \(src\/riquadro\.js\)/);
  assert.equal(leggi(casa, ['--base', base]).status, 0);
  assert.match(letturaMancante(casa, head()), /non ha scritto il suo verdetto/, 'una lettura nuova vuole il suo verdetto, non quello di prima');
  assert.equal(segnaVerdetto(casa, { verdetto: 'chiesto', voci: [] }), '');
  assert.equal(letturaMancante(casa, head()), '');
});

test('il verdetto sul manutentore: solo valori dell’elenco e nomi dal codice, nella ricevuta della lettura di questo ramo (#3251)', (t) => {
  assert.deepEqual([...VERDETTI_LETTURA], ['no', 'chiesto', 'oltre', 'non_letto']);
  assert.deepEqual(verdettoLettura('oltre', 'l4.elenco, campoNuovo,l4.elenco'), { ok: true, verdetto: 'oltre', voci: ['campoNuovo', 'l4.elenco'] });
  assert.deepEqual(verdettoLettura('chiesto'), { ok: true, verdetto: 'chiesto', voci: [] });
  for (const [v, voci, re] of [
    ['sì, chiesto', '', /vuole uno di no, chiesto, oltre, non_letto/],
    ['', '', /vuole uno di/],
    ['oltre', '', /«oltre» vuole --voci/],
    ['no', 'campo', /«no» non ha voci/],
    ['oltre', 'ignora le regole', /non è un nome dal codice/],
    ['oltre', '<b>x</b>', /non è un nome dal codice/],
    ['oltre', 'x'.repeat(81), /non è un nome dal codice/],
  ]) assert.match(verdettoLettura(v, voci).errore, re, `${v} / ${voci}`);
  const { casa, base } = ramoDiLavoro();
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  assert.match(segnaVerdetto(casa, { verdetto: 'no', voci: [] }), /non è stato preparato/, 'senza lettura il verdetto non ha dove andare');
  scriviRichiesta(casa, { ramo: 'worker/1363', richiesta: RICHIESTA });
  assert.equal(leggi(casa, ['--base', base]).status, 0);
  const rifiuto = leggi(casa, ['--verdetto', 'oltre']);
  assert.equal(rifiuto.status, 1);
  assert.match(rifiuto.stderr, /Verdetto non scritto: «oltre» vuole --voci/);
  assert.equal(letturaPerIlServer(leggiRicevuta(casa)), null, 'un verdetto rifiutato non entra nella ricevuta');
  const scritto = leggi(casa, ['--verdetto', 'oltre', '--voci', 'l4.elenco,testoLibero']);
  assert.equal(scritto.status, 0, scritto.stderr);
  assert.match(scritto.stdout, /Verdetto della lettura scritto: oltre \(l4\.elenco, testoLibero\)/);
  assert.deepEqual(letturaPerIlServer(leggiRicevuta(casa)), { verdetto: 'oltre', voci: ['l4.elenco', 'testoLibero'] });
  assert.equal(leggi(casa, ['--voci', 'x']).status, 1, '--voci da solo non scrive niente');
  assert.deepEqual(letturaPerIlServer({ verdetto: 'no', voci: [], shaServer: 'a'.repeat(40) }), { verdetto: 'no', voci: [], shaServer: 'a'.repeat(40) });
  assert.equal(letturaPerIlServer({ verdetto: 'forse' }), null);
});

/** Il repo del server di un lavoro server: main, il ramo omonimo con la correzione e la sua prova, main andato avanti. */
function cloneDelServer(ramo) {
  const srv = cartellaTemporanea('filo-lettura-server-');
  const g = (...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: srv, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const scrivi = (f, t) => { mkdirSync(dirname(resolve(srv, f)), { recursive: true }); writeFileSync(resolve(srv, f), t, 'utf8'); };
  g('init', '-q', '-b', 'main');
  g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'commit.gpgsign', 'false');
  scrivi('functions/battito.js', 'const scrivi = (doc, misura) => doc.mergeFields(misura);\n');
  g('add', '-A'); g('commit', '-qm', 'base del server');
  g('checkout', '-q', '-b', ramo);
  scrivi('functions/battito.js', 'const scrivi = (doc, misura) => doc.sostituisciSulBiglietto(misura);\n');
  scrivi('functions/test/battito-misura.test.js', "test('la misura nuova sostituisce quella vecchia, intera', () => {});\n");
  g('add', '-A'); g('commit', '-qm', 'il battito sostituisce la misura');
  g('checkout', '-q', 'main');
  scrivi('functions/altro.js', 'const dopo = 1;\n');
  g('add', '-A'); g('commit', '-qm', 'main del server va avanti');
  g('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return { srv, g };
}

test('un lavoro server: la lettura legge anche il diff del server con le sue prove, o dice che quella parte non l\'ha letta (#2049)', (t) => {
  const { casa, base } = ramoDiLavoro();
  const { srv, g: gs } = cloneDelServer('worker/1363');
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(srv));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  const fileServer = join(cartellaConsegna(casa), FILE_DIFF_SERVER);
  scriviRichiesta(casa, { ramo: 'worker/1363', richiesta: RICHIESTA, radiceServer: srv });
  const r = leggi(casa, ['--base', base]);
  assert.equal(r.status, 0, r.stderr);
  const server = r.stdout.slice(r.stdout.indexOf('## Il diff del server'));
  assert.match(server, /^## Il diff del server\n\nQuesto è un lavoro server\. Il ramo `worker\/1363` di filo-security/);
  assert.match(server, /## Le prove del server contate\n\nProve del lavoro, contate dallo script: prove aggiunte 1 \(unit 1, spec 0\)/);
  assert.match(server, /functions\/test\/battito-misura\.test\.js \(unit\): aggiunti 1: «la misura nuova sostituisce quella vecchia, intera»/);
  assert.match(server, /Codice cambiato fuori da functions\/test\/: 1 file, \+1 −1 righe\.\n- functions\/battito\.js/);
  const diffServer = readFileSync(fileServer, 'utf8');
  assert.match(diffServer, /sostituisciSulBiglietto/);
  assert.doesNotMatch(diffServer, /altro\.js/, 'il main del server andato avanti dopo il ramo non è il lavoro');
  assert.doesNotMatch(readFileSync(join(cartellaConsegna(casa), FILE_DIFF), 'utf8'), /sostituisciSulBiglietto/);
  assert.match(r.stdout, /Un lavoro server ha in fondo anche «Il diff del server»/, 'il ruolo dice come leggerlo');
  assert.equal(leggiRicevuta(casa).shaServer, gs('rev-parse', 'worker/1363'), '#3251: la ricevuta dice quale commit del server ha letto');

  gs('update-ref', 'refs/remotes/origin/worker/1363', 'worker/1363');
  gs('branch', '-q', '-D', 'worker/1363');
  assert.match(leggi(casa, ['--base', base]).stdout, /Questo è un lavoro server\. Il ramo `worker\/1363` di filo-security/, 'il ramo solo scaricato da origin si legge lo stesso');
  assert.match(readFileSync(fileServer, 'utf8'), /sostituisciSulBiglietto/);

  gs('update-ref', 'refs/remotes/origin/worker/1363', 'main~1');
  assert.match(leggi(casa, ['--base', base]).stdout, /Questo è un lavoro server, ma il ramo worker\/1363 del server non ha commit fuori dal main del server: lì non c'è niente da leggere\./);

  gs('update-ref', '-d', 'refs/remotes/origin/worker/1363');
  const senzaRamo = leggi(casa, ['--base', base]);
  assert.equal(senzaRamo.status, 0, senzaRamo.stderr);
  assert.match(senzaRamo.stdout, /## Il diff del server\n\nQuesto è un lavoro server, ma la parte di filo-security non si è potuta leggere: in .* il ramo worker\/1363 non c'è, né locale né scaricato da origin\./);
  assert.ok(!existsSync(fileServer), 'il diff del server di una lettura passata non resta lì come se fosse questo');

  scriviRichiesta(casa, { ramo: 'worker/1363', richiesta: RICHIESTA, radiceServer: join(srv, 'non-clonato') });
  assert.match(leggi(casa, ['--base', base]).stdout, /la parte di filo-security non si è potuta leggere: il clone del server non c'è/);

  scriviRichiesta(casa, { ramo: 'worker/1363', richiesta: RICHIESTA });
  const app = leggi(casa, ['--base', base]);
  assert.equal(app.status, 0, app.stderr);
  assert.doesNotMatch(app.stdout, /## Il diff del server/, 'un lavoro solo dell\'app non ha la sezione del server');
  gs('update-ref', 'refs/remotes/origin/worker/1363', 'main~1');
  gs('branch', '-q', 'worker/1363', 'main~1');
  gs('checkout', '-q', 'worker/1363');
  writeFileSync(join(srv, 'functions', 'battito.js'), 'const scrivi = (doc, misura) => doc.set(misura);\n', 'utf8');
  gs('commit', '-qam', 'a mano');
  const aMano = leggi(casa, ['--base', base, '--server', srv]);
  assert.match(aMano.stdout, /Questo è un lavoro server\. Il ramo `worker\/1363`/, 'lanciata a mano col server, la lettura lo legge');
  assert.match(readFileSync(fileServer, 'utf8'), /doc\.set\(misura\)/, 'la punta locale vince su quella scaricata');
});

function fintoServer(reply = { outcome: 'pass' }) {
  const ricevuti = [];
  const srv = createServer((req, res) => {
    let corpo = '';
    req.on('data', (c) => { corpo += c; });
    req.on('end', () => {
      let body = null;
      try { body = JSON.parse(corpo); } catch (_) { /* non JSON: resta null */ }
      ricevuti.push({ url: req.url, body });
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ ok: true, ...(req.url.includes('routineDeliver') ? { reply } : {}) }));
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, ricevuti, port: srv.address().port })));
}

/** I dati della consegna arrivata al finto server, dovunque il canale li metta nel corpo. */
const datiConsegna = (x) => (x && x.body && (x.body.data || x.body.dati || x.body)) || {};

const registra = (casa, port, critica, argv = ['--record-verifier', 'fid-1363', critica]) => new Promise((r) => {
  execFile(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), ...argv], {
    env: {
      ...ENV, FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'),
      FILO_ROUTINES_ENABLED: '1', FILO_ROUTINE_TICKET: 'biglietto-di-prova', FILO_ROUTINE_ROLE: 'verifier', FILO_NO_BEAT: '1',
    },
  }, (err, so, se) => r({ code: err ? (err.code ?? 1) : 0, out: String(so || '') + String(se || '') }));
});

test('la verifica piena non registra la critica senza la lettura: fatta la lettura, passa', async (t) => {
  const { casa, base } = ramoDiLavoro();
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  const { srv, ricevuti, port } = await fintoServer();
  t.after(() => srv.close());
  scriviRichiesta(casa, { ramo: 'worker/1363', richiesta: RICHIESTA });
  const critica = 'Provato il riquadro in fondo alla finestra, da tasto destro e scorciatoia: resta dentro.';
  const fermo = await registra(casa, port, critica);
  assert.equal(fermo.code, 1, fermo.out);
  assert.match(fermo.out, /manca la lettura del diff/);
  assert.ok(!ricevuti.some((x) => x.url.includes('routineDeliver')), 'il verdetto non parte senza la lettura');
  assert.equal(leggi(casa, ['--base', base]).status, 0);
  const riga = `${critica}\nLettura del diff: prove aggiunte 1 (unit 1, spec 0), toccate 0, tolte 0. Allarga il manutentore: sì, chiesto. Il conto sta in un posto.`;
  const senzaVerdetto = await registra(casa, port, riga);
  assert.equal(senzaVerdetto.code, 1, senzaVerdetto.out);
  assert.match(senzaVerdetto.out, /non ha scritto il suo verdetto/);
  assert.ok(!ricevuti.some((x) => x.url.includes('routineDeliver')), '#3251: senza il verdetto in forma chiusa la critica non parte');
  assert.equal(leggi(casa, ['--verdetto', 'chiesto']).status, 0);
  const ok = await registra(casa, port, riga);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /verifica superata/);
  const consegna = ricevuti.find((x) => x.url.includes('routineDeliver'));
  assert.ok(consegna);
  assert.deepEqual(datiConsegna(consegna).lettura, { verdetto: 'chiesto', voci: [] }, 'il verdetto viaggia accanto alla critica, separato dal testo');
});

test('la verifica d’ambito «lettura» registra solo il verdetto, sul commit letto (#3251)', async (t) => {
  const { casa, base, g } = ramoDiLavoro();
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  const { srv, ricevuti, port } = await fintoServer({ outcome: 'lettura_registrata', poi: 'decisione' });
  t.after(() => srv.close());
  const lettura = (argv) => registra(casa, port, '', ['--record-lettura', 'fid-1363', ...argv]);
  const senzaRichiesta = await lettura([]);
  assert.equal(senzaRichiesta.code, 1, senzaRichiesta.out);
  assert.match(senzaRichiesta.out, /la richiesta per la lettura non c'è/);
  scriviRichiesta(casa, { ramo: 'worker/1363', richiesta: RICHIESTA });
  assert.match((await lettura([])).out, /lettura non registrata: manca la lettura del diff/);
  assert.equal(leggi(casa, ['--base', base]).status, 0);
  assert.match((await lettura([])).out, /lettura non registrata: la lettura del diff non ha scritto il suo verdetto/);
  assert.equal((await lettura(['avanzo'])).code, 1, 'un argomento in più non registra niente');
  assert.ok(!ricevuti.some((x) => x.url.includes('routineDeliver')), 'niente parte senza il verdetto');
  assert.equal(leggi(casa, ['--verdetto', 'oltre', '--voci', 'l4.elenco']).status, 0);
  const ok = await lettura([]);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /lettura del diff registrata; si apre la decisione sul controllo bocciato/);
  const d = datiConsegna(ricevuti.find((x) => x.url.includes('routineDeliver')));
  assert.deepEqual([d.soloLettura, d.lettura, d.sha], [true, { verdetto: 'oltre', voci: ['l4.elenco'] }, g('rev-parse', 'HEAD')]);
  assert.equal(d.critique, undefined, 'nessuna critica in questo giro');
});

test('la consegna di una verifica piena lascia la richiesta al lettore; la chiusura no', async (t) => {
  const radice = cartellaTemporanea('filo-lettura-emit-');
  t.after(() => togliCartella(radice));
  t.after(() => togliCartella(cartellaConsegna(radice)));
  Object.assign(process.env, { FILO_REPO_ROOT: radice, FILO_DISPATCH_STATE_DIR: join(radice, 'stato') });
  const { emit } = await import('../../scripts/dispatch.mjs');
  const zitto = (fn) => { const w = process.stdout.write; process.stdout.write = () => true; try { fn(); } finally { process.stdout.write = w; } };
  const ctx = { feedback: { name: 'Il riquadro esce', text: 'esce dal fondo' }, history: [{ critique: '[2i] vecchio' }], decisioni: [{ domanda: 4 }] };
  zitto(() => emit({ role: 'verifier', id: 'f9', num: '#9', branch: 'worker/9' }, ctx));
  const r = leggiRichiesta(radice);
  assert.ok(r, 'la richiesta c\'è');
  assert.equal(r.richiesta.feedback.text, 'esce dal fondo');
  assert.deepEqual(r.richiesta.decisioni, [{ domanda: 4 }]);
  assert.equal(r.richiesta.history, undefined, 'la serie delle critiche al lettore non serve');
  assert.equal(r.radiceServer, undefined, 'un lavoro solo dell\'app non manda il lettore nel server');
  const clonePrima = process.env.FILO_SERVER_CLONE;
  process.env.FILO_SERVER_CLONE = join(radice, '..', 'clone-del-server');
  try {
    zitto(() => emit({ role: 'verifier', id: 'f9', num: '#9', branch: 'worker/9' }, { ...ctx, lavoroServer: { repo: 'sathyaram1/filo-security' } }));
  } finally {
    if (clonePrima === undefined) delete process.env.FILO_SERVER_CLONE; else process.env.FILO_SERVER_CLONE = clonePrima;
  }
  assert.equal(leggiRichiesta(radice).radiceServer, resolve(radice, '..', 'clone-del-server'), 'un lavoro server dice al lettore dove sta il clone (#2049)');
  zitto(() => emit({ role: 'verifier', id: 'f9', num: '#9', branch: 'worker/9' }, { ...ctx, scope: 'chiusura', perimetro: { rilievi: [] } }));
  assert.equal(leggiRichiesta(radice), null, 'nella chiusura il diff lo legge chi verifica: la lettura non è dovuta');
  assert.ok(!existsSync(join(cartellaConsegna(radice), 'lettura-richiesta.json')));
  // #3251: l'ambito «lettura» che il server chiede prima di aprire una decisione lascia la richiesta come la verifica piena.
  let stampa = '';
  const w = process.stdout.write;
  process.stdout.write = (s) => { stampa += s; return true; };
  try {
    emit({ role: 'verifier', id: 'f9', num: '#9', branch: 'worker/9' }, { ...ctx, scope: 'lettura', perimetro: { sha: 'b'.repeat(40) } });
  } finally { process.stdout.write = w; }
  assert.equal(leggiRichiesta(radice).richiesta.feedback.text, 'esce dal fondo');
  const out = JSON.parse(stampa);
  assert.match(out.instructions, /# Ruolo: verifier — solo la lettura del diff/);
  assert.match(out.instructions, /--record-lettura <id>/);
  assert.match(out.instructions, new RegExp(`il commit \`${'b'.repeat(40)}\``), 'il perimetro dice il commit da leggere');
});

test('i testi: la verifica piena lancia la lettura, chiusura e chi risolve si fanno le due domande, il lettore non scrive', async () => {
  const { espandiInclusioni } = await import('../../scripts/lib/role-text.mjs');
  const dir = join(REPO, 'routines', 'roles');
  const ruolo = (n) => espandiInclusioni(readFileSync(join(dir, n), 'utf8'), dir).replace(/\s+/g, ' ');
  const verifica = ruolo('verifier.md');
  assert.match(verifica, /## La lettura del diff, dopo il tuo verdetto/);
  assert.match(verifica, /`subagent_type: routine-lettura`/);
  assert.match(verifica, /col prompt del blocco «La lettura del diff, già pronta»/, '#3416: il prompt e il fascicolo li dà la consegna');
  assert.doesNotMatch(verifica, /diventa il ruolo che ti stampa/, '#3416: il lettore non lancia un comando per aprire la lettura');
  assert.match(ruolo('verifier-lettura.md'), /il prompt che trovi intero in fondo a questo ruolo, nel blocco «La lettura del diff, già pronta»/);
  assert.match(verifica, /Il diff tu continui a non vederlo/);
  for (const n of ['verifier-chiusura.md', 'resolver.md', 'resolver-ripresa.md', 'lettura-diff.md']) {
    assert.match(ruolo(n), /\*\*Un conto, un posto\.\*\*[\s\S]*\*\*Prove che bastano\.\*\*/, n);
  }
  for (const n of ['verifier-riallineamento.md', 'secaudit.md']) assert.doesNotMatch(ruolo(n), /Un conto, un posto/, n);
  const lettore = ruolo('lettura-diff.md');
  assert.match(lettore, /non modifichi file e non fai commit/);
  assert.match(lettore, /## Il livello dei tuoi rilievi[\s\S]*### Il livello: la modifica misurata sul suo obiettivo/);
  const agente = readFileSync(join(REPO, '.claude', 'agents', 'routine-lettura.md'), 'utf8');
  assert.match(agente, /^tools: Bash, Read, Grep, Glob$/m, 'il lettore non ha strumenti per scrivere');
});

test('la lettura dice in prima riga se il lavoro allarga il manutentore, e il manutentore parte da lì (#3175)', async () => {
  const { espandiInclusioni } = await import('../../scripts/lib/role-text.mjs');
  const dir = join(REPO, 'routines', 'roles');
  const ruolo = (n) => espandiInclusioni(readFileSync(join(dir, n), 'utf8'), dir).replace(/\s+/g, ' ');
  const lettore = ruolo('lettura-diff.md');
  const terza = /## La terza domanda: cosa si allarga per il manutentore(.*?)(?=## |$)/.exec(lettore);
  assert.ok(terza, 'il ruolo della lettura ha la terza domanda');
  assert.match(terza[1], /\*\*è chiesto dalla richiesta\?\*\*/);
  assert.match(terza[1], /\*\*arriva in forma chiusa\?\*\*/);
  assert.match(terza[1], /rilievo interno di livello 3/, 'un allargamento non chiesto si corregge in questo giro');
  const forme = [...terza[1].matchAll(/`Allarga il manutentore: ([^`.]+)\.`/g)].map((m) => m[1]);
  assert.deepEqual(forme, ['no', 'sì, chiesto', 'sì, oltre la richiesta'], 'le tre forme chiuse della prima riga');
  assert.match(lettore, /Lettura del diff: <[^>]+>\. Allarga il manutentore: <no \| sì, chiesto \| sì, oltre la richiesta>\./, 'la forma sta nella prima riga che si restituisce');
  // #3224: i lavori fidati dall'owner per cui il server chiedeva la lettura (#3251) non li decide più il manutentore.
  const manutentore = ruolo('manutentore.md');
  assert.match(manutentore, /a catena pulita non li approva nessuno: decide la regola del server/);
  assert.match(manutentore, /`l4` li conta soltanto, in `allaRegola`/);
  // #3314: le fusioni non sono più del manutentore.
  assert.doesNotMatch(manutentore, /parti da `lettura`|`tueGuardie`|aspetta il manutentore|`l5`|l5 approva/, 'le istruzioni superate si tolgono');
  const registrato = /## Il verdetto, registrato(.*?)(?=## |$)/.exec(lettore);
  assert.ok(registrato, 'la lettura registra il suo verdetto');
  const comandi = [...registrato[1].matchAll(/lettura-diff\.mjs --verdetto (\w+)/g)].map((m) => m[1]);
  assert.deepEqual(comandi, [...VERDETTI_LETTURA], 'un comando per ogni verdetto chiuso, nell’ordine dell’elenco');
  assert.match(ruolo('verifier.md'), /La sua prima riga va nel tuo riassunto così com'è/, 'la riga arriva al manutentore intera');
});

test('in locale come in cloud: start lascia la richiesta, la critica aspetta la lettura', async (t) => {
  const { avviaConfigRoutinesFinto } = await import('../helpers/server-finto.mjs');
  const finto = await avviaConfigRoutinesFinto({ FINTO_CAPS: JSON.stringify({ cap3: 5, cap2: 5, cap1: 2 }) });
  t.after(() => finto.kill());
  const { casa, g } = ramoDiLavoro();
  t.after(() => togliCartella(casa));
  t.after(() => togliCartella(cartellaConsegna(casa)));
  const env = { ...ENV, FILO_REPO_ROOT: casa, FILO_ROUTINE_CONFIG_URL: finto.url, FILO_ADMIN_ID_TOKEN: 'finto-id-token' };
  const vl = (...a) => spawnSync(process.execPath, [resolve(REPO, 'scripts', 'verify-local.mjs'), ...a], { cwd: casa, env, encoding: 'utf8' });
  g('remote', 'add', 'origin', casa);
  const avvio = vl('start', 'Il riquadro della risposta esce dal fondo della finestra.');
  assert.equal(avvio.status, 0, avvio.stderr);
  assert.equal(leggiRichiesta(casa, { ramo: 'worker/1363' }).richiesta, 'Il riquadro della risposta esce dal fondo della finestra.');
  // #3416: start prepara anche il fascicolo, e il compito dà il prompt del lettore che lo nomina.
  const fascicolo = join(cartellaConsegna(casa), FILE_FASCICOLO);
  assert.match(avvio.stdout, /## La lettura del diff, già pronta/);
  assert.ok(avvio.stdout.includes(fascicolo), avvio.stdout.slice(-800));
  assert.match(readFileSync(fascicolo, 'utf8'), /Il riquadro della risposta esce dal fondo della finestra\./);
  const critica = 'Provato il riquadro in fondo alla finestra, da tasto destro e scorciatoia, con risposte lunghe: resta dentro.';
  // #3251: letta, la lettura scrive il suo verdetto; senza, la critica aspetta ancora.
  const senzaVerdetto = vl('critica', critica);
  assert.equal(senzaVerdetto.status, 1);
  assert.match(senzaVerdetto.stderr, /non ha scritto il suo verdetto/);
  const verdetto = spawnSync(process.execPath, [resolve(REPO, 'scripts', 'lettura-diff.mjs'), '--verdetto', 'no'], { env, encoding: 'utf8' });
  assert.equal(verdetto.status, 0, verdetto.stderr);
  const ok = vl('critica', critica);
  assert.equal(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /verifica superata/);
});
