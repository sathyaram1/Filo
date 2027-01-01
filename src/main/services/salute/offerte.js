// Cosa si può aggiornare su questo computer (#4269): Windows Update e il sito NVIDIA. Legge soltanto, senza poteri; una
// fonte che non risponde manca, e di lei non si dice niente. Cosa entra nel piano lo decide src/shared/saluteSistema.js.
// Prove: tests/unit/saluteSistema.test.mjs (il resto vuole un Windows vero).
'use strict';

const { execFile } = require('node:child_process');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { leggiUscita, jsonDi, elencoPs } = require('../uscitaScript');

const SS = () => globalThis.SN_SALUTE_SISTEMA;
const S = () => globalThis.SN_SALUTE;
const WINDOWS = process.platform === 'win32';
// Cercare gli aggiornamenti su un computer fermo da mesi può durare minuti: chi aspetta davanti non li aspetta tutti.
const TEMPO_CHIESTO_MS = 75 * 1000;
const TEMPO_DA_SOLO_MS = 15 * 60 * 1000;

// Le due cose che legge anche il copione coi poteri (poteriScript.js): scritte due volte, Filo potrebbe dire «non è
// cambiato niente» di un driver appena installato.
const PS_COMUNI = String.raw`function DriverDi([string]$hw, $montati) {
  if (-not $hw) { return $null }
  foreach ($d in $montati) { if (([string]$d.DeviceID -like ($hw.Replace('[', '*') + '*')) -or (@($d.HardWareID) -contains $hw)) { return $d } }
  $null
}
function Difesa { try { $m = Get-MpComputerStatus; [bool]($m.AntivirusEnabled -and $m.RealTimeProtectionEnabled) } catch { $false } }
function DifesaPossibile {
  $v = (Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Policies\Microsoft\Windows Defender' -ErrorAction SilentlyContinue).DisableAntiSpyware
  ($v -ne 1) -and ($null -ne (Get-Service WinDefend -ErrorAction SilentlyContinue))
}
# 255 vuol dire «non si sa», e dentro ha anche il segno di «senza batteria».
function Corrente($b) {
  $c = [int]$b.BatteryChargeStatus
  if ($c -eq 255) { return $null }
  @{ batteria = (($c -band 128) -eq 0); collegata = ([string]$b.PowerLineStatus -eq 'Online'); livello = [int]($b.BatteryLifePercent * 100) }
}
function VersioneBios { ([string](Get-CimInstance Win32_BIOS -ErrorAction Stop).SMBIOSBIOSVersion).Trim() }
`;
const PS_OFFERTE = String.raw`Parte 'computer' {
  $s = Get-CimInstance Win32_ComputerSystem
  $gruppi = (& ([IO.Path]::Combine([Environment]::SystemDirectory, 'whoami.exe')) /groups /fo csv /nh) -join ' '
  @{ portatile = ([int]$s.PCSystemType -eq 2); admin = $gruppi.Contains('S-1-5-32-544') }
}
Parte 'conti' {
  $mio = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
  $altri = @(Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList' -ErrorAction Stop | Where-Object { $_.PSChildName -match '^S-1-(5-21|12-1)-' -and $_.PSChildName -ne $mio })
  @{ altri = $altri.Count }
}
Parte 'difesa' {
  $altri = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction SilentlyContinue | Where-Object { $_.displayName -notmatch 'Defender' } | ForEach-Object { @{ nome = [string]$_.displayName; attivo = (([int]$_.productState -band 0x1000) -ne 0) } })
  @{ altri = $altri; difesa = [bool](Difesa); possibile = [bool](DifesaPossibile) }
}
Parte 'apre' { @{ nome = [string](Get-ItemProperty -LiteralPath 'HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice').ProgId } }
Parte 'disco' {
  $d = Get-Partition -DriveLetter ([Environment]::SystemDirectory.Substring(0, 1)) | Get-Disk
  @{ tipo = [string](Get-PhysicalDisk | Where-Object { $_.DeviceId -eq [string]$d.Number } | Select-Object -First 1).MediaType }
}
Parte 'scheda' {
  $b = Get-CimInstance Win32_BIOS
  @{ versione = (VersioneBios); data = (Ms $b.ReleaseDate); fornitore = [string]$b.Manufacturer }
}
$montati = @()
try { $montati = @(Get-CimInstance Win32_PnPSignedDriver) } catch {}
function Montato([string]$hw) {
  $d = DriverDi $hw $montati
  if ($null -ne $d) { @{ versione = [string]$d.DriverVersion; data = (Ms $d.DriverDate); fornitore = [string]$d.DriverProviderName; inf = [string]$d.InfName } }
}
Parte 'video' {
  Elenco @(Get-CimInstance Win32_VideoController | Where-Object { [string]$_.PNPDeviceID -match '^PCI\\VEN_10DE' } | ForEach-Object { @{ nome = [string]$_.Name; hw = [string]$_.PNPDeviceID; adesso = (Montato ([string]$_.PNPDeviceID)) } })
}
function Cerca([string]$cosa) {
  $c = (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher()
  $c.ClientApplicationID = 'Filo'
  $r = $c.Search($cosa)
  if ($r.ResultCode -ne 2 -and $r.ResultCode -ne 3) { throw 'Windows Update non ha risposto' }
  $r.Updates
}
Parte 'windows' {
  $out = New-Object System.Collections.ArrayList
  foreach ($u in (Cerca "IsInstalled=0 and IsHidden=0 and Type='Software' and BrowseOnly=0")) {
    $tipi = @($u.Categories | ForEach-Object { [string]$_.CategoryID })
    $null = $out.Add(@{ uid = [string]$u.Identity.UpdateID; rev = [int]$u.Identity.RevisionNumber; kb = [string](@($u.KBArticleIDs) | Select-Object -First 1); bytes = [long]$u.MaxDownloadSize; aggiornamento = ($tipi -contains '3689bdc8-b205-4af4-8d4a-a63924c5e9d5'); chiede = [bool]$u.InstallationBehavior.CanRequestUserInput })
  }
  Elenco $out
}
# Di firmware ne arrivano tanti (il touchpad, la ricarica): quello che accende il computer è di tipo 1 nell'elenco di UEFI.
function Sistema([string]$hw) {
  if ($hw -notmatch '(\{[0-9a-fA-F-]{36}\})') { return $false }
  (Get-ItemProperty -LiteralPath ('HKLM:\HARDWARE\UEFI\ESRT\' + $matches[1]) -ErrorAction SilentlyContinue).Type -eq 1
}
Parte 'pilota' {
  $out = New-Object System.Collections.ArrayList
  foreach ($u in (Cerca "IsInstalled=0 and IsHidden=0 and Type='Driver'")) {
    $hw = [string]$u.DriverHardwareID
    $null = $out.Add(@{ uid = [string]$u.Identity.UpdateID; rev = [int]$u.Identity.RevisionNumber; classe = [string]$u.DriverClass; fornitore = [string]$u.DriverProvider; modello = [string]$u.DriverModel; titolo = [string]$u.Title; data = (Ms $u.DriverVerDate); hw = $hw; bytes = [long]$u.MaxDownloadSize; adesso = (Montato $hw); sistema = (Sistema $hw) })
  }
  Elenco $out
}
`;
const PS_CORRENTE = String.raw`Add-Type -AssemblyName System.Windows.Forms
$c = Corrente ([Windows.Forms.SystemInformation]::PowerStatus)
if ($null -ne $c) {
  Dice 'batteria' ([string][int]$c.batteria)
  Dice 'collegata' ([string][int]$c.collegata)
  Dice 'livello' ([string]$c.livello)
}
`;

const scripts = () => {
  const { PS_INIZIO } = require('../comandiSistema')._interni;
  return { offerte: PS_INIZIO + require('./lettura').PS_PARTI + PS_COMUNI + PS_OFFERTE, corrente: PS_INIZIO + PS_COMUNI + PS_CORRENTE, difesa: `${PS_INIZIO + PS_COMUNI}Dice 'difesa' ([string][int][bool](Difesa))\n` };
};
async function powershell(quale, timeoutMs) {
  const terminale = require('../terminal');
  const r = await terminale.runCommand(scripts()[quale], { shell: terminale.resolveShell('powershell'), env: { ...process.env }, timeoutMs, preludio: false, tettoUscita: 8 * 1024 * 1024 });
  return leggiUscita(r.stdout);
}

// Windows Update scrive la versione di un driver solo in fondo al titolo: «NVIDIA - Display - 32.0.15.6636».
const versioneDalTitolo = (t) => (/(?:^|[\s-])(\d+(?:\.\d+){1,3})\s*$/.exec(String(t || '')) || [])[1] || '';

/** Dalle parti lette alle offerte di saluteSistema.js. Una parte mancata resta null. */
function daWindows(u) {
  const parte = (n) => jsonDi(u.primo(n));
  const lista = (n) => { const v = parte(n); return v == null ? null : elencoPs(v) || []; };
  const id = (t, x) => `${t}-${String(x.uid).toLowerCase()}-${x.rev}`;
  const c = parte('computer') || {};
  const d = parte('difesa');
  const w = lista('windows');
  const p = lista('pilota');
  return {
    windows: w && w.map((x) => ({ ...x, id: id('w', x) })),
    driver: p && p.map((x) => ({ ...x, id: id('d', x), versione: versioneDalTitolo(x.titolo) })),
    bios: parte('scheda'), portatile: c.portatile === true, admin: typeof c.admin === 'boolean' ? c.admin : null,
    altri: (parte('conti') || { altri: null }).altri, predefinito: (parte('apre') || {}).nome || '',
    antivirus: d ? { altri: elencoPs(d.altri) || [], difesa: d.difesa === true, possibile: d.possibile === true } : {},
    pezzi: { disco: (parte('disco') || {}).tipo || '', memoria: os.totalmem() }, video: lista('video') || [], nvidia: null,
  };
}

// ── NVIDIA ──────────────────────────────────────────────────────────────────
const voci = (xml) => [...String(xml).matchAll(/<LookupValue(?=[\s>])([^>]*)>([\s\S]*?)<\/LookupValue>/g)].map((m) => ({
  padre: (/ParentID="(\d+)"/.exec(m[1]) || [])[1] || '', nome: ((/<Name>([^<]*)<\/Name>/.exec(m[2]) || [])[1] || '').trim(), id: (/<Value>(\d+)<\/Value>/.exec(m[2]) || [])[1] || '',
}));
const soloNome = (t) => S().piatto(t).replace(/^nvidia /, '');
// Windows aggiunge al nome la memoria e «with Max-Q Design»: sono la stessa scheda, e lo stesso driver.
const senzaTaglia = (t) => soloNome(t).replace(/ \d+ ?gb\b| with max q design\b| max q\b/g, '');
/** L'id che NVIDIA dà a questa scheda, della serie per portatili se il computer lo è. '' se non è sicuro. */
function prodottoNvidia(nome, portatile, serieXml, prodottiXml) {
  const mobile = new Map(voci(serieXml).map((s) => [s.id, /notebook|quadro blade/i.test(s.nome)]));
  const suoi = voci(prodottiXml).filter((p) => p.id && mobile.get(p.padre) === portatile);
  for (const come of [soloNome, senzaTaglia]) {
    const id = new Set(suoi.filter((p) => come(p.nome) === come(nome)).map((p) => p.id));
    if (id.size) return id.size === 1 ? [...id][0] : '';
  }
  return '';
}
function rispostaNvidia(r) {
  const i = r && Array.isArray(r.IDS) && r.IDS[0] && r.IDS[0].downloadInfo;
  if (!i || String(i.IsWHQL) === '0') return null;
  let quando = String(i.ReleaseDateTime || '');
  try { quando = decodeURIComponent(quando); } catch (_) { /* era già in chiaro */ }
  return { versione: String(i.Version || ''), url: String(i.DownloadURL || ''), data: Date.parse(quando) || null };
}
async function nvidia(o) {
  const v = (o.video || []).find((x) => /geforce/i.test(x.nome || ''));
  if (!v || !v.adesso || !SS().versioneNvidia(v.adesso.versione)) return null;
  const { net } = require('electron');
  const prendi = async (url) => { const r = await net.fetch(url, { signal: AbortSignal.timeout(20000), credentials: 'omit' }); if (!r.ok) throw new Error(`NVIDIA ${r.status}`); return r; };
  const elenco = async (n) => (await prendi(`https://www.nvidia.com/Download/API/lookupValueSearch.aspx?TypeID=${n}`)).text();
  const [serie, prodotti] = await Promise.all([elenco(2), elenco(3)]);
  const id = prodottoNvidia(v.nome, o.portatile, serie, prodotti);
  if (!id) return null;
  const windows = Number(os.release().split('.')[2]) >= 22000 ? 135 : 57;
  const q = new URLSearchParams({ func: 'DriverManualLookup', pfid: id, osID: windows, languageCode: 1033, isWHQL: 1, beta: 0, dltype: -1, dch: 1, sort1: 0, numberOfResults: 1 });
  const r = rispostaNvidia(await (await prendi(`https://gfwsl.geforce.com/services_toolkit/services/com/nvidia/services/AjaxDriverService.php?${q}`)).json());
  if (!r || !SS().indirizzoBuono(r.url, 'nvidia')) return null;
  const peso = await prendi(r.url).then((x) => { const n = Number(x.headers.get('content-length')) || 0; x.body.cancel().catch(() => {}); return n; }, () => 0);
  return { id: `n-${r.versione.replace(/\D/g, '')}`, ...r, bytes: peso, adesso: v.adesso, hw: v.hw, portatile: o.portatile };
}

/**
 * `chiesto`: qualcuno aspetta la risposta. `driver` false: i driver sono spenti, e a NVIDIA non si chiede niente. `prima`:
 * l'offerta NVIDIA dell'ultima volta, che vale se adesso il sito non risponde. Fuori da Windows torna null: lì gli
 * aggiornamenti li gestisce il sistema.
 */
async function leggi({ chiesto = false, driver = true, prima = null } = {}) {
  if (!WINDOWS) return null;
  const o = daWindows(await powershell('offerte', chiesto ? TEMPO_CHIESTO_MS : TEMPO_DA_SOLO_MS));
  if (driver) {
    o.nvidia = await nvidia(o).catch((e) => {
      console.warn('[Filo] salute, NVIDIA non risponde:', e?.message || e);
      const scheda = prima && o.video.find((v) => v.hw === prima.hw);
      return scheda && scheda.adesso ? { ...prima, adesso: scheda.adesso } : null;
    });
  }
  return { ...o, quando: Date.now() };
}

// ── I programmi da togliere ─────────────────────────────────────────────────
const PERSONALI = /\.(docx?|xlsx?|pptx?|odt|ods|pdf|jpe?g|png|mp[34]|mov|csv|kdbx|psd|sav)$/i;
// Nella cartella del programma immagini, suoni e manuali sono i suoi: lì contano solo documenti e archivi.
const PERSONALI_NEL_PROGRAMMA = /\.(docx?|xlsx?|odt|ods|kdbx|sav|mdb|accdb|dbf|fdb|gdb)$/i;
const elencoDi = async (d) => { try { return await fsp.readdir(d, { withFileTypes: true }); } catch (_) { return []; } };
const stessa = (a, b) => path.normalize(`${a}/`).toLowerCase() === path.normalize(`${b}/`).toLowerCase();
async function personaliIn(dir, suoi = [], fondo = 4, dentro = false) {
  const nelProgramma = dentro || suoi.some((d) => stessa(d, dir));
  for (const f of await elencoDi(dir)) {
    const p = path.join(dir, f.name);
    if (f.isDirectory()) { if (fondo > 0 && await personaliIn(p, suoi, fondo - 1, nelProgramma)) return true; }
    else if ((nelProgramma ? PERSONALI_NEL_PROGRAMMA : PERSONALI).test(f.name)) return true;
    // Le password salvate di un browser: il file c'è sempre, e vuoto non contiene indirizzi.
    else if (f.name === 'Login Data' && (await fsp.readFile(p).catch(() => Buffer.alloc(0))).includes('http')) return true;
  }
  return false;
}
const eseguibile = (t) => (/^\s*"([^"]+\.exe)"/i.exec(t || '') || /^\s*(.+?\.exe)/i.exec(t || '') || [])[1] || '';
/** Il programma tiene qualcosa dell'utente? Una sua cartella piena fra i documenti, o file personali fra i suoi dati. */
async function haDati(p, casa = os.homedir()) {
  // Windows cancella da sé la cartella di un programma dello Store, qualunque cosa ci sia.
  if (p.ramo === 'NEGOZIO') {
    const sua = path.join(casa, 'AppData', 'Local', 'Packages', p.chiave || '-');
    for (const d of ['LocalState', 'RoamingState']) if ((await elencoDi(path.join(sua, d))).length) return true;
  }
  const suoi = [p.dove, ...[p.icona, p.togli].map((t) => eseguibile(t) && path.dirname(eseguibile(t)))].map((d) => String(d || '').replace(/^"|"$/g, '')).filter((d) => d.length > 3);
  const nome = S().piatto(p.nome);
  const prima = nome.split(' ')[0];
  const sua = (d) => { const t = S().piatto(d); return t.length > 2 && (nome === t || nome.startsWith(`${t} `) || t.startsWith(`${nome} `) || (prima.length > 3 && t.split(' ')[0] === prima)); };
  for (const d of ['Documents', 'Pictures', 'Videos', 'Music', 'Saved Games', path.join('Documents', 'My Games')]) {
    for (const f of await elencoDi(path.join(casa, d))) if (f.isDirectory() && sua(f.name) && (await elencoDi(path.join(casa, d, f.name))).length) return true;
  }
  for (const d of ['Roaming', 'Local', 'LocalLow']) {
    for (const f of await elencoDi(path.join(casa, 'AppData', d))) if (f.isDirectory() && sua(f.name) && await personaliIn(path.join(casa, 'AppData', d, f.name), suoi)) return true;
  }
  // Gli archivi di un gestionale stanno nella sua cartella, e il suo disinstallatore può portarseli via.
  const dove = String(p.dove || '').replace(/^"|"$/g, '');
  return dove.length > 3 && !/^(?:program files|programmi|windows|programdata)\b/i.test(path.basename(dove)) && personaliIn(dove, suoi);
}
async function eNsis(p) {
  const exe = eseguibile(p.togli);
  if (!exe) return false;
  const f = await fsp.open(exe, 'r').catch(() => null);
  if (!f) return false;
  try { const b = Buffer.alloc(4 * 1024 * 1024); const { bytesRead } = await f.read(b, 0, b.length, 0); return b.subarray(0, bytesRead).includes('Nullsoft'); } catch (_) { return false; } finally { await f.close(); }
}
const dettagli = (programmi) => Promise.all(programmi.map(async (p) => ({ ...p, dati: await haDati(p), nsis: await eNsis(p) })));

// ── Corrente e riavvio ──────────────────────────────────────────────────────
async function corrente() {
  if (!WINDOWS) return null;
  const u = await powershell('corrente', 20000).catch(() => null);
  if (!u || u.primo('batteria') == null) return null;
  return { batteria: u.primo('batteria') === '1', collegata: u.primo('collegata') === '1', livello: Number(u.primo('livello')) };
}
/** L'antivirus di Windows è acceso adesso? null se non si sa. */
async function difesa() {
  if (!WINDOWS) return null;
  const u = await powershell('difesa', 30000).catch(() => null);
  return u && u.primo('difesa') != null ? u.primo('difesa') === '1' : null;
}
// Senza «/f», e con «/t 0» che non lo sottintende: un programma con del lavoro non salvato può fermare il riavvio.
const riavvia = () => new Promise((ok) => {
  execFile(path.join(process.env.SystemRoot || process.env.windir || '', 'System32', 'shutdown.exe'), ['/r', '/t', '0'], { windowsHide: true }, (e) => ok(!e));
});

module.exports = { leggi, dettagli, corrente, difesa, riavvia, scripts, PS_COMUNI, _prove: { daWindows, prodottoNvidia, rispostaNvidia, haDati } };
