// Il ciclo del battito staccato che dispatch avvia: batte finché il biglietto vale e, fra un battito e l'altro, guarda
// chi esce (lib/uscita-sessione.mjs), mandando la riga d'uscita appena cambia e, a un suo segnale, prima di morire.
// Non decide niente del lavoro. Regole: tests/unit/cicloBattito.test.mjs.

import { constants } from 'node:os';
import { OGNI_MS, SEGNALI } from './uscita-sessione.mjs';

// Un battito di commiato che non arriva in fretta non arriva più: un contenitore che si spegne uccide dopo pochi secondi.
export const COMMIATO_MS = 8000;

/**
 * `batti(biglietto, { uscita, soloUscita?, entro? })` → { ok, expiresAt?, avvisi?, final?, reason? } è il battito del
 * canale; `osservatore` quello di lib/uscita-sessione.mjs; `finito(motivo)` segna il biglietto morto per il server.
 * Torna il codice d'uscita (0 a biglietto morto o canale perso, 128+n a un segnale), dopo `esci`.
 */
export async function cicloBattito({
  biglietto, batti, osservatore, finito = () => {}, attesa, ritentaMs, tettoGuastoMs,
  dormi = (ms) => new Promise((r) => setTimeout(r, ms)), adesso = Date.now, proc = process,
  log = (m) => console.error(m), esci = (c) => proc.exit(c), passoMs = OGNI_MS,
} = {}) {
  let chiuso = null;
  const chiudi = (codice) => { if (chiuso === null) { chiuso = codice; esci(codice); } return codice; };

  // Un segnale al battito è l'unica uscita che solo lui vede: la manda lui, prima di morire, se il lavoro era vivo.
  const alSegnale = async (segnale) => {
    if (chiuso !== null) return;
    const codice = 128 + (constants.signals[segnale] || 15);
    if (osservatore.finito()) { chiudi(codice); return; }
    const eventi = [...osservatore.eventi(), { chi: 'battito', ms: adesso(), segnale }];
    try {
      await batti(biglietto, { uscita: { eventi }, soloUscita: true, entro: adesso() + COMMIATO_MS });
    } catch (_) { /* è il commiato: senza rete non c'è altro da fare */ }
    chiudi(codice);
  };
  // Su Windows libuv rifiuta alcuni segnali (SIGQUIT): quello che non si ascolta non c'è, gli altri sì.
  const gestori = SEGNALI.map((s) => [s, () => { alSegnale(s); }]).filter(([s, g]) => {
    try { proc.on(s, g); return true; } catch (_) { return false; }
  });

  try {
    let prossimoMs = 0;
    let primoGuastoMs = null;
    while (chiuso === null) {
      const cambiato = osservatore.passo();
      const ora = adesso();
      if (cambiato || ora >= prossimoMs) {
        const r = await batti(biglietto, { uscita: { eventi: osservatore.eventi() } });
        if (chiuso !== null) break;
        if (r.ok) {
          for (const a of r.avvisi || []) log(`misura scartata dal server (${a.campo}: ${a.reason}): ${a.detail || ''}`);
          primoGuastoMs = null;
          prossimoMs = adesso() + attesa(r.expiresAt);
        } else if (r.final) {
          finito(r.reason);
          log(`battito finito: ${r.reason}`);
          return chiudi(0);
        } else {
          if (primoGuastoMs === null) primoGuastoMs = ora;
          // Si insiste finché il semaforo può ancora essere vivo: oltre, il biglietto è morto comunque.
          if (ora - primoGuastoMs >= tettoGuastoMs) {
            log(`battito finito: canale irraggiungibile da ${Math.round((ora - primoGuastoMs) / 60000)} minuti`);
            return chiudi(0);
          }
          log(`battito: intoppo (${r.detto || r.reason}), riprovo`);
          prossimoMs = ora + ritentaMs;
        }
      }
      await dormi(passoMs);
    }
    return chiuso;
  } finally {
    for (const [s, g] of gestori) proc.removeListener(s, g);
  }
}
