// Perché Filo non può chiudersi adesso per aggiornarsi da solo (#4296): il primo impedimento, con la frase che la carta
// della home e la chat dicono dopo «La versione X aspetta:». Nel dubbio non ci si chiude: una domanda fallita blocca.
// Un caso per riga in tests/unit/impedimentiAggiornamento.test.mjs.
'use strict';

const TIMER_VICINO_MS = 10 * 60 * 1000;
const BATTERIA_MINIMA = 20;

const serve = (nome) => require(`./services/${nome}`);

// Dove si guarda. Le prove passano le loro.
const FONTI = {
  ora: () => Date.now(),
  finestre: () => require('electron').BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed()),
  modelli: () => serve('chiamateInCorso').alLavoro(),
  lavoro: () => serve('lavoriInCorso').qualcuno(),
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

const scheda = (t) => (t ? { scheda: { id: t.id, titolo: String(t.title || t.url || '') } } : null);

// La prima risposta vera fra le finestre che hanno delle schede.
async function fraLeSchede(f, domanda) {
  for (const w of f.finestre()) {
    const t = w._filoTabs && await domanda(w._filoTabs);
    // `true`: qualcosa che sta nella finestra ma non in una scheda.
    if (t) return t === true ? t : scheda(t);
  }
  return null;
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

// In fondo le domande che costano: il testo lo dicono le pagine, lo schermo e la batteria un programma del sistema.
const CASI = [
  { codice: 'incognito', frase: 'c\'è una finestra in incognito aperta', blocca: (f) => f.finestre().some((w) => w._filoIncognito) },
  { codice: 'accesso', frase: 'c\'è una finestra di accesso aperta', blocca: (f) => f.finestre().some((w) => w._filoFinestrella && w.isVisible()) },
  { codice: 'lavoro', frase: 'sto facendo un lavoro che mi hai chiesto', blocca: (f) => { const l = f.lavoro(); return !!l && l.tipo !== 'comando'; } },
  { codice: 'comando', frase: 'un comando che ho avviato gira ancora', blocca: async (f) => !!f.lavoro() || f.rimasti() },
  { codice: 'riflessione', frase: 'sto rileggendo la giornata', blocca: (f) => f.riflette() },
  { codice: 'registrazione', frase: 'c\'è una registrazione in corso', blocca: (f) => f.registra() },
  { codice: 'trascrizione', frase: 'sto ascoltando dal microfono', blocca: (f) => f.microfono() },
  { codice: 'modelli', frase: 'sto facendo un lavoro che mi hai chiesto', blocca: (f) => f.modelli() },
  { codice: 'scaricamento', frase: 'c\'è uno scaricamento non finito', blocca: (f) => f.scaricamenti() },
  { codice: 'caricamento', frase: 'una pagina sta mandando un file', blocca: (f) => f.caricamenti() },
  { codice: 'suono', frase: 'una scheda sta suonando o mostrando un video', blocca: (f) => fraLeSchede(f, (t) => t.schedaCheSuona()) },
  { codice: 'ripresa', frase: 'una scheda usa il microfono, la fotocamera o lo schermo', blocca: (f) => fraLeSchede(f, (t) => t.schedaInRipresa()) },
  {
    codice: 'conferma', frase: 'c\'è una domanda a cui non hai ancora risposto',
    // La chat accanto alla pagina non è una scheda: le sue domande portano il suo indirizzo.
    blocca: (f) => f.permessi() || f.conferma(f.finestre().flatMap((w) => (w._filoTabs
      ? [...w._filoTabs.tabs.map((t) => t.id), w._filoTabs.chatAccanto?.webContents()?.getURL()].filter(Boolean) : []))),
  },
  { codice: 'timer', frase: 'un timer o una sveglia sta per suonare', blocca: async (f) => timerVicino(await f.timer(), f.ora()) },
  { codice: 'aiuto', frase: 'c\'è una conversazione nell\'Aiuto di una scheda', blocca: (f) => fraLeSchede(f, (t) => t.schedaConAiutoAperto()) },
  { codice: 'messaggio', frase: 'c\'è un messaggio per me che non hai ancora mandato', blocca: (f) => fraLeSchede(f, (t) => t.schedaConMessaggioAMeta()) },
  { codice: 'irripetibile', frase: 'una pagina aperta non si può riaprire com\'è', blocca: (f) => fraLeSchede(f, (t) => t.schedaCheNonSiRiapre()) },
  { codice: 'privacy', frase: 'aggiornandomi usciresti da un sito aperto, perché i cookie sono su «Privacy massima»', blocca: (f) => fraLeSchede(f, (t) => t.schedaCheEsce()) },
  { codice: 'testo', frase: 'in una scheda c\'è qualcosa che potresti perdere', blocca: (f) => fraLeSchede(f, (t) => t.schedaConTestoDaPerdere()) },
  {
    codice: 'schermo', frase: 'un programma è a schermo intero',
    blocca: async (f) => f.finestre().some((w) => w.isFullScreen()) || (await f.schermoIntero()) === true,
  },
  {
    codice: 'batteria', frase: `la batteria è sotto il ${BATTERIA_MINIMA}%`,
    blocca: async (f) => { const b = await f.batteria(); return !!b && !b.collegata && b.livello < BATTERIA_MINIMA; },
  },
  // La pagina riceve davvero l'avviso di chiusura, e può coprirsi con un «sto caricando»: solo un attimo prima di chiudersi.
  { codice: 'non-salvato', ultimo: true, frase: 'una pagina ha un lavoro non salvato', blocca: (f) => fraLeSchede(f, (t) => t.schedaCheAvvisa()) },
];

// { codice, frase, scheda? } del primo che blocca, o null. Con `ultimo` si fanno anche le domande che le pagine sentono.
async function impedimento(fonti = FONTI, { ultimo = false } = {}) {
  for (const c of CASI) {
    if (c.ultimo && !ultimo) continue;
    try {
      const r = await c.blocca(fonti);
      if (r) return { codice: c.codice, frase: c.frase, ...(r.scheda ? { scheda: r.scheda } : {}) };
    } catch (e) {
      console.warn(`[updater] a computer fermo, «${c.codice}» non si sa:`, e?.message || e);
      return { codice: c.codice, frase: 'non riesco a capire se perderesti qualcosa' };
    }
  }
  return null;
}

module.exports = { impedimento, FONTI, CASI, BATTERIA_MINIMA, TIMER_VICINO_MS };
