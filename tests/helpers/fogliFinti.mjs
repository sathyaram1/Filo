// Fogli di calcolo veri ma fatti al volo, come documentiFinti.mjs: li usano l'unit e lo spec del lettore (#3495).

import { brotliDecompressSync } from 'node:zlib';
import { zip } from './documentiFinti.mjs';

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

// Stili, per posto: 0 generale, 1 euro, 2 data.
const STILI = `<styleSheet xmlns="${NS}"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;€&quot;"/></numFmts>`
  + '<fonts count="1"><font/></fonts><fills count="1"><fill/></fills><borders count="1"><border/></borders>'
  + '<cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/></cellXfs></styleSheet>';

/**
 * `fogli`: [{ nome, righe: [[stringa | numero | { n, s, f }]], nascoste?: [indice di riga] }].
 * I testi stanno in un elenco a parte, come li salva Excel. `posti: false`: righe e celle senza il loro
 * indirizzo, come le scrivono certi programmi di esportazione.
 */
export function xlsx(fogli, { posti = true } = {}) {
  const testi = new Map();
  const numeroDi = (t) => { if (!testi.has(t)) testi.set(t, testi.size); return testi.get(t); };
  const cella = (v, r, c) => {
    const posto = posti ? ` r="${String.fromCharCode(65 + c)}${r + 1}"` : '';
    if (v == null || v === '') return posti ? '' : '<c/>';
    if (typeof v === 'string') return `<c${posto} t="s"><v>${numeroDi(v)}</v></c>`;
    const { n, s = 0, f } = typeof v === 'number' ? { n: v } : v;
    return `<c${posto} s="${s}">${f ? `<f>${xml(f)}</f>` : ''}<v>${n}</v></c>`;
  };
  const voci = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    'xl/workbook.xml': `<workbook xmlns="${NS}" xmlns:r="${REL}"><sheets>${fogli.map((f, i) => `<sheet name="${xml(f.nome)}" sheetId="${i + 1}" r:id="r${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${fogli.map((_, i) => `<Relationship Id="r${i + 1}" Type="${REL}/worksheet" Target="worksheets/f${i + 1}.xml"/>`).join('')}<Relationship Id="rs" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rt" Type="${REL}/sharedStrings" Target="sharedStrings.xml"/></Relationships>`,
    'xl/styles.xml': STILI,
  };
  fogli.forEach((f, i) => {
    voci[`xl/worksheets/f${i + 1}.xml`] = `<worksheet xmlns="${NS}"><sheetData>${f.righe.map((riga, r) => `<row${posti ? ` r="${r + 1}"` : ''}${(f.nascoste || []).includes(r) ? ' hidden="1"' : ''}>${riga.map((v, c) => cella(v, r, c)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  });
  voci['xl/sharedStrings.xml'] = `<sst xmlns="${NS}" uniqueCount="${testi.size}">${[...testi.keys()].map((t) => `<si><t xml:space="preserve">${xml(t)}</t></si>`).join('')}</sst>`;
  return zip(voci);
}

/** Un foglio di LibreOffice. `righe`: [[stringa | { n, t } | { data, t }]] col testo `t` che LibreOffice mostra;
 *  `colore` è quello della prima cella della seconda riga. */
export function ods({ nome, righe, nascoste = [], colore = '#ffeeaa' }) {
  const cella = (v, r, c) => {
    const stile = r === 1 && c === 0 ? ' table:style-name="ce1"' : '';
    const [tipo, testo] = typeof v === 'string' ? ['office:value-type="string"', v]
      : v.data ? [`office:value-type="date" office:date-value="${v.data}"`, v.t]
        : [`office:value-type="float" office:value="${v.n}"`, v.t];
    return `<table:table-cell${stile} ${tipo}><text:p>${xml(testo)}</text:p></table:table-cell>`;
  };
  return zip({
    mimetype: 'application/vnd.oasis.opendocument.spreadsheet',
    'content.xml': `<office:document-content><office:automatic-styles><style:style style:name="ce1" style:family="table-cell"><style:table-cell-properties fo:background-color="${xml(colore)}"/></style:style></office:automatic-styles>`
      + `<office:body><office:spreadsheet><table:table table:name="${xml(nome)}">`
      + righe.map((riga, r) => `<table:table-row${nascoste.includes(r) ? ' table:visibility="collapse"' : ''}>${riga.map((v, c) => cella(v, r, c)).join('')}<table:table-cell table:number-columns-repeated="16381"/></table:table-row>`).join('')
      + '</table:table></office:spreadsheet></office:body></office:document-content>',
  });
}

// Il .xls è binario: questo l'ha salvato LibreOffice, ed è lo stesso foglio «Lavori» delle prove .xlsx e .ods.
export const LAVORI_XLS = brotliDecompressSync(Buffer.from([
  'G/8XCB6FcRudzDSH8SWNDxkPz/dn3699cpO6SSlPcsuaIk253qyRlr9HUL5Ux75f26Iy/Sw0xKdrIuR/Zu/EQybRCJlaqAwlXP8DSP38/4+9fH9UrQsoiz7uzP4ZFf09Wtio0gYS0aCJO/5pkdhJ49',
  'YGqhQafv8jHNinAeF84jO3tlsM9hEmIsvnCOkRUo989EzNPvt0yC8eeGHsL+nfpa1TMaiuBoBAHaBJQmBQzgCZaP8XNwijAtXSNXShPGNofKUNap3wjWwvhCQk2/IlIiUNO1JV9izSINUD3V2MMw0k',
  'VDAGJHUc7G70oBd96EcTQzAUwzAcIzASozAaYzAW4zAeEzARkzAZUzA1GkxHJcpLz8JszPG+G+Zh/jj6dVEvm9Sq3uptd0ENv5Q8X2yW8CscItBm6yNdRTIJW0WhHBn/0w0EGyIJd0v6PBcJb0fCBk',
  'OBLUirQTggbaGJayRMldAnCa9Fwg8SlpjoJyhdH0ihK7bGuCyyiGVlrPeRz78+gGpsKWJh3KbSQtHjYV08QdX1QSd4RI+YZr5pmdFiCy2e8lSTPT15qolFv0c1OOaYhectSiP6NpzDh/3dZBIHJvu8',
  'wAv+5pVJl0Ko3/4G3Dw3Oy2ZA4/M98hcYr36WPgd0op5vcA90mSxNf0oityUClpyyW22KtwhrRp3aKvgDmt1zXN4q5pffmU1yDnLUGs5k9nLWohrAVpIYgcMSWsf3HFHdsey41DntnbOjqOrWy2Oa9',
  'duZ7RkWc7IWUtS0CqSSdHOaaC2/Mcn3dHOsljSviPLWZYdV8NZu+2ONhnuKHAcHHfc260aZ2cSNnewEZaxDHMH8tQSw1uzzBGRcIk+ZQ1qdjkyo8h6KoSwOUr6iNjnmvA7B5nROaDWGQ0FCUEHf5nu',
  'zlC8p1S6IOqUA7EFlFsQ/txEL2UP5SjKf9L8n01qqKFgv9MVrcseZ2lVRU12PKXD3kezjHrsfayxvknehG0WAu1M0s91pmL+aCg9WqUHR5cjSAYjjwCkBu4D103oYR9j9lmGIRKaSgu25v6/Wjl20+',
  'FoCi0lgBmpwPy4QLK5mCthnoQLJWE4RuAiCRdLmKkE/HrTrBpxdsjO5qzrAVPVHQNCSObH/BjdU7to8xHflXsb9tVUOtcY4tmyH0h9oAAVlKmJ4vMDRL/nXggT+MnCCmD0/9cA/ZAgiAEJn1YaGKGC',
  'dwwVwki/u7zLKHd+mqRWuwn9CmxiXxuI92IrLquomaTyU4KdHtoCoG6bEAMTk+p5qaEiGeXBT5Pf28NM6uwAmspOiYCCfpXOYvQrOrMR6p0mAACSRqeEgio2pqFercEWYL1jABP0qwABOL4clU8CQB',
  'JZgRIaOA2DKg3ygpplAgPAduPA542hzoWiudJp1YJ92FRLpKErQm11oq4foaogieYgQnJqAr+45L6//Hv3E+afG0rzZr30/WLcji4EtgAFdgB1HAIaOAF04xzQgxZ6cTUSfvN/JqKOmdDjDMrCBZiI',
  'hMXYAoBaeK9s85d/3fLT0Ko+TJKQvv7467sXjmvedBtpNP/fz24Dqt71DwGjEQg0j7rXu4AKYDICq5GwBQgkdGPLM4L3ucq90pcosGzhEkZr5gBdBq5itXjJVrBFN7A/EnHICHHoUhkqSShAL3m4qw',
  'TC1ogn8CCzY/RZBTCbhh0jTtidS1NuQzKbgeEzr9pbyuNhIqU7n45EjlHCQjVk/OxQqQJmEt/P3wZRovSnxpfEauvVfTCbi8f1YwDmQA==',
].join(''), 'base64'));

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
