// Il riavvio che un aggiornamento di Windows aspetta (#4308): il giro che guarda, la carta della home, la chiusura gentile dei
// programmi, il riavvio e il ritorno. Quando si può lo decide src/shared/riavvioPc.js; Windows lo tocca sistema.js, Filo lo
// salva filo.js. Prove: tests/unit/riavvioPcGiro.test.mjs, tests/riavvio-pc.spec.mjs (il comando vero non parte mai).
'use strict';

const os = require('node:os');
const Sistema = require('./sistema');
const Filo = require('./filo');
const { variabileDiProva } = require('../../variabiliDiProva');

const R = () => globalThis.SN_RIAVVIO_PC;
const Mem = () => globalThis.SN_FILO_MEMORY;
const electron = () => require('electron');

const CHIAVE = 'filo_riavvio';
const CARTA = 'riavvio-pc';
const RIGA = 'riavvio-fatto';
const MINUTO = 60 * 1000;
const GIORNO_MS = 24 * 60 * MINUTO;
const GIRO_LENTO_MS = 10 * MINUTO;  // nessun aggiornamento aspetta
const GIRO_MS = 5 * MINUTO;
const GIRO_VICINO_MS = MINUTO;      // quasi il momento
// Prima di chiedere a Windows chi suona: con l'utente al computer non cambierebbe niente.
const ASCOLTA_DOPO_S = 5 * 60;
const NON_PARTITO_MS = 10 * MINUTO;
const RIPETUTO_MS = 3 * 24 * 60 * MINUTO;
const PERMESSO_MS = 12 * 60 * MINUTO;
// Quanto un programma può metterci a ricomparire prima di dire che non si è riaperto.
const RITORNO_MS = 60 * 1000;
// Chi lavora si vede fra due letture. Una più vecchia non basta: un'esportazione cominciata adesso ci si perderebbe dentro.
const MISURA_VALE_MS = MINUTO;
const SECONDA_LETTURA_MS = 4000;
// Passata l'ora chiesta da tanto, con l'utente davanti, il riavvio è saltato: glielo si dice.
const SALTATO_MS = 2 * 60 * MINUTO;

const _dip = {
  adatto: () => process.platform === 'win32',
  aspetta: () => Sistema.aspetta(),
  stato: () => Sistema.stato(),
  finestre: () => Sistema.finestre(),
  ritorno: () => Sistema.ritorno(),
  esito: (da) => Sistema.esito(da),
  suona: () => Sistema.suona(),
  chiudi: (w) => Sistema.chiudi(w),
  davanti: (w) => Sistema.davanti(w),
  riavvia: () => Sistema.riavvia(),
  riapriUnaVolta: (si) => Sistema.riapriUnaVolta(si),
  riapri: (g) => Sistema.riapri(g),
  riprende: (g) => Sistema.riprende(g),
  apriCartella: (d) => Sistema.apriCartella(d),
  vicino: (v, p) => Sistema.vicinoAllOrologio(v, p),
  icona: async (exe) => { const i = await electron().app.getFileIcon(exe, { size: 'small' }); return i.isEmpty() ? '' : i.toDataURL(); },
  filo: () => Filo.fatti(),
  perse: (o) => Filo.perse(o),
  comeEra: () => Filo.comeEra(),
  quanteSchede: () => Filo.quanteSchede(),
  salva: (altro) => Filo.salva(altro),
  bios: () => require('../salute').biosAspetta(),
  avviso: (o) => require('../../avvisoRiavvio').mostra(o),
  fermoS: () => electron().powerMonitor.getSystemIdleTime(),
  avviato: () => Date.now() - os.uptime() * 1000,
  adesso: () => Date.now(),
  pausa: (ms) => new Promise((ok) => setTimeout(ok, ms)),
  sveglio: () => { const b = electron().powerSaveBlocker; const n = b.start('prevent-app-suspension'); return () => b.stop(n); },
  annuncia: () => {},
  notifica: (testo) => require('../avvisoSistema').mostra(null, { testo, chiave: CARTA }),
};
function imposta(d) { Object.assign(_dip, d || {}); }

const normale = (fn) => require('../../shim/storage').runNormale(fn);
const config = async () => R().normalizza((await normale(() => globalThis.SN_STORAGE.getSettings())).riavvioPc);

// ── Ciò che si ricorda fra un avvio e l'altro ───────────────────────────────
let st = null;
async function carica() {
  if (st) return st;
  const s = await normale(() => globalThis.SN_STORAGE.getRaw(CHIAVE, null));
  // `auto`: l'ultimo riavvio fatto da solo. `permesso`: «riavvia stanotte», { quando, fino, motivi }. `saltato`: quello che
  // non è partito. `fallito`: { fino, causa } del riavvio da solo non riuscito, che ferma fino a lì al posto dell'utente.
  // `ricordo`: cosa c'era prima di spegnere. `riga`: ciò che la home racconta dopo.
  if (!st) st = { detti: {}, aspettaDa: null, quali: [], auto: null, nonPrimaDi: 0, fallito: null, permesso: null, saltato: null, unaVolta: false, acceso: 0, ricordo: null, riga: null, ...(s && typeof s === 'object' ? s : {}) };
  return st;
}
const copia = (v) => JSON.parse(JSON.stringify(v));
const salva = () => normale(() => globalThis.SN_STORAGE.setRaw(CHIAVE, copia(st)));
async function unaVolta(si) {
  if (st.unaVolta === si) return;
  if (await _dip.riapriUnaVolta(si) || !si) { st.unaVolta = si; await salva(); }
}

// ── Cosa succede adesso: la carta lo mostra, e non sopravvive a Filo ────────
// fase: '' (la proposta), legge, elenco, chiusura, attende, ferma, avviso, riavvio.
// `mostrati`: ciò che l'utente ha già visto nell'elenco. `chiuso`: qualche programma ha già ricevuto la X. `viste`: le
// finestre durante la chiusura, per riconoscere i documenti salvati lì. `recenti`: i documenti recenti di prima. `turno`: la
// risposta in chat che ha chiesto l'elenco. `guardo`: la seconda lettura non c'è ancora, e il sì aspetta.
const FERMO = () => ({ fase: '', righe: [], nota: '', nome: '', causa: '', da: 'carta', turno: null, guardo: false, programmi: [], rit: null, recenti: [], mostrati: new Set(), viste: new Map(), chiuso: false, cambiato: false });
let vivo = FERMO();
const NIENTE_VISTO = { perche: [], aperti: [], perse: [], sveglia: null, scade: null, dopo: '' };
let visto = NIENTE_VISTO;
// `perse` esce senza i titoli delle pagine: lo leggono il modello e la carta a riposo.
const senzaTitoli = (perse) => perse.map(({ passa, frase }) => ({ passa, frase }));
const fallito = () => (st.fallito && st.fallito.fino === st.nonPrimaDi ? st.fallito.causa : '');
const guardato = (f, m, cfg) => ({ perche: m.map((k) => (k === 'rimandato' && fallito()) || k), aperti: nomiDi(f.finestre), perse: senzaTitoli(f.perse), sveglia: f.sveglia, scade: f.scade, dopo: R().dopoPiuTardi(m, cfg) });
// Ogni cosa che comincia o si ferma cambia giro: chi stava aspettando si accorge di non valere più.
let corsa = 0;
const IN_MOTO = new Set(['chiusura', 'attende', 'avviso', 'riavvio']);
function passa(cosa) { Object.assign(vivo, cosa); _dip.annuncia(); }
function riposa() { corsa += 1; vivo = FERMO(); _dip.annuncia(); }
const no = (error) => ({ ok: false, error });
const NON_QUI = 'Su questo computer non so se un aggiornamento aspetta un riavvio.';
const GIA = 'Me ne sto già occupando.';

async function avviso(tipo) { return (await normale(() => Mem().listNotifications())).find((n) => n.action && n.action.tipo === tipo) || null; }
async function togliAvviso(tipo) {
  const n = await avviso(tipo);
  if (n) await normale(() => Mem().dismissNotification(n.id));
}
const testoDaSolo = () => (st.aspettaDa ? R().titoloCarta(visto.scade, _dip.adesso()) : st.saltato && !vivo.fase ? 'Il riavvio che avevi chiesto non è partito' : vivo.da === 'chat' || st.saltato ? 'Il PC si riavvia quando premi il pulsante' : 'Il PC deve riavviarsi per finire il lavoro');
async function mostraCarta() {
  const testo = testoDaSolo();
  const n = await avviso(CARTA);
  if (!n) await normale(() => Mem().addNotification({ kind: 'info', text: testo, action: { tipo: CARTA } }));
  else await normale(() => Mem().setNotificationText(n.id, testo));
  _dip.annuncia();
}

// ── Leggere il computer ─────────────────────────────────────────────────────
let misura = null;
let misuraA = -Infinity;
let quietoDa = null;
let alLavoro = [];
// Cosa si perde in Filo: la voce che passa da sé e quella che no sono due motivi diversi.
const conPerse = (f, perse) => ({ ...f, perse, filo: perse.some((p) => p.passa), testi: perse.some((p) => !p.passa) });
// `ultimo`: un attimo prima di riavviare si chiede anche al modello e con la domanda che le pagine sentono. `perElenco`: lo
// leggerà l'utente prima del sì. `gia`: cosa si perde, quando è già stato chiesto.
async function leggi({ turno = null, ultimo = false, perElenco = false, gia = null } = {}) {
  const [f, perse] = await Promise.all([_dip.stato(), gia || _dip.perse({ turno, ultimo, elenco: perElenco, svelto: !ultimo })]);
  if (!f) return null;
  const ora = _dip.adesso();
  const l = R().alLavoro(misura, f.misura);
  if (l) {
    if (!l.quieto) quietoDa = null;
    else if (quietoDa === null) quietoDa = misura.ora;
    alLavoro = l.processi;
  } else if (!f.misura) quietoDa = null;
  if (f.misura) { misura = f.misura; misuraA = ora; }
  const filo = _dip.filo();
  const fermoS = _dip.fermoS();
  const permesso = !!(st.permesso && ora < st.permesso.fino);
  const auto = st.auto;
  const giaFatto = !!auto && (st.quali.length && auto.quali.length ? st.quali.every((q) => auto.quali.includes(q)) : ora - auto.quando < RIPETUTO_MS);
  return {
    ...conPerse(f, perse), fermoS, schede: filo,
    suona: filo.suona || (fermoS >= ASCOLTA_DOPO_S ? await _dip.suona() : false),
    ascolta: filo.ascolta || f.ascolta,
    incognito: filo.incognito > 0, quietoDa, sveglia: await svegliaDa(ora),
    bios: await _dip.bios(), ripetuto: giaFatto && !permesso, nonPrimaDi: st.nonPrimaDi, aspettaDa: st.aspettaDa,
  };
}
const nomiDi = (finestre) => [...new Set((finestre || []).map((w) => w.nome).filter(Boolean))];
const svegliaDa = async (ms) => R().prossimaSveglia(await normale(() => Mem().listTimers()), ms);
/** Cosa fermerebbe un riavvio a quell'ora: le sveglie si contano da lì, e ciò che di solito passa prima non conta. */
async function ostacoli(f, quando) {
  const sveglia = await svegliaDa(quando);
  const m = R().motivi({ ...f, sveglia }, { ...(await config()), acceso: true, soloAvviso: false }, quando);
  return { sveglia, m: m.filter((k) => !['usato', 'rimandato', 'lavora', 'suona'].includes(k)) };
}
/** I motivi di adesso. Con un'ora chiesta una sveglia che suona prima del riavvio non lo ferma, una che suona dopo sì. */
async function motiviOra(f, cfg, ora) {
  const p = st.permesso;
  if (!p || p.quando <= ora) return { f, m: R().motivi(f, cfg, ora) };
  const { sveglia, m } = await ostacoli(f, p.quando);
  return { f: { ...f, sveglia }, m: [...new Set([...R().motivi({ ...f, sveglia: null }, cfg, ora), ...m])] };
}

// ── Il giro ─────────────────────────────────────────────────────────────────
let sveglia = null;
function tieniSveglio(si) {
  if (si && !sveglia) sveglia = _dip.sveglio();
  else if (!si && sveglia) { sveglia(); sveglia = null; }
}
let inGiro = null;
/** Guarda e, se è il momento, riavvia o lo dice. Ritorna fra quanto riguardare. */
function giro() {
  if (!inGiro) inGiro = unGiro().finally(() => { inGiro = null; });
  return inGiro;
}
async function unGiro() {
  if (!_dip.adatto()) return GIRO_LENTO_MS;
  await carica();
  await rigaVecchia();
  if (IN_MOTO.has(vivo.fase)) return GIRO_MS;
  let cfg = await config();
  const ora = _dip.adesso();
  // `elenco`, `ferma`: l'utente sta decidendo sulla carta, e non gli si riavvia sotto le mani. Se se n'è andato la scelta
  // decade; un riavvio da solo non riuscito invece resta scritto fino al giorno del prossimo tentativo.
  if (vivo.fase && _dip.fermoS() >= cfg.minuti * 60 && (vivo.da !== 'solo' || ora >= st.nonPrimaDi)) { await lascia(); return GIRO_VICINO_MS; }
  const a = await _dip.aspetta();
  if (a.aspetta === null) { tieniSveglio(false); return GIRO_LENTO_MS; }
  if (st.permesso && ora >= st.permesso.fino) saltato();
  if (st.saltato && ora - st.saltato.quando > GIORNO_MS) st.saltato = null;
  const guardatoA = st.acceso;
  st.acceso = ora;
  if (!a.aspetta && !st.permesso) {
    tieniSveglio(false);
    visto = NIENTE_VISTO;
    if (st.aspettaDa) { st.aspettaDa = null; st.quali = []; st.detti = {}; await salva(); if (!vivo.fase) await togliAvviso(CARTA); _dip.annuncia(); }
    await unaVolta(false);
    const s = st.saltato;
    if (s && R().daDire({ aspetta: false, fermoS: _dip.fermoS(), saltato: !s.detto }, [], cfg, st.detti, ora)) { segnaDetta(ora); await salva(); await mostraCarta(); }
    else if (!s && !vivo.fase) await togliAvviso(CARTA);
    return s && !s.detto ? GIRO_MS : GIRO_LENTO_MS;
  }
  st.aspettaDa = a.aspetta ? st.aspettaDa || ora : null;
  st.quali = a.quali;
  await salva();
  // Chiesto apposta per stanotte vale anche con la funzione spenta, per quella volta.
  if (st.permesso) cfg = { ...cfg, acceso: true, soloAvviso: false };
  await unaVolta(cfg.acceso);
  const letto = await leggi();
  if (!letto) { tieniSveglio(false); return GIRO_MS; }
  let { f, m } = await motiviOra(letto, cfg, ora);
  // Resterebbe solo da riavviare: le domande che costano si fanno adesso, prima di accendere lo schermo.
  if (cfg.acceso && !m.length && !vivo.fase) { f = conPerse(f, await _dip.perse({ ultimo: true })); m = R().motivi(f, cfg, ora); }
  visto = guardato(f, m, cfg);
  if (cfg.acceso && !m.length && !vivo.fase) { tieniSveglio(false); await daSolo(cfg); return GIRO_MS; }
  tieniSveglio(cfg.acceso && R().mancaSoloTempo(m, !!st.permesso));
  // L'ora chiesta è passata: cosa l'ha fermato si segna finché l'utente non torna.
  const p = st.permesso;
  if (p && ora >= p.quando) {
    if (!p.motivi) p.motivi = guardatoA < p.quando && ora - p.quando > 2 * GIRO_MS ? ['dormiva'] : m;
    else if (!m.includes('usato') && p.motivi[0] !== 'dormiva') p.motivi = m;
    if (p.motivi === m) Object.assign(p, { aperti: visto.aperti, perse: visto.perse, sveglia: visto.sveglia });
    if (f.fermoS < 60 && ora - p.quando >= SALTATO_MS) saltato();
    await salva();
  }
  const dire = R().daDire({ ...f, aspetta: a.aspetta, saltato: !!st.saltato && !st.saltato.detto }, m, cfg, st.detti, ora);
  if (dire) {
    if (dire === 'ora') {
      // A meno di un'ora la prima volta vale anche come seconda.
      st.detti = { ...st.detti, scade: f.scade, ...(f.scade - ora <= R().AVVISO_ORA_MS ? { vicino: f.scade } : {}) };
      const aperti = visto.aperti.length ? ` Salva ciò che hai aperto in ${R().inFila(visto.aperti)}.` : '';
      _dip.notifica(`${R().titoloCarta(f.scade, ora)} per finire un aggiornamento.${aperti}`);
    } else segnaDetta(ora);
    await salva();
    await mostraCarta();
  } else if (!vivo.fase && await avviso(CARTA)) {
    // A funzione spenta resta solo la carta che l'utente aspetta: il promemoria che ha chiesto, o il riavvio saltato.
    if (!cfg.acceso && !(f.scade > ora) && !st.detti.chiesta && !st.saltato) await togliAvviso(CARTA); else await mostraCarta();
  }
  _dip.annuncia();
  return f.fermoS + 5 * 60 >= cfg.minuti * 60 ? GIRO_VICINO_MS : GIRO_MS;
}
function segnaDetta(ora) {
  st.detti = { ...st.detti, giorno: R().giornoDi(ora), rimandaA: null, chiesta: !!st.detti.rimandaA };
  if (st.saltato) st.saltato.detto = true;
}
// Il riavvio chiesto per quell'ora non è partito: da qui valgono di nuovo le regole di sempre.
function saltato() {
  const { quando, motivi, aperti = [], perse = [], sveglia: suona = null } = st.permesso;
  st.saltato = { quando: quando || st.nonPrimaDi, motivi: motivi || ['dormiva'], aperti, perse, sveglia: suona };
  st.permesso = null;
}

async function daSolo(cfg) {
  corsa += 1;
  const mia = corsa;
  passa({ ...FERMO(), fase: 'avviso', da: 'solo' });
  const a = await _dip.avviso({ aggiornamento: !!st.aspettaDa, minuti: cfg.minuti });
  try {
    if (mia !== corsa) return;
    if (!a.intatto) { await annullato(); return; }
    // Un minuto dopo può essere cambiato tutto: si rilegge, e una cosa nuova vale come un no.
    const [f, rit] = await Promise.all([leggi({ ultimo: true }), _dip.ritorno()]);
    const m = f ? R().motivi(f, cfg, _dip.adesso()) : ['illeggibile'];
    if (m.includes('usato') || a.toccato()) { await annullato(); return; }
    if (m.length) { riposa(); return; }
    await riavvia(mia, { f, rit, programmi: [], ancora: () => !a.toccato() && _dip.fermoS() >= cfg.minuti * 60 });
  } finally { a.chiudi(); }
}
async function annullato() {
  st.nonPrimaDi = R().finoADomani(_dip.adesso());
  st.permesso = null;
  await salva();
  riposa();
}

// ── «Riavvia adesso» ────────────────────────────────────────────────────────
const SI_INTERROMPE = 'si interrompe';
async function righeDi(f, programmi, rit) {
  const righe = [];
  const rischio = (testo, altro = {}) => righe.push({ id: `r${righe.length}`, testo, rischio: true, ...altro });
  const diFilo = (passa) => { for (const p of f.perse) if (p.passa === passa) rischio(p.riga, p.titolo ? { titolo: p.titolo } : {}); };
  diFilo(true);
  if (f.copia) rischio(`C’è una copia di file in corso: ${SI_INTERROMPE}`);
  if (f.stampa) rischio(`C’è una stampa in corso: ${SI_INTERROMPE}`);
  if (f.ascolta) rischio(`Un programma sta usando il microfono o la videocamera: ${SI_INTERROMPE}`);
  if (f.utenti) rischio('Un’altra persona ha il suo account aperto: perde ciò che non ha salvato');
  const conFinestra = new Set(programmi.flatMap((g) => g.pid));
  const nascosti = f.misura ? _dip.vicino(rit.vicino, f.misura.processi.filter((x) => alLavoro.includes(x.p) && !conFinestra.has(x.p))) : [];
  for (const g of nascosti) rischio(`${g.nome} sta lavorando: ${SI_INTERROMPE}`);
  if (f.schede.incognito) rischio(f.schede.incognito > 1 ? 'Le finestre in incognito non tornano' : 'La finestra in incognito non torna');
  diFilo(false);
  const icone = await Promise.all(programmi.map((g) => (g.exe ? Promise.resolve(_dip.icona(g.exe)).catch(() => '') : '')));
  programmi.forEach((g, i) => righe.push({
    id: g.chiave, programma: true, rischio: g.lavora || g.incognito > 0, icona: icone[i],
    testo: g.lavora ? `${g.nome} sta lavorando: chiudendolo ${SI_INTERROMPE}` : g.nome,
    coda: g.documenti.length || !g.senza ? R().codaDi(g) : 'torna senza documento',
    titolo: [...new Set([g.nome, ...(g.documenti.length ? g.documenti : g.titoli)])].join('\n'),
  }));
  return righe.sort((a, b) => Number(!!b.rischio) - Number(!!a.rischio));
}

// A chiusura cominciata chi non c'è più l'ha chiuso Filo, e dopo torna: i suoi dati restano quelli di prima.
function conChiusi(adesso) {
  const prima = new Map(vivo.programmi.map((g) => [g.chiave, g]));
  const ora = adesso.map((g) => {
    const p = prima.get(g.chiave);
    if (!p) return g;
    if (!vivo.chiuso) return { ...g, resta: p.resta };
    const vie = p.finestre.filter((h) => !g.finestre.includes(h));
    const docVia = p.documenti.filter((d) => !g.documenti.includes(d));
    return { ...g, resta: p.resta, ...(g.browser ? { incognito: Math.max(p.incognito, g.incognito) } : {}), finestre: [...g.finestre, ...vie], documenti: [...g.documenti, ...docVia], senza: g.senza + (p.senza ? Math.max(0, vie.length - docVia.length) : 0) };
  });
  const chiavi = new Set(ora.map((g) => g.chiave));
  return vivo.chiuso ? [...ora, ...vivo.programmi.filter((g) => !chiavi.has(g.chiave))] : ora;
}
/**
 * Legge cosa c'è da chiudere e cosa si perde adesso. `nuovo`: c'è qualcosa che l'elenco non aveva ancora mostrato. Chi lavora
 * si vede solo fra due letture: se la prima è di troppo tempo fa se ne fa un'altra, e intanto (`mostra`) l'elenco c'è già.
 */
async function guarda(mia, { mostra = false } = {}) {
  passa({ fase: 'legge', nome: '', causa: '', cambiato: false, guardo: false });
  const fresca = _dip.adesso() - misuraA <= MISURA_VALE_MS;
  const [f, rit] = await Promise.all([leggi({ turno: vivo.turno, ultimo: true, perElenco: true }), _dip.ritorno()]);
  if (mia !== corsa) return no('Fermato.');
  if (!f || !f.finestre) return illeggibile();
  if (f.aspetta && !st.aspettaDa) { st.aspettaDa = _dip.adesso(); st.quali = f.quali; await salva(); }
  if (!fresca) {
    vivo.guardo = true;
    if (mostra) { const g = await componi(mia, f, rit); if (!g.ok) return g; if (g.righe.length) vivo.fase = 'elenco'; }
    _dip.annuncia();
    await _dip.pausa(SECONDA_LETTURA_MS);
    if (mia !== corsa) return no('Fermato.');
    const poi = await leggi({ gia: f.perse });
    if (mia !== corsa) return no('Fermato.');
    if (!poi || !poi.finestre) return illeggibile();
    vivo.guardo = false;
    return componi(mia, poi, rit);
  }
  return componi(mia, f, rit);
}
const illeggibile = () => { passa({ fase: 'ferma', causa: 'lettura', guardo: false }); return no(frase()); };
async function componi(mia, f, rit) {
  const aperti = R().programmi(f.finestre, rit.recenti, alLavoro).map((g) => (_dip.riprende(g) ? R().comeBrowser(g) : g));
  const righe = await righeDi(f, aperti, rit);
  if (mia !== corsa) return no('Fermato.');
  const cose = [...righe.filter((r) => r.rischio).map((r) => r.testo), ...aperti.flatMap((g) => g.finestre)];
  const nuovo = cose.some((x) => !vivo.mostrati.has(x));
  Object.assign(vivo, {
    righe, f, rit, programmi: conChiusi(aperti), mostrati: new Set([...vivo.mostrati, ...cose]), ...(vivo.chiuso ? {} : { recenti: rit.recenti }),
    nota: righe.length && f.password !== false ? 'Dopo il riavvio il PC chiede la password' : '',
  });
  return { ok: true, nuovo, righe, aperti };
}
const elenco = (g) => { passa({ fase: 'elenco' }); return { ok: true, elenco: true, aperti: g.aperti.map((x) => x.nome), rischi: g.righe.filter((r) => r.rischio).length }; };

/**
 * La strada di ogni riavvio chiesto: la carta, la chat, Salute del computer, il BIOS. Se non c'è niente da chiudere parte
 * subito; `conferma` chiede comunque (la chat: una pagina letta da Filo non deve poter riavviare).
 */
async function chiedi({ da = 'carta', conferma: semprePrima = false, turno = null } = {}) {
  if (!_dip.adatto()) return no(NON_QUI);
  if (IN_MOTO.has(vivo.fase)) return no(GIA);
  await carica();
  corsa += 1;
  const mia = corsa;
  vivo = { ...(vivo.chiuso ? vivo : FERMO()), fase: 'legge', da, turno };
  await mostraCarta();
  const g = await guarda(mia, { mostra: true });
  if (!g.ok) return g;
  // Un elenco già mostrato aspetta il suo sì anche se intanto si è svuotato.
  if (g.righe.length || semprePrima || vivo.fase === 'elenco') return elenco(g);
  lancia(mia);
  return { ok: true, parte: true };
}

/** «Chiudi e riavvia», e «Continua» dopo una sosta. Il sì vale per ciò che l'elenco mostrava: se c'è altro, lo si rivede. */
async function conferma() {
  if (vivo.guardo) return no('Sto ancora guardando chi sta lavorando.');
  if (vivo.fase !== 'elenco' && vivo.fase !== 'ferma') return no(vivo.fase ? GIA : 'Non c’è più niente da confermare.');
  corsa += 1;
  const mia = corsa;
  const g = await guarda(mia);
  if (!g.ok) return g;
  if (g.nuovo) { vivo.cambiato = true; return elenco(g); }
  lancia(mia);
  return { ok: true };
}
function lancia(mia) {
  passa({ fase: 'chiusura', chiuso: true });
  chiudiTutto(mia).catch((e) => { console.warn('[Filo] riavvio del computer:', e?.message || e); if (mia === corsa) passa({ fase: 'ferma', causa: 'windows' }); });
}

const PASSO_MS = 1500;
const PASSO_LUNGO_MS = 4000;
// Dopo «Salva» la finestra resta qualche istante mentre scrive: solo se insiste l'utente ha annullato.
const GIRI_DI_PAZIENZA = 3;
async function chiudiTutto(mia) {
  const inizio = _dip.adesso();
  const fermo = (causa, w) => { if (mia === corsa) passa({ fase: 'ferma', causa, nome: w ? w.nome : '' }); };
  const conta = new Map();   // finestra → { vista, chiedeva, calma, appesa }
  let esiti = null;
  for (;;) {
    const { finestre } = await _dip.finestre();
    if (mia !== corsa) return;
    if (!finestre) { fermo('lettura'); return; }
    if (!finestre.length) break;
    for (const w of finestre) vivo.viste.set(`${w.h} ${w.chiede} ${w.titolo}`, w);
    // Si chiede una volta sola, e solo a quelle dell'elenco: una finestra nata dopo è una domanda del programma, e
    // chiuderla risponderebbe al posto dell'utente, o un programma che lui non sa di chiudere.
    if (!esiti) {
      esiti = await _dip.chiudi(finestre.filter((w) => vivo.mostrati.has(w.h)));
      const negata = finestre.find((w) => esiti[`${w.h}:${w.p}`] === 'negato');
      if (negata) { fermo('negato', negata); return; }
    } else {
      for (const w of finestre) {
        const c = conta.get(w.h) || { vista: 0, chiedeva: false, calma: 0, appesa: 0 };
        conta.set(w.h, c);
        c.vista += 1;
        c.appesa = w.appesa ? c.appesa + 1 : 0;
        if (w.chiede) { c.chiedeva = true; c.calma = 0; } else if (c.chiedeva) c.calma += 1;
        if (c.appesa > GIRI_DI_PAZIENZA) { fermo('appeso', w); return; }
        if (c.calma > GIRI_DI_PAZIENZA) { fermo('annullato', w); return; }
      }
      const chi = finestre.find((w) => w.chiede) || finestre.find((w) => conta.get(w.h).vista > 1);
      if (chi && (vivo.fase !== 'attende' || vivo.finestra !== chi.h || vivo.chiede !== chi.chiede)) {
        if (vivo.finestra !== chi.h) await _dip.davanti(chi);
        if (mia !== corsa) return;
        passa({ fase: 'attende', nome: chi.nome, finestra: chi.h, chiede: chi.chiede });
      }
      if (_dip.adesso() - inizio > R().ATTESA_RISPOSTA_MS) { fermo('tardi', chi || finestre[0]); return; }
    }
    await _dip.pausa(_dip.adesso() - inizio < 30 * 1000 ? PASSO_MS : PASSO_LUNGO_MS);
    if (mia !== corsa) return;
  }
  let { programmi } = vivo;
  if (programmi.some((g) => g.senza > 0 && !g.resta)) {
    const { recenti } = await _dip.ritorno();
    if (mia !== corsa) return;
    programmi = R().conSalvati(programmi, [...vivo.viste.values()], recenti, recenti.filter((d) => !vivo.recenti.includes(d)));
  }
  await riavvia(mia, { f: vivo.f, rit: vivo.rit, programmi });
}

/** «Lascia stare»: chi era già stato chiuso si riapre. */
async function lascia() {
  await carica();
  const { fase, programmi, chiuso } = vivo;
  if (fase === 'riavvio') return no('Il PC si sta già riavviando.');
  riposa();
  if (!st.aspettaDa) await togliAvviso(CARTA);
  _dip.annuncia();
  if (chiuso) await riapriChiusi(programmi);
  return { ok: true };
}
// Chi ha appena ricevuto la X può metterci qualche secondo ad andarsene: si riguarda per un po', mentre l'utente fa altro.
const CODA_MS = 10 * 1000;
async function riapriChiusi(programmi) {
  const mia = corsa;
  let restano = programmi;
  const giroDiCoda = async () => {
    const { finestre } = await _dip.finestre();
    if (!finestre) return;
    for (const g of restano) {
      const manca = R().daRiaprire(g, finestre);
      if (!manca) continue;
      restano = restano.filter((x) => x !== g);
      await _dip.riapri(manca);
    }
  };
  await giroDiCoda();
  (async () => {
    const fine = _dip.adesso() + CODA_MS;
    while (restano.length && _dip.adesso() < fine) {
      await _dip.pausa(PASSO_MS);
      if (mia !== corsa) return;
      await giroDiCoda();
    }
  })().catch((e) => console.warn('[Filo] riapertura dei programmi:', e?.message || e));
}

// ── Il riavvio ──────────────────────────────────────────────────────────────
// Di un browser si ricorda quante finestre aveva: le rimette da sé, e dopo si contano.
const daRicordare = ({ chiave, nome, exe, app, documenti, senza, browser, quante, finestre, incognito }) => ({
  chiave, nome, exe, app, documenti, senza, ...(browser ? { browser, quante: quante || finestre.length, incognito } : {}),
});
async function riavvia(mia, { f, rit, programmi, ancora = () => true }) {
  const solo = vivo.da === 'solo';
  const ora = _dip.adesso();
  passa({ fase: 'riavvio' });
  const prima = { auto: st.auto, permesso: st.permesso };
  st.ricordo = {
    quando: ora, da: vivo.da, aggiornamento: !!st.aspettaDa, schede: _dip.quanteSchede(), cartelle: rit.cartelle,
    vicino: f.misura ? _dip.vicino(rit.vicino, f.misura.processi) : [], comeEra: await _dip.comeEra().catch(() => null),
    programmi: programmi.map((g) => ({ ...daRicordare(g), ...(g.resta ? { resta: true } : {}) })),
    // Ciò che l'elenco dava per perso o interrotto: dopo, «tutto come prima» non sarebbe vero.
    persi: vivo.righe.some((r) => r.rischio && !programmi.some((g) => g.chiave === r.id && g.resta)),
  };
  if (solo) st.auto = { quali: st.quali, quando: ora };
  st.permesso = null;
  const indietro = async (causa) => {
    Object.assign(st, { ricordo: null, ...prima });
    if (solo) {
      st.nonPrimaDi = R().finoADomani(_dip.adesso());
      if (causa) {
        st.fallito = { fino: st.nonPrimaDi, causa };
        if (st.permesso) { st.permesso.motivi = [causa]; saltato(); }
      }
    }
    await salva();
    if (!st.aspettaDa || !(await config()).acceso) await unaVolta(false);
    if (mia !== corsa) return;
    if (!causa) { riposa(); return; }
    passa({ fase: 'ferma', causa });
    await mostraCarta();
  };
  if (!await unaVoltaPerCerto() || !await _dip.salva({ [CHIAVE]: copia(st) })) { await indietro('salvataggio'); return; }
  if (!ancora()) { await indietro(''); return; }
  if (!await _dip.riavvia()) { await indietro('windows'); return; }
  const t = setTimeout(() => { if (mia === corsa && vivo.fase === 'riavvio') indietro('windows').catch(() => {}); }, NON_PARTITO_MS);
  if (t.unref) t.unref();
}
// Senza Filo che si riapre le schede tornerebbero lo stesso, ma nessuno riaprirebbe i programmi né direbbe cosa è successo.
async function unaVoltaPerCerto() {
  st.unaVolta = false;
  await unaVolta(true);
  return st.unaVolta;
}

// ── Dopo ────────────────────────────────────────────────────────────────────
let riavviato = false;
/** Prima che nasca la finestra: questo Filo è quello che si riapre dopo un riavvio? */
let avvio = Promise.resolve();
function allAvvio() {
  avvio = leggiAvvio().catch((e) => console.warn('[Filo] riavvio del computer:', e?.message || e));
  return avvio;
}
async function leggiAvvio() {
  if (!_dip.adatto()) return;
  await carica();
  const avviato = _dip.avviato();
  const r = st.ricordo;
  if (r && avviato > r.quando) riavviato = true;
  // Da fuori (il menu Start, Windows da sé): conta solo se Filo era aperto, e allora si è riaperto lui.
  else if (!r && st.unaVolta && st.aspettaDa && avviato > st.acceso) {
    riavviato = true;
    st.ricordo = { quando: st.acceso, da: 'fuori', aggiornamento: true, schede: 0, cartelle: [], vicino: [], programmi: [] };
  } else st.ricordo = null;
  if (riavviato) st.unaVolta = false; // la chiave Windows l'ha consumata
  if (st.saltato && avviato > st.saltato.quando) st.saltato = null;
  await salva();
}
const appenaRiavviato = () => avvio.then(() => riavviato);
/** Com'erano la finestra e le schede, se questo Filo torna da un riavvio fatto da lui. */
const comeEra = () => avvio.then(() => (riavviato && st.ricordo && st.ricordo.comeEra) || null);

async function dopoIlRiavvio() {
  await avvio;
  const r = st && st.ricordo;
  if (!riavviato || !r) return;
  const quando = _dip.avviato();
  const a = await _dip.esito(r.quando);
  if (r.da === 'fuori' && a.aspetta !== false) { st.ricordo = null; await salva(); return; }
  st.riga = { quando, aggiornamento: r.aggiornamento, fallito: a.male > 0, mancano: [], meno: [], tornati: [], controllato: false, vista: 0 };
  await togliAvviso(RIGA);
  await togliAvviso(CARTA); // la proposta di prima del riavvio
  const n = await normale(() => Mem().addNotification({ kind: 'info', text: testoRiga(), action: { tipo: RIGA } }));
  _dip.annuncia();
  const programmi = r.programmi.filter((g) => !g.resta);
  // Windows e i programmi che partono da soli hanno il loro tempo: ciò che torna da sé non si apre due volte.
  await _dip.pausa(15 * 1000);
  const f = await _dip.stato();
  let tutto = r.da !== 'fuori' && !r.persi && !programmi.some((g) => g.senza);
  const cartelle = { tornate: [], mancano: [] };
  if (r.da !== 'fuori' && f && f.finestre) {
    const apri = async (g) => { if (!await _dip.riapri(g)) tutto = false; };
    for (const g of programmi) { const manca = R().daRiaprire(g, f.finestre); if (manca) await apri(manca); }
    const vivi = new Set(((f.misura && f.misura.processi) || []).map((x) => String(x.e).toLowerCase()));
    if (f.misura) for (const g of r.vicino) if (!vivi.has(g.exe.toLowerCase())) await apri(g);
    const aperte = new Set((await _dip.ritorno()).cartelle.map((d) => d.toLowerCase()));
    for (const d of r.cartelle) cartelle[aperte.has(d.toLowerCase()) || await _dip.apriCartella(d) ? 'tornate' : 'mancano'].push(comeCartella(d));
  }
  const contati = await chiManca(programmi);
  const mancano = contati && contati.mancano;
  const nonCi = new Set((mancano || programmi).map((g) => g.chiave));
  st.riga.tornati = [
    ...(r.schede ? [{ testo: r.schede > 1 ? `${r.schede} schede di Filo` : 'La scheda di Filo' }] : []),
    ...[...programmi.filter((g) => !nonCi.has(g.chiave)), ...cartelle.tornate].map(tornato),
  ];
  st.riga.mancano = [...(mancano || []).map(daRicordare), ...cartelle.mancano];
  st.riga.meno = contati ? contati.meno : [];
  st.riga.controllato = tutto && !!mancano && !st.riga.meno.length && _dip.quanteSchede() >= r.schede;
  st.ricordo = null;
  st.acceso = _dip.adesso();
  await salva();
  await normale(() => Mem().setNotificationText(n.id, testoSalvato()));
  _dip.annuncia();
}
const comeCartella = (d) => ({ chiave: d, nome: `la cartella ${R().nomeFile(d) || d}`, cartella: d });
const tornato = (g) => (g.cartella ? { testo: R().nomeFile(g.cartella) || g.cartella, coda: 'cartella', titolo: g.cartella } : { testo: g.nome, coda: R().codaDi({ ...g, browser: false }), titolo: g.documenti.join('\n') });
// Dopo un minuto: `mancano` quelli senza finestra, `meno` i browser con meno finestre di prima. null se non si riesce a
// guardare. Chi si è visto una volta è tornato, anche se l'utente intanto lo chiude.
async function chiManca(programmi) {
  const viste = new Map();
  const qui = (g) => viste.get(g.chiave) || 0;
  const fine = _dip.adesso() + RITORNO_MS;
  while (programmi.length) {
    const { finestre } = await _dip.finestre();
    if (!finestre) return null;
    for (const g of R().programmi(finestre, [])) viste.set(g.chiave, Math.max(viste.get(g.chiave) || 0, g.finestre.length));
    if (programmi.every((g) => qui(g) >= Math.max(1, (g.quante || 1) - (g.incognito || 0))) || _dip.adesso() >= fine) break;
    await _dip.pausa(PASSO_LUNGO_MS);
  }
  return {
    mancano: programmi.filter((g) => !qui(g)),
    meno: programmi.filter((g) => qui(g) && qui(g) < g.quante).map((g) => ({ nome: g.nome, tornate: qui(g), prima: g.quante, incognito: g.incognito })),
  };
}
const testoRiga = () => R().testoFatto({ ...st.riga, mancano: st.riga.mancano.map((g) => g.nome) }, _dip.adesso());
// La notifica salvata entra nel contesto del modello: i nomi dei programmi, che li sceglie chi li ha fatti, restano sulla carta.
const testoSalvato = () => R().testoFatto({ ...st.riga, meno: (st.riga.meno || []).map((b) => ({ ...b, nome: 'Un browser' })), mancano: st.riga.mancano.length ? [st.riga.mancano.every((g) => g.cartella) ? 'qualche cartella' : 'qualche programma'] : [] }, _dip.adesso());
/** «Riprova» sulla riga: riapre chi non era tornato. */
async function riprova() {
  await carica();
  if (!st.riga || !st.riga.mancano.length) return no('Non manca più niente.');
  const prima = st.riga.mancano;
  const chiuse = [];
  for (const g of prima) {
    if (!g.cartella) await _dip.riapri(g);
    else if (!await _dip.apriCartella(g.cartella)) chiuse.push(g);
  }
  const contati = await chiManca(prima.filter((g) => !g.cartella));
  if (!st.riga || !contati) return no('Non riesco a vedere quali programmi sono aperti.');
  const mancano = [...contati.mancano, ...chiuse];
  st.riga.meno = [...(st.riga.meno || []), ...contati.meno];
  const nonCi = new Set(mancano.map((g) => g.chiave));
  st.riga.tornati.push(...prima.filter((g) => !nonCi.has(g.chiave)).map(tornato));
  st.riga.mancano = mancano;
  await salva();
  const n = await avviso(RIGA);
  if (n) await normale(() => Mem().setNotificationText(n.id, testoSalvato()));
  _dip.annuncia();
  return mancano.length ? no(`Non riesco ad aprire ${R().inFila(mancano.map((g) => g.nome))}: provaci tu.`) : { ok: true };
}
// La riga vale fino alla fine del giorno in cui l'utente l'ha potuta vedere, non di quello del riavvio.
async function rigaVecchia() {
  const g = st.riga;
  if (!g) return;
  const ora = _dip.adesso();
  if (!g.vista) { if (_dip.fermoS() < 60) { g.vista = ora; await salva(); } return; }
  if (ora < R().domani(g.vista)) return;
  st.riga = null;
  await salva();
  await togliAvviso(RIGA);
  _dip.annuncia();
}

// ── Ciò che la carta e la chat chiedono ─────────────────────────────────────
async function piuTardi() {
  await carica();
  if (IN_MOTO.has(vivo.fase)) return no(GIA);
  st.detti = { ...st.detti, giorno: R().giornoDi(_dip.adesso()), rimandaA: null, chiesta: false };
  st.saltato = null;
  await salva();
  await togliAvviso(CARTA);
  return lascia();
}
const stasera = (ora) => { const d = new Date(ora); d.setHours(20, 0, 0, 0); return Math.max(d.getTime(), ora + 2 * 60 * MINUTO); };
/** «Ricordamelo stasera», o all'ora detta in chat. */
async function ricorda(traMs) {
  if (!_dip.adatto()) return no(NON_QUI);
  const r = await piuTardi();
  if (!r.ok) return r;
  if (!st.aspettaDa) return no('Nessun aggiornamento aspetta un riavvio.');
  const ora = _dip.adesso();
  st.detti.rimandaA = R().oraDelPromemoria(traMs > 0 ? ora + traMs : stasera(ora), visto.scade, ora);
  await salva();
  return { ok: true, quando: st.detti.rimandaA };
}
/** «Riavvia stanotte»: non prima di quell'ora, e sempre alle condizioni di chi riavvia da solo. Dice subito cosa lo fermerebbe. */
async function programma(traMs, { turno = null } = {}) {
  if (!_dip.adatto()) return no(NON_QUI);
  if (IN_MOTO.has(vivo.fase)) return no(GIA);
  await carica();
  if (vivo.fase) await lascia();
  const ora = _dip.adesso();
  const quando = ora + traMs;
  st.nonPrimaDi = quando;
  st.permesso = { quando, fino: quando + PERMESSO_MS };
  st.saltato = null;
  await salva();
  const f = await leggi({ turno });
  if (!f) return { ok: true, quando, impedisce: ['illeggibile'], aperti: [] };
  const cfg = { ...(await config()), acceso: true, soloAvviso: false };
  const { m, sveglia: suona } = await ostacoli(f, quando);
  visto = guardato({ ...f, sveglia: suona }, m, cfg);
  // Fra adesso e il primo giro il computer potrebbe già addormentarsi.
  tieniSveglio(R().mancaSoloTempo((await motiviOra(f, cfg, ora)).m, true));
  if (acceso) prossimo(MINUTO);
  return { ok: true, quando, impedisce: m, perse: visto.perse, aperti: visto.aperti, sveglia: suona, portatile: f.portatile === true };
}
/** «Stanotte non riavviare»: via l'elenco in attesa e l'ora chiesta, e fermo anche il riavvio da solo fino al mattino dopo. */
async function disdici(traMs = 0) {
  if (!_dip.adatto()) return no(NON_QUI);
  const r = await lascia();
  if (!r.ok) return r;
  const ora = _dip.adesso();
  st.permesso = null;
  st.saltato = null;
  st.fallito = null;
  st.nonPrimaDi = traMs > 0 ? ora + traMs : R().finoADomani(ora);
  tieniSveglio(false);
  await salva();
  _dip.annuncia();
  const { scade } = visto;
  return { ok: true, fino: st.nonPrimaDi, ...(await daPreferenze()), scade: scade > ora && scade < st.nonPrimaDi ? scade : null };
}
/** Se dalle Preferenze riavvia da solo, e quale delle due voci lo ferma. */
async function daPreferenze() { const c = await config(); return { daSolo: c.acceso && !c.soloAvviso, acceso: c.acceso, soloAvviso: c.soloAvviso }; }
/** Fin quando il riavvio da solo è fermo, o null: lo mostrano le Preferenze. */
async function fermo() {
  if (!_dip.adatto()) return { ok: true, fino: null };
  await carica();
  const ora = _dip.adesso();
  const fino = st.nonPrimaDi > ora && !st.permesso && (await daPreferenze()).daSolo ? st.nonPrimaDi : null;
  return { ok: true, fino, detto: fino ? `Fermo ${R().finoA(fino, ora)}` : '', fallito: fino && st.fallito && st.fallito.fino === fino ? st.fallito.causa : '' };
}
/** «Riprendi»: torna a riavviare da solo prima di quel giorno. */
async function riprendi() {
  if (!_dip.adatto()) return no(NON_QUI);
  const { fino } = await fermo();
  if (!st.permesso) st.nonPrimaDi = 0;
  await salva();
  _dip.annuncia();
  if (acceso) prossimo(1000);
  return { ok: true, fermo: !!fino, ...(await daPreferenze()) };
}
/** «Perché non hai riavviato?»: i fatti, riletti adesso. */
async function comeVa({ turno = null } = {}) {
  if (!_dip.adatto()) return { ok: true, adatto: false };
  await carica();
  const a = await _dip.aspetta();
  const cfg = await config();
  const ora = _dip.adesso();
  const p = st.permesso;
  const f = a.aspetta || p ? await leggi({ turno }) : null;
  const { m, sveglia: suona } = !f ? { m: [], sveglia: null } : p && p.quando > ora ? await ostacoli(f, p.quando) : { m: R().motivi(f, cfg, ora), sveglia: f.sveglia };
  const { fino, fallito } = await fermo();
  const s = st.saltato;
  return {
    ok: true, adatto: true, aspetta: a.aspetta, ...(await daPreferenze()), minuti: cfg.minuti, scade: f ? f.scade : null, impedisce: m.filter((k) => k !== 'rimandato'),
    perse: f ? senzaTitoli(f.perse) : [], aperti: f ? nomiDi(f.finestre) : [], sveglia: suona, programmato: p ? st.nonPrimaDi : null, fermo: fino, fallito,
    saltato: s ? { quando: s.quando, motivi: s.motivi, perse: s.perse, sveglia: s.sveglia } : null, ultimo: st.riga ? st.riga.quando : null,
  };
}
async function vai(id) {
  const g = vivo.programmi.find((x) => x.chiave === id);
  const w = g && vivo.f.finestre.find((x) => x.h === g.finestre[0]);
  if (!w) return no('Quel programma non è più aperto.');
  await _dip.davanti(w);
  return { ok: true };
}
/** «Non riaprirlo dopo», e il contrario. */
function resta(id) {
  const g = vivo.programmi.find((x) => x.chiave === id);
  if (!g) return no('Quel programma non è più nell’elenco.');
  g.resta = !g.resta;
  _dip.annuncia();
  return { ok: true };
}

// ── Cosa mostra la home ─────────────────────────────────────────────────────
function frase() {
  const n = vivo.nome || 'Un programma';
  const FERMA = {
    annullato: `${n} è rimasto aperto: non riavvio.`,
    tardi: `${n} aspetta una risposta da più di dieci minuti: mi sono fermato.`,
    appeso: `${n} non risponde. Chiudilo tu, poi continuo.`,
    negato: `Windows non mi lascia chiudere ${n}. Chiudilo tu, poi continuo.`,
    salvataggio: 'Non riesco a salvare le tue schede, quindi non riavvio.',
    lettura: 'Non riesco a vedere quali programmi sono aperti, quindi non riavvio.',
    windows: 'Il riavvio non è partito. Puoi farlo dal menu Start.',
  };
  if (vivo.fase === 'elenco' && vivo.cambiato) return 'Intanto è cambiato qualcosa: guarda l’elenco e conferma di nuovo.';
  if (vivo.fase === 'legge') return vivo.guardo ? GUARDO : 'Guardo cosa è aperto…';
  if (vivo.fase === 'chiusura') return 'Chiedo ai programmi di chiudersi…';
  if (vivo.fase === 'attende') return vivo.chiede ? `${n} ti chiede se salvare. Rispondi lì, poi continuo io.` : `${n} è ancora aperto. Se ti chiede qualcosa rispondi lì, poi continuo io.`;
  if (vivo.fase === 'riavvio') return 'Ho salvato le tue cose. Il PC si riavvia…';
  if (vivo.fase === 'ferma') return FERMA[vivo.causa] || FERMA.windows;
  return testoDaSolo();
}
const GUARDO = 'Guardo chi sta lavorando…';
function vista() {
  const ora = _dip.adesso();
  const scade = visto.scade > ora;
  const s = !vivo.fase && st && st.saltato;
  return {
    fase: vivo.fase, guardo: vivo.guardo, frase: frase(), saltato: s ? R().testoSaltato(s, ora) : '', scade,
    // Con l'elenco già a schermo l'attesa si dice sotto: una frase più corta in cima sposterebbe i pulsanti.
    nota: vivo.fase !== 'elenco' ? '' : vivo.guardo ? GUARDO : vivo.nota,
    aperti: scade && !vivo.fase && visto.aperti.length ? `${visto.aperti.length > 1 ? 'Sono aperti' : 'È aperto'} ${R().inFila(visto.aperti)}.` : '',
    perche: visto.perche.length ? `Non lo faccio da solo perché ${R().inFila(R().perche(visto.perche, visto.aperti, visto.perse, visto.sveglia, ora))}` : '',
    righe: vivo.fase === 'elenco' ? vivo.righe.map((r) => ({ ...r, ...(r.programma && (vivo.programmi.find((g) => g.chiave === r.id) || {}).resta ? { coda: 'non lo riapro', resta: true } : {}) })) : [],
    chiude: vivo.programmi.length > 0, piuTardi: visto.dopo, aggiornamento: !!(st && st.aspettaDa),
  };
}
/** Le notifiche per la home: la carta e la riga portano lo stato di adesso. */
function conStato(lista) {
  return (lista || []).filter((n) => !(n.action && n.action.tipo === RIGA && !(st && st.riga))).map((n) => {
    const tipo = n.action && n.action.tipo;
    if (tipo === CARTA) return { ...n, riavvio: vista() };
    if (tipo === RIGA) return { ...n, riavvio: { frase: testoRiga(), fallito: st.riga.fallito, tornati: st.riga.tornati, mancano: st.riga.mancano.map((g) => g.nome), meno: (st.riga.meno || []).length } };
    return n;
  });
}

// ── Accensione ──────────────────────────────────────────────────────────────
let acceso = false;
let timer = null;
function prossimo(ms) {
  clearTimeout(timer);
  timer = setTimeout(() => { giro().catch((e) => { console.warn('[Filo] riavvio del computer:', e?.message || e); return GIRO_LENTO_MS; }).then(prossimo); }, ms);
  if (timer.unref) timer.unref();
}
function avvia() {
  // Nelle prove dell'app il computer è quello di chi le lancia.
  if (acceso || !_dip.adatto() || variabileDiProva('FILO_USER_DATA')) return;
  acceso = true;
  dopoIlRiavvio().catch((e) => console.warn('[Filo] dopo il riavvio:', e?.message || e)).then(() => prossimo(MINUTO));
}
/** L'utente ha cambiato le Preferenze: spenta, la carta se ne va adesso e non al prossimo giro. */
function cambiata() { if (acceso && !vivo.fase) prossimo(1000); }
/** Filo si chiude e il computer resta acceso: al prossimo accesso non deve aprirsi da solo. */
function allUscita() {
  if (!st || !st.unaVolta || vivo.fase === 'riavvio') return;
  _dip.riapriUnaVolta(false);
  st.unaVolta = false;
  require('../../shim/storage').setSync({ [CHIAVE]: copia(st) });
}

module.exports = {
  CHIAVE, CARTA, RIGA, imposta, giro, chiedi, conferma, lascia, piuTardi, ricorda, programma, disdici, fermo, riprendi, comeVa, vai, resta, riprova, conStato, vista,
  allAvvio, appenaRiavviato, comeEra, dopoIlRiavvio, avvia, cambiata, allUscita,
  _azzera() { st = null; vivo = FERMO(); visto = NIENTE_VISTO; misura = null; misuraA = -Infinity; quietoDa = null; alLavoro = []; riavviato = false; inGiro = null; corsa += 1; tieniSveglio(false); },
};
globalThis.SN_RIAVVIO_PC_MAIN = module.exports;
