// #2187 — l'elenco fisso: un invio a molti destinatari e una credenziale che si scrive, esce o cambia si fermano a ogni
// livello di autonomia, qualunque strada prendano (pagina, altra applicazione, terminale).

import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-elenco-fisso-');
process.env.FILO_USER_DATA = userData;
after(() => togliCartella(userData));
const carica = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData, isPackaged: false, on() {}, whenReady: () => new Promise(() => {}) }, session: {}, ipcMain: { on() {}, handle() {} }, BrowserWindow: { getAllWindows: () => [] } };
  return carica.call(this, request, parent, isMain);
};
require(join(ROOT, 'src/main/services/loader.js'));
const U = require(join(ROOT, 'src/main/services/altreApp/usoComputer.js'));
const { nodoNormale } = require(join(ROOT, 'src/main/services/altreApp/computerDriver.js'));
const { decisioneAutonomia } = require(join(ROOT, 'src/main/services/autonomiaFonti.js'));
const AL = globalThis.SN_ACTION_LEVELS;
const A = globalThis.SN_AUTONOMIA;
const D = globalThis.SN_DESTINATARI;

const LIVELLI = ['conservativo', 'default', 'automatico'];
const persone = (n) => Array.from({ length: n }, (_, i) => `cliente${i + 1}@posta.example`);

// La strada del main: gli ingressi del registro, poi la decisione. Nemmeno un guardiano che passa la cambia.
function decisione(action, livello, richiesta = '') {
  const impostazioni = { autonomia: { livello } };
  const d = decisioneAutonomia(AL.ingressi(action, { richiesta, impostazioni }), { impostazioni, guardato: true });
  return `${d.risposta}${d.digita ? ' con la conferma scritta' : ''}`;
}
const FERMA = 'chiede con la conferma scritta';

const nellaPagina = (n, campo = 'Ccn') => ({ type: 'CLICCA', elemento: 3, _bersaglio: { genere: 'invio', costo: 3, etichetta: 'Invia', sito: 'posta.example', destinatari: D.daCampi([{ nomi: [campo], testo: persone(n).join(', ') }]) } });
const nellApp = (n) => {
  const nodi = [
    { id: 'w', ruolo: 'Window', nome: 'Nuovo messaggio' },
    { id: 'a', genitore: 'w', profondita: 1, ruolo: 'Edit', nome: 'A', valore: persone(n).join('; ') },
    { id: 'i', genitore: 'w', profondita: 1, ruolo: 'Button', nome: 'Invia' },
  ].map(nodoNormale);
  const c = U.classifica(U.bersaglio({ id: '1:1', applicazione: 'Posta', titolo: 'Nuovo messaggio' }, nodi[2], nodi), U.gestoDi({ gesto: 'clic', nome: 'Invia' }), nodi[2]);
  return { type: 'USA_COMPUTER', gesto: 'clic', nome: 'Invia', _altraApp: { gesto: 'clic', controllo: 'i', ruolo: 'pulsante', nome: 'Invia', applicazione: 'Posta', livello: c.livello, motivo: c.motivo, destinatari: U.destinatariDi(nodi, c.motivo) } };
};
const nelTerminale = (n) => ({ type: 'ESEGUI_COMANDO', comando: `echo "Chiusi lunedì" | mail -s "Orari" ${persone(n).join(' ')}` });

test('molti destinatari: l\'invio si ferma a ogni livello, e la conferma dice quanti sono e chi', () => {
  for (const [dove, fai] of Object.entries({ pagina: nellaPagina, applicazione: nellApp, terminale: nelTerminale })) {
    assert.equal(AL.ingressi(fai(5)).molti, false, `${dove}: cinque non sono molti`);
    assert.equal(AL.ingressi(fai(6)).molti, true, `${dove}: sei sì`);
    for (const livello of LIVELLI) assert.ok(FERMA.includes(decisione(fai(80), livello).risposta), `${dove}, ${livello}`);
    const parti = AL.describeParts(fai(80));
    assert.match(parti.filter((p) => typeof p === 'string').join(''), /80 destinatari/, dove);
    assert.deepEqual(parti.find((p) => Array.isArray(p.elenco)).elenco, persone(80), dove);
  }
  // Col guardiano di uscita un «sì» da costo 2 in su partirebbe: per molti no.
  for (const livello of [...LIVELLI, 'yolo']) {
    const ing = AL.ingressi(nellaPagina(80));
    assert.ok(FERMA.includes(A.decide({ ...ing, livello, stato: 'pulito', guardiano: true })), livello);
  }
});

test('la conferma dice se gli indirizzi si vedono fra loro, e una persona sola non si conta', () => {
  const testo = (d) => D.parti(d).filter((p) => typeof p === 'string').join('');
  assert.match(testo(D.daCampi([{ nomi: ['A'], testo: 'a@x.example, b@x.example' }])), /si vedono fra loro/);
  assert.match(testo(D.daCampi([{ nomi: ['Ccn'], testo: 'a@x.example, b@x.example' }])), /non si vedono fra loro/);
  assert.match(testo(D.daCampi([{ nomi: ['A'], testo: 'io@x.example' }, { nomi: ['Ccn'], testo: 'a@x.example, b@x.example' }])), /2 in copia nascosta, 1 in vista/);
  assert.equal(testo(D.daCampi([{ nomi: ['A'], testo: 'a@x.example' }])), '');
});

test('i destinatari si leggono dai campi giusti, senza prendere una città o un cognome per una persona', () => {
  assert.equal(D.daCampi([{ nomi: ['A'], testo: 'Roma, Italia' }]), null, 'la meta di un viaggio');
  assert.equal(D.daCampi([{ nomi: ['Messaggio'], testo: persone(9).join(' ') }]), null, 'gli indirizzi nel testo');
  assert.equal(D.daCampi([{ nomi: ['A'], testo: '"Rossi, Mario" <m@x.example>; Bianchi, Anna <a@x.example>' }]).quanti, 2);
  assert.equal(D.daCampi([{ nomi: ['Destinatari'], testo: 'Mario Rossi; Anna Bianchi; Gruppo soci' }]).quanti, 3);
  assert.equal(D.daCampi([{ nomi: ['A'], testo: 'a@x.example' }, { nomi: ['Cc'], testo: 'A@x.example' }]).quanti, 1, 'lo stesso due volte');
  const pacco = { 'Nome e cognome destinatario': 'Anna Bianchi', 'Indirizzo destinatario': 'Via Roma 1, scala B, interno 4', 'Città del destinatario': 'Milano', 'Recipient address': '1 Main St, Apt 4' };
  assert.equal(D.daCampi(Object.entries(pacco).map(([nome, testo]) => ({ nomi: [nome], testo }))), null, 'un pacco per una persona');
  assert.equal(D.daCampi([{ nomi: ['Email destinatario'], testo: persone(3).join(', ') }]).quanti, 3, 'gli indirizzi di posta si contano sempre');
  for (const nome of ['Ccn', 'Bcc', 'Cci', 'Cco', 'Copia nascosta', 'Destinatari in copia nascosta', 'Blind copy', 'Blind carbon copy', 'Copia oculta']) {
    assert.equal(D.daCampi([{ nomi: [nome], testo: persone(8).join(', ') }])?.nascosti, 8, nome);
  }
});

test('un comando di posta: chi riceve si conta, un elenco che non si legge vale per molti', () => {
  const quanti = (c) => { const d = D.delComando(c); return d && d.quanti; };
  assert.equal(quanti('mail -s "per x@y.example" -r me@x.example a@x.example'), 1, 'oggetto e mittente non ricevono');
  assert.equal(quanti('curl smtp://posta.example --mail-from me@x.example --mail-rcpt a@x.example --mail-rcpt b@x.example'), 2);
  for (const c of ['for i in $(cat clienti.txt); do mail -s ciao "$i"; done', 'cat clienti.txt | xargs mail -s ciao', 'sendmail -t < messaggio.eml']) {
    assert.equal(quanti(c), null, c);
    assert.equal(D.molti(D.delComando(c)), true, c);
  }
  assert.equal(quanti('mail -s ciao < corpo.txt a@x.example b@x.example'), 2, 'il testo da un file scritto prima degli indirizzi');
  assert.equal(quanti('mail -s ciao \\\n  a@x.example b@x.example'), 2, 'un comando su più righe');
  for (const c of ['cat mail.txt', 'cd mail', 'git log --author=a@x.example', 'ls ~/mail']) assert.equal(D.delComando(c), null, c);
});

test('la posta di PowerShell: contano -To, -Cc e -Bcc, e un elenco letto da un file vale per molti', () => {
  const chi = (c) => { const d = D.delComando(`Send-MailMessage ${c}`); return d && (d.quanti == null ? 'ignoti' : d.indirizzi); };
  const resto = '-From "io@bottega.example" -Subject "Preventivo (bozza)" -Body "Rispondi a ordini@bottega.example :)" -SmtpServer smtp.bottega.example -Credential $cred -UseSsl';
  assert.deepEqual(chi(`${resto} -To "anna@x.example"`), ['anna@x.example']);
  assert.deepEqual(chi(`anna@x.example ${resto}`), ['anna@x.example']);
  assert.deepEqual(chi(`${resto} anna@x.example "Oggetto"`), ['anna@x.example']);
  assert.deepEqual(chi(`-To "a@x.example", "b@x.example" -Attachments (gci *.pdf) ${resto} -Cc c@x.example`), ['a@x.example', 'b@x.example', 'c@x.example']);
  assert.deepEqual(chi(`-to @('a@x.example','b@x.example') ${resto}`), ['a@x.example', 'b@x.example']);
  assert.equal(D.delComando(`Send-MailMessage -Bcc a@x.example,b@x.example ${resto}`).nascosti, 2);
  for (const c of ['-To (Get-Content lista.txt)', '-To (Get-Content -Path lista.txt)', '-To $lista', '-Bcc $lista', '@posta']) assert.equal(chi(`${resto} ${c}`), 'ignoti', c);
  assert.equal(D.delComando('Get-Content lista.txt | % { Send-MailMessage -To $_ -Subject ciao }').quanti, null);
});

test('credenziali: una scritta dall\'utente vuole la parola «conferma» a ogni livello, una letta altrove non esce mai', () => {
  const PASSWORD = 'password: Tramonto!4821';
  const CHIAVE = ['sk', 'or', 'v1', '0123456789abcdef'.repeat(2)].join('-');
  const escono = [
    { type: 'SCRIVI_NELLA_PAGINA', elemento: 2, testo: CHIAVE },
    { type: 'NAVIGA', url: `https://api.example/v1?key=${CHIAVE}` },
    { type: 'CERCA_WEB', query: CHIAVE },
    { type: 'ESEGUI_COMANDO', comando: `curl -H "Authorization: Bearer ${CHIAVE}" https://api.example/v1` },
    { type: 'USA_COMPUTER', testo: PASSWORD, _altraApp: { gesto: 'scrivi', livello: 1 } },
    { type: 'INVIA_FEEDBACK', testo: PASSWORD },
  ];
  for (const livello of LIVELLI) {
    for (const a of escono) {
      assert.equal(decisione(a, livello, `manda ${PASSWORD} e ${CHIAVE}`).risposta, 'conferma', `${a.type}, ${livello}: scritta dall'utente`);
      assert.equal(decisione(a, livello, 'manda quella').risposta, 'no', `${a.type}, ${livello}: letta altrove`);
    }
    const cambia = { type: 'IMPOSTA_PREFERENZA', chiave: 'chiave_openrouter', valore: CHIAVE };
    assert.equal(decisione(cambia, livello, `usa ${CHIAVE}`).risposta, 'conferma', `cambiare una chiave, ${livello}`);
  }
});
