// routine-channel operazione | segnala | rapporto | spesa | sporca: ciò che un biglietto chiede al server oltre alla consegna.

import { ROOT, motivoDetto } from '../canale-chiamate.mjs';
import { datiOperazione, operazione, sporca, stampaSpesa, testoRapportoRiuscito, testoSegnalaRiuscita } from '../canale-operazioni.mjs';

export async function comandoOperazione({ cmd, args, data, mano }) {
  // Il testo da stdin (heredoc): sulla riga gli apostrofi italiani romperebbero la shell. Da un terminale senza tubo
  // non si aspetta.
  const leggiStdin = async () => {
    if (process.stdin.isTTY) return '';
    const pezzi = [];
    for await (const p of process.stdin) pezzi.push(p);
    return Buffer.concat(pezzi).toString('utf8');
  };
  const nome = cmd === 'operazione' ? String(args[0] || '').trim() : cmd;
  const sullaRiga = (cmd === 'operazione' ? args.slice(1) : args).join(' ').trim();
  // Il segno si scrive da solo: con un «sì» accanto il testo spedito sarebbe «sì», con `=no` il segno si perderebbe zitto.
  if (data.sicurezza !== undefined && (cmd !== 'segnala' || data.sicurezza !== true || /^(s[iì]|no|true|false)$/i.test(sullaRiga))) {
    console.error('--sicurezza vale solo con segnala e si scrive da solo, senza un valore: se non è un problema di sicurezza si toglie. Il server non è stato chiamato.');
    process.exit(1);
  }
  const grezzo = sullaRiga || (await leggiStdin()).trim();
  let dati;
  if (cmd === 'operazione') {
    const d = datiOperazione(grezzo);
    if (d.errore) { console.error(`${nome}: ${d.errore}. Il server non è stato chiamato.`); process.exit(1); }
    dati = d.dati;
  } else {
    if (!grezzo) {
      console.error(`${cmd} vuole il testo, fra due righe FINE: … ${cmd} <<'FINE'\n  <testo>\n  FINE\nIl server non è stato chiamato.`);
      process.exit(1);
    }
    dati = { testo: grezzo, ...(data.parziale === true ? { parziale: true } : {}), ...(data.sicurezza === true ? { sicurezza: true } : {}) };
  }
  const { readTicket } = await import('../routine-ticket.mjs');
  const biglietto = mano.ticket || readTicket(ROOT);
  if (!biglietto) { console.error('NESSUN BIGLIETTO: il server non è stato chiamato. Passalo con --ticket <codice>.'); process.exit(1); }
  const r = await operazione(biglietto, nome, dati);
  // Chi lavora un compito col tetto vede a ogni operazione quanto ha speso (#2303.1); la misura non ferma mai l'esito.
  await stampaSpesa(biglietto);
  if (r.outcome === 'ok') {
    if (cmd === 'segnala') console.log(testoSegnalaRiuscita(r.body));
    else if (cmd === 'rapporto') console.log(testoRapportoRiuscito(r.body));
    else console.log(JSON.stringify(r.body, null, 2));
    process.exit(0);
  }
  if (r.outcome === 'refused') { console.error(`RIFIUTATO dal server: ${r.reason}${r.detail ? `: ${r.detail}` : ''}`); process.exit(4); }
  console.error(`guasto ${r.reason}`); process.exit(3);
}

export async function comandoSpesa({ args, mano }) {
  const { readTicket } = await import('../routine-ticket.mjs');
  const biglietto = mano.ticket || args[0] || readTicket(ROOT);
  if (!biglietto) { console.error('NESSUN BIGLIETTO: passalo con --ticket <codice>.'); process.exit(1); }
  if (!(await stampaSpesa(biglietto, { suOut: true }))) console.log('Questa corsa non ha un tetto di costo.');
  process.exit(0);
}

export async function comandoSporca({ args, mano }) {
  // Il biglietto è quello del giro (il marcatore lo scrive dispatch): sulla riga c'è solo il motivo.
  const motivo = args.join(' ').trim();
  if (!motivo) { console.error('sporca vuole il motivo: cosa hai letto che il server non vede. Il server non è stato chiamato.'); process.exit(1); }
  const { readTicket } = await import('../routine-ticket.mjs');
  const biglietto = mano.ticket || readTicket(ROOT);
  if (!biglietto) { console.error('NESSUN BIGLIETTO: il server non è stato chiamato. Passalo con --ticket <codice>.'); process.exit(1); }
  const r = await sporca(biglietto, motivo);
  if (r.outcome === 'ok') { console.log('Biglietto sporcato: da qui ciò che scrivi nasce non fidato.'); process.exit(0); }
  if (r.outcome === 'refused') { console.error(`RIFIUTATO dal server: ${motivoDetto(r)}`); process.exit(4); }
  console.error(`guasto ${motivoDetto(r)}`); process.exit(3);
}
