// Cosa il riavvio (#4308) legge e tocca di Windows: script fissi, parametri nell'ambiente, e chi non risponde manca (null)
// invece di valere «no». Quando riavviare lo decide src/shared/riavvioPc.js. Mai una chiusura forzata: un programma
// riceve la sua X, e il riavvio parte senza «/f». Prove: tests/unit/scriptPowerShell.test.mjs (il resto vuole un Windows vero).
'use strict';

const { execFile, spawn } = require('node:child_process');
const path = require('node:path');
const { leggiUscita, jsonDi, elencoPs, intero } = require('../uscitaScript');

const WINDOWS = process.platform === 'win32';
const TEMPO_MS = 60 * 1000;
const CHIAVE_UNA_VOLTA = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\RunOnce';
const NOME_UNA_VOLTA = 'FiloDopoIlRiavvio';

// Le finestre che l'utente vede come sue: la regola della barra delle applicazioni, anche per la Batteria. Quelle su un
// altro desktop sono «coperte» come le finestre fantasma delle app sospese: le distingue il desktop a cui appartengono.
// Un pezzo di classe e non una classe: ogni script compila il suo C# da solo.
const CS_VISTA = String.raw`    [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("a5cd92ff-29be-454c-8d04-d82879fb3f1b")]
    interface IDesktop {
      [PreserveSig] int IsWindowOnCurrentVirtualDesktop(IntPtr h, out int si);
    }
    [StructLayout(LayoutKind.Sequential)] struct Riquadro { public int l, t, r, b; }
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetWindow(IntPtr h, uint cosa);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int i);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Riquadro r);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowTextLength(IntPtr h);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int cosa, out int v, int n);
    static IDesktop desktop;
    static bool Fantasma(IntPtr h) {
      int coperta;
      if (DwmGetWindowAttribute(h, 14, out coperta, 4) != 0 || coperta == 0) return false;
      if (coperta == 1) return true;
      if (desktop == null) { try { desktop = (IDesktop)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("aa509086-5ca9-4c25-8f95-589d3c07b48a"))); } catch { desktop = null; } }
      int qui;
      // Senza risposta la finestra conta: meglio un riavvio in meno.
      return desktop != null && desktop.IsWindowOnCurrentVirtualDesktop(h, out qui) == 0 && qui != 0;
    }
    static bool Vista(IntPtr h) {
      if (!IsWindowVisible(h)) return false;
      IntPtr padrona = GetWindow(h, 4);
      if (padrona != IntPtr.Zero && IsWindowVisible(padrona)) return false;
      int stile = GetWindowLong(h, -20);
      if ((stile & 0x40000) == 0 && (stile & 0x08000080) != 0) return false;
      Riquadro r;
      if (GetWindowTextLength(h) == 0 && !IsIconic(h) && GetWindowRect(h, out r) && (r.r - r.l <= 1 || r.b - r.t <= 1)) return false;
      return !Fantasma(h);
    }
`;
const CS_PROGRAMMI = String.raw`using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
namespace FiloRiavvio {
  public class Finestra {
    public long h; public int p; public string exe = ""; public string app = ""; public string classe = ""; public string titolo = "";
    public bool appesa; public bool chiede;
  }
  public static class Programmi {
    delegate bool Visita(IntPtr h, IntPtr p);
${CS_VISTA}    [StructLayout(LayoutKind.Sequential)] struct Sessione { public int id; public IntPtr nome; public int stato; }
    [DllImport("user32.dll")] static extern bool EnumWindows(Visita v, IntPtr p);
    [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h, Visita v, IntPtr p);
    [DllImport("user32.dll")] static extern bool IsWindowEnabled(IntPtr h);
    [DllImport("user32.dll")] static extern bool IsHungAppWindow(IntPtr h);
    [DllImport("user32.dll")] static extern IntPtr GetLastActivePopup(IntPtr h);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder t, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder t, int n);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", SetLastError = true)] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
    [DllImport("user32.dll")] static extern void SwitchToThisWindow(IntPtr h, bool tasti);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint come, bool eredita, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, uint come, StringBuilder t, ref uint n);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern int GetApplicationUserModelId(IntPtr h, ref uint n, StringBuilder t);
    [DllImport("wtsapi32.dll")] static extern bool WTSEnumerateSessions(IntPtr server, int zero, int versione, out IntPtr elenco, out int quante);
    [DllImport("wtsapi32.dll", CharSet = CharSet.Unicode)] static extern bool WTSQuerySessionInformationW(IntPtr server, int sessione, int cosa, out IntPtr testo, out int n);
    [DllImport("wtsapi32.dll")] static extern void WTSFreeMemory(IntPtr p);
    static string Titolo(IntPtr h) { StringBuilder t = new StringBuilder(1024); GetWindowText(h, t, 1024); return t.ToString(); }
    static string Classe(IntPtr h) { StringBuilder t = new StringBuilder(256); GetClassName(h, t, 256); return t.ToString(); }
    static void Chi(uint pid, Finestra f) {
      IntPtr p = OpenProcess(0x1000, false, pid);
      if (p == IntPtr.Zero) return;
      try {
        StringBuilder t = new StringBuilder(2048);
        uint n = 2048;
        if (QueryFullProcessImageName(p, 0, t, ref n)) f.exe = t.ToString();
        StringBuilder a = new StringBuilder(512);
        uint m = 512;
        if (GetApplicationUserModelId(p, ref m, a) == 0) f.app = a.ToString();
      } finally { CloseHandle(p); }
    }
    public static Finestra[] Elenco() {
      List<Finestra> trovate = new List<Finestra>();
      bool finito = EnumWindows(delegate(IntPtr h, IntPtr x) {
        if (!Vista(h)) return true;
        Finestra f = new Finestra();
        f.titolo = Titolo(h);
        uint pid;
        GetWindowThreadProcessId(h, out pid);
        f.h = h.ToInt64(); f.p = (int)pid; f.classe = Classe(h);
        uint vero = pid;
        // La finestra di un'app dello Store è del suo contenitore: il programma è il figlio.
        if (f.classe == "ApplicationFrameWindow") EnumChildWindows(h, delegate(IntPtr c, IntPtr y) {
          uint q;
          GetWindowThreadProcessId(c, out q);
          if (q != pid) { vero = q; return false; }
          return true;
        }, IntPtr.Zero);
        Chi(vero, f);
        f.appesa = IsHungAppWindow(h);
        IntPtr figlia = GetLastActivePopup(h);
        f.chiede = !IsWindowEnabled(h) || (figlia != h && IsWindowVisible(figlia));
        trovate.Add(f);
        return true;
      }, IntPtr.Zero);
      if (!finito) throw new Exception("elenco delle finestre interrotto");
      return trovate.ToArray();
    }
    static bool Sua(IntPtr h, uint pid) { uint p; GetWindowThreadProcessId(h, out p); return p == pid && p != 0; }
    public static string Chiudi(long quale, uint pid) {
      IntPtr h = new IntPtr(quale);
      if (!Sua(h, pid)) return "sparita";
      if (PostMessage(h, 0x10, IntPtr.Zero, IntPtr.Zero)) return "chiesto";
      return Marshal.GetLastWin32Error() == 5 ? "negato" : "sparita";
    }
    public static bool Davanti(long quale, uint pid) {
      IntPtr h = new IntPtr(quale);
      if (!Sua(h, pid)) return false;
      SwitchToThisWindow(GetLastActivePopup(h), true);
      return true;
    }
    public static int AltriUtenti(int mia) {
      IntPtr p; int n; int altri = 0;
      if (!WTSEnumerateSessions(IntPtr.Zero, 0, 1, out p, out n)) throw new Exception("sessioni non lette");
      int passo = Marshal.SizeOf(typeof(Sessione));
      for (int i = 0; i < n; i++) {
        Sessione s = (Sessione)Marshal.PtrToStructure(new IntPtr(p.ToInt64() + i * passo), typeof(Sessione));
        if (s.id == mia || s.id == 0) continue;
        IntPtr t; int m;
        if (!WTSQuerySessionInformationW(IntPtr.Zero, s.id, 5, out t, out m)) continue;
        if (!String.IsNullOrEmpty(Marshal.PtrToStringUni(t))) altri++;
        WTSFreeMemory(t);
      }
      WTSFreeMemory(p);
      return altri;
    }
  }
}
`;

// Un'app dello Store non prende i documenti sulla riga di comando: gliela apre Windows, come «Apri con».
const CS_APRI = String.raw`using System;
using System.Runtime.InteropServices;
namespace FiloApri {
  [ComImport, InterfaceType(ComInterfaceType.InterfaceIsIUnknown), Guid("2e941141-7f97-4756-ba1d-9decde894a3d")]
  interface IAttiva {
    [PreserveSig] int ActivateApplication([MarshalAs(UnmanagedType.LPWStr)] string app, [MarshalAs(UnmanagedType.LPWStr)] string argomenti, int come, out uint pid);
    [PreserveSig] int ActivateForFile([MarshalAs(UnmanagedType.LPWStr)] string app, IntPtr voci, [MarshalAs(UnmanagedType.LPWStr)] string verbo, out uint pid);
  }
  public static class Apri {
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)] static extern int SHCreateItemFromParsingName(string percorso, IntPtr contesto, ref Guid cosa, out IntPtr voce);
    [DllImport("shell32.dll")] static extern int SHCreateShellItemArrayFromShellItem(IntPtr voce, ref Guid cosa, out IntPtr voci);
    public static bool Documento(string app, string percorso) {
      Guid diVoce = new Guid("43826d1e-e718-42ee-bc55-a1e261c37bfe");
      Guid diVoci = new Guid("b63ea76d-1f85-456f-a19c-48159efa858b");
      IntPtr voce = IntPtr.Zero, voci = IntPtr.Zero;
      try {
        if (SHCreateItemFromParsingName(percorso, IntPtr.Zero, ref diVoce, out voce) != 0) return false;
        if (SHCreateShellItemArrayFromShellItem(voce, ref diVoci, out voci) != 0) return false;
        IAttiva a = (IAttiva)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("45ba127d-10a8-46ea-8ab7-56ea9078943c")));
        uint pid;
        return a.ActivateForFile(app, voci, null, out pid) == 0;
      } finally {
        if (voci != IntPtr.Zero) Marshal.Release(voci);
        if (voce != IntPtr.Zero) Marshal.Release(voce);
      }
    }
  }
}
`;
const PS_APRI = String.raw`foreach ($d in ([string]$env:FILO_SIS_DOCUMENTI).Split('|')) {
  $ok = $false
  try { $ok = [FiloApri.Apri]::Documento([string]$env:FILO_SIS_APP, $d) } catch {}
  Dice 'aperto' ([string][int]$ok)
}
`;

const PS_FINESTRE = String.raw`Parte 'finestre' {
  $nomi = @{}
  Elenco @([FiloRiavvio.Programmi]::Elenco() | ForEach-Object {
    $e = [string]$_.exe
    if ($e -and -not $nomi.ContainsKey($e)) { $nomi[$e] = ''; try { $nomi[$e] = [string][Diagnostics.FileVersionInfo]::GetVersionInfo($e).FileDescription } catch {} }
    @{ h = [string]$_.h; p = [int]$_.p; exe = $e; app = [string]$_.app; classe = [string]$_.classe; titolo = [string]$_.titolo; nome = $(if ($e) { [string]$nomi[$e] } else { '' }); appesa = [bool]$_.appesa; chiede = [bool]$_.chiede }
  })
}
`;
// La chiave dice anche quale aggiornamento aspetta; il componente COM è la risposta ufficiale. Ne basta una.
const PS_ASPETTA = String.raw`Parte 'aspetta' {
  $c = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\WindowsUpdate\Auto Update\RebootRequired'
  $quali = @()
  $chiave = Test-Path -LiteralPath $c
  if ($chiave) { $quali = @((Get-Item -LiteralPath $c).Property | Where-Object { $_ -match '^[0-9a-fA-F-]{36}$' }) }
  @{ si = ($chiave -or [bool](New-Object -ComObject Microsoft.Update.SystemInfo).RebootRequired); quali = ($quali -join ' ') }
}
`;
const PS_STATO = PS_ASPETTA + String.raw`Parte 'installa' { @{ si = [bool](New-Object -ComObject Microsoft.Update.Installer).IsBusy } }
Parte 'scade' {
  $q = $null
  foreach ($c in 'HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\StateVariables', 'HKLM:\SOFTWARE\Microsoft\WindowsUpdate\UX\Settings') {
    $v = (Get-ItemProperty -LiteralPath $c -ErrorAction SilentlyContinue).ScheduledRebootTime
    if ($v -and ([long]$v -gt 0)) { $d = [DateTime]::FromFileTimeUtc([long]$v); if ($d -gt [DateTime]::UtcNow) { $q = Ms $d; break } }
  }
  @{ ms = $q }
}
Parte 'utenti' { @{ altri = [FiloRiavvio.Programmi]::AltriUtenti((Get-Process -Id $PID).SessionId) } }
Parte 'stampa' { @{ si = (@(Get-CimInstance Win32_PrintJob -ErrorAction Stop | Where-Object { ($_.StatusMask -band 0x18) -and -not ($_.StatusMask -band 0x62) }).Count -gt 0) } }
Parte 'ascolta' {
  $n = 0
  $vivi = @(Get-Process | ForEach-Object { try { $_.Path } catch {} } | Where-Object { $_ })
  foreach ($q in 'microphone', 'webcam') {
    $r = "HKCU:\Software\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\$q"
    foreach ($k in @(Get-ChildItem -LiteralPath $r -Recurse -ErrorAction SilentlyContinue)) {
      $v = Get-ItemProperty -LiteralPath $k.PSPath -ErrorAction SilentlyContinue
      if ($null -eq $v.LastUsedTimeStop -or [long]$v.LastUsedTimeStop -ne 0 -or -not $v.LastUsedTimeStart) { continue }
      # Un programma finito di colpo resta segnato «in uso» per sempre: vale solo se c'è ancora.
      if ($k.PSChildName.Contains('#') -and $vivi -notcontains $k.PSChildName.Replace('#', '\')) { continue }
      $n += 1
    }
  }
  @{ quanti = $n }
}
Parte 'corrente' {
  Add-Type -AssemblyName System.Windows.Forms
  $c = Corrente ([Windows.Forms.SystemInformation]::PowerStatus)
  if ($null -eq $c) { throw 'non si sa' }
  @{ si = ((-not $c.batteria) -or $c.collegata); portatile = [bool]$c.batteria }
}
Parte 'password' { @{ si = ([string](Get-ItemProperty -LiteralPath 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon' -ErrorAction SilentlyContinue).AutoAdminLogon -ne '1') } }
Parte 'processi' {
  $mia = (Get-Process -Id $PID).SessionId
  $ora = Ms ([DateTime]::UtcNow)
  $out = New-Object System.Collections.ArrayList
  foreach ($w in @(Get-CimInstance -ClassName Win32_Process -Property ProcessId, SessionId, Name, ExecutablePath, KernelModeTime, UserModeTime, ReadTransferCount, WriteTransferCount, CreationDate)) {
    # Chi installa gli aggiornamenti lavora fuori dalla sessione dell'utente.
    if (($w.SessionId -ne $mia -and @('TiWorker.exe', 'msiexec.exe', 'wusa.exe') -notcontains $w.Name) -or $w.ProcessId -eq $PID) { continue }
    $null = $out.Add(@{ p = [int]$w.ProcessId; n = [string]$w.Name; e = [string]$w.ExecutablePath; a = (Ms $w.CreationDate); c = (([double]$w.KernelModeTime + [double]$w.UserModeTime) / 10000000); b = ([double]$w.ReadTransferCount + [double]$w.WriteTransferCount) })
  }
  $rete = 0
  foreach ($i in [Net.NetworkInformation.NetworkInterface]::GetAllNetworkInterfaces()) {
    if ($i.OperationalStatus -ne 'Up' -or $i.NetworkInterfaceType -eq 'Loopback') { continue }
    $s = $i.GetIPStatistics()
    $rete += $s.BytesReceived + $s.BytesSent
  }
  @{ ora = $ora; rete = $rete; processi = $out.ToArray() }
}
`;
// Per il ritorno: le cartelle aperte, i documenti recenti (i più nuovi prima) e i programmi con un'icona vicino all'orologio.
const PS_RITORNO = String.raw`Parte 'cartelle' {
  Elenco @((New-Object -ComObject Shell.Application).Windows() | ForEach-Object { try { [string]$_.Document.Folder.Self.Path } catch {} } | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Container) })
}
Parte 'recenti' {
  $sh = New-Object -ComObject WScript.Shell
  Elenco @(Get-ChildItem -LiteralPath ([Environment]::GetFolderPath('Recent')) -Filter '*.lnk' -ErrorAction Stop | Sort-Object LastWriteTime -Descending | Select-Object -First 80 | ForEach-Object { try { [string]$sh.CreateShortcut($_.FullName).TargetPath } catch {} } | Where-Object { $_ -and (Test-Path -LiteralPath $_ -PathType Leaf) })
}
Parte 'vicino' {
  Elenco @(Get-ChildItem -LiteralPath 'HKCU:\Control Panel\NotifyIconSettings' -ErrorAction SilentlyContinue | ForEach-Object { [string](Get-ItemProperty -LiteralPath $_.PSPath).ExecutablePath } | Where-Object { $_ })
}
`;
const PS_CHIUDI = String.raw`foreach ($q in ([string]$env:FILO_SIS_FINESTRE).Split(' ')) {
  if ($q -notmatch '^(\d{1,19}):(\d{1,10})$') { continue }
  $h = [long]$Matches[1]; $p = [uint32]$Matches[2]
  if ($env:FILO_SIS_DAVANTI -eq '1') { $r = [string][FiloRiavvio.Programmi]::Davanti($h, $p) } else { $r = [FiloRiavvio.Programmi]::Chiudi($h, $p) }
  Dice 'finestra' ($q + ' ' + $r)
}
`;
// Windows Update tiene il registro di ciò che ha provato: 4 e 5 sono «non riuscito» e «interrotto».
const PS_ESITO = PS_ASPETTA + String.raw`Parte 'esito' {
  $da = [long]$env:FILO_SIS_DA
  $male = 0
  foreach ($x in (New-Object -ComObject Microsoft.Update.Session).CreateUpdateSearcher().QueryHistory(0, 15)) {
    if ((Ms ([DateTime]::SpecifyKind($x.Date, 'Utc'))) -ge $da -and @(4, 5) -contains [int]$x.ResultCode) { $male += 1 }
  }
  @{ male = $male }
}
`;

function scripts() {
  const { PS_INIZIO, psCompila } = require('../comandiSistema')._interni;
  const inizio = PS_INIZIO + require('../salute/lettura').PS_PARTI;
  const conFinestre = inizio + psCompila(CS_PROGRAMMI);
  return {
    stato: conFinestre + require('../salute/offerte').PS_COMUNI + PS_FINESTRE + PS_STATO,
    aspetta: inizio + PS_ASPETTA,
    finestre: conFinestre + PS_FINESTRE,
    ritorno: inizio + PS_RITORNO,
    chiudi: conFinestre + PS_CHIUDI,
    apri: inizio + psCompila(CS_APRI) + PS_APRI,
    esito: inizio + PS_ESITO,
  };
}

async function powershell(quale, env = {}, script = null) {
  if (!WINDOWS) return null;
  // Durante la chiusura si guarda ogni pochi secondi: il PowerShell già acceso non ricompila ogni volta.
  const M = globalThis.SN_SISTEMA_MAIN;
  if (!script && (quale === 'finestre' || quale === 'chiudi') && M) {
    const e = await M.comandoDalLettore(scripts()[quale], env, TEMPO_MS);
    if (e) return e.uscita ? leggiUscita(e.uscita) : null;
  }
  const terminale = require('../terminal');
  const r = await terminale.runCommand(script || scripts()[quale], { shell: terminale.resolveShell('powershell'), env: { ...process.env, ...env }, timeoutMs: TEMPO_MS, preludio: false, tettoUscita: 8 * 1024 * 1024 });
  return leggiUscita(r.stdout);
}

// ── Dalle uscite ai fatti ───────────────────────────────────────────────────
const pari = (a, b) => path.win32.normalize(String(a || '')).toLowerCase() === path.win32.normalize(String(b || '')).toLowerCase();
const nomeExe = (p) => path.win32.basename(String(p || '')).toLowerCase();
// I pezzi di Windows che tengono una finestra senza essere un programma dell'utente.
const DI_WINDOWS = new Set(['textinputhost.exe', 'lockapp.exe', 'shellexperiencehost.exe', 'startmenuexperiencehost.exe', 'searchhost.exe', 'searchapp.exe']);
/** Le finestre divise: gli altri programmi, e se Esplora file sta copiando. `io`: l'eseguibile di Filo. */
function dividi(lette, io = process.execPath) {
  if (!Array.isArray(lette)) return { finestre: null, copia: null };
  const finestre = [];
  let copia = false;
  for (const w of lette) {
    const exe = nomeExe(w.exe);
    if (pari(w.exe, io) || DI_WINDOWS.has(exe)) continue;
    if (exe === 'explorer.exe') { if (w.classe === 'OperationStatusWindow') copia = true; continue; }
    // Un'app dello Store si chiama come la sua finestra: l'eseguibile è il contenitore.
    const nome = exe === 'applicationframehost.exe' || (w.app && !w.nome) ? w.titolo : w.nome || w.titolo || path.win32.basename(w.exe || '', '.exe');
    finestre.push({ h: String(w.h), p: w.p, exe: w.exe || '', app: w.app || '', titolo: w.titolo || '', nome: String(nome || '').trim(), appesa: w.appesa === true, chiede: w.chiede === true });
  }
  return { finestre, copia };
}

const campo = (u, n, k) => { const v = jsonDi(u.primo(n)); return v && v[k] !== undefined ? v[k] : null; };
const lista = (u, n) => { const v = jsonDi(u.primo(n)); return v == null ? null : elencoPs(v) || []; };
// Chi disegna lo schermo lavora sempre; Filo si guarda da dentro.
const NON_CONTANO = new Set(['dwm.exe', 'conhost.exe', 'csrss.exe', 'winlogon.exe']);
function daStato(u, io = process.execPath) {
  const m = jsonDi(u.primo('processi'));
  const quanti = campo(u, 'ascolta', 'quanti');
  const altri = campo(u, 'utenti', 'altri');
  return {
    aspetta: campo(u, 'aspetta', 'si'), quali: String(campo(u, 'aspetta', 'quali') || '').split(' ').filter(Boolean),
    installa: campo(u, 'installa', 'si'), scade: campo(u, 'scade', 'ms'), ...dividi(lista(u, 'finestre'), io),
    utenti: altri === null ? null : altri > 0, stampa: campo(u, 'stampa', 'si'), ascolta: quanti === null ? null : quanti > 0,
    corrente: campo(u, 'corrente', 'si'), portatile: campo(u, 'corrente', 'portatile'), password: campo(u, 'password', 'si'),
    misura: m && { ora: m.ora, rete: m.rete, processi: (elencoPs(m.processi) || []).filter((x) => !pari(x.e, io) && !NON_CONTANO.has(String(x.n).toLowerCase())) },
  };
}

/** Un aggiornamento aspetta un riavvio? { aspetta, quali }; `aspetta` null se non si sa. */
async function aspetta() {
  const u = await powershell('aspetta');
  return { aspetta: u ? campo(u, 'aspetta', 'si') : null, quali: u ? String(campo(u, 'aspetta', 'quali') || '').split(' ').filter(Boolean) : [] };
}
const stato = async () => { const u = await powershell('stato'); return u && daStato(u); };
const finestre = async () => { const u = await powershell('finestre'); return u ? dividi(lista(u, 'finestre')) : { finestre: null, copia: null }; };
async function ritorno() {
  const u = await powershell('ritorno');
  return { cartelle: (u && lista(u, 'cartelle')) || [], recenti: (u && lista(u, 'recenti')) || [], vicino: (u && lista(u, 'vicino')) || [] };
}
/** Com'è andato l'aggiornamento dopo il riavvio: { aspetta, male }, null dove non si sa. */
async function esito(da) {
  const u = await powershell('esito', { FILO_SIS_DA: String(Math.round(Number(da) || 0)) });
  return { aspetta: u ? campo(u, 'aspetta', 'si') : null, male: u ? campo(u, 'esito', 'male') : null };
}
/** Qualcosa suona adesso? null se non si sa. */
async function suona() {
  const Sistema = require('../comandiSistema');
  const u = await powershell('', {}, Sistema.SCRIPT.win32['audio-elenco']);
  const r = u && require('../audioSistema').interpretaElenco(u, 'win32');
  return r && r.ok ? r.sessioni.some((s) => s.attivo) : null;
}

const perFinestre = (voci) => voci.map((w) => `${intero(w.h)}:${intero(w.p)}`).join(' ');
/** La X di ogni finestra, come la premerebbe l'utente: { 'h:p': 'chiesto' | 'negato' | 'sparita' }. */
async function chiudi(voci) {
  const u = await powershell('chiudi', { FILO_SIS_FINESTRE: perFinestre(voci), FILO_SIS_DAVANTI: '' });
  return Object.fromEntries((u ? u.voci : []).filter((v) => v.k === 'finestra').map((v) => v.v.split(' ')));
}
const davanti = (voce) => powershell('chiudi', { FILO_SIS_FINESTRE: perFinestre([voce]), FILO_SIS_DAVANTI: '1' });

// ── Il riavvio e il ritorno ─────────────────────────────────────────────────
const inSystem32 = (nome) => path.join(process.env.SystemRoot || process.env.windir || '', 'System32', nome);
const lancia = (file, args) => new Promise((ok) => { execFile(file, args, { windowsHide: true, timeout: 15000 }, (e) => ok(!e)); });
// «/g» riavvia e, dove l'utente l'ha scelto in Windows, rientra da sé. Senza «/f», e con «/t 0» che non lo sottintende: un
// programma con del lavoro non salvato può fermare il riavvio.
const riavvia = () => (WINDOWS ? lancia(inSystem32('shutdown.exe'), ['/g', '/t', '0']) : Promise.resolve(false));
// Filo fra ciò che parte al prossimo accesso, una volta sola: Windows toglie la voce da sé quando la usa.
function riapriUnaVolta(si) {
  if (!WINDOWS) return Promise.resolve(false);
  if (!si) return lancia(inSystem32('reg.exe'), ['delete', CHIAVE_UNA_VOLTA, '/v', NOME_UNA_VOLTA, '/f']);
  const { app } = require('electron');
  const comando = [process.execPath, ...(app.isPackaged ? [] : [app.getAppPath()])].map((x) => `"${x}"`).join(' ');
  return lancia(inSystem32('reg.exe'), ['add', CHIAVE_UNA_VOLTA, '/v', NOME_UNA_VOLTA, '/t', 'REG_SZ', '/d', comando, '/f']);
}
const RIPRENDONO = new Set(['chrome.exe', 'msedge.exe', 'brave.exe', 'vivaldi.exe']);
/** Torna com'era da sé, anche senza un documento da passargli. */
const riprende = (g) => RIPRENDONO.has(nomeExe(g.exe));
function avvia(file, args) {
  return new Promise((ok) => {
    try {
      const p = spawn(file, args, { detached: true, stdio: 'ignore', cwd: path.dirname(file), windowsHide: false });
      p.once('error', () => ok(false));
      p.once('spawn', () => { p.unref(); ok(true); });
    } catch (_) { ok(false); }
  });
}
/** Riapre un programma coi suoi documenti. Il percorso l'ha letto Filo da Windows, mai una pagina o un modello. */
async function riapri(g) {
  const tutti = g.documenti || [];
  const documenti = tutti.filter(globalThis.SN_RIAVVIO_PC.siRiapre);
  return await riapriCon(g, documenti) && documenti.length === tutti.length;
}
async function riapriCon(g, documenti) {
  const { shell } = require('electron');
  if (g.app && /^[\w.-]+![\w.-]+$/.test(g.app)) {
    if (!documenti.length) return avvia(path.join(process.env.SystemRoot || process.env.windir || '', 'explorer.exe'), [`shell:AppsFolder\\${g.app}`]);
    const u = await powershell('apri', { FILO_SIS_APP: g.app, FILO_SIS_DOCUMENTI: documenti.join('|') });
    const aperti = (u ? u.voci : []).filter((v) => v.k === 'aperto').map((v) => v.v === '1');
    // L'app non ha preso quel tipo di documento: lo apre il programma che Windows usa per lui.
    let tutti = true;
    for (const [i, d] of documenti.entries()) if (!aperti[i] && await shell.openPath(d)) tutti = false;
    return tutti;
  }
  if (!g.exe || !path.win32.isAbsolute(g.exe)) return false;
  if (await avvia(g.exe, [...(riprende(g) ? ['--restore-last-session'] : []), ...documenti])) return true;
  // Chi chiede l'amministratore non parte da qui: lo apre Windows, con la sua domanda. I documenti li apre a parte.
  let bene = !(await shell.openPath(g.exe));
  for (const d of documenti) if (await shell.openPath(d)) bene = false;
  return bene;
}
const apriCartella = async (d) => !(await require('electron').shell.openPath(d));

// I percorsi vicino all'orologio hanno la cartella di Windows scritta come {codice}: conta ciò che viene dopo.
function vicinoAllOrologio(vicino, processi, io = process.execPath) {
  const code = (vicino || []).map((x) => String(x).replace(/^\{[^}]+\}/, '').toLowerCase()).filter((x) => x.length > 4);
  const radice = String(process.env.SystemRoot || process.env.windir || '').toLowerCase();
  const visti = new Set();
  return (processi || []).filter((x) => {
    const e = String(x.e || '').toLowerCase();
    if (!e || visti.has(e) || pari(e, io) || (radice && e.startsWith(radice)) || !code.some((c) => e.endsWith(c))) return false;
    visti.add(e);
    return true;
  }).map((x) => ({ exe: x.e, nome: path.win32.basename(x.e, '.exe') }));
}

module.exports = {
  aspetta, stato, finestre, ritorno, esito, suona, chiudi, davanti, riavvia, riapriUnaVolta, riapri, riprende, apriCartella, vicinoAllOrologio, scripts, CS_VISTA,
  _prove: { dividi, daStato },
};
