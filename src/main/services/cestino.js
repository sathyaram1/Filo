// Il cestino del sistema: ci mette i file e li rimette dov'erano (#1909.2). Chi può chiedere lo decidono i chiamanti
// (azioni/file.js, handlers/file.js, terminaleFiducia.js). Niente registro sul disco: i nomi resterebbero dopo che
// l'utente ha tolto la chat, quindi dov'era un file lo dice il cestino stesso, e per il resto il bottone della risposta.

'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

// Fra lo spostamento e la data scritta dal sistema passa un attimo, e su Linux la data è al secondo.
const TOLLERANZA_MS = 5000;
const TOLTI_MAX = 5000;

// Ciò che Filo ha spostato da quando è acceso: serve a «rimettilo» senza nome, e su Mac, dove il cestino non dice da
// dove viene un file.
const tolti = [];
let lotti = 0;
let ultimoLotto = 0;
const nuovoLotto = () => { lotti += 1; return lotti; };

async function numeroDelFile(p) {
  try { return String((await fsp.lstat(p, { bigint: true })).ino); } catch (_) { return ''; }
}

async function cestina(percorso, { lotto = nuovoLotto(), trashItem = null } = {}) {
  let cartella = false;
  try { cartella = (await fsp.lstat(percorso)).isDirectory(); } catch (_) {}
  const voce = { percorso, nome: path.basename(percorso), ino: await numeroDelFile(percorso), ...(cartella ? { cartella } : {}) };
  await (trashItem || ((p) => require('electron').shell.trashItem(p)))(percorso);
  voce.quando = Date.now();
  ultimoLotto = lotto;
  tolti.push({ ...voce, lotto });
  if (tolti.length > TOLTI_MAX) tolti.splice(0, tolti.length - TOLTI_MAX);
  return voce;
}

// ── Cosa c'è nel cestino: { file, originale, quando, scheda } (`scheda`: il file del sistema che dice da dove viene) ──

function daTrashinfo(testo, cima) {
  const riga = (k) => { const m = new RegExp(`^${k}=(.*)$`, 'm').exec(testo); return m ? m[1].trim() : ''; };
  let p = '';
  try { p = decodeURIComponent(riga('Path')); } catch (_) { return null; }
  if (!p) return null;
  return { originale: path.isAbsolute(p) ? p : path.join(cima, p), quando: Date.parse(riga('DeletionDate')) || 0 };
}

// Il punto dove è montato il disco di un file: lì sta il suo cestino, quando non è quello della cartella personale.
async function cimaDelDisco(p) {
  const disco = async (x) => { try { return (await fsp.stat(x)).dev; } catch (_) { return null; } };
  let dir = path.dirname(p);
  let dev = await disco(dir);
  while (dev === null && path.dirname(dir) !== dir) { dir = path.dirname(dir); dev = await disco(dir); }
  while (path.dirname(dir) !== dir && await disco(path.dirname(dir)) === dev) dir = path.dirname(dir);
  return dir;
}

async function aGruppi(lista, fai) {
  const out = [];
  for (let i = 0; i < lista.length; i += 64) out.push(...await Promise.all(lista.slice(i, i + 64).map(fai)));
  return out.filter(Boolean);
}
async function elenca(dir) { try { return await fsp.readdir(dir); } catch (_) { return []; } }

async function vociLinux(percorsi) {
  const casa = os.homedir();
  const uid = typeof process.getuid === 'function' ? process.getuid() : 0;
  const cestini = new Map();
  for (const dati of [process.env.XDG_DATA_HOME, path.join(casa, '.local', 'share')]) if (dati) cestini.set(path.join(dati, 'Trash'), '/');
  for (const cartella of new Set(percorsi.map((p) => path.dirname(p)))) {
    const cima = await cimaDelDisco(path.join(cartella, 'x'));
    cestini.set(path.join(cima, '.Trash', String(uid)), cima);
    cestini.set(path.join(cima, `.Trash-${uid}`), cima);
  }
  const voci = [];
  for (const [dir, cima] of cestini) {
    const schede = (await elenca(path.join(dir, 'info'))).filter((n) => n.endsWith('.trashinfo'));
    voci.push(...await aGruppi(schede, async (n) => {
      const scheda = path.join(dir, 'info', n);
      try {
        const d = daTrashinfo(await fsp.readFile(scheda, 'utf8'), cima);
        return d && { ...d, file: path.join(dir, 'files', n.slice(0, -'.trashinfo'.length)), scheda };
      } catch (_) { return null; }
    }));
  }
  return voci;
}

// `$I…` del cestino di Windows: versione, peso, data (FILETIME), percorso; dalla versione 2 il percorso ha la sua misura.
function daSchedaWindows(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 28) return null;
  const versione = Number(buf.readBigUInt64LE(0));
  if (versione !== 1 && versione !== 2) return null;
  const da = versione === 2 ? 28 : 24;
  const fino = versione === 2 ? da + buf.readUInt32LE(24) * 2 : buf.length;
  const originale = buf.toString('utf16le', da, Math.min(fino, buf.length)).split('\u0000')[0];
  if (!originale) return null;
  return { originale, quando: Number(buf.readBigUInt64LE(16) / 10000n) - 11644473600000 };
}

async function vociWindows(cestini) {
  const voci = [];
  for (const cestino of cestini) {
    // Una cartella per ogni persona del computer: quelle degli altri non si aprono, e l'elenco torna vuoto.
    for (const persona of await elenca(cestino)) {
      const dir = path.join(cestino, persona);
      const schede = (await elenca(dir)).filter((n) => /^\$I/i.test(n));
      voci.push(...await aGruppi(schede, async (n) => {
        const scheda = path.join(dir, n);
        try {
          const d = daSchedaWindows(await fsp.readFile(scheda));
          return d && { ...d, file: path.join(dir, `$R${n.slice(2)}`), scheda };
        } catch (_) { return null; }
      }));
    }
  }
  return voci;
}

// Su Mac una voce non dice da dove viene, e senza l'accesso completo al disco l'elenco è vuoto: allora c'è il Finder.
async function vociMac() {
  const dir = path.join(os.homedir(), '.Trash');
  return (await elenca(dir)).map((n) => ({ file: path.join(dir, n), originale: '', quando: 0, scheda: '' }));
}

async function vociDelCestino(percorsi) {
  if (process.platform === 'win32') {
    const radici = new Set([os.homedir(), ...percorsi].map((p) => path.parse(p).root.toUpperCase()).filter((r) => /^[A-Z]:/.test(r)));
    return vociWindows([...radici].map((r) => path.join(r, '$Recycle.Bin')));
  }
  return process.platform === 'darwin' ? vociMac() : vociLinux(percorsi);
}

// ── Il cestino del Mac visto dal Finder ─────────────────────────────────────
// macOS non fa aprire ~/.Trash a chi non ha l'accesso completo al disco; il Finder sì. Lo script è fisso e i nomi
// stanno nell'ambiente (patterns/il-computer-si-comanda-con-script-fissi.md).
const JXA_CESTINO = String.raw`ObjC.import('Foundation');
function run() {
  var ambiente = $.NSProcessInfo.processInfo.environment;
  function parametro(k) { var v = ambiente.objectForKey(k); return v.isNil() ? '' : ObjC.unwrap(v); }
  try {
    var finder = Application('Finder');
    var voci = finder.trash.items;
    var nomi = voci.name();
    var nome = parametro('FILO_CESTINO_NOME');
    if (!nome) return JSON.stringify({ nomi: nomi });
    var i = nomi.indexOf(nome);
    if (i < 0) return JSON.stringify({ errore: 'manca' });
    finder.move(voci[i], { to: Path(parametro('FILO_CESTINO_DOVE')) });
    return JSON.stringify({ ok: true });
  } catch (e) {
    return JSON.stringify({ errore: e && e.errorNumber === -1743 ? 'permesso' : 'eccezione', dettaglio: String((e && e.message) || e) });
  }
}
`;
function finder(ambiente = {}) {
  return new Promise((risolvi) => {
    require('node:child_process').execFile('osascript', ['-l', 'JavaScript', '-e', JXA_CESTINO],
      { env: { ...process.env, ...ambiente }, timeout: 120000, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }, (err, stdout) => {
        let r = null;
        try { r = JSON.parse(String(stdout || '').trim()); } catch (_) { r = null; }
        risolvi(r || { errore: 'eccezione', dettaglio: String((err && err.message) || '') });
      });
  });
}
// Un nome già preso nel cestino del Mac riceve l'ora in coda («foto 10.32.05.jpg»): fra i simili vale quello con l'ora
// di questo spostamento, poi il nome esatto.
function scegliSulMac(nomi, { nome, quando = 0 }) {
  const { name: base, ext } = path.parse(nome);
  const conLOra = (n) => {
    if (!quando || !n.startsWith(`${base} `) || !n.endsWith(ext)) return false;
    const m = /^(\d{1,2})[.:](\d{2})[.:](\d{2})(?:\D.*)?$/.exec(n.slice(base.length + 1, n.length - ext.length));
    if (!m) return false;
    return [-2, -1, 0, 1, 2].some((s) => {
      const d = new Date(quando + s * 1000);
      return d.getHours() % 12 === Number(m[1]) % 12 && d.getMinutes() === Number(m[2]) && d.getSeconds() === Number(m[3]);
    });
  };
  return nomi.find(conLOra) || nomi.find((n) => n.normalize('NFC') === nome.normalize('NFC')) || '';
}

const PERCHE = {
  manca: 'non è più nel cestino: è già stato rimesso, o il cestino è stato svuotato',
  permesso: 'il Mac non lascia che Filo apra il cestino: rimettilo dal Cestino, col tasto destro, oppure accendi Filo in Impostazioni di sistema, Privacy e sicurezza, Automazione',
};

// ── Rimettere ───────────────────────────────────────────────────────────────

const senzaMaiuscole = process.platform === 'win32' || process.platform === 'darwin';
const comeIlDisco = (p) => (senzaMaiuscole ? String(p).toLowerCase() : String(p));
const stessoPercorso = (a, b) => comeIlDisco(path.normalize(a)) === comeIlDisco(path.normalize(b));

// Il numero di un file cancellato passa al prossimo che nasce: chi è nato dopo lo spostamento è un altro file.
async function eLui(p, f) {
  try {
    const s = await fsp.lstat(p, { bigint: true });
    return !!f.ino && String(s.ino) === f.ino && (!f.quando || Number(s.birthtimeMs) <= f.quando);
  } catch (_) { return false; }
}

// La stessa cosa può essere stata tolta due volte dallo stesso posto: decide il numero del file sul disco, che lo
// spostamento non cambia, poi la data. Senza né l'uno né l'altra vale l'ultima tolta.
async function trovaVoce(voci, f) {
  const candidate = voci.filter((v) => (v.originale ? stessoPercorso(v.originale, f.percorso)
    : path.basename(v.file).startsWith(path.parse(f.nome).name)));
  if (f.ino) {
    for (const v of candidate) if (await numeroDelFile(v.file) === f.ino) return v;
  }
  const conPosto = candidate.filter((v) => v.originale).sort((a, b) => b.quando - a.quando);
  if (!f.quando) return conPosto[0] || null;
  return conPosto.find((v) => Math.abs(v.quando - f.quando) <= TOLLERANZA_MS) || null;
}

async function rimettiUno(f, voci) {
  const dir = path.dirname(f.percorso);
  const NomiFile = require('./nomiFile');
  const voce = await trovaVoce(voci, f);
  let da = voce ? voce.file : '';
  let appoggio = '';
  try {
    if (da) { try { await fsp.lstat(da); } catch (_) { da = ''; } }
    // Già rimesso da un'altra strada (la chat, il cestino del sistema): il file è lì, ed è lui.
    if (!da && f.ino && await numeroDelFile(f.percorso) === f.ino) return { ok: true, gia: true, percorso: f.percorso, nome: f.nome };
    if (!da && process.platform === 'darwin') {
      const e = await finder();
      if (e.errore === 'permesso') return { ok: false, nome: f.nome, perche: PERCHE.permesso };
      const nome = scegliSulMac(Array.isArray(e.nomi) ? e.nomi : [], f);
      if (nome) {
        await fsp.mkdir(dir, { recursive: true });
        appoggio = await fsp.mkdtemp(path.join(dir, '.filo-rimetti-'));
        await finder({ FILO_CESTINO_NOME: nome, FILO_CESTINO_DOVE: appoggio });
        const arrivati = await elenca(appoggio);
        if (arrivati.length) da = path.join(appoggio, arrivati[0]);
      }
    }
    if (!da) return { ok: false, nome: f.nome, perche: PERCHE.manca };
    const cartella = (await fsp.lstat(da)).isDirectory();
    await fsp.mkdir(dir, { recursive: true });
    const r = await NomiFile.spostaLibero(da, dir, f.nome, { cartella });
    if (!r.ok) return { ok: false, nome: f.nome, perche: require('./porteUscita').motivoNonEliminato(r.causa) };
    if (voce) {
      voci.splice(voci.indexOf(voce), 1);
      if (voce.scheda) { try { await fsp.unlink(voce.scheda); } catch (_) {} }
    }
    return { ok: true, percorso: r.a, nome: r.nome, ...(r.nome !== f.nome ? { cambiato: f.nome } : {}) };
  } catch (e) {
    return { ok: false, nome: f.nome, perche: require('./porteUscita').motivoNonEliminato(e) };
  } finally {
    // Solo vuota: se il file è rimasto lì dentro, la cartella resta con lui.
    if (appoggio) { try { await fsp.rmdir(appoggio); } catch (_) {} }
  }
}

// `file`: [{ percorso, nome, ino, quando }], come li dà `cestina`. Il cestino si legge una volta per tutti.
async function rimetti(file, { voci = null } = {}) {
  const lette = voci || await vociDelCestino(file.map((f) => f.percorso));
  const esiti = [];
  for (const f of file) {
    const r = await rimettiUno({ ...f, nome: path.basename(f.percorso) }, lette);
    if (r.ok) {
      for (let i = tolti.length - 1; i >= 0; i--) {
        const t = tolti[i];
        if (stessoPercorso(t.percorso, f.percorso) && (!f.ino || !t.ino || t.ino === f.ino)) { tolti.splice(i, 1); break; }
      }
    }
    esiti.push(r);
  }
  return esiti;
}

const piega = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Quali file intende chi li nomina a parole: il percorso, il nome, il nome senza estensione, e per quelli tolti da Filo
// anche un pezzo di nome. Senza nomi, tutto ciò che Filo ha tolto l'ultima volta. `altri`: nomi con più di un file.
async function cerca(chiesti, { voci = null } = {}) {
  // Rimessa quella, un secondo «rimettilo» non risale a una cancellazione più vecchia che nessuno ha nominato.
  if (!chiesti.length) return { file: tolti.filter((t) => t.lotto === ultimoLotto), mancanti: [], altri: [] };
  const interi = chiesti.filter((x) => path.isAbsolute(x));
  const lette = voci || await vociDelCestino([...interi, ...tolti.map((t) => t.percorso)]);
  const nelCestino = [...lette.filter((v) => v.originale).map((v) => ({ percorso: v.originale, nome: path.basename(v.originale), quando: v.quando })),
    ...(process.platform === 'darwin' ? tolti : [])].sort((a, b) => b.quando - a.quando);
  const file = [];
  const mancanti = [];
  const altri = [];
  for (const x of chiesti) {
    const nome = path.basename(x);
    const n = piega(nome);
    const prove = [
      (v) => path.isAbsolute(x) && stessoPercorso(v.percorso, x),
      (v) => piega(v.nome) === n,
      (v) => piega(path.parse(v.nome).name) === n,
      (v) => n.length > 2 && piega(v.nome).includes(n) && tolti.some((t) => stessoPercorso(t.percorso, v.percorso)),
    ];
    let trovati = [];
    for (const p of prove) { trovati = nelCestino.filter(p); if (trovati.length) break; }
    if (trovati.length) {
      if (!file.includes(trovati[0])) file.push(trovati[0]);
      if (trovati.length > 1) altri.push(trovati[0].nome);
    } else if (process.platform === 'darwin' && path.isAbsolute(x)) file.push({ percorso: x, nome });
    else mancanti.push(nome);
  }
  return { file, mancanti, altri };
}

module.exports = { cestina, nuovoLotto, rimetti, cerca, PERCHE, vociWindows, daSchedaWindows, daTrashinfo, scegliSulMac };
