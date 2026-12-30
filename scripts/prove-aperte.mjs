// La riga delle prove aperte per il recap del manutentore (#3073): quante sono e da quando quelle oltre tre settimane.
// Legge src/shared/prove.js come testo, senza eseguirlo, e stampa solo conteggi, date e numeri di feedback: l'elenco lo
// scrivono i worker, e nessun suo testo libero deve arrivare al manutentore. Regole: tests/unit/prove.test.mjs.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GIORNO_MS = 24 * 60 * 60 * 1000;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

// Ogni prova comincia col suo `id:`; dentro, solo i campi che hanno una forma chiusa (data, intero) escono di qui.
export function leggiElenco(testo) {
  const t = String(testo || '');
  const inizio = t.indexOf('const ELENCO');
  if (inizio < 0) return null;
  const pezzi = t.slice(inizio).split(/\bid:\s*'/).slice(1);
  return pezzi.map((pezzo) => {
    const nata = (pezzo.match(/\bnata:\s*'(\d{4}-\d{2}-\d{2})'/) || [])[1] || null;
    const fb = (pezzo.match(/\bfeedback:\s*(\d{1,9})\b/) || [])[1];
    const chiusa = (pezzo.match(/\bchiusa:\s*'(\d{4}-\d{2}-\d{2})'/) || [])[1] || null;
    return { nata, feedback: fb ? Number(fb) : null, chiusa };
  });
}

function giorniDa(nata, oggi) {
  const t = DATA.test(String(nata)) ? Date.parse(`${nata}T00:00:00Z`) : NaN;
  return Number.isFinite(t) ? Math.floor((oggi.getTime() - t) / GIORNO_MS) : null;
}

export function riassunto(elenco, oggi = new Date()) {
  if (!Array.isArray(elenco)) return 'Prove aperte: -, l\'elenco non si legge.';
  const aperte = elenco.filter((p) => !p.chiusa);
  const vecchie = aperte.filter((p) => { const g = giorniDa(p.nata, oggi); return g !== null && g > 21; });
  const conta = aperte.length === 1 ? '1 prova aperta' : `${aperte.length} prove aperte`;
  if (!vecchie.length) return `${conta}; nessuna da più di tre settimane.`;
  const quali = vecchie.map((p) => `dal ${p.nata}${Number.isInteger(p.feedback) ? `, #${p.feedback}` : ''}`);
  return `${conta}; ${vecchie.length} da più di tre settimane: ${quali.join('; ')}.`;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const { repoDelLavoro, absolutizeOutput } = await import('./lib/tools-pin.mjs');
  absolutizeOutput();
  let testo = null;
  try { testo = readFileSync(join(repoDelLavoro(), 'src', 'shared', 'prove.js'), 'utf8'); } catch (_) {}
  console.log(riassunto(leggiElenco(testo)));
}
