// Quale fusione su main è quella del lavoro stesso di un feedback (riaperto, non risolto), e la forma degli oggetti che
// la dicono: «merge-gate: #N …» del cancello e «finish: <ramo> via server …» delle fusioni chieste al server. Fonte unica:
// il server la incorpora al deploy (filo-security tools/bake-shared.js). Prove: tests/unit/fusionePropria.test.mjs.

(function (global) {
  'use strict';

  // La forma dei numeri che il server scrive: #N principale, #N.k figlio (k da 1), senza zeri davanti.
  const NUMERO_RE = /^#?([1-9]\d{0,6}(?:\.[1-9]\d{0,3})?)$/;
  const NUMERO_MAX_CHARS = 20;
  const PREFISSO_FINISH = 'finish: ';
  const CORPO_FINISH = ' via server';
  const STAMPO_RE = /^\d{8}T\d{6}Z$/;

  /** «1680», «#1680», «1680.2» → «1680» / «1680.2»; altrimenti ''. PURA. */
  function numeroFeedback(raw) {
    const s = String(raw == null ? '' : raw);
    const m = s.length <= NUMERO_MAX_CHARS ? NUMERO_RE.exec(s.trim()) : null;
    return m ? m[1] : '';
  }

  /**
   * L'espressione (ERE di git, valida anche in JavaScript) che riconosce «#N» citato da solo: #1680 sì, #16800 e il
   * figlio #1680.2 no, la fine della frase («#1680.») sì. PURA.
   */
  function regexCitazione(num) {
    const n = numeroFeedback(num);
    if (!n) throw new Error(`numero di feedback non valido: "${String(num).slice(0, 20)}"`);
    return `#${n.replace('.', '\\.')}($|[^0-9.]|\\.($|[^0-9]))`;
  }

  /** L'oggetto della fusione di `ramo` chiesta al server; `perche`, se c'è, fra parentesi in coda. PURA. */
  function oggettoFinish(ramo, perche = '') {
    const coda = String(perche || '').trim();
    return `${PREFISSO_FINISH}${String(ramo || '').trim()}${CORPO_FINISH}${coda ? ` (${coda})` : ''}`;
  }

  /** Il ramo che un oggetto scritto da oggettoFinish nomina, o '' se l'oggetto non è di quella forma. PURA. */
  function ramoDiFinish(oggetto) {
    const s = String(oggetto || '');
    if (!s.startsWith(PREFISSO_FINISH)) return '';
    const resto = s.slice(PREFISSO_FINISH.length);
    const i = resto.indexOf(CORPO_FINISH);
    if (i <= 0) return '';
    const ramo = resto.slice(0, i);
    const dopo = resto.slice(i + CORPO_FINISH.length);
    return /\s/.test(ramo) || !(dopo === '' || dopo.startsWith(' (')) ? '' : ramo;
  }

  /** L'id del feedback nella forma che ha nei nomi dei rami (un uuid tiene i trattini). PURA. */
  function idNelRamo(id) {
    return String(id || '').replace(/[^A-Za-z0-9._-]/g, '');
  }

  /** L'oggetto è la fusione del cancello per il lavoro di #N («merge-gate: #N …»), non di un altro che lo cita. PURA. */
  function delCancello(oggetto, num) {
    return !!numeroFeedback(num) && new RegExp(`^merge-gate: ${regexCitazione(num)}`).test(String(oggetto || ''));
  }

  /** L'oggetto è la fusione chiesta al server del ramo del feedback `id` («worker/<id>-<ora>»), che il numero non lo dice. PURA. */
  function delSuoRamo(oggetto, id) {
    const k = idNelRamo(id);
    const ramo = ramoDiFinish(oggetto).replace(/^origin\//, '');
    const testa = `worker/${k}-`;
    return !!k && ramo.startsWith(testa) && STAMPO_RE.test(ramo.slice(testa.length));
  }

  /** La fusione del lavoro stesso del feedback #`num` (id `id`): del cancello, o del suo ramo approvata dall'owner. PURA. */
  function propria(oggetto, num, id = '') {
    return delCancello(oggetto, num) || delSuoRamo(oggetto, id);
  }

  global.SN_FUSIONE_PROPRIA = {
    numeroFeedback, regexCitazione, oggettoFinish, ramoDiFinish, idNelRamo, delCancello, delSuoRamo, propria,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
