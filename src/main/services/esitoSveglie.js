// Cosa legge il modello dopo una MODIFICA_SVEGLIA (azioni/sveglie.js): cosa è cambiato davvero e perché il resto no.
// `nomi` imbusta ciò che viene dalle etichette: non è parola di Filo.
function esitoPerModello(action, output, nomi) {
  const come = globalThis.SN_ESITO.ripartenza(action);
  const fatte = !come ? 'Spostate' : come.ripeti ? 'Ripartite da capo con la loro durata' : `Posposte di ${come.minuti} min`;
  const righe = [];
  if (output.updated.length) righe.push(`${fatte}:\n${nomi(output.esiti || output.updated)}`);
  const perMotivo = new Map();
  for (const x of output.rifiutate || []) perMotivo.set(x.perche, [...(perMotivo.get(x.perche) || []), x.nome].filter(Boolean));
  for (const [perche, quali] of perMotivo) righe.push(`NON toccate (${perche})${quali.length ? `:\n${nomi(quali)}` : '.'}`);
  if (!righe.length && output.error) righe.push(`Niente è cambiato: ${output.error}.`);
  if (!righe.length) return 'Nessuna sveglia o timer corrispondeva: niente è cambiato. Non ripetere uguale: chiedi all\'utente quale intende.';
  if (!output.updated.length) righe.push('Non ripetere uguale: di\' all\'utente il motivo in una riga.');
  return righe.join('\n');
}

module.exports = { esitoPerModello };
