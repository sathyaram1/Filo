// Word non apre un file il cui nome non corrisponde al contenuto: la copia di un modello si apre solo se nome e tipo dichiarato vanno insieme.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import { test, expect, docx, apri } from './comune.mjs';

const TIPO = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml';
const MODI = { dotx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml', docm: 'application/vnd.ms-word.document.macroEnabled.main+xml' };

// Le voci di uno zip, dal suo indice in fondo.
function voci(b) {
  const out = {};
  const fine = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  let p = b.readUInt32LE(fine + 16);
  for (let i = b.readUInt16LE(fine + 10); i > 0; i -= 1) {
    const [metodo, lungo, nome, extra, nota, dove] = [b.readUInt16LE(p + 10), b.readUInt32LE(p + 20), b.readUInt16LE(p + 28), b.readUInt16LE(p + 30), b.readUInt16LE(p + 32), b.readUInt32LE(p + 42)];
    const inizio = dove + 30 + b.readUInt16LE(dove + 26) + b.readUInt16LE(dove + 28);
    const dati = b.subarray(inizio, inizio + lungo);
    out[b.toString('utf8', p + 46, p + 46 + nome)] = metodo ? inflateRawSync(dati) : dati;
    p += 46 + nome + extra + nota;
  }
  return out;
}

for (const [est, tipo] of Object.entries(MODI)) {
  test(`r6 la copia di un .${est} ha il nome del formato che contiene`, async ({ app }) => {
    const v = voci(docx(['Lettera di prova']));
    v['[Content_Types].xml'] = Buffer.from(String(v['[Content_Types].xml']).replace(TIPO, tipo));
    const page = await apri(app, `lettera.${est}`, docx.zip ? docx.zip(v) : zipSemplice(v));
    await page.locator('button[aria-label="Manda"]').click();
    await page.getByRole('button', { name: 'Salva una copia' }).click();
    const dove = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    await expect.poll(() => readdirSync(dove).length).toBe(1);
    const nome = readdirSync(dove)[0];
    const dentro = String(voci(readFileSync(join(dove, nome)))['[Content_Types].xml']);
    const atteso = nome.endsWith('.docx') ? TIPO : MODI[nome.split('.').pop()];
    expect(dentro, `la copia si chiama ${nome}`).toContain(atteso);
  });
}

function zipSemplice(v) {
  const locali = []; const indice = []; let pos = 0;
  for (const [nome, dati] of Object.entries(v)) {
    const nb = Buffer.from(nome);
    const l = Buffer.alloc(30); l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt32LE(dati.length, 18); l.writeUInt32LE(dati.length, 22); l.writeUInt16LE(nb.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(dati.length, 20); c.writeUInt32LE(dati.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(pos, 42);
    locali.push(l, nb, dati); indice.push(c, nb); pos += 30 + nb.length + dati.length;
  }
  const centro = Buffer.concat(indice);
  const f = Buffer.alloc(22); f.writeUInt32LE(0x06054b50, 0); f.writeUInt16LE(Object.keys(v).length, 8); f.writeUInt16LE(Object.keys(v).length, 10); f.writeUInt32LE(centro.length, 12); f.writeUInt32LE(pos, 16);
  return Buffer.concat([...locali, centro, f]);
}
