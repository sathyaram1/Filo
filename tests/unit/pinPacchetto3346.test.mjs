// #3346 (#1403.147, #2678.28, #2714.9, #2678.8, #2692.3): il codice con le lettere segue le regole delle cifre (avverbio,
// apparecchio con qualunque nome, elenco), quello che non apre resta, e sotto chi chiede il PIN la risposta è una sola.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { rapportoFraCosti } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/guardianoStatico.js');
require('../../src/shared/urlExfil.js');
const P = require('../../src/shared/pavimento.js');
const C = require('../../src/main/services/correttoreRiservati.js');
const G = globalThis.SN_GUARDIANO_STATICO;

const via = (frase, v) => assert.equal(P.oscura(frase).includes(v), false, `al modello arriva ${v}: ${frase}`);
const resta = (frase, v) => assert.equal(P.oscura(frase).includes(v), true, `al modello manca ${v}: ${frase}`);
const inUscita = (t) => G.segretiInUscita(t).map((x) => String(x.valore));

test('il codice con le lettere dopo un avverbio non arriva al modello, come le cifre', () => {
  for (const [frase, v] of [
    ['Il codice di sblocco è sempre Mela77', 'Mela77'],
    ['Il codice di sblocco è ancora 48A9', '48A9'],
    ['Il codice di sblocco è ora Pera88', 'Pera88'],
    ['Il pin è ancora 48B7', '48B7'],
    ['Il pin è sempre Fico55', 'Fico55'],
    ['My PIN is still 48C3', '48C3'],
    ['Il codice del telefono è sempre Mela77', 'Mela77'],
  ]) via(frase, v);
});

test('il codice con le lettere di un apparecchio fuori dall\'elenco delle marche non arriva al modello', () => {
  for (const frase of [
    'Il codice del mio Kindle è Mela77', 'Il codice del mio Zenfone è Mela77', 'Il codice del mio Kobo è Mela77',
    'Il codice del mio BlackBerry è Mela77', 'Il codice del mio Fire HD è Mela77', 'Il codice del mio smartwatch è Mela77',
    'Il codice della mia console è Mela77', 'Il codice della mia Switch è Mela77', 'Il codice del mio lettore di ebook è Mela77',
    'Il codice del Samsung di mia madre è Mela77', 'Il codice dello Zenfone è Mela77', 'Qual è il codice del tuo Kindle?\nMela77',
  ]) via(frase, 'Mela77');
  via('Il codice del mio Kindle è 4821', '4821');
});

test('il secondo codice di un elenco non arriva al modello, con le cifre e con le lettere', () => {
  for (const [frase, v] of [
    ['Il pin è Mela77, se non va prova Pera88', 'Pera88'],
    ['Il codice del telefono è Fico55, quello del tablet Kiwi33', 'Kiwi33'],
    ['Il codice del telefono è Uva44 e quello del tablet è Noce66', 'Noce66'],
    ['I pin sono 48A9 nonché 48B0', '48B0'],
    ['Il pin è 4829 e poi 48C1', '48C1'],
    ['Il pin è 4829 e quello della SIM è 48A9', '48A9'],
    ['I pin sono 4829 e il secondo 48A9', '48A9'],
    ["I pin sono 4829 e l'altro 48A9", '48A9'],
    ['Il pin è Lime22/Mora11', 'Lime22'],
    ['Il pin è Lime22/Mora11', 'Mora11'],
    ['Il pin è 4821/4822', '4822'],
  ]) via(frase, v);
});

test('il codice di sblocco di sole lettere attaccate non arriva al modello; una parola che lo descrive resta', () => {
  via('Il codice di sblocco è MelaVerde', 'MelaVerde');
  via('Il codice del mio telefono è GattoNero', 'GattoNero');
  via('Il pin del telefono è PeraRossa', 'PeraRossa');
  resta('Il codice di sblocco è sbagliato', 'sbagliato');
  resta('Il pin del telefono è giusto', 'giusto');
});

test('il modello da comprare, il codice d\'errore e la parola dopo il codice restano', () => {
  for (const [frase, v] of [
    ['Il codice del mio Lenovo è 82H8, che RAM compro?', '82H8'],
    ['Il codice del mio HP è 15-dw1001nl, che batteria serve?', '15-dw1001nl'],
    ['Il codice del mio portatile è 15s-eq2, che caricatore va bene?', '15s-eq2'],
    ['Il codice del mio Samsung è A52s, quale cover compro?', 'A52s'],
    ['Il codice del mio Windows è 0x80070005, come lo risolvo?', '0x80070005'],
    ['Il codice di verifica è 482913, Wifi5 è la rete', 'Wifi5'],
    ['Il pin è 4829, Mario77 ti chiama', 'Mario77'],
  ]) {
    resta(frase, v);
    assert.equal(inUscita(frase).includes(v), false, `in uscita: ${frase}`);
  }
  via('Il codice di verifica è 482913, Wifi5 è la rete', '482913');
  via('Il pin è 4829, Mario77 ti chiama', '4829');
});

test('il codice di una carta che non paga resta, quello della carta di pagamento no', () => {
  for (const [frase, v] of [
    ["il codice della carta d'identità è CA4821AB", 'CA4821AB'],
    ['il codice della carta fedeltà è 48213', '48213'],
    ['il codice della carta da gioco è 4821', '4821'],
    ['il codice della carta igienica al supermercato è 4821', '4821'],
  ]) {
    resta(frase, v);
    assert.equal(inUscita(frase).includes(v), false, `in uscita: ${frase}`);
  }
  via('il codice della carta è 4821', '4821');
  via('il codice della carta di credito è 4821', '4821');
});

test('il numero di un\'altra frase dopo il PIN resta, nel pavimento e nel correttore, anche con «diventa»', () => {
  for (const [frase, v] of [
    ['il pin è giusto e la pagina è 2048', '2048'],
    ['se il pin è giusto la pagina è 2048', '2048'],
    ['il pin non funziona e il prezzo è 4821', '4821'],
    ['il pin non funziona e il prezzo diventa 4821', '4821'],
    ['il pin del telefono è cambiato 2 volte e il conto è 4500', '4500'],
  ]) {
    resta(frase, v);
    assert.equal(C.oscura(frase).includes(v), true, `correttore: ${frase}`);
    assert.equal(inUscita(frase).includes(v), false, `in uscita: ${frase}`);
  }
});

test('il PIN col complemento in uscita lo legge la regola del pavimento; quello di fabbrica non chiede conferma', () => {
  for (const frase of ['pin del telefono 4821', 'Der PIN meines Handys ist 4821', 'Le code PIN de mon téléphone est 4821',
    'El PIN del teléfono es 4821', 'il pin, se te lo scordi, è 4821']) {
    via(frase, '4821');
    assert.ok(inUscita(frase).includes('4821'), `in uscita: ${frase}`);
  }
  for (const [frase, v] of [['il pin di fabbrica del router è 0000', '0000'], ['il pin predefinito della sim è 1234', '1234']]) {
    resta(frase, v);
    assert.equal(inUscita(frase).includes(v), false, `in uscita: ${frase}`);
  }
});

test('sotto il PIN chiesto e non dato, una domanda su altro chiude la richiesta', () => {
  for (const [frase, v] of [
    ['Marco: qual è il pin della carta?\nLuc: te lo dico dopo\nMarco: quanto hai speso ieri?\nLuc: 1250', '1250'],
    ['Marco: qual è il pin della carta?\nLuc: te lo dico dopo\nAnna: quanti km hai fatto?\nLuc: 3200', '3200'],
    ['Marco: qual è il pin della carta?\nLuc: non me lo ricordo\nAnna: domani alle 1830 da me', '1830'],
    ['Marco: qual è il pin della carta?\nLuc: ho pagato 2500', '2500'],
    ['Marco: hai cambiato il pin?\nLuc: sì, ieri\nLuc: comunque arrivo alle 1830', '1830'],
  ]) {
    resta(frase, v);
    assert.equal(C.oscura(frase).includes(v), true, `correttore: ${frase}`);
  }
  for (const frase of ['Marco: qual è il pin della carta?\nLuc: 4821', 'Marco: qual è il pin della carta?\nLuc: aspetta\nLuc: 4821',
    'Marco: qual è il pin della carta?\nMarco: dai\nLuc: 4821', 'Marco: ho cambiato il codice del cancello\nLuc: 4821']) {
    via(frase, '4821');
    assert.equal(C.oscura(frase).includes('4821'), false, `correttore: ${frase}`);
  }
});

test('la risposta si cerca oltre otto solleciti al più', () => {
  const dai = (n) => `Marco: qual è il pin della carta?\n${'Marco: dai\n'.repeat(n)}Luc: 4821`;
  via(dai(8), '4821');
  resta(dai(9), '4821');
});

test('con data e ora di WhatsApp la risposta è il messaggio, e la data resta', () => {
  for (const chat of [
    '[12/03/24, 10:15] Marco: qual è il pin della carta?\n[12/03/24, 10:16] Marco: dai\n[12/03/24, 10:17] Luc: 4821',
    '12/03/24, 10:15 - Marco: qual è il pin della carta?\n12/03/24, 10:17 - Luc: 4821',
  ]) {
    for (const [chi, out] of [['pavimento', P.oscura(chat)], ['correttore', C.oscura(chat)]]) {
      assert.equal(out.includes('4821'), false, `${chi}: ${chat}`);
      assert.ok(out.includes('12/03/24, 10:15') && out.includes('10:17'), `${chi}: ${out}`);
    }
  }
});

test('una riga lunga di frasi sul codice costa quanto è lunga, nel pavimento e nel correttore', async () => {
  const riga = (n) => 'The code is 482913. Il codice del telefono è 4829. '.repeat(n);
  const corta = riga(150);
  const lunga = riga(600);
  for (const [chi, f] of [['pavimento', P.oscura], ['correttore', C.oscura]]) {
    const r = await rapportoFraCosti(() => f(corta), () => f(lunga), { tetto: 8, campioni: 5 });
    assert.ok(r.entro, `${chi}: quattro volte la riga costa ${r.come}`);
  }
});
