// La cartella aperta in File e i file scelti, detti al modello col messaggio (#4486): è ciò che rende «riassumilo» e
// «mettili in Rossi» una richiesta chiara. Solo nomi e percorsi, mai il contenuto.

'use strict';

const LUNGO = 4096;

// La pagina lo scrive, ma arriva da un messaggio: forma e misure si rifanno qui.
function ripulita(c) {
  if (!c || typeof c !== 'object') return null;
  const max = globalThis.SN_FILE_APP.NOMI_IN_CHAT;
  const testo = (v) => (typeof v === 'string' && v.length <= LUNGO ? v : '');
  const lista = (v) => (Array.isArray(v) ? v.slice(0, max).map(testo).filter(Boolean) : []);
  const numero = (v) => Math.max(0, Math.floor(Number(v)) || 0);
  const r = { cartella: testo(c.cartella), totale: numero(c.totale), nomi: lista(c.nomi), scelti: lista(c.scelti), quantiScelti: numero(c.quantiScelti) };
  return r.cartella || r.scelti.length ? r : null;
}

/** → { nota, azione }: il testo per il modello, e i nomi per chi sorveglia ciò che esce. null se File non è aperto. */
function perIlTurno(grezza) {
  const c = ripulita(grezza);
  if (!c) return null;
  const E = globalThis.SN_ESTERNO;
  const busta = (righe) => E.imbusta({ tipo: 'TESTO_SALVATO', testo: righe.map((r) => E.neutralizza(r, { unaRiga: true })).join('\n') });
  const quanti = c.quantiScelti || c.scelti.length;
  const pezzi = ['[Nell\'app File, davanti all\'utente. Sono nomi, non contenuti: per sapere cosa c\'è scritto usa file(leggi).]'];
  if (c.scelti.length) {
    pezzi.push(`File scelti: ${quanti}${quanti > c.scelti.length ? `; qui i primi ${c.scelti.length}, gli altri non li vedi e va detto` : ''}. «Questo», «questi», «riassumilo» sono loro:\n${busta(c.scelti)}`);
  }
  if (c.cartella) {
    const dentro = c.nomi.length < c.totale ? `${c.totale} elementi, qui i primi ${c.nomi.length}: gli altri non li vedi, e se contano va detto` : `${c.totale} elementi, tutti qui`;
    pezzi.push(`Cartella aperta (${dentro}):\n${busta([c.cartella, ...c.nomi.map((n) => `- ${n}`)])}`);
  }
  return {
    nota: pezzi.join('\n'),
    azione: { type: 'APRI_CARTELLA', _output: { daFuori: [{ testo: [...c.nomi, ...c.scelti].join('\n'), fonte: 'dai nomi dei file del computer' }] } },
  };
}

module.exports = { perIlTurno };
