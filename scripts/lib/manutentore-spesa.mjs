// `rapporti --spesa` del manutentore (#4490): dove va la spesa in agenti di un periodo, dalla voce più cara.
// Funzioni pure sui rapporti che il server manda. Prove: tests/unit/manutentoreRapporti.test.mjs.

import { famigliaPrezzo, PREZZI } from '../session-report.mjs';
import { unaRiga } from './manutentore-argomenti.mjs';

// I comandi che la vista stampa: gli altri si contano nella riga dopo, e --json li dà tutti.
export const SPESA_COMANDI_MAX = 15;

const numero = (v) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };

/**
 * Il comando com'è uguale da una sessione all'altra: solo il primo della riga, dei percorsi il nome del file, senza
 * biglietti e numeri. Sulla riga già ripulita del rapporto, che può essere tagliata in fondo. PURA.
 */
export function comandoComune(cosa) {
  const s = unaRiga(cosa)
    .replace(/^(?:export\s+\w+=\S+\s*(?:;|&&)\s*|[A-Z_][A-Z0-9_]*=\S*\s+)+/, '')
    .replace(/(["'])(?:[A-Za-z]:|~|\.{0,2})[\\/][^"']*?([^"'\\/]+)[\\/]?\1/g, '$2')
    .replace(/(^|[\s=])(?:[A-Za-z]:|~|\.{1,2})?[\\/](?:[^\s"';|&<>]*[\\/])?([^\s"';|&<>\\/]+)/g, '$1$2')
    .replace(/(^|[\s=])[^\s"';|&<>]*[\\/]([^\s"';|&<>\\/]+\.[a-z]\w*…?)(?=$|[\s;|&<>])/g, '$1$2');
  return /^(?:"[^"]*"|'[^']*'|[^"';|&<>])*/.exec(s)[0]
    .replace(/\s\d?$/, '')
    // L'ultima parola di una riga tagliata è a metà: cambia secondo la lunghezza di ciò che le sta davanti.
    .replace(/\s+(?!\S*\.\w+…$)(?!\[…\]$)\S*…$/, '')
    .replace(/(^|\s)(?=[\w-]*\d)(?=[\w-]*[A-Z])[\w-]{12,}(?=\s|$)/g, '$1[…]')
    .replace(/(?:\s*\[…\])+$|…$/, '')
    .replace(/(^|[\s=:,#])\d+(?:[.,:]\d+)*(?=p?(?:$|[\s,:]))/g, '$1N')
    .trim() || unaRiga(cosa) || '(senza testo)';
}

/**
 * Il conto di `rapporti --spesa`: { totale, perRuolo, perVerifiche, comandi }, ogni elenco dal più caro. La spesa di un
 * biglietto è quella di `--somma` (sessione al netto del contenitore, più i turni dell'orchestratore). Una ripetizione
 * di un comando costa il contesto medio della sessione, riletto dalla cache. PURA.
 */
export function contoSpesaAgenti(rapporti) {
  const totale = { usd: 0, biglietti: 0, conRapporto: 0, conComandi: 0 };
  const ruoli = new Map();
  const lavori = new Map();
  const comandi = new Map();
  const senzaFeedback = { usd: 0, biglietti: 0 };
  const voce = (mappa, k, vuota) => { if (!mappa.has(k)) mappa.set(k, vuota()); return mappa.get(k); };
  for (const b of Array.isArray(rapporti) ? rapporti : []) {
    if (!b || typeof b !== 'object') continue;
    const rep = b.report && typeof b.report === 'object' ? b.report : null;
    const netto = b.costoNetto && Number.isFinite(Number(b.costoNetto.usd)) ? numero(b.costoNetto.usd) : null;
    const sessione = netto === null ? numero(rep && rep.costUsd) : netto;
    const usd = sessione + numero(rep && rep.orchestrator && rep.orchestrator.costUsd);
    const ruolo = unaRiga(b.ruolo || b.role || (rep && rep.role)) || '?';
    totale.biglietti += 1;
    totale.usd += usd;
    totale.conRapporto += rep ? 1 : 0;
    const r = voce(ruoli, ruolo, () => ({ ruolo, usd: 0, biglietti: 0 }));
    r.usd += usd;
    r.biglietti += 1;
    const num = unaRiga(b.num);
    const l = num.startsWith('#') ? voce(lavori, num, () => ({ usd: 0, biglietti: 0, verifiche: 0 })) : senzaFeedback;
    l.usd += usd;
    l.biglietti += 1;
    // Un biglietto di verifica senza rapporto consegnato non ha verificato niente; di uno non fidato il server dà solo l'ora.
    if (num.startsWith('#') && ruolo === 'verifier' && (rep || b.reportAtMs)) l.verifiche += 1;
    const shell = rep && rep.contesto && Array.isArray(rep.contesto.bash) ? rep.contesto.bash : null;
    const turni = numero(rep && rep.turns);
    if (!shell || !turni) continue;
    totale.conComandi += 1;
    const prezzo = PREZZI[famigliaPrezzo((Array.isArray(rep.models) ? rep.models : [])[0]).key].cacheRead;
    const aVolta = numero(rep.tokens && rep.tokens.cacheRead) / turni * prezzo / 1e6;
    // Col cumulato del contenitore nel rapporto, ai comandi va la stessa parte che va alla spesa.
    const parte = netto !== null && numero(rep.costUsd) ? Math.min(1, netto / rep.costUsd) : 1;
    const qui = new Set();
    for (const c of shell) {
      const volte = numero(c && c.n) * parte;
      if (!volte) continue;
      const comando = comandoComune(c.cosa);
      const g = voce(comandi, comando, () => ({ comando, usd: 0, volte: 0, biglietti: 0 }));
      g.volte += volte;
      // Più chiamate nello stesso turno rileggono il contesto una volta sola.
      g.usd += Math.min(volte, turni * parte) * aVolta;
      if (!qui.has(comando)) { qui.add(comando); g.biglietti += 1; }
    }
  }
  const quota = (g) => Object.assign(g, { quota: totale.usd ? g.usd / totale.usd : 0 });
  const dalPiuCaro = (voci) => voci.map(quota).sort((x, y) => y.usd - x.usd);
  const gruppi = new Map();
  for (const l of lavori.values()) {
    const g = voce(gruppi, l.verifiche, () => ({ verifiche: l.verifiche, usd: 0, lavori: 0 }));
    g.usd += l.usd;
    g.lavori += 1;
  }
  return {
    totale,
    perRuolo: dalPiuCaro([...ruoli.values()]),
    perVerifiche: dalPiuCaro([...gruppi.values()]).map((g) => Object.assign(g, { aLavoro: g.usd / g.lavori })),
    senzaFeedback: quota(senzaFeedback),
    // Un comando lanciato una volta sola nel periodo non è una ripetizione.
    comandi: dalPiuCaro([...comandi.values()].filter((g) => g.volte > 1)).map((g) => Object.assign(g, { volte: Math.round(g.volte), aVolta: g.usd / g.volte })),
  };
}

/** `rapporti --spesa` da leggere: le tre divisioni, ognuna dalla voce più cara con la quota sul totale. PURA. */
export function righeSpesaAgenti(conto, finestra = null) {
  const t = conto.totale;
  const dollari = (n, cifre = 2) => `${n.toFixed(cifre)} $`;
  const spesa = (g) => `${dollari(g.usd)} (${(100 * g.quota).toFixed(1)} %)`;
  const quanti = (n, uno, molti) => `${n} ${n === 1 ? uno : molti}`;
  const biglietti = (n) => quanti(n, 'biglietto', 'biglietti');
  const resto = conto.comandi.slice(SPESA_COMANDI_MAX);
  const senza = t.biglietti - t.conRapporto;
  return [
    `Dove va la spesa${finestra ? ` dal ${finestra.da} al ${finestra.a}` : ''}: ${dollari(t.usd)} su ${biglietti(t.biglietti)}${senza ? ` (${senza} senza un rapporto leggibile)` : ''}`,
    'Per ruolo:',
    ...conto.perRuolo.map((g) => `  ${g.ruolo}: ${spesa(g)} · ${biglietti(g.biglietti)}`),
    'Per numero di verifiche dello stesso lavoro (quelle del periodo):',
    ...conto.perVerifiche.map((g) => `  ${quanti(g.verifiche, 'verifica', 'verifiche')}: ${spesa(g)} · ${quanti(g.lavori, 'lavoro', 'lavori')}, ${dollari(g.aLavoro)} l'uno`),
    ...(conto.senzaFeedback.biglietti ? [`  senza feedback (compiti, manutentore): ${spesa(conto.senzaFeedback)} · ${biglietti(conto.senzaFeedback.biglietti)}`] : []),
    `Comandi ripetuti (${t.conComandi} rapporti; stima del contesto riletto a ogni lancio, già dentro la spesa qui sopra):`,
    ...(conto.comandi.length ? [] : ['  nessuno nei rapporti']),
    ...conto.comandi.slice(0, SPESA_COMANDI_MAX).map((g) => `  ${g.comando}: ${spesa(g)} · ${quanti(g.volte, 'volta', 'volte')} a ${dollari(g.aVolta, 3)}, in ${biglietti(g.biglietti)}`),
    ...(resto.length ? [`  e altri ${resto.length} per ${dollari(resto.reduce((s, g) => s + g.usd, 0))}: --json per l'elenco intero`] : []),
    'Ogni rapporto elenca pochi comandi, non tutti: il costo vero di un comando può essere più alto.',
  ];
}
