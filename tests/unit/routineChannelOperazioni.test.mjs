// Le operazioni del biglietto dalla riga di comando (#1153, SPEC-DOMANDE.md §5): `operazione`, `segnala` e `rapporto`
// portano al server la richiesta col biglietto del giro e riportano la risposta; un no esce 4 col motivo, dati storti
// o un testo mancante escono 1 senza chiamare il server. Le regole stanno sul server (filo-security operazioni.js).
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { datiOperazione } from '../../scripts/routine-channel.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIGLIETTO = 'bigliettodiprova0123';

function fintoServer(rispondi) {
  const ricevuti = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      let j = {};
      try { j = body ? JSON.parse(body) : {}; } catch (_) {}
      ricevuti.push({ url: req.url, body: j });
      const [status, risposta] = rispondi(req.url, j);
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(risposta));
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ srv, ricevuti, port: srv.address().port })));
}

function esegui(argv, env, stdin = '') {
  return new Promise((r) => {
    const figlio = execFile(process.execPath, [resolve(REPO, 'scripts', 'routine-channel.mjs'), ...argv], { env: { ...process.env, ...env } },
      (err, so, se) => r({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') }));
    figlio.stdin.end(stdin);
  });
}

const ambiente = (port, casa) => ({ FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_ROUTINE_TICKET: BIGLIETTO, FILO_NO_BEAT: '1' });

async function conServer(rispondi, corpo) {
  const s = await fintoServer(rispondi);
  const casa = cartellaTemporanea('filo-operazioni-');
  try { await corpo(s, casa); } finally { s.srv.close(); togliCartella(casa); }
}

test('operazione: dati dalla riga o da stdin, risposta del server stampata com’è', async () => {
  await conServer(() => [200, { ok: true, feedback: [{ id: 'f1', num: '#1' }] }], async ({ ricevuti, port }, casa) => {
    const r = await esegui(['operazione', 'coda.leggi', '{"id":"f1"}'], ambiente(port, casa));
    assert.equal(r.code, 0, r.se);
    assert.deepEqual(JSON.parse(r.so).feedback, [{ id: 'f1', num: '#1' }]);
    const s = await esegui(['operazione', 'coda.unione'], ambiente(port, casa), '{"ids":["f1","f2"]}\n');
    assert.equal(s.code, 0, s.se);
    assert.deepEqual(ricevuti.map((x) => [x.url, x.body]), [
      ['/routineOperazione', { ticket: BIGLIETTO, op: 'coda.leggi', dati: { id: 'f1' } }],
      ['/routineOperazione', { ticket: BIGLIETTO, op: 'coda.unione', dati: { ids: ['f1', 'f2'] } }],
    ]);
  });
});

test('operazione letta in una pipe: una risposta oltre 64 KB arriva intera (#2234)', { skip: process.platform === 'win32' && 'sh' }, async () => {
  const domande = Array.from({ length: 13 }, (_, i) => ({ id: `d${i}`, contesto: 'è'.repeat(20000) }));
  await conServer(() => [200, { ok: true, domande }], async ({ port }, casa) => {
    const so = await new Promise((fatto, no) => {
      const figlio = execFile('sh', ['-c', '"$@" | cat', 'sh', process.execPath, resolve(REPO, 'scripts', 'routine-channel.mjs'), 'operazione', 'domande.leggi', '{"ids":["d0"]}'],
        { env: { ...process.env, ...ambiente(port, casa) }, maxBuffer: 16 * 1024 * 1024 }, (err, out) => (err ? no(err) : fatto(String(out))));
      figlio.stdin.end();
    });
    assert.deepEqual(JSON.parse(so).domande, domande);
  });
});

test('un no del server esce 4 col motivo e il perché; dati storti escono 1 senza chiamarlo', async () => {
  await conServer(() => [403, { ok: false, reason: 'fuori_ambito', detail: '«feedback.leggi» non è nell’ambito del biglietto (coda)' }], async ({ ricevuti, port }, casa) => {
    const r = await esegui(['operazione', 'feedback.leggi', '{"id":"f3"}'], ambiente(port, casa));
    assert.equal(r.code, 4);
    assert.match(r.se, /RIFIUTATO dal server: fuori_ambito: «feedback\.leggi» non è nell’ambito del biglietto \(coda\)/);
    assert.equal(r.so, '');
    for (const storto of ['{id:f1}', '["f1"]', '3']) {
      const s = await esegui(['operazione', 'coda.leggi', storto], ambiente(port, casa));
      assert.equal(s.code, 1, storto);
      assert.match(s.se, /oggetto JSON/);
    }
    assert.equal(ricevuti.length, 1);
  });
});

test('segnala e rapporto: il testo da stdin, la conferma in una riga; senza testo non si chiama il server', async () => {
  await conServer((url, j) => [200, j.op === 'segnala' ? { ok: true, id: 'x', num: '#88', fiducia: 'non_fidato' } : { ok: true, compito: 'C-4', chiuso: true }], async ({ ricevuti, port }, casa) => {
    const s = await esegui(['segnala'], ambiente(port, casa), 'Mancava il permesso di leggere i rami\n');
    assert.equal(s.code, 0, s.se);
    assert.equal(s.so.trim(), 'OK: segnalazione #88 aperta (non fidata).');
    const r = await esegui(['rapporto'], ambiente(port, casa), 'Fatto tutto. Riparti da #2.\n');
    assert.equal(r.code, 0, r.se);
    assert.equal(r.so.trim(), 'OK: rapporto consegnato, C-4 chiuso.');
    const vuoto = await esegui(['segnala'], ambiente(port, casa), '   \n');
    assert.equal(vuoto.code, 1);
    assert.match(vuoto.se, /segnala vuole il testo, fra due righe FINE/);
    assert.deepEqual(ricevuti.map((x) => [x.body.op, x.body.dati]), [
      ['segnala', { testo: 'Mancava il permesso di leggere i rami' }],
      ['rapporto', { testo: 'Fatto tutto. Riparti da #2.' }],
    ]);
  });
});

// Senza il segno, alla chiusura il testo della falla va in bacheca: un segno perso in silenzio è il guasto.
test('segnala --sicurezza manda il segno al server; con un valore accanto non parte niente', async () => {
  await conServer(() => [200, { ok: true, id: 'x', num: '#88', fiducia: 'fidato' }], async ({ ricevuti, port }, casa) => {
    const s = await esegui(['segnala', '--sicurezza'], ambiente(port, casa), 'Una pagina legge la chiave\n');
    assert.equal(s.code, 0, s.se);
    for (const storto of [['--sicurezza', 'sì'], ['--sicurezza=no']]) {
      const r = await esegui(['segnala', ...storto], ambiente(port, casa), 'Testo\n');
      assert.equal(r.code, 1);
      assert.match(r.se, /si scrive da solo/);
    }
    assert.deepEqual(ricevuti.map((x) => x.body.dati), [{ testo: 'Una pagina legge la chiave', sicurezza: true }]);
  });
});

test('il rapporto parziale (#2303.1): la riga dice che il compito resta aperto e che serve ancora il finale', async () => {
  await conServer(() => [200, { ok: true, compito: 'C-4', parziale: true, chiuso: false, perIlRicorrente: true }], async ({ ricevuti, port }, casa) => {
    const r = await esegui(['rapporto', '--parziale'], ambiente(port, casa), 'A metà: riparti da #900.\n');
    assert.equal(r.code, 0, r.se);
    assert.equal(r.so.trim(), 'OK: rapporto parziale salvato: se la corsa si ferma, chi riparte riceve questo. Il compito resta aperto: alla fine consegna il rapporto finale, senza --parziale.');
    assert.deepEqual(ricevuti.map((x) => [x.body.op, x.body.dati]), [['rapporto', { testo: 'A metà: riparti da #900.', parziale: true }]]);
    assert.doesNotMatch(r.se, /Spesa della corsa/, 'senza tetto nel marcatore la spesa non si dice');
  });
});

test('segnala finita in nota su un rosso di main già aperto: la riga dice il numero e di non riprovare (#2226)', async () => {
  await conServer(() => [200, { ok: true, nota: true, id: 'f2168', num: '#2168' }], async ({ port }, casa) => {
    const s = await esegui(['segnala'], ambiente(port, casa), 'Rosso su main: tests/unit/novitaInCima.test.mjs\n');
    assert.equal(s.code, 0, s.se);
    assert.equal(s.so.trim(), 'OK: aggiunta come nota a #2168, che segue già lo stesso rosso su main: non riprovare.');
    assert.doesNotMatch(s.so, /aperta/);
  });
});

test('segnala finita in nota su una pratica fusa a metà: la riga dice che il rosso può venire da lì, e di non riprovare (#2584)', async () => {
  await conServer(() => [200, { ok: true, nota: true, fusioneAMeta: true, id: 'p2291', num: '#2291' }], async ({ port }, casa) => {
    const s = await esegui(['segnala'], ambiente(port, casa), 'Rosso su main del server: functions/test/l5-pubblicazioni-1497.test.js\n');
    assert.equal(s.code, 0, s.se);
    assert.match(s.so, /^OK: aggiunta come nota a #2291, fuso a metà \(l'app su main di Filo, il server non ancora\)/);
    assert.match(s.so, /Non riprovare/);
    assert.doesNotMatch(s.so, /segue già lo stesso rosso/);
  });
});

test('il server che non ha ancora l’indirizzo è un guasto, non un rifiuto', async () => {
  await conServer(() => [404, {}], async ({ port }, casa) => {
    const r = await esegui(['segnala'], ambiente(port, casa), 'x\n');
    assert.equal(r.code, 3);
    assert.match(r.se, /routineOperazione non è ancora pubblicata/);
  });
});

test('datiOperazione: vuoto è un oggetto vuoto, il resto deve essere un oggetto JSON', () => {
  assert.deepEqual(datiOperazione(''), { dati: {} });
  assert.deepEqual(datiOperazione(' {"a":1} '), { dati: { a: 1 } });
  assert.ok(datiOperazione('null').errore);
  assert.ok(datiOperazione('[1]').errore);
});
