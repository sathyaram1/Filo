// Come parte un agente del giro di lettura (#3042): legge testo non fidato, quindi niente credenziali di Filo, solo
// strumenti di lettura, nessuna modalità di permessi automatica, e una cartella temporanea come unico posto. Scrive
// solo parlando: il comando raccoglie i blocchi dalle sue risposte. Prove: tests/unit/giroAgente.test.mjs.

import { argomentiClaude } from '../orchestratore-locale.mjs';
import { STRUMENTI_DI_SOLA_LETTURA } from './sola-lettura.mjs';

// La stessa lista dell'agente che scrive le schede: niente shell, scrittura, rete, sotto-agenti.
export const STRUMENTI = STRUMENTI_DI_SOLA_LETTURA;
// dontAsk: quello che non è fra gli strumenti ammessi si nega da sé; `auto` e `bypassPermissions` no (#3042).
export const PERMESSI = 'dontAsk';

// L'ambiente dell'agente si costruisce per elenco: entra solo ciò che serve a far partire Claude Code e a uscire dal
// proxy. Biglietti, chiavi del manutentore e dell'owner, token di GitHub restano fuori anche se nascono domani.
const TIENI = new Set(['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'LC_CTYPE', 'TZ', 'TMPDIR', 'TEMP', 'TMP', 'TERM',
  'SYSTEMROOT', 'SystemRoot', 'WINDIR', 'COMSPEC', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PATHEXT',
  'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR',
  'CLAUDE_CODE_OAUTH_TOKEN', 'CLAUDE_CONFIG_DIR', 'ANTHROPIC_API_KEY', 'ANTHROPIC_BASE_URL']);
const PROXY = /^(https?|no|all)_proxy$/i;

/** L'ambiente dell'agente da quello di chi lancia: solo le voci dell'elenco. PURA. */
export function envAgente(env) {
  return Object.fromEntries(Object.entries(env || {}).filter(([k, v]) => typeof v === 'string' && (TIENI.has(k) || PROXY.test(k))));
}

/**
 * Gli argomenti di `claude -p` per un agente del giro: quelli di sola lettura dell'orchestratore, come l'agente delle
 * schede, senza cartelle in più. `flusso`: le risposte una per una, per raccogliere i blocchi. PURA.
 */
export function argomentiAgente({ model, nome, flusso = false }) {
  return argomentiClaude({ model, effort: '', nome, permessi: PERMESSI, strumenti: [...STRUMENTI], flusso });
}

/** Il testo di tutte le risposte dell'agente principale (non dei sotto-agenti) da un'uscita stream-json. PURA. */
export function testiDelFlusso(stdout) {
  const testi = [];
  for (const riga of String(stdout || '').split('\n')) {
    const t = riga.trim();
    if (!t.startsWith('{')) continue;
    let j;
    try { j = JSON.parse(t); } catch (_) { continue; }
    if (!j || j.type !== 'assistant' || j.parent_tool_use_id) continue;
    const contenuto = j.message && Array.isArray(j.message.content) ? j.message.content : [];
    for (const c of contenuto) if (c && c.type === 'text' && typeof c.text === 'string') testi.push(c.text);
  }
  return testi;
}

const NUMERO = '\\d{1,7}(?:\\.\\d{1,4})?';
const BLOCCO = new RegExp(`\`\`\`(scheda|domanda) #?(${NUMERO})[ \\t]*\\n([\\s\\S]*?)\\n\`\`\``, 'g');
const ESITO = /```esito[ \t]*\n([\s\S]*?)\n```/g;

const json = (s) => { try { return JSON.parse(s); } catch (_) { return undefined; } };

/**
 * I blocchi che l'agente ha scritto nelle risposte: ```scheda N```, ```domanda N```, ```esito```. Per numero vale
 * l'ultimo; un blocco che non è JSON vale null, così il comando lo dice. PURA. → { schede, domande, esito }
 */
export function blocchiDelGiro(testi) {
  const schede = new Map();
  const domande = new Map();
  let esito;
  for (const t of testi || []) {
    for (const m of String(t).matchAll(BLOCCO)) (m[1] === 'scheda' ? schede : domande).set(m[2], json(m[3]) ?? null);
    for (const m of String(t).matchAll(ESITO)) esito = json(m[1]) ?? null;
  }
  return { schede, domande, esito };
}

const DOPPIONI = /```doppioni[ \t]*\n([\s\S]*?)\n```/g;

/** Il blocco ```doppioni``` dell'agente dei doppioni (#3043): l'ultimo; undefined se non c'è, null se non è JSON. PURA. */
export function doppioniDelGiro(testi) {
  let out;
  for (const t of testi || []) for (const m of String(t).matchAll(DOPPIONI)) out = json(m[1]) ?? null;
  return out;
}

/** La risposta di un controllo di Haiku: l'ultima parola fra quelle ammesse sulla riga del suo numero. PURA. */
export function controlloDaRisposta(testo, numero, ammessi) {
  const righe = String(testo || '').split('\n').filter((r) => new RegExp(`(^|[^\\d.])#?${numero.replace('.', '\\.')}\\s*:`).test(r));
  for (const r of righe.reverse()) {
    const parole = ammessi.filter((a) => new RegExp(`\\b${a}\\b`).test(r));
    if (parole.length === 1) return parole[0];
  }
  return null;
}
