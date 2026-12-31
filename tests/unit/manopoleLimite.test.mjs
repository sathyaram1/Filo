// Le manopole dell'owner (#3148 § 8) in src/shared/manopoleLimite.js: nomi e limiti devono essere quelli del server
// (functions/src/wallet/limite.js, MANOPOLE), che fa cadere in silenzio sul default un valore fuori regola.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/manopoleLimite.js');
const ML = globalThis.SN_MANOPOLE_LIMITE;

// Copiati dal contratto del server (#3147): se il server li cambia, cambiano qui e nella tabella.
const SERVER = {
  limiteSettimanaleUsd: [0, 10000, false], sogliaLeggeraPct: [1, 100, false], postiMassimi: [0, 100000, true],
  giorniPostoAttivo: [1, 365, true], giorniPostoMaiUsato: [1, 365, true],postiNuoviPerRete: [0, 10000, true], sogliaFrenoComunePct: [0, 100, false],
  invitesMaxUses: [0, 10000, true], moltiplicatore: [0.01, 1000, false], margineFinitoUsd: [0, 10000, false],
};

test('le manopole numeriche hanno i nomi e i limiti del server, e ognuna una spiegazione', () => {
  assert.deepEqual(ML.NUMERICHE.map((k) => k.chiave).sort(), Object.keys(SERVER).sort());
  for (const k of ML.NUMERICHE) {
    assert.deepEqual([k.min, k.max, k.intero], SERVER[k.chiave], k.chiave);
    assert.ok(k.etichetta && k.aiuto && k.aiuto.length > 30, `${k.chiave}: nome e spiegazione per il tasto destro`);
  }
  assert.deepEqual(ML.NOMI.slice(-2), ['chiaviAnthropic', 'ripiegoPagamento']);
});

test('un valore fuori regola si rifiuta col motivo, mai muto; uno buono passa com’è', () => {
  assert.deepEqual(ML.controlla({ limiteSettimanaleUsd: 15 }), { ok: true, valori: { limiteSettimanaleUsd: 15 } });
  assert.match(ML.controlla({ limiteSettimanaleUsd: 20000 }).testo, /^Limite settimanale: fra 0 e 10\.000\.$/);
  assert.match(ML.controlla({ postiMassimi: 2.5 }).testo, /intero/);
  assert.match(ML.controlla({ moltiplicatore: 0 }).testo, /fra 0,01 e 1\.000/);
  assert.match(ML.controlla({ chiaviAnthropic: [{ rinnovoGiorno: 32, importoUsd: 200 }] }).testo, /Chiave 1, giorno di rinnovo: fra 1 e 31/);
  assert.match(ML.controlla({ chiaviAnthropic: [] }).testo, /almeno una/);
  assert.equal(ML.controlla({ chiaviAnthropic: Array.from({ length: 11 }, () => ({ rinnovoGiorno: 1, importoUsd: 1 })) }).ok, false);
  assert.deepEqual(ML.controlla({ chiaviAnthropic: [{ rinnovoGiorno: 13, importoUsd: 200 }], ripiegoPagamento: false }).valori,
    { chiaviAnthropic: [{ rinnovoGiorno: 13, importoUsd: 200 }], ripiegoPagamento: false });
  assert.equal(ML.controlla({ ripiegoPagamento: 'no' }).ok, false);
  assert.equal(ML.controlla({ entryCredits: 5 }).ok, false, 'una manopola dei crediti non c’è più: niente da salvare');
});

test('la settimana di un posto: percentuale dell’uso sul limite, null (trattino) se uno dei due manca', () => {
  assert.equal(ML.percentualeSettimana({ usoSettimanaUsd: 5.5, limiteUsd: 11 }), 50);
  assert.equal(ML.percentualeSettimana({ usoSettimanaUsd: null, limiteUsd: 11 }), null);
  assert.equal(ML.percentualeSettimana({ usoSettimanaUsd: 0, limiteUsd: 11 }), 0, 'uso letto a zero è uno zero vero');
  assert.equal(ML.percentualeSettimana({ usoSettimanaUsd: 0, limiteUsd: 0 }), null);
  // #3148: la stessa regola della pagina Uso di Filo, che la persona legge: per difetto, e un limite zero è un trattino.
  const L = globalThis.SN_LIMITE_SETTIMANALE;
  assert.equal(ML.percentualeSettimana({ usoSettimanaUsd: 10.956, limiteUsd: 11 }), 99, '99,6% è ancora 99, come la sua pagina');
  assert.equal(`${ML.percentualeSettimana({ usoSettimanaUsd: 10.956, limiteUsd: 11 })}%`, L.testoPercentuale(L.percentuale({ data: { limit: 11, limit_remaining: 0.044 } })));
  assert.equal(ML.percentualeSettimana({ usoSettimanaUsd: 2, limiteUsd: 0 }), null, 'limite personale a zero: trattino, non 100%');
  assert.equal(ML.entrataDi({ entrata: 'libero' }), 'da sola');
  assert.equal(ML.entrataDi({ entrata: 'attesa' }), 'dalla lista');
  assert.equal(ML.entrataDi({ entrata: 'owner' }), 'col tuo link');
  assert.equal(ML.entrataDi({ entrata: 'libero', tipo: 'telefono' }), 'da sola, dal telefono');
  assert.equal(ML.entrataDi({}), '—');
});
