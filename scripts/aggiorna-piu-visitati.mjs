// Rigenera src/vendor/siti-piu-visitati/ dai siti più visitati del Chrome UX Report (CC BY 4.0): `node scripts/aggiorna-piu-visitati.mjs`
// (`--da <file.csv.gz>` per una copia già scaricata). Tiene i domini registrabili delle origini fino al rango 100.000,
// letti come li legge il controllo dei marchi; regole e prove: tests/unit/sitiPiuVisitati.test.mjs.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL, domainToASCII } from 'node:url';

const require = createRequire(import.meta.url);
const RADICE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DEST = path.join(RADICE, 'src', 'vendor', 'siti-piu-visitati');
export const FONTE = 'https://raw.githubusercontent.com/zakird/crux-top-lists/main/data/global/current.csv.gz';
export const RANGO_MAX = 100000;

// Un dominio di due etichette che comincia così è un registro di secondo livello che la Public Suffix List non elenca
// (com.be): esentarlo esenterebbe ogni sito sotto di lui (paypal.com.be), quindi non entra.
const REGISTRI = new Set(['com', 'net', 'org', 'co', 'gov', 'edu', 'ac', 'gob', 'mil', 'nom', 'ne', 'or', 'go', 'ltd', 'plc',
  'info', 'biz', 'gen', 'web', 'int', 'sch', 'nic', 'mod', 'res', 'firm', 'ind']);
export function pseudoRegistro(dominio) {
  const pezzi = dominio.split('.');
  return pezzi.length === 2 && REGISTRI.has(pezzi[0]);
}

// Il dominio registrabile come lo calcola safebrowse/normalize.js: la stessa getDomainInfo sul nome in ASCII.
export function dominiDa(csv) {
  const { getDomainInfo, isIpAddress } = require('../src/shared/stessoSito.js');
  const out = new Set();
  for (const riga of csv.split('\n').slice(1)) {
    const [origine, rango] = riga.trim().split(',');
    if (!origine || !(Number(rango) <= RANGO_MAX)) continue;
    let host = '';
    try { host = domainToASCII(new URL(origine).hostname).toLowerCase(); } catch (_) { continue; }
    if (!host || isIpAddress(host)) continue;
    const info = getDomainInfo(host);
    if (!info || info.suffixOnly || !info.registrable) continue;
    if (pseudoRegistro(info.registrable) || !/^[a-z0-9.-]+$/.test(info.registrable)) continue;
    out.add(info.registrable);
  }
  return [...out].sort();
}

export function testoElenco({ fonte, mese, domini }) {
  return `// I siti più visitati del web secondo il Chrome UX Report di Google (CC BY 4.0, licenza qui accanto), ridotti al
// dominio registrabile. La scrive \`node scripts/aggiorna-piu-visitati.mjs\`, non si modifica a mano; la legge
// src/main/services/safebrowse/piuVisitati.js. Una riga per dominio, in ordine: la ricerca è binaria.

module.exports = {
  fonte: ${JSON.stringify(fonte)},
  mese: ${JSON.stringify(mese)},
  domini: \`
${domini.join('\n')}
\`,
};
`;
}

const LICENZA = (mese) => `Elenco dei siti più visitati: dati del Chrome UX Report (CrUX) di Google, mese ${mese}.
Fonte: ${FONTE} (copia dei dati pubblici di CrUX su BigQuery).
"CrUX datasets by Google are licensed under a Creative Commons Attribution 4.0 International License."
Licenza: https://creativecommons.org/licenses/by/4.0/
Modifiche: tenute le origini fino al rango ${RANGO_MAX}, ridotte al dominio registrabile, senza doppioni e in ordine.
`;

async function aggiorna() {
  const i = process.argv.indexOf('--da');
  const gz = i > 0 ? readFileSync(process.argv[i + 1]) : Buffer.from(await (await fetch(FONTE)).arrayBuffer());
  const csv = gunzipSync(gz).toString('utf8');
  const domini = dominiDa(csv);
  const mesi = process.argv.indexOf('--mese');
  const mese = mesi > 0 ? process.argv[mesi + 1] : new Date().toISOString().slice(0, 7);
  mkdirSync(DEST, { recursive: true });
  writeFileSync(path.join(DEST, 'elenco.js'), testoElenco({ fonte: FONTE, mese, domini }));
  writeFileSync(path.join(DEST, 'LICENSE'), LICENZA(mese));
  console.log(`Siti più visitati (${mese}): ${domini.length} domini`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) await aggiorna();
