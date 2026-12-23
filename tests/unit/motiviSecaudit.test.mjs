// I motivi di un fail del controllo di sicurezza in forma chiusa (#3142): `--motivi <file.json>` su
// `--record-secaudit`, letti interi, dovuti su fail e vietati su pass, e spediti accanto alla nota. Tipi e voci li
// valida il server (rifiuta tutto il verdetto): qui la forma del file e la regola fail/pass.

import '../helpers/senzaSessione.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const TMP = cartellaTemporanea('filo-motivi-');
process.env.FILO_DISPATCH_STATE_DIR = TMP;
process.env.FILO_REPO_ROOT = TMP;
process.env.FILO_TOOLS_ROOT = TMP;

const { leggiOpzioniRegistrazione, secauditPayload } = await import('../../scripts/dispatch.mjs');
const { leggiMotivi, motiviFuoriPosto, tipoFuoriPosto } = await import('../../scripts/lib/motiviSecaudit.mjs');

after(() => togliCartella(TMP));

const ALLARGA = [{ tipo: 'allargamento_manutentore', voci: ['leggiRapporti'] }];

test('--motivi si accetta solo su --record-secaudit, col percorso del file', () => {
  const r = leggiOpzioniRegistrazione(['--record-secaudit', 'ID1', 'fail', '--nota', 'n.md', '--motivi', 'm.json']);
  assert.equal(r.error, '');
  assert.deepEqual(r.args, ['--record-secaudit', 'ID1', 'fail']);
  assert.equal(r.valori['--motivi'], 'm.json');
  assert.match(leggiOpzioniRegistrazione(['--record-fixed', 'ID1', 'rep', '--motivi', 'm.json']).error, /--motivi/);
  assert.match(leggiOpzioniRegistrazione(['--record-secaudit', 'ID1', 'fail', '--motivi']).error, /--motivi vuole il percorso/);
});

test('leggiMotivi: il file intero, un elenco JSON; assente, rotto o non elenco si ferma prima di consegnare', () => {
  const buono = resolve(TMP, 'motivi.json');
  writeFileSync(buono, JSON.stringify(ALLARGA), 'utf8');
  assert.deepEqual(leggiMotivi(buono), { ok: true, motivi: ALLARGA });
  const rotto = resolve(TMP, 'rotto.json');
  writeFileSync(rotto, '[{ "tipo": ', 'utf8');
  const oggetto = resolve(TMP, 'oggetto.json');
  writeFileSync(oggetto, JSON.stringify(ALLARGA[0]), 'utf8');
  for (const f of [resolve(TMP, 'non-esiste.json'), rotto, oggetto]) {
    const r = leggiMotivi(f);
    assert.equal(r.ok, false, f);
    assert.match(r.message, /^--motivi: .*non ho consegnato niente\.$/s);
  }
});

test('motiviFuoriPosto: un fail porta i motivi, un pass no', () => {
  assert.match(motiviFuoriPosto('fail', []), /Un «fail» dichiara i suoi motivi in forma chiusa/);
  assert.match(motiviFuoriPosto('pass', ALLARGA), /Un «pass» non ha motivi/);
  assert.equal(motiviFuoriPosto('fail', ALLARGA), '');
  assert.equal(motiviFuoriPosto('pass', []), '');
});

test('secauditPayload: i motivi partono accanto alla nota, solo se ci sono', () => {
  assert.deepEqual(secauditPayload({ verdict: 'fail', branch: 'b', sha: 'c0ffee', testo: 'Nota.', motivi: ALLARGA }),
    { verdict: 'fail', branch: 'b', sha: 'c0ffee', testo: 'Nota.', motivi: ALLARGA });
  assert.equal('motivi' in secauditPayload({ verdict: 'pass', branch: 'b', sha: 'c0ffee', testo: 'Nota.', motivi: [] }), false);
});

// #2628: il tipo della bocciatura, dovuto su fail come i motivi; il server lo legge in `bocciatura`.
test('--tipo: dovuto su un fail (difetto o decisione), vietato su un pass, spedito come `bocciatura`', () => {
  const r = leggiOpzioniRegistrazione(['--record-secaudit', 'ID1', 'fail', '--nota', 'n.md', '--motivi', 'm.json', '--tipo', 'difetto']);
  assert.equal(r.error, '');
  assert.equal(r.valori['--tipo'], 'difetto');
  assert.match(leggiOpzioniRegistrazione(['--record-fixed', 'ID1', 'rep', '--tipo', 'difetto']).error, /--tipo/);
  assert.match(tipoFuoriPosto('fail', undefined), /Un «fail» dichiara il suo tipo: --tipo difetto .* Nel dubbio decisione/);
  assert.match(tipoFuoriPosto('fail', 'grave'), /--tipo «grave» non c'è: difetto o decisione/);
  assert.match(tipoFuoriPosto('pass', 'difetto'), /Un «pass» non ha il tipo/);
  assert.equal(tipoFuoriPosto('fail', 'difetto'), '');
  assert.equal(tipoFuoriPosto('fail', ' decisione '), '');
  assert.equal(tipoFuoriPosto('pass', undefined), '');
  assert.deepEqual(secauditPayload({ verdict: 'fail', branch: 'b', sha: 'c0ffee', testo: 'Nota.', motivi: ALLARGA, tipo: 'difetto' }),
    { verdict: 'fail', branch: 'b', sha: 'c0ffee', testo: 'Nota.', motivi: ALLARGA, bocciatura: 'difetto' });
  assert.equal('bocciatura' in secauditPayload({ verdict: 'pass', branch: 'b', sha: 'c0ffee', testo: 'Nota.' }), false);
});
