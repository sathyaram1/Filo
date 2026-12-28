#!/usr/bin/env node
// Legge sul PC il file dei dati di Filo per telefono e stampa i conti per tabella. Non scrive niente.
// Il formato lo decide aree/dati/Copia.kt. Uso: node android/strumenti/leggi-copia.mjs "Filo 2026-12-27 21.14.zip"

import { readFileSync } from 'node:fs';
import { crc32, inflateRawSync } from 'node:zlib';

const FORMATO = 'filo-telefono';
const VERSIONE = 1;

class NonVa extends Error {}

/** I file dentro uno zip, per nome. L'indice sta in fondo: a un file tagliato manca, ed è così che si scopre. */
function apriZip(byte) {
  let fine = byte.length - 22;
  while (fine >= 0 && byte.readUInt32LE(fine) !== 0x06054b50) fine--;
  if (fine < 0) throw new NonVa(byte.readUInt16LE(0) === 0x4b50 ? 'Il file è incompleto: manca la fine.' : 'Non è un file di Filo.');
  const quanti = byte.readUInt16LE(fine + 10);
  let qui = byte.readUInt32LE(fine + 16);
  const dentro = new Map();
  for (let i = 0; i < quanti; i++) {
    const [metodo, controllo, compressi, interi] = [byte.readUInt16LE(qui + 10), byte.readUInt32LE(qui + 16), byte.readUInt32LE(qui + 20), byte.readUInt32LE(qui + 24)];
    const [nome, extra, nota] = [28, 30, 32].map((o) => byte.readUInt16LE(qui + o));
    if (compressi === 0xffffffff || interi === 0xffffffff) throw new NonVa('Il file supera i 4 GB: aprilo con un programma per gli zip.');
    const dove = byte.readUInt32LE(qui + 42);
    const inizio = dove + 30 + byte.readUInt16LE(dove + 26) + byte.readUInt16LE(dove + 28);
    dentro.set(byte.toString('utf8', qui + 46, qui + 46 + nome), () => {
      const pezzo = byte.subarray(inizio, inizio + compressi);
      const intero = metodo === 8 ? inflateRawSync(pezzo) : pezzo;
      if (crc32(intero) !== controllo) throw new NonVa('Il file è rovinato: una parte è cambiata.');
      return intero;
    });
    qui += 46 + nome + extra + nota;
  }
  return dentro;
}

function leggi(percorso) {
  const byte = readFileSync(percorso);
  if (byte.length < 22) throw new NonVa('Non è un file di Filo.');
  const zip = apriZip(byte);
  const descrizione = zip.has('filo.json') ? JSON.parse(zip.get('filo.json')().toString('utf8')) : null;
  if (descrizione?.formato !== FORMATO) throw new NonVa(zip.has('data.json') ? 'È una copia del Filo per computer, non del telefono.' : 'Non è un file di Filo.');
  if (descrizione.versione > VERSIONE) throw new NonVa(`È scritto nella versione ${descrizione.versione}, e questo programma arriva alla ${VERSIONE}.`);

  const tabelle = descrizione.tabelle.map(({ nome, file, righe: dette }) => {
    if (!zip.has(file)) throw new NonVa(`Il file è rovinato: manca ${file}.`);
    let [righe, dal, al] = [0, null, null];
    const testo = zip.get(file)();
    // Una riga alla volta: tutte insieme passerebbero la lunghezza massima di una stringa.
    for (let da = 0, a; da < testo.length; da = a + 1) {
      a = testo.indexOf(10, da);
      if (a < 0) throw new NonVa(`Il file è rovinato: ${file} finisce a metà di una riga.`);
      const riga = JSON.parse(testo.toString('utf8', da, a));
      const quando = riga.quando ?? riga.scritta;
      if (quando && (!dal || Date.parse(quando) < Date.parse(dal))) dal = quando;
      if (quando && (!al || Date.parse(quando) > Date.parse(al))) al = quando;
      righe++;
    }
    if (righe !== dette) throw new NonVa(`Il file è rovinato: in ${file} ci sono ${righe} righe su ${dette}.`);
    return { nome, righe, dal, al };
  });
  return { descrizione, tabelle };
}

const percorso = process.argv[2];
if (!percorso) {
  console.error('Uso: node android/strumenti/leggi-copia.mjs <file.zip>');
  process.exit(2);
}
try {
  const { descrizione, tabelle } = leggi(percorso);
  console.log(`Copia di Filo per telefono, formato ${descrizione.versione}, scritta il ${descrizione.scritto} da Filo ${descrizione.app}`);
  const largo = Math.max(...tabelle.map((t) => t.nome.length));
  for (const t of tabelle) console.log(`${t.nome.padEnd(largo)}  ${String(t.righe).padStart(9)}${t.dal ? `  dal ${t.dal} al ${t.al}` : ''}`);
} catch (e) {
  console.error(e instanceof NonVa ? e.message : e.code === 'ENOENT' ? 'Il file non c\'è.' : `Il file è rovinato (${e.message}).`);
  process.exit(1);
}
