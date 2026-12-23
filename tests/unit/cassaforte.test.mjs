// Il deposito di password, indirizzi e carte (#1762): cifrato o niente, un dato cancellato o coperto si ritrova, un file
// che non si decifra torna quando torna la chiave, e l'importazione aggiunge senza cancellare.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const { crea, CESTINO_MS } = require('../../src/main/services/cassaforte.js');

// Un cifrario che non lascia leggere il contenuto e che, con un'altra chiave, non lo apre.
function cifrario() {
  const s = { chiave: 'a', acceso: true };
  return {
    s,
    disponibile: () => s.acceso,
    cifra: (t) => Buffer.from(`${s.chiave}|${Buffer.from(t).toString('base64')}`),
    decifra: (b) => {
      const [k, resto] = b.toString().split('|');
      if (k !== s.chiave) throw new Error('chiave');
      return Buffer.from(resto, 'base64').toString();
    },
  };
}

function nuova(dir = cartellaTemporanea('filo-cassaforte-'), cifratura = cifrario(), ora = { t: 1e12 }) {
  const file = join(dir, 'cassaforte.bin');
  let n = 0;
  const apri = () => crea({ file: () => file, cifratura, ora: () => ora.t++, nuovoId: () => `id-${dir.length}-${ora.t}-${n++}` });
  return { c: apri(), riapri: apri, file, dir, cifratura, ora };
}
const MARIO = { origine: 'https://esempio.it/login?x=1', utente: 'mario', password: 'Segreta!2026' };

test('un accesso salvato si ritrova dopo un riavvio, solo per la sua origine, e sul disco non è in chiaro', () => {
  const { c, riapri, file } = nuova();
  assert.equal(c.salva('accessi', MARIO).esito, 'nuova');
  const letto = riapri();
  assert.deepEqual(letto.accessiPer('https://esempio.it').map((x) => [x.utente, x.password]), [['mario', 'Segreta!2026']]);
  for (const o of ['http://esempio.it', 'https://www.esempio.it', 'https://esempio.it:8443', 'https://esempio.it.male.com', '']) {
    assert.deepEqual(letto.accessiPer(o), [], o);
  }
  assert.ok(!readFileSync(file, 'utf8').includes('Segreta'));
});

test('senza portachiavi non si scrive niente e lo si dice; col disco che non scrive in memoria torna tutto com\'era', () => {
  const senza = nuova();
  senza.cifratura.s.acceso = false;
  const r = senza.c.salva('accessi', MARIO);
  assert.equal(r.ok, false);
  assert.equal(r.code, 'portachiavi');
  assert.match(r.error, /portachiavi/);
  assert.equal(existsSync(senza.file), false);
  assert.equal(senza.c.stato().disponibile, false);

  const { c, cifratura } = nuova();
  c.salva('accessi', MARIO);
  const cifra = cifratura.cifra;
  cifratura.cifra = () => { throw new Error('disco pieno'); };
  assert.equal(c.salva('accessi', { ...MARIO, password: 'Altra!2027' }).code, 'disco');
  cifratura.cifra = cifra;
  assert.equal(c.accessiPer('https://esempio.it')[0].password, 'Segreta!2026');
});

test('la stessa utenza con un\'altra password si aggiorna, e quella di prima si ripristina', () => {
  const { c } = nuova();
  c.salva('accessi', MARIO);
  assert.equal(c.confronta('accessi', MARIO), 'uguale');
  assert.equal(c.confronta('accessi', { ...MARIO, password: 'Nuova!2027' }), 'aggiornata');
  assert.equal(c.confronta('accessi', { ...MARIO, utente: 'anna' }), 'nuova');
  assert.equal(c.accessiPer('https://esempio.it').length, 1, 'il confronto non scrive');
  c.salva('accessi', { ...MARIO, utente: 'MARIO ', password: 'Nuova!2027' });
  assert.deepEqual(c.lista('accessi').map((x) => x.password), ['Nuova!2027']);
  const vecchia = c.leggi().cestino[0];
  assert.equal(vecchia.voce.password, 'Segreta!2026');
  assert.equal(c.ripristina(vecchia.voce.id).ok, true);
  assert.deepEqual(c.lista('accessi').map((x) => x.password), ['Segreta!2026']);
  assert.equal(c.leggi().cestino[0].voce.password, 'Nuova!2027');
});

test('una password salvata senza nome utente prende il nome quando si sa; due nomi restano due voci', () => {
  const { c } = nuova();
  c.salva('accessi', { ...MARIO, utente: '' });
  c.salva('accessi', MARIO);
  assert.deepEqual(c.lista('accessi').map((x) => x.utente), ['mario']);
  c.salva('accessi', { ...MARIO, utente: 'anna' });
  assert.equal(c.lista('accessi').length, 2);
});

test('una pagina che chiede solo la password già salvata non fa nascere una voce senza nome', () => {
  const { c } = nuova();
  c.salva('accessi', MARIO);
  assert.equal(c.confronta('accessi', { ...MARIO, utente: '' }), 'uguale');
  assert.equal(c.confronta('accessi', { ...MARIO, utente: '', password: 'Altra!2026' }), 'nuova');
});

test('una voce cancellata si ripristina per trenta giorni, poi non c\'è più; «per sempre» la toglie subito', () => {
  const m = nuova();
  const { id } = m.c.salva('accessi', MARIO);
  m.c.togli('accessi', id);
  assert.equal(m.c.lista('accessi').length, 0);
  m.c.ripristina(id);
  assert.equal(m.c.lista('accessi').length, 1);
  m.c.togli('accessi', id);
  m.ora.t += CESTINO_MS + 1000;
  assert.equal(m.riapri().leggi().cestino.length, 0);

  const n = nuova();
  const b = n.c.salva('accessi', MARIO);
  n.c.togli('accessi', b.id);
  n.c.elimina(b.id);
  assert.equal(n.riapri().leggi().cestino.length, 0);
  assert.equal(n.c.togli('accessi', 'mai-visto').ok, false);
});

test('cambiata la chiave del sistema le voci vanno da parte, e tornano con lei senza coprire quelle nuove', () => {
  const { c, riapri, dir, cifratura } = nuova();
  c.salva('accessi', MARIO);
  c.escludi('https://banca.it');
  cifratura.s.chiave = 'b';
  const altra = riapri();
  assert.deepEqual(altra.lista('accessi'), []);
  assert.equal(altra.stato().perse, true);
  altra.salva('accessi', { ...MARIO, utente: 'anna' });
  // Il file di adesso torna leggibile con la chiave di prima: come un portachiavi che va e viene.
  const adesso = altra.leggi();
  cifratura.s.chiave = 'a';
  crea({ file: () => join(dir, 'cassaforte.bin'), cifratura }).leggi();
  const tornata = riapri();
  assert.deepEqual(tornata.lista('accessi').map((x) => x.utente), ['mario']);
  assert.equal(tornata.escluso('https://banca.it'), true);
  cifratura.s.chiave = 'b';
  const insieme = riapri();
  assert.deepEqual(insieme.lista('accessi').map((x) => x.id), adesso.accessi.map((x) => x.id));
  assert.ok(readdirSync(dir).some((f) => f.includes('illeggibile')), 'quello che non si decifra resta da parte');
});

test('l\'importazione aggiunge senza cancellare: le diverse restano com\'erano finché non lo chiede l\'utente', () => {
  const { c } = nuova();
  c.salva('accessi', MARIO);
  const voci = [MARIO, { ...MARIO, utente: 'anna' }, { ...MARIO, password: 'Dal!File1' }].map((v) => ({ ...v, origine: 'https://esempio.it' }));
  assert.deepEqual(c.importa(voci.slice(1), { prova: true }), { ok: true, nuove: 1, uguali: 0, diverse: 1 });
  assert.equal(c.lista('accessi').length, 1, 'l\'anteprima non scrive');
  assert.deepEqual(c.importa(voci), { ok: true, nuove: 1, uguali: 1, diverse: 1 });
  assert.equal(c.accessiPer('https://esempio.it').find((x) => x.utente === 'mario').password, 'Segreta!2026');
  c.importa(voci.slice(2), { aggiorna: true });
  assert.equal(c.accessiPer('https://esempio.it').find((x) => x.utente === 'mario').password, 'Dal!File1');
  assert.equal(c.leggi().cestino[0].voce.password, 'Segreta!2026');
});

test('indirizzi e carte: si completano invece di raddoppiarsi, e un dato che non sta in piedi si rifiuta dicendo perché', () => {
  const { c } = nuova();
  const casa = { nome: 'Anna', cognome: 'Bianchi', via: 'Via Roma 1', citta: 'Torino', cap: '10100' };
  c.salva('indirizzi', casa);
  assert.equal(c.confronta('indirizzi', casa), 'uguale');
  c.salva('indirizzi', { ...casa, telefono: '011 123' });
  assert.deepEqual(c.lista('indirizzi').map((x) => x.telefono), ['011 123']);
  c.salva('indirizzi', { ...casa, via: 'Via Po 2' });
  assert.equal(c.lista('indirizzi').length, 2);
  const carta = { nome: 'Anna Bianchi', numero: '4242 4242 4242 4242', mese: '7', anno: '29' };
  assert.equal(c.salva('carte', { ...carta, cvc: '123' }).ok, true);
  const s = c.lista('carte')[0];
  assert.deepEqual([s.numero, s.mese, s.anno, s.cvc], ['4242424242424242', 7, 2029, undefined]);
  for (const [t, v, dice] of [
    ['carte', { ...carta, numero: '4242 4242 4242 4243' }, /numero/], ['carte', { ...carta, mese: '13' }, /scadenza/],
    ['accessi', { ...MARIO, origine: 'javascript:alert(1)' }, /indirizzo/], ['accessi', { ...MARIO, password: '' }, /password/],
    ['accessi', { ...MARIO, note: 'x'.repeat(10001) }, /10001/], ['indirizzi', {}, /indirizzo/],
  ]) {
    const r = c.salva(t, v);
    assert.equal(r.ok, false);
    assert.match(r.error, dice);
  }
  assert.equal(c.salva('cestino', {}).ok, false);
});

test('modificare una voce non ne copre un\'altra', () => {
  const { c } = nuova();
  const a = c.salva('accessi', MARIO).id;
  const b = c.salva('accessi', { ...MARIO, utente: 'anna' }).id;
  assert.equal(c.salva('accessi', { ...MARIO, utente: 'mario' }, { id: b }).code, 'doppia');
  assert.equal(c.salva('accessi', { ...MARIO, utente: 'mario.rossi' }, { id: a }).ok, true);
  assert.deepEqual(c.lista('accessi').map((x) => x.utente).sort(), ['anna', 'mario.rossi']);
  assert.equal(c.salva('accessi', MARIO, { id: 'sparita' }).code, 'assente');
});

test('i segreti da oscurare verso i modelli: password riconoscibili e carte, non le parole qualunque', () => {
  const { c } = nuova();
  c.salva('accessi', MARIO);
  c.salva('accessi', { ...MARIO, utente: 'b', password: 'password' });
  c.salva('accessi', { ...MARIO, utente: 'c', password: 'Ab1' });
  c.togli('accessi', c.salva('accessi', { ...MARIO, utente: 'd', password: 'cancellata-77' }).id);
  c.salva('carte', { nome: 'A', numero: '4242424242424242', mese: 1, anno: 2030 });
  assert.deepEqual(c.segreti(), [{ valore: 'Segreta!2026', password: true }, { valore: 'cancellata-77', password: true }, '4242424242424242']);
});
