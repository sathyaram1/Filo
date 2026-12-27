// La nota del controllo di sicurezza, con la stessa pretesa dalle due strade: `dispatch --record-secaudit` e `deliver
// secaudit` del canale. Non importa dispatch: il canale gira anche sul PC dell'owner, e se lo tirerebbe dietro coi ruoli.
// Test: tests/unit/notaSecauditCanale.test.mjs.

import { leggiTestoLivello } from './livelli.mjs';

export const SECAUDIT_VERDICTS = ['pass', 'fail'];

/**
 * Un `pass` senza nota non si consegna: non si distingue da un controllo mai fatto. Su `fail` la nota resta dovuta, ma
 * senza il server mette una frase standard: non si ferma qui. `comando` è la riga da rilanciare. → la frase, o ''. PURA.
 */
export function secauditSenzaNota(verdict, testo, comando = 'node scripts/dispatch.mjs --record-secaudit <id> pass --nota <file.md>') {
  if (verdict !== 'pass' || String(testo || '').trim()) return '';
  return [
    'Un «pass» senza nota non si registra: il server lo respinge, e un controllo passato senza dire cosa è stato guardato non si distingue da un controllo mai fatto.',
    'Scrivi un file .md con cosa hai controllato (i pattern cercati, le parti del diff lette) e cosa hai trovato, in breve e senza nomi di file o funzioni: è quello che l\'owner legge cliccando il pentagono in dashboard.',
    `Poi rilancia: ${comando}`,
  ].join('\n');
}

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
