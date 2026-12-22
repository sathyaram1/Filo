// Le parti di un lavoro locale, app e server (#915): la pratica si chiude quando tutte sono su main, e una parte che
// arriva a pratica già chiusa dall'altra vale solo per poco. Il server applica le stesse regole (localWork.js di
// filo-security, prova di coppia lì). Test: tests/unit/partiLavoro.test.mjs.

import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';

export const PARTI = Object.freeze(['app', 'server']);
export const FINESTRA_PARTE_TARDIVA_MS = 48 * 60 * 60 * 1000;
export const NOME_PARTE = Object.freeze({ app: 'dell’app', server: 'del server' });

export const RAMO_RE = /^claude\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;
// I lavori server delle routine hanno su filo-security il nome del ramo dell'app, `worker/<id>-<ora>` (#1159).
export const RAMO_ROUTINE_RE = /^worker\/[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;

/** Un ramo che server:fondi porta su main: claude/<nome> o worker/<nome>, senza le forme che git rifiuta. PURA. */
export function ramoValido(ramo) {
  const r = String(ramo || '');
  return (RAMO_RE.test(r) || RAMO_ROUTINE_RE.test(r)) && !/\.\.|\.lock$|\.$|\/\./.test(r);
}

/**
 * `localMerges` dai campi REST del feedback: { app?: ms, server?: ms }, le parti già su main, `solo` se una parte
 * ha chiuso la pratica dicendo che il lavoro stava tutto lì (server:fondi --solo-server), `ramo` quello dell'ultima
 * parte fusa. PURA.
 */
export function partiDaCampi(fields) {
  const m = fields?.localMerges?.mapValue?.fields || {};
  const out = {};
  for (const p of PARTI) {
    const v = m[p];
    const at = Number(v?.integerValue ?? v?.doubleValue);
    if (Number.isFinite(at) && at > 0) out[p] = at;
  }
  if (PARTI.includes(m.solo?.stringValue)) out.solo = m.solo.stringValue;
  if (RAMO_RE.test(m.ramo?.stringValue || '')) out.ramo = m.ramo.stringValue;
  return out;
}

/**
 * La parte `parte`, dal ramo `ramo`, può usare la pratica chiusa? Solo se è un lavoro locale, l'ha chiusa la fusione
 * dell'altra parte da meno di FINESTRA_PARTE_TARDIVA_MS, questa non è ancora su main e il ramo ha lo stesso nome di
 * quello fuso: lo stesso nome è come si riconoscono le parti di un lavoro (#915). `solo`: chi fonde dice che il
 * lavoro sta tutto in questa parte. Il mittente provato, o il sì dell'owner (#913), lo controlla chi chiama. PURA.
 * @returns {{ ok: true, altra: string, at: number } | { ok: false, motivo: string }}
 */
export function parteTardiva({ status, parti = {}, parte, ramo = '', solo = false, locale = false, ora = Date.now() } = {}) {
  const no = (motivo) => ({ ok: false, motivo });
  if (status !== 'done') return no(`la pratica non è chiusa (stato «${status || 'assente'}»)`);
  if (!PARTI.includes(parte)) return no(`parte sconosciuta: ${parte}`);
  if (!locale) return no('manca il segno «solo in locale»');
  const altra = PARTI.find((p) => p !== parte);
  if (parti[parte]) return no(`la parte ${NOME_PARTE[parte]} di questo lavoro è già su main`);
  if (!parti[altra]) return no(`non l’ha chiusa la fusione della parte ${NOME_PARTE[altra]} di un lavoro locale`);
  // Lavoro dichiarato tutto da una parte sola: l'altra non ha un seguito, e nessun ramo può farsi passare per lui.
  if (parti.solo === altra) return no(`l’ha chiusa la parte ${NOME_PARTE[altra]} dicendo che il lavoro stava tutto lì`);
  if (solo) return no(`dici che il lavoro sta tutto nella parte ${NOME_PARTE[parte]}, ma la pratica l’ha chiusa la fusione della parte ${NOME_PARTE[altra]}: non è di questo lavoro`);
  if (!parti.ramo) return no(`non dice quale ramo l’ha chiusa, quindi non so se è di questo lavoro`);
  if (parti.ramo !== ramo) {
    return no(`l’ha chiusa la fusione di ${parti.ramo}, e vale solo per la parte ${NOME_PARTE[parte]} con lo stesso nome di ramo, non per ${ramo || 'un ramo senza nome'}`);
  }
  const eta = ora - parti[altra];
  if (eta > FINESTRA_PARTE_TARDIVA_MS || eta < -10 * 60 * 1000) {
    return no(`la parte ${NOME_PARTE[altra]} è su main da più di ${FINESTRA_PARTE_TARDIVA_MS / 3600000} ore`);
  }
  return { ok: true, altra, at: parti[altra] };
}

/**
 * Pratica chiusa, e dell'altra parte c'è ancora un ramo legato fuori da main: la parte `parte` la riapre (#938). Vale
 * la parte tardiva, e anche il seguito di una parte già passata, se l'ultima fusione è di questo lavoro (stesso ramo),
 * da poco, e nessuno ha detto che stava tutto da una parte. PURA. `chiusaDa`: la parte la cui fusione l'ha chiusa.
 * @returns {{ ok: true, chiusaDa: string, at: number } | { ok: false, motivo: string }}
 */
export function riaperturaConAltraInArrivo({ status, parti = {}, parte, ramo = '', solo = false, locale = false, ora = Date.now() } = {}) {
  const t = parteTardiva({ status, parti, parte, ramo, solo, locale, ora });
  if (t.ok) return { ok: true, chiusaDa: t.altra, at: t.at };
  if (status !== 'done' || !locale || !PARTI.includes(parte) || !parti[parte]) return t;
  const no = (motivo) => ({ ok: false, motivo });
  if (solo) return no(`dici che il lavoro sta tutto nella parte ${NOME_PARTE[parte]}, ma dell’altra parte c’è ancora un ramo legato alla pratica`);
  if (parti.solo) return no(`l’ha chiusa la parte ${NOME_PARTE[parti.solo]} dicendo che il lavoro stava tutto lì`);
  if (parti.ramo !== ramo) {
    return no(`l’ha chiusa la fusione di ${parti.ramo || 'un ramo senza nome'}, e un seguito vale solo dallo stesso nome di ramo, non da ${ramo || 'un ramo senza nome'}`);
  }
  const chiusaDa = PARTI.filter((p) => parti[p]).sort((a, b) => parti[b] - parti[a])[0];
  const eta = ora - parti[chiusaDa];
  if (eta > FINESTRA_PARTE_TARDIVA_MS || eta < -10 * 60 * 1000) {
    return no(`l’ultima fusione di questo lavoro è su main da più di ${FINESTRA_PARTE_TARDIVA_MS / 3600000} ore`);
  }
  return { ok: true, chiusaDa, at: parti[chiusaDa] };
}

/**
 * La parte del server, fusa, è l'ultima: quella dell'app è registrata su main e dell'app non resta fuori nessun ramo
 * legato alla pratica (un seguito, o una parte ancora in arrivo). PURA.
 */
export function serverUltimaParte({ parti = {}, ramiApp = [] } = {}) {
  return !!parti.app && !ramiApp.length;
}

/**
 * Chi fonde una parte decide prima di fondere se è l'ultima: con due fusioni sovrapposte ciascuna decide prima che
 * l'altra registri la sua, e la pratica resterebbe aperta con tutto su main (#939). Dopo la fusione si rilegge la
 * pratica e si rifà il conto (`ultima`, con le parti rilette). PURA.
 * @returns {'chiusa'|'chiudi'|'aperta'} chiusa = l'ha già chiusa l'altra fusione
 */
export function dopoLaFusione({ status = '', ultima = false } = {}) {
  if (status === 'done') return 'chiusa';
  return ultima ? 'chiudi' : 'aperta';
}

/**
 * La parte del server che manca: il ramo di filo-security con lo stesso nome di quello dell'app, se c'è e non è
 * ancora su origin/main del server. `cartellaServer` = filo-security/functions ('' = server assente).
 * @returns {{ part: 'server', branch: string }[]}
 */
export function partiServerInSospeso(ramo, { cartellaServer = '', git = gitIn } = {}) {
  if (!cartellaServer || !RAMO_RE.test(String(ramo || '')) || /\.\./.test(ramo)) return [];
  const radice = dirname(cartellaServer);
  const ref = [`refs/heads/${ramo}`, `refs/remotes/origin/${ramo}`]
    .find((r) => git(radice, ['rev-parse', '--verify', '--quiet', r]) !== null);
  if (!ref) return [];
  // Conta lo stato vero dei rami, non quello che la pratica ricorda: un seguito dopo la prima fusione è ancora fuori.
  git(radice, ['fetch', '--quiet', 'origin', 'main']);
  if (git(radice, ['merge-base', '--is-ancestor', ref, 'refs/remotes/origin/main']) !== null) return [];
  return [{ part: 'server', branch: ramo }];
}

function gitIn(cwd, args) {
  try { return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true }); } catch (_) { return null; }
}
