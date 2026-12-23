// #1690.1 — «sono stnaco.no grazie» è uno spazio dimenticato dopo il punto, «amazon.it» un indirizzo: la parola sbagliata
// davanti a un punto senza spazio è un candidato del correttore, coi dizionari e gli elenchi veri dell'app.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const D = require('../../src/main/services/dizionarioDiFilo.js');
const { nonIndirizzi, PROPOSTE_MAX } = require('../../src/main/services/puntoAttaccato.js');
const C = globalThis.SN_CORRETTORE;

const pronto = D.prepara({ locale: 'it-IT' });
const spazi = async (nomi, lingua) => {
  assert.equal(await pronto, true);
  const v = await nonIndirizzi(nomi, lingua);
  return nomi.filter((_, i) => v[i]);
};

// Le parole segnate in una frase, come le trova la pagina.
async function segnate(testo, lingua = 'it') {
  const punti = C.puntiStretti(testo);
  const giusti = await spazi(punti.map((p) => p.nome), lingua);
  const attaccati = new Set(punti.filter((p) => giusti.includes(p.nome)).map((p) => p.start));
  const parole = C.parole(testo).map((p) => p.parola.replace(/’/g, "'"));
  const v = await D.sbagliate(parole);
  const sbagliate = new Set(parole.filter((_, i) => v[i]));
  return C.senzaSovrapposti([
    ...C.erroriFissi(testo, { attaccati }), ...C.candidatiDizionario(testo, { sbagliata: (p) => sbagliate.has(p), attaccati }),
  ]).map((s) => s.segment);
}

test('una parola sbagliata col punto attaccato a una parola corta è segnata, anche se la fine è un dominio vero', async () => {
  for (const [testo, attesa] of [
    ['sono stnaco.no grazie', 'stnaco'], ['ho fnito.ma poi torno', 'fnito'], ['ho fnito.la prossima volta', 'fnito'],
    ['sono andatto.il resto dopo', 'andatto'], ['ho manigato.se vuoi vieni', 'manigato'], ['sono stnaco.me ne vado', 'stnaco'],
    ['sono stnaco.io vado', 'stnaco'], ['ho fnito.in ogni caso ciao', 'fnito'], ['Sono Stnaco.no grazie', 'Stnaco'],
    ['ho fnito.grazie a tutti', 'fnito'], ['sono stnaco.dell\'altro parliamo dopo', 'stnaco'], ['ecco perchè.ma dopo', 'perchè'],
  ]) assert.deepEqual(await segnate(testo), [attesa], testo);
  assert.deepEqual(await segnate('I lvoe.it is great', 'en'), ['lvoe']);
});

test('i siti, i file e le abbreviazioni restano interi', async () => {
  for (const testo of [
    'preso su amazon.it ieri', 'ho letto ansa.it e repubblica.it oggi', 'uso claude.ai e openrouter.ai ogni giorno',
    'la pagina linktr.ee del bar', 'ne parla aftonbladet.se da ieri', 'apri indx.html e guarda', 'il file fnito.txt nuovo',
    'Preg.ma signora', 'il sito stnaco.no funziona', 'vai su stnaco.me adesso', 'stnaco.no', 'ciao\nstnaco.no\nciao',
    'la cartella foto/stnaco.no vecchia', 'il server stnaco.no:8080 risponde', 'il blog stnaco.info chiude', 'il mio pincopallo.it nuovo',
  ]) assert.deepEqual((await segnate(testo)).filter((p) => p !== 'html'), [], testo);
});

test('un elenco di nomi incollato non chiede proposte senza fine, e una domanda storta non passa', async () => {
  let chieste = 0;
  const finto = { sbagliate: async (l) => l.map((p) => p !== 'no'), proposte: async () => { chieste++; return []; } };
  const nomi = Array.from({ length: 300 }, (_, i) => `qzxw${'abcdefghij'[i % 10]}${i}.no`);
  const v = await nonIndirizzi(nomi, 'it', { D: finto, sito: () => false });
  assert.equal(v.length, 300);
  assert.equal(chieste, PROPOSTE_MAX);
  assert.equal(await nonIndirizzi('stnaco.no', 'it'), null);
  assert.deepEqual(await spazi([null, '', 'a b.no', '<b>.no', 'x'.repeat(500) + '.no'], 'it'), []);
  assert.equal(await nonIndirizzi(['stnaco.no'], 'it', { D: { sbagliate: async () => null }, sito: () => false }), null, 'dizionario non pronto');
});
