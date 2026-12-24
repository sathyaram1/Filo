// #2776.5 — le password annotate in elenco sotto un titolo («Le password:», «wifi: gattonero») non arrivano ai modelli né
// al correttore, e una lista di requisiti, di gestori o di impostazioni con un titolo simile resta leggibile.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { costoInUnita } from '../helpers/tempoRelativo.mjs';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
const P = require('../../src/shared/pavimento.js');
const R = require('../../src/main/services/correttoreRiservati.js');

const strade = [['pavimento', (t) => P.oscura(t)], ['correttore', (t) => R.oscura(t)]];
function coperti(casi) {
  for (const [t, ...segreti] of casi) {
    for (const [nome, oscura] of strade) {
      const fuori = oscura(t);
      for (const s of segreti) assert.ok(!fuori.includes(s), `${nome}, ${JSON.stringify(t)}: «${s}» è partito in ${JSON.stringify(fuori)}`);
    }
  }
}
const intatti = (testi) => { for (const t of testi) for (const [nome, oscura] of strade) assert.equal(oscura(t), t, nome); };

test('sotto «Le password:» ogni «nome: valore» è coperto, e i nomi e il resto del testo restano', () => {
  coperti([
    ['Le password:\nwifi: gattonero\npc: micetto', 'gattonero', 'micetto'],
    ['Le mie password:\nnetflix: Gattonero77\nwifi: gattonero', 'Gattonero77', 'gattonero'],
  ]);
  const S = P.SEGNAPOSTO;
  assert.equal(P.oscura('ciao, ti mando le password:\nwifi: gattonero\npc: micetto\na dopo, il gattonero dorme'),
    `ciao, ti mando le password:\nwifi: ${S}\npc: ${S}\na dopo, il gattonero dorme`);
});

test('i titoli e gli elenchi come li scrive la gente', () => {
  coperti([
    ['Le password\nwifi gattonero\npc micetto', 'gattonero', 'micetto'],
    ['**Le mie password**\n1. wifi → gattonero\n2. pc - micetto', 'gattonero', 'micetto'],
    ['## Password\n\n- **wifi**: gattonero\n- pc = `micetto`', 'gattonero', 'micetto'],
    ['<h2>Le password</h2><ul><li>wifi: gattonero</li><li>pc: micetto</li></ul>', 'gattonero', 'micetto'],
    ['Le password di casa:\r\n🔑 wifi: gattonero\r\n💻 pc: micetto', 'gattonero', 'micetto'],
    ['Le password sono queste:\nluca: gattonero\nsara: micetto', 'gattonero', 'micetto'],
    ['Le password:\n| wifi | gattonero |\n| pc | micetto |', 'gattonero', 'micetto'],
    ['Le password:\nwifi\tgattonero\npc\tmicetto', 'gattonero', 'micetto'],
    ['Le password:\nwifi:\ngattonero\npc:\nmicetto', 'gattonero', 'micetto'],
    ['Le password:\nwifi: la casa al mare\npc: gattonero (minuscolo)', 'la casa al mare', 'gattonero'],
    ['Le password: wifi gattonero, pc micetto', 'gattonero', 'micetto'],
    ['Le password:\nwifi: gattonero, pc: micetto', 'gattonero', 'micetto'],
    ['Le password:\nnetflix: mario / Gattonero77', 'Gattonero77'],
    ['Le password:\ngattonero\nmicetto', 'gattonero', 'micetto'],
    ['Password:\nwifi: gattonero\nnetflix.com: micetto', 'gattonero', 'micetto'],
    ['Credenziali:\nnetflix: Gattonero77', 'Gattonero77'],
    ['Passwords:\nwifi: sunshine\nlaptop - kitten', 'sunshine', 'kitten'],
    ['Mis contraseñas:\nwifi: gatito\ntrabajo: perrito', 'gatito', 'perrito'],
    ['Mes mots de passe:\nwifi: chaton\nboulot: minou', 'chaton', 'minou'],
    ['Meine Passwörter:\nWLAN: kaetzchen\nArbeit: hund', 'kaetzchen', 'hund'],
    ['Пароли:\nwifi: котик\nпк: мурка', 'котик', 'мурка'],
  ]);
});

test('i PIN in elenco sotto il loro titolo', () => {
  coperti([
    ['I miei pin:\nbancomat: 4821\ntelefono: 7712', '4821', '7712'],
    ['PIN:\nbancomat 4821\ntelefono 7712', '4821', '7712'],
    ['Password e pin:\nwifi: gattonero\nbancomat: 4821', 'gattonero', '4821'],
  ]);
});

test('quello che spiega, descrive o parla d\'altro resta com\'è', () => {
  intatti([
    'Requisiti delle password:\nlunghezza: 12\nsimboli: almeno uno',
    'Le password devono avere:\nlunghezza: almeno otto\nmaiuscole: una',
    'Le password:\ndevono essere lunghe\nnon usare: nomi comuni',
    'Password policy\nLength: twelve\nHistory: five',
    'Password:\nEmail: mario\nTelefono: casa',
    'Password\nTipo: testo\nObbligatorio: sì',
    'Gestione password:\ntema: scuro\nlingua: italiano',
    'Password manager\nwifi: attivo',
    'Sicurezza e password\nWi-Fi: attivo\nBluetooth: spento',
    'Le password:\nBitwarden: gratuito\n1Password: a pagamento',
    'Le password:\nwifi: da cambiare\npc: vedi sotto\nnetflix: la stessa',
    'Password:\nGoogle: accedi\nApple: accedi',
  ]);
});

test('un altro elenco dopo quello delle password resta, e l\'email di una scheda è chi entra', () => {
  const S = P.SEGNAPOSTO;
  assert.equal(P.oscura('Le password:\nwifi: gattonero\npc: micetto\n\nLa spesa:\nlatte: due litri\npane: integrale'),
    `Le password:\nwifi: ${S}\npc: ${S}\n\nLa spesa:\nlatte: due litri\npane: integrale`);
  assert.equal(P.oscura('Le password:\nnetflix\nemail: mario\npassword: gattonero'), `Le password:\nnetflix\nemail: mario\npassword: ${S}`);
});

test('un testo lungo pieno di titoli o di voci non ferma il filtro', () => {
  P.oscura('Le password:\nwifi: x');
  for (const t of ['Le password:\nwifi: gattonero\n'.repeat(1200), `Le password:\n${'wifi:\n'.repeat(6000)}`, `${'le mie '.repeat(10)}password\n`.repeat(400),
    `Le password:\n${' '.repeat(40000)}x`, `Password: ${'a:, '.repeat(9000)}`]) {
    const c = costoInUnita(() => P.oscura(t), { tetto: 40 });
    assert.ok(c.entro, `${JSON.stringify(t.slice(0, 24))}…: ${c.come}`);
  }
});
