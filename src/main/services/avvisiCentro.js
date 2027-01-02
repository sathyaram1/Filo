// Gli avvisi al centro dello schermo (#4306), dal vivo: raccoglie batteria, rete e dispositivi, chiede alle regole
// (src/shared/avvisiCentro.js) se sono notizie, le mette in coda e le mostra (src/main/avvisoCentro.js) sullo schermo in
// uso. A riposo non lancia processi: aspetta un segnale del sistema, poi legge.
'use strict';

const os = require('node:os');
const Finestra = require('../avvisoCentro');
const Windows = require('./avvisoBatteriaWindows');
const { computer: computerVero } = require('./avvisiCentroSistema');

const electron = () => require('electron');
const R = () => globalThis.SN_AVVISI_CENTRO;
const Sistema = () => globalThis.SN_SISTEMA_MAIN;

const PASSO_MS = 2000;
// Dopo un cambio della rete il sistema impiega un po' a sapere il nome: si rilegge a questi ritardi.
const RILEGGI_RETE_MS = [1000, 3000, 8000];
// Prima di dire «caduta» si guarda se il Wi-Fi l'ha spento l'utente; una lettura che non arriva non trattiene oltre.
const ATTESA_CADUTA_MS = 12_000;
// Chromium e il sistema in disaccordo (un adattatore virtuale resta acceso a rete giù): si rilegge con calma.
const DISACCORDO_MS = 30_000;
// Appena svegliato il PC ricollega rete e dispositivi da sé: non sono notizie.
const RISVEGLIO_RETE_MS = 15_000;
const RISVEGLIO_DISPOSITIVI_MS = 60_000;
// I segnali dei dispositivi arrivano a raffica, e a volte prima che il collegamento sia fatto: si rilegge una volta.
const RILEGGI_DISPOSITIVI_MS = [1500, 7000];
const DISPOSITIVI_OGNI_MS = 10_000;
const DISPOSITIVI_GUASTI_MS = 10 * 60_000;
// Oltre questo silenzio non si sa quando è successo: la lettura aggiorna e non annuncia.
const LETTURA_VECCHIA_MS = 150_000;
const CARICHE_OGNI_MS = 15 * 60_000;
const ATTESA_CARICA_MS = 4000;
const ATTESA_FINESTRA_MS = 4000;
const INTERO_OGNI_MS = 20_000;
const ULTIMI_MAX = 30;
// Il cursore ha già mostrato il valore che poi si salva: l'esempio non si ripete.
const ESEMPIO_RIPETUTO_MS = 2500;
const DOWNLOAD_LUNGO_MS = 30_000;
const DETTO_KEY = 'avvisiCentroDetto';
const TIPO_CARTA = 'avviso-batteria';
const PAGINA_PREFERENZE = 'filo://preferences/preferences.html#sec-avvisi-centro';

let pc = null;
let vivo = false;
let cfg = null;
let impostate = {};
let zittiti = {};
let st = null;
let timer = null;
const attese = new Set();

const nuovoStato = () => ({
  batteria: R().nuovaBatteria(), rete: R().nuovaRete(), dispositivi: R().nuoviDispositivi(),
  daPagina: false, cePila: false, bloccato: false, svegliato: 0,
  letturaRete: null, lettaRete: 0, firmaRete: null, cambiataRete: 0, chiestaRete: 0,
  lettiDispositivi: 0, segnale: 0, collegamenti: null, guastiDispositivi: 0, lettaCarica: 0, taciuti: new Map(),
  coda: [], inVista: null, corrente: null, gira: false, aspettaIntero: false, ultimi: [], esempio: { firma: '', ora: 0 },
});

function fra(ms, fn) {
  const t = setTimeout(() => { attese.delete(t); if (vivo) Promise.resolve().then(fn).catch(avverti); }, ms);
  t.unref?.();
  attese.add(t);
}
const avverti = (e) => console.warn('[Filo] avvisi al centro:', e && e.message ? e.message : e);
const entro = (p, ms, ripiego) => new Promise((ok) => {
  const t = setTimeout(() => ok(ripiego), ms);
  Promise.resolve(p).then(ok, () => ok(ripiego)).finally(() => clearTimeout(t));
});

// ── Mostrare ──

function annuncia(v) {
  if (!vivo || !v) return;
  // A schermo bloccato aspetta solo la batteria, che allo sblocco si ricontrolla.
  if (st.bloccato && v.chiave !== 'batteria') return;
  if (v.chiave === 'download') {
    const prima = st.coda.find((x) => x.chiave === 'download') || (st.inVista && st.inVista.chiave === 'download' && !st.inVista.esempio ? st.inVista : null);
    if (prima) { const quanti = (prima.quanti || 1) + 1; v = { ...v, quanti, testo: `${quanti} file scaricati` }; }
  }
  const stessa = st.inVista && !st.bloccato && (st.inVista.chiave === v.chiave || (st.inVista.esempio && v.esempio));
  if (stessa) { mostra(v, st.dove).catch(avverti); return; }
  st.coda = v.esempio ? [...st.coda.filter((x) => !x.esempio), v] : R().accoda(st.coda, v);
  giraCoda().catch(avverti);
}

async function giraCoda() {
  if (st.gira || !vivo) return;
  const mio = st;
  mio.gira = true;
  try {
    while (vivo && st === mio && mio.coda.length && !mio.bloccato) {
      const dove = await schermoInUso(mio.coda.some((v) => !v.esempio && !R().passaSempre(v)));
      const v = mio.coda.find((x) => x.esempio) || R().prossima(mio.coda, { intero: dove.intero });
      if (!v) { aspettaFineIntero(); break; }
      mio.coda = mio.coda.filter((x) => x !== v);
      const adesso = R().ricontrolla(v, { batteria: mio.batteria });
      if (!adesso) continue;
      mostra(adesso, dove).catch(avverti);
      // La stessa notizia può sostituire quella in vista mentre si aspetta.
      for (let c = null; c !== mio.corrente;) { c = mio.corrente; await c; }
      mio.inVista = null;
    }
  } finally { mio.gira = false; }
}

async function mostra(v, dove) {
  const mio = st;
  const ferma = riduciMovimento();
  const d = R().perLaFinestra(v, v.cfg || cfg, { riduciMovimento: ferma });
  // Solo Windows e Mac sanno tenere una finestra fuori dalle catture: mentre Filo registra, altrove resta il suono.
  if (process.platform === 'linux' && registra()) d.pieno = 0;
  mio.inVista = v;
  mio.dove = dove;
  if (!v.esempio) {
    // #4309 — il perché è storico della rete: al modello arriva solo se l'utente lo chiede, e qui c'è dove leggerlo.
    const daSola = v.tipo === 'cambiata' && reteDaSola();
    const perche = daSola && daSola.haAppenaCambiato() ? ' (l\'ha cambiata Filo da solo: il perché si legge con computer(stato), cosa: rete)' : '';
    mio.ultimi.push({ ora: Date.now(), testo: R().descrivi(v) + perche, nomiDi: R().nomiDi(v) });
    if (mio.ultimi.length > ULTIMI_MAX) mio.ultimi.shift();
  }
  const p = Finestra.mostra(d, dove.bounds, { altezza: (v.cfg || cfg).altezza, fermo: ferma });
  mio.corrente = p;
  await p;
}

function registra() { try { return require('../registrazione').inCorso(); } catch (_) { return false; } }
function riduciMovimento() {
  try { if (require('../movimento').fattore() === 0) return true; } catch (_) {}
  try { return electron().systemPreferences.getAnimationSettings().prefersReducedMotion === true; } catch (_) { return false; }
}

// Lo schermo del programma in cui si lavora: Filo se ha il fuoco, se no la finestra davanti, se no quello del puntatore.
// Con uno schermo solo, e notizie che passano sempre, non serve chiederlo al sistema.
async function schermoInUso(serveIntero) {
  const { BrowserWindow, screen } = electron();
  const fuoco = BrowserWindow.getFocusedWindow();
  if (fuoco && !fuoco.isDestroyed() && fuoco.isVisible() && !fuoco.isMinimized()) {
    return { bounds: screen.getDisplayMatching(fuoco.getBounds()).bounds, intero: fuoco.isFullScreen() };
  }
  const schermi = screen.getAllDisplays();
  if (!serveIntero && schermi.length === 1) return { bounds: schermi[0].bounds, intero: false };
  const f = await entro(Promise.resolve().then(() => pc.finestra()), ATTESA_FINESTRA_MS, null);
  if (!f) return { bounds: screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).bounds, intero: false };
  const b = screen.getDisplayMatching(inPunti(screen, f)).bounds;
  const copre = f.x === b.x && f.y === b.y && f.width === b.width && f.height === b.height;
  return { bounds: b, intero: f.intero || (process.platform === 'darwin' && copre) };
}
// Windows e X11 danno i pixel dello schermo, Electron ragiona in punti.
function inPunti(screen, f) {
  const r = { x: f.x, y: f.y, width: f.width, height: f.height };
  try { if (process.platform === 'win32') return screen.screenToDipRect(null, r); } catch (_) {}
  const s = process.platform === 'linux' ? screen.getPrimaryDisplay().scaleFactor || 1 : 1;
  return { x: Math.round(r.x / s), y: Math.round(r.y / s), width: Math.round(r.width / s), height: Math.round(r.height / s) };
}
function aspettaFineIntero() {
  if (st.aspettaIntero) return;
  const mio = st;
  mio.aspettaIntero = true;
  const poi = () => { mio.aspettaIntero = false; if (st === mio) return giraCoda(); return null; };
  if (pc.interoFinito) pc.interoFinito().then(poi, () => fra(INTERO_OGNI_MS, poi)).catch(avverti);
  else fra(INTERO_OGNI_MS, poi);
}

// ── La batteria ──

// La pagina degli avvisi la dice a ogni cambio, senza processi. Finché dice «piena e in carica» può voler dire che non lo
// sa: allora vale la lettura della home.
function batteria(l, daPagina = true) {
  if (!vivo || !l || !Number.isFinite(Number(l.livello))) return;
  const livello = Number(l.livello);
  const collegata = l.collegata === true;
  if (daPagina) {
    if (!st.daPagina && livello === 100 && collegata) return;
    st.daPagina = true;
  } else if (st.daPagina) return;
  const nuova = !st.cePila || st.batteria.collegata !== collegata;
  st.cePila = true;
  const v = R().passoBatteria(st.batteria, { livello, collegata }, cfg);
  if (nuova) allineaWindows().catch(avverti);
  annuncia(v);
}

// Di nuovo qui (risveglio, sblocco): una carica bassa si dice una volta.
function ritorno() {
  if (!st.cePila || st.batteria.livello === null) return;
  annuncia(R().passoBatteria(st.batteria, { livello: st.batteria.livello, collegata: st.batteria.collegata }, cfg, { ritorno: true }));
}

// ── La rete ──

const firmaRete = () => Object.entries(os.networkInterfaces())
  .flatMap(([n, l]) => (l || []).filter((a) => !a.internal && (a.family === 'IPv4' || a.family === 4)).map((a) => `${n}=${a.address}`)).sort().join(' ');
const reteDaSola = () => (globalThis.SN_RETE_MIGLIORE_MAIN ? globalThis.SN_RETE_MIGLIORE_MAIN.regia() : null);
const onlineVero = () => { try { return electron().net.isOnline(); } catch (_) { return null; } };

function guardaRete() {
  const ora = Date.now();
  const firma = `${pc.online()} ${pc.firmaRete()}`;
  if (firma !== st.firmaRete) {
    const prima = st.firmaRete;
    st.firmaRete = firma;
    if (prima !== null) {
      st.cambiataRete = ora;
      for (const ms of RILEGGI_RETE_MS) fra(ms, () => leggiRete(firma));
    }
  }
  passoRete(ora);
}
function leggiRete(firma) {
  if (firma && firma !== st.firmaRete) return null;
  st.chiestaRete = Date.now();
  return pc.leggi();
}
function passoRete(ora = Date.now()) {
  const letto = st.lettaRete > st.cambiataRete ? st.letturaRete : null;
  const sistemaGiu = !!letto && letto.online === false;
  const online = pc.online() === true && !sistemaGiu;
  // #4309 — il distacco di un cambio fatto da Filo non è una caduta, e tornato indietro non c'è una rete nuova da dire.
  const daSola = reteDaSola();
  if (daSola && daSola.inCambio()) return;
  const zitto = ora - st.svegliato < RISVEGLIO_RETE_MS || !!(daSola && daSola.taciSimbolo());
  if (online) {
    // Con la lettura non ancora arrivata si aspetta: un nome mancante farebbe dimenticare la rete di prima.
    if (!letto && !st.rete.mostrata) return;
    annuncia(R().passoRete(st.rete, { online: true, ...(letto || {}) }, ora, cfg, { zitto }));
    return;
  }
  if (pc.online() === true && sistemaGiu && ora - st.chiestaRete > DISACCORDO_MS) leggiRete();
  const giu = st.rete.giuDa;
  if (giu !== null && !letto && ora - giu >= R().CADUTA_MS && ora - giu < ATTESA_CADUTA_MS) return;
  annuncia(R().passoRete(st.rete, { online: false, wifiSpento: !!letto && letto.wifiSpento }, ora, cfg, { zitto }));
}

// Da statoSistema.js, a ogni lettura del computer.
async function letto(s, { fresco = true } = {}) {
  if (!vivo || !s || !fresco) return;
  const ora = Date.now();
  if (s.batteria) batteria({ livello: s.batteria.livello, collegata: s.batteria.collegata }, false);
  if (!s.rete) return;
  const mio = st;
  const nome = s.rete.tipo === 'wifi' ? s.rete.nome : null;
  const mostrato = nome ? await pc.nomeRete(nome) : null;
  if (st !== mio || !vivo) return;
  st.letturaRete = { online: s.rete.online, tipo: s.rete.tipo, nome, mostrato, wifiSpento: !!(s.wifi && s.wifi.acceso === false) };
  st.lettaRete = ora;
  passoRete();
}

// ── I dispositivi ──

// Il sistema dice che qualcosa è cambiato, non cosa.
function segnale() {
  if (!vivo || !cfg.dispositivi || !pc.dispositivi) return;
  const prima = st.segnale;
  st.segnale = Date.now();
  if (st.segnale - prima < RILEGGI_DISPOSITIVI_MS[0]) return;
  for (const ms of RILEGGI_DISPOSITIVI_MS) fra(ms, chiediDispositivi);
}
async function chiediDispositivi() {
  const ora = Date.now();
  if (ora < st.guastiDispositivi) return;
  if (ora - (st.chiestiDispositivi || 0) < DISPOSITIVI_OGNI_MS) {
    if (!st.ancoraDispositivi) { st.ancoraDispositivi = true; fra(DISPOSITIVI_OGNI_MS, () => { st.ancoraDispositivi = false; return chiediDispositivi(); }); }
    return;
  }
  st.chiestiDispositivi = ora;
  const r = await pc.elenco();
  if (!r || !r.ok) st.guastiDispositivi = Date.now() + DISPOSITIVI_GUASTI_MS;
}

let filaDispositivi = Promise.resolve();
// Da dispositiviVicini.js, ogni volta che qualcuno ha letto chi è collegato.
function collegati() {
  if (vivo) filaDispositivi = filaDispositivi.then(passoDispositivi).catch(avverti);
  return filaDispositivi;
}
async function passoDispositivi() {
  if (!vivo) return;
  const mio = st;
  const ora = Date.now();
  const elenco = (await pc.collegati()).map((d) => ({ id: d.indirizzo, nome: d.mostrato || d.nome || '', icona: d.icona }));
  if (st !== mio) return;
  const vecchia = ora - st.lettiDispositivi > LETTURA_VECCHIA_MS && ora - st.segnale > LETTURA_VECCHIA_MS;
  const zitto = vecchia || ora - st.svegliato < RISVEGLIO_DISPOSITIVI_MS;
  st.lettiDispositivi = ora;
  const notizie = R().passoDispositivi(st.dispositivi, elenco, cfg, { zitto, radioSpenta: pc.radioSpenta(), zittiti });
  const arrivi = new Map();
  for (const v of notizie) {
    if (v.id && st.taciuti.has(v.id)) { st.taciuti.set(v.id, v); continue; }
    if (v.tipo === 'collegato') arrivi.set(v.id, v);
    else annuncia(v);
  }
  if (!cfg.dispositivi || !elenco.length) return;
  if (arrivi.size || ora - st.lettaCarica >= CARICHE_OGNI_MS) await leggiCariche(elenco, arrivi);
}
// Un arrivo aspetta un poco la sua carica, per dirle insieme; una carica che tarda esce da sola, se è bassa.
async function leggiCariche(elenco, arrivi) {
  const mio = st;
  st.lettaCarica = Date.now();
  const lettura = Promise.resolve().then(() => pc.cariche(elenco.map((d) => d.id))).catch(() => new Map());
  const pronte = arrivi.size ? await entro(lettura, ATTESA_CARICA_MS, null) : null;
  if (st !== mio) return;
  for (const [id, v] of arrivi) {
    const d = elenco.find((x) => x.id === id);
    annuncia(pronte && pronte.has(id) ? R().passoCarica(st.dispositivi, d, pronte.get(id), cfg, { zittiti, collegato: v }) : v);
  }
  const resto = (cariche) => {
    if (st !== mio) return;
    for (const d of elenco) {
      if ((pronte && arrivi.has(d.id)) || !cariche.has(d.id) || !st.dispositivi.visti.has(d.id)) continue;
      annuncia(R().passoCarica(st.dispositivi, d, cariche.get(d.id), cfg, { zittiti }));
    }
  };
  if (pronte) resto(pronte); else lettura.then(resto).catch(avverti);
}

// «Audio su…» lo dice già bluetoothAccesi.js: per lo stesso evento ne esce uno solo. `mostra`: alla fine non l'ha detto.
function taci(ids) { if (vivo) for (const id of ids) st.taciuti.set(id, null); }
function libera(ids, { mostra: esce = false } = {}) {
  if (!vivo) return;
  const mio = st;
  const via = () => { if (st === mio) for (const id of ids) mio.taciuti.delete(id); };
  // La lettura che vede il collegamento può arrivare dopo il toast.
  if (!esce) { fra(RISVEGLIO_DISPOSITIVI_MS, via); return; }
  const tenute = ids.map((id) => st.taciuti.get(id)).filter(Boolean);
  via();
  tenute.forEach(annuncia);
}

// ── Il download finito ──

/** Un file è arrivato. Vero se lo dicono gli avvisi al centro (o il silenzio che li sostituisce): la notifica di sistema
 *  allora non esce. */
function downloadFinito(rec) {
  if (!vivo || !cfg.download || !/^https?:/i.test(String(rec.url || '')) || pc.davanti()) return false;
  const durata = Date.now() - Date.parse(rec.startedAt || '');
  if (durata > DOWNLOAD_LUNGO_MS) annuncia({ chiave: 'download', tipo: 'download', testo: rec.filename, op: R().OP_NOTIZIA });
  return true;
}

// ── L'avviso di Windows al 10% ──

const tace = () => R().copreWindows(cfg) && !cfg.avvisoWindows;
async function allineaWindows() {
  if (!pc.windows || !st.cePila) return;
  const r = await pc.windows.allinea(tace());
  if (!vivo) return;
  if (r.riacceso) {
    const { applySettingsUpdate } = require('./impostazioniEffettive');
    await require('./registroCambi').con({ via: 'filo' }, () => applySettingsUpdate({ avvisiCentro: { avvisoWindows: true } }));
  } else if (r.spento) await diLoInHome();
}

const Memoria = () => globalThis.SN_FILO_MEMORY;
const aggiornaHome = () => { try { require('./broadcast').broadcastLiveUpdate?.(); } catch (_) {} };
const testoCarta = () => (tace() ? 'Da ora ti avviso io della batteria' : cfg.batteria ? 'Ti avvisa anche Windows' : 'Ti avvisa Windows');
// Una volta sola: Filo ha cambiato un'impostazione del computer, e lo dice dove si può tornare indietro.
async function diLoInHome() {
  const S = globalThis.SN_STORAGE;
  if (await S.getRaw(DETTO_KEY, false)) return;
  await S.setRaw(DETTO_KEY, true);
  await Memoria().addNotification({ kind: 'info', text: testoCarta(), action: { tipo: TIPO_CARTA, titolo: 'Batteria', filo: tace(), preferenze: PAGINA_PREFERENZE } });
  aggiornaHome();
}
// La riga dice chi avvisa adesso, da qualunque parte lo si sia cambiato.
async function aggiornaCarta() {
  if (!pc.windows) return;
  let cambiata = false;
  for (const n of await Memoria().listNotifications()) {
    if (n.action && n.action.tipo === TIPO_CARTA) cambiata = (await Memoria().setNotificationText(n.id, testoCarta(), { ...n.action, filo: tace() })) || cambiata;
  }
  if (cambiata) aggiornaHome();
}
/** Dal tasto della riga: «Rimetti quello di Windows» e il suo «Annulla». */
async function scambiaWindows(windows) {
  const { applySettingsUpdate } = require('./impostazioniEffettive');
  await applySettingsUpdate({ avvisiCentro: { batteria: !windows, avvisoWindows: !!windows } });
  return { ok: true };
}

// ── Le impostazioni ──

// Quale simbolo fa vedere un cambio: quello della voce toccata; gli altri valori si vedono sulla batteria.
function voceDi(partial) {
  const chiavi = Object.keys(partial).filter((k) => k !== 'avvisoWindows' && partial[k] !== false);
  if (!chiavi.length) return null;
  const sua = ['rete', 'download', 'dispositivi', 'batteria'].filter((k) => chiavi.includes(k));
  if (sua.length > 1) return null;
  const voce = sua[0] || (chiavi.every((k) => k === 'restaTestoMs') ? 'rete' : 'batteria');
  return { voce: voce === 'batteria' && !st.cePila ? 'rete' : voce, suona: chiavi.some((k) => k === 'suono' || k === 'suonoVolume') };
}
function leggiImpostazioni(s) {
  impostate = s || {};
  cfg = R().normalizza(s && s.avvisiCentro);
  zittiti = (s && s.avvisiCentroZittiti) || {};
}
function seguiImpostazioni(s, partial) {
  if (!vivo) return;
  leggiImpostazioni(s);
  const suo = partial && partial.avvisiCentro;
  if (!suo) return;
  let via = '';
  try { via = (require('./registroCambi').corrente() || {}).via || ''; } catch (_) {}
  const e = via === 'importazione' || via === 'filo' ? null : voceDi(suo);
  if (e) mostraEsempio(e.voce, { suona: e.suona });
  allineaWindows().then(aggiornaCarta).catch(avverti);
}

/** L'esempio di un'impostazione, da Preferenze. `valore`: quello del cursore che si muove, non ancora salvato. */
function mostraCampo(campo, valore) {
  if (!vivo || !Object.prototype.hasOwnProperty.call(cfg, campo)) return false;
  const e = voceDi({ [campo]: true });
  return !!e && mostraEsempio(e.voce, { suona: e.suona, prova: valore === undefined ? null : { [campo]: valore } });
}

/** Il simbolo di una voce, dal vero. `prova`: valori non ancora salvati. */
function mostraEsempio(voce, { prova = null, suona = false } = {}) {
  const v = R().esempio(voce, { suona });
  if (!vivo || !v) return false;
  const conProva = prova && typeof prova === 'object' ? R().normalizza({ ...cfg, ...prova }) : cfg;
  const firma = JSON.stringify([voce, suona, conProva]);
  const ora = Date.now();
  if (firma === st.esempio.firma && ora - st.esempio.ora < ESEMPIO_RIPETUTO_MS) return true;
  st.esempio = { firma, ora };
  annuncia({ ...v, cfg: conProva });
  return true;
}

// ── Vita ──

const computerDiFilo = () => ({
  ...computerVero(require('./comandiSistema').eseguiScript),
  online: onlineVero,
  firmaRete,
  leggi: () => Sistema().letturaDiGuardia(),
  nomeRete: (nome) => require('./retiWifi').mostratoDi(nome).catch(() => nome),
  dispositivi: process.platform !== 'darwin',
  elenco: () => require('./comandiSistema').comanda({ cosa: 'bluetooth', elenca: true }),
  collegati: async () => (await require('./dispositiviVicini').statoPerAccesi()).dispositivi.filter((d) => d.collegato === true),
  radioSpenta: () => { const s = Sistema().stato(); return !!(s && s.bluetooth && s.bluetooth.acceso === false); },
  davanti: () => require('./avvisoSistema').davanti(),
  windows: process.platform === 'win32' ? Windows : null,
});

function passo() {
  guardaRete();
  const c = pc.collegamenti();
  if (c !== st.collegamenti) { if (st.collegamenti !== null) segnale(); st.collegamenti = c; }
}

async function avvia({ computer = null } = {}) {
  if (vivo) return;
  pc = computer || computerDiFilo();
  leggiImpostazioni(await globalThis.SN_STORAGE.getSettings());
  st = nuovoStato();
  vivo = true;
  await Finestra.prepara({ batteria, dispositivi: segnale, vivo: () => vivo, fineSessione: allUscita });
  if (!vivo) return;
  timer = setInterval(() => { try { passo(); } catch (e) { avverti(e); } }, PASSO_MS);
  timer.unref?.();
  passo();
  if (computer) return;
  ascoltaIlSistema();
  // Com'è il computer adesso: la base con cui confrontare i cambi.
  fra(4000, () => leggiRete());
  if (pc.dispositivi) fra(20_000, () => (st.dispositivi.visti ? null : chiediDispositivi()));
  // Rimasto spento da un blocco, e adesso non deve più tacere: si rimette anche senza una batteria letta.
  if (pc.windows && !tace()) fra(8000, () => pc.windows.allinea(false));
}

let ascolta = false;
function ascoltaIlSistema() {
  if (ascolta) return;
  ascolta = true;
  const { app, powerMonitor, BrowserWindow } = electron();
  const seVivo = (fn) => () => { if (vivo) fn(); };
  powerMonitor.on('suspend', seVivo(() => { st.svegliato = Infinity; }));
  powerMonitor.on('resume', seVivo(() => {
    st.svegliato = Date.now();
    fra(RILEGGI_RETE_MS[1], () => leggiRete());
    fra(RISVEGLIO_DISPOSITIVI_MS / 2, chiediDispositivi);
    fra(1500, ritorno);
    allineaWindows().catch(avverti);
  }));
  powerMonitor.on('lock-screen', seVivo(() => { st.bloccato = true; }));
  powerMonitor.on('unlock-screen', seVivo(() => { st.bloccato = false; ritorno(); giraCoda().catch(avverti); }));
  // Il piano energetico può cambiare con la spina: si riguarda quale è in uso.
  powerMonitor.on('on-ac', seVivo(() => { allineaWindows().catch(avverti); }));
  powerMonitor.on('on-battery', seVivo(() => { allineaWindows().catch(avverti); }));
  // Questa finestra nascosta terrebbe in vita Filo dopo che l'utente ha chiuso la sua ultima finestra.
  const controlla = () => setImmediate(() => {
    if (process.platform === 'darwin' || BrowserWindow.getAllWindows().some((w) => !w.isDestroyed() && w !== Finestra.finestra())) return;
    ferma();
  });
  for (const w of BrowserWindow.getAllWindows()) if (w !== Finestra.finestra()) w.on('closed', controlla);
  app.on('browser-window-created', (_e, w) => w.on('closed', controlla));
}

function ferma() {
  vivo = false;
  clearInterval(timer);
  for (const t of attese) clearTimeout(t);
  attese.clear();
  Finestra.distruggi();
}
function allUscita() {
  if (!pc) return;
  ferma();
  if (pc.windows) pc.windows.rimettiSubito();
}

// Ciò che il computer può dare: una voce che non può uscire non compare fra le Preferenze.
function disponibili() {
  const pila = !st || st.cePila;
  return { batteria: pila, dispositivi: process.platform !== 'darwin', rete: true, download: true, avvisoWindows: process.platform === 'win32' && pila };
}
/** I simboli usciti da quando Filo è aperto, dal più recente: { ora, testo }. */
const ultimi = () => (st ? [...st.ultimi].reverse() : []);

function trovaDispositivo(nome) {
  const d = require('./dispositiviVicini').trovaPerNome(nome, impostate);
  return d ? { id: d.indirizzo, nome: d.mostrato || d.nome } : null;
}

const _perProve = {
  batteria, annuncia, ritorno, passo, segnale, stato: () => st, ferma,
  blocca(si) { st.bloccato = si; if (!si) { ritorno(); giraCoda().catch(avverti); } },
};

globalThis.SN_AVVISI_CENTRO_MAIN = {
  avvia, allUscita, letto, collegati, taci, libera, downloadFinito, seguiImpostazioni, mostraCampo, scambiaWindows, disponibili, ultimi, trovaDispositivo, _perProve,
};
module.exports = globalThis.SN_AVVISI_CENTRO_MAIN;
