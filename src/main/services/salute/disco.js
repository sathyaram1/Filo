// La lettura lunga del disco (#4270): pesi per cartella, copie identiche, file grossi, file dal nome di password. Legge e
// basta, si ferma quando glielo dicono e riprende da dov'era: lo stato `st` è un oggetto che si scrive e si rilegge.
// Niente electron. Prove: tests/unit/saluteDisco.test.mjs.
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { dentro } = require('../dentroCartella');

const MB = 1024 ** 2;
const MIN_COPIA = MB;
const MIN_GROSSO = 500 * MB;
const MIN_MAPPA = 50 * MB;
const ASSAGGIO = 256 * 1024;

const stat = (p) => fsp.lstat(p).catch(() => null);
const pezzi = (p) => p.split(path.sep).filter(Boolean);
// Lo spazio che occupa davvero: un disco virtuale può dirsi da 200 GB e tenerne 30, un file solo nel cloud nessuno.
const occupa = (s) => (s.blocks == null ? s.size : s.blocks === 0 ? (s.size > 4096 ? 0 : s.size) : Math.min(s.size, s.blocks * 512));

// ── I luoghi ────────────────────────────────────────────────────────────────
/** I luoghi di questo computer. `chiesto`: l'utente è lì, e su Mac può rispondere alle domande del sistema sui permessi. */
function luoghi({ casa, env = process.env, piattaforma = process.platform, chiesto = false, escludi = [] }) {
  const in_ = (...p) => path.join(casa, ...p);
  const radice = path.parse(casa).root;
  const L = { casa, radice, piattaforma, escluse: [...escludi], saltate: [] };
  if (piattaforma === 'win32') {
    const local = env.LOCALAPPDATA || in_('AppData', 'Local');
    const roaming = env.APPDATA || in_('AppData', 'Roaming');
    L.programmi = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramData, path.join(local, 'Programs'), path.join(local, 'Packages'), local, roaming, in_('AppData', 'LocalLow')].filter(Boolean);
    L.amministratore = [env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramData].filter(Boolean);
    L.escluse.push(env.SystemRoot || path.join(radice, 'Windows'), ...['$Recycle.Bin', 'System Volume Information', 'Recovery', 'Config.Msi', '$WinREAgent'].map((n) => path.join(radice, n)));
  } else if (piattaforma === 'darwin') {
    L.programmi = [in_('Library', 'Application Support'), in_('Library', 'Caches'), in_('Library', 'Developer'), in_('Library'), '/Applications', '/Library', '/opt'];
    L.amministratore = ['/Library', '/opt', '/Applications'];
    L.escluse.push('/System', '/private', '/dev', '/Volumes', '/cores', in_('.Trash'));
    // Di notte la domanda del sistema comparirebbe a nessuno: queste si leggono solo quando l'utente lo chiede.
    if (!chiesto) {
      L.saltate = ['Desktop', 'Documents', 'Downloads', 'Pictures', 'Music', 'Movies'].map((n) => in_(n));
      L.escluse.push(...L.saltate, ...['Containers', 'Group Containers', 'Mobile Documents', 'CloudStorage', 'Mail', 'Messages', 'Safari', 'Calendars'].map((n) => in_('Library', n)));
    }
  } else {
    L.programmi = [in_('.config'), in_('.local', 'share'), in_('.cache'), in_('.var', 'app'), '/opt', '/usr', '/var', '/snap', '/lib'];
    L.amministratore = ['/opt', '/usr', '/var', '/snap', '/lib'];
    L.escluse.push('/proc', '/sys', '/dev', '/run', '/tmp', '/boot', '/lost+found', in_('.local', 'share', 'Trash'));
  }
  L.esposti = ['Desktop', 'Documents', 'Downloads', 'Scrivania', 'Documenti', 'Scaricati', 'Dropbox', 'Google Drive', 'iCloudDrive', 'Nextcloud'].map((n) => in_(n));
  for (const k of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) if (env[k]) L.esposti.push(env[k]);
  return L;
}
const baseDi = (L, p) => L.programmi.filter((b) => dentro(b, p)).sort((a, b) => b.length - a.length)[0] || '';
// 'programmi': ce lo mettono i programmi, e il nome dice quale. 'personale': tutto il resto, e il nome può dire un cliente.
function zona(L, p) {
  if (baseDi(L, p)) return 'programmi';
  if (L.piattaforma === 'win32' && dentro(path.join(L.casa, 'AppData'), p)) return 'programmi';
  return dentro(L.casa, p) && pezzi(path.relative(L.casa, p))[0]?.startsWith('.') ? 'programmi' : 'personale';
}
// Il programma a cui appartiene una cartella: «Google Chrome» per …\Local\Google\Chrome\User Data.
const CASE = new Set(['google', 'microsoft', 'adobe', 'mozilla', 'bravesoftware', 'jetbrains', 'nvidia', 'nvidia corporation', 'autodesk', 'common files', 'apple', 'steam', 'epic games']);
function nomeProgramma(L, p) {
  const b = baseDi(L, p);
  const parti = pezzi(path.relative(b || L.casa, p));
  return (CASE.has((parti[0] || '').toLowerCase()) ? parti.slice(0, 2) : parti.slice(0, 1)).join(' ').replace(/^\./, '');
}

// ── I file che contano da soli ──────────────────────────────────────────────
const DISCHI = new Set(['.vhdx', '.vhd', '.vdi', '.vmdk', '.qcow2', '.hdd', '.ova']);
const MODELLI = new Set(['.gguf', '.ggml', '.safetensors', '.ckpt', '.pth', '.onnx']);
function genere(p) {
  const est = path.extname(p).toLowerCase();
  if (DISCHI.has(est) || /^docker\.raw$/i.test(path.basename(p))) return 'disco';
  return MODELLI.has(est) || /[\\/]\.ollama[\\/]models[\\/]blobs[\\/]/.test(p) || /[\\/]models--[^\\/]+[\\/]/.test(p) ? 'modello' : '';
}
// Chi lo usa ancora da sé: lì si dice da dove recuperare lo spazio, e non si tocca niente.
function gestito(p) {
  if (/docker/i.test(p)) return 'Docker';
  if (/[\\/]LocalState[\\/]|[\\/]wsl[\\/]/i.test(p)) return 'Linux dentro Windows (WSL)';
  return /[\\/]\.ollama[\\/]/.test(p) ? 'Ollama' : '';
}
// Un modello sta in più file: la cosa da nominare è la sua cartella.
function insieme(p) {
  const m = /^(.*[\\/](?:models--[^\\/]+|\.ollama[\\/]models))[\\/]/.exec(p);
  return m ? m[1] : p;
}

// Un file di password si riconosce dal nome e basta: non si apre mai. La parola conta ovunque stia («banca password»);
// le guide che ne parlano («come cambiare la password.pdf») le toglie il secondo elenco.
const TESTI = new Set(['.txt', '.csv', '.doc', '.docx', '.xls', '.xlsx', '.odt', '.ods', '.rtf', '.md', '.json', '.pdf', '.pages', '.numbers', '']);
const CHIAVI = new Set(['.pem', '.ppk', '.p12', '.pfx']);
const parola = (...l) => new RegExp(`(?<![a-z0-9])(${l.join('|')})(?![a-zàèéìòù])`);
const CHIAVE_PRIVATA = parola('chiav[ei] privat[ae]', 'private keys?', 'priv ?key');
const PAROLA_SEGRETA = parola('passwords?', 'passwd', 'pwd', 'psw', 'passcodes?', 'credenziali', 'credentials?', '(codic[ei]|dati|chiav[ei]) (di )?(accesso|recupero|backup|sblocco)', '(recovery|backup|access|unlock) (codes?|keys?)',
  'seed phrase', 'frase (di )?(recupero|seed)', '(api|secret) keys?', 'chiav[ei] api', 'pin (del |della |delle |di )?(bancomat|carta|carte|banca|telefono|sim)');
// «login» da solo lo dicono anche le pagine e gli schermi: conta solo in testa al nome.
const LOGIN = /^(le |i |mie |miei |my |all |tutt[ei] |elenco |lista |chrome |firefox |edge |microsoft edge |google |brave )*logins?(?![a-z])/;
const GESTORE = parola('bit ?warden', '1 ?password', 'last ?pass', 'kee ?pass( ?xc)?', 'dashlane', 'nord ?pass', 'proton ?pass', 'enpass', 'robo ?form');
const ESPORTATO = parola('export(ed)?', 'esportazione', 'esportat[eo]', 'backup', 'vault', 'emergency kit');
const NON_SEGRETA = parola('reset', 'recuper(a|are|o) password', 'come', 'how', 'cambi(a|are|o)', 'change', 'policy', 'regole', 'generator', 'generatore', 'manager', 'gestore', 'guida', 'guide', 'manuale', 'test', 'esempio', 'example', 'template', 'modello', 'dimenticat[ae]', 'forgot',
  'informativa', 'modulo', 'richiesta', 'consigli', 'tips', 'best practices?', 'white ?paper', 'requisiti', 'requirements', 'tutorial', 'corso', 'lezione', 'slides?', 'security', 'strong', 'fattura', 'invoice', 'protected', 'protett[oaei]', 'encrypted', 'cifrat[oaei]', '(con|senza|with|without|no) (la )?password');
// «.key» è anche una presentazione di Keynote.
const CHIAVE_SERVER = /(^|[^a-z])(server|client|priv|private|privkey|ssl|tls|ca|root|domain|host|localhost|cert|certificate|wildcard|https?|vpn|ssh|nginx)([^a-z]|$)|\.[a-z]{2,}$/i;
function segreto(nome) {
  const est = path.extname(nome).toLowerCase();
  const base = nome.slice(0, nome.length - est.length);
  if (/^id_(rsa|dsa|ecdsa|ed25519)$/i.test(nome) || CHIAVI.has(est) || (est === '.key' && CHIAVE_SERVER.test(base))) return 'chiave';
  if (!TESTI.has(est)) return '';
  const t = base.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/[^a-zàèéìòù0-9]+/g, ' ').trim();
  const gestore = GESTORE.test(t) && (est === '.csv' || ESPORTATO.test(t));
  if (!(gestore || CHIAVE_PRIVATA.test(t) || PAROLA_SEGRETA.test(t) || (est !== '.pdf' && LOGIN.test(t))) || t.split(' ').length > 10 || NON_SEGRETA.test(t)) return '';
  if (CHIAVE_PRIVATA.test(t)) return 'chiave';
  return est === '.csv' && (gestore || LOGIN.test(t) || /password/.test(t)) ? 'esportato' : 'appunto';
}
/** I file dal nome di password nei luoghi esposti. Un giro corto, che si rifà ogni volta. */
async function segretiIn(L, { segnale = null, tetto = 20000, fondo = 4 } = {}) {
  const out = new Map();
  let visti = 0;
  const giro = async (dir, giu) => {
    const voci = await fsp.readdir(dir, { withFileTypes: true }).catch(() => []);
    if (voci.some((v) => v.name === '.git')) return;
    for (const v of voci) {
      if ((segnale && segnale.aborted) || ++visti > tetto) return;
      const p = path.join(dir, v.name);
      if (v.isFile()) { const k = segreto(v.name); if (k) out.set(p, { p, k }); } else if (v.isDirectory() && giu > 0 && v.name !== 'node_modules') await giro(p, giu - 1);
    }
  };
  for (const d of new Set(L.esposti)) if (!L.escluse.includes(d)) await giro(d, fondo);
  return [...out.values()];
}

// ── Camminare ───────────────────────────────────────────────────────────────
const PACCHI = /\.(app|photoslibrary|lrdata|lrlibrary|bundle|framework|sparsebundle|aplibrary)$/i;
// Una cartella con un programma dentro: due programmi che hanno la stessa libreria servono tutti e due. L'installatore da
// solo non lo è, e in un posto di passaggio (Download, scrivania) uno solo non dice niente di tutto il resto.
const PROGRAMMA = /\.(exe|dll|sys|ocx|so(\.[\d.]+)?|dylib|pyd|jar|x86_64)$/i;
const DI_PROGRAMMA = /^(pyvenv\.cfg|conda-meta|site-packages|node_modules|binaries|bin|lib|lib64)$/i;
const programma = (L, p, voci) => p !== L.casa && p !== L.radice && !L.esposti.includes(p)
  && voci.some((v) => DI_PROGRAMMA.test(v.name) || (v.isFile() && PROGRAMMA.test(v.name) && !/setup|instal/i.test(v.name)));
const nuovoStato = ({ copie = true, chiesto = false } = {}) => ({ v: 1, fase: 'cammina', copie, chiesto, pila: [], radici: null, letti: 0, file: 0, grandi: {}, grossi: [], mappa: {}, insiemi: [], coda: null, fatti: 0 });
const cartella = (p, sopra) => ({ p, d: 0, n: 0, m: 0, e: {}, f: null, g: sopra ? sopra.g : false, x: sopra ? sopra.x : false });
// Di che tipo è ciò che c'è dentro: bastano le estensioni più pesanti.
function somma(e, altro) {
  for (const [k, v] of Object.entries(altro)) e[k] = (e[k] || 0) + v;
  const voci = Object.entries(e);
  return voci.length > 24 ? Object.fromEntries(voci.sort((a, b) => b[1] - a[1]).slice(0, 12)) : e;
}

// Legge una cartella e la somma al suo posto solo a lettura finita: interrotta a metà, si rilegge da capo.
async function apri(q, st, L, disco, segnale) {
  const s = await stat(q.p);
  const voci = s && s.isDirectory() && s.dev === disco ? await fsp.readdir(q.p, { withFileTypes: true }).catch(() => []) : [];
  const figli = [];
  const nomi = [];
  for (const v of voci) {
    if (v.isDirectory()) { if (!L.escluse.includes(path.join(q.p, v.name))) figli.push(v.name); } else if (v.isFile()) nomi.push(v.name);
  }
  const git = q.g || voci.some((v) => v.name === '.git');
  const suo = q.x || programma(L, q.p, voci);
  const copiabile = st.copie && !git && !suo && zona(L, q.p) === 'personale' && !q.p.split(path.sep).some((x) => PACCHI.test(x));
  const t = { d: 0, n: 0, m: 0, e: {}, grandi: [], grossi: [] };
  for (let i = 0; i < nomi.length; i += 64) {
    if (segnale && segnale.aborted) return false;
    const lotto = nomi.slice(i, i + 64);
    const stati = await Promise.all(lotto.map((n) => stat(path.join(q.p, n))));
    stati.forEach((x, j) => {
      if (!x || !x.isFile()) return;
      const p = path.join(q.p, lotto[j]);
      const peso = occupa(x) / Math.max(1, x.nlink);
      t.d += peso;
      t.n += 1;
      if (x.mtimeMs > t.m) t.m = x.mtimeMs;
      // Il tipo può finire al modello: «Fattura n. Rossi» non ha un'estensione, ha un cliente.
      const est = (/^\.[a-z0-9]{1,12}$/.exec(path.extname(p).toLowerCase()) || ['senza'])[0];
      t.e[est] = (t.e[est] || 0) + peso;
      const k = peso >= MB ? genere(p) : '';
      if (k) t.grossi.push({ p, k, peso, m: x.mtimeMs, a: x.atimeMs });
      // Un collegamento allo stesso file, o un file che sta solo nel cloud, non libera niente.
      else if (copiabile && x.size >= MIN_COPIA && x.nlink <= 1 && peso > 0) t.grandi.push([x.size, p]);
    });
  }
  q.g = git;
  q.x = suo;
  q.d += t.d; q.n += t.n; q.m = Math.max(q.m, t.m); q.e = somma(q.e, t.e); q.f = figli;
  st.letti += t.d; st.file += t.n;
  st.grossi.push(...t.grossi);
  for (const [size, p] of t.grandi) (st.grandi[size] || (st.grandi[size] = [])).push(p);
  return true;
}

/** Cammina finché non ha finito (true) o finché `segnale` non lo ferma (false). `salva(st)` ogni tanto. */
async function cammina(st, { L, radici = [L.radice], segnale = null, salva = null, ogniMs = 60000, adesso = () => Date.now() }) {
  if (!st.radici) st.radici = [...radici];
  const disco = ((await stat(L.casa)) || {}).dev;
  let ultimo = adesso();
  while (st.pila.length || st.radici.length) {
    if (segnale && segnale.aborted) return false;
    if (!st.pila.length) st.pila.push(cartella(st.radici.pop(), null));
    const q = st.pila[st.pila.length - 1];
    if (!q.f) {
      if (!await apri(q, st, L, disco, segnale)) return false;
      if (salva && adesso() - ultimo > ogniMs) { ultimo = adesso(); await salva(st); }
      continue;
    }
    const nome = q.f.pop();
    if (nome !== undefined) { st.pila.push(cartella(path.join(q.p, nome), q)); continue; }
    st.pila.pop();
    const sopra = st.pila[st.pila.length - 1];
    if (sopra) { sopra.d += q.d; sopra.n += q.n; sopra.m = Math.max(sopra.m, q.m); sopra.e = somma(sopra.e, q.e); }
    if (q.d >= MIN_MAPPA) st.mappa[q.p] = { d: Math.round(q.d), n: q.n, m: Math.round(q.m), t: Object.entries(q.e).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([e]) => e).join(' '), ...(q.g ? { g: 1 } : {}) };
  }
  // I file di uno stesso modello diventano una cosa sola.
  const per = new Map();
  for (const g of st.grossi) {
    const p = insieme(g.p);
    const x = per.get(p);
    if (x) { x.peso += g.peso; x.m = Math.max(x.m, g.m); x.a = Math.max(x.a, g.a); } else per.set(p, { ...g, p });
  }
  st.grossi = [...per.values()].filter((g) => g.peso >= MIN_GROSSO);
  st.coda = Object.entries(st.grandi).filter(([, l]) => l.length > 1).map(([d, l]) => [Number(d), l]).sort((a, b) => b[0] * (b[1].length - 1) - a[0] * (a[1].length - 1));
  st.daConfrontare = st.coda.reduce((t, [d, l]) => t + d * l.length, 0);
  st.grandi = {};
  st.fase = st.copie ? 'copie' : 'fatta';
  return true;
}

// ── Le copie ────────────────────────────────────────────────────────────────
// L'impronta di tutto il contenuto, o dell'inizio. null se non si legge, o se ci si è fermati.
function impronta(p, { segnale = null, fino = Infinity } = {}) {
  return new Promise((ok) => {
    const h = crypto.createHash('sha256');
    const f = fs.createReadStream(p, { highWaterMark: MB, ...(Number.isFinite(fino) ? { end: fino - 1 } : {}) });
    f.on('data', (b) => { if (segnale && segnale.aborted) { f.destroy(); ok(null); } else h.update(b); });
    f.on('error', () => ok(null));
    f.on('end', () => ok(h.digest('hex')));
  });
}
async function raggruppa(lista, chiave) {
  const per = new Map();
  for (const x of lista) { const k = await chiave(x); if (k) { if (!per.has(k)) per.set(k, []); per.get(k).push(x); } }
  return [...per.entries()].filter(([, l]) => l.length > 1);
}
/** Uguali solo dopo averne confrontato tutto il contenuto. Ogni insieme: { d: misura, h: impronta, f: [{ p, m, c }] }. */
async function copie(st, { segnale = null, salva = null, ogniMs = 60000, adesso = () => Date.now() } = {}) {
  let ultimo = adesso();
  while (st.coda.length) {
    const [d, lista] = st.coda[0];
    const veri = [];
    for (const p of lista) { const s = await stat(p); if (s && s.isFile() && s.size === d) veri.push({ p, m: s.mtimeMs, c: s.ctimeMs }); }
    const trovati = [];
    for (const [, simili] of await raggruppa(veri, (x) => impronta(x.p, { segnale, fino: ASSAGGIO }))) {
      for (const [h, f] of await raggruppa(simili, (x) => impronta(x.p, { segnale }))) trovati.push({ d, h, f });
    }
    if (segnale && segnale.aborted) return false;
    st.coda.shift();
    st.insiemi.push(...trovati);
    st.fatti += d * lista.length;
    if (salva && adesso() - ultimo > ogniMs) { ultimo = adesso(); await salva(st); }
  }
  st.fase = 'fatta';
  return true;
}

const COPIA = /\(\d+\)|\bcopi[ae]\b|\bcopy\b|\bbackup\b|\bold\b|\bvecchi[oe]?\b/i;
const PASSAGGIO = /[\\/](downloads?|scaricati|desktop|scrivania|te?mp)([\\/]|$)/i;
const malus = (p) => (COPIA.test(p) ? 2 : 0) + (PASSAGGIO.test(p) ? 3 : 0);
// Togliere un file da qui lo toglie anche dal cloud e dagli altri dispositivi: di partenza è questa la copia che resta.
const sincronizzata = (p) => /onedrive|dropbox|google ?drive|(^|[\\/])(il mio drive|my drive)([\\/]|$)|icloud|mobile documents|cloudstorage|nextcloud/i.test(p);
const migliore = (a, b) => sincronizzata(b) - sincronizzata(a) || malus(a) - malus(b);
// Le cartelle che contengono le stesse cose, senza la coda uguale: A\DCIM\100 e B\DCIM\100 sono «A» e «B». Ci si ferma
// prima che una contenga l'altra: «Foto» e «Download\Foto» non sono la cartella dell'utente e «Download».
function radiciDi(dirs) {
  let p = dirs;
  while (p.every((x) => x.split(path.sep).length > 2 && path.basename(x) === path.basename(p[0]))) {
    const corte = p.map((x) => path.dirname(x));
    if (corte.some((a, i) => corte.some((b, j) => i !== j && dentro(a, b)))) break;
    p = corte;
  }
  return p;
}
// La cartella più precisa che le contiene tutte: è il nome che l'utente riconosce.
const comune = (dirs) => dirs.reduce((a, d) => { let x = a; while (!dentro(x, d) && path.dirname(x) !== x) x = path.dirname(x); return x; });
// Il gruppo coi suoi conti. `nomi`: di ogni radice la cartella da mostrare; `tieni`: la radice che resta.
function componi(insiemi, tieni = '') {
  const per = new Map();
  for (const s of insiemi) {
    for (const x of s.f) {
      const q = per.get(x.r) || { dirs: new Set(), m: Infinity };
      q.dirs.add(path.dirname(x.p));
      q.m = Math.min(q.m, x.m);
      per.set(x.r, q);
    }
  }
  const radici = [...per.keys()].sort();
  return {
    radici, insiemi, nomi: Object.fromEntries([...per].map(([r, q]) => [r, comune([...q.dirs])])),
    peso: insiemi.reduce((t, s) => t + s.d * (s.f.length - 1), 0), totale: insiemi.reduce((t, s) => t + s.d * s.f.length, 0),
    tieni: per.has(tieni) ? tieni : radici.slice().sort((a, b) => migliore(a, b) || per.get(a).m - per.get(b).m || a.length - b.length)[0],
  };
}
/** Migliaia di foto copiate tre volte sono una cosa sola da chiedere: gli insiemi si uniscono per cartelle. */
function gruppi(insiemi, { minimo = MIN_GROSSO } = {}) {
  const per = new Map();
  for (const s of insiemi) {
    const dirs = [...new Set(s.f.map((x) => path.dirname(x.p)))];
    const radici = radiciDi(dirs);
    const dove = new Map(dirs.map((d, i) => [d, radici[i]]));
    const chiave = [...new Set(radici)].sort().join('\n');
    if (!per.has(chiave)) per.set(chiave, []);
    per.get(chiave).push({ d: s.d, h: s.h, f: s.f.map((x) => ({ ...x, r: dove.get(path.dirname(x.p)) })) });
  }
  return [...per.values()].map((l) => componi(l)).filter((g) => g.peso >= minimo).sort((a, b) => b.peso - a.peso);
}
/** Le copie che ci sono ancora, com'erano quando si sono lette: lo stesso gruppo, uno più piccolo, o null. */
async function ancora(g) {
  const insiemi = [];
  let cambiato = false;
  for (const s of g.insiemi) {
    const f = [];
    for (const x of s.f) { const c = await stat(x.p); if (c && c.isFile() && c.size === s.d && c.mtimeMs === x.m) f.push(x); }
    if (f.length < s.f.length) cambiato = true;
    if (f.length > 1) insiemi.push({ ...s, f });
  }
  return !cambiato ? g : insiemi.length ? componi(insiemi, g.tieni) : null;
}
// Di ogni insieme, chi resta e chi se ne va: almeno uno resta sempre. `s.tieni` è quella che ha scelto l'utente.
function scelta(g) {
  return g.insiemi.map((s) => {
    const ordine = s.f.slice().sort((a, b) => (b.p === s.tieni) - (a.p === s.tieni) || (b.r === g.tieni) - (a.r === g.tieni) || migliore(a.p, b.p) || a.p.length - b.p.length);
    return { d: s.d, h: s.h, resta: ordine[0], via: ordine.slice(1) };
  });
}
/** Una per una e sempre nello stesso ordine, con l'insieme a cui appartengono. */
const copieDi = (g) => scelta(g).flatMap(({ resta }, i) => g.insiemi[i].f.map((f) => ({ s: g.insiemi[i], f, resta: f.p === resta.p })));

// ── La differenza ───────────────────────────────────────────────────────────
/** Chi è cresciuto fra due mappe: la cartella più precisa, e sopra di lei solo ciò che lei non spiega. */
function differenza(prima, dopo, { minimo = 1024 * MB } = {}) {
  const cresce = Object.entries(dopo).map(([p, v]) => ({ p, g: v.d - ((prima[p] || {}).d || 0) })).filter((x) => x.g >= minimo).sort((a, b) => b.p.length - a.p.length);
  const out = [];
  for (const x of cresce) {
    const resto = x.g - out.reduce((t, y) => t + (dentro(x.p, y.p, { stretto: true }) ? y.g : 0), 0);
    if (resto >= minimo) out.push({ p: x.p, g: resto });
  }
  return out.sort((a, b) => b.g - a.g);
}

/** Le cartelle di programmi sopra `minimo`, alla profondità in cui il nome dice qualcosa. */
function vociProgrammi(st, L, { minimo = 1024 * MB } = {}) {
  const tutte = Object.entries(st.mappa).filter(([p, v]) => v.d >= minimo && !v.g && zona(L, p) === 'programmi' && !L.programmi.some((b) => dentro(p, b)) && p !== path.join(L.casa, 'AppData'));
  const livello = (p) => pezzi(path.relative(baseDi(L, p) || L.casa, p)).length;
  const grosso = (p, v) => tutte.find(([q, w]) => dentro(p, q, { stretto: true }) && livello(q) === livello(p) + 1 && w.d >= v.d * 0.8);
  const out = [];
  for (const [p, v] of tutte.filter(([x]) => livello(x) === 1)) {
    let qui = [p, v];
    for (let n = 0; n < 2; n++) { const g = grosso(...qui); if (!g) break; qui = g; }
    const casa = CASE.has(path.basename(p).toLowerCase()) && qui[0] === p ? tutte.filter(([q]) => dentro(p, q, { stretto: true }) && livello(q) === 2) : [];
    for (const [q, w] of casa.length ? casa : [qui]) {
      if (!st.grossi.some((g) => dentro(q, g.p) && g.peso >= w.d * 0.8)) out.push({ p: q, ...w });
    }
  }
  return out.sort((a, b) => b.d - a.d);
}
// I nomi che mettono i programmi. Ogni altra cartella può portare il nome di un cliente, anche dentro un gestionale.
const TECNICA = /^\.?(app|assets?|attachments?|backups?|bin|blobs?|builds?|(code|gpu|shader|disk|web|media|http)? ?cache[sd]?( ?data)?|config|content|cookies|crash(es|pad| ?reports?)?|data(base|bases|sets)?|db|default|dist|dlls?|docs|downloads?|drivers?|dumps?|engine|extensions?|fonts|games?|images|include|indexeddb|indexes|installers?|layers|lib(s|raries|rary)?|local storage|locales?|logs?|mail|maps|media|models?|mods|music|node_modules|objects|offline|old|packages?|plugins?|profiles?|projects?|repositor(y|ies)|resources?|runtimes?|saved?|saves|savegames|scripts|sdks?|service worker|sessions?|settings|snapshots?|sounds|storage|system|te?mp|templates|textures|thumbnails|toolchains?|tools|updates?|updater|user ?data|users?|vendor|versions?|video|videos|vms?|volumes|workspaces?)$|^v?\d+(\.\d+)+$/i;
/** Le cartelle dentro una voce, per chi deve capire cos'è: i nomi tecnici, e quante sono le altre. */
async function dentroLa(p) {
  const tutte = (await fsp.readdir(p, { withFileTypes: true }).catch(() => [])).filter((v) => v.isDirectory()).map((v) => v.name);
  const nomi = tutte.filter((n) => TECNICA.test(n)).slice(0, 40);
  return { nomi, altre: tutte.length - nomi.length };
}
/** Peso e data di una cartella adesso, prima di toccarla. null se ha un progetto git o non si legge tutta. */
async function pesaCartella(p) {
  const s = await stat(p);
  if (!s) return null;
  if (s.isFile()) return { peso: occupa(s), m: s.mtimeMs };
  const out = { peso: 0, m: 0 };
  const pila = [p];
  while (pila.length) {
    const d = pila.pop();
    let voci;
    try { voci = await fsp.readdir(d, { withFileTypes: true }); } catch (_) { return null; }
    for (const v of voci) {
      if (v.name === '.git') return null;
      const q = path.join(d, v.name);
      if (v.isDirectory()) pila.push(q);
      else if (v.isFile()) { const x = await stat(q); if (x) { out.peso += occupa(x); out.m = Math.max(out.m, x.mtimeMs); } }
    }
  }
  return out;
}

// Quanto manca, in centesimi: due terzi il disco, un terzo il confronto delle copie.
function percento(st, usati) {
  if (!st || st.fase === 'fatta') return 100;
  if (st.fase === 'cammina') return Math.min(66, Math.round((usati > 0 ? st.letti / usati : 0) * 66));
  return Math.min(99, 66 + Math.round((st.daConfrontare ? st.fatti / st.daConfrontare : 1) * 33));
}

module.exports = {
  luoghi, zona, nomeProgramma, genere, gestito, segreto, segretiIn, nuovoStato, cammina, copie, impronta, gruppi, ancora, scelta, copieDi, sincronizzata, differenza, vociProgrammi, dentroLa, pesaCartella, percento,
};
