// ffmpeg-ultima-versione.mjs — l'ffmpeg che Filo fa scaricare è più vecchio dell'ultimo uscito? Apre un feedback.
// Lo lancia motore-ultima-patch.mjs a ogni pubblicazione, con le sue regole: avvisa e non ferma. Solo moduli di Node.
// Prove: tests/unit/ffmpegUltimaVersione.test.mjs.

import { execFile } from './lib/lanci-nascosti.cjs';
import { createRequire } from 'node:module';
import { spedisciAllarme } from './build-alarm.mjs';

// Le etichette del progetto ffmpeg, non quelle di chi ne prepara gli eseguibili: una fonte ferma direbbe «in pari».
const PROGETTO = 'https://github.com/FFmpeg/FFmpeg.git';

/** [major, minor, patch] da «n8.1.2» o «b6.1.1»; null per le etichette di sviluppo e per il resto. PURA. */
export function parti(versione) {
  const m = /^[a-z]?(\d+)\.(\d+)(?:\.(\d+))?$/i.exec(String(versione || '').trim());
  return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
}

const confronta = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

/** L'ultima versione stabile fra le etichette di `git ls-remote --tags`, o null. PURA. */
export function ultimaUscita(elenco) {
  const versioni = [...String(elenco || '').matchAll(/refs\/tags\/(n\d[\w.-]*?)(?:\^\{\})?\s*$/gm)].map((m) => parti(m[1])).filter(Boolean);
  return versioni.length ? versioni.sort(confronta).at(-1) : null;
}

function leggiEtichette({ timeout = 120_000 } = {}) {
  return new Promise((fatto, fallito) => {
    execFile('git', ['ls-remote', '--tags', PROGETTO], { timeout, maxBuffer: 8 * 1024 * 1024 },
      (errore, stdout) => (errore ? fallito(errore) : fatto(String(stdout))));
  });
}

/** Esce 0 in pari e su ogni dubbio; 1 solo se è indietro e l'allarme non è arrivato. */
export async function controllaFfmpeg({ versione, leggi = leggiEtichette, avvisa = spedisciAllarme, log = console.log } = {}) {
  const fissata = versione ?? createRequire(import.meta.url)('../src/main/services/ytdlp.js').FFMPEG_VERSIONE;
  let ultima = null;
  let perche = 'nessuna versione fra le etichette';
  try { ultima = ultimaUscita(await leggi()); } catch (e) { perche = String(e?.message || e).split('\n')[0].slice(0, 300); }
  const nostra = parti(fissata);
  if (!nostra || !ultima) {
    log(`::warning::[ffmpeg] non so se la ${fissata} è l'ultima (${perche}): nessun allarme in questa corsa.`);
    return 0;
  }
  const [qui, la] = [nostra.join('.'), ultima.join('.')];
  if (confronta(nostra, ultima) >= 0) {
    log(`[ffmpeg] la ${qui} è l'ultima uscita: in pari.`);
    return 0;
  }
  log(`::warning::[ffmpeg] la ${qui} è indietro: l'ultima uscita è la ${la}.`);
  const testo = [
    `Filo fa scaricare ffmpeg ${qui}, e l'ultima versione uscita è la ${la}. ffmpeg legge i video dei siti fuori dal recinto `
      + 'del browser: le correzioni dei suoi difetti arrivano solo cambiando versione.',
    '',
    'Da fare:',
    '1. Guardare se la fonte da cui Filo lo scarica (`RILASCIO_FFMPEG` in `src/main/services/ytdlp.js`) ha una versione più nuova. '
      + 'Se è ferma, cambiarla: una fonte nuova la approva l\'owner.',
    '2. Aggiornare insieme versione, nomi dei file e hash per ogni sistema, e lanciare `tests/unit/videoCodec.test.mjs` con quella build in `FILO_FFMPEG`.',
    '',
    'Finché questo feedback è aperto, le versioni che escono dopo non ne aprono un secondo.',
  ].join('\n');
  return (await avvisa(`ffmpeg ${la} è uscito e Filo usa ancora la ${qui}`, testo, [`strumenti:ffmpeg-${qui}`])) ? 0 : 1;
}
