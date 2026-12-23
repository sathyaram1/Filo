// Gli strumenti di un agente che legge testo scritto da altri (scheda di un feedback, giro di lettura #3042): una lista
// sola, che argomentiClaude (orchestratore-locale.mjs) trasforma negli argomenti di `claude -p`. Prove: tests/unit/giroAgente.test.mjs.

// Solo lettura: un comando o una scrittura gli farebbero falsare le schede degli altri (#1680.1).
export const STRUMENTI_DI_SOLA_LETTURA = Object.freeze(['Read', 'Grep', 'Glob']);
// Negati anche per nome, se un'opzione di Claude Code cambiasse il senso di `--tools`.
export const VIETATI_A_CHI_LEGGE = Object.freeze(['Bash', 'PowerShell', 'Write', 'Edit', 'NotebookEdit', 'WebFetch', 'WebSearch', 'Agent', 'Task']);
