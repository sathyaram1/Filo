// #3007: le corse del cancello che nessun lavoro aspetta le annulla un'azione accesa dal server, che ha Actions in sola
// lettura. Qui: solo corse vive di unit-fusione.yml, il force-cancel per quelle che non rispondono, il workflow stretto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { corseDa, delCancello, annullaUna, annullaCorse, apiDi, rigaDiEsito, rigaDiErrore, MAX_CORSE, CONTROLLI, WORKFLOW } from '../../scripts/annulla-corse-azione.mjs';

const WF = readFileSync(new URL('../../.github/workflows/annulla-corse.yml', import.meta.url), 'utf8');
const senzaCommenti = WF.split(/\r?\n/).filter((r) => !/^\s*#/.test(r)).join('\n');

/** Un GitHub finto: `corse` per numero; `cancel`/`force` dicono cosa fanno le due chiamate. */
function finto(corse, { cancel = 'annulla', force = 'annulla', lavori = 1, cancella = 'toglie' } = {}) {
  const chiamate = [];
  const api = async (metodo, percorso) => {
    chiamate.push(`${metodo} ${percorso}`);
    const m = /^actions\/runs\/(\d+)(?:\/(cancel|force-cancel|jobs))?$/.exec(percorso);
    const run = m && corse[m[1]];
    if (!run) return { status: 404, json: { message: 'Not Found' } };
    if (m[2] === 'jobs') return { status: 200, json: { total_count: lavori, jobs: Array.from({ length: lavori }, (_, i) => ({ id: i + 1 })) } };
    if (metodo === 'DELETE') {
      if (cancella === 'rifiuta') return { status: 403, json: { message: 'Resource not accessible by integration' } };
      if (cancella === 'github') return { status: 403, json: { message: 'Could not delete the workflow run' } };
      delete corse[m[1]];
      return { status: 204, json: null };
    }
    if (!m[2]) return { status: 200, json: Object.assign({}, run) };
    const cosa = m[2] === 'cancel' ? cancel : force;
    if (cosa === 'rifiuta') return { status: 409, json: { message: 'Cannot cancel' } };
    if (cosa === 'annulla') Object.assign(run, { status: 'completed', conclusion: 'cancelled' });
    return { status: 202, json: {} };
  };
  return { api, chiamate, attendi: async () => {} };
}

const viva = (extra = {}) => Object.assign({ path: WORKFLOW, event: 'repository_dispatch', status: 'queued', conclusion: null }, extra);

test('i numeri delle corse: solo numeri, senza doppioni, e quelle oltre il tetto dette, non perse in silenzio', () => {
  assert.deepEqual(corseDa('47900319795 47899476311'), { ids: ['47900319795', '47899476311'], scartati: [] });
  assert.deepEqual(corseDa(' 1,2  2\n3 ').ids, ['1', '2', '3']);
  const storti = corseDa('12 ; rm -rf / 0 -4 $(id) 1e3');
  assert.deepEqual(storti.ids, ['12']);
  assert.equal(storti.scartati.length, 8);
  assert.deepEqual(corseDa(''), { ids: [], scartati: [] });
  const tante = Array.from({ length: MAX_CORSE + 3 }, (_, i) => String(1000 + i)).join(' ');
  const r = corseDa(tante);
  assert.equal(r.ids.length, MAX_CORSE);
  assert.equal(r.scartati.length, 3);
  assert.match(r.scartati[0], /oltre le 10 di un giro, la riprende il prossimo/);
});

test('solo le corse del cancello: un numero sbagliato non annulla la suite né una spinta su un ramo', () => {
  assert.equal(delCancello(viva()).ok, true);
  assert.match(delCancello(viva({ path: '.github/workflows/suite.yml' })).motivo, /suite\.yml/);
  assert.match(delCancello(viva({ event: 'push' })).motivo, /push/);
  assert.equal(delCancello(null).ok, false);
});

test('una corsa in coda senza lavoro: annullata con cancel, e si controlla che sia finita davvero', async () => {
  const g = finto({ 47900319795: viva() });
  const e = await annullaUna('47900319795', g);
  assert.deepEqual(e, { id: '47900319795', esito: 'annullata', motivo: '' });
  assert.deepEqual(g.chiamate, ['GET actions/runs/47900319795', 'POST actions/runs/47900319795/cancel', 'GET actions/runs/47900319795']);
});

test('una corsa che il cancel non smuove: si forza, come chiede GitHub per quelle che non rispondono', async () => {
  for (const cancel of ['ignora', 'rifiuta']) {
    const g = finto({ 5: viva() }, { cancel });
    const e = await annullaUna('5', g);
    assert.equal(e.esito, 'forzata', cancel);
    assert.ok(g.chiamate.includes('POST actions/runs/5/force-cancel'), cancel);
    assert.equal(g.chiamate.filter((c) => c === 'GET actions/runs/5').length, 1 + (cancel === 'ignora' ? CONTROLLI : 0) + 1, cancel);
  }
});

test('nessuna delle due la smuove: resta detta, e l\'azione esce rossa', async () => {
  const g = finto({ 5: viva({ status: 'in_progress' }) }, { cancel: 'ignora', force: 'rifiuta' });
  const r = await annullaCorse('5', g);
  assert.equal(r.ok, false);
  assert.deepEqual(r.esiti, [{ id: '5', esito: 'non_annullata', motivo: 'cancel: 202, force-cancel: 409 «Cannot cancel»' }]);
  assert.ok(!g.chiamate.some((c) => c.startsWith('DELETE')), 'una corsa coi suoi lavori non si cancella');
});

test('#3023: la corsa che GitHub non ha mai avviato rifiuta cancel e force-cancel; si toglie, e solo lei', async () => {
  const g = finto({ 47900319795: viva(), 47899476311: viva() }, { cancel: 'rifiuta', force: 'rifiuta', lavori: 0 });
  const r = await annullaCorse('47900319795 47899476311', g);
  assert.equal(r.ok, true);
  assert.deepEqual(r.esiti.map((e) => [e.id, e.esito]), [['47900319795', 'tolta'], ['47899476311', 'tolta']]);
  assert.match(r.esiti[0].motivo, /mai avviata da GitHub; cancel: 409 «Cannot cancel», force-cancel: 409/);
  assert.ok(g.chiamate.includes('DELETE actions/runs/47900319795'));
  // Il permesso di cancellare manca: resta detta col motivo di GitHub, e l'azione esce rossa.
  const g2 = finto({ 5: viva() }, { cancel: 'rifiuta', force: 'rifiuta', lavori: 0, cancella: 'rifiuta' });
  const r2 = await annullaCorse('5', g2);
  assert.equal(r2.ok, false);
  assert.match(r2.esiti[0].motivo, /delete: 403 «Resource not accessible by integration»/);
  // Una corsa di un altro workflow senza lavori non arriva nemmeno al cancel.
  const g3 = finto({ 6: viva({ path: '.github/workflows/suite.yml' }) }, { lavori: 0 });
  assert.equal((await annullaUna('6', g3)).esito, 'non_sua');
  assert.ok(!g3.chiamate.some((c) => !c.startsWith('GET')), g3.chiamate.join('\n'));
});

test('#3081: GitHub rifiuta anche la cancellazione della corsa mai avviata: bloccata, col suo messaggio, e l\'azione esce rossa', async () => {
  const g = finto({ 47899476311: viva() }, { cancel: 'rifiuta', force: 'rifiuta', lavori: 0, cancella: 'github' });
  const r = await annullaCorse('47899476311', g);
  assert.equal(r.ok, false);
  const [e] = r.esiti;
  assert.equal(e.esito, 'bloccata');
  assert.match(e.motivo, /la toglie solo il supporto di GitHub; cancel: 409 «Cannot cancel», force-cancel: 409 «Cannot cancel», delete: 403 «Could not delete the workflow run»$/);
  assert.equal(rigaDiEsito(e), `corsa 47899476311: bloccata (${e.motivo})`);
  assert.equal(rigaDiErrore(e), `corsa 47899476311 bloccata da GitHub: ${e.motivo}`);
  // Il permesso mancante resta un'altra cosa: non_annullata.
  const g2 = finto({ 5: viva() }, { cancel: 'rifiuta', force: 'rifiuta', lavori: 0, cancella: 'rifiuta' });
  assert.equal((await annullaUna('5', g2)).esito, 'non_annullata');
  // Le righe restano una: un motivo con a capo o `::` non apre un altro comando del registro.
  assert.equal(rigaDiErrore({ id: '7', esito: 'non_annullata', motivo: 'a\n::warning::b' }), 'corsa 7 non annullata: a : warning: b');
  assert.equal(rigaDiEsito({ id: '7', esito: 'non_annullata', motivo: 'a\nb' }), 'corsa 7: non_annullata (a b)');
});

test('#3081: lo script vero, contro un GitHub finto, scrive la riga che il server legge e la riga ::error:: col messaggio', async () => {
  const chiamate = [];
  const server = createServer((req, res) => {
    chiamate.push(`${req.method} ${req.url}`);
    const m = /^\/repos\/o\/r\/actions\/runs\/(\d+)(?:\/(cancel|force-cancel|jobs))?$/.exec(req.url);
    const manda = (status, json) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(json)); };
    if (!m) return manda(404, { message: 'Not Found' });
    if (m[2] === 'jobs') return manda(200, { total_count: 0, jobs: [] });
    if (m[2]) return manda(409, { message: 'Cannot cancel a workflow run that has not been queued yet.' });
    if (req.method === 'DELETE') return manda(403, { message: 'Could not delete the workflow run' });
    return manda(200, viva());
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const { port } = server.address();
    const script = fileURLToPath(new URL('../../scripts/annulla-corse-azione.mjs', import.meta.url));
    const fatto = await new Promise((risolvi) => execFile(process.execPath, [script], {
      env: { ...process.env, GH_TOKEN: 'finto', GITHUB_REPOSITORY: 'o/r', GITHUB_API_URL: `http://127.0.0.1:${port}`, CORSE: '47899476311' },
      timeout: TETTO_ATTESA_MS,
    }, (err, stdout) => risolvi({ codice: err ? err.code : 0, stdout })));
    assert.equal(fatto.codice, 1, 'rossa: la corsa resta');
    const righe = fatto.stdout.trim().split('\n');
    const atteso = 'mai avviata da GitHub, che non la lascia né annullare né cancellare: la toglie solo il supporto di GitHub; '
      + 'cancel: 409 «Cannot cancel a workflow run that has not been queued yet.», force-cancel: 409 «Cannot cancel a workflow run that has not been queued yet.», '
      + 'delete: 403 «Could not delete the workflow run»';
    assert.deepEqual(righe, [`corsa 47899476311: bloccata (${atteso})`, `::error::corsa 47899476311 bloccata da GitHub: ${atteso}`]);
    assert.ok(chiamate.includes('DELETE /repos/o/r/actions/runs/47899476311'), chiamate.join('\n'));
  } finally {
    server.close();
  }
});

test('una corsa già finita, di un altro workflow o illeggibile non riceve un annullamento', async () => {
  const g = finto({ 1: viva({ status: 'completed', conclusion: 'success' }), 2: viva({ path: '.github/workflows/release.yml' }) });
  const r = await annullaCorse('1 2 3', g);
  assert.deepEqual(r.esiti.map((e) => e.esito), ['gia_finita', 'non_sua', 'non_annullata']);
  assert.equal(r.ok, false, 'una che non si legge si dice');
  assert.ok(!g.chiamate.some((c) => c.startsWith('POST')), g.chiamate.join('\n'));
});

test('le chiamate vanno al repo della corsa col suo token, senza seguire nient\'altro', async () => {
  const viste = [];
  const api = apiDi({ token: 't0k', repo: 'proprietario/Filo', fetchImpl: async (url, o) => { viste.push({ url, o }); return { status: 202, json: async () => { throw new Error('vuoto'); } }; } });
  assert.deepEqual(await api('POST', 'actions/runs/9/cancel'), { status: 202, json: null });
  assert.equal(viste[0].url, 'https://api.github.com/repos/proprietario/Filo/actions/runs/9/cancel');
  assert.equal(viste[0].o.method, 'POST');
  assert.equal(viste[0].o.headers.Authorization, 'Bearer t0k');
});

test('il workflow: acceso solo dal server, permessi stretti, il titolo che il server legge, niente payload nella shell', () => {
  assert.match(WF, /^on:\n {2}repository_dispatch:\n {4}types: \[annulla-corse\]\n/m, 'solo repository_dispatch: le versioni dei rami non si accendono');
  assert.match(WF, /^run-name: annulla-corse \$\{\{ github\.event\.client_payload\.corse \}\}$/m, 'il server conta i tentativi dal titolo');
  assert.match(WF, /^permissions:\n {2}actions: write\n {2}contents: read\n\n/m);
  assert.doesNotMatch(senzaCommenti, /secrets\./);
  assert.doesNotMatch(senzaCommenti, /^\s*permissions:\s*write-all/m);
  assert.match(WF, /ref: \$\{\{ github\.sha \}\}/, 'lo script è quello di main');
  assert.match(WF, /persist-credentials: false/);
  for (const riga of senzaCommenti.split('\n').filter((r) => /^\s*run:/.test(r))) {
    assert.doesNotMatch(riga, /\$\{\{/, `espressione dentro run: ${riga}`);
  }
  assert.match(WF, /CORSE: \$\{\{ github\.event\.client_payload\.corse \}\}/);
  assert.match(WF, /run: node scripts\/annulla-corse-azione\.mjs$/m);
});
