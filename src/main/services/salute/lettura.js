// Filo guarda il computer (#4268): una lettura sola, senza amministratore e senza cambiare niente. Una fonte che non
// risponde manca e basta: un dato che manca non diventa mai un'affermazione. Il resto lo fa saluteComputer.js.
// Regole: patterns/il-computer-si-comanda-con-script-fissi.md.
'use strict';

const { execFile } = require('node:child_process');
const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const File = require('./file');
const Avvii = require('./avvii');
const { leggiUscita, jsonDi, elencoPs } = require('../uscitaScript');

const WINDOWS = process.platform === 'win32';
const TEMPO_MS = 90 * 1000;

// Ogni parte è per conto suo: se una cade o Windows non la conosce, le altre arrivano lo stesso.
const PS_PARTI = String.raw`try { [System.Diagnostics.Process]::GetCurrentProcess().PriorityClass = 'BelowNormal' } catch {}
try { Remove-TypeData System.Array } catch {}
function Parte([string]$nome, [scriptblock]$fa) {
  try { $v = & $fa; Dice $nome (ConvertTo-Json -InputObject $v -Compress -Depth 4) } catch { Dice 'manca' $nome }
}
function Ms($d) { if ($null -eq $d) { return $null }; [long](([DateTime]$d).ToUniversalTime() - [DateTime]::new(1970, 1, 1, 0, 0, 0, [DateTimeKind]::Utc)).TotalMilliseconds }
function Elenco($x) { ,@($x) }
`;
const PS_PROGRAMMI = String.raw`Parte 'programmi' {
  $out = New-Object System.Collections.ArrayList
  foreach ($k in @('HKLM', 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'), @('HKLM32', 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'), @('HKCU', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*')) {
    foreach ($p in @(Get-ItemProperty $k[1] -ErrorAction SilentlyContinue)) {
      if ((-not $p.DisplayName) -or ($p.SystemComponent -eq 1) -or $p.ParentKeyName) { continue }
      $null = $out.Add(@{ nome = [string]$p.DisplayName; versione = [string]$p.DisplayVersion; icona = [string]$p.DisplayIcon; dove = [string]$p.InstallLocation; ramo = $k[0]; chiave = [string]$p.PSChildName; editore = [string]$p.Publisher; togli = [string]$p.UninstallString; quieto = [string]$p.QuietUninstallString; msi = ($p.WindowsInstaller -eq 1) })
    }
  }
  Elenco $out
}
`;
const PS_LEGGI = String.raw`Parte 'versione' { @{ nome = [string](Get-ItemProperty 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion').DisplayVersion } }
# Il nome che l'utente conosce sta in Start; quello del pacchetto è «SpotifyAB.SpotifyMusic».
Parte 'negozio' {
  $titoli = @{}
  try { foreach ($a in @(Get-StartApps)) { $f = ([string]$a.AppID).Split('!')[0]; if (-not $titoli.ContainsKey($f)) { $titoli[$f] = [string]$a.Name } } } catch {}
  Elenco @(Get-AppxPackage | Where-Object { (-not $_.IsFramework) -and (-not $_.NonRemovable) } | ForEach-Object { @{ nome = [string]$_.Name; pacchetto = [string]$_.PackageFamilyName; titolo = [string]$titoli[[string]$_.PackageFamilyName] } })
}
Parte 'uso' {
  $out = New-Object System.Collections.ArrayList
  foreach ($c in @(Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\UserAssist' -ErrorAction Stop)) {
    $k = $c.OpenSubKey('Count')
    if ($null -eq $k) { continue }
    foreach ($n in $k.GetValueNames()) {
      $b = $k.GetValue($n)
      if (($b -isnot [byte[]]) -or $b.Length -lt 68) { continue }
      $t = [BitConverter]::ToInt64($b, 60)
      # Un conto senza data: è stato aperto, non si sa quando.
      if ($t -le 0 -and [BitConverter]::ToInt32($b, 4) -le 0) { continue }
      $chiaro = -join ($n.ToCharArray() | ForEach-Object { $x = [int]$_; if ($x -ge 97 -and $x -le 122) { [char](($x - 84) % 26 + 97) } elseif ($x -ge 65 -and $x -le 90) { [char](($x - 52) % 26 + 65) } else { $_ } })
      $null = $out.Add(@{ nome = $chiaro; quando = $(if ($t -gt 0) { Ms ([DateTime]::FromFileTimeUtc($t)) } else { 0 }) })
    }
  }
  Elenco $out
}
Parte 'scaricati' {
  $out = New-Object System.Collections.ArrayList
  $d = [string]$env:FILO_SIS_DOWNLOAD
  $msi = $null
  if ($d) {
    foreach ($f in @(Get-ChildItem -LiteralPath $d -File -ErrorAction Stop | Where-Object { $_.Extension -in '.exe', '.msi' })) {
      if (($f.Attributes -band [IO.FileAttributes]::Offline) -or ([int]$f.Attributes -band 0x400000)) { continue }
      $v = @{ file = $f.Name; prodotto = ''; versione = ''; descrizione = ''; originale = '' }
      try {
        if ($f.Extension -eq '.msi') {
          if ($null -eq $msi) { $msi = New-Object -ComObject WindowsInstaller.Installer }
          $db = $msi.GetType().InvokeMember('OpenDatabase', 'InvokeMethod', $null, $msi, @($f.FullName, 0))
          foreach ($q in @(@('ProductName', 'prodotto'), @('ProductVersion', 'versione'))) {
            $s = $db.GetType().InvokeMember('OpenView', 'InvokeMethod', $null, $db, @("SELECT Value FROM Property WHERE Property = '" + $q[0] + "'"))
            $null = $s.GetType().InvokeMember('Execute', 'InvokeMethod', $null, $s, $null)
            $r = $s.GetType().InvokeMember('Fetch', 'InvokeMethod', $null, $s, $null)
            if ($null -ne $r) { $v[$q[1]] = [string]$r.GetType().InvokeMember('StringData', 'GetProperty', $null, $r, @(1)) }
            $null = $s.GetType().InvokeMember('Close', 'InvokeMethod', $null, $s, $null)
          }
          $null = [Runtime.InteropServices.Marshal]::ReleaseComObject($db)
        } else {
          $i = $f.VersionInfo
          $v.prodotto = [string]$i.ProductName; $v.versione = [string]$i.ProductVersion; $v.descrizione = [string]$i.FileDescription; $v.originale = [string]$i.OriginalFilename
        }
      } catch {}
      $null = $out.Add($v)
    }
  }
  Elenco $out
}
Parte 'consumi' {
  $pr = @(Get-CimInstance Win32_Process -ErrorAction Stop | Group-Object Name | ForEach-Object { @{ nome = [string]$_.Name; memoria = [long](($_.Group | Measure-Object WorkingSetSize -Sum).Sum) } })
  Elenco @($pr | Sort-Object { -$_.memoria } | Select-Object -First 15)
}
Parte 'antivirus' {
  $altri = @(Get-CimInstance -Namespace root/SecurityCenter2 -ClassName AntiVirusProduct -ErrorAction SilentlyContinue)
  $acceso = @($altri | Where-Object { ([int]$_.productState -band 0x1000) -ne 0 }).Count -gt 0
  $letto = $altri.Count -gt 0
  try { $m = Get-MpComputerStatus -ErrorAction Stop; $letto = $true; if ($m.AntivirusEnabled -or $m.RealTimeProtectionEnabled) { $acceso = $true } } catch {}
  if (-not $letto) { throw 'non si sa' }
  @{ attivo = [bool]$acceso }
}
Parte 'aggiornamenti' {
  $s = (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher()
  $n = $s.GetTotalHistoryCount()
  $ultimo = $null; $falliti = New-Object System.Collections.ArrayList; $riusciti = @{}
  if ($n -gt 0) {
    foreach ($h in @($s.QueryHistory(0, [math]::Min($n, 300)))) {
      if ($h.Operation -ne 1 -or ([string]$h.Title) -match 'KB2267602|Defender') { continue }
      $kb = [regex]::Match([string]$h.Title, 'KB\d+').Value
      if ($h.ResultCode -eq 2 -or $h.ResultCode -eq 3) { $riusciti["$kb"] = $true; if ($null -eq $ultimo -or $h.Date -gt $ultimo) { $ultimo = $h.Date } }
      elseif ($h.ResultCode -eq 4 -and $h.Date -gt (Get-Date).AddDays(-120)) { $null = $falliti.Add(@{ codice = ('{0:x8}' -f [int]$h.HResult); kb = $kb; quando = (Ms $h.Date) }) }
    }
  }
  foreach ($f in $falliti) { $f.riuscito = $riusciti.ContainsKey($f.kb) }
  if ($null -eq $ultimo) { throw 'nessuna storia' }
  @{ ultimo = (Ms $ultimo); falliti = @($falliti) }
}
Parte 'bios' { @{ data = (Ms (Get-CimInstance Win32_BIOS -ErrorAction Stop).ReleaseDate) } }
Parte 'driver' {
  $limite = (Get-Date).AddYears(-5)
  $v = @(Get-CimInstance Win32_PnPSignedDriver -ErrorAction Stop | Where-Object { $_.DriverDate -and $_.DriverDate -lt $limite -and $_.DriverProviderName -ne 'Microsoft' -and $_.DriverDate.Year -ne 2006 })
  @{ vecchi = $v.Count }
}
`;

const scripts = () => {
  const { PS_INIZIO } = require('../comandiSistema')._interni;
  const inizio = PS_INIZIO + PS_PARTI;
  // Gli avvii e i programmi vengono prima: se il tempo finisce, manca ciò che serve meno.
  return { leggi: inizio + PS_PROGRAMMI + Avvii.PS_ELENCO + PS_LEGGI, programmi: inizio + PS_PROGRAMMI, avvii: inizio + Avvii.PS_ELENCO, avvio: PS_INIZIO + Avvii.PS_CAMBIA };
};

async function powershell(quale, env = {}, timeoutMs = TEMPO_MS) {
  const terminale = require('../terminal');
  const r = await terminale.runCommand(scripts()[quale], { shell: terminale.resolveShell('powershell'), env: { ...process.env, ...env }, timeoutMs, preludio: false, tettoUscita: 8 * 1024 * 1024 });
  return leggiUscita(r.stdout);
}
const parte = (u, nome) => jsonDi(u.primo(nome));
const lista = (u, nome) => elencoPs(parte(u, nome)) || [];

const esegui = (file, args, timeout = 15000) => new Promise((ok) => {
  execFile(file, args, { timeout, maxBuffer: 8 * 1024 * 1024, windowsHide: true, env: { ...process.env, LC_ALL: 'C' } }, (e, out) => ok(e ? '' : String(out)));
});
async function processi() {
  if (WINDOWS) {
    const radice = process.env.SystemRoot || process.env.windir;
    const out = radice ? await esegui(path.join(radice, 'System32', 'tasklist.exe'), ['/fo', 'csv', '/nh']) : '';
    return [...out.matchAll(/^"([^"]+)"/gm)].map((m) => m[1]);
  }
  return (await esegui('/bin/ps', ['-A', '-o', 'comm='])).split('\n').map((r) => r.trim()).filter(Boolean);
}
async function disco() {
  try { const s = await fsp.statfs(os.homedir()); return { liberi: s.bavail * s.bsize, totali: s.blocks * s.bsize }; } catch (_) { return null; }
}

const idDi = (p) => `p-${crypto.createHash('sha1').update(`${p.ramo}|${p.chiave}`).digest('hex').slice(0, 16)}`;
// La data dell'ultimo uso sta sotto il percorso del programma: si lega per il nome del suo eseguibile.
function conUltimoUso(programmi, uso) {
  const per = new Map();
  for (const u of uso) { const n = File.nomeProcesso(u.nome); if (n && (per.get(n) || 0) < u.quando) per.set(n, u.quando); }
  return programmi.map((p) => {
    const exe = /([^\\/]+\.exe)/i.exec(p.icona || '');
    return { ...(p.chiave ? { id: idDi(p) } : {}), nome: p.nome, versione: p.versione || '', ultimoUso: (exe && per.get(File.nomeProcesso(exe[1]))) || null };
  });
}

/** `scaricamenti`: la cartella Download, o '' per non guardarla (su Mac il sistema chiederebbe il permesso all'utente). */
async function leggi({ scaricamenti = '' } = {}) {
  const inizio = Date.now();
  const mancano = [];
  const [dove, aperti, u] = await Promise.all([disco(), processi(), WINDOWS ? powershell('leggi', { FILO_SIS_DOWNLOAD: scaricamenti }) : null]);
  const l = { quando: inizio, disco: dove, file: [], avvii: [], programmi: [], mancano };
  const prova = async (nome, fn) => { try { return await fn(); } catch (e) { mancano.push(nome); return []; } };
  if (u) {
    for (const v of u.voci) if (v.k === 'manca') mancano.push(v.v);
    const grezzi = lista(u, 'programmi');
    const uso = lista(u, 'uso');
    l.programmi = [...conUltimoUso(grezzi, uso), ...lista(u, 'negozio').map((p) => ({ nome: p.nome, versione: '', ultimoUso: Math.max(0, ...uso.filter((x) => String(x.nome).startsWith(`${p.nome}_`)).map((x) => x.quando)) || null }))];
    // Come si tolgono e chi li ha aperti: serve a chi decide, e non va al modello.
    l.installati = grezzi.filter((p) => p.chiave).map((p) => ({ ...p, id: idDi(p) }));
    l.uso = uso;
    l.avvii = Avvii.daWindows(lista(u, 'avvii'), uso);
    l.sistema = { nome: `Windows ${Number(os.release().split('.')[2]) >= 22000 ? '11' : '10'} ${(parte(u, 'versione') || {}).nome || ''}`.trim() };
    l.antivirus = parte(u, 'antivirus');
    l.aggiornamenti = parte(u, 'aggiornamenti');
    if (l.aggiornamenti) l.aggiornamenti.falliti = elencoPs(l.aggiornamenti.falliti) || [];
    l.driver = parte(u, 'driver');
    l.bios = (parte(u, 'bios') || {}).data || null;
    l.consumi = lista(u, 'consumi').map((c) => ({ nome: File.nomeProcesso(c.nome), memoria: c.memoria }));
    l.batteria = await require('../comandiSistema').eseguiScript('bat-salute', {}).then((b) => {
      const s = globalThis.SN_BATTERIA.salute(require('../batteriaSistema').saluteWindows(b));
      return s ? s.percento : null;
    }).catch(() => null);
    if (scaricamenti) l.file.push(...await prova('installatori', () => File.installatori(scaricamenti, lista(u, 'scaricati'), grezzi)));
  } else {
    l.avvii = await prova('avvii', () => Avvii.elenco());
  }
  l.memoria = { totale: os.totalmem(), usata: os.totalmem() - os.freemem() };
  if (scaricamenti) l.file.push(...await prova('zip', () => File.zip(scaricamenti)));
  l.file.push(...await prova('temporanei', () => File.temporanei()), ...await prova('cache', () => File.cache(aperti)));
  l.ms = Date.now() - inizio;
  return l;
}

const programmi = async () => (WINDOWS ? lista(await powershell('programmi', {}, 30000), 'programmi') : []);
const avvii = async () => (WINDOWS ? Avvii.daWindows(lista(await powershell('avvii', {}, 30000), 'avvii'), []) : Avvii.elenco());
async function cambiaAvvio(v, acceso, prima) {
  if (!WINDOWS) return Avvii.cambia(v, acceso, prima);
  const u = await powershell('avvio', { FILO_SIS_DOVE: v.dove === 'cartella' ? 'StartupFolder' : 'Run', FILO_SIS_NOME: v.chiave, FILO_SIS_ACCESO: acceso ? '1' : '0', FILO_SIS_PRIMA: (acceso && prima) || '' }, 30000);
  return u.primo('fatto') === '1' ? { ok: true, prima: u.primo('prima') || '' } : { ok: false, causa: 'permesso' };
}

module.exports = { leggi, processi, disco, programmi, avvii, cambiaAvvio, scripts, PS_PARTI, _prove: { conUltimoUso } };
