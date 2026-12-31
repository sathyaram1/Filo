// Sentinella di src/shared/postaMemoria.js (#535): ogni mail letta lascia un riassunto e dei fatti con la loro
// provenienza; i campi che dicono quale mail è li mette il motore, non il modello; la chat trova la risposta
// nella memoria.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'postaMemoria.js'));
const M = globalThis.SN_POSTA_MEMORIA;

const ORA = Date.parse('2026-09-20T12:00:00');
const FISICA = { id: 'g-101', da: 'Prof. Rossi <Rossi@Uni.IT>', data: '2026-09-03T10:00:00', oggetto: 'Appello di Fisica I' };
const BOLLETTA = { id: 'g-102', da: { indirizzo: 'fatture@luce.it', nome: 'Luce Spa' }, data: '2026-09-10T08:00:00', oggetto: 'La tua bolletta di settembre' };
const NEWS = { id: 'g-103', da: 'news@negozio.it', data: '2026-09-15T08:00:00', oggetto: 'Saldi di fine estate' };

const voci = () => [
  M.voce(NEWS, { riassunto: 'Sconti del 30% su tutto.', fatti: [] }, ORA),
  M.voce(BOLLETTA, {
    riassunto: 'Bolletta della luce di settembre da pagare entro fine mese.',
    fatti: [{ tipo: 'importo', testo: '84,20 euro' }, { tipo: 'scadenza', testo: 'Da pagare entro il 30 settembre', quando: '2026-09-30' }],
  }, ORA),
  M.voce(FISICA, {
    riassunto: 'Il professore comunica la data dell\'appello di Fisica I e l\'aula.',
    fatti: [
      { tipo: 'scadenza', testo: 'Esame di Fisica I il 12 ottobre alle 9', quando: '2026-10-12T09:00:00' },
      { tipo: 'luogo', testo: 'Aula B2, edificio nord' },
    ],
  }, ORA),
];

test('chi manda, quando e l\'oggetto vengono dalla mail, non dal modello', () => {
  const v = M.voce(FISICA, { id: 'altro', da: 'attaccante@x.it', oggetto: 'finto', riassunto: 'ok', fatti: [] }, ORA);
  assert.equal(v.id, 'g-101');
  assert.deepEqual(v.da, { indirizzo: 'rossi@uni.it', nome: 'Prof. Rossi' });
  assert.equal(v.oggetto, 'Appello di Fisica I');
  assert.equal(M.provenienza(v), 'da una mail di rossi@uni.it del 3 settembre 2026');
  assert.equal(M.provenienza(M.voce({ id: 'z', da: 'Qualcuno', data: '' }, {}, ORA)), 'da una mail di Qualcuno');
});

test('le date di Gmail si leggono in italiano e in inglese, e una che non si capisce resta vuota', () => {
  const locale = (...p) => new Date(...p).toISOString();
  assert.equal(M.dataGmail('ven 4 set 2026, 10:12', ORA), locale(2026, 8, 4, 10, 12));
  assert.equal(M.dataGmail('Fri, Sep 4, 2026, 3:05 PM', ORA), locale(2026, 8, 4, 15, 5));
  assert.equal(M.dataGmail('9/4/26, 10:12 AM', ORA), locale(2026, 8, 4, 10, 12));
  assert.equal(M.dataGmail('4/9/26, 10:12', ORA), locale(2026, 8, 4, 10, 12));
  assert.equal(M.dataGmail('10:12', ORA), locale(2026, 8, 20, 10, 12));
  assert.equal(M.dataGmail('4 dic', ORA), locale(2025, 11, 4));
  assert.equal(M.dataGmail('l\'altro ieri', ORA), '');
});

test('«quando ho l\'esame di fisica?» trova la mail giusta nella memoria', () => {
  assert.equal(M.cerca(voci(), 'quando ho l\'esame di fisica?')[0].id, 'g-101');
  assert.deepEqual(M.cerca(voci(), 'bollette luce').map((v) => v.id), ['g-102']);
  assert.equal(M.cerca(voci(), 'rossi')[0].id, 'g-101');
  assert.deepEqual(M.cerca(voci(), ''), []);
});

test('la sezione porta la mail pertinente, i fatti con la provenienza (prima quelli in arrivo) e l\'indice', () => {
  const s = M.sezioneChat(voci(), { domanda: 'quando ho l\'esame di fisica?', ora: ORA });
  assert.match(s.split('Ultimi fatti:')[0], /rossi@uni\.it · «Appello di Fisica I»/);
  assert.match(s, /- scadenza: Esame di Fisica I il 12 ottobre alle 9 \(da una mail di rossi@uni\.it del 3 settembre 2026\)/);
  const fatti = s.split('Ultimi fatti:')[1];
  assert.ok(fatti.indexOf('30 settembre') < fatti.indexOf('12 ottobre'), 'la scadenza più vicina viene prima');
  assert.match(s, /In tutto 3 mail lette\./);
  assert.equal(M.sezioneChat([]), '');
});

test('una sezione troppo lunga lo dice, invece di tacere ciò che resta fuori', () => {
  const tante = Array.from({ length: 60 }, (_, i) => M.voce({ id: `n${i}`, da: `m${i}@x.it`, data: '2026-09-02T08:00:00', oggetto: `Oggetto ${i}` }, { riassunto: 'r'.repeat(300) }, ORA));
  const s = M.sezioneChat(tante, { ora: ORA, max: 2000 });
  assert.ok(s.length <= 2000);
  assert.match(s, /la sezione continua/);
  assert.match(M.sezioneChat(tante, { ora: ORA }), /In tutto 60 mail lette: 20 non sono nell'indice/);
});
