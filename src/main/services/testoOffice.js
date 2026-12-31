// Il testo dei documenti di Office e di LibreOffice: archivi zip con dentro XML. Il file può arrivare da chiunque: ogni
// lettura costa quanto è lungo il testo, e la decompressione ha un tetto. Lo chiama documentiTesto.js, nel processo a parte.
// Prove: tests/unit/markupLineare.test.mjs.
'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const zlib = require('node:zlib');
const { tag, conTag } = require('./markupLineare');
require('../../shared/nomiFile.js');

// Quanto si decomprime in tutto da un documento: un archivio costruito apposta si gonfia a gigabyte, un foglio vero da
// centomila righe sta in trenta mega.
const SCIOLTI_MAX = 64 * 1024 * 1024;

/** `aCapo`: quali tag chiudono una riga (un'espressione ancorata sul tag intero). */
function testoDaXml(xml, aCapo = null) {
  return conTag(xml, (t) => {
    if (aCapo && aCapo.test(t)) return '\n';
    if (/^<(?:w:tab|text:tab|text:s)(?!\w)/.test(t) && t.endsWith('/>')) return ' ';
    return t === '<>' ? t : '';
  })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch (_) { return ' '; } })
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(Number(d)); } catch (_) { return ' '; } })
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();
}

/** { voci: { nome: testo }, oltre } — `oltre`: qualcosa è rimasto fuori perché supera il tetto. */
function vociZip(buf, voluti, { max = SCIOLTI_MAX } = {}) {
  const voci = {};
  let fine = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { fine = i; break; }
  }
  if (fine < 0) return { voci, oltre: false };
  const quante = buf.readUInt16LE(fine + 10);
  let p = buf.readUInt32LE(fine + 16);
  // Prima l'indice, poi i dati: di più voci con lo stesso nome si apre solo l'ultima, quella che vale.
  const scelte = new Map();
  for (let k = 0; k < quante && p + 46 <= buf.length; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const lNome = buf.readUInt16LE(p + 28);
    const nome = buf.toString('utf8', p + 46, p + 46 + lNome);
    if (voluti(nome)) scelte.set(nome, { metodo: buf.readUInt16LE(p + 10), compresso: buf.readUInt32LE(p + 20), locale: buf.readUInt32LE(p + 42) });
    p += 46 + lNome + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  let resto = max;
  let oltre = false;
  for (const [nome, { metodo, compresso, locale }] of scelte) {
    if (locale + 30 > buf.length || (metodo !== 0 && metodo !== 8)) continue;
    const inizio = locale + 30 + buf.readUInt16LE(locale + 26) + buf.readUInt16LE(locale + 28);
    let dati = buf.subarray(inizio, Math.min(buf.length, inizio + compresso));
    try {
      if (metodo === 8) dati = zlib.inflateRawSync(dati, { maxOutputLength: Math.max(1, resto) });
    } catch (e) {
      // Una voce rotta si salta, e si legge il resto.
      if (e && e.code === 'ERR_BUFFER_TOO_LARGE') oltre = true;
      continue;
    }
    if (dati.length > resto) { oltre = true; continue; }
    resto -= dati.length;
    voci[nome] = dati.toString('utf8');
  }
  return { voci, oltre };
}

function nomiDeiFogli(xml) {
  const out = [];
  for (const { attr } of tag(xml, 'sheet')) {
    const m = /(?:^|\s)name="([^"]*)/.exec(attr);
    if (m) out.push(m[1]);
  }
  return out;
}

// I numeri di un foglio: le celle col testo rimandano a sharedStrings (t="s") e qui si saltano.
function numeriDelFoglio(xml) {
  const out = [];
  for (const { attr, fine } of tag(xml, 'c')) {
    if (/(?:^|\s)t="s"/.test(attr)) continue;
    let p = fine;
    if (xml.startsWith('<f', p)) {
      const chiude = xml.indexOf('>', p);
      if (chiude < 0) break;
      p = chiude + 1;
      if (xml[chiude - 1] !== '/') {
        const dopo = xml.indexOf('<', p);
        if (!xml.startsWith('</f>', dopo)) continue;
        p = dopo + 4;
      }
    }
    if (!xml.startsWith('<v>', p)) continue;
    const dopo = xml.indexOf('<', p + 3);
    if (dopo >= 0 && xml.startsWith('</v>', dopo)) out.push(xml.slice(p + 3, dopo));
  }
  return out.join(' ');
}

const titoloDi = (core) => {
  const m = /<dc:title>([^<]*)<\/dc:title>/.exec(core || '');
  return m ? testoDaXml(m[1]) : '';
};

/**
 * → { testo, parziale }. `intero`: anche le diapositive dopo la terza e i numeri dei fogli di calcolo, che per dare un
 * nome non servono. `parziale`: una parte supera il tetto e nel testo non c'è.
 */
async function testoDocumento(percorso, { intero = false } = {}) {
  const buf = await fsp.readFile(percorso);
  const ext = path.extname(percorso).toLowerCase();
  const scritto = globalThis.SN_NOMI_FILE.estensioneScritto(percorso);
  const unisci = (parti, oltre) => ({ testo: parti.filter(Boolean).join('\n'), parziale: oltre });
  if (/^\.o/.test(scritto || ext)) {
    const { voci: v, oltre } = vociZip(buf, (n) => n === 'content.xml' || n === 'meta.xml');
    return unisci([titoloDi(v['meta.xml']), testoDaXml(v['content.xml'], /^<\/(?:text:(?:p|h)|table:table-row)>$/)], oltre);
  }
  const cerca = scritto ? (n) => n === 'word/document.xml' : {
    '.pptx': (n) => (intero ? /^ppt\/slides\/slide\d+\.xml$/ : /^ppt\/slides\/slide[1-3]\.xml$/).test(n),
    '.xlsx': (n) => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || (intero && /^xl\/worksheets\/sheet\d+\.xml$/.test(n)),
  }[ext];
  if (!cerca) return { testo: '', parziale: false };
  const { voci: v, oltre } = vociZip(buf, (n) => cerca(n) || n === 'docProps/core.xml');
  const inOrdine = (cartella) => Object.keys(v).filter((n) => n.startsWith(cartella)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  const corpo = [];
  if (scritto) corpo.push(testoDaXml(v['word/document.xml'], /^<\/w:p>$/));
  if (ext === '.pptx') corpo.push(inOrdine('ppt/slides/').map((n) => testoDaXml(v[n], /^<\/a:p>$/)).join('\n'));
  if (ext === '.xlsx') {
    const fogli = nomiDeiFogli(v['xl/workbook.xml'] || '');
    corpo.push(fogli.length ? `Fogli: ${fogli.join(', ')}` : '', testoDaXml(v['xl/sharedStrings.xml'], /^<\/si>$/),
      ...inOrdine('xl/worksheets/').map((n) => numeriDelFoglio(v[n])));
  }
  return unisci([titoloDi(v['docProps/core.xml']), ...corpo], oltre);
}

module.exports = { testoDocumento, testoDaXml, vociZip, SCIOLTI_MAX };
