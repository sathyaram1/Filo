// #963.1, giro 1: dentro Filo, un modello che la chiave dei crediti non ammette ancora. OpenRouter risponde 403 a un
// rifiuto di elenco (docs, Guardrails § When a Request Is Blocked): la frase non deve dare la colpa al testo né alla chiave.

import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/constants.js');
require('../../../src/shared/wallet.js');
require('../../../src/shared/chatErrors.js');

const RIFIUTI = [
  'This model is not allowed by your guardrail',
  'Model z-ai/glm-5 is not in the allowlist for this API key',
];

for (const [i, testo] of RIFIUTI.entries()) {
  test(`r1 un modello che la chiave dei crediti non ammette: la frase dice di cambiare modello (${i + 1})`, () => {
    const e = Object.assign(new Error(`OpenRouter 403: {"error":{"message":"${testo}","code":403}}`), { status: 403, provider: 'openrouter', keySource: 'personal' });
    const frase = globalThis.SN_CHAT_ERRORS.friendly(e);
    expect(frase).toMatch(/altro modello/);
    expect(frase).not.toMatch(/moderazione|cambia il testo|chiave API/);
  });
}
