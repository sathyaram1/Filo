// Cosa il sistema sa della batteria oltre al livello (#2407): chi usa processore e grafica, luminosità, modalità di
// alimentazione, salute, chiudere un programma. Script fissi montati da comandiSistema.js; su Linux si legge da qui.
// Regole: patterns/il-computer-si-comanda-con-script-fissi.md; prove: tests/unit/batteriaSistema.test.mjs.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { intero, elencoPs, jsonDi } = require('./uscitaScript');

const MODALITA = ['risparmio', 'bilanciata', 'prestazioni'];

// Windows: la modalità di alimentazione è uno strato sopra il piano Bilanciato, si cambia senza amministratore, e con un
// altro piano attivo non vale niente. I piani di serie «Risparmio» e «Prestazioni elevate» dicono la stessa scelta.
const CS_ENERGIA = String.raw`using System;
using System.Runtime.InteropServices;
namespace FiloEnergia {
  public static class Energia {
    [DllImport("powrprof.dll")] static extern uint PowerGetEffectiveOverlayScheme(out Guid schema);
    [DllImport("powrprof.dll")] static extern uint PowerSetActiveOverlayScheme(Guid schema);
    [DllImport("powrprof.dll")] static extern uint PowerGetActiveScheme(IntPtr radice, out IntPtr schema);
    [DllImport("powrprof.dll")] static extern uint PowerSetActiveScheme(IntPtr radice, ref Guid schema);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
    static readonly Guid Risparmio = new Guid("961cc777-2547-4f9d-8174-7d86181b8a7a");
    static readonly Guid Prestazioni = new Guid("ded574b5-45a0-4f42-8737-46345c09c238");
    static readonly Guid PianoBilanciato = new Guid("381b4222-f694-41f0-9685-ff5bb260df2e");
    static readonly Guid PianoRisparmio = new Guid("a1841308-3541-4fab-bc81-f71556f20b4a");
    static readonly Guid PianoPrestazioni = new Guid("8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c");
    static Guid Piano() {
      IntPtr p;
      if (PowerGetActiveScheme(IntPtr.Zero, out p) != 0 || p == IntPtr.Zero) return Guid.Empty;
      Guid g = (Guid)Marshal.PtrToStructure(p, typeof(Guid));
      LocalFree(p);
      return g;
    }
    public static string Leggi() {
      Guid piano = Piano();
      if (piano == PianoRisparmio) return "risparmio";
      if (piano == PianoPrestazioni) return "prestazioni";
      Guid o;
      if (PowerGetEffectiveOverlayScheme(out o) != 0) return "";
      return o == Risparmio ? "risparmio" : o == Prestazioni ? "prestazioni" : "bilanciata";
    }
    public static string Metti(string quale) {
      Guid piano = Piano();
      if (piano == PianoRisparmio || piano == PianoPrestazioni) {
        Guid b = PianoBilanciato;
        PowerSetActiveScheme(IntPtr.Zero, ref b);
      }
      PowerSetActiveOverlayScheme(quale == "risparmio" ? Risparmio : quale == "prestazioni" ? Prestazioni : Guid.Empty);
      return Leggi();
    }
  }
}
`;

// Le finestre che l'utente vede come sue, dalla prima davanti. Senza titolo, o di un'altra finestra, non lo sono.
// Esci è la domanda che Windows fa a un programma prima di un aggiornamento: chi non può risponde di no, e resta.
const CS_FINESTRE = String.raw`using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
namespace FiloFinestre {
  public static class Finestre {
    delegate bool Visita(IntPtr h, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumWindows(Visita v, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cosa);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint come, uint ms, out IntPtr esito);
    static List<IntPtr> Di(int[] processi, bool viste) {
      List<IntPtr> trovate = new List<IntPtr>();
      EnumWindows(delegate(IntPtr h, IntPtr p) {
        uint pid;
        GetWindowThreadProcessId(h, out pid);
        if (processi != null && Array.IndexOf(processi, (int)pid) < 0) return true;
        if (!viste || (IsWindowVisible(h) && GetWindow(h, 4) == IntPtr.Zero && GetWindowTextLength(h) > 0)) trovate.Add(h);
        return true;
      }, IntPtr.Zero);
      return trovate;
    }
    public static string[] Elenco() {
      List<string> righe = new List<string>();
      foreach (IntPtr h in Di(null, true)) {
        uint pid;
        GetWindowThreadProcessId(h, out pid);
        righe.Add(h.ToInt64().ToString() + ":" + pid.ToString());
      }
      return righe.ToArray();
    }
    public static int Quante(int[] processi) { return Di(processi, true).Count; }
    public static int Chiudi(int[] processi) {
      List<IntPtr> f = Di(processi, true);
      foreach (IntPtr h in f) PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero);
      return f.Count;
    }
    public static bool Esci(int[] processi) {
      List<IntPtr> f = Di(processi, false);
      IntPtr esito;
      foreach (IntPtr h in f) {
        if (SendMessageTimeout(h, 0x11, IntPtr.Zero, new IntPtr(1), 2, 1500, out esito) == IntPtr.Zero || esito == IntPtr.Zero) return false;
      }
      foreach (IntPtr h in f) SendMessageTimeout(h, 0x16, new IntPtr(1), new IntPtr(1), 2, 1500, out esito);
      return f.Count > 0;
    }
  }
}
`;

// La finestra davanti in pixel veri, col suo schermo (#4306). Il desktop e la barra non sono una finestra in cui si
// lavora. A schermo intero: copre tutto lo schermo, e non è una finestra ingrandita con la barra di Windows nascosta.
const CS_DAVANTI = String.raw`using System;
using System.Text;
using System.Runtime.InteropServices;
namespace FiloDavanti {
  public static class Davanti {
    [StructLayout(LayoutKind.Sequential)] struct Rett { public int l, t, r, b; }
    [StructLayout(LayoutKind.Sequential)] struct Schermo { public int cb; public Rett tutto; public Rett lavoro; public uint segni; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rett r);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint come);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref Schermo s);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int cosa);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr come);
    public static string Leggi() {
      try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}
      IntPtr h = GetForegroundWindow();
      if (h == IntPtr.Zero) return "";
      StringBuilder nome = new StringBuilder(64);
      GetClassName(h, nome, 64);
      string c = nome.ToString();
      if (c == "Progman" || c == "WorkerW" || c.StartsWith("Shell_")) return "";
      Rett r;
      Schermo s = new Schermo();
      s.cb = Marshal.SizeOf(typeof(Schermo));
      if (!GetWindowRect(h, out r) || !GetMonitorInfo(MonitorFromWindow(h, 2), ref s)) return "";
      bool copre = r.l <= s.tutto.l && r.t <= s.tutto.t && r.r >= s.tutto.r && r.b >= s.tutto.b;
      bool ingrandita = IsZoomed(h) && (GetWindowLong(h, -16) & 0x00C00000) == 0x00C00000;
      return s.tutto.l + "," + s.tutto.t + "," + (s.tutto.r - s.tutto.l) + "," + (s.tutto.b - s.tutto.t) + "," + (copre && !ingrandita ? "1" : "0");
    }
  }
}
`;

function script({ PS_INIZIO, SH_INIZIO, psCompila }) {
  return {
    win32: {
      'av-finestra': PS_INIZIO + psCompila(CS_DAVANTI) + String.raw`Dice 'finestra' ([FiloDavanti.Davanti]::Leggi())
`,
      // Aspetta qui la fine dello schermo intero: un processo solo che dorme, non uno nuovo a ogni controllo.
      'av-intero-finito': PS_INIZIO + psCompila(CS_DAVANTI) + String.raw`$fine = (Get-Date).AddSeconds(120)
while ((Get-Date) -lt $fine) {
  if (-not ([FiloDavanti.Davanti]::Leggi()).EndsWith(',1')) { break }
  Start-Sleep -Seconds 3
}
Dice 'finestra' ([FiloDavanti.Davanti]::Leggi())
`,
      // La proprietà della carica che Windows tiene per i dispositivi Bluetooth: a passi del 10%, senza permessi.
      'av-carica': PS_INIZIO + String.raw`$chiesti = @(([string]$env:FILO_SIS_INDIRIZZI) -split ',' | Where-Object { $_ -match '^[0-9A-F]{12}$' })
if ($chiesti.Count -eq 0) { Dice 'voci' '[]'; exit 0 }
try {
  $suoi = @(Get-PnpDevice -PresentOnly | Where-Object { $id = ([string]$_.InstanceId).ToUpper(); $id.StartsWith('BTH') -and (@($chiesti | Where-Object { $id.Contains($_) }).Count -gt 0) })
  $voci = New-Object System.Collections.ArrayList
  if ($suoi.Count -gt 0) {
    foreach ($p in @($suoi | Get-PnpDeviceProperty -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' -ErrorAction SilentlyContinue)) {
      if ($null -ne $p.Data) { $null = $voci.Add([ordered]@{ i = [string]$p.InstanceId; c = [int]$p.Data }) }
    }
  }
  Dice 'voci' (ConvertTo-Json -InputObject @($voci) -Compress)
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
      // Tempi di processore e di grafica cumulati dall'avvio di ogni processo: la velocità la fa la differenza fra due
      // letture, senza aspettare qui dentro.
      'bat-misura': PS_INIZIO + String.raw`$gpu = @{}
$conGpu = '0'
try {
  foreach ($g in @(Get-CimInstance -ClassName Win32_PerfRawData_GPUPerformanceCounters_GPUEngine -ErrorAction Stop)) {
    if ([string]$g.Name -match '^pid_(\d+)_') {
      $chi = [int]$Matches[1]
      $conGpu = '1'
      $gpu[$chi] = [double]$gpu[$chi] + [double]$g.UtilizationPercentage / 10000000
    }
  }
} catch {}
$finestre = @{}
$percorsi = @{}
foreach ($p in @(Get-Process)) {
  try {
    if ($p.MainWindowHandle -ne [IntPtr]::Zero) {
      $finestre[[int]$p.Id] = [string]$p.Description
      $percorsi[[int]$p.Id] = [string]$p.Path
    }
  } catch {}
}
$voci = New-Object System.Collections.ArrayList
$ora = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
foreach ($w in @(Get-CimInstance -ClassName Win32_Process -Property ProcessId,ParentProcessId,Name,KernelModeTime,UserModeTime,WorkingSetSize,CreationDate)) {
  $chi = [int]$w.ProcessId
  if ($chi -eq 0) { continue }
  $nato = 0
  if ($null -ne $w.CreationDate) { $nato = ([DateTimeOffset]$w.CreationDate).ToUnixTimeMilliseconds() }
  $v = [ordered]@{ p = $chi; g = [int]$w.ParentProcessId; n = [string]$w.Name; c = [math]::Round(([double]$w.KernelModeTime + [double]$w.UserModeTime) / 10000000, 2); m = [math]::Round([double]$w.WorkingSetSize / 1048576); a = $nato }
  if ($gpu.ContainsKey($chi)) { $v.x = [math]::Round([double]$gpu[$chi], 3) }
  if ($finestre.ContainsKey($chi)) { $v.f = 1; $v.d = $finestre[$chi]; $v.e = $percorsi[$chi] }
  $null = $voci.Add($v)
}
Dice 'ora' ([string]$ora)
Dice 'gpu' $conGpu
try {
  $l = @(Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightness -ErrorAction Stop | Where-Object { $_.Active })
  if ($l.Count -gt 0) { Dice 'luminosita' ([string]$l[0].CurrentBrightness) }
} catch {}
Dice 'processi' (ConvertTo-Json -Compress -Depth 3 -InputObject $voci.ToArray())
` + psCompila(CS_FINESTRE) + String.raw`try { Dice 'finestre' ([FiloFinestre.Finestre]::Elenco() -join ' ') } catch {}
`,
      'bat-luminosita': PS_INIZIO + String.raw`$l = [string]$env:FILO_SIS_LUMINOSITA
if ($l -notmatch '^[0-9]{1,3}$') { Dice 'errore' 'luce-non-comandabile'; exit 0 }
try {
  $m = @(Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightnessMethods -ErrorAction Stop | Where-Object { $_.Active })
  if ($m.Count -eq 0) { Dice 'errore' 'luce-non-comandabile'; exit 0 }
  foreach ($x in $m) { $null = Invoke-CimMethod -InputObject $x -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = [byte]$l } -ErrorAction Stop }
  Start-Sleep -Milliseconds 300
  $d = @(Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightness -ErrorAction Stop | Where-Object { $_.Active })
  Dice 'luminosita' ([string]$d[0].CurrentBrightness)
} catch { Dice 'errore' 'luce-non-comandabile'; Dice 'dettaglio' $_.Exception.Message }
`,
      'bat-modalita': PS_INIZIO + psCompila(CS_ENERGIA) + String.raw`$quale = [string]$env:FILO_SIS_MODALITA
try {
  if ($quale -eq '') { $r = [FiloEnergia.Energia]::Leggi() }
  elseif (@('risparmio', 'bilanciata', 'prestazioni') -contains $quale) { $r = [FiloEnergia.Energia]::Metti($quale) }
  else { Dice 'errore' 'modalita-ignota'; exit 0 }
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message; exit 0 }
if ($r -eq '') { Dice 'errore' 'non-supportato'; exit 0 }
Dice 'modalita' $r
`,
      // La capacità di progetto non sta in tutte le macchine nelle classi WMI (o vuole l'amministratore): il rapporto di
      // powercfg ce l'ha sempre, e si legge e si butta.
      'bat-salute': PS_INIZIO + String.raw`$piena = 0; $progetto = 0; $cicli = 0
try {
  foreach ($b in @(Get-CimInstance -Namespace root/wmi -ClassName BatteryFullChargedCapacity -ErrorAction Stop)) { $piena += [double]$b.FullChargedCapacity }
  foreach ($b in @(Get-CimInstance -Namespace root/wmi -ClassName BatteryStaticData -ErrorAction Stop)) { $progetto += [double]$b.DesignedCapacity }
} catch {}
try { foreach ($b in @(Get-CimInstance -Namespace root/wmi -ClassName BatteryCycleCount -ErrorAction Stop)) { $cicli = [math]::Max($cicli, [double]$b.CycleCount) } } catch {}
if ($piena -le 0 -or $progetto -le 0) {
  $f = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), 'filo-batteria-' + [guid]::NewGuid().ToString('N') + '.xml')
  try {
    $null = & powercfg.exe /batteryreport /xml /output $f 2>$null
    $x = New-Object System.Xml.XmlDocument
    $x.Load($f)
    $piena = 0; $progetto = 0
    foreach ($b in @($x.GetElementsByTagName('Battery'))) {
      $piena += [double]$b.FullChargeCapacity
      $progetto += [double]$b.DesignCapacity
      if ($b.CycleCount) { $cicli = [math]::Max($cicli, [double]$b.CycleCount) }
    }
  } catch { Dice 'dettaglio' $_.Exception.Message } finally { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue }
}
Dice 'piena' ([string][int64]$piena)
Dice 'progetto' ([string][int64]$progetto)
Dice 'cicli' ([string][int64]$cicli)
`,
      // La X di ogni finestra: il programma chiede di salvare da sé. Chi, senza più finestre, resta acceso accanto
      // all'orologio riceve la domanda di uscire. Chiuso vuol dire che non c'è più il processo. Mai Stop-Process.
      'bat-chiudi': PS_INIZIO + psCompila(CS_FINESTRE) + String.raw`$nome = [string]$env:FILO_SIS_NOME
if ($nome -eq '') { Dice 'errore' 'nessun-programma'; exit 0 }
$sessione = (Get-Process -Id $PID).SessionId
function Vivi { @(Get-Process | Where-Object { $_.ProcessName -eq $nome -and $_.SessionId -eq $sessione } | ForEach-Object { [int]$_.Id }) }
function Conta($vivi) { if (@($vivi).Count -eq 0) { 0 } else { [FiloFinestre.Finestre]::Quante([int[]]@($vivi)) } }
$vivi = @(Vivi)
if ($vivi.Count -eq 0) { Dice 'errore' 'nessun-programma'; exit 0 }
$null = [FiloFinestre.Finestre]::Chiudi([int[]]$vivi)
$fine = (Get-Date).AddSeconds(8)
$vuote = 0
while ($true) {
  Start-Sleep -Milliseconds 400
  $vivi = @(Vivi)
  $viste = Conta $vivi
  # Un secondo e mezzo senza finestre: chi esce da sé ha avuto il tempo di farlo.
  if ($viste -eq 0) { $vuote += 1 } else { $vuote = 0 }
  if ($vivi.Count -eq 0 -or $vuote -ge 4 -or (Get-Date) -gt $fine) { break }
}
if ($vivi.Count -eq 0) { Dice 'chiuso' '1'; exit 0 }
if ($viste -gt 0) { Dice 'chiuso' '0'; exit 0 }
if ([FiloFinestre.Finestre]::Esci([int[]]$vivi)) {
  $fine = (Get-Date).AddSeconds(5)
  while ($true) {
    Start-Sleep -Milliseconds 400
    if (@(Vivi).Count -eq 0) { Dice 'chiuso' '1'; exit 0 }
    if ((Get-Date) -gt $fine) { break }
  }
}
Dice 'sfondo' '1'
Dice 'chiuso' '0'
`,
    },
    darwin: {
      // La prima finestra normale dall'alto: i suoi bordi non chiedono il permesso di registrare lo schermo.
      'av-finestra': SH_INIZIO + String.raw`r=$(osascript -l JavaScript -e 'ObjC.import("CoreGraphics"); var l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0))) || []; var f = l.filter(function (w) { return w.kCGWindowLayer === 0; })[0]; f ? [f.kCGWindowBounds.X, f.kCGWindowBounds.Y, f.kCGWindowBounds.Width, f.kCGWindowBounds.Height].join(",") : ""' 2>/dev/null)
dice finestra "$r"
`,
      'bat-misura': SH_INIZIO + String.raw`export LC_ALL=C
dice blocco processi
ps -Ao pid=,ppid=,rss=,etime=,time=,comm= 2>/dev/null | grezzo
dice blocco davanti
lsappinfo visibleProcessList 2>/dev/null | grezzo
dice blocco schermo
{ ioreg -r -c AppleARMBacklight -d 1; ioreg -r -c AppleBacklightDisplay -d 1; } 2>/dev/null | grep '"brightness"' | grezzo
`,
      'bat-davanti': SH_INIZIO + String.raw`dice blocco davanti
lsappinfo visibleProcessList 2>/dev/null | grezzo
`,
      // Cambiarla vuole un amministratore (pmset da root): qui si legge soltanto.
      'bat-modalita': SH_INIZIO + String.raw`dice blocco pmset
pmset -g 2>/dev/null | grep -i 'powermode' | grezzo
`,
      'bat-salute': SH_INIZIO + String.raw`dice blocco batteria
ioreg -r -c AppleSmartBattery -d 1 2>/dev/null | grep -E '"(DesignCapacity|AppleRawMaxCapacity|NominalChargeCapacity|MaxCapacity|CycleCount)" =' | grezzo
`,
      'bat-chiudi': SH_INIZIO + String.raw`A="$FILO_SIS_APP"
case "$A" in /*.app) ;; *) dice errore nessun-programma; exit 0 ;; esac
[ -d "$A" ] || { dice errore nessun-programma; exit 0; }
aperto() { ps -Ao comm= 2>/dev/null | grep -qF "$A/Contents/MacOS/"; }
aperto || { dice errore nessun-programma; exit 0; }
osascript - "$A" <<'APPLESCRIPT' 2>&1 | grezzo
on run argv
  ignoring application responses
    tell application (item 1 of argv) to quit
  end ignoring
end run
APPLESCRIPT
n=0
while [ $n -lt 20 ]; do
  aperto || break
  n=$((n + 1)); sleep 0.4
done
if aperto; then dice chiuso 0; else dice chiuso 1; fi
`,
    },
    linux: {},
  };
}

const AMBIENTE = { 'bat-misura': [], 'bat-modalita': ['MODALITA'], 'bat-salute': [], 'bat-chiudi': ['NOME', 'APP'], 'bat-luminosita': ['LUMINOSITA'], 'bat-davanti': [] };
const TEMPI_MS = { 'bat-misura': 30000, 'bat-modalita': 20000, 'bat-salute': 40000, 'bat-chiudi': 30000, 'bat-luminosita': 15000, 'bat-davanti': 8000 };

function parametri(comando, q, piattaforma, nomeValido) {
  if (comando === 'bat-luminosita') {
    if (!Number.isInteger(q.luminosita) || q.luminosita < 0 || q.luminosita > 100) throw new Error('luminosità non valida');
    return { LUMINOSITA: String(q.luminosita) };
  }
  if (comando === 'bat-modalita') {
    if (q.modalita == null) return {};
    if (!MODALITA.includes(q.modalita)) throw new Error('modalità di alimentazione sconosciuta');
    return { MODALITA: q.modalita };
  }
  if (comando !== 'bat-chiudi') return {};
  const errore = nomeValido(q.nome);
  if (errore) throw new Error(`nome del programma ${errore}`);
  if (piattaforma === 'darwin' && !/^\/.+\.app$/.test(q.nome)) throw new Error('programma non valido');
  return piattaforma === 'darwin' ? { APP: q.nome } : { NOME: q.nome };
}

// ── Le letture, in una forma sola: { ora, gpu, luminosita, processi: [{ pid, padre, nome, cpuS, gpuS, memoriaMB,
// nato, app: { chiave, nome, chiudi } | null, icona, finestre }] }. `icona`: da dove la prende iconeProgrammi.js;
// `finestre`: quelle del processo, coi nomi di davanti(), o null dove non si sanno ──

function daWindows(u) {
  const lista = elencoPs(jsonDi(u.primo('processi')));
  const ora = Number(u.primo('ora'));
  if (!lista || !lista.length || !(ora > 0)) return null;
  const luce = intero(u.primo('luminosita'));
  const elenco = u.primo('finestre');
  const diChi = new Map();
  for (const c of String(elenco || '').split(' ')) {
    const [h, pid] = c.split(':');
    if (h && pid) diChi.set(Number(pid), [...(diChi.get(Number(pid)) || []), h]);
  }
  return {
    ora,
    gpu: u.primo('gpu') === '1',
    luminosita: luce != null && luce >= 0 && luce <= 100 ? luce : null,
    processi: lista.filter((v) => v && Number.isInteger(v.p)).map((v) => {
      const nome = String(v.n || '').replace(/\.exe$/i, '');
      const conFinestra = v.f === 1 && !/^(explorer|applicationframehost|textinputhost|systemsettings|shellexperiencehost|startmenuexperiencehost)$/i.test(nome);
      return {
        pid: v.p, padre: v.g, nome, cpuS: Number(v.c) || 0, gpuS: Number(v.x) || 0, memoriaMB: Number(v.m) || 0, nato: Number(v.a) || 0,
        app: conFinestra ? { chiave: nome.toLowerCase(), nome: String(v.d || '').trim() || nome, chiudi: nome } : null,
        icona: conFinestra && v.e ? String(v.e) : null, finestre: elenco == null ? null : diChi.get(v.p) || [],
      };
    }),
  };
}

// «[[GG-]HH:]MM:SS[.cc]» di ps, in secondi.
function secondiDaPs(t) {
  const m = /^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+(?:[.,]\d+)?)$/.exec(String(t || '').trim());
  return m ? Number(m[1] || 0) * 86400 + Number(m[2] || 0) * 3600 + Number(m[3]) * 60 + Number(m[4].replace(',', '.')) : 0;
}

// «ASN:0x0-0x1e01e-"Google_Chrome": ASN:…», dalla prima davanti: su Mac l'ordine è dei programmi, non delle finestre.
const nomeMac = (n) => String(n).replace(/[_\s]+/g, ' ').trim().toLowerCase();
const davantiMac = (righe) => { const l = [...righe.join(' ').matchAll(/"([^"]+)"/g)].map((m) => nomeMac(m[1])); return l.length ? [...new Set(l)] : null; };

function daMac(u, ora) {
  const processi = [];
  const davanti = davantiMac(u.blocco('davanti') || []);
  for (const r of u.blocco('processi')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(.+)$/.exec(r);
    if (!m) continue;
    const dove = m[6].trim();
    const a = /^((?:\/System)?\/Applications\/.*?\.app|\/Users\/[^/]+\/Applications\/.*?\.app)\//.exec(dove);
    const suo = a ? path.posix.basename(a[1], '.app') : '';
    processi.push({
      pid: Number(m[1]), padre: Number(m[2]), nome: path.posix.basename(dove), memoriaMB: Number(m[3]) / 1024,
      nato: ora - secondiDaPs(m[4]) * 1000, cpuS: secondiDaPs(m[5]), gpuS: 0,
      app: a ? { chiave: a[1], nome: suo, chiudi: a[1] } : null,
      icona: a ? a[1] : null, finestre: !davanti ? null : a && davanti.includes(nomeMac(suo)) ? [nomeMac(suo)] : [],
    });
  }
  if (!processi.length) return null;
  const luce = /"brightness"=\{([^}]*)\}/.exec(u.blocco('schermo').join('\n'));
  const campo = (n) => { const m = luce && new RegExp(`"${n}"=(\\d+)`).exec(luce[1]); return m ? Number(m[1]) : NaN; };
  const max = campo('max');
  const valore = campo('value');
  return { ora, gpu: false, luminosita: max > 0 && valore >= 0 ? Math.round((valore / max) * 100) : null, processi };
}

// ── Linux: /proc e /sys ──

const leggiFile = (...p) => { try { return fs.readFileSync(path.join(...p), 'utf8'); } catch (_) { return null; } };
const elenca = (...p) => { try { return fs.readdirSync(path.join(...p)); } catch (_) { return []; } };
// Il conto dei tempi in /proc è in centesimi di secondo su ogni architettura che Electron conosce.
const TACCHE = 100;
const BIN_COMUNI = new Set(['/bin', '/usr/bin', '/usr/local/bin', '/usr/games', '/sbin', '/usr/sbin', '/snap/bin']);

// Chi esegue i programmi degli altri: una voce del menu che passa di qui dà il nome a sé stessa, non a lui.
const LANCIATORI = /^(sh|bash|dash|zsh|flatpak|snap|python[\d.]*|java|javaw|wine\d*|perl|ruby|node|electron\d*|gjs|mono|pkexec|gtk-launch|xdg-open)$/i;
// Un'app web, un gioco, un documento: la voce apre una cosa sola dentro un programma che fa anche altro.
const contenuto = (a) => /^--app(-id)?=/.test(a) || (!a.startsWith('-') && (/^[a-z][a-z0-9+.-]*:\S/i.test(a) || /[\\/]/.test(a) || /\.(py|jar|exe|sh|js|html?|AppImage)$/i.test(a)));

// Le voci del menu del desktop: quelle dicono che un processo è un programma dell'utente, e come si chiama. Più voci
// dello stesso programma: vale quella che lo apre com'è, con meno opzioni.
function vociDesktop(radice = '/', casa = os.homedir()) {
  const dove = ['usr/share/applications', 'usr/local/share/applications', 'var/lib/flatpak/exports/share/applications', 'var/lib/snapd/desktop/applications']
    .map((d) => path.join(radice, d));
  dove.push(path.join(casa, '.local', 'share', 'applications'));
  // Lo stesso file in una cartella dopo prende il posto di quello prima, anche solo per nasconderlo.
  const file = new Map();
  for (const d of dove) for (const f of elenca(d).filter((x) => x.endsWith('.desktop'))) { file.delete(f); file.set(f, d); }
  const voci = [];
  for (const [f, d] of file) {
    const testo = (leggiFile(d, f) || '').split(/^\[(?!Desktop Entry\])/m)[0];
    const campo = (k) => { const m = new RegExp(`^${k}=(.+)$`, 'm').exec(testo); return m ? m[1].trim() : ''; };
    if (/^true$/i.test(campo('NoDisplay')) || /^true$/i.test(campo('Hidden')) || campo('Type') !== 'Application') continue;
    const nome = campo('Name\\[it\\]') || campo('Name');
    const parole = (campo('Exec').match(/"[^"]*"|\S+/g) || []).map((p) => p.replace(/^"|"$/g, ''));
    const i = parole.findIndex((p) => p !== 'env' && !/^[A-Z_]+=/.test(p));
    if (!nome || i < 0) continue;
    const opzioni = parole.slice(i + 1).filter((a) => a && !/^(%\w|@@\w?)$/.test(a));
    let comando = parole[i];
    if (LANCIATORI.test(path.basename(comando))) {
      const m = /--command=(\S+)/.exec(opzioni.join(' '));
      if (!m) continue;
      comando = m[1];
    } else if (opzioni.some(contenuto)) continue;
    voci.push({ nome, comando, icona: campo('Icon'), opzioni: opzioni.length });
  }
  voci.sort((a, b) => a.opzioni - b.opzioni);
  const perNome = new Map();
  const perCartella = new Map();
  const icone = new Map();
  const segna = (m, k, v) => { if (!m.has(k)) m.set(k, v.nome); };
  for (const v of voci) {
    segna(perNome, path.basename(v.comando).toLowerCase(), v);
    if (v.icona && !icone.has(v.nome)) icone.set(v.nome, v.icona);
  }
  for (const v of voci) {
    try {
      const vero = fs.realpathSync(v.comando.startsWith('/') ? v.comando : path.join(radice, 'usr/bin', v.comando));
      if (LANCIATORI.test(path.basename(vero))) continue;
      segna(perNome, path.basename(vero).toLowerCase(), v);
      if (!BIN_COMUNI.has(path.dirname(vero))) segna(perCartella, path.dirname(vero), v);
    } catch (_) {}
  }
  return { perNome, perCartella, icone };
}

let desktopLetto = null;
function desktop() {
  if (!desktopLetto || Date.now() - desktopLetto.quando > 10 * 60 * 1000) desktopLetto = { quando: Date.now(), voci: vociDesktop() };
  return desktopLetto.voci;
}

function gpuDaFdinfo(radice, pid) {
  let ns = 0;
  let trovata = false;
  const visti = new Set();
  for (const f of elenca(radice, 'proc', pid, 'fdinfo')) {
    const t = leggiFile(radice, 'proc', pid, 'fdinfo', f);
    if (!t || !t.includes('drm-engine-')) continue;
    // Lo stesso cliente della scheda grafica compare in più descrittori: si conta una volta.
    const id = `${(/^drm-pdev:\s*(\S+)/m.exec(t) || [])[1]}|${(/^drm-client-id:\s*(\S+)/m.exec(t) || [])[1]}`;
    if (visti.has(id)) continue;
    visti.add(id);
    trovata = true;
    for (const m of t.matchAll(/^drm-engine-(?!capacity)[^:]+:\s*(\d+) ns/gm)) ns += Number(m[1]);
  }
  return trovata ? ns / 1e9 : null;
}

function schermoLinux(radice) {
  for (const d of elenca(radice, 'sys/class/backlight')) {
    const v = Number(leggiFile(radice, 'sys/class/backlight', d, 'brightness') ?? NaN);
    const max = Number(leggiFile(radice, 'sys/class/backlight', d, 'max_brightness') ?? NaN);
    if (max > 0 && v >= 0) return { quale: d, max, percento: Math.min(100, Math.round((v / max) * 100)) };
  }
  return null;
}
const luminositaLinux = (radice = '/') => { const s = schermoLinux(radice); return s && s.percento; };

// Il file della luminosità lo scrive solo root: la sessione dell'utente la cambia chiedendola a logind.
async function mettiLuceLinux(percento, { esegui = comando, radice = '/' } = {}) {
  const s = schermoLinux(radice);
  if (!s) return { ok: false, errore: 'luce-non-comandabile' };
  const r = await esegui('busctl', ['call', 'org.freedesktop.login1', '/org/freedesktop/login1/session/auto',
    'org.freedesktop.login1.Session', 'SetBrightness', 'ssu', 'backlight', s.quale, String(Math.max(1, Math.round((percento / 100) * s.max)))]);
  return r.ok ? { ok: true, luminosita: luminositaLinux(radice) } : { ok: false, errore: 'luce-non-comandabile' };
}

// Le finestre dalla prima davanti, chieste al gestore delle finestre. Wayland non le dice a nessuno: null.
const conX11 = () => !!process.env.DISPLAY && !process.env.WAYLAND_DISPLAY;
async function finestreLinux({ esegui = comando, si = conX11() } = {}) {
  if (!si) return null;
  const r = await esegui('xprop', ['-root', '_NET_CLIENT_LIST_STACKING'], 3000);
  return r.ok && /window id/.test(r.uscita) ? (r.uscita.match(/0x[0-9a-f]+/gi) || []).reverse() : null;
}
const pidDiFinestra = new Map();
async function finestrePerPid(opzioni) {
  const { esegui = comando } = opzioni || {};
  const ids = await finestreLinux(opzioni);
  if (!ids) return null;
  await Promise.all(ids.filter((x) => !pidDiFinestra.has(x)).map(async (x) => {
    const m = /=\s*(\d+)/.exec((await esegui('xprop', ['-id', x, '_NET_WM_PID'], 3000)).uscita);
    if (m) pidDiFinestra.set(x, Number(m[1]));
  }));
  for (const x of pidDiFinestra.keys()) if (!ids.includes(x)) pidDiFinestra.delete(x);
  const out = new Map();
  for (const [x, pid] of pidDiFinestra) out.set(pid, [...(out.get(pid) || []), x]);
  return out;
}
async function misuraLinux() {
  const perPid = await finestrePerPid();
  const l = daLinux();
  if (l) for (const p of l.processi) p.finestre = perPid ? perPid.get(p.pid) || [] : null;
  return l;
}

function daLinux({ radice = '/', voci = desktop(), uid = process.getuid ? process.getuid() : -1 } = {}) {
  const ora = Date.now();
  const acceso = Number(String(leggiFile(radice, 'proc/uptime') || '').split(' ')[0]) || 0;
  const processi = [];
  let gpu = false;
  for (const pid of elenca(radice, 'proc').filter((x) => /^\d+$/.test(x))) {
    const stat = leggiFile(radice, 'proc', pid, 'stat');
    // Il nome sta fra parentesi e può contenere spazi e parentesi: i campi si contano dall'ultima chiusa.
    const k = stat ? stat.lastIndexOf(')') : -1;
    if (k < 0) continue;
    const c = stat.slice(k + 2).split(' ');
    const comm = stat.slice(stat.indexOf('(') + 1, k);
    const cpuS = (Number(c[11]) + Number(c[12])) / TACCHE;
    let exe = '';
    let mio = false;
    try { exe = fs.readlinkSync(path.join(radice, 'proc', pid, 'exe')).replace(/ \(deleted\)$/, ''); } catch (_) {}
    try { mio = fs.statSync(path.join(radice, 'proc', pid)).uid === uid; } catch (_) { continue; }
    const nome = exe ? path.basename(exe) : comm;
    const suo = mio ? voci.perNome.get(nome.toLowerCase()) || voci.perCartella.get(path.dirname(exe)) || voci.perNome.get(comm.toLowerCase()) : null;
    // Leggere i descrittori di ogni processo costa più di quello che dice: solo chi ha lavorato.
    const g = mio && cpuS >= 1 ? gpuDaFdinfo(radice, pid) : null;
    if (g !== null) gpu = true;
    processi.push({
      pid: Number(pid), padre: Number(c[1]), nome, cpuS, gpuS: g || 0, memoriaMB: (Number(c[21]) * 4096) / 1048576,
      nato: acceso ? ora - (acceso - Number(c[19]) / TACCHE) * 1000 : 0,
      app: suo ? { chiave: `app:${suo.toLowerCase()}`, nome: suo, chiudi: suo } : null,
      icona: (suo && voci.icone && voci.icone.get(suo)) || null, finestre: null,
    });
  }
  return processi.length ? { ora, gpu, luminosita: luminositaLinux(radice), processi } : null;
}

// ── Dai processi ai programmi ──

const NOMI_SISTEMA = {
  msmpeng: 'Antivirus di Windows', dwm: 'Finestre di Windows', searchindexer: 'Ricerca di Windows', explorer: 'Esplora file',
  svchost: 'Servizi di Windows', system: 'Windows', tiworker: 'Aggiornamenti di Windows', trustedinstaller: 'Aggiornamenti di Windows',
  windowserver: 'Finestre di macOS', kernel_task: 'macOS', mds_stores: 'Spotlight', mds: 'Spotlight', mdworker_shared: 'Spotlight',
  xorg: 'Desktop', xwayland: 'Desktop', 'gnome-shell': 'Desktop', kwin_wayland: 'Desktop', kwin_x11: 'Desktop', plasmashell: 'Desktop',
};

const FILO = 'filo';
// Un figlio senza programma suo (il motore web di Teams, un aiutante) è del programma che l'ha aperto, e quello che Filo
// ha lanciato (la misura stessa, un comando del suo terminale) è di Filo. Un padre nato dopo il figlio è un altro
// processo che ha ripreso quel numero. → { app, icona }, FILO o null
function programmaDi(p, perPid, diFilo) {
  let x = p;
  for (let i = 0; x && i < 12; i += 1) {
    if (diFilo(x)) return FILO;
    if (x.app) return x;
    const su = perPid.get(x.padre);
    if (!su || su === x || (su.nato && x.nato && su.nato > x.nato + 1000)) break;
    x = su;
  }
  return null;
}

// Da due letture: quanto lavora ogni programma, in centesimi di tutta la macchina. `escludi`: i processi che Filo misura
// da sé; in `filo` torna quello che di loro non sa (la grafica) e tutto il consumo di chi lavora per lui.
function programmi(prima, dopo, { nuclei = os.cpus().length || 1, escludi = new Set() } = {}) {
  const sec = (dopo.ora - prima.ora) / 1000;
  if (!(sec > 0.2)) return null;
  const vecchi = new Map(prima.processi.map((p) => [p.pid, p]));
  const perPid = new Map(dopo.processi.map((p) => [p.pid, p]));
  const out = new Map();
  const filo = { cpu: 0, gpu: 0, memoriaMB: 0 };
  // Filo stesso ha una finestra e un nome come gli altri: chi porta il suo nome è lui.
  const chiaviFilo = new Set(dopo.processi.filter((p) => escludi.has(p.pid) && p.app).map((p) => p.app.chiave));
  const diFilo = (x) => escludi.has(x.pid) || (x.app && chiaviFilo.has(x.app.chiave));
  const parte = (a, b) => Math.max(0, a - b);
  for (const p of dopo.processi) {
    const v = vecchi.get(p.pid);
    const stesso = v && v.nome === p.nome && Math.abs((v.nato || 0) - (p.nato || 0)) < 3000;
    // Nato fra le due letture: tutto il suo tempo è di adesso. Uno vecchio mai visto prima non si sa.
    const base = stesso ? v : p.nato >= prima.ora - 1000 ? { cpuS: 0, gpuS: 0 } : p;
    const cpu = (parte(p.cpuS, base.cpuS) / sec / nuclei) * 100;
    const gpu = Math.min(100, (parte(p.gpuS, base.gpuS) / sec) * 100);
    const suo = programmaDi(p, perPid, diFilo);
    if (suo === FILO) {
      filo.gpu += gpu;
      if (!escludi.has(p.pid)) { filo.cpu += cpu; filo.memoriaMB += p.memoriaMB; }
      continue;
    }
    const app = suo && suo.app;
    const chiave = app ? app.chiave : `sistema:${p.nome.toLowerCase()}`;
    let r = out.get(chiave);
    if (!r) {
      const amico = NOMI_SISTEMA[p.nome.toLowerCase()];
      r = { chiave, nome: app ? app.nome : amico || p.nome, cpu: 0, gpu: 0, memoriaMB: 0, processi: 0, chiudi: app ? app.chiudi : null, icona: null, finestre: null, nato: null };
      out.set(chiave, r);
    }
    if (app && !r.icona) r.icona = suo.icona || null;
    if (p.finestre) r.finestre = [...new Set([...(r.finestre || []), ...p.finestre])];
    r.cpu = Math.min(100, r.cpu + cpu);
    r.gpu = Math.min(100, r.gpu + gpu);
    r.memoriaMB += p.memoriaMB;
    r.processi += 1;
    if (p.nato && (!r.nato || p.nato < r.nato)) r.nato = p.nato;
  }
  return { programmi: [...out.values()], filo: { ...filo, cpu: Math.min(100, filo.cpu), gpu: Math.min(100, filo.gpu) } };
}

// ── Modalità e salute ──

function comando(file, args, ms = 8000) {
  return new Promise((risolvi) => {
    execFile(file, args, { timeout: ms, encoding: 'utf8', windowsHide: true, env: { ...process.env, LC_ALL: 'C.UTF-8' } }, (e, out, err) => {
      risolvi({ ok: !e, manca: !!(e && e.code === 'ENOENT'), uscita: String(out || ''), errore: String(err || '') });
    });
  });
}

const DA_LINUX = { 'power-saver': 'risparmio', 'low-power': 'risparmio', quiet: 'risparmio', cool: 'risparmio', balanced: 'bilanciata', 'balanced-performance': 'bilanciata', performance: 'prestazioni' };
const A_LINUX = { risparmio: 'power-saver', bilanciata: 'balanced', prestazioni: 'performance' };

async function modalitaLinux(voluta = null, { esegui = comando, radice = '/' } = {}) {
  if (voluta) {
    const r = await esegui('powerprofilesctl', ['set', A_LINUX[voluta]]);
    if (r.manca) return { ok: false, errore: 'manca-powerprofilesctl' };
    if (!r.ok) return { ok: false, errore: 'non-cambiata' };
  }
  const [adesso, tutte] = await Promise.all([esegui('powerprofilesctl', ['get']), esegui('powerprofilesctl', ['list'])]);
  const attuale = adesso.ok ? DA_LINUX[adesso.uscita.trim()] : null;
  if (attuale) {
    if (voluta && attuale !== voluta) return { ok: false, errore: 'non-cambiata' };
    const disponibili = MODALITA.filter((m) => new RegExp(`^[* ]*${A_LINUX[m]}:`, 'm').test(tutte.uscita));
    return { ok: true, attuale, disponibili: disponibili.length ? disponibili : [...MODALITA], comandabile: true };
  }
  const file = DA_LINUX[String(leggiFile(radice, 'sys/firmware/acpi/platform_profile') || '').trim()];
  return file ? { ok: true, attuale: file, disponibili: [file], comandabile: false } : { ok: false, errore: 'manca-powerprofilesctl' };
}

function modalitaWindows(u, voluta) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  const attuale = u.primo('modalita');
  if (!MODALITA.includes(attuale)) return { ok: false, errore: 'sconosciuto' };
  if (voluta && attuale !== voluta) return { ok: false, errore: 'non-cambiata' };
  return { ok: true, attuale, disponibili: [...MODALITA], comandabile: true };
}

// powermode: 0 automatica, 1 basso consumo, 2 potenza elevata; lowpowermode è lo stesso sui Mac senza la terza.
function modalitaMac(u) {
  const testo = u.blocco('pmset').join('\n');
  const m = /\b(?:low)?powermode\s+(\d)/.exec(testo);
  if (!m) return { ok: false, errore: 'non-supportato' };
  const attuale = ['bilanciata', 'risparmio', 'prestazioni'][Number(m[1])] || 'bilanciata';
  return { ok: true, attuale, disponibili: [attuale], comandabile: false };
}

// Le batterie di questo computer, ognuna come la funzione che ne legge un campo: livello e salute partono dalle stesse.
// Mouse, cuffie e tastiere ne hanno una «Device»: non è del computer.
function batterieLinux(radice = '/') {
  const base = path.join(radice, 'sys/class/power_supply');
  return elenca(base).map((d) => (f) => { const t = leggiFile(base, d, f); return t == null ? null : t.trim(); })
    .filter((v) => v('type') === 'Battery' && v('scope') !== 'Device' && v('present') !== '0');
}

function saluteLinux(radice = '/') {
  const s = { piena: 0, progetto: 0, cicli: 0 };
  for (const v of batterieLinux(radice)) {
    const piena = Number(v('energy_full') ?? v('charge_full'));
    const progetto = Number(v('energy_full_design') ?? v('charge_full_design'));
    if (!(piena > 0) || !(progetto > 0)) continue;
    s.piena += piena;
    s.progetto += progetto;
    s.cicli = Math.max(s.cicli, Number(v('cycle_count')) || 0);
  }
  return s;
}
const saluteWindows = (u) => ({ piena: Number(u.primo('piena')), progetto: Number(u.primo('progetto')), cicli: Number(u.primo('cicli')) });
// Sui Mac con Apple Silicon «MaxCapacity» è una percentuale: la capacità vera sta in AppleRawMaxCapacity.
function saluteMac(u) {
  const t = u.blocco('batteria').join('\n');
  const n = (k) => { const m = new RegExp(`"${k}" = (\\d+)`).exec(t); return m ? Number(m[1]) : 0; };
  const max = n('MaxCapacity');
  return { piena: n('AppleRawMaxCapacity') || n('NominalChargeCapacity') || (max > 100 ? max : 0), progetto: n('DesignCapacity'), cicli: n('CycleCount') };
}

// Linux: SIGTERM ai processi di quel programma che sono ancora quelli letti; mai SIGKILL.
async function chiudiLinux(nome, { leggi = daLinux, uccidi = (pid) => process.kill(pid, 'SIGTERM'), attesaMs = 8000, passoMs = 400 } = {}) {
  const suoi = () => {
    const l = leggi();
    if (!l) return [];
    const perPid = new Map(l.processi.map((p) => [p.pid, p]));
    return l.processi.filter((p) => p.app && p.app.chiudi === nome && p.pid !== process.pid && !(perPid.get(p.padre) && (perPid.get(p.padre).app || {}).chiudi === nome));
  };
  const primi = suoi();
  if (!primi.length) return { ok: false, errore: 'nessun-programma' };
  for (const p of primi) { try { uccidi(p.pid); } catch (_) {} }
  const fine = Date.now() + attesaMs;
  while (Date.now() < fine) {
    await new Promise((r) => { setTimeout(r, passoMs); });
    if (!suoi().length) return { ok: true, chiuso: true };
  }
  return { ok: true, chiuso: false };
}
function interpretaChiudi(u) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  const c = u.primo('chiuso');
  if (c !== '0' && c !== '1') return { ok: false, errore: 'sconosciuto' };
  if (c === '0' && /-1743|not authori[sz]ed|non autorizzat/i.test(u.grezze.join('\n'))) return { ok: false, errore: 'permesso-automazione' };
  return { ok: true, chiuso: c === '1', ...(u.primo('sfondo') === '1' ? { sfondo: true } : {}) };
}

function interpretaLuce(u) {
  const errore = u.primo('errore');
  const l = intero(u.primo('luminosita'));
  return errore || l == null ? { ok: false, errore: errore || 'luce-non-comandabile' } : { ok: true, luminosita: l };
}

// Le finestre di Windows dalla prima davanti, senza accendere un PowerShell: Chromium le elenca in quell'ordine.
async function davantiWindows() {
  try {
    const l = await require('electron').desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false });
    const ids = l.map((s) => (/^window:(\d+):/.exec(s.id) || [])[1]).filter(Boolean);
    return ids.length ? ids : null;
  } catch (_) { return null; }
}

// Chi si è nascosto accanto all'orologio non ha più una finestra da cui prendere il nome, ma consuma ancora: resta il
// programma che era, col suo tasto.
function conRicordo(ricordati) {
  return (l) => {
    if (l) {
      for (const p of l.processi) if (p.app) ricordati.set(p.app.chiave, { app: p.app, icona: p.icona });
      for (const p of l.processi) if (!p.app && ricordati.has(p.nome.toLowerCase())) Object.assign(p, ricordati.get(p.nome.toLowerCase()));
    }
    return l;
  };
}

// Il computer vero, su ogni piattaforma nella stessa forma. `esegui(comando, parametri)` è eseguiScript di comandiSistema.
// Senza `luminosita` da qui non si comanda; davanti() non fa la fila dei comandi (comandiSistema.js).
function computer(esegui, piattaforma = process.platform) {
  if (piattaforma === 'win32') {
    const ricorda = conRicordo(new Map());
    return {
      misura: async () => ricorda(daWindows(await esegui('bat-misura', {}))),
      davanti: davantiWindows,
      luminosita: async (n) => interpretaLuce(await esegui('bat-luminosita', { luminosita: n })),
      modalita: async (m = null) => modalitaWindows(await esegui('bat-modalita', { modalita: m }), m),
      salute: async () => saluteWindows(await esegui('bat-salute', {})),
      chiudi: async (nome) => interpretaChiudi(await esegui('bat-chiudi', { nome })),
    };
  }
  if (piattaforma === 'darwin') {
    return {
      misura: async () => { const u = await esegui('bat-misura', {}); return daMac(u, Date.now()); },
      davanti: async () => davantiMac((await esegui('bat-davanti', {})).blocco('davanti')),
      modalita: async (m = null) => (m ? { ok: false, errore: 'admin-modalita' } : modalitaMac(await esegui('bat-modalita', {}))),
      salute: async () => saluteMac(await esegui('bat-salute', {})),
      chiudi: async (nome) => interpretaChiudi(await esegui('bat-chiudi', { nome })),
    };
  }
  return {
    misura: misuraLinux,
    davanti: () => finestreLinux(),
    luminosita: (n) => mettiLuceLinux(n),
    modalita: (m = null) => modalitaLinux(m),
    salute: async () => saluteLinux(),
    chiudi: (nome) => chiudiLinux(nome),
  };
}

module.exports = {
  script, AMBIENTE, TEMPI_MS, parametri, computer, CS_ENERGIA, CS_FINESTRE, MODALITA,
  daWindows, daMac, daLinux, vociDesktop, luminositaLinux, mettiLuceLinux, interpretaLuce, finestreLinux, finestrePerPid, davantiMac, conRicordo,
  secondiDaPs, programmi, modalitaLinux, modalitaWindows, modalitaMac,
  batterieLinux, saluteLinux, saluteWindows, saluteMac, chiudiLinux, interpretaChiudi, conX11, comando,
};
