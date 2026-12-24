// `deliver secaudit`: la nota del controllo di sicurezza dalla riga del canale, con la stessa pretesa di
// `dispatch --record-secaudit` (secauditSenzaNota). Test: tests/unit/notaSecauditCanale.test.mjs.

import { leggiTestoLivello } from './livelli.mjs';
import { SECAUDIT_VERDICTS, secauditSenzaNota } from './dispatch-stato.mjs';

/**
 * I campi della riga come li vuole il server: la nota, da `--nota <file.md>` o scritta in `--testo` o `--notes`, viaggia
 * in `testo`. → { dati } | { errore }. Legge solo il file della nota.
 */
export function datiSecaudit(data) {
  const { nota, notes, testo, ...resto } = data || {};
  if (!SECAUDIT_VERDICTS.includes(resto.verdict)) return { errore: 'deliver secaudit vuole --verdict pass o fail: non ho consegnato niente.' };
  const date = [['--nota', nota], ['--testo', testo], ['--notes', notes]].filter(([, v]) => v !== undefined);
  if (date.length > 1) return { errore: `la nota del controllo si dà una volta sola (qui: ${date.map(([k]) => k).join(' e ')}): non ho consegnato niente.` };
  let scritta = String(testo ?? notes ?? '').trim();
  if (nota !== undefined) {
    const letta = leggiTestoLivello(nota, 'nota');
    if (!letta.ok) return { errore: letta.message };
    scritta = letta.testo;
  }
  const manca = secauditSenzaNota(resto.verdict, scritta, 'deliver secaudit --verdict pass --nota <file.md>');
  if (manca) return { errore: manca };
  return { dati: { ...resto, ...(scritta ? { testo: scritta } : {}) } };
}
