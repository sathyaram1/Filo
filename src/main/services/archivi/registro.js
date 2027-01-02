// I file aperti nella pagina «contenuto» (#3496): la pagina li nomina con un id, mai con un percorso. Un file aperto da
// dentro un archivio ricorda da dove viene. Le password e ciò che viene da una finestra in incognito restano in memoria.
'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');

const CHIAVE = 'sn_contenuti_aperti';
const URL_PAGINA = 'filo://contenuto/contenuto.html';
// Oltre esce il più vecchio, che resta sul disco.
const MAX = 500;
// Le impronte dell'ultima estrazione, per annullarla anche a Filo riaperto: oltre, si annulla solo finché è acceso.
const IMPRONTE_MAX = 5000;

const voci = new Map();
let caricato = null;
let scrive = Promise.resolve();
const disco = () => require('../../shim/storage');
const minuscolo = process.platform === 'win32' || process.platform === 'darwin';
const chiave = (p) => (minuscolo ? p.toLowerCase() : p);

// L'elenco è uno per tutto Filo: letto da una finestra in incognito, che del disco non vede niente, risulterebbe vuoto, e
// la prima scrittura dopo lo cancellerebbe.
function carica() {
  if (!caricato) {
    caricato = disco().runNormale(() => disco().get([CHIAVE])).then((o) => {
      const v = o && o[CHIAVE];
      for (const x of v && Array.isArray(v.voci) ? v.voci : []) {
        if (x && typeof x.id === 'string' && typeof x.percorso === 'string' && !voci.has(x.id)) voci.set(x.id, x);
      }
    }).catch(() => {});
  }
  return caricato;
}

function salva() {
  const lista = [...voci.values()].filter((v) => !v.ambito).sort((a, b) => (b.alle || 0) - (a.alle || 0));
  for (const v of lista.slice(MAX)) voci.delete(v.id);
  const righe = lista.slice(0, MAX).map((v) => {
    const { id, percorso, provenienza, da, posto, alle, ultima } = v;
    // I nomi dei file aperti da qui: dopo un riavvio la loro scheda torna, e da che archivio venga lo dice questo ricordo.
    const usciti = protetto(v) ? [] : [...new Set([...(v.usciti || []), ...(v.copie ? v.copie.keys() : [])])];
    return {
      id, percorso, provenienza, da, posto, alle, ...(ultima && ultima.file.length <= IMPRONTE_MAX ? { ultima } : {}), ...(usciti.length ? { usciti } : {}),
    };
  });
  scrive = scrive.then(() => disco().runNormale(() => disco().set({ [CHIAVE]: { voci: righe } }))).catch(() => {});
  return scrive;
}

/** Il file entra (o torna in cima) e riceve il suo id. `da`: { id, nome } dell'archivio che lo contiene. */
async function registra(percorso, { provenienza = null, da = null, ambito = '' } = {}) {
  await carica();
  const p = path.resolve(percorso);
  const uguale = (v) => (v.ambito || '') === ambito && (da ? v.da && v.da.id === da.id && v.da.nome === da.nome : !v.da && chiave(v.percorso) === chiave(p));
  const gia = [...voci.values()].find(uguale);
  const v = gia || { id: randomUUID(), da, ambito };
  Object.assign(v, { percorso: p, alle: Date.now() });
  if (provenienza || !v.provenienza) v.provenienza = provenienza;
  voci.set(v.id, v);
  salva();
  return v;
}

/** La voce, solo per la finestra che la può vedere. */
async function voce(id, ambito = '') {
  await carica();
  const v = voci.get(String(id || ''));
  return v && (v.ambito || '') === ambito ? v : null;
}

/** Dall'archivio sul disco fino al file: [{ id, nome }]. */
function catena(v) {
  const out = [];
  for (let x = v; x && out.length < 20; x = x.da ? voci.get(x.da.id) : null) out.unshift({ id: x.id, nome: x.da ? x.da.nome.split('/').pop() : path.basename(x.percorso) });
  return out;
}
/** L'archivio che sta sul disco dell'utente: accanto a lui si estrae, da lui viene la provenienza. */
function radice(v) {
  let x = v;
  for (let n = 0; x.da && voci.get(x.da.id) && n < 20; n++) x = voci.get(x.da.id);
  return x;
}

/** I file aperti da dentro un archivio: { nomi, radice }, col percorso dell'archivio da cui viene la provenienza. */
async function apertiDaDentro() {
  await carica();
  return [...voci.values()].filter((v) => !v.ambito).map((v) => ({
    nomi: [v.da && v.da.nome, ...(v.copie ? v.copie.keys() : []), ...(v.usciti || [])].filter(Boolean).map((n) => String(n).split('/').pop()),
    radice: radice(v).percorso,
  })).filter((x) => x.nomi.length);
}

const urlDi = (id) => `${URL_PAGINA}?id=${encodeURIComponent(id)}`;

/** Toglie ciò che una finestra in incognito ha aperto e scelto. → gli id dei suoi file. */
function dimenticaAmbito(ambito) {
  const via = [...voci.values()].filter((v) => ambito && v.ambito === ambito).map((v) => v.id);
  for (const id of via) voci.delete(id);
  for (const k of rifatte.keys()) if (ambito && k.startsWith(`${ambito}|`)) rifatte.delete(k);
  scelte.delete(ambito);
  return via;
}

// Le ultime cartelle scelte con «Estrai in…». Quelle dell'incognito restano in memoria, e se ne vanno con la finestra.
const CARTELLE = 'sn_contenuti_cartelle';
const CARTELLE_MAX = 5;
const scelte = new Map();
async function cartelleScelte(ambito = '') {
  if (ambito) return scelte.get(ambito) || [];
  const o = await disco().get([CARTELLE]);
  return Array.isArray(o && o[CARTELLE]) ? o[CARTELLE].filter((p) => typeof p === 'string') : [];
}
async function ricordaCartella(dir, ambito = '') {
  const nuove = [dir, ...(await cartelleScelte(ambito)).filter((d) => d !== dir)].slice(0, CARTELLE_MAX);
  if (ambito) scelte.set(ambito, nuove); else await disco().set({ [CARTELLE]: nuove });
}

// Le copie aperte da dentro un archivio: fuori dalla cartella dati di Filo, che le schede dei file non leggono.
function cartellaCopie() {
  const base = process.platform === 'linux' ? (process.env.XDG_CACHE_HOME || path.join(require('node:os').homedir(), '.cache')) : require('node:os').tmpdir();
  return path.join(base, 'filo-archivi');
}
/** `v`: il file da cui esce. `senzaScheda`: chiudere le schede non la toglie (la usa un altro programma, o la toglie chi la fa). */
function nuovaCopia(v, { senzaScheda = false } = {}) {
  const chiuso = !v.ambito && protetto(v);
  const dir = path.join(cartellaCopie(), `${v.ambito ? 'incognito-' : chiuso ? `protetta-${process.pid}-` : ''}${randomUUID()}`);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (chiuso) protette.set(dir, { radice: radice(v).id, senzaScheda });
  return dir;
}
// Una copia col nome giusto, una sola finché il file resta quello: due clic non aprono due schede.
const rifatte = new Map();
async function copiaUna(v, percorso, nome, scrivi) {
  const st = await fs.promises.stat(percorso);
  const k = `${v.ambito || ''}|${percorso}|${nome}`;
  const segno = `${st.size}:${st.mtimeMs}`;
  const gia = rifatte.get(k);
  if (gia && gia.segno === segno) {
    const a = await gia.fatta.catch(() => '');
    if (a && fs.existsSync(a)) return a;
  }
  const a = path.join(nuovaCopia(v), nome);
  const fatta = scrivi(a).then(() => a);
  rifatte.set(k, { segno, fatta, da: percorso, a });
  return fatta;
}
const eCopia = (percorso) => require('../dentroCartella').dentro(cartellaCopie(), percorso, { stretto: true });
/**
 * Da dove viene una copia: { file, chiave }, o null se non si sa più. `file`: quello dell'utente, l'archivio o il file col
 * nome sbagliato. `chiave`: il posto preciso, uguale per ogni copia che ne esce.
 */
function origineDi(copia) {
  for (const v of voci.values()) {
    for (const [nome, p] of v.copie || []) {
      if (p !== copia) continue;
      let dove = nome;
      let x = v;
      for (let n = 0; x.da && voci.get(x.da.id) && n < 20; n++) { dove = `${x.da.nome} › ${dove}`; x = voci.get(x.da.id); }
      return { file: x.percorso, chiave: `${x.percorso} › ${dove}` };
    }
  }
  for (const x of rifatte.values()) if (x.a === copia) return eCopia(x.da) ? origineDi(x.da) : { file: x.da, chiave: x.da };
  return null;
}

// Ciò che esce da un archivio con password sul disco è in chiaro: resta finché quell'archivio è aperto in una scheda, e
// comunque non oltre l'uscita di Filo. Il numero del processo nel nome dice, all'avvio, quali sono di un Filo caduto.
const protette = new Map();
function protetto(v) {
  for (let x = v, n = 0; x && n < 20; x = x.da ? voci.get(x.da.id) : null, n++) {
    if (x.password || (x.elenco && x.elenco.voci.some((y) => y.cifrato))) return true;
  }
  return false;
}
// Una modifica fatta nell'Editor a una di queste copie non è ancora da nessun'altra parte: la copia resta con lei.
const MODIFICATA = '.filo-modificata';
const cartellaDi = (percorso) => path.join(cartellaCopie(), path.relative(cartellaCopie(), percorso).split(path.sep)[0]);
function segnaModificata(percorso, si = true) {
  if (!eCopia(percorso)) return;
  const segno = path.join(cartellaDi(percorso), MODIFICATA);
  try { if (si) fs.writeFileSync(segno, ''); else fs.rmSync(segno, { force: true }); } catch (_) {}
}
const eModificata = (dir) => fs.existsSync(path.join(dir, MODIFICATA));
/** Butta le copie protette per cui `serve({ dir, radice, senzaScheda })` è falso. */
function togliProtette(serve = () => false) {
  for (const [dir, x] of protette) {
    if (eModificata(dir) || serve({ dir, ...x })) continue;
    try { fs.rmSync(dir, { recursive: true, force: true }); protette.delete(dir); } catch (_) {}
  }
}
/** Se una cartella di copie è rimasta da un Filo che non c'è più. */
function orfana(nome) {
  const pid = Number((/^protetta-(\d+)-/.exec(nome) || [])[1]);
  if (!pid || pid === process.pid) return false;
  try { process.kill(pid, 0); return false; } catch (e) { return !(e && e.code === 'EPERM'); }
}

module.exports = {
  registra, voce, salva, catena, radice, apertiDaDentro, urlDi, dimenticaAmbito, cartelleScelte, ricordaCartella, cartellaCopie, nuovaCopia, copiaUna,
  cartellaDi, eCopia, origineDi, eModificata, segnaModificata, togliProtette, orfana, protette, URL_PAGINA, CHIAVE,
};
