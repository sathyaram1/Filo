// Il canale di scripts/manutentore.mjs verso l'endpoint routineManutentore: la credenziale (chiave di classe o biglietto,
// mai il token admin), una richiesta, e le letture a più richieste. Prove: tests/unit/manutentore.test.mjs.

import { CHIAVI, chiaveDallAmbiente, comeCrearla } from './chiave-di-classe.mjs';
import { opzione } from './manutentore-argomenti.mjs';
import '../../src/shared/prioritaTre.js';

const PRIORITA_TRE = globalThis.SN_PRIORITA_TRE;

/**
 * Con cosa si parla al server: `--ticket`, il biglietto della sessione accesa per il manutentore (il ruolo scritto da
 * dispatch), o una chiave di classe nell'ordine di chiave-di-classe.mjs (la sessione locale, la chat, la sede non
 * fidata dell'owner). PURA.
 */
export function credenziale({ argv = [], env = {}, bigliettoDelGiro = '', ruoloDelGiro = '' } = {}) {
  const t = opzione(argv, '--ticket');
  if (t && String(t).trim()) return { ticket: String(t).trim() };
  if (ruoloDelGiro === 'manutentore' && bigliettoDelGiro) return { ticket: String(bigliettoDelGiro) };
  const k = chiaveDallAmbiente(env);
  return k ? { passphrase: k.passphrase, classe: k.classe } : null;
}

export const SENZA_CREDENZIALE = `serve una chiave: ${CHIAVI.map((c) => `${c.variabile} (classe ${c.classe}, ${comeCrearla(c.classe)})`).join(' o ')}, `
  + 'o il biglietto della sessione del manutentore (--ticket)';

/**
 * Il corpo per l'endpoint routineManutentore: una credenziale sola. Con la chiave, il biglietto della sessione del PC
 * (`bigliettoLocale`) fa segnare al server le letture riservate, che la chiave da sola non lega a nessuno (#2027.3). PURA.
 */
export function corpoManutentore(cred, op, dati = {}, { bigliettoLocale = '' } = {}) {
  if (!cred || (!cred.ticket === !cred.passphrase)) throw new Error('serve esattamente una fra chiave e biglietto');
  const locale = cred.passphrase && bigliettoLocale ? { bigliettoLocale: String(bigliettoLocale) } : {};
  return { ...(cred.ticket ? { ticket: cred.ticket } : { passphrase: cred.passphrase }), op: String(op), dati, ...locale };
}

async function bigliettoDellaSessione() {
  try {
    const { trovaBiglietti } = await import('./biglietto-locale.mjs');
    const b = trovaBiglietti()[0];
    return b ? b.ticket : '';
  } catch (_) {
    return '';
  }
}

/** Una richiesta a routineManutentore: con una chiave porta anche il biglietto della sessione del PC (#2027.3). */
export async function chiama(cred, op, dati = {}, opts = {}) {
  const { call } = await import('../routine-channel.mjs');
  const bigliettoLocale = cred && cred.passphrase ? await bigliettoDellaSessione() : '';
  const { status, body } = await call('routineManutentore', corpoManutentore(cred, op, dati, { bigliettoLocale }), opts);
  if (status === 200 && body && body.ok !== false) return body;
  const attesa = body && body.riprovaFraMs !== undefined && body.riprovaFraMs !== null ? { riprovaFraMs: Number(body.riprovaFraMs) } : {};
  return { ok: false, reason: String((body && body.reason) || `http_${status}`), detail: String((body && body.detail) || ''), ...attesa };
}

export const rifiuto = (r) => `RIFIUTATO dal server: ${r.reason}${r.detail ? `: ${r.detail}` : ''}`;

/**
 * Tutte le schede del server, a pagine: quelle in programma, o con `deposito` anche quelle in deposito (#2823), la sola
 * lettura del server che cresce col deposito, da chiedere quando serve davvero.
 */
export async function tutteLeSchede(cred, { deposito = false } = {}) {
  const out = [];
  let dopo = 0;
  for (let i = 0; i < 20; i++) {
    const r = await chiama(cred, 'schede', Object.assign(dopo ? { dopo } : {}, deposito ? { deposito: true } : {}));
    if (r.ok === false) return r;
    out.push(...(r.schede || []));
    if (!r.altre) break;
    dopo = r.dopo;
  }
  return { ok: true, schede: out };
}

/** Una priorità che il manutentore può scrivere: la regola sta in src/shared/prioritaTre.js. PURA. */
export function controlloPriorita(attuale, nuova, { maiScritta = false } = {}) {
  const c = PRIORITA_TRE.scrittura(attuale, nuova, { maiScritta });
  return c.ok ? c : { ok: false, motivo: c.motivo };
}

const prioritaDellaScheda = (s) => ({ priorita: s.priorita ?? null, maiScritta: s.prioritaMaiScritta === true });

/**
 * Le priorità di adesso dei feedback `nums`, nello stesso ordine: `{ priorita, maiScritta }`, priorita null se non si
 * legge, è chiuso o non c'è; `maiScritta` se il server dice che il campo manca (#3405). Si chiedono le loro schede
 * soltanto (#2823.1): sfogliare il deposito per una priorità crescerebbe con lui.
 */
export async function prioritaAttuali(cred, ...nums) {
  const sc = await chiama(cred, 'schede', { numeri: nums });
  const prime = nums.map((num) => {
    const s = sc.ok === false ? null : (sc.schede || []).find((x) => String(x.num) === String(num));
    return s ? prioritaDellaScheda(s) : null;
  });
  // Senza scheda (chiuso, in deposito, scheda mai scritta) la priorità si legge dal feedback stesso (#3016).
  return Promise.all(prime.map(async (p, i) => {
    if (p && (p.priorita !== null || p.maiScritta)) return p;
    const r = await chiama(cred, 'leggi', { numero: nums[i] });
    return r && r.ok !== false && r.scheda ? prioritaDellaScheda(r.scheda) : { priorita: null, maiScritta: false };
  }));
}

/**
 * Da dove parte un'indicazione: dal canale dell'owner solo se lui lo chiede (`--owner`, token a mano sullo standard
 * input), se no con la chiave. Il token non si cerca mai sul disco: chi lo trova lì non si firma owner (#3016). PURA.
 */
export function canaleIndicazione({ owner = false, cred = null } = {}) {
  if (owner) return 'owner';
  return cred ? 'manutentore' : '';
}
