// Le foto del computer aperte nel lettore (#3489): quale file è, i passi fatti (ritrovati riaprendolo), la copia modificata
// accanto all'originale. L'originale si tocca solo con «Sostituisci l'originale», e va nel cestino.
// La pagina nomina un file solo col suo id: un percorso che non è nell'elenco non si legge né si scrive.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomUUID, createHash } = require('node:crypto');

const URL_LETTORE = 'filo://foto/foto.html';
// Le GIF restano nella scheda del browser: una modifica fermerebbe l'animazione.
const TIPI = Object.freeze({ png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif' });
// Le foto ricordate, non i file: oltre questo numero escono i passi della più vecchia, che sul disco resta com'è.
const MAX_RICORDATE = 2000;
// Oltre, la foto non si apre nel lettore: la mostra la scheda del browser, che non la tiene tre volte in memoria.
const TETTO_BYTE = 150 * 1024 * 1024;

let cartella = null;
let elenco = null;
const esteso = (p) => path.extname(String(p || '')).slice(1).toLowerCase();
const piega = (p) => (process.platform === 'win32' || process.platform === 'darwin' ? String(p).toLowerCase() : String(p));
const stesso = (a, b) => !!a && !!b && piega(a) === piega(b);
const F = () => globalThis.SN_FOTO_MODIFICHE;

function dir() {
  if (cartella) return cartella;
  return path.join(require('electron').app.getPath('userData'), 'foto');
}
const fileElenco = () => path.join(dir(), 'elenco.json');
const fileStoria = (id) => path.join(dir(), `${id}.json`);
function voci() {
  if (elenco) return elenco;
  elenco = [];
  try {
    const v = JSON.parse(fs.readFileSync(fileElenco(), 'utf8'));
    elenco = (Array.isArray(v.foto) ? v.foto : []).filter((x) => x && /^[\w-]{8,64}$/.test(x.id) && typeof x.percorso === 'string');
  } catch (_) {}
  return elenco;
}
function scriviIntero(file, dati) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, dati);
  fs.renameSync(tmp, file);
}
function salvaElenco() {
  try { scriviIntero(fileElenco(), JSON.stringify({ foto: voci().filter((v) => !v.privata) })); } catch (e) { console.warn('[Filo] elenco delle foto non salvato:', e && e.message); }
}

const stampa = (p) => { try { const s = fs.statSync(p); return { byte: s.size, ora: s.mtimeMs }; } catch (_) { return null; } };
const uguali = (a, b) => !!a && !!b && a.byte === b.byte && Math.abs(a.ora - b.ora) < 1;
const impronta = (byte) => createHash('sha1').update(byte).digest('hex');

// La copia è ancora quella scritta da Filo: se un altro programma ci ha messo mano è un file dell'utente, e non si tocca.
const copiaNostra = (v) => !!v.copia && uguali(stampa(v.copia), v.copiaStampa);

const adatta = (percorso) => !!TIPI[esteso(percorso)];
// Un file entra nell'elenco quando l'utente lo apre: la copia modificata porta al suo originale, coi passi.
function registra(percorso, { privata = false } = {}) {
  if (!percorso || !path.isAbsolute(percorso)) return null;
  const p = path.normalize(percorso);
  // I file interni di Filo e gli altri computer della rete restano chiusi qui come per ogni file aperto dall'utente.
  if (!adatta(p) || require('./datiFilo').dentro(p) || require('./documentRead').percorsoDiRete(p)) return null;
  // Una copia uscita da un archivio (#3496) si butta: la versione modificata, che le nasce accanto, sparirebbe con lei.
  if (require('./archivi/registro').eCopia(p)) return null;
  const st = stampa(p);
  if (!st || st.byte > TETTO_BYTE) return null;
  // In incognito la voce è un'altra: niente di ciò che si fa lì finisce in quella ricordata.
  const mie = voci().filter((x) => !!x.privata === !!privata);
  let v = mie.find((x) => stesso(x.percorso, p)) || mie.find((x) => stesso(x.copia, p) && copiaNostra(x) && fs.existsSync(x.percorso));
  if (!v) v = { id: randomUUID(), percorso: p, ...(privata ? { privata: true } : {}) };
  v.alle = Date.now();
  elenco = [v, ...voci().filter((x) => x !== v)];
  for (const via of elenco.splice(MAX_RICORDATE)) { try { fs.unlinkSync(fileStoria(via.id)); } catch (_) {} }
  if (!v.privata) salvaElenco();
  return v.id;
}
const indirizzo = (id) => `${URL_LETTORE}?f=${encodeURIComponent(id)}`;
const voce = (id) => voci().find((x) => x.id === String(id || '')) || null;

function storiaDi(v) {
  if (v.privata) return v.storia || null;
  try { return JSON.parse(fs.readFileSync(fileStoria(v.id), 'utf8')); } catch (_) { return null; }
}
function conserva(id, storia) {
  const v = voce(id);
  const s = v && F().storiaSalvata(storia);
  if (!s) return false;
  if (v.privata) { v.storia = s; return true; }
  try {
    if (s.passi.length === 1 && F().eOriginale(s.passi[0])) fs.rmSync(fileStoria(id), { force: true });
    else scriviIntero(fileStoria(id), JSON.stringify(s));
    return true;
  } catch (e) { console.warn('[Filo] passi della foto non salvati:', e && e.message); return false; }
}

async function leggi(id) {
  const v = voce(id);
  if (!v) return { ok: false, motivo: 'ignota' };
  let byte = null;
  try { byte = await fs.promises.readFile(v.percorso); } catch (e) { return { ok: false, motivo: e && e.code === 'ENOENT' ? 'assente' : 'illeggibile', nome: path.basename(v.percorso) }; }
  // I passi valgono per quei byte: se il file è cambiato fuori da Filo si riparte dalla foto di adesso.
  const h = impronta(byte);
  if (v.impronta && v.impronta !== h) {
    try { fs.unlinkSync(fileStoria(id)); } catch (_) {}
    Object.assign(v, { storia: null, copia: '', copiaStampa: null, dati: null, datiCercati: false });
  }
  v.impronta = h;
  // Di una cattura si sa già dove stanno i dati personali: solo tipo e riquadro, mai il dato.
  v.dati = require('./catture').datiDi(h) || v.dati || null;
  if (!v.privata) salvaElenco();
  return { ok: true, id, nome: path.basename(v.percorso), byte, tipo: TIPI[esteso(v.percorso)], storia: storiaDi(v), copia: copiaNostra(v) ? path.basename(v.copia) : '', copiaStato: copiaNostra(v) ? v.copiaStato || '' : '', dati: v.dati, datiCercati: !!v.datiCercati };
}
function rinominata(da, a) {
  let toccate = 0;
  for (const v of voci()) {
    if (stesso(v.percorso, da)) { v.percorso = a; toccate += 1; } else if (stesso(v.copia, da)) { v.copia = a; toccate += 1; }
  }
  if (toccate) salvaElenco();
}
const byteDi = (id) => { const v = voce(id); return v ? fs.promises.readFile(v.percorso) : Promise.reject(new Error('ignota')); };
// Quello che ha trovato il modello si tiene con la foto: riaprirla non rifà la chiamata.
function ricordaDati(id, dati) {
  const v = voce(id);
  if (!v) return false;
  v.dati = globalThis.SN_DATI_PERSONALI.pulisci(dati);
  v.datiCercati = true;
  if (!v.privata) salvaElenco();
  return true;
}

// Un nome che non c'è già: un file dell'utente con lo stesso nome non si sovrascrive.
function libero(cart, nome, mio) {
  const { name, ext } = path.parse(nome);
  for (let i = 1; i < 1000; i++) {
    const p = path.join(cart, i === 1 ? nome : `${name} ${i}${ext}`);
    if (stesso(p, mio) || !fs.existsSync(p)) return p;
  }
  return path.join(cart, `${name} ${randomUUID().slice(0, 8)}${ext}`);
}
async function posa(file, byte) {
  const tmp = path.join(path.dirname(file), `.filo-${randomUUID().slice(0, 8)}.tmp`);
  try {
    await fs.promises.writeFile(tmp, byte);
    await fs.promises.rename(tmp, file);
  } catch (e) {
    fs.promises.unlink(tmp).catch(() => {});
    throw e;
  }
}
const NON_SCRIVIBILE = new Set(['EACCES', 'EPERM', 'EROFS']);

let coda = Promise.resolve();
const inFila = (fai) => { const p = coda.then(fai); coda = p.catch(() => {}); return p; };

// La copia modificata, sul disco accanto all'originale. `originale`: annullato tutto, la copia sparisce.
function scrivi(id, { byte, tipo, storia, originale = false } = {}) {
  return inFila(async () => {
    const v = voce(id);
    if (!v) return { ok: false, motivo: 'ignota' };
    const mia = copiaNostra(v) ? v.copia : '';
    if (originale) {
      if (mia) await fs.promises.unlink(mia).catch(() => {});
      Object.assign(v, { copia: '', copiaStampa: null });
      if (!v.privata) salvaElenco();
      return { ok: true, copia: '' };
    }
    const s = F().storiaSalvata(storia);
    const nome = F().nomeCopia(path.basename(v.percorso), tipo, s ? F().corrente(s) : null);
    let altrove = false;
    let dest = '';
    try {
      dest = libero(path.dirname(v.percorso), nome, mia);
      await posa(dest, byte);
    } catch (e) {
      if (!NON_SCRIVIBILE.has(e && e.code)) return { ok: false, motivo: e && e.code === 'ENOSPC' ? 'spazio' : 'altro' };
      const giu = require('electron').app.getPath('downloads');
      dest = libero(giu, nome, mia);
      try { await posa(dest, byte); } catch (e2) { return { ok: false, motivo: e2 && e2.code === 'ENOSPC' ? 'spazio' : 'altro' }; }
      altrove = true;
    }
    if (mia && !stesso(mia, dest)) await fs.promises.unlink(mia).catch(() => {});
    const nuova = !mia;
    // Lo stato scritto nella copia: riaprendo si vede se le manca l'ultima modifica, e si riscrive.
    Object.assign(v, { copia: dest, copiaStampa: stampa(dest), copiaStato: s ? JSON.stringify(F().corrente(s)) : '' });
    if (!v.privata) salvaElenco();
    return { ok: true, copia: path.basename(dest), nuova, altrove };
  });
}

// «Sostituisci l'originale»: il vecchio file va nel cestino e la copia prende il suo posto. Torna ciò che serve ad annullare.
const sostituite = new Map();
function sostituisci(id, { cestina = null } = {}) {
  return inFila(async () => {
    const v = voce(id);
    if (!v || !copiaNostra(v)) return { ok: false, motivo: 'senzaCopia' };
    const C = require('./cestino');
    const prima = { ...v, storiaPrima: storiaDi(v) };
    let tolto = null;
    try { tolto = await (cestina || C.cestina)(v.percorso); } catch (_) { return { ok: false, motivo: 'cestino' }; }
    const { dir: cart, name } = path.parse(v.percorso);
    const dest = esteso(v.copia) === esteso(v.percorso) ? v.percorso : libero(cart, `${name}${path.extname(v.copia)}`, '');
    try { await fs.promises.rename(v.copia, dest); } catch (_) {
      await C.rimetti([tolto]).catch(() => {});
      return { ok: false, motivo: 'altro' };
    }
    try { fs.unlinkSync(fileStoria(id)); } catch (_) {}
    Object.assign(v, { percorso: dest, copia: '', copiaStampa: null, storia: null, impronta: '', dati: null, datiCercati: false });
    if (!v.privata) salvaElenco();
    const gettone = randomUUID();
    sostituite.set(gettone, { id, prima, tolto, dest, nuova: stampa(dest) });
    return { ok: true, gettone, nome: path.basename(dest) };
  });
}
function rimettiOriginale(gettone, { rimetti = null } = {}) {
  return inFila(async () => {
    const x = sostituite.get(String(gettone || ''));
    const v = x && voce(x.id);
    if (!v || !uguali(stampa(x.dest), x.nuova)) return { ok: false, motivo: 'cambiata' };
    const copia = libero(path.dirname(x.prima.copia), path.basename(x.prima.copia), '');
    try { await fs.promises.rename(x.dest, copia); } catch (_) { return { ok: false, motivo: 'altro' }; }
    const [r] = await (rimetti || require('./cestino').rimetti)([x.tolto]).catch(() => [null]);
    if (!r || !r.ok) {
      await fs.promises.rename(copia, x.dest).catch(() => {});
      return { ok: false, motivo: 'cestino' };
    }
    sostituite.delete(gettone);
    const { percorso, impronta: h, dati, datiCercati, copiaStato } = x.prima;
    Object.assign(v, { percorso, impronta: h, dati, datiCercati, copiaStato, copia, copiaStampa: stampa(copia) });
    conserva(v.id, x.prima.storiaPrima);
    if (!v.privata) salvaElenco();
    return { ok: true };
  });
}

// Le foto della stessa cartella, nell'ordine in cui le mostra il sistema; le copie fatte da Filo no: portano all'originale.
async function vicina(id, verso) {
  const v = voce(id);
  if (!v) return null;
  const cart = path.dirname(v.percorso);
  let nomi = [];
  try { nomi = (await fs.promises.readdir(cart, { withFileTypes: true })).filter((d) => d.isFile() && adatta(d.name) && !d.name.startsWith('.')).map((d) => d.name); } catch (_) { return null; }
  const copie = new Set(voci().filter((x) => x.copia && stesso(path.dirname(x.copia), cart)).map((x) => piega(path.basename(x.copia))));
  nomi = nomi.filter((n) => !copie.has(piega(n)));
  nomi.sort(new Intl.Collator('it', { numeric: true, sensitivity: 'base' }).compare);
  const i = nomi.findIndex((n) => stesso(n, path.basename(v.percorso)));
  for (let k = i + verso; i >= 0 && k >= 0 && k < nomi.length; k += verso) {
    const altra = registra(path.join(cart, nomi[k]), { privata: !!v.privata });
    if (altra) return altra;
  }
  return null;
}

// ── portare fuori: il file da trascinare è già pronto quando il gesto comincia ──
let stanza = '';
const pronti = new Map();
async function preparaUscita({ id = '', byte = null, nome = '' } = {}) {
  if (id) {
    const v = voce(id);
    return v && copiaNostra(v) ? v.copia : '';
  }
  if (!byte) return '';
  if (!stanza) {
    stanza = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'filo-foto-'));
    try { require('electron').app.once('will-quit', svuotaUscite); } catch (_) {}
  }
  const h = impronta(byte).slice(0, 16);
  const pulito = path.basename(String(nome || 'foto.png')).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'foto.png';
  const file = path.join(stanza, h, pulito);
  if (pronti.get(file) !== h) {
    await fs.promises.mkdir(path.dirname(file), { recursive: true });
    await fs.promises.writeFile(file, byte);
    pronti.set(file, h);
  }
  return file;
}
function svuotaUscite() { if (stanza) { try { fs.rmSync(stanza, { recursive: true, force: true }); } catch (_) {} stanza = ''; pronti.clear(); } }

const percorsoDaMostrare = (id) => { const v = voce(id); return v ? (copiaNostra(v) ? v.copia : v.percorso) : ''; };

module.exports = {
  URL_LETTORE, adatta, registra, indirizzo, leggi, conserva, ricordaDati, rinominata, byteDi, scrivi, sostituisci, rimettiOriginale, vicina, preparaUscita, svuotaUscite, percorsoDaMostrare,
  _perLeProve(d) { cartella = d; elenco = null; },
};
