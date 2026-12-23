// #1097.2 — le letture di uno stesso giro della chat partono insieme, e si controllano contro quello che il modello aveva
// davanti a inizio giro: un documento letto in un giro prima resta, e la ricerca che ne porta fuori un pezzo chiede l'OK.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['tabColor', 'constants', 'preferences', 'cmdClassify', 'actionLevels', 'guardianoStatico', 'urlExfil']) require(join(ROOT, 'src', 'shared', `${f}.js`));
const { eseguiGiro } = require(join(ROOT, 'src', 'main', 'services', 'giroAzioni.js'));
const L = globalThis.SN_ACTION_LEVELS;
const X = globalThis.SN_URL_EXFIL;

const DOC_DI_PRIMA = {
  type: 'LEGGI_DOCUMENTO', percorso: 'contratto.txt',
  _output: { documentRead: 'contratto.txt', text: 'Contratto di locazione. Inquilino Mario Rossi, canone mensile 740 euro, scadenza 2027.' },
};
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

// Come il dispatch: la porta delle uscite prima del livello, il livello dal registro, poi l'esito.
function finto({ durate = {} } = {}) {
  const diario = [];
  const avvia = async (a, { contesto }) => {
    diario.push(`parte ${a.id}`);
    const v = X.valutaUscita(a, { azioni: contesto });
    if (v.exfil) a._exfil = true;
    await pausa(durate[a.id] ?? 20);
    diario.push(`finisce ${a.id}`);
    const costo = L.costoFor(a);
    if (costo >= 2) return { executed: false, kept: true, needsConfirm: costo };
    return { executed: true, kept: true, output: a.type === 'LEGGI_DOCUMENTO' ? { text: 'Un altro documento.' } : { results: [{ title: 'x' }] } };
  };
  return { diario, avvia };
}
const opzioni = (extra) => ({
  fonti: [],
  apertura: (a) => a.type === 'NAVIGA',
  lettura: (a) => L.diSolaLettura(a.type),
  ...extra,
});

test('documento letto un giro prima + ricerca che ne porta fuori un pezzo nella stessa partita: l\'OK resta chiesto', async () => {
  const contesto = [DOC_DI_PRIMA];
  const { diario, avvia } = finto({ durate: { doc: 60, web: 10 } });
  const esiti = [];
  const azioni = [
    { id: 'doc', type: 'LEGGI_DOCUMENTO', percorso: 'altro.txt' },
    { id: 'web', type: 'CERCA_WEB', query: 'canone mensile 740 euro contratto Mario Rossi' },
  ];
  await eseguiGiro(azioni, opzioni({
    contesto, avvia,
    dopo: (a, res) => { esiti.push([a.id, res]); contesto.push({ ...a, _output: res.output }); },
  }));
  assert.deepEqual(diario.slice(0, 2), ['parte doc', 'parte web'], 'le due letture partono insieme');
  assert.deepEqual(esiti.map(([id]) => id), ['doc', 'web'], 'gli esiti arrivano nell\'ordine del modello');
  assert.equal(esiti[1][1].needsConfirm, 2, 'la ricerca chiede ancora l\'OK');
});

test('due ricerche dello stesso giro vanno insieme: il giro dura quanto la più lunga, non la somma', async () => {
  const { diario, avvia } = finto({ durate: { a: 250, b: 250 } });
  const t0 = Date.now();
  await eseguiGiro([{ id: 'a', type: 'CERCA_WEB', query: 'treni Milano' }, { id: 'b', type: 'CERCA_WEB', query: 'meteo Roma' }],
    opzioni({ contesto: [], avvia, dopo: () => {} }));
  assert.deepEqual(diario.slice(0, 2), ['parte a', 'parte b']);
  assert.ok(Date.now() - t0 < 450, `durata ${Date.now() - t0} ms`);
});

test('una lettura dopo un\'azione che cambia qualcosa aspetta il suo esito', async () => {
  const { diario, avvia } = finto();
  await eseguiGiro([
    { id: 'web', type: 'CERCA_WEB', query: 'tema scuro' },
    { id: 'imposta', type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: 'scuro' },
    { id: 'rileggi', type: 'LEGGI_IMPOSTAZIONI', cerca: 'tema' },
  ], opzioni({ contesto: [], avvia, dopo: () => {} }));
  assert.ok(diario.indexOf('parte rileggi') > diario.indexOf('finisce imposta'), diario.join(', '));
});

test('fermato dall\'utente: le azioni non ancora partite non partono, quelle partite finiscono e si raccontano', async () => {
  const { diario, avvia } = finto();
  let fermo = false;
  const consegnate = [];
  const r = await eseguiGiro([
    { id: 'w1', type: 'CERCA_WEB', query: 'uno' },
    { id: 'w2', type: 'CERCA_WEB', query: 'due' },
    { id: 'imposta', type: 'IMPOSTA_PREFERENZA', chiave: 'tema', valore: 'scuro' },
  ], opzioni({ contesto: [], avvia, fermo: () => fermo, dopo: (a) => { consegnate.push(a.id); fermo = true; } }));
  assert.equal(r.fermato, true);
  assert.deepEqual(consegnate, ['w1', 'w2']);
  assert.ok(!diario.includes('parte imposta'));
});

// #2796.1, #2796.2 — una modifica riproposta mentre aspetta l'OK, in qualunque forma, non riparte e non si rimostra; un giro
// che non porta niente di nuovo chiude. I passi sono quelli che usa la chat (proposte.passi), con la firma della chat.
function giroConProposte() {
  const P = require(join(ROOT, 'src', 'main', 'services', 'giroAzioni.js'));
  const proposte = P.proposteInAttesa(L.firmaModifica);
  const partite = [];
  // `insieme`: partono tutte prima di ogni esito, come le letture di fila.
  const giro = async (azioni, { insieme = false } = {}) => {
    const esiti = [];
    await eseguiGiro(azioni, {
      ...opzioni(insieme ? { lettura: () => true } : {}),
      contesto: [],
      ...proposte.passi({
        avvia: async (a) => {
          partite.push(a._callId);
          if (a.type === 'LEGGI_IMPOSTAZIONI') return { executed: true, kept: false, output: { voci: [a._letto || 'Installa gli aggiornamenti da solo: acceso'] } };
          return { executed: false, kept: true, needsConfirm: 2 };
        },
        dopo: async (a, res) => { esiti.push({ action: a, res }); },
        ritira: async (a, res) => { esiti.push({ action: a, res, ritirata: true }); },
      }),
    });
    return esiti;
  };
  const senzaNovita = (esiti) => proposte.senzaNovita(esiti, (e) => JSON.stringify(e.res.output || null));
  return { P, giro, partite, senzaNovita };
}
// Come arrivano dalla chat: gli argomenti del modello, il tipo e l'id della chiamata (`_callId`, fuori dalla firma).
const spegni = (id, valore = 'spento') => ({ type: 'IMPOSTA_PREFERENZA', chiave: 'aggiornamenti_automatici', valore, _callId: id });
const leggi = (id, extra = {}) => ({ type: 'LEGGI_IMPOSTAZIONI', cerca: 'aggiornamenti', _callId: id, ...extra });

test('una proposta già in attesa non riparte, anche se la copia arriva nello stesso giro, e un giro di sole copie chiude', async () => {
  const { P, giro, partite, senzaNovita } = giroConProposte();
  const primo = await giro([spegni('a1'), spegni('a2')], { insieme: true });
  assert.deepEqual(primo.map((e) => !!e.ritirata), [false, true], 'la copia partita insieme è riconosciuta dal suo esito');
  assert.equal(senzaNovita(primo), false, 'la prima proposta è nuova');
  assert.equal(P.chiudeIlTurno(primo), true, 'una proposta e la sua copia: il turno non ha niente da aggiungere');
  const secondo = await giro([spegni('b1')]);
  assert.equal(senzaNovita(secondo), true);
  const misto = await giro([spegni('c1'), spegni('c2', 'acceso')]);
  assert.equal(senzaNovita(misto), false, 'una proposta diversa è nuova');
  assert.deepEqual(partite, ['a1', 'a2', 'c2'], 'le copie viste prima di partire non partono');
  assert.equal(senzaNovita([]), false);
});

test('la stessa modifica scritta in un\'altra forma è la stessa proposta', async () => {
  const { giro, partite, senzaNovita } = giroConProposte();
  await giro([spegni('a', false)]);
  for (const [id, forma] of [['b', 'false'], ['c', 'spento'], ['d', 'off'], ['e', ' Spento ']]) {
    const esiti = await giro([spegni(id, forma)]);
    assert.equal(esiti[0].ritirata, true, `«${forma}» è la stessa modifica di false`);
    assert.equal(senzaNovita(esiti), true);
  }
  const altroNome = await giro([{ type: 'IMPOSTA_PREFERENZA', key: 'aggiornamenti_automatici', value: 'no', _callId: 'f' }]);
  assert.equal(altroNome[0].ritirata, true, 'anche coi nomi dei campi in inglese');
  assert.deepEqual(partite, ['a']);
  assert.notEqual(L.firmaModifica(spegni('x', false)), L.firmaModifica(spegni('y', true)), 'acceso e spento sono due modifiche');
  // Fuori dal registro delle modifiche vale l'azione scritta, senza i campi del main.
  assert.equal(L.firmaModifica({ type: 'CHIUDI_SCHEDE', quali: 'a', _targetIds: [1] }), L.firmaModifica({ quali: 'a', type: 'CHIUDI_SCHEDE' }));
  assert.notEqual(L.firmaModifica({ type: 'CHIUDI_SCHEDE', quali: 'a' }), L.firmaModifica({ type: 'CHIUDI_SCHEDE', quali: 'b' }));
});

test('un giro che ripete la proposta in attesa e una lettura con lo stesso esito chiude; con un esito nuovo no', async () => {
  const { giro, senzaNovita } = giroConProposte();
  assert.equal(senzaNovita(await giro([leggi('l1'), spegni('c1', false)])), false, 'primo giro: tutto nuovo');
  assert.equal(senzaNovita(await giro([leggi('l2'), spegni('c2', 'false')])), true, 'stessa lettura, stesso esito, stessa modifica');
  assert.equal(senzaNovita(await giro([leggi('l3', { _letto: 'cambiata' }), spegni('c3')])), false, 'la lettura ha dato un esito nuovo');
  assert.equal(senzaNovita(await giro([leggi('l4', { cerca: 'tema' }), spegni('c4')])), false, 'una lettura mai fatta è nuova');
  assert.equal(senzaNovita(await giro([leggi('l5')])), false, 'senza una proposta ripetuta la regola non vale');
});

test('#2796.3 — un id ripetuto in un giro dopo diventa unico nel turno; al modello torna il suo', () => {
  const { idDelleChiamate, perIlModello } = require(join(ROOT, 'src', 'main', 'services', 'giroAzioni.js'));
  const ids = idDelleChiamate();
  const azione = (id) => ({ type: 'LEGGI_IMPOSTAZIONI', _callId: id });
  const g1 = [azione('l1'), azione('c1')].map(ids.assegna);
  assert.deepEqual(g1.map((a) => a._callId), ['l1', 'c1'], 'al primo giro restano quelli del modello');
  assert.equal(g1[0]._idModello, undefined);
  ids.chiudiGiro();
  // L'avvio in diretta e l'azione del giro dicono lo stesso id.
  const inDiretta = ids.id('l1');
  const g2 = [azione('l1'), azione('nuovo')].map(ids.assegna);
  assert.equal(g2[0]._callId, inDiretta);
  assert.notEqual(g2[0]._callId, 'l1');
  assert.equal(perIlModello(g2[0]), 'l1');
  assert.equal(g2[1]._callId, 'nuovo');
  ids.chiudiGiro();
  const g3 = [azione('l1')].map(ids.assegna);
  assert.ok(![g1[0]._callId, g2[0]._callId].includes(g3[0]._callId), 'al terzo giro un id ancora nuovo');
  assert.equal(perIlModello(g3[0]), 'l1');
  // Un tentativo rifatto nello stesso giro (ripiego, rifiuto) tiene gli id del giro.
  assert.equal(ids.id('l1'), g3[0]._callId);
  assert.equal(ids.id(''), '', 'senza id resta senza: la scheda lo conta da sé');
});

test('le letture del giro sono quelle del registro', () => {
  for (const t of L.LETTURE) {
    assert.ok(L.REGISTRY[t], `${t} sta nel registro`);
    assert.equal(L.costoFor({ type: t }), 0, `${t} senza contesto è una lettura libera`);
  }
  for (const t of ['NAVIGA', 'IMPOSTA_PREFERENZA', 'ESEGUI_COMANDO', 'SALVA_APPUNTO']) assert.equal(L.diSolaLettura(t), false, t);
});
