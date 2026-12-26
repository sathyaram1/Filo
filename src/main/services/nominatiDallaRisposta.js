// I documenti e le pagine salvate che la risposta della chat nomina, da mostrare come bottoni sotto di lei (#845).
// Logica pura sugli esiti del turno: la chiama src/main/services/turnoChiusura.js a risposta finita.

'use strict';

const ChatArchive = () => globalThis.SN_CHAT_ARCHIVE;

// I documenti trovati con CERCA_DOCUMENTI che la risposta nomina, come azioni APRI_FILE da aggiungere. Nessuna se il
// modello ne ha già mostrato uno: la scelta è sua. Al massimo tre, nell'ordine in cui la risposta li nomina.
// Nominato vuol dire il nome del file come parola a sé, non una parola comune che ci coincide («ricevuta» per
// ricevuta.pdf: senza estensione vale solo un nome che non è una parola, come scan_00231), e non scartato («non X»).
const NEGA_FILE = /(?<![\p{L}])(?:non|né|nè|ne'|not|anziché|anziche|invece di|piuttosto che)(?![\p{L}])[^.;:!?\n,(]{0,12}$/iu;
function posizioneDelNome(testo, nome) {
  for (let i = testo.indexOf(nome); i >= 0; i = testo.indexOf(nome, i + 1)) {
    const prima = i > 0 ? testo[i - 1] : '';
    const dopo = testo[i + nome.length] || '';
    if (/[\p{L}\p{N}_]/u.test(prima) || /[\p{L}\p{N}_]/u.test(dopo)) continue;
    const clausola = testo.slice(Math.max(0, i - 60), i).split(/[.;:!?\n,(]/).pop();
    if (NEGA_FILE.test(clausola)) continue;
    return i;
  }
  return -1;
}
function fileNominatiDallaRisposta(textReply, azioni) {
  const testo = String(textReply || '').toLowerCase();
  const lista = Array.isArray(azioni) ? azioni : [];
  if (!testo || lista.some((x) => x && String(x.type || '').toUpperCase() === 'APRI_FILE')) return [];
  const trovati = [];
  for (const x of lista) {
    if (!x || String(x.type || '').toUpperCase() !== 'CERCA_DOCUMENTI' || !x._output) continue;
    for (const r of Array.isArray(x._output.risultati) ? x._output.risultati : []) {
      if (!r || !r.percorso || trovati.some((o) => o.r.percorso === r.percorso)) continue;
      const nome = String(r.nome || '').toLowerCase();
      const senzaEstensione = nome.replace(/\.[^.]+$/, '');
      let i = nome.length >= 3 ? posizioneDelNome(testo, nome) : -1;
      if (i < 0 && senzaEstensione.length >= 5 && /[^\p{L}\s]/u.test(senzaEstensione)) i = posizioneDelNome(testo, senzaEstensione);
      if (i >= 0) trovati.push({ r, i });
    }
  }
  return trovati.sort((a, b) => a.i - b.i).slice(0, 3)
    .map(({ r }, k) => ({ type: 'APRI_FILE', percorso: r.percorso, etichetta: r.nome, _callId: `trovato_${k}` }));
}

// #845 — le pagine trovate con CERCA_SALVATE che la risposta nomina diventano bottoni sotto la risposta, nell'ordine in
// cui le nomina (`_output.nominate`). Nominata vuol dire il titolo, un suo pezzo di almeno due parole fra « - », « | » o
// «: », l'indirizzo o una parola lunga del titolo che le altre trovate non hanno (i modelli accorciano e raccontano);
// non scartata («non X»), né già aperta. Una sola trovata, e una risposta che non dice di no: è lei.
function nomiDellaSalvata(p, piano) {
  const titolo = piano(p.title);
  const nomi = titolo.length >= 4 ? [titolo] : [];
  for (const pezzo of titolo.split(/\s[-–—|·:]\s|:\s/)) {
    const t = pezzo.trim();
    if (t !== titolo && t.length >= 8 && t.includes(' ')) nomi.push(t);
  }
  const indirizzo = piano(String(p.url || '').replace(/^https?:\/\//i, '').replace(/\/+$/, ''));
  if (indirizzo.length >= 6) nomi.push(indirizzo);
  return nomi;
}
// Parole che una risposta sulle pagine salvate dice comunque («salvata il 3 ottobre», «eccola»): non nominano nessuna.
const PAROLE_DELLA_RISPOSTA = new Set([
  'salvata', 'salvato', 'salvate', 'salvati', 'pagina', 'pagine', 'trovata', 'trovato', 'trovate', 'trovati', 'aperta',
  'aperto', 'aperte', 'ricerca', 'eccola', 'eccole', 'eccolo', 'gennaio', 'febbraio', 'aprile', 'maggio', 'giugno',
  'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre', 'lunedi', 'martedi', 'mercoledi', 'giovedi',
  'venerdi', 'sabato', 'domenica',
]);
const NEGA_RISPOSTA = /(?<![\p{L}])(?:non|nessun[aeo]?|niente|nulla)(?![\p{L}])/iu;
function paroleSoloSue(p, pagine, cercate, piano) {
  const parole = (s) => piano(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const altre = new Set(pagine.filter((q) => q !== p).flatMap((q) => parole(q.title)));
  return ChatArchive().terminiCheDistinguono(parole(p.title)).filter((w) => w.length >= 6 && !/^\d+$/.test(w)
    && !PAROLE_DELLA_RISPOSTA.has(w) && !altre.has(w) && !cercate.some((c) => w.startsWith(c)));
}
function segnaSalvateNominate(textReply, azioni) {
  const piano = (s) => ChatArchive().normalizeForSearch(String(s || '')).replace(/[«»"“”‘’*_`]/g, ' ').replace(/\s+/g, ' ').trim();
  const testo = piano(textReply);
  const lista = Array.isArray(azioni) ? azioni : [];
  // Aperte o tolte nello stesso turno non sono più in lista: il loro bottone non aprirebbe niente.
  const fuori = (x) => x && x._output && ((String(x.type || '').toUpperCase() === 'APRI_SALVATA' && x._output.aperta)
    || (String(x.type || '').toUpperCase() === 'TOGLI_SALVATA' && x._output.tolta));
  const aperte = new Set(lista.filter(fuori).map((x) => x._output.id));
  // Due ricerche nello stesso turno possono trovare la stessa pagina: il bottone è uno.
  const giaMostrate = new Set();
  for (const x of lista) {
    if (!x || String(x.type || '').toUpperCase() !== 'CERCA_SALVATE' || !x._output || !Array.isArray(x._output.pagine) || x._output.tolte) continue;
    const trovate = [];
    const pagine = x._output.pagine.filter((p) => p && p.id);
    const cercate = (Array.isArray(x._output.cercatoCon) ? x._output.cercatoCon : String(x._output.cercato || '').split(/\s+/))
      .map((w) => piano(w).replace(/[aeiou]$/, '')).filter((w) => w.length >= 3);
    for (const p of pagine) {
      if (aperte.has(p.id) || giaMostrate.has(p.id)) continue;
      let i = -1;
      const nomi = testo ? [...nomiDellaSalvata(p, piano), ...paroleSoloSue(p, pagine, cercate, piano)] : [];
      for (const nome of nomi) {
        const k = posizioneDelNome(testo, nome);
        if (k >= 0 && (i < 0 || k < i)) i = k;
      }
      if (i >= 0) { trovate.push({ id: p.id, i }); giaMostrate.add(p.id); }
    }
    // Una pagina sola trovata con tutte le parole, e una risposta che la racconta senza nominarla né dire di no: è lei.
    const sola = pagine.length === 1 && !x._output.allargata ? pagine[0] : null;
    if (!trovate.length && sola && testo && !aperte.has(sola.id) && !giaMostrate.has(sola.id) && !NEGA_RISPOSTA.test(testo)) {
      trovate.push({ id: sola.id, i: 0 });
      giaMostrate.add(sola.id);
    }
    x._output.nominate = trovate.sort((a, b) => a.i - b.i).map((t) => t.id);
  }
}

module.exports = { fileNominatiDallaRisposta, segnaSalvateNominate };
