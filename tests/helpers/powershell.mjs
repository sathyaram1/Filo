// La PowerShell della macchina per gli unit: Windows PowerShell 5.1, quella che Filo lancia davvero, o `pwsh` altrove.
// Nel contenitore delle routine non c'è: lì chi la usa salta, e gli stessi unit girano in GitHub prima della fusione.

import { spawnSync } from 'node:child_process';
import { TETTO_ATTESA_MS } from './attese.mjs';

export const ENV_POWERSHELL = { ...process.env, TERM: 'dumb', POWERSHELL_TELEMETRY_OPTOUT: '1' };

/** Il nome del programma, o null dove non parte. */
export const POWERSHELL = (() => {
  const nome = process.platform === 'win32' ? 'powershell.exe' : 'pwsh';
  const r = spawnSync(nome, ['-NoProfile', '-NonInteractive', '-Command', '1'], { env: ENV_POWERSHELL, encoding: 'utf8', timeout: TETTO_ATTESA_MS });
  return r.status === 0 ? nome : null;
})();
