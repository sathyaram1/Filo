// Chi ha servito le ultime richieste pagate coi crediti di Filo (#542): lettura dell'owner, col suo token, delle ultime
// righe del registro d'uso, coi soli campi che la pagina dei predefiniti mostra. Non scrive niente; il conto sta in
// src/shared/wallet.js (contaServito), la pagina in src/pages/manage/managePredefiniti.js.

'use strict';

const COLLEZIONE = 'wallet-usage';
const ATTESA_RETE_MS = 20000;

function daFs(v) {
  if (!v || typeof v !== 'object') return undefined;
  if ('stringValue' in v) return v.stringValue;
  return undefined;
}

function crea(dip = {}) {
  const fetchFn = dip.fetch || ((...a) => fetch(...a));
  const rest = dip.rest || (() => (globalThis.SN_FEEDBACK && globalThis.SN_FEEDBACK.rest) || {});
  const W = () => globalThis.SN_WALLET;

  // La pagina mostra il messaggio così com'è: la causa in parole, il codice solo nel log (#542).
  function frase(testo, dettaglio) {
    if (dettaglio) console.warn('[Filo chi ha servito] lettura fallita:', dettaglio);
    return new Error(testo);
  }

  async function leggi({ idToken } = {}) {
    if (!idToken) throw frase('la sessione è scaduta, rifai l’accesso');
    const { FIRESTORE_BASE, API_KEY } = rest();
    if (!FIRESTORE_BASE || !API_KEY) throw frase('questa copia di Filo non è collegata al server');
    let res;
    try {
      res = await chiedi({ idToken, FIRESTORE_BASE, API_KEY });
    } catch (e) {
      const tempo = e && (e.name === 'TimeoutError' || e.name === 'AbortError');
      throw frase(tempo ? 'il server non ha risposto in tempo' : 'il server non si raggiunge, controlla la connessione', e);
    }
    if (!res.ok) {
      let det = '';
      try { const j = await res.json(); det = (Array.isArray(j) ? j[0] : j)?.error?.status || ''; } catch (_) {}
      const permesso = res.status === 401 || res.status === 403;
      throw frase(permesso ? 'il server non ti riconosce come owner, rifai l’accesso' : 'il server ha dato un errore',
        `registro d'uso ${res.status}${det ? ` ${det}` : ''}`);
    }
    let corpo;
    try { corpo = await res.json(); } catch (e) { throw frase('il server ha risposto in un modo che non capisco', e); }
    return conta(corpo);
  }

  async function chiedi({ idToken, FIRESTORE_BASE, API_KEY }) {
    const structuredQuery = {
      from: [{ collectionId: COLLEZIONE }],
      select: { fields: W().SERVITO_CAMPI.map((f) => ({ fieldPath: f })) },
      orderBy: [{ field: { fieldPath: 'at' }, direction: 'DESCENDING' }],
      limit: W().SERVITO_ULTIME,
    };
    return fetchFn(`${FIRESTORE_BASE}:runQuery?key=${API_KEY}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ structuredQuery }),
      signal: AbortSignal.timeout(ATTESA_RETE_MS),
    });
  }

  function conta(corpo) {
    const limite = W().SERVITO_ULTIME;
    const righe = (Array.isArray(corpo) ? corpo : [])
      .filter((r) => r && r.document)
      .map((r) => {
        const f = r.document.fields || {};
        return Object.fromEntries(W().SERVITO_CAMPI.map((k) => [k, daFs(f[k])]));
      });
    return { limite, ...W().contaServito(righe) };
  }

  return { leggi };
}

module.exports = { crea, COLLEZIONE };
