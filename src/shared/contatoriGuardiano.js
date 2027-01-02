// I contatori del guardiano (#4508): cosa decide, per tipo di azione, livello e costo, e cosa fa l'utente dopo un suo blocco.
// Nomi da elenchi chiusi e numeri, mai la richiesta, un indirizzo, un ricordo, un comando, un file o il motivo del blocco.
// Regole: tests/unit/firestoreRulesContatoriGuardiano.test.mjs. Misura: src/main/services/contatoriGuardiano.js.

(function (global) {
  'use strict';

  // Un documento per pseudonimo e ora, con l'id dell'ora (#1461): le regole dell'ora sono già al tetto di espressioni.
  const VERSIONE = 1;
  const COLLEZIONE = 'contatori-guardiano';
  const C = () => global.SN_CONTATORI;
  const { LIVELLI_AUTONOMIA, COSTI, NOMI_FASCE } = C();
  const ALTRO = 'altro';

  // Ogni conto sta sotto «TIPO:livello:costo:voce», con le voci della sua misura. `dopo_blocco`: chi non reagisce non si
  // conta, si ricava dai blocchi; «altra_strada» è Filo che arriva in fondo in un altro modo. `ignote`: il costo è quello a
  // cui il guardiano ha portato l'azione che il codice non riconosce.
  const VOCI = Object.freeze({
    giudizi: Object.freeze(['passa', 'blocca', 'muto']),
    attesa: NOMI_FASCE,
    dopo_blocco: Object.freeze(['altra_strada', 'si', 'no']),
    ignote: Object.freeze(['portata', 'si', 'no']),
    script: Object.freeze(['passato', 'bloccato_da_chi_legge', 'bloccato_dall_altro', 'non_leggibile']),
  });
  const COSTI_IGNOTA = Object.freeze(['2', '3', '4']);
  const MAPPE = Object.freeze(Object.keys(VOCI));
  const CAMPI = Object.freeze(['v', 'pseudonimo', 'giorno', 'mese', 'ora', 'app', 'os', ...MAPPE]);

  const MAX_CONTO = 999999999;
  const intero = (n) => Number.isInteger(n) && n >= 0;
  const oggetto = (o) => !!o && typeof o === 'object' && !Array.isArray(o);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const conto = (n) => (intero(n) ? Math.min(n, MAX_CONTO) : 0);
  const dalElenco = (v, l) => { const s = String(v ?? ''); return l.includes(s) ? s : ALTRO; };

  // L'elenco dei tipi lo tiene l'app e cresce: le regole ne hanno la forma, come per le conferme dell'ora.
  const TIPO_FORMA = '[A-Z][A-Z0-9_]{0,39}';
  const TIPO_ALTRO = 'ALTRO';
  const alternative = (l) => `(${l.join('|')})`;
  const CHIAVI_FORMA = Object.freeze(Object.fromEntries(MAPPE.map((c) => [c,
    `${TIPO_FORMA}[:]${alternative([...LIVELLI_AUTONOMIA, ALTRO])}[:]${alternative([...(c === 'ignote' ? COSTI_IGNOTA : COSTI), ALTRO])}[:]${alternative(VOCI[c])}`])));
  const unite = (voce) => `^(${voce}(#${voce})*)?$`;
  const FORME = Object.freeze({
    CHIAVI: Object.freeze(Object.fromEntries(MAPPE.map((c) => [c, unite(CHIAVI_FORMA[c])]))),
    CONTI: unite('[0-9]{1,9}'),
  });
  // Le combinazioni di un'ora per misura: oltre, vanno sotto un tipo solo («ALTRO») e la somma resta intera. Senza, un'ora
  // anomala passerebbe il tetto delle regole e il server la rifiuterebbe per sempre.
  const TETTO_CHIAVI = 400;
  // Caratteri delle chiavi unite e dei conti uniti: più del caso peggiore di TETTO_CHIAVI.
  const TETTI = Object.freeze(Object.fromEntries(MAPPE.map((c) => [c, Object.freeze([40000, 5000])])));

  function tipi() { return C().tipiAzione().filter((t) => new RegExp(`^${TIPO_FORMA}$`).test(t)); }
  function chiave(campo, tipo, { livello, costo } = {}, voce = '') {
    if (!tipi().includes(tipo) || !VOCI[campo].includes(voce)) return '';
    return [tipo, dalElenco(livello, LIVELLI_AUTONOMIA), dalElenco(costo, campo === 'ignote' ? COSTI_IGNOTA : COSTI), voce].join(':');
  }
  function leggiChiave(campo, k) {
    if (!has(VOCI, campo) || !new RegExp(`^${CHIAVI_FORMA[campo]}$`).test(String(k))) return null;
    const [tipo, livello, costo, voce] = String(k).split(':');
    return { tipo, livello, costo, voce };
  }
  const ammessa = (campo, k) => {
    const x = leggiChiave(campo, k);
    return !!x && (x.tipo === TIPO_ALTRO || tipi().includes(x.tipo));
  };

  // ── L'ora, in memoria ─────────────────────────────────────────────────
  // Sta nell'ora dei contatori sotto `guardiano`: i suoi conti hanno già la chiave che esce.
  const vuota = () => Object.fromEntries(MAPPE.map((c) => [c, {}]));
  function dati(ora) {
    if (!oggetto(ora)) return vuota();
    if (!oggetto(ora.guardiano)) ora.guardiano = vuota();
    for (const c of MAPPE) if (!oggetto(ora.guardiano[c])) ora.guardiano[c] = {};
    return ora.guardiano;
  }
  function registra(ora, campo, tipo, info, voce) {
    let k = has(VOCI, campo) ? chiave(campo, tipo, info, voce) : '';
    if (!k) return false;
    const m = dati(ora)[campo];
    if (!has(m, k) && Object.keys(m).length >= TETTO_CHIAVI - VOCI[campo].length) k = [TIPO_ALTRO, ALTRO, ALTRO, voce].join(':');
    m[k] = conto(m[k]) + 1;
    return true;
  }

  // ── Il documento ──────────────────────────────────────────────────────
  function contiPuliti(campo, mappa) {
    const out = {};
    for (const k of Object.keys(oggetto(mappa) ? mappa : {}).slice(0, TETTO_CHIAVI)) {
      if (ammessa(campo, k) && intero(mappa[k]) && mappa[k] > 0) out[k] = String(conto(mappa[k]));
    }
    return out;
  }
  // `dati`: l'ora dei contatori com'è sul disco.
  function documento({ pseudonimo, chiave: k, app, os, dati: ora }) {
    const d = oggetto(ora) && oggetto(ora.guardiano) ? ora.guardiano : {};
    const [giorno, h] = String(k || '').split('T');
    const doc = {
      v: VERSIONE,
      pseudonimo: String(pseudonimo || ''),
      giorno: String(giorno || ''),
      mese: String(giorno || '').slice(0, 7),
      ora: String(h || ''),
      app: C().versioneApp(app),
      os: C().OS.includes(os) ? os : 'altro',
    };
    for (const c of MAPPE) doc[c] = contiPuliti(c, d[c]);
    return doc;
  }
  // Un'ora in cui il guardiano non ha lavorato non ha il suo documento.
  function senzaDati(doc) {
    return !doc || MAPPE.every((c) => !oggetto(doc[c]) || !Object.keys(doc[c]).length);
  }

  // La forma che chiedono le regole, e in più i tipi dell'elenco chiuso.
  function valida(doc) {
    const no = (motivo) => ({ ok: false, motivo });
    if (!oggetto(doc)) return no('non è un documento');
    const campi = Object.keys(doc);
    if (campi.length !== CAMPI.length || !CAMPI.every((k) => has(doc, k))) return no(`campi: ${campi.join(',')}`);
    if (doc.v !== VERSIONE) return no('versione');
    if (!C().PSEUDONIMO_RE.test(String(doc.pseudonimo))) return no('pseudonimo');
    if (!C().GIORNO_RE.test(String(doc.giorno)) || doc.mese !== String(doc.giorno).slice(0, 7)) return no('giorno');
    if (!C().ORA_RE.test(String(doc.ora))) return no('ora');
    if (!C().APP_RE.test(String(doc.app))) return no('versione dell\'app');
    if (!C().OS.includes(doc.os)) return no('sistema');
    for (const c of MAPPE) {
      const m = doc[c];
      if (!oggetto(m)) return no(c);
      const ks = Object.keys(m);
      const vs = Object.values(m);
      if (!ks.every((k) => ammessa(c, k))) return no(`${c}: chiave fuori elenco`);
      if (!vs.every((v) => typeof v === 'string') || !new RegExp(FORME.CONTI).test(vs.join('#'))) return no(`${c}: valori`);
      if (ks.join('#').length > TETTI[c][0] || vs.join('#').length > TETTI[c][1]) return no(`${c}: oltre il tetto`);
    }
    return { ok: true, motivo: '' };
  }

  global.SN_CONTATORI_GUARDIANO = Object.freeze({
    VERSIONE, COLLEZIONE, ALTRO, TIPO_ALTRO, VOCI, COSTI_IGNOTA, MAPPE, CAMPI, CHIAVI_FORMA, FORME, TETTI, TETTO_CHIAVI,
    tipi, chiave, leggiChiave, dati, registra, documento, senzaDati, valida,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
