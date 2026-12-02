// L'unico segno «siamo in una sessione cloud»: chi deve distinguere il contenitore dalla macchina dell'owner chiede qui.
// Niente import: lo carica anche il lanciatore degli unit, che gira coi segreti. Sentinella: tests/unit/unitSulPc.test.mjs.

/** In cloud c'è la variabile della sessione remota o il token iniettato dal proxy: basta uno dei due (#2813). PURA. */
export function sessioneCloud(env = {}) {
  return String(env.CLAUDE_CODE_REMOTE || '') === 'true' || String(env.GH_TOKEN || '') === 'proxy-injected';
}
