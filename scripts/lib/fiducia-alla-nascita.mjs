// Cosa dice alla nascita chi apre un feedback da una sessione locale (#3143): fiducia e radici lette dal documento,
// come le ha scritte il server, col perché preso dal biglietto. Non decide niente: la regola delle radici sta sul server
// (filo-security, nascita.js). Prove: tests/unit/fiduciaAllaNascita.test.mjs.

import { FIRESTORE_BASE } from './firestore-auth.mjs';
import { serverVeroInProva } from './server-vero-in-prova.mjs';

// Il server scrive la fiducia appena parte il trigger della creazione: oltre questo tetto c'è un avvio a freddo lento,
// e si dice cosa aspettarsi invece di tenere ferma la sessione.
export const ATTESA_MS = 20000;
export const PASSO_MS = 1500;
const MOTIVI_DETTI = 3;
const MOTIVO_MAX = 160;
const IGNOTA = 'ignota';

const dormiDavvero = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** { fiducia, radici } dai campi REST del feedback; null finché il server non ha scritto la fiducia. PURA. */
export function nascitaDaCampi(fields) {
  const f = fields && fields.fiducia && fields.fiducia.stringValue;
  if (f !== 'fidato' && f !== 'non_fidato') return null;
  const v = fields.radici && fields.radici.arrayValue && fields.radici.arrayValue.values;
  return { fiducia: f, radici: (Array.isArray(v) ? v : []).map((x) => x && x.stringValue).filter((s) => typeof s === 'string' && s) };
}

/**
 * La fiducia di nascita del feedback `id`, aspettando il server fino a `attesaMs`. null se non arriva in tempo o non si
 * legge: chi chiama lo dice. Un rifiuto (permessi, documento sparito) non si riprova.
 */
export async function leggiNascita(id, idToken, { fetchImpl, base = FIRESTORE_BASE, attesaMs = ATTESA_MS, passoMs = PASSO_MS, dormi = dormiDavvero, ora = Date.now } = {}) {
  if (!id || !idToken) return null;
  const url = `${base}/feedback/${encodeURIComponent(id)}?mask.fieldPaths=fiducia&mask.fieldPaths=radici`;
  if (serverVeroInProva({ fetchImpl, url })) return null;
  const f = fetchImpl || fetch;
  const fine = ora() + attesaMs;
  for (;;) {
    try {
      const res = await f(url, { headers: { Authorization: `Bearer ${idToken}` } });
      if (res.ok) {
        const n = nascitaDaCampi(((await res.json()) || {}).fields);
        if (n) return n;
      } else if (res.status < 500 && res.status !== 429) {
        return null;
      }
    } catch (_) { /* la rete: si riprova fino al tetto */ }
    if (ora() + passoMs > fine) return null;
    await dormi(passoMs);
  }
}

const corto = (m) => {
  const s = String(m).replace(/\s+/g, ' ').trim();
  return s.length > MOTIVO_MAX ? `${s.slice(0, MOTIVO_MAX - 1)}…` : s;
};

/**
 * Perché quello che la sessione scrive nasce non fidato, dal biglietto `b` di trovaBiglietto; '' se non si sa.
 * `soloIgnota`: le letture che hanno portato `ignota`, se il biglietto le dice. PURA.
 */
export function perche(b, { soloIgnota = false } = {}) {
  if (!b || !b.fp) return 'da qui non trovo il biglietto della sessione';
  if (b.inAttesa) return 'una lettura esterna della sessione il server non l’ha ancora ricevuta';
  const voci = (b.stato && Array.isArray(b.stato.sporcatoDa) ? b.stato.sporcatoDa : []).filter((v) => v && v.motivo);
  const conIgnota = voci.filter((v) => Array.isArray(v.radici) && v.radici.includes(IGNOTA));
  const scelte = soloIgnota && conIgnota.length ? conIgnota : voci;
  if (!scelte.length) {
    if (b.errore) return `il server non mi ha detto lo stato del biglietto (${b.errore})`;
    return b.stato && b.stato.chiuso ? 'il biglietto della sessione è chiuso' : '';
  }
  const motivi = [...new Set(scelte.map((v) => corto(v.motivo)).reverse())];
  const altre = motivi.length - MOTIVI_DETTI;
  return `la sessione ha letto ${motivi.slice(0, MOTIVI_DETTI).map((m) => `«${m}»`).join('; ')}${altre > 0 ? ` e altre ${altre} cose` : ''}`;
}

/**
 * La riga per chi apre il feedback: com'è nato, perché, e se «Segna fidato» lo potrà fare fidato. `nato` = leggiNascita
 * (null: il server non l'ha ancora scritta), `biglietto` = quello con cui è partito. PURA.
 */
export function avvisoDiNascita({ nato = null, biglietto = null } = {}) {
  if (!nato) {
    const atteso = biglietto && biglietto.fp && biglietto.fiducia === 'fidato' && !biglietto.inAttesa ? 'fidato' : 'non fidato';
    return `Il server non ha ancora scritto la fiducia: dal biglietto della sessione nasce ${atteso}. La vedi in Gestione, sul cartellino accanto a «🤝 Segna fidato».`;
  }
  if (nato.fiducia === 'fidato') return 'Nasce fidato: niente giudici.';
  if (nato.radici.includes(IGNOTA)) {
    const p = perche(biglietto, { soloIgnota: true });
    return `Nasce non fidato, con una provenienza che il server non sa nominare${p ? ` (${p})` : ''}: nessun timbro la toglie, «🤝 Segna fidato» risponderà «Resta non fidato» e alla fusione servirà il tuo via libera.`;
  }
  const p = perche(biglietto);
  return `Nasce non fidato${p ? ` perché ${p}` : ''}: passa dai giudici, e in Gestione «🤝 Segna fidato» lo fa fidato dopo che l’hai letto.`;
}
