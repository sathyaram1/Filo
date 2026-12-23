// I nomi dei campi segreti: una lista sola per testo e campi, e le pagine la leggono senza caricare il pavimento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const inUnProcesso = (codice) => JSON.parse(execFileSync(process.execPath, ['-e', codice], { cwd: ROOT, encoding: 'utf8' }));

test('i campi di una pagina hanno tutti i nomi, e il pavimento (40-70 ms a pagina) resta fuori', () => {
  const r = inUnProcesso(`require('./src/shared/campiSegreti.js');
    const e = SN_CAMPI_SEGRETI.etichette(); const prima = 'SN_PAVIMENTO' in globalThis;
    require('./src/shared/pavimento.js'); const P = SN_PAVIMENTO;
    console.log(JSON.stringify({ prima, uguali: e === [P.ETICHETTE, P.NOMI_CVV, P.CVV_ALTRE_LINGUE].join('|'), pezzi: [P.ETICHETTE, P.NOMI_CVV, P.CVV_ALTRE_LINGUE].every(Boolean) }))`);
  assert.deepEqual(r, { prima: false, uguali: true, pezzi: true });
});

test('il pavimento si costruisce alla prima lettura, con dentro tutto quello che promette', () => {
  const r = inUnProcesso(`for (const m of ['guardianoStatico', 'spiegaPassword', 'nomiDeiSegreti', 'urlExfil', 'campiSegreti', 'nomiDiChiave']) require('./src/shared/' + m + '.js');
    const O = RegExp; let quante = 0; globalThis.RegExp = new Proxy(O, { construct(t, a) { quante++; return Reflect.construct(t, a); } });
    const P = require('./src/shared/pavimento.js'); const caricato = quante;
    const vuoti = Object.keys(P).filter((k) => P[k] == null);
    console.log(JSON.stringify({ stesso: P === SN_PAVIMENTO, caricato, dopo: quante > 50, vuoti, tolta: !P.oscura('La password è Gatto2024!').includes('Gatto2024') }))`);
  assert.deepEqual(r, { stesso: true, caricato: 0, dopo: true, vuoti: [], tolta: true });
});
