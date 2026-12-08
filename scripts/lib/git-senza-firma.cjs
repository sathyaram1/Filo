// Le prove non firmano i commit dei loro depositi usa-e-getta: la firma della macchina passa da un servizio esterno che,
// giù, faceva rossi e appendeva la corsa (#2990, #2996). CommonJS perché la config di Playwright lo carica come tale nei
// lavoratori, dove gli spec lo reimportano: un .mjs lì perdeva i nomi. Sentinella: tests/unit/gitSenzaFirma.test.mjs.
'use strict';

const VOCI_SENZA_FIRMA = Object.freeze([['commit.gpgsign', 'false'], ['tag.gpgsign', 'false']]);

/**
 * L'ambiente con le voci in coda alle GIT_CONFIG_*: valgono sopra ogni file di configurazione, anche quello del
 * deposito, e le voci che c'erano restano. Un GIT_CONFIG_COUNT illeggibile si lascia com'è: git lo rifiuta comunque,
 * e riscriverlo nasconderebbe il guasto. PURA.
 */
function senzaFirma(base) {
  const env = { ...(base || {}) };
  const scritto = env.GIT_CONFIG_COUNT;
  const n = scritto === undefined || scritto === '' ? 0 : Number(scritto);
  if (!Number.isInteger(n) || n < 0) return env;
  // L'ultima voce di una chiave è quella che vale; le chiavi di git non distinguono maiuscole.
  const ultime = new Map();
  for (let i = 0; i < n; i++) ultime.set(String(env[`GIT_CONFIG_KEY_${i}`]).toLowerCase(), env[`GIT_CONFIG_VALUE_${i}`]);
  let conta = n;
  for (const [k, v] of VOCI_SENZA_FIRMA) {
    if (ultime.get(k) === v) continue;
    env[`GIT_CONFIG_KEY_${conta}`] = k;
    env[`GIT_CONFIG_VALUE_${conta}`] = v;
    conta++;
  }
  env.GIT_CONFIG_COUNT = String(conta);
  return env;
}

module.exports = { VOCI_SENZA_FIRMA, senzaFirma };
