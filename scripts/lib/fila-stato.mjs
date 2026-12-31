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

/** I posti rimasti vuoti perché un giro del pacemaker accende al più tante sessioni per routine (#4034). PURA. */
function righeTettoGiro(t, nowMs) {
  if (!t || typeof t !== 'object') return [];
  const n = (x) => (Number.isFinite(Number(x)) && x !== null && x !== '' ? String(Number(x)) : '-');
  const voci = Object.entries(t.voci && typeof t.voci === 'object' ? t.voci : {}).map(([k, v]) => `${una(k)} ${n(v)}`);
  const minuti = Number.isFinite(t.atMs) && nowMs >= t.atMs ? `${Math.floor((nowMs - t.atMs) / 60000)} min fa` : '-';
  return [`Posti rimasti vuoti per il tetto del giro (${minuti}): ${n(t.vuoti)}; un giro accende al più ${n(t.tetto)} sessioni per routine, il resto parte al prossimo`
    + `${voci.length ? `. Accensioni rimandate per voce: ${voci.join(', ')}` : ''}.`];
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
  // Un partito con un perché non lo lavora nessuno: il giro lo salta, o aspetta un controllo.
  const ferme = lavori.filter((l) => l && !l.parte && (!l.partito || l.perche));
  const saltato = (l) => (Number.isFinite(l.daMs) && l.daMs > 0 ? `; il giro lo salta da ${eta(l.daMs, nowMs)}` : '');
  const fuoriFila = (Array.isArray(f.fuoriFila) ? f.fuoriFila : []).filter(Boolean)
    .map((l) => `- #${una(l.numero)} (iniziato, fuori dalla fila): ${una(l.perche) || '?'}${saltato(l)}`);
  const partono = lavori.filter((l) => l && l.parte).map((l) => `#${una(l.numero)}`);
  const corta = f.corta && typeof f.corta === 'object'
    ? [`Fila corta: ${f.corta.posti ?? '-'} posti liberi e nessun lavoro in fila può partire; a 1 da giudicare: ${f.corta.daGiudicare ?? '-'}.`] : [];
  const fermi = Array.isArray(f.fermi) && f.fermi.length
    ? [`Fermi della fila (a 1, rientrano da soli): ${f.fermi.map((x) => `#${una(x.numero)} (${una(x.su) || '?'}, da ${eta(x.dalMs, nowMs)})`).join('; ')}.`] : [];
  const incagliati = (Array.isArray(f.incagliati) ? f.incagliati : []).map((x) => `- incagliato #${una(x.numero)}: ${una(x.perche) ? `${una(x.perche)}, ` : ''}tiene i suoi file da ${x.ore ?? '-'} ore, `
    + `fermi dietro: ${(Array.isArray(x.dietro) ? x.dietro : []).map((n) => `#${una(n)}`).join(', ') || '-'} (solo segnalato: niente si ferma).`);
  return [
    testa,
    ...righeTettoGiro(f.tettoGiro, nowMs),
    ...corta,
    ...(partono.length ? [`- partono: ${partono.join(', ')}`] : []),
    ...ferme.map((l) => {
      const dati = [l.priorita === 3 ? '3' : '2', ...(l.filaDal ? [`in fila dal ${una(l.filaDal).slice(0, 16)}`] : []), ...(quantoManca(l) ? [quantoManca(l)] : [])];
      return `- #${una(l.numero)} (${dati.join(', ')}): ${una(l.perche) || '?'}${saltato(l)}${l.prenota ? '; prenota i suoi file' : ''}`;
    }),
    ...fuoriFila,
    ...incagliati,
    ...fermi,
  ];
}
