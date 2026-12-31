// #3496, giro 7: gli zip fatti con «Invia a > Cartella compressa» di Windows scrivono i nomi accentati nella
// codifica del DOS (850), quelli del Mac in UTF-8 senza dirlo. I file si vedono col loro nome e si estraggono.

import { readdirSync, writeFileSync } from 'node:fs';
import { crc32 } from 'node:zlib';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaInCasa } from '../../helpers/percorsi.mjs';

// Uno zip senza compressione coi byte dei nomi scelti a mano: `sistema` 0 è Windows, 3 è Mac e Linux.
function zip(voci, sistema) {
  const pezzi = []; const indice = []; let qui = 0;
  for (const [nome, testo] of voci) {
    const dati = Buffer.from(testo);
    const comune = Buffer.alloc(26);
    comune.writeUInt16LE(20, 0); comune.writeUInt16LE(0x5a21, 8);
    comune.writeUInt32LE(crc32(dati), 10); comune.writeUInt32LE(dati.length, 14); comune.writeUInt32LE(dati.length, 18);
    comune.writeUInt16LE(nome.length, 22);
    const testa = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), comune, nome, dati]);
    const coda = Buffer.alloc(14); coda.writeUInt32LE(sistema === 3 ? (0o100644 << 16) >>> 0 : 0x20, 6); coda.writeUInt32LE(qui, 10);
    indice.push(Buffer.concat([Buffer.from('PK\x01\x02', 'latin1'), Buffer.from([20, sistema]), comune, coda, nome]));
    pezzi.push(testa); qui += testa.length;
  }
  const dir = Buffer.concat(indice);
  const fine = Buffer.alloc(18);
  fine.writeUInt16LE(voci.length, 4); fine.writeUInt16LE(voci.length, 6); fine.writeUInt32LE(dir.length, 8); fine.writeUInt32LE(qui, 12);
  return Buffer.concat([...pezzi, dir, Buffer.from('PK\x05\x06', 'latin1'), fine]);
}

// Il Mac è il controllo: verde.
const casi = [
  ['Windows', 0, [[Buffer.from('perch\x82 no.txt', 'latin1'), 'uno'], [Buffer.from('attivit\x85.txt', 'latin1'), 'due'], [Buffer.from('b.txt'), 'tre']]],
  ['Mac', 3, [[Buffer.from('perché no.txt'), 'uno'], [Buffer.from('attività.txt'), 'due'], [Buffer.from('b.txt'), 'tre']]],
];

for (const [dove, sistema, voci] of casi) {
  test(`r1 zip di ${dove} coi nomi accentati: si leggono, si aprono, si estraggono`, async ({ app }) => {
    const d = cartellaInCasa('g7-');
    const file = join(d, 'pratica.zip');
    writeFileSync(file, zip(voci, sistema));
    await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
    const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'la pagina non si è aperta');
    await expect(page.locator('.ct-riga')).toHaveCount(3);
    const nomi = await page.locator('.ct-riga').evaluateAll((l) => l.map((x) => x.dataset.nome));
    expect.soft(nomi.map((n) => n.normalize('NFC')).sort()).toEqual(['attività.txt', 'b.txt', 'perché no.txt']);
    await page.locator('[data-elemento="estrai"]').click();
    const avviso = page.locator('.ct-avviso').filter({ hasText: /Estratt[io] / });
    await expect(avviso).toBeVisible({ timeout: 15_000 });
    await page.screenshot({ path: `tests/.shots/g7-r1-${dove}.png` });
    expect.soft(readdirSync(join(d, 'pratica')).map((n) => n.normalize('NFC')).sort(), await avviso.innerText()).toEqual(['attività.txt', 'b.txt', 'perché no.txt']);
    await page.locator('.ct-riga').filter({ hasText: 'perch' }).click();
    const testo = await aspettaFinestra(app, (w) => w.url().startsWith('filo://editor/'), 'il clic non apre il file');
    await expect.poll(() => testo.evaluate(() => [...document.querySelectorAll('textarea')].map((t) => t.value).join('\n'))).toContain('uno');
  });
}
