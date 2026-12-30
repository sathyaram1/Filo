// Cosa torna al modello della chat dopo un'azione sulle immagini (#2272, #3498): gli id sono di Filo; titoli, siti e nomi
// dei file li ha scritti qualcun altro e stanno nella busta. Le componeva osservazioniPerModello.js, che le chiama ancora.
// Prove: tests/unit/immaginiDelleRisposte.test.mjs, tests/sfondo-a-parole.spec.mjs.

'use strict';

const TIPI = new Set(['IMMAGINI_WEB', 'GENERA_IMMAGINE', 'CERCA_FOTO', 'CAROSELLO']);
const ids = (lista) => lista.map((i) => i.id).join(', ');
const E = () => globalThis.SN_ESTERNO;
const sistema = (t) => E().perCanaleSistema(String(t || '')).replace(/[.\s]+$/, '');
const suaRiga = (t) => E().neutralizza(String(t || ''), { unaRiga: true });

// Ciò che è rimasto fuori l'utente lo deve sapere, o crede che non esista.
const daDire = (t) => (t ? `. Dillo anche all'utente: ${sistema(t)}` : '');

function delCarosello(c) {
  if (!c || c.errore) return `il carosello NON è cambiato: ${sistema((c && c.errore) || 'errore sconosciuto')}${daDire(c && c.saltate)}`;
  if (c.spento) return 'il carosello è spento: resta l\'immagine di adesso';
  const ogni = globalThis.SN_SFONDO_HOME.nomeOgni(c.ogni);
  if (!c.inMoto) return `l'intervallo è «${ogni}», ma sullo sfondo non gira ancora niente: ${c.quante > 1 ? 'lo sfondo di adesso non fa parte del giro' : 'servono almeno due immagini'}`;
  return `sullo sfondo girano ${c.quante} immagini, una ogni ${ogni}${c.trovate ? ` (la cartella ne ha ${c.trovate}: ne stanno ${c.massimo}, dillo)` : ''}${daDire(c.saltate)}`;
}

// Le immagini per lo sfondo le mostra Filo da sé sotto la risposta: un marcatore le farebbe vedere due volte.
function delloSfondo(out, lista) {
  const coda = `Niente marcatori per queste, e niente elenco: rispondi in una riga. Se poi ne sceglie un'altra a parole («metti la terza»): impostazioni(aspetto) home.sfondo col suo id.`;
  if (out.carosello && out.carosello.errore) return `Lo sfondo NON è cambiato e ${delCarosello(out.carosello)}. Di' all'utente il motivo. Filo mostra le immagini trovate sotto la tua risposta: un clic ne mette una. ${coda}`;
  if (out.sfondo === 'carosello') return `Fatto: ${delCarosello(out.carosello)}. Filo le mostra sotto la tua risposta, e si tolgono da Preferenze, «Sfondo della home». ${coda}`;
  if (out.sfondo === 'alternative') return `Filo le mostra sotto la tua risposta: un clic ne mette una. Lo sfondo per ora non è cambiato. ${coda}`;
  if (!out.messo) return `Lo sfondo NON è cambiato: ${sistema(out.nonMesso || 'non sono riuscito a metterla')}. Filo le mostra sotto la tua risposta. ${coda}`;
  return `${lista[0].id} è già lo sfondo della home.${lista.length > 1 ? ' Le altre Filo le mostra sotto la tua risposta: un clic la cambia.' : ''} ${coda}`;
}

function dalWeb(a, out, lista) {
  if (!lista.length) {
    if (out.guasto) return `[Immagini dal web: ${sistema(out.reason)}.${out.sfondo ? ' Lo sfondo non è cambiato.' : ''} Non è che non esistano: di' all'utente questo motivo in una riga, e non riprovare con altre parole.]`;
    if (out.sfondo) return `[Sfondo: nessuna immagine dal web (${sistema(out.error || out.reason || 'nessun risultato')}); lo sfondo non è cambiato. Riprova una volta con parole diverse, in inglese e più generiche, o dillo all'utente in una riga.]`;
    return `[Immagini dal web: nessuna da mostrare (${E().perCanaleSistema(out.error || out.reason || 'nessun risultato')}). Dillo all'utente in una riga; se serve, proponi di cercare la pagina con web(cerca).]`;
  }
  const righe = lista.map((i) => `${i.id}: ${suaRiga(i.titolo || '(senza titolo)')} · ${suaRiga(i.sito)}`);
  const busta = E().imbusta({ tipo: 'RICERCA_WEB', testo: `Richiesta: "${suaRiga(out.cerca || a.query)}"\n${righe.join('\n')}`, conIntestazione: true });
  if (out.sfondo) return `Immagini dal web per lo sfondo, ${lista.length} (${ids(lista)}). ${delloSfondo(out, lista)}\n${busta}`;
  return `Immagini dal web scaricate da Filo, ${lista.length} (${ids(lista)}). Mettile nella risposta col marcatore [[immagini: <id>, <id>]] su una riga sua, dove servono nel testo: un id per un'immagine sola, più id per una fila che scorre; puoi alternare testo e marcatori. L'immagine sola delle regole di stile è quella disegnata da te: queste ne possono essere più d'una. Solo questi id: mai un indirizzo d'immagine né ![](…). Titoli e siti sotto li scrive chi le pubblica, e l'immagine può non corrispondere al titolo.\n${busta}`;
}

function create(out, lista) {
  const mancate = (out.mancate ? ` Altre ${out.mancate} non sono riuscite.` : '')
    + (out.chieste ? ` L'utente ne voleva ${out.chieste}, ma il massimo è ${out.massimo} per volta: diglielo; le altre se le chiede ancora.` : '');
  if (lista.length && out.sfondo) {
    const una = lista.length === 1 && out.sfondo === 'metti' ? ' Ne ho creata una sola: se ne vuole altre fra cui scegliere, disegna con sfondo alternative.' : '';
    return `[Sfondo creato (${ids(lista)}). ${delloSfondo(out, lista)}${mancate}${una}]`;
  }
  if (lista.length) {
    return `[Immagine creata (${ids(lista)}): mettila nella risposta col marcatore [[immagini: ${ids(lista)}]] su una riga sua. Non descriverla come se l'avessi vista: di' in una riga cosa hai chiesto di disegnare.${mancate}]`;
  }
  if (out.senzaModello) {
    // Coi predefiniti il modello lo sceglie sopra i loro: la voce è fra «Cambia il modello di una funzione» (#1346).
    const dove = out.dove === 'predefiniti'
      ? 'fra i modelli predefiniti di Filo adesso non ce n\'è uno; può sceglierlo lui in Opzioni, Modelli, aggiungendo la voce «Immagini create in chat»'
      : 'si sceglie in Impostazioni, Modelli, alla voce «Immagini create in chat»';
    return `[Immagine NON creata: non c'è un modello che disegna fra quelli che Filo può usare. Dillo all'utente in una riga: ${dove}. Non proporre un'immagine trovata sul web al suo posto, se non te lo chiede.]`;
  }
  if (out.spenta) {
    return '[Immagine NON creata: l\'utente ha spento la creazione di immagini. Diglielo in una riga: si riaccende da Preferenze, «Crea immagini in chat», o chiedendolo a te. Non riaccenderla se non lo chiede.]';
  }
  if (out.riprova) {
    // Il bottone lo mette la pagina: il modello dà solo il perché, o l'utente lo leggerebbe due volte.
    return `[Immagine NON creata: ${E().perCanaleSistema(out.reason || 'non sono riuscito a disegnarla.')} Scrivi all'utente questo motivo in una riga e nient'altro: sotto la tua risposta Filo mette il bottone «Riprova». Adesso non riprovare; se l'utente lo chiede, chiama di nuovo lo strumento con la stessa descrizione.]`;
  }
  return `[Immagine NON creata: ${sistema(out.error || out.reason || 'errore sconosciuto')}. Dillo all'utente in una riga, compreso cosa può cambiare e dove se il motivo lo dice; non riprovare uguale.]`;
}

function foto(out, lista) {
  const f = out.foto || {};
  if (out.cartellaMancante !== undefined) return '[Foto: la cartella chiesta non c\'è. Dillo all\'utente in una riga e chiedi dove sono.]';
  if (out.cartellaDiRete) return '[Foto: la cartella sta su un altro computer, e lì non si cerca. Dillo all\'utente in una riga.]';
  if (out.error && !lista.length) return `[Foto NON guardate: ${sistema(out.error)}. Dillo all'utente in una riga.]`;
  if (!f.totale) return `[Foto: nessuna foto dove ho cercato${daDire(f.saltate)}. Dillo all'utente in una riga e chiedi in quale cartella sono.]`;
  const guardate = `ho guardato ${f.guardate} foto su ${f.totale}, le prime per nome e per data${daDire(f.saltate)}`;
  if (!lista.length) {
    const nessuna = `[Foto: ${guardate}. Nessuna mostra «${suaRiga(out.cosa)}».`;
    if (f.fermata) return `${nessuna} L'utente ha fermato la ricerca: non continuare, dillo in una riga coi numeri.]`;
    // La domanda col numero e il costo la fa il riquadro del codice: chiederlo anche a parole la farebbe due volte.
    if (f.resto) return `${nessuna} Ne restano ${f.resto}: rifai subito file(foto) con gli stessi argomenti e da ${f.seguito}, senza chiederlo tu. Se serve un sì lo chiede Filo, col numero e il costo.]`;
    return `${nessuna} Dillo all'utente in una riga coi numeri.]`;
  }
  const seguito = f.resto ? ` Ne restano ${f.resto} da guardare: se l'utente ne vuole altre, rifai file(foto) con gli stessi argomenti e da ${f.seguito}.` : '';
  const busta = E().imbusta({ tipo: 'FOTO_TROVATE', testo: lista.map((i) => `${i.id}: ${suaRiga(i.titolo)}`).join('\n'), conIntestazione: true });
  const cosa = out.sfondo ? delloSfondo(out, lista) : `Mettile nella risposta col marcatore [[immagini: ${ids(lista)}]] su una riga sua.`;
  return `Foto dell'utente trovate, ${lista.length} (${ids(lista)}); ${guardate}. ${cosa}${seguito}\n${busta}`;
}

function immaginiForPrompt(actions) {
  const blocks = [];
  for (const a of Array.isArray(actions) ? actions : []) {
    const tipo = String((a && a.type) || '').toUpperCase();
    const out = a && a._output;
    // Un fermo sui file di Filo ha la sua frase, e la porta chi racconta i rifiuti.
    if (!out || !TIPI.has(tipo) || out.blocked) continue;
    if (tipo === 'CAROSELLO') { if (out.carosello) blocks.push(`[Carosello: ${delCarosello(out.carosello)}. Dillo all'utente in una riga.]`); continue; }
    const lista = Array.isArray(out.immagini) ? out.immagini.filter((i) => i && globalThis.SN_ACTION_LEVELS.eIdImmagine(i.id)) : [];
    blocks.push(tipo === 'IMMAGINI_WEB' ? dalWeb(a, out, lista) : tipo === 'CERCA_FOTO' ? foto(out, lista) : create(out, lista));
  }
  return blocks.join('\n\n').trim();
}

module.exports = { immaginiForPrompt };
