// #2199.6 giro 3: la pagina delle approvazioni da browser passa la risposta del server da rispostaPerCard a
// outcomeMessage (come in decidi()): col sì a un lavoro locale del server l'owner deve leggere il comando da rilanciare.

import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const COMANDO = 'npm run server:fondi -- --ramo claude/lavoro-locale';

test('r1 pagina da browser: il sì a un lavoro locale del server dice il comando da rilanciare sul PC', () => {
  const ctx = {};
  ctx.globalThis = ctx;
  vm.runInNewContext(readFileSync(join(ROOT, 'site/approvazioni/filo/mergeApprovals.js'), 'utf8'), ctx);
  const UI = ctx.SN_MERGE_APPROVALS;
  const dalServer = { ok: true, result: 'server', esito: 'al_pc', detail: `Rilancia la fusione del server dal PC (${COMANDO}): porta su main questa punta col tuo sì.` };
  const msg = UI.outcomeMessage(UI.rispostaPerCard(dalServer), { id: 'x', branch: 'claude/lavoro-locale' });
  expect(msg.kind).toBe('ok');
  expect(msg.text).toContain(COMANDO);
});
