// Le callable del server con un token rifiutato (401): un rinnovo forzato, un secondo tentativo, poi ferme finché il
// token non cambia da sé, a un nuovo accesso o alla scadenza (#1970): mai un giro di rifiuti sul server.
// Ogni chiamata porta la versione dell'app, che il server scrive accanto al rifiuto. Prove: tests/unit/callableConRinnovo.test.mjs.

'use strict';

// Oltre, si dimenticano i più vecchi: un token rifiutato non torna mai, e la lista non deve crescere per sempre.
const RICORDATI_MAX = 20;

function ricorda(insieme, tok) {
  insieme.add(tok);
  while (insieme.size > RICORDATI_MAX) insieme.delete(insieme.values().next().value);
}

/**
 * fonti: { owner, identita }, ognuna con getIdToken({ forza }) → token o null. base: indirizzo delle funzioni.
 * versione: () => la versione dell'app. → callable(name, data, { asOwner }).
 */
function creaCallable({ base, fonti, versione = () => '', fetchFn = (...a) => fetch(...a) }) {
  const stati = new Map();
  function stato(k) {
    if (!stati.has(k)) stati.set(k, { rifiutati: new Set(), forzati: new Set(), rinnovo: null });
    return stati.get(k);
  }

  function ferma(k) {
    const owner = k === 'owner';
    const e = new Error(owner
      ? 'sessione scaduta: il server rifiuta l’accesso anche dopo il rinnovo, accedi di nuovo'
      : 'identità rifiutata dal server anche dopo il rinnovo');
    e.code = owner ? 'sessione_rifiutata' : 'identita_rifiutata';
    e.status = 401;
    return e;
  }

  // Un rinnovo solo per token rifiutato, anche con dieci chiamate partite insieme sullo stesso.
  function rinnova(k, vecchio) {
    const st = stato(k);
    if (st.rinnovo && st.rinnovo.da === vecchio) return st.rinnovo.p;
    const p = (async () => {
      const ora = await fonti[k].getIdToken();
      if (ora && ora !== vecchio && !st.rifiutati.has(ora)) return ora;
      const nuovo = await fonti[k].getIdToken({ forza: true });
      if (nuovo) ricorda(st.forzati, nuovo);
      return nuovo;
    })();
    const voce = { da: vecchio, p };
    st.rinnovo = voce;
    p.finally(() => { if (st.rinnovo === voce) st.rinnovo = null; }).catch(() => {});
    return p;
  }

  function invia(name, data, idToken) {
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` };
    let v = '';
    try { v = String(versione() || ''); } catch (_) {}
    if (v) headers['X-Filo-Versione'] = v;
    return fetchFn(`${base}/${name}`, { method: 'POST', headers, body: JSON.stringify({ data }) });
  }

  async function leggi(name, res) {
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.json())?.error?.message || ''; } catch (_) {}
      const err = new Error(`callable ${name} ${res.status}${detail ? ': ' + detail : ''}`);
      err.status = res.status;
      throw err;
    }
    const body = await res.json();
    return body && body.result;
  }

  async function callable(name, data = {}, { asOwner = false } = {}) {
    const k = asOwner ? 'owner' : 'identita';
    const st = stato(k);
    let tok = await fonti[k].getIdToken();
    if (!tok) throw new Error(asOwner ? 'not_signed_in' : 'no_identity');
    if (st.rifiutati.has(tok)) {
      // Già rinnovato e rifiutato di nuovo: ferme, senza bussare. Altrimenti il rinnovo che spettava a quel token.
      if (st.forzati.has(tok)) throw ferma(k);
      tok = await rinnova(k, tok);
      if (!tok || st.rifiutati.has(tok)) throw ferma(k);
    }
    let res = await invia(name, data, tok);
    if (res.status !== 401) return leggi(name, res);
    ricorda(st.rifiutati, tok);
    if (st.forzati.has(tok)) throw ferma(k);
    const nuovo = await rinnova(k, tok);
    if (!nuovo || st.rifiutati.has(nuovo)) throw ferma(k);
    res = await invia(name, data, nuovo);
    if (res.status === 401) {
      ricorda(st.rifiutati, nuovo);
      throw ferma(k);
    }
    return leggi(name, res);
  }

  // Il Riprova dell'utente, mai un automatismo: un altro rinnovo forzato e un tentativo solo, senza rimandare il
  // token già rifiutato (#1970.1).
  callable.sblocca = (k) => {
    const st = stati.get(k);
    if (!st) return;
    st.forzati.clear();
    st.rinnovo = null;
  };
  return callable;
}

module.exports = { creaCallable, RICORDATI_MAX };
