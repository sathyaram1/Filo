// Annulla le corse del cancello (unit-fusione.yml) che nessun lavoro aspetta più (#3007), nell'azione che il server
// accende con l'elenco: il suo token ha Actions in sola lettura. Tocca solo corse vive di quel workflow accese dal
// server, e non fa girare codice di nessun ramo. Sentinella: tests/unit/annullaCorseAzione.test.mjs.

import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const WORKFLOW = '.github/workflows/unit-fusione.yml';
export const EVENTO = 'repository_dispatch';
// Il server ne manda al più tante per corsa (unitFusione.js, CORSE_PER_ANNULLO): oltre si dice, non si taglia in silenzio.
export const MAX_CORSE = 10;
// Una corsa in coda si annulla in pochi secondi; dopo, il force-cancel di GitHub per quelle che non rispondono.
export const CONTROLLI = 6;
export const PAUSA_MS = 5000;
const ID = /^[1-9][0-9]{0,19}$/;

/** I numeri delle corse dal testo del server, senza doppioni; il resto è detto. PURA. */
export function corseDa(testo) {
  const ids = [];
  const scartati = [];
  for (const t of String(testo || '').split(/[\s,]+/).filter(Boolean)) {
    if (!ID.test(t)) scartati.push(`${t.slice(0, 30)}: non è il numero di una corsa`);
    else if (ids.includes(t)) continue;
    else if (ids.length >= MAX_CORSE) scartati.push(`${t}: oltre le ${MAX_CORSE} di un giro, la riprende il prossimo`);
    else ids.push(t);
  }
  return { ids, scartati };
}

/** Solo le corse del cancello: un numero sbagliato non annulla la suite o una pubblicazione. PURA. */
export function delCancello(run) {
  const r = run && typeof run === 'object' ? run : {};
  if (String(r.path || '') !== WORKFLOW) return { ok: false, motivo: `è di ${String(r.path || '?').slice(0, 80)}` };
  if (String(r.event || '') !== EVENTO) return { ok: false, motivo: `accesa da ${String(r.event || '?').slice(0, 40)}` };
  return { ok: true };
}

/** Le chiamate a GitHub col token della corsa. */
export function apiDi({ token, repo, base = 'https://api.github.com', fetchImpl = fetch } = {}) {
  return async (metodo, percorso) => {
    const res = await fetchImpl(`${base}/repos/${repo}/${percorso}`, {
      method: metodo,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    let json = null;
    try { json = await res.json(); } catch (_) { /* 202 senza corpo */ }
    return { status: res.status, json };
  };
}

/**
 * Una corsa: annullata, già finita, non del cancello o non annullata, col motivo.
 * @returns {Promise<{ id, esito:'annullata'|'forzata'|'gia_finita'|'non_sua'|'non_annullata', motivo:string }>}
 */
export async function annullaUna(id, { api, attendi = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  const leggi = async () => {
    const r = await api('GET', `actions/runs/${id}`);
    return r.status === 200 && r.json ? r.json : null;
  };
  const finita = async () => {
    for (let i = 0; i < CONTROLLI; i++) {
      await attendi(PAUSA_MS);
      const run = await leggi();
      if (run && run.status === 'completed') return true;
    }
    return false;
  };
  const run = await leggi();
  if (!run) return { id, esito: 'non_annullata', motivo: 'la corsa non si legge' };
  const sua = delCancello(run);
  if (!sua.ok) return { id, esito: 'non_sua', motivo: sua.motivo };
  if (run.status === 'completed') return { id, esito: 'gia_finita', motivo: String(run.conclusion || '') };
  const c = await api('POST', `actions/runs/${id}/cancel`);
  if ((c.status === 202 || c.status === 200) && await finita()) return { id, esito: 'annullata', motivo: '' };
  const f = await api('POST', `actions/runs/${id}/force-cancel`);
  if ((f.status === 202 || f.status === 200) && await finita()) return { id, esito: 'forzata', motivo: `cancel: ${c.status}` };
  const dopo = await leggi();
  if (dopo && dopo.status === 'completed') return { id, esito: 'annullata', motivo: '' };
  const rifiuti = `cancel: ${detto(c)}, force-cancel: ${detto(f)}`;
  // #3023: una corsa che GitHub non ha mai avviato (nessun lavoro) risponde 409 a tutti e due e resta in coda per
  // sempre; non ha registri né esiti da perdere, e l'unico modo di toglierla è cancellarla.
  const j = await api('GET', `actions/runs/${id}/jobs`);
  const senzaLavori = j.status === 200 && j.json && Number(j.json.total_count) === 0;
  if (!senzaLavori) return { id, esito: 'non_annullata', motivo: rifiuti };
  const d = await api('DELETE', `actions/runs/${id}`);
  if ((d.status === 204 || d.status === 200) && !(await leggi())) return { id, esito: 'tolta', motivo: `mai avviata da GitHub; ${rifiuti}` };
  return { id, esito: 'non_annullata', motivo: `mai avviata da GitHub; ${rifiuti}, delete: ${detto(d)}` };
}

/** Lo stato di una risposta col messaggio di GitHub, su una riga. PURA. */
function detto(r) {
  const m = r && r.json && typeof r.json.message === 'string' ? r.json.message.replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  return `${r ? r.status : '?'}${m ? ` «${m}»` : ''}`;
}

/** Tutte, una alla volta; `ok` falso se una del cancello è rimasta viva. */
export async function annullaCorse(testo, deps) {
  const { ids, scartati } = corseDa(testo);
  const esiti = [];
  for (const id of ids) {
    try { esiti.push(await annullaUna(id, deps)); } catch (e) {
      esiti.push({ id, esito: 'non_annullata', motivo: String((e && e.message) || e).slice(0, 160) });
    }
  }
  return { ok: esiti.every((e) => e.esito !== 'non_annullata'), esiti, scartati };
}

async function main() {
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
  const repo = process.env.GITHUB_REPOSITORY || '';
  if (!token || !/^[\w.-]+\/[\w.-]+$/.test(repo)) {
    console.error('servono GH_TOKEN e GITHUB_REPOSITORY');
    process.exit(2);
  }
  const api = apiDi({ token, repo, base: process.env.GITHUB_API_URL || 'https://api.github.com' });
  const r = await annullaCorse(process.env.CORSE || '', { api });
  for (const s of r.scartati) console.log(`scartata ${s}`);
  for (const e of r.esiti) {
    console.log(`corsa ${e.id}: ${e.esito}${e.motivo ? ` (${e.motivo})` : ''}`);
    // Nel riepilogo della corsa, dove arriva il link che il quadro del manutentore mostra.
    if (e.esito === 'non_annullata') console.log(`::error::corsa ${e.id} non annullata: ${e.motivo.replace(/::/g, ': ')}`);
  }
  if (!r.esiti.length) console.log('nessuna corsa da annullare');
  process.exit(r.ok ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) main();
