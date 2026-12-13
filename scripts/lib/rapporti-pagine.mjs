// Le pagine di `manutentore rapporti --tutte` e dei conti (--cache, --rifiuti, --sessioni), col cursore fino all'ultima.
// Su un tetto di chiamate (biglietto, indirizzo, chiave) aspetta quanto dice il server e riprende dalla stessa pagina
// (#3103, #3103.1); mai un taglio muto.
// Prove: tests/unit/manutentoreRapporti.test.mjs.

// Le pagine che `--tutte` segue: 500 da 200 sono centomila biglietti, anni al ritmo di oggi.
export const RAPPORTI_PAGINE_MAX = 500;
// Pause di fila sulla stessa pagina: oltre, il tetto non dipende da questa lettura e il rifiuto torna com'è.
export const RAPPORTI_PAUSE_MAX = 3;
// Senza l'attesa dal server (server vecchio, tetto della chiave) si aspetta la finestra intera del tetto, un minuto.
export const PAUSA_SENZA_ATTESA_MS = 60 * 1000;
const PAUSA_MAX_MS = 2 * 60 * 1000;
const MARGINE_MS = 1000;

const dormi = (ms) => new Promise((r) => setTimeout(r, ms));

/** La pausa prima di ritentare un rifiuto per tetto: quella detta dal server più un margine. PURA. */
export function pausaDelTetto(r) {
  const ms = r && r.riprovaFraMs !== undefined && r.riprovaFraMs !== null ? Number(r.riprovaFraMs) : NaN;
  return Number.isFinite(ms) && ms >= 0 ? Math.min(ms, PAUSA_MAX_MS) + MARGINE_MS : PAUSA_SENZA_ATTESA_MS;
}

async function unaPagina(chiamata, dati, pagina, { aspetta, avvisa }) {
  for (let pause = 0; ; pause++) {
    const r = await chiamata(dati);
    if (r.ok !== false || r.reason !== 'rate_limited' || pause >= RAPPORTI_PAUSE_MAX) return r;
    const ms = pausaDelTetto(r);
    avvisa(`Pausa di ${Math.ceil(ms / 1000)} s alla pagina ${pagina}: ${r.detail || 'tetto di chiamate al minuto'}.`);
    await aspetta(ms);
  }
}

/** Le pagine di `rapporti --tutte`, col cursore, fino all'ultima: { ok, ...ultima, rapporti, pagine } | il rifiuto. */
export async function tutteLePagine(chiamata, dati, { aspetta = dormi, avvisa = (s) => console.error(s) } = {}) {
  const opz = { aspetta, avvisa };
  let r = await unaPagina(chiamata, dati, 1, opz);
  if (r.ok === false) return r;
  const rapporti = [...(r.rapporti || [])];
  let pagine = 1;
  while (r.cursore) {
    if (pagine >= RAPPORTI_PAGINE_MAX) return { ok: false, reason: 'troppe_pagine', detail: `oltre ${RAPPORTI_PAGINE_MAX} pagine: stringi la finestra (--da, --a)` };
    r = await unaPagina(chiamata, Object.assign({}, dati, { cursore: r.cursore }), pagine + 1, opz);
    if (r.ok === false) return r;
    rapporti.push(...(r.rapporti || []));
    pagine += 1;
  }
  return Object.assign({}, r, { rapporti, cursore: null, pagine });
}
