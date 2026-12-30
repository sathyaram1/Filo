// routine-channel immagine: un'immagine del feedback rinviata dalla consegna.

import { scriviImmagine } from '../consegna-file.mjs';
import { ROOT, argomentiImmagine, immagine, motivoDetto } from '../canale-chiamate.mjs';

export async function comandoImmagine({ args, mano }) {
  const a = argomentiImmagine(args, mano.ticket);
  if (a.errore) { console.error(`${a.errore} Il server non è stato chiamato.`); process.exit(1); }
  let biglietto = a.ticket;
  if (!biglietto) {
    const { readTicket } = await import('../routine-ticket.mjs');
    biglietto = readTicket(ROOT);
  }
  if (!biglietto) {
    console.error('NESSUN BIGLIETTO: il server non è stato chiamato. Passalo con --ticket <codice>.');
    process.exit(1);
  }
  const r = await immagine(biglietto, a.id);
  if (r.outcome === 'refused') {
    console.error(r.reason === 'no_image'
      ? `Nessuna immagine «${a.id}» per il tuo lavoro: usa un id che c'è in «immagini».`
      : `RIFIUTATO dal server (${motivoDetto(r)}).`);
    process.exit(4);
  }
  if (r.outcome !== 'ok') { console.error(`guasto ${motivoDetto(r)}`); process.exit(3); }
  let voce;
  try { voce = scriviImmagine(r.voce, { root: ROOT }); } catch (e) {
    console.error(`immagine ricevuta ma non scritta su disco (${e.message})`); process.exit(3);
  }
  console.log(JSON.stringify(voce, null, 2));
  if (voce && voce.errore) console.error(`immagine ${a.id} non aperta: ${voce.errore}`);
}
