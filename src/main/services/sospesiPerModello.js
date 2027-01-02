// L'elenco di ciò che aspetta l'utente e di ciò che è stato fermato (#4505), come lo legge il modello. Le righe coi tasti le
// vede già l'utente; di un ricordo fermato il testo qui non arriva. Chi le raccoglie è azioni/inSospeso.js.
'use strict';

const CHE = { proposta: 'aspetta l\'utente', attesa: 'ricordo che aspetta l\'utente', fermata: 'azione fermata', ricordo: 'ricordo fermato' };
const quando = (iso) => {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'data ignota';
};

/** `nomiSalvati`: chi chiama imbusta i testi, che possono venire da una mail o da una pagina. */
function esito(action, o, nomiSalvati) {
  if (o.error) return `Niente di cambiato. ${o.error}`;
  if (o.scartata) return 'Scartata: sotto la risposta l\'utente ha «Annulla». Dillo in una riga.';
  if (o.rimessa) return 'Rimessa fra le cose che aspettano: la riga coi tasti è sotto la risposta. Dillo in una riga.';
  if (o.incognito) return 'In una finestra in incognito questo elenco non c\'è: l\'utente lo trova da una finestra normale.';
  if (!Array.isArray(o.voci)) return 'Elenco non letto.';
  if (!o.voci.length) return 'Con questi filtri non c\'è niente. Dillo all\'utente in una riga.';
  const righe = o.voci.map((v, i) => [
    `${i + 1}. id ${v.id}`, CHE[v.tipo], v.testo || 'il testo lo vede solo l\'utente, nella riga', v.perche && `perché: ${v.perche}`, v.origine && `da: ${v.origine}`,
    quando(v.quando), v.volte > 1 && `${v.volte} volte`,
  ].filter(Boolean).join(' · '));
  const testa = o.quali === 'scartate'
    ? 'Le proposte scartate negli ultimi 30 giorni: l\'utente non le vede. Se ne vuole una, rimettila con rimetti e il suo id.'
    : 'Sotto la tua risposta l\'utente vede già queste righe, nello stesso ordine, coi tasti per decidere: non riscriverle, rispondi in una o due righe a ciò che ha chiesto. Il sì lo dà lui col tasto; se vuole scartarne una, usa scarta col suo id.';
  return `${testa}\n${nomiSalvati(righe)}`;
}

module.exports = { esito };
