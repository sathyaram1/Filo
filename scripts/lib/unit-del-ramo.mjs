// Gli unit rossi che il ramo porta sulla fusione con main, visti da finish:check, per la critica che la registra (#3357):
// il server non lascia passare né mettere da parte una verifica che il cancello rifiuterebbe. Solo nomi di test, in
// forma chiusa; vale per il commit provato o per uno che aggiunge solo prove del giro. Regole: tests/unit/unitDelRamo.test.mjs.

import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gitIn } from './git-main.mjs';
import { campoPerIlServer, testoProva, unitProseguono } from './unit-sulla-fusione.mjs';

export const FILE_UNIT_DEL_RAMO = 'filo-unit-del-ramo.json';
// Le prove del giro: la corsa degli unit non le raccoglie, quindi non cambiano il suo esito.
const PROVE_DEL_GIRO = 'tests/verifica/';
const SHA = /^[0-9a-f]{40}$/;

export function fileUnitDelRamo(root, git = gitIn(root)) {
  const r = git(['rev-parse', '--git-path', FILE_UNIT_DEL_RAMO]);
  return r.ok && r.out ? resolve(root, r.out) : '';
}

/** Il registro da scrivere per la prova degli unit di `sha`, o null se non c'è un rosso che il cancello rifiuterebbe. PURA. */
export function registroDellaProva(sha, prova) {
  const c = campoPerIlServer(prova);
  if (!SHA.test(String(sha || '')) || !c || c.esito !== 'rosso_sulla_fusione' || !Array.isArray(c.rossi) || !c.rossi.length) return null;
  return { sha: String(sha), mainSha: c.mainSha || '', rossi: c.rossi };
}

/** Lo toglie, poi lo riscrive se la prova di `sha` ha rossi del ramo. Un registro che non si scrive non ferma i controlli. */
export function segnaUnitDelRamo(root, sha, prova, { git = gitIn(root) } = {}) {
  const file = fileUnitDelRamo(root, git);
  if (!file) return;
  try { unlinkSync(file); } catch (_) { /* non c'era */ }
  const reg = prova === undefined ? null : registroDellaProva(sha, prova);
  if (reg) { try { writeFileSync(file, `${JSON.stringify(reg)}\n`); } catch (_) { /* senza, la verifica passa come prima */ } }
}

/**
 * Il campo `unitRossi` del verdetto, o null. Vale se il registro è di `sha`, o di un suo antenato da cui `sha` cambia solo
 * prove del giro (`cambiati`: null se il confronto non riesce o il registro non è un antenato). PURA.
 */
export function campoUnitRossi(registro, sha, cambiati) {
  const r = registro && typeof registro === 'object' ? registro : null;
  if (!r || !SHA.test(String(r.sha || '')) || !Array.isArray(r.rossi) || !r.rossi.length) return null;
  const stesso = r.sha === sha;
  if (!stesso && !(Array.isArray(cambiati) && cambiati.every((f) => String(f).startsWith(PROVE_DEL_GIRO)))) return null;
  return { rossi: r.rossi.map(String) };
}

/** Il campo per la critica che si registra adesso su `sha`, letto dal registro di finish:check. */
export function unitRossiPerIlVerdetto(root, sha, { git = gitIn(root), leggi = (f) => readFileSync(f, 'utf8') } = {}) {
  const file = fileUnitDelRamo(root, git);
  if (!file || !SHA.test(String(sha || ''))) return null;
  let registro = null;
  try { registro = JSON.parse(leggi(file)); } catch (_) { return null; }
  if (!registro || registro.sha === sha) return campoUnitRossi(registro, sha, []);
  if (!SHA.test(String(registro.sha || '')) || !git(['merge-base', '--is-ancestor', registro.sha, sha]).ok) return null;
  const d = git(['diff', '--name-only', registro.sha, sha]);
  return campoUnitRossi(registro, sha, d.ok ? d.out.split('\n').filter(Boolean) : null);
}
