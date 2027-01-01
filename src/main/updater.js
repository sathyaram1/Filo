// Aggiornamenti di Filo: controllo, scaricamento, «Installa» (#786), «Riavvia e aggiorna» e installazione all'avvio (#1039).
// Le decisioni stanno in aggiornamentoRegole.js; qui il disco, l'installatore e la finestra. Gira solo nelle build
// installate (in sviluppo si aggiorna col `git pull` del prestart); nelle prove lo guida `__filoUpdater`.

const fs = require('node:fs');
const path = require('node:path');
const R = require('./aggiornamentoRegole');
const { installatoreValido, avviaProcesso } = require('./aggiornamentoDisco');
const { cercaSostituta, senzaSostituta, leggiRelease } = require('./sostitutaRilascio');
const Riapertura = require('./riaperturaDopoAggiornamento');
const Guardiano = require('./guardianoAggiornamento');
const {
  TIPO_DISPONIBILE, PRONTO, TIPO_RITIRATA, AGGIORNAMENTO_BLOCCATO, INSTALLAZIONE_FALLITA, TIPI_AVVISO, mandaAvviso,
} = require('./aggiornamentoAvvisi');

const PAGINA_DOWNLOAD = R.PAGINA_DOWNLOAD;
const FILE_RICORDO = 'aggiornamento-pronto.json';
const ETICHETTA_PULSANTE = 'Riavvia e aggiorna';
// Non silenzioso: la barra di avanzamento si vede, e alla fine l'installatore riapre Filo.
const ARGOMENTI_INSTALLATORE = ['--updated', '--force-run'];
const FRASE_RIFIUTATA = 'C\'è una versione nuova pubblicata, ma non supera il controllo di sicurezza e non la scarico.';
const FRASE_NON_PRONTA = 'C\'è una versione nuova, ma non è ancora pronta da scaricare. Riprova fra poco.';

function electronApp() { return require('electron').app; }

const dip = {
  piattaforma: () => process.platform,
  versioneInUso: () => electronApp().getVersion(),
  cartella: () => electronApp().getPath('userData'),
  appImage: () => process.env.APPIMAGE || null,
  argv: () => process.argv,
  avvia: avviaProcesso,
  // L'avvio non ha aperto niente: si esce subito, prima che l'installatore cerchi Filo.exe acceso.
  esci: () => { try { require('./shim/storage').flushSync(); } catch (_) {} electronApp().exit(0); },
  chiudi: () => electronApp().quit(),
  riapri: (execPath, args = []) => electronApp().relaunch({ execPath, args }),
  avviso: mandaAvviso,
  // A computer fermo (#4296): l'orologio, l'inattività di tutto il computer, cosa si perderebbe, e chi installa in silenzio.
  ora: () => Date.now(),
  fermoDaMs: () => require('electron').powerMonitor.getSystemIdleTime() * 1000,
  impedimento: () => require('./impedimentiAggiornamento').impedimento(),
  chiudiBene: (versione) => require('./chiusuraPerAggiornare').chiudiBene(versione),
  lasciaStare: () => Riapertura.togli(),
  guardiano: (p) => Guardiano.lancia({ file: p.file, sha512: p.sha512, segno: Riapertura.percorso() }),
  tra: (fn, ms) => setTimeout(fn, ms).unref?.(),
  leggiAncora: (tag) => require('./ancoraRilascio').leggiAncora(tag),
  leggiRitirate: (tettoMs) => require('./ancoraRilascio').leggiRitirate(tettoMs),
  leggiPubblicate: () => require('./ancoraRilascio').leggiPubblicate(),
  leggiNovita: (versione) => require('./services/novitaInArrivo').scarica(versione),
};

// I passi degli aggiornamenti per i contatori anonimi (#1466): uno per versione e sessione, e la versione non esce (quella
// d'arrivo la porta già il documento). «Nessun canale verso il server porta un allarme dall'app» non vale più per #1119.
const contati = new Set();
function contaAggiornamento(evento, versione = '') {
  const k = `${evento}|${versione}`;
  if (versione && contati.has(k)) return;
  contati.add(k);
  try { globalThis.SN_CONTATORI_MAIN?.aggiornamento(evento); } catch (_) {}
}

// La chat (scrivere e leggere la preferenza) chiede qui se la scelta apertura/chiusura vale sul sistema di Filo.
globalThis.SN_AGGIORNAMENTI = { sceltaNonVale: () => R.sceltaNonVale(dip.piattaforma()) };

function annunciaHome() {
  try { require('./services/handlers').broadcastLiveUpdate(); } catch (_) {}
}

// Lo stato di questa sessione: lo leggono le carte della home, la chat e il pulsante.
const stato = nuovoStato();
function nuovoStato() {
  return {
    attivo: false,
    // 'fermo' | 'controllo' | 'scarica' | 'pronto' | 'aggiornato' | 'errore'
    fase: 'fermo',
    versione: null,
    percentuale: null,
    pronto: null,         // il ricordo della versione scaricata, con l'installatore verificato
    modo: R.MODO_PREDEFINITO,
    canale: R.CANALE_PREDEFINITO,
    automatici: true,
    chiesto: false,       // l'utente ha premuto «Installa»: si installa anche da spento
    chiesta: null,        // la versione di quel «Installa», ricordata fra un avvio e l'altro
    versioneTrovata: null,
    info: null,           // l'UpdateInfo dell'ultima versione trovata, se electron-updater non dice la sua
    rifiutata: null,      // la versione dell'ultimo controllo, scartata perché il numero non è quello dell'etichetta
    scaricamento: null,   // { versione, percento } finché scarica
    pronta: null,         // la versione scaricata
    scaricata: null,      // l'ultima scaricata da electron-updater, quella che installerebbe all'uscita: resta anche se ritirata o fuori canale
    ritirate: [],         // le versioni ritirate dall'owner, dall'ultima lettura (#2120)
    agganciata: false,    // electron-updater la installerà alla chiusura (vedi regola)
    ancora: null,         // { versione, impronte } ancorate dal server per l'ultima versione passata dal cancello
    gettone: null,        // il CancellationToken dello scaricamento in corso
    annullato: false,     // l'utente ha fermato lo scaricamento: il suo errore e gli ultimi progressi non contano
    errore: null,
    ogniOre: R.oreScelte(null),
    fermoMinuti: R.minutiFermo(null), // quanto il computer resta fermo prima che Filo si aggiorni da sé (#4296)
    controllo: false,    // un controllo è partito e non ha ancora risposto: un suo errore non è uno scaricamento
    ultimoRiuscito: null, // quando l'ultimo controllo ha avuto una risposta dal feed
    bloccata: null,       // su Mac e Linux la versione che non si è installata da sola: i giri dopo non la riscaricano
    annuncia: () => {},
  };
}
let updater = null;
let percorsoAppImageNuovo = null;
// Il pulsante e la chat insieme lancerebbero due installatori.
let riavvioInCorso = false;

// ── A computer fermo (#4296) ──
const aspetta = require('./aggiornamentoDaFermo').crea({
  ora: () => dip.ora(),
  fermoDaMs: () => dip.fermoDaMs(),
  minuti: () => stato.fermoMinuti,
  pronto: () => (stato.attivo && !riavvioInCorso && siInstallaDaFermo() ? stato.pronto : null),
  impedimento: () => dip.impedimento(),
  chiudiBene: () => dip.chiudiBene(stato.pronto.versione),
  lasciaStare: () => dip.lasciaStare(),
  installa: (fermo) => riavviaEAggiorna(fermo),
  controllaCarta: () => { if (!cartaMostrata && cartaDovuta()) segnalaPronto(); },
  cambiato: () => { riscriviCartaPronto(); },
});
const daFermo = () => ({
  pronto: stato.pronto, piattaforma: dip.piattaforma(), appImageScrivibile: appImageScrivibile(), automatici: stato.automatici,
});
const siInstallaDaFermo = () => R.daFermo(daFermo());
const cartaDovuta = () => R.cartaDovuta({ ...daFermo(), ora: dip.ora() });
// Vero da quando la carta della versione pronta è stata scritta: un giro ogni mezzo minuto non la riscrive.
let cartaMostrata = false;
// Perché la versione pronta aspetta ancora, o null quando a computer fermo non si installerà.
const motivoDellAttesa = () => (stato.pronto && siInstallaDaFermo() ? aspetta.motivo() : null);

function automaticiDa(settings) {
  return !(settings && settings.aggiornamenti && settings.aggiornamenti.automatici === false);
}

// Da spento si installa solo quello che l'utente ha chiesto.
function siInstalla() {
  return stato.automatici || stato.chiesto;
}

const delCanale = (versione) => R.versioneDelCanale(versione, stato.canale);

// Quello che electron-updater ha in mano lo installa alla chiusura chiunque l'abbia chiesto: ritirato o fuori canale, mai.
const siPuoInstallare = (versione) => versione == null || (delCanale(versione) && !R.eRitirata(versione, stato.ritirate));

// ── Il ricordo della versione scaricata: update-info.json di electron-updater non dice quale versione è ──

function percorsoRicordo() {
  try { return path.join(dip.cartella(), FILE_RICORDO); } catch (_) { return null; }
}

function leggiRicordo(file = percorsoRicordo()) {
  if (!file) return null;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { return null; }
}

// Sincrona: il tentativo va contato PRIMA di lanciare l'installatore, o un fallimento si ripeterebbe a ogni avvio.
function scriviRicordo(r, file = percorsoRicordo()) {
  if (!file) return false;
  try {
    if (!r) fs.rmSync(file, { force: true });
    else fs.writeFileSync(file, JSON.stringify(r));
    return true;
  } catch (e) {
    console.error('[updater] ricordo non scritto:', e?.message || e);
    return false;
  }
}

// ── L'installatore sparito (#1039.1): electron-updater toglie quello vecchio prima di scaricare una versione più nuova ──

// Il file della versione `v`, se si sa dov'era: questa sessione o il ricordo su disco. null: non si sa, non si giudica.
function fileDi(v) {
  if (stato.pronto && stato.pronto.versione === v && stato.pronto.file) return stato.pronto.file;
  const r = leggiRicordo();
  return r && r.versione === v && r.file ? r.file : null;
}
// Le versioni dimenticate in questa sessione: la loro carta resta nascosta anche prima che la fila la chiuda.
const senzaInstallatore = new Set();
// L'unica risposta a «l'installatore di `v` non c'è più?» per sessione, carta e apertura: `f` lo passa chi ha già il ricordo.
function installatoreSparito(v, f = fileDi(v)) {
  if (!v) return false;
  if (senzaInstallatore.has(v)) return true;
  if (!f) return false;
  try { return !fs.statSync(f).isFile(); } catch (_) { return true; }
}

// Una versione senza installatore non è più «pronta»: si dimentica, e la sua carta lascia il posto allo stato vero
// (lo scaricamento della versione nuova, o nessuna carta). Una regola sola per la sessione, l'apertura e la carta.
function dimenticaPronto(v) {
  if (!v || senzaInstallatore.has(v)) return;
  senzaInstallatore.add(v);
  const r = leggiRicordo();
  if (r && r.versione === v) scriviRicordo(null);
  if (stato.pronta === v) {
    stato.pronta = null;
    stato.pronto = null;
    stato.agganciata = false;
    if (stato.fase === 'pronto') { stato.fase = stato.scaricamento ? 'scarica' : 'fermo'; stato.percentuale = stato.scaricamento ? stato.scaricamento.percento : null; }
  }
  if (stato.chiesta === v) dimenticaRichiesta();
  togliCarte((n) => n.action.versione === v, { tipi: [PRONTO.tipo] });
  stato.annuncia();
}

// ── Le versioni ritirate dall'owner (#2120): né scaricate né installate, nemmeno già pronte ──

// L'avvio, la chiusura e il pulsante aspettano poco: senza risposta non si installa, e si riprova alla volta dopo.
const TETTO_RITIRATE_MS = 4000;

// Rilegge l'elenco e lo applica. null: non si legge, e chi stava per installare rimanda.
async function aggiornaRitirate(tettoMs, opzioni) {
  let lista = null;
  try { lista = await dip.leggiRitirate(tettoMs); } catch (_) {}
  if (!Array.isArray(lista)) return null;
  await applicaRitirate(lista, opzioni);
  return lista;
}

// Una versione ritirata è come mai arrivata: niente ricordo, richiesta o carta. A chi la sta usando, l'avviso.
async function applicaRitirate(lista, { avvisa = true } = {}) {
  stato.ritirate = lista;
  const via = (v) => R.eRitirata(v, lista);
  if (via(stato.versioneTrovata)) { stato.versioneTrovata = null; stato.info = null; }
  if (via(stato.bloccata)) stato.bloccata = null;
  // L'«Installa» valeva per quella: chi installa a mano sceglie anche la sostituta. Prima di dimenticaPronto, che toglie
  // solo la metà salvata della richiesta.
  if (via(stato.chiesta)) { stato.chiesto = false; stato.errore = null; dimenticaRichiesta(); }
  const ricordo = leggiRicordo();
  for (const v of [stato.pronta, ricordo && ricordo.versione]) if (via(v)) dimenticaPronto(v);
  regola();
  const inUso = versioneInUso();
  if (lista.length) await togliCarte((n) => via(n.action.versione), { tipi: TIPI_AVVISO });
  await togliCarte((n) => n.action.versione !== inUso || !via(inUso), { tipi: [TIPO_RITIRATA] });
  if (avvisa && via(inUso)) await avvisaRitirata(inUso);
}

function avvisaRitirata(versione) {
  const testo = R.fraseRitirata({
    versione, piattaforma: dip.piattaforma(), appImageScrivibile: appImageScrivibile(), automatici: stato.automatici,
  });
  return inFila(async () => {
    if (await scriviAvviso({ tipo: TIPO_RITIRATA, testo: () => testo }, versione)) {
      dip.avviso(testo.replace('\n', ' '));
      return;
    }
    // La carta già scritta segue la scelta di adesso su chi installa.
    const FiloMem = globalThis.SN_FILO_MEMORY;
    for (const n of (await FiloMem?.listNotifications?.()) || []) {
      if (n.action?.tipo === TIPO_RITIRATA && n.action.versione === versione && await FiloMem.setNotificationText?.(n.id, testo)) annunciaHome();
    }
  });
}

// electron-updater installa da sé all'uscita: l'elenco letto ore prima può non sapere di un ritiro.
function primaDellaChiusura() {
  if (!updater || !updater.autoInstallOnAppQuit || !stato.scaricata || riavvioInCorso) return null;
  return aggiornaRitirate(TETTO_RITIRATE_MS).then((lista) => {
    if (!lista) { try { updater.autoInstallOnAppQuit = false; } catch (_) {} }
  });
}

async function lanciaInstallatore(p) {
  const partito = p.amministratore
    ? await dip.avvia(path.join(process.resourcesPath || '', 'elevate.exe'), [p.file, ...ARGOMENTI_INSTALLATORE])
    : await dip.avvia(p.file, ARGOMENTI_INSTALLATORE.slice());
  if (!partito) contaAggiornamento('installatore_non_avviato');
  return partito;
}

function versioneInUso() {
  try { return dip.versioneInUso(); } catch (_) { return null; }
}

function appImageScrivibile() {
  const f = dip.appImage();
  if (!f) return false;
  try { fs.accessSync(path.dirname(f), fs.constants.W_OK); return true; } catch (_) { return false; }
}

function puoInstallare() {
  return R.haPulsante(dip.piattaforma(), { appImageScrivibile: appImageScrivibile() });
}

function attivabile() {
  try {
    if (!electronApp().isPackaged) return false;
  } catch (_) { return false; }
  const { variabileDiProva } = require('./variabiliDiProva');
  return !(variabileDiProva('FILO_SMOKE') || variabileDiProva('FILO_USER_DATA'));
}

// ── All'avvio, prima che si apra qualsiasi finestra ──

// true se l'installatore è partito e Filo sta uscendo.
async function installaAllAvvioSeServe(impostazioni, { forza = false } = {}) {
  if (!forza && !attivabile()) return false;
  try {
    const app = forza ? null : electronApp();
    // Una seconda apertura mentre Filo è acceso non lancia niente: l'installatore chiuderebbe la prima.
    if (app && typeof app.hasSingleInstanceLock === 'function' && !app.hasSingleInstanceLock()) return false;
  } catch (_) {}
  const tolti = togliAvvisiSuperati(versioneInUso()).then(() => togliAvvisiFuoriCanale(R.canaleScelto(impostazioni)));
  // Chi apre Filo da un collegamento d'invito lo vuole adesso: l'installatore riaprirebbe Filo senza il collegamento.
  if ((dip.argv() || []).some((a) => /^filo:\/\//i.test(String(a)))) return false;
  const base = {
    piattaforma: dip.piattaforma(),
    versioneInUso: versioneInUso(),
    modo: R.modoScelto(impostazioni),
    automatici: automaticiDa(impostazioni),
    chiesta: await richiestaValida(versioneInUso()),
    pronto: leggiRicordo(),
    canale: R.canaleScelto(impostazioni),
  };
  let d = R.decidiAllAvvio({ ...base, installatoreValido: true });
  // Prima dell'impronta: la rete può rispondere dopo secondi, e fra il controllo del file e il lancio non resta un varco.
  // L'avviso su quella in uso lo scrive il controllo della sessione: qui forse la si sta sostituendo.
  const ritirate = d.azione === 'installa' ? await aggiornaRitirate(TETTO_RITIRATE_MS, { avvisa: false }) : null;
  const ritirata = !!ritirate && R.eRitirata(d.pronto.versione, ritirate);
  if (d.azione === 'installa' && !ritirata && !(await installatoreValido(d.pronto))) {
    contaAggiornamento('installatore_non_valido', d.pronto.versione);
    d = R.decidiAllAvvio({ ...base, installatoreValido: false });
  }
  // Un tentativo contato e la versione ancora quella di prima: l'installazione della volta scorsa non è riuscita.
  if (d.pronto && base.pronto && d.pronto.falliti > (Number(base.pronto.falliti) || 0)) {
    contaAggiornamento('installazione_fallita', `${d.pronto.versione}#${d.pronto.falliti}`);
    if (d.avvisa) contaAggiornamento('installazione_fallita_secondo_avviso', d.pronto.versione);
  }
  // Ritirata mentre aspettava (#2120): si dimentica. Elenco illeggibile (di solito senza rete): aspetta l'avvio dopo,
  // senza contare un tentativo.
  if (d.azione === 'installa' && (!ritirate || ritirata)) return false;
  // Senza il suo installatore la versione non è pronta, qualunque cosa si decida: si dimentica, con la sua carta (#1039.1).
  const sparita = d.azione !== 'installa' && base.pronto && installatoreSparito(base.pronto.versione, base.pronto.file)
    ? base.pronto.versione : null;
  const fallita = d.avvisa && d.pronto ? d.pronto.versione : null;
  if (sparita) d = { ...d, pronto: null };
  if (JSON.stringify(d.pronto) !== JSON.stringify(base.pronto)) {
    if (!scriviRicordo(d.pronto) && d.azione === 'installa') return false;
  }
  if (d.azione !== 'installa') {
    // In fila: ognuna riscrive l'elenco intero degli avvisi, e due insieme si cancellerebbero a vicenda.
    await tolti;
    if (sparita) await togliCarte((n) => n.action.versione === sparita, { tipi: [PRONTO.tipo] });
    if (fallita) await avvisaInstallazioneFallita(fallita);
    // Fallita mentre non c'era nessuno (#4296): la carta compare subito, anche senza rete.
    else if (d.pronto && d.pronto.daFermo && d.pronto.falliti > base.pronto.falliti) {
      avvisaPronto(R.fraseScaricato({ ...base, versione: d.pronto.versione, pronto: d.pronto, appImageScrivibile: appImageScrivibile() }), d.pronto.versione);
    }
    await riscriviCartaPronto({ modo: base.modo, daSolo: base.automatici || base.chiesta === (base.pronto && base.pronto.versione) });
    return false;
  }
  if (!(await lanciaInstallatore(d.pronto))) return false;
  // L'uscita di qui non passa dalla chiusura: l'ora dei contatori va nello storage prima che lo si scriva.
  contaAggiornamento('installazione_lanciata_all_avvio', d.pronto.versione);
  try { await globalThis.SN_CONTATORI_MAIN?.salvaSubito(); } catch (_) {}
  dip.esci();
  return true;
}

// ── Durante la sessione ──

// «Non installare l'aggiornamento» detto per la versione pronta: la ferma ogni strada che parte da sola (#4296).
const rifiutata = () => !!(stato.pronto && stato.pronto.rifiutata);

// Da spento nessuna strada scarica o installa da sola finché non c'è «Installa». Su Windows alla chiusura si
// installa solo se l'utente l'ha scelto in Preferenze (#1039).
function regola() {
  const u = updater;
  if (!u) return;
  try {
    // Lo scaricamento lo chiede sempre Filo, dopo il confronto fra numero ed etichetta (#1119): da solo
    // electron-updater partirebbe prima che Filo veda la versione.
    u.autoDownload = false;
    u.autoInstallOnAppQuit = siInstalla() && R.piano(dip.piattaforma(), stato.modo).allaChiusura
      && siPuoInstallare(stato.scaricata) && !rifiutata();
    // electron-updater aggancia l'installazione alla chiusura solo a scaricamento finito: una versione già pronta
    // quando l'installazione si riaccende va riagganciata. Richiedere lo scaricamento di una versione già scaricata
    // la ritrova in cache e rifà l'aggancio, senza rete.
    if (u.autoInstallOnAppQuit && stato.pronta && !stato.agganciata && typeof u.downloadUpdate === 'function') {
      stato.agganciata = true;
      Promise.resolve().then(() => scaricaVerificata(u)).catch((e) => {
        stato.agganciata = false;
        console.error('[updater] aggancio alla chiusura fallito:', e?.message || e);
      });
    }
  } catch (_) {}
}

// L'unica strada verso downloadUpdate (sentinella in tests/unit/aggiornamentoEtichetta.test.mjs). electron-updater
// scarica l'ultima versione che ha trovato: si guarda quella, e non parte se il numero non è quello dell'etichetta.
function scaricaVerificata(u) {
  const interna = u && u.updateInfoAndProvider;
  const info = interna && interna.info ? interna.info : stato.info;
  // Rifiutata dal cancello, la release non diventa «l'ultima trovata»: si ferma qui una trovata prima (#1119).
  if (!R.releaseCoerente(info) || stato.rifiutata) {
    rifiuta(info);
    return Promise.reject(new Error('versione rifiutata: il numero non è quello della sua etichetta'));
  }
  // Trovata prima di passare al canale stabile: lì non esce, e non si scarica.
  if (!delCanale(info.version)) return Promise.reject(new Error(`versione ${info.version} fuori dal canale ${stato.canale}`));
  if (R.eRitirata(info.version, stato.ritirate)) return Promise.reject(senzaSostituta(info.version));
  // Per scaricare una versione più nuova electron-updater toglie l'installatore di quella pronta (#1039.1).
  if (stato.pronta && info && info.version && info.version !== stato.pronta) dimenticaPronto(stato.pronta);
  // Il gettone ferma lo scaricamento quando l'utente annulla il suo «Installa» (#786.1).
  let gettone;
  try { gettone = new (require('electron-updater').CancellationToken)(); } catch (_) { gettone = undefined; }
  stato.gettone = gettone || null;
  stato.annullato = false;
  return u.downloadUpdate(gettone);
}

// Oltre alla riga di log, il conto dei contatori anonimi (#1466): il solo segnale che arriva al server.
function rifiuta(info) {
  contaAggiornamento('versione_rifiutata', String((info && info.version) || '?'));
  const dato = (v) => String(JSON.stringify(v === undefined ? null : v)).slice(0, 120);
  console.error(`[updater] versione rifiutata (#1119): latest.yml dice ${dato(info && info.version)}, `
    + `l'etichetta della release ${dato(info && info.tag)}`);
}

// Una preferenza cambiata a sessione aperta vale subito: chi spegne dopo lo scaricamento dell'avvio non se lo
// ritrova installato, chi riaccende scarica come all'avvio, e la carta pronta segue la scelta di quando installare.
function seguiImpostazioni(settings) {
  const automatici = automaticiDa(settings);
  const modo = R.modoScelto(settings);
  const ore = R.oreScelte(settings);
  if (ore !== stato.ogniOre) {
    stato.ogniOre = ore;
    if (updater && giro) programmaGiro();
  }
  const minuti = R.minutiFermo(settings);
  if (minuti !== stato.fermoMinuti) {
    stato.fermoMinuti = minuti;
    riscriviCartaPronto();
  }
  const canale = R.canaleScelto(settings);
  if (canale !== stato.canale) cambiaCanale(canale);
  if (automatici === stato.automatici && modo === stato.modo) return;
  const cambiaAutomatici = automatici !== stato.automatici;
  stato.automatici = automatici;
  stato.modo = modo;
  regola();
  riscriviCartaPronto();
  if (!updater || !cambiaAutomatici) return;
  if (stato.versioneTrovata) {
    if (automatici) scarica();
    else if (!stato.chiesto) avvisaVersioneNuova(stato.versioneTrovata);
  }
  if (stato.pronto) segnalaPronto();
  if (R.eRitirata(versioneInUso(), stato.ritirate)) avvisaRitirata(versioneInUso());
  stato.annuncia();
}

// Passare al canale stabile toglie ciò che lì non esce: la versione trovata, quella pronta (e il suo ricordo, che
// l'avvio installerebbe), le loro carte. Poi si richiede: sul veloce la versione nuova può esserci già.
function cambiaCanale(canale) {
  stato.canale = canale;
  const via = (v) => !!v && !delCanale(v);
  if (via(stato.versioneTrovata)) {
    stato.versioneTrovata = null;
    stato.info = null;
    stato.scaricamento = null;
    if (stato.fase === 'scarica' || stato.fase === 'controllo') { stato.fase = 'fermo'; stato.percentuale = null; }
  }
  if (via(stato.bloccata)) stato.bloccata = null;
  // Come per una ritirata: l'«Installa» valeva per quella, e va tolto prima di dimenticaPronto.
  if (via(stato.chiesta)) { stato.chiesto = false; stato.errore = null; dimenticaRichiesta(); }
  const ricordo = leggiRicordo();
  for (const v of [stato.pronta, ricordo && ricordo.versione]) if (via(v)) dimenticaPronto(v);
  regola();
  togliAvvisiFuoriCanale();
  stato.annuncia();
  controlloDiGiro();
}

function shaDalFeed(info, file) {
  const nome = path.basename(String(file || ''));
  const voce = Array.isArray(info?.files) ? info.files.find((f) => path.basename(String(f?.url || '')) === nome) : null;
  return voce?.sha512 || info?.sha512 || null;
}

function quandoScaricato(info) {
  const versione = info?.version || stato.versioneTrovata || null;
  const file = info?.downloadedFile || null;
  contaAggiornamento('scaricato', String(versione || '?'));
  senzaInstallatore.delete(versione);
  const primaSiPoteva = siPuoInstallare(stato.scaricata);
  stato.scaricata = versione;
  if (primaSiPoteva !== siPuoInstallare(versione)) regola();
  // Ritirata mentre si scaricava (#2120), o partita prima del passaggio al canale stabile: resta nella cache e basta.
  if (!siPuoInstallare(versione)) {
    stato.scaricamento = null;
    if (stato.fase === 'scarica') { stato.fase = 'aggiornato'; stato.percentuale = null; }
    stato.annuncia();
    return;
  }
  // electron-updater aggancia l'installazione alla chiusura subito dopo questo evento, solo se è accesa adesso.
  if (updater && updater.autoInstallOnAppQuit) stato.agganciata = true;
  stato.scaricamento = null;
  stato.pronta = versione;
  let meta = null;
  try { meta = JSON.parse(fs.readFileSync(path.join(path.dirname(file), 'update-info.json'), 'utf8')); } catch (_) {}
  const impronta = R.improntaDaRicordare({ versione, sha512: meta?.sha512 || shaDalFeed(info, file), ancora: stato.ancora });
  const prec = leggiRicordo();
  const r = impronta ? R.ricordaScaricato(prec, {
    versione,
    file,
    sha512: impronta,
    amministratore: meta?.isAdminRightsRequired === true,
    dal: dip.ora(),
  }) : null;
  if (r && r.versione === versione) scriviRicordo(r);
  // Senza l'impronta ancorata non resta niente da installare all'avvio, nemmeno il ricordo di prima di quella versione.
  else if (!impronta && prec && prec.versione === versione) scriviRicordo(null);
  stato.fase = 'pronto';
  stato.versione = versione;
  stato.percentuale = 100;
  stato.pronto = r && r.versione === versione ? r : null;
  console.log('[updater] update scaricato:', versione, updater && updater.autoInstallOnAppQuit ? '— sarà applicato alla chiusura' : '');
  segnalaPronto();
  stato.annuncia();
}

// La carta con «Riavvia e aggiorna»: con l'installazione da sola accesa solo se in un giorno il momento non è arrivato,
// o non arriverà più (#4296).
function segnalaPronto() {
  if (!stato.pronto) return;
  const versione = stato.pronto.versione;
  cartaMostrata = cartaDovuta();
  if (!cartaMostrata) {
    togliCarte(() => true, { tipi: [PRONTO.tipo, TIPO_DISPONIBILE] });
    return;
  }
  const testo = R.fraseScaricato({
    versione,
    piattaforma: dip.piattaforma(),
    modo: stato.modo,
    pronto: stato.pronto,
    appImageScrivibile: appImageScrivibile(),
    daSolo: siInstalla(),
    motivo: motivoDellAttesa()?.frase,
  });
  if (!testo) return;
  avvisaPronto(testo, versione);
}

// Il cancello sta dove electron-updater legge la release e il suo provider: ogni strada (controllo, «Installa», da soli)
// ci passa prima di decidere e scaricare. Un errore e non «aggiornato»: la release più recente non è nostra.
// Un finto delle prove non passa dal motore di electron-updater e non scarica niente: il cancello serve solo al vero.
// Se la libreria non esporta più la sua classe base, ogni aggiornatore conta come vero.
function dalMotore(au) {
  let AppUpdater;
  try { ({ AppUpdater } = require('electron-updater')); } catch (_) { return false; }
  return typeof AppUpdater !== 'function' || au instanceof AppUpdater;
}

// Una release rifiutata non è un guasto di rete: per chi usa Filo la versione non c'è, e «Installa» e la chat lo dicono (#1119).
function rifiutoDelCancello(messaggio, info) {
  return Object.assign(new Error(messaggio), { rifiutata: String((info && info.version) || '?') });
}

// Allegati e latest.yml li riscrive chi ha un token del repo, l'àncora no (#1501). Firestore che non risponde, o una
// release pubblicata da poco e non ancora ancorata, non è falsa: si rimanda, senza dire all'utente che non è sicura.
async function controllaAncora(tag, info) {
  const ancora = await dip.leggiAncora(tag);
  const a = R.esitoAncora({ file: R.fileDaAncorare(info), ancora });
  if (a.esito === 'illeggibile') throw new Error(`aggiornamento rimandato: l'àncora di ${tag} adesso non si legge`);
  // Non più nuova di quella in uso: electron-updater non la scarica, e la risposta giusta è «Filo è aggiornato».
  if (a.esito === 'manca' && [0, -1].includes(R.confrontaVersioni(info.version, versioneInUso()))) return;
  if (a.esito === 'manca') throw Object.assign(new Error(`aggiornamento rimandato: ${tag} non è ancora ancorata dal server`), { nonPronta: true });
  if (a.esito === 'diversa') {
    const nome = String(JSON.stringify(a.nome === undefined ? null : a.nome)).slice(0, 120);
    throw rifiutoDelCancello(`release ${tag} rifiutata: ${nome} non ha l'impronta ancorata dal server`, info);
  }
  if (a.esito === 'coincide') stato.ancora = { versione: info.version, impronte: { ...ancora.impronte } };
  else console.log('[updater] nessuna àncora sul server: vale il solo latest.yml (#1501)');
}

// Un electron-updater che ha rinominato quel punto non dice più quale release è l'ultima: ci si ferma.
async function tagPiuRecente(provider) {
  if (typeof provider.getLatestTagName !== 'function') {
    throw new Error('aggiornamenti fermi: il provider GitHub di electron-updater non ha getLatestTagName');
  }
  const { CancellationToken } = require('electron-updater');
  return provider.getLatestTagName(new CancellationToken());
}

// «Niente di nuovo» nella forma di electron-updater: la versione in uso, che non è più nuova di sé stessa.
function nienteDiNuovo(au) {
  const v = String((au && au.currentVersion && au.currentVersion.version) || versioneInUso() || '0.0.0');
  return { version: v, files: [], path: '', sha512: '', releaseDate: '' };
}

// La stabile della serie più recente, o null: la sua pubblicazione non è riuscita, o il provider non si sa puntare.
async function releaseStabile(r, github) {
  if (github) {
    const vero = await tagPiuRecente(r.provider);
    const stabile = R.tagStabile(vero);
    if (!stabile) throw rifiutoDelCancello(`release ${vero} rifiutata: il suo tag non è una versione`, r.info);
    if (stabile !== vero) {
      const letta = await leggiRelease(r.provider, stabile);
      if (!letta) return null;
      r = { ...r, ...letta };
    }
  }
  return r.info && delCanale(r.info.version) ? r : null;
}

function soloTagDiRilascio(au) {
  if (au.getUpdateInfoAndProvider && au.getUpdateInfoAndProvider.filoTag) return;
  if (!dalMotore(au)) return;
  // Un electron-updater che ha rinominato quel punto lascerebbe passare tutto: senza cancello niente aggiornamenti.
  if (typeof au.getUpdateInfoAndProvider !== 'function') {
    const fermo = async () => { throw new Error('aggiornamenti fermi: electron-updater non ha getUpdateInfoAndProvider'); };
    for (const m of ['checkForUpdates', 'checkForUpdatesAndNotify', 'doCheckForUpdates', 'downloadUpdate']) au[m] = fermo;
    return;
  }
  const originale = au.getUpdateInfoAndProvider;
  const cancello = async function (...args) {
    // Prima di GitHub: l'avviso a chi ha una versione ritirata non dipende dalla release di oggi (#2120).
    const ritirate = await aggiornaRitirate();
    if (!ritirate) throw new Error('aggiornamento rimandato: l\'elenco delle versioni ritirate adesso non si legge');
    let r = await originale.apply(this, args);
    const opz = r.provider && r.provider.options;
    const github = !!opz && opz.provider === 'github';
    // Dopo la scelta della stabile i controlli sono gli stessi del canale veloce, sulla release scelta.
    if (stato.canale === 'stabile') {
      const stabile = await releaseStabile(r, github);
      if (!stabile) return { ...r, info: nienteDiNuovo(this) };
      r = stabile;
    }
    let info = r && r.info;
    if (!R.tagAccettato(info)) {
      throw rifiutoDelCancello(`release ${info.tag} rifiutata: il tag non è v${info.version}`, info);
    }
    if (info && R.eRitirata(info.version, ritirate)) {
      if (!github) throw senzaSostituta(info.version);
      r = await cercaSostituta({
        provider: r.provider, ritirata: info.version, ritirate, versioneInUso: versioneInUso(), leggiPubblicate: dip.leggiPubblicate, canale: stato.canale,
      });
      info = r.info;
      if (!R.tagAccettato(info)) throw rifiutoDelCancello(`release ${info.tag} rifiutata: il tag non è v${info.version}`, info);
    }
    if (github) {
      // electron-updater lascia che il «tag:» di latest.yml copra quello vero: si richiede a GitHub, come fa lui.
      // Una release di prova, che Filo non pubblica, non è sotto /latest e viene rifiutata.
      const vero = await tagPiuRecente(r.provider);
      if (!R.tagDiGitHubAccettato(vero, info.version)) {
        throw rifiutoDelCancello(`release ${vero} rifiutata: il tag non è v${info.version}`, info);
      }
      const urls = r.provider.resolveFiles(info)
        .flatMap((f) => [f.url && f.url.href, f.packageInfo && f.packageInfo.path])
        .filter(Boolean);
      if (!R.fileDiRilascio({ versione: info.version, urls, owner: opz.owner, repo: opz.repo, host: opz.host || 'github.com' })) {
        throw rifiutoDelCancello(`release ${info.tag} rifiutata: i suoi file non stanno sotto v${info.version}`, info);
      }
      await controllaAncora(vero, info);
    }
    return r;
  };
  cancello.filoTag = true;
  au.getUpdateInfoAndProvider = cancello;
}

function collega(au, { automatici = true, chiesta = stato.chiesta, annuncia = () => {}, modo = R.MODO_PREDEFINITO, canale = R.CANALE_PREDEFINITO, ogniOre = R.oreScelte(null), fermoMinuti = R.minutiFermo(null) } = {}) {
  updater = au;
  clearTimeout(giro);
  clearTimeout(attesaRisveglio);
  giro = null;
  giroInCorso = false;
  soloTagDiRilascio(au);
  Object.assign(stato, nuovoStato(), { attivo: true, automatici, chiesta, annuncia, modo, canale, ogniOre, fermoMinuti });
  cartaMostrata = false;
  senzaInstallatore.clear();
  regola();
  au.on('checking-for-update', () => {
    stato.controllo = true;
    if (stato.fase !== 'pronto') stato.fase = 'controllo';
  });
  au.on('update-available', (info) => {
    stato.controllo = false;
    stato.ultimoRiuscito = Date.now();
    stato.info = info || null;
    // Per chi usa Filo la versione non c'è: niente carta, niente scaricamento.
    if (!R.releaseCoerente(info)) {
      rifiuta(info);
      stato.rifiutata = String((info && info.version) || '?');
      if (stato.fase !== 'pronto') stato.fase = 'aggiornato';
      return;
    }
    stato.rifiutata = null;
    // Un controllo partito prima del passaggio al canale stabile: per chi l'ha scelto questa versione non c'è.
    if (!delCanale(info.version)) {
      if (stato.fase !== 'pronto') stato.fase = 'aggiornato';
      return;
    }
    // La chat dice «Arriva con l'aggiornamento» leggendo cosa porta questa versione (#3487).
    if (info?.version) dip.leggiNovita(info.version);
    // Ritrovata da un controllo a Filo aperto, una versione già pronta (o ferma su Mac e Linux) non si riscarica:
    // rifarebbe l'avviso a ogni giro (#3013).
    if (info?.version && (info.version === stato.pronta || info.version === stato.bloccata)) {
      stato.versioneTrovata = info.version;
      return;
    }
    stato.versione = info?.version || null;
    stato.versioneTrovata = info?.version || null;
    contaAggiornamento('trovato', String(info?.version || '?'));
    console.log('[updater] update disponibile:', info?.version);
    // L'«Installa» premuto in questa sessione vale anche per la versione più nuova che un controllo a Filo aperto
    // trova dopo: la richiesta passa a lei, che si scarica e prende il posto di quella pronta (#3013).
    if (stato.chiesta && stato.chiesta !== stato.versioneTrovata) {
      if (stato.chiesto && !stato.automatici) ricordaRichiesta(stato.versioneTrovata);
      else dimenticaRichiesta();
    }
    // Un «Installa» di un avvio precedente, interrotto dalla chiusura, riprende da solo: l'utente l'aveva già chiesto.
    else if (stato.chiesta && !stato.automatici && !stato.chiesto) {
      stato.chiesto = true;
      regola();
    }
    const perLaRichiesta = !stato.automatici && stato.chiesto && piuNuovaDellaPronta(stato.versioneTrovata);
    // Da acceso, o chiesta, anche sopra una versione pronta: la più nuova ne prende il posto.
    if ((stato.fase !== 'pronto' || stato.automatici || perLaRichiesta) && siInstalla()) { stato.fase = 'scarica'; stato.percentuale = 0; }
    if (!stato.automatici) avvisaVersioneNuova(stato.versioneTrovata);
    else togliCarte((n) => n.action.versione !== stato.versioneTrovata);
    if (perLaRichiesta) Promise.resolve().then(scarica);
    // Da acceso parte qui, come partiva da sé in electron-updater: a controllo finito.
    if (stato.automatici) {
      Promise.resolve().then(() => stato.automatici && scaricaVerificata(au)).catch((e) => {
        console.error('[updater] scaricamento fallito:', e?.message || e);
        scaricamentoFallito();
      });
    }
  });
  au.on('download-progress', (p) => {
    if (stato.annullato) return;
    const n = Number(p?.percent);
    if (stato.fase === 'scarica' && Number.isFinite(n)) stato.percentuale = Math.max(0, Math.min(99, Math.floor(n)));
    const percento = Math.max(0, Math.min(100, Math.floor(n) || 0));
    const prima = stato.scaricamento;
    stato.scaricamento = { versione: stato.versioneTrovata, percento };
    if (!prima || prima.percento !== percento) stato.annuncia();
  });
  au.on('update-not-available', () => {
    stato.controllo = false;
    stato.ultimoRiuscito = Date.now();
    stato.rifiutata = null;
    if (stato.fase !== 'pronto') stato.fase = 'aggiornato';
    console.log('[updater] già aggiornato');
    if (stato.chiesta) dimenticaRichiesta();
  });
  au.on('update-downloaded', (info) => { if (!stato.annullato) quandoScaricato(info); });
  au.on('appimage-filename-updated', (p) => { percorsoAppImageNuovo = p || null; });
  // Un errore PRIMA di aver trovato un aggiornamento (rete assente) non riguarda l'utente: lo filtra l'avviso.
  au.on('error', (err) => {
    console.error('[updater] errore', err ? (err.stack || err).toString() : 'sconosciuto');
    // Lo scaricamento fermato da «Annulla» non è un guasto: la carta è già tornata a «Installa».
    if (stato.annullato) { stato.annullato = false; return; }
    const duranteIlControllo = stato.controllo;
    stato.controllo = false;
    // Ritirata senza una sostituta (#2120): il controllo è riuscito, e di nuovo non c'è niente.
    if (err && err.ritirata) {
      stato.ultimoRiuscito = Date.now();
      stato.rifiutata = null;
      if (stato.fase !== 'pronto') stato.fase = 'aggiornato';
      return;
    }
    if (err && err.rifiutata) {
      contaAggiornamento('versione_rifiutata', String(err.rifiutata));
      stato.rifiutata = err.rifiutata;
      if (stato.fase !== 'pronto') stato.fase = 'aggiornato';
      return;
    }
    if (stato.fase !== 'pronto') stato.fase = 'errore';
    // Un controllo non riuscito (rete assente, GitHub che non risponde) non tocca carte né scaricamenti, anche dopo
    // che un controllo di prima ha trovato una versione: si riprova al giro dopo (#3013).
    if (duranteIlControllo) return;
    // Dove l'installazione si ferma da sé l'avviso di Mac e Linux, che dice cosa fare, prende il posto della carta.
    if (AGGIORNAMENTO_BLOCCATO[dip.piattaforma()] && stato.versioneTrovata) {
      stato.bloccata = stato.versioneTrovata;
      stato.scaricamento = null;
      dimenticaRichiesta();
      togliCarte(() => true);
    } else {
      // Un errore prima di aver trovato una versione è il controllo che non è riuscito, non uno scaricamento.
      if (stato.versioneTrovata && stato.fase !== 'pronto') contaAggiornamento('scaricamento_fallito');
      scaricamentoFallito();
    }
    avvisaSeAggiornamentoBloccato(stato.versioneTrovata);
  });
}

// Separata da initAutoUpdater perché la prova la fa girare su un aggiornatore finto. Senza `chiesta` vale quella di
// questo processo: un aggiornatore riavviato non scorda l'«Installa» dell'utente.
function avviaAggiornatore(au, opzioni = {}) {
  collega(au, opzioni);
  programmaGiro();
  // Non checkForUpdatesAndNotify: la sua notifica di sistema promette un'installazione alla chiusura.
  return Promise.resolve().then(() => au.checkForUpdates()).catch((e) => {
    console.error('[updater] controllo update fallito:', e?.message || e);
    avvisaSeAggiornamentoBloccato(stato.versioneTrovata);
  }).finally(() => { stato.controllo = false; });
}

// ── A Filo aperto (#3013): lo stesso controllo dell'avvio, ogni `ogniOre` e al risveglio dalla sospensione ──

let giro = null;
let attesaRisveglio = null;
let giroInCorso = false;

function programmaGiro() {
  clearTimeout(giro);
  giro = null;
  if (!updater) return;
  giro = setTimeout(controlloDiGiro, R.attesaControllo(stato.ogniOre, Math.random()));
  if (giro && typeof giro.unref === 'function') giro.unref();
}

// Gli eventi di collega decidono scaricamento e carte, come all'avvio. Uno scaricamento in corso o un riavvio già
// partito saltano il giro: ne partirebbe un secondo.
function controlloDiGiro() {
  const u = updater;
  programmaGiro();
  if (!u || giroInCorso || stato.scaricamento || stato.fase === 'scarica' || riavvioInCorso) return Promise.resolve();
  giroInCorso = true;
  return Promise.resolve().then(() => u.checkForUpdates())
    .catch((e) => console.error('[updater] controllo a Filo aperto non riuscito:', e?.message || e))
    .finally(() => { giroInCorso = false; stato.controllo = false; });
}

function alRisveglio() {
  if (!updater) return;
  clearTimeout(attesaRisveglio);
  attesaRisveglio = setTimeout(() => {
    attesaRisveglio = null;
    if (R.controllaAlRisveglio({ ultimoRiuscito: stato.ultimoRiuscito, ora: Date.now() })) controlloDiGiro();
  }, R.ATTESA_RISVEGLIO_MS);
  if (attesaRisveglio && typeof attesaRisveglio.unref === 'function') attesaRisveglio.unref();
}

function initAutoUpdater(impostazioni) {
  if (!attivabile()) return;
  let autoUpdater;
  try {
    ({ autoUpdater } = require('electron-updater'));
  } catch (_) {
    return;
  }
  (async () => {
    let settings = impostazioni || null;
    if (!settings) { try { settings = await globalThis.SN_STORAGE.getSettings(); } catch (_) {} }
    await togliAvvisiSuperati(versioneInUso());
    await togliAvvisiFuoriCanale(R.canaleScelto(settings));
    const chiesta = await richiestaValida(versioneInUso());
    const avviato = avviaAggiornatore(autoUpdater, {
      automatici: automaticiDa(settings), chiesta, annuncia: annunciaHome, modo: R.modoScelto(settings),
      canale: R.canaleScelto(settings), ogniOre: R.oreScelte(settings), fermoMinuti: R.minutiFermo(settings),
    });
    aspetta.avvia();
    // Un computer che va solo in sospensione riaprirebbe Filo di rado: il risveglio vale un controllo (#3013).
    try { require('electron').powerMonitor.on('resume', alRisveglio); } catch (e) {
      console.error('[updater] risveglio non ascoltato:', e?.message || e);
    }
    await avviato;
  })().catch((e) => console.error('[updater] avvio fallito:', e?.message || e));
}

// ── «Installa» sulla carta della versione nuova (#786): l'esito dice cosa succede, lo scaricamento non lo aspetta ──

async function installaAggiornamento() {
  if (!updater) {
    return { ok: false, error: 'Questa copia di Filo non si aggiorna da sé: la versione nuova si scarica da filo.red.' };
  }
  stato.chiesto = true;
  stato.errore = null;
  regola();
  const trovata = await trova();
  if (trovata) {
    // Il controllo può aver tolto la richiesta di prima, di una versione ritirata (#2120): questa è di adesso.
    if (!stato.chiesto) { stato.chiesto = true; regola(); }
    ricordaRichiesta(stato.versioneTrovata || stato.pronta);
    scarica();
  }
  const versione = stato.pronta || stato.versioneTrovata;
  if (!trovata) {
    if (stato.errore) return { ok: true, versione: null, stato: 'errore', errore: stato.errore };
    if (stato.rifiutata) {
      stato.errore = FRASE_RIFIUTATA;
      stato.annuncia();
      return { ok: true, versione: null, stato: 'rifiutata' };
    }
    // La carta di una versione che il controllo non trova più dice perché «Installa» non parte.
    stato.errore = 'Adesso non trovo la versione nuova. Riprova fra poco.';
    stato.annuncia();
    return { ok: true, versione: null, stato: 'aggiornato' };
  }
  // Già scaricata da spento: adesso che l'utente l'ha chiesta la carta pronta promette l'installazione.
  if (stato.pronto) segnalaPronto();
  return { ok: true, versione, stato: stato.pronta ? 'pronta' : 'scarica' };
}

// ── «Annulla» (#786.1): dalla carta e dalla chat, finché l'installazione non è partita ──

// Si annulla solo un «Installa» dell'utente: con l'installazione automatica accesa non c'è una sua richiesta da togliere.
function annullabile() {
  return !stato.automatici && (stato.chiesto || !!stato.chiesta) && !riavvioInCorso;
}

// Ferma lo scaricamento, toglie la richiesta (anche quella salvata per i riavvii) e la carta torna a proporre «Installa».
// Una versione già scaricata resta in cache: un «Installa» dopo non la riscarica.
async function annullaInstallazione() {
  if (!updater) return { ok: false, error: 'Questa copia di Filo non si aggiorna da sé: non c\'è niente da annullare.' };
  // Accesa l'installazione da sola, si ferma quella già pronta (#4296): la prossima versione si installa come sempre.
  if (stato.automatici && stato.pronto && !rifiutata() && !riavvioInCorso && puoInstallare()) {
    stato.pronto = { ...stato.pronto, rifiutata: true };
    scriviRicordo(stato.pronto);
    regola();
    segnalaPronto();
    contaAggiornamento('installazione_annullata', stato.pronto.versione);
    stato.annuncia();
    return { ok: true, annullato: true, versione: stato.pronto.versione, soloQuesta: true };
  }
  if (!annullabile()) {
    return { ok: true, annullato: false, stato: riavvioInCorso ? 'partita' : stato.automatici ? 'automatici' : 'niente' };
  }
  const versione = stato.versioneTrovata || stato.pronta || stato.chiesta;
  stato.chiesto = false;
  stato.errore = null;
  const g = stato.gettone;
  stato.gettone = null;
  if (stato.scaricamento) {
    stato.annullato = true;
    try { if (g && typeof g.cancel === 'function') g.cancel(); } catch (_) {}
    stato.scaricamento = null;
    if (stato.fase === 'scarica') { stato.fase = 'fermo'; stato.percentuale = null; }
  }
  regola();
  await dimenticaRichiesta();
  await ripropostaInstalla(versione);
  contaAggiornamento('installazione_annullata', String(versione || '?'));
  stato.annuncia();
  return { ok: true, annullato: true, versione: versione || null };
}

// La carta pronta di una versione chiesta lascia il posto alla carta «Installa» della stessa versione.
function ripropostaInstalla(versione) {
  if (!versione) return Promise.resolve();
  return inFila(async () => {
    const FiloMem = globalThis.SN_FILO_MEMORY;
    if (!FiloMem?.listNotifications) return;
    let disponibile = false;
    for (const n of await FiloMem.listNotifications()) {
      if (n.action?.tipo === PRONTO.tipo && n.action.versione === versione) await FiloMem.dismissNotification(n.id, { acted: true });
      if (n.action?.tipo === TIPO_DISPONIBILE && n.action.versione === versione) disponibile = true;
    }
    if (!disponibile) await FiloMem.addNotification({ kind: 'info', action: { tipo: TIPO_DISPONIBILE, versione }, text: testoDisponibile(versione) });
  });
}

// Dopo un riavvio la carta c'è ancora ma il controllo di questa sessione può non essere finito.
async function trova() {
  if (stato.versioneTrovata || stato.pronta) return true;
  try { await updater.checkForUpdates(); } catch (e) {
    console.error('[updater] controllo update fallito:', e?.message || e);
    if (e && (e.rifiutata || e.ritirata)) return false;
    stato.errore = e && e.nonPronta ? FRASE_NON_PRONTA : 'Adesso non riesco a controllare se c\'è una versione nuova. Riprova fra poco.';
    stato.annuncia();
    return false;
  }
  return !!stato.versioneTrovata;
}

// Una versione pronta si riscarica solo se il feed ne offre una più nuova.
function piuNuovaDellaPronta(v) {
  if (!stato.pronta) return true;
  const cmp = v ? R.confrontaVersioni(v, stato.pronta) : null;
  return cmp != null && cmp > 0;
}

async function scarica() {
  const u = updater;
  if (!u || stato.scaricamento || !piuNuovaDellaPronta(stato.versioneTrovata)) return;
  try {
    if (!stato.versioneTrovata) await u.checkForUpdates();
    if (!stato.versioneTrovata) {
      stato.errore = 'Adesso non trovo la versione nuova. Riprova fra poco.';
      stato.annuncia();
      return;
    }
    stato.scaricamento = { versione: stato.versioneTrovata, percento: 0 };
    if (stato.fase !== 'pronto') { stato.fase = 'scarica'; stato.percentuale = 0; }
    stato.annuncia();
    await scaricaVerificata(u);
  } catch (e) {
    console.error('[updater] scaricamento fallito:', e?.message || e);
    scaricamentoFallito();
  }
}

// La richiesta vive fra gli avvii finché quella versione non è installata o il feed non ne offre un'altra.
const chiaveRichiesta = () => globalThis.SN_CONST?.STORAGE_KEYS?.AGGIORNAMENTO_CHIESTO;
function scriviRichiesta(valore) {
  const S = globalThis.SN_STORAGE;
  if (!S?.setRaw || !chiaveRichiesta()) return Promise.resolve();
  return Promise.resolve().then(() => S.setRaw(chiaveRichiesta(), valore))
    .catch((e) => console.error('[updater] richiesta non salvata:', e?.message || e));
}
function ricordaRichiesta(versione) {
  if (!versione || stato.chiesta === versione) return Promise.resolve();
  stato.chiesta = versione;
  return scriviRichiesta({ versione });
}
function dimenticaRichiesta() {
  stato.chiesta = null;
  return scriviRichiesta(null);
}
async function richiestaValida(inUso) {
  const S = globalThis.SN_STORAGE;
  if (!S?.getRaw || !chiaveRichiesta()) return null;
  let r = null;
  try { r = await S.getRaw(chiaveRichiesta(), null); } catch (_) { return null; }
  if (!r || !r.versione) return null;
  const cmp = R.confrontaVersioni(r.versione, inUso);
  if (cmp == null || cmp <= 0) {
    await scriviRichiesta(null);
    return null;
  }
  return String(r.versione);
}

// L'unica uscita da uno scaricamento non riuscito, con o senza l'evento d'errore: rimasta su «scarica», i controlli a
// Filo aperto salterebbero per tutta la sessione (#3013).
function scaricamentoFallito() {
  const visto = !!(stato.scaricamento || stato.chiesto);
  stato.scaricamento = null;
  if (stato.fase === 'scarica') stato.fase = stato.pronta ? 'pronto' : 'errore';
  if (!visto || stato.pronta) return;
  stato.errore = 'Lo scaricamento non è riuscito. Riprova fra poco.';
  stato.annuncia();
}

// La home disegna la carta «Installa» con quello che sta succedendo alla sua versione: lo stato vive qui.
function conStatoAggiornamento(lista) {
  const allApertura = R.piano(dip.piattaforma(), stato.modo).allAvvio;
  // «Annulla» finché l'installazione chiesta con «Installa» non è partita (#786.1).
  const annulla = annullabile() ? { annullabile: true } : {};
  // Una carta «pronto» senza il suo installatore non si mostra, e la versione si dimentica (#1039.1).
  const senza = (n) => !!(n && n.action && n.action.tipo === PRONTO.tipo && installatoreSparito(n.action.versione));
  for (const n of lista || []) if (senza(n)) dimenticaPronto(n.action.versione);
  return (lista || []).filter((n) => !senza(n)).map((n) => {
    if (!n || !n.action) return n;
    const v = n.action.versione;
    if (n.action.tipo === PRONTO.tipo) {
      // Il motivo porta alla sua scheda; il titolo sta solo qui, non nel testo salvato dell'avviso.
      const scheda = stato.pronto && v === stato.pronto.versione ? motivoDellAttesa()?.scheda : null;
      const suo = { ...(annulla.annullabile && v === (stato.pronta || stato.chiesta) ? annulla : {}), ...(scheda ? { scheda } : {}) };
      return Object.keys(suo).length ? { ...n, aggiornamento: suo } : n;
    }
    if (n.action.tipo !== TIPO_DISPONIBILE) return n;
    // Spenta a metà di uno scaricamento partito da solo, la versione non si installa: la carta chiede «Installa».
    let aggiornamento = null;
    if (siInstalla() && stato.scaricamento && stato.scaricamento.versione === v) {
      aggiornamento = { percento: stato.scaricamento.percento, ...(allApertura ? { allApertura: true } : {}), ...annulla };
    } else if (siInstalla() && stato.pronta === v) aggiornamento = { pronta: true, ...(allApertura ? { allApertura: true } : {}), ...annulla };
    else if (stato.errore) aggiornamento = { errore: stato.errore };
    return aggiornamento ? { ...n, aggiornamento } : n;
  });
}

// ── «Riavvia e aggiorna»: dall'avviso, dalla carta, dalla chat ──

// Dove si prende a mano la versione `v` sul canale scelto: sullo stabile non è il sito, che dà l'ultima patch.
const doveScaricare = (v) => R.doveScaricare(v, stato.canale);

const fraseNonRiuscito = (v) => 'Non sono riuscito ad avviare l\'installazione: Filo resta aperto com\'era. '
  + `Puoi scaricarlo da ${doveScaricare(v).nome} e installarlo sopra.`;

// `fermo`: a computer fermo, senza che l'utente l'abbia chiesto (#4296). Le sue due domande si fanno subito prima
// dell'installatore (`via`: salva anche) e subito prima di chiudere (`ancora`). `rinuncia` non conta come tentativo.
async function riavviaEAggiorna(fermo = null) {
  if (riavvioInCorso) return { ok: true };
  riavvioInCorso = true;
  const r = await riavvia(fermo);
  if (!r.ok) {
    riavvioInCorso = false;
    if (fermo && !r.rinuncia) fallitaDaFermo();
  }
  return r;
}

// Con questa versione a computer fermo non si riprova: la carta compare subito, e restano le strade di sempre.
function fallitaDaFermo() {
  dip.lasciaStare();
  if (!stato.pronto) return;
  contaAggiornamento('installazione_fallita', `${stato.pronto.versione}#fermo`);
  stato.pronto = { ...stato.pronto, daFermo: true };
  scriviRicordo(stato.pronto);
  regola();
  segnalaPronto();
}

// L'unica risposta a «c'è una versione da installare adesso?» per carta, avviso e chat. Dopo un riavvio, finché
// electron-updater non ridice «scaricato» (o senza rete non lo ridice affatto), vale il ricordo con l'installatore verificato.
async function prontoDaInstallare() {
  if (stato.fase === 'pronto' && stato.pronto && installatoreSparito(stato.pronto.versione)) dimenticaPronto(stato.pronto.versione);
  if (stato.fase === 'pronto' && stato.pronto) return stato.pronto;
  if (dip.piattaforma() !== 'win32') return null;
  const r = leggiRicordo();
  const cmp = r ? R.confrontaVersioni(r.versione, versioneInUso()) : null;
  if (cmp == null || cmp <= 0 || !delCanale(r.versione) || !(await installatoreValido(r))) return null;
  return r;
}

async function riavvia(fermo) {
  const p = stato.attivo ? await prontoDaInstallare() : null;
  if (!p) return { ok: false, frase: 'Non c\'è un aggiornamento pronto da installare.' };
  const sis = dip.piattaforma();
  if (!puoInstallare()) return { ok: false, frase: fraseSoloAMano(sis, p.versione) };
  const ritirate = await aggiornaRitirate(TETTO_RITIRATE_MS);
  if (!ritirate) {
    return { ok: false, rinuncia: true, motivo: { codice: 'rete', frase: 'non riesco a controllare che non sia stata ritirata, forse manca la rete' }, frase: `Prima di installare la ${p.versione} controllo che non sia stata ritirata, e adesso non ci riesco: forse manca la rete. Riprova fra poco.` };
  }
  if (R.eRitirata(p.versione, ritirate)) {
    return { ok: false, rinuncia: true, frase: `La ${p.versione} è stata ritirata perché ha un problema: non la installo.` };
  }
  if (sis === 'win32') {
    // Come all'avvio, l'impronta si guarda per ultima: dallo scaricamento, o dall'attesa qui sopra, il file può essere cambiato.
    if (!(await installatoreValido(p))) {
      contaAggiornamento('installatore_non_valido', p.versione);
      dimenticaPronto(p.versione);
      return { ok: false, frase: fraseNonRiuscito(p.versione) };
    }
    if (fermo && !(await fermo.via())) return { ok: false, rinuncia: true };
    const conto = R.contaTentativo(p, { fermo: !!fermo });
    if (!scriviRicordo(conto)) return { ok: false, frase: fraseNonRiuscito(p.versione) };
    // L'installazione silenziosa alla chiusura non deve partire anche lei.
    try { updater.autoInstallOnAppQuit = false; } catch (_) {}
    const indietro = (r) => { scriviRicordo(p); regola(); return { ok: false, ...r }; };
    if (!(await (fermo ? dip.guardiano(conto) : lanciaInstallatore(conto)))) return indietro({ frase: fraseNonRiuscito(p.versione) });
    // Tornato mentre il guardiano partiva: senza il segno, quello lascia stare.
    if (fermo && !fermo.ancora()) return indietro({ rinuncia: true });
    stato.pronto = conto;
    if (fermo) contaAggiornamento('installazione_lanciata_da_fermo', p.versione);
    dip.chiudi();
    // Una chiusura che non arriva lascerebbe gli aggiornamenti fermi: il guardiano ha già rinunciato, e si dà per fallito.
    if (fermo) dip.tra(() => { riavvioInCorso = false; stato.pronto = { ...conto, falliti: conto.tentativi }; fallitaDaFermo(); }, (Guardiano.CHIUSURA_S + 30) * 1000);
    return { ok: true };
  }
  if (fermo && !(await fermo.via())) return { ok: false, rinuncia: true };
  // Linux: l'AppImage si riscrive adesso; si riapre a processo chiuso, o la seconda istanza perderebbe il lucchetto.
  let fatto = false;
  try { fatto = updater.install(true, false) === true; } catch (e) {
    console.error('[updater] installazione non riuscita:', e?.message || e);
  }
  if (!fatto) return { ok: false, frase: fraseSoloAMano(sis, p.versione) };
  // Contato anche qui: riaperto con la versione di prima, a computer fermo ricomincerebbe da capo.
  if (fermo) scriviRicordo(R.contaTentativo(p, { fermo: true }));
  try { dip.riapri(percorsoAppImageNuovo || dip.appImage(), fermo ? [Riapertura.ARGOMENTO] : []); } catch (_) {}
  dip.chiudi();
  return { ok: true };
}

function fraseSoloAMano(sis, v) {
  const dove = doveScaricare(v).nome;
  if (sis === 'darwin') return `C'è Filo ${v}, ma su Mac non riesce a installarsi da solo: scaricalo da ${dove} e sostituisci l'app.`;
  if (sis === 'linux') return `C'è Filo ${v}, ma qui non riesce a installarsi da solo: scaricalo da ${dove} e sostituisci il file di Filo.`;
  return `C'è Filo ${v}: scaricalo da ${dove}.`;
}

// Dopo un controllo chiesto a voce l'esito arriva per evento: si aspetta quello, con un tetto.
function controllaAdesso(tettoMs = 20000) {
  return new Promise((resolve) => {
    let finito = false;
    const fine = (esito) => {
      if (finito) return;
      finito = true;
      clearTimeout(timer);
      for (const [ev, fn] of ascolti) { try { updater.removeListener(ev, fn); } catch (_) {} }
      resolve(esito);
    };
    const daErrore = (e) => (e && e.ritirata ? { esito: 'nessuna' } : e && e.rifiutata ? { esito: 'rifiutata' }
      : e && e.nonPronta ? { esito: 'non-pronta' } : { esito: 'errore', messaggio: e?.message || String(e || '') });
    const ascolti = [
      ['update-available', (info) => fine(R.releaseCoerente(info) ? { esito: 'nuova', versione: info.version } : { esito: 'rifiutata' })],
      ['update-not-available', () => fine({ esito: 'nessuna' })],
      ['error', (e) => fine(daErrore(e))],
    ];
    for (const [ev, fn] of ascolti) updater.on(ev, fn);
    const timer = setTimeout(() => fine({ esito: 'tempo' }), tettoMs);
    // null: l'updater non gira (un AppImage estratto, uno snap) e nessun evento arriverà.
    Promise.resolve().then(() => updater.checkForUpdates())
      .then((r) => { if (r == null) fine({ esito: 'inattivo' }); })
      .catch((e) => fine(daErrore(e)));
  });
}

// Dove il pulsante non c'è (Mac, un Linux che non riscrive il file) «Riavvia e aggiorna» non arriverà.
function esitoScarica(versione, { gia = false } = {}) {
  if (!puoInstallare()) return { eseguito: true, esito: 'a-mano', versione, frase: fraseSoloAMano(dip.piattaforma(), versione) };
  const pct = gia && Number.isFinite(stato.percentuale) ? ` (${stato.percentuale}%)` : '';
  const poi = stato.automatici
    ? 'Appena non usi il computer lo installo da solo; se lo vuoi prima, quando è pronto dimmi «aggiornati».'
    : `Quando è pronto trovi «${ETICHETTA_PULSANTE}» nella home.`;
  return {
    eseguito: true,
    esito: 'scarica',
    versione,
    frase: `${gia ? `Sto già scaricando Filo ${versione}${pct}.` : `C'è Filo ${versione}: lo sto scaricando.`} ${poi}`,
  };
}

// L'azione della chat («aggiornati»): riavvia se c'è una versione pronta, altrimenti la chiede come «Installa» e dice
// com'è. `riavvio`: l'utente ha confermato il riavvio; una versione arrivata dopo la conferma non riavvia senza chiedere.
async function aggiornaDaChat({ riavvio = true } = {}) {
  const inUso = versioneInUso() || '?';
  // Dopo il controllo, che rilegge le ritirate: quella in uso può essere una di loro (#2120).
  const aggiornato = () => (R.eRitirata(inUso, stato.ritirate)
    ? { eseguito: true, esito: 'ritirata', frase: `${R.fraseRitirata({ versione: inUso, piattaforma: dip.piattaforma(), appImageScrivibile: appImageScrivibile(), automatici: stato.automatici }).replace('\n', ' ')} Per adesso non c'è.` }
    : { eseguito: true, esito: 'aggiornato', frase: stato.canale === 'stabile'
      ? `Filo è aggiornato per il canale stabile: hai la ${inUso}, e la prossima versione stabile esce di lunedì.`
      : `Filo è aggiornato: la ${inUso} è l'ultima versione.` });
  const senzaRete = { eseguito: false, esito: 'errore', frase: `Non sono riuscito a controllare se c'è una versione nuova (ora hai la ${inUso}): forse manca la rete. Riprova fra poco.` };
  const rifiutata = { eseguito: false, esito: 'rifiutata', frase: `${FRASE_RIFIUTATA} Resti sulla ${inUso}.` };
  const nonPronta = { eseguito: false, esito: 'errore', frase: `${FRASE_NON_PRONTA} Per ora resti sulla ${inUso}.` };
  if (!stato.attivo) {
    return { eseguito: false, esito: 'spento', frase: `Questa copia di Filo (${inUso}) non si aggiorna da qui: è una versione di sviluppo o di prova. L'ultima versione si scarica da filo.red.` };
  }
  const p = await prontoDaInstallare();
  if (p) {
    if (!puoInstallare()) return { eseguito: true, esito: 'a-mano', versione: p.versione, frase: fraseSoloAMano(dip.piattaforma(), p.versione) };
    if (!riavvio) {
      return { eseguito: true, esito: 'pronto', versione: p.versione, frase: `Filo ${p.versione} è appena arrivato: chiedimelo di nuovo e riavvio per installarlo.` };
    }
    const r = await riavviaEAggiorna();
    return r.ok
      ? { eseguito: true, esito: 'riavvio', versione: p.versione, frase: `Riavvio Filo per installare la ${p.versione}.` }
      : { eseguito: false, esito: 'errore', frase: r.frase };
  }
  // Da spento «aggiornati» vale «Installa» (#786): la versione nuova si scarica e poi si installa.
  if (!siInstalla()) {
    const r = await installaAggiornamento();
    if (r.stato === 'errore') return r.errore === FRASE_NON_PRONTA ? nonPronta : senzaRete;
    if (r.stato === 'rifiutata') return rifiutata;
    if (r.stato === 'aggiornato') return aggiornato();
    return { ...esitoScarica(r.versione), aggiornamento: r.stato };
  }
  if (stato.fase === 'scarica' && stato.versione) return esitoScarica(stato.versione, { gia: true });
  const c = await controllaAdesso();
  if (c.esito === 'nuova' && c.versione) return esitoScarica(c.versione);
  if (c.esito === 'nessuna') return aggiornato();
  if (c.esito === 'rifiutata') return rifiutata;
  if (c.esito === 'non-pronta') return nonPronta;
  if (c.esito === 'inattivo') {
    return { eseguito: false, esito: 'a-mano', frase: `Qui Filo non riesce ad aggiornarsi da solo: l'ultima versione si scarica da ${PAGINA_DOWNLOAD.replace('https://', '')}.` };
  }
  return senzaRete;
}

// Quello che la chat deve sapere prima di chiedere conferma: se «aggiornati» riavvierà Filo.
async function statoAggiornamento() {
  const p = stato.attivo ? await prontoDaInstallare() : null;
  return {
    attivo: stato.attivo,
    fase: stato.fase,
    versione: p ? p.versione : stato.versione,
    percentuale: stato.percentuale,
    versioneInUso: versioneInUso(),
    piattaforma: dip.piattaforma(),
    modo: stato.modo,
    canale: stato.canale,
    automatici: stato.automatici,
    riavvio: !!p && puoInstallare(),
  };
}

// «Che versione hai?», «quando ti sei aggiornato?», «perché non ti sei aggiornato?» (#4296).
async function raccontaStato() {
  const p = stato.attivo ? await prontoDaInstallare() : null;
  return R.fraseStato({
    versioneInUso: versioneInUso(),
    ultimo: await require('./chiusuraPerAggiornare').ultimoAggiornamento(),
    pronta: p && p.versione,
    attesa: motivoDellAttesa()?.frase,
    scarica: stato.fase === 'scarica' ? stato.versione : null,
  });
}

// Sotto «Arriva con l'aggiornamento» (#3487): il pulsante serve finché quella versione non gira, anche in una chat riaperta.
function pulsantePerLaChat(versione) {
  const cmp = R.confrontaVersioni(versione, versioneInUso());
  if (cmp == null || cmp <= 0) return { ok: true, serve: false };
  return puoInstallare() ? { ok: true, serve: true, etichetta: ETICHETTA_PULSANTE } : { ok: true, serve: true, etichetta: 'Scarica la versione nuova', pagina: doveScaricare(versione).url };
}

// Il pulsante della home non ha un avviso suo che dica il fallimento: lo dice la barra.
async function riavviaDallaHome() {
  const r = await riavviaEAggiorna();
  if (r && r.ok === false && r.frase) mandaAvviso(r.frase, { tentativi: 0, errore: 'aggiornamento_non_avviato' });
  return r;
}

// ── Gli avvisi fra le notifiche ──

// Le scritture degli avvisi passano in fila: leggere e poi aggiungere, in due, scriverebbe due carte uguali.
let fila = Promise.resolve();
function inFila(fn) {
  const passo = () => Promise.resolve().then(fn).catch((e) => console.error('[updater] avviso non scritto:', e?.message || e));
  fila = fila.then(passo, passo);
  return fila;
}

function testoDisponibile(v) {
  const quando = R.piano(dip.piattaforma(), stato.modo).allAvvio ? 'la prossima volta che apri Filo' : 'quando chiudi Filo';
  return `C'è la versione ${v} di Filo.\nCon «Installa» la scarico, e si installa ${quando}.`;
}

// Una carta per versione, come l'avviso di Mac e Linux: chi l'ha chiusa non se la ritrova. Una versione più
// nuova prende il posto di quella prima, perché «Installa» scarica comunque l'ultima. Una versione già pronta,
// con la sua carta «Riavvia e aggiorna», non ne vuole una seconda.
function avvisaVersioneNuova(versione) {
  if (!versione) return Promise.resolve();
  togliCarte((n) => n.action.versione !== versione);
  return inFila(async () => {
    const FiloMem = globalThis.SN_FILO_MEMORY;
    if (!FiloMem?.addNotification) return;
    const sue = (await FiloMem.listNotifications({ includeDismissed: true })).filter((n) => n.action?.versione === versione);
    const proposta = sue.some((n) => n.action.tipo === TIPO_DISPONIBILE);
    // Una «pronta» chiusa dall'utente vale come no solo se aveva preso il posto di «Installa»: scaricata da sola, non
    // gli era mai stata proposta.
    const copre = (n) => (n.action.tipo === PRONTO.tipo ? !n.dismissed || proposta
      : n.action.tipo === TIPO_DISPONIBILE || n.action.tipo === AGGIORNAMENTO_BLOCCATO[dip.piattaforma()]?.tipo);
    if (sue.some((n) => !toltaDaFilo(n) && copre(n))) return;
    await FiloMem.addNotification({
      kind: 'info',
      action: { tipo: TIPO_DISPONIBILE, versione },
      text: testoDisponibile(versione),
    });
    stato.annuncia();
  });
}

// `acted`: la carta l'ha tolta Filo perché non era più vera, e se torna vera ricompare; quella chiusa dall'utente no.
const toltaDaFilo = (n) => !!(n.dismissed && n.acted);

// Chiude le carte dei `tipi` che `via` indica (di serie quella della versione nuova che aspetta «Installa»).
function togliCarte(via, { tipi = [TIPO_DISPONIBILE] } = {}) {
  return inFila(async () => {
    const FiloMem = globalThis.SN_FILO_MEMORY;
    if (!FiloMem?.dismissNotification) return;
    let tolte = 0;
    for (const n of await FiloMem.listNotifications()) {
      if (!tipi.includes(n.action?.tipo) || !via(n)) continue;
      await FiloMem.dismissNotification(n.id, { acted: true });
      tolte += 1;
    }
    if (tolte) stato.annuncia();
  });
}

// Una scheda per versione, e chi l'ha già scartata non se la ritrova. Il riconoscimento passa da `action`, che la
// scheda non mostra.
async function scriviAvviso(caso, versione) {
  try {
    const FiloMem = globalThis.SN_FILO_MEMORY;
    if (!FiloMem?.addNotification) return false;
    const gia = await FiloMem.listNotifications({ includeDismissed: true });
    if (gia.some((n) => n.action?.tipo === caso.tipo && n.action?.versione === versione && !toltaDaFilo(n))) return false;
    const dove = doveScaricare(versione);
    // `scarica`: la pagina della versione, quando non è il sito; il pulsante della carta porta lì.
    const action = { tipo: caso.tipo, versione, ...(caso.scarica && dove.url !== PAGINA_DOWNLOAD ? { scarica: dove.url } : {}) };
    await FiloMem.addNotification({ kind: caso.kind || 'alert', action, text: caso.testo(versione, dove.nome) });
    annunciaHome();
    return true;
  } catch (e) {
    console.error('[updater] avviso aggiornamento non scritto:', e?.message || e);
    return false;
  }
}

// Solo dove l'installazione automatica può fermarsi (Mac e Linux), e solo se una versione nuova esiste davvero.
async function avvisaSeAggiornamentoBloccato(versione) {
  const caso = AGGIORNAMENTO_BLOCCATO[dip.piattaforma()];
  if (!caso || !versione) return;
  contaAggiornamento(dip.piattaforma() === 'darwin' ? 'bloccato_mac' : 'bloccato_linux', String(versione));
  await scriviAvviso(caso, versione);
}

// Una versione più nuova prende il posto della carta di quella prima, e la carta pronta quello della carta «Installa».
function avvisaPronto(testo, versione) {
  if (!versione) return Promise.resolve();
  return inFila(async () => {
    try {
      const FiloMem = globalThis.SN_FILO_MEMORY;
      for (const n of (await FiloMem?.listNotifications?.()) || []) {
        const tipo = n.action?.tipo;
        if (tipo === PRONTO.tipo && n.action?.versione !== versione) await FiloMem.dismissNotification(n.id, { acted: true });
        else if (tipo === TIPO_DISPONIBILE && R.confrontaVersioni(n.action?.versione, versione) <= 0) {
          await FiloMem.dismissNotification(n.id, { acted: true });
        }
      }
    } catch (_) {}
    await scriviAvviso({ ...PRONTO, testo: () => testo }, versione);
    await scriviCartaPronto();
  });
}

// La carta resta per giorni: la sua frase segue le scelte in Preferenze e i tentativi falliti, o prometterebbe
// un'installazione che non avverrà.
function riscriviCartaPronto(opzioni) {
  return inFila(() => scriviCartaPronto(opzioni));
}
async function scriviCartaPronto({ modo = stato.modo, daSolo = siInstalla() } = {}) {
  try {
    const FiloMem = globalThis.SN_FILO_MEMORY;
    if (!FiloMem?.setNotificationText) return;
    let cambiate = 0;
    for (const n of (await FiloMem.listNotifications()) || []) {
      if (n.action?.tipo !== PRONTO.tipo) continue;
      const testo = R.fraseScaricato({
        versione: n.action.versione,
        piattaforma: dip.piattaforma(),
        modo,
        pronto: leggiRicordo(),
        appImageScrivibile: appImageScrivibile(),
        daSolo,
        motivo: stato.pronto && stato.pronto.versione === n.action.versione ? motivoDellAttesa()?.frase : '',
      });
      if (testo && await FiloMem.setNotificationText(n.id, testo)) cambiate++;
    }
    if (cambiate) annunciaHome();
  } catch (_) {}
}

async function avvisaInstallazioneFallita(versione) {
  if (!versione) return;
  await scriviAvviso(INSTALLAZIONE_FALLITA, versione);
}

// Un avviso che manda a scaricare (o a installare) una versione che l'utente ha già è falso: se ne va da solo.
function togliAvvisiSuperati(inUso) {
  if (!inUso) return Promise.resolve();
  return togliCarte((n) => {
    const cmp = R.confrontaVersioni(n.action?.versione, inUso);
    return n.action?.tipo === TIPO_RITIRATA ? cmp !== 0 : cmp != null && cmp <= 0;
  }, { tipi: [...TIPI_AVVISO, TIPO_RITIRATA] });
}

// Le carte di una versione che il canale scelto non installa (trovata o scaricata sul veloce) se ne vanno da sole.
function togliAvvisiFuoriCanale(canale = stato.canale) {
  return togliCarte((n) => !!n.action?.versione && !R.versioneDelCanale(n.action.versione, canale), { tipi: TIPI_AVVISO });
}

// Solo nelle prove: un autoUpdater finto guidato dallo spec, e lancio/uscita registrati invece di eseguiti.
// Le prove non vanno su Firestore: di serie nessuna àncora in tutta la raccolta, il controllo spento.
const ANCORA_SPENTA = async () => ({ letta: true, impronte: null, altre: false });
function ancoraPerProva(leggi, { ritirate = [], pubblicate = [] } = {}) {
  dip.leggiAncora = typeof leggi === 'function' ? leggi : ANCORA_SPENTA;
  dip.leggiRitirate = typeof ritirate === 'function' ? ritirate : async () => ritirate;
  dip.leggiPubblicate = typeof pubblicate === 'function' ? pubblicate : async () => pubblicate;
}

function perProva({ piattaforma = 'win32', versione = '0.2.233', appImage = null, cartella = null, avvisoVero = true, ancora = null, ritirate, pubblicate, novita = null } = {}) {
  const { EventEmitter } = require('node:events');
  const registro = { lanciati: [], chiusure: 0, uscite: 0, riaperture: [], installazioni: 0, controlli: 0, scaricamenti: 0, risposta: null, avvisi: [] };
  const finto = new EventEmitter();
  finto.install = () => { registro.installazioni++; return registro.lanciaFallisce !== true; };
  // Resta a scaricare finché lo spec non emette «update-downloaded».
  // Un «Annulla» lo ferma col gettone, come electron-updater: la promessa si rompe e arriva l'errore.
  finto.downloadUpdate = (gettone) => {
    registro.scaricamenti++;
    registro.conGettone = !!gettone;
    return new Promise((_, rifiuta) => {
      if (gettone && typeof gettone.onCancel === 'function') {
        gettone.onCancel(() => {
          registro.annullati = (registro.annullati || 0) + 1;
          const e = Object.assign(new Error('cancelled'), { name: 'CancellationError' });
          finto.emit('error', e);
          rifiuta(e);
        });
      }
    });
  };
  finto.checkForUpdates = async () => {
    registro.controlli++;
    const r = registro.risposta;
    if (r) setTimeout(() => finto.emit(r.evento, r.dati), 10);
    return registro.inattivo ? null : {};
  };
  dip.piattaforma = () => piattaforma;
  dip.versioneInUso = () => versione;
  if (cartella) dip.cartella = () => cartella;
  dip.appImage = () => appImage;
  dip.avvia = async (cmd, argv) => { registro.lanciati.push({ cmd, argv }); return registro.lanciaFallisce !== true; };
  dip.esci = () => { registro.uscite++; };
  dip.chiudi = () => { registro.chiusure++; };
  dip.riapri = (p, args = []) => { registro.riaperture.push(p); registro.argomentiRiapertura = args; };
  // A computer fermo (#4296): orologio, inattività e impedimenti li muove la prova, e il guardiano si registra e basta.
  Object.assign(registro, { ora: Date.now(), fermoDa: 0, impedimento: null, guardiani: 0, segni: 0, lasciati: 0 });
  dip.ora = () => registro.ora;
  dip.fermoDaMs = () => registro.fermoDa;
  dip.impedimento = async () => registro.impedimento;
  dip.chiudiBene = async (v) => { registro.segni++; registro.alSalvataggio?.(v); return registro.salvaFallisce !== true; };
  dip.lasciaStare = () => { registro.lasciati++; };
  dip.guardiano = async () => { registro.guardiani++; registro.alGuardiano?.(); return registro.lanciaFallisce !== true; };
  dip.tra = (fn) => { registro.scadenza = fn; };
  registro.giro = () => aspetta.giro();
  dip.avviso = (t, o) => { registro.avvisi.push(t); if (avvisoVero) mandaAvviso(t, o); };
  dip.argv = () => registro.argv || [];
  ancoraPerProva(ancora, { ritirate, pubblicate });
  // `novita`: l'indirizzo dell'allegato sul mini server della prova; senza, niente rete.
  const Novita = require('./services/novitaInArrivo');
  Novita.dimentica();
  dip.leggiNovita = (v) => { if (novita) Novita.scarica(v, { url: novita }); };
  riavvioInCorso = false;
  collega(finto, { chiesta: null, annuncia: annunciaHome, canale: stato.canale });
  return { finto, registro };
}

module.exports = {
  initAutoUpdater,
  avviaAggiornatore,
  alRisveglio,
  installaAllAvvioSeServe,
  seguiImpostazioni,
  installaAggiornamento,
  annullaInstallazione,
  conStatoAggiornamento,
  avvisaVersioneNuova,
  togliAvvisiSuperati,
  togliAvvisiFuoriCanale,
  richiestaValida,
  riavviaEAggiorna,
  riavviaDallaHome,
  aggiornaDaChat,
  statoAggiornamento,
  raccontaStato,
  pulsantePerLaChat,
  versioneInUso,
  avvisaSeAggiornamentoBloccato,
  avvisaInstallazioneFallita,
  installatoreValido,
  aggiornaRitirate,
  primaDellaChiusura,
  TIPO_RITIRATA,
  perProva,
  ancoraPerProva,
  PAGINA_DOWNLOAD,
  TIPI_AVVISO,
  TIPO_DISPONIBILE,
};
