// Cosa si perderebbe o si interromperebbe in Filo chiudendolo adesso: un elenco solo. All'aggiornamento da solo (#4296) basta
// il primo, con la frase che segue «La versione X aspetta:»; al riavvio del computer (#4308) servono tutti. Nel dubbio non ci si
// chiude: una domanda fallita blocca. Prove: tests/unit/impedimentiAggiornamento.test.mjs, tests/aggiornamento-da-fermo.spec.mjs.
'use strict';

const TIMER_VICINO_MS = 10 * 60 * 1000;
const BATTERIA_MINIMA = 20;

const serve = (nome) => require(`./services/${nome}`);

// Dove si guarda. Le prove passano le loro.
const FONTI = {
  ora: () => Date.now(),
  finestre: () => require('electron').BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed()),
  modelli: () => serve('chiamateInCorso').alLavoro(),
  modelliAdesso: (turno) => serve('chiamateInCorso').senzaNome(turno && turno.id),
  lavori: () => serve('lavoriInCorso').tutti(),
  turni: (turno) => serve('turniInCorso').occupato(turno && turno.reqId),
  compiti: () => serve('compitiRicorrenti').occupato() || !!serve('altreApp/lavoroFuori').stato(),
  riflette: () => serve('riflessione').staRiflettendo(),
  microfono: () => serve('microfonoDiFilo')._aperti.size > 0,
  registra: () => require('./registrazione').aperta(),
  scaricamenti: () => serve('downloads').nonFiniti(),
  caricamenti: () => serve('caricamentiInCorso').inCorso(),
  permessi: () => serve('permessiPagine')._inAttesa.size > 0,
  conferma: (schede) => serve('consiglioAutonomia').inAttesa(schede) || serve('comandiDaConfermare').inAttesa(),
  rimasti: () => serve('processiRimasti').rimasti(),
  timer: () => globalThis.SN_FILO_MEMORY.listTimers(),
  schermoIntero: () => serve('schermoIntero').occupato(),
  batteria: () => serve('riflessione')._dip.batteria(),
};

const titoloDi = (t) => String(t.title || t.url || '');
// I lavori di Filo in corso. `o.turno` è la risposta che sta chiedendo (lavoriInCorso.mio): lei non si conta.
const altri = (f, o, comandi) => f.lavori().filter((l) => (l.tipo === 'comando') === comandi && !(o.turno && l.id === o.turno.id));
// Oltre, la riga prenderebbe mezza carta: l'intero sta all'hover.
const TESTO_RIGA = 80;
// La riga di un lavoro nell'elenco del riavvio. Ciò che succede in incognito si conta, e non si racconta.
function rigaDi(l) {
  if (l.ambito || !(l.testo || l.tipo === 'salute')) return {};
  const breve = l.testo.length > TESTO_RIGA ? `${l.testo.slice(0, TESTO_RIGA - 1).trimEnd()}…` : l.testo;
  const con = (prima, dopo) => ({ riga: `${prima} «${breve}»${dopo}: si interrompe`, ...(breve === l.testo ? {} : { titolo: l.testo }) });
  if (l.tipo === 'salute') return { riga: 'Filo sta sistemando il computer: si interrompe' };
  return l.tipo === 'comando' ? con('Il comando', ' gira ancora') : con('Filo sta rispondendo a', '');
}

function timerVicino(elenco, ora) {
  return (elenco || []).some((t) => {
    if (!t) return false;
    if (t.ringing) return true;
    const fine = Date.parse(t.endsAt);
    // Scaduto da più di un minuto è una voce già suonata che aspetta di essere tolta: non suona più.
    return !t.paused && Number.isFinite(fine) && fine - ora <= TIMER_VICINO_MS && fine - ora > -60 * 1000;
  });
}

const LAVORO = { frase: 'sto facendo un lavoro che mi hai chiesto', passa: true, riga: () => 'Filo sta facendo un lavoro: si interrompe' };

// `blocca` risponde per tutto Filo (sì, o le righe di ogni cosa che ferma), `schede` per le schede di una finestra (`true`: qualcosa che non sta in una scheda).
// `riga`: cosa dice l'elenco del riavvio; chi non ce l'ha riguarda solo l'aggiornamento, o il riavvio lo chiede a modo suo.
// `passa`: di solito finisce da sé. In fondo le domande che costano: il testo lo dicono le pagine, schermo e batteria un
// programma del sistema.
const CASI = [
  { codice: 'incognito', frase: 'c\'è una finestra in incognito aperta', blocca: (f) => f.finestre().some((w) => w._filoIncognito) },
  {
    codice: 'accesso', frase: 'c\'è una finestra di accesso aperta', riga: () => 'La finestra di accesso aperta non torna',
    blocca: (f) => f.finestre().some((w) => w._filoFinestrella && w.isVisible()),
  },
  {
    codice: 'lavoro', ...LAVORO,
    blocca: (f, o) => {
      const suoi = altri(f, o, false).map(rigaDi);
      return suoi.length ? [...suoi, ...(f.compiti() ? [{}] : [])] : f.turni(o.turno) || f.compiti();
    },
  },
  {
    codice: 'comando', frase: 'un comando che ho avviato gira ancora', passa: true, riga: () => 'Un comando avviato da Filo gira ancora: si interrompe',
    // Di un comando che gira nel terminale `rimasti` ritrova i programmi: direbbe due volte la stessa cosa.
    blocca: (f, o) => { const suoi = altri(f, o, true).map(rigaDi); return suoi.length ? suoi : f.rimasti(); },
  },
  { codice: 'riflessione', frase: 'sto rileggendo la giornata', passa: true, riga: () => 'Filo sta rileggendo la giornata: si interrompe', blocca: (f) => f.riflette() },
  { codice: 'registrazione', frase: 'c\'è una registrazione in corso', passa: true, riga: () => 'C’è una registrazione in corso: si interrompe', blocca: (f) => f.registra() },
  { codice: 'trascrizione', frase: 'sto ascoltando dal microfono', passa: true, riga: () => 'Filo sta ascoltando dal microfono: si interrompe', blocca: (f) => f.microfono() },
  // A chi legge conta la chiamata aperta adesso: la pausa fra due chiamate direbbe «sta lavorando» a lavoro finito.
  { codice: 'modelli', ...LAVORO, blocca: (f, o) => (o.elenco || o.turno ? f.modelliAdesso(o.turno) : f.modelli()) },
  { codice: 'scaricamento', frase: 'c\'è uno scaricamento non finito', passa: true, riga: () => 'C’è uno scaricamento non finito: si interrompe', blocca: (f) => f.scaricamenti() },
  { codice: 'caricamento', frase: 'una pagina sta mandando un file', passa: true, riga: () => 'Una pagina sta mandando un file: si interrompe', blocca: (f) => f.caricamenti() },
  { codice: 'suono', frase: 'una scheda sta suonando o mostrando un video', schede: (t) => t.schedeCheSuonano() },
  { codice: 'ripresa', frase: 'una scheda usa il microfono, la fotocamera o lo schermo', schede: (t) => t.schedeInRipresa() },
  {
    codice: 'conferma', frase: 'c\'è una domanda a cui non hai ancora risposto', riga: () => 'Una domanda a cui non hai ancora risposto non torna',
    // La chat accanto alla pagina non è una scheda: le sue domande portano il suo indirizzo.
    blocca: (f) => f.permessi() || f.conferma(f.finestre().flatMap((w) => (w._filoTabs
      ? [...w._filoTabs.tabs.map((t) => t.id), w._filoTabs.chatAccanto?.webContents()?.getURL()].filter(Boolean) : []))),
  },
  { codice: 'timer', frase: 'un timer o una sveglia sta per suonare', blocca: async (f) => timerVicino(await f.timer(), f.ora()) },
  { codice: 'aiuto', frase: 'c\'è una conversazione nell\'Aiuto di una scheda', riga: (t) => `La conversazione nell’Aiuto di «${t}» non torna`, schede: (t) => t.schedeConAiutoAperto() },
  {
    codice: 'messaggio', frase: 'c\'è un messaggio per me che non hai ancora mandato', schede: (t) => t.schedeConMessaggioAMeta(),
    riga: (t) => `Il messaggio per Filo ${t ? `scritto in «${t}»` : 'nella chat accanto alla pagina'} non torna`,
  },
  { codice: 'irripetibile', frase: 'una pagina aperta non si può riaprire com\'è', riga: (t) => `«${t}» non si può riaprire com’è`, schede: (t) => t.schedeCheNonSiRiaprono() },
  {
    codice: 'privacy', frase: 'usciresti da un sito aperto, perché i cookie sono su «Privacy massima»', schede: (t) => t.schedeCheEscono(),
    riga: (t) => `Esci da «${t}», perché i cookie sono su «Privacy massima»`,
  },
  {
    codice: 'testo', frase: 'in una scheda c\'è qualcosa che potresti perdere', riga: (t) => `Ciò che hai scritto o fatto in «${t}» non torna`,
    schede: (t, o) => t.schedeConTestoDaPerdere(o),
  },
  {
    codice: 'schermo', frase: 'un programma è a schermo intero',
    blocca: async (f) => f.finestre().some((w) => w.isFullScreen()) || (await f.schermoIntero()) === true,
  },
  {
    codice: 'batteria', frase: `la batteria è sotto il ${BATTERIA_MINIMA}%`,
    blocca: async (f) => { const b = await f.batteria(); return !!b && !b.collegata && b.livello < BATTERIA_MINIMA; },
  },
  // La pagina riceve davvero l'avviso di chiusura, e può coprirsi con un «sto caricando»: solo un attimo prima di chiudersi.
  {
    codice: 'non-salvato', ultimo: true, frase: 'una pagina ha un lavoro non salvato', riga: (t) => `Il lavoro non salvato in «${t}» non torna`,
    schede: (t) => t.schedeCheAvvisano(),
  },
];

// Le voci di un caso, una per una: chi si ferma alla prima non fa le altre domande. L'incognito è una voce sua.
async function* voci(c, f, o) {
  const voce = (scheda) => ({ codice: c.codice, frase: c.frase, passa: !!c.passa, scheda, riga: c.riga ? c.riga(scheda ? scheda.titolo : '') : '' });
  try {
    if (c.blocca) {
      const r = await c.blocca(f, o);
      if (Array.isArray(r)) for (const v of r) yield { ...voce(null), ...v };
      else if (r) yield voce(null);
      return;
    }
    for (const w of f.finestre()) {
      if (!w._filoTabs || w._filoIncognito) continue;
      for await (const t of c.schede(w._filoTabs, o)) yield voce(t === true ? null : { id: t.id, titolo: titoloDi(t) });
    }
  } catch (e) {
    console.warn(`[Filo] prima di chiudersi, «${c.codice}» non si sa:`, e?.message || e);
    yield { ...voce(null), frase: 'non riesco a capire se perderesti qualcosa', riga: 'Non riesco a capire se in Filo perderesti qualcosa' };
  }
}

// { codice, frase, scheda? } del primo che blocca, o null. Con `ultimo` si fanno anche le domande che le pagine sentono.
async function impedimento(fonti = FONTI, { ultimo = false } = {}) {
  for (const c of CASI) {
    if (c.ultimo && !ultimo) continue;
    for await (const { codice, frase, scheda } of voci(c, fonti, {})) return { codice, frase, ...(scheda ? { scheda } : {}) };
  }
  return null;
}

// Tutto ciò che un riavvio del computer toglierebbe a Filo, nell'ordine di sopra: { codice, frase, passa, riga, titolo, scheda }.
// Con `tornano` non conta il testo che Filo sa rimettere al suo posto. Le domande partono insieme: si aspetta la più lenta.
async function impedimenti(fonti = FONTI, { ultimo = false, ...o } = {}) {
  const chiesti = CASI.filter((c) => c.riga && (ultimo || !c.ultimo));
  const risposte = await Promise.all(chiesti.map(async (c) => { const out = []; for await (const v of voci(c, fonti, o)) out.push(v); return out; }));
  const righe = new Set();
  return risposte.flat().filter((v) => !righe.has(v.riga) && righe.add(v.riga));
}

module.exports = { impedimento, impedimenti, FONTI, CASI, BATTERIA_MINIMA, TIMER_VICINO_MS };
