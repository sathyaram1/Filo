// Uscite, microfoni e programmi che suonano (#2406): script fissi per piattaforma, montati da comandiSistema.js come
// quelli di uscitaAudio.js, e la loro uscita letta in dati. Cosa farne lo decide audioComandi.js.
// Regole: patterns/il-computer-si-comanda-con-script-fissi.md; prove: tests/unit/audioSistema.test.mjs.
'use strict';

const { intero, bit, jsonDi } = require('./uscitaScript');

// Il nome con cui Windows tiene i suoni del sistema: non hanno un programma.
const SUONI_DI_SISTEMA = '#sistema';

// Windows: Core Audio per dispositivi e sessioni. L'uscita di un programma non ha un'interfaccia documentata: la
// scelgono le Impostazioni con questa fabbrica (IAudioPolicyConfigFactory), chiamata per posto nella tabella perché il
// suo identificativo è cambiato con Windows 11 e il resto no. Se Windows non la dà, PuoPortare è falso.
const CS_SUONI = String.raw`using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
namespace FiloSuoni {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class EnumeratoreDispositivi { }
  [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] class PolicyConfigClient { }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    [PreserveSig] int EnumAudioEndpoints(int flusso, int stati, out IMMDeviceCollection elenco);
    [PreserveSig] int GetDefaultAudioEndpoint(int flusso, int ruolo, out IMMDevice dispositivo);
  }
  [ComImport, Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection {
    [PreserveSig] int GetCount(out int quanti);
    [PreserveSig] int Item(int indice, out IMMDevice dispositivo);
  }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    [PreserveSig] int Activate(ref Guid iid, int contesto, IntPtr parametri, [MarshalAs(UnmanagedType.IUnknown)] out object oggetto);
    [PreserveSig] int OpenPropertyStore(int accesso, out IPropertyStore proprieta);
    [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
  }
  [StructLayout(LayoutKind.Sequential)] struct Chiave { public Guid Insieme; public int Id; }
  [StructLayout(LayoutKind.Sequential)] struct Variante { public ushort Tipo; public ushort A; public ushort B; public ushort C; public IntPtr Valore; public IntPtr Resto; }
  [ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPropertyStore {
    [PreserveSig] int GetCount(out int quanti);
    [PreserveSig] int GetAt(int indice, out Chiave chiave);
    [PreserveSig] int GetValue(ref Chiave chiave, out Variante valore);
  }
  [ComImport, Guid("2A07407E-6497-4A18-9787-32F79BD0D98F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDeviceTopology {
    [PreserveSig] int GetConnectorCount(out int quanti);
    [PreserveSig] int GetConnector(int indice, out IConnector connettore);
  }
  [ComImport, Guid("9C2C4058-23F5-41DE-877A-DF3AF236A09E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IConnector {
    [PreserveSig] int GetConnectorType(out int tipo);
    [PreserveSig] int GetDataFlow(out int flusso);
    [PreserveSig] int ConnectTo(IntPtr altro);
    [PreserveSig] int Disconnect();
    [PreserveSig] int IsConnected(out int collegato);
    [PreserveSig] int GetConnectedTo(out IntPtr altro);
    [PreserveSig] int GetConnectorIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string id);
    [PreserveSig] int GetDeviceIdConnectedTo([MarshalAs(UnmanagedType.LPWStr)] out string id);
  }
  [ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionManager2 {
    [PreserveSig] int GetAudioSessionControl(IntPtr sessione, int opzioni, out IntPtr controllo);
    [PreserveSig] int GetSimpleAudioVolume(IntPtr sessione, int opzioni, out IntPtr volume);
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator elenco);
  }
  [ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionEnumerator {
    [PreserveSig] int GetCount(out int quante);
    [PreserveSig] int GetSession(int indice, [MarshalAs(UnmanagedType.IUnknown)] out object sessione);
  }
  [ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioSessionControl2 {
    [PreserveSig] int GetState(out int stato);
    [PreserveSig] int GetDisplayName([MarshalAs(UnmanagedType.LPWStr)] out string nome);
    [PreserveSig] int SetDisplayName(IntPtr nome, IntPtr contesto);
    [PreserveSig] int GetIconPath(out IntPtr icona);
    [PreserveSig] int SetIconPath(IntPtr icona, IntPtr contesto);
    [PreserveSig] int GetGroupingParam(out Guid gruppo);
    [PreserveSig] int SetGroupingParam(IntPtr gruppo, IntPtr contesto);
    [PreserveSig] int RegisterAudioSessionNotification(IntPtr chi);
    [PreserveSig] int UnregisterAudioSessionNotification(IntPtr chi);
    [PreserveSig] int GetSessionIdentifier(out IntPtr id);
    [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr id);
    [PreserveSig] int GetProcessId(out uint pid);
    [PreserveSig] int IsSystemSoundsSession();
  }
  [ComImport, Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISimpleAudioVolume {
    [PreserveSig] int SetMasterVolume(float livello, IntPtr contesto);
    [PreserveSig] int GetMasterVolume(out float livello);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool muto, IntPtr contesto);
    [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool muto);
  }
  [ComImport, Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPolicyConfig {
    [PreserveSig] int a(); [PreserveSig] int b(); [PreserveSig] int c(); [PreserveSig] int d(); [PreserveSig] int e();
    [PreserveSig] int f(); [PreserveSig] int g(); [PreserveSig] int h(); [PreserveSig] int i(); [PreserveSig] int l();
    [PreserveSig] int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int ruolo);
  }
  class Sessione { public uint Pid; public string Processo; public string Nome; public int Stato; public string Uscita; public ISimpleAudioVolume Volume; }
  public static class Suoni {
    [DllImport("ole32.dll")] static extern int PropVariantClear(ref Variante v);
    [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint accesso, bool eredita, uint pid);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool QueryFullProcessImageName(IntPtr h, int opzioni, StringBuilder nome, ref int lunghezza);
    [DllImport("combase.dll")] static extern int RoGetActivationFactory(IntPtr classe, ref Guid iid, out IntPtr fabbrica);
    [DllImport("combase.dll", CharSet = CharSet.Unicode)] static extern int WindowsCreateString(string testo, int lunghezza, out IntPtr h);
    [DllImport("combase.dll")] static extern int WindowsDeleteString(IntPtr h);
    [DllImport("combase.dll")] static extern IntPtr WindowsGetStringRawBuffer(IntPtr h, out int lunghezza);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int Assegna(IntPtr questa, uint pid, int flusso, int ruolo, IntPtr dispositivo);
    [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int Assegnata(IntPtr questa, uint pid, int flusso, int ruolo, out IntPtr dispositivo);
    const string PrimaDellId = "\\\\?\\SWD#MMDEVAPI#";
    const string DopoLId = "#{e6327cad-dcec-4949-ae8a-991e976a79d2}";
    static readonly Dictionary<string, string> Descrizioni = new Dictionary<string, string>();

    static string Pulito(string s) {
      if (s == null) return "";
      StringBuilder b = new StringBuilder();
      foreach (char c in s) b.Append(char.IsControl(c) ? ' ' : c);
      return b.ToString().Trim();
    }
    static string Proprieta(IPropertyStore p, string insieme, int id) {
      Chiave k = new Chiave();
      k.Insieme = new Guid(insieme);
      k.Id = id;
      Variante v;
      if (p.GetValue(ref k, out v) != 0) return "";
      try {
        if (v.Tipo == 31) return Pulito(Marshal.PtrToStringUni(v.Valore));
        if (v.Tipo == 19) return (v.Valore.ToInt64() & 0xffffffffL).ToString();
        return "";
      } finally { PropVariantClear(ref v); }
    }
    static List<IMMDevice> Attivi(IMMDeviceEnumerator e, int flusso) {
      List<IMMDevice> out_ = new List<IMMDevice>();
      IMMDeviceCollection c;
      Marshal.ThrowExceptionForHR(e.EnumAudioEndpoints(flusso, 1, out c));
      int n;
      Marshal.ThrowExceptionForHR(c.GetCount(out n));
      for (int i = 0; i < n; i++) { IMMDevice d; if (c.Item(i, out d) == 0) out_.Add(d); }
      return out_;
    }
    static string Predefinito(IMMDeviceEnumerator e, int flusso) {
      IMMDevice d;
      string id = "";
      if (e.GetDefaultAudioEndpoint(flusso, 1, out d) == 0 && d != null) d.GetId(out id);
      return id == null ? "" : id;
    }
    // Il filtro del driver da cui esce: per un dispositivo Bluetooth porta il suo indirizzo.
    static string Filtro(IMMDevice d) {
      Guid iid = typeof(IDeviceTopology).GUID;
      object o;
      if (d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) return "";
      IConnector c;
      string filtro;
      if (((IDeviceTopology)o).GetConnector(0, out c) != 0 || c.GetDeviceIdConnectedTo(out filtro) != 0) return "";
      return Pulito(filtro).ToLowerInvariant();
    }
    static void Dispositivi(IMMDeviceEnumerator e, int flusso, string chiave, List<string> righe) {
      string predefinito = Predefinito(e, flusso);
      foreach (IMMDevice d in Attivi(e, flusso)) {
        try {
          string id;
          IPropertyStore p;
          if (d.GetId(out id) != 0 || id == null || d.OpenPropertyStore(0, out p) != 0) continue;
          string filtro = "";
          try { filtro = Filtro(d); } catch (Exception) { }
          righe.Add(string.Join("\t", new string[] { chiave, id,
            Proprieta(p, "a45c254e-df1c-4efd-8020-67d146a850e0", 14), Proprieta(p, "a45c254e-df1c-4efd-8020-67d146a850e0", 2),
            Proprieta(p, "1da5d803-d492-4edd-8c23-e0c0ffee7f0e", 0), id == predefinito ? "1" : "0", filtro.IndexOf("bth") >= 0 ? filtro : "" }));
        } catch (Exception) { }
      }
    }
    static string Percorso(uint pid) {
      IntPtr h = OpenProcess(0x1000, false, pid);
      if (h == IntPtr.Zero) return "";
      try {
        StringBuilder b = new StringBuilder(2048);
        int n = b.Capacity;
        return QueryFullProcessImageName(h, 0, b, ref n) ? b.ToString() : "";
      } finally { CloseHandle(h); }
    }
    static string Descrizione(string percorso) {
      string d;
      if (Descrizioni.TryGetValue(percorso, out d)) return d;
      try { d = Pulito(FileVersionInfo.GetVersionInfo(percorso).FileDescription); } catch (Exception) { d = ""; }
      Descrizioni[percorso] = d;
      return d;
    }
    static List<Sessione> Sessioni(IMMDeviceEnumerator e) {
      List<Sessione> tutte = new List<Sessione>();
      foreach (IMMDevice d in Attivi(e, 0)) {
        try {
          string id;
          if (d.GetId(out id) != 0) continue;
          Guid iid = typeof(IAudioSessionManager2).GUID;
          object o;
          if (d.Activate(ref iid, 23, IntPtr.Zero, out o) != 0) continue;
          IAudioSessionEnumerator elenco;
          int n;
          if (((IAudioSessionManager2)o).GetSessionEnumerator(out elenco) != 0 || elenco.GetCount(out n) != 0) continue;
          for (int i = 0; i < n; i++) {
            try {
              object x;
              if (elenco.GetSession(i, out x) != 0) continue;
              IAudioSessionControl2 c = (IAudioSessionControl2)x;
              Sessione s = new Sessione();
              if (c.GetState(out s.Stato) != 0 || s.Stato == 2) continue;
              s.Uscita = id;
              s.Volume = (ISimpleAudioVolume)x;
              c.GetProcessId(out s.Pid);
              if (c.IsSystemSoundsSession() == 0) { s.Pid = 0; s.Processo = "` + SUONI_DI_SISTEMA + String.raw`"; s.Nome = ""; tutte.Add(s); continue; }
              string percorso = Percorso(s.Pid);
              if (percorso != "") s.Processo = Path.GetFileNameWithoutExtension(percorso);
              else { try { s.Processo = Process.GetProcessById((int)s.Pid).ProcessName; } catch (Exception) { continue; } }
              s.Processo = Pulito(s.Processo).ToLowerInvariant();
              string nome;
              c.GetDisplayName(out nome);
              nome = Pulito(nome);
              if (nome == "" || nome[0] == '@') nome = percorso == "" ? "" : Descrizione(percorso);
              s.Nome = nome;
              tutte.Add(s);
            } catch (Exception) { }
          }
        } catch (Exception) { }
      }
      return tutte;
    }

    static IntPtr Fabbrica() {
      IntPtr classe;
      string nome = "Windows.Media.Internal.AudioPolicyConfig";
      if (WindowsCreateString(nome, nome.Length, out classe) != 0) return IntPtr.Zero;
      try {
        foreach (string g in new string[] { "ab3d4648-e242-459f-b02f-541c70306324", "2a59116d-6c4f-45e0-a74f-707e3fef9258" }) {
          Guid iid = new Guid(g);
          IntPtr f;
          if (RoGetActivationFactory(classe, ref iid, out f) == 0 && f != IntPtr.Zero) return f;
        }
        return IntPtr.Zero;
      } finally { WindowsDeleteString(classe); }
    }
    static T Voce<T>(IntPtr oggetto, int posto) {
      IntPtr tabella = Marshal.ReadIntPtr(oggetto);
      return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(tabella, posto * IntPtr.Size), typeof(T));
    }
    static string UscitaAssegnata(IntPtr f, uint pid) {
      IntPtr h;
      if (f == IntPtr.Zero || pid == 0 || Voce<Assegnata>(f, 26)(f, pid, 0, 1, out h) != 0 || h == IntPtr.Zero) return "";
      try {
        int n;
        string s = Marshal.PtrToStringUni(WindowsGetStringRawBuffer(h, out n));
        if (s == null) return "";
        int da = s.IndexOf("MMDEVAPI#", StringComparison.OrdinalIgnoreCase);
        int a = s.LastIndexOf("#");
        return da < 0 || a < da + 9 ? "" : s.Substring(da + 9, a - da - 9);
      } finally { WindowsDeleteString(h); }
    }

    // Una riga per dispositivo e per sessione, coi campi separati da tabulazioni.
    public static string[] Elenco() {
      List<string> righe = new List<string>();
      IMMDeviceEnumerator e = (IMMDeviceEnumerator)(new EnumeratoreDispositivi());
      Dispositivi(e, 0, "uscita", righe);
      Dispositivi(e, 1, "ingresso", righe);
      IntPtr f = IntPtr.Zero;
      try { f = Fabbrica(); } catch (Exception) { }
      try {
        foreach (Sessione s in Sessioni(e)) {
          float v;
          bool m;
          if (s.Volume.GetMasterVolume(out v) != 0 || s.Volume.GetMute(out m) != 0) continue;
          string assegnata = "";
          try { assegnata = UscitaAssegnata(f, s.Pid); } catch (Exception) { }
          righe.Add(string.Join("\t", new string[] { "sessione", s.Pid.ToString(), s.Processo, s.Nome, ((int)Math.Round(v * 100)).ToString(),
            m ? "1" : "0", s.Stato == 1 ? "1" : "0", s.Uscita, assegnata }));
        }
        righe.Add("porta\t" + (f == IntPtr.Zero ? "0" : "1"));
      } finally { if (f != IntPtr.Zero) Marshal.Release(f); }
      return righe.ToArray();
    }
    // Il volume di ogni sessione del programma: livello -1 lo lascia, passo lo sposta; muto -1 lo lascia. "" se il
    // programma non ha più audio.
    public static string Regola(string processo, int livello, int passo, int muto) {
      string esito = "";
      foreach (Sessione s in Sessioni((IMMDeviceEnumerator)(new EnumeratoreDispositivi()))) {
        if (s.Processo != processo) continue;
        float prima;
        if (s.Volume.GetMasterVolume(out prima) != 0) continue;
        int era = (int)Math.Round(prima * 100);
        int nuovo = livello >= 0 ? livello : passo != 0 ? era + passo : -1;
        if (nuovo != -1 || passo != 0) {
          nuovo = Math.Max(0, Math.Min(100, nuovo));
          Marshal.ThrowExceptionForHR(s.Volume.SetMasterVolume(nuovo / 100f, IntPtr.Zero));
          if (muto < 0 && nuovo > 0 && (livello >= 0 || passo > 0)) s.Volume.SetMute(false, IntPtr.Zero);
        }
        if (muto >= 0) Marshal.ThrowExceptionForHR(s.Volume.SetMute(muto == 1, IntPtr.Zero));
        float v;
        bool m;
        s.Volume.GetMasterVolume(out v);
        s.Volume.GetMute(out m);
        if (esito == "" || s.Stato == 1) esito = ((int)Math.Round(v * 100)) + "\t" + (m ? "1" : "0") + "\t" + era;
      }
      return esito;
    }
    // Il programma su un'uscita sola; id vuoto: torna a seguire quella del computer.
    public static string Porta(string processo, string id) {
      IntPtr f = Fabbrica();
      if (f == IntPtr.Zero) return "non-supportato";
      IntPtr h = IntPtr.Zero;
      try {
        List<uint> fatti = new List<uint>();
        if (id != "") {
          string intero = PrimaDellId + id + DopoLId;
          Marshal.ThrowExceptionForHR(WindowsCreateString(intero, intero.Length, out h));
        }
        foreach (Sessione s in Sessioni((IMMDeviceEnumerator)(new EnumeratoreDispositivi()))) {
          if (s.Processo != processo || s.Pid == 0 || fatti.Contains(s.Pid)) continue;
          fatti.Add(s.Pid);
          for (int ruolo = 0; ruolo < 2; ruolo++) Marshal.ThrowExceptionForHR(Voce<Assegna>(f, 25)(f, s.Pid, 0, ruolo, h));
        }
        return fatti.Count == 0 ? "programma-muto" : "";
      } finally { if (h != IntPtr.Zero) WindowsDeleteString(h); Marshal.Release(f); }
    }
    public static bool Predefinito(string id, bool ingresso) {
      IMMDeviceEnumerator e = (IMMDeviceEnumerator)(new EnumeratoreDispositivi());
      IPolicyConfig p = (IPolicyConfig)(new PolicyConfigClient());
      for (int ruolo = 0; ruolo < 3; ruolo++) Marshal.ThrowExceptionForHR(p.SetDefaultEndpoint(id, ruolo));
      return Predefinito(e, ingresso ? 1 : 0) == id;
    }
  }
}
`;

const ID_WINDOWS = String.raw`^\{0\.0\.[01]\.[0-9a-fA-F]{8}\}\.\{[0-9a-fA-F-]{36}\}$`;

// Il programma di Homebrew che cambia uscita e ingresso: macOS non ha un comando suo.
const MAC_TROVA = String.raw`A=
for c in "$(command -v SwitchAudioSource 2>/dev/null)" /opt/homebrew/bin/SwitchAudioSource /usr/local/bin/SwitchAudioSource; do
  if [ -n "$c" ] && [ -x "$c" ]; then A=$c; break; fi
done
`;

function script({ PS_INIZIO, SH_INIZIO, psCompila }) {
  const windows = (corpo) => PS_INIZIO + psCompila(CS_SUONI) + `try {\n${corpo}} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }\n`;
  const linux = (corpo) => SH_INIZIO + String.raw`command -v pactl >/dev/null 2>&1 || { dice errore manca-pactl; exit 0; }
` + corpo;
  // I flussi sono numeri che PulseAudio non riusa: uno finito nel frattempo non è mai un altro programma.
  const FLUSSI = String.raw`case "$FILO_SIS_FLUSSI" in ''|*[!0-9\ ]*) dice errore programma-muto; exit 0 ;; esac
K="$FILO_SIS_FLUSSI"
`;
  const NOME = String.raw`case "$FILO_SIS_USCITA" in ''|-*|*[!A-Za-z0-9_.:+@-]*) dice errore parametro; exit 0 ;; esac
`;
  return {
    win32: {
      'audio-elenco': windows(String.raw`  foreach ($riga in [FiloSuoni.Suoni]::Elenco()) {
    $i = $riga.IndexOf([char]9)
    Dice $riga.Substring(0, $i) $riga.Substring($i + 1)
  }
`),
      'audio-programma': windows(String.raw`  $l = -1; $p = 0; $m = -1
  if ([string]$env:FILO_SIS_LIVELLO -match '^[0-9]{1,3}$') { $l = [Math]::Min(100, [int]$env:FILO_SIS_LIVELLO) }
  if ([string]$env:FILO_SIS_PASSO -match '^-?[0-9]{1,3}$') { $p = [int]$env:FILO_SIS_PASSO }
  if ([string]$env:FILO_SIS_MUTO -match '^[01]$') { $m = [int]$env:FILO_SIS_MUTO }
  $r = [FiloSuoni.Suoni]::Regola([string]$env:FILO_SIS_PROGRAMMA, $l, $p, $m)
  if ($r -eq '') { Dice 'errore' 'programma-muto' } else { Dice 'regolato' $r }
`),
      'audio-uscita': windows(String.raw`  $id = [string]$env:FILO_SIS_USCITA
  $programma = [string]$env:FILO_SIS_PROGRAMMA
  if (($id -ne '') -and ($id -notmatch '` + ID_WINDOWS + String.raw`')) { Dice 'errore' 'parametro'; exit 0 }
  if ($programma -ne '') {
    $r = [FiloSuoni.Suoni]::Porta($programma, $id)
    if ($r -ne '') { Dice 'errore' $r } else { Dice 'spostato' '1' }
  } elseif ($id -eq '') { Dice 'errore' 'parametro' }
  elseif ([FiloSuoni.Suoni]::Predefinito($id, ($env:FILO_SIS_FLUSSO -eq 'ingresso'))) { Dice 'spostato' '1' }
  else { Dice 'errore' 'uscita-non-cambiata' }
`),
    },
    linux: {
      'audio-elenco': linux(String.raw`pactl info >/dev/null 2>&1 || { dice errore nessuna-uscita; exit 0; }
dice blocco info
pactl info 2>/dev/null | grezzo
dice blocco uscite
pactl list sinks 2>/dev/null | grezzo
dice blocco ingressi
pactl list sources 2>/dev/null | grezzo
dice blocco flussi
pactl list sink-inputs 2>/dev/null | grezzo
`),
      'audio-programma': linux(FLUSSI + String.raw`L="$FILO_SIS_LIVELLO"; M="$FILO_SIS_MUTO"
case "$L" in ''|*[!0-9]*) L= ;; esac
case "$M" in 0|1) ;; *) M= ;; esac
n=0
for k in $FILO_SIS_FLUSSI; do
  ok=1
  if [ -n "$L" ]; then pactl set-sink-input-volume "$k" "$L%" >/dev/null 2>&1 || ok=0; fi
  if [ -n "$M" ]; then pactl set-sink-input-mute "$k" "$M" >/dev/null 2>&1 || ok=0; fi
  [ $ok = 1 ] && n=$((n + 1))
done
if [ $n = 0 ]; then dice errore programma-muto; exit 0; fi
dice blocco flussi
pactl list sink-inputs 2>/dev/null | grezzo
`),
      // Cambiando l'uscita del computer si portano dietro solo i suoni che ci stavano: chi è stato messo altrove resta lì.
      'audio-uscita': linux(NOME + String.raw`S="$FILO_SIS_USCITA"
if [ -n "$FILO_SIS_PROGRAMMA" ]; then
` + FLUSSI + String.raw`  n=0
  for k in $FILO_SIS_FLUSSI; do pactl move-sink-input "$k" "$S" >/dev/null 2>&1 && n=$((n + 1)); done
  if [ $n = 0 ]; then dice errore uscita-non-cambiata; else dice spostato 1; fi
  exit 0
fi
if [ "$FILO_SIS_FLUSSO" = ingresso ]; then CHE=source; ALTRI=source-output; VOCE='Default Source'
else CHE=sink; ALTRI=sink-input; VOCE='Default Sink'; fi
predefinito() { pactl info 2>/dev/null | sed -n "s/^$VOCE: //p" | head -n 1; }
P=$(predefinito)
I=$(pactl list short "$CHE"s 2>/dev/null | awk -v p="$P" '$2 == p { print $1; exit }')
pactl "set-default-$CHE" "$S" >/dev/null 2>&1 || { dice errore uscita-non-cambiata; exit 0; }
if [ -n "$I" ]; then
  pactl list short "$ALTRI"s 2>/dev/null | awk -v i="$I" '$2 == i { print $1 }' | while read -r k; do pactl "move-$ALTRI" "$k" "$S" >/dev/null 2>&1; done
fi
if [ "$(predefinito)" = "$S" ]; then dice spostato 1; else dice errore uscita-non-cambiata; fi
`),
    },
    // macOS non dà il volume dei singoli programmi: qui solo uscite e ingressi.
    darwin: {
      'audio-elenco': SH_INIZIO + String.raw`dice blocco dispositivi
system_profiler SPAudioDataType -json 2>/dev/null | grezzo
`,
      'audio-uscita': SH_INIZIO + MAC_TROVA + String.raw`[ -n "$A" ] || { dice errore manca-switchaudio; exit 0; }
N="$FILO_SIS_USCITA"
[ -n "$N" ] || { dice errore parametro; exit 0; }
T=output
[ "$FILO_SIS_FLUSSO" = ingresso ] && T=input
"$A" -t "$T" -s "$N" >/dev/null 2>&1
if [ "$("$A" -c -t "$T" 2>/dev/null)" = "$N" ]; then dice spostato 1; else dice errore uscita-non-cambiata; fi
`,
    },
  };
}

const AMBIENTE = {
  'audio-elenco': [],
  'audio-programma': ['PROGRAMMA', 'FLUSSI', 'LIVELLO', 'PASSO', 'MUTO'],
  'audio-uscita': ['USCITA', 'FLUSSO', 'PROGRAMMA', 'FLUSSI'],
};
const TEMPI_MS = { 'audio-elenco': 20000, 'audio-programma': 20000, 'audio-uscita': 30000 };

const RE_USCITA = { win32: new RegExp(ID_WINDOWS), linux: /^[A-Za-z0-9_.:+@][A-Za-z0-9_.:+@-]*$/ };

// I parametri come li vuole l'ambiente dello script: si controllano qui e di nuovo lì.
function parametri(comando, q, piattaforma, { nomeValido }) {
  const fuori = {};
  if (comando === 'audio-elenco') return fuori;
  if (q.programma != null) {
    const errore = nomeValido(q.programma);
    if (errore) throw new Error(`nome del programma ${errore}`);
    fuori.PROGRAMMA = q.programma;
    if (piattaforma === 'linux') {
      if (!Array.isArray(q.flussi) || !q.flussi.length || !q.flussi.every((n) => Number.isInteger(n) && n >= 0)) throw new Error('programma senza flussi');
      fuori.FLUSSI = q.flussi.join(' ');
    }
  }
  if (comando === 'audio-programma') {
    if (!fuori.PROGRAMMA) throw new Error('programma senza nome');
    if (q.livello != null) {
      if (!Number.isInteger(q.livello) || q.livello < 0 || q.livello > 100) throw new Error('livello fuori da 0-100');
      fuori.LIVELLO = String(q.livello);
    }
    if (q.passo != null && piattaforma === 'win32') {
      if (!Number.isInteger(q.passo) || q.passo === 0 || Math.abs(q.passo) > 100) throw new Error('passo non valido');
      fuori.PASSO = String(q.passo);
    }
    if (q.muto != null) {
      if (typeof q.muto !== 'boolean') throw new Error('muto dev\'essere sì o no');
      fuori.MUTO = q.muto ? '1' : '0';
    }
    if (!fuori.LIVELLO && !fuori.PASSO && !fuori.MUTO) throw new Error('niente da cambiare');
    return fuori;
  }
  if (q.flusso !== 'uscita' && q.flusso !== 'ingresso') throw new Error('flusso sconosciuto');
  fuori.FLUSSO = q.flusso;
  // Vuota: il programma torna a seguire l'uscita del computer (Windows).
  if (q.uscita === '' && fuori.PROGRAMMA && piattaforma === 'win32') return fuori;
  const errore = nomeValido(q.uscita);
  if (errore || (RE_USCITA[piattaforma] && !RE_USCITA[piattaforma].test(q.uscita))) throw new Error('uscita audio non valida');
  fuori.USCITA = q.uscita;
  return fuori;
}

// ── Uscita degli script → dati ──
// { uscite, ingressi: [{ id, nome, breve, icona, indirizzo, attuale }], programmi: [{ id, nome, volume, muto, attivo,
// uscita, fissata, pid, flussi }], porta }: `icona` è della serie dei dispositivi (icons.js), null se non si capisce.

// EndpointFormFactor di Windows.
const FORME_WIN = { 1: 'casse', 3: 'cuffie', 5: 'cuffie', 8: 'hifi', 9: 'schermo' };
// Un GUID finisce anche lui con dodici cifre: si toglie prima di cercare l'indirizzo.
const indirizzoDa = (s) => {
  const m = /(?:^|[^0-9a-f])([0-9a-f]{12})(?![0-9a-f])/i.exec(String(s || '').replace(/\{[^}]*\}/g, ' '));
  return m ? m[1].toLowerCase() : null;
};

function daWindows(u) {
  const di = (k) => u.voci.filter((v) => v.k === k).map((v) => v.v.split('\t'));
  const dispositivo = ([id, nome, breve, forma, attuale, filtro]) => ({
    id, nome: nome || breve || '', breve: breve || nome || '', icona: FORME_WIN[forma] || null,
    ...(filtro ? { bluetooth: true, indirizzo: indirizzoDa(filtro) } : {}), attuale: attuale === '1',
  });
  // Le cuffie Bluetooth danno due uscite, stereo e vivavoce, con lo stesso indirizzo: restano due, come in Windows.
  return {
    uscite: di('uscita').map(dispositivo),
    ingressi: di('ingresso').map(dispositivo),
    sessioni: di('sessione').map(([pid, processo, nome, volume, muto, stato, uscita, fissata]) => ({
      pid: intero(pid), id: processo, nome: nome || '', volume: intero(volume), muto: muto === '1', attivo: stato === '1', uscita, fissata: fissata || null, flussi: [],
    })).filter((s) => s.id),
    porta: bit((di('porta')[0] || [])[0]) === true,
  };
}

// `pactl list` a parole: blocchi «Sink #3» con campi rientrati di una tabulazione e proprietà di due.
function blocchiPactl(righe) {
  const out = [];
  let b = null;
  for (const r of righe) {
    const testa = /^\S.*#(\d+)\s*$/.exec(r);
    if (testa) { b = { numero: Number(testa[1]), campi: {}, prop: {} }; out.push(b); continue; }
    if (!b) continue;
    const p = /^\t\t([\w.-]+) = "(.*)"\s*$/.exec(r);
    if (p) { b.prop[p[1]] = p[2]; continue; }
    const c = /^\t([A-Z][\w ]*?):\s?(.*)$/.exec(r);
    if (c && !(c[1] in b.campi)) b.campi[c[1]] = c[2].trim();
  }
  return out;
}
const percento = (s) => { const m = /(\d+)%/.exec(String(s || '')); return m ? Number(m[1]) : null; };
const FORME_LINUX = { headphone: 'cuffie', headset: 'cuffie', 'hands-free': 'cuffie', speaker: 'casse', internal: 'casse', portable: 'cassaPiccola', hifi: 'hifi', tv: 'schermo', car: 'auto' };

function daLinux(u) {
  const info = u.blocco('info').join('\n');
  const predefinito = (che) => { const m = new RegExp(`^Default ${che}: (.*)$`, 'm').exec(info); return m ? m[1].trim() : null; };
  const uscite = blocchiPactl(u.blocco('uscite'));
  const dispositivo = (attuale) => (b) => {
    const porta = b.campi['Active Port'] || '';
    const bt = b.prop['device.bus'] === 'bluetooth' || /^bluez_/.test(b.campi.Name || '');
    const icona = /hdmi|displayport/i.test(`${porta} ${b.campi.Name}`) ? 'schermo'
      : /headphone|headset/i.test(porta) ? 'cuffie' : FORME_LINUX[b.prop['device.form_factor']] || (/speaker/i.test(porta) ? 'casse' : null);
    const nome = b.campi.Description || b.prop['device.description'] || b.campi.Name || '';
    return {
      id: b.campi.Name, nome, breve: nome, icona, attuale: b.campi.Name === attuale,
      ...(bt ? { bluetooth: true, indirizzo: indirizzoDa(String(b.prop['device.string'] || b.prop['api.bluez5.address'] || b.campi.Name).replace(/(?<=[0-9a-f]{2})[_:](?=[0-9a-f]{2})/gi, '')) } : {}),
    };
  };
  const nomeUscita = new Map(uscite.map((b) => [String(b.numero), b.campi.Name]));
  return {
    uscite: uscite.map(dispositivo(predefinito('Sink'))).filter((x) => x.id),
    ingressi: blocchiPactl(u.blocco('ingressi')).filter((b) => !(b.campi['Monitor of Sink'] && b.campi['Monitor of Sink'] !== 'n/a'))
      .map(dispositivo(predefinito('Source'))).filter((x) => x.id),
    sessioni: flussiLinux(u.blocco('flussi'), nomeUscita),
    porta: true,
  };
}
function flussiLinux(righe, nomeUscita = new Map()) {
  return blocchiPactl(righe).map((b) => {
    const p = b.prop;
    const nome = p['application.name'] || p['media.name'] || '';
    return {
      pid: intero(p['application.process.id']), id: String(p['application.process.binary'] || nome).toLowerCase(), nome,
      volume: percento(b.campi.Volume), muto: b.campi.Mute === 'yes', attivo: b.campi.Corked !== 'yes',
      uscita: nomeUscita.get(b.campi.Sink) || null, fissata: null, flussi: [b.numero],
    };
  }).filter((s) => s.id);
}

const FORME_MAC = { coreaudio_device_type_hdmi: 'schermo', coreaudio_device_type_displayport: 'schermo', coreaudio_device_type_airplay: 'hifi', coreaudio_device_type_builtin: 'casse' };
function daMac(u) {
  const o = jsonDi(u.blocco('dispositivi').join('\n'));
  const tutti = ((o && o.SPAudioDataType) || []).flatMap((g) => (Array.isArray(g && g._items) ? g._items : []));
  const dispositivo = (attuale) => (d) => {
    const nome = String(d._name || '');
    return {
      id: nome, nome, breve: nome, attuale: d[attuale] === 'spaudio_yes',
      icona: /headphone|cuffie/i.test(`${nome} ${d.coreaudio_output_source || ''}`) ? 'cuffie' : FORME_MAC[d.coreaudio_device_transport] || null,
      ...(d.coreaudio_device_transport === 'coreaudio_device_type_bluetooth' ? { bluetooth: true, indirizzo: null } : {}),
    };
  };
  return {
    uscite: tutti.filter((d) => Number(d.coreaudio_device_output) > 0 && d._name).map(dispositivo('coreaudio_default_audio_output_device')),
    ingressi: tutti.filter((d) => Number(d.coreaudio_device_input) > 0 && d._name).map(dispositivo('coreaudio_default_audio_input_device')),
    sessioni: [], porta: false,
  };
}

function interpretaElenco(u, piattaforma) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  const dati = piattaforma === 'win32' ? daWindows(u) : piattaforma === 'linux' ? daLinux(u) : daMac(u);
  // Né uscite né programmi: il sistema non ha risposto, non «non c'è niente».
  if (!dati.uscite.length && !dati.ingressi.length && !dati.sessioni.length && !u.voci.length) return { ok: false, errore: 'sconosciuto' };
  return { ok: true, ...dati };
}

// { ok, volume, muto, prima }: com'è rimasto, riletto dal sistema.
function interpretaProgramma(u, piattaforma, flussi = []) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  if (piattaforma === 'linux') {
    const suoi = flussiLinux(u.blocco('flussi')).filter((s) => flussi.includes(s.flussi[0]));
    const s = suoi.find((x) => x.attivo) || suoi[0];
    return s && s.volume != null ? { ok: true, volume: s.volume, muto: s.muto, prima: null } : { ok: false, errore: 'programma-muto' };
  }
  const [volume, muto, prima] = String(u.primo('regolato') || '').split('\t').map(intero);
  return volume == null ? { ok: false, errore: 'sconosciuto' } : { ok: true, volume, muto: muto === 1, prima };
}
function interpretaSpostamento(u) {
  const errore = u.primo('errore');
  return errore ? { ok: false, errore } : bit(u.primo('spostato')) === true ? { ok: true } : { ok: false, errore: 'sconosciuto' };
}

module.exports = {
  SUONI_DI_SISTEMA, CS_SUONI, AMBIENTE, TEMPI_MS, script, parametri, interpretaElenco, interpretaProgramma, interpretaSpostamento, blocchiPactl,
};
