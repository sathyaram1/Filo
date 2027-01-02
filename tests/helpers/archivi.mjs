// Archivi veri per le prove (#3496), scritti col 7-Zip di Filo. `zipGrezzo` scrive a mano ciò che 7-Zip rifiuta di
// scrivere: nomi che escono dalla cartella, dimensioni false.

import { createRequire } from 'node:module';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { crc32 } from 'node:zlib';

const require = createRequire(import.meta.url);
const crea = require('filo-7-zip');

/** file: { 'cartella/nome': testo | Buffer }. Il tipo lo dice l'estensione. `opzioni`: quelle di 7-Zip (`-pSEGRETO`). */
export async function archivio(percorso, file, opzioni = []) {
  const m = await crea({ wasmBinary: readFileSync(require.resolve('filo-7-zip/7zz.wasm')), print: () => {}, printErr: () => {} });
  m.FS.mkdir('/da');
  m.FS.chdir('/da');
  for (const [nome, dati] of Object.entries(file)) {
    const pezzi = nome.split('/');
    for (let i = 1; i < pezzi.length; i++) try { m.FS.mkdir(pezzi.slice(0, i).join('/')); } catch (_) { /* c'è già */ }
    m.FS.writeFile(nome, typeof dati === 'string' ? Buffer.from(dati) : dati);
  }
  const uscita = `/a${/\.[^./\\]+$/.exec(percorso)[0]}`;
  m.callMain(['a', '-y', ...opzioni, uscita, '.']);
  mkdirSync(dirname(percorso), { recursive: true });
  writeFileSync(percorso, m.FS.readFile(uscita));
  return percorso;
}

/** Un .rar (RAR 5) senza compressione: 7-Zip i .rar li legge soltanto. */
export function rarGrezzo(percorso, nome, testo) {
  const dati = Buffer.from(testo);
  const vint = (n) => { const b = []; do { b.push((n % 128) | (n >= 128 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Buffer.from(b); };
  const quattro = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const blocco = (...campi) => {
    const dentro = Buffer.concat(campi.map((c) => (typeof c === 'number' ? vint(c) : c)));
    const testa = Buffer.concat([vint(dentro.length), dentro]);
    return Buffer.concat([quattro(crc32(testa)), testa]);
  };
  const n = Buffer.from(nome);
  mkdirSync(dirname(percorso), { recursive: true });
  writeFileSync(percorso, Buffer.concat([Buffer.from('526172211a070100', 'hex'), blocco(1, 0, 0),
    blocco(2, 2, dati.length, 4, dati.length, 0x20, quattro(crc32(dati)), 0, 0, n.length, n), dati, blocco(5, 0, 0)]));
  return percorso;
}

/** voci: [{ nome, dati, dichiarati?, collegamento? }], senza compressione. `collegamento`: `dati` è dove porta. */
export function zipGrezzo(percorso, voci) {
  const pezzi = [];
  const indice = [];
  let da = 0;
  for (const v of voci) {
    const nome = Buffer.from(v.nome);
    const dati = Buffer.from(v.dati);
    const quanti = v.dichiarati ?? dati.length;
    const testa = Buffer.alloc(30);
    testa.writeUInt32LE(0x04034b50, 0);
    testa.writeUInt16LE(20, 4);
    testa.writeUInt16LE(0x800, 6);
    testa.writeUInt32LE(crc32(dati), 14);
    testa.writeUInt32LE(dati.length, 18);
    testa.writeUInt32LE(quanti, 22);
    testa.writeUInt16LE(nome.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    testa.copy(c, 6, 4, 30);
    if (v.collegamento) { c.writeUInt8(3, 5); c.writeUInt32LE(0o120777 * 65536, 38); }
    c.writeUInt32LE(da, 42);
    pezzi.push(testa, nome, dati);
    indice.push(c, nome);
    da += 30 + nome.length + dati.length;
  }
  const centro = Buffer.concat(indice);
  const fine = Buffer.alloc(22);
  fine.writeUInt32LE(0x06054b50, 0);
  fine.writeUInt16LE(voci.length, 8);
  fine.writeUInt16LE(voci.length, 10);
  fine.writeUInt32LE(centro.length, 12);
  fine.writeUInt32LE(da, 16);
  mkdirSync(dirname(percorso), { recursive: true });
  writeFileSync(percorso, Buffer.concat([...pezzi, centro, fine]));
  return percorso;
}
