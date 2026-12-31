// #3496, giro 7: gli zip fatti con «Invia a > Cartella compressa» di Windows scrivono i nomi accentati nella
// codifica del DOS (850), quelli del Mac in UTF-8 senza dirlo. I file si vedono col loro nome e si estraggono.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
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
    await page.screenshot({ path: `tests/.shots/g7-r1-${dove}.png` });
    await page.locator('[data-elemento="estrai"]').click();
    await expect(page.locator('.ct-avviso').first()).toBeVisible({ timeout: 15_000 });
    const avvisi = (await page.locator('.ct-avviso').allInnerTexts()).join(' | ');
    const usciti = existsSync(join(d, 'pratica')) ? readdirSync(join(d, 'pratica')) : [];
    await page.screenshot({ path: `tests/.shots/g7-r1-${dove}-estratto.png` });
    console.log('R1', dove, JSON.stringify({ nomi, avvisi, usciti }));
    expect.soft(nomi.map((n) => n.normalize('NFC')).sort()).toEqual(['attività.txt', 'b.txt', 'perché no.txt']);
    expect.soft(usciti.map((n) => n.normalize('NFC')).sort(), avvisi).toEqual(['attività.txt', 'b.txt', 'perché no.txt']);
    const strano = page.locator('.ct-riga').filter({ hasText: 'perch' });
    await strano.click();
    await page.waitForTimeout(2500);
    const aperte = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w._filoTabs)
      .flatMap((w) => w._filoTabs.tabs.map((t) => t.view.webContents.getURL())));
    console.log('R1', dove, 'clic', JSON.stringify({ aperte, avvisi: await page.locator('.ct-avviso').allInnerTexts() }));
    expect(aperte.some((u) => /perch/.test(decodeURIComponent(u))), 'il clic apre il file').toBe(true);
    expect(readFileSync(file).length).toBeGreaterThan(100);
  });
}
