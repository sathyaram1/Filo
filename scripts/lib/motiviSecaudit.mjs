// I motivi di un fail del controllo di sicurezza, in forma chiusa (#3142): letti da `--motivi <file.json>` e mandati
// accanto alla nota. Tipi ed espressione delle voci li decide il server, che rifiuta tutto il verdetto se non tornano:
// qui solo la forma del file e la regola «fail con motivi, pass senza». Il ruolo: routines/roles/secaudit.md.
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const USO = 'un elenco JSON di { "tipo": "<tipo>", "voci": ["<nome dal codice>", …] }';

/** → { ok: true, motivi } | { ok: false, message } */
export function leggiMotivi(file) {
  const p = resolve(String(file || ''));
  if (!existsSync(p)) return { ok: false, message: `--motivi: il file ${file} non esiste (cercato in ${p}). Scrivilo (${USO}), poi rilancia: non ho consegnato niente.` };
  let motivi;
  try {
    motivi = JSON.parse(readFileSync(p, 'utf8'));
  } catch (e) {
    return { ok: false, message: `--motivi: ${file} non è un JSON valido (${e?.message || e}): non ho consegnato niente.` };
  }
  if (!Array.isArray(motivi)) return { ok: false, message: `--motivi: in ${file} ci va ${USO}: non ho consegnato niente.` };
  return { ok: true, motivi };
}

/** La frase che ferma la consegna, '' se si può consegnare. PURA. */
export function motiviFuoriPosto(verdict, motivi) {
  const n = Array.isArray(motivi) ? motivi.length : 0;
  if (verdict === 'pass' && n) return 'Un «pass» non ha motivi: togli --motivi, o se c\'è un motivo il verdetto è fail.';
  if (verdict === 'fail' && !n) {
    return `Un «fail» dichiara i suoi motivi in forma chiusa accanto alla nota: --motivi <file.json>, con ${USO}. I tipi e la forma delle voci li trovi nel tuo ruolo, alla sezione «Come riporti». Non ho consegnato niente.`;
  }
  return '';
}

export const TIPI_BOCCIATURA = Object.freeze(['difetto', 'decisione']);

/**
 * Il tipo di un fail (#2628), dovuto come i motivi: «difetto» torna da solo in correzione, «decisione» va all'owner.
 * Quali motivi lo portano comunque all'owner lo decide il server. '' se si può consegnare. PURA.
 */
export function tipoFuoriPosto(verdict, tipo) {
  const t = tipo === undefined || tipo === true ? '' : String(tipo).trim();
  if (verdict === 'pass') return t ? 'Un «pass» non ha il tipo della bocciatura: togli --tipo.' : '';
  if (!t) return 'Un «fail» dichiara il suo tipo: --tipo difetto (un difetto da correggere, la nota dice cosa e come) o --tipo decisione (serve una decisione dell\'owner: un potere nuovo, una regola di sicurezza cambiata, un sospetto di attacco). Nel dubbio decisione. Non ho consegnato niente.';
  if (!TIPI_BOCCIATURA.includes(t)) return `--tipo «${t.slice(0, 40)}» non c'è: ${TIPI_BOCCIATURA.join(' o ')}. Non ho consegnato niente.`;
  return '';
}
