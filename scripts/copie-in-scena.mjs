// Per l'hook di salvataggio (#1108, #3154). `<cartella>`: stampa, separati da NUL, i file in scena che sono copie di dati del
// server e li toglie dalla vista di git (l'indice lo tocca l'hook). `--segreti <cartella>`: l'avviso per la sessione, poi i file in
// scena con un segreto. `--spedizione <cartella> <nome> <email>`: toglie copie e segreti dai commit da spedire; esce 3 se il ramo
// non può partire. `--pre-push <cartella>`: il pre-push di git, esce 1 se il push li porterebbe. `--installa <cartella>`: lo mette.

import { readFileSync } from 'node:fs';

const modo = ['--segreti', '--spedizione', '--pre-push', '--installa'].includes(process.argv[2]) ? process.argv[2] : '';
const root = process.argv[modo ? 3 : 2] || process.cwd();

function fermaSpedizione(motivo) {
  if (modo === '--spedizione') {
    process.stdout.write(motivo);
    process.exitCode = 3;
  } else if (modo === '--pre-push') {
    process.stderr.write(`${motivo}\n`);
    process.exitCode = 1;
  }
}

// Caricati qui, e non in testa: un modulo rotto a metà modifica ferma la spedizione dicendo il perché, invece che muto.
let C = null;
let S = null;
try {
  C = await import('./lib/copie-di-dati.mjs');
  S = await import('./lib/segreti-nel-lavoro.mjs');
} catch (e) {
  const dove = /^file:.*?([^/\\]+:\d+)$/m.exec(String(e.stack || ''));
  fermaSpedizione(`NON spedisco il ramo: il controllo delle copie dei dati e dei segreti non parte (${e.message}${dove ? `, ${dove[1]}` : ''}). `
    + 'Rimesso a posto quel file, il ramo parte al salvataggio dopo.');
}

try {
  if (!C || !S) {
    // detto qui sopra
  } else if (modo === '--segreti') {
    const trovati = S.segretiInScena(root);
    if (trovati.length) {
      const avviso = `NON committo e NON spedisco ${S.elencoSegreti(trovati)}: il repo e' pubblico, e un segreto spedito resta nella storia anche se `
        + `tolto subito dopo. ${S.RIMEDIO_SEGRETO}: al salvataggio dopo parte. Il resto del lavoro e' salvato.`;
      process.stdout.write([avviso, ...new Set(trovati.map((s) => s.file)), ''].join('\0'));
    }
  } else if (modo === '--spedizione') {
    const esito = C.spedibileSenzaCopie(root, { nome: process.argv[4], email: process.argv[5] });
    if (esito.stato === 'fermo') fermaSpedizione(esito.avviso);
    else process.stdout.write(esito.avviso);
  } else if (modo === '--pre-push') {
    const motivo = C.motivoDelPush(root, readFileSync(0, 'utf8'));
    if (motivo) fermaSpedizione(motivo);
  } else if (modo === '--installa') {
    C.installaControlloSpedizione(root);
  } else {
    const copie = C.copieInScena(root);
    if (copie.length) {
      try { C.escludiInLocale(root, copie.map((c) => c.file)); } catch (_) { /* l'avviso parte lo stesso */ }
      process.stdout.write(copie.map((c) => c.file).join('\0') + '\0');
    }
  }
} catch (_) { /* senza elenco (git che non risponde) l'hook salva come prima: la sentinella resta la seconda rete */ }
