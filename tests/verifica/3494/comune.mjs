// I documenti delle prove del giro (#3494) e la strada per aprirli: Word e LibreOffice fatti al volo, col corpo che serve.
import * as zlib from 'node:zlib';
import { writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

function zip(voci) {
  const corpo = [];
  const indice = [];
  let pos = 0;
  for (const [nome, testo] of Object.entries(voci)) {
    const dati = Buffer.from(testo, 'utf8');
    const n = Buffer.from(nome, 'utf8');
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt32LE(zlib.crc32(dati), 14);
    l.writeUInt32LE(dati.length, 18); l.writeUInt32LE(dati.length, 22); l.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(zlib.crc32(dati), 16);
    c.writeUInt32LE(dati.length, 20); c.writeUInt32LE(dati.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(pos, 42);
    corpo.push(l, n, dati);
    indice.push(c, n);
    pos += 30 + n.length + dati.length;
  }
  const centro = Buffer.concat(indice);
  const fine = Buffer.alloc(22);
  fine.writeUInt32LE(0x06054b50, 0);
  fine.writeUInt16LE(Object.keys(voci).length, 8); fine.writeUInt16LE(Object.keys(voci).length, 10);
  fine.writeUInt32LE(centro.length, 12); fine.writeUInt32LE(pos, 16);
  return Buffer.concat([...corpo, centro, fine]);
}

const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const RELS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const TIPO = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

export const riga = (testo) => `<w:p><w:r><w:t xml:space="preserve">${testo}</w:t></w:r></w:p>`;

/** `corpo`: i paragrafi già in WordprocessingML. */
export function docx(corpo, { testata = '', commento = '' } = {}) {
  const parti = [['header1', 'header', testata && `<w:hdr ${W}>${riga(testata)}</w:hdr>`],
    ['comments', 'comments', commento && `<w:comments ${W}><w:comment w:id="0" w:author="Marco" w:date="2026-12-01T10:00:00Z" w:initials="M">${riga(commento)}</w:comment></w:comments>`]].filter((p) => p[2]);
  return zip({
    '[Content_Types].xml': `${X}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="${TIPO}.document.main+xml"/>${parti.map(([n, t]) => `<Override PartName="/word/${n}.xml" ContentType="${TIPO}.${t}+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${RELS}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/_rels/document.xml.rels': `${X}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${parti.map(([n, t]) => `<Relationship Id="${n}" Type="${RELS}/${t}" Target="${n}.xml"/>`).join('')}</Relationships>`,
    'word/document.xml': `${X}<w:document ${W}><w:body>${corpo}<w:sectPr>${testata ? '<w:headerReference w:type="default" r:id="header1"/>' : ''}<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1417" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    ...Object.fromEntries(parti.map(([n, , xml]) => [`word/${n}.xml`, X + xml])),
  });
}

/** `corpo`: i paragrafi già in OpenDocument. */
export function odt(corpo) {
  const ns = ['office', 'text', 'style'].map((n) => `xmlns:${n}="urn:oasis:names:tc:opendocument:xmlns:${n}:1.0"`).join(' ');
  return zip({
    mimetype: 'application/vnd.oasis.opendocument.text',
    'META-INF/manifest.xml': `${X}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/></manifest:manifest>`,
    'content.xml': `${X}<office:document-content ${ns} office:version="1.3"><office:body><office:text>${corpo}</office:text></office:body></office:document-content>`,
  });
}

/** Lancia Filo sul file, come «Apri con» del sistema. */
export const lancia = (app, percorso) => app.evaluate(({ app: a }, f) => { a.emit('second-instance', {}, ['electron', '.', f], process.cwd()); }, percorso);

export async function apri(app, nome, dati) {
  const percorso = join(cartellaTemporanea('filo-documento-'), nome);
  writeFileSync(percorso, dati);
  await lancia(app, percorso);
  const page = await aspettaFinestra(app, (w) => w.url().startsWith('filo://documento/') && !w.isClosed(), 'il documento non si è aperto');
  await expect(page.locator('.dc-corpo .dc-p, .dc-p').first()).toBeVisible();
  await expect(page.locator('#stato')).toBeHidden();
  return page;
}

/** «Manda» → «Salva una copia»: il percorso del file uscito. */
export async function salvaCopia(app, page) {
  const dove = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
  const prima = new Set(readdirSync(dove));
  await page.locator('button[aria-label="Manda"]').click();
  await page.getByRole('button', { name: 'Salva una copia' }).click();
  let nuovo;
  await expect.poll(() => { nuovo = readdirSync(dove).find((x) => !prima.has(x)); return !!nuovo; }).toBe(true);
  return join(dove, nuovo);
}

export { test, expect, join, writeFileSync, cartellaTemporanea };
