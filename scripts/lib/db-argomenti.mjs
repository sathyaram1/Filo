// Le parole della riga di comando di db:manutenzione, db:date-trasloco e db:controlla.Parole e coppie `nome=valore` invece di
// opzioni coi trattini: npm su PowerShell se le mangia anche dopo i due trattini. Prove: tests/unit/traslocoDatabase.test.mjs.

import { leggiArgomenti } from '../conta-documenti.mjs';

/** → { parole, progetto, database } o { errore }. `parole`: quelle ammesse; `file: true` accetta anche un percorso .json. PURA. */
export function leggiParole(argv, { parole = [], file = false, uso = '' } = {}) {
  const o = { parole: [], file: '' };
  const google = [];
  for (const x of (Array.isArray(argv) ? argv : []).map((v) => String(v).trim()).filter(Boolean)) {
    const coppia = /^(progetto|database)=(.*)$/.exec(x);
    if (coppia) google.push(`--${coppia[1]}`, coppia[2]);
    else if (parole.includes(x)) o.parole.push(x);
    else if (file && !o.file && /\.json$/i.test(x)) o.file = x;
    else return { errore: `«${x}» non vale qui.\n${uso}` };
  }
  const g = leggiArgomenti(google);
  if (g.errore) return { errore: g.errore.split('\n')[0] };
  return { ...o, progetto: g.progetto, database: g.database };
}
