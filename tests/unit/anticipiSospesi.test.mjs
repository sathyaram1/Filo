// #3444: una chiamata partita da sola che il servizio rifiuta per una causa che non passa da sola (credito, chiave,
// parametro) resta ferma fino al riavvio o alla prima risposta riuscita; una passeggera o legata al contenuto no.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const S = require('../../src/main/services/anticipiSospesi.js');
const errore = (props) => Object.assign(new Error('x'), props);

test('durevoli: credito, chiave, parametro, rifiuto generico; passeggeri: tempo, troppe richieste, rete, 5xx', () => {
  for (const e of [
    errore({ status: 400, code: 'CREDITO_FORNITORE' }), errore({ status: 400, code: 'PARAMETRO_RIFIUTATO' }),
    errore({ status: 404, code: 'RICHIESTA_RIFIUTATA' }), errore({ status: 401 }), errore({ status: 402 }), errore({ status: 403 }),
    errore({ code: 'CREDITO_FORNITORE' }), errore({ code: 'PARAMETRO_RIFIUTATO' }),
  ]) assert.equal(S.durevole(e), true, `${e.status} ${e.code}`);
  for (const e of [
    errore({ status: 408 }), errore({ status: 429 }), errore({ status: 500 }), errore({ status: 503 }), new TypeError('fetch failed'),
    errore({ name: 'AbortError' }), errore({ status: 400, code: 'INGRESSO_NON_LETTO' }), errore({ code: 'CHIEDI_PRIMA' }),
    errore({ status: 400, code: 'FILE_NON_LETTO' }),
    errore({ status: 400, code: 'CONTESTO_PIENO' }), null,
  ]) assert.equal(S.durevole(e), false, String(e && (e.status || e.code || e.name)));
});

test('sospesa per funzione fino a una risposta riuscita', () => {
  const s = S.crea();
  assert.equal(s.sospesa('explain'), false);
  assert.equal(s.fallita('explain', errore({ status: 429 })), false);
  assert.equal(s.sospesa('explain'), false, 'troppe richieste passa da sola: si riprova alla selezione dopo');
  assert.equal(s.fallita('explain', errore({ status: 400, code: 'CREDITO_FORNITORE' })), true);
  assert.equal(s.sospesa('explain'), true);
  assert.equal(s.sospesa('describe_image'), false, 'le altre funzioni non sono toccate');
  assert.deepEqual(s.risposta(), { ok: false, code: S.CODICE });
  s.riuscita();
  assert.equal(s.sospesa('explain'), false);
  assert.equal(s.fallita('', errore({ status: 400 })), false, 'senza funzione non si sospende niente');
});
