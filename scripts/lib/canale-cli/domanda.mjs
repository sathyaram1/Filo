// routine-channel domanda | risposta | chiusura: la fine della sessione, con la domanda o col solo rapporto.

import { ROOT } from '../canale-chiamate.mjs';
import {
  EXIT_CHIUSURA, argomentiChiusura, comandoRisposta, domandaChiusura, rispostaChiusura, soloRapportoChiusura, testoRifiutoChiusura,
} from '../canale-chiusura.mjs';
import { LISTINO } from '../listino-modelli.mjs';

/** Il rapporto della chiusura, con `nota` davanti alle altre: se non nasce, uno che dice perché. */
async function rapportoDaMandare(nota = '') {
  let rapporto;
  try {
    const { rapportoChiusura, riassuntoChiusura } = await import('../../session-report.mjs');
    rapporto = await rapportoChiusura({ cwd: ROOT });
    console.error(riassuntoChiusura(rapporto));
  } catch (e) {
    rapporto = { v: 3, listino: LISTINO, role: 'orchestrator', closing: true, notes: [`rapporto non generato: ${String((e && e.message) || e)}`] };
  }
  return nota ? { ...rapporto, notes: [nota, ...rapporto.notes] } : rapporto;
}

export async function comandoDomanda({ cmd, args, data, io }) {
  const a = argomentiChiusura(cmd, args, data);
  if (a.errore) { console.error(`${a.errore} — non ho mandato niente.`); process.exit(1); }
  if (cmd === 'domanda') {
    const r = await domandaChiusura(a.cred);
    if (r.esito === 'assente') { console.error(`nessuna domanda (${r.reason}): niente da rispondere, chiudi o rilascia come sempre.`); process.exit(EXIT_CHIUSURA.assente); }
    if (r.esito === 'rifiutato') { console.error(testoRifiutoChiusura(r)); process.exit(EXIT_CHIUSURA.rifiutato); }
    console.log(`${r.question.trim()}\n\nPer rispondere:\n${comandoRisposta(io, a.cred, r.id)}`);
    process.exit(0);
  }
  if (cmd === 'chiusura') {
    const rapporto = await rapportoDaMandare(`fermata al controllo iniziale: ${a.motivo}`);
    const r = await soloRapportoChiusura(a.cred, rapporto);
    if (r.avviso) console.error(r.avviso);
    if (r.esito === 'ok') { console.log('OK: rapporto di chiusura registrato. Chiudi la sessione.'); process.exit(0); }
    console.error(`rapporto non arrivato (${r.esito === 'assente' ? r.reason : testoRifiutoChiusura(r)}): chiudi comunque, senza insistere.`);
    process.exit(EXIT_CHIUSURA[r.esito]);
  }
  // Il testo arriva da stdin (heredoc): sulla riga di comando gli apostrofi
  // italiani romperebbero la shell. Da un terminale senza tubo si aspetterebbe per sempre.
  let testo = '';
  if (!process.stdin.isTTY) {
    const pezzi = [];
    for await (const p of process.stdin) pezzi.push(p);
    testo = Buffer.concat(pezzi).toString('utf8').trim();
  }
  if (!testo) {
    console.error('Nessuna risposta su stdin — non ho mandato niente. Il testo va fra due righe FINE:');
    console.error(`  … risposta ${a.cred.ticket ? '--biglietto <biglietto>' : '"<parola-d-ordine>" <id>'} <<'FINE'\n  niente\n  FINE`);
    process.exit(1);
  }
  // I turni dell'orchestratore dopo l'ultimo rapporto arrivato viaggiano con la sua risposta: nessun rilascio li porta.
  const rapporto = a.cred.passphrase ? await rapportoDaMandare() : null;
  const r = await rispostaChiusura(a.cred, testo, undefined, rapporto);
  if (r.avviso) console.error(r.avviso);
  if (r.esito === 'ok') { console.log('OK: risposta registrata.'); process.exit(0); }
  if (r.esito === 'assente') { console.error(`risposta non arrivata (${r.reason}): chiudi comunque, senza insistere.`); process.exit(EXIT_CHIUSURA.assente); }
  console.error(testoRifiutoChiusura(r)); process.exit(EXIT_CHIUSURA.rifiutato);
}
