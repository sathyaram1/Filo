// Le voci della prima richiesta di una sessione, lette dal suo transcript, e il loro conto in token.
// Il conteggio lo passa chi chiama (`conta`, vedi scripts/prima-richiesta.mjs): qui non si lancia niente.
// Metodo e misure: patterns/la-prima-richiesta-si-misura-strumento-per-strumento.md

import { rigaSintetica } from '../session-report.mjs';
import { CORNICI, PROMEMORIA, ambiente, firme } from './prima-richiesta-cornici.mjs';

export const GRUPPI = Object.freeze({
  sistema: 'Istruzioni di sistema',
  nativi: 'Strumenti nativi',
  mcp: 'Strumenti dei server MCP',
  differiti: 'Nomi degli strumenti differiti',
  istruzioni: 'CLAUDE.md e i suoi import',
  skill: 'Elenco delle skill',
  promemoria: 'Promemoria iniettati',
  compito: 'Compito di chi lancia',
  agenti: 'Definizioni dei sotto-agenti',
});

const righe = (xs) => (Array.isArray(xs) ? xs : []).join('\n');
const testoUtente = (c) => (typeof c === 'string' ? c : (Array.isArray(c) ? c : []).filter((b) => b && b.type === 'text').map((b) => b.text).join('\n'));

/** Le skill dell'elenco, divise per chi le porta: ogni voce comincia con «- nome:» e può stare su più righe. PURA. */
function vociSkill(a, delRepo) {
  const nomi = Array.isArray(a.names) ? a.names : [];
  const pezzi = String(a.content || '').split(/\n(?=- )/);
  const per = new Map();
  let ultima = '';
  for (const p of pezzi) {
    // Una riga che comincia con «- » dentro una descrizione non è una skill: resta con la sua.
    const nome = nomi.find((n) => p.startsWith(`- ${n}:`) || p.startsWith(`- ${n} (`));
    if (nome) ultima = nome.startsWith('anthropic-skills:') ? "dell'account Claude (anthropic-skills)" : delRepo.includes(nome) ? 'del repo' : 'di Claude Code';
    if (!per.has(ultima)) per.set(ultima, []);
    per.get(ultima).push(p);
  }
  return [...per].map(([chi, ps]) => ({ gruppo: 'skill', nome: chi || '(senza nome)', testo: ps.join('\n') }));
}

/** Un allegato del transcript nelle sue voci; un tipo sconosciuto diventa un promemoria col suo testo, mai silenzio. PURA. */
function vociAllegato(a, delRepo) {
  switch (a.type) {
    // Le misura chi le chiama a parte, o non arrivano al modello.
    case 'prompt_snapshot': case 'credential_org': case 'hook_success': return [];
    case 'deferred_tools_delta': return [{ gruppo: 'differiti', nome: 'elenco dei nomi', testo: CORNICI[a.type] + righe(a.addedLines) }];
    case 'skill_listing': return [...vociSkill(a, delRepo), { gruppo: 'skill', nome: '(intestazione)', testo: PROMEMORIA(CORNICI[a.type]) }];
    case 'instructions': return [
      ...(a.files || []).map((f) => ({ gruppo: 'istruzioni', nome: String(f.path || '').split(/[\\/]/).pop(), testo: `Contents of ${f.path} (project instructions, checked into the codebase):\n\n${f.content || ''}` })),
      { gruppo: 'istruzioni', nome: '(intestazione)', testo: PROMEMORIA(CORNICI[a.type]) },
    ];
    case 'agent_listing_delta': {
      const diClaude = (r) => (a.builtInTypes || []).some((n) => r.startsWith(`- ${n}:`));
      const xs = a.addedLines || [];
      return [
        { gruppo: 'agenti', nome: 'di Claude Code', testo: CORNICI[a.type] + xs.filter(diClaude).join('\n') + (a.showConcurrencyNote ? CORNICI.agent_listing_coda : '') },
        { gruppo: 'agenti', nome: 'del repo', testo: xs.filter((r) => !diClaude(r)).join('\n') },
      ].filter((v) => v.testo);
    }
    case 'mcp_instructions_delta': return (a.addedBlocks || []).map((b, i) => ({ gruppo: 'mcp', nome: `istruzioni del server ${(a.addedNames || [])[i] || '?'}`, testo: (i ? '' : CORNICI[a.type]) + b }));
    case 'environment': return [{ gruppo: 'promemoria', nome: a.type, testo: ambiente(a.snapshot) }];
    case 'remote_session_change': return [{ gruppo: 'promemoria', nome: a.type, testo: PROMEMORIA(firme(a)) }];
    default: {
      const { type, ...resto } = a;
      const testo = typeof a.text === 'string' ? a.text : typeof a.content === 'string' ? a.content : JSON.stringify(resto);
      return testo && testo !== '{}' ? [{ gruppo: 'promemoria', nome: type, testo: PROMEMORIA((CORNICI[type] || '') + testo) }] : [];
    }
  }
}

/**
 * Le voci della prima richiesta e quelle che arrivano solo con la seconda (l'elenco degli agenti e le istruzioni dei
 * server MCP: da lì si pagano a ogni turno come le altre). `delRepo`: i nomi delle skill del repo. PURA.
 * @returns {{ versione: string, modello: string, totale: number, dopo: number, prima: object[], seconda: object[], strumenti: object[], senzaStrumenti: boolean }}
 */
export function vociDellaPrima(linee, { delRepo = [] } = {}) {
  const out = { versione: '', modello: '', totale: 0, dopo: 0, prima: [], seconda: [], strumenti: [], senzaStrumenti: false };
  const ids = [];
  let snapshot = null;
  for (const l of linee) {
    let e;
    try { e = JSON.parse(l); } catch (_) { continue; }
    if (!e || typeof e !== 'object') continue;
    if (!out.versione && e.version) out.versione = String(e.version);
    const msg = e.message;
    if (e.type === 'assistant' && msg && msg.usage && !rigaSintetica(msg)) {
      if (!ids.includes(msg.id)) ids.push(msg.id);
      if (ids.length > 2) break;
      const u = msg.usage;
      const tot = (Number(u.input_tokens) || 0) + (Number(u.cache_creation_input_tokens) || 0) + (Number(u.cache_read_input_tokens) || 0);
      if (ids.length === 1) { out.totale = tot; out.modello = String(msg.model || ''); } else out.dopo = tot;
      continue;
    }
    if (ids.length > 1) continue;
    const dove = ids.length ? out.seconda : out.prima;
    if (e.attachment) {
      // Claude Code scrive gli strumenti nello snapshot che segue la prima risposta: sono quelli della prima richiesta.
      if (e.attachment.type === 'prompt_snapshot' && (!snapshot || (!snapshot.tools && e.attachment.tools))) snapshot = e.attachment;
      dove.push(...vociAllegato(e.attachment, delRepo));
    } else if (e.type === 'user' && msg && !ids.length) {
      const testo = testoUtente(msg.content);
      if (testo) dove.push({ gruppo: e.isMeta ? 'promemoria' : 'compito', nome: e.isMeta ? 'messaggio di servizio' : 'prompt', testo });
    }
  }
  if (snapshot) {
    const parti = (snapshot.systemPrompt || []).filter((p) => p !== '__SYSTEM_PROMPT_DYNAMIC_BOUNDARY__');
    out.prima.unshift({ gruppo: 'sistema', nome: 'prompt di sistema e definizione del ruolo', testo: [snapshot.cliPrefix, ...parti].filter(Boolean).join('\n\n') });
    out.strumenti = snapshot.tools || [];
  }
  out.senzaStrumenti = !out.strumenti.length;
  return out;
}

/**
 * Il conto: `conta({ testo })` e `conta({ strumenti })` tornano i token della prima richiesta di una sessione annidata con
 * quel testo o quelle definizioni. Il preambolo degli strumenti si paga una volta sola: si ricava dalla somma dei
 * singoli contro tutti insieme, e sta in una voce sua.
 */
export async function misuraVoci(v, conta) {
  const vuoto = await conta({});
  const testi = async (voci) => Promise.all(voci.map(async (x) => ({ gruppo: x.gruppo, nome: x.nome, caratteri: x.testo.length, token: (await conta({ testo: x.testo })) - vuoto })));
  const [prima, seconda, singoli, tutti] = await Promise.all([
    testi(v.prima), testi(v.seconda),
    Promise.all(v.strumenti.map((s) => conta({ strumenti: [s] }))),
    v.strumenti.length ? conta({ strumenti: v.strumenti }) : vuoto,
  ]);
  const n = singoli.length;
  const pre = n > 1 ? Math.round((singoli.reduce((t, x) => t + x - vuoto, 0) - (tutti - vuoto)) / (n - 1)) : 0;
  const strumenti = v.strumenti.map((s, i) => ({
    gruppo: s.server ? 'mcp' : 'nativi', nome: s.name, ...(s.server ? { server: s.server } : {}), caratteri: JSON.stringify(s.schema || {}).length, token: singoli[i] - vuoto - pre,
  }));
  if (n > 1) strumenti.push({ gruppo: 'nativi', nome: '(preambolo degli strumenti)', caratteri: 0, token: pre });
  const voci = [...prima, ...strumenti];
  const somma = voci.reduce((t, x) => t + x.token, 0);
  return { versione: v.versione, modello: v.modello, totale: v.totale, dopo: v.dopo, somma, scarto: v.totale ? (somma - v.totale) / v.totale : NaN, voci, seconda };
}

/** La tabella in Markdown, dal gruppo più pesante; `scarto` è la prova che le voci ci sono tutte. PURA. */
export function tabella(m) {
  const pct = (n) => (m.totale ? `${(100 * n / m.totale).toFixed(1)}%` : '-');
  const gruppi = new Map();
  for (const x of m.voci) gruppi.set(x.gruppo, [...(gruppi.get(x.gruppo) || []), x]);
  const somma = (xs) => xs.reduce((t, x) => t + x.token, 0);
  const riga = (x, dentro) => `| ${dentro}${x.nome}${x.server ? ` [${x.server}]` : ''} | ${x.token} | ${pct(x.token)} |`;
  const out = [
    `Prima richiesta ${m.totale} token (rapporto), somma delle voci ${m.somma}, scarto ${Number.isFinite(m.scarto) ? `${(100 * m.scarto).toFixed(1)}%` : '-'} · ${m.modello} · Claude Code ${m.versione}`,
    '', '| Voce | Token | Quota |', '|---|---|---|',
  ];
  for (const [g, xs] of [...gruppi].sort((a, b) => somma(b[1]) - somma(a[1]))) {
    out.push(`| **${GRUPPI[g]}** | ${somma(xs)} | ${pct(somma(xs))} |`);
    if (xs.length > 1) out.push(...xs.slice().sort((a, b) => b.token - a.token).map((x) => riga(x, '· ')));
  }
  if (m.seconda.length) {
    out.push('', `Dalla seconda richiesta (${m.dopo} token in tutto) si aggiungono, e restano a ogni turno:`, '', '| Voce | Token | Quota |', '|---|---|---|');
    out.push(...m.seconda.slice().sort((a, b) => b.token - a.token).map((x) => riga({ ...x, nome: `${GRUPPI[x.gruppo]}: ${x.nome}` }, '')));
  }
  return out.join('\n');
}
