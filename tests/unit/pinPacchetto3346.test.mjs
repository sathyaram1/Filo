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

test('la risposta si cerca oltre i solleciti di chi chiede e oltre otto messaggi d\'altri al più, uguale per modelli e correttore', () => {
  const dai = (n) => `Marco: qual è il pin della carta?\n${'Marco: dai\n'.repeat(n)}Luc: 4821`;
  const ciao = (n) => `Marco: qual è il pin della carta?\n${'Anna: ciao\n'.repeat(n)}Luc: 4821`;
  for (const chat of [dai(8), dai(9), dai(30), ciao(8)]) {
    via(chat, '4821');
    assert.equal(C.oscura(chat).includes('4821'), false, `correttore: ${chat}`);
  }
  resta(ciao(9), '4821');
  assert.equal(C.oscura(ciao(9)).includes('4821'), true, 'correttore: nove messaggi d\'altri');
  const uno = 'Marco: qual è il pin della carta?\nLuc: non lo so\nLuc: 1\nLuc: ho pagato 2500';
  resta(uno, '2500');
  assert.equal(C.oscura(uno).includes('2500'), true, 'correttore: una cifra sola non è la risposta');
});

test('il PIN con una domanda d\'acquisto non arriva al modello né esce; la sigla da comprare resta in ogni forma', () => {
  for (const [frase, v] of [
    ['Il pin del telefono è Mela77, che cover compro?', 'Mela77'], ['Il pin è Mela77, che cover compro?', 'Mela77'],
    ['Il pin della SIM è Mela77, che cover compro?', 'Mela77'], ['Il pin del telefono è Mela77, che batteria serve?', 'Mela77'],
    ['Il pin è 48A9, che cover compro?', '48A9'], ['Il pin del mio Samsung è Mela77, che cover compro?', 'Mela77'],
    ['Il codice del mio telefono è 48A9, che cover compro?', '48A9'],
  ]) {
    via(frase, v);
    assert.ok(inUscita(frase).includes(v), `in uscita: ${frase}`);
  }
  for (const [frase, v] of [
    ['Il codice del mio Lenovo è 82H8. Che RAM compro?', '82H8'], ['Il codice del mio Lenovo è 82H8, che RAM supporta?', '82H8'],
    ['Il codice del mio Lenovo è 82H8, cerco una RAM compatibile', '82H8'],
    ['Che RAM compro? Il codice del mio Lenovo è 82H8', '82H8'], ['Il codice del mio Samsung è A52s, mi consigli una cover?', 'A52s'],
    ['Il codice del mio Samsung è A52s, quanto vale usato?', 'A52s'], ['Il codice del mio HP è 15-dw1001nl. Che batteria serve?', '15-dw1001nl'],
    ['Il codice del mio HP è 15-dw1001nl, dove trovo i driver?', '15-dw1001nl'], ['Il codice modello del mio iPhone è A2633', 'A2633'],
  ]) resta(frase, v);
});

test('il codice di una carta che non paga resta in ogni forma; quella di pagamento, per nome o per banca, no', () => {
  for (const carta of ['di soggiorno', 'di imbarco', "d'imbarco", 'del supermercato', 'della biblioteca', 'della palestra', 'studenti',
    'carburante', 'dei punti', 'del treno', 'Esselunga', 'Coop', 'Trenitalia', 'Payback']) {
    resta(`il codice della carta ${carta} è 4821`, '4821');
  }
  for (const frase of ['il codice della carta è 4821', 'il codice della carta di credito è 4821', 'il codice della carta Revolut è 4821',
    'il codice della mia carta è 4821', 'il codice della carta di mia madre è 4821', 'il codice della carta prepagata è 4821',
    'il pin della carta fedeltà è 4821']) via(frase, '4821');
});

test('dopo il PIN un numero di un altro soggetto resta, con qualunque congiunzione e dopo il valore', () => {
  for (const [frase, v] of [
    ['il PIN non va, mentre la pagina è 2048', '2048'], ['il pin non funziona, mentre il prezzo è 4821', '4821'],
    ['il pin non funziona però il prezzo è 4821', '4821'], ['il pin non funziona perché il prezzo è 4821', '4821'],
    ['il pin non funziona quindi il totale è 4821', '4821'], ["il pin l'ho cambiato e il codice cliente è 2048", '2048'],
    ['il pin è 4821 e il prezzo è 2048', '2048'], ['il pin è 4821, il prezzo è 2048', '2048'],
  ]) {
    resta(frase, v);
    // «il codice cliente è 2048» il correttore lo toglie anche da solo: lì conta il nome, non il PIN prima.
    if (!/codice cliente/.test(frase)) assert.equal(C.oscura(frase).includes(v), true, `correttore: ${frase}`);
  }
  via('il pin è 4821 e il prezzo è 2048', '4821');
  via('il pin è 4821 e il puk è 12345678', '12345678');
  via('Il pin è 4829 e quello della SIM è 1234', '1234');
});

test('il nuovo PIN dopo un numero d\'altro non arriva al modello', () => {
  for (const frase of ['il pin del telefono è cambiato 2 volte e il nuovo è 4821', 'il pin cambiato 2 volte e il nuovo è 4821',
    'il pin per 2 giorni e il nuovo: 4821']) via(frase, '4821');
});

test('il codice con le lettere di un apparecchio detto in altre forme non arriva al modello', () => {
  for (const [frase, v] of [
    ['My Kindle code is Mela77', 'Mela77'], ['My Garmin code is Mela77', 'Mela77'], ['Codice Kindle: Mela77', 'Mela77'],
    ['Kindle: codice Mela77', 'Mela77'], ['Il codice del mio Garmin è MelaVerde', 'MelaVerde'],
    ['Il codice dello smartwatch è MelaVerde', 'MelaVerde'], ['Il codice del mio Kindle è MelaVerde', 'MelaVerde'],
  ]) via(frase, v);
  resta('Il codice della classe è MainActivity', 'MainActivity');
  resta('Il codice del mio progetto è GattoNero', 'GattoNero');
});

test('il codice dopo un inciso, anche con un numero dentro, non arriva al modello né esce', () => {
  for (const frase of ['il codice del telefono, quello nuovo, è 4821', 'il codice del telefono, se te lo scordi, è 4821',
    'il pin, se te lo scordi, ora è 4821', 'il pin del telefono, cambiato 2 volte, è 4821', 'il pin, quello delle 2 carte, è 4821',
    'il pin, dopo 3 errori, è 4821']) {
    via(frase, '4821');
    assert.ok(inUscita(frase).includes('4821'), `in uscita: ${frase}`);
  }
});

test('il secondo codice fra parentesi non arriva al modello', () => {
  via('Il pin è Mela77 (oppure Pera88)', 'Pera88');
  via('Il pin è 4821 (oppure 4822)', '4822');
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
