// Fogli di calcolo veri ma fatti al volo, come documentiFinti.mjs: li usano l'unit e lo spec del lettore (#3495).

import { zip } from './documentiFinti.mjs';

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// Stili, per posto: 0 generale, 1 euro, 2 data.
const STILI = `<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts>`
  + '<fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders>'
  + '<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/></cellXfs></styleSheet>';

function cella(v, r, c) {
  const posto = `${String.fromCharCode(65 + c)}${r + 1}`;
  if (v == null || v === '') return '';
  if (typeof v === 'string') return `<c r="${posto}" t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
  const { n, s = 0, f } = typeof v === 'number' ? { n: v } : v;
  return `<c r="${posto}" s="${s}">${f ? `<f>${xml(f)}</f>` : ''}<v>${n}</v></c>`;
}

/** `fogli`: [{ nome, righe: [[stringa | numero | { n, s, f }]], nascoste?: [indice di riga] }] */
export function xlsx(fogli) {
  const voci = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': `<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${fogli.map((f, i) => `<sheet name="${xml(f.nome)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${fogli.map((_, i) => `<Relationship Id="r${i + 1}" Type="${REL}/worksheet" Target="worksheets/f${i + 1}.xml"/>`).join('')}<Relationship Id="rs" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': STILI,
  };
  fogli.forEach((f, i) => {
    voci[`xl/worksheets/f${i + 1}.xml`] = `<worksheet xmlns="${NS}"><sheetData>${f.righe.map((riga, r) => `<row r="${r + 1}"${(f.nascoste || []).includes(r) ? ' hidden="1"' : ''}>${riga.map((v, c) => cella(v, r, c)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  return zip(voci);
}

/** L'estratto conto di una banca: intestazione sopra i titoli, importi con la virgola, codifica di Windows. */
export const BANCA = Buffer.from([
  'Banca Popolare;;;',
  'Periodo;01/01/2026 - 31/03/2026;;',
  ';;;',
  'Data;Descrizione;Filiale;Importo',
  '03/02/2026;POS 4412 CONAD CITY;00123;-45,20',
  '15/01/2026;Bolletta luce perché tardi;00123;-61,30',
  '27/01/2026;Stipendio;00456;1.650,00',
  '09/03/2026;POS 4412 CONAD CITY;00123;-112,05',
  '',
].join('\r\n'), 'latin1');
