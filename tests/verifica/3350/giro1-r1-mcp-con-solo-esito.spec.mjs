// Prova del giro 1 su #3350 (#2026): gli strumenti della sessione cloud che agiscono e rispondono con un solo esito
// (un id, una conferma) non sporcano il biglietto, come add_repo. Non apre Filo: la cosa vive nel gancio delle letture.

import { test, expect } from '@playwright/test';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const importa = (p) => import(pathToFileURL(resolve(ROOT, p)).href);

// Risposta: un id o una conferma, scritti dal servizio; il testo che passa è quello della sessione stessa.
const SOLO_ESITO = ['send_later', 'create_session', 'update_environment', 'switch_environment', 'create_environment', 'confirm_repository_trust'];

test('r1 gli strumenti della sessione cloud con solo un esito non sporcano, come add_repo', async () => {
  const { motivoLettura } = await importa('scripts/lib/letture-esterne.mjs');
  const sporcano = SOLO_ESITO.filter((t) => motivoLettura({ tool_name: `mcp__Claude_Code_Remote__${t}`, tool_input: {} }) !== '');
  expect(sporcano).toEqual([]);
  const cercati = motivoLettura({ tool_name: 'ToolSearch', tool_input: { query: `select:${SOLO_ESITO.map((t) => `mcp__Claude_Code_Remote__${t}`).join(',')}` } });
  expect(cercati).toBe('');
});
