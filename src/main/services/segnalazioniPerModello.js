// Le segnalazioni dell'utente come le legge il modello per ritirarne una (#1742): l'elenco da cui sceglie e l'esito.
// Logica pura: chi ritira è azioni/segnalazioni.js. Prove: tests/unit/ritiraFeedbackChat.test.mjs.
'use strict';

// Le altre servono solo a dire perché «quella di ieri» non si ritira: ne bastano poche, e l'esito dice quante restano fuori.
const ALTRE_MAX = 10;
const TITOLO_MAX = 120;
const STATI = {
  in_partenza: 'in partenza', inviata: 'in coda', non_partita: 'non partita', risolta: 'risolta', chiusa: 'chiusa', ritirata: 'ritirata',
};

const senzaCancelletto = (v) => String(v ?? '').trim().replace(/^#/, '');

/** Come si chiama una segnalazione in una riga: il titolo, o l'inizio del testo. */
function titoloDi(voce) {
  const t = String(voce.titolo || voce.testo || '').replace(/\s+/g, ' ').trim();
  return t.length > TITOLO_MAX ? `${t.slice(0, TITOLO_MAX - 1).trimEnd()}…` : (t || 'senza testo');
}

/** Tutte quelle che si ritirano, poi le ultime altre; le più recenti prima. */
function perScegliere(voci) {
  const riga = (v) => ({
    id: v.num ? `#${senzaCancelletto(v.num)}` : v.id, titolo: titoloDi(v), quando: v.creataIl, stato: v.stato, siRitira: !!v.siRitira,
  });
  const recenti = [...voci].sort((a, b) => String(b.creataIl).localeCompare(String(a.creataIl)));
  const altre = recenti.filter((v) => !v.siRitira);
  return {
    segnalazioni: [...recenti.filter((v) => v.siRitira), ...altre.slice(0, ALTRE_MAX)].map(riga),
    ...(altre.length > ALTRE_MAX ? { fuori: altre.length - ALTRE_MAX } : {}),
  };
}

function quando(iso) {
  const t = Date.parse(iso || '');
  return Number.isFinite(t) ? new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'data ignota';
}

/** `nomiSalvati`: chi chiama imbusta i titoli, che può aver scritto un modello leggendo una pagina. */
function esito(action, o, nomiSalvati) {
  if (o.ritirata) return `Ritirata: chi la stava lavorando si ferma. Dillo all'utente in una riga.\n${nomiSalvati([action._titolo || 'senza testo'])}`;
  if (o.error) return `Segnalazione NON ritirata. ${o.error} Dillo all'utente in una riga.`;
  if (!Array.isArray(o.segnalazioni)) return 'Segnalazione NON ritirata.';
  if (!o.segnalazioni.length) return 'L\'utente non ha segnalazioni nel suo elenco: non c\'è niente da ritirare. Diglielo in una riga.';
  const righe = o.segnalazioni.map((s) => `${s.id} · ${s.titolo} · ${quando(s.quando)} · ${STATI[s.stato] || s.stato} · ${s.siRitira ? 'si può ritirare' : 'non si ritira'}`);
  const testa = o.trovata === false
    ? 'Nessuna segnalazione con quell\'id: niente di ritirato. Queste sono quelle dell\'utente'
    : 'Le segnalazioni dell\'utente, nessuna ancora ritirata da questa chiamata';
  return `${testa}, le più recenti prima${o.fuori ? ` (più altre ${o.fuori} vecchie che non si ritirano)` : ''}. Se è chiaro quale vuole ritirare, `
    + `richiama filo_su_di_se(ritira_feedback) col suo id; se non lo è, chiediglielo.\n${nomiSalvati(righe)}`;
}

module.exports = { perScegliere, titoloDi, senzaCancelletto, esito };
