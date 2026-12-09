// Volume, Bluetooth e Wi-Fi del computer, a comando: uno script FISSO per piattaforma, e i parametri solo nell'ambiente.
// Non è una riga di shell libera (non chiede la modalità terminale); il livello di ogni azione sta in actionLevels.js.
// Regole: patterns/il-computer-si-comanda-con-script-fissi.md; prove: tests/unit/comandiSistema.test.mjs.

'use strict';

const terminale = require('./terminal');

const PIATTAFORME = ['win32', 'linux', 'darwin'];
const PASSO_VOLUME = 10;
// Un SSID sta in 32 byte e un nome Bluetooth in 248: oltre non è un nome, e si dice invece di tagliare.
const NOME_MAX = 256;
// Il nome che l'utente dà a un dispositivo nella home (#2395): un'etichetta da riga, rifiutata col numero se più lunga.
if (!globalThis.SN_CONST) require('../../shared/constants.js');
const NOME_DATO_MAX = globalThis.SN_CONST.NOME_DISPOSITIVO_MAX;

// ── Le parti comuni degli script ─────────────────────────────────────────────

// Ogni riga di Filo comincia con «FILO:»; quello che un programma stampa di suo arriva con «| » davanti, così un
// nome di rete o di dispositivo non può fingersi una riga di Filo.
const SH_INIZIO = String.raw`dice() { printf 'FILO:%s=%s\n' "$1" "$2"; }
grezzo() { sed 's/^/| /'; }
`;

const PS_INIZIO = String.raw`$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Dice([string]$k, [string]$v) {
  $s = [regex]::Replace($v, '[^ -~]|\\', { param($m) '\u{0:x4}' -f [int][char]$m.Value })
  [Console]::Out.WriteLine('FILO:' + $k + '=' + $s)
}
`;

const PS_ATTESA = String.raw`Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -like 'IAsyncOperation?1' } | Select-Object -First 1
function Attendi($op, [Type]$tipo) {
  $t = $asTask.MakeGenericMethod($tipo).Invoke($null, @($op))
  if (-not $t.Wait(10000)) { throw 'Windows non ha risposto' }
  $t.Result
}
`;

const PS_RADIO_TIPI = String.raw`$null = [Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]
$null = [Windows.Devices.Radios.RadioState,Windows.System.Devices,ContentType=WindowsRuntime]
$null = [Windows.Devices.Radios.RadioAccessStatus,Windows.System.Devices,ContentType=WindowsRuntime]
`;

// I dispositivi abbinati in una ricerca sola, con indirizzo, collegamento e contenitore chiesti insieme (niente
// FromIdAsync, che costava un'attesa per dispositivo): lo usano lo script dell'elenco e il lettore della home
// (statoSistema.js), che lo tiene già caricato. Vuole `$asTask`. AccesoRadio è la sola regola di acceso e spento
// delle radio, anche per il giro del lettore: «Unknown» resta null, non è spento.
const PS_ELENCO_BT = String.raw`try {
  $null = [Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Bluetooth.BluetoothLEDevice,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Enumeration.DeviceInformation,Windows.Devices.Enumeration,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Enumeration.DeviceInformationKind,Windows.Devices.Enumeration,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Bluetooth.BluetoothDevice,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Bluetooth.BluetoothCacheMode,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Bluetooth.Rfcomm.RfcommDeviceServicesResult,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Bluetooth.GenericAttributeProfile.GattDeviceServicesResult,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
} catch {}
# #2395 — le date del registro di BTHPORT: SYSTEMTIME (16 byte) o FILETIME (8 byte, o un numero). ISO in UTC, o null.
function DataRegistro($v) {
  try {
    if ($v -is [byte[]]) {
      if ($v.Length -ge 16) {
        $u = { param($i) [int][BitConverter]::ToUInt16($v, $i) }
        return ([DateTime]::new((& $u 0), (& $u 2), (& $u 6), (& $u 8), (& $u 10), (& $u 12), [DateTimeKind]::Utc)).ToString('o')
      }
      if ($v.Length -eq 8) { return [DateTime]::FromFileTimeUtc([BitConverter]::ToInt64($v, 0)).ToString('o') }
    } elseif ($null -ne $v) { return [DateTime]::FromFileTimeUtc([int64]$v).ToString('o') }
  } catch {}
  return $null
}
function AccesoRadio($radio) {
  if (@($radio | Where-Object { [string]$_.State -eq 'On' }).Count -gt 0) { return $true }
  if (@($radio | Where-Object { @('Off', 'Disabled') -contains [string]$_.State }).Count -gt 0) { return $false }
  return $null
}
function AttendiElenco($op, [Type]$tipo, [int]$ms) {
  $t = $asTask.MakeGenericMethod($tipo).Invoke($null, @($op))
  if ($t.Wait($ms)) { $t.Result } else { $null }
}
function ElencoBt {
  $esito = [ordered]@{ acceso = $null; dispositivi = $null; errore = $null }
  $tutte = AttendiElenco ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]) 5000
  if ($null -eq $tutte) { $esito.errore = 'tempo-comando'; return $esito }
  $bt = @($tutte | Where-Object { [string]$_.Kind -eq 'Bluetooth' })
  if ($bt.Count -eq 0) { $esito.errore = 'nessuna-radio'; return $esito }
  $esito.acceso = AccesoRadio $bt
  $classico = 'e0cbf06c-cd8b-4647-bb8a-263b43f0f974'
  $basso = 'bb7bb05e-5972-42b5-94fc-76eaa7084d49'
  $proprieta = [string[]]@('System.Devices.Aep.DeviceAddress', 'System.Devices.Aep.IsConnected', 'System.Devices.Aep.ContainerId', 'System.Devices.Aep.ProtocolId')
  $tipo = [Windows.Devices.Enumeration.DeviceInformationKind]::AssociationEndpoint
  $abbinati = 'System.Devices.Aep.IsPaired:=System.StructuredQueryType.Boolean#True'
  $q = [string][char]34
  $protocollo = { param($id) 'System.Devices.Aep.ProtocolId:=' + $q + '{' + $id + '}' + $q }
  $insieme = [Windows.Devices.Enumeration.DeviceInformationCollection]
  $trovati = $null
  try {
    $filtro = '(' + (& $protocollo $classico) + ' OR ' + (& $protocollo $basso) + ') AND ' + $abbinati
    $trovati = AttendiElenco ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($filtro, $proprieta, $tipo)) $insieme 8000
    if ($null -eq $trovati) { $esito.errore = 'tempo-comando'; return $esito }
  } catch {
    # Una ricerca per protocollo, se Windows non accetta l'OR.
    $trovati = @()
    foreach ($p in @($classico, $basso)) {
      $parte = AttendiElenco ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync(((& $protocollo $p) + ' AND ' + $abbinati), $proprieta, $tipo)) $insieme 8000
      if ($null -eq $parte) { $esito.errore = 'tempo-comando'; return $esito }
      $trovati += @($parte)
    }
  }
  $lista = New-Object System.Collections.ArrayList
  $cercati = 0
  foreach ($d in @($trovati)) {
    $ind = ''
    try { $ind = ([string]$d.Properties['System.Devices.Aep.DeviceAddress']) -replace '[^0-9A-Fa-f]', '' } catch {}
    if ($ind.Length -ne 12) {
      $m = [regex]::Match([string]$d.Id, '([0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$')
      if ($m.Success) { $ind = $m.Value -replace '[:-]', '' }
    }
    if ($ind.Length -ne 12) { continue }
    $le = ([string]$d.Id) -like 'BluetoothLE#*'
    try { if (([string]$d.Properties['System.Devices.Aep.ProtocolId']).Trim('{}').ToLower() -eq $basso) { $le = $true } } catch {}
    $collegato = $null
    try { $c = $d.Properties['System.Devices.Aep.IsConnected']; if ($null -ne $c) { $collegato = [bool]$c } } catch {}
    $contenitore = ''
    try { $contenitore = ([string]$d.Properties['System.Devices.Aep.ContainerId']).Trim('{}').ToLower() } catch {}
    $nome = [string]$d.Name
    if ((-not $nome.Trim()) -and $le -and $cercati -lt 3) {
      $cercati += 1
      try {
        $dev = AttendiElenco ([Windows.Devices.Bluetooth.BluetoothLEDevice]::FromIdAsync($d.Id)) ([Windows.Devices.Bluetooth.BluetoothLEDevice]) 2000
        if ($null -ne $dev) { $nome = [string]$dev.Name }
      } catch {}
    }
    # #2395 — classe dichiarata e ultima volta visto e collegato, dal registro (solo i classici ci stanno).
    $classe = $null; $visto = $null; $collegatoIl = $null
    if (-not $le) {
      try {
        $reg = Get-ItemProperty -Path ('HKLM:\SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices\' + $ind.ToLower()) -ErrorAction Stop
        if ($null -ne $reg.COD) { $classe = [int64]$reg.COD }
        $visto = DataRegistro $reg.LastSeen
        $collegatoIl = DataRegistro $reg.LastConnected
      } catch {}
    }
    $null = $lista.Add([ordered]@{ indirizzo = $ind.ToLower(); nome = $nome; collegato = $collegato; le = $le; contenitore = $contenitore; classe = $classe; visto = $visto; collegatoIl = $collegatoIl })
  }
  $esito.dispositivi = @($lista)
  return $esito
}
`;

// Core Audio dell'uscita predefinita (C# 5: lo compila il PowerShell 5.1 di Windows). Lo legge anche statoSistema.js.
const CS_VOLUME = String.raw`using System;
using System.Runtime.InteropServices;
namespace FiloSistema {
  [Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioEndpointVolume {
    int f(); int g(); int h(); int i();
    int SetMasterVolumeLevelScalar(float livello, Guid contesto);
    int j();
    int GetMasterVolumeLevelScalar(out float livello);
    int k(); int l(); int m(); int n();
    int SetMute([MarshalAs(UnmanagedType.Bool)] bool muto, Guid contesto);
    int GetMute([MarshalAs(UnmanagedType.Bool)] out bool muto);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid iid, int contesto, int parametri, out IAudioEndpointVolume volume);
  }
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int f();
    int GetDefaultAudioEndpoint(int flusso, int ruolo, out IMMDevice uscita);
  }
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class EnumeratoreAudio { }
  public static class Volume {
    static IAudioEndpointVolume Uscita() {
      IMMDeviceEnumerator e = new EnumeratoreAudio() as IMMDeviceEnumerator;
      IMMDevice d = null;
      Marshal.ThrowExceptionForHR(e.GetDefaultAudioEndpoint(0, 1, out d));
      IAudioEndpointVolume v = null;
      Guid iid = typeof(IAudioEndpointVolume).GUID;
      Marshal.ThrowExceptionForHR(d.Activate(ref iid, 23, 0, out v));
      return v;
    }
    public static int Livello() {
      float x = -1;
      Marshal.ThrowExceptionForHR(Uscita().GetMasterVolumeLevelScalar(out x));
      return (int)Math.Round(x * 100);
    }
    public static void Imposta(int livello) {
      Marshal.ThrowExceptionForHR(Uscita().SetMasterVolumeLevelScalar(livello / 100f, Guid.Empty));
    }
    public static bool EMuto() {
      bool m;
      Marshal.ThrowExceptionForHR(Uscita().GetMute(out m));
      return m;
    }
    public static void ImpostaMuto(bool m) {
      Marshal.ThrowExceptionForHR(Uscita().SetMute(m, Guid.Empty));
    }
  }
}
`;

// Collegare e scollegare cuffie e casse: è la stessa richiesta che fa il tasto «Connetti» di Windows, rivolta al
// driver audio Bluetooth del dispositivo (KSPROPSETID_BtAudio). Gli altri dispositivi Windows li collega da sé.
const CS_CUFFIE = String.raw`using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
namespace FiloCuffie {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class EnumeratoreDispositivi { }
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int flusso, int stati, out IMMDeviceCollection elenco);
    int GetDefaultAudioEndpoint(int flusso, int ruolo, out IMMDevice uscita);
    int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice dispositivo);
  }
  [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection {
    int GetCount(out int quanti);
    int Item(int indice, out IMMDevice dispositivo);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid iid, int contesto, IntPtr parametri, [MarshalAs(UnmanagedType.IUnknown)] out object oggetto);
  }
  [Guid("2A07407E-6497-4A18-9787-32F79BD0D98F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDeviceTopology {
    int GetConnectorCount(out int quanti);
    int GetConnector(int indice, out IConnector connettore);
  }
  [Guid("9C2C4058-23F5-41DE-877A-DF3AF236A09E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IConnector {
    int GetConnectorType(out int tipo);
    int GetDataFlow(out int flusso);
    int ConnectTo(IntPtr altro);
    int Disconnect();
    int IsConnected(out int collegato);
    int GetConnectedTo(out IntPtr altro);
    int GetConnectorIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string id);
    int GetDeviceIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string id);
  }
  [StructLayout(LayoutKind.Sequential)]
  struct ProprietaKs { public Guid Insieme; public int Id; public int Opzioni; }
  [Guid("28F54685-06FD-11D2-B27A-00A0C9223196"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IKsControl {
    int KsProperty(ref ProprietaKs proprieta, int lunghezza, IntPtr dati, int lunghezzaDati, out int letti);
  }
  public static class Cuffie {
    static readonly Guid AudioBluetooth = new Guid("7FA06C40-B8F6-4C7E-8556-E8C33A12E54D");
    // -1: nessuna uscita audio di quel dispositivo; altrimenti quante hanno accettato la richiesta.
    public static int Comanda(string indirizzo, bool collega) {
      IMMDeviceEnumerator e = (IMMDeviceEnumerator)(new EnumeratoreDispositivi());
      IMMDeviceCollection tutti;
      Marshal.ThrowExceptionForHR(e.EnumAudioEndpoints(2, 15, out tutti));
      int n;
      Marshal.ThrowExceptionForHR(tutti.GetCount(out n));
      string cerca = indirizzo.ToLowerInvariant();
      List<string> visti = new List<string>();
      int riusciti = 0;
      for (int i = 0; i < n; i++) {
        try {
          IMMDevice d;
          if (tutti.Item(i, out d) != 0) continue;
          Guid iidTopologia = typeof(IDeviceTopology).GUID;
          object o;
          if (d.Activate(ref iidTopologia, 23, IntPtr.Zero, out o) != 0) continue;
          IConnector c;
          if (((IDeviceTopology)o).GetConnector(0, out c) != 0) continue;
          string filtro;
          if (c.GetDeviceIdConnectedTo(out filtro) != 0 || filtro == null) continue;
          string basso = filtro.ToLowerInvariant();
          if (basso.IndexOf("bth") < 0 || basso.IndexOf(cerca) < 0 || visti.Contains(basso)) continue;
          visti.Add(basso);
          IMMDevice ks;
          if (e.GetDevice(filtro, out ks) != 0) continue;
          Guid iidKs = typeof(IKsControl).GUID;
          object k;
          if (ks.Activate(ref iidKs, 23, IntPtr.Zero, out k) != 0) continue;
          ProprietaKs p = new ProprietaKs();
          p.Insieme = AudioBluetooth;
          p.Id = collega ? 0 : 1;
          p.Opzioni = 1;
          int letti;
          if (((IKsControl)k).KsProperty(ref p, Marshal.SizeOf(typeof(ProprietaKs)), IntPtr.Zero, 0, out letti) == 0) riusciti++;
        } catch { }
      }
      return visti.Count == 0 ? -1 : riusciti;
    }
  }
}
`;

// Le reti Wi-Fi che Windows conosce, e il collegamento a una di queste (wlanapi, senza netsh: il nome non passa da
// nessuna riga di comando).
const CS_WLAN = String.raw`using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
namespace FiloWlan {
  public class EsitoWlan {
    public int Codice;
    public int Interfacce;
    public List<string> Reti = new List<string>();
    public List<string> Vicine;
    public string Attuale;
    public bool Confermato;
  }
  public static class Wlan {
    [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(int versione, IntPtr riservato, out int negoziata, out IntPtr maniglia);
    [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr maniglia, IntPtr riservato);
    [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr maniglia, IntPtr riservato, out IntPtr elenco);
    [DllImport("wlanapi.dll")] static extern int WlanGetProfileList(IntPtr maniglia, ref Guid interfaccia, IntPtr riservato, out IntPtr elenco);
    [DllImport("wlanapi.dll")] static extern int WlanGetAvailableNetworkList(IntPtr maniglia, ref Guid interfaccia, int opzioni, IntPtr riservato, out IntPtr elenco);
    [DllImport("wlanapi.dll")] static extern int WlanConnect(IntPtr maniglia, ref Guid interfaccia, ref Parametri parametri, IntPtr riservato);
    [DllImport("wlanapi.dll")] static extern int WlanQueryInterface(IntPtr maniglia, ref Guid interfaccia, int codice, IntPtr riservato, out int dimensione, out IntPtr dati, IntPtr tipo);
    [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr memoria);
    [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanDeleteProfile(IntPtr maniglia, ref Guid interfaccia, string profilo, IntPtr riservato);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Parametri {
      public int Modo;
      [MarshalAs(UnmanagedType.LPWStr)] public string Profilo;
      public IntPtr Ssid;
      public IntPtr Bssid;
      public int TipoBss;
      public int Opzioni;
    }

    static IntPtr Sposta(IntPtr p, int quanto) { return new IntPtr(p.ToInt64() + quanto); }

    static List<Guid> Interfacce(IntPtr h, out int codice) {
      List<Guid> ids = new List<Guid>();
      IntPtr elenco;
      codice = WlanEnumInterfaces(h, IntPtr.Zero, out elenco);
      if (codice != 0) return ids;
      int n = Marshal.ReadInt32(elenco, 0);
      for (int i = 0; i < n; i++) {
        byte[] g = new byte[16];
        Marshal.Copy(Sposta(elenco, 8 + i * 532), g, 0, 16);
        ids.Add(new Guid(g));
      }
      WlanFreeMemory(elenco);
      return ids;
    }

    static List<string> Profili(IntPtr h, Guid id, out int codice) {
      List<string> nomi = new List<string>();
      IntPtr elenco;
      codice = WlanGetProfileList(h, ref id, IntPtr.Zero, out elenco);
      if (codice != 0) return nomi;
      int n = Marshal.ReadInt32(elenco, 0);
      for (int i = 0; i < n; i++) nomi.Add(Marshal.PtrToStringUni(Sposta(elenco, 8 + i * 516)));
      WlanFreeMemory(elenco);
      return nomi;
    }

    // #2395 — i profili salvati che l'ultima scansione di Windows vede adesso (WLAN_AVAILABLE_NETWORK, 628 byte col nome
    // del profilo in testa; 2: anche i profili delle reti nascoste). null se Windows non lo dice: nessuna rete è lontana.
    static List<string> InVista(IntPtr h, Guid id) {
      IntPtr elenco;
      if (WlanGetAvailableNetworkList(h, ref id, 2, IntPtr.Zero, out elenco) != 0) return null;
      List<string> nomi = new List<string>();
      int n = Marshal.ReadInt32(elenco, 0);
      for (int i = 0; i < n; i++) {
        string p = Marshal.PtrToStringUni(Sposta(elenco, 8 + i * 628));
        if (!string.IsNullOrEmpty(p) && !nomi.Contains(p)) nomi.Add(p);
      }
      WlanFreeMemory(elenco);
      return nomi;
    }

    // Il profilo a cui l'interfaccia è collegata adesso; null se non lo è. Codice 5: Windows non lo dice (posizione).
    static string Attuale(IntPtr h, Guid id, out int codice) {
      int dimensione;
      IntPtr dati;
      codice = WlanQueryInterface(h, ref id, 7, IntPtr.Zero, out dimensione, out dati, IntPtr.Zero);
      if (codice != 0) return null;
      string nome = Marshal.ReadInt32(dati, 0) == 1 ? Marshal.PtrToStringUni(Sposta(dati, 8)) : null;
      WlanFreeMemory(dati);
      return nome;
    }

    public static EsitoWlan Elenco() {
      EsitoWlan e = new EsitoWlan();
      IntPtr h;
      int negoziata;
      e.Codice = WlanOpenHandle(2, IntPtr.Zero, out negoziata, out h);
      if (e.Codice != 0) return e;
      try {
        int c;
        List<Guid> ids = Interfacce(h, out c);
        if (c != 0) { e.Codice = c; return e; }
        e.Interfacce = ids.Count;
        int letti = 0;
        int negati = 0;
        foreach (Guid id in ids) {
          List<string> nomi = Profili(h, id, out c);
          if (c == 0) {
            letti++;
            foreach (string nome in nomi) if (!e.Reti.Contains(nome)) e.Reti.Add(nome);
          } else if (c == 5) negati++;
          List<string> vicine = InVista(h, id);
          if (vicine != null) {
            if (e.Vicine == null) e.Vicine = new List<string>();
            foreach (string nome in vicine) if (!e.Vicine.Contains(nome)) e.Vicine.Add(nome);
          }
          int c2;
          string attuale = Attuale(h, id, out c2);
          if (attuale != null) e.Attuale = attuale;
        }
        if (letti == 0 && negati > 0) e.Codice = 5;
      } finally { WlanCloseHandle(h, IntPtr.Zero); }
      return e;
    }

    public static EsitoWlan Collega(string profilo, int attesaMs) {
      EsitoWlan e = new EsitoWlan();
      IntPtr h;
      int negoziata;
      e.Codice = WlanOpenHandle(2, IntPtr.Zero, out negoziata, out h);
      if (e.Codice != 0) return e;
      try {
        int c;
        List<Guid> ids = Interfacce(h, out c);
        if (c != 0) { e.Codice = c; return e; }
        e.Interfacce = ids.Count;
        if (ids.Count == 0) return e;
        Guid scelta = Guid.Empty;
        bool trovata = false;
        int negati = 0;
        foreach (Guid id in ids) {
          List<string> nomi = Profili(h, id, out c);
          if (c == 5) negati++;
          if (c == 0 && nomi.Contains(profilo)) { scelta = id; trovata = true; break; }
        }
        if (!trovata) { e.Codice = negati > 0 ? 5 : 1168; return e; }
        Parametri p = new Parametri();
        p.Modo = 0;
        p.Profilo = profilo;
        p.Ssid = IntPtr.Zero;
        p.Bssid = IntPtr.Zero;
        p.TipoBss = 1;
        p.Opzioni = 0;
        e.Codice = WlanConnect(h, ref scelta, ref p, IntPtr.Zero);
        if (e.Codice != 0) return e;
        DateTime fine = DateTime.Now.AddMilliseconds(attesaMs);
        while (DateTime.Now < fine) {
          Thread.Sleep(500);
          int c2;
          string attuale = Attuale(h, scelta, out c2);
          if (c2 == 5) return e;
          if (attuale == profilo) { e.Attuale = attuale; e.Confermato = true; return e; }
        }
        e.Codice = -1;
      } finally { WlanCloseHandle(h, IntPtr.Zero); }
      return e;
    }

    // #2096 — il profilo si toglie da ogni interfaccia che lo conosce; Confermato se almeno una l'ha tolto.
    public static EsitoWlan Dimentica(string profilo) {
      EsitoWlan e = new EsitoWlan();
      IntPtr h;
      int negoziata;
      e.Codice = WlanOpenHandle(2, IntPtr.Zero, out negoziata, out h);
      if (e.Codice != 0) return e;
      try {
        int c;
        List<Guid> ids = Interfacce(h, out c);
        if (c != 0) { e.Codice = c; return e; }
        e.Interfacce = ids.Count;
        int negati = 0;
        foreach (Guid id in ids) {
          List<string> nomi = Profili(h, id, out c);
          if (c == 5) negati++;
          if (c != 0 || !nomi.Contains(profilo)) continue;
          Guid scelta = id;
          int d = WlanDeleteProfile(h, ref scelta, profilo, IntPtr.Zero);
          if (d == 0) e.Confermato = true; else e.Codice = d;
        }
        if (e.Confermato) e.Codice = 0;
        else if (e.Codice == 0) e.Codice = negati > 0 ? 5 : 1168;
      } finally { WlanCloseHandle(h, IntPtr.Zero); }
      return e;
    }
  }
}
`;

const psCompila = (cs) => `try {\nAdd-Type -TypeDefinition @'\n${cs}'@\n} catch { Dice 'errore' 'compilazione'; Dice 'dettaglio' $_.Exception.Message; exit 0 }\n`;

// ── Gli script, uno per comando e per piattaforma ────────────────────────────
// Nessuno contiene un parametro: lo leggono dall'ambiente (FILO_SIS_*), e lo citano sempre fra virgolette.

const SCRIPT = {
  win32: {
    volume: PS_INIZIO + psCompila(CS_VOLUME) + String.raw`try {
  $l = [string]$env:FILO_SIS_LIVELLO
  $p = [string]$env:FILO_SIS_PASSO
  $m = [string]$env:FILO_SIS_MUTO
  if ($l -notmatch '^[0-9]{1,3}$') { $l = '' }
  if ($p -notmatch '^-?[0-9]{1,3}$') { $p = '' }
  $prima = [FiloSistema.Volume]::Livello()
  Dice 'prima' $prima
  $t = $null
  if ($l -ne '') { $t = [int]$l } elseif ($p -ne '') { $t = $prima + [int]$p }
  if ($null -ne $t) {
    if ($t -lt 0) { $t = 0 }
    if ($t -gt 100) { $t = 100 }
    [FiloSistema.Volume]::Imposta($t)
  }
  if ($m -eq '1') { [FiloSistema.Volume]::ImpostaMuto($true) }
  elseif ($m -eq '0') { [FiloSistema.Volume]::ImpostaMuto($false) }
  elseif (($null -ne $t) -and ($t -gt 0) -and (($l -ne '') -or ([int]$p -gt 0))) { [FiloSistema.Volume]::ImpostaMuto($false) }
  Dice 'volume' ([FiloSistema.Volume]::Livello())
  Dice 'muto' ([int][FiloSistema.Volume]::EMuto())
} catch { Dice 'errore' 'nessuna-uscita'; Dice 'dettaglio' $_.Exception.Message }
`,
    radio: PS_INIZIO + String.raw`$quale = 'Bluetooth'
if ($env:FILO_SIS_RADIO -eq 'wifi') { $quale = 'WiFi' }
$voglio = 'Off'
if ($env:FILO_SIS_ACCESO -eq '1') { $voglio = 'On' }
try {
` + PS_ATTESA + PS_RADIO_TIPI + String.raw`} catch { Dice 'errore' 'winrt'; Dice 'dettaglio' $_.Exception.Message; exit 0 }
try {
  $accesso = [string](Attendi ([Windows.Devices.Radios.Radio]::RequestAccessAsync()) ([Windows.Devices.Radios.RadioAccessStatus]))
  if ($accesso -ne 'Allowed') { Dice 'errore' ('accesso-' + $accesso); exit 0 }
  $tutte = Attendi ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
  $radio = @($tutte | Where-Object { [string]$_.Kind -eq $quale })
  if ($radio.Count -eq 0) { Dice 'errore' 'nessuna-radio'; exit 0 }
  foreach ($r in $radio) {
    $esito = [string](Attendi ($r.SetStateAsync([Windows.Devices.Radios.RadioState]$voglio)) ([Windows.Devices.Radios.RadioAccessStatus]))
    if ($esito -ne 'Allowed') { Dice 'errore' ('accesso-' + $esito); exit 0 }
  }
  # Una radio ci mette un attimo a cambiare: si rilegge finché è arrivata, o finché un interruttore la tiene ferma.
  $dopo = @()
  for ($i = 0; $i -lt 12; $i++) {
    Start-Sleep -Milliseconds 250
    $ora = Attendi ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]])
    $dopo = @($ora | Where-Object { [string]$_.Kind -eq $quale } | ForEach-Object { [string]$_.State })
    if (@($dopo | Where-Object { $_ -ne $voglio }).Count -eq 0) { break }
    if (@($dopo | Where-Object { $_ -eq 'Disabled' }).Count -gt 0) { break }
  }
  Dice 'stato' ($dopo -join ',')
  Dice 'acceso' ([int](@($dopo | Where-Object { $_ -eq 'On' }).Count -gt 0))
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
    // La strada di riserva: di solito l'elenco lo dà il lettore della home, già acceso (statoSistema.js).
    'bt-elenco': PS_INIZIO + String.raw`try { Remove-TypeData System.Array } catch {}
try {
` + PS_ATTESA + String.raw`} catch { Dice 'errore' 'winrt'; Dice 'dettaglio' $_.Exception.Message; exit 0 }
` + PS_ELENCO_BT + String.raw`try {
  $e = ElencoBt
  if ($e.errore) { Dice 'errore' $e.errore; exit 0 }
  Dice 'elenco' (ConvertTo-Json -InputObject $e -Compress -Depth 5)
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
    'bt-collega': PS_INIZIO + String.raw`$indirizzo = [string]$env:FILO_SIS_INDIRIZZO
if ($indirizzo -notmatch '^[0-9a-f]{12}$') { Dice 'errore' 'indirizzo'; exit 0 }
$collega = ($env:FILO_SIS_COLLEGA -eq '1')
` + psCompila(CS_CUFFIE) + String.raw`try {
  $n = [FiloCuffie.Cuffie]::Comanda($indirizzo, $collega)
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message; exit 0 }
if ($n -lt 0) { Dice 'errore' 'non-audio'; exit 0 }
if ($n -eq 0) { Dice 'errore' 'rifiutato'; exit 0 }
try {
` + PS_ATTESA + String.raw`  $null = [Windows.Devices.Bluetooth.BluetoothDevice,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
  $numero = [Convert]::ToUInt64($indirizzo, 16)
  $fine = (Get-Date).AddSeconds(12)
  $stato = ''
  while ((Get-Date) -lt $fine) {
    try {
      $dev = Attendi ([Windows.Devices.Bluetooth.BluetoothDevice]::FromBluetoothAddressAsync($numero)) ([Windows.Devices.Bluetooth.BluetoothDevice])
      if ($null -ne $dev) { $stato = [string]$dev.ConnectionStatus }
    } catch {}
    if ($collega -and $stato -eq 'Connected') { break }
    if ((-not $collega) -and $stato -eq 'Disconnected') { break }
    Start-Sleep -Milliseconds 500
  }
  Dice 'collegato' ([int]($stato -eq 'Connected'))
} catch { Dice 'collegato' '' }
`,
    // La strada di riserva, come per il Bluetooth: di solito risponde il lettore della home.
    'wifi-elenco': PS_INIZIO + psCompila(CS_WLAN) + String.raw`try {
  $e = [FiloWlan.Wlan]::Elenco()
  Dice 'codice' $e.Codice
  Dice 'interfacce' $e.Interfacce
  foreach ($n in $e.Reti) { Dice 'rete' $n }
  if ($null -ne $e.Vicine) { Dice 'vicine-lette' '1'; foreach ($n in $e.Vicine) { Dice 'vicina' $n } }
  if ($e.Attuale) { Dice 'attuale' $e.Attuale }
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
    'wifi-collega': PS_INIZIO + psCompila(CS_WLAN) + String.raw`try {
  $e = [FiloWlan.Wlan]::Collega([string]$env:FILO_SIS_RETE, 15000)
  Dice 'codice' $e.Codice
  Dice 'interfacce' $e.Interfacce
  Dice 'confermato' ([int]$e.Confermato)
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
    // #2096 — dimenticare un dispositivo abbinato: Pairing.UnpairAsync di WinRT; lo stato che torna dice com'è andata.
    'bt-dimentica': PS_INIZIO + String.raw`$indirizzo = [string]$env:FILO_SIS_INDIRIZZO
if ($indirizzo -notmatch '^[0-9a-f]{12}$') { Dice 'errore' 'indirizzo'; exit 0 }
try {
` + PS_ATTESA + String.raw`  $null = [Windows.Devices.Bluetooth.BluetoothDevice,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Bluetooth.BluetoothLEDevice,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Enumeration.DeviceUnpairingResult,Windows.Devices.Enumeration,ContentType=WindowsRuntime]
} catch { Dice 'errore' 'winrt'; Dice 'dettaglio' $_.Exception.Message; exit 0 }
try {
  $numero = [Convert]::ToUInt64($indirizzo, 16)
  $dev = $null
  try { $dev = Attendi ([Windows.Devices.Bluetooth.BluetoothDevice]::FromBluetoothAddressAsync($numero)) ([Windows.Devices.Bluetooth.BluetoothDevice]) } catch {}
  if ($null -eq $dev) { try { $dev = Attendi ([Windows.Devices.Bluetooth.BluetoothLEDevice]::FromBluetoothAddressAsync($numero)) ([Windows.Devices.Bluetooth.BluetoothLEDevice]) } catch {} }
  if ($null -eq $dev) { Dice 'errore' 'nessun-dispositivo'; exit 0 }
  $esito = Attendi ($dev.DeviceInformation.Pairing.UnpairAsync()) ([Windows.Devices.Enumeration.DeviceUnpairingResult])
  Dice 'stato' ([string]$esito.Status)
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
    'wifi-dimentica': PS_INIZIO + psCompila(CS_WLAN) + String.raw`try {
  $e = [FiloWlan.Wlan]::Dimentica([string]$env:FILO_SIS_RETE)
  Dice 'codice' $e.Codice
  Dice 'interfacce' $e.Interfacce
  Dice 'confermato' ([int]$e.Confermato)
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
  },

  linux: {
    volume: SH_INIZIO + String.raw`L="$FILO_SIS_LIVELLO"; P="$FILO_SIS_PASSO"; M="$FILO_SIS_MUTO"
case "$L" in ''|*[!0-9]*) L= ;; esac
case "$P" in ''|-|*[!0-9-]*|?*-*) P= ;; esac
case "$M" in 0|1) ;; *) M= ;; esac
if command -v wpctl >/dev/null 2>&1 && wpctl get-volume @DEFAULT_AUDIO_SINK@ >/dev/null 2>&1; then T_=wpctl
elif command -v pactl >/dev/null 2>&1 && pactl get-sink-volume @DEFAULT_SINK@ >/dev/null 2>&1; then T_=pactl
elif command -v amixer >/dev/null 2>&1 && amixer get Master >/dev/null 2>&1; then T_=amixer
else dice errore manca-audio; exit 0; fi
dice strumento "$T_"
leggi() {
  case "$T_" in
    wpctl) wpctl get-volume @DEFAULT_AUDIO_SINK@ 2>/dev/null | awk '{ printf "%d", $2 * 100 + 0.5 }' ;;
    pactl) pactl get-sink-volume @DEFAULT_SINK@ 2>/dev/null | grep -o '[0-9]*%' | head -n 1 | tr -d '%' ;;
    amixer) amixer -M get Master 2>/dev/null | grep -o '\[[0-9]*%\]' | head -n 1 | tr -d '[]%' ;;
  esac
}
muto() {
  case "$T_" in
    wpctl) if wpctl get-volume @DEFAULT_AUDIO_SINK@ 2>/dev/null | grep -q MUTED; then echo 1; else echo 0; fi ;;
    pactl) if pactl get-sink-mute @DEFAULT_SINK@ 2>/dev/null | grep -qi yes; then echo 1; else echo 0; fi ;;
    amixer) if amixer get Master 2>/dev/null | grep -q '\[off\]'; then echo 1; else echo 0; fi ;;
  esac
}
imposta() {
  case "$T_" in
    wpctl) wpctl set-volume @DEFAULT_AUDIO_SINK@ "$1%" ;;
    pactl) pactl set-sink-volume @DEFAULT_SINK@ "$1%" ;;
    amixer) amixer -q -M set Master "$1%" ;;
  esac
}
silenzia() {
  case "$T_" in
    wpctl) wpctl set-mute @DEFAULT_AUDIO_SINK@ "$1" ;;
    pactl) pactl set-sink-mute @DEFAULT_SINK@ "$1" ;;
    amixer) if [ "$1" = 1 ]; then amixer -q set Master mute; else amixer -q set Master unmute; fi ;;
  esac
}
PRIMA=$(leggi)
case "$PRIMA" in ''|*[!0-9]*) PRIMA= ;; esac
dice prima "$PRIMA"
T=
if [ -n "$L" ]; then T=$L
elif [ -n "$P" ] && [ -n "$PRIMA" ]; then T=$((PRIMA + P)); fi
if [ -n "$T" ]; then
  [ "$T" -lt 0 ] && T=0
  [ "$T" -gt 100 ] && T=100
  imposta "$T" || dice errore comando
fi
if [ -n "$M" ]; then silenzia "$M" || dice errore comando
elif [ -n "$T" ] && [ "$T" -gt 0 ] && { [ -n "$L" ] || [ "$P" -gt 0 ]; }; then silenzia 0; fi
dice volume "$(leggi)"
dice muto "$(muto)"
`,
    radio: SH_INIZIO + String.raw`A="$FILO_SIS_ACCESO"
case "$A" in 0|1) ;; *) dice errore parametro; exit 0 ;; esac
hard() {
  for r in /sys/class/rfkill/rfkill*; do
    [ -r "$r/type" ] || continue
    [ "$(cat "$r/type" 2>/dev/null)" = "$1" ] || continue
    [ "$(cat "$r/hard" 2>/dev/null)" = 1 ] && { echo 1; return; }
  done
  echo 0
}
if [ "$FILO_SIS_RADIO" = wifi ]; then
  command -v nmcli >/dev/null 2>&1 || { dice errore manca-nmcli; exit 0; }
  nmcli -t -f TYPE device 2>/dev/null | grep -qx wifi || { dice errore nessuna-radio; exit 0; }
  dice bloccata "$(hard wlan)"
  if [ "$A" = 1 ]; then nmcli radio wifi on 2>&1 | grezzo; else nmcli radio wifi off 2>&1 | grezzo; fi
  sleep 1
  if [ "$(nmcli radio wifi 2>/dev/null)" = enabled ]; then dice acceso 1; else dice acceso 0; fi
else
  dice bloccata "$(hard bluetooth)"
  if [ "$A" = 1 ] && command -v rfkill >/dev/null 2>&1; then rfkill unblock bluetooth 2>&1 | grezzo; fi
  if command -v bluetoothctl >/dev/null 2>&1; then
    if [ "$A" = 1 ]; then timeout 10 bluetoothctl power on 2>&1 | grezzo; else timeout 10 bluetoothctl power off 2>&1 | grezzo; fi
    if timeout 5 bluetoothctl show 2>/dev/null | grep -q 'Powered: yes'; then dice acceso 1
    elif timeout 5 bluetoothctl show 2>/dev/null | grep -q 'Powered:'; then dice acceso 0
    else dice errore nessuna-radio; fi
  elif command -v rfkill >/dev/null 2>&1; then
    if [ "$A" = 0 ]; then rfkill block bluetooth 2>&1 | grezzo; fi
    if rfkill list bluetooth 2>/dev/null | grep -q 'Soft blocked: yes'; then dice acceso 0
    elif rfkill list bluetooth 2>/dev/null | grep -q 'Soft blocked: no'; then dice acceso 1
    else dice errore nessuna-radio; fi
  else dice errore manca-bluetoothctl; fi
fi
`,
    'bt-elenco': SH_INIZIO + String.raw`command -v bluetoothctl >/dev/null 2>&1 || { dice errore manca-bluetoothctl; exit 0; }
if timeout 5 bluetoothctl show 2>/dev/null | grep -q 'Powered: yes'; then dice acceso 1
elif timeout 5 bluetoothctl show 2>/dev/null | grep -q 'Powered:'; then dice acceso 0
else dice errore nessuna-radio; exit 0; fi
timeout 8 bluetoothctl devices 2>/dev/null | while read -r tipo ind resto; do
  [ "$tipo" = Device ] || continue
  case "$ind" in [0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]:[0-9A-Fa-f][0-9A-Fa-f]) ;; *) continue ;; esac
  INFO=$(timeout 5 bluetoothctl info "$ind" 2>/dev/null </dev/null)
  printf '%s\n' "$INFO" | grep -q 'Paired: yes' || continue
  dice dispositivo "$ind"
  printf '%s\n' "$INFO" | grep -E '^[[:space:]]*(Alias|Name|Connected|Class|Icon):' | grezzo
done
`,
    'bt-collega': SH_INIZIO + String.raw`I="$FILO_SIS_INDIRIZZO"
case "$I" in [0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]) ;; *) dice errore indirizzo; exit 0 ;; esac
command -v bluetoothctl >/dev/null 2>&1 || { dice errore manca-bluetoothctl; exit 0; }
if [ "$FILO_SIS_COLLEGA" = 1 ]; then timeout 25 bluetoothctl connect "$I" 2>&1 | grezzo; else timeout 15 bluetoothctl disconnect "$I" 2>&1 | grezzo; fi
if timeout 5 bluetoothctl info "$I" 2>/dev/null | grep -q 'Connected: yes'; then dice collegato 1; else dice collegato 0; fi
`,
    'wifi-elenco': SH_INIZIO + String.raw`command -v nmcli >/dev/null 2>&1 || { dice errore manca-nmcli; exit 0; }
nmcli -t -f TYPE device 2>/dev/null | grep -qx wifi || { dice errore nessuna-radio; exit 0; }
if [ "$(nmcli radio wifi 2>/dev/null)" = enabled ]; then dice acceso 1; else dice acceso 0; fi
dice blocco reti
nmcli -t -f TYPE,UUID,ACTIVE,NAME connection show 2>&1 | grezzo
# #2395 — le reti che l'ultima scansione vede, e l'SSID di ogni connessione salvata (il nome può essere un altro).
if V=$(nmcli -t -f SSID device wifi list --rescan no 2>/dev/null); then
  dice blocco vicine
  printf '%s\n' "$V" | grezzo
  dice blocco ssid
  nmcli -t -f TYPE,UUID connection show 2>/dev/null | while IFS= read -r R; do
    case "$R" in 802-11-wireless:*) U=$(printf '%s' "$R" | cut -d: -f2); printf '%s:%s\n' "$U" "$(nmcli -g 802-11-wireless.ssid connection show uuid "$U" 2>/dev/null)" ;; esac
  done | grezzo
fi
`,
    'wifi-collega': SH_INIZIO + String.raw`U="$FILO_SIS_UUID"
case "$U" in *[!0-9a-fA-F-]*|'') dice errore parametro; exit 0 ;; esac
command -v nmcli >/dev/null 2>&1 || { dice errore manca-nmcli; exit 0; }
nmcli --wait 25 connection up uuid "$U" 2>&1 | grezzo
dice uscita "$(nmcli -t -f UUID connection show --active 2>/dev/null | grep -qix "$U" && echo 0 || echo 1)"
`,
    'bt-dimentica': SH_INIZIO + String.raw`I="$FILO_SIS_INDIRIZZO"
case "$I" in [0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]) ;; *) dice errore indirizzo; exit 0 ;; esac
command -v bluetoothctl >/dev/null 2>&1 || { dice errore manca-bluetoothctl; exit 0; }
timeout 15 bluetoothctl remove "$I" 2>&1 | grezzo
if timeout 5 bluetoothctl info "$I" 2>/dev/null | grep -q 'Paired: yes'; then dice dimenticato 0; else dice dimenticato 1; fi
`,
    'wifi-dimentica': SH_INIZIO + String.raw`U="$FILO_SIS_UUID"
case "$U" in *[!0-9a-fA-F-]*|'') dice errore parametro; exit 0 ;; esac
command -v nmcli >/dev/null 2>&1 || { dice errore manca-nmcli; exit 0; }
nmcli connection delete uuid "$U" 2>&1 | grezzo
dice uscita "$(nmcli -t -f UUID connection show 2>/dev/null | grep -qix "$U" && echo 1 || echo 0)"
`,
  },

  darwin: {
    volume: SH_INIZIO + String.raw`osascript <<'FINE_APPLESCRIPT'
on numero(t)
  try
    return t as integer
  on error
    return missing value
  end try
end numero
set L to my numero(system attribute "FILO_SIS_LIVELLO")
set P to my numero(system attribute "FILO_SIS_PASSO")
set M to system attribute "FILO_SIS_MUTO"
set s to get volume settings
set prima to output volume of s
if prima is missing value then return "FILO:errore=nessuna-uscita"
set T to missing value
if L is not missing value then
  set T to L
else if P is not missing value then
  set T to prima + P
end if
if T is not missing value then
  if T < 0 then set T to 0
  if T > 100 then set T to 100
  set volume output volume T
end if
if M is "1" then
  set volume output muted true
else if M is "0" then
  set volume output muted false
else if T is not missing value then
  if T > 0 and (L is not missing value or P > 0) then set volume output muted false
end if
set s to get volume settings
set m to 0
if output muted of s then set m to 1
return "FILO:prima=" & prima & linefeed & "FILO:volume=" & (output volume of s) & linefeed & "FILO:muto=" & m
FINE_APPLESCRIPT
`,
    radio: SH_INIZIO + String.raw`A="$FILO_SIS_ACCESO"
case "$A" in 0|1) ;; *) dice errore parametro; exit 0 ;; esac
if [ "$FILO_SIS_RADIO" = wifi ]; then
  D=$(networksetup -listallhardwareports 2>/dev/null | awk '/^Hardware Port: (Wi-Fi|AirPort)$/ { getline; print $2; exit }')
  [ -n "$D" ] || { dice errore nessuna-radio; exit 0; }
  if [ "$A" = 1 ]; then networksetup -setairportpower "$D" on 2>&1 | grezzo; else networksetup -setairportpower "$D" off 2>&1 | grezzo; fi
  if networksetup -getairportpower "$D" 2>/dev/null | grep -q ': On$'; then dice acceso 1; else dice acceso 0; fi
else
  B=
  for c in "$(command -v blueutil 2>/dev/null)" /opt/homebrew/bin/blueutil /usr/local/bin/blueutil; do
    if [ -n "$c" ] && [ -x "$c" ]; then B=$c; break; fi
  done
  [ -n "$B" ] || { dice errore manca-blueutil; exit 0; }
  OUT=$("$B" --power "$A" 2>&1); RC=$?
  printf '%s\n' "$OUT" | grezzo
  dice uscita "$RC"
  dice acceso "$("$B" --power 2>/dev/null)"
fi
`,
    'bt-elenco': SH_INIZIO + String.raw`B=
for c in "$(command -v blueutil 2>/dev/null)" /opt/homebrew/bin/blueutil /usr/local/bin/blueutil; do
  if [ -n "$c" ] && [ -x "$c" ]; then B=$c; break; fi
done
[ -n "$B" ] || { dice errore manca-blueutil; exit 0; }
OUT=$("$B" --power 2>&1); RC=$?
dice uscita "$RC"
dice acceso "$OUT"
dice blocco dispositivi
"$B" --paired --format json 2>/dev/null | grezzo
`,
    'bt-collega': SH_INIZIO + String.raw`I="$FILO_SIS_INDIRIZZO"
case "$I" in [0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]) ;; *) dice errore indirizzo; exit 0 ;; esac
B=
for c in "$(command -v blueutil 2>/dev/null)" /opt/homebrew/bin/blueutil /usr/local/bin/blueutil; do
  if [ -n "$c" ] && [ -x "$c" ]; then B=$c; break; fi
done
[ -n "$B" ] || { dice errore manca-blueutil; exit 0; }
if [ "$FILO_SIS_COLLEGA" = 1 ]; then OUT=$("$B" --connect "$I" 2>&1); RC=$?; else OUT=$("$B" --disconnect "$I" 2>&1); RC=$?; fi
printf '%s\n' "$OUT" | grezzo
dice uscita "$RC"
dice collegato "$("$B" --is-connected "$I" 2>/dev/null)"
`,
    'wifi-elenco': SH_INIZIO + String.raw`D=$(networksetup -listallhardwareports 2>/dev/null | awk '/^Hardware Port: (Wi-Fi|AirPort)$/ { getline; print $2; exit }')
[ -n "$D" ] || { dice errore nessuna-radio; exit 0; }
if networksetup -getairportpower "$D" 2>/dev/null | grep -q ': On$'; then dice acceso 1; else dice acceso 0; fi
dice blocco reti
networksetup -listpreferredwirelessnetworks "$D" 2>&1 | grezzo
`,
    'wifi-collega': SH_INIZIO + String.raw`D=$(networksetup -listallhardwareports 2>/dev/null | awk '/^Hardware Port: (Wi-Fi|AirPort)$/ { getline; print $2; exit }')
[ -n "$D" ] || { dice errore nessuna-radio; exit 0; }
dice blocco esito
networksetup -setairportnetwork "$D" "$FILO_SIS_RETE" 2>&1 | grezzo
dice blocco attuale
networksetup -getairportnetwork "$D" 2>&1 | grezzo
`,
    'bt-dimentica': SH_INIZIO + String.raw`I="$FILO_SIS_INDIRIZZO"
case "$I" in [0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]) ;; *) dice errore indirizzo; exit 0 ;; esac
B=
for c in "$(command -v blueutil 2>/dev/null)" /opt/homebrew/bin/blueutil /usr/local/bin/blueutil; do
  if [ -n "$c" ] && [ -x "$c" ]; then B=$c; break; fi
done
[ -n "$B" ] || { dice errore manca-blueutil; exit 0; }
OUT=$("$B" --unpair "$I" 2>&1); RC=$?
printf '%s\n' "$OUT" | grezzo
dice uscita "$RC"
if "$B" --paired --format json 2>/dev/null | grep -qi "$I"; then dice dimenticato 0; else dice dimenticato 1; fi
`,
    'wifi-dimentica': SH_INIZIO + String.raw`D=$(networksetup -listallhardwareports 2>/dev/null | awk '/^Hardware Port: (Wi-Fi|AirPort)$/ { getline; print $2; exit }')
[ -n "$D" ] || { dice errore nessuna-radio; exit 0; }
networksetup -removepreferredwirelessnetwork "$D" "$FILO_SIS_RETE" 2>&1 | grezzo
if networksetup -listpreferredwirelessnetworks "$D" 2>/dev/null | sed 's/^[[:space:]]*//' | grep -qxF -- "$FILO_SIS_RETE"; then dice uscita 1; else dice uscita 0; fi
`,
  },
};

// ── Richiesta → script + ambiente ────────────────────────────────────────────

const AMBIENTE = {
  volume: ['LIVELLO', 'PASSO', 'MUTO'],
  radio: ['RADIO', 'ACCESO'],
  'bt-elenco': [],
  'bt-collega': ['INDIRIZZO', 'COLLEGA'],
  'wifi-elenco': [],
  'wifi-collega': ['RETE', 'UUID'],
  'bt-dimentica': ['INDIRIZZO'],
  'wifi-dimentica': ['RETE', 'UUID'],
};

const INDIRIZZO = {
  win32: /^[0-9a-f]{12}$/,
  linux: /^[0-9A-F]{2}(:[0-9A-F]{2}){5}$/,
  darwin: /^[0-9a-f]{2}(-[0-9a-f]{2}){5}$/,
};

// Un indirizzo scritto a mano («00:11:22:33:44:55», «00-11-…», dodici cifre, maiuscole o no) nella forma che il sistema
// dà nell'elenco dei dispositivi: è quella che i preferiti confrontano. null se non sono sei byte.
function normalizzaIndirizzo(v, piattaforma = process.platform) {
  const cifre = String(v == null ? '' : v).trim().replace(/[\s:.-]/g, '');
  if (!/^[0-9A-Fa-f]{12}$/.test(cifre)) return null;
  const coppie = cifre.match(/../g);
  if (piattaforma === 'win32') return cifre.toLowerCase();
  if (piattaforma === 'darwin') return coppie.join('-').toLowerCase();
  return coppie.join(':').toUpperCase();
}

// Un nome che arriva al sistema: niente caratteri di controllo (un a capo non sta in nessun nome di rete) e un tetto.
function nomeValido(v) {
  if (typeof v !== 'string' || !v.length) return 'vuoto';
  if (/[\u0000-\u001f\u007f]/.test(v)) return 'caratteri di controllo';
  if (Array.from(v).length > NOME_MAX) return `più lungo di ${NOME_MAX} caratteri`;
  return null;
}

// I parametri si controllano qui e di nuovo nello script: un valore che non passa non arriva al sistema.
function parametri(comando, p, piattaforma) {
  const q = p || {};
  const fuori = {};
  if (comando === 'volume') {
    if (q.livello != null) {
      const n = Number(q.livello);
      if (!Number.isInteger(n) || n < 0 || n > 100) throw new Error('livello del volume fuori da 0-100');
      fuori.LIVELLO = String(n);
    }
    if (q.passo != null) {
      const n = Number(q.passo);
      if (!Number.isInteger(n) || n < -100 || n > 100 || n === 0) throw new Error('passo del volume non valido');
      fuori.PASSO = String(n);
    }
    if (q.muto != null) {
      if (typeof q.muto !== 'boolean') throw new Error('muto dev\'essere sì o no');
      fuori.MUTO = q.muto ? '1' : '0';
    }
    if (!Object.keys(fuori).length) throw new Error('niente da cambiare nel volume');
  } else if (comando === 'radio') {
    if (q.radio !== 'bluetooth' && q.radio !== 'wifi') throw new Error('radio sconosciuta');
    if (typeof q.acceso !== 'boolean') throw new Error('acceso dev\'essere sì o no');
    fuori.RADIO = q.radio;
    fuori.ACCESO = q.acceso ? '1' : '0';
  } else if (comando === 'bt-collega') {
    const ind = String(q.indirizzo || '');
    if (!INDIRIZZO[piattaforma].test(ind)) throw new Error('indirizzo Bluetooth non valido');
    if (typeof q.collega !== 'boolean') throw new Error('collega dev\'essere sì o no');
    fuori.INDIRIZZO = ind;
    fuori.COLLEGA = q.collega ? '1' : '0';
  } else if (comando === 'bt-dimentica') {
    const ind = String(q.indirizzo || '');
    if (!INDIRIZZO[piattaforma].test(ind)) throw new Error('indirizzo Bluetooth non valido');
    fuori.INDIRIZZO = ind;
  } else if (comando === 'wifi-collega' || comando === 'wifi-dimentica') {
    if (piattaforma === 'linux') {
      const u = String(q.uuid || '');
      if (!/^[0-9a-fA-F-]{8,64}$/.test(u)) throw new Error('rete senza identificativo');
      fuori.UUID = u;
    } else {
      const errore = nomeValido(q.rete);
      if (errore) throw new Error(`nome di rete ${errore}`);
      fuori.RETE = q.rete;
    }
  }
  const ammessi = AMBIENTE[comando];
  for (const k of Object.keys(fuori)) if (!ammessi.includes(k)) throw new Error(`parametro ${k} non previsto`);
  return fuori;
}

// `shell` è quella da chiedere: quale gira davvero lo decide resolveShell (fuori da Windows, la shell di sistema).
function costruisci(comando, p, piattaforma = process.platform) {
  if (!PIATTAFORME.includes(piattaforma)) throw new Error(`piattaforma non prevista: ${piattaforma}`);
  const script = SCRIPT[piattaforma][comando];
  if (!script) throw new Error(`comando sconosciuto: ${comando}`);
  const env = {};
  for (const [k, v] of Object.entries(parametri(comando, p, piattaforma))) env[`FILO_SIS_${k}`] = v;
  return { shell: piattaforma === 'win32' ? 'powershell' : 'sh', script, env };
}


// ── Uscita → dati ────────────────────────────────────────────────────────────

const decodifica = (v) => String(v).replace(/\\u([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));

// Le righe «FILO:chiave=valore» in ordine; ognuna si porta dietro le righe «| …» stampate dal programma dopo di lei.
function leggiUscita(testo) {
  const voci = [];
  const grezze = [];
  let ultima = null;
  for (const riga of String(testo || '').split(/\r?\n/)) {
    const m = /^FILO:([a-z][a-z0-9-]*)=(.*)$/.exec(riga);
    if (m) {
      ultima = { k: m[1], v: decodifica(m[2]), righe: [] };
      voci.push(ultima);
    } else if (riga.startsWith('| ')) {
      grezze.push(riga.slice(2));
      if (ultima) ultima.righe.push(riga.slice(2));
    }
  }
  const primo = (k) => { const x = voci.find((v) => v.k === k); return x ? x.v : null; };
  const blocco = (nome) => { const x = voci.find((v) => v.k === 'blocco' && v.v === nome); return x ? x.righe : []; };
  return { voci, grezze, primo, blocco };
}

const intero = (v) => (v != null && /^-?\d+$/.test(String(v).trim()) ? Number(String(v).trim()) : null);
const bit = (v) => (v == null ? null : String(v).trim() === '1' ? true : String(v).trim() === '0' ? false : null);

function interpretaVolume(u) {
  const errore = u.primo('errore');
  const volume = intero(u.primo('volume'));
  if (volume == null) return { ok: false, errore: errore || 'sconosciuto' };
  return { ok: true, volume: Math.max(0, Math.min(150, volume)), muto: bit(u.primo('muto')) === true, prima: intero(u.primo('prima')) };
}

function interpretaRadio(u, piattaforma, radio, voluto) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  const acceso = bit(u.primo('acceso'));
  const testo = u.grezze.join('\n');
  if (piattaforma === 'linux' && /not authorized|non autorizzat/i.test(testo)) return { ok: false, errore: 'polkit' };
  if (piattaforma === 'darwin' && radio === 'wifi' && /root|administrator|amministrator/i.test(testo)) return { ok: false, errore: 'admin-wifi' };
  if (acceso === null) {
    if (piattaforma === 'darwin' && radio === 'bluetooth') return { ok: false, errore: 'permesso-bluetooth' };
    return { ok: false, errore: 'sconosciuto' };
  }
  if (acceso !== voluto) {
    const bloccata = bit(u.primo('bloccata')) === true || /disabled/i.test(String(u.primo('stato') || '')) || /blocked/i.test(testo);
    if (voluto && bloccata) return { ok: false, errore: 'bloccata' };
    if (piattaforma === 'darwin' && radio === 'bluetooth') return { ok: false, errore: 'permesso-bluetooth' };
    return { ok: false, errore: 'non-cambiato' };
  }
  return { ok: true, acceso };
}

// bluetoothctl info: «Alias:» è il nome che l'utente vede (rinominato o no); «Name:» il ripiego.
function dispositiviDaVoci(u, piattaforma) {
  const out = [];
  let cur = null;
  for (const { k, v, righe } of u.voci) {
    if (k === 'dispositivo') {
      cur = { indirizzo: v, nome: '', collegato: null };
      out.push(cur);
      if (piattaforma === 'linux') {
        const campo = (nome) => { const r = righe.find((x) => new RegExp(`^\\s*${nome}:`).test(x)); return r ? r.replace(/^\s*\w+:\s?/, '') : ''; };
        cur.nome = campo('Alias') || campo('Name') || v;
        cur.collegato = /yes/.test(campo('Connected')) ? true : (campo('Connected') ? false : null);
        // #2395 — classe dichiarata e icona che BlueZ ne ricava: il ripiego dell'icona finché non sceglie il modello.
        const classe = /^0x([0-9a-f]{1,6})$/i.exec(campo('Class').trim());
        if (classe) cur.classe = parseInt(classe[1], 16);
        if (/^[a-z-]{2,40}$/.test(campo('Icon').trim())) cur.iconaSistema = campo('Icon').trim();
      }
    } else if (cur && k === 'nome') cur.nome = v;
    else if (cur && k === 'collegato') cur.collegato = bit(v);
  }
  return out;
}

// blueutil 2.7 e seguenti scrivono JSON; le versioni prima una riga per dispositivo, col nome fra virgolette.
function dispositiviMac(righe) {
  let j;
  try { j = JSON.parse(righe.join('\n')); } catch (_) { j = null; }
  if (!Array.isArray(j)) {
    const testo = righe.filter((r) => /^address:/.test(r));
    if (!testo.length) return righe.join('').trim() ? null : [];
    return testo.map((r) => {
      const ind = /^address:\s*([0-9a-fA-F:-]{17})/.exec(r);
      const nome = /name:\s*"(.*)"/.exec(r);
      return ind ? { indirizzo: ind[1].toLowerCase().replace(/:/g, '-'), nome: nome ? nome[1] : ind[1], collegato: !/not connected/.test(r) && /connected/.test(r) } : null;
    }).filter(Boolean);
  }
  return j.filter((d) => d && typeof d.address === 'string').map((d) => ({
    indirizzo: d.address.toLowerCase().replace(/:/g, '-'),
    nome: typeof d.name === 'string' && d.name ? d.name : d.address,
    collegato: typeof d.connected === 'boolean' ? d.connected : null,
  }));
}

// `parziale`: lo script è stato fermato a tempo scaduto dopo aver già scritto qualche dispositivo (#2394).
function interpretaBtElenco(u, piattaforma) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  if (piattaforma === 'win32') return elencoBtWindows(jsonDi(u.primo('elenco')));
  let dispositivi;
  if (piattaforma === 'darwin') {
    if (intero(u.primo('uscita')) > 0) return { ok: false, errore: 'permesso-bluetooth' };
    dispositivi = dispositiviMac(u.blocco('dispositivi'));
    if (!dispositivi) return { ok: false, errore: 'sconosciuto' };
  } else dispositivi = dispositiviDaVoci(u, piattaforma);
  return validaElencoBt({ ok: true, acceso: bit(u.primo('acceso')), dispositivi, ...(u.tempoScaduto ? { parziale: true } : {}) }, piattaforma);
}

function validaElencoBt(r, piattaforma) {
  const valide = r.dispositivi.filter((d) => d.indirizzo && INDIRIZZO[piattaforma].test(normalizzaIndirizzo(d.indirizzo, piattaforma)));
  for (const d of valide) d.indirizzo = normalizzaIndirizzo(d.indirizzo, piattaforma);
  return { ...r, dispositivi: valide };
}

function jsonDi(v) {
  try { return v == null ? null : JSON.parse(String(v)); } catch (_) { return null; }
}
// Windows PowerShell 5.1 a volte scrive un elenco come {value, Count}; un elemento solo, senza le parentesi.
function elencoPs(v) {
  if (Array.isArray(v)) return v;
  if (v && typeof v === 'object' && Array.isArray(v.value)) return v.value;
  if (v && typeof v === 'object') return [v];
  return v == null ? [] : null;
}

// #2395 — classe dichiarata e date del registro di Windows, solo se hanno la forma giusta.
function datiRegistro(d) {
  const out = {};
  const classe = Number(d.classe);
  if (Number.isInteger(classe) && classe > 0 && classe < 0x1000000) out.classe = classe;
  for (const k of ['visto', 'collegatoIl']) if (typeof d[k] === 'string' && Number.isFinite(Date.parse(d[k]))) out[k] = d[k];
  return out;
}

// L'elenco di ElencoBt (PS_ELENCO_BT), dallo script o dal lettore della home: una lettura sola per le due strade.
function elencoBtWindows(o) {
  if (!o || typeof o !== 'object') return { ok: false, errore: 'sconosciuto' };
  if (o.errore) return { ok: false, errore: String(o.errore) };
  const lista = elencoPs(o.dispositivi);
  if (!lista) return { ok: false, errore: 'sconosciuto' };
  const dispositivi = lista.filter((d) => d && typeof d === 'object').map((d) => ({
    indirizzo: String(d.indirizzo || ''),
    nome: typeof d.nome === 'string' ? d.nome : '',
    collegato: typeof d.collegato === 'boolean' ? d.collegato : null,
    le: d.le === true,
    contenitore: typeof d.contenitore === 'string' && d.contenitore ? d.contenitore : null,
    ...datiRegistro(d),
  }));
  return validaElencoBt({ ok: true, acceso: typeof o.acceso === 'boolean' ? o.acceso : null, dispositivi }, 'win32');
}

const indirizzoLeggibile = (ind) => {
  const cifre = String(ind || '').replace(/[^0-9A-Fa-f]/g, '');
  return cifre.length === 12 ? cifre.toUpperCase().match(/../g).join(':') : String(ind || '');
};
// Windows lascia senza nome molti dispositivi LE abbinati: si chiamano come li chiama lui, mai «».
const nomeDiRiserva = (d) => `Dispositivo Bluetooth${d.le ? ' LE' : ''} ${indirizzoLeggibile(d.indirizzo)}`;
// Contenitore tutto zeri: Windows non sa a quale apparecchio appartiene.
const contenitoreVero = (c) => (typeof c === 'string' && /[1-9a-f]/i.test(c) ? c.toLowerCase() : null);

// Le cuffie che parlano classico e LE sono due voci abbinate nello stesso contenitore di Windows: una sola riga,
// con l'indirizzo classico (quello che collega l'audio), il nome di chi ce l'ha e il collegamento del classico.
function unisciIdentita(a, b) {
  const [base, altra] = a.le && !b.le ? [b, a] : [a, b];
  return {
    ...base,
    nome: base.nome && base.nome.trim() ? base.nome : altra.nome,
    collegato: typeof base.collegato === 'boolean' ? base.collegato : altra.collegato,
    ...(base.classe == null && altra.classe != null ? { classe: altra.classe } : {}),
  };
}

// Su ogni piattaforma e per ogni strada (computer vero o delle prove): nessuna riga senza nome, una per apparecchio.
function rifinisciDispositivi(lista) {
  const out = [];
  const perContenitore = new Map();
  for (const d of Array.isArray(lista) ? lista : []) {
    if (!d || typeof d !== 'object') continue;
    const c = contenitoreVero(d.contenitore);
    const i = c && perContenitore.has(c) ? perContenitore.get(c) : -1;
    if (i >= 0) { out[i] = unisciIdentita(out[i], d); continue; }
    if (c) perContenitore.set(c, out.length);
    out.push({ ...d });
  }
  return out.map((d) => {
    const vero = typeof d.nome === 'string' && d.nome.trim();
    const x = { ...d, nome: vero ? d.nome : nomeDiRiserva(d) };
    // Il lettore della home non vede chi il sistema lascia senza nome: la sua storia la decide solo l'elenco (#2395).
    if (!vero) x.senzaNome = true;
    delete x.contenitore;
    return x;
  });
}

function interpretaBtCollega(u, piattaforma, collega) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  const collegato = bit(u.primo('collegato'));
  if (piattaforma === 'darwin' && intero(u.primo('uscita')) > 128) return { ok: false, errore: 'permesso-bluetooth' };
  if (collegato === null) return piattaforma === 'win32' ? { ok: true, collegato: null } : { ok: false, errore: 'sconosciuto' };
  if (collegato !== collega) return { ok: false, errore: collega ? 'bt-non-collegato' : 'bt-non-scollegato' };
  return { ok: true, collegato };
}

// #2096 — dimenticato: su Windows lo dice lo stato di UnpairAsync, altrove la rilettura dopo il comando.
function interpretaBtDimentica(u, piattaforma) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  if (piattaforma === 'win32') {
    const stato = String(u.primo('stato') || '');
    if (stato === 'Unpaired' || stato === 'AlreadyUnpaired') return { ok: true };
    if (stato === 'AccessDenied') return { ok: false, errore: 'bt-negato' };
    return { ok: false, errore: 'bt-non-dimenticato' };
  }
  if (piattaforma === 'darwin' && intero(u.primo('uscita')) > 128) return { ok: false, errore: 'permesso-bluetooth' };
  return bit(u.primo('dimenticato')) === true ? { ok: true } : { ok: false, errore: 'bt-non-dimenticato' };
}

function interpretaWifiDimentica(u, piattaforma) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  if (piattaforma === 'win32') {
    const codice = intero(u.primo('codice'));
    if (codice) return { ok: false, errore: codice === 1168 ? 'nessuna-rete' : erroreWlan(codice) };
    if (intero(u.primo('interfacce')) === 0) return { ok: false, errore: 'nessuna-radio' };
    return bit(u.primo('confermato')) === true ? { ok: true } : { ok: false, errore: 'non-dimenticata' };
  }
  const testo = u.grezze.join('\n');
  if (piattaforma === 'linux' && /not authorized|non autorizzat/i.test(testo)) return { ok: false, errore: 'polkit' };
  if (piattaforma === 'darwin' && /admin|privileg|authoriz/i.test(testo)) return { ok: false, errore: 'admin-wifi-dimentica' };
  return intero(u.primo('uscita')) === 0 ? { ok: true } : { ok: false, errore: 'non-dimenticata' };
}

// nmcli -t: i campi sono separati da «:», e «:» e «\» dentro un valore arrivano come «\:» e «\\».
function campiNmcli(riga, quanti) {
  const campi = [];
  let cur = '';
  for (let i = 0; i < riga.length; i++) {
    const c = riga[i];
    if (c === '\\' && i + 1 < riga.length) { cur += riga[++i]; continue; }
    if (c === ':' && campi.length < quanti - 1) { campi.push(cur); cur = ''; continue; }
    cur += c;
  }
  campi.push(cur);
  return campi;
}

function interpretaWifiElenco(u, piattaforma) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  if (piattaforma === 'win32') {
    return elencoWifiWindows({
      codice: intero(u.primo('codice')),
      interfacce: intero(u.primo('interfacce')),
      reti: u.voci.filter((v) => v.k === 'rete').map((v) => v.v),
      ...(u.primo('vicine-lette') === '1' ? { vicine: u.voci.filter((v) => v.k === 'vicina').map((v) => v.v) } : {}),
      attuale: u.primo('attuale'),
    });
  }
  const righe = u.blocco('reti');
  let reti = [];
  const acceso = bit(u.primo('acceso'));
  if (piattaforma === 'linux') {
    if (righe.some((r) => /not authorized|non autorizzat/i.test(r))) return { ok: false, errore: 'polkit' };
    for (const r of righe) {
      const [tipo, uuid, attiva, nome] = campiNmcli(r, 4);
      if (tipo !== '802-11-wireless' || !nome) continue;
      reti.push({ nome, id: uuid, attiva: attiva === 'yes' });
    }
    // #2395 — in vista: la rete collegata, o una il cui SSID l'ultima scansione vede. Senza scansione, o con la radio
    // spenta, non si sa: nessuna è lontana.
    if (acceso !== false && u.voci.some((v) => v.k === 'blocco' && v.v === 'vicine')) {
      const vicine = new Set(u.blocco('vicine').map((r) => campiNmcli(r, 1)[0]).filter(Boolean));
      const ssid = new Map(u.blocco('ssid').map((r) => campiNmcli(r, 2)).filter(([id, s]) => id && s));
      reti = reti.map((r) => ({ ...r, inVista: r.attiva || vicine.has(ssid.get(r.id) || r.nome) }));
    }
  } else {
    reti = righe.filter((r) => /^\s/.test(r) && r.trim()).map((r) => ({ nome: r.replace(/^\t/, '').replace(/^\s+/, ''), attiva: false }));
  }
  const attiva = reti.find((r) => r.attiva);
  return { ok: true, acceso, reti, attuale: attiva ? attiva.nome : null, ...(u.tempoScaduto ? { parziale: true } : {}) };
}

// Wlan.Elenco() di CS_WLAN, dallo script o dal lettore della home (statoSistema.js).
function elencoWifiWindows(o) {
  if (!o || typeof o !== 'object') return { ok: false, errore: 'sconosciuto' };
  if (o.errore) return { ok: false, errore: String(o.errore) };
  const codice = Number(o.codice) || 0;
  if (codice) return { ok: false, errore: erroreWlan(codice) };
  if (o.interfacce != null && Number(o.interfacce) === 0) return { ok: false, errore: 'nessuna-radio' };
  const attuale = typeof o.attuale === 'string' && o.attuale ? o.attuale : null;
  const nomi = (elencoPs(o.reti) || []).filter((n) => typeof n === 'string' && n);
  // #2395 — le reti salvate che Windows vede adesso; senza il dato (vecchio lettore, Windows che non lo dice) nessuna è lontana.
  const vicine = o.vicine == null ? null : new Set((typeof o.vicine === 'string' ? [o.vicine] : elencoPs(o.vicine) || []).filter((n) => typeof n === 'string'));
  const rete = (nome) => ({ nome, attiva: nome === attuale, ...(vicine ? { inVista: nome === attuale || vicine.has(nome) } : {}) });
  return { ok: true, acceso: null, reti: [...new Set(nomi)].map(rete), attuale };
}

// I codici di wlanapi che l'utente può fare qualcosa per togliere.
function erroreWlan(codice) {
  if (codice === 5) return 'posizione';
  if (codice === 1062) return 'servizio-wlan';
  if (codice === 1168 || codice === 87) return 'non-trovata';
  // La radio spenta Windows la dice in due modi: lo stato della radio, o «interfaccia non pronta».
  if (codice === -2144067582 || codice === 5023) return 'radio-spenta';
  if (codice === -1) return 'tempo';
  return 'sconosciuto';
}

function interpretaWifiCollega(u, piattaforma, nome) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  if (piattaforma === 'win32') {
    const codice = intero(u.primo('codice'));
    if (codice) return { ok: false, errore: erroreWlan(codice) };
    if (intero(u.primo('interfacce')) === 0) return { ok: false, errore: 'nessuna-radio' };
    return { ok: true, confermato: bit(u.primo('confermato')) === true };
  }
  const testo = u.grezze.join('\n');
  if (piattaforma === 'linux') {
    if (/not authorized|non autorizzat/i.test(testo)) return { ok: false, errore: 'polkit' };
    if (intero(u.primo('uscita')) === 0) return { ok: true, confermato: true };
    if (/wi-?fi is disabled|radio.*disabled|wireless is disabled/i.test(testo)) return { ok: false, errore: 'radio-spenta' };
    return { ok: false, errore: 'non-collegato' };
  }
  const esito = u.blocco('esito').join('\n');
  if (/could not find|failed|error|unable/i.test(esito)) {
    if (/power|off/i.test(esito)) return { ok: false, errore: 'radio-spenta' };
    return { ok: false, errore: /could not find/i.test(esito) ? 'non-collegato' : 'non-collegato' };
  }
  const attuale = u.blocco('attuale').join('\n');
  const m = /:\s(.+)$/m.exec(attuale);
  return { ok: true, confermato: !!(m && m[1].trim() === nome) };
}

// ── Cosa dire quando non riesce: una frase, e dove si concede quello che manca ──

const IMPOSTAZIONI = {
  'win-radio': 'ms-settings:privacy-radios',
  'win-aereo': 'ms-settings:network-airplanemode',
  'win-posizione': 'ms-settings:privacy-location',
  'win-bluetooth': 'ms-settings:bluetooth',
  'mac-bluetooth': 'x-apple.systempreferences:com.apple.preference.security?Privacy_Bluetooth',
  'mac-wifi': 'x-apple.systempreferences:com.apple.wifi-settings-extension',
  'mac-registrazione-schermo': 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
  'mac-automazione': 'x-apple.systempreferences:com.apple.preference.security?Privacy_Automation',
  'mac-microfono': 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
  'mac-fotocamera': 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera',
  'win-microfono': 'ms-settings:privacy-microphone',
  'win-fotocamera': 'ms-settings:privacy-webcam',
  'win-wifi': 'ms-settings:network-wifi',
  'win-audio': 'ms-settings:sound',
  'mac-bluetooth-dispositivi': 'x-apple.systempreferences:com.apple.BluetoothSettings',
  'mac-audio': 'x-apple.systempreferences:com.apple.Sound-Settings.extension',
};

// #2096 — il pannello delle impostazioni del sistema per Bluetooth, Wi-Fi e audio. Linux non ha un indirizzo comune a
// tutti i desktop: lì la voce non c'è (chi la mostra chiede pannelliImpostazioni).
const PANNELLI = {
  win32: { bluetooth: 'win-bluetooth', wifi: 'win-wifi', audio: 'win-audio' },
  darwin: { bluetooth: 'mac-bluetooth-dispositivi', wifi: 'mac-wifi', audio: 'mac-audio' },
  linux: {},
};
// Le prove su Linux fingono Windows o Mac per attraversare la strada vera dalla voce del menu all'indirizzo aperto.
let piattaformaPannelli = null;
function pannelliImpostazioni(piattaforma = piattaformaPannelli || process.platform) {
  return { ...(PANNELLI[piattaforma] || {}) };
}

// Solo per un codice che nessuno script scrive (un RadioAccessStatus nuovo di Windows, per esempio).
const FRASE_RISERVA = 'Il sistema non ha eseguito il comando.';

// Ogni codice d'errore ha la sua frase (cosa è successo, cosa può fare l'utente): la sentinella è in
// tests/unit/comandiSistema.test.mjs. Il dettaglio tecnico va nel log (eseguiScript), non qui.
// `nomi`: l'elenco letto, quando c'è; una frase non dice «nessuno» se l'elenco ha dei nomi (#874.2).
function spiega(errore, { cosa, piattaforma = process.platform, nome = '', elenca = false, nomi = null } = {}) {
  const pieno = Array.isArray(nomi) && nomi.length > 0;
  const radio = cosa === 'wifi' ? 'il Wi-Fi' : 'il Bluetooth';
  const Radio = cosa === 'wifi' ? 'Il Wi-Fi' : 'Il Bluetooth';
  const oggetto = cosa === 'volume' ? 'il volume' : radio;
  const chi = nome ? `«${nome}»` : 'il dispositivo';
  const elenco = cosa === 'wifi' ? 'le reti conosciute' : 'i dispositivi abbinati';
  const pannello = (PANNELLI[piattaforma] || {})[cosa === 'volume' ? 'audio' : cosa === 'wifi' ? 'wifi' : 'bluetooth'];
  const dalSistema = pannello ? 'Riprova; se non va ancora, si fa dalle impostazioni del sistema.' : 'Riprova fra qualche secondo.';
  const T = {
    'tempo-comando': elenca
      ? { frase: `Il sistema non ha finito di leggere ${elenco} in tempo.`, dove: 'Di solito alla seconda prova risponde: riprova fra qualche secondo.' }
      : { frase: `Il sistema non ha finito di cambiare ${oggetto} in tempo: può essere ancora occupato.`, dove: dalSistema, apri: pannello },
    winrt: { frase: `Windows non ha dato a Filo i suoi strumenti per ${elenca ? `leggere ${elenco}` : `comandare ${oggetto}`}.`, dove: dalSistema, apri: pannello },
    eccezione: { frase: `Windows ha interrotto ${elenca ? `la lettura di ${elenco}` : `il comando per ${oggetto}`} con un errore.`, dove: dalSistema, apri: pannello },
    compilazione: { frase: `Windows non ha accettato il comando che Filo prepara per ${oggetto}.`, dove: dalSistema, apri: pannello },
    sconosciuto: { frase: `Il sistema ha risposto in un modo che Filo non sa leggere${elenca ? `, e ${elenco} non sono arrivati` : ''}.`, dove: dalSistema, apri: pannello },
    indirizzo: { frase: `Filo non ha capito l'indirizzo Bluetooth di ${chi}.`, dove: 'Si collega dalle impostazioni Bluetooth del sistema.', apri: pannello },
    comando: { frase: 'Il sistema ha rifiutato il cambio del volume.', dove: 'Si cambia dal menu audio del desktop.' },
    'elenco-parziale': { frase: `Il sistema non ha finito di leggere ${elenco}, e ${nome ? `«${nome}»` : 'quello chiesto'} non era fra quelli arrivati.`, dove: 'Riprova fra qualche secondo.' },
    'accesso-DeniedByUser': {
      frase: 'Windows non lascia a Filo accendere e spegnere le radio.',
      dove: 'Si concede in Impostazioni → Privacy e sicurezza → Radio, con «Consenti alle app di controllare le radio del dispositivo».',
      apri: 'win-radio',
    },
    'accesso-Unspecified': {
      frase: 'Windows non ha detto se Filo può accendere e spegnere le radio.',
      dove: 'Si controlla in Impostazioni → Privacy e sicurezza → Radio, con «Consenti alle app di controllare le radio del dispositivo».',
      apri: 'win-radio',
    },
    'accesso-DeniedBySystem': {
      frase: `Windows adesso non permette di cambiare ${radio}: può essere la modalità aereo o una regola dell'azienda.`,
      dove: 'Si controlla in Impostazioni → Rete e Internet → Modalità aereo.',
      apri: 'win-aereo',
    },
    bloccata: {
      frase: `${Radio} è spento da un interruttore, da un tasto del computer o dalla modalità aereo: si riaccende da lì.`,
      apri: piattaforma === 'win32' ? 'win-aereo' : undefined,
    },
    'nessuna-radio': {
      frase: cosa === 'wifi'
        ? 'Il sistema non vede un Wi-Fi su questo computer.'
        : 'Il sistema non vede un Bluetooth su questo computer (può anche essere fermo il servizio Bluetooth).',
    },
    'non-cambiato': { frase: `${Radio} non ha cambiato stato: il sistema non ha detto perché.` },
    polkit: {
      frase: 'Linux non dà a questo utente il permesso di cambiare la rete.',
      dove: 'Lo concede chi amministra il computer, nelle regole di polkit per NetworkManager; intanto il Wi-Fi si cambia dal menu di rete del desktop.',
    },
    'manca-nmcli': {
      frase: 'Su questo Linux la rete non la gestisce NetworkManager, e Filo comanda il Wi-Fi con nmcli.',
      dove: 'nmcli arriva col pacchetto di NetworkManager della distribuzione (network-manager o NetworkManager).',
    },
    'manca-bluetoothctl': {
      frase: 'Su questo Linux manca bluetoothctl, il comando di BlueZ con cui Filo comanda il Bluetooth.',
      dove: 'Arriva col pacchetto bluez (su alcune distribuzioni bluez-utils).',
    },
    'manca-audio': {
      frase: 'Su questo Linux Filo non trova un modo di cambiare il volume.',
      dove: 'Serve uno fra wpctl, pactl e amixer: arrivano con PipeWire, PulseAudio o alsa-utils.',
    },
    'nessuna-uscita': { frase: 'Il computer non ha un\'uscita audio di cui cambiare il volume, o il sistema non la dice.' },
    'manca-blueutil': {
      frase: 'Su Mac il Bluetooth si comanda con un piccolo programma che qui non c\'è: blueutil.',
      dove: 'Si installa con Homebrew, scrivendo nel Terminale: brew install blueutil.',
    },
    'permesso-bluetooth': {
      frase: 'macOS non permette a Filo di usare il Bluetooth.',
      dove: 'Si concede in Impostazioni di Sistema → Privacy e sicurezza → Bluetooth, accendendo Filo.',
      apri: 'mac-bluetooth',
    },
    'admin-wifi': {
      frase: 'macOS chiede un amministratore per accendere o spegnere il Wi-Fi.',
      dove: 'Si toglie in Impostazioni di Sistema → Wi-Fi → Avanzate: «Richiedi l\'autorizzazione dell\'amministratore per attivare o disattivare il Wi-Fi».',
      apri: 'mac-wifi',
    },
    posizione: {
      frase: 'Da Windows 11, per leggere le reti Wi-Fi conosciute e collegarsi Filo deve poter usare la posizione.',
      dove: 'Si concede in Impostazioni → Privacy e sicurezza → Posizione: «Servizi di localizzazione» e «Consenti alle app desktop di accedere alla posizione».',
      apri: 'win-posizione',
    },
    'servizio-wlan': {
      frase: 'È fermo il servizio di Windows che gestisce il Wi-Fi (Configurazione automatica WLAN).',
      dove: 'Riparte riavviando il computer, o da services.msc.',
    },
    'non-trovata': { frase: `${nome ? `La rete «${nome}»` : 'Quella rete'} non è fra quelle che il computer conosce: la prima volta ci si collega dalle impostazioni del sistema, con la password.` },
    'radio-spenta': { frase: 'Il Wi-Fi è spento.' },
    tempo: { frase: `Il computer non è riuscito a collegarsi a ${nome ? `«${nome}»` : 'quella rete'}: può essere fuori portata, o la password è cambiata.` },
    'non-collegato': { frase: `Il computer non è riuscito a collegarsi a ${nome ? `«${nome}»` : 'quella rete'}: può essere fuori portata, o la password è cambiata.` },
    'non-audio': {
      frase: 'Su Windows Filo collega da qui cuffie, casse e auricolari. Gli altri dispositivi Windows li collega da sé quando li accendi.',
      dove: 'Altrimenti si collegano da Impostazioni → Bluetooth e dispositivi.',
      apri: 'win-bluetooth',
    },
    rifiutato: { frase: `${chi[0].toUpperCase()}${chi.slice(1)} non ha accettato il collegamento: dev'essere acceso e vicino.` },
    'bt-non-collegato': { frase: `${chi[0].toUpperCase()}${chi.slice(1)} non si è collegato: dev'essere acceso, vicino e non già collegato a un altro telefono o computer.` },
    'bt-non-scollegato': { frase: `${chi[0].toUpperCase()}${chi.slice(1)} risulta ancora collegato.` },
    'bt-non-dimenticato': { frase: `${chi[0].toUpperCase()}${chi.slice(1)} risulta ancora abbinato: il sistema non l'ha dimenticato.` },
    'bt-negato': {
      frase: `Windows non lascia dimenticare ${chi} da qui.`,
      dove: 'Si toglie da Impostazioni → Bluetooth e dispositivi → Dispositivi, con «Rimuovi dispositivo».',
      apri: 'win-bluetooth',
    },
    'non-dimenticata': { frase: `${nome ? `La rete «${nome}»` : 'Quella rete'} risulta ancora fra quelle conosciute: il sistema non l'ha dimenticata.` },
    'admin-wifi-dimentica': {
      frase: 'macOS chiede un amministratore per dimenticare una rete.',
      dove: 'Si toglie in Impostazioni di Sistema → Wi-Fi → Reti conosciute.',
      apri: 'mac-wifi',
    },
    parametro: { frase: `Filo non sa passare al sistema un nome come ${nome ? `«${nome}»` : 'questo'}: si fa dalle impostazioni del sistema.` },
    'nessun-dispositivo': {
      frase: nome ? `Nessun dispositivo abbinato si chiama «${nome}».`
        : pieno ? 'Non si sa quale dei dispositivi abbinati si intende.' : 'Non ci sono dispositivi Bluetooth abbinati.',
    },
    'nessuna-rete': {
      frase: nome ? `Nessuna rete conosciuta si chiama «${nome}».`
        : pieno ? 'Non si sa quale delle reti conosciute si intende.' : 'Il computer non conosce nessuna rete Wi-Fi.',
    },
    ambiguo: { frase: nome ? `Più di un nome somiglia a «${nome}»: quale?` : 'Più di un nome è possibile: quale?' },
    occupato: { frase: 'Il sistema sta ancora eseguendo il comando di prima.' },
    'non-supportato': { frase: 'Su questo sistema Filo non sa ancora comandarlo.' },
    prove: { frase: 'Durante le prove automatiche Filo non comanda il computer vero.' },
  };
  const voce = T[errore] || { frase: FRASE_RISERVA };
  const fuori = { errore, frase: voce.frase };
  if (voce.dove) fuori.dove = voce.dove;
  if (voce.apri && IMPOSTAZIONI[voce.apri]) fuori.apri = voce.apri;
  return fuori;
}

// ── I nomi come li dice l'utente: maiuscole, accenti, spazi e qualche errore di battitura non contano ──

const { piega } = require('./dispositiviVicini');

function distanza(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  let prima = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const riga = [i];
    for (let j = 1; j <= n; j++) {
      riga[j] = Math.min(prima[j] + 1, riga[j - 1] + 1, prima[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prima = riga;
  }
  return prima[n];
}

// Le parole che si dicono intorno al nome («le cuffie Sony», «la rete di casa»): nel nome non ci sono quasi mai.
const CONTORNO = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'un', 'uno', 'una', 'di', 'del', 'dello', 'della',
  'dei', 'degli', 'delle', 'd', 'a', 'al', 'allo', 'alla', 'ai', 'agli', 'alle', 'da', 'dal', 'dalla', 'in', 'nel',
  'nella', 'dell', 'all', 'dall', 'nell', 'sull', 'con', 'col', 'su', 'sul', 'sulla', 'per', 'mio', 'mia', 'miei', 'mie',
  'rete', 'wifi', 'wi', 'fi']);

// { scelto } se un nome solo corrisponde; { candidati } se più d'uno; {} se nessuno.
function scegliNome(chiesto, nomi) {
  const elenco = [...new Set((nomi || []).filter((n) => typeof n === 'string' && n))];
  const esatto = elenco.filter((n) => n === chiesto);
  if (esatto.length === 1) return { scelto: esatto[0] };
  const c = piega(chiesto);
  if (!c) return {};
  const parole = c.split(' ');
  const essenziali = parole.filter((w) => !CONTORNO.has(w));
  const nucleo = essenziali.length ? essenziali.join(' ') : c;
  const uguali = elenco.filter((n) => piega(n) === c || piega(n) === nucleo);
  if (uguali.length === 1) return { scelto: uguali[0] };
  if (uguali.length > 1) return { candidati: uguali };
  const cercate = nucleo.split(' ');
  // Ogni parola detta sta nel nome, oppure il nome intero sta fra le parole dette.
  const dentro = elenco.filter((n) => {
    const p = piega(n);
    const pw = p.split(' ');
    return p.includes(c) || cercate.every((w) => pw.some((x) => x.startsWith(w)))
      || (pw.some((w) => !CONTORNO.has(w)) && pw.every((w) => parole.includes(w)));
  });
  if (dentro.length === 1) return { scelto: dentro[0] };
  if (dentro.length > 1) return { candidati: dentro };
  const tolleranza = nucleo.length <= 4 ? 1 : 2;
  const vicini = elenco.map((n) => ({ n, d: Math.min(distanza(piega(n), c), distanza(piega(n), nucleo)) })).filter((x) => x.d <= tolleranza);
  if (!vicini.length) return {};
  const migliore = Math.min(...vicini.map((x) => x.d));
  const primi = vicini.filter((x) => x.d === migliore).map((x) => x.n);
  return primi.length === 1 ? { scelto: primi[0] } : { candidati: primi };
}

// ── Eseguire: uno alla volta, dalla via del terminale ───────────────────────

const TEMPI_MS = {
  volume: 30000, radio: 30000, 'bt-elenco': 40000, 'bt-collega': 60000, 'wifi-elenco': 30000, 'wifi-collega': 60000,
};

let computerFinto = null;
let coda = Promise.resolve();
let comandiFiniti = 0;

function inFila(fn) {
  const giro = coda.then(fn, fn).finally(() => { comandiFiniti += 1; });
  coda = giro.catch(() => {});
  return giro;
}

// Leggere un elenco non cambia niente: non fa la fila dei comandi (un riquadro aperto non fa aspettare il gesto dopo),
// e due letture uguali in volo sono una, finché nel frattempo non è finito un comando che può averlo cambiato.
const lettureInVolo = new Map();
function inLettura(cosa, fn) {
  const c = lettureInVolo.get(cosa);
  if (c && c.giro === comandiFiniti) return c.p;
  const voce = { giro: comandiFiniti, p: null };
  voce.p = Promise.resolve().then(fn).finally(() => { if (lettureInVolo.get(cosa) === voce) lettureInVolo.delete(cosa); });
  lettureInVolo.set(cosa, voce);
  return voce.p;
}

async function eseguiScript(comando, p) {
  const piattaforma = process.platform;
  const { shell, script, env } = costruisci(comando, p, piattaforma);
  // Fuori da Windows i messaggi dei programmi si leggono in inglese; i nomi restano in UTF-8.
  const lingua = piattaforma === 'linux' ? { LC_ALL: 'C.UTF-8' } : {};
  // Senza preludio UTF-8 (chcp costa un secondo): le righe «FILO:» sono tutte ASCII, gli script le scrivono già così.
  const r = await terminale.runCommand(script, {
    shell: terminale.resolveShell(shell),
    env: { ...process.env, ...lingua, ...env },
    timeoutMs: TEMPI_MS[comando],
    preludio: false,
  });
  const u = leggiUscita(r.stdout);
  if (r.timedOut) {
    // Un elenco fermato a metà vale per quello che è arrivato, e lo dice; un comando a metà non è riuscito.
    if (ELENCHI.has(comando) && u.voci.length && !u.primo('errore')) u.tempoScaduto = true;
    else if (!u.primo('errore')) u.voci.unshift({ k: 'errore', v: 'tempo-comando', righe: [] });
  }
  if (r.truncated) u.troncato = true;
  const errore = u.primo('errore');
  if (errore || u.tempoScaduto) {
    const dettaglio = u.primo('dettaglio') || String(r.stderr || '').trim().slice(0, 500);
    console.warn('[Filo] comando del sistema:', comando, errore || 'elenco a metà', dettaglio || '');
  }
  return u;
}
const ELENCHI = new Set(['bt-elenco', 'wifi-elenco']);

// Il computer vero, oppure quello delle prove: stessa forma, dati già interpretati.
const COMPUTER = {
  async volume(p) { return interpretaVolume(await eseguiScript('volume', p)); },
  async radio(p) { return interpretaRadio(await eseguiScript('radio', p), process.platform, p.radio, p.acceso); },
  async btElenco() {
    const o = await dalLettore('bluetooth');
    if (o) return o.tempo ? { ok: false, errore: 'tempo-comando' } : elencoBtWindows(o);
    return interpretaBtElenco(await eseguiScript('bt-elenco', {}), process.platform);
  },
  async btCollega(p) { return interpretaBtCollega(await eseguiScript('bt-collega', p), process.platform, p.collega); },
  async wifiElenco() {
    const o = await dalLettore('wifi');
    if (o) return o.tempo ? { ok: false, errore: 'tempo-comando' } : elencoWifiWindows(o);
    return interpretaWifiElenco(await eseguiScript('wifi-elenco', {}), process.platform);
  },
  async wifiCollega(p) { return interpretaWifiCollega(await eseguiScript('wifi-collega', p), process.platform, p.rete); },
  async btDimentica(p) { return interpretaBtDimentica(await eseguiScript('bt-dimentica', p), process.platform); },
  async wifiDimentica(p) { return interpretaWifiDimentica(await eseguiScript('wifi-dimentica', p), process.platform); },
};
const computer = () => computerFinto || COMPUTER;

const sistemaMain = () => globalThis.SN_SISTEMA_MAIN || null;

// Su Windows gli elenchi li legge il PowerShell del lettore della home, già acceso e con WinRT caricato: un PowerShell
// nuovo costa da solo secondi (#2394). null: il lettore non può, e si passa allo script.
async function dalLettore(cosa) {
  const M = sistemaMain();
  if (process.platform !== 'win32' || !M || typeof M.elencoDalLettore !== 'function') return null;
  try { return await M.elencoDalLettore(cosa); } catch (_) { return null; }
}

// L'acceso letto con l'elenco è una lettura vera della radio: il lettore della home la usa (#2394).
function radioLetta(voce, acceso) {
  const M = sistemaMain();
  try { if (M && typeof M.radioLetta === 'function') M.radioLetta(voce, acceso); } catch (_) {}
}

// Quello che il comando ha appena cambiato si vede subito nella home, senza aspettare il giro del lettore.
function annunciaCambio(parziale) {
  const M = sistemaMain();
  try { if (M && typeof M.dopoComando === 'function') M.dopoComando(parziale); } catch (_) {}
}

function fallito(errore, contesto) {
  return { ok: false, cosa: contesto.cosa, ...spiega(errore, contesto) };
}

const vero = (v) => v === true || v === 1 || /^(true|1|si|sì|yes|on|acceso|accendi)$/i.test(String(v ?? '').trim());
const falso = (v) => v === false || v === 0 || /^(false|0|no|off|spento|spegni)$/i.test(String(v ?? '').trim());
const booleano = (v) => (vero(v) ? true : falso(v) ? false : null);

// Una richiesta (dalla chat o da un tasto) nella forma unica che i due cammini condividono.
function normalizzaRichiesta(r) {
  const q = r && typeof r === 'object' ? r : {};
  const cosa = String(q.cosa || '').toLowerCase();
  const testo = (v) => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
  if (cosa === 'volume') {
    const out = { cosa };
    const livello = q.livello ?? q.percentuale ?? q.valore;
    if (livello != null && livello !== '') {
      const n = Number(String(livello).replace('%', '').trim());
      if (!Number.isFinite(n)) return { errore: 'livello del volume non capito: un numero da 0 a 100' };
      out.livello = Math.round(Math.max(0, Math.min(100, n)));
      out.limitato = n < 0 || n > 100;
    }
    const verso = testo(q.verso ?? q.direzione).toLowerCase();
    if (verso) {
      if (!['su', 'giu', 'giù', 'alza', 'abbassa'].includes(verso)) return { errore: 'verso del volume non capito: su o giu' };
      out.passo = /^(su|alza)$/.test(verso) ? PASSO_VOLUME : -PASSO_VOLUME;
    }
    if (q.passo != null && out.passo == null) {
      const n = Number(q.passo);
      if (Number.isInteger(n) && n !== 0 && Math.abs(n) <= 100) out.passo = n;
    }
    if (q.muto != null && q.muto !== '') {
      const b = booleano(q.muto);
      if (b === null) return { errore: 'muto non capito: true o false' };
      out.muto = b;
    }
    if (out.livello == null && out.passo == null && out.muto == null) return { errore: 'niente da cambiare: passa livello, verso o muto' };
    if (out.livello != null) delete out.passo;
    return out;
  }
  if (cosa === 'bluetooth' || cosa === 'wifi') {
    const out = { cosa };
    if (vero(q.elenca)) { out.elenca = true; if (q.precarica === true) out.precarica = true; return out; }
    const nome = testo(cosa === 'wifi' ? (q.rete ?? q.nome ?? q.ssid) : (q.dispositivo ?? q.nome));
    // Riquadro e tasto destro passano anche l'indirizzo: trova il dispositivo anche senza nome, e fra due nomi uguali.
    const indirizzo = cosa === 'bluetooth' && normalizzaIndirizzo(q.indirizzo, 'win32') ? String(q.indirizzo).trim() : null;
    if (nome || indirizzo) {
      if (nome) {
        const errore = nomeValido(nome);
        if (errore) return { errore: `nome ${errore}` };
      }
      out.nome = nome;
      if (indirizzo) out.indirizzo = indirizzo;
      // #2096 — dimenticare il dispositivo abbinato o la rete conosciuta: chi la chiede la conferma prima.
      if (vero(q.dimentica)) { out.dimentica = true; return out; }
      // #2096 — fra i preferiti (in cima all'elenco della home) o fuori.
      if (cosa === 'bluetooth' && q.preferito != null && q.preferito !== '') {
        const b = booleano(q.preferito);
        if (b === null) return { errore: 'preferito non capito: true o false' };
        out.preferito = b;
        return out;
      }
      // #2395 — il nome con cui la home lo mostra; vuoto ridà quello scelto da Filo.
      if (cosa === 'bluetooth' && q.rinomina != null) {
        const n = testo(q.rinomina).replace(/\s+/g, ' ');
        if (n.length > NOME_DATO_MAX) return { errore: `rinomina troppo lungo: al più ${NOME_DATO_MAX} caratteri` };
        if (/[\u0000-\u001f\u007f]/.test(n)) return { errore: 'rinomina non valido: niente caratteri di controllo' };
        out.rinomina = n;
        return out;
      }
      if (cosa === 'bluetooth') {
        // «Spegni le cuffie» arriva come acceso:false col nome: vuol dire scollegarle, non collegarle.
        const c = q.collega == null || q.collega === '' ? booleano(q.acceso) !== false : booleano(q.collega);
        if (c === null) return { errore: 'collega non capito: true o false' };
        out.collega = c;
      }
      return out;
    }
    if (q.acceso != null && q.acceso !== '') {
      const b = booleano(q.acceso);
      if (b === null) return { errore: 'acceso non capito: true o false' };
      out.acceso = b;
      return out;
    }
    return { errore: cosa === 'wifi' ? 'niente da fare: passa acceso, rete o elenca' : 'niente da fare: passa acceso, dispositivo o elenca' };
  }
  return { errore: 'comando del sistema sconosciuto' };
}

async function volume(q) {
  const r = await computer().volume({ livello: q.livello, passo: q.passo, muto: q.muto });
  if (!r.ok) return fallito(r.errore, q);
  annunciaCambio({ volume: { livello: r.volume, muto: r.muto } });
  return { ok: true, cosa: 'volume', volume: r.volume, muto: r.muto, prima: r.prima, limitato: !!q.limitato };
}

async function radio(q) {
  const r = await computer().radio({ radio: q.cosa, acceso: q.acceso });
  if (!r.ok) return fallito(r.errore, q);
  annunciaCambio(q.cosa === 'wifi' ? { wifi: { acceso: r.acceso } } : { bluetooth: { acceso: r.acceso } });
  return { ok: true, cosa: q.cosa, acceso: r.acceso };
}

// #2096 — i preferiti sono un'impostazione (bluetoothPreferiti): si scrive dalla porta di tutte le impostazioni, che la
// fa diventare un cambio del filo. Un dispositivo dimenticato ci resta: toglierlo da qui darebbe al filo un Annulla che
// rimette fra i preferiti un dispositivo che il computer non conosce più; riabbinato, torna in cima da sé.
const preferitiDi = (s) => (Array.isArray(s && s.bluetoothPreferiti)
  ? s.bluetoothPreferiti.filter((x) => typeof x === 'string' && x) : []);
async function segnaPreferito(d, si) {
  const prima = preferitiDi(await globalThis.SN_STORAGE.getSettings());
  const senza = prima.filter((x) => x !== d.indirizzo);
  if (!si && senza.length === prima.length) return;
  const dopo = si ? [...senza, d.indirizzo] : senza;
  await require('./handlers').applySettingsUpdate({ bluetoothPreferiti: dopo });
}

// #2395 — i nomi dati dall'utente (bluetoothNomi, per indirizzo): un'impostazione come i preferiti, quindi un cambio
// del filo con il suo Annulla. Vuoto toglie il nome dato, e torna quello scelto da Filo.
async function segnaNome(d, nome) {
  const s = await globalThis.SN_STORAGE.getSettings();
  const prima = s && s.bluetoothNomi && typeof s.bluetoothNomi === 'object' && !Array.isArray(s.bluetoothNomi) ? s.bluetoothNomi : {};
  const dopo = { ...prima };
  if (nome) dopo[d.indirizzo] = nome;
  else delete dopo[d.indirizzo];
  if (JSON.stringify(dopo) === JSON.stringify(prima)) return;
  await require('./handlers').applySettingsUpdate({ bluetoothNomi: dopo });
}

// Il dispositivo detto a parole: prima fra i nomi che la home mostra (unici), poi fra i nomi veri; due con lo stesso
// nome vero sono ambigui e tornano coi nomi mostrati, che li distinguono. { d } o { candidati }.
function scegliDispositivo(chiesto, elenco) {
  const mostrato = (x) => x.mostrato || x.nome;
  const s = scegliNome(chiesto, elenco.map(mostrato));
  if (s.scelto) return { d: elenco.find((x) => mostrato(x) === s.scelto) };
  const v = scegliNome(chiesto, elenco.map((x) => x.nome));
  if (v.scelto) {
    const stessi = elenco.filter((x) => x.nome === v.scelto);
    return stessi.length === 1 ? { d: stessi[0] } : { candidati: stessi.map(mostrato) };
  }
  return { candidati: s.candidati || (v.candidati ? elenco.filter((x) => v.candidati.includes(x.nome)).map(mostrato) : null) };
}

async function bluetooth(q) {
  if (q.acceso != null) return radio(q);
  const letto = await computer().btElenco();
  if (!letto.ok) return fallito(letto.errore, { ...q, elenca: true });
  radioLetta('bluetooth', letto.acceso);
  const grezzi = rifinisciDispositivi(letto.dispositivi);
  // Ordine, gruppo, nome mostrato e icona (#2395): un guasto lì non toglie l'elenco.
  let dispositivi = grezzi;
  try {
    const V = require('./dispositiviVicini');
    await V.elencoLetto(grezzi, { acceso: letto.acceso });
    dispositivi = await V.decoraElenco(grezzi, { acceso: letto.acceso });
  } catch (e) { console.warn('[Filo] elenco Bluetooth senza ordine:', e && e.message ? e.message : e); }
  const elenco = { ...letto, dispositivi };
  const parziale = elenco.parziale ? { parziale: true } : {};
  if (q.elenca) return { ok: true, cosa: 'bluetooth', elenco: elenco.dispositivi, acceso: elenco.acceso, ...parziale };
  const nomi = elenco.dispositivi.map((d) => d.mostrato || d.nome);
  const stesso = (a, b) => a === b || (!!normalizzaIndirizzo(a) && normalizzaIndirizzo(a) === normalizzaIndirizzo(b));
  let d = q.indirizzo ? elenco.dispositivi.find((x) => stesso(x.indirizzo, q.indirizzo)) : null;
  if (!d) {
    const s = q.nome ? scegliDispositivo(q.nome, elenco.dispositivi) : {};
    if (!s.d) {
      const errore = s.candidati ? 'ambiguo' : elenco.parziale ? 'elenco-parziale' : 'nessun-dispositivo';
      return { ...fallito(errore, { ...q, nome: q.nome, nomi }), candidati: s.candidati || nomi, chiesto: q.nome || '' };
    }
    d = s.d;
  }
  if (q.preferito != null) {
    await segnaPreferito(d, q.preferito);
    return { ok: true, cosa: 'bluetooth', dispositivo: d.nome, indirizzo: d.indirizzo, preferito: q.preferito };
  }
  if (q.rinomina != null) {
    await segnaNome(d, q.rinomina);
    return { ok: true, cosa: 'bluetooth', dispositivo: d.nome, indirizzo: d.indirizzo, rinominato: q.rinomina, prima: d.mostrato || d.nome };
  }
  if (q.dimentica) {
    const r = await computer().btDimentica({ indirizzo: d.indirizzo });
    if (!r.ok) return { ...fallito(r.errore, { ...q, nome: d.nome }), dispositivo: d.nome };
    annunciaCambio({ bluetooth: {} });
    return { ok: true, cosa: 'bluetooth', dispositivo: d.nome, indirizzo: d.indirizzo, dimenticato: true };
  }
  if (d.collegato === q.collega) return { ok: true, cosa: 'bluetooth', dispositivo: d.nome, collegato: q.collega, gia: true };
  // Per collegare serve il Bluetooth acceso: chi chiede le cuffie lo vuole acceso, e lo si accende prima.
  let acceso = false;
  if (q.collega && elenco.acceso === false) {
    const on = await computer().radio({ radio: 'bluetooth', acceso: true });
    if (!on.ok) return fallito(on.errore, { ...q, cosa: 'bluetooth' });
    annunciaCambio({ bluetooth: { acceso: true } });
    acceso = true;
  }
  const r = await computer().btCollega({ indirizzo: d.indirizzo, collega: q.collega });
  if (!r.ok) return { ...fallito(r.errore, { ...q, nome: d.nome }), dispositivo: d.nome, accesoPrima: acceso };
  annunciaCambio({ bluetooth: {} });
  return { ok: true, cosa: 'bluetooth', dispositivo: d.nome, collegato: r.collegato, accesoPrima: acceso };
}

async function wifi(q) {
  if (q.acceso != null) return radio(q);
  const elenco = await computer().wifiElenco();
  if (!elenco.ok) return fallito(elenco.errore, { ...q, elenca: true });
  radioLetta('wifi', elenco.acceso);
  if (q.elenca) {
    // #2395 — la collegata in cima, poi le reti per probabilità che l'utente le voglia adesso.
    let reti = elenco.reti;
    try { reti = await require('./dispositiviVicini').ordinaReti(elenco.reti); } catch (_) {}
    return { ok: true, cosa: 'wifi', elenco: reti, acceso: elenco.acceso, attuale: elenco.attuale, ...(elenco.parziale ? { parziale: true } : {}) };
  }
  const nomi = elenco.reti.map((x) => x.nome);
  const s = scegliNome(q.nome, nomi);
  if (!s.scelto) {
    const f = fallito(s.candidati ? 'ambiguo' : elenco.parziale ? 'elenco-parziale' : 'nessuna-rete', { ...q, nomi });
    return { ...f, candidati: s.candidati || nomi, chiesto: q.nome || '' };
  }
  const rete = elenco.reti.find((x) => x.nome === s.scelto);
  if (q.dimentica) {
    const r = await computer().wifiDimentica({ rete: rete.nome, uuid: rete.id });
    if (!r.ok) return { ...fallito(r.errore, { ...q, nome: rete.nome }), rete: rete.nome };
    return { ok: true, cosa: 'wifi', rete: rete.nome, dimenticata: true };
  }
  if (rete.attiva) return { ok: true, cosa: 'wifi', rete: rete.nome, confermato: true, gia: true };
  let acceso = false;
  // Windows non dice la radio nell'elenco delle reti: la sa il lettore della home.
  const letta = sistemaMain() && typeof sistemaMain().stato === 'function' ? sistemaMain().stato() : null;
  const radioSpenta = elenco.acceso === false || (elenco.acceso == null && !!letta && !!letta.wifi && letta.wifi.acceso === false);
  if (radioSpenta) {
    const on = await computer().radio({ radio: 'wifi', acceso: true });
    if (!on.ok) return fallito(on.errore, q);
    annunciaCambio({ wifi: { acceso: true } });
    acceso = true;
  }
  let r = await computer().wifiCollega({ rete: rete.nome, uuid: rete.id });
  // Windows dice «radio spenta» solo provando: si accende e si riprova una volta.
  if (!r.ok && r.errore === 'radio-spenta' && !acceso) {
    const on = await computer().radio({ radio: 'wifi', acceso: true });
    if (!on.ok) return fallito(on.errore, q);
    annunciaCambio({ wifi: { acceso: true } });
    acceso = true;
    r = await computer().wifiCollega({ rete: rete.nome, uuid: rete.id });
  }
  if (!r.ok) return { ...fallito(r.errore, { ...q, nome: rete.nome }), rete: rete.nome, accesoPrima: acceso };
  annunciaCambio({ wifi: { acceso: true } });
  return { ok: true, cosa: 'wifi', rete: rete.nome, confermato: r.confermato, accesoPrima: acceso };
}

// La porta unica dei due cammini (chat e tasti): stessa richiesta, stesso risultato.
// Ogni comando (non le letture degli elenchi) entra nel filo da qui, da qualunque strada arrivi (#1561).
function nelFilo(richiesta, r) {
  try { require('./accaduti').comandoSistema(richiesta, r); } catch (_) {}
  return r;
}

// #2394 — dove la home legge gli abbinati prima del clic: solo dove leggerli non chiede un permesso (su Mac blueutil
// passa dal permesso del Bluetooth, che si chiede solo a un gesto dell'utente).
const PRECARICABILE = { bluetooth: ['win32', 'linux'] };

function comanda(richiesta) {
  const q = normalizzaRichiesta(richiesta);
  if (q.errore) return Promise.resolve(nelFilo(richiesta, { ok: false, cosa: String((richiesta && richiesta.cosa) || ''), errore: 'richiesta', frase: q.errore }));
  if (q.precarica && !(PRECARICABILE[q.cosa] || []).includes(process.platform)) return Promise.resolve({ ok: false, cosa: q.cosa, saltato: true });
  const esegui = async () => {
    try {
      // Una prova che si è dimenticata il computer finto non cambia il volume o la rete di chi la lancia.
      if (!computerFinto && process.env.NODE_ENV === 'test') return fallito('prove', q);
      if (!computerFinto && !PIATTAFORME.includes(process.platform)) return fallito('non-supportato', q);
      if (q.cosa === 'volume') return await volume(q);
      if (q.cosa === 'bluetooth') return await bluetooth(q);
      return await wifi(q);
    } catch (e) {
      console.warn('[Filo] comando del sistema non riuscito', q.cosa, e && e.message ? e.message : e);
      return fallito('sconosciuto', q);
    }
  };
  return q.elenca ? inLettura(q.cosa, esegui) : inFila(esegui).then((r) => nelFilo(q, r));
}

// Il nome vero di una rete o di un dispositivo detto a parole, letto prima di chiedere conferma: { nome, gia } se ce
// n'è uno solo (`gia`: è già come lo si chiede; per il Bluetooth anche `indirizzo`, che la conferma fissa), { esito }
// (l'errore con l'elenco) se nessuno o più d'uno, {} se l'elenco non si legge.
async function risolviNome(richiesta) {
  const q = normalizzaRichiesta(richiesta);
  if (q.errore || !q.nome || (q.cosa !== 'wifi' && q.cosa !== 'bluetooth')) return {};
  const r = await comanda({ cosa: q.cosa, elenca: true });
  if (!r.ok || !Array.isArray(r.elenco) || r.parziale) return {};
  const nomi = r.elenco.map((x) => x.mostrato || x.nome);
  let s;
  if (q.cosa === 'bluetooth') s = scegliDispositivo(q.nome, r.elenco);
  else {
    const w = scegliNome(q.nome, nomi);
    s = { d: w.scelto ? r.elenco.find((v) => v.nome === w.scelto) : null, candidati: w.candidati };
  }
  if (s.d) {
    const x = s.d;
    // Dimenticare non è mai «già fatto»: quello che si legge nell'elenco è ancora abbinato o conosciuto.
    const gia = q.dimentica ? false
      : q.cosa === 'wifi' ? x.attiva === true : typeof x.collegato === 'boolean' && x.collegato === q.collega;
    // Il nome della riga della home accanto al vero: due omonimi si distinguono anche nella conferma (#2395 r4).
    const mostrato = q.cosa === 'bluetooth' && x.mostrato && x.mostrato !== x.nome ? { mostrato: x.mostrato } : {};
    return { nome: x.nome, gia, ...mostrato, ...(q.cosa === 'bluetooth' && x.indirizzo ? { indirizzo: x.indirizzo } : {}) };
  }
  const errore = s.candidati ? 'ambiguo' : q.cosa === 'wifi' ? 'nessuna-rete' : 'nessun-dispositivo';
  return { esito: { ...fallito(errore, { ...q, nomi }), candidati: s.candidati || nomi, chiesto: q.nome } };
}

// L'esito col numero e i nomi VERI, per il modello. I nomi di reti e dispositivi li sceglie chi li gestisce: tornano in
// busta, e la frase per un errore si compone senza di loro. Il nome CHIESTO (`chiesto`) sì: senza, la frase dice il falso (#874.2).
function perModello(o) {
  const E = globalThis.SN_ESTERNO;
  const busta = (righe) => E.imbusta({ tipo: 'NOMI_DISPOSITIVI', testo: righe.map((r) => `- ${E.neutralizza(r, { unaRiga: true })}`).join('\n') });
  if (!o.ok) {
    if (o.errore === 'richiesta') return `Non fatto: ${o.frase}. Correggi i parametri e riprova.`;
    const chiesto = typeof o.chiesto === 'string' && o.chiesto.trim() ? E.neutralizza(o.chiesto.trim(), { unaRiga: true }) : '';
    const s = spiega(o.errore, { cosa: o.cosa, nome: chiesto, nomi: Array.isArray(o.candidati) ? o.candidati : null });
    const apri = s.apri ? ' Sotto la tua risposta l\'utente trova il tasto che apre quelle impostazioni: diglielo.' : '';
    const nomi = Array.isArray(o.candidati) && o.candidati.length
      ? `\nI nomi che il sistema conosce:\n${busta(o.candidati)}\nSe uno è quello che l'utente intende, richiama con quel nome; altrimenti chiediglielo.`
      : '';
    const quale = o.dispositivo || o.rete ? `\nRiguarda:\n${busta([o.dispositivo || o.rete])}` : '';
    const acceso = o.accesoPrima ? ` Prima ho acceso ${o.cosa === 'wifi' ? 'il Wi-Fi' : 'il Bluetooth'}, che era spento.` : '';
    return `Non fatto: ${s.frase}${s.dove ? ` ${s.dove}` : ''}${acceso}${apri} Riporta all'utente queste parole; non riprovare uguale.${quale}${nomi}`;
  }
  if (o.cosa === 'volume') {
    const al = (n) => global.SN_SISTEMA.alPercento(n);
    const prima = typeof o.prima === 'number' ? ` (prima era ${al(o.prima)})` : '';
    const limite = o.limitato ? ' Il numero chiesto era fuori da 0-100: si è fermato al limite, dillo all\'utente.' : '';
    return `Volume del computer ora ${al(o.volume)}${o.muto ? ', in muto' : ''}${prima}.${limite}`;
  }
  const radio = o.cosa === 'wifi' ? 'Wi-Fi' : 'Bluetooth';
  if (Array.isArray(o.elenco)) {
    const stato = o.acceso === true ? ` (${radio} acceso)` : o.acceso === false ? ` (${radio} spento)` : '';
    if (!o.elenco.length) return o.cosa === 'wifi' ? `Il computer non conosce nessuna rete Wi-Fi${stato}.` : `Nessun dispositivo Bluetooth abbinato${stato}.`;
    // Il nome mostrato nella home è quello con cui l'utente ne parla; il vero lo aiuta a riconoscerlo (#2395).
    const righe = o.elenco.map((x) => `${x.mostrato || x.nome}${x.mostrato && x.mostrato !== x.nome ? ` (nome vero: ${x.nome})` : ''}`
      + `${x.collegato === true || x.attiva ? ' (collegato)' : ''}${x.gruppo === 'lontani' ? ' (non in vista)' : ''}`);
    return `${o.cosa === 'wifi' ? 'Reti Wi-Fi conosciute' : 'Dispositivi Bluetooth abbinati'}${stato}:\n${busta(righe)}`;
  }
  if (typeof o.acceso === 'boolean') return `${radio} ${o.acceso ? 'acceso' : 'spento'}.`;
  const nome = o.dispositivo || o.rete;
  const acceso = o.accesoPrima ? ` ${radio} era spento: acceso prima.` : '';
  if (o.dimenticato) return `Dimenticato: per riusarlo va riabbinato dalle impostazioni del sistema.\n${busta([nome])}`;
  if (typeof o.preferito === 'boolean') return `${o.preferito ? 'Messo fra i preferiti (in cima all\'elenco nella home)' : 'Tolto dai preferiti'}:\n${busta([nome])}`;
  if (typeof o.rinominato === 'string') {
    return o.rinominato ? `Nella home ora si chiama come chiesto (il nome vero resta sotto):\n${busta([nome, o.rinominato])}`
      : `Nella home torna il nome scelto da Filo:\n${busta([nome])}`;
  }
  if (o.dimenticata) return `Rete dimenticata: per ricollegarsi servirà di nuovo la password.\n${busta([nome])}`;
  if (o.gia) return `Era già così, niente da cambiare:\n${busta([nome])}`;
  if (o.cosa === 'bluetooth') {
    if (o.collegato === null) return `Collegamento chiesto, ma Windows non l'ha ancora confermato: lo vedi nella home fra poco.${acceso}\n${busta([nome])}`;
    return `${o.collegato ? 'Collegato' : 'Scollegato'}:${acceso}\n${busta([nome])}`;
  }
  if (!o.confermato) return `Collegamento alla rete chiesto: il sistema non dice ancora a quale rete è collegato, lo vedi nella home fra poco.${acceso}\n${busta([nome])}`;
  return `Collegato alla rete Wi-Fi:${acceso}\n${busta([nome])}`;
}

function uriImpostazioni(chiave) {
  return Object.prototype.hasOwnProperty.call(IMPOSTAZIONI, chiave) ? IMPOSTAZIONI[chiave] : null;
}

const _perProve = {
  // Un computer finto con la forma di COMPUTER: le prove vedono chat, tasti e home veri sopra un sistema inventato.
  usaComputer(finto) { computerFinto = finto && typeof finto === 'object' ? finto : null; },
  usaPiattaformaPannelli(p) { piattaformaPannelli = p || null; },
};

const api = { comanda, normalizzaRichiesta, risolviNome, uriImpostazioni, pannelliImpostazioni, normalizzaIndirizzo, _perProve };
globalThis.SN_COMANDI_SISTEMA = api;

module.exports = {
  ...api,
  PIATTAFORME, PASSO_VOLUME, NOME_MAX, NOME_DATO_MAX, scegliDispositivo, datiRegistro, dispositiviDaVoci, SCRIPT, AMBIENTE, IMPOSTAZIONI, INDIRIZZO,
  costruisci, parametri, nomeValido, leggiUscita, decodifica, spiega, perModello, scegliNome, piega, FRASE_RISERVA,
  interpretaVolume, interpretaRadio, interpretaBtElenco, interpretaBtCollega, interpretaWifiElenco, interpretaWifiCollega,
  interpretaBtDimentica, interpretaWifiDimentica, PANNELLI, elencoBtWindows, elencoWifiWindows, rifinisciDispositivi,
  campiNmcli, erroreWlan, eseguiScript,
  _interni: { CS_VOLUME, CS_CUFFIE, CS_WLAN, PS_INIZIO, PS_ATTESA, PS_RADIO_TIPI, PS_ELENCO_BT, SH_INIZIO, psCompila },
};
