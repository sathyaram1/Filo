// Quanto manca a un feedback in parole (SPEC-FILA § 2.10, #3034), uguale per Gestione e per manutentore.mjs: i numeri li
// calcola il server (routine/filaQuanto.js); qui solo il testo. Un numero che non si sa è un trattino, mai uno zero.
// Prove: tests/unit/filaQuanto.test.mjs.
(function (global) {
  'use strict';

  const una = (v) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
  const numero = (v) => (v !== null && v !== '' && Number.isFinite(Number(v)) ? String(v).replace('.', ',') : '-');

  /** «2 davanti, circa 1,5 giorni»: i giorni solo se il server li sa (con zero fusioni non li manda). PURA. */
  function quantoManca(l) {
    if (!l || !Number.isInteger(l.davanti)) return '';
    return `${l.davanti} davanti${Number.isFinite(l.giorni) ? `, circa ${numero(l.giorni)} giorni` : ', giorni -'}`;
  }

  /** Una voce di quanto manca (fila.quanto del server) in parole, '' se non ha posto. PURA. */
  function testoVoce(v) {
    if (!v || typeof v !== 'object') return '';
    if (v.posto === 2 || v.posto === 3) return `in fila (${v.posto}): ${quantoManca(v) || 'posto non stimato'}`;
    if (v.posto === 1 && v.motivo === 'fermo') return `a 1, fermo${v.su ? `: ${una(v.su)}` : ''}`;
    if (v.posto === 1) return `a 1, da giudicare: ${Number.isInteger(v.lettiPrima) ? v.lettiPrima : '-'} letti prima di lui`;
    if (v.posto === 0) return 'a 0, nel catalogo: non si legge a giro';
    return '';
  }

  // Le voci arrivano dal server per id: si tiene solo la forma attesa, il resto cade (un testo storto non entra in pagina).
  const MAX_VOCI = 20000;
  const ID_RE = /^[A-Za-z0-9_-]{1,128}$/;
  const intero = (v) => (Number.isInteger(v) && v >= 0 ? v : undefined);

  /** La risposta di ownerManutentore fila.quanto ridotta alla forma attesa: { accesa, voci: { id: voce } }. PURA. */
  function rispostaPulita(r) {
    if (!r || typeof r !== 'object' || r.accesa !== true) return { accesa: false, voci: {} };
    const voci = {};
    const grezze = r.voci && typeof r.voci === 'object' ? Object.entries(r.voci).slice(0, MAX_VOCI) : [];
    for (const [id, v] of grezze) {
      if (!ID_RE.test(id) || !v || typeof v !== 'object' || ![0, 1, 2, 3].includes(v.posto)) continue;
      const voce = { numero: una(v.numero).slice(0, 20), posto: v.posto };
      for (const k of ['davanti', 'lettiPrima']) if (intero(v[k]) !== undefined) voce[k] = v[k];
      if (Number.isFinite(v.giorni) && v.giorni >= 0) voce.giorni = v.giorni;
      if (v.motivo === 'fermo' || v.motivo === 'da_giudicare') voce.motivo = v.motivo;
      if (typeof v.su === 'string' && v.su.trim()) voce.su = una(v.su).slice(0, 200);
      voci[id] = voce;
    }
    return { accesa: true, voci };
  }

  global.SN_FILA_QUANTO = Object.freeze({ numero, quantoManca, testoVoce, rispostaPulita });
})(typeof globalThis !== 'undefined' ? globalThis : self);
