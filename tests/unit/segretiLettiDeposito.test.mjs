// Il registro dei segreti letti sul disco (#1550, #1087.2): solo cifrato con un portachiavi vero, mai troncato. Senza
// portachiavi vive in memoria; un file cifrato di prima resta intatto; uno in chiaro di prima si cifra o si cancella.
// Accanto a usciteSegreti.test.mjs, che ha già passato le mille righe; lì resta la ricarica col deposito in memoria.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'guardianoStatico.js'));
require(join(ROOT, 'src', 'shared', 'urlExfil.js'));
const SL = require(join(ROOT, 'src', 'main', 'services', 'segretiLetti.js'));
const fs = require('node:fs');

const CODICE = '482913';
const FONTE = "dall'output di un comando";
const letto = () => SL.tutti().some((x) => x.valore === CODICE);

// Un portachiavi finto: il cifrato comincia come quello di Chromium e non contiene il testo.
const mescola = (buf) => { const out = Buffer.from(buf); for (let i = 0; i < out.length; i++) out[i] ^= 0x5a; return out; };
const cifratura = (c) => ({
  disponibile: () => c,
  cifra: (t) => Buffer.concat([Buffer.from('v10'), mescola(Buffer.from(t, 'utf8'))]),
  decifra: (raw) => {
    if (raw.subarray(0, 3).toString() !== 'v10') throw new Error('non cifrato da qui');
    return mescola(raw.subarray(3)).toString('utf8');
  },
});

function nuovo(c, pronto) {
  const cartella = cartellaTemporanea('filo-segreti-letti-');
  const percorso = join(cartella, 'segreti-letti.bin');
  const apri = (cc = c, p = pronto) => { const d = SL.depositoSuDisco({ percorso, cifratura: cifratura(cc), ...(p ? { pronto: p } : {}) }); SL.usaDeposito(d); return d; };
  return { cartella, percorso, apri, fine: () => { SL.usaDeposito(null); togliCartella(cartella); } };
}

// Ogni byte che parte verso un file, da qualunque chiamata sincrona di node:fs.
function spiaScritture() {
  const nomi = ['writeFileSync', 'writeSync', 'appendFileSync'];
  const veri = Object.fromEntries(nomi.map((n) => [n, fs[n]]));
  const scritti = [];
  for (const n of nomi) {
    fs[n] = (dove, dati, ...r) => {
      if (typeof dati === 'string' || Buffer.isBuffer(dati) || dati instanceof Uint8Array) scritti.push(Buffer.from(dati));
      return veri[n](dove, dati, ...r);
    };
  }
  return { scritti, fine: () => Object.assign(fs, veri) };
}

const vecchioInChiaro = () => JSON.stringify([{ valore: CODICE, regola: 'codice', fonte: FONTE, lotto: 1, at: Date.now() - 60_000 }]);

test('senza portachiavi il codice letto ferma le uscite finché Filo è aperto, e sul disco non arriva niente', () => {
  const t = nuovo(false);
  const spia = spiaScritture();
  try {
    t.apri();
    SL.ricorda(`Il tuo codice monouso è ${CODICE}`, FONTE);
    assert.ok(letto(), 'il codice letto non è fra quelli che fermano un’uscita');
    SL.svuota();
  } finally { spia.fine(); }
  assert.ok(!existsSync(t.percorso), 'il registro è finito sul disco senza portachiavi');
  assert.deepEqual(readdirSync(t.cartella), []);
  assert.ok(!spia.scritti.some((b) => b.includes(CODICE)), 'un byte scritto contiene il codice');
  t.fine();
});

test('un registro in chiaro di prima si carica e poi si cancella, se il portachiavi non c’è', () => {
  const t = nuovo(false);
  writeFileSync(t.percorso, vecchioInChiaro());
  t.apri();
  assert.ok(letto(), 'il codice del file in chiaro non è tornato nel registro');
  assert.ok(!existsSync(t.percorso), 'il file in chiaro è rimasto sul disco');
  t.fine();
});

test('un registro in chiaro di prima si riscrive cifrato, se il portachiavi c’è, e torna dopo un riavvio', () => {
  const t = nuovo(true);
  writeFileSync(t.percorso, vecchioInChiaro());
  t.apri();
  assert.ok(letto());
  const raw = readFileSync(t.percorso);
  assert.ok(!raw.includes(CODICE), 'il file contiene ancora il codice in chiaro');
  assert.equal(raw.subarray(0, 3).toString(), 'v10', 'il file non è cifrato');
  t.apri();
  assert.ok(letto(), 'dopo un riavvio il codice cifrato non è tornato');
  t.fine();
});

test('un registro cifrato resta identico byte per byte quando il portachiavi manca', () => {
  const t = nuovo(true);
  t.apri();
  SL.ricorda(`Il tuo codice monouso è ${CODICE}`, FONTE);
  SL.svuota();
  const prima = readFileSync(t.percorso);
  t.apri(false);
  assert.ok(!letto(), 'senza portachiavi il cifrato non si apre');
  SL.ricorda('Il tuo codice monouso è 771234', FONTE);
  SL.svuota();
  assert.ok(readFileSync(t.percorso).equals(prima), 'il file cifrato è cambiato');
  t.apri(true);
  assert.ok(letto(), 'col portachiavi tornato il registro di prima non si apre più');
  t.fine();
});

test('basic_text su Linux non è un portachiavi: il registro resta in memoria', () => {
  const s = (backend, disponibile = true) => ({ isEncryptionAvailable: () => disponibile, getSelectedStorageBackend: () => backend });
  assert.equal(SL.portachiaviVero(s('basic_text'), 'linux'), false);
  assert.equal(SL.portachiaviVero(s('gnome_libsecret'), 'linux'), true);
  assert.equal(SL.portachiaviVero(s('kwallet5'), 'linux'), true);
  assert.equal(SL.portachiaviVero(s('gnome_libsecret', false), 'linux'), false);
  assert.equal(SL.portachiaviVero(s('unknown'), 'win32'), true);
  assert.equal(SL.portachiaviVero(s('unknown'), 'darwin'), true);
  assert.equal(SL.portachiaviVero(s('unknown', false), 'darwin'), false);
  assert.equal(SL.portachiaviVero({ isEncryptionAvailable: () => { throw new Error('prima di ready'); } }, 'win32'), false);

  const cartella = cartellaTemporanea('filo-segreti-letti-');
  const percorso = join(cartella, 'segreti-letti.bin');
  const vero = cifratura(true);
  const basic = s('basic_text');
  SL.usaDeposito(SL.depositoSuDisco({ percorso, cifratura: { ...vero, disponibile: () => SL.portachiaviVero(basic, 'linux') } }));
  SL.ricorda(`Il tuo codice monouso è ${CODICE}`, FONTE);
  assert.ok(letto());
  SL.svuota();
  assert.ok(!existsSync(percorso), 'con basic_text il registro è finito sul disco');
  SL.usaDeposito(null);
  togliCartella(cartella);
});

test('prima di ready il file in chiaro non si tocca: la scelta fra cifrarlo e cancellarlo arriva dopo', () => {
  let pronta = false;
  const t = nuovo(true, () => pronta);
  const vecchio = vecchioInChiaro();
  writeFileSync(t.percorso, vecchio);
  t.apri();
  SL.ricorda('Il tuo codice monouso è 771234', FONTE);
  const valori = () => SL.tutti().map((x) => x.valore).sort();
  assert.deepEqual(valori(), ['771234'], 'prima di ready il codice letto adesso non ferma le uscite');
  assert.equal(readFileSync(t.percorso, 'utf8'), vecchio, 'prima di ready il file è stato toccato');
  pronta = true;
  assert.deepEqual(valori(), [CODICE, '771234'], 'dopo ready il registro salvato non si è unito a quello di adesso');
  assert.equal(readFileSync(t.percorso).subarray(0, 3).toString(), 'v10');
  SL.svuota();
  t.apri();
  assert.deepEqual(valori(), [CODICE, '771234'], 'quello letto prima di ready non è stato salvato');
  t.fine();
});

test('una rinomina occupata una volta non tronca il registro: il file si rilegge intero', () => {
  const t = nuovo(true);
  t.apri();
  const vera = fs.renameSync;
  let rifiuti = 0;
  fs.renameSync = (...a) => {
    if (!rifiuti++) throw Object.assign(new Error('occupato'), { code: 'EBUSY' });
    return vera(...a);
  };
  try {
    SL.ricorda(`Il tuo codice monouso è ${CODICE} e la carta 4111 1111 1111 1111`, FONTE);
    SL.svuota();
  } finally { fs.renameSync = vera; }
  assert.ok(rifiuti >= 2, 'la rinomina non è stata ritentata');
  assert.deepEqual(readdirSync(t.cartella), ['segreti-letti.bin'], 'è rimasto un temporaneo');
  if (process.platform !== 'win32') assert.equal(statSync(t.percorso).mode & 0o777, 0o600);
  const voci = JSON.parse(cifratura(true).decifra(readFileSync(t.percorso)));
  assert.deepEqual(voci.map((x) => x.valore).sort(), ['4111111111111111', CODICE].sort());
  t.apri();
  assert.ok(letto(), 'dopo un riavvio il registro non è tornato');
  t.fine();
});
