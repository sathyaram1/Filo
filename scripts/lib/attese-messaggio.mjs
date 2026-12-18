// Le attese delle chiamate di uno stesso messaggio, per il rapporto di fine sessione (#3262): Claude Code le esegue una
// dopo l'altra, quindi ognuna si misura dalla fine della precedente e il fermo del messaggio intero si conta a parte.
// Regole: tests/unit/sessionReport.test.mjs, casi «#3262».

/** Il nome di un fermo di messaggio fra le attese: dice quante chiamate, e quante erano aspetta. PURA. */
export function cosaDelBlocco({ chiamate, aspetta }) {
  if (aspetta === chiamate) return `aspetta ×${chiamate} nello stesso messaggio`;
  return `${chiamate} chiamate nello stesso messaggio${aspetta ? `, aspetta ×${aspetta}` : ''}`;
}

/** Il pezzo della riga degli strumenti nel riassunto: quanti messaggi fermi e il più lungo, o '' se nessuno. PURA. */
export function rigaBlocchi(blocchi) {
  const xs = Array.isArray(blocchi) ? blocchi : [];
  if (!xs.length) return '';
  const lungo = xs.reduce((a, b) => ((Number(b.s) || 0) > (Number(a.s) || 0) ? b : a));
  return `, messaggi fermi ${xs.length} (il più lungo ${Number(lungo.s) || 0}s, ${lungo.cosa})`;
}

/**
 * Il conto per messaggio, da riempire mentre si legge il transcript. `chiamata` alla tool_use, `misura` al suo
 * risultato (→ da quando contarla, in ms), `blocchi(minS)` a fine lettura: i messaggi fermi oltre `minS` secondi più
 * della loro chiamata più lunga, cioè quelli dove più attese si sono sommate.
 */
export function contoMessaggi() {
  const messaggi = new Map();
  return {
    chiamata(idMessaggio, ms, { aspetta = false } = {}) {
      if (!idMessaggio) return;
      const m = messaggi.get(idMessaggio) || { inizioMs: ms, chiamate: 0, aspetta: 0, fineMs: NaN, maxS: 0 };
      m.chiamate += 1;
      if (aspetta) m.aspetta += 1;
      if (Number.isFinite(ms) && !(m.inizioMs <= ms)) m.inizioMs = ms;
      messaggi.set(idMessaggio, m);
    },
    misura(idMessaggio, inizioMs, ms) {
      const m = messaggi.get(idMessaggio);
      if (!m || !Number.isFinite(ms)) return inizioMs;
      const da = Number.isFinite(m.fineMs) && m.fineMs > inizioMs ? Math.min(m.fineMs, ms) : inizioMs;
      if (!(m.fineMs >= ms)) m.fineMs = ms;
      m.maxS = Math.max(m.maxS, (ms - da) / 1000);
      return da;
    },
    blocchi(minS) {
      const out = [];
      for (const m of messaggi.values()) {
        if (m.chiamate < 2 || !Number.isFinite(m.fineMs) || !Number.isFinite(m.inizioMs)) continue;
        const s = (m.fineMs - m.inizioMs) / 1000;
        if (s > minS && s - m.maxS > minS) out.push({ cosa: cosaDelBlocco(m), chiamate: m.chiamate, aspetta: m.aspetta, s: Math.round(s) });
      }
      return out;
    },
  };
}
