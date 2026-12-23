// La domanda che ogni rilievo col «?» porta con sé (#1790): lettura del file di `--domanda` e aggancio ai rilievi.
// Regola unica per la critica delle routine (dispatch) e per quella locale (verify-local). Sta fuori dai dispatch-*, che
// girano solo nelle routine: un pezzo loro importato dal PC dell'owner uscirebbe dall'elenco del server (#2430).

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

// Solo all'uso: dispatch parte anche da una copia senza le regole del giro, e lì passa le sue di scorta.
const regoleDelGiro = () => {
  createRequire(import.meta.url)('../../src/shared/verifierRound.js');
  return globalThis.SN_VERIFIER_ROUND;
};

/**
 * Le domande di `--domanda <file.json>`: una, o un elenco (chi verifica ne scrive una per rilievo col `?`), ognuna
 * controllata come la controlla il server. → { ok, domande } | { ok:false, errore }
 */
export async function leggiDomandeDaFile(file, { elenco = false } = {}) {
  let testo = '';
  try { testo = readFileSync(resolve(file), 'utf8'); } catch (e) {
    return { ok: false, errore: `Non leggo ${file} (${e.code || e.message}): non ho consegnato niente.` };
  }
  let grezzo;
  try { grezzo = JSON.parse(testo); } catch (e) {
    return { ok: false, errore: `JSON malformato in ${file}: ${String(e?.message || e).slice(0, 200)}. Non ho consegnato niente.` };
  }
  if (Array.isArray(grezzo) && !elenco) return { ok: false, errore: `${file} ha un elenco di domande: qui ne va una sola. Non ho consegnato niente.` };
  const lista = Array.isArray(grezzo) ? grezzo : [grezzo];
  if (!lista.length) return { ok: false, errore: `${file} ha un elenco vuoto: ogni rilievo col «?» porta la sua domanda. Non ho consegnato niente.` };
  const { leggiDomandaJson } = await import('../domanda.mjs');
  const domande = [];
  for (let i = 0; i < lista.length; i++) {
    const letta = leggiDomandaJson(JSON.stringify(lista[i]), { conOrigine: false });
    if (letta.errore) return { ok: false, errore: `${lista.length > 1 ? `domanda ${i + 1} di ${file}: ` : ''}${letta.errore}` };
    domande.push(letta.domanda);
  }
  return { ok: true, domande };
}

/**
 * Ogni rilievo col `?` prende la sua domanda, nell'ordine della critica (#1790): il server la adotta com'è. Un rilievo
 * senza domanda, o una domanda senza rilievo, ferma prima del server col numero del rilievo. PURA.
 * → { ok, findings } | { ok:false, errore }
 */
export function rilieviConDomanda(findings, domande, ROUND = regoleDelGiro()) {
  const lista = Array.isArray(findings) ? findings.map((f) => ({ ...f })) : [];
  const conSegno = lista.map((f, i) => ({ f, n: i + 1 })).filter((x) => x.f.decision);
  const d = Array.isArray(domande) ? domande : [];
  const riga = (x) => `${typeof ROUND.findingTag === 'function' ? ROUND.findingTag(x.f) : `[${x.f.sede === 'e' ? 'e' : `${x.f.level}i`}?]`} ${ROUND.primaFrase(x.f.text, 80)}`;
  if (conSegno.length > d.length) {
    const senza = conSegno.slice(d.length);
    return { ok: false, errore: `${senza.length === 1 ? `il rilievo ${senza[0].n}` : `i rilievi ${senza.map((x) => x.n).join(', ')}`} col «?» `
      + `${senza.length === 1 ? 'non ha' : 'non hanno'} la sua domanda (${senza.map(riga).join('; ')}). Ogni rilievo che chiede una decisione porta la domanda in JSON `
      + 'con almeno due opzioni: con un rilievo «?» il file ha la domanda, con più rilievi un elenco, uno per rilievo nell\'ordine della critica. Non ho registrato niente.' };
  }
  if (d.length > conSegno.length) {
    return { ok: false, errore: `${d.length} ${d.length === 1 ? 'domanda' : 'domande'} per ${conSegno.length} ${conSegno.length === 1 ? 'rilievo' : 'rilievi'} col «?»: `
      + 'una domanda accompagna un rilievo che chiede una decisione. Segna col «?» il rilievo che la domanda decide, o togli la domanda. Non ho registrato niente.' };
  }
  // Se il lavoro si ferma lo decidono livello e segno (decisioneFerma), mai «blocca»: sul server cambierebbe la sorte
  // del rilievo, e la pulizia prima del verdetto, che legge solo il segno, toglierebbe le prove sbagliate (#1202.2).
  const conBlocca = conSegno.filter((x, k) => d[k] && Object.prototype.hasOwnProperty.call(d[k], 'blocca'));
  if (conBlocca.length) {
    const chi = `la domanda ${conBlocca.length === 1 ? `del rilievo ${conBlocca[0].n}` : `dei rilievi ${conBlocca.map((x) => x.n).join(', ')}`}`;
    return { ok: false, errore: `${ROUND.bloccaSuUnRilievo(chi)} Non ho registrato niente.` };
  }
  conSegno.forEach((x, k) => { lista[x.n - 1].domanda = d[k]; });
  return { ok: true, findings: lista };
}
