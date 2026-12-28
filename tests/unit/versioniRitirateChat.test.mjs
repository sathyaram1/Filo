// #2120 — l'owner ritira e rimette una versione chiedendolo in chat: passa dallo stesso canale di Gestione, una versione
// alla volta, e l'annullo disfa solo il suo cambio. Il server è finto; voce, azioni e registro sono quelli veri.

import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { caricaModuli, service } from '../helpers/gestioneDaChat.mjs';

caricaModuli();
const Registro = service('registroCambi.js');
const Gestione = service('gestioneDaChat.js');
const Azioni = service('azioni/gestione.js');
Registro.avvia();
const G = globalThis.SN_IMPOSTAZIONI_GESTIONE;
const V = globalThis.SN_VERSIONI_RITIRATE;
const { MSG } = globalThis.SN_MSG;

let ritirate; let scritture; let intanto;
const pubblicate = ['0.3.12', '0.3.11', '0.3.10', '0.3.9'];
beforeEach(() => { ritirate = ['0.3.9']; scritture = []; intanto = null; });
Gestione.porte.owner = () => true;
Gestione.porte.annuncia = () => {};
Gestione.porte.manda = async (m) => {
  if (m.type === MSG.VERSIONI_RITIRATE_GET) return { ok: true, ritirate, pubblicate };
  assert.equal(m.type, MSG.VERSIONI_RITIRATE_SET);
  scritture.push([m.versione, m.ritirata]);
  if (intanto) intanto();
  ritirate = V.conSenza(ritirate, m.versione, m.ritirata);
  return { ok: true, versione: m.versione, ritirate, avviso: m.ritirata && m.versione === '0.3.12' ? V.AVVISO_ULTIMA : '' };
};

async function chiedi(valore, chiave = 'versioni ritirate') {
  const a = { type: 'IMPOSTA_GESTIONE', chiave, valore };
  const per = {};
  const no = await Azioni.prepara.IMPOSTA_GESTIONE(a, { perEsecuzione: per });
  return { a, no, esegui: () => Registro.con({ via: 'chat' }, () => Azioni.IMPOSTA_GESTIONE(a, per)) };
}

test('«ritira la 0.3.12» in chat: dice cosa entra, ritira solo quella, e avvisa che da filo.red si scarica ancora', async () => {
  for (const nome of ['versioni ritirate', 'versione ritirata', 'versioniRitirate']) assert.equal(G.trova(nome).voce?.chiave, 'versioniRitirate', nome);
  const { a, no, esegui } = await chiedi('ritira la v0.3.12');
  assert.equal(no, null);
  assert.deepEqual(scritture, []);
  assert.match(a._gestione.nota, /^Entra: 0\.3\.12\.$/);
  assert.equal(a._gestione.allenta, false);
  const r = await esegui();
  assert.deepEqual(scritture, [['0.3.12', true]]);
  assert.equal(r.output.dopo, '0.3.12, 0.3.9');
  assert.equal(r.output.avviso, V.AVVISO_ULTIMA);
});

test('un numero da solo si ritira senza rimettere le altre, e l\'ordine è quello delle versioni', async () => {
  const { esegui } = await chiedi('0.3.10');
  assert.equal((await esegui()).output.avviso, undefined);
  assert.deepEqual(ritirate, ['0.3.10', '0.3.9']);
});

test('rimettere una versione vuole la parola «conferma»', async () => {
  for (const detto of ['rimetti 0.3.9', 'togli: 0.3.9']) {
    const { a, no } = await chiedi(detto);
    assert.equal(no, null, detto);
    assert.equal(a._gestione.allenta, true, detto);
    assert.match(a._gestione.nota, /Esce: 0\.3\.9\./);
  }
  await (await chiedi('rimetti 0.3.9')).esegui();
  assert.deepEqual(scritture, [['0.3.9', false]]);
});

test('quello che non è una versione, che non è uscita o che è già così si ferma prima del riquadro', async () => {
  for (const [detto, frase] of [['0.3', /numero intero/], ['togli', /numero intero/], ['<b>0.3.12</b>', /numero intero/], ['0.3.99', /non risulta pubblicata/],
    ['ritira 0.3.12, 0.3.11', /una versione alla volta/], ['', /manca il valore/], ['ritira 0.3.9', /è già 0\.3\.9/], ['rimetti 0.3.11', /è già 0\.3\.9/]]) {
    const { no } = await chiedi(detto);
    assert.match(no?.output.error || '', frase, detto);
  }
  assert.deepEqual(scritture, []);
});

test('annullare un ritiro disfa solo quello: una versione ritirata da un\'altra parte resta ritirata', async () => {
  await (await chiedi('ritira 0.3.11')).esegui();
  ritirate = ['0.3.12', ...ritirate];
  assert.equal((await Registro.annulla(null, { via: 'chat' })).motivo, 'conferma');
  assert.equal((await Registro.annulla(null, { via: 'chat', confermato: true })).ok, true);
  assert.deepEqual(scritture, [['0.3.11', true], ['0.3.11', false]]);
  assert.deepEqual(ritirate, ['0.3.12', '0.3.9']);
});

test('un altro ritiro nello stesso momento: l\'annullo non sa quale disfare, lo dice e non tocca niente', async () => {
  intanto = () => { ritirate = ['0.3.12', ...ritirate]; intanto = null; };
  await (await chiedi('ritira 0.3.11')).esegui();
  const r = await Registro.annulla(null, { via: 'chat', confermato: true });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /si rimette a mano.*manage\.html#stats/);
  assert.deepEqual(ritirate, ['0.3.12', '0.3.11', '0.3.9']);
});
