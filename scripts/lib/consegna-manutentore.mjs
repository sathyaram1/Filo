// Il contesto del manutentore come lo riceve a ogni accensione: fila e attese riassunte, senza perdere un lavoro (#3506).
// La forma intera sta in fila-stato.mjs e stato-attese.mjs. Niente import da src/shared: dispatch parte anche da una
// copia degli strumenti che non lo porta. Prove: tests/unit/dispatchManutentore.test.mjs.

const unaRiga = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

// Il perché di chi è solo in coda dietro ai posti, come lo scrive il server (fila.motivoInParole). Se cambia parole, la
// voce resta nell'elenco: si allunga, non sparisce.
const SOLO_POSTI = 'posti finiti';
const TUTTA_LA_FILA = 'npm run manutentore -- stato --fila';

/**
 * In `lavori` restano le 3, chi parte, chi ha un perché suo e gli incagliati; chi aspetta solo un posto, anche già iniziato,
 * diventa un numero, col comando che li mostra. Di chi è già partito e va avanti restano i numeri, perché `stato --fila` non li
 * elenca. PURA.
 */
export function filaPerLaConsegna(f) {
  if (!f || typeof f !== 'object' || !Array.isArray(f.lavori)) return f;
  const incagliati = new Set((Array.isArray(f.incagliati) ? f.incagliati : []).map((x) => unaRiga(x && x.numero)));
  const lavori = [];
  const partiti = [];
  let soloPosti = 0;
  for (const l of f.lavori) {
    const parla = !l || l.priorita === 3 || l.parte || l.prenota || incagliati.has(unaRiga(l.numero));
    if (!parla && unaRiga(l.perche) === SOLO_POSTI) soloPosti += 1;
    else if (!parla && l.partito && !l.perche) partiti.push(unaRiga(l.numero));
    else lavori.push(l);
  }
  return {
    ...f,
    lavori,
    ...(partiti.length ? { partiti } : {}),
    ...(soloPosti ? { fuoriDallElenco: { quanti: soloPosti, perche: SOLO_POSTI, tutti: TUTTA_LA_FILA } } : {}),
  };
}

/**
 * Una voce per motivo, coi suoi numeri nell'ordine d'arrivo. Un elenco, non un testo: un testo lungo la consegna lo
 * sposterebbe in un file suo, cioè una lettura in più. PURA.
 */
export function attesePerLaConsegna(a) {
  if (!a || typeof a !== 'object' || !Array.isArray(a.voci)) return a;
  const perMotivo = new Map();
  for (const v of a.voci) {
    const motivo = unaRiga(v && v.motivo);
    perMotivo.set(motivo, [...(perMotivo.get(motivo) || []), unaRiga(v && v.numero)]);
  }
  return { ...a, voci: [...perMotivo].map(([motivo, numeri]) => ({ motivo, numeri })) };
}
