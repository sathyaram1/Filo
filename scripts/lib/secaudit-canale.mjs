// `deliver secaudit`: la nota del controllo di sicurezza dalla riga del canale, con la stessa pretesa di
// `dispatch --record-secaudit` (secauditSenzaNota). Test: tests/unit/notaSecauditCanale.test.mjs.

import { leggiTestoLivello } from './livelli.mjs';
import { SECAUDIT_VERDICTS, secauditSenzaNota } from './dispatch-stato.mjs';

/**
 * I campi della riga come li vuole il server: la nota, da `--nota <file.md>` o scritta in `--notes`, viaggia in
 * `testo`. → { dati } | { errore }. Legge solo il file della nota.
 */
export function datiSecaudit(data) {
  const { nota, notes, ...resto } = data || {};
  if (!SECAUDIT_VERDICTS.includes(resto.verdict)) return { errore: 'deliver secaudit vuole --verdict pass o fail: non ho consegnato niente.' };
  if (nota !== undefined && notes !== undefined) return { errore: 'la nota del controllo si dà una volta sola, con --nota o con --notes: non ho consegnato niente.' };
  let testo = String(notes ?? '').trim();
  if (nota !== undefined) {
    const letta = leggiTestoLivello(nota, 'nota');
    if (!letta.ok) return { errore: letta.message };
    testo = letta.testo;
  }
  const manca = secauditSenzaNota(resto.verdict, testo, 'deliver secaudit --verdict pass --nota <file.md>');
  if (manca) return { errore: manca };
  return { dati: { ...resto, ...(testo ? { testo } : {}) } };
}
