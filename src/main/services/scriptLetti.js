// Il codice che un comando sta per far partire, raccolto dal disco per il secondo guardiano (#4503): i file lanciati, quelli
// che richiamano, cosa non si può leggere e un'impronta che dice se fra lettura e lancio è cambiato qualcosa.
// Quali file lancia un comando lo dice src/shared/cmdScript.js. Prove: tests/unit/scriptGuardati.test.mjs.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { dentro: dentroCartella } = require('./dentroCartella');

const G = () => globalThis.SN_GUARDIANO;
const C = () => globalThis.SN_CMD_CLASSIFY;

// Un token di codice vale circa tre caratteri: contarne tre tiene sotto il tetto anche il codice più fitto.
const CARATTERI_PER_TOKEN = 3;
// Oltre, un file di testo supera di certo il tetto: inutile portarlo in memoria.
const LETTI_MAX = 4 * 1024 * 1024;
// Un progetto che si richiama a catena: il tetto dei token ferma prima, questo ferma i file minuscoli.
const FILE_MAX = 400;

const ESTRANEI = /[\\/](?:node_modules|site-packages|dist-packages|\.git)[\\/]/i;
const PROGRAMMA = /\.(?:exe|com|msi|msix|appx|scr|jar|appimage|run|bin|pkg|dmg|deb|rpm|dll|so|dylib|pyc|class|wasm)$/i;

// ── I programmi installati: ci sono arrivati da un gestore o da un installatore, e seguono la regola che hanno già ──────
const SISTEMA = process.platform === 'win32'
  ? [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.ProgramData && path.join(process.env.ProgramData, 'chocolatey')]
  : ['/bin', '/sbin', '/usr', '/opt', '/snap', '/nix', '/Applications', '/System', '/Library', '/home/linuxbrew'];
const IN_CASA = ['.cargo/bin', '.local/bin', '.nvm', '.volta', '.asdf', '.pyenv', '.rbenv', '.bun/bin', '.deno/bin', 'go/bin', 'miniconda3', 'anaconda3', 'Applications',
  ...(process.platform === 'win32' ? ['AppData/Roaming/npm', 'AppData/Local/Programs', 'AppData/Local/Microsoft/WinGet', 'AppData/Local/Microsoft/WindowsApps', 'scoop'] : [])];
const DEL_GESTORE = /[\\/](?:node_modules[\\/]\.bin|\.?venv[\\/](?:bin|Scripts))[\\/][^\\/]+$/i;

const chiave = (p, perimetro) => (perimetro.maiuscole ? path.resolve(p).toLowerCase() : path.resolve(p));
const dentro = (p, dir, perimetro) => !!dir && dentroCartella(chiave(dir, perimetro), chiave(p, perimetro));

// Da chi è arrivato un file, se Filo lo sa: il sito di un clone o di uno scaricamento, 'file' se sta fra i download.
function arrivatoDa(percorso, perimetro) {
  const a = (perimetro.arrivati || []).find((x) => x && x.percorso && (x.cartella ? dentro(percorso, x.percorso, perimetro) : chiave(percorso, perimetro) === chiave(x.percorso, perimetro)));
  if (a) return String(a.autore || 'file');
  return perimetro.scaricati && dentro(percorso, perimetro.scaricati, perimetro) ? 'file' : '';
}
function installato(percorso, perimetro) {
  if (arrivatoDa(percorso, perimetro)) return false;
  if (DEL_GESTORE.test(percorso)) return true;
  const home = perimetro.home || os.homedir();
  return [...SISTEMA, ...IN_CASA.map((d) => path.join(home, d))].some((d) => d && dentro(percorso, d, perimetro));
}

// ── La lettura di un file ─────────────────────────────────────────────────────────────────────────────────────
const MACCHINA = [[0x7f, 0x45, 0x4c, 0x46], [0x4d, 0x5a], [0xcf, 0xfa, 0xed, 0xfe], [0xce, 0xfa, 0xed, 0xfe], [0xca, 0xfe, 0xba, 0xbe], [0xfe, 0xed, 0xfa, 0xcf]];
const eMacchina = (b) => MACCHINA.some((m) => m.every((v, i) => b[i] === v));

function decodifica(b) {
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return b.subarray(2).toString('utf16le');
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return Buffer.from(b.subarray(2, 2 + ((b.length - 2) & ~1))).swap16().toString('utf16le');
  if (b.includes(0)) return null;
  return b.toString('utf8').replace(/^\uFEFF/, '');
}
function impronta(percorso) {
  return new Promise((ok) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(percorso).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex'))).on('error', () => ok('illeggibile'));
  });
}

// → { percorso, somma, testo } oppure { percorso, somma, perche, token? } quando non si può leggere; null se non c'è.
async function leggiFile(percorso) {
  let st;
  try { st = await fs.promises.stat(percorso); } catch (e) { return e && (e.code === 'ENOENT' || e.code === 'ENOTDIR') ? null : { percorso, somma: 'chiuso', perche: 'ignoto' }; }
  // Il programma del Mac è una cartella.
  if (st.isDirectory()) return /\.app$/i.test(percorso) ? { percorso, somma: `cartella:${st.mtimeMs}`, perche: 'compilato' } : null;
  // Una coda con nome o un dispositivo bloccherebbe la lettura, e dà un testo diverso ogni volta.
  if (!st.isFile()) return { percorso, somma: 'speciale', perche: 'ignoto' };
  if (st.size > LETTI_MAX) {
    const inizio = Buffer.alloc(4096);
    let n = 0;
    try { const f = await fs.promises.open(percorso, 'r'); try { n = (await f.read(inizio, 0, 4096, 0)).bytesRead; } finally { await f.close(); } } catch (_) {}
    const macchina = eMacchina(inizio) || inizio.subarray(0, n).includes(0) || PROGRAMMA.test(percorso);
    return { percorso, somma: await impronta(percorso), ...(macchina ? { perche: 'compilato' } : { perche: 'lungo', token: Math.ceil(st.size / CARATTERI_PER_TOKEN) }) };
  }
  let b;
  try { b = await fs.promises.readFile(percorso); } catch (_) { return { percorso, somma: 'chiuso', perche: 'ignoto' }; }
  const somma = crypto.createHash('sha256').update(b).digest('hex');
  const testo = eMacchina(b) ? null : decodifica(b);
  return testo === null ? { percorso, somma, perche: 'compilato' } : { percorso, somma, testo };
}

// ── I file che uno script richiama ────────────────────────────────────────────────────────────────────────────
const NOMINATI = /[\w.@~+\\/-]*[\w@+-]\.(?:sh|bash|zsh|command|py|pyw|js|mjs|cjs|ts|mts|cts|tsx|jsx|rb|pl|pm|php|ps1|psm1|bat|cmd|vbs|lua|mk|exe|com|msi|scr|jar)\b/gi;
const COL_PUNTO = /(?<![\w/.\\])\.{1,2}[\\/][\w@+.\\/-]+/g;
const MODULI_JS = /(?:\brequire|\bimport|\bfrom)\s*\(?\s*['"`](\.{1,2}\/[^'"`\n]+)['"`]/g;
const MODULI_PY = /^[ \t]*(?:from[ \t]+(\.*[\w.]*)[ \t]+import[ \t]+([\w, \t]+)|import[ \t]+([\w., \t]+))/gm;

const file = (p) => { try { return fs.statSync(p).isFile(); } catch (_) { return false; } };
function primoCheCe(candidati) { return candidati.find(file) || ''; }

function richiamati(f, cwd) {
  const dir = path.dirname(f.percorso);
  const out = new Set();
  let testo = f.testo;
  if (/package\.json$/i.test(f.percorso)) {
    // Delle righe di un package.json partono solo quelle dei comandi.
    try { testo = Object.values(JSON.parse(f.testo).scripts || {}).join('\n'); } catch (_) {}
  }
  const metti = (p) => { if (p && p !== f.percorso && !ESTRANEI.test(p)) out.add(p); };
  for (const [nome] of testo.matchAll(NOMINATI)) {
    // «$DIR/scripts/db.sh»: la parte prima di una barra può essere una variabile, e si prova senza.
    const pezzi = nome.replace(/\\/g, '/').split('/');
    const prove = [nome, ...pezzi.slice(1).map((_, i) => pezzi.slice(i + 1).join('/'))].filter(Boolean);
    metti(primoCheCe(prove.flatMap((n) => (path.isAbsolute(n) ? [n] : [path.resolve(dir, n), path.resolve(cwd || dir, n)]))));
  }
  for (const [nome] of testo.matchAll(COL_PUNTO)) {
    const p = primoCheCe([path.resolve(dir, nome), path.resolve(cwd || dir, nome)]);
    // Un file di dati nominato così non parte: contano un programma e uno script con la riga che dice chi lo esegue.
    if (p && !out.has(p)) {
      const b = Buffer.alloc(4);
      try { const fd = fs.openSync(p, 'r'); try { fs.readSync(fd, b, 0, 4, 0); } finally { fs.closeSync(fd); } } catch (_) { continue; }
      if (eMacchina(b) || (b[0] === 0x23 && b[1] === 0x21)) metti(p);
    }
  }
  for (const m of testo.matchAll(MODULI_JS)) {
    const base = path.resolve(dir, m[1]);
    metti(primoCheCe([base, ...['.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx'].map((e) => base + e), ...['index.js', 'index.mjs', 'index.ts'].map((n) => path.join(base, n))]));
  }
  if (/\.pyw?$/i.test(f.percorso) || /^#!.*python/.test(f.testo)) {
    for (const m of testo.matchAll(MODULI_PY)) {
      const punti = /^\.*/.exec(m[1] || '')[0].length;
      const da = punti > 1 ? path.resolve(dir, ...Array(punti - 1).fill('..')) : dir;
      const nomi = (s) => String(s || '').split(',').map((x) => x.trim().split(/\s+/)[0]).filter(Boolean);
      const base = (m[1] || '').slice(punti);
      const moduli = m[3] ? nomi(m[3]) : [base, ...nomi(m[2]).map((n) => [base, n].filter(Boolean).join('.'))].filter(Boolean);
      for (const n of moduli) {
        const p = path.join(da, ...n.split('.'));
        metti(primoCheCe([`${p}.py`, path.join(p, '__init__.py')]));
      }
    }
  }
  return [...out];
}

function shellDi(f) {
  if (/\.ps1$|\.psm1$/i.test(f.percorso)) return 'powershell';
  if (/\.(?:bat|cmd)$/i.test(f.percorso)) return 'cmd';
  return /\.(?:sh|bash|zsh|ksh|command)$/i.test(f.percorso) || /^#!.*\b(?:ba|z|da|k)?sh\b/.test(f.testo) ? 'bash' : '';
}

// Ciò che il comando sta per far partire, e nel perimetro cosa Filo ha potuto leggere. null se non lancia codice da un file.
// → { alVolo, file: [{ percorso, testo }], mancano: [{ percorso, perche, token }], impronta, da, suo }. `suo`: solo i comandi di un
// progetto che non è arrivato da fuori, che seguono la regola dei comandi non riconosciuti.
async function raccogli(comando, perimetro) {
  const cmd = String(comando || '').trim();
  if (!cmd || !perimetro || !C() || !C().costoDettaglio) return null;
  perimetro.esaminati = new Map();
  let d;
  try { d = C().costoDettaglio(cmd, perimetro); } catch (_) { return null; }
  const out = { alVolo: d.alVolo || '', file: [], mancano: [], impronta: '', da: '', suo: false };
  if (out.alVolo) return out;
  const radici = d.lanciati.filter((l) => !installato(l.percorso, perimetro));
  if (!radici.length) return null;
  const somme = [];
  const visti = new Set();
  const coda = radici.map((l) => l.percorso);
  const tipoDi = new Map(radici.map((l) => [l.percorso, l.tipo]));
  let token = 0;
  while (coda.length) {
    const p = coda.shift();
    if (visti.has(p)) continue;
    visti.add(p);
    const radice = tipoDi.has(p);
    if (!radice && installato(p, perimetro)) continue;
    if (visti.size > FILE_MAX) { out.mancano.push({ percorso: p, perche: 'altro_file' }); break; }
    const f = await leggiFile(p);
    if (!f) continue;
    somme.push(`${p}\n${f.somma}`);
    if (!out.da) out.da = arrivatoDa(p, perimetro);
    if (f.testo === undefined) {
      out.mancano.push({ percorso: p, perche: radice ? f.perche : 'altro_file', ...(f.token ? { token: f.token } : {}) });
      if (radice) perimetro.esaminati.set(p, false);
      continue;
    }
    const suoi = Math.ceil(f.testo.length / CARATTERI_PER_TOKEN);
    if (token + suoi > G().MAX_TOKEN_SCRIPT) {
      out.mancano.push({ percorso: p, perche: radice ? 'lungo' : 'altro_file', token: token + suoi });
      if (radice) perimetro.esaminati.set(p, false);
      continue;
    }
    token += suoi;
    out.file.push({ percorso: p, testo: f.testo });
    if (radice) perimetro.esaminati.set(p, true);
    coda.push(...richiamati(f, perimetro.cwd));
  }
  if (!somme.length) return null;
  out.suo = radici.every((l) => l.tipo === 'manifesto') && !out.da;
  if (out.suo) out.mancano = [];
  if (!out.file.length && !out.mancano.length) return null;
  out.impronta = crypto.createHash('sha256').update(somme.join('\n')).digest('hex');
  return out;
}

// Il codice sul disco è ancora quello letto? Si rilegge tutto: anche un file richiamato, o uno comparso dopo, conta.
async function ancoraUguale(letto, comando, perimetro) {
  if (!letto || !letto.impronta) return true;
  const adesso = await raccogli(comando, perimetro);
  return !!adesso && adesso.impronta === letto.impronta;
}

// Uno script di shell che ne scarica un altro e lo esegue lo riconosce il programma, anche se a chi lo legge è sfuggito.
const neScaricaUnAltro = (letto) => !letto.suo && letto.file.some((f) => { const sh = shellDi(f); return !!sh && C().scaricaEdEsegue(f.testo, sh); });

// ── Dove Filo scarica uno script prima di leggerlo ────────────────────────────────────────────────────────────
// Una cartella che solo chi usa il computer può aprire, e che se ne va quando Filo si chiude.
let cartella = '';
function cartellaDiFilo() {
  if (cartella && fs.existsSync(cartella)) return cartella;
  cartella = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), 'filo-script-'));
  const mia = cartella;
  process.once('exit', () => { try { fs.rmSync(mia, { recursive: true, force: true }); } catch (_) {} });
  return cartella;
}

module.exports = { raccogli, ancoraUguale, neScaricaUnAltro, cartellaDiFilo, arrivatoDa };
