// Lo scaricamento che chiede la chat (#426): parte come un clic sul link (wc.downloadURL) e lo segue downloads.js, con la
// stessa voce, gli stessi avvisi e la stessa domanda sui programmi. Qui si aspetta soltanto di sapere se è partito, e
// con che nome: niente di suo sul disco.

const chiesti = new Map();
const ATTESA_CHAT_MS = 20000;
function chiaveChiesta(url) {
  try { return new URL(String(url || '')).href; } catch (_) { return String(url || ''); }
}
// Un pulsante che crea il file nella pagina (#1829) non ha un indirizzo da aspettare: si aspetta il primo file che parte
// da quella scheda. `premi` lo preme e dice se l'ha trovato; `dopo`, se il file non parte, cosa c'è ora da premere
// (un'esportazione apre spesso un riquadro col suo «Scarica»).
const chiaveScheda = (wc) => `scheda:${wc.id}`;
const ATTESA_PULSANTE_MS = 8000;

// Un sito che Filo non aprirebbe (bloccato) o non leggerebbe (pericoloso) non si scarica nemmeno: le stesse due regole, per
// l'indirizzo chiesto, la pagina del pulsante, il suo link e ogni rimando (#1829). `wc`: la scheda da cui scende, con gli
// «Apri comunque» e i «Procedi» che l'utente ci ha già dato. → (url) => l'esito che ferma, o null.
function controlloDelSito(sender, wc) {
  const { winOf, schedaDelWc } = require('./handlersComuni');
  const scheda = schedaDelWc(wc);
  const tab = scheda && scheda.tab;
  const tm = (scheda && scheda.tm) || winOf(sender)?._filoTabs || null;
  const guarda = require('./porteUscita').analizzaPer(sender);
  const analizza = guarda && ((u, ctx) => {
    const v = guarda(u, ctx);
    return tab && v && v.level === 'pericoloso' ? tm._sbApplyState(tab, v) : v;
  });
  return (url) => {
    if (!/^https?:/i.test(String(url || ''))) return null;
    const d = tm && tm._decisioneBlocco(tab, url);
    if (d) return { avviato: false, causa: 'bloccato', host: d.host, reason: d.reason };
    // Sotto l'avviso rosso non si preme e non si prende niente, qualunque sito lo abbia fatto comparire.
    const avviso = tab && tab.sbAvviso && tab.sbAvviso.level === 'pericoloso' ? tab.sbAvviso : null;
    const PageRead = require('./pageRead');
    const p = avviso ? { motivo: PageRead.testoDelVerdetto(avviso.message) } : PageRead.pericoloso(url, analizza);
    return p ? { avviato: false, causa: 'pericoloso', host: new URL(avviso ? avviso.url : url).hostname, motivo: p.motivo || '' } : null;
  };
}

// `fermo`: il controllo qui sopra, che chi riceve il file rifà su ogni rimando prima di scriverlo sul disco.
function scaricaPerLaChat(wc, url, { premi = null, dopo = null, fermo = null } = {}) {
  const k = premi ? chiaveScheda(wc) : chiaveChiesta(url);
  const attesa = premi ? ATTESA_PULSANTE_MS : ATTESA_CHAT_MS;
  let premuto = null;
  return new Promise((ok) => {
    const prima = chiesti.get(k);
    if (prima) prima.risolvi({ avviato: false, causa: 'ripetuto' });
    const timer = setTimeout(async () => {
      let ora = {};
      try { ora = (premuto && dopo) ? (await dopo()) || {} : {}; } catch (_) {}
      voce.risolvi({ avviato: false, causa: 'nessuna_risposta', secondi: Math.round(attesa / 1000), ...(premuto ? { premuto: premuto.testo || true, simili: ora.simili || [], colSi: ora.colSi || [] } : {}) });
    }, attesa);
    const voce = {
      fermo,
      preso: () => { clearTimeout(timer); if (chiesti.get(k) === voce) chiesti.delete(k); },
      risolvi: (r) => {
        voce.preso();
        ok(r);
      },
    };
    chiesti.set(k, voce);
    if (!premi) {
      try { wc.downloadURL(k); } catch (_) { voce.risolvi({ avviato: false, causa: 'non_partito' }); }
      return;
    }
    Promise.resolve().then(premi).then((r) => {
      if (r && r.premuto) premuto = r;
      else voce.risolvi(nonPremuto(r));
    })
      .catch(() => voce.risolvi(nonPremuto(null)));
  });
}

/** Perché la ricerca del pulsante (Motore.esporta) non ha premuto niente, come esito dell'azione. */
function nonPremuto(r) {
  if (!r || !r.ok) return { avviato: false, causa: 'pagina_muta' };
  return { avviato: false, causa: 'pulsante', simili: r.simili || [], colSi: r.colSi || [] };
}

/** L'indirizzo cliccato e i suoi rimandi, fino a chi serve il file. */
function rimandiDi(item) {
  let c = null;
  try { c = item.getURLChain(); } catch (_) {}
  return Array.isArray(c) && c[0] ? c : [item.getURL()];
}

/** Chi in chat aspetta il file che sta nascendo, o null. `perIndirizzo`: l'aveva chiesto per indirizzo, non da un pulsante. */
function chiestoPer(item, webContents) {
  const perIndirizzo = chiesti.get(chiaveChiesta(rimandiDi(item)[0]));
  if (perIndirizzo) return { voce: perIndirizzo, perIndirizzo: true };
  const daScheda = webContents && !webContents.isDestroyed?.() ? chiesti.get(chiaveScheda(webContents)) : null;
  return daScheda ? { voce: daScheda, perIndirizzo: false } : null;
}

/** Perché il file chiesto in chat non deve arrivare sul disco, come esito dell'azione, o null. */
function daFermare({ voce, perIndirizzo }, item) {
  for (const u of voce.fermo ? rimandiDi(item) : []) {
    const no = voce.fermo(u);
    if (no) return no;
  }
  // Una pagina web non è il file che la chat cercava (#426). Un pulsante che la crea, o un allegato dichiarato, sì.
  const pagina = perIndirizzo && require('./riprovaConPagina').paginaAlPosto({
    tipo: item.getMimeType(), disposizione: item.getContentDisposition(), eraPagina: false,
  });
  return pagina ? { avviato: false, pagina: true } : null;
}

/** Filo ha fermato il file prima che nascesse la sua voce: la chat che lo aspetta lo sa subito, col motivo. */
function fermatoPrima(item, webContents, causa) {
  const chiesto = chiestoPer(item, webContents);
  if (chiesto) chiesto.voce.risolvi({ avviato: false, causa });
}

// Una voce nasce anche per un file che il sito rifiuta (non trovato, link scaduto) e si interrompe subito: alla chat si
// risponde quando il file scende davvero (#1829, giro 3). Un server lento che non ha ancora detto di no conta per partito.
const ATTESA_BYTE_MS = 4000;
function rispondiAllaChat(voce, item, dati) {
  voce.preso();
  let caduto = false;
  const partito = () => rispondi({ avviato: true, ...dati });
  const rifiutato = () => rispondi({ avviato: false, causa: 'rifiutato' });
  const timer = setTimeout(() => (caduto ? rifiutato() : partito()), ATTESA_BYTE_MS);
  const agg = (_e, state) => { caduto = state === 'interrupted'; if (!caduto && item.getReceivedBytes() > 0) partito(); };
  const fine = (_e, state) => (state === 'completed' ? partito() : state === 'cancelled' ? rispondi({ avviato: false, causa: 'annullato' }) : rifiutato());
  function rispondi(r) {
    clearTimeout(timer);
    try { item.removeListener('updated', agg); item.removeListener('done', fine); } catch (_) {}
    voce.risolvi(r);
  }
  item.on('updated', agg);
  item.once('done', fine);
}

/** Cosa sente il modello di uno scaricamento. Nomi di file e scritte dei pulsanti li sceglie il sito: tornano recintati. */
function esitoPerModello(o) {
  const E = globalThis.SN_ESTERNO;
  const recinta = (righe) => `\n${E.imbusta({ tipo: 'DATI_PAGINA', testo: righe.join('\n') })}`;
  const pulita = (t) => E.neutralizza(t || '', { unaRiga: true });
  if (o.avviato) {
    const busta = recinta([pulita(o.nome), ...(o.pulsante ? [`dal pulsante: ${pulita(o.pulsante)}`] : []), o.url || '']);
    if (o.domanda === 'programma') return `È un programma: il file aspetta la risposta dell'utente alla domanda «scaricarlo?» e non è ancora nei Download. Diglielo in una riga.${busta}`;
    if (o.domanda) return `Il file aspetta la risposta dell'utente alla domanda sul sito che scarica più file. Diglielo in una riga.${busta}`;
    return `Scaricamento partito: l'utente lo vede fra gli scaricamenti, con l'avanzamento e l'avviso alla fine. Non ripetere l'azione.${busta}`;
  }
  if (o.pagina) {
    return 'NON scaricato: l\'indirizzo porta a una pagina web, non a un file. Cerca nella pagina (web leggi) il link di '
      + 'esportazione o di download e scarica quello; se il file lo crea un pulsante (Esporta, Download…), richiama web(scarica) '
      + 'con l\'url della pagina e pulsante con la sua scritta. Se la pagina non offre né l\'uno né l\'altro, di\' all\'utente '
      + 'che il sito non offre un file da scaricare e proponi un\'alternativa (per esempio copiare il testo che serve).';
  }
  const simili = Array.isArray(o.simili) ? o.simili : [];
  // Comprano, mandano un modulo, eliminano: da qui non si premono mai, il clic normale ha già la domanda e lo scontrino.
  const colSi = Array.isArray(o.colSi) ? o.colSi : [];
  const colSiDetti = colSi.length
    ? `\nQuesti comprano, inviano dati, accedono o cambiano qualcosa sul sito: web(scarica) non li preme. Se l'utente vuole proprio questo, scheda(clicca) con lo stesso url ed elemento [n]: la conferma la dà lui.${recinta(colSi.map((x) => `- [${x.rif}] ${pulita(x.testo)}`))}`
    : '';
  if (o.causa === 'pulsante') {
    if (colSi.length && !simili.length) return `NON scaricato, nessun pulsante premuto.${colSiDetti}`;
    return `NON scaricato: nella pagina non c'è un pulsante con quella scritta.${simili.length ? ` Quelli che somigliano a un'esportazione, da riprovare con la scritta esatta:${recinta(simili.map((t) => `- ${pulita(t)}`))}` : ' Leggi la pagina (web leggi) per trovarne la scritta, o di\' all\'utente che non lo trovi.'}${colSiDetti}`;
  }
  if (o.causa === 'nessuna_scheda') {
    return 'NON scaricato: un pulsante si preme solo nella pagina aperta. Aprila (scheda apri) e richiama web(scarica) con lo stesso url e pulsante.';
  }
  if (o.causa === 'cambiata') {
    return 'NON scaricato: la pagina è cambiata: il pulsante, o l\'indirizzo a cui porta, non è più quello di prima. Per chiederlo di nuovo richiama web(scarica) con lo stesso url e pulsante.';
  }
  if (o.causa === 'nessuna_risposta' && o.premuto) {
    return `Pulsante premuto, ma in ${o.secondi || 'alcuni'} secondi non è partito nessun file: spesso apre un riquadro con le scelte (formato, Scarica). `
      + `Se fra quelli che ci sono adesso c'è il passo dopo, richiama web(scarica) con la sua scritta; se il file arriva, compare fra gli scaricamenti.${recinta([`premuto: ${pulita(o.premuto === true ? '' : o.premuto)}`, ...simili.map((t) => `- ${pulita(t)}`)])}${colSiDetti}`;
  }
  if (o.causa === 'rifiutato') {
    return 'NON scaricato: il sito non ha dato il file (non trovato, link scaduto, accesso negato) o la connessione è caduta. '
      + 'Se l\'indirizzo non viene da una pagina letta adesso, leggi la pagina (web leggi) e scarica il link che c\'è lì; '
      + 'altrimenti dillo all\'utente: la voce interrotta fra gli scaricamenti ha «Riprova».';
  }
  if (o.causa === 'bloccato' || o.causa === 'pericoloso') {
    const host = pulita(o.host) || 'quel sito';
    const chi = o.causa === 'bloccato' ? require('./siteBlock').motivoPerModello(o.reason)
      : `è un sito che Filo riconosce come pericoloso${o.motivo ? ` (${pulita(o.motivo)})` : ''}`;
    return `NON scaricato: ${host} ${chi}. Dillo all'utente in una riga, col motivo; non riprovare e non cercare un altro indirizzo per arrivarci. `
      + `Se lo vuole lo stesso, apre lui la pagina del sito, ${o.causa === 'bloccato' ? 'preme «Apri comunque»' : 'va oltre l\'avviso'} e poi te lo richiede.`;
  }
  const perche = {
    avviso: 'Filo l\'ha fermato con un avviso di sicurezza sulla scheda del sito: il file riparte da sé se lì l\'utente sceglie di andare avanti',
    negato: 'l\'utente ha detto di no agli scaricamenti che questo sito fa partire senza un suo clic',
    annullato: 'lo scaricamento è stato annullato',
    indirizzo: 'si scaricano solo indirizzi web (http o https)',
    nessuna_pagina: 'non c\'è una finestra da cui farlo partire',
    pagina_muta: 'la pagina non si lascia leggere, quindi non ho premuto niente',
    nessuna_risposta: `il sito non ha risposto${o.secondi > 0 ? ` entro ${o.secondi} secondi` : ' in tempo'}; se il file arriva, compare fra gli scaricamenti`,
    ripetuto: 'lo stesso indirizzo è stato chiesto di nuovo mentre questo aspettava',
  }[o.causa] || 'lo scaricamento non è partito';
  return `NON scaricato: ${perche}. Dillo all'utente in una riga; non ripetere l'azione uguale.`;
}

module.exports = { scaricaPerLaChat, controlloDelSito, nonPremuto, rimandiDi, chiestoPer, daFermare, fermatoPrima, rispondiAllaChat, esitoPerModello };
