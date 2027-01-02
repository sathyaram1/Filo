// routine-channel veglia | aspetta: chi guida aspetta il suo worker, e il worker i suoi comandi, una fetta alla volta.

import { spawnSync } from '../lanci-nascosti.cjs';
import { looksLikeTicket } from '../routine-ticket.mjs';
import { segnaFermata, segnoDelBiglietto } from '../orchestratore-cieco.mjs';
import { cloneDelBiglietto, rilancia } from '../worker-nel-clone.mjs';
import { letturaMemoria } from '../memoria-contenitore.mjs';
import { ROOT, defaultSleep, heartbeat, lavoroVivoDelWorker } from '../canale-chiamate.mjs';
import { ENV_QUADRO_FERMO } from '../canale-chiusura.mjs';
import { fettaAttesa } from '../attesa-in-primo-piano.mjs';

// Le prove accorciano la fetta; nessuno la allunga.
const fettaDa = (v) => (v !== undefined && Number(v) >= 0 ? Math.min(Number(v), fettaAttesa()) : fettaAttesa());

export async function comandoVeglia({ args, data, canale }) {
  if (args.length !== 1 || !looksLikeTicket(args[0]) || Object.keys(data).length) {
    console.error('Uso: veglia <biglietto> — solo il biglietto del worker che vegli. Non ho fatto niente.');
    process.exit(1);
  }
  const nelClone = cloneDelBiglietto(ROOT, args[0]);
  if (nelClone) process.exit(rilancia(nelClone.strumenti, 'routine-channel.mjs', process.argv.slice(2)));
  const { veglia, segniDiVita, autopsiaDelWorker, misuraDelTetto } = await import('../veglia-worker.mjs');
  const { stopBeat } = await import('../routine-beat.mjs');
  const ticket = args[0];
  // Il rilascio è quello di sempre, dalla cartella che tiene il biglietto; della sua stampa passa solo l'esito.
  const rilascioForzato = (extra, mio, env = {}) => {
    const r = spawnSync(process.execPath, [canale, 'release', ticket, '--role', 'orchestrator', '--forza',
      ...extra, ...(mio ? [] : ['--senza-push'])], { encoding: 'utf8', env: { ...process.env, ...env } });
    const ok = r.status === 0 && /OK: biglietto rilasciato/.test(String(r.stdout || ''));
    if (!ok) stopBeat(ROOT, { ticket });
    const motivo = ok ? '' : (String(r.stdout || '').match(/rilascio non riuscito \(([^)]{1,80})\)/) || [])[1] || `uscita ${r.status}`;
    return { ok, motivo, ripresa: ok && /rilasciato per la ripresa/.test(String(r.stdout || '')) };
  };
  const esito = await veglia({
    fetta: fettaDa(process.env.FILO_VEGLIA_FETTA_MS),
    leggi: () => segniDiVita({ root: ROOT, ticket }),
    autopsia: (s) => autopsiaDelWorker(ROOT, s),
    // Il quadro del fermo va al rilascio per ambiente, non come opzione: finisce nelle note del rapporto (#2182).
    rilascia: (guasto, mio, quadro, ripresa) => rilascioForzato(ripresa ? ['--ripresa', ripresa, '--se-ripetuta', guasto] : ['--guasto', guasto],
      mio, { [ENV_QUADRO_FERMO]: String(quadro || '') }),
    // Il tetto di costo di un compito (#2303): i dollari dei transcript del worker dal biglietto, col listino del rapporto.
    costo: misuraDelTetto,
    // Il segno sul biglietto prima del rilascio (#2705): se il rilascio non riesce, il server chiude l'istanza lo stesso.
    rilasciaOltre: async (oltre, mio) => {
      await heartbeat(ticket, { spesa: oltre, attempts: 1 }).catch(() => {});
      return rilascioForzato(['--oltre-tetto', `${oltre.usd}:${oltre.tettoUsd}`], mio);
    },
    segnaFermata: (o = {}) => segnaFermata({ ticket, ...o }),
    giaUscita: () => segnoDelBiglietto(ticket),
  });
  console.log(esito.testo);
  process.exit(esito.uscita);
}

export async function comandoAspetta({ args, data }) {
  if (args.length !== 1 || !looksLikeTicket(args[0]) || Object.keys(data).length) {
    console.error('Uso: aspetta <biglietto> — il tuo biglietto, nient’altro. Non ho aspettato niente.');
    process.exit(1);
  }
  const nelClone = cloneDelBiglietto(ROOT, args[0]);
  if (nelClone) process.exit(rilancia(nelClone.strumenti, 'routine-channel.mjs', process.argv.slice(2)));
  const { aspettaCartella } = await import('../aspetta-cartella.mjs');
  const esito = await aspettaCartella({
    controlla: await lavoroVivoDelWorker(),
    sleep: defaultSleep,
    fetta: fettaDa(process.env.FILO_ASPETTA_FETTA_MS),
  });
  console.log(esito.testo);
  // Un finish:check interrotto non lascia processi: senza questa riga l'attesa direbbe solo «finito» (#2571).
  if (esito.uscita === 0) {
    const { corsaInterrotta, testoPerIlWorker } = await import('../corsa-controlli.mjs');
    const morta = corsaInterrotta(ROOT);
    if (morta) console.log(`\n${testoPerIlWorker(morta, letturaMemoria())}`);
  }
  process.exit(esito.uscita);
}
