// #1834, D-447 — un'etichetta con le maiuscole non distingue da sola «Event code» da «Telegram code»: una parola che il
// dizionario di Filo conosce passa col suo numero, salvo i servizi col nome di una parola comune. Senza il dizionario
// l'etichetta resta coperta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
const P = require('../../src/shared/pavimento.js');
const Isolato = require('../../src/main/services/pavimentoIsolato.js');
const S = P.SEGNAPOSTO;

// La strada di ogni chiamata a un modello: dizionario vero, thread vero.
const manda = async (righe) => (await Isolato.oscuraTutto(righe.map((content) => ({ role: 'user', content })))).map((m) => m.content);

test('senza il dizionario un\'etichetta con le maiuscole resta coperta', () => {
  assert.equal(P.oscura('Codice Abbonamento 48291375'), `Codice Abbonamento ${S}`);
  assert.equal(P.oscura('Event code: 739204'), `Event code: ${S}`);
});

test('le etichette comuni con le maiuscole o in inglese a inizio riga arrivano al modello col numero', async () => {
  const righe = ['Codice Abbonamento 48291375', 'CODICE ABBONAMENTO 48291375', 'CODICE ABBONAMENTO: 48291375', 'Event code: 739204',
    'Event Code: 739204', 'EVENT CODE: 739204', 'Course code: 4829', 'Membership code: 48291375', 'Codice Corso: 4829', 'Codice Evento\n739204',
    'Codice Identificativo: 482913', 'Codice Gara 482913', 'Codice Modello: 4829', 'Codice Aula 1203',
    'Codice del Corso: 4829', 'Il Codice del tuo Abbonamento è 48291375', 'Codice Utente | 551902', 'Your Event Code is 739204',
    'Codice dell\'Esame: 48291', 'Codice dell’Esame: 48291', 'Codice per il Corso: 4829', 'Codice di Abbonamento: 48291375',
    'Grazie da Vinted. Event code: 739204', 'Codice Abbonamento Annuale: 48291375', 'CODICE ABBONAMENTO ANNUALE 48291375', 'Codice Corso di Laurea: 4829',
    'Codice Identificativo Gara 482913', 'Codice Utente Web: 551902', 'Codice Abbonamento n° 48291375'];
  assert.deepEqual(await manda(righe), righe);
});

test('i codici che aprono qualcosa restano coperti anche con le maiuscole', async () => {
  const casi = [
    // Servizi: sconosciuti al dizionario, o col nome di una parola comune.
    ['Telegram code: 48291', '48291'], ['Telegram Code: 48291', '48291'], ['TELEGRAM CODE: 48291', '48291'], ['Signal code: 482913', '482913'],
    ['Il tuo codice Amazon è 640317', '640317'], ['Codice Amazon: 640317', '640317'], ['551902 is your Instagram code', '551902'],
    ['WhatsApp code 482-913', '482-913'], ['Codice Intesa: 482913', '482913'], ['Codice Poste 482913', '482913'], ['Apple code: 482913', '482913'],
    ['Steam Guard code: 48291', '48291'], ['Epic Games Code: 482913', '482913'], ['Vinted code: 4829', '4829'], ['Google Play Code: 482913', '482913'],
    ['Crypto.com code: 482913', '482913'], ['Battle.net Code: 482913', '482913'], ['Capital One code: 482913', '482913'],
    ['American Express Code: 482913', '482913'],
    ...['Libero', 'Credit Agricole', 'Just Eat', 'Citi', 'Trade Republic', 'Tre', 'Sisal', 'Idealista', 'Plenitude', 'Verti', 'Free Now', 'Match', 'Box', 'Banca Popolare']
      .flatMap((b) => [[`${b} code: 482913`, '482913'], [`Il tuo codice ${b} è 482913`, '482913'], [`Codice ${b}: 482913`, '482913']]),
    // Il monouso che fa un'azione.
    ['Registration code: 482913. Expires in 10 minutes.', '482913'], ['Codice Firma: 482913', '482913'], ['Codice Pagamento: 482913 valido 5 minuti', '482913'],
    ['Payment Code: 482913', '482913'], ["Codice per l'Iscrizione: 482913", '482913'], ['Entrance Code: 4829', '4829'], ['Setup Code: 48291736', '48291736'],
    ['Codice Internet Banking: 482913', '482913'], ['Codice Blocco Schermo: 4829', '4829'],
    // Le parole del monouso e le cose che si aprono.
    ['Codice Di Verifica: 482913', '482913'], ['Security Code: 482913', '482913'], ['Verification Code: 482913', '482913'], ['Codice OTP 482913', '482913'],
    ['Codice Cancello: 4829', '4829'], ['Gate Code: 4829', '4829'], ['Codice Telefono 4829', '4829'], ['Account Code: 482913', '482913'],
    ['Codice Conto: 482913', '482913'], ['Codice TAN 482913', '482913'], ['Pass code: 4829', '4829'], ['Master Code: 4829', '4829'],
    ['Approval code: 482913', '482913'], ['Codice Temporaneo 482913', '482913'], ['Codice PIN 4829', '4829'], ['Backup Code: 48291736', '48291736'],
    ['My Room Code: 4829', '4829'], ['Codice per la Stanza: 4829', '4829'], ['Codice per il Pagamento: 482913', '482913'],
    // Davanti a «code» una parola che non dice di che cosa è il codice.
    ['Enter code: 482913', '482913'], ['Your code: 482913', '482913'], ['Ton code : 482913', '482913'], ['Dein Code: 482913', '482913'],
    ['6-Digit Code: 482913', '482913'], ['Codice Valido: 482913', '482913'], ['New Code: 482913', '482913'],
    ['Il codice di Anna è 4829', '4829'], ['Code of Anna: 4829', '4829'],
  ];
  const fuori = await manda(casi.map(([t]) => t));
  casi.forEach(([t, s], i) => assert.ok(!fuori[i].includes(s) && fuori[i].includes(S), `${t} → ${fuori[i]}`));
});

const copertiTutti = async (testi, numero = '482913') => {
  const fuori = await manda(testi);
  testi.forEach((t, i) => assert.ok(!fuori[i].includes(numero) && fuori[i].includes(S), `${t} → ${fuori[i]}`));
};

test('«codice» minuscolo e il nome maiuscolo in mezzo alla frase: il nome è proprio, anche se sta nel dizionario e in nessun elenco', async () => {
  await copertiTutti([
    ...['Turtle', 'Window', 'Green Window', 'Delta', 'Navy Federal', 'Citizens', 'Regions', 'Nationwide', 'Virgin Money', 'Best Buy', 'Bank of America', 'Agenzia delle Entrate']
      .flatMap((n) => [`Your ${n} code is 482913`, `Hi Marco, your ${n} code: 482913`, `482913 is your ${n} code`]),
    ...['Finestra', 'Prato Verde', 'Compass', 'Banco Desio', 'Reale Mutua', 'Fascicolo Sanitario', 'Agenzia delle Entrate']
      .flatMap((n) => [`Il tuo codice ${n} è 482913`, `Ecco il tuo codice ${n}: 482913`]),
  ]);
  const passano = ['Event code: 739204', '- Event code: 739204', 'Benvenuto. Event code: 739204', 'Your Event Code is 739204', 'Codice Abbonamento 48291375', 'CODICE ABBONAMENTO 48291375'];
  assert.deepEqual(await manda(passano), passano);
});

test('un nome tenuto da «of», «delle» o «&» si guarda intero, e i servizi dell\'elenco restano coperti anche in testa', async () => {
  await copertiTutti([
    ...['Bank of America', 'Agenzia delle Entrate', 'Marks & Spencer', 'House of Windows'].flatMap((n) => [`${n} code: 482913`, `${n} Code: 482913`, `${n.toUpperCase()} CODE: 482913`]),
    ...['Delta', 'United', 'Southwest', 'Best Buy', 'Tesla', 'Ford', 'Honda', 'Workday', 'Mercury', 'Ramp', 'Gusto', 'Grok', 'Tile', 'Remind', 'Rover', 'Calm', 'Navy Federal', 'Citizens']
      .flatMap((n) => [`${n} code: 482913`, `${n} Code: 482913`]),
    ...['Compass', 'Banco Desio', 'Reale Mutua', 'Fascicolo Sanitario', 'Agenzia delle Entrate'].map((n) => `Codice ${n}: 482913`),
  ]);
});

test('le parole di un codice monouso o d\'accesso restano coperte con ogni maiuscola', async () => {
  await copertiTutti([
    ...['Confirm', 'Confirming', 'Dynamic', 'Factor', 'Bank', 'Banking', 'User', 'Instant'].flatMap((n) => [`${n} code: 482913`, `${n} Code: 482913`, `Your ${n.toLowerCase()} code is 482913`]),
    ...['Istantaneo', 'Generatore', 'Dinamico', 'Convalida', 'Validazione'].flatMap((n) => [`Codice ${n}: 482913`, `Il codice ${n.toLowerCase()} è 482913`]),
    'Il tuo Codice di Convalida è 482913', 'Codice convalida utente: 482913', 'Codice Abilitazione Servizio: 482913', 'Codice Sottoscrizione Contratto: 482913',
    'Guest code: 482913', 'Codice Riscatto: 482913',
  ]);
});

test('ogni marchio di brands.js sta nell\'elenco dei servizi', () => {
  const { BRANDS } = require('../../src/main/services/safebrowse/brands.js');
  const { SERVIZI } = require('../../src/shared/etichetteMaiuscole.js');
  assert.deepEqual(BRANDS.map((b) => b.token).filter((t) => !SERVIZI.has(t)), []);
});

// #1589.6, D-556 — il documento sulla privacy lo promette con gli stessi esempi: se la regola cambia, cambia anche lui.
test('il documento sulla privacy dice quali codici con la maiuscola restano nascosti, ed è quello che succede', async () => {
  const doc = readFileSync(new URL('../../transparency/privacy-completa.md', import.meta.url), 'utf8');
  const frase = /Con l'iniziale maiuscola il nome dopo «codice»[\s\S]*?e lo trovi sulla pagina\./.exec(doc);
  assert.ok(frase, 'il documento non dice cosa succede a un codice con la maiuscola');
  const [restano, spariscono] = frase[0].split('Con ogni altro nome sparisce');
  const esempi = (t) => [...t.matchAll(/«([^»]+)»/g)].map((m) => m[1]).filter((e) => e !== 'codice').map((e) => `${e}: 482913`);
  assert.equal(esempi(restano).length, 2);
  assert.equal(esempi(spariscono).length, 2);
  assert.deepEqual(await manda(esempi(restano)), esempi(restano));
  for (const t of await manda([...esempi(spariscono), 'Codice Zorblax: 482913', 'Codice Zorblax: n. 482913'])) assert.ok(t.endsWith(S), t);
});

test('se il thread non risponde vale la stessa risposta, letta nel processo', async () => {
  const m = [{ role: 'user', content: 'Ticket Code: 48291\nLesson code: 739204\nSignal code: 482913' }];
  const fuori = await Isolato.oscuraTutto(m, { thread: async () => null });
  assert.equal(fuori[0].content, `Ticket Code: 48291\nLesson code: 739204\nSignal code: ${S}`);
});

test('un testo già letto senza il dizionario si rilegge quando la parola si impara', () => {
  const lungo = `${'Una riga qualunque della pagina.\n'.repeat(400)}Gazebo code: 739204`;
  assert.ok(P.oscuraRicordata(lungo).endsWith(S));
  P.imparaNomiComuni(['gazebo']);
  assert.ok(P.oscuraRicordata(lungo).endsWith('739204'));
});

test('cercare le parole da chiedere non rallenta un testo grosso', () => {
  const grosso = 'Codice Abbonamento 48291375, Event code: 739204, il codice della pagina e altre parole. '.repeat(12000);
  let parole = [];
  const c = costoInUnita(() => { parole = P.paroleDaRiconoscere(grosso); }, { tetto: 60 });
  assert.ok(c.entro, c.come);
  assert.ok(parole.includes('abbonamento'));
});
