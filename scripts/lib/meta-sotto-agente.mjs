// Il meta che Claude Code scrive accanto al transcript di un sotto-agente, letto in un posto solo: una copia rimasta
// alla forma vecchia direbbe «nessun sotto-agente al lavoro» mentre i figli scrivono ancora (#2304.2).
// Regole: tests/unit/sottoAgentiInSottofondo.test.mjs.

import { existsSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

/** La coda del nome del meta: `agent-<id>.meta.json` accanto a `agent-<id>.jsonl`. */
export const CODA_META = '.meta.json';

/** Un transcript è quello di un sotto-agente se sta in `<sessione>/subagents/`. PURA. */
export function eSottoAgente(file) {
  return basename(dirname(file)) === 'subagents';
}

/** L'id di un sotto-agente dal nome del suo transcript (`agent-<id>.jsonl`). PURA. */
export function agentIdDi(file) {
  return basename(file, '.jsonl').replace(/^agent-/, '');
}

/** Il meta del sotto-agente con questo transcript; null se manca o non è JSON. */
export function leggiMeta(file) {
  try {
    const m = JSON.parse(readFileSync(file.replace(/\.jsonl$/, CODA_META), 'utf8'));
    return m && typeof m === 'object' ? m : null;
  } catch (_) {
    return null;
  }
}

/** L'id di chi ha lanciato il sotto-agente; '' per quelli lanciati dalla sessione principale, o senza meta. PURA. */
export function idLanciatore(meta) {
  return meta && typeof meta.parentAgentId === 'string' ? meta.parentAgentId.trim() : '';
}

/** Il transcript del lanciatore dichiarato dal meta, se sta nella stessa cartella; altrimenti ''. */
export function lanciatoreDi(file) {
  const pid = idLanciatore(leggiMeta(file));
  if (!pid) return '';
  for (const nome of [`agent-${pid}.jsonl`, `${pid}.jsonl`]) {
    const p = join(dirname(file), nome);
    if (existsSync(p) && resolve(p) !== resolve(file)) return p;
  }
  return '';
}
