// I posti dell'app File (#4486): le cartelle personali vere del sistema e i dischi attaccati adesso. Di chi è una
// cartella (un disco, il sistema, Filo) lo dice questo file, per chi la elenca e per chi ci muove dei file.
// Prove: tests/unit/cartellePosti.test.mjs.

'use strict';

const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { variabileDiProva } = require('../../variabiliDiProva');
const { dentro } = require('../dentroCartella');
const { stessoPercorso } = require('../stessoPercorso');

const POSTI = [
  { id: 'desktop', n: 'Desktop', electron: 'desktop', serie: 'scrivania' },
  { id: 'documenti', n: 'Documenti', electron: 'documents', serie: 'documenti' },
  { id: 'download', n: 'Download', electron: 'downloads', serie: 'download' },
  { id: 'immagini', n: 'Immagini', electron: 'pictures' },
  { id: 'musica', n: 'Musica', electron: 'music' },
  { id: 'video', n: 'Video', electron: 'videos' },
];
// Nelle prove le cartelle e i dischi veri di chi le lancia restano fuori: la prova dà i suoi.
const nelleProve = () => process.env.NODE_ENV === 'test' || !!variabileDiProva('FILO_USER_DATA');
const diProva = () => variabileDiProva('FILO_POSTI_DIR');

function percorsoDelPosto(x) {
  if (x.serie) { const p = require('../documentiIndice').cartellaDiSerie(x.serie); if (p || nelleProve()) return p; }
  if (x.id === 'immagini' && nelleProve() && variabileDiProva('FILO_IMMAGINI_DIR')) return path.resolve(variabileDiProva('FILO_IMMAGINI_DIR'));
  if (nelleProve()) return diProva() ? path.join(diProva(), x.n) : '';
  try { return require('electron').app.getPath(x.electron); } catch (_) { return ''; }
}

const eCartella = async (p) => { try { return !!p && (await fsp.stat(p)).isDirectory(); } catch (_) { return false; } };

async function personali() {
  const casa = os.homedir();
  const out = [];
  for (const x of POSTI) {
    const p = percorsoDelPosto(x);
    // Dove una cartella non c'è il sistema dà la casa: «Musica» che apre la casa direbbe il falso.
    if (!p || (!nelleProve() && stessoPercorso(p, casa)) || !(await eCartella(p))) continue;
    out.push({ id: x.id, n: x.n, p });
  }
  return out;
}

// ── I dischi ──

const esegui = (file, args, { timeout = 8000, env = {} } = {}) => new Promise((ok) => {
  execFile(file, args, { timeout, windowsHide: true, maxBuffer: 1024 * 1024, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C', ...env } },
    (e, out) => ok(e ? null : String(out || '')));
});
const powershell = (script, env, timeout) => esegui(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
  ['-NoProfile', '-NonInteractive', '-Command', script], { env, timeout });

const conTempo = (p, ms, riserva) => Promise.race([p, new Promise((r) => { const t = setTimeout(() => r(riserva), ms); if (t.unref) t.unref(); })]);

// PowerShell costa un secondo: lo si chiede solo quando le lettere cambiano.
let lettereDette = ''; let detteWindows = new Map();
async function dischiWindows() {
  const lettere = (await Promise.all([...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(async (l) => (await conTempo(fsp.access(`${l}:\\`).then(() => true, () => false), 1500, false) ? l : '')))).filter(Boolean);
  const chiave = lettere.join('');
  if (chiave !== lettereDette) {
    const out = await powershell('Get-CimInstance Win32_LogicalDisk | Select-Object DeviceID,VolumeName,DriveType | ConvertTo-Json -Compress');
    let r = [];
    try { r = [].concat(JSON.parse(out || '[]')); } catch (_) {}
    if (r.length) { detteWindows = new Map(r.map((d) => [String(d.DeviceID || '')[0], d])); lettereDette = chiave; }
  }
  return lettere.map((l) => {
    const d = detteWindows.get(l) || {};
    return { id: `disco-${l}`, n: d.VolumeName ? `${d.VolumeName} (${l}:)` : `Disco ${l}:`, p: `${l}:\\`, tipo: Number(d.DriveType) || 3, rimovibile: Number(d.DriveType) === 2 };
  }).filter((d) => d.tipo !== 4);
}

async function dischiMac() {
  const montati = await esegui('/sbin/mount', []) || '';
  const rete = new Set([...montati.matchAll(/ on (.+?) \((smbfs|afpfs|nfs|webdav|ftp)/g)].map((m) => m[1]));
  const out = [];
  for (const n of await fsp.readdir('/Volumes').catch(() => [])) {
    const p = `/Volumes/${n}`;
    if (n.startsWith('.') || rete.has(p)) continue;
    let vero = p;
    try { vero = await fsp.realpath(p); } catch (_) { continue; }
    out.push(vero === '/' ? { id: 'disco-principale', n, p: '/' } : { id: `disco-${n}`, n, p, rimovibile: true });
  }
  return out.sort((a, b) => (b.p === '/') - (a.p === '/'));
}

const scioglie = (s) => s.replace(/\\([0-7]{3})/g, (_, o) => String.fromCharCode(parseInt(o, 8)));
/** Le righe di /proc/mounts che una persona chiama dischi. PURA. */
function dischiDaMounts(testo) {
  const out = [];
  for (const riga of String(testo || '').split('\n')) {
    const [disp, dove] = riga.split(' ').map((x) => scioglie(x || ''));
    if (!dove || !disp.startsWith('/dev/') || disp.startsWith('/dev/loop')) continue;
    const esterno = /^\/(?:media|run\/media|mnt)\//.test(dove);
    if (dove !== '/' && !esterno) continue;
    if (out.some((d) => d.p === dove)) continue;
    out.push(dove === '/' ? { id: 'disco-principale', n: 'Computer', p: '/' } : { id: `disco-${dove}`, n: path.posix.basename(dove), p: dove, rimovibile: !dove.startsWith('/mnt/'), disp });
  }
  return out.sort((a, b) => (b.p === '/') - (a.p === '/'));
}
async function dischiDiProva() {
  const d = diProva() && path.join(diProva(), 'Dischi');
  if (!d) return [];
  return (await fsp.readdir(d).catch(() => [])).sort().map((n) => ({ id: `disco-${n}`, n, p: path.join(d, n), rimovibile: true }));
}

async function dischi({ spazio = true } = {}) {
  let out;
  if (nelleProve()) out = await dischiDiProva();
  else if (process.platform === 'win32') out = await dischiWindows();
  else if (process.platform === 'darwin') out = await dischiMac();
  else out = dischiDaMounts(await fsp.readFile('/proc/mounts', 'utf8').catch(() => ''));
  if (spazio) {
    await Promise.all(out.map(async (d) => {
      const s = await conTempo(fsp.statfs(d.p).catch(() => null), 1500, null);
      if (s) { d.libero = s.bavail * s.bsize; d.totale = s.blocks * s.bsize; }
    }));
  }
  return out;
}

async function posti() {
  const [p, d] = await Promise.all([personali(), dischi()]);
  return { posti: p, dischi: d.map(({ disp, tipo, ...x }) => x) };
}

// ── Dove non si entra, e dove si guarda soltanto ──

const DEL_SISTEMA = {
  win32: () => {
    const r = process.env.SystemRoot || 'C:\\Windows';
    const d = path.parse(r).root;
    return { chiuse: ['$Recycle.Bin', 'System Volume Information', 'Recovery', 'Config.Msi'].map((x) => d + x), guarda: [r, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData].filter(Boolean) };
  },
  darwin: () => ({ chiuse: ['/dev', '/private/var/vm'], guarda: ['/System', '/usr', '/bin', '/sbin', '/etc', '/private/etc', '/var', '/private/var', '/Library', '/cores'] }),
  linux: () => ({ chiuse: ['/proc', '/sys', '/dev'], guarda: ['/bin', '/boot', '/etc', '/lib', '/lib32', '/lib64', '/opt', '/root', '/sbin', '/snap', '/srv', '/usr', '/var', '/run'] }),
};
const delSistema = () => (DEL_SISTEMA[process.platform] || DEL_SISTEMA.linux)();
const sotto = (elenco, p) => elenco.some((c) => dentro(c, p));
// La casa dell'utente vale più di una cartella di sistema che la contiene (/root, una casa sotto /var).
const inCasa = (p) => dentro(os.homedir(), p, { stretto: true }) || sotto(['/var/folders', '/private/var/folders', '/run/media', os.tmpdir()], p);

/** Perché Filo non apre questa cartella: 'rete' | 'filo' | 'sistema' | ''. La rete si guarda prima di toccare il disco. */
function chiusa(p) {
  if (require('../documentRead').percorsoDiRete(p)) return 'rete';
  if (require('../datiFilo').dentro(p)) return 'filo';
  return !inCasa(p) && sotto(delSistema().chiuse, p) ? 'sistema' : '';
}
/** Perché un file non si sposta, rinomina o cestina: come `chiusa`, più le cartelle di sistema, i dischi e i posti. */
function intoccabile(p, { contenuto = false } = {}) {
  const c = chiusa(p);
  if (c) return c;
  if (!inCasa(p) && sotto(delSistema().guarda, p)) return 'sistema';
  // Metterci dentro qualcosa si può; muovere la cartella intera no.
  if (contenuto) return '';
  if (path.parse(p).root === p || dentro(p, os.homedir()) || require('../datiFilo').relazione(p) === 'antenato') return 'sistema';
  if (process.platform === 'darwin' && stessoPercorso(path.dirname(p), '/Volumes')) return 'sistema';
  return POSTI.some((x) => { const q = percorsoDelPosto(x); return q && stessoPercorso(q, p); }) ? 'posto' : '';
}

const idDelPosto = (p) => (POSTI.find((x) => { const q = percorsoDelPosto(x); return q && stessoPercorso(path.resolve(q), path.resolve(p)); }) || {}).id || '';
/** Il posto nominato a parole («i Download», «la scrivania»), o ''. */
const NOMI_A_VOCE = {
  desktop: 'desktop', scrivania: 'desktop', documenti: 'documenti', documents: 'documenti', download: 'download', downloads: 'download',
  scaricati: 'download', scaricamenti: 'download', immagini: 'immagini', foto: 'immagini', pictures: 'immagini', musica: 'musica', music: 'musica',
  video: 'video', filmati: 'video', videos: 'video', movies: 'video',
};
function postoAVoce(s) {
  const t = String(s || '').trim().toLowerCase().replace(/^(?:la |le |i |gli |il |lo |l['’])?(?:cartella |cartelle )?(?:(?:dei|degli|delle|del|di|i|gli|le|la|il) )?/, '').replace(/[.!?]+$/, '').trim();
  const id = Object.hasOwn(NOMI_A_VOCE, t) ? NOMI_A_VOCE[t] : '';
  return id ? percorsoDelPosto(POSTI.find((x) => x.id === id)) : '';
}

// ── Togliere una chiavetta ──

async function espelli(p) {
  const d = (await dischi({ spazio: false })).find((x) => stessoPercorso(x.p, p));
  if (!d || !d.rimovibile) return { ok: false, frase: 'Questo disco non si toglie da qui.' };
  if (nelleProve()) return { ok: false, frase: 'Durante le prove Filo non tocca i dischi veri.' };
  if (process.platform === 'win32') {
    await powershell('(New-Object -ComObject Shell.Application).Namespace(17).ParseName($env:FILO_SIS_DISCO).InvokeVerb("Eject"); Start-Sleep -Milliseconds 2500', { FILO_SIS_DISCO: d.p.slice(0, 2) }, 15000);
  } else if (process.platform === 'darwin') await esegui('/usr/sbin/diskutil', ['eject', d.p], { timeout: 30000 });
  else await esegui('udisksctl', ['unmount', '-b', d.disp, '--no-user-interaction'], { timeout: 30000 });
  // Lo dice il disco, non il comando: «puoi toglierla» con una copia a metà costerebbe dei file.
  const via = !(await dischi({ spazio: false })).some((x) => stessoPercorso(x.p, p));
  return via ? { ok: true, frase: `Puoi togliere «${d.n}».` } : { ok: false, frase: `«${d.n}» è ancora in uso: chiudi i file aperti da lì e riprova.` };
}

// ── Un disco che arriva o se ne va ──

const ascolti = new Set();
let giro = null; let ultimi = null;
async function controlla() {
  const ora = (await dischi({ spazio: false })).map((d) => d.p).join('\n');
  const cambiato = ultimi !== null && ora !== ultimi;
  ultimi = ora;
  if (cambiato) for (const f of ascolti) { try { f(); } catch (_) {} }
}
/** Chiama `f` quando un disco compare o scompare, finché qualcuno ascolta. → smetti() */
function ascolta(f) {
  ascolti.add(f);
  if (!giro) { ultimi = null; controlla().catch(() => {}); giro = setInterval(() => controlla().catch(() => {}), nelleProve() ? 400 : 3000); if (giro.unref) giro.unref(); }
  return () => { ascolti.delete(f); if (!ascolti.size && giro) { clearInterval(giro); giro = null; } };
}

module.exports = { POSTI, posti, personali, dischi, chiusa, intoccabile, idDelPosto, postoAVoce, percorsoDelPosto, espelli, ascolta, dischiDaMounts, nelleProve, diProva, powershell };
