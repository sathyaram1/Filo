// Gli unit rossi del ramo in finish:check: di chi sono, dalla prova sulla fusione con main (unit-sulla-fusione.mjs).
// Prove: tests/unit/finishLocal.test.mjs, tests/unit/finishUnitSulRamo.test.mjs.

import { testoProva, unitProseguono } from './unit-sulla-fusione.mjs';

/**
 * Unit rossi sul ramo da solo: li giudica la prova sulla fusione con main, perché su main arriva la fusione (#1009).
 * Già corretti su main, o rossi uguali su main da solo: non sono del ramo e non fermano. Con `--check` un rosso del
 * ramo non salta gli spec delle aree e l'esito finale resta rosso (#874.1). PURA.
 */
export function esitoUnitDelRamo({ checkOnly, prova }) {
  const p = prova || {};
  const m = String(p.mainSha || '').slice(0, 8);
  const ins = Array.isArray(p.instabili) && p.instabili.length;
  if (unitProseguono(p)) {
    let perche;
    if (p.esito === 'rosso_anche_su_main') perche = 'sono rossi uguali anche su main da solo, senza test rotti in più';
    else if (p.contenuto) perche = `rifatti sul ramo (che contiene già main ${m}) in una cartella pulita sono verdi`;
    else perche = `sul risultato della fusione con main ${m}, che è ciò che arriva su main, sono verdi`;
    const b = p.esito === 'verde' && !p.contenuto ? String(p.baseRamo || '').slice(0, 8) : '';
    const base = b
      ?` Il ramo parte da main ${b}, più vecchio: i commit arrivati dopo su main li rendono verdi. Per riprovarli su main da solo si usa ${m}, non la base del ramo.`
      : '';
    const righe = [...(ins ? [testoProva(p)] : []), `▸ Controlli di logica rossi sul ramo da solo, ma ${perche}: non sono del ramo, proseguo.${base}`];
    return { ferma: false, rosso: false, messaggio: righe.join('\n') };
  }
  let motivo;
  // Sul PC dell'owner girano solo gli unit del ramo, e la fusione con main lì non si prova (unit-sul-pc.mjs).
  if (p.delRamo) motivo = 'rossi quelli che il ramo cambia';
  else if (p.errore) motivo = `non ho potuto provarli sulla fusione con main (${p.errore})`;
  else if (p.saltata) motivo = `non ho potuto provarli sulla fusione con main (${p.motivo})`;
  else if (p.esito === 'conflitto') motivo = 'non ho potuto provarli sulla fusione con main, che va in conflitto';
  else if (p.esito === 'rosso_sulla_fusione') motivo = p.contenuto ? 'rossi sul ramo, che contiene già main, e su main da solo passano' : 'rossi anche sulla fusione con main, e su main da solo passano';
  else motivo = p.esito ? `la prova sulla fusione con main ha risposto «${p.esito}»` : 'la prova sulla fusione con main non ha dato un esito';
  const dettaglio = p.esito === 'rosso_sulla_fusione' ? [testoProva(p)] : [];
  const coda = checkOnly ? 'corro lo stesso gli spec delle aree toccate, l\'esito finale resta rosso.' : 'non pubblico. Sistema e rilancia.';
  return { ferma: !checkOnly, rosso: true, messaggio: [...dettaglio, `✗ Controlli di logica rossi: ${motivo}; ${coda}`].join('\n') };
}
