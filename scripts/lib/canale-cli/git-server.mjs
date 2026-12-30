// routine-channel git-server | ramo-server: git verso filo-security, e il ramo spinto lì nel registro del server.

import { resolve, join } from 'node:path';
import { existsSync } from 'node:fs';
import { testoDelLimite } from '../motivi-del-server.mjs';
import { cartellaCloneServer } from '../git-server.mjs';
import { inviaSpinte, rigaSpinte } from '../spinte.mjs';
import { commitDelRamo } from '../biglietto-locale.mjs';
import { ROOT } from '../canale-chiamate.mjs';
import { eseguiGitServer, ramoServer } from '../canale-server.mjs';

export async function comandoGitServer({ args, mano }) {
  const { readTicket } = await import('../routine-ticket.mjs');
  const [azione, cartella, ramo, ...troppi] = args;
  if (troppi.length) { console.error(`git-server prende azione, cartella e al più un ramo: «${troppi.join(' ')}» è di troppo. Il server non è stato chiamato.`); process.exit(1); }
  process.exit(await eseguiGitServer({ azione, cartella, ramo, biglietto: mano.ticket || readTicket(ROOT) }));
}

export async function comandoRamoServer({ args, data, mano }) {
  const ramo = String(args[0] || '').trim();
  const sha = String(args[1] || data.sha || '').trim();
  if (!ramo) { console.error('ramo-server vuole il ramo spinto su filo-security. Il server non è stato chiamato.'); process.exit(1); }
  const { readTicket } = await import('../routine-ticket.mjs');
  const biglietto = mano.ticket || readTicket(ROOT);
  if (!biglietto) { console.error('NESSUN BIGLIETTO: il server non è stato chiamato. Passalo con --ticket <codice>.'); process.exit(1); }
  // Le spinte rimaste in coda nel clone partono prima, e la registrazione porta i commit del ramo oltre main (#1362).
  const clone = String(data.cartella || '').trim() ? resolve(String(data.cartella)) : cartellaCloneServer();
  let commits = null;
  if (existsSync(join(clone, '.git'))) {
    const riga = rigaSpinte(await inviaSpinte({ root: clone }));
    if (riga) console.error(riga);
    commits = sha ? commitDelRamo(clone, sha) : null;
  }
  const r = await ramoServer(biglietto, ramo, sha, undefined, commits);
  if (r.outcome === 'ok') {
    console.log(`Ramo del server registrato: ${ramo} a ${r.sha.slice(0, 12)}${r.ramoFidato ? '' : ` (il registro dice: non fidato${r.motivo ? `, ${r.motivo}` : ''})`}.`);
    process.exit(0);
  }
  if (r.outcome === 'refused') { console.error(`RIFIUTATO dal server: ${r.reason}${r.detail ? `: ${r.detail}` : ''}`); process.exit(4); }
  console.error(testoDelLimite(r) || `guasto ${r.reason}`); process.exit(3);
}
