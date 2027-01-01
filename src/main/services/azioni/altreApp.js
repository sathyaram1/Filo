// USA_COMPUTER (#781): leggere una finestra di un'altra applicazione e farci un gesto alla volta. Gate duro prima dei
// livelli (il confine per applicazione scelto dall'utente, #1007, e il livello di targetClassify, ricalcolati all'atto).
// Regole in ../altreApp/usoComputer.js e src/shared/appPermesse.js; prove in tests/usa-computer*.spec.mjs e nei loro unit.

const U = require('../altreApp/usoComputer');
const LavoroFuori = require('../altreApp/lavoroFuori');
const { bersagliMostrati } = require('../porteUscita');
const Storage = globalThis.SN_STORAGE;

const driver = () => require('../altreApp').computerDriver;
const accesa = (s) => require('../altreApp').attiva(s);
const pidFilo = () => process.pid;
// Gli appunti si leggono solo per un incolla; la lettura può essere asincrona (appuntiDaiSiti.js).
async function testoDelGesto(gesto) {
  let appunti = '';
  if (U.scritturaDelTasto(gesto).incolla) {
    try { appunti = String((await require('electron').clipboard.readText()) || ''); } catch (_) {}
  }
  return U.testoDelGesto(gesto, () => appunti);
}
// Gli appunti che un incolla porta al campo: il riquadro li mostra e all'atto devono essere gli stessi (#783).
const appuntiDi = (gesto, testo) => (U.scritturaDelTasto(gesto).incolla ? { appunti: String(testo ?? '') } : {});

// Prima della porta delle uscite: quello che il gesto porta al campo lo scrive il main, mai il modello (#783).
async function primaDellUscita(action) {
  delete action._scritto;
  const gesto = U.gestoDi(action);
  if (!gesto.errore) action._scritto = { ora: await testoDelGesto(gesto) };
  return null;
}

// Un no che il modello e il diario raccontano: `perche` è una frase di Filo, i nomi dell'altra app stanno a parte.
const no = (output) => ({ executed: false, kept: false, output });

// `fuoco`: il controllo che riceve un tasto premuto senza indicarne uno; il riquadro lo nomina e all'atto deve essere lo stesso.
// `controllo` è il gettone di QUESTA lettura (il driver rifiuta quelli vecchi); fra una lettura e l'altra vale `chi`.
function sintesi(finestra, nodo, gesto, c, fuoco = null, nodi = []) {
  const { livello, motivo } = c;
  const chi = nodo || fuoco;
  const destinatari = U.destinatariDi(nodi, motivo);
  return {
    idFinestra: finestra.id,
    applicazione: finestra.applicazione || '',
    finestra: finestra.titolo || '',
    controllo: nodo ? nodo.id : null,
    fuoco: !nodo && fuoco ? fuoco.id : null,
    chi: U.impronta(nodi, nodo),
    chiFuoco: !nodo && fuoco ? U.impronta(nodi, fuoco) : null,
    ruolo: chi ? chi.ruolo : '',
    nome: chi ? String(chi.nome || '') : '',
    gesto: gesto.nome,
    // La direzione come la eseguirà il driver: il riquadro la racconta da qui, non dalla parola del modello.
    ...(gesto.nome === 'scorri' && gesto.driver ? { direzione: gesto.driver.direzione } : {}),
    livello,
    motivo,
    // Dove sta la finestra: la striscia del lavoro (#782) si mette su un bordo che non la copre.
    ...(finestra.posizione ? { posizione: finestra.posizione } : {}),
    // Da dove viene il testo che porta fuori (#783): il riquadro lo nomina.
    ...(c.da ? { da: c.da } : {}),
    ...(destinatari ? { destinatari } : {}),
  };
}

// Legge l'albero e trova il controllo detto dal modello: { finestra, nodo, nodi, fuoco } o l'esito con cui fermarsi.
async function risolvi(action, gesto, finestra) {
  // Un tasto senza controllo va a quello col fuoco: senza l'albero non si sa quale. In un browser l'albero dice anche in
  // quale pagina si scorre (#3783); «leggi» lo guarda all'atto, sull'albero che ha letto.
  if (!gesto.conControllo && gesto.nome !== 'tasto' && !(gesto.nome === 'scorri' && U.eBrowser(finestra))) return { nodo: null, nodi: [] };
  const t = await driver().tree(finestra.id);
  if (!t.ok) return { esito: no({ manca: t.codice, perche: 'la finestra non si lascia leggere', motivoDriver: t.motivo, applicazione: finestra.applicazione, finestra: finestra.titolo }) };
  if (!gesto.conControllo) return { nodo: null, nodi: t.nodi, fuoco: gesto.nome === 'tasto' ? U.fuocoDi(t.nodi) : null };
  const r = U.risolviControllo(t.nodi, { ruolo: action.ruolo, nome: action.nome, numero: action.numero });
  const dove = { applicazione: finestra.applicazione, finestra: finestra.titolo, ruolo: String(action.ruolo || ''), nome: String(action.nome || '') };
  if (r.assente) return { esito: no({ nonTrovato: true, perche: 'il controllo non c\'è nella finestra', ...dove }) };
  if (r.ambigui) return { esito: no({ ambigui: r.ambigui, perche: 'nella finestra ci sono più controlli con quel nome', ...dove }) };
  return { nodo: r.nodo, nodi: t.nodi };
}

function livelloDi(action, gesto, finestra, nodo, nodi, fuoco = null) {
  const c = gesto.nome === 'tasto' ? U.classificaTasto(finestra, gesto, nodo || fuoco, nodi) : U.classifica(U.bersaglio(finestra, nodo, nodi), gesto, nodo);
  return U.conUscita(c, action, gesto, finestra);
}

const pavimento = (s) => no({
  pavimento: true, perche: 'password, dati della carta, terminali e impostazioni del sistema li fai tu', cosa: U.frasePavimento(s.motivo),
  applicazione: s.applicazione, finestra: s.finestra, ruolo: s.ruolo, nome: s.nome,
});

// Prima del gate dei livelli: tutto quello che il popup mostra e il registro misura lo scrive il main, mai il modello.
async function prepara(action, ctx) {
  const { sender, confirmed } = ctx;
  // Una pagina di Filo rimanda quello che ha mostrato dentro l'azione: si legge prima di ripulirla.
  const mostrato = confirmed ? (bersagliMostrati(sender, action) || {}).altraApp || null : null;
  delete action._altraApp;
  let s = {};
  try { s = await Storage.getSettings(); } catch (_) {}
  if (!accesa(s)) return no({ spenta: true, perche: '«Filo può usare le altre applicazioni» è spenta in Preferenze' });
  // Al tetto dei passi o dopo lo stop non si propone nemmeno l'OK: prima risponde l'utente (#782).
  const fermo = !confirmed && fermoDelCompito(LavoroFuori.chiaveDi(ctx));
  if (fermo) return fermo;
  const gesto = U.gestoDi(action);
  if (gesto.errore) return no({ error: gesto.errore, perche: 'la richiesta non era completa' });

  const w = await driver().windows();
  if (!w.ok) return no({ manca: w.codice, perche: 'il componente non è pronto', motivoDriver: w.motivo });
  const detta = String(action.finestra || '').trim();
  const finestre = finestreVisibili(w.finestre, s);
  if (!detta) {
    if (gesto.nome !== 'leggi') return no({ error: 'manca la finestra', perche: 'non si sapeva in quale finestra', elenco: finestre });
    action._altraApp = { elenco: true, gesto: gesto.nome, livello: 1, motivo: 'elenco' };
    return null;
  }
  // Prima fra le finestre che Filo può vedere; una «mai» nominata per nome si rifiuta col suo perché, senza altri titoli.
  let trovata = U.trovaFinestra(w.finestre.filter((f) => U.diFilo(f, pidFilo()) || finestre.includes(f)), detta, { pidFilo: pidFilo() });
  if (trovata.nessuna) {
    const vietata = U.trovaFinestra(w.finestre, detta, { pidFilo: pidFilo() });
    const f = vietata.finestra || (vietata.ambigue && vietata.ambigue[0]);
    if (f) return fuoriConfine(s, f, gesto);
  }
  if (trovata.filo) return no({ filo: true, perche: 'le finestre di Filo si usano dalla chat, non con le sue mani' });
  if (trovata.nessuna) return no({ nessuna: true, perche: 'quella finestra non è aperta', richiesta: detta, elenco: finestre });
  if (trovata.ambigue) return no({ ambigue: true, perche: 'più finestre hanno quel nome', richiesta: detta, elenco: trovata.ambigue });
  const finestra = trovata.finestra;
  const fuori = fuoriConfine(s, finestra, gesto);
  if (fuori) return fuori;
  const primaVolta = Permessi().consente(Permessi().statoDi(s, finestra.applicazione), gesto.nome) === 'chiede';

  const r = await risolvi(action, gesto, finestra);
  // Dopo l'OK un controllo sparito è una finestra cambiata, non una richiesta sbagliata.
  if (r.esito && confirmed) return no({ ...r.esito.output, cambiato: 'cambiato', perche: 'la finestra è cambiata dopo la tua conferma' });
  if (r.esito) return r.esito;
  const c = livelloDi(action, gesto, finestra, r.nodo, r.nodi, r.fuoco);
  const fresco = {
    ...sintesi(finestra, r.nodo, gesto, c, r.fuoco, r.nodi), ...appuntiDi(gesto, action._scritto && action._scritto.ora), ...(primaVolta ? { primaVolta: true } : {}),
  };
  // Il pavimento non arriva al gate: nessuna conferma lo sblocca.
  if (c.livello === 'floor') return pavimento(fresco);
  if (confirmed) {
    // All'OK vale quello che il popup ha mostrato, se è ancora lì uguale e non più rischioso.
    const v = U.stessoBersaglio(mostrato, fresco);
    if (!v.ok) return no({ cambiato: v.perche, perche: 'la finestra è cambiata dopo la tua conferma', ...dovePer(fresco) });
    // La prima volta l'OK dell'utente vale anche per dopo: lo dice il main da quello che sa adesso, mai la pagina.
    const { primaVolta: _p, concessa: _c, ...visto } = mostrato;
    action._altraApp = { ...visto, ...(primaVolta ? { primaVolta: true, concessa: true } : {}) };
  } else {
    action._altraApp = fresco;
  }
  return null;
}

const Permessi = () => globalThis.SN_APP_PERMESSE;

/** Le finestre che Filo può vedere: non le sue, e non quelle delle applicazioni segnate «mai» (#1007). */
function finestreVisibili(finestre, s) {
  return (Array.isArray(finestre) ? finestre : []).filter((f) => !U.diFilo(f, pidFilo()) && Permessi().statoDi(s, f.applicazione) !== 'mai');
}

/** Il confine scelto dall'utente per l'applicazione della finestra: un no col perché, o null se il gesto ci sta. */
function fuoriConfine(s, finestra, gesto) {
  const stato = Permessi().statoDi(s, finestra.applicazione);
  if (Permessi().consente(stato, gesto.nome) !== 'no') return null;
  return no({
    confine: stato,
    perche: stato === 'mai' ? 'hai scelto che Filo non tocchi mai questa applicazione' : 'hai scelto che Filo possa solo guardare questa applicazione',
    applicazione: finestra.applicazione || '',
  });
}

// Dopo il primo OK l'applicazione resta «può usarla»: le prossime volte i gesti chiedono solo per il loro livello.
async function ricordaConcessa(a) {
  if (!a || !a.concessa || !a.applicazione) return;
  const nome = Permessi().nomeSalvato(a.applicazione);
  if (!nome) return;
  try {
    const s = await Storage.getSettings();
    if (Permessi().statoDi(s, a.applicazione) !== 'chiede') return;
    // Lo stesso percorso della pagina Preferenze: una pagina aperta la vede cambiare.
    await require('../impostazioniEffettive').applySettingsUpdate(Permessi().partialDi([{ nome, stato: 'usa' }], s));
  } catch (_) {}
}

const dovePer = (x) => ({ applicazione: x.applicazione, finestra: x.finestra, ruolo: x.ruolo, nome: x.nome });

// Fra un passo e l'altro (#782): lo stop della striscia, della scorciatoia o del quadrato e il tetto dei passi del compito.
function fermoDelCompito(chiave, segnale = null) {
  const p = LavoroFuori.puoPartire(chiave);
  if (p.tetto) return no({ tettoPassi: p.tetto, perche: `in questo compito ho già fatto ${p.tetto} passi: prima di andare avanti chiedo a te` });
  if (p.fermato || (segnale && segnale.aborted)) return no({ fermato: true, perche: 'l\'hai fermato tu' });
  return null;
}

// Il passo come lo racconta il blocco di attività della chat: una regola sola per la chat, la striscia e «Cosa ho fatto».
// Un gesto confermato arriva con la domanda che l'ha chiesto: qui è già fatto, e la riga dice il fatto, non «Conferma chiesta».
function rigaDelPasso(action, res) {
  const R = globalThis.SN_RIGHE_ATTIVITA;
  const { _confirm, _domanda, ...fatto } = action || {};
  try { return String(R.riga({ ...fatto, _executed: !!res.executed, _output: res.output || {} }).text || ''); } catch (_) { return ''; }
}

// Quello che sta facendo adesso, mentre il gesto è in volo: la prima riga del riquadro di conferma.
function rigaInCorso(action) {
  try {
    return String(globalThis.SN_ACTION_LEVELS.describe(action) || '').split('\n')[0].replace(/\s*questo testo:\s*$/, '').replace(/:\s*$/, '').trim();
  } catch (_) { return ''; }
}

async function azioneUsaComputer(action, ctx = {}) {
  const a = action._altraApp;
  if (!a) return no({ error: 'gesto non preparato', perche: 'la richiesta non era completa' });
  const gesto = U.gestoDi(action);
  if (gesto.errore) return no({ error: gesto.errore, perche: 'la richiesta non era completa' });
  let s = {};
  try { s = await Storage.getSettings(); } catch (_) {}
  if (a.elenco) {
    const w = await driver().windows();
    if (!w.ok) return no({ manca: w.codice, perche: 'il componente non è pronto', motivoDriver: w.motivo });
    return { executed: true, kept: false, output: { elenco: finestreVisibili(w.finestre, s) } };
  }
  const chiave = LavoroFuori.chiaveDi(ctx);
  const segnale = ctx.segnale || null;
  const fermo = fermoDelCompito(chiave, segnale);
  if (fermo) return fermo;
  const finito = LavoroFuori.inizia(chiave, { posizione: a.posizione, testo: rigaInCorso(action), applicazione: a.applicazione });
  let res = null;
  try {
    res = await gestoInUnaFinestra(action, a, gesto, s, () => fermoDelCompito(chiave, segnale));
    return res;
  } finally {
    finito(res && res.executed ? { testo: rigaDelPasso(action, res), applicazione: a.applicazione } : null);
  }
}

async function gestoInUnaFinestra(action, a, gesto, s, fermo) {
  // Il confine si rilegge all'atto: una «mai» scelta mentre il popup era aperto vale già.
  const fuori = fuoriConfine(s, { applicazione: a.applicazione }, gesto);
  if (fuori) return fuori;
  if (gesto.nome === 'leggi') {
    const cerca = typeof action.cerca === 'string' && action.cerca.trim() ? action.cerca : undefined;
    const t = await driver().tree(a.idFinestra, { cerca });
    // Filtrato con `cerca` l'albero può non avere la barra dell'indirizzo: in un browser si guarda anche quello intero (#3783).
    const intero = t.ok && cerca && U.eBrowser(t.finestra) ? await driver().tree(a.idFinestra) : t;
    for (const x of [t, intero]) {
      if (!x.ok) return no({ manca: x.codice, perche: 'la finestra non si lascia leggere', motivoDriver: x.motivo, ...dovePer(a) });
      // Il pavimento vale anche per guardare: un gestore di password o un terminale non si leggono.
      const c = livelloDi(action, gesto, x.finestra, null, x.nodi);
      if (c.livello === 'floor') return pavimento({ ...a, motivo: c.motivo });
    }
    const albero = U.alberoInTesto(t.nodi);
    await ricordaConcessa(a);
    return {
      executed: true,
      kept: false,
      output: {
        letta: true, applicazione: t.finestra.applicazione || a.applicazione, finestra: t.finestra.titolo || a.finestra,
        albero: albero.testo, mostrati: albero.mostrati, totali: albero.totali, troncato: t.troncato === true || albero.mostrati < albero.totali,
      },
    };
  }

  // § 4.5: subito prima dell'atto l'albero si rilegge e il livello si ricalcola.
  const finestra = { id: a.idFinestra, applicazione: a.applicazione, titolo: a.finestra };
  const r = await risolvi(action, gesto, finestra);
  if (r.esito) return no({ ...r.esito.output, cambiato: 'cambiato', perche: 'la finestra è cambiata prima del gesto' });
  const c = livelloDi(action, gesto, finestra, r.nodo, r.nodi, r.fuoco);
  const ora = { ...sintesi(finestra, r.nodo, gesto, c, r.fuoco, r.nodi), ...appuntiDi(gesto, await testoDelGesto(gesto)) };
  if (c.livello === 'floor') return pavimento(ora);
  const v = U.stessoBersaglio(a, ora);
  if (!v.ok) return no({ cambiato: v.perche, perche: 'la finestra è cambiata prima del gesto', ...dovePer(ora) });
  // Lo stop arrivato mentre si rileggeva l'albero: il gesto non parte.
  const fermato = fermo();
  if (fermato) return fermato;
  const res = await driver().act({ finestra: a.idFinestra, elemento: ora.controllo || undefined }, gesto.driver);
  if (!res.ok) return no({ fallito: res.codice, perche: 'il gesto non è riuscito', motivoDriver: res.motivo, ...dovePer(a) });
  await ricordaConcessa(a);
  return { executed: true, kept: false, output: { fatto: true, gesto: gesto.nome, effetto: res.effetto, ...dovePer(a) } };
}

module.exports = {
  USA_COMPUTER: azioneUsaComputer,
  primaDellUscita: { USA_COMPUTER: primaDellUscita },
  prepara: { USA_COMPUTER: prepara },
};
