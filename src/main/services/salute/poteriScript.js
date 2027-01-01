// Il copione che gira coi poteri di amministratore (#4269). I passi sono scritti qui dentro prima del lancio: dalla pipe
// arriva solo «fai il passo con questo id», mai un comando, un percorso o un indirizzo.
// Regole: patterns/i-poteri-di-amministratore-hanno-un-elenco-chiuso.md. Prove: tests/unit/salutePoteri.test.mjs.
'use strict';

const { PS_COMUNI } = require('./offerte');

const SS = () => globalThis.SN_SALUTE_SISTEMA;

const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const no = (perche) => { throw new Error(`passo non ammesso: ${perche}`); };
const intero = (n, perche) => (Number.isInteger(n) && n >= 0 && n < 1e6 ? n : no(perche));
const versione = (t) => (/^\d+(\.\d+){1,3}$/.test(String(t)) ? String(t) : '');

/**
 * Da una voce del piano al passo ammesso: solo questi tipi, solo questi campi, ognuno controllato. `mio`: il copione gira
 * senza poteri, e serve solo ai programmi installati dall'utente per sé.
 */
function passo(v, { mio = false } = {}) {
  if (mio && !(v.tipo === 'programma' && !SS().serveAdmin(v))) no('tipo');
  const limite = Math.round(SS().massimo(v) / 1000);
  const id = /^[a-z0-9-]{1,60}$/i.test(String(v.id)) ? String(v.id) : no('id');
  const diWindows = () => ({ uid: GUID.test(String(v.uid)) ? String(v.uid).toLowerCase() : no('aggiornamento'), rev: intero(v.rev, 'revisione') });
  const hw = () => (typeof v.hw === 'string' && v.hw.length <= 400 && !/[\u0000-\u001f]/.test(v.hw) ? v.hw : '');
  if (v.tipo === 'windows') return { id, tipo: 'windows', limite, ...diWindows() };
  if (v.tipo === 'bios') return { id, tipo: 'bios', limite, prima: typeof v.prima === 'string' && /^[^\u0000-\u001f]{1,200}$/.test(v.prima.trim()) ? v.prima.trim() : no('BIOS'), ...diWindows() };
  if (v.tipo === 'driver' && v.fonte === 'windows') return { id, tipo: 'driver', limite, hw: hw(), prima: versione((v.adesso || {}).versione), nuova: versione((v.nuova || {}).versione), ...diWindows() };
  if (v.tipo === 'driver' && v.fonte === 'nvidia') {
    if (!SS().indirizzoBuono(v.url, 'nvidia')) no('indirizzo');
    const f = SS().FONTI.nvidia;
    return { id, tipo: 'scaricato', limite, hw: hw(), url: new URL(v.url).href, versione: /^\d{1,4}\.\d\d$/.test(String(v.versione)) ? String(v.versione) : no('versione'), dominio: f.dominio, firmatario: f.firmatario, argomenti: f.argomenti };
  }
  if (mio && v.ramo === 'NEGOZIO') return { id, tipo: 'negozio', limite, chiave: SS().pacchettoBuono(v.chiave) ? String(v.chiave) : no('programma') };
  if (v.tipo === 'programma') {
    if (!(mio ? ['HKCU'] : ['HKLM', 'HKLM32']).includes(v.ramo)) no('ramo');
    if (!SS().chiaveBuona(v.chiave)) no('programma');
    if (!['msi', 'quieto', 'inno', 'nsis', 'opera', 'mano'].includes(v.come)) no('modo');
    return { id, tipo: 'programma', limite, ramo: v.ramo, chiave: String(v.chiave), nome: String(v.nome), come: v.come, antivirus: v.antivirus === true };
  }
  if (v.tipo === 'indietro') {
    // Senza `inf` si toglie il pacchetto di adesso, e solo se non è quello a cui si vuole tornare.
    const inf = v.inf ? (/^oem\d{1,5}\.inf$/i.test(String(v.inf)) ? String(v.inf).toLowerCase() : no('driver')) : '';
    const prima = /^[\w.-]{1,80}\.inf$/i.test(String(v.prima)) ? String(v.prima).toLowerCase() : '';
    return inf || (prima && hw()) ? { id, tipo: 'indietro', limite, hw: hw(), inf, prima } : no('driver');
  }
  return no('tipo');
}

// Un pezzo che può non tornare mai (Windows Update, il punto di ripristino) gira in un filo suo: allo scadere si va
// avanti, tranne se sta già modificando il computer.
const PS_WU = String.raw`param($s, $d)
$ErrorActionPreference = 'Stop'
try {
  $ses = New-Object -ComObject Microsoft.Update.Session
  $ses.ClientApplicationID = 'Filo'
  $q = "UpdateID='" + $d.uid + "' and RevisionNumber=" + $d.rev
  $trovati = $ses.CreateUpdateSearcher().Search($q).Updates
  if ($trovati.Count -eq 0) { $s.esito = @{ ok = $false; causa = 'sparito' }; return }
  $u = $trovati.Item(0)
  if ($u.IsInstalled) { $s.esito = @{ ok = $true; gia = $true }; return }
  if ($u.InstallationBehavior.CanRequestUserInput) { $s.esito = @{ ok = $false; causa = 'mano' }; return }
  if (-not $u.EulaAccepted) { $null = $u.AcceptEula() }
  $col = New-Object -ComObject Microsoft.Update.UpdateColl
  $null = $col.Add($u)
  if (-not $u.IsDownloaded) {
    $g = $ses.CreateUpdateDownloader(); $g.Updates = $col
    $r = $g.Download()
    if ($r.ResultCode -ne 2 -and $r.ResultCode -ne 3) { $s.esito = @{ ok = $false; causa = 'scarica'; codice = ('{0:x8}' -f [int]$r.HResult) }; return }
  }
  if ($s.basta) { return }
  $s.fase = 'installa'
  $i = $ses.CreateUpdateInstaller(); $i.Updates = $col; $i.AllowSourcePrompts = $false
  $r = $i.Install()
  $codice = '{0:x8}' -f [int]$r.GetUpdateResult(0).HResult
  if ($r.ResultCode -ne 2 -and $r.ResultCode -ne 3) { $s.esito = @{ ok = $false; causa = 'installa'; codice = $codice }; return }
  $dopo = $ses.CreateUpdateSearcher().Search($q).Updates
  $letto = ($dopo.Count -gt 0) -and [bool]$dopo.Item(0).IsInstalled
  $s.esito = @{ ok = $true; letto = $letto; riavvio = [bool]$r.RebootRequired; codice = $codice }
} catch { $s.esito = @{ ok = $false; causa = 'installa'; dettaglio = [string]$_.Exception.Message } }
`;
// Windows tiene al massimo un punto al giorno: senza togliere quel limite direbbe di sì senza crearlo.
const PS_RIPRISTINO = String.raw`param($s, $d)
$ErrorActionPreference = 'Stop'
function Ultimo { $m = @(Get-ComputerRestorePoint -ErrorAction SilentlyContinue | Measure-Object SequenceNumber -Maximum); [int]$m[0].Maximum }
$k = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\SystemRestore'
$n = 'SystemRestorePointCreationFrequency'
$vecchio = $null
try {
  $prima = Ultimo
  Enable-ComputerRestore -Drive ($d.disco + '\')
  $vecchio = (Get-ItemProperty -LiteralPath $k).$n
  $null = New-ItemProperty -LiteralPath $k -Name $n -Value 0 -PropertyType DWord -Force
  Checkpoint-Computer -Description 'Filo, prima di sistemare il computer' -RestorePointType MODIFY_SETTINGS
  $s.esito = @{ ok = ((Ultimo) -gt $prima); causa = 'ripristino' }
} catch { $s.esito = @{ ok = $false; causa = 'ripristino'; dettaglio = [string]$_.Exception.Message } }
finally { try { if ($null -eq $vecchio) { Remove-ItemProperty -LiteralPath $k -Name $n -ErrorAction SilentlyContinue } else { Set-ItemProperty -LiteralPath $k -Name $n -Value $vecchio } } catch {} }
`;

// Un programma dello Store se ne va senza disinstallatore e senza amministratore.
const PS_NEGOZIO = String.raw`param($s, $d)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Suoi { @(Get-AppxPackage | Where-Object { $_.PackageFamilyName -ceq [string]$d.chiave }) }
try {
  $a = @(Suoi)
  if ($a.Count -eq 0) { $s.esito = @{ ok = $true; gia = $true }; return }
  if ($s.basta) { return }
  $s.fase = 'installa'
  foreach ($x in $a) { Remove-AppxPackage -Package $x.PackageFullName }
  $s.esito = @{ ok = $true; letto = (@(Suoi).Count -eq 0) }
} catch { $s.esito = @{ ok = $false; causa = 'installa'; dettaglio = [string]$_.Exception.Message } }
`;

// Le cartelle di sistema si chiedono a Windows e non all'ambiente: quello lo può scrivere qualunque programma dell'utente,
// e con lui un modulo o un eseguibile finto che qui girerebbe da amministratore. Sta prima di ogni comando: fin qui solo
// .NET, perché PowerShell cerca un comando, anche dei suoi, nei programmi di PATH e poi nei moduli.
const PS_RIPARO = String.raw`$sistema = [Environment]::SystemDirectory
$moduli = [IO.Path]::Combine($PSHOME, 'Modules')
$env:PATH = [string]::Join(';', [string[]]@($sistema, [Environment]::GetFolderPath('Windows'), [IO.Path]::Combine($sistema, 'Wbem'), $PSHOME))
$env:PSModulePath = $moduli
`;
const PS_CORPO = String.raw`$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$programmi = @([Environment]::GetFolderPath('ProgramFiles'), [Environment]::GetFolderPath('ProgramFilesX86')) | Where-Object { $_ } | Select-Object -Unique
$mio = [bool]$lavoro.mio
if ($mio) { $programmi = @([IO.Path]::Combine([Environment]::GetFolderPath('LocalApplicationData'), 'Programs')) }
$mia = $null
$aperto = $null
$vivi = @()

function Occupato { (($null -ne $script:aperto) -and -not $script:aperto.IsCompleted) -or (@($script:vivi | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue }).Count -gt 0) }
function InTempo([string]$codice, $dati, [int]$secondi) {
  $s = [hashtable]::Synchronized(@{ fase = 'prepara'; basta = $false; esito = $null })
  # Aprire un filo può rimettere fra i moduli la cartella dell'utente, per tutto il processo.
  $filo = [RunspaceFactory]::CreateRunspace()
  $filo.Open()
  $env:PSModulePath = $moduli
  $ps = [PowerShell]::Create()
  $ps.Runspace = $filo
  $null = $ps.AddScript($codice).AddArgument($s).AddArgument($dati)
  $h = $ps.BeginInvoke()
  $fine = (Get-Date).AddSeconds($secondi)
  while (-not $h.IsCompleted) {
    if ((Get-Date) -gt $fine) {
      # Chi sta ancora scaricando, quando finisce non comincia a installare dopo che si è andati avanti.
      $s.basta = $true
      if ($s.fase -eq 'installa') { $script:aperto = $h; return @{ ok = $false; causa = 'occupato' } }
      return @{ ok = $false; causa = 'tempo' }
    }
    Start-Sleep -Milliseconds 300
  }
  if ($null -eq $s.esito) { return @{ ok = $false; causa = 'installa' } }
  $s.esito
}

# Un programma coi suoi figli, anche quelli di chi è già uscito: un disinstallatore spesso si copia altrove e riparte.
# Allo scadere si chiude solo chi è fermo ad aspettare; chi sta ancora scrivendo si lascia finire.
function Esegui([string]$file, [string]$argomenti, [int]$secondi, [scriptblock]$fatto) {
  $i = New-Object Diagnostics.ProcessStartInfo
  $i.FileName = $file; $i.Arguments = $argomenti; $i.UseShellExecute = $false; $i.WorkingDirectory = $sistema
  $p = [Diagnostics.Process]::Start($i)
  $visti = @{ $p.Id = $true }
  $fine = (Get-Date).AddSeconds($secondi)
  $lavoro = -1.0; $mosso = Get-Date; $buono = $null
  while ($true) {
    Start-Sleep -Milliseconds 1000
    $tutti = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, KernelModeTime, UserModeTime -ErrorAction SilentlyContinue)
    foreach ($giro in 1..3) { foreach ($x in $tutti) { if ($visti.ContainsKey([int]$x.ParentProcessId)) { $visti[[int]$x.ProcessId] = $true } } }
    $miei = @($tutti | Where-Object { $visti.ContainsKey([int]$_.ProcessId) })
    if ($miei.Count -eq 0) { break }
    if ($fatto -and (& $fatto)) {
      # Finito davvero, ma qualcosa resta aperto (la pagina «perché te ne vai»): non si aspetta.
      if ($null -eq $buono) { $buono = Get-Date }
      if (((Get-Date) - $buono).TotalSeconds -gt 15) { break }
    }
    $ora = [double](($miei | ForEach-Object { [double]$_.KernelModeTime + [double]$_.UserModeTime } | Measure-Object -Sum).Sum) / 1e7
    if ([math]::Abs($ora - $lavoro) -gt 0.3) { $lavoro = $ora; $mosso = Get-Date }
    if ((Get-Date) -gt $fine) {
      if (((Get-Date) - $mosso).TotalSeconds -lt 30) { $script:vivi = @($miei | ForEach-Object { [int]$_.ProcessId }); return 'occupato' }
      foreach ($x in $miei) { Stop-Process -Id ([int]$x.ProcessId) -Force -ErrorAction SilentlyContinue }
      return 'tempo'
    }
  }
  ''
}

function LeggiDriver([string]$hw) {
  $d = DriverDi $hw @(Get-CimInstance Win32_PnPSignedDriver -ErrorAction SilentlyContinue)
  if ($null -ne $d) { @{ versione = [string]$d.DriverVersion; inf = [string]$d.InfName } }
}
function AccendiDifesa {
  $fine = (Get-Date).AddSeconds(120)
  while (-not (Difesa)) {
    if ((Get-Date) -gt $fine) { return $false }
    try { Start-Service WinDefend -ErrorAction SilentlyContinue; Set-MpPreference -DisableRealtimeMonitoring $false -ErrorAction SilentlyContinue } catch {}
    Start-Sleep -Seconds 5
  }
  $true
}

$RAMI = @{ HKCU = 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall'; HKLM = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall'; HKLM32 = 'HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall' }
function DiChi([string]$percorso) { @($programmi | Where-Object { $percorso.StartsWith($_ + '\', [StringComparison]::OrdinalIgnoreCase) }).Count -gt 0 }
# La cartella che il disinstallatore ha dimenticato se ne va solo vuota: di un file, da qui, non si sa se è dell'utente.
function Resti([string]$dove) {
  try {
    $d = [IO.Path]::GetFullPath($dove.Trim('"').TrimEnd('\'))
    if (DiChi $d) { [IO.Directory]::Delete($d) }
  } catch {}
}
function Togli($d) {
  # La voce si apre dal suo ramo e non come percorso: in un nome con la barra PowerShell vedrebbe una cartella.
  $ramo = Get-Item -LiteralPath $RAMI[[string]$d.ramo] -ErrorAction SilentlyContinue
  $nome = [string]$d.chiave
  $p = $null
  if ($null -ne $ramo) {
    $k = $ramo.OpenSubKey($nome)
    if ($null -ne $k) { $p = @{}; foreach ($n in 'DisplayName', 'UninstallString', 'QuietUninstallString', 'InstallLocation') { $p[$n] = [string]$k.GetValue($n) }; $k.Close() }
  }
  if ($null -eq $p) { return @{ ok = $true; gia = $true } }
  if ($p.DisplayName -ne [string]$d.nome) { return @{ ok = $false; causa = 'cambiato' } }
  if ($d.antivirus -and -not (DifesaPossibile)) { return @{ ok = $false; causa = 'difesa' } }
  if ($d.come -eq 'msi') {
    if ($d.chiave -notmatch '^\{[0-9A-Fa-f-]{36}\}$') { return @{ ok = $false; causa = 'cambiato' } }
    $file = [IO.Path]::Combine($sistema, 'msiexec.exe'); $arg = '/x ' + $d.chiave + ' /qn /norestart'
  } else {
    $riga = $p.UninstallString
    if ($d.come -eq 'quieto') { $riga = $p.QuietUninstallString }
    if ($riga -match '^\s*"([^"]+)"\s*(.*)$') { $file = $matches[1]; $arg = $matches[2] }
    elseif ($riga -match '^\s*(.+?\.exe)\s*(.*)$') { $file = $matches[1]; $arg = $matches[2] }
    else { return @{ ok = $false; causa = 'mano' } }
    if ($file -match '^(?i:msiexec(\.exe)?)$') { $file = [IO.Path]::Combine($sistema, 'msiexec.exe') }
    # Un disinstallatore che sta dove scrive chiunque non gira coi poteri.
    $file = [IO.Path]::GetFullPath($file)
    $custodia = [IO.Path]::Combine([Environment]::GetFolderPath('CommonApplicationData'), 'Package Cache') + '\'
    if (-not ($mio -or (DiChi $file) -or $file.StartsWith($sistema + '\', [StringComparison]::OrdinalIgnoreCase) -or $file.StartsWith($custodia, [StringComparison]::OrdinalIgnoreCase))) { return @{ ok = $false; causa = 'mano' } }
    if (-not [IO.File]::Exists($file)) { return @{ ok = $false; causa = 'cambiato' } }
    $aggiunta = @{ inno = '/VERYSILENT /SUPPRESSMSGBOXES /NORESTART'; nsis = '/S'; opera = '--uninstall --runimmediately --deleteuserprofile=0' }[[string]$d.come]
    if ($aggiunta) { $arg = ($arg + ' ' + $aggiunta).Trim() }
  }
  $dove = $p.InstallLocation
  $sparito = { $x = $ramo.OpenSubKey($nome); if ($null -eq $x) { $true } else { $x.Close(); $false } }.GetNewClosure()
  $c = Esegui $file $arg ([int]$d.limite) $sparito
  $letto = & $sparito
  if (-not $letto) { if ($c) { return @{ ok = $false; causa = $c } } else { return @{ ok = $true; letto = $false } } }
  if ($dove) { Resti $dove }
  $r = @{ ok = $true; letto = $true }
  if ($d.antivirus) { $r.difesa = [bool](AccendiDifesa) }
  $r
}

# Scarica in una cartella dove scrive solo l'amministratore, e da lì controlla e lancia: altrove chiunque potrebbe
# scambiare il file fra il controllo e il lancio.
function Cartella {
  if ($script:mia) { return }
  $sic = New-Object Security.AccessControl.DirectorySecurity
  $sic.SetAccessRuleProtection($true, $false)
  foreach ($sid in 'S-1-5-32-544', 'S-1-5-18') {
    $sic.AddAccessRule((New-Object Security.AccessControl.FileSystemAccessRule((New-Object Security.Principal.SecurityIdentifier($sid)), 'FullControl', 'ContainerInherit,ObjectInherit', 'None', 'Allow')))
  }
  $d = [IO.Path]::Combine([Environment]::GetFolderPath('Windows'), 'Temp', 'filo-' + [guid]::NewGuid().ToString('N'))
  $null = [IO.Directory]::CreateDirectory($d, $sic)
  $script:mia = $d
}
$scaricati = @{}
function Scarica($d) {
  # Da quando si è guardato il driver può esserci già, o essercene uno più nuovo: 566.36 sono le ultime cinque cifre di
  # 32.0.15.6636.
  $c = LeggiDriver $d.hw
  if ($null -ne $c) {
    $cifre = $c.versione.Replace('.', '')
    if ($cifre -match '^\d{5,}$') {
      $ha = [int]$cifre.Substring($cifre.Length - 5); $nuovo = [int]$d.versione.Replace('.', '')
      if ($ha -eq $nuovo) { return @{ ok = $true; gia = $true } }
      if ($ha -gt $nuovo) { return @{ ok = $false; causa = 'vecchio' } }
    }
  }
  Cartella
  $file = [IO.Path]::Combine($script:mia, $d.id + '.exe')
  [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
  $fine = (Get-Date).AddSeconds([int]$d.limite)
  try {
    $q = [Net.HttpWebRequest]::Create([string]$d.url)
    $q.Timeout = 30000; $q.ReadWriteTimeout = 60000; $q.UserAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'
    $a = $q.GetResponse()
    if ($a.ResponseUri.Scheme -ne 'https' -or -not $a.ResponseUri.Host.EndsWith('.' + $d.dominio)) { $a.Close(); return @{ ok = $false; causa = 'scarica' } }
    $da = $a.GetResponseStream(); $in = [IO.File]::Create($file)
    try {
      $b = New-Object byte[] 1048576
      while (($n = $da.Read($b, 0, $b.Length)) -gt 0) { $in.Write($b, 0, $n); if ((Get-Date) -gt $fine) { return @{ ok = $false; causa = 'tempo' } } }
    } finally { $in.Close(); $da.Close(); $a.Close() }
  } catch { return @{ ok = $false; causa = 'scarica'; dettaglio = [string]$_.Exception.Message } }
  $f = Get-AuthenticodeSignature -LiteralPath $file
  $chi = ''
  if ($f.SignerCertificate) { $chi = $f.SignerCertificate.GetNameInfo([Security.Cryptography.X509Certificates.X509NameType]::SimpleName, $false) }
  $script:scaricati[[string]$d.id] = ($f.Status -eq 'Valid') -and ($chi -ceq [string]$d.firmatario)
  @{ ok = $true; firma = @{ stato = [string]$f.Status; firmatario = $chi } }
}
function Installa($d) {
  if ($script:scaricati[[string]$d.id] -ne $true) { return @{ ok = $false; causa = 'firma' } }
  $c = Esegui ([IO.Path]::Combine($script:mia, $d.id + '.exe')) ([string]$d.argomenti) ([int]$d.limite) $null
  if ($c) { return @{ ok = $false; causa = $c } }
  @{ ok = $true; ora = (LeggiDriver $d.hw) }
}

# La cifratura del disco si sospende per un riavvio solo: col BIOS cambiato Windows chiederebbe la chiave di recupero.
function Cifratura([bool]$sospendi) {
  try {
    $v = @(Get-CimInstance -Namespace 'root\cimv2\Security\MicrosoftVolumeEncryption' -ClassName Win32_EncryptableVolume -ErrorAction Stop | Where-Object { $_.DriveLetter -eq $sistema.Substring(0, 2) })
  } catch { return $false }
  if ($v.Count -eq 0) { return $true }
  if (-not $sospendi) { $null = Invoke-CimMethod -InputObject $v[0] -MethodName EnableKeyProtectors; return $true }
  $stato = [int](Invoke-CimMethod -InputObject $v[0] -MethodName GetProtectionStatus).ProtectionStatus
  if ($stato -eq 0) { $script:eraCifrato = $false; return $true }
  $null = Invoke-CimMethod -InputObject $v[0] -MethodName DisableKeyProtectors -Arguments @{ DisableCount = [uint32]1 }
  $script:eraCifrato = $true
  [int](Invoke-CimMethod -InputObject $v[0] -MethodName GetProtectionStatus).ProtectionStatus -eq 0
}
$eraCifrato = $false
function Bios($d) {
  # Chi intanto ne ha messo uno più nuovo col programma del produttore non deve ritrovarsi quello vecchio.
  if ((VersioneBios) -cne [string]$d.prima) { return @{ ok = $false; causa = 'cambiato' } }
  Add-Type -AssemblyName System.Windows.Forms
  $b = Corrente ([Windows.Forms.SystemInformation]::PowerStatus)
  if (($null -eq $b) -or ($b.batteria -and -not $b.collegata)) { return @{ ok = $false; causa = 'corrente' } }
  if (-not (Cifratura $true)) { return @{ ok = $false; causa = 'bitlocker' } }
  $r = InTempo $PS_WU $d ([int]$d.limite)
  if ((-not $r.ok) -and $r.causa -ne 'occupato' -and $script:eraCifrato) { $null = Cifratura $false }
  $r
}
function Indietro($d) {
  $prima = LeggiDriver $d.hw
  $inf = [string]$d.inf
  if (-not $inf) {
    if (($null -eq $prima) -or ($prima.inf -notmatch '^oem\d{1,5}\.inf$') -or ($prima.inf -eq $d.prima)) { return @{ ok = $false; causa = 'cambiato' } }
    $inf = $prima.inf
  }
  $c = Esegui ([IO.Path]::Combine($sistema, 'pnputil.exe')) ('/delete-driver ' + $inf + ' /uninstall /force') ([int]$d.limite) $null
  if ($c) { return @{ ok = $false; causa = $c } }
  $null = Esegui ([IO.Path]::Combine($sistema, 'pnputil.exe')) '/scan-devices' 120 $null
  $ora = LeggiDriver $d.hw
  @{ ok = $true; letto = (($null -ne $ora) -and ($ora.inf -ne $inf)); ora = $ora; prima = $prima }
}
# Un driver messo nel frattempo da altri non si copre con quello trovato prima: potrebbe essere più vecchio.
function DriverDiWindows($d) {
  $c = LeggiDriver $d.hw
  if (($null -ne $c) -and $d.prima -and ($c.versione -ne $d.prima) -and ($c.versione -ne $d.nuova)) { return @{ ok = $false; causa = 'cambiato' } }
  $r = InTempo $PS_WU $d ([int]$d.limite)
  if ($r.ok) { $r.ora = LeggiDriver $d.hw }
  $r
}

function Fai($m) {
  if ($m.fai -ceq 'ripristino') { return (InTempo $PS_RIPRISTINO @{ disco = $sistema.Substring(0, 2) } ([int]$lavoro.ripristino)) }
  $d = @($lavoro.passi | Where-Object { $_.id -ceq [string]$m.id })
  if ($d.Count -ne 1) { return @{ ok = $false; causa = 'cambiato' } }
  $d = $d[0]
  if ($m.fai -ceq 'prepara' -and $d.tipo -ceq 'scaricato') { return (Scarica $d) }
  if ($m.fai -cne 'passo') { return @{ ok = $false; causa = 'cambiato' } }
  if (Occupato) { return @{ ok = $false; causa = 'occupato' } }
  switch -CaseSensitive ([string]$d.tipo) {
    'windows' { return (InTempo $PS_WU $d ([int]$d.limite)) }
    'driver' { return (DriverDiWindows $d) }
    'scaricato' { return (Installa $d) }
    'programma' { return (Togli $d) }
    'negozio' { return (InTempo $PS_NEGOZIO $d ([int]$d.limite)) }
    'bios' { return (Bios $d) }
    'indietro' { return (Indietro $d) }
  }
  @{ ok = $false; causa = 'cambiato' }
}

# Con «Anonymous» chi tiene l'altro capo della pipe non può prendersi l'identità di amministratore.
$pipe = New-Object IO.Pipes.NamedPipeClientStream('.', [string]$lavoro.pipe, [IO.Pipes.PipeDirection]::InOut, [IO.Pipes.PipeOptions]::Asynchronous, [Security.Principal.TokenImpersonationLevel]::Anonymous)
$pipe.Connect(30000)
$utf = New-Object Text.UTF8Encoding $false
$legge = New-Object IO.StreamReader($pipe, $utf)
$scrive = New-Object IO.StreamWriter($pipe, $utf)
function Manda($o) { $scrive.WriteLine((ConvertTo-Json -InputObject $o -Compress -Depth 5)); $scrive.Flush() }
try {
  Manda @{ pronto = [string]$lavoro.segno }
  # Filo chiuso vuol dire pipe chiusa: il passo in corso finisce e non ne comincia un altro.
  while ($null -ne ($riga = $legge.ReadLine())) {
    $m = ConvertFrom-Json $riga
    if ($m.fai -ceq 'basta') { break }
    try { $r = Fai $m } catch { $r = @{ ok = $false; causa = 'installa'; dettaglio = [string]$_.Exception.Message } }
    $r.n = [int]$m.n
    Manda $r
  }
} catch {} finally {
  if ($mia) { try { [IO.Directory]::Delete($mia, $true) } catch {} }
  # Un filo rimasto appeso terrebbe vivo il processo; chi sta installando si lascia finire.
  if (-not (($null -ne $aperto) -and -not $aperto.IsCompleted)) { [Environment]::Exit(0) }
  while (-not $aperto.IsCompleted) { Start-Sleep -Seconds 2 }
  [Environment]::Exit(0)
}
`;

const inBase64 = (o) => Buffer.from(JSON.stringify(o), 'utf8').toString('base64');
/** Il copione intero, coi suoi passi dentro. `voci`: quelle del piano; una che non si può tradurre ferma tutto. */
function copione({ voci, pipe, segno, mio = false }) {
  const lavoro = { pipe, segno, mio, ripristino: SS().MINUTI.ripristino.max * 60, passi: voci.map((v) => passo(v, { mio })) };
  return `${PS_RIPARO}$lavoro = ConvertFrom-Json ([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${inBase64(lavoro)}')))
$PS_WU = @'
${PS_WU}'@
$PS_RIPRISTINO = @'
${PS_RIPRISTINO}'@
$PS_NEGOZIO = @'
${PS_NEGOZIO}'@
${PS_COMUNI}${PS_CORPO}`;
}

// Il file col copione sta fra quelli dell'utente: si legge una volta sola, e gira solo se l'impronta è quella. Col punto
// e non con «&»: lì le variabili «$script:» delle funzioni non sarebbero quelle del copione.
const apice = (t) => `'${String(t).replace(/['\u2018\u2019\u201a\u201b]/g, '$&$&')}'`;
const innesco = (file, impronta) => `$b = [IO.File]::ReadAllBytes(${apice(file)})
$h = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)).Replace('-', '')
if ($h -ne '${impronta}') { exit 9 }
. ([scriptblock]::Create([Text.Encoding]::UTF8.GetString($b)))
`;
// Il lancio che fa comparire la richiesta di Windows. 1223: l'utente ha detto no.
const PS_LANCIO = String.raw`$ErrorActionPreference = 'Stop'
try {
  $ps = [IO.Path]::Combine([Environment]::SystemDirectory, 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  $null = Start-Process -FilePath $ps -Verb RunAs -WindowStyle Hidden -ArgumentList @('-NoProfile', '-NonInteractive', '-EncodedCommand', [string]$env:FILO_SIS_INNESCO)
  [Console]::Out.WriteLine('FILO:lanciato=1')
} catch {
  $c = 0; $e = $_.Exception
  while ($null -ne $e) { if ($e -is [ComponentModel.Win32Exception]) { $c = $e.NativeErrorCode }; $e = $e.InnerException }
  [Console]::Out.WriteLine('FILO:errore=' + $(if ($c -eq 1223) { 'rifiutato' } else { 'poteri' }))
}
`;

const scripts = () => {
  const voci = [{ id: 'w1', tipo: 'windows', uid: '00000000-0000-0000-0000-000000000001', rev: 1 }];
  return { copione: copione({ voci, pipe: 'prova', segno: 'prova' }), innesco: innesco("l'utente/a.ps1", 'AB'), wu: PS_WU, ripristino: PS_RIPRISTINO, negozio: PS_NEGOZIO, lancio: PS_LANCIO };
};

module.exports = { passo, copione, innesco, PS_LANCIO, scripts };
