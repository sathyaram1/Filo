// Come si leggono usi, errori e spesa per funzione dai contatori anonimi, versioni vecchie comprese (#3801).
// PURO e autosufficiente: lo usano l'app (contatoriGiornalieri.js) e il server, che lo incorpora al deploy.
// Le forme sono quelle che firestore.rules ammette: tests/unit/firestoreRulesContatori.test.mjs le confronta.

(function (global) {
  'use strict';

  // Le ore (v3, e v2 delle copie vecchie), i giorni di prima delle ore (v1), la chat della stessa ora (v4), che non
  // porta usi; le chiamate ai modelli stanno in un documento loro, con la sua versione.
  const VERSIONE = 3;
  const VERSIONE_ORA_V2 = 2;
  const VERSIONE_GIORNO = 1;
  const VERSIONE_CHAT = 4;
  const VERSIONE_CHIAMATE = 1;

  // Il tipo di guasto di una chiamata: l'elenco chiuso della decisione dell'owner (#969).
  const ERRORI = Object.freeze(['rete', 'tempo', 'crediti', 'chiave', 'nessun_host', 'fornitore']);
  // L'attesa in fasce, e non una mediana: le fasce di cento installazioni si sommano, le mediane no.
  const FASCE = Object.freeze([
    ['ms500', 500], ['s1', 1000], ['s2', 2000], ['s5', 5000], ['s10', 10000], ['s30', 30000], ['oltre', Infinity],
  ]);
  const NOMI_FASCE = Object.freeze(FASCE.map(([k]) => k));
  // Il costo detto dal router, quello stimato dal listino delle Opzioni, quello chiesto dopo (voce, dettatura, una
  // risposta rotta a metà). Si somma in centomillesimi di dollaro.
  const ORIGINI_SPESA = Object.freeze(['router', 'stima', 'tardiva']);
  const CENTOMILLESIMI = 100000;

  const N = '[0-9]{1,9}';
  const F7 = `${N}(,${N}){6}`;
  const MOD = '[a-z0-9._:/-]{1,120}';
  const alternative = (l) => `(${l.join('|')})`;
  const forma = (voce) => `^${voce}(;${voce})*$`;
  // «modello|resto|n», col resto dal suo elenco chiuso.
  const formaModello = (resto) => forma(`${MOD}[|]${resto}[|]${N}`);
  const USO_FORMA = `^${N};${F7}$`;
  // Usi dei modelli e azioni: quante, attesa fino alla prima cosa visibile, attesa fino alla fine, quante rifatte subito.
  const MISURA_FORMA = `^${N};${F7};${F7};${N}$`;
  const ERRORI_FORMA = formaModello(`[A-Za-z0-9 ._-]{0,48}[|]${alternative(ERRORI)}`);
  const SPESA_FORMA = formaModello(alternative(ORIGINI_SPESA));
  const USO_RE = new RegExp(USO_FORMA);
  const MISURA_RE = new RegExp(MISURA_FORMA);
  const ERRORI_RE = new RegExp(ERRORI_FORMA);
  const SPESA_RE = new RegExp(SPESA_FORMA);

  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const oggetto = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

  function fasceLette(s, nomi) {
    const out = {};
    String(s).split(',').forEach((v, i) => { if (Number(v) > 0) out[nomi[i]] = Number(v); });
    return out;
  }
  function leggiUso(s) {
    if (!USO_RE.test(String(s))) return null;
    const [n, resto] = String(s).split(';');
    return { n: Number(n), fasce: fasceLette(resto, NOMI_FASCE) };
  }
  function leggiMisura(s) {
    if (!MISURA_RE.test(String(s))) return null;
    const [n, visto, fine, rip] = String(s).split(';');
    return { n: Number(n), visto: fasceLette(visto, NOMI_FASCE), fine: fasceLette(fine, NOMI_FASCE), ripetute: Number(rip) };
  }
  function leggiErrori(s) {
    if (!ERRORI_RE.test(String(s))) return null;
    return String(s).split(';').map((v) => {
      const [modello, host, tipo, n] = v.split('|');
      return { modello, host, tipo, n: Number(n) };
    });
  }
  // Una stringa già riconosciuta → [{ modello, resto, n }], col resto com'è nella voce («o1k|stop», «t2|no»).
  function vociModello(s) {
    return String(s).split(';').map((v) => {
      const p = v.split('|');
      return { modello: p[0], resto: p.slice(1, -1).join('|'), n: Number(p[p.length - 1]) };
    });
  }

  // Gli usi di una funzione o di un'azione in un documento di versione `v`. Il giorno di allora ha una fascia sola, che
  // non dice se è la prima risposta o la fine: ne resta il conto. null: una forma che questo codice non conosce.
  function leggiAttese(v, s) {
    if (v === VERSIONE_GIORNO) {
      const u = leggiUso(s);
      return u && { n: u.n, visto: {}, fine: {}, ripetute: 0 };
    }
    return v === VERSIONE || v === VERSIONE_ORA_V2 ? leggiMisura(s) : null;
  }

  // Cosa dice di `funzione` un documento dei contatori giornalieri: { uso: attese | null, errori: [] }, o null se la sua
  // forma non è fra quelle conosciute. Chi somma i null li conta e lo dice: saltati in silenzio, i numeri mentono.
  function usoNelDocumento(doc, funzione) {
    if (!oggetto(doc)) return null;
    if (doc.v === VERSIONE_CHAT) return { uso: null, errori: [] };
    if (![VERSIONE, VERSIONE_ORA_V2, VERSIONE_GIORNO].includes(doc.v) || !oggetto(doc.uso) || !oggetto(doc.errori)) return null;
    const uso = has(doc.uso, funzione) ? leggiAttese(doc.v, doc.uso[funzione]) : undefined;
    const errori = has(doc.errori, funzione) ? leggiErrori(doc.errori[funzione]) : [];
    return uso === null || errori === null ? null : { uso: uso || null, errori };
  }

  // Lo stesso per la spesa in un documento delle chiamate: [{ modello, resto, n }] in centomillesimi, o null.
  function spesaNelDocumento(doc, funzione) {
    if (!oggetto(doc) || doc.v !== VERSIONE_CHIAMATE || !oggetto(doc.spesa)) return null;
    if (!has(doc.spesa, funzione)) return [];
    return SPESA_RE.test(String(doc.spesa[funzione])) ? vociModello(doc.spesa[funzione]) : null;
  }

  global.SN_CONTATORI_LETTURA = Object.freeze({
    VERSIONE, VERSIONE_GIORNO, VERSIONE_CHAT, VERSIONE_CHIAMATE, ERRORI, FASCE, NOMI_FASCE, ORIGINI_SPESA, CENTOMILLESIMI,
    N, F7, MOD, alternative, forma, formaModello, USO_FORMA, MISURA_FORMA, ERRORI_FORMA, USO_RE, MISURA_RE, ERRORI_RE,
    fasceLette, leggiUso, leggiMisura, leggiErrori, vociModello, leggiAttese, usoNelDocumento, spesaNelDocumento,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
