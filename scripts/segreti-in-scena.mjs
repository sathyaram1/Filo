// Per l'hook di salvataggio: `<cartella>` stampa, separati da NUL, l'avviso per la sessione e poi i file in scena che
// porterebbero un segreto nel repo pubblico; niente se non ce ne sono. L'indice lo tocca l'hook. Regole:
// lib/segreti-nel-lavoro.mjs (#3154).

import { RIMEDIO_SEGRETO, elencoSegreti, segretiInScena } from './lib/segreti-nel-lavoro.mjs';

const trovati = segretiInScena(process.argv[2] || process.cwd());
if (trovati.length) {
  const avviso = `NON committo e NON spedisco ${elencoSegreti(trovati)}: il repo e' pubblico, e un segreto spedito resta nella storia anche se `
    + `tolto subito dopo. ${RIMEDIO_SEGRETO}: al salvataggio dopo parte. Il resto del lavoro e' salvato.`;
  process.stdout.write([avviso, ...new Set(trovati.map((s) => s.file)), ''].join('\0'));
}
