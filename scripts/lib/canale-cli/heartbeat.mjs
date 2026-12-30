// routine-channel heartbeat: un battito, o il ciclo che tiene vivo il semaforo.

import { segnaBigliettoFinito } from '../routine-ticket.mjs';
import { LEASE_TTL_MS, RETRY_EVERY_MS, ROOT, attesaBattito, heartbeat, motivoDetto } from '../canale-chiamate.mjs';

export async function comandoHeartbeat({ args, flags }) {
  // Il ciclo lo avvia dispatch, che passa il biglietto nell'ambiente: la riga
  // di comando di un processo la legge chiunque sulla macchina.
  let biglietto = args[0];
  if (!biglietto) {
    const { readTicket } = await import('../routine-ticket.mjs');
    biglietto = readTicket(ROOT);
  }
  if (!biglietto) {
    // Uscita 1, non 3: per il contratto 3 è «canale giù», e qui il server non è stato chiamato.
    console.error('NESSUN BIGLIETTO: non c’è nessun semaforo da tenere vivo, e il server non è stato chiamato. Passalo con --ticket <codice>.');
    process.exit(1);
  }
  if (!flags.includes('--loop')) {
    const r = await heartbeat(biglietto);
    if (!r.ok && r.final) segnaBigliettoFinito(ROOT, biglietto, r.reason);
    if (!r.ok) { console.error(`guasto ${motivoDetto(r)}`); process.exit(3); }
    console.log(`OK: semaforo vivo fino a ${r.expiresAt}`);
    for (const a of r.avvisi) console.error(`misura scartata dal server (${a.campo}: ${a.reason}): ${a.detail || ''}`);
  } else {
    // Sessioni lunghe: si batte finché il biglietto vale. Quando il server
    // dice che è morto (rilasciato o semaforo caduto) il ciclo finisce da solo
    // — nessun processo che resta appeso a battere il cuore di un morto.
    //
    // Su un intoppo passeggero si RIBATTE più fitto invece di arrendersi: il
    // battito è l'unica cosa che tiene in piedi un lavoro lungo, e mollarlo
    // per un buco di rete di due minuti butterebbe via un'ora di lavoro come
    // è già successo. Si insiste finché il semaforo può ancora essere vivo:
    // oltre quella soglia il biglietto è morto comunque e insistere è rumore.
    // Fra un battito e l'altro guarda chi esce (#3248): lib/ciclo-battito.mjs.
    const { cicloBattito } = await import('../ciclo-battito.mjs');
    const { creaLettore, creaOsservatore } = await import('../uscita-sessione.mjs');
    await cicloBattito({
      biglietto,
      batti: async (b, o) => { const r = await heartbeat(b, o); return { ...r, detto: motivoDetto(r) }; },
      osservatore: creaOsservatore({ lettore: creaLettore({ root: ROOT, ticket: biglietto }) }),
      finito: (motivo) => segnaBigliettoFinito(ROOT, biglietto, motivo),
      attesa: attesaBattito, ritentaMs: RETRY_EVERY_MS, tettoGuastoMs: LEASE_TTL_MS,
      // Le prove guardano un'uscita in meno di un secondo invece di cinque.
      ...(Number(process.env.FILO_USCITA_OGNI_MS) > 0 ? { passoMs: Number(process.env.FILO_USCITA_OGNI_MS) } : {}),
    });
  }
}
