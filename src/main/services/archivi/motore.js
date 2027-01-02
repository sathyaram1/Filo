// Legge ed estrae gli archivi con 7-Zip in WebAssembly (filo-7-zip, da scripts/7-zip). Solo Node: gira nel processo a parte
// (motoreFiglio.js). 7-Zip non vede mai il disco: legge un solo file e scrive in un file system suo, dove ogni voce
// diventa un pezzo numerato. I nomi dell'archivio li rende sicuri destinazione.js, dopo. La sua licenza: README.md.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

let modulo = null;
function compilato() {
  if (!modulo) modulo = WebAssembly.compile(fs.readFileSync(require.resolve('filo-7-zip/7zz.wasm')));
  return modulo;
}

const CARTELLA = 0o40000;
const FILE = 0o100000;

class TroppoGrande extends Error {}

// Il file system che 7-Zip vede. `sorgenti`: nome → percorso vero, sola lettura. `esce(n)`: apre il pezzo numero n.
function fileSystem(FS, { sorgenti, esce, limite, avanza }) {
  const no = (codice) => { throw new FS.ErrnoError(codice); };
  let scritti = 0;
  let pezzi = 0;
  const ops = {};
  function nodo(padre, nome, modo) {
    const n = FS.createNode(padre, nome, modo, 0);
    n.node_ops = ops.nodo;
    n.stream_ops = ops.flusso;
    n.quando = Date.now();
    n.figli = FS.isDir(modo) ? new Map() : null;
    n.byte = 0;
    if (padre) padre.figli.set(nome, n);
    return n;
  }
  ops.nodo = {
    getattr: (n) => ({ dev: 1, ino: n.id, mode: n.mode, nlink: 1, uid: 0, gid: 0, rdev: 0, size: n.figli ? 4096 : n.byte,
      atime: new Date(n.quando), mtime: new Date(n.quando), ctime: new Date(n.quando), blksize: 4096, blocks: Math.ceil(n.byte / 512) }),
    setattr: (n, a) => {
      if (a.mode != null) n.mode = (n.mode & 0o170000) | (a.mode & 0o7777);
      const t = a.mtime ?? a.timestamp;
      if (t != null) n.quando = Number(t);
      if (a.size != null && n.fd != null) { fs.ftruncateSync(n.fd, a.size); n.byte = a.size; }
    },
    lookup: (p, nome) => p.figli.get(nome) || no(44),
    mknod: (p, nome, modo) => {
      if (!FS.isDir(modo) && !FS.isFile(modo)) no(63);
      const n = nodo(p, nome, modo);
      if (FS.isFile(modo)) { n.pezzo = pezzi++; n.fd = esce(n.pezzo); }
      return n;
    },
    rename: (n, p, nome) => { n.parent.figli.delete(n.name); p.figli.set(nome, n); n.name = nome; n.parent = p; },
    unlink: (p, nome) => { p.figli.delete(nome); },
    rmdir: (p, nome) => { p.figli.delete(nome); },
    readdir: (n) => ['.', '..', ...n.figli.keys()],
    // Un collegamento dentro un archivio può portare fuori dalla cartella: 7-Zip segna la voce come non estratta.
    symlink: () => no(63),
    readlink: () => no(28),
  };
  ops.flusso = {
    open: (s) => { if (s.node.sorgente && s.node.fd == null) s.node.fd = fs.openSync(s.node.sorgente, 'r'); },
    close: () => {},
    read: (s, buf, da, quanti, pos) => (quanti ? fs.readSync(s.node.fd, new Int8Array(buf.buffer, da, quanti), 0, quanti, pos) : 0),
    write: (s, buf, da, quanti, pos) => {
      if (s.node.sorgente) no(63);
      scritti += quanti;
      if (scritti > limite) throw new TroppoGrande();
      const n = fs.writeSync(s.node.fd, new Int8Array(buf.buffer, da, quanti), 0, quanti, pos);
      s.node.byte = Math.max(s.node.byte, pos + n);
      if (avanza) avanza(scritti);
      return n;
    },
    llseek: (s, quanto, da) => {
      const p = quanto + (da === 1 ? s.position : da === 2 ? s.node.byte : 0);
      return p < 0 ? no(28) : p;
    },
  };
  return {
    mount: () => {
      const radice = nodo(null, '/', CARTELLA | 0o777);
      const dentro = nodo(radice, 'in', CARTELLA | 0o555);
      nodo(radice, 'out', CARTELLA | 0o777);
      for (const [nome, vero] of Object.entries(sorgenti)) {
        const n = nodo(dentro, nome, FILE | 0o444);
        n.sorgente = vero;
        n.byte = fs.statSync(vero).size;
      }
      return radice;
    },
    syncfs: (_m, _p, fatto) => fatto(null),
  };
}

// Le parti di un archivio diviso stanno accanto a lui, e 7-Zip le cerca per nome: gli si danno solo quelle. Si parte
// sempre dalla prima, qualunque parte si sia aperta. `manca`: il nome della prima parte che non c'è, nei nomi numerati.
const NUMERATE = [/^(.*\.part)(\d+)(\.rar)$/i, /^(.*\.)(\d{3})()$/];
const VECCHIE = /^(.*\.)[rz]\d\d$/i;
function parti(file) {
  const cartella = path.dirname(file);
  const nome = path.basename(file);
  const solo = { primo: nome, sorgenti: { [nome]: file }, manca: '' };
  const numerata = NUMERATE.map((r) => nome.match(r)).find(Boolean);
  const vecchia = nome.match(VECCHIE);
  if (!numerata && !vecchia && !/\.(rar|zip)$/i.test(nome)) return solo;
  let altri = [];
  try { altri = fs.readdirSync(cartella); } catch (_) {}
  const prendi = (nomi) => Object.fromEntries(nomi.map((n) => [n, path.join(cartella, n)]));
  if (numerata) {
    const [, testa, cifre, coda] = numerata;
    const n = (i) => `${testa}${String(i).padStart(cifre.length, '0')}${coda}`;
    const ci = new Map(altri.map((a) => [a.toLowerCase(), a]));
    const numeri = altri.map((a) => a.match(NUMERATE[coda ? 0 : 1])).filter((m) => m && m[1].toLowerCase() === testa.toLowerCase()).map((m) => Number(m[2]));
    const ultimo = Math.max(1, ...numeri);
    const presenti = [];
    let manca = '';
    for (let i = 1; i <= ultimo; i++) { const a = ci.get(n(i).toLowerCase()); if (a) presenti.push(a); else if (!manca) manca = n(i); }
    return { primo: ci.get(n(1).toLowerCase()) || n(1), sorgenti: prendi(presenti), manca, prossima: n(ultimo + 1) };
  }
  const testa = (vecchia ? vecchia[1] : `${nome.replace(/\.[^.]*$/, '')}.`).toLowerCase();
  const delle = altri.filter((a) => a.toLowerCase().startsWith(testa) && (VECCHIE.test(a) || a === nome || /^(rar|zip)$/i.test(a.slice(testa.length))));
  const primo = delle.find((a) => (vecchia ? /\.(rar|zip)$/i.test(a) : a === nome));
  if (!primo) return vecchia ? { primo: `${testa}rar`, sorgenti: {}, manca: `${testa}rar` } : solo;
  return { primo, sorgenti: prendi([...new Set([primo, ...delle.filter((a) => VECCHIE.test(a))])]), manca: '' };
}

// A un terminale 7-Zip scrive «_» al posto dei segni di controllo, e un nome mascherato nell'elenco non è più quello che si
// estrae. L'uscita smette di dirsi un terminale, ma le righe le compone ancora lui: i nomi non UTF-8 restano gli stessi.
function nonTerminale(uscita) {
  const { tty } = uscita;
  const svuota = () => tty.ops.fsync(tty);
  uscita.tty = null;
  uscita.stream_ops = { ...uscita.stream_ops, close: svuota, fsync: svuota,
    write: (_s, buf, da, quanti) => { for (let i = 0; i < quanti; i++) tty.ops.put_char(tty, buf[da + i]); return quanti; } };
}

async function esegui(argomenti, { sorgenti, esce = () => { throw new Error('sola lettura'); }, limite = 0, avanza = null, elenco = null }) {
  const Crea = require('filo-7-zip');
  const wasm = await compilato();
  const righe = [];
  const errori = [];
  const fuori = aRighe(righe);
  const male = aRighe(errori);
  const M = await Crea({
    stdout: fuori.scrivi,
    stderr: male.scrivi,
    stdin: () => null,
    instantiateWasm: (importi, fatto) => { WebAssembly.instantiate(wasm, importi).then((i) => fatto(i, wasm)); return {}; },
  });
  const { FS } = M;
  let radice = null;
  FS.mkdir('/a');
  const tipo = fileSystem(FS, { sorgenti, esce, limite, avanza });
  FS.mount({ ...tipo, mount: () => { radice = tipo.mount(); return radice; } }, {}, '/a');
  if (elenco) FS.writeFile('/elenco.txt', elenco.join('\n'));
  let codice = 0;
  let grande = false;
  const uscita = process.exitCode;
  try { codice = M.callMain(argomenti) || 0; } catch (e) {
    if (e instanceof TroppoGrande) grande = true;
    else if (e && typeof e.status === 'number') codice = e.status;
    else { codice = 2; errori.push(String((e && e.message) || e)); }
  }
  process.exitCode = uscita;
  fuori.finisci();
  male.finisci();
  const chiudi = (n) => {
    if (n.fd != null) { try { fs.closeSync(n.fd); } catch (_) {} }
    for (const f of n.figli ? n.figli.values() : []) chiudi(f);
  };
  chiudi(radice);
  return { codice, grande, righe, testo: [...righe, ...errori].join('\n'), radice };
}

const comuni = (password) => ['-y', '-bd', '-sccUTF-8', '-scsUTF-8', '-spd', `-p${password || ''}`];

// Perché 7-Zip non ha letto l'archivio, dal suo testo. null: l'ha letto.
function motivoDa({ codice, testo }, password) {
  if (/Wrong password|Cannot open encrypted archive|password is incorrect/i.test(testo)) return password ? 'password_sbagliata' : 'password';
  const manca = testo.match(/Missing volume\s*:?\s*(\S.*)?/i);
  if (manca) return 'parti';
  if (codice >= 2 && /(Can ?not|Can't) open (the file )?as( \[?\w+\]?)? ?archive|Is not archive/i.test(testo)) return 'rovinato';
  return null;
}
const parteMancante = (testo) => ((testo.match(/Missing volume\s*:?\s*(\S.*)/i) || [])[1] || '').split('/').pop().trim();
// Un archivio numerato che non si legge è quasi sempre uno a cui manca un pezzo: 7-Zip dice solo «non è un archivio».
function perche(r, p, password) {
  const motivo = motivoDa(r, password) || 'rovinato';
  if (motivo === 'parti') return { ok: false, motivo, parte: parteMancante(r.testo) || p.manca || p.prossima || '' };
  if (motivo === 'rovinato' && p.prossima) return { ok: false, motivo: 'parti', parte: p.manca || p.prossima };
  return { ok: false, motivo };
}

function voceDa(blocco) {
  const v = {};
  for (const r of blocco) {
    const i = r.indexOf(' = ');
    if (i > 0) { const k = r.slice(0, i); if (!(k in v)) v[k] = r.slice(i + 3); } else if (r.endsWith(' =')) v[r.slice(0, -2)] = '';
  }
  return v;
}

/**
 * L'elenco delle voci. { ok, tipo, voci: [{ nome, cartella, byte, quando, cifrato }], collegamenti: [nome] } o
 * { ok: false, motivo, parte? }. I collegamenti non si estraggono (vedi symlink): chi estrae lo dice.
 */
async function elenca(file, { password = '' } = {}) {
  const p = parti(file);
  if (p.manca && !p.sorgenti[p.primo]) return { ok: false, motivo: 'parti', parte: p.manca };
  const r = await esegui(['l', '-slt', ...comuni(password), '--', `/a/in/${p.primo}`], { sorgenti: p.sorgenti });
  const inizio = r.righe.indexOf('----------');
  const motivo = motivoDa(r, password);
  if (inizio < 0) return perche(r, p, password);
  const testa = voceDa(r.righe.slice(0, inizio));
  const voci = [];
  const collegamenti = [];
  let blocco = [];
  const chiudi = () => {
    if (blocco.length && blocco[0].startsWith('Path = ')) {
      const v = voceDa(blocco);
      if (v.Path && (v['Symbolic Link'] || v['Hard Link'] || /(^|\s)l[rwx-]{9}/.test(v.Attributes || ''))) collegamenti.push(v.Path);
      else if (v.Path) {
        voci.push({ nome: v.Path, cartella: v.Folder === '+' || /^D/.test(v.Attributes || ''), byte: v.Size === '' || v.Size == null ? null : Number(v.Size),
          quando: v.Modified ? Date.parse(v.Modified.slice(0, 19).replace(' ', 'T')) || 0 : 0, cifrato: v.Encrypted === '+' });
      }
    }
    blocco = [];
  };
  for (const riga of r.righe.slice(inizio + 1)) { if (riga === '') chiudi(); else blocco.push(riga); }
  chiudi();
  return { ok: true, tipo: testa.Type || '', voci, collegamenti, danneggiato: r.codice !== 0, ...(motivo === 'parti' ? { parte: parteMancante(r.testo) || '?' } : {}) };
}

/**
 * Estrae in `deposito` (vuoto, di chi chiama) le voci nominate, o tutte. I file si chiamano come il loro numero.
 * → { ok, file: [{ nome, pezzo, byte, quando }], cartelle: [nome] } o { ok: false, motivo }. Una voce rovinata manca da
 * `file`: chi chiama la trova per differenza con ciò che ha chiesto.
 */
async function estrai(file, { nomi = null, deposito, password = '', limite, avanza = null }) {
  const p = parti(file);
  const r = await esegui([
    'x', ...comuni(password), '-o/a/out', ...(nomi ? ['-i@/elenco.txt'] : []), '--', `/a/in/${p.primo}`,
  ], { sorgenti: p.sorgenti, esce: (n) => fs.openSync(path.join(deposito, String(n)), 'w+', 0o600), limite, avanza, elenco: nomi });
  if (r.grande) return { ok: false, motivo: 'grande' };
  const falliti = new Set([...r.testo.matchAll(/^ERROR: (?:[^:\n]*: )?(.+?)\s*$/gm)].map((m) => m[1]));
  const file2 = [];
  const cartelle = [];
  (function scendi(n, dove) {
    for (const [nome, f] of n.figli) {
      const intero = dove ? `${dove}/${nome}` : nome;
      if (f.figli) { cartelle.push(intero); scendi(f, intero); } else file2.push({ nome: intero, pezzo: f.pezzo, byte: f.byte, quando: f.quando });
    }
  })(r.radice.figli.get('out'), '');
  const buoni = file2.filter((f) => !falliti.has(f.nome));
  const motivo = motivoDa(r, password);
  if (!buoni.length && (motivo || falliti.size)) return perche(r, p, password);
  return { ok: true, file: buoni, cartelle };
}

module.exports = { elenca, estrai, parti };
