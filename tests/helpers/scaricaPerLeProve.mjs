// Un file pubblico che serve a una prova per girare (ffmpeg, le liste vere). La rete delle prove è chiusa
// (scripts/lib/prove-senza-rete.cjs): lo prende un processo a parte che fa solo questa lettura, mai il codice in prova.
import { figlioDiProva } from './figliDiProva.mjs';

const LETTURA = `fetch(process.argv[1]).then(async (r) => {
  if (!r.ok) throw new Error('HTTP ' + r.status);
  process.stdout.write(Buffer.from(await r.arrayBuffer()));
}).catch((e) => { console.error(e.cause ? e.message + ': ' + e.cause.message : e.message); process.exitCode = 1; });`;

/** I byte di `url`, letti con un GET; un errore dice l'indirizzo e il motivo. */
export function scaricaPerLeProve(url, { tetto = 120_000 } = {}) {
  return new Promise((ok, no) => {
    const c = figlioDiProva(['-e', LETTURA, url], { perIlFile: true, timeout: tetto, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, FILO_PROVE_SENZA_RETE: '0' } });
    const dati = [];
    const errori = [];
    c.stdout.on('data', (d) => dati.push(d));
    c.stderr.on('data', (d) => errori.push(d));
    c.on('error', no);
    c.on('close', (codice, segnale) => {
      if (codice === 0) ok(Buffer.concat(dati));
      else no(new Error(`${url} non si scarica: ${segnale ? `oltre ${tetto / 1000} s` : Buffer.concat(errori).toString('utf8').trim() || `uscita ${codice}`}`));
    });
  });
}
