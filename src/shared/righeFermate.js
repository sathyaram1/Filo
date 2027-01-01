// Cosa NON ha fatto Filo quando il guardiano ferma un'azione (#4501), ricavato dalla domanda del registro: «Spostare nel
// cestino questo file: …» → «Non ho spostato nel cestino «fattura.pdf»». Parte di righeAttivita.js, senza DOM.
// Prova: tests/unit/righeEsitoAPezzi.test.mjs.
(function (global) {
  'use strict';
  const PARTICIPI = [[/accedere$/, 'fatto l\'accesso'], [/aprire$/, 'aperto'], [/primere$/, 'presso'], [/tradurre$/, 'tradotto'], [/ridurre$/, 'ridotto'],
    [/scrivere$/, 'scritto'], [/leggere$/, 'letto'], [/mettere$/, 'messo'], [/chiudere$/, 'chiuso'], [/spegnere$/, 'spento'],
    [/accendere$/, 'acceso'], [/prendere$/, 'preso'], [/togliere$/, 'tolto'], [/scegliere$/, 'scelto'], [/correggere$/, 'corretto'],
    [/condividere$/, 'condiviso'], [/aggiungere$/, 'aggiunto'], [/nascondere$/, 'nascosto'], [/sospendere$/, 'sospeso'],
    [/scorrere$/, 'scorso'], [/rispondere$/, 'risposto'], [/are$/, 'ato'], [/ere$/, 'uto'], [/ire$/, 'ito']];
  function participio(infinito) {
    const v = infinito.toLowerCase();
    const r = PARTICIPI.find(([fine]) => fine.test(v));
    return r ? v.replace(r[0], r[1]) : '';
  }

  // «questo file», «questi 3 elementi», «un'impostazione»: la domanda mette i nomi sotto, la riga li mette al loro posto.
  const SENZA_NOME = / (?:quest[aeio] (?:\d+ )?|un'|\d+ )\p{L}+(?:, [^:\n]*| della sua memoria)?:\n$/u;
  const NOMI_MAX = 3;
  const NOME_MAX = 80;
  const corto = (t) => (t.length > NOME_MAX ? `${t.slice(0, NOME_MAX - 1)}…` : t);
  const nome = (v) => {
    const t = String(v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
    return t.includes('«') ? { citazione: corto(t), nuda: true } : { citazione: corto(/^(?:[A-Za-z]:[\\/]|[\\/~])/.test(t) ? t.split(/[\\/]/).pop() || t : t) };
  };
  function coiNomi(domanda) {
    const [testa, sotto] = domanda;
    if (typeof testa !== 'string' || !SENZA_NOME.test(testa) || !sotto || typeof sotto !== 'object') return null;
    const voci = Array.isArray(sotto.elenco) ? sotto.elenco : [sotto.citazione];
    if (!voci.length) return null;
    const visti = voci.slice(0, NOMI_MAX).map(nome);
    const altri = voci.length - visti.length;
    return [testa.replace(SENZA_NOME, ' '), ...visti.flatMap((v, i) => (i ? [!altri && i === visti.length - 1 ? ' e ' : ', ', v] : [v])), ...(altri ? [` e altri ${altri}`] : [])];
  }

  // `riga`: la prima riga della domanda a pezzi; `domanda`: tutta. null se non comincia con cosa farebbe Filo.
  function nonFatta(riga, domanda = []) {
    const [prima, ...resto] = coiNomi(domanda) || riga;
    const testa = typeof prima === 'string' ? prima.replace(/^Filo sta per (\p{Ll})/u, (_, c) => c.toUpperCase()) : prima;
    const m = typeof testa === 'string' && testa.match(/^(\p{Lu}\p{Ll}+re)(?= |$)/u);
    const fatto = m ? participio(m[1]) : '';
    if (!fatto) return null;
    const out = [testa.slice(m[1].length), ...resto]
      .map((p) => (typeof p === 'string' ? p.replace(/ (e|o) (\p{Ll}+(?:are|ere|ire|rre))(?= )/gu, (_, e, v) => ` ${e} ${participio(v)}`) : p));
    // In coda restano le spiegazioni («…: le pulizie non la chiudono») e i seguiti («… e chiuderne la scheda»): basta il gesto.
    const ultimo = out[out.length - 1];
    if (typeof ultimo === 'string') out[out.length - 1] = ultimo.replace(/ e \p{Ll}+r(?:la|lo|li|le|ne)(?: .*)?$/u, '').replace(/: \p{Ll}.*$/u, '').replace(/[\s.:?]+$/, '');
    out[0] = `${fatto === 'uscito' ? 'Non sono' : 'Non ho'} ${fatto}${out[0]}`;
    return out;
  }

  global.SN_RIGHE_FERMATE = { nonFatta };
})(typeof globalThis !== 'undefined' ? globalThis : self);
