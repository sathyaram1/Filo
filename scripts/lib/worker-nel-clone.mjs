// Il worker di un giro lavora in un clone suo, mai nella cartella da cui la sessione dell'orchestratore legge
// impostazioni, agenti e copioni dei ganci (#1182). Lo accende il preflight in cloud; dispatch e il rilascio ci portano
// da soli, qualunque copia degli strumenti si lanci. Regole: tests/unit/workerNelClone.test.mjs.

import { spawnSync } from './lanci-nascosti.cjs';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ARGOMENTI_NPM_CI_CLONE,allineaPacchetti, elencoCloni, preparaClone } from './clone-worker.mjs';
import { marcatoreWorker } from './dati-worker.mjs';
import { pinnedDir, pinnedDirWorker, pinnedRepoRoot } from './tools-pin.mjs';
import { ticketFile } from './routine-ticket.mjs';

export const MARCA_GIRO = '.filo-clone-del-giro.json';
// Un worker per sessione: il parallelismo sono sessioni diverse, ognuna nel suo contenitore (SPEC-RIDISEGNO-LAVORO § 3).
export const INDICE_GIRO = 1;
// Il figlio deve ricavare cartella e strumenti dalla SUA copia: queste due li sovrascriverebbero.
const AMBIENTE_TOLTO = ['FILO_REPO_ROOT', 'FILO_TOOLS_ROOT'];

export { marcatoreWorker };

const leggiJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch (_) { return null; } };

/** Il preflight: da qui i worker di questo giro lavorano nel clone. */
export function accendi(toolsDir, { indice = INDICE_GIRO } = {}) {
  try {
    writeFileSync(resolve(toolsDir, MARCA_GIRO), `${JSON.stringify({ indice })}\n`, 'utf8');
    return { ok: true, why: '' };
  } catch (e) { return { ok: false, why: e.message }; }
}

/**
 * Il clone del giro, se `root` è la cartella della sessione di un giro acceso: il preflight ha fissato in `toolsDir`
 * gli strumenti per QUESTA cartella e li ha marcati. null altrove (test, macchina dell'owner, clone già raggiunto).
 */
export function cloneDelGiro(root, { toolsDir = pinnedDir() } = {}) {
  if (marcatoreWorker(root)) return null;
  const m = leggiJson(resolve(toolsDir, MARCA_GIRO));
  if (!m || !Number.isInteger(m.indice)) return null;
  const perChi = pinnedRepoRoot(toolsDir);
  if (!perChi || resolve(perChi) !== resolve(root)) return null;
  return { indice: m.indice, toolsDir: resolve(toolsDir) };
}

// Il comando del worker ha di serie due minuti: tagliato a metà installazione, rilanciato aspetta quella in corso.
const avvisoDelGiro = (m, { attesa = false } = {}) => process.stderr.write(`[dispatch] ${m}${attesa ? ' Se il comando ti torna per il tempo, rilancialo uguale con un timeout di dieci minuti.' : ''}\n`);

/**
 * Il clone pronto, con gli strumenti suoi e i pacchetti collegati se ci sono. Mai un'installazione: prima del biglietto
 * il ruolo non si sa, e minuti di npm ci qui fanno sembrare nata morta la sessione (#3406). Installa, se serve, emit.
 */
export function preparaPerIlGiro(root, giro, { prepara = preparaClone, avvisa = avvisoDelGiro } = {}) {
  return prepara(root, giro.indice, { strumentiDa: giro.toolsDir, basePin: giro.toolsDir, soloCollegati: true, installa: false, avvisa });
}

// Leggono e basta. Il ramo può averlo dettato un feedback ostile, e nel clone c'è il biglietto: codice del ramo eseguito
// qui consegnerebbe un esito a nome di chi lo giudica (#2302). Quindi niente installazione, nemmeno suggerita.
export const RUOLI_SOLA_LETTURA = Object.freeze(['secaudit', 'smistamento', 'perizia', 'risposta', 'halt']);
// Non apre Filo e non lancia prove: non paga un'installazione, e se un pacchetto gli serve se lo installa.
const RUOLI_SENZA_PACCHETTI = Object.freeze(['manutentore']);
const COMANDO_PACCHETTI = `npm ${ARGOMENTI_NPM_CI_CLONE.join(' ')}&& node scripts/ensure-electron.mjs`;

/** Lo stesso comando, dalla copia degli strumenti del clone. Restituisce l'exit del figlio. */
export function rilancia(strumenti, script, args, { env = process.env, spawn = spawnSync } = {}) {
  const pulito = { ...env };
  for (const k of AMBIENTE_TOLTO) delete pulito[k];
  const r = spawn(process.execPath, [resolve(strumenti, 'scripts', script), ...args], { stdio: 'inherit', env: pulito });
  if (r.error) throw r.error;
  return typeof r.status === 'number' ? r.status : 1;
}

/**
 * Il clone del giro che tiene `ticket`, con la sua copia degli strumenti: è lì che va il rilascio di un worker morto
 * chiesto dall'orchestratore. null se il biglietto non sta in nessun clone del giro.
 */
export function cloneDelBiglietto(root, ticket, { toolsDir = pinnedDir() } = {}) {
  const giro = cloneDelGiro(root, { toolsDir });
  if (!giro || !ticket) return null;
  const voce = elencoCloni(root).find((c) => c.indice === giro.indice && c.esiste);
  if (!voce) return null;
  const t = leggiJson(ticketFile(voce.cartella));
  if (!t || t.ticket !== ticket) return null;
  const strumenti = pinnedDirWorker(giro.indice, giro.toolsDir);
  if (!existsSync(resolve(strumenti, 'scripts'))) return null;
  return { dir: voce.cartella, strumenti };
}

/**
 * Nel clone, a ramo posizionato e biglietto preso: pacchetti collegati a quelli della cartella della sessione, o
 * installati se il `ruolo` li usa (chi legge e basta non li riceve), e le righe che aprono le istruzioni del worker.
 * '' fuori da un clone di worker.
 */
export function preparaIntestazione(root, {
  allinea = allineaPacchetti, strumenti = '', delGiro = pinnedDir(), ruolo = '', avvisa = avvisoDelGiro,
} = {}) {
  const m = marcatoreWorker(root);
  if (!m) return '';
  const dir = resolve(root);
  const soloLegge = RUOLI_SOLA_LETTURA.includes(ruolo);
  const p = soloLegge ? null : allinea(dir, m.principale, { soloCollegati: true, installa: !RUOLI_SENZA_PACCHETTI.includes(ruolo), avvisa });
  // Il prompt del lancio nomina la copia di chi guida il giro, queste istruzioni quella del worker: senza dire chi vince
  // il worker perdeva turni a capirlo (#2236).
  const copia = strumenti && resolve(strumenti) !== resolve(delGiro)
    ? ` I comandi qui sotto usano gli strumenti in \`${resolve(strumenti)}\`, la tua copia: quella in \`${resolve(delGiro)}\` che il prompt ti ha fatto lanciare è di chi guida il giro, e da qui non la usi più.`
    : '';
  const righe = [
    '## La tua cartella',
    '',
    `Lavori in \`${dir}\`: un clone tuo del progetto, già sul ramo del lavoro. La cartella della sessione`,
    `(\`${m.principale}\`) è di chi guida il giro: lì non scrivi e non lanci niente.`,
    `La shell riparte ogni volta dalla cartella della sessione: ogni comando comincia con \`cd "${dir}" && …\`,`,
    `e Read, Edit e Write vogliono percorsi sotto \`${dir}\`. Il salvataggio automatico segue il file che modifichi.`,
    `Grep e Glob senza \`path\`, e i sotto-agenti senza la cartella nel compito, cercano nella cartella della sessione:`,
    `un file letto lì per Edit non è letto qui, e la modifica viene rifiutata (#2188).`,
    '',
    `Dove il prompt con cui sei partito e queste istruzioni dicono cose diverse, valgono queste.${copia}`,
    'Il «primo piano» che il prompt chiede vale per il tuo lancio, non per i tuoi comandi: quelli lunghi vanno in sottofondo.',
  ];
  if (soloLegge) {
    righe.push('', '**Nel clone non si esegue niente del ramo**: né npm, né i suoi script, né le prove. Si legge, e si lanciano solo gli',
      'strumenti che queste istruzioni nominano col percorso intero.');
    return righe.join('\n');
  }
  if (!p.ok) righe.push('', `Pacchetti non pronti (${p.why}): prima di provare, \`cd "${dir}" && ${COMANDO_PACCHETTI}\` in sottofondo.`);
  else if (p.daInstallare) {
    righe.push('', `I pacchetti del progetto qui non sono installati: al tuo ruolo di solito non servono. Se ti servono,`,
      `\`cd "${dir}" && ${COMANDO_PACCHETTI}\` in sottofondo.`);
  } else if (p.lockDiverso) {
    righe.push('', `I pacchetti del clone non vengono dal package-lock di questo ramo. Se ti servono i suoi,`,
      `\`cd "${dir}" && ${COMANDO_PACCHETTI}\` in sottofondo.`);
  }
  if (p.electron) righe.push('', `Il binario di Electron non è arrivato (${p.electron}): prima delle prove che aprono Filo, \`cd "${dir}" && node scripts/ensure-electron.mjs\`.`);
  return righe.join('\n');
}
