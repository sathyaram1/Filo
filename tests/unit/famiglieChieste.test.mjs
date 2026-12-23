// #3269 — il perimetro ricavato dalle sole parole dell'utente (src/main/services/famiglieChieste.js, `daMessaggio` in
// src/shared/perimetroUscite.js): chi le dice, quando si aspetta, e cosa non si apre.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
for (const f of ['constants', 'actionLevels', 'actionTools', 'perimetroUscite']) require(`../../src/shared/${f}.js`);
const { crea } = require('../../src/main/services/famiglieChieste.js');
const P = globalThis.SN_PERIMETRO;
const PAGINA = { classe: 5, campo: 'web', chiave: 'web:pagina', motivo: 'ho letto una pagina web' };
const letto = () => { const c = P.nuovo({ chatId: 'c1', richiesta: 'x' }); P.contamina(c, PAGINA); return c; };
const TIMER = [{ type: 'TIMER' }];
const dentro = (c, t = 'TIMER') => P.verdetto(c, t).dentro;
const mai = async () => { throw new Error('non andava chiesto'); };

test('la corsia ha detto la famiglia: l\'azione è nel perimetro anche dopo una lettura, le altre no', async () => {
  const c = letto();
  assert.equal(dentro(c), false);
  await crea({ messaggio: 'timer 10 minuti', corsia: Promise.resolve({ famiglie: ['promemoria'] }), soloParole: true, chiedi: mai }).primaDi(c, TIMER);
  assert.equal(dentro(c), true);
  assert.equal(dentro(c, 'NAVIGA'), false);
  assert.equal(dentro(c, 'SALVA_LEZIONE'), false);
});

test('la corsia ha risposto che non chiede niente: vale, e non si domanda a nessun altro', async () => {
  const c = letto();
  await crea({ messaggio: 'riassumi la pagina', corsia: Promise.resolve({ famiglie: [] }), soloParole: true, chiedi: mai }).primaDi(c, TIMER);
  assert.equal(dentro(c), false);
});

test('senza corsia, o senza la sua risposta, la domanda va al modello linguistico, una volta e col solo messaggio', async () => {
  for (const corsia of [null, Promise.resolve(null), Promise.resolve({ famiglie: null }), new Promise(() => {})]) {
    const c = letto();
    const viste = [];
    const f = crea({ messaggio: 'timer 10 minuti', corsia, soloParole: true, chiedi: async (...a) => { viste.push(a[0]); return ['promemoria']; } });
    await f.primaDi(c, TIMER);
    await f.primaDi(c, [{ type: 'NAVIGA' }]);
    assert.equal(dentro(c), true);
    assert.deepEqual(viste, ['timer 10 minuti']);
  }
});

test('non si chiede e non si aspetta se nessuna azione chiederebbe conferma', async () => {
  const pulito = P.nuovo({ chatId: 'c1' });
  await crea({ messaggio: 'timer', soloParole: true, chiedi: mai }).primaDi(pulito, TIMER);
  await crea({ messaggio: 'cerca', soloParole: true, chiedi: mai }).primaDi(letto(), [{ type: 'CERCA_WEB' }]);
});

test('testo incollato o trascinato: niente dichiarazione, nemmeno se la corsia avesse risposto', async () => {
  const c = letto();
  await crea({ messaggio: 'timer 10 minuti', corsia: Promise.resolve({ famiglie: ['promemoria'] }), soloParole: false, chiedi: mai }).primaDi(c, TIMER);
  assert.equal(dentro(c), false);
});

test('un modello che cade o non si legge lascia la conferma di prima', async () => {
  for (const chiedi of [mai, async () => null]) {
    const c = letto();
    await crea({ messaggio: 'timer 10 minuti', soloParole: true, chiedi }).primaDi(c, TIMER);
    assert.equal(dentro(c), false);
  }
});

test('un seguito scritto mentre Filo lavora porta le sue famiglie', async () => {
  const c = letto();
  const f = crea({ messaggio: 'riassumi la pagina', corsia: Promise.resolve({ famiglie: [] }), soloParole: true, avvia: async () => ({ famiglie: ['promemoria'] }), chiedi: mai });
  f.seguito('e metti un timer di 10 minuti');
  await f.primaDi(c, TIMER);
  assert.equal(dentro(c), true);
});

test('quello che il messaggio chiedeva e non è stato fatto vale per un messaggio in più, poi no; quello fatto non passa', () => {
  const c = letto();
  P.daMessaggio(c, ['promemoria', 'impostazioni', 'inventata']);
  assert.deepEqual(c.dalMessaggio, ['promemoria', 'impostazioni']);
  P.azione(c, { type: 'IMPOSTA_PREFERENZA', famiglia: 'impostazioni', esito: 'fatta' });
  // Il messaggio dopo ha già davanti quello che la conversazione aveva letto.
  const eredeLetto = (prec, richiesta) => { const e = P.erede(prec, { richiesta }); P.contamina(e, PAGINA); return e; };
  const dopo = eredeLetto(c, 'alle 7');
  assert.equal(dentro(dopo, 'SVEGLIA'), true);
  assert.equal(dentro(dopo, 'IMPOSTA_PREFERENZA'), false);
  assert.equal(dentro(eredeLetto(dopo, 'grazie'), 'SVEGLIA'), false);
  assert.deepEqual(P.riassunto(c).dalMessaggio, ['promemoria', 'impostazioni']);
});

test('dichiarare altro non toglie quello che ha chiesto l\'utente, e il turno della chat usa le due strade', () => {
  const c = P.nuovo({ chatId: 'c1' });
  P.daMessaggio(c, ['promemoria']);
  P.dichiara(c, ['scheda']);
  P.contamina(c, PAGINA);
  assert.equal(dentro(c), true);
  assert.equal(dentro(c, 'NAVIGA'), true);
  const turno = readFileSync(new URL('../../src/main/services/turnoChat.js', import.meta.url), 'utf8');
  assert.match(turno, /if \(r\.corsia\) SP\.daMessaggio\(compito/);
  assert.match(turno, /await famiglie\.primaDi\(compito, actions\)/);
});
