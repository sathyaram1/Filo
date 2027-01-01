// Un file pubblico che serve a una prova per girare (ffmpeg, le liste vere). La rete delle prove è chiusa
// (scripts/lib/prove-senza-rete.cjs): lo prende un processo a parte che fa solo questa lettura, mai il codice in prova.
import { execFile } from 'node:child_process';

const LETTURA = `fetch(process.argv[1]).then(async (r) => {
  if (!r.ok) throw new Error('HTTP ' + r.status);
  process.stdout.write(Buffer.from(await r.arrayBuffer()));
}).catch((e) => { console.error(e.cause ? e.message + ': ' + e.cause.message : e.message); process.exitCode = 1; });`;

/** I byte di `url`, letti con un GET; un errore dice l'indirizzo e il motivo. */
export function scaricaPerLeProve(url, { tetto = 120_000 } = {}) {
  const opzioni = { env: { ...process.env, FILO_PROVE_SENZA_RETE: '0' }, encoding: 'buffer', maxBuffer: 1 << 28, timeout: tetto, windowsHide: true };
  return new Promise((ok, no) => {
    execFile(process.execPath, ['-e', LETTURA, url], opzioni, (err, dati, errori) => {
      if (err) no(new Error(`${url} non si scarica: ${err.killed ? `oltre ${tetto / 1000} s` : String(errori).trim() || err.code}`));
      else ok(dati);
    });
  });
}
