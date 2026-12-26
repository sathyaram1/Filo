// Il manutentore dal terminale, verso il suo endpoint con la sua chiave (o il
// biglietto della sua sessione), mai col token admin. Qui la riga di comando e i nomi pubblici; il resto sta nei pezzi di
// scripts/lib/manutentore-*.mjs, un sottocomando nuovo in COMANDI (manutentore-comandi.mjs). Regole: tests/unit/manutentore.test.mjs.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { URL_SERVER } from './lib/git-server.mjs';
import { repoDelLavoro } from './lib/tools-pin.mjs';
import { CARTELLA_PREDEFINITA } from './schede.mjs';
import { opzione, opzioniDaNpm } from './lib/manutentore-argomenti.mjs';
import { credenziale, SENZA_CREDENZIALE } from './lib/manutentore-canale.mjs';
import { COMANDI, controlliLocali, leggiStdin, SOTTOCOMANDI, USO } from './lib/manutentore-comandi.mjs';

export * from './lib/manutentore-argomenti.mjs';
export * from './lib/manutentore-canale.mjs';
export * from './lib/manutentore-rapporti.mjs';
export * from './lib/manutentore-contesto.mjs';
export * from './lib/manutentore-comandi.mjs';
export { cloneDelServer, rigaCloneComEra, rigaClonePreparazioneFallita, rigaServerAssente } from './lib/clone-del-server.mjs';
export { RAPPORTI_PAGINE_MAX, tutteLePagine } from './lib/rapporti-pagine.mjs';
export { SCADENZA_CACHE_S, ATTESA_BLOCCANTE_MAX_S } from './session-report.mjs';
export { righeCorseFerme, pezzoAnnullo } from './lib/corse-ferme.mjs';
export { righePause, rigaPostiDellaVoce, righeStoriaDellaVoce, righeSessioniDelGiro, righeSegnale, righeAvvii, righeBiglietti } from './lib/stato-pause.mjs';
export { righeAttese, righeCompitiAttese } from './lib/stato-attese.mjs';

// Dalla copia fissata degli strumenti git e i marcatori del giro stanno nel progetto che la copia ricorda (#2340.2).
const ROOT = repoDelLavoro();

export async function main(argvIn, { root = ROOT, env = process.env, urlServer = URL_SERVER, chiamaOwner: ownerIniettato = null, stdin = leggiStdin } = {}) {
  const proprietario = async () => ownerIniettato || (await import('./domanda.mjs')).chiamaOwner;
  // Senza il doppio trattino npm si prende le opzioni e le lascia nell'ambiente: si riprendono e si dice (#2217).
  const daNpm = await opzioniDaNpm(argvIn && argvIn[0], env);
  if (daNpm.errore) { console.error(`RIFIUTATO: ${daNpm.errore}. Non ho scritto niente.`); return 1; }
  if (daNpm.nota) console.error(daNpm.nota);
  const argv = daNpm.args.length ? [...argvIn, ...daNpm.args] : argvIn;
  const [cmd, arg] = argv;
  if (!SOTTOCOMANDI.includes(cmd) || (COMANDI[cmd].vuoleArg && !arg)) {
    // Senza argomenti è l'elenco che il ruolo gli dice di chiedere, non un errore.
    (cmd ? console.error : console.log)(USO);
    return cmd ? 1 : 0;
  }
  const comando = COMANDI[cmd];
  const cartella = resolve(opzione(argv, '--cartella') || CARTELLA_PREDEFINITA);
  const g = opzione(argv, '--giorni');
  const giorni = g !== undefined && Number.isFinite(Number(g)) && Number(g) >= 0 ? Number(g) : 30;
  const ctx = { cmd, argv, arg, cartella, giorni, root, env, urlServer, stdin, proprietario };
  // Rami e incroci vengono da git e dalle schede locali: non serve il server.
  if (comando.locale) return comando.esegui(ctx);
  // Il controllo sui numeri prima della credenziale: un comando storto si dice anche senza chiave.
  const pre = controlliLocali(cmd, argv);
  if (pre) { console.error(`RIFIUTATO: ${pre}. Non ho scritto niente.`); return 1; }
  const { readTicket } = await import('./lib/routine-ticket.mjs');
  const { readRole } = await import('./lib/routine-role.mjs');
  // Biglietto e ruolo dallo stesso ambiente della chiave: chi passa `env` decide tutta la credenziale (#2918).
  const cred = credenziale({ argv, env, bigliettoDelGiro: readTicket(root, { env }), ruoloDelGiro: readRole(root, { env }) });
  ctx.cred = cred;
  if (comando.primaDellaChiave) {
    const codice = await comando.primaDellaChiave(ctx);
    if (codice !== undefined) return codice;
  }
  if (!cred) { console.error(`RIFIUTATO: ${SENZA_CREDENZIALE}. Non ho chiamato il server.`); return 1; }
  return comando.esegui(ctx);
}

const isMain = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
// L'uscita si chiude dopo che stdout e stderr hanno scritto tutto: in una pipe un exit subito tagliava ai primi 64 KB
// proprio le righe in coda (rami del server, avvisi). Sentinella: tests/unit/manutentore.test.mjs.
if (isMain) {
  const codice = await main(process.argv.slice(2));
  await Promise.all([process.stdout, process.stderr].map((s) => new Promise((fatto) => s.write('', fatto))));
  process.exit(codice);
}
