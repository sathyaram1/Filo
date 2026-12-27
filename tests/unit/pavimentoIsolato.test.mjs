// #2844 — il pavimento del cancello dei modelli si legge in un thread: la prima lettura non ferma il processo, e il
// risultato è quello del pavimento letto sul posto, anche quando il thread non risponde.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Isolato = require('../../src/main/services/pavimentoIsolato.js');
const P = require('../../src/shared/pavimento.js');

const SYS = 'Rileggi un feedback che una persona sta per mandare: cerchi segreti, codici di accesso, il codice del telefono o del pc, carte e conti. Rispondi in JSON.';
const messaggi = () => [
  { role: 'system', content: SYS },
  { role: 'user', content: [
    { type: 'text', text: 'Il login non va: la mia password è Tr7#kq29Lm e il codice del mio telefono è 4829.' },
    { type: 'text', text: 'Niente di riservato qui, solo un’altra riga.' },
  ] },
  { role: 'assistant', content: 'Va bene.' },
];

// Prima di ogni altra: qui il pavimento non ha ancora letto niente, né nel processo né nel thread.
test('la prima lettura, che compila le regole, non ferma il processo principale', async () => {
  const fermo = { max: 0, ultimo: performance.now() };
  const t = setInterval(() => { const ora = performance.now(); fermo.max = Math.max(fermo.max, ora - fermo.ultimo); fermo.ultimo = ora; }, 5);
  const fuori = await Isolato.oscuraTutto(messaggi());
  clearInterval(t);
  assert.ok(!JSON.stringify(fuori).includes('Tr7#kq29Lm'), 'la password non esce');
  assert.ok(fermo.max < 100, `il processo è rimasto fermo ${Math.round(fermo.max)} ms`);
});

test('un testo preparato prima che il messaggio parta non si rilegge quando parte, anche con nomi da chiedere al dizionario', async () => {
  const contesto = 'La riunione è alle dieci. Codice Abbonamento del trasporto: vedi il foglio. Ricorda di comprare il pane per domenica.\n'.repeat(300);
  const crono = async (f) => { const t = performance.now(); await f(); return performance.now() - t; };
  await Isolato.prepara();
  const prima = await crono(() => Isolato.prepara([contesto]));
  // Intanto un'altra funzione manda le sue istruzioni, con parole mai viste accanto a un codice.
  await Isolato.oscuraTutto([{ role: 'user', content: 'Codice Gazebo della serra: chiedi al Giardiniere.' }]);
  const dopo = await crono(() => Isolato.oscuraTutto([{ role: 'system', content: contesto }]));
  assert.ok(dopo < prima / 3, `preparato in ${Math.round(prima)} ms, il messaggio ne aspetta altri ${Math.round(dopo)}`);
});

test('toglie quello che toglie il pavimento letto sul posto, e lascia gli stessi oggetti dove non toglie niente', async () => {
  const m = messaggi();
  const foto = Buffer.from('byte di una foto');
  m.push({ role: 'user', content: [{ type: 'image', dati: foto }] });
  const fuori = await Isolato.oscuraTutto(m);
  assert.deepEqual(fuori, P.oscuraTutto(m));
  assert.ok(JSON.stringify(fuori).includes(P.SEGNAPOSTO));
  assert.ok(!JSON.stringify(fuori).includes('4829'), 'il codice del telefono non esce');
  assert.equal(fuori[0], m[0], 'il messaggio senza niente da togliere è lo stesso');
  assert.equal(fuori[3].content[0].dati, foto, 'i byte restano quelli, non una copia');
  const pulito = [{ role: 'user', content: 'Il sito non carica le immagini.' }];
  assert.equal(await Isolato.oscuraTutto(pulito), pulito);
});

test('senza risposta del thread, o con una risposta storta, il pavimento si legge nel processo', async () => {
  for (const thread of [async () => null, async () => ['una sola'], async () => { throw new Error('rotto'); }, async (t) => t.map(() => 42)]) {
    const m = messaggi();
    const fuori = await Isolato.oscuraTutto(m, { thread });
    assert.deepEqual(fuori, P.oscuraTutto(m));
    assert.ok(!JSON.stringify(fuori).includes('Tr7#kq29Lm'));
  }
});
