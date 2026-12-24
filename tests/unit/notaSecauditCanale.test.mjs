// Il verdetto del controllo di sicurezza dal canale: la nota come dall'altra strada (#485.1), e il rifiuto per una
// verifica azzerata detto con la frase che dice cosa fare (#716).

import '../helpers/senzaSessione.mjs';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const { datiSecaudit } = await import('../../scripts/lib/secaudit-canale.mjs');
const { motivoRifiuto } = await import('../../scripts/lib/dispatch-record.mjs');

const CANALE = fileURLToPath(new URL('../../scripts/routine-channel.mjs', import.meta.url));
const DISPATCH = fileURLToPath(new URL('../../scripts/dispatch.mjs', import.meta.url));
const NOTA = 'Letto il diff riga per riga: niente comandi di sistema, niente chiavi.';

const dir = cartellaTemporanea('filo-nota-secaudit-');
const fuori = cartellaTemporanea('filo-nota-secaudit-fuori-');
const file = resolve(fuori, 'nota.md');
const vuoto = resolve(fuori, 'vuoto.md');
writeFileSync(file, `${NOTA}\r\n`, 'utf8');
writeFileSync(vuoto, ' \n', 'utf8');
const g = (args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
g(['init', '-q', '--initial-branch=main']);
g(['config', 'user.email', 't@t']); g(['config', 'user.name', 't']);
writeFileSync(resolve(dir, 'a.txt'), 'base\n', 'utf8');
g(['add', '-A']); g(['commit', '-qm', 'base']); g(['checkout', '-qb', 'worker/485']);
after(() => { togliCartella(dir); togliCartella(fuori); });

/** Lancia uno strumento vero contro un server finto che risponde `risposta`; torna uscita, testo e consegne ricevute. */
async function conServer(risposta, giri) {
  const ricevuti = [];
  const srv = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (String(req.url).includes('routineDeliver')) ricevuti.push(JSON.parse(body));
      res.statusCode = risposta.ok ? 200 : 409;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(risposta));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const env = {
    ...process.env, FILO_REPO_ROOT: dir, FILO_TOOLS_ROOT: dir, FILO_NO_BEAT: '1', FILO_ROUTINE_TICKET: 'biglietto-finto',
    FILO_DISPATCH_STATE_DIR: resolve(fuori, 'stato'), FILO_ROUTINE_API: `http://127.0.0.1:${srv.address().port}`,
  };
  const lancia = (strumento, args) => new Promise((r) => execFile(process.execPath, [strumento, ...args], { env, cwd: dir },
    (err, so, se) => r({ uscita: err ? (err.code ?? 1) : 0, out: String(so), err: String(se) })));
  try { await giri({ lancia, ricevuti }); } finally { srv.close(); }
}
const canale = (...args) => [CANALE, ['deliver', 'biglietto-finto', 'secaudit', ...args]];

test('datiSecaudit: un pass vuole la nota, da file o scritta; un fail senza nota passa come dall\'altra strada', () => {
  assert.match(datiSecaudit({ verdict: 'pass' }).errore, /Un «pass» senza nota non si registra[\s\S]*deliver secaudit --verdict pass --nota/);
  assert.match(datiSecaudit({ verdict: 'pass', notes: '  \n' }).errore, /senza nota/);
  assert.match(datiSecaudit({ verdict: 'pass', nota: vuoto }).errore, /è vuoto/);
  assert.match(datiSecaudit({ verdict: 'pass', nota: resolve(fuori, 'manca.md') }).errore, /non esiste/);
  assert.match(datiSecaudit({ verdict: 'pass', nota: file, notes: NOTA }).errore, /una volta sola/);
  assert.match(datiSecaudit({ verdict: 'passato', nota: file }).errore, /pass o fail/);
  assert.deepEqual(datiSecaudit({ verdict: 'pass', nota: file, sha: 'a' }).dati, { verdict: 'pass', sha: 'a', testo: NOTA });
  assert.deepEqual(datiSecaudit({ verdict: 'pass', notes: NOTA }).dati, { verdict: 'pass', testo: NOTA });
  assert.deepEqual(datiSecaudit({ verdict: 'fail' }).dati, { verdict: 'fail' });
});

test('canale: un pass senza nota si ferma prima del server, con la nota parte e la nota sta nel corpo inviato', async () => {
  await conServer({ ok: true, id: 'ID1', num: '#485' }, async ({ lancia, ricevuti }) => {
    const senza = await lancia(...canale('--verdict', 'pass'));
    assert.equal(senza.uscita, 1, senza.err);
    assert.match(senza.err, /Un «pass» senza nota non si registra/);
    const monco = await lancia(...canale('--verdict', 'pass', '--nota'));
    assert.equal(monco.uscita, 1);
    assert.match(monco.err, /--nota vuole il percorso di un file .*\.md/);
    const altrove = await lancia(CANALE, ['deliver', 'biglietto-finto', 'note', '--nota', file]);
    assert.equal(altrove.uscita, 1);
    assert.match(altrove.err, /--nota vale solo su secaudit/);
    assert.equal(ricevuti.length, 0, 'il server non è stato chiamato');

    const con = await lancia(...canale('--verdict', 'pass', '--nota', file));
    assert.equal(con.uscita, 0, con.err);
    assert.equal(ricevuti.length, 1);
    assert.equal(ricevuti[0].intent, 'secaudit');
    assert.equal(ricevuti[0].data.testo, NOTA);
    assert.equal(ricevuti[0].data.nota, undefined, 'il percorso del file resta qui');
  });
});

test('verifica azzerata: dalle due strade il rifiuto dice cosa è successo e che non è un guasto', async () => {
  await conServer({ ok: false, reason: 'verifica_azzerata', detail: 'verifica: nessun verdetto' }, async ({ lancia }) => {
    for (const [nome, r] of [
      ['canale', await lancia(...canale('--verdict', 'pass', '--nota', file))],
      ['dispatch', await lancia(DISPATCH, ['--record-secaudit', 'ID1', 'pass', '--nota', file])],
    ]) {
      assert.equal(r.uscita, 4, `${nome}: ${r.err}`);
      assert.match(r.err, /verifica_azzerata: verifica: nessun verdetto/, nome);
      assert.match(r.err, /La verifica è stata azzerata perché il contenuto è cambiato dopo il pass/, nome);
      assert.match(r.err, /rilascia il biglietto senza --guasto, non è un guasto/, nome);
    }
  });
});

test('senza il motivo nuovo il rifiuto resta quello di oggi, da tutte e due le strade', async () => {
  assert.equal(motivoRifiuto({ reason: 'not_approved', detail: 'verifica: nessun verdetto' }), 'not_approved: verifica: nessun verdetto');
  assert.equal(motivoRifiuto({ reason: 'not_approved' }), 'not_approved');
  await conServer({ ok: false, reason: 'not_approved', detail: '' }, async ({ lancia }) => {
    const r = await lancia(...canale('--verdict', 'pass', '--nota', file));
    assert.equal(r.uscita, 4, r.err);
    assert.match(r.err, /RIFIUTATO dal server: not_approved\s*$/);
    assert.doesNotMatch(r.err, /azzerata/);
  });
});
