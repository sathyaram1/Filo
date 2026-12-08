// Le prove non firmano i commit dei loro depositi usa-e-getta: la firma della macchina passa da un servizio esterno che,
// giù, faceva rossi e appendeva la corsa (#2990, #2996). Usato da lanciatore degli unit, config di Playwright e prova dei
// test nuovi. Sentinella: tests/unit/gitSenzaFirma.test.mjs.

export const VOCI_SENZA_FIRMA = Object.freeze([['commit.gpgsign', 'false'], ['tag.gpgsign', 'false']]);

/**
 * L'ambiente con le voci in coda alle GIT_CONFIG_*: valgono sopra ogni file di configurazione, anche quello del
 * deposito, e le voci che c'erano restano. Un GIT_CONFIG_COUNT illeggibile si lascia com'è: git lo rifiuterebbe
 * comunque, e riscriverlo nasconderebbe il guasto. PURA.
 */
export function senzaFirma(base) {
  const env = { ...(base || {}) };
  const scritto = env.GIT_CONFIG_COUNT;
  const n = scritto === undefined || scritto === '' ? 0 : Number(scritto);
  if (!Number.isInteger(n) || n < 0) return env;
  const presenti = new Map();
  for (let i = 0; i < n; i++) presenti.set(env[`GIT_CONFIG_KEY_${i}`], env[`GIT_CONFIG_VALUE_${i}`]);
  let conta = n;
  for (const [k, v] of VOCI_SENZA_FIRMA) {
    // Già l'ultima parola su quella chiave: rifarla allungherebbe l'ambiente a ogni passaggio.
    if (presenti.get(k) === v && [...presenti.keys()].pop() !== undefined && ultimaPer(env, n, k) === v) continue;
    env[`GIT_CONFIG_KEY_${conta}`] = k;
    env[`GIT_CONFIG_VALUE_${conta}`] = v;
    conta++;
  }
  env.GIT_CONFIG_COUNT = String(conta);
  return env;
}

function ultimaPer(env, n, chiave) {
  for (let i = n - 1; i >= 0; i--) if (env[`GIT_CONFIG_KEY_${i}`] === chiave) return env[`GIT_CONFIG_VALUE_${i}`];
  return undefined;
}
