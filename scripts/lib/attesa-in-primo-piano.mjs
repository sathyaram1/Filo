// Il gancio PreToolUse di Bash, PowerShell e Agent (#3055): rifiuta le attese in primo piano che tengono il turno fermo
// oltre la vita della cache (timeout oltre il tetto, attesa scritta nella shell, aspetta ripetuto nella chiamata o nel
// messaggio). Non esce mai diverso da 0. Regole: tests/unit/attesaInPrimoPiano.test.mjs; il gancio è .claude/hooks/attesa-in-primo-piano.sh.

import { closeSync, fstatSync, openSync, readdirSync, readFileSync, readSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Il tetto di una chiamata bloccante (#2793): oltre, il turno che segue rischia di trovare la cache scaduta. Il
// rapporto di fine sessione misura le attese con lo stesso numero.
export const ATTESA_BLOCCANTE_MAX_S = 270;
export const STRUMENTI_SHELL = Object.freeze(['Bash', 'PowerShell']);

// Il timeout di una chiamata Bash lanciata senza dirlo: le sessioni delle routine lo alzano al tetto (AMBIENTE in
// orchestratore-cieco.mjs), così un'attesa di quattro minuti non finisce in sottofondo a due (#4474).
export const TIMEOUT_DI_SERIE = 'BASH_DEFAULT_TIMEOUT_MS';
export const FETTA_MS = 240 * 1000;
export const FETTA_SENZA_TIMEOUT_MS = 90 * 1000;

/** Quanto dura una chiamata di aspetta o di veglia: la fetta corta dove il timeout alzato non è arrivato. PURA. */
export function fettaAttesa(env = process.env) {
  return Number(env[TIMEOUT_DI_SERIE]) >= ATTESA_BLOCCANTE_MAX_S * 1000 ? FETTA_MS : FETTA_SENZA_TIMEOUT_MS;
}

const STRADA = 'Un comando lungo va in sottofondo (run_in_background: true, col timeout sulla sua durata vera): la fine '
  + 'te la annuncia l\'harness. Se resta solo da aspettare, in una routine l\'attesa è il comando aspetta del canale col '
  + 'tuo biglietto, che esce da sé entro il timeout predefinito; per aspettare una condizione c\'è Monitor.';

/** Il perché del rifiuto di un timeout oltre il tetto. PURA. */
export function motivoRifiuto(ms) {
  const tetto = ATTESA_BLOCCANTE_MAX_S * 1000;
  return `Chiamata rifiutata: in primo piano il timeout non va oltre ${tetto} (qui ${ms}). Un'attesa più lunga fa `
    + `scadere la cache, e il turno dopo riscrive il contesto intero (#2793, #3055). ${STRADA} Un comando breve `
    + `rilancialo senza timeout, o con uno entro ${tetto}.`;
}

/** Il perché del rifiuto di un'attesa scritta nella shell. PURA. */
export function motivoAttesaScritta(cosa) {
  return `Chiamata rifiutata: ${cosa} in primo piano è un'attesa scritta nella shell. In cloud chiede un permesso che `
    + `nessuno approva e il turno resta fermo in silenzio (#1685, #3055). ${STRADA}`;
}

// Le parti fra apici sono testo, non comandi: un `sleep` dentro un echo o un node -e non è un'attesa.
const SENZA_APICI = (s) => s.replace(/'[^']*'/g, "''").replace(/"(?:[^"\\]|\\.)*"/g, '""');
// Le parole che aprono un pezzo di comando senza esserne il programma.
const APERTURE = new Set(['do', 'then', 'else', '{', '(', '!', 'time', 'exec', 'command', 'builtin', 'nohup']);

/** L'attesa scritta nel comando, come la dice il rifiuto, o '' se non ce n'è. PURA. */
export function attesaScritta(comando) {
  const pezzi = SENZA_APICI(String(comando || '')).split(/&&|\|\||[;|\n&]/);
  for (const pezzo of pezzi) {
    const parole = pezzo.trim().split(/\s+/).filter(Boolean);
    while (parole.length && APERTURE.has(parole[0])) parole.shift();
    const primo = String(parole[0] || '').toLowerCase().replace(/^.*\//, '');
    if (primo === 'sleep' || primo === 'start-sleep') return `«${parole[0]}»`;
    if (primo === 'tail' && parole.some((p) => /^--pid(=|$)/.test(p))) return '«tail --pid»';
    if (primo === 'timeout' && parole.slice(1).some((p) => /^(ba|z|da)?sh$/.test(p.replace(/^.*\//, '')))) return '«timeout … sh -c»';
  }
  return '';
}

// Un sotto-agente in primo piano tiene fermo chi lo lancia finché torna, senza tetto: uno lanciato per aspettare è
// un'attesa oltre la cache che nessun timeout ferma (#3165).
export const STRUMENTI_AGENTE = Object.freeze(['Agent', 'Task']);
const DESCRIZIONE_ATTESA = /(?:^|[^\p{L}])(?:wait|await|poll|aspett|attend)/iu;
const ASPETTA_DEL_CANALE = /routine-channel\.mjs["']?\s+aspetta\b/;

/** Quante volte il comando lancia l'aspetta del canale. PURA. */
export function aspettaNelComando(comando) {
  return (String(comando || '').match(new RegExp(ASPETTA_DEL_CANALE.source, 'g')) || []).length;
}

// Il percorso dell'aspetta sta fra virgolette, quindi si conta sul comando intero; il ciclo si cerca senza apici.
const CICLO = /(?:^|[\s;&|({])(?:while|until|for|foreach)\b/i;

/**
 * Un aspetta del canale ripetuto nella stessa chiamata, come lo dice il rifiuto, o '' se non c'è: ognuno esce da sé
 * entro la sua fetta, ma due di fila o uno in un ciclo sommano le fette oltre il tetto (#3247: 401 s, mai spostate). PURA.
 */
export function aspettaRipetuto(comando) {
  const n = aspettaNelComando(comando);
  if (n > 1) return `${n} comandi aspetta`;
  if (n === 1 && CICLO.test(SENZA_APICI(String(comando)))) return 'un comando aspetta in un ciclo';
  return '';
}

/** Il perché del rifiuto di un aspetta ripetuto nella stessa chiamata. PURA. */
export function motivoAspettaRipetuto(cosa) {
  return `Chiamata rifiutata: ${cosa} nella stessa chiamata. Ognuno aspetta fino alla sua fetta, che sta sotto il tetto `
    + `di ${ATTESA_BLOCCANTE_MAX_S} s; ripetuti si sommano oltre, la cache scade e il turno dopo riscrive il contesto `
    + 'intero (#3247). Lancia l\'aspetta da solo, una volta per chiamata (niente ||, ; o cicli che lo rilanciano) e una '
    + 'per messaggio: se esce 5, rilancialo nel turno dopo, ed è quel turno a tenere viva la cache.';
}

// Quanto del transcript si legge, dalla coda: il messaggio della chiamata in corso sta in fondo, e il file intero di
// una sessione lunga pesa decine di MB a ogni aspetta.
export const CODA_TRANSCRIPT_BYTE = 4 * 1024 * 1024;

/** La coda di un file di testo dall'inizio di una riga, o '' se non si legge. */
export function codaDelFile(percorso, byte = CODA_TRANSCRIPT_BYTE) {
  let fd = -1;
  try {
    fd = openSync(percorso, 'r');
    const { size } = fstatSync(fd);
    const da = Math.max(0, size - byte);
    const buf = Buffer.alloc(size - da);
    readSync(fd, buf, 0, buf.length, da);
    const testo = buf.toString('utf8');
    return da > 0 ? testo.slice(testo.indexOf('\n') + 1) : testo;
  } catch (_) {
    return '';
  } finally {
    if (fd >= 0) try { closeSync(fd); } catch (_) { /* già chiuso */ }
  }
}

const cartellaSottoAgenti = (tp) => join(dirname(tp), basename(tp, '.jsonl'), 'subagents');

/**
 * I transcript dove cercare la chiamata, dal più probabile: le chiamate di un sotto-agente non stanno in quello della
 * sessione ma in `<sessione>/subagents/agent-<id>.jsonl`. PURA.
 */
export function transcriptDaLeggere(input) {
  const i = input && typeof input === 'object' ? input : {};
  const tp = typeof i.transcript_path === 'string' ? i.transcript_path : '';
  const agente = typeof i.agent_id === 'string' && /^[\w-]{1,80}$/.test(i.agent_id) ? i.agent_id : '';
  const out = [];
  if (typeof i.agent_transcript_path === 'string' && i.agent_transcript_path) out.push(i.agent_transcript_path);
  if (tp && agente) out.push(join(cartellaSottoAgenti(tp), `agent-${agente}.jsonl`));
  if (tp) out.push(tp);
  return [...new Set(out)];
}

// Senza agent_id nell'input la chiamata di un sotto-agente sta in uno dei transcript scritti per ultimi.
export const SOTTO_AGENTI_DA_GUARDARE = 8;

/** I transcript dei sotto-agenti della sessione, dal più recente, o [] se non ce ne sono. */
export function sottoAgentiRecenti(input) {
  const tp = input && typeof input.transcript_path === 'string' ? input.transcript_path : '';
  if (!tp) return [];
  try {
    const dir = cartellaSottoAgenti(tp);
    return readdirSync(dir).filter((f) => /^agent-[\w-]+\.jsonl$/.test(f)).map((f) => join(dir, f))
      .map((f) => ({ f, ms: statSync(f).mtimeMs })).sort((a, b) => b.ms - a.ms).slice(0, SOTTO_AGENTI_DA_GUARDARE).map((x) => x.f);
  } catch (_) {
    return [];
  }
}

const aspettaInPrimoPiano = (b) => !!(b && b.type === 'tool_use' && STRUMENTI_SHELL.includes(b.name) && b.input
  && typeof b.input === 'object' && b.input.run_in_background !== true && b.input.run_in_background !== 'true'
  && aspettaNelComando(b.input.command) > 0);

/**
 * Gli id delle chiamate aspetta in primo piano del messaggio dell'assistente che contiene `idChiamata` (stesso
 * message.id: Claude Code scrive un blocco per riga), in ordine, o null se il testo non ha quella chiamata. PURA.
 */
export function aspettaDelMessaggio(testo, idChiamata) {
  if (!idChiamata || typeof testo !== 'string' || !testo.includes(idChiamata)) return null;
  const leggi = (r) => { try { return JSON.parse(r); } catch (_) { return null; } };
  const blocchi = (e) => (e && e.type === 'assistant' && e.message && Array.isArray(e.message.content) ? e.message.content : []);
  const righe = testo.split('\n');
  let casa = null;
  for (const r of righe) {
    if (!r.includes(idChiamata)) continue;
    const e = leggi(r);
    if (blocchi(e).some((b) => b && b.type === 'tool_use' && b.id === idChiamata)) { casa = e; break; }
  }
  if (!casa) return null;
  const idMessaggio = typeof casa.message.id === 'string' ? casa.message.id : '';
  const ids = [];
  const raccogli = (e) => { for (const b of blocchi(e)) if (aspettaInPrimoPiano(b) && !ids.includes(b.id)) ids.push(b.id); };
  if (!idMessaggio) raccogli(casa);
  else for (const r of righe) if (r.includes(idMessaggio)) { const e = leggi(r); if (e && e.message && e.message.id === idMessaggio) raccogli(e); }
  return ids;
}

/**
 * Se la chiamata è un aspetta che nel suo messaggio ne segue un altro: { posizione, totale }, o null. Il primo passa:
 * le chiamate di un messaggio girano una dopo l'altra, e da solo sta sotto il tetto (#3262).
 */
export function aspettaNelMessaggio(input, leggi = codaDelFile, elenca = sottoAgentiRecenti) {
  const id = input && typeof input.tool_use_id === 'string' ? input.tool_use_id : '';
  if (!id) return null;
  const visti = new Set();
  for (const percorso of [...transcriptDaLeggere(input), ...elenca(input)]) {
    if (visti.has(percorso)) continue;
    visti.add(percorso);
    const ids = aspettaDelMessaggio(leggi(percorso), id);
    if (!ids) continue;
    const posizione = ids.indexOf(id) + 1;
    return posizione > 1 ? { posizione, totale: ids.length } : null;
  }
  return null;
}

/** Il perché del rifiuto di un aspetta che ne segue un altro nello stesso messaggio. PURA. */
export function motivoAspettaNelMessaggio({ posizione, totale }) {
  return `Chiamata rifiutata: è l'aspetta numero ${posizione} dei ${totale} dello stesso messaggio. Le chiamate di un `
    + 'messaggio girano una dopo l\'altra e il turno resta fermo per la somma delle loro attese, oltre la vita della '
    + `cache (#3262). Un aspetta per messaggio, senza altri aspetta accanto: se il primo è uscito 5, rilancialo da solo `
    + 'nel turno dopo.';
}

/** Se la chiamata di un sotto-agente è un'attesa: dalla descrizione o dal comando aspetta nel compito. PURA. */
export function agenteCheAspetta(ti) {
  const t = ti && typeof ti === 'object' ? ti : {};
  return DESCRIZIONE_ATTESA.test(String(t.description || '')) || ASPETTA_DEL_CANALE.test(String(t.prompt || ''));
}

/** Il perché del rifiuto di un sotto-agente lanciato per aspettare. PURA. */
export function motivoAgenteCheAspetta() {
  return 'Chiamata rifiutata: un sotto-agente in primo piano che aspetta tiene fermo il tuo turno per tutta l\'attesa, '
    + 'senza tetto, e oltre i cinque minuti la cache scade (#2793, #3165). L\'attesa la fai tu: ' + STRADA
    + ' Se dopo l\'attesa serve un sotto-agente, lancialo allora.';
}

/** La risposta del gancio a una chiamata, o null se passa. PURA, salvo `leggi` (la coda di un transcript). */
export function decidiAttesa(input, { leggi = codaDelFile } = {}) {
  if (!input || typeof input !== 'object') return null;
  const agente = STRUMENTI_AGENTE.includes(input.tool_name);
  if (!agente && !STRUMENTI_SHELL.includes(input.tool_name)) return null;
  const ti = input.tool_input && typeof input.tool_input === 'object' ? input.tool_input : {};
  if (ti.run_in_background === true || ti.run_in_background === 'true') return null;
  const nega = (motivo) => ({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: motivo } });
  if (agente) return agenteCheAspetta(ti) ? nega(motivoAgenteCheAspetta()) : null;
  const ms = Number(ti.timeout);
  if (Number.isFinite(ms) && ms > ATTESA_BLOCCANTE_MAX_S * 1000) return nega(motivoRifiuto(ms));
  const scritta = attesaScritta(ti.command);
  if (scritta) return nega(motivoAttesaScritta(scritta));
  const ripetuto = aspettaRipetuto(ti.command);
  if (ripetuto) return nega(motivoAspettaRipetuto(ripetuto));
  const nelMessaggio = aspettaNelComando(ti.command) ? aspettaNelMessaggio(input, leggi) : null;
  return nelMessaggio ? nega(motivoAspettaNelMessaggio(nelMessaggio)) : null;
}

const isMain = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  let input = null;
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch (_) { input = null; }
  const esito = decidiAttesa(input);
  if (esito) process.stdout.write(JSON.stringify(esito));
}
