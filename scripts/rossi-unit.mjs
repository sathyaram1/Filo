// I rossi di un registro degli unit (TAP di `node --test` e righe del lanciatore), uno per riga con nome, file:riga e il
// perché: errore, atteso e arrivato (#1429.2). Lo leggono le annotazioni e il feedback dei rossi su Windows, dalla cloud
// dove il registro non si scarica. Non decide niente. Uso: node scripts/rossi-unit.mjs <registro>. Sentinella: tests/unit/rossiUnit.test.mjs.

import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { posizioneNelRepo } from './build-alarm.mjs';

// Un pezzo per campo: l'annotazione tiene 3.500 byte, e dieci rossi devono starci con il loro perché.
export const MAX_ERRORE = 700;
export const MAX_VALORE = 300;
const ACCORCIATO = ' … (accorciato: intero nel registro)';

const accorcia = (s, max) => (s.length > max ? `${s.slice(0, max)}${ACCORCIATO}` : s);

/** `file:riga` di una `location:` di node, col file come lo dicono le chiavi del feedback su main. PURA. */
export function dovePerLaRiga(location, radice = '') {
  const { file, riga } = posizioneNelRepo(location, radice);
  return `${file}${riga}`;
}

/**
 * Una riga rossa scritta da run-unit-tests (testoFermo, testoFileChiusi, testoFileFiniti, testoRunnerAppeso): `{ file }`,
 * i file che nomina ([] per la corsa ferma senza un file), o null se non è una di loro. La usa anche misura-k. PURA.
 */
export function rigaRossaDelLanciatore(riga) {
  const r = String(riga || '').trim();
  const elenco = (s) => s.split(', ').map((f) => f.replace(/\s+\(fermo da [^)]*\)$/, '').trim()).filter(Boolean);
  const chiusi = r.match(/^\[test:unit\] chiusi insieme, senza esito: (.+?)\.?$/);
  if (chiusi) return { file: elenco(chiusi[1]) };
  if (/^\[test:unit\] ROSSO: per .+? non è andato avanti niente/.test(r)) return { file: [] };
  const uno = r.match(/^\[test:unit\] ROSSO: (.+?) (?:non è andato avanti per |ha dato l'esito di tutte le sue prove)/);
  if (uno) return { file: [uno[1]] };
  if (!/^\[test:unit\] ROSSO: node --test non raccoglieva .*era appeso lui/.test(r)) return null;
  const inCorso = r.match(/ In corso, senza esito: (.+?)\.$/);
  return { file: inCorso ? elenco(inCorso[1]) : [] };
}

/**
 * Il valore di una chiave YAML in un blocco di node, scalare o `|-` sulle righe sotto. Solo le chiavi al rientro del
 * blocco: una riga dell'errore che somiglia a una chiave non lo è. PURA.
 */
function valoreYaml(righe, chiave) {
  const base = righe.length ? righe[0].search(/\S/) : 0;
  for (let i = 0; i < righe.length; i++) {
    const m = righe[i].match(/^(\s*)([A-Za-z_]+):\s?(.*)$/);
    if (!m || m[2] !== chiave || m[1].length !== base) continue;
    // Uno scalare sulla riga; un blocco `|-` o un oggetto (chiave vuota) sulle righe più rientrate sotto.
    if (m[3].trim() && !/^\|[-+]?$/.test(m[3].trim())) return m[3].trim();
    const sotto = [];
    for (let j = i + 1; j < righe.length; j++) {
      const r = righe[j];
      if (r.trim() && r.search(/\S/) <= m[1].length) break;
      sotto.push(r.slice(m[1].length + 2));
    }
    return sotto.join('\n').trim();
  }
  return null;
}

const nomeTap = (s) => s.replace(/\s+#\s*(?:TODO|SKIP)\b.*$/i, '').replace(/\\#/g, '#').replace(/\\\\/g, '\\').trim();

/**
 * I rossi di un registro: `{ nome, dove, errore, atteso, arrivato }` per ogni caso rosso di node (non i genitori, rossi
 * solo per un figlio; non i «da fare»), e `{ lanciatore }` per le righe con cui il lanciatore dice un file fermo: il
 * rosso di node per quel file dice solo che è caduto. `radice`: quella del repo che ha scritto il registro. PURA.
 */
export function rossiDelRegistro(testo, { radice = '' } = {}) {
  const righe = String(testo || '').split(/\r?\n/);
  const out = [];
  for (let i = 0; i < righe.length; i++) {
    const riga = righe[i];
    if (rigaRossaDelLanciatore(riga)) { out.push({ lanciatore: riga.trim() }); continue; }
    const m = riga.match(/^(\s*)not ok \d+ - (.*)$/);
    if (!m || /\s#\s*TODO\b/i.test(m[2])) continue;
    const rientro = m[1].length;
    const blocco = [];
    if ((righe[i + 1] || '').trim() === '---') {
      for (let j = i + 2; j < righe.length; j++) {
        if (righe[j].trim() === '...' && righe[j].search(/\S/) <= rientro + 2) { i = j; break; }
        blocco.push(righe[j]);
      }
    }
    if (valoreYaml(blocco, 'failureType') === "'subtestsFailed'") continue;
    const tolto = (v) => (v === null ? null : v.replace(/^'(.*)'$/s, '$1'));
    out.push({
      nome: nomeTap(m[2]),
      dove: dovePerLaRiga(tolto(valoreYaml(blocco, 'location')) || '', radice),
      errore: tolto(valoreYaml(blocco, 'error')) || '',
      atteso: valoreYaml(blocco, 'expected'),
      arrivato: valoreYaml(blocco, 'actual'),
    });
  }
  return out;
}

/** Un rosso in una riga: dove, nome, errore e, se ci sono, atteso e arrivato; i campi lunghi accorciati dicendolo. PURA. */
export function rigaDelRosso(r) {
  if (r.lanciatore) return r.lanciatore;
  const inUnaRiga = (s) => String(s ?? '').split('\n').map((x) => x.trim()).filter(Boolean).join(' ⏎ ');
  const parti = [`✖ ${r.dove || '?'}  ${r.nome}`];
  for (const [nome, valore, max] of [['errore', r.errore, MAX_ERRORE], ['atteso', r.atteso, MAX_VALORE], ['arrivato', r.arrivato, MAX_VALORE]]) {
    const v = inUnaRiga(valore);
    if (v) parti.push(`${nome}: ${accorcia(v, max)}`);
  }
  return parti.join(' — ');
}

/**
 * Le righe dei rossi di un registro, una per rosso. Con `maxCaratteri` (il testo di un feedback ha un tetto) le righe che
 * non ci stanno diventano un'ultima riga che dice quante sono: un elenco mozzato in silenzio sembrerebbe intero. PURA.
 */
export function righeDeiRossi(testo, { maxCaratteri = Infinity, radice = '' } = {}) {
  const tutte = rossiDelRegistro(testo, { radice }).map(rigaDelRosso);
  const out = [];
  let usati = 0;
  for (const r of tutte) {
    if (out.length && usati + r.length + 1 > maxCaratteri) break;
    out.push(r);
    usati += r.length + 1;
  }
  const fuori = tutte.length - out.length;
  if (fuori) out.push(`… elenco tagliato: altri ${fuori} rossi stanno nel registro degli unit`);
  return out;
}

/** `<registro> [--max-caratteri N]` stampa le righe; `<registro> --conta` quanti rossi. */
function main(argv) {
  const [file] = argv;
  if (!file || !existsSync(resolve(file))) { if (argv.includes('--conta')) console.log(0); return; }
  const testo = readFileSync(resolve(file), 'utf8');
  if (argv.includes('--conta')) { console.log(rossiDelRegistro(testo).length); return; }
  const i = argv.indexOf('--max-caratteri');
  // La radice come la passa l'allarme alle sue chiavi: il registro si legge dalla cartella del repo che l'ha scritto.
  const righe = righeDeiRossi(testo, { maxCaratteri: i >= 0 ? Number(argv[i + 1]) || Infinity : Infinity, radice: process.cwd() });
  if (righe.length) console.log(righe.join('\n'));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { main(process.argv.slice(2)); } catch (e) { console.error(`rossi non letti: ${String(e?.message || e)}`); }
}
