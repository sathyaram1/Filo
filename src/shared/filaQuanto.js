// Quanto manca a un feedback in parole (SPEC-FILA § 2.10, #3034), uguale per Gestione e per manutentore.mjs: i numeri li
// calcola il server (routine/filaQuanto.js); qui solo il testo. Un numero che non si sa è un trattino, mai uno zero.
// Prove: tests/unit/filaQuanto.test.mjs.
(function (global) {
  'use strict';

  // I posti e i motivi del posto 1 sono un dato condiviso col server (FEEDBACK-STATES.md §3c): si leggono, mai si ricopiano.
  if (!global.SN_FB_TRANSITIONS && typeof require === 'function') require('./feedbackTransitions.js');
  const T = global.SN_FB_TRANSITIONS;
  if (!T || !T.POSTI) throw new Error('SN_FB_TRANSITIONS mancante: carica shared/feedbackTransitions.js prima di filaQuanto.js');
  const RUOLO = (posto) => (Number.isInteger(posto) ? T.POSTI[posto] || '' : '');

  const una = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const numero = (v) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? String(v).replace('.', ',') : '-');
  /** «1 giorno», «3 lavori»: la parola segue il numero; con un numero che non si sa resta il plurale. PURA. */
  const conta = (n, uno, tanti) => `${numero(n)} ${Number(n) === 1 ? uno : tanti}`;
  /** «circa 1 giorno», «circa 1,5 giorni»; '' se i giorni non si sanno. PURA. */
  const circaGiorni = (g) => (Number.isFinite(g) ? `circa ${conta(g, 'giorno', 'giorni')}` : '');

  /** «2 davanti, circa 1,5 giorni»: i giorni solo se il server li sa (con zero fusioni non li manda). PURA. */
  function quantoManca(l) {
    if (!l || !Number.isInteger(l.davanti)) return '';
    return `${l.davanti} davanti${Number.isFinite(l.giorni) ? `, ${circaGiorni(l.giorni)}` : ', giorni -'}`;
  }

  /** Una voce di quanto manca (dal server) in parole, '' se non ha posto. PURA. */
  function testoVoce(v) {
    if (!v || typeof v !== 'object') return '';
    const ruolo = RUOLO(v.posto);
    if (ruolo === 'emergenza' || ruolo === 'fila') return `in fila (${v.posto}): ${quantoManca(v) || 'posto non stimato'}`;
    if (ruolo === 'fuori' && v.motivo === 'fermo') return `a ${v.posto}, fermo${v.su ? `: ${una(v.su)}` : ''}`;
    if (ruolo === 'fuori') {
      return `a ${v.posto}, da giudicare: ${Number.isInteger(v.lettiPrima) ? conta(v.lettiPrima, 'letto', 'letti') : '- letti'} prima di lui`
        + (v.rimandi > 0 ? `, rimandato ${conta(v.rimandi, 'volta', 'volte')}` : '');
    }
    if (ruolo === 'catalogo') return `a ${v.posto}, nel catalogo: non si legge a giro`;
    return '';
  }

  // Le voci arrivano dal server per id: si tiene solo la forma attesa, il resto cade (un testo storto non entra in pagina).
  const MAX_VOCI = 20000;
  const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
  const intero = (v) => (Number.isInteger(v) && v >= 0 ? v : undefined);

  /** Il posto di chi aspetta gli unit sulla fusione (#3746), quando il server lo manda: { fusioni: { quanti, posti: { id: n } } }. PURA. */
  function fusioniPulite(f) {
    if (!f || typeof f !== 'object' || !intero(f.quanti) || !f.posti || typeof f.posti !== 'object') return {};
    const posti = Object.entries(f.posti).slice(0, MAX_VOCI).filter(([id, n]) => ID_RE.test(id) && intero(n) && n <= f.quanti);
    return { fusioni: { quanti: f.quanti, posti: Object.fromEntries(posti) } };
  }

  /** «4° su 37», '' se il posto non si sa. PURA. */
  function testoFusione(f, id) {
    const n = f && f.posti && Object.prototype.hasOwnProperty.call(f.posti, id) ? f.posti[id] : 0;
    return n ? `${n}° su ${f.quanti}` : '';
  }

  /** La risposta di `quanto` (ownerManutentore) ridotta alla forma attesa: { accesa, voci: { id: voce } }, più `fusioni`. PURA. */
  function rispostaPulita(r) {
    if (!r || typeof r !== 'object' || r.accesa !== true) return { accesa: false, voci: {}, ...fusioniPulite(r && r.fusioni) };
    const voci = {};
    const grezze = r.voci && typeof r.voci === 'object' ? Object.entries(r.voci).slice(0, MAX_VOCI) : [];
    for (const [id, v] of grezze) {
      if (!ID_RE.test(id) || !v || typeof v !== 'object' || !RUOLO(v.posto)) continue;
      const voce = { numero: una(v.numero).slice(0, 20), posto: v.posto };
      // `rimandi`: quante volte il giro di lettura l'ha rimandato (SPEC-FILA § 3.5), quando il server lo scrive.
      for (const k of ['davanti', 'lettiPrima', 'rimandi']) if (intero(v[k]) !== undefined) voce[k] = v[k];
      if (Number.isFinite(v.giorni) && v.giorni >= 0) voce.giorni = v.giorni;
      if (T.POSTO_UNO_MOTIVI.includes(v.motivo)) voce.motivo = v.motivo;
      if (typeof v.su === 'string' && v.su.trim()) voce.su = una(v.su).slice(0, 200);
      voci[id] = voce;
    }
    return { accesa: true, voci, ...fusioniPulite(r.fusioni) };
  }

  const NUM_RE = /^\d{1,7}(\.\d{1,4})?$/;
  const numDi = (v) => { const n = una(v).replace(/^#/, ''); return NUM_RE.test(n) ? n : ''; };
  const MAX_LAVORI = 5000;

  /**
   * `fila` dello stato del manutentore (ownerManutentore `stato`) nella forma che Gestione usa: lunghezza, tetto, perché
   * ogni lavoro in fila non parte (per numero), incagliati. null se non c'è o ha dato errore. PURA.
   */
  function statoPulito(f) {
    if (!f || typeof f !== 'object' || f.errore) return null;
    const lavori = {};
    let ultimo = null;
    for (const l of (Array.isArray(f.lavori) ? f.lavori : []).slice(0, MAX_LAVORI)) {
      const n = l && numDi(l.numero);
      if (!n) continue;
      ultimo = l;
      const voce = {};
      if (l.partito === true) voce.partito = true;
      else if (l.parte === true) voce.parte = true;
      if (typeof l.perche === 'string' && l.perche.trim()) voce.perche = una(l.perche).slice(0, 300);
      lavori[n] = voce;
    }
    const incagliati = (Array.isArray(f.incagliati) ? f.incagliati : []).slice(0, 200).map((x) => ({
      numero: numDi(x && x.numero),
      ore: intero(x && x.ore) !== undefined ? x.ore : null,
      dietro: (Array.isArray(x && x.dietro) ? x.dietro : []).map(numDi).filter(Boolean).slice(0, 50),
      ...(x && typeof x.perche === 'string' && x.perche.trim() ? { perche: una(x.perche).slice(0, 300) } : {}),
    })).filter((x) => x.numero);
    const intOnull = (v) => (intero(v) !== undefined ? v : null);
    return {
      tetto: intOnull(f.tetto), inFila: intOnull(f.inFila), emergenze: intOnull(f.emergenze),
      // La fila in giorni è quanto manca all'ultimo lavoro: la stessa stima del server, senza una regola nuova.
      giorni: ultimo && Number.isFinite(ultimo.giorni) && ultimo.giorni >= 0 ? ultimo.giorni : null,
      lavori, incagliati,
    };
  }

  global.SN_FILA_QUANTO = Object.freeze({ numero, conta, circaGiorni, quantoManca, testoVoce, testoFusione, rispostaPulita, statoPulito });
})(typeof globalThis !== 'undefined' ? globalThis : self);
