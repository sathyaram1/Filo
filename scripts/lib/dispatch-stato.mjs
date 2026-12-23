// Dispatch, lo stato: transizioni pure, livelli L3/L4, opzioni dei --record-* e stato locale su disco.
// Non parla col server e non stampa: lo fanno dispatch-record e dispatch-run.
// Il contratto di dispatch sta nell'intestazione di scripts/dispatch.mjs, che riesporta ogni nome di qui.

import { execFileSync } from './lanci-nascosti.cjs';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { lastCheckpoint } from './branch-integrity.mjs';
import { testoPuliziaFuoriNumero } from './prove-tolte.mjs';
import { leggiTestoLivello, MAX_LIVELLO_BYTES, SEGNALA_TOLTA } from './livelli.mjs';
import { MAX_CRITIQUE_BYTES } from './tetto-critica.mjs';
import { sembraOpzioneNelReport } from './argomenti.mjs';
import { refspecMain } from './unit-sulla-fusione.mjs';
import { MAIN_BRANCH, ROOT, STATE_DIR, VERIFIER_ROUND } from './dispatch-config.mjs';
import { SEMBRA_OPZIONE } from './dispatch-run.mjs';

// ─── Logica pura (esportata, testata in tests/unit/dispatch.test.mjs) ─────────

/** Stato di default per un branch in `review` senza file di stato. */
export function defaultState(id, branch) {
  return {
    id,
    branch: branch || '',
    verifierVerdict: null,
    verifierCritique: '',
    // Il commit su cui ciascun esito è stato dato: un esito vale per il
    // contenuto esaminato, non per il nome del ramo (feedback #485).
    verifierSha: '',
    secauditDone: false,
    secauditVerdict: null,
    secauditSha: '',
  };
}

// (Qui vivevano classifyReview, reconcileState e chooseBucket: il "vecchio
// cervello" che leggeva la coda e sceglieva il lavoro da questa macchina. È
// stato smontato col ridisegno (docs/SPEC-RIDISEGNO-MAX.md §1): il lavoro arriva
// SOLO dal server col biglietto, e la copia viva di quelle regole è
// filo-security/functions/src/routine/select.js.)

// ─── Transizioni di stato (pure) ──────────────────────────────────────────────

// Gli esiti che il SERVER può dare a una critica (feedback #561): `pass` (nessun
// rilievo da correggere: si prosegue), `fix` (c'è da correggere), `stop` (un
// rilievo di livello 3/2 non correggibile: decide l'owner). Non
// esiste più il verdetto a tre valori scelto dal verificatore: lui registra i
// rilievi coi livelli, l'esito lo calcola il server dai bilanci. I vecchi
// `pass|migliorabile|fail` sulla riga di comando vengono RIFIUTATI: ignorarli
// in silenzio faceva registrare una promozione a chi credeva di bocciare
// (feedback #565), e una ricetta non aggiornata è meglio che si fermi.
export const VERIFIER_OUTCOMES = ['pass', 'fix', 'stop'];
export { MAX_CRITIQUE_BYTES };
// E un pavimento, lo stesso dello strumento locale: una verifica di due parole
// non è una verifica, e vale in tutti e due i sensi. Senza rilievi l'esito
// calcolato è «superata», quindi una critica vuota è una PROMOZIONE, non una
// bocciatura: il pavimento è l'unica cosa che impedisce di promuovere senza
// aver scritto niente (feedback #565).
export const MIN_CRITIQUE_CHARS = 80;
export const LEGACY_VERDICT_WORDS = ['pass', 'migliorabile', 'fail'];

/**
 * Lo specchio locale dell'esito che il server ha calcolato sulla critica.
 * `pass` → verificato; `fix` → giro di correzione aperto; `stop` → fermato.
 * La critica si
 * conserva com'è stata scritta (coi livelli), per il fogliettino locale.
 */
export function applyVerifierVerdict(state, outcome, critique = '', sha = '') {
  const s = { ...defaultState(state?.id, state?.branch), ...(state || {}) };
  // Un esito vale per il CONTENUTO esaminato, non per il nome del ramo: lo sha
  // del commit provato viaggia col verdetto e resta scritto qui accanto
  // (feedback #485). Senza, «verificato» è una firma su una cartella, e basta
  // sostituire il foglio perché resti buona su un contenuto che nessuno ha
  // guardato — chi lavora ha per costruzione il permesso di spingere sul
  // proprio ramo, quindi la finestra si apre da sé.
  if (String(sha || '')) s.verifierSha = String(sha);
  // Una critica nuova apre un giro nuovo: la pulizia di quello prima non ne è la base.
  s.puliziaSha = '';
  s.pulizieDopo = [];
  if (outcome === 'pass') s.verifierVerdict = 'pass';
  else if (outcome === 'fix') s.verifierVerdict = 'fix-pending';
  else if (outcome === 'stop') s.verifierVerdict = 'stop';
  else s.verifierVerdict = String(outcome || '') || null;
  if (typeof critique === 'string' && critique.trim()) s.verifierCritique = critique.trim();
  else if (outcome === 'pass') s.verifierCritique = '';
  return s;
}

/** La correzione è consegnata: si torna in coda per un'altra verifica. */
export function applyFixed(state) {
  const s = { ...defaultState(state?.id, state?.branch), ...(state || {}) };
  s.verifierVerdict = null;
  s.verifierCritique = '';
  s.verifierSha = '';
  s.puliziaSha = '';
  s.pulizieDopo = [];
  s.secauditDone = false;
  s.secauditVerdict = null;
  // Gli sha degli esiti se ne vanno con gli esiti: una correzione è contenuto
  // nuovo, e tenerli vorrebbe dire lasciare in giro la firma di un controllo
  // fatto su un'altra versione (feedback #485).
  s.secauditSha = '';
  return s;
}

/**
 * Il commit da cui chi verifica non deve aver cambiato codice prima della critica, '' se non si controlla. PURA.
 * È la punta consegnata a QUESTO biglietto: un punto fermo locale può essere di un giro passato da un'altra cartella
 * (D-207). Dopo una critica data in questo biglietto il codice si muove di diritto.
 */
export function avvioDellaCritica(state) {
  const avvio = state && state.avvio && typeof state.avvio === 'object' ? String(state.avvio.sha || '') : '';
  if (avvio) return state.criticaNelGiro ? '' : avvio;
  // Uno stato senza `avvio` l'ha posizionato una versione che non lo scriveva.
  return state?.verifierSha ? '' : (lastCheckpoint(state) || '');
}

/**
 * La pulizia dopo la critica: le prove dei rilievi messi da parte tolte PRIMA di correggere. PURA.
 * `controllo` è l'esito di controllaPulizia; da `puliziaSha` parte il confronto di --record-fixed. Una pulizia dopo
 * le correzioni non sposta la base: va in `pulizieDopo`, e la consegna non rilancia ciò che ha tolto.
 */
export function applyPulizia(state, controllo) {
  const s = { ...defaultState(state?.id, state?.branch), ...(state || {}) };
  if (s.verifierVerdict === 'pass') {
    return { ok: false, message: 'dopo una verifica superata la pulizia non si registra: basta il commit che toglie solo le prove, e il rilascio del biglietto la sigilla. Un riallineamento confronta da lì.' };
  }
  if (s.verifierVerdict !== 'fix-pending' || !s.verifierSha) {
    return { ok: false, message: 'nessun giro di correzione aperto: la pulizia si registra subito dopo una critica a cui il server ha risposto «c\'è da correggere», prima di ogni correzione.' };
  }
  const md = s.messiDaParteGiro && s.messiDaParteGiro.sha === s.verifierSha ? s.messiDaParteGiro : null;
  if (!md || !(Number(md.n) > 0)) {
    return { ok: false, message: 'la risposta del server a questa critica non ha messo da parte nessun rilievo: non c\'è niente da pulire. Una prova del giro si toglie solo verde, insieme alla prova durevole che la sostituisce.' };
  }
  if (!controllo || !controllo.ok) return { ok: false, message: `pulizia non registrata: ${(controllo && controllo.motivo) || 'non so cosa è stato tolto.'}` };
  const fuori = testoPuliziaFuoriNumero(controllo, md.numeri);
  if (fuori) return { ok: false, message: fuori };
  if (controllo.dopo) s.pulizieDopo = [...(Array.isArray(s.pulizieDopo) ? s.pulizieDopo : []).filter((x) => x !== controllo.sha), controllo.sha];
  else s.puliziaSha = controllo.sha;
  return { ok: true, state: s, files: controllo.files };
}

/**
 * Il secaudit ha prodotto un verdetto L4. `saltato` è il terzo esito, e non
 * lo dà il ruolo: lo scrive il server quando l'owner, letto il fail, decide
 * di andare avanti (contratto dei livelli, 2026-09-13). Vale come un pass
 * ovunque si guardi il verdetto, ma resta scritto com'è: è una decisione
 * dell'owner, e la copia locale non deve travestirla da controllo superato.
 */
export function applySecaudit(state, verdict, sha = '') {
  const s = { ...defaultState(state?.id, state?.branch), ...(state || {}) };
  s.secauditDone = true;
  s.secauditVerdict = secauditPassato(verdict) ? verdict : 'fail';
  // Lo sha del commit CONTROLLATO, come per la verifica funzionale: era
  // l'ultimo dei due esiti ragionati a non portarselo dietro, e un «passato»
  // legato al solo nome del ramo resta buono anche quando il contenuto cambia
  // sotto (feedback #485).
  if (String(sha || '')) s.secauditSha = String(sha);
  return s;
}

/** Il verdetto L4 lascia passare? `pass` e `saltato` (dall'owner) sì. PURA. */
export function secauditPassato(verdict) {
  return verdict === 'pass' || verdict === 'saltato';
}

// ─── I livelli L3 e L4 (contratto del 2026-09-13) ─────────────────────────────
//
// La NOTA del controllo di sicurezza (cosa ha controllato e cosa ha trovato: il pentagono, `livelli.l4`) arriva da
// un file (`--nota`): markdown di più righe, che sulla riga di comando finirebbe spezzato. Un trade-off per l'owner
// non è più una segnalazione in markdown (L3) ma una domanda in JSON (`--domanda`, #1790).

// La lettura del file (intera, mai tosata, col tetto del server) sta in lib/livelli.mjs. Ri-esportata da qui per chi
// la importava da dispatch.
export { MAX_LIVELLO_BYTES, leggiTestoLivello };
export const SECAUDIT_VERDICTS = ['pass', 'fail'];

// Si tolgono tutte PRIMA di leggere comando, identificativo e testo, come il biglietto: rimasta fra i
// posizionali, la frase finiva nel report e il suo nome faceva da identificativo (#879).
export const OPZIONI_REGISTRAZIONE = {
  // Il server non compone più domande da un markdown (#1790): si riconosce per dire cosa scrivere al suo posto.
  '--segnala': { tipo: 'tolta', comandi: ['--record-verifier', '--record-fixed'] },
  // La domanda per l'owner nel formato di SPEC-DOMANDE §3.1: per chi verifica una per rilievo col `?` (un elenco JSON).
  '--domanda': { tipo: 'file', forma: ' <file.json>', comandi: ['--record-verifier', '--record-fixed'] },
  '--nota': { tipo: 'file', comandi: ['--record-secaudit'] },
  // I motivi di un fail in forma chiusa (#3142, lib/motiviSecaudit.mjs).
  '--motivi': { tipo: 'file', forma: ' <file.json>', comandi: ['--record-secaudit'] },
  // Il tipo di un fail (#2628): «difetto» torna da solo in correzione, «decisione» va all'owner (lib/motiviSecaudit.mjs).
  '--tipo': { tipo: 'testo', comandi: ['--record-secaudit'], manca: 'il tipo della bocciatura (difetto o decisione)' },
  '--frase': { tipo: 'testo', comandi: ['--record-fixed'], manca: 'la riga per chi ha segnalato' },
  // Perché il correttore è stato chiamato (SPEC-RIDISEGNO-LAVORO.md §3, regola 4): senza, la consegna non parte.
  '--motivo': { tipo: 'testo', comandi: ['--record-fixed'], manca: 'il motivo della correzione ("conflitto: <file>", "prove rosse: <prove>", "ripresa" o "altro: <testo>")' },
  '--ferma': { tipo: 'bandiera', comandi: ['--record-fixed'] },
  // La cartella della prova da utente, allegata al report (#2539).
  '--prova': { tipo: 'cartella', comandi: ['--record-fixed'] },
  // La consegna con la prova accanto (#2505) di chi riprende un primo lavoro fermo su una domanda.
  '--consegna': { tipo: 'file', forma: ' <file.json>', comandi: ['--record-fixed'] },
  // Una prova del giro che chi corregge dichiara sbagliata: resta com'era e la giudica chi verifica dopo (#1553).
  '--contesta': { tipo: 'coppia', forma: ' <prova> "<perché>"', comandi: ['--record-fixed'], manca: 'la prova del giro e, fra virgolette, perché controlla la cosa sbagliata' },
  // La sessione accesa per UN feedback (SPEC-RIDISEGNO-LAVORO.md § 2): riceve il ruolo della sessione, non dell'orchestratore.
  '--feedback': { tipo: 'testo', comandi: ['--preflight'], manca: 'il numero del feedback' },
};
const FORMA_OPZIONE = { file: ' <file.md>', testo: ' "…"', bandiera: '', cartella: ' <cartella>' };

/**
 * Anche come `--opzione=valore`, la forma del canale. PURA. `error`: valore mancante o storto, opzione
 * ripetuta, o un'opzione che il comando non legge.
 * @returns {{ args: string[], valori: Record<string, string|true>, error: string }}
 */
export function leggiOpzioniRegistrazione(list) {
  const lista = Array.isArray(list) ? list.map((a) => String(a ?? '')) : [];
  const args = [];
  const valori = {};
  const no = (error) => ({ args: lista, valori: {}, error });
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    const nome = Object.keys(OPZIONI_REGISTRAZIONE).find((n) => a === n || a.startsWith(`${n}=`));
    if (!nome) { args.push(a); continue; }
    const { tipo, manca, forma } = OPZIONI_REGISTRAZIONE[nome];
    if (tipo === 'tolta') return no(SEGNALA_TOLTA);
    if (tipo === 'bandiera') {
      if (a !== nome) return no(`${nome} non vuole un valore: non ho consegnato niente.`);
      valori[nome] = true;
      continue;
    }
    // Due valori, e ripetibile: una contestazione per prova (#1553).
    if (tipo === 'coppia') {
      const prova = String((a === nome ? lista[++i] : a.slice(nome.length + 1)) ?? '').trim();
      const perche = lista[++i];
      if (!prova || SEMBRA_OPZIONE(prova) || perche === undefined || sembraOpzioneNelReport(perche)) return no(`${nome} vuole ${manca} dopo di sé — non ho consegnato niente.`);
      valori[nome] = [...(valori[nome] || []), { prova, perche }];
      continue;
    }
    if (nome in valori) return no(`${nome} va passato una volta sola: non ho consegnato niente.`);
    const v = a === nome ? lista[++i] : a.slice(nome.length + 1);
    if (tipo === 'file') {
      const file = String(v ?? '').trim();
      const estensione = (/\.\w+(?=>)/.exec(forma || '') || ['.md'])[0];
      if (!file || SEMBRA_OPZIONE(file)) return no(`${nome} vuole il percorso di un file subito dopo di sé (un ${estensione} scritto prima): non ho consegnato niente.`);
      valori[nome] = file;
    } else if (tipo === 'cartella') {
      const dir = String(v ?? '').trim();
      if (!dir || SEMBRA_OPZIONE(dir)) return no(`${nome} vuole la cartella della prova da utente subito dopo di sé (tests/agent/.out/prova-…): non ho consegnato niente.`);
      valori[nome] = dir;
    } else {
      // Un'opzione al posto della frase vuol dire frase dimenticata: presa per frase, il comando o
      // l'identificativo sparivano dalla riga.
      if (v === undefined || sembraOpzioneNelReport(v)) return no(`${nome} vuole ${manca} dopo di sé — non ho consegnato niente.`);
      valori[nome] = v;
    }
  }
  const comando = args[0];
  for (const nome of Object.keys(valori)) {
    const { comandi } = OPZIONI_REGISTRAZIONE[nome];
    if (comandi.includes(comando)) continue;
    const qui = Object.entries(OPZIONI_REGISTRAZIONE).filter(([, o]) => o.comandi.includes(comando) && o.tipo !== 'tolta')
      .map(([n, o]) => `${n}${o.forma || FORMA_OPZIONE[o.tipo]}`);
    return no(String(comando || '').startsWith('--record-')
      ? `${nome} non vale con ${comando}: ${qui.length ? `qui ci sono solo ${qui.join(', ')}` : 'qui non ci sono opzioni'}. Niente è stato toccato.`
      : `${nome} vale solo con ${comandi.join(' e ')}. Niente è stato toccato.`);
  }
  return { args, valori, error: '' };
}

/**
 * Il payload della consegna «corretto», con la domanda se c'è. `sha`: la punta della cartella, che il registro del
 * ramo confronta con quella che troverà dopo (#1148; senza, il server segna il buco). PURA.
 */
export function fixedPayload({ report, frase, branch, ferma, sha, domanda, motivo, riallineamento, prova, consegna } = {}) {
  const p = { report: String(report || ''), userNote: String(frase || ''), branch: String(branch || '') };
  if (domanda && typeof domanda === 'object') p.domanda = domanda;
  if (prova && typeof prova === 'object') p.prova = prova;
  if (consegna && typeof consegna === 'object') p.consegna = consegna;
  if (ferma === true) p.stop = true;
  if (/^[0-9a-f]{40}$/.test(String(sha || ''))) p.sha = String(sha);
  if (motivo && typeof motivo === 'object' && motivo.tipo) p.motivo = motivo;
  // Il confronto fatto qui è un'indicazione: il server rifà il suo prima di decidere se serve un giro nuovo.
  if (riallineamento && typeof riallineamento === 'object') p.riallineamento = riallineamento;
  return p;
}

/** `--motivo` del correttore letto con la regola condivisa; senza il modulo (paracadute) passa com'è. PURA. */
export function leggiMotivo(testo) {
  if (typeof VERIFIER_ROUND.leggiMotivoCorrettore === 'function') return VERIFIER_ROUND.leggiMotivoCorrettore(testo);
  const t = String(testo || '').trim();
  return t ? { ok: true, motivo: { tipo: 'altro', testo: t } } : { ok: false, errore: 'Manca il motivo della correzione: --motivo "…".' };
}

/**
 * Il motivo di una consegna `fixed`: obbligatorio solo per il correttore (regola 4), come sul server; per gli altri ruoli,
 * se c'è, vale la stessa forma. `siFerma`: una domanda che blocca, che sul server vale da motivo. PURA.
 */
export function motivoDellaConsegna(testo, ruolo, { siFerma = false } = {}) {
  if (testo === undefined && (ruolo !== 'fixer' || siFerma)) return { ok: true, motivo: null };
  return leggiMotivo(testo);
}

/**
 * Cosa dice il confronto della punta verificata con quella riallineata, accanto al motivo del correttore: la riga da
 * stampare e il campo per il server. `confronto`: l'uscita di fileRiscritti, o null fuori da un riallineamento. PURA.
 */
export function esitoRiallineamento(confronto, motivo) {
  if (!confronto) return { riallineamento: null, riga: '' };
  if (!confronto.ok) {
    return { riallineamento: { fileRiscritti: null, giro: 'pieno' }, riga: `Non riesco a confrontare la punta verificata con questa (${confronto.errore}): il server deciderà da sé, nel dubbio con una verifica intera.` };
  }
  const regola = typeof VERIFIER_ROUND.giroDopoRiallineamento === 'function' ? VERIFIER_ROUND.giroDopoRiallineamento : null;
  if (!regola) return { riallineamento: { fileRiscritti: confronto.file, fileInConflitto: confronto.conflitti || [], giro: 'pieno' }, riga: '' };
  // I conflitti dichiarati contano quanto quelli che dice git: un conflitto in un file di codice chiede la verifica.
  const dichiarati = motivo && Array.isArray(motivo.file) ? motivo.file : [];
  const conflitti = [...new Set([...(confronto.conflitti || []), ...dichiarati])];
  const { giro, codice, proveRosse } = regola(confronto.file, { conflitti, motivo });
  const elenco = (l) => `${l.slice(0, 5).join(', ')}${l.length > 5 ? ', …' : ''}`;
  const toccati = [...new Set([...confronto.file, ...conflitti])];
  const righe = [proveRosse
    ? 'Riallineamento per prove rosse: serve la verifica, che le rilancia e ne fa un rilievo per il correttore del giro dopo.'
    : giro === 'nessuno'
      ? `Riallineamento pulito${toccati.length ? ` (toccati solo file di servizio: ${elenco(toccati)})` : ''}: per la regola non serve un giro nuovo di verifica, bastano le prove del server.`
      : `Il riallineamento tocca ${codice.length === 1 ? 'un file di codice' : `${codice.length} file di codice`} (${elenco(codice)}): serve la verifica intera.`];
  const taciuti = motivo && motivo.tipo === 'conflitto' ? (confronto.conflitti || []).filter((f) => !dichiarati.includes(f)) : [];
  if (taciuti.length) righe.push(`Git trova in conflitto anche ${elenco(taciuti)}, che il motivo non nomina: il server confronta da sé, e nel report va cosa hai toccato lì.`);
  // Al server il perché arriva già col motivo «prove rosse»: il campo resta quello che il server conosce.
  return { riallineamento: { fileRiscritti: confronto.file, fileInConflitto: confronto.conflitti || [], giro }, riga: righe.join(' ') };
}

/**
 * Le domande di `--domanda <file.json>`: una, o un elenco (chi verifica ne scrive una per rilievo col `?`), ognuna
 * controllata come la controlla il server. → { ok, domande } | { ok:false, errore }
 */
export async function leggiDomandeDaFile(file, { elenco = false } = {}) {
  let testo = '';
  try { testo = readFileSync(resolve(file), 'utf8'); } catch (e) {
    return { ok: false, errore: `Non leggo ${file} (${e.code || e.message}): non ho consegnato niente.` };
  }
  let grezzo;
  try { grezzo = JSON.parse(testo); } catch (e) {
    return { ok: false, errore: `JSON malformato in ${file}: ${String(e?.message || e).slice(0, 200)}. Non ho consegnato niente.` };
  }
  if (Array.isArray(grezzo) && !elenco) return { ok: false, errore: `${file} ha un elenco di domande: qui ne va una sola. Non ho consegnato niente.` };
  const lista = Array.isArray(grezzo) ? grezzo : [grezzo];
  if (!lista.length) return { ok: false, errore: `${file} ha un elenco vuoto: ogni rilievo col «?» porta la sua domanda. Non ho consegnato niente.` };
  const { leggiDomandaJson } = await import('../domanda.mjs');
  const domande = [];
  for (let i = 0; i < lista.length; i++) {
    const letta = leggiDomandaJson(JSON.stringify(lista[i]), { conOrigine: false });
    if (letta.errore) return { ok: false, errore: `${lista.length > 1 ? `domanda ${i + 1} di ${file}: ` : ''}${letta.errore}` };
    domande.push(letta.domanda);
  }
  return { ok: true, domande };
}

/**
 * Ogni rilievo col `?` prende la sua domanda, nell'ordine della critica (#1790): il server la adotta com'è. Un rilievo
 * senza domanda, o una domanda senza rilievo, ferma prima del server col numero del rilievo. PURA.
 * → { ok, findings } | { ok:false, errore }
 */
export function rilieviConDomanda(findings, domande) {
  const lista = Array.isArray(findings) ? findings.map((f) => ({ ...f })) : [];
  const conSegno = lista.map((f, i) => ({ f, n: i + 1 })).filter((x) => x.f.decision);
  const d = Array.isArray(domande) ? domande : [];
  const riga = (x) => `${typeof VERIFIER_ROUND.findingTag === 'function' ? VERIFIER_ROUND.findingTag(x.f) : `[${x.f.sede === 'e' ? 'e' : `${x.f.level}i`}?]`} ${VERIFIER_ROUND.primaFrase(x.f.text, 80)}`;
  if (conSegno.length > d.length) {
    const senza = conSegno.slice(d.length);
    return { ok: false, errore: `${senza.length === 1 ? `il rilievo ${senza[0].n}` : `i rilievi ${senza.map((x) => x.n).join(', ')}`} col «?» `
      + `${senza.length === 1 ? 'non ha' : 'non hanno'} la sua domanda (${senza.map(riga).join('; ')}). Ogni rilievo che chiede una decisione porta la domanda in JSON `
      + 'con almeno due opzioni: con un rilievo «?» il file ha la domanda, con più rilievi un elenco, uno per rilievo nell\'ordine della critica. Non ho registrato niente.' };
  }
  if (d.length > conSegno.length) {
    return { ok: false, errore: `${d.length} ${d.length === 1 ? 'domanda' : 'domande'} per ${conSegno.length} ${conSegno.length === 1 ? 'rilievo' : 'rilievi'} col «?»: `
      + 'una domanda accompagna un rilievo che chiede una decisione. Segna col «?» il rilievo che la domanda decide, o togli la domanda. Non ho registrato niente.' };
  }
  // Se il lavoro si ferma lo decidono livello e segno (decisioneFerma), mai «blocca»: sul server cambierebbe la sorte
  // del rilievo, e la pulizia prima del verdetto, che legge solo il segno, toglierebbe le prove sbagliate (#1202.2).
  const conBlocca = conSegno.filter((x, k) => d[k] && Object.prototype.hasOwnProperty.call(d[k], 'blocca'));
  if (conBlocca.length) {
    const chi = `la domanda ${conBlocca.length === 1 ? `del rilievo ${conBlocca[0].n}` : `dei rilievi ${conBlocca.map((x) => x.n).join(', ')}`}`;
    return { ok: false, errore: `${VERIFIER_ROUND.bloccaSuUnRilievo(chi)} Non ho registrato niente.` };
  }
  conSegno.forEach((x, k) => { lista[x.n - 1].domanda = d[k]; });
  return { ok: true, findings: lista };
}

/** Lo sha intero della punta della cartella, '' se git non risponde. */
export function puntaDellaCartella() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().toLowerCase();
  } catch (_) {
    return '';
  }
}

// Il valore è quello che il server ha letto all'apertura e controlla alla consegna (`dalServer`, #2953.1): uno solo.
// main si scarica comunque, perché il controllo prima di spedire trovi quel commit. Senza il campo (server vecchio)
// vale main scaricato adesso; '' se non si scarica: la consegna allora chiede l'ultimo main, come prima di #2236.
export function mainAllaPresa(root = ROOT, main = MAIN_BRANCH, dalServer = undefined) {
  let scaricato = '';
  try {
    execFileSync('git', ['fetch', '--quiet', 'origin', refspecMain(main)], { cwd: root, stdio: 'ignore', timeout: 120000 });
    scaricato = execFileSync('git', ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${main}^{commit}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().toLowerCase();
  } catch (_) {
    scaricato = '';
  }
  if (typeof dalServer === 'string') return /^[0-9a-f]{40}$/i.test(dalServer) ? dalServer.toLowerCase() : '';
  return scaricato;
}

/** Il ramo non porta niente rispetto alla sua base con main (#1363): false anche se git non risponde. */
export function ramoSenzaModifiche(root = ROOT, main = MAIN_BRANCH) {
  try {
    execFileSync('git', ['diff', '--quiet', `refs/remotes/origin/${main}...HEAD`], { cwd: root, stdio: 'ignore' });
    return true;
  } catch (_) {
    return false;
  }
}

// Un lavoro server porta le sue modifiche nel diff del server: lì un'app senza modifiche non dice niente.
export function segnaRamoVuoto(bucket, ctx, { senzaModifiche = () => ramoSenzaModifiche() } = {}) {
  const ruolo = bucket && bucket.role;
  if ((ruolo === 'verifier' || ruolo === 'fixer') && ctx && !ctx.lavoroServer && senzaModifiche()) ctx.ramoVuoto = true;
  return ctx;
}

/**
 * `--ferma` da solo non ferma niente: è la domanda che blocca a fermare il lavoro, e
 * senza l'owner non saprebbe cosa decidere. Ritorna la frase che ferma, o ''. PURA.
 */
export function fermaSenzaDomanda(ferma, domanda) {
  if (!ferma || String(domanda || '').trim()) return '';
  return [
    '--ferma da solo non ferma niente: è la domanda che blocca (--domanda <file.json>) a fermare il lavoro, e non ho consegnato niente.',
    'Fermarsi chiama l\'owner, e senza la domanda non saprebbe cosa decidere: scrivila in JSON (titolo, almeno due opzioni con pro e contro, consiglio), poi rilancia con --domanda (--ferma puoi toglierlo).',
  ].join('\n');
}

/**
 * Il payload del verdetto L4, con la nota se c'è. PURA.
 *
 * Porta lo `sha` del commit CONTROLLATO, come il verdetto della verifica
 * funzionale: senza, l'esito è legato al solo nome del ramo — una firma su
 * «il documento nella cartella X» invece che su quella esatta versione — e
 * resta buono anche dopo che il contenuto è stato sostituito (feedback #485).
 * Il campo c'è sempre: un verdetto senza il commit controllato non si
 * distingue da uno dato su un contenuto qualunque.
 */
export function secauditPayload({ verdict, branch, testo, sha, motivi, tipo } = {}) {
  const p = { verdict: String(verdict || ''), branch: String(branch || ''), sha: String(sha || '') };
  if (String(testo || '').trim()) p.testo = String(testo).trim();
  if (Array.isArray(motivi) && motivi.length) p.motivi = motivi;
  if (tipo) p.bocciatura = String(tipo);
  return p;
}

/**
 * Un `pass` senza nota non si consegna: il server lo respingerebbe, e prima
 * ancora un «passato» senza cosa è stato guardato non si distingue da un
 * controllo mai fatto. Ritorna la frase che ferma, '' se si può consegnare.
 * Su `fail` la nota resta dovuta (è quello che l'owner legge per decidere),
 * ma senza il server mette una frase standard: non si ferma qui. PURA.
 */
export function secauditSenzaNota(verdict, testo) {
  if (verdict !== 'pass' || String(testo || '').trim()) return '';
  return [
    'Un «pass» senza nota non si registra: il server lo respinge, e un controllo passato senza dire cosa è stato guardato non si distingue da un controllo mai fatto.',
    'Scrivi un file .md con cosa hai controllato (i pattern cercati, le parti del diff lette) e cosa hai trovato, in breve e senza nomi di file o funzioni: è quello che l\'owner legge cliccando il pentagono in dashboard.',
    'Poi rilancia: node scripts/dispatch.mjs --record-secaudit <id> pass --nota <file.md>',
  ].join('\n');
}

// ─── Stato su disco ───────────────────────────────────────────────────────────

function stateFile(id) {
  return resolve(STATE_DIR, `${id}.json`);
}

export function readState(id) {
  const f = stateFile(id);
  if (!existsSync(f)) return null;
  try {
    const o = JSON.parse(readFileSync(f, 'utf8'));
    return o && typeof o === 'object' ? o : null;
  } catch (_) {
    return null;
  }
}

export function writeState(state) {
  if (!state || !state.id) throw new Error('writeState: stato senza id');
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(stateFile(state.id), JSON.stringify(state, null, 2) + '\n', 'utf8');
}

export function clearState(id) {
  const f = stateFile(id);
  if (existsSync(f)) rmSync(f, { force: true });
}
