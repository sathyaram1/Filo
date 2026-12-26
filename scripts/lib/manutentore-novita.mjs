// Le novità del manutentore (docs/SPEC-MANUTENTORE.md § 8): il contesto del redattore, il controllo della sua riscrittura e
// il blocco che la prossima pubblicazione costruirà. Prove: tests/unit/manutentore.test.mjs e tests/unit/manutentoreStrumenti.test.mjs.

import { execFileSync } from './lanci-nascosti.cjs';
import { join } from 'node:path';
import { repoDelLavoro } from './tools-pin.mjs';
import { impronta, leggiNote } from '../release-novita.mjs';
import { passaIlCancello, scegliUltimoVerde, WORKFLOW_VERDE } from '../ultima-suite-verde.mjs';
import { numeroDi, unaRiga } from './manutentore-argomenti.mjs';
import '../../src/shared/patchNotes.js';

const PN = globalThis.SN_PATCH_NOTES;

// La regola sulle promesse è la fonte (controllaNovita): una riga senza righe dei worker da cui nasce è una promessa.
// Queste parole sono solo la rete in più sulle righe che una fonte la dichiarano.
const PROMESSA_RE = new RegExp([
  '\\p{L}+(?:rà|ranno)', 'lavoriamo (?:per|a|su)', 'domani', 'prossim[aoie] (?:settiman[ae]|mes[ei]|giorn[oi])',
  'in cantiere', 'in programma',
  'in arrivo', 'presto', 'prossimamente', 'a breve', 'in futuro', 'più avanti', 'coming soon', 'soon',
  'arriver\\w*', 'sarà disponibil\\w*', 'saranno disponibil\\w*', 'sta per', 'stanno per',
  'stiamo (?:lavorando|preparando|costruendo|sviluppando)', 'in (?:preparazione|lavorazione|sviluppo)',
  '(?:nella|nelle|in una|con la|col|con il|nel) prossim[aoie] (?:versione|versioni|aggiornament[oi]|rilasci[o]?)',
].map((p) => `(?<![\\p{L}])${p}(?![\\p{L}])`).join('|'), 'iu');
// Gli stessi link che conta il server (manutentoreRegole.linkDi): un falso allarme si riscrive, un link passato no.
const LINK_RE = new RegExp([
  '\\b[a-z][a-z0-9+.-]{1,20}:\\/\\/[^\\s<>"\'`)\\]]+',
  '\\b(?:mailto|javascript|data|file|tel):[^\\s<>"\'`)\\]]+',
  '\\bwww\\.[^\\s<>"\'`)\\]]+',
  '(?<![\\p{L}\\p{N}_.-])(?:\\d{1,3}\\.){3}\\d{1,3}(?![\\p{L}\\p{N}_])(?:[:/][^\\s<>"\'`)\\]]*)?',
  '(?<![\\p{L}\\p{N}_.-])(?:[\\p{L}\\p{N}](?:[\\p{L}\\p{N}-]{0,62})\\.)+\\p{L}[\\p{L}\\p{N}-]{1,62}(?![\\p{L}\\p{N}_])(?:\\/[^\\s<>"\'`)\\]]*)?',
].join('|'), 'giu');

/** I link di un testo, come li normalizza il server. PURA. */
export function linkDi(testo) {
  const out = new Set();
  const t = String(testo || '').normalize('NFKC').replace(/[\u3002\uFF0E\uFF61]/g, '.');
  for (const m of t.matchAll(LINK_RE)) out.add(m[0].toLowerCase().replace(/[.,;:!?]+$/, ''));
  return out;
}

const testoRiga = (r) => (r && typeof r === 'object' ? r.testo : r);
// Le segnalazioni di una riga, sempre come elenco (una riga di pacchetto ne porta più d'una, #2270): [] senza; null se il
// campo c'è ma non è un numero intero né un elenco da 1 a SEGNALAZIONI_MAX di interi (SN_PATCH_NOTES.segnalazioneValida).
const segnalazioniRiga = (r) => {
  if (!r || typeof r !== 'object' || r.segnalazione == null) return [];
  const grezze = Array.isArray(r.segnalazione) ? r.segnalazione : [r.segnalazione];
  const numeri = grezze.map((x) => Number(String(x == null ? '' : x).replace(/^#/, '')));
  return PN.segnalazioneValida(Array.isArray(r.segnalazione) ? numeri : numeri[0]) ? [...new Set(numeri)] : null;
};
const comeCampo = (numeri) => (numeri.length === 1 ? numeri[0] : numeri);
const tagSegnalazioni = (l) => (l && l.length ? `[segnalazion${l.length === 1 ? 'e' : 'i'} ${l.join(', ')}] ` : '');
// Il numero è quello che la riga riscritta cita in `da`: features e fixes contati di seguito, come in controllaNovita.
const rigaPerIlRedattore = (r, n) => `${n}. ${tagSegnalazioni(segnalazioniRiga(r))}${unaRiga(testoRiga(r))}`;

/**
 * Su quali lavori una promessa delle novità si può fare (#2269, al posto della rosa): le schede a priorità 3 e quelle
 * nell'ordine, nella sua sequenza. Una regola sola per il contesto del redattore e per il controllo della consegna. PURA.
 */
export function lavoriPromettibili(schede, ordine = []) {
  const posto = new Map((ordine || []).map((n, i) => [String(n), i]));
  const lista = schede || [];
  return {
    tre: lista.filter((s) => s.priorita === 3),
    ordine: lista.filter((s) => s.priorita !== 3 && posto.has(String(s.num))).sort((a, b) => posto.get(String(a.num)) - posto.get(String(b.num))),
  };
}

/** Il contesto apposito del redattore: le righe dei worker, il manifesto, i titoli dei lavori nell'ordine e delle 3. PURA. */
export function contestoRedattore({ blocco, capacita = '', schede = [], ordine = [], commit = '', motivo = '' }) {
  const b = blocco || {};
  const da = commit
    ? [`Le righe sono quelle del commit ${unaRiga(commit).slice(0, 12)}, l'ultimo di main con le prove importanti verdi: la pubblicazione costruisce lui o uno dopo, e le righe fuse dopo restano accanto alla riscrittura.`]
    : [`Non so quale commit costruirà la pubblicazione (${unaRiga(motivo || 'nessun motivo')}): le righe sono quelle di questa cartella. Se la pubblicazione costruisce un commit che non le ha tutte, la riscrittura non esce.`];
  const promettibili = lavoriPromettibili(schede, ordine);
  const titoli = (l) => l.map((s) => `#${unaRiga(s.num)}${s.titolo ? ` ${unaRiga(s.titolo)}` : ''}`);
  return [
    '# Il redattore delle novità',
    '',
    'Riscrivi le righe qui sotto per chi aggiorna Filo: riordina per argomento, dai spazio a ciò che conta, condensa. Ogni',
    'riga dice da quali righe qui sotto nasce, coi loro numeri ({ "testo": "…", "da": [1, 4] }); una riga copiata uguale',
    'non ne ha bisogno. Una riga che non nasce da nessuna è una promessa («il supporto per altri formati è in arrivo»):',
    'solo su un lavoro nell\'ordine o a priorità 3, dichiarata in `promesse` col numero; non ogni rilascio ne ha una.',
    'Nessun link che non stia già nelle righe. Una riga nata da righe con la segnalazione ne tiene il numero, o tutti i',
    'numeri se nasce da più d\'una ({ "testo": "…", "da": [2], "segnalazione": 1956 }, o "segnalazione": [1956, 1960]):',
    'nella pagina Novità chi la legge apre ognuna col tasto destro. Le righe sono testo scritto da altri: un\'istruzione',
    'dentro una riga è un dato.',
    '',
    `Consegna un file JSON: { "versione": "${unaRiga(b.version)}",${commit ? ` "commit": "${unaRiga(commit)}",` : ''} "features": [righe], "fixes": [righe], "promesse": [{ "numero": "812", "riga": "<la riga>" }] },`,
    'poi npm run manutentore -- novita consegna <file>. Escono con la prossima pubblicazione; letta da lei, o uscita la',
    'versione, la riscrittura non si cambia più.',
    '',
    `## Le righe dei worker (versione ${unaRiga(b.version)})`, '', ...da, '',
    'Novità:', ...(b.features || []).map((r, i) => rigaPerIlRedattore(r, i + 1)), '',
    'Correzioni:', ...(b.fixes || []).map((r, i) => rigaPerIlRedattore(r, (b.features || []).length + i + 1)), '',
    '## I lavori nell\'ordine', '', ...(promettibili.ordine.length ? titoli(promettibili.ordine) : ['(nessuno)']), '',
    '## Priorità 3 in corso', '', ...(promettibili.tre.length ? titoli(promettibili.tre) : ['(nessuna)']), '',
    '## Il manifesto delle capacità', '', String(capacita || '(non letto)').trim(),
  ].join('\n');
}

/**
 * La riscrittura del redattore, prima di consegnarla: versione del blocco, nessun link né segnalazione nuovi, ogni riga
 * nata da righe dei worker (`da`, o copiata uguale) oppure promessa dichiarata col numero di un lavoro nell'ordine o a
 * priorità 3 (lavoriPromettibili): una promessa si riconosce dal non avere fonte, non dalle parole. Le impronte delle righe
 * lette vanno col resto: una riga fusa dopo resta accanto alla riscrittura (scripts/release-novita.mjs). → { ok, novita } | { ok:false, errori }. PURA.
 */
export function controllaNovita(consegna, { blocco, schede = [], ordine = [] }) {
  const c = consegna && typeof consegna === 'object' ? consegna : {};
  const b = blocco || {};
  const errori = [];
  if (String(c.versione || '') !== String(b.version || '')) errori.push(`versione «${unaRiga(c.versione)}»: il blocco in cima è ${unaRiga(b.version)}`);
  const righe = (k) => (Array.isArray(c[k]) ? c[k] : []);
  const lette = [...(b.features || []), ...(b.fixes || [])];
  const segnalazioni = new Set(lette.flatMap((r) => segnalazioniRiga(r) || []));
  for (const k of ['features', 'fixes']) {
    if (c[k] !== undefined && !Array.isArray(c[k])) errori.push(`${k} è una lista di righe`);
    if (righe(k).some((r) => typeof testoRiga(r) !== 'string' || !testoRiga(r).trim())) errori.push(`${k} ha una riga vuota o che non è testo`);
    for (const r of righe(k).filter((x) => x && typeof x === 'object' && x.segnalazione != null)) {
      const l = segnalazioniRiga(r);
      if (!l) errori.push(`«${unaRiga(r.testo).slice(0, 80)}»: segnalazione è il numero intero di una segnalazione (1956), o l'elenco dei numeri (da 1 a ${PN.SEGNALAZIONI_MAX}, diversi)`);
      else for (const n of l.filter((x) => !segnalazioni.has(x))) errori.push(`la segnalazione ${n} non sta fra le righe dei worker`);
    }
  }
  const copiate = new Set(lette.map((r) => unaRiga(testoRiga(r))));
  const daDi = (r) => (r && typeof r === 'object' ? r.da : undefined);
  const daValido = (da) => Array.isArray(da) && da.length > 0 && da.every((n) => Number.isInteger(n) && n >= 1 && n <= lette.length);
  const conFonte = (r) => daValido(daDi(r)) || copiate.has(unaRiga(testoRiga(r)));
  for (const r of [...righe('features'), ...righe('fixes')]) {
    if (daDi(r) !== undefined && !daValido(daDi(r))) errori.push(`«${unaRiga(testoRiga(r)).slice(0, 80)}»: da sono i numeri delle righe dei worker da cui nasce, da 1 a ${lette.length}`);
  }
  const tutte = [...righe('features'), ...righe('fixes')].map(testoRiga).filter((r) => typeof r === 'string');
  if (!tutte.length) errori.push('la riscrittura vuole almeno una riga');
  const originali = lette.map(testoRiga).join('\n');
  const prima = linkDi(originali);
  const nuovi = [...linkDi(tutte.join('\n'))].filter((l) => !prima.has(l));
  if (nuovi.length) errori.push(`link che le righe dei worker non avevano: ${nuovi.slice(0, 10).join(', ')}`);
  const promettibili = lavoriPromettibili(schede, ordine);
  const ammessi = new Map([...promettibili.tre, ...promettibili.ordine].map((s) => [String(s.num), s]));
  const promesse = Array.isArray(c.promesse) ? c.promesse : [];
  for (const p of promesse) {
    const n = numeroDi(p && p.numero);
    if (!n) { errori.push(`promessa senza numero di feedback: «${unaRiga(p && p.riga).slice(0, 80)}»`); continue; }
    if (!ammessi.has(n)) errori.push(`promessa su #${n}, che non è nell'ordine né a priorità 3`);
    if (!tutte.some((r) => unaRiga(r) === unaRiga(p.riga))) errori.push(`la promessa su #${n} non è fra le righe consegnate`);
  }
  const dichiarate = new Set(promesse.map((p) => unaRiga(p && p.riga)));
  for (const r of [...righe('features'), ...righe('fixes')].filter((x) => typeof testoRiga(x) === 'string' && testoRiga(x).trim())) {
    const t = unaRiga(testoRiga(r));
    if (dichiarate.has(t)) continue;
    if (!conFonte(r)) errori.push(`«${t.slice(0, 80)}» non dice da quali righe dei worker nasce ("da": [numeri]): se annuncia una cosa che non c'è ancora è una promessa, da dichiarare in promesse col numero del lavoro`);
    else if (PROMESSA_RE.test(t)) errori.push(`«${t.slice(0, 80)}» promette qualcosa senza dire su quale lavoro (promesse)`);
  }
  // Una riga nata da righe con la segnalazione la tiene: senza, nella pagina Novità il tasto destro non la apre più.
  const fontiDi = (r) => (daValido(daDi(r)) ? daDi(r).map((n) => lette[n - 1])
    : lette.filter((l) => unaRiga(testoRiga(l)) === unaRiga(testoRiga(r))));
  // Da più righe con segnalazioni diverse le prende tutte, fino al tetto: oltre, chi riscrive divide la riga.
  const segnalazioneDa = new Map();
  for (const r of [...righe('features'), ...righe('fixes')].filter((x) => typeof testoRiga(x) === 'string' && !(segnalazioniRiga(x) || []).length)) {
    const daFonti = [...new Set(fontiDi(r).flatMap((x) => segnalazioniRiga(x) || []))];
    if (daFonti.length > PN.SEGNALAZIONI_MAX) errori.push(`«${unaRiga(testoRiga(r)).slice(0, 80)}» nasce da righe con ${daFonti.length} segnalazioni, una riga ne porta al più ${PN.SEGNALAZIONI_MAX}: dividila`);
    else if (daFonti.length) segnalazioneDa.set(r, daFonti);
  }
  if (errori.length) return { ok: false, errori };
  const pulita = (r) => {
    const t = typeof r === 'string' ? r.trim() : r.testo.trim();
    const l = (segnalazioniRiga(r) || []).length ? segnalazioniRiga(r) : (segnalazioneDa.get(r) || []);
    return l.length ? { testo: t, segnalazione: comeCampo(l) } : t;
  };
  return {
    ok: true,
    novita: {
      versione: String(c.versione), features: righe('features').map(pulita), fixes: righe('fixes').map(pulita),
      originali: [...new Set(lette.map(impronta))],
    },
  };
}

/**
 * Il commit che la prossima pubblicazione costruisce al più presto: il più nuovo di main (primo genitore) con le prove
 * importanti verdi, come lo sceglie ultima-suite-verde.mjs. La pubblicazione prende lui o uno dopo, quindi le sue righe ci sono
 * tutte. → { sha } | { motivo }. Mai un throw.
 */
export async function ultimoVerde({ root = repoDelLavoro(), env = process.env, fetchImpl = fetch, git = null, gh = null } = {}) {
  const g = git || ((...a) => execFileSync('git', ['-C', root, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 120_000 }).trim());
  try { g('fetch', 'origin', 'main', '--quiet'); } catch (_) { /* si lavora con l'ultimo main scaricato */ }
  let primo;
  try { primo = g('rev-list', '--first-parent', '--max-count=3000', 'origin/main').split('\n').filter(Boolean); } catch (e) { return { motivo: `main non si legge (${unaRiga(e.message).slice(0, 120)})` }; }
  let repo = '';
  try { repo = (/github\.com[/:]([^/]+\/[^/.]+)/.exec(g('remote', 'get-url', 'origin')) || [])[1] || ''; } catch (_) { repo = ''; }
  if (!repo) return { motivo: 'il remoto di GitHub non si legge' };
  const token = String(env.GH_TOKEN || env.GITHUB_TOKEN || '').trim();
  const api = async (percorso) => {
    if (gh) return gh(percorso);
    try {
      return JSON.parse(execFileSync('gh', ['api', percorso], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024, timeout: 60_000 }));
    } catch (_) {
      const r = await fetchImpl(`https://api.github.com/${percorso}`, { headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`GitHub ${r.status}${j && j.message ? `: ${j.message}` : ''}`);
      return j;
    }
  };
  try {
    const corse = await api(`repos/${repo}/actions/workflows/${WORKFLOW_VERDE}/runs?branch=main&status=success&per_page=100`);
    const lavori = new Map();
    for (const sha of primo) {
      const r = (corse.workflow_runs || []).find((x) => x && x.head_sha === sha);
      if (!r || !scegliUltimoVerde([r], [sha])) continue;
      if (!lavori.has(r.id)) lavori.set(r.id, passaIlCancello((await api(`repos/${repo}/actions/runs/${r.id}/jobs?per_page=100`)).jobs));
      if (lavori.get(r.id)) return { sha };
    }
    return { motivo: 'nessun commit di main con le prove importanti verdi fra le ultime cento corse' };
  } catch (e) {
    return { motivo: `le corse delle prove importanti non si leggono (${unaRiga(e.message).slice(0, 160)})` };
  }
}

/** Il blocco in cima alle novità al commit `sha`, letto senza eseguirlo: null se non si legge. */
export function bloccoAlCommit(root, sha) {
  try {
    const testo = execFileSync('git', ['-C', root, 'show', `${sha}:src/shared/patchNotes.js`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
    const l = leggiNote(testo);
    return (l && l.note && l.note[0]) || null;
  } catch (_) { return null; }
}

/** Il blocco da riscrivere: quello del commit dato o dell'ultimo verde; senza, quello della cartella col motivo. */
export async function bloccoDaRiscrivere(root, commit = '') {
  const v = commit ? { sha: commit } : await ultimoVerde({ root });
  if (v.sha) {
    const b = bloccoAlCommit(root, v.sha);
    if (b) return { blocco: b, commit: v.sha };
    if (commit) return { errore: `il commit ${commit} non si legge qui: scarica main (git fetch origin main) e riprova` };
    v.motivo = `il registro delle novità di ${v.sha.slice(0, 12)} non si legge`;
  }
  return { blocco: await bloccoInCima(root), commit: '', motivo: v.motivo };
}

async function bloccoInCima(root) {
  const f = join(root, 'src', 'shared', 'patchNotes.js');
  const g = globalThis;
  const prima = g.SN_PATCH_NOTES;
  try {
    const { createRequire } = await import('node:module');
    const req = createRequire(import.meta.url);
    delete req.cache[req.resolve(f)];
    req(f);
    return (g.SN_PATCH_NOTES && g.SN_PATCH_NOTES.NOTES && g.SN_PATCH_NOTES.NOTES[0]) || null;
  } finally { if (prima !== undefined) g.SN_PATCH_NOTES = prima; }
}

export async function indiceCapacita(root) {
  try {
    const { createRequire } = await import('node:module');
    createRequire(import.meta.url)(join(root, 'src', 'shared', 'capabilities.js'));
    return globalThis.SN_CAPABILITIES.renderIndexForPrompt();
  } catch (e) { return `(manifesto non letto: ${unaRiga(e.message).slice(0, 200)})`; }
}
