// I file della salute del computer (#4268): cosa si può togliere senza rischi, l'ultimo controllo sul disco subito prima,
// la custodia di trenta giorni. Niente electron né rete. Regole:
// patterns/il-modello-propone-e-il-codice-tocca-il-computer.md. Prove: tests/unit/saluteFile.test.mjs.
'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { dentro } = require('../dentroCartella');
const Copie = require('./copie');
const { pesaCartella } = require('./disco');

const S = () => globalThis.SN_SALUTE || require('../../../shared/saluteComputer.js');
const NomiFile = () => require('../nomiFile');

const GIORNO = 24 * 60 * 60 * 1000;
const idDi = (tipo, chiave) => `${tipo[0]}${crypto.createHash('sha1').update(`${tipo}|${chiave}`).digest('hex').slice(0, 10)}`;
const stat = (p) => fsp.lstat(p).catch(() => null);
const cartellaVera = async (p) => { const s = await stat(p); return !!s && s.isDirectory() && !s.isSymbolicLink(); };
// Un file che sta solo nel cloud: leggerlo lo scaricherebbe, e toglierlo lo toglierebbe ovunque.
const soloNelCloud = (s) => require('../documentiIndice').soloNelCloud(s);
// Lo spazio che manca è quello del disco della cartella home: togliere da un altro non lo libera.
const ALTRO_DISCO = 'sta su un altro disco';
const discoDiCasa = async () => { const s = await fsp.stat(os.homedir()).catch(() => null); return (x) => !!s && s.dev !== x.dev; };

// Dentro un progetto git non si tocca niente: `.git` è una cartella, o un file nei worktree.
async function inGit(p) {
  for (let d = path.dirname(path.resolve(p)); ; d = path.dirname(d)) {
    if (await stat(path.join(d, '.git'))) return true;
    if (path.dirname(d) === d) return false;
  }
}

// ── Zip già estratti ────────────────────────────────────────────────────────
// L'indice sta in fondo: di un archivio da 20 GB si legge quello. null se è cifrato, zip64, rovinato o con nomi che escono
// dalla cartella: lì non si può dire che l'estratto è uguale.
async function indiceZip(percorso) {
  const f = await fsp.open(percorso, 'r');
  try {
    const { size } = await f.stat();
    const coda = Buffer.alloc(Math.min(size, 65557));
    await f.read(coda, 0, coda.length, size - coda.length);
    let fine = coda.length - 22;
    while (fine >= 0 && coda.readUInt32LE(fine) !== 0x06054b50) fine -= 1;
    if (fine < 0) return null;
    const quante = coda.readUInt16LE(fine + 10);
    const lungo = coda.readUInt32LE(fine + 12);
    const da = coda.readUInt32LE(fine + 16);
    if (quante === 0xffff || da === 0xffffffff || lungo > 64 * 1024 * 1024 || da + lungo > size) return null;
    const b = Buffer.alloc(lungo);
    await f.read(b, 0, lungo, da);
    const voci = [];
    for (let n = 0, p = 0; n < quante; n++) {
      if (p + 46 > b.length || b.readUInt32LE(p) !== 0x02014b50) return null;
      const flag = b.readUInt16LE(p + 8);
      const crc = b.readUInt32LE(p + 16);
      const peso = b.readUInt32LE(p + 24);
      const lNome = b.readUInt16LE(p + 28);
      const nome = b.toString((flag & 0x800) ? 'utf8' : 'latin1', p + 46, p + 46 + lNome).replace(/\\/g, '/');
      p += 46 + lNome + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
      if ((flag & 1) || peso === 0xffffffff) return null;
      if (nome.startsWith('/') || /^[a-z]:/i.test(nome) || nome.includes('\0') || nome.split('/').includes('..')) return null;
      if (!nome.endsWith('/')) voci.push({ nome, peso, crc });
    }
    return voci.length ? voci : null;
  } finally { await f.close(); }
}

async function crcDi(percorso) {
  let c = 0;
  for await (const pezzo of fs.createReadStream(percorso, { highWaterMark: 1024 * 1024 })) c = zlib.crc32(pezzo, c);
  return c >>> 0;
}
// Ogni file dell'archivio c'è ancora in `base`, col suo peso e, se chiesto, col suo contenuto.
async function estrattoUguale(voci, base, { contenuto = false } = {}) {
  for (const v of voci) {
    const p = path.join(base, ...v.nome.split('/'));
    const s = await stat(p);
    if (!s || !s.isFile() || s.size !== v.peso || soloNelCloud(s)) return false;
    if (contenuto && await crcDi(p).catch(() => null) !== v.crc) return false;
  }
  return true;
}
async function doveEstratto(percorso, voci) {
  const dir = path.dirname(percorso);
  const nome = path.basename(percorso, path.extname(percorso));
  for (const base of new Set([path.join(dir, nome), path.join(dir, nome.replace(/ \(\d+\)$/, '')), dir])) {
    if (await estrattoUguale(voci, base)) return base;
  }
  return null;
}

// ── Installatori ────────────────────────────────────────────────────────────
const INUTILI = /\b(setup|install(er|azione|atore)?|bootstrapper|web|full|win(dows)?|x?(64|86|32)|x86 64|amd64|arm64|bit|msi|exe|for|the|user|machine|stable|release|v?\d[\d ]*)\b/g;
const nudo = (t) => S().piatto(t).replace(INUTILI, ' ').replace(/\s+/g, ' ').trim();
const numeri = (v) => (String(v || '').match(/\d+/g) || []).slice(0, 4).map(Number);
function versioneAlmeno(a, b) {
  const [x, y] = [numeri(a), numeri(b)];
  if (!x.length || !y.length) return false;
  for (let i = 0; i < 4; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return true;
}
const eInstallatore = (f) => /\.msi$/i.test(f.file) || (/\.exe$/i.test(f.file) && /setup|install/i.test([f.file, f.descrizione, f.originale].join(' ')));
function programmaDi(f, programmi) {
  const n = nudo(f.prodotto || '');
  if (n.length < 3) return null;
  return programmi.filter((p) => nudo(p.nome) === n).sort((a, b) => (versioneAlmeno(b.versione, a.versione) ? 1 : -1))[0] || null;
}
const ANNI_VECCHIO = 3;

// `letti`: gli .exe e .msi di Download come li descrive il sistema ({ file, prodotto, versione, descrizione, originale }).
async function installatori(cartella, letti, programmi, adesso = Date.now()) {
  const out = [];
  const altrove = await discoDiCasa();
  for (const f of letti) {
    if (!f || typeof f.file !== 'string' || path.basename(f.file) !== f.file || !eInstallatore(f)) continue;
    const percorso = path.join(cartella, f.file);
    const s = await stat(percorso);
    // Uno appena scaricato sta per essere usato.
    if (!s || !s.isFile() || soloNelCloud(s) || adesso - s.mtimeMs < GIORNO) continue;
    const p = programmaDi(f, programmi);
    const v = {
      id: idDi('installatore', percorso), tipo: 'installatore', nome: f.file, percorso, peso: s.size, mtime: s.mtimeMs,
      // Il nome scritto nel file: quello installato può essere di un'altra versione («Java 8 Update 391»).
      programma: f.prodotto || (p && p.nome) || '', versione: f.versione || '', installato: (p && p.nome) || '',
      superata: !!p && !versioneAlmeno(f.versione, p.versione),
    };
    if (altrove(s)) v.dubbio = ALTRO_DISCO;
    else if (!p) Object.assign(v, { dubbio: 'non trovo il programma installato', chiedibile: true });
    else if (!versioneAlmeno(p.versione, f.versione)) v.dubbio = 'è di una versione diversa da quella installata';
    else if (adesso - s.mtimeMs > ANNI_VECCHIO * 365 * GIORNO) v.dubbio = 'è vecchio, potrebbe non riscaricarsi più';
    out.push(v);
  }
  return out;
}

async function zip(cartella) {
  const out = [];
  const altrove = await discoDiCasa();
  for (const nome of await fsp.readdir(cartella).catch(() => [])) {
    if (!/\.zip$/i.test(nome)) continue;
    const percorso = path.join(cartella, nome);
    const s = await stat(percorso);
    if (!s || !s.isFile() || soloNelCloud(s)) continue;
    const voci = await indiceZip(percorso).catch(() => null);
    const base = voci && await doveEstratto(percorso, voci);
    if (base) out.push({ id: idDi('zip', percorso), tipo: 'zip', nome, percorso, peso: s.size, mtime: s.mtimeMs, base, ...(altrove(s) ? { dubbio: ALTRO_DISCO } : {}) });
  }
  return out;
}

// ── Temporanei e cache ──────────────────────────────────────────────────────
// Solo ciò che si riconosce come avanzo: nei temporanei finiscono anche i salvataggi di un disegno o di un testo aperto.
const AVANZI = new Set(['.tmp', '.temp', '.log', '.etl', '.dmp', '.mdmp', '.cab', '.dll', '.exe', '.msi', '.msp', '.mui', '.node', '.so', '.dylib',
  '.pyd', '.pyc', '.js', '.mjs', '.cjs', '.map', '.css', '.json', '.ini', '.pak', '.bin', '.cache', '.manifest', '.nupkg', '.ps1', '.crx', '.ico', '.wer', '.asar']);
const ETA_TEMPORANEI = 7 * GIORNO;
const TETTO_GIRO = 200000;

// Il peso di una cartella; `vale(nome, stat)` falso su un file solo la scarta tutta (null). I collegamenti non si seguono.
async function pesa(p, vale = () => true, conto = { n: 0 }) {
  const s = await stat(p);
  if (!s || s.isSymbolicLink() || ++conto.n > TETTO_GIRO) return null;
  if (!s.isDirectory()) return s.isFile() && vale(path.basename(p), s) ? s.size : null;
  let tot = 0;
  for (const nome of await fsp.readdir(p).catch(() => [])) {
    if (nome === '.git') return null;
    const x = await pesa(path.join(p, nome), vale, conto);
    if (x === null) return null;
    tot += x;
  }
  return tot;
}
// La data di modifica un installatore la copia dall'archivio: quella del cambiamento dice da quando il file è qui.
const avanzo = (adesso) => (nome, s) => adesso - Math.max(s.mtimeMs, s.ctimeMs) > ETA_TEMPORANEI
  && AVANZI.has(path.extname(nome).toLowerCase()) && !/^(~w|~\$|filo)/i.test(nome)
  && (typeof process.getuid !== 'function' || s.uid === process.getuid());

async function temporanei(cartella = os.tmpdir(), adesso = Date.now()) {
  const radice = await fsp.realpath(cartella).catch(() => null);
  if (!radice || radice === path.parse(radice).root || radice === os.homedir() || (await discoDiCasa())(await stat(radice))) return [];
  const parti = [];
  let peso = 0;
  for (const nome of await fsp.readdir(radice).catch(() => [])) {
    const p = path.join(radice, nome);
    if (/^(filo|\.)/i.test(nome)) continue;
    const x = await pesa(p, avanzo(adesso));
    if (x > 0) { parti.push(p); peso += x; }
  }
  return peso ? [{ id: idDi('temporaneo', radice), tipo: 'temporaneo', nome: 'Avanzi di installazioni e programmi chiusi', peso, radice, parti }] : [];
}

// Le cartelle che ogni programma dichiara come cache e si rifà da solo. Mai musica o film scaricati, sessioni, dati: per
// questo Spotify non c'è, e dei browser solo la cache di rete e del codice.
const CHROMIUM = ['Cache', 'Code Cache', 'GPUCache'];
const ELETTRONICO = (nome, dir, processi) => ({ programma: nome, processi, win32: CHROMIUM.map((c) => ['ROAMING', dir, c]), darwin: CHROMIUM.map((c) => ['HOME', 'Library', 'Application Support', dir, c]), linux: CHROMIUM.map((c) => ['HOME', '.config', dir, c]) });
const browser = (nome, processi, win, mac, lin) => ({
  programma: nome, processi,
  win32: CHROMIUM.map((c) => ['LOCAL', ...win, 'User Data', '*', c]),
  darwin: [['HOME', 'Library', 'Caches', ...mac, '*', 'Cache'], ['HOME', 'Library', 'Caches', ...mac, '*', 'Code Cache']],
  linux: [['HOME', '.cache', ...lin, '*', 'Cache'], ['HOME', '.cache', ...lin, '*', 'Code Cache']],
});
const CACHE_NOTE = [
  browser('Chrome', ['chrome', 'google chrome'], ['Google', 'Chrome'], ['Google', 'Chrome'], ['google-chrome']),
  browser('Edge', ['msedge', 'microsoft edge'], ['Microsoft', 'Edge'], ['Microsoft Edge'], ['microsoft-edge']),
  browser('Brave', ['brave', 'brave browser'], ['BraveSoftware', 'Brave-Browser'], ['BraveSoftware', 'Brave-Browser'], ['BraveSoftware', 'Brave-Browser']),
  { programma: 'Firefox', processi: ['firefox'], win32: [['LOCAL', 'Mozilla', 'Firefox', 'Profiles', '*', 'cache2']], darwin: [['HOME', 'Library', 'Caches', 'Firefox', 'Profiles', '*', 'cache2']], linux: [['HOME', '.cache', 'mozilla', 'firefox', '*', 'cache2']] },
  ELETTRONICO('Discord', 'discord', ['discord']),
  ELETTRONICO('Slack', 'Slack', ['slack']),
  ELETTRONICO('Visual Studio Code', 'Code', ['code', 'visual studio code']),
  { programma: 'npm', processi: ['node', 'npm'], win32: [['LOCAL', 'npm-cache', '_cacache']], darwin: [['HOME', '.npm', '_cacache']], linux: [['HOME', '.npm', '_cacache']] },
  { programma: 'pip', processi: ['python', 'python3', 'pip'], win32: [['LOCAL', 'pip', 'cache']], darwin: [['HOME', 'Library', 'Caches', 'pip']], linux: [['HOME', '.cache', 'pip']] },
];
function radici(env = process.env, casa = os.homedir()) {
  return { HOME: casa, LOCAL: env.LOCALAPPDATA || path.join(casa, 'AppData', 'Local'), ROAMING: env.APPDATA || path.join(casa, 'AppData', 'Roaming') };
}
async function espandi([radice, ...pezzi], R) {
  let qui = [R[radice]];
  for (const p of pezzi) {
    const dopo = [];
    for (const d of qui) {
      if (p !== '*') dopo.push(path.join(d, p));
      else for (const n of await fsp.readdir(d).catch(() => [])) dopo.push(path.join(d, n));
    }
    qui = dopo;
  }
  const buone = [];
  for (const d of qui) if (await cartellaVera(d)) buone.push(d);
  return buone;
}
const nomeProcesso = (t) => String(t || '').split(/[\\/]/).pop().toLowerCase().replace(/\.exe$/, '').trim();
// Un elenco vuoto è una lettura fallita, non un computer senza programmi aperti.
const aperto = (nomi, processi) => !processi.length || processi.some((x) => { const p = nomeProcesso(x); return nomi.some((n) => p === n || p.startsWith(`${n} helper`)); });
const notaDi = (v) => CACHE_NOTE.find((c) => c.programma === v.programma);

async function cache(processi, { piattaforma = process.platform, R = radici() } = {}) {
  const out = [];
  for (const c of CACHE_NOTE) {
    if (aperto(c.processi, processi)) continue;
    const parti = [];
    let peso = 0;
    for (const dove of c[piattaforma] || []) for (const d of await espandi(dove, R)) {
      const x = await pesa(d);
      if (x > 0) { parti.push(d); peso += x; }
    }
    if (peso > 20 * 1024 * 1024) out.push({ id: idDi('cache', c.programma), tipo: 'cache', nome: c.programma, programma: c.programma, peso, parti });
  }
  return out;
}

// Le cartelle che l'elenco di sopra spiega già.
const cartelleCache = async (R = radici()) => (await Promise.all(CACHE_NOTE.flatMap((c) => c[process.platform] || []).map((d) => espandi(d, R)))).flat();

// ── L'ultimo controllo, e il gesto ──────────────────────────────────────────
// Il piano può essere di ore o di giorni prima: qui si riguarda il disco, voce per voce. '' se si può, o la causa.
const PESANTI = new Set(['disco', 'modello', 'resto']);
async function ricontrolla(v, { processi = [], programmi = null, adesso = Date.now() } = {}) {
  if (v.tipo === 'doppi') return '';
  if (PESANTI.has(v.tipo)) {
    const x = await pesaCartella(v.percorso);
    return x && Math.round(x.m) === Math.round(v.m) && !(await inGit(v.percorso)) ? '' : 'cambiato';
  }
  if (v.tipo === 'cache') return !notaDi(v) ? 'cambiato' : aperto(notaDi(v).processi, processi) ? 'aperto' : '';
  if (v.tipo === 'temporaneo') return '';
  if (!(v.tipo === 'zip' ? /\.zip$/i : /\.(exe|msi)$/i).test(v.percorso || '')) return 'cambiato';
  const s = await stat(v.percorso);
  if (!s || !s.isFile() || s.size !== v.peso || s.mtimeMs !== v.mtime) return 'cambiato';
  if (await inGit(v.percorso)) return 'cambiato';
  if (v.tipo === 'installatore') {
    if (v.confermato) return '';
    const p = programmi && programmi.find((x) => x.nome === v.installato);
    return p && versioneAlmeno(p.versione, v.versione) && adesso - s.mtimeMs < ANNI_VECCHIO * 365 * GIORNO ? '' : 'cambiato';
  }
  const voci = await indiceZip(v.percorso).catch(() => null);
  return voci && await estrattoUguale(voci, v.base, { contenuto: true }) ? '' : 'cambiato';
}
const causaDi = (e) => {
  const c = e && e.code;
  if (c === 'ENOENT') return 'cambiato';
  return c === 'EBUSY' || c === 'ETXTBSY' || (process.platform === 'win32' && (c === 'EPERM' || c === 'EACCES')) ? 'in_uso' : 'permesso';
};

// Svuota una cartella voce per voce: quella tenuta aperta da un programma resta, le altre no. → byte tolti davvero.
async function svuota(p, vale) {
  let tolti = 0;
  let causa = '';
  for (const nome of await fsp.readdir(p).catch(() => [])) {
    const x = path.join(p, nome);
    const s = await stat(x);
    if (!s) continue;
    const peso = s.isSymbolicLink() ? 0 : await pesa(x, vale);
    if (peso === null) continue;
    try { await fsp.rm(x, { recursive: true }); tolti += peso; } catch (e) { causa = causaDi(e); }
  }
  return { tolti, causa };
}

async function togli(v, { dir, adesso = Date.now(), ...resto } = {}) {
  const no = await ricontrolla(v, { ...resto, adesso });
  if (no) return { ok: false, causa: no };
  try {
    if (v.tipo === 'doppi') {
      const r = await Copie.custodisci({ insiemi: v.insiemi, adesso, scade: adesso + S().GIORNI_CUSTODIA * GIORNO }, { dir, inGit });
      return r ? { ok: true, peso: r.peso, custodia: r.id, lasciati: r.lasciati, quante: r.quante } : { ok: false, causa: 'cambiato' };
    }
    if (v.tipo === 'cache' || v.tipo === 'temporaneo') {
      let tolti = 0;
      let causa = '';
      // L'elenco delle cartelle si rifà da quello noto: il piano salvato dice quali, non dove.
      const note = v.tipo === 'cache' ? (await Promise.all((notaDi(v)[process.platform] || []).map((d) => espandi(d, resto.R || radici())))).flat() : [];
      for (const p of v.parti || []) {
        if (v.tipo === 'cache') {
          if (!note.includes(p)) continue;
          const r = await svuota(p);
          tolti += r.tolti;
          causa = causa || r.causa;
        } else if (dentro(v.radice, p, { stretto: true })) {
          const x = await pesa(p, avanzo(adesso));
          if (x === null) { causa = causa || 'cambiato'; continue; }
          // Prima il nome nuovo: Windows lo rifiuta se un file lì dentro è aperto, e così non si cancella mai a metà.
          // A caso, perché `rename` sovrascrive in silenzio un file che si chiama già così.
          const via = path.join(path.dirname(p), `${crypto.randomUUID()}.tmp`);
          try {
            await fsp.rename(p, via);
            await fsp.rm(via, { recursive: true });
            tolti += x;
          } catch (e) { causa = causa || causaDi(e); }
        }
      }
      return tolti ? { ok: true, peso: tolti } : { ok: false, causa: causa || 'cambiato' };
    }
    if (v.subito && v.tipo === 'installatore') { await fsp.rm(v.percorso); return { ok: true, peso: v.peso }; }
    return { ok: true, peso: v.peso, custodia: await custodisci(v, { dir, adesso }) };
  } catch (e) { return { ok: false, causa: causaDi(e) }; }
}

// ── La custodia ─────────────────────────────────────────────────────────────
// Una cartella per file, con accanto la sua scheda: si rimette anche se lo stato di Filo si perde.
async function custodisci(v, { dir, adesso }) {
  const id = crypto.randomUUID();
  const qui = path.join(dir, id);
  await fsp.mkdir(qui, { recursive: true });
  const scheda = { id, tipo: v.tipo, nome: v.nome, percorso: v.percorso, peso: v.peso, programma: v.programma || '', base: v.base || '', ts: adesso, scade: adesso + S().GIORNI_CUSTODIA * GIORNO, file: path.join(qui, v.nome) };
  const scrivi = () => fsp.writeFile(path.join(qui, 'scheda.json'), JSON.stringify(scheda));
  try {
    await scrivi();
    try { await fsp.rename(v.percorso, scheda.file); } catch (e) {
      if (!e || e.code !== 'EXDEV') throw e;
      // Su un altro disco il file resta lì, in una cartella accanto: copiarlo di qua occuperebbe lo spazio due volte.
      const la = path.join(path.dirname(v.percorso), '.filo-custodia', id);
      await fsp.mkdir(la, { recursive: true });
      scheda.file = path.join(la, v.nome);
      await scrivi();
      await fsp.rename(v.percorso, scheda.file);
    }
  } catch (e) { await fsp.rm(qui, { recursive: true, force: true }).catch(() => {}); throw e; }
  return id;
}
async function custoditi(dir) {
  const out = [];
  for (const id of await fsp.readdir(dir).catch(() => [])) {
    try {
      const s = JSON.parse(await fsp.readFile(path.join(dir, id, 'scheda.json'), 'utf8'));
      if (s && s.id === id && typeof s.file === 'string' && typeof s.percorso === 'string' && await stat(s.file)) out.push(s);
    } catch (_) { /* una cartella senza scheda non è una voce */ }
  }
  return out.sort((a, b) => a.scade - b.scade);
}
async function libera(dir, s) {
  const accanto = path.dirname(s.file);
  await fsp.rm(path.join(dir, s.id), { recursive: true, force: true });
  if (path.basename(path.dirname(accanto)) === '.filo-custodia') {
    await fsp.rmdir(accanto).catch(() => {});
    await fsp.rmdir(path.dirname(accanto)).catch(() => {});
  }
}
// Nella cartella di prima; se il nome nel frattempo è occupato, prende un numero in coda.
async function rimetti(dir, id) {
  const s = (await custoditi(dir)).find((x) => x.id === id);
  if (!s) return { ok: false, causa: 'cambiato' };
  if (s.pezzi) {
    if (!await Copie.rimetti(s)) return { ok: false, causa: 'permesso', nome: s.nome };
    await libera(dir, s);
    return { ok: true, nome: s.nome, percorso: s.percorso, scheda: s };
  }
  await fsp.mkdir(path.dirname(s.percorso), { recursive: true }).catch(() => {});
  const r = await NomiFile().spostaLibero(s.file, path.dirname(s.percorso), s.nome, { cartella: await cartellaVera(s.file) });
  if (!r.ok) return { ok: false, causa: causaDi(r.causa), nome: s.nome };
  await libera(dir, s);
  return { ok: true, nome: r.nome, percorso: r.a, scheda: s };
}
// Elimina per davvero. Uno zip il cui estratto intanto è cambiato, o una copia rimasta sola, sono l'unico originale:
// tornano a posto. → i nomi di ciò che è tornato.
async function elimina(dir, s) {
  if (s.pezzi) {
    const r = await Copie.elimina(s);
    if (r.finita) await libera(dir, s);
    return Array(r.tornate).fill(s.nome);
  }
  if (s.tipo === 'zip') {
    const voci = await indiceZip(s.file).catch(() => null);
    if (!voci || !(await estrattoUguale(voci, s.base, { contenuto: true }))) {
      const r = await rimetti(dir, s.id);
      return r.ok ? [r.nome] : [];
    }
  }
  await fsp.rm(s.file, { force: true, recursive: true });
  await libera(dir, s);
  return [];
}
// A scadenza lo spazio si libera.
async function scaduti(dir, adesso = Date.now()) {
  const tornati = [];
  for (const s of await custoditi(dir)) {
    if (s.scade > adesso) continue;
    try { tornati.push(...await elimina(dir, s)); } catch (_) { /* in uso: si riprova al giro dopo */ }
  }
  return tornati;
}
async function eliminaSubito(dir, id) {
  const s = (await custoditi(dir)).find((x) => x.id === id);
  if (!s) return { ok: false, causa: 'cambiato' };
  try { const tornati = await elimina(dir, s); return { ok: true, tornati: tornati.length }; } catch (e) { return { ok: false, causa: causaDi(e) }; }
}

module.exports = {
  idDi, installatori, zip, temporanei, cache, cartelleCache, ricontrolla, togli, custoditi, rimetti, scaduti, eliminaSubito, radici, nomeProcesso,
  _prove: { indiceZip, estrattoUguale, versioneAlmeno, programmaDi, eInstallatore, CACHE_NOTE, inGit },
};
