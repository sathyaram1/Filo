// routine-channel probe | ticket | work | compare: la sonda, il biglietto, il suo lavoro e il confronto fra le due scelte.

import { segnaLavoroPreso } from '../tools-pin.mjs';
import { sessioneDaChiudere } from '../strumenti-vecchi.mjs';
import { looksLikeTicket } from '../routine-ticket.mjs';
import { registraDecisione } from '../orchestratore-cieco.mjs';
import { ROOT, motivoDetto, probe, ticket, work } from '../canale-chiamate.mjs';
import { release } from '../canale-chiusura.mjs';
import { compare } from '../canale-operazioni.mjs';

export async function comandoProbe({ args }) {
  const r = await probe(args[0]);
  if (r.outcome === 'work') { console.log('c’è lavoro'); process.exit(0); }
  if (r.outcome === 'nothing') { console.error(`niente da fare (${r.reason})`); process.exit(2); }
  console.error(`guasto ${motivoDetto(r)}`); process.exit(3);
}

export async function comandoTicket({ args, data, io }) {
  let feedback = '';
  if (data.feedback !== undefined) {
    const { numeroFeedback } = await import('../su-main.mjs');
    feedback = numeroFeedback(data.feedback);
    if (!feedback) { console.error(`--feedback vuole un numero di feedback (1680, #1680 o 1680.2), non "${String(data.feedback).slice(0, 30)}": non ho chiesto niente.`); process.exit(1); }
  }
  // Una sessione accesa prima di una fusione che ha cambiato gli strumenti non prende lavoro nuovo (#1796).
  const vecchia = sessioneDaChiudere(ROOT);
  if (vecchia.chiudi) { console.error(vecchia.testo); process.exit(2); }
  if (vecchia.avviso) console.error(vecchia.avviso);
  const { limiteQui, sessioneAllaFine } = await import('../limite-sessione.mjs');
  const allaFine = sessioneAllaFine(limiteQui());
  if (allaFine) { console.error(allaFine); process.exit(2); }
  const r = await ticket(args[0], feedback ? { feedback } : undefined);
  // Un server che non conosce la richiesta per numero dà il primo della coda: quel biglietto si restituisce subito,
  // o la sessione accesa per un feedback lavorerebbe su un altro.
  if (r.outcome === 'work' && feedback && String(r.feedback || '').replace(/^#/, '') !== feedback) {
    const reso = await release(r.ticket, '');
    console.error(`guasto: chiesto il biglietto di #${feedback}, il server ne ha dato ${r.feedback ? `uno di #${r.feedback}` : 'uno senza dire di quale feedback'} (server che non conosce ancora la richiesta per numero?). ${reso.ok ? 'Biglietto restituito' : `Biglietto NON restituito (${motivoDetto(reso)}): scade da solo`}, non ho lavorato niente.`);
    process.exit(3);
  }
  if (r.outcome === 'work') {
    segnaLavoroPreso();
    // Senza la decisione registrata il gancio rifiuta il lancio: meglio fermarsi qui che con un worker rifiutato.
    const reg = registraDecisione(r);
    if (!reg.ok) {
      console.error(`guasto: decisione del server non registrata per il gancio in ${reg.file} (${reg.why}), il lancio del worker verrebbe rifiutato. Rilascia il biglietto: node "${io}" release ${r.ticket} --role orchestrator`);
      process.exit(3);
    }
    // `--json`: biglietto E ruolo, per chi deve scegliere il worker prima di
    // lanciarlo. Senza flag resta la sola stringa, come sempre.
    const decisi = { ...(r.model ? { model: r.model } : {}), ...(r.effort ? { effort: r.effort } : {}) };
    console.log(data.json === true ? JSON.stringify({ ticket: r.ticket, role: r.role || '', ...decisi }) : r.ticket);
    process.exit(0);
  }
  if (r.outcome === 'nothing') { console.error(`niente da fare (${r.reason})`); process.exit(2); }
  console.error(`guasto ${motivoDetto(r)}`); process.exit(3);
}

export async function comandoWork({ args }) {
  const r = await work(args[0]);
  if (!r.ok) { console.error(`guasto ${motivoDetto(r)}`); process.exit(3); }
  console.log(JSON.stringify(r.payload, null, 2));
}

export async function comandoCompare({ args }) {
  // Senza biglietto il ruolo scalava al suo posto e partiva verso il server come biglietto (#878).
  if (!looksLikeTicket(args[0])) {
    console.error('NESSUN BIGLIETTO: il server non è stato chiamato. Uso: compare <biglietto> <ruolo> <numero>, oppure aggiungi --ticket <codice> (il codice è nelle istruzioni con cui sei partito).');
    process.exit(1);
  }
  const r = await compare(args[0], { role: args[1] || '', num: args[2] || '' });
  if (!r.ok) { console.error('confronto non registrato'); process.exit(0); }
  console.log(r.same ? 'confronto: stessa scelta' : 'confronto: scelte diverse (registrato per l\'owner)');
}
