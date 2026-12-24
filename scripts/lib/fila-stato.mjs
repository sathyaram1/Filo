// La fila nello stato del manutentore (SPEC-FILA § 2.5-2.11, #3033, #3034): perché non parte ciascuno, quanto manca, fila
// corta, fermi, incagliati. Le regole stanno nel server (routine/fila.js); qui solo le righe. Prove: tests/unit/manutentoreFila.test.mjs.

import '../../src/shared/filaQuanto.js';

const { numero, quantoManca, testoVoce, circaGiorni } = globalThis.SN_FILA_QUANTO;
const una = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();
const GIORNO_MS = 24 * 60 * 60 * 1000;

/** Da quanto, in giorni interi o ore, da un istante in ms; '-' se non si sa. PURA. */
function eta(dalMs, nowMs) {
  if (!Number.isFinite(dalMs) || !Number.isFinite(nowMs) || nowMs < dalMs) return '-';
  const ore = Math.floor((nowMs - dalMs) / (60 * 60 * 1000));
  return ore >= 48 ? `${Math.floor((nowMs - dalMs) / GIORNO_MS)} giorni` : `${ore} ore`;
}

/** Le righe di `quanto [N]`. PURA. */
export function righeQuanto(q) {
  if (!q || typeof q !== 'object') return ['Quanto manca: il server non lo dice.'];
  if (q.ok === false) return [`Quanto manca: ${una(q.detail || q.reason || 'non si legge adesso').slice(0, 200)}.`];
  if (q.accesa === false) return ['Fila spenta: quanto manca non si stima.'];
  const conti = `Fila: ${q.inFila ?? '-'} lavori, a 1 da giudicare ${q.daGiudicare ?? '-'}, fusioni al giorno ${q.fusioniAlGiorno !== undefined ? numero(q.fusioniAlGiorno) : '-'} (media di tre giorni).`;
  return q.voce ? [`#${una(q.voce.numero)} ${testoVoce(q.voce) || 'senza posto'}.`, conti] : [conti];
}

// Il perché di chi è solo in coda dietro ai posti, come lo scrive il server (fila.motivoInParole). Se cambia parole, la
// voce resta nell'elenco: si allunga, non sparisce.
const SOLO_POSTI = 'posti finiti';
const TUTTA_LA_FILA = 'npm run manutentore -- stato --fila';

/**
 * La fila nella consegna all'accensione (#3506): in `lavori` restano le 3, chi parte, chi ha un perché suo e gli
 * incagliati; chi aspetta solo un posto diventa un numero, col comando che li mostra. Di chi è già partito e va avanti
 * restano i numeri, perché `stato --fila` non li elenca. PURA.
 */
export function filaPerLaConsegna(f) {
  if (!f || typeof f !== 'object' || !Array.isArray(f.lavori)) return f;
  const incagliati = new Set((Array.isArray(f.incagliati) ? f.incagliati : []).map((x) => una(x && x.numero)));
  const lavori = [];
  const partiti = [];
  let soloPosti = 0;
  for (const l of f.lavori) {
    const parla = !l || l.priorita === 3 || l.parte || l.prenota || incagliati.has(una(l.numero));
    if (!parla && !l.partito && una(l.perche) === SOLO_POSTI) soloPosti += 1;
    else if (!parla && l.partito && !l.perche) partiti.push(`#${una(l.numero)}`);
    else lavori.push(l);
  }
  return {
    ...f,
    lavori,
    ...(partiti.length ? { partitiSenzaProblemi: partiti.join(', ') } : {}),
    ...(soloPosti ? { fuoriDallElenco: { quanti: soloPosti, perche: SOLO_POSTI, tutti: TUTTA_LA_FILA } } : {}),
  };
}

/** Le righe della fila: niente se il server non la manda (spenta e non chiesta). PURA. */
export function righeFila(f, nowMs = Date.now()) {
  if (f === undefined) return [];
  if (!f || typeof f !== 'object') return ['Fila: il server non la dice.'];
  if (f.errore) return [`Fila: non si legge adesso (${una(f.errore).slice(0, 200)}).`];
  const lavori = Array.isArray(f.lavori) ? f.lavori : [];
  const posti = f.posti === null || f.posti === undefined ? '-' : f.posti;
  // La fila in giorni (il recap la porta, SPEC-FILA § 3.8): quanto manca all'ultimo lavoro, la stima del server.
  const ultimo = lavori.length ? lavori[lavori.length - 1] : null;
  const giorni = ultimo && Number.isFinite(ultimo.giorni) ? `, la fila in giorni: ${circaGiorni(ultimo.giorni)}` : '';
  const testa = `Fila ${f.accesa ? 'accesa' : 'spenta (anteprima)'}: ${f.inFila ?? '-'} lavori a 2 su un tetto di ${f.tetto ?? '-'}, `
    + `${f.emergenze ?? '-'} a 3, posti liberi ${posti}${f.fusioniAlGiorno !== undefined ? `, fusioni al giorno ${numero(f.fusioniAlGiorno)}` : ''}${giorni}.`;
  // I partiti con un perché sono quelli da controllare: il manutentore li sblocca.
  const ferme = lavori.filter((l) => l && !l.parte && (!l.partito || l.perche));
  const partono = lavori.filter((l) => l && l.parte).map((l) => `#${una(l.numero)}`);
  const corta = f.corta && typeof f.corta === 'object'
    ? [`Fila corta: ${f.corta.posti ?? '-'} posti liberi e nessun lavoro in fila può partire; a 1 da giudicare: ${f.corta.daGiudicare ?? '-'}.`] : [];
  const fermi = Array.isArray(f.fermi) && f.fermi.length
    ? [`Fermi della fila (a 1, rientrano da soli): ${f.fermi.map((x) => `#${una(x.numero)} (${una(x.su) || '?'}, da ${eta(x.dalMs, nowMs)})`).join('; ')}.`] : [];
  const incagliati = (Array.isArray(f.incagliati) ? f.incagliati : []).map((x) => `- incagliato #${una(x.numero)}: tiene i suoi file da ${x.ore ?? '-'} ore, `
    + `fermi dietro: ${(Array.isArray(x.dietro) ? x.dietro : []).map((n) => `#${una(n)}`).join(', ') || '-'} (solo segnalato: niente si ferma).`);
  return [
    testa,
    ...corta,
    ...(partono.length ? [`- partono: ${partono.join(', ')}`] : []),
    ...ferme.map((l) => {
      const dati = [l.priorita === 3 ? '3' : '2', ...(l.filaDal ? [`in fila dal ${una(l.filaDal).slice(0, 16)}`] : []), ...(quantoManca(l) ? [quantoManca(l)] : [])];
      return `- #${una(l.numero)} (${dati.join(', ')}): ${una(l.perche) || '?'}${l.prenota ? '; prenota i suoi file' : ''}`;
    }),
    ...incagliati,
    ...fermi,
  ];
}
