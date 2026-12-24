// #1589.1 — il pavimento copre solo i codici che aprono qualcosa: ogni altro «codice di qualcosa» arriva al modello col
// suo numero. Una password già riconosciuta si toglie a parola intera, maiuscole o no: non spezza le parole che la
// contengono («casa» in «casalinga»).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
const P = require('../../src/shared/pavimento.js');
const S = P.SEGNAPOSTO;

test('i codici che non aprono niente arrivano col numero; verifica, OTP e PIN restano coperti', () => {
  for (const t of ['Codice abbonamento 48291375', 'Il tuo codice utente è 551902', 'Codice evento 739204', 'Il codice del corso è 4829',
    'Codice gara 482913', 'Codice identificativo 482913', 'Il codice del modello è 4829', 'Il codice dell\'esame è 48291',
    'Codice aula 1203']) {
    assert.equal(P.oscura(t), t, t);
  }
  for (const [t, s] of [['codice di verifica 482913', '482913'], ['OTP 4829', '4829'], ['PIN 1234', '1234'],
    ['Codice di accesso 482913', '482913'], ['Codice di sblocco 4829', '4829'], ['Codice di recupero 48291736', '48291736'],
    ['Codice 2FA 482913', '482913'], ['Il tuo codice di conferma è 482913', '482913']]) {
    const fuori = P.oscura(t);
    assert.ok(!fuori.includes(s) && fuori.includes(S), t);
  }
});

test('il possessivo e «per» non fanno di un codice innocuo un segreto; quelli che aprono qualcosa restano coperti', () => {
  for (const t of ['Il codice del tuo abbonamento è 48291375', 'Ecco il codice del tuo abbonamento: 48291375',
    'Il codice per il corso è 4829', "Il codice per l'esame è 48291", 'Il codice del vostro evento: 739204',
    'Il codice del mio abbonamento è 48291375', 'Il codice per i corsi è 4829']) {
    assert.equal(P.oscura(t), t, t);
  }
  for (const [t, s] of [['Il codice del tuo telefono è 4829', '4829'], ['Il codice della tua carta è 4829', '4829'],
    ['Il codice per entrare è 4829', '4829'], ['Il codice per il cancello è 4829', '4829'], ['Il codice per la porta è 4829', '4829'],
    ['Il codice del tuo conto è 4829', '4829'], ['Il codice del tuo account è 482913', '482913'],
    ['Il codice per il pagamento è 482913', '482913'], ["Il codice per l'app è 482913", '482913'],
    ['Il codice della tua verifica è 482913', '482913'], ['Il codice per il tuo PIN è 4829', '4829'],
    ['Il codice per continuare è 482913', '482913'], ['Il codice per la stanza è 4829', '4829'], ['my room code: 4829', '4829'],
    ['pass code: 4829', '4829'], ['the master code is 4829', '4829'], ['approval code: 482913', '482913'], ['il codice token è 482913', '482913'],
    ['your 6-digit code: 482913', '482913'], ['your Crypto.com code: 482913', '482913']]) {
    const fuori = P.oscura(t);
    assert.ok(!fuori.includes(s) && fuori.includes(S), t);
  }
});

test('il codice che fa un\'azione è un usa e getta anche detto con «per» o senza la parola «conferma»', () => {
  for (const t of ['Ecco il codice per la registrazione: 482913, scade tra 10 minuti', 'Codice per la firma: 482913', 'Il codice per il giroconto è 482913',
    "Ecco il codice per l'iscrizione: 482913", 'Il codice per il trasferimento è 482913', "Il codice per l'acquisto è 482913", "Il codice per l'abilitazione è 482913",
    'Il codice per la cancellazione è 482913', 'Il codice per la modifica è 482913', "Il codice per l'identificazione è 482913", 'Il codice per la connessione è 482913',
    'Il codice per la tua identità è 482913', 'Il codice per la consegna è 482913', 'Il codice per la disdetta è 482913', 'Il codice per la sessione è 482913',
    'The code for your registration is 482913', 'The code for your purchase is 482913', 'Code for your transaction: 482913',
    'Codice firma: 482913', 'Codice pagamento: 482913', 'Your payment code: 482913', 'Codice di registrazione: 482913', 'Your entrance code: 482913']) {
    const fuori = P.oscura(t);
    assert.ok(!fuori.includes('482913') && fuori.includes(S), t);
  }
  for (const t of ['Il codice per la lezione è 4829', "Il codice per l'evento è 739204", 'Il codice per il tuo abbonamento è 48291375', 'Codice iscrizione: 482913',
    'Codice operazione: 482913', 'The code for your course is 4829', 'The code for your subscription is 48291375']) {
    assert.equal(P.oscura(t), t, t);
  }
});

test('con «per» passa solo ciò che un codice può soltanto nominare: dove si entra resta coperto', () => {
  for (const n of ['il sito', 'il portale', 'la casella', 'la posta', 'la palestra', 'il bagno', 'la riunione', 'il teatro', 'la festa', 'la convalida', "l'invito", 'il pacco']) {
    for (const t of [`Il codice per ${n} è 482913`, `Codice per ${n}: 482913`]) {
      const fuori = P.oscura(t);
      assert.ok(!fuori.includes('482913') && fuori.includes(S), t);
    }
  }
  for (const t of ['The code for your portal is 482913', 'The code for the meeting is 482913']) assert.ok(!P.oscura(t).includes('482913'), t);
  for (const t of ['Il codice per la prenotazione è 48291', 'Codice per il concorso: 48291']) assert.equal(P.oscura(t), t, t);
});

test('un servizio scritto in minuscolo con un\'altra parola resta coperto', () => {
  for (const t of ['Il codice steam guard è 482913', 'Codice intesa sanpaolo: 482913', 'Il codice signal desktop è 482913']) {
    const fuori = P.oscura(t);
    assert.ok(!fuori.includes('482913') && fuori.includes(S), t);
  }
});

test('un codice innocuo con l\'etichetta di più parole arriva col numero; una frase su un codice resta coperta', () => {
  for (const t of ['Codice abbonamento annuale: 48291375', 'Codice abbonamento annuale\n48291375', 'Codice identificativo gara 482913', 'Il codice del corso di inglese è 4829',
    'Codice aula virtuale: 1203', 'Codice corso di laurea: 4829', 'Il codice abbonamento mensile è 48291375', 'Ecco il tuo codice abbonamento annuale: 48291375',
    'Il codice identificativo del corso è 4829', "Codice gara d'appalto: 482913", 'Codice del tuo abbonamento annuale: 48291375', 'Codice progetto europeo: 482913',
    'Codice candidato esterno: 482913', 'Codice abbonamento n° 48291375', 'Codice abbonamento - 48291375', 'Codice abbonamento (annuale): 48291375']) {
    assert.equal(P.oscura(t), t, t);
  }
  for (const t of ['Il codice scade domani: 482913', 'Il codice mandato ieri è 482913', 'Il codice appena arrivato è 482913', 'Il codice che uso sempre è 482913',
    'Codice inserito nel sito: 482913', 'Il codice usa e getta è 482913', 'Il codice valido oggi è 482913', 'Codice internet banking: 482913', 'Codice blocco schermo: 482913',
    'Codice cambio password: 482913', 'Codice evento Telegram: 482913', 'Codice assistenza remota: 482913', 'Codice nuovo dispositivo: 482913', 'Codice porta garage: 482913',
    'Il codice del corso di accesso è 482913', 'Codice verifica utente: 482913', 'Codice abbonamento app: 482913', 'Codice cliente e PIN: 482913', 'Il codice scelto da me è 482913',
    'Il codice del mio lettore di ebook è 482913', 'Codice sbarra parcheggio: 482913','Codice identità digitale: 482913', 'Codice due fattori: 482913', 'Il codice telegram web è 482913', 'Il codice per continuare è 482913',
    'Il codice di nonna Maria è 482913','Codice di firma digitale: 482913']) {
    const fuori = P.oscura(t);
    assert.ok(!fuori.includes('482913') && fuori.includes(S), t);
  }
});

test('una password corta si toglie al suo posto e non taglia le parole che la contengono', () => {
  assert.equal(P.oscura('Password del wifi: casa\nLa casalinga del piano di sopra'), `Password del wifi: ${S}\nLa casalinga del piano di sopra`);
  assert.equal(P.oscura('Password: rosa\nLa prosa di Rosalba.'), `Password: ${S}\nLa prosa di Rosalba.`);
  assert.equal(P.oscura('Password: Rosa\nLa prosa di Rosalba.'), `Password: ${S}\nLa prosa di Rosalba.`);
});

test('una password con la sua forma si toglie ovunque come parola intera, maiuscole o no, mai dentro un\'altra parola', () => {
  assert.equal(P.oscura('Password del wifi: Casa77\nLa casa77 è su CASA77, non su Casa777 né su xCasa77.'),
    `Password del wifi: ${S}\nLa ${S} è su ${S}, non su Casa777 né su xCasa77.`);
});
