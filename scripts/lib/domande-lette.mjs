// Cosa lascia alla sessione la lettura di domande e principi (SPEC-DOMANDE.md §1.2, §5.1): quali si nominano, quali sono
// non fidate, e la riga che scripts/domanda.mjs dice prima di stamparle.

import { visibile } from '../routine-domanda.mjs';

/** Le domande lette, per le radici che il server legge su ognuna (#1918). PURA. */
export function lettiDi(ids) {
  return (Array.isArray(ids) ? ids : []).filter((id) => /^D-\d{1,9}$/.test(String(id))).map((id) => ({ tipo: 'domanda', id: String(id) }));
}

/** Gli id delle domande il cui testo non è fidato (fiducia assente compresa). PURA. */
export function nonFidate(domande) {
  return (Array.isArray(domande) ? domande : []).filter((d) => d && d.fiducia !== 'fidato').map((d) => String(d.id || '?'));
}

/** Il motivo per cui chi stampa queste domande si sporca, entro i 300 caratteri del server. PURA. */
export function motivoNonFidate(ids) {
  const primi = ids.slice(0, 10).map((x) => visibile(x).slice(0, 20));
  return `${ids.length === 1 ? 'testo di una domanda non fidata' : `testo di ${ids.length} domande non fidate`} (${primi.join(', ')}${ids.length > primi.length ? ', …' : ''})`;
}

/**
 * Le domande stampate si nominano tutte: quali radici restano alla sessione (anche da una fidata per timbri, perché un
 * timbro tolto la raggiunga) lo decide il server, con la sua regola sola (#1918). `lettura`: il segno che il server ha
 * già scritto prima di rispondere, se la risposta lo dice (biglietto-locale.rigaSporco). → la riga da stampare, o ''.
 */
export async function sporcaPerLeDomande(sporca, cosa, domande, lettura) {
  const ids = (Array.isArray(domande) ? domande : []).filter(Boolean).map((d) => String(d.id || '?'));
  if (!ids.length) return '';
  const nf = nonFidate(domande);
  return sporca(cosa, [nf.length ? motivoNonFidate(nf) : 'domande lette'], Object.assign({ letti: lettiDi(ids) }, lettura ? { lettura } : {}));
}
