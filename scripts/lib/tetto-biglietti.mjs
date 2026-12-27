// Il tetto al minuto dei biglietti si aspetta invece di chiudere la sessione (#3883): molte sessioni accese insieme
// chiedono insieme, e quella respinta aveva già pagato l'avvio.

import { pausaDelTetto } from './rapporti-pagine.mjs';

/** Col comando sotto i 270 s di una chiamata in primo piano, richieste comprese. Il server libera il feedback prima (accensioni.js, RINUNCIA_MS). */
export const ATTESA_TETTO_MS = 200 * 1000;
// Le respinte insieme non ripartono insieme.
const SCARTO_MS = 5000;

/** La pausa prima di richiedere, o -1: un altro esito, un tetto che nessuna attesa rinnova, o un'attesa oltre `restaMs`. PURA. */
export function pausaDelBiglietto(body, restaMs, caso = Math.random()) {
  if (!body || body.reason !== 'rate_limited' || !Number.isFinite(body.riprovaFraMs)) return -1;
  const ms = pausaDelTetto(body) + Math.round(caso * SCARTO_MS);
  return ms <= restaMs ? ms : -1;
}

/** `chiedi()` finché il server non risponde altro che il tetto, o l'attesa finisce (oltre `entro`, un istante in ms, non si aspetta): l'ultima risposta. */
export async function oltreIlTetto(chiedi, { sleep = (ms) => new Promise((ok) => setTimeout(ok, ms)), avvisa = (s) => console.error(s), entro = Infinity } = {}) {
  let restaMs = ATTESA_TETTO_MS;
  for (;;) {
    const r = await chiedi();
    const pausa = pausaDelBiglietto(r.body, Math.min(restaMs, entro - Date.now()));
    if (pausa < 0) return r;
    avvisa(`TROPPE RICHIESTE DI BIGLIETTO INSIEME: richiedo fra ${Math.ceil(pausa / 1000)} s.`);
    await sleep(pausa);
    restaMs -= pausa;
  }
}
