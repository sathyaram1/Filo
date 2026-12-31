// Aprire in Filo un file che non è una pagina: lo riconosce dal contenuto e lo porta al lettore giusto, un archivio nella
// pagina che ne mostra l'elenco, il resto nella pagina che dice cos'è (#3496). Estrarre: estrazione.js; quando se ne
// vanno le copie aperte: pulizia.js.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const R = require('./registro');
const Lavori = require('./lavori');
const Testi = require('./testi');
const Destinazione = require('./destinazione');
const { riconosci, estensione, nomeDaTesto } = require('./riconosci');

const DL = () => require('../downloads');
const FC = () => require('../fileDelComputer');
const ESE = () => globalThis.SN_ESEGUIBILI;
const ambitoDi = (win) => DL().scopeOfWindow(win);
const base = (nome) => nome.split('/').pop();

async function impostazioni() {
  let s = {};
  try { s = (globalThis.SN_STORAGE && await globalThis.SN_STORAGE.getSettings()) || {}; } catch (_) {}
  const a = s.archivi || {};
  return { inFilo: a.inFilo !== false, leggiDentro: a.leggiDentro !== false };
}

const FRASI = {
  assente: 'Il file non c\'è più: forse è stato spostato o cancellato.',
  permessi: 'Il computer non lascia leggere questo file a Filo.',
  rovinato: 'Questo archivio è rovinato: Filo non riesce a leggerlo.',
  spazio: 'Il disco è pieno.',
  grande: 'L\'archivio contiene più di quello che dichiara: Filo si è fermato per non riempire il disco.',
};
const frase = (r) => (r.motivo === 'parti'
  ? `L'archivio è diviso in più file, e ne manca uno${r.parte && r.parte !== '?' ? `: «${r.parte}»` : ''}. Mettilo nella stessa cartella e riprova.`
  : FRASI[r.motivo] || 'Filo non riesce a leggere questo file.');

/** Da dove viene un file: l'archivio da cui è uscito, o lo scaricamento che l'ha portato. */
const provenienzaDi = (percorso, ambito) => DL().provenienzaDi(percorso, ambito);

// ── aprire ──────────────────────────────────────────────────────────────────

// Una copia col nome giusto, da mostrare: l'originale non si rinomina.
function copiaCol(percorso, ext, v) {
  const nome = Destinazione.pezzoSicuro(`${path.basename(percorso)}.${ext}`) || `file.${ext}`;
  return R.copiaUna(v, percorso, nome, (a) => fs.promises.copyFile(percorso, a, fs.constants.COPYFILE_FICLONE));
}

function inScheda(win, percorso) {
  const url = FC().indirizzoDi(percorso);
  const tabs = win && !win.isDestroyed() && win._filoTabs;
  const gia = tabs && tabs.tabs.find((t) => String(t.url).split('#')[0] === url);
  if (gia) { tabs.activate(gia.id); return { ok: true }; }
  return FC().apriDaUnClic(win, url);
}

// Il motivo suo, diverso dal «grande» di un archivio che mente: qui il file va bene, e lo apre un altro programma.
const editorGrande = (nome, byte) => ({ ok: false, motivo: 'editor_grande', frase: require('../fileCodice').frase({ motivo: 'grande', nome, byte }) });

/**
 * Apre `percorso` col lettore giusto. `qui`: una pagina di Filo che va lei all'indirizzo (`vai`) invece di una scheda
 * nuova. `forza`: anche la pagina del file sconosciuto per un tipo che ha un suo programma. `senzaProgramma`: quel
 * programma il computer non ce l'ha, appena provato.
 * → { ok, come, vai? } | { ok: false, motivo, frase } | { ok: false, motivo: 'programma' } per ciò che resta al sistema.
 */
async function apri(percorso, win, { da = null, provenienza = null, qui = false, forza = false, senzaProgramma = false } = {}) {
  const ambito = ambitoDi(win);
  if (require('../documentRead').percorsoDiRete(percorso)) return { ok: false, motivo: 'rete', frase: 'Il file sta su un altro computer della rete: Filo apre solo i file di questo computer.' };
  if (require('../datiFilo').dentro(percorso)) return { ok: false, motivo: 'datiFilo', frase: 'È un file interno di Filo: da qui non si apre.' };
  let r;
  try { r = await riconosci(percorso); } catch (e) {
    const motivo = e && e.code === 'ENOENT' ? 'assente' : 'permessi';
    return { ok: false, motivo, frase: FRASI[motivo] };
  }
  const daDove = provenienza || (da ? null : provenienzaDi(percorso, ambito));
  const pagina = async () => {
    const v = await R.registra(percorso, { da, ambito, provenienza: daDove });
    v.senza = senzaProgramma;
    const vai = R.urlDi(v.id);
    // L'elenco parte adesso: quando la pagina lo chiede è già pronto, o quasi.
    if (r.come === 'archivio') elencoDi(v).catch(() => {});
    if (!qui) {
      const tabs = win && !win.isDestroyed() && win._filoTabs;
      if (!tabs) return { ok: false, motivo: 'finestra', frase: 'Non c\'è una finestra in cui aprirlo.' };
      const gia = tabs.tabs.find((t) => String(t.url).split('#')[0] === vai);
      if (gia) {
        tabs.activate(gia.id);
        if (senzaProgramma) gia.view.webContents.reload();
      } else tabs.openTab(vai, { origine: { tipo: 'filo', gesto: true } });
    }
    return { ok: true, come: 'pagina', vai, id: v.id };
  };
  const lettore = await lettoreDi(percorso, r);
  if (!lettore && !forza && !(da && r.come === 'archivio') && await restaAlSistema(r)) return { ok: false, motivo: 'programma', tipo: r };
  if (r.come === 'archivio') return pagina();
  const madre = (da && await R.voce(da.id, ambito)) || { ambito };
  if (r.come === 'p7m') return apriFirmato(percorso, win, { da, madre, provenienza, qui, pagina });
  if (lettore) return { ...(await lettore(r.giusto ? percorso : await copiaCol(percorso, r.ext, madre), win)), come: 'lettore' };
  const suNome = FC().daSistemaInScheda(percorso) && FC().siMostra(percorso);
  if (r.come === 'scheda' || (suNome && r.come === 'editor')) {
    const p = suNome && r.giusto ? percorso : await copiaCol(percorso, r.ext, madre);
    return { ...(await inScheda(win, p)), come: 'scheda' };
  }
  // Un testo vuoto del computer si apre per scriverci; uno scaricato, o dentro un archivio, si spiega.
  if (r.come === 'editor' || (r.tipo === 'vuoto' && !da && !daDove && nomeDaTesto(percorso))) {
    const x = await require('../fileCodice').apriInSchede([percorso], win, { avvisa: false });
    if (x.aperti.length) return { ok: true, come: 'editor' };
    const e = x.errori[0] || {};
    return e.motivo === 'grande' ? editorGrande(path.basename(percorso), r.byte) : { ok: false, motivo: e.motivo || 'altro', frase: e.frase || '' };
  }
  return pagina();
}

// Documenti, fogli e tabelle vanno dove andrebbero col nome giusto fuori da un archivio (fileDelComputer.js, lettoreDi).
// Un Word o un Excel con password è chiuso nella scatola dei documenti vecchi: lo dice il suo lettore.
const lettoreDi = (percorso, r) => (r.come === 'documento' || r.come === 'editor' || r.tipo === 'ole' ? FC().lettoreDi(r.giusto ? percorso : `${percorso}.${r.ext}`) : null);

// Ciò che ha già un suo programma col nome giusto, e gli archivi se l'utente li vuole fuori da Filo.
const restaAlSistema = async (r) => (r.come === 'archivio' ? !(await impostazioni()).inFilo : r.giusto && (r.come === 'documento' || r.come === 'programma'));

/** Se `apri` lo porterebbe da qualche parte in Filo: si sa prima della conferma di un'azione. */
async function siApre(percorso) {
  try { return !(await restaAlSistema(await riconosci(percorso))); } catch (_) { return false; }
}

// Un .p7m mostra il documento che contiene; la firma si nomina e non si verifica.
async function apriFirmato(percorso, win, { da, madre, provenienza, qui, pagina }) {
  const st = await fs.promises.stat(percorso);
  const x = st.size < 512 * 1024 * 1024 ? require('./firmato').apri(await fs.promises.readFile(percorso)) : { ok: false };
  if (!x.ok) return pagina();
  const nome = Destinazione.pezzoSicuro(path.basename(percorso).replace(/\.p7m$/i, '')) || 'documento';
  const dentro = await R.copiaUna(madre, percorso, nome, async (a) => {
    await fs.promises.writeFile(a, x.contenuto, { mode: 0o600 });
    await require('../marcaOrigine').propagaMarca(percorso, [a]);
  });
  const r = await apri(dentro, win, { da: da || { id: (await R.registra(percorso, { ambito: ambitoDi(win), provenienza, da })).id, nome }, qui, forza: true });
  if (r.ok && win && !win.isDestroyed()) {
    const altri = x.firmatari.length - 10;
    // Un nome lo scrive chi ha fatto il file, lungo quanto vuole.
    const corto = (n) => (n.length > 80 ? `${n.slice(0, 79)}…` : n);
    const chi = x.firmatari.length ? `Firmato da ${x.firmatari.slice(0, 10).map(corto).join(', ')}${altri > 0 ? ` e altri ${altri}` : ''}.` : 'È un documento firmato.';
    try { win.webContents.send('shell:toast', { text: `${chi} Filo non ha verificato la firma.`, opts: { durationSec: 12, unica: `firma:${nome}`, tipo: 'documento_firmato' } }); } catch (_) {}
  }
  return r;
}

// ── leggere un archivio ─────────────────────────────────────────────────────

// La copia di un file uscito da un archivio può essere stata tolta: si riprende da lui. La password appena scritta vale
// per l'archivio che lo contiene.
async function riprendi(v, { password } = {}) {
  if (!v.da || fs.existsSync(v.percorso)) return { ok: true };
  const madre = await R.voce(v.da.id, v.ambito || '');
  if (!madre) return { ok: false, motivo: 'assente' };
  const sopra = await riprendi(madre, { password });
  if (!sopra.ok) return sopra;
  const prima = madre.password;
  if (password != null) madre.password = password;
  const r = await tira(madre, v.da.nome);
  if (!r.ok) { if (password != null) madre.password = prima; return r; }
  v.percorso = r.percorso;
  return { ok: true };
}

/** L'elenco delle voci, dalla memoria se il file non è cambiato. */
async function elencoDi(v, { password } = {}) {
  const c = await riprendi(v, { password });
  if (!c.ok) return c;
  let st;
  try { st = await fs.promises.stat(v.percorso); } catch (_) { return { ok: false, motivo: 'assente' }; }
  const segno = `${st.size}:${st.mtimeMs}`;
  if (v.elenco && v.segno === segno && password == null) return v.elenco;
  if (password == null && v.leggo && v.leggo.segno === segno) return v.leggo.fatto;
  const fatto = leggi(v, st, segno, password);
  if (password == null) {
    v.leggo = { segno, fatto };
    fatto.finally(() => { if (v.leggo && v.leggo.fatto === fatto) v.leggo = null; }).catch(() => {});
  }
  return fatto;
}
async function leggi(v, st, segno, password) {
  const r = await Lavori.elenca(v.percorso, { password: password != null ? password : v.password || '' });
  if (r.ok) {
    if (password != null) v.password = password;
    const pulito = (nome) => nome.replace(/\\/g, '/').replace(/^(\.?\/)+/, '');
    // La stessa voce scritta due volte (rar con le versioni): conta l'ultima, che è quella che si estrae.
    const uniche = new Map();
    for (const x of r.voci) {
      const nome = pulito(x.nome);
      if (nome && nome !== '.') uniche.set(nome, { ...x, vero: x.nome, nome });
    }
    r.voci = [...uniche.values()];
    r.collegamenti = (r.collegamenti || []).map((nome) => ({ nome: pulito(nome) }));
    if (v.segno && v.segno !== segno) { Testi.dimentica(v.id); v.copie = null; }
    v.elenco = r;
    v.segno = segno;
    v.byte = st.size;
  }
  return r;
}

/** Una copia da guardare di una voce, fuori dalle cartelle dell'utente: { ok, percorso }. */
async function tira(v, nome) {
  const e = await elencoDi(v);
  if (!e.ok) return e;
  const gia = v.copie && v.copie.get(nome);
  if (gia && fs.existsSync(gia)) return { ok: true, percorso: gia };
  // Chiesta due volte insieme (un doppio clic), si estrae una volta sola.
  const corso = v.tiro || (v.tiro = new Map());
  if (!corso.has(nome)) corso.set(nome, tiraUna(v, e, nome).finally(() => corso.delete(nome)));
  return corso.get(nome);
}
async function tiraUna(v, e, nome) {
  const dir = R.nuovaCopia(v);
  const r = await require('./estrazione').estraiIn(v, e, { nomi: [nome], dove: dir });
  const percorso = r.ok && r.posti.get(nome);
  if (!percorso) {
    fs.rmSync(dir, { recursive: true, force: true });
    return r.ok ? { ok: false, motivo: 'rovinato', frase: `«${base(nome)}» è rovinato dentro l'archivio: Filo non riesce a leggerlo.` } : r;
  }
  if (!v.copie) v.copie = new Map();
  v.copie.set(nome, percorso);
  return { ok: true, percorso };
}

/** I conti prima di una copia nella cartella di appoggio di Filo: null, o perché no (estrazione.js, controlla). */
function contiCopia(v, voci, opzioni) {
  fs.mkdirSync(R.cartellaCopie(), { recursive: true, mode: 0o700 });
  return require('./estrazione').controlla(v, voci, R.cartellaCopie(), opzioni);
}

/**
 * La voce a cui porta un nome, anche dentro gli archivi dell'archivio («b.zip › c.pdf»). `conti`: { confermato, perAprire }
 * per gli archivi da tirare fuori lungo la strada. → { ok, v, nome, voce } | { chiede } | l'errore.
 */
async function scendi(v, nome, conti = {}) {
  const e = await elencoDi(v);
  if (!e.ok) return e;
  const voce = e.voci.find((x) => x.nome === nome);
  if (voce) return { ok: true, v, nome, voce };
  const i = nome.indexOf(Testi.DENTRO);
  if (i < 0) return { ok: false, motivo: 'assente', frase: 'Questo file non è più nell\'archivio.' };
  const interno = nome.slice(0, i);
  const gia = v.copie && v.copie.get(interno);
  const no = gia && fs.existsSync(gia) ? null : await contiCopia(v, e.voci.filter((x) => x.nome === interno), conti);
  if (no) return no;
  const t = await tira(v, interno);
  if (!t.ok) return t;
  const figlia = await R.registra(t.percorso, { da: { id: v.id, nome: interno }, ambito: v.ambito || '' });
  return scendi(figlia, nome.slice(i + Testi.DENTRO.length), conti);
}

// Perché i documenti di questo archivio non si leggono affatto: 'spenta', 'password' o ''. Gli zip protetti mostrano i
// nomi e chiudono il contenuto: la lettura parte quando la password c'è.
async function percheNonLegge(v) {
  if (!(await impostazioni()).leggiDentro) return 'spenta';
  return !v.password && v.elenco && v.elenco.voci.some((x) => x.cifrato) ? 'password' : '';
}
/** A che punto è la lettura dei documenti, e cosa ne resta fuori. `comincia`: riparte, se la memoria l'aveva lasciata. */
async function lettura(v, { comincia = true } = {}) {
  const perche = await percheNonLegge(v);
  if (perche === 'spenta') Testi.dimentica(v.id);
  else if (!perche && comincia && v.elenco) Testi.comincia(v, v.elenco.voci);
  return { testi: Testi.stato(v.id), mancano: Testi.mancano(v.id), perche };
}

// La domanda di un programma scaricato, col sito da cui è arrivato l'archivio. null: non serve chiedere.
const domandaProgrammi = (v, nomi) => domandaSu(v, nomi.map(Destinazione.nomeSulDisco).filter(Destinazione.eProgramma));
function domandaSu(v, programmi) {
  if (!programmi.length) return null;
  const p = R.radice(v).provenienza || {};
  if (!DL().chiedeConferma(p.sito || '', !!p.incerto, p.servito || '')) return null;
  const sito = ESE().sito(p.sito) || p.sito || '';
  const servito = ESE().sito(p.servito) || p.servito || '';
  return { programmi, nome: programmi[0], sito, incerto: !!p.incerto, servito };
}
/** `confermato`: le domande a cui l'utente ha già detto sì, per nome; ognuna vale solo per sé. `true`: tutte. */
const haDettoSi = (confermato, cosa) => confermato === true || (Array.isArray(confermato) && confermato.includes(cosa));
/**
 * La domanda prima di dare un file al computer, o null. `nome`: com'è sul disco. `programma`: lo è, dal nome o da dentro.
 * `daFilo`: lo apre il modello, che il testo dell'archivio può aver convinto: ciò che esce da Filo lo decide l'utente.
 */
function chiediPrima(v, nome, { programma, daFilo, confermato }) {
  if (haDettoSi(confermato, 'programma')) return null;
  const d = programma && domandaSu(v, [nome]);
  if (d) return { ok: false, chiede: 'programma', titolo: ESE().titoloApri(nome), testo: ESE().testoApri(nome, d.sito, d.incerto, d.servito), parti: ESE().partiApri(nome, d.sito, d.incerto, d.servito), okLabel: 'Apri' };
  if (!daFilo || haDettoSi(confermato, 'fuori')) return null;
  return { ok: false, chiede: 'fuori', titolo: 'Aprirlo col suo programma?', testo: `«${nome}»`, parti: [{ citazione: nome }], okLabel: 'Apri' };
}
const eProgrammaVero = async (percorso) => Destinazione.eProgramma(path.basename(percorso)) || (await riconosci(percorso)).come === 'programma';

const segna = (parametri, r, v) => {
  try { require('../accaduti').fileAperto(parametri, r && r.ok ? r : { ...r, error: (r && r.frase) || 'non aperto' }, { incognito: !!v.ambito }); } catch (_) {}
  return r;
};

async function colSuoProgramma(percorso, v) {
  let errore;
  try { errore = await require('electron').shell.openPath(percorso); } catch (e) { errore = String((e && e.message) || e); }
  return segna({ file: path.basename(percorso) }, errore
    ? { ok: false, motivo: 'senza_programma', frase: 'Il computer non ha un programma per aprire questo file.' } : { ok: true, esterno: true }, v);
}

/**
 * Apre una voce dell'archivio. In Filo senza estrarla, o (`programma`) col suo programma: allora ne esce prima una copia
 * accanto all'archivio, così un salvataggio fatto lì non va perso.
 */
function apriVoce(v, nome, win, { programma = false, daFilo = false, confermato = [] } = {}) {
  const corso = v.apre || (v.apre = new Map());
  const k = JSON.stringify([nome, programma, daFilo, confermato]);
  if (!corso.has(k)) corso.set(k, apriUna(v, nome, win, { programma, daFilo, confermato }).finally(() => corso.delete(k)));
  return corso.get(k);
}
async function apriUna(v0, nome, win, { programma, daFilo, confermato }) {
  const conti = { confermato, perAprire: true };
  const s = await scendi(v0, nome, conti);
  if (!s.ok) return s;
  const { v } = s;
  if (s.voce.cartella) return { ok: false, motivo: 'cartella' };
  const suo = base(s.nome);
  // Ciò che l'elenco dichiara basta a dirlo prima di estrarre gigabyte per niente.
  if (!programma && s.voce.byte > require('../fileCodiceFormato').MAX_BYTE && nomeDaTesto(suo) && !FC().daSistemaInScheda(suo) && !(await FC().lettoreDi(suo))) return editorGrande(suo, s.voce.byte);
  const Estrazione = require('./estrazione');
  const no = await (programma ? Estrazione.controlla(v, [s.voce], path.dirname(R.radice(v).percorso), conti) : contiCopia(v, [s.voce], conti));
  if (no) return no;
  const chiedi = (nomeVero, eUno) => chiediPrima(v, nomeVero, { programma: eUno, daFilo, confermato });
  let dentro = false;
  if (!programma) {
    const t = await tira(v, s.nome);
    if (!t.ok) return t;
    const r = await apri(t.percorso, win, { da: { id: v.id, nome: s.nome }, qui: true });
    // Uno script si legge nell'Editor senza eseguirlo; un programma vero va al sistema, con la domanda.
    if (r.ok || r.motivo !== 'programma') return segna({ file: s.nome }, r, v);
    dentro = r.tipo.come === 'programma';
  }
  const nomeFuori = Destinazione.nomeSulDisco(s.nome);
  const domanda = chiedi(nomeFuori, dentro || Destinazione.eProgramma(nomeFuori));
  if (domanda) return domanda;
  const prima = v.ultima;
  const e = await Estrazione.estrai(v, { nomi: [s.nome], confermato: true });
  if (!e.ok) return e;
  // Il file vero dice l'ultima parola, prima che il computer lo apra.
  const r = chiedi(path.basename(e.percorso), await eProgrammaVero(e.percorso).catch(() => true)) || await colSuoProgramma(e.percorso, v);
  if (!r.ok) {
    // Nessuno l'ha aperta: lasciarla lì sarebbe solo un file in più.
    await fs.promises.rm(e.percorso, { force: true }).catch(() => {});
    v.ultima = prima;
    R.salva();
    return r;
  }
  if (v !== v0) { v0.ultima = v.ultima; R.salva(); }
  return { ...r, copia: { nome: path.basename(e.percorso), gettone: e.gettone } };
}

/** Il file della pagina col suo programma. Una copia di Filo esce prima accanto al suo archivio. */
async function apriCosi(v, { daFilo = false, confermato = [] } = {}) {
  if (v.da) {
    const madre = await R.voce(v.da.id, v.ambito || '');
    if (madre && madre.percorso && (await elencoDi(madre)).ok) return apriVoce(madre, v.da.nome, null, { programma: true, daFilo, confermato });
  }
  const nome = path.basename(v.percorso);
  const r = await riconosci(v.percorso).catch(() => null);
  if (!r) return { ok: false, motivo: 'assente', frase: FRASI.assente };
  const domanda = chiediPrima(v, nome, { programma: Destinazione.eProgramma(nome) || r.come === 'programma', daFilo, confermato });
  if (domanda) return domanda;
  // Senza l'estensione giusta il sistema non sa con cosa aprirlo: ne riceve una copia che ce l'ha, accanto. Accanto va
  // anche una copia di Filo (un documento uscito da un .p7m): quella di appoggio si butta, con le modifiche.
  const senzaEstensione = !r.giusto && r.come === 'documento';
  if (senzaEstensione || R.eCopia(v.percorso)) {
    let m;
    try { m = await require('./estrazione').copiaAccanto(v.percorso, senzaEstensione ? `${nome}.${r.ext}` : nome, path.dirname(R.radice(v).percorso)); } catch (_) {
      return { ok: false, motivo: 'permessi', frase: 'Il computer non lascia scrivere accanto a questo file, e per aprirlo serve una copia.' };
    }
    const x = await colSuoProgramma(m.a, v);
    if (x.ok) return { ...x, copia: { nome: m.nome } };
    await fs.promises.rm(m.a, { force: true }).catch(() => {});
    return x;
  }
  return colSuoProgramma(v.percorso, v);
}

// ── ciò che la pagina mostra ────────────────────────────────────────────────

const virgolette = (s) => `«${s}»`;
function spiegaFile(r, nome, scaricato) {
  if (r.tipo === 'vuoto') return { prima: `${virgolette(nome)} è vuoto: dentro non c'è niente.${scaricato ? ' Probabilmente si è interrotto mentre arrivava.' : ''}` };
  if (r.tipo === 'zeri') return { prima: `${virgolette(nome)} è rovinato: al posto del contenuto ci sono solo zeri.` };
  if (r.tipo === 'interrotto') return { prima: `${virgolette(nome)} si è interrotto a metà mentre si scaricava.` };
  if (r.tipo === 'ignoto') return { prima: `Non riconosco ${virgolette(nome)}. Dentro non c'è testo leggibile.` };
  if (r.come === 'programma') return { prima: `${virgolette(nome)} è `, tipo: r.nome, spiega: 'Un file che il computer esegue: aprirlo può cambiare il computer.', dopo: '.' };
  return { prima: `${virgolette(nome)} è `, tipo: r.nome, spiega: r.spiega, dopo: '. Filo non lo mostra.' };
}

/** Tutto ciò che serve alla pagina per disegnarsi. `password`: quella appena scritta dall'utente. */
async function stato(v, { password } = {}) {
  const comune = { ok: true, id: v.id, nome: R.catena(v).pop().nome, catena: R.catena(v), percorso: R.radice(v).percorso, temporaneo: !!v.da, posto: v.posto || null, ultima: v.ultima ? { gettone: v.ultima.gettone } : null };
  const rec = v.da ? null : provenienzaDi(v.percorso, v.ambito);
  const riscarica = rec && rec.id ? rec.id : '';
  const chiuso = (e) => ({ ...comune, tipo: 'password', sbagliata: e.motivo === 'password_sbagliata' });
  const protetto = (e) => e.motivo === 'password' || e.motivo === 'password_sbagliata';
  const c = await riprendi(v, { password });
  if (!c.ok) return protetto(c) ? chiuso(c) : { ...comune, tipo: 'file', frase: { prima: c.frase || frase(c) }, riscarica, azioni: false };
  let r;
  try { r = await riconosci(v.percorso); } catch (e) {
    return { ...comune, tipo: 'file', frase: { prima: FRASI[e && e.code === 'ENOENT' ? 'assente' : 'permessi'] }, riscarica, azioni: false };
  }
  if (r.come === 'archivio') {
    const e = await elencoDi(v, { password });
    if (e.ok) {
      // Con la password di prima, forse sbagliata, i testi erano illeggibili: si rileggono con questa.
      if (password != null) Testi.dimentica(v.id);
      const { perche } = await lettura(v);
      return {
        ...comune, tipo: 'archivio', byte: v.byte, danneggiato: !!e.danneggiato, avviso: e.parte ? frase({ motivo: 'parti', parte: e.parte }) : '', riscarica: e.danneggiato ? riscarica : '',
        radice: Destinazione.radiceUnica(e.voci), testi: perche !== 'spenta', collegamenti: e.collegamenti.length,
        voci: e.voci.map((x) => ({ nome: x.nome, cartella: x.cartella, byte: x.byte, quando: Math.round(x.quando) || 0, programma: !x.cartella && Destinazione.eProgramma(Destinazione.nomeSulDisco(x.nome)) })),
      };
    }
    if (protetto(e)) return chiuso(e);
    return { ...comune, tipo: 'file', archivio: true, frase: { prima: e.frase || frase(e) }, riscarica, azioni: e.motivo !== 'assente' };
  }
  const nome = comune.nome;
  const rotto = ['zeri', 'interrotto'].includes(r.tipo) || (r.tipo === 'vuoto' && !!rec);
  const senzaProgramma = !!v.senza;
  // Vale per la pagina che si apre adesso: ricaricata, il programma può esserci.
  v.senza = false;
  return { ...comune, tipo: 'file', byte: r.byte, frase: spiegaFile(r, nome, !!rec), cosa: r.nome || '', ext: r.ext || estensione(nome), programma: r.come === 'programma', riscarica: rotto ? riscarica : '', azioni: !rotto, senzaProgramma };
}

/** L'inizio leggibile di un file sconosciuto, per la chat: nome e byte dicono poco. */
async function assaggio(v) {
  const fh = await fs.promises.open(v.percorso, 'r');
  try {
    const b = Buffer.alloc(4096);
    const { bytesRead } = await fh.read(b, 0, b.length, 0);
    const pezzi = b.toString('latin1', 0, bytesRead).match(/[\x20-\x7e]{5,}/g) || [];
    return { firma: b.toString('hex', 0, Math.min(16, bytesRead)), scritte: pezzi.join(' · ').slice(0, 1500) };
  } finally { await fh.close(); }
}

module.exports = { apri, siApre, apriVoce, apriCosi, stato, assaggio, elencoDi, scendi, contiCopia,lettura, domandaProgrammi, haDettoSi, frase };
