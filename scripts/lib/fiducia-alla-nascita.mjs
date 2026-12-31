// Cosa dice alla nascita chi apre un feedback da una sessione locale (#3143): fiducia e radici lette dal documento,
// come le ha scritte il server, col perché preso dal biglietto. Non decide niente: la regola delle radici sta sul server
// (filo-security, radici.js radiciDelTestoNuovo, per tutte le porte). Prove: tests/unit/fiduciaAllaNascita.test.mjs.

import { FIRESTORE_BASE } from './firestore-auth.mjs';
import { serverVeroInProva } from './server-vero-in-prova.mjs';

// Il server scrive la fiducia appena parte il trigger della creazione: oltre questo tetto c'è un avvio a freddo lento,
// e si dice cosa aspettarsi invece di tenere ferma la sessione.
export const ATTESA_MS = 20000;
export const PASSO_MS = 1500;
const MOTIVI_DETTI = 3;
const MOTIVO_MAX = 160;

const dormiDavvero = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** { fiducia, radici } dai campi REST del feedback; null finché il server non ha scritto la fiducia. PURA. */
export function nascitaDaCampi(fields) {
  const f = fields && fields.fiducia && fields.fiducia.stringValue;
  if (f !== 'fidato' && f !== 'non_fidato') return null;
  const v = fields.radici && fields.radici.arrayValue && fields.radici.arrayValue.values;
  return { fiducia: f, radici: (Array.isArray(v) ? v : []).map((x) => x && x.stringValue).filter((s) => typeof s === 'string' && s) };
}

/** { seq } se il server ha già dato il numero (#4489), altrimenti {}. PURA. */
function numeroDaCampi(fields) {
  const n = Number(fields && fields.seq && fields.seq.integerValue);
  return Number.isInteger(n) && n > 0 ? { seq: n } : {};
}

/**
 * La fiducia di nascita del feedback `id` e il suo numero, che il server scrive per primo, aspettandolo fino a
 * `attesaMs`. Senza fiducia ma col numero: { fiducia: '', seq }. null se non arriva niente in tempo o non si legge: chi
 * chiama lo dice. Un rifiuto (permessi, documento sparito) non si riprova.
 */
export async function leggiNascita(id, idToken, { fetchImpl, base = FIRESTORE_BASE, attesaMs = ATTESA_MS, passoMs = PASSO_MS, dormi = dormiDavvero, ora = Date.now } = {}) {
  if (!id || !idToken) return null;
  const url = `${base}/feedback/${encodeURIComponent(id)}`;
  if (serverVeroInProva({ fetchImpl, url })) return null;
  const f = fetchImpl || fetch;
  const fine = ora() + attesaMs;
  let soloNumero = null;
  for (;;) {
    try {
      const res = await f(url, { headers: { Authorization: `Bearer ${idToken}` } });
      if (res.ok) {
        const { fields } = (await res.json()) || {};
        const numero = numeroDaCampi(fields);
        const n = nascitaDaCampi(fields);
        if (n) return { ...n, ...numero };
        if (numero.seq) soloNumero = { fiducia: '', radici: [], ...numero };
      } else if (res.status < 500 && res.status !== 429) {
        return null;
      }
    } catch (_) { /* la rete: si riprova fino al tetto */ }
    if (ora() + passoMs > fine) return soloNumero;
    await dormi(passoMs);
  }
}

const corto = (m) => {
  const s = String(m).replace(/\s+/g, ' ').trim();
  return s.length > MOTIVO_MAX ? `${s.slice(0, MOTIVO_MAX - 1)}…` : s;
};

/** Perché quello che la sessione scrive nasce non fidato, dal biglietto `b` di trovaBiglietto; '' se non si sa. PURA. */
export function perche(b) {
  if (!b || !b.fp) return '';
  if (b.inAttesa) return 'la sessione ha letto un testo forse non fidato, che il server non ha ancora ricevuto';
  const voci = (b.stato && Array.isArray(b.stato.sporcatoDa) ? b.stato.sporcatoDa : []).filter((v) => v && v.motivo);
  if (!voci.length) return b.errore ? `il server non mi ha detto lo stato del biglietto (${b.errore})` : '';
  const motivi = [...new Set(voci.map((v) => corto(v.motivo)).reverse())];
  const altre = motivi.length - MOTIVI_DETTI;
  return `la sessione ha letto ${motivi.slice(0, MOTIVI_DETTI).map((m) => `«${m}»`).join('; ')}${altre > 0 ? ` e altre ${altre} cose` : ''}`;
}

/** Perché, da fidato, non vale come scritto dall'owner; '' se vale. PURA. */
function senzaSegno(b) {
  if (!b || !b.fp) return 'da qui non trovo il biglietto della sessione';
  return b.esterneInAttesa || (b.stato && b.stato.lettureEsterne === true) ? 'la sessione ha letto il web, la posta o un connettore' : '';
}

/**
 * La riga per chi apre il feedback: com'è nato e perché. `nato` = leggiNascita (null: il server non l'ha ancora
 * scritta), `biglietto` = quello con cui è partito. PURA.
 */
export function avvisoDiNascita({ nato = null, biglietto = null } = {}) {
  if (!nato || !nato.fiducia) {
    const atteso = biglietto && biglietto.fp && biglietto.fiducia !== 'fidato' ? 'non fidato' : 'fidato';
    return `Il server non ha ancora scritto la fiducia: dal biglietto della sessione nasce ${atteso}. La vedi in Gestione, sul cartellino accanto a «🤝 Segna fidato».`;
  }
  if (nato.fiducia === 'fidato') {
    const s = senzaSegno(biglietto);
    return `Nasce fidato: niente giudici.${s ? ` Non vale come scritto dall’owner, perché ${s}.` : ''}`;
  }
  const p = perche(biglietto);
  return `Nasce non fidato${p ? ` perché ${p}` : ''}: passa dai giudici, e in Gestione «🤝 Segna fidato» lo fa fidato dopo che l’hai letto.`;
}
