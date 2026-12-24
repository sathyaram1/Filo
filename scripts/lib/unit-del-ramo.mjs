// Gli unit rossi del ramo in finish:check: come si giudicano (sul ramo, sulla fusione, su GitHub) e il registro per la
// critica (#3357), che il server non lascia passare né mettere da parte se il cancello la rifiuterebbe. Solo nomi di test,
// in forma chiusa. Regole: tests/unit/unitDelRamo.test.mjs, tests/unit/finishUnitSulRamo.test.mjs.

import { readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gitIn } from './git-main.mjs';
import { dentroProveGiro } from './solo-tolte.mjs';
import { campoPerIlServer, testoProva, unitProseguono } from './unit-sulla-fusione.mjs';

/**
 * Unit rossi sul ramo da solo: li giudica la prova sulla fusione con main, perché su main arriva la fusione (#1009).
 * Già corretti su main, o rossi uguali su main da solo: non sono del ramo e non fermano. Con `--check` un rosso del
 * ramo non salta gli spec delle aree e l'esito finale resta rosso (#874.1). PURA.
 */
export function esitoUnitDelRamo({ checkOnly, prova }) {
  const p = prova || {};
  const m = String(p.mainSha || '').slice(0, 8);
  const ins = Array.isArray(p.instabili) && p.instabili.length;
  if (unitProseguono(p)) {
    let perche;
    if (p.esito === 'rosso_anche_su_main') perche = 'sono rossi uguali anche su main da solo, senza test rotti in più';
    else if (p.contenuto) perche = `rifatti sul ramo (che contiene già main ${m}) in una cartella pulita sono verdi`;
    else perche = `sul risultato della fusione con main ${m}, che è ciò che arriva su main, sono verdi`;
    const b = p.esito === 'verde' && !p.contenuto ? String(p.baseRamo || '').slice(0, 8) : '';
    const base = b
      ?` Il ramo parte da main ${b}, più vecchio: i commit arrivati dopo su main li rendono verdi. Per riprovarli su main da solo si usa ${m}, non la base del ramo.`
      : '';
    const righe = [...(ins ? [testoProva(p)] : []), `▸ Controlli di logica rossi sul ramo da solo, ma ${perche}: non sono del ramo, proseguo.${base}`];
    return { ferma: false, rosso: false, messaggio: righe.join('\n') };
  }
  let motivo;
  if (p.errore) motivo = `non ho potuto provarli sulla fusione con main (${p.errore})`;
  else if (p.saltata) motivo = `non ho potuto provarli sulla fusione con main (${p.motivo})`;
  else if (p.esito === 'conflitto') motivo = 'non ho potuto provarli sulla fusione con main, che va in conflitto';
  else if (p.esito === 'rosso_sulla_fusione') motivo = p.contenuto ? 'rossi sul ramo, che contiene già main, e su main da solo passano' : 'rossi anche sulla fusione con main, e su main da solo passano';
  else motivo = p.esito ? `la prova sulla fusione con main ha risposto «${p.esito}»` : 'la prova sulla fusione con main non ha dato un esito';
  const dettaglio = p.esito === 'rosso_sulla_fusione' ? [testoProva(p)] : [];
  const coda = checkOnly ? 'corro lo stesso gli spec delle aree toccate, l\'esito finale resta rosso.' : 'non pubblico. Sistema e rilancia.';
  return { ferma: !checkOnly, rosso: true, messaggio: [...dettaglio, `✗ Controlli di logica rossi: ${motivo}; ${coda}`].join('\n') };
}

/**
 * Sul PC dell'owner gli unit li giudica la corsa su GitHub (D-185): senza il suo esito, o con un esito che non fonde,
 * ci si ferma anche con `--check`, e mai rifacendoli qui. `rossiQui`: rossi quelli del ramo, gli unici girati qui. PURA.
 */
export function giudizioRemoto({ prova, rossiQui = false }) {
  const p = prova || {};
  const link = p.remota && p.remota.url ? `\n  La corsa: ${p.remota.url}` : '';
  const m = String(p.mainSha || '').slice(0, 8);
  const spec = Number(p.specChiesti) > 0 ? ` (con ${p.specProvati} spec delle aree toccate)` : '';
  if (p.errore) {
    return { ferma: true, messaggio: `✗ Gli unit arrivati da main non sono provati: GitHub non ha dato l'esito (${p.errore}).\n`
      + `  Sul tuo PC non li eseguo al posto suo. Rilancia quando GitHub risponde.${link}` };
  }
  if (unitProseguono(p)) {
    const come = p.esito === 'verde' ? 'verdi' : 'rossi uguali anche su main da solo, senza test rotti in più';
    const qui = rossiQui ? ' Quelli rossi qui sul tuo PC lassù passano: proseguo.' : ' Proseguo.';
    return { ferma: false, messaggio: `▸ Unit su GitHub${spec}, sulla fusione con main ${m}: ${come}.${qui}${link}` };
  }
  if (p.esito === 'rosso_sulla_fusione') return { ferma: true, messaggio: `${testoProva(p)}\n✗ Unit rossi su GitHub${spec}: non pubblico. Sistema e rilancia.${link}` };
  if (p.esito === 'conflitto') return { ferma: true, messaggio: `${testoProva(p)}\n✗ Riallinea il ramo su origin/main e rilancia.${link}` };
  return { ferma: true, messaggio: `✗ La corsa su GitHub ha risposto «${p.esito || 'niente'}», che non dice se gli unit passano: non pubblico.${link}` };
}

export const FILE_UNIT_DEL_RAMO = 'filo-unit-del-ramo.json';
const SHA = /^[0-9a-f]{40}$/;
// Una fusione rossa senza nomi letti (corsa caduta) resta un rosso per il server: senza voce varrebbe come verde.
export const ROSSI_SENZA_NOMI = 'unit rossi sulla fusione col ramo, senza nomi nell\'uscita dei test: si leggono rilanciando gli unit';
export const UNIT_IN_CORSO = 'critica non registrata: finish:check sta ancora correndo gli unit di questo commit, o si è fermato a metà, e '
  + 'il server riceverebbe la critica come se fossero verdi. Aspetta che finisca (o rilancialo), poi registra la stessa critica.';

export function fileUnitDelRamo(root, git = gitIn(root)) {
  const r = git(['rev-parse', '--git-path', FILE_UNIT_DEL_RAMO]);
  return r.ok && r.out ? resolve(root, r.out) : '';
}

/** Il registro da scrivere per la prova degli unit di `sha`, o null se non c'è un rosso che il cancello rifiuterebbe. PURA. */
export function registroDellaProva(sha, prova) {
  const c = campoPerIlServer(prova);
  if (!SHA.test(String(sha || '')) || !c || c.esito !== 'rosso_sulla_fusione') return null;
  const rossi = Array.isArray(c.rossi) && c.rossi.length ? c.rossi : [ROSSI_SENZA_NOMI];
  return { sha: String(sha), mainSha: c.mainSha || '', rossi, ...(c.altriRossi ? { altriRossi: c.altriRossi } : {}) };
}

/**
 * Lo toglie e riscrive l'esito degli unit di `sha`: `prova` undefined = corsa appena partita (`inCorso`), null = unit
 * finiti senza rossi del ramo, altrimenti la prova sulla fusione. Un registro che non si scrive non ferma i controlli.
 */
export function segnaUnitDelRamo(root, sha, prova, { git = gitIn(root) } = {}) {
  const file = fileUnitDelRamo(root, git);
  if (!file) return;
  try { unlinkSync(file); } catch (_) { /* non c'era */ }
  const reg = prova === undefined ? (SHA.test(String(sha || '')) ? { sha: String(sha), inCorso: true } : null) : registroDellaProva(sha, prova);
  if (reg) { try { writeFileSync(file, `${JSON.stringify(reg)}\n`); } catch (_) { /* senza, la verifica passa come prima */ } }
}

/**
 * Il campo `unitRossi` del verdetto, `{ inCorso: true }` se gli unit non hanno ancora un esito, o null. Vale se il registro
 * è di `sha`, o di un suo antenato da cui `sha` cambia solo prove del giro (`cambiati`: null se il confronto non riesce o
 * il registro non è un antenato). PURA.
 */
export function campoUnitRossi(registro, sha, cambiati) {
  const r = registro && typeof registro === 'object' ? registro : null;
  if (!r || !SHA.test(String(r.sha || ''))) return null;
  const rossi = Array.isArray(r.rossi) && r.rossi.length;
  if (!rossi && r.inCorso !== true) return null;
  const stesso = r.sha === sha;
  if (!stesso && !(Array.isArray(cambiati) && cambiati.every(dentroProveGiro))) return null;
  if (!rossi) return { inCorso: true };
  return { rossi: r.rossi.map(String), ...(Number(r.altriRossi) > 0 ? { altriRossi: Number(r.altriRossi) } : {}) };
}

/** Il campo coi casi rossi delle prove del server che chi verifica dichiara (`--rosso-server`, #2704.1), o null. PURA. */
export function conRossiDelServer(campo, rossiServer) {
  const suoi = Array.isArray(rossiServer) ? rossiServer : [];
  return suoi.length ? { ...(campo || {}), rossi: [...suoi, ...((campo && campo.rossi) || [])] } : campo;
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
