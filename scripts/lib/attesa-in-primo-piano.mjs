// Il gancio PreToolUse di Bash, PowerShell e Agent (#3055): rifiuta le attese in primo piano che tengono il turno fermo
// oltre la vita della cache (timeout oltre il tetto, attesa scritta nella shell, aspetta ripetuto nella chiamata o nel
// messaggio). Non esce mai diverso da 0. Regole: tests/unit/attesaInPrimoPiano.test.mjs; il gancio è .claude/hooks/attesa-in-primo-piano.sh.

import { closeSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Il tetto di una chiamata bloccante (#2793): oltre, il turno che segue rischia di trovare la cache scaduta. Il
// rapporto di fine sessione misura le attese con lo stesso numero.
export const ATTESA_BLOCCANTE_MAX_S = 270;
export const STRUMENTI_SHELL = Object.freeze(['Bash', 'PowerShell']);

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
    + 'intero (#3247). Lancia l\'aspetta da solo, una volta per chiamata (niente ||, ; o cicli che lo rilanciano): se '
    + 'esce 5, rilancialo nella chiamata dopo, ed è quel turno a tenere viva la cache.';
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

/** La risposta del gancio a una chiamata, o null se passa. PURA. */
export function decidiAttesa(input) {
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
  return ripetuto ? nega(motivoAspettaRipetuto(ripetuto)) : null;
}

const isMain = resolve(process.argv[1] || '') === resolve(fileURLToPath(import.meta.url));
if (isMain) {
  let input = null;
  try { input = JSON.parse(readFileSync(0, 'utf8') || '{}'); } catch (_) { input = null; }
  const esito = decidiAttesa(input);
  if (esito) process.stdout.write(JSON.stringify(esito));
}
