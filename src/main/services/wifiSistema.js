// Il Wi-Fi del computer (#2400, prima in comandiSistema.js): le reti conosciute, quelle in vista, collegarsi a una
// conosciuta o a una nuova (anche con la password, mai su una riga di comando), dimenticarla, e la pagina d'accesso
// di una rete aperta. Gli script li esegue comandiSistema.js; ordine e nomi li decide retiWifi.js.
'use strict';

const { intero, bit, elencoPs, jsonDi } = require('./uscitaScript');

// Le reti Wi-Fi che Windows conosce e quelle che vede, il collegamento a una di queste e a una nuova (wlanapi, senza
// netsh: né il nome né la password passano da una riga di comando). Il lettore della home incorpora solo la lettura
// (CS_WLAN_ELENCO): la sua riga di comando ha un tetto (tests/unit/statoSistema.test.mjs).
const CS_WLAN_TESTA = String.raw`using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
namespace FiloWlan {
  public class Vista {
    public string Ssid;
    public int Segnale;
    public int Auth;
    public bool Sicura;
    public string Profilo;
    public string Mhz;
  }
  public class EsitoWlan {
    public int Codice;
    public int Interfacce;
    public List<string> Reti = new List<string>();
    public List<string> Vicine;
    public List<Vista> Scansione;
    public string Attuale;
    public int Mhz;
    public int Segnale;
    public int Visto;
    public bool Confermato;
  }
  public static class Wlan {
    [DllImport("wlanapi.dll")] static extern int WlanOpenHandle(int versione, IntPtr riservato, out int negoziata, out IntPtr maniglia);
    [DllImport("wlanapi.dll")] static extern int WlanCloseHandle(IntPtr maniglia, IntPtr riservato);
    [DllImport("wlanapi.dll")] static extern int WlanEnumInterfaces(IntPtr maniglia, IntPtr riservato, out IntPtr elenco);
    [DllImport("wlanapi.dll")] static extern int WlanGetProfileList(IntPtr maniglia, ref Guid interfaccia, IntPtr riservato, out IntPtr elenco);
    [DllImport("wlanapi.dll")] static extern int WlanGetAvailableNetworkList(IntPtr maniglia, ref Guid interfaccia, int opzioni, IntPtr riservato, out IntPtr elenco);
    [DllImport("wlanapi.dll")] static extern int WlanGetNetworkBssList(IntPtr maniglia, ref Guid interfaccia, IntPtr ssid, int tipo, bool sicura, IntPtr riservato, out IntPtr elenco);
    [DllImport("wlanapi.dll")] static extern int WlanQueryInterface(IntPtr maniglia, ref Guid interfaccia, int codice, IntPtr riservato, out int dimensione, out IntPtr dati, IntPtr tipo);
    [DllImport("wlanapi.dll")] static extern int WlanScan(IntPtr maniglia, ref Guid interfaccia, IntPtr ssid, IntPtr ie, IntPtr riservato);
    [DllImport("wlanapi.dll")] static extern void WlanFreeMemory(IntPtr memoria);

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

    static string Nome(IntPtr p) {
      int lung = Marshal.ReadInt32(p, 0);
      if (lung < 0 || lung > 32) lung = 0;
      byte[] b = new byte[lung];
      Marshal.Copy(Sposta(p, 4), b, 0, lung);
      return Encoding.UTF8.GetString(b);
    }

    // #3234 — le frequenze di ogni rete, un punto d'accesso alla volta (WLAN_BSS_ENTRY, 360 byte: l'SSID in testa, il
    // BSSID a 40, il segnale a 60, i kHz a 92); quelli del punto a cui si è collegati vanno in e.Mhz e e.Segnale.
    static void Frequenze(IntPtr h, Guid id, List<Vista> viste, byte[] mio, EsitoWlan e) {
      IntPtr elenco;
      if (WlanGetNetworkBssList(h, ref id, IntPtr.Zero, 3, false, IntPtr.Zero, out elenco) != 0) return;
      int n = Marshal.ReadInt32(elenco, 4);
      for (int i = 0; i < n; i++) {
        IntPtr p = Sposta(elenco, 8 + i * 360);
        string nome = Nome(p);
        int mhz = Marshal.ReadInt32(p, 92) / 1000;
        foreach (Vista v in viste) if (v.Ssid == nome) v.Mhz += mhz + ",";
        byte[] b = new byte[6];
        Marshal.Copy(Sposta(p, 40), b, 0, 6);
        if (BitConverter.ToString(b) == BitConverter.ToString(mio)) { e.Mhz = mhz; e.Segnale = Marshal.ReadInt32(p, 60); }
      }
      WlanFreeMemory(elenco);
    }

    // #2395, #2400 — l'ultima scansione di Windows (WLAN_AVAILABLE_NETWORK, 628 byte: il profilo in testa, l'SSID a 512,
    // il segnale a 604, la protezione a 608 e 612; 2: anche i profili delle reti nascoste). null se Windows non lo dice, col codice in e.Visto.
    static List<Vista> Vede(IntPtr h, Guid id, EsitoWlan e) {
      IntPtr elenco;
      int c = WlanGetAvailableNetworkList(h, ref id, 2, IntPtr.Zero, out elenco);
      if (c != 0) { e.Visto = c; return null; }
      List<Vista> viste = new List<Vista>();
      int n = Marshal.ReadInt32(elenco, 0);
      for (int i = 0; i < n; i++) {
        IntPtr p = Sposta(elenco, 8 + i * 628);
        Vista v = new Vista();
        v.Profilo = Marshal.PtrToStringUni(p);
        v.Ssid = Nome(Sposta(p, 512));
        v.Segnale = Marshal.ReadInt32(p, 604);
        v.Sicura = Marshal.ReadInt32(p, 608) != 0;
        v.Auth = Marshal.ReadInt32(p, 612);
        viste.Add(v);
      }
      WlanFreeMemory(elenco);
      return viste;
    }

    // Il profilo a cui l'interfaccia è collegata adesso, e in bssid il punto d'accesso; null se non lo è. Codice 5:
    // Windows non lo dice (posizione).
    static string Attuale(IntPtr h, Guid id, byte[] bssid, out int codice) {
      int dimensione;
      IntPtr dati;
      codice = WlanQueryInterface(h, ref id, 7, IntPtr.Zero, out dimensione, out dati, IntPtr.Zero);
      if (codice != 0) return null;
      string nome = Marshal.ReadInt32(dati, 0) == 1 ? Marshal.PtrToStringUni(Sposta(dati, 8)) : null;
      if (nome != null) Marshal.Copy(Sposta(dati, 560), bssid, 0, 6);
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
          int c2;
          byte[] bssid = new byte[6];
          string attuale = Attuale(h, id, bssid, out c2);
          if (attuale != null) e.Attuale = attuale;
          List<Vista> viste = Vede(h, id, e);
          if (viste != null) {
            Frequenze(h, id, viste, bssid, e);
            if (e.Vicine == null) { e.Vicine = new List<string>(); e.Scansione = new List<Vista>(); }
            foreach (Vista v in viste) {
              if (!string.IsNullOrEmpty(v.Profilo) && !e.Vicine.Contains(v.Profilo)) e.Vicine.Add(v.Profilo);
              e.Scansione.Add(v);
            }
          }
          // Una scansione nuova per la prossima lettura: Windows risponde subito e la fa da sé.
          Guid g = id;
          WlanScan(h, ref g, IntPtr.Zero, IntPtr.Zero, IntPtr.Zero);
        }
        if (letti == 0 && negati > 0) e.Codice = 5;
      } finally { WlanCloseHandle(h, IntPtr.Zero); }
      return e;
    }
`;

const CS_WLAN_COMANDI = String.raw`
    [DllImport("wlanapi.dll")] static extern int WlanConnect(IntPtr maniglia, ref Guid interfaccia, ref Parametri parametri, IntPtr riservato);
    [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanDeleteProfile(IntPtr maniglia, ref Guid interfaccia, string profilo, IntPtr riservato);
    [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanGetProfile(IntPtr maniglia, ref Guid interfaccia, string profilo, IntPtr riservato, out IntPtr xml, ref int opzioni, IntPtr accesso);
    [DllImport("wlanapi.dll", CharSet = CharSet.Unicode)] static extern int WlanSetProfile(IntPtr maniglia, ref Guid interfaccia, int opzioni, string xml, string sicurezza, bool sovrascrivi, IntPtr riservato, out int motivo);

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct Parametri {
      public int Modo;
      [MarshalAs(UnmanagedType.LPWStr)] public string Profilo;
      public IntPtr Ssid;
      public IntPtr Bssid;
      public int TipoBss;
      public int Opzioni;
    }

    static bool Aspetta(IntPtr h, Guid scelta, string profilo, int attesaMs, EsitoWlan e) {
      DateTime fine = DateTime.Now.AddMilliseconds(attesaMs);
      while (DateTime.Now < fine) {
        Thread.Sleep(500);
        int c2;
        string attuale = Attuale(h, scelta, new byte[6], out c2);
        if (c2 == 5) return true;
        if (attuale == profilo) { e.Attuale = attuale; e.Confermato = true; return true; }
      }
      return false;
    }

    static int ConProfilo(IntPtr h, Guid scelta, string profilo) {
      Parametri p = new Parametri();
      p.Modo = 0;
      p.Profilo = profilo;
      p.Ssid = IntPtr.Zero;
      p.Bssid = IntPtr.Zero;
      p.TipoBss = 1;
      p.Opzioni = 0;
      return WlanConnect(h, ref scelta, ref p, IntPtr.Zero);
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
        e.Codice = ConProfilo(h, scelta, profilo);
        if (e.Codice != 0) return e;
        if (!Aspetta(h, scelta, profilo, attesaMs, e)) e.Codice = -1;
      } finally { WlanCloseHandle(h, IntPtr.Zero); }
      return e;
    }

    // #2400 — una rete mai usata: un profilo nuovo col nome della rete (la password nel profilo, non su una riga di
    // comando), e il collegamento. Se non si collega il profilo si toglie: una password sbagliata non resta salvata.
    public static EsitoWlan Nuova(string ssid, string parola, string sicurezza, int attesaMs) {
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
        Guid scelta = ids[0];
        foreach (Guid id in ids) {
          List<Vista> viste = Vede(h, id, e);
          if (viste != null && viste.Exists(x => x.Ssid == ssid)) { scelta = id; break; }
        }
        string hex = BitConverter.ToString(Encoding.UTF8.GetBytes(ssid)).Replace("-", "");
        string nome = System.Security.SecurityElement.Escape(ssid);
        string auth = sicurezza == "aperta" ? "open" : sicurezza == "wpa3" ? "WPA3SAE" : "WPA2PSK";
        string cifra = sicurezza == "aperta" ? "none" : "AES";
        string chiave = sicurezza == "aperta" ? "" : "<sharedKey><keyType>passPhrase</keyType><protected>false</protected><keyMaterial>"
          + System.Security.SecurityElement.Escape(parola) + "</keyMaterial></sharedKey>";
        string xml = "<?xml version=\"1.0\"?><WLANProfile xmlns=\"http://www.microsoft.com/networking/WLAN/profile/v1\"><name>" + nome
          + "</name><SSIDConfig><SSID><hex>" + hex + "</hex><name>" + nome + "</name></SSID></SSIDConfig><connectionType>ESS</connectionType>"
          + "<connectionMode>auto</connectionMode><MSM><security><authEncryption><authentication>" + auth + "</authentication><encryption>"
          + cifra + "</encryption><useOneX>false</useOneX></authEncryption>" + chiave + "</security></MSM></WLANProfile>";
        int motivo;
        e.Codice = WlanSetProfile(h, ref scelta, 0, xml, null, true, IntPtr.Zero, out motivo);
        if (e.Codice != 0) return e;
        e.Codice = ConProfilo(h, scelta, ssid);
        if (e.Codice == 0 && !Aspetta(h, scelta, ssid, attesaMs, e)) e.Codice = -2;
        if (e.Codice != 0) WlanDeleteProfile(h, ref scelta, ssid, IntPtr.Zero);
      } finally { WlanCloseHandle(h, IntPtr.Zero); }
      return e;
    }

    // #4309 — ogni profilo salvato, { nome, XML senza la chiave }: dice com'è protetto il collegamento che userà.
    public static List<string[]> Salvati() {
      List<string[]> profili = new List<string[]>();
      IntPtr h;
      int negoziata;
      if (WlanOpenHandle(2, IntPtr.Zero, out negoziata, out h) != 0) return profili;
      try {
        int c;
        foreach (Guid id in Interfacce(h, out c)) {
          foreach (string nome in Profili(h, id, out c)) {
            Guid scelta = id;
            IntPtr xml;
            int opzioni = 0;
            bool letto = WlanGetProfile(h, ref scelta, nome, IntPtr.Zero, out xml, ref opzioni, IntPtr.Zero) == 0;
            profili.Add(new string[] { nome, letto ? Marshal.PtrToStringUni(xml) : "" });
            if (letto) WlanFreeMemory(xml);
          }
        }
      } finally { WlanCloseHandle(h, IntPtr.Zero); }
      return profili;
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
`;

const CS_WLAN_CODA = `  }
}
`;
const CS_WLAN = CS_WLAN_TESTA + CS_WLAN_COMANDI + CS_WLAN_CODA;
// Un nome suo: nello stesso PowerShell può esserci anche la classe intera, e chi collega troverebbe questa.
const CS_WLAN_ELENCO = CS_WLAN_TESTA.replace('namespace FiloWlan ', 'namespace FiloWlanElenco ') + CS_WLAN_CODA;

// ── Gli script, per piattaforma ──
// Nessuno contiene un parametro: lo leggono dall'ambiente (FILO_SIS_*), e lo citano sempre fra virgolette. La password
// (FILO_SIS_PAROLA) non va su nessuna riga di comando dove si può (Windows, Linux); su Mac networksetup la vuole lì.

const MAC_DISPOSITIVO = String.raw`D=$(networksetup -listallhardwareports 2>/dev/null | awk '/^Hardware Port: (Wi-Fi|AirPort)$/ { getline; print $2; exit }')
[ -n "$D" ] || { dice errore nessuna-radio; exit 0; }
`;

function script({ PS_INIZIO, SH_INIZIO, psCompila }) {
  const esitoWlan = String.raw`  Dice 'codice' $e.Codice
  Dice 'interfacce' $e.Interfacce
  Dice 'confermato' ([int]$e.Confermato)
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`;
  return {
    win32: {
      // La strada di riserva, come per il Bluetooth: di solito risponde il lettore della home (statoSistema.js).
      'wifi-elenco': PS_INIZIO + psCompila(CS_WLAN) + String.raw`try {
  $e = [FiloWlan.Wlan]::Elenco()
  Dice 'codice' $e.Codice
  Dice 'interfacce' $e.Interfacce
  foreach ($n in $e.Reti) { Dice 'rete' $n }
  if ($null -ne $e.Vicine) { Dice 'vicine-lette' '1'; foreach ($n in $e.Vicine) { Dice 'vicina' $n } }
  if ($null -ne $e.Scansione) { foreach ($v in $e.Scansione) { Dice 'vista' (ConvertTo-Json -InputObject $v -Compress) } }
  if ($e.Attuale) { Dice 'attuale' $e.Attuale; Dice 'mhz' $e.Mhz; Dice 'segnale' $e.Segnale }
  Dice 'visto' $e.Visto
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
      'wifi-collega': PS_INIZIO + psCompila(CS_WLAN) + String.raw`try {
  $e = [FiloWlan.Wlan]::Collega([string]$env:FILO_SIS_RETE, 15000)
` + esitoWlan,
      'wifi-nuova': PS_INIZIO + psCompila(CS_WLAN) + String.raw`try {
  $e = [FiloWlan.Wlan]::Nuova([string]$env:FILO_SIS_RETE, [string]$env:FILO_SIS_PAROLA, [string]$env:FILO_SIS_SICUREZZA, 20000)
` + esitoWlan,
      'wifi-dimentica': PS_INIZIO + psCompila(CS_WLAN) + String.raw`try {
  $e = [FiloWlan.Wlan]::Dimentica([string]$env:FILO_SIS_RETE)
` + esitoWlan,
      // #4309 — di ogni rete salvata, se si paga a consumo e com'è protetto il profilo: decidono dove Filo non va da solo.
      // La scansione non basta: chiunque può trasmettere lo stesso nome con una password.
      'wifi-profili': PS_INIZIO + psCompila(CS_WLAN) + String.raw`try {
  foreach ($p in [FiloWlan.Wlan]::Salvati()) {
    $a = ''
    try { $a = [string]([xml]$p[1]).WLANProfile.MSM.security.authEncryption.authentication } catch {}
    Dice 'protezione' ($a + ':' + $p[0])
  }
  $info = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]
  foreach ($p in @($info::GetConnectionProfiles())) {
    if (-not $p.IsWlanConnectionProfile) { continue }
    $tipo = [string]$p.GetConnectionCost().NetworkCostType
    if ($tipo -eq 'Fixed' -or $tipo -eq 'Variable') { Dice 'consumo' ([string]$p.ProfileName) }
  }
  Dice 'letto' '1'
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
    },
    linux: {
      'wifi-elenco': SH_INIZIO + String.raw`command -v nmcli >/dev/null 2>&1 || { dice errore manca-nmcli; exit 0; }
nmcli -t -f TYPE device 2>/dev/null | grep -qx wifi || { dice errore nessuna-radio; exit 0; }
if [ "$(nmcli radio wifi 2>/dev/null)" = enabled ]; then dice acceso 1; else dice acceso 0; fi
dice blocco reti
nmcli -t -f TYPE,UUID,ACTIVE,NAME connection show 2>&1 | grezzo
# #2395, #2400 — le reti che l'ultima scansione vede (nome, segnale, protezione, frequenza, se è quella in uso) e l'SSID
# di ogni connessione salvata.
if V=$(nmcli -t -f SSID,SIGNAL,SECURITY,FREQ,ACTIVE device wifi list --rescan no 2>/dev/null); then
  dice blocco vicine
  printf '%s\n' "$V" | grezzo
  dice blocco ssid
  nmcli -t -f TYPE,UUID connection show 2>/dev/null | while IFS= read -r R; do
    case "$R" in 802-11-wireless:*) U=$(printf '%s' "$R" | cut -d: -f2); printf '%s:%s\n' "$U" "$(nmcli -g 802-11-wireless.ssid connection show uuid "$U" 2>/dev/null)" ;; esac
  done | grezzo
fi
# Una scansione nuova per la prossima lettura, senza aspettarla.
( nmcli device wifi rescan >/dev/null 2>&1 & )
`,
      'wifi-profili': SH_INIZIO + String.raw`command -v nmcli >/dev/null 2>&1 || { dice errore manca-nmcli; exit 0; }
dice blocco reti
nmcli -t -f TYPE,UUID,NAME connection show 2>/dev/null | while IFS= read -r R; do
  case "$R" in 802-11-wireless:*) U=$(printf '%s' "$R" | cut -d: -f2); printf '%s:%s:%s\n' "$(nmcli -g connection.metered connection show uuid "$U" 2>/dev/null)" "$(nmcli -g 802-11-wireless-security.key-mgmt connection show uuid "$U" 2>/dev/null)" "$R" ;; esac
done | grezzo
dice letto 1
`,
      'wifi-collega': SH_INIZIO + String.raw`U="$FILO_SIS_UUID"
case "$U" in *[!0-9a-fA-F-]*|'') dice errore parametro; exit 0 ;; esac
command -v nmcli >/dev/null 2>&1 || { dice errore manca-nmcli; exit 0; }
nmcli --wait 25 connection up uuid "$U" 2>&1 | grezzo
dice uscita "$(nmcli -t -f UUID connection show --active 2>/dev/null | grep -qix "$U" && echo 0 || echo 1)"
`,
      // La password va in un file letto da nmcli (passwd-file), mai fra i suoi argomenti; una rete che non si collega
      // non resta salvata.
      'wifi-nuova': SH_INIZIO + String.raw`S="$FILO_SIS_RETE"; K="$FILO_SIS_SICUREZZA"
case "$K" in aperta|personale|wpa3) ;; *) dice errore parametro; exit 0 ;; esac
command -v nmcli >/dev/null 2>&1 || { dice errore manca-nmcli; exit 0; }
if [ "$K" = aperta ]; then
  nmcli --wait 25 device wifi connect "$S" 2>&1 | grezzo
  E=$(printf '%s' "$S" | sed 's/\\/\\\\/g; s/:/\\:/g')
  if nmcli -t -f TYPE,NAME connection show --active 2>/dev/null | grep -qxF -- "802-11-wireless:$E"; then dice uscita 0; else dice uscita 1; fi
  exit 0
fi
M=wpa-psk; [ "$K" = wpa3 ] && M=sae
A=$(nmcli connection add type wifi ifname '*' con-name "$S" ssid "$S" wifi-sec.key-mgmt "$M" wifi-sec.psk-flags 0 2>&1)
printf '%s\n' "$A" | grezzo
U=$(printf '%s\n' "$A" | sed -n 's/.*(\([0-9a-fA-F-]\{36\}\)).*/\1/p' | tail -n 1)
[ -n "$U" ] || { dice errore non-creata; exit 0; }
F=$(umask 077; mktemp) || { nmcli connection delete uuid "$U" >/dev/null 2>&1; dice errore non-creata; exit 0; }
printf '802-11-wireless-security.psk:%s\n' "$FILO_SIS_PAROLA" > "$F"
dice blocco esito
nmcli --wait 25 connection up uuid "$U" passwd-file "$F" 2>&1 | grezzo
rm -f "$F"
if nmcli -t -f UUID connection show --active 2>/dev/null | grep -qix "$U"; then dice uscita 0
else nmcli connection delete uuid "$U" >/dev/null 2>&1; dice uscita 1; fi
`,
      'wifi-dimentica': SH_INIZIO + String.raw`U="$FILO_SIS_UUID"
case "$U" in *[!0-9a-fA-F-]*|'') dice errore parametro; exit 0 ;; esac
command -v nmcli >/dev/null 2>&1 || { dice errore manca-nmcli; exit 0; }
nmcli connection delete uuid "$U" 2>&1 | grezzo
dice uscita "$(nmcli -t -f UUID connection show 2>/dev/null | grep -qix "$U" && echo 1 || echo 0)"
`,
    },
    darwin: {
      // Le reti in vista le dice system_profiler: senza il permesso della posizione (macOS 14 e seguenti) i nomi
      // arrivano nascosti, e quelle reti non si mostrano.
      'wifi-elenco': SH_INIZIO + MAC_DISPOSITIVO + String.raw`if networksetup -getairportpower "$D" 2>/dev/null | grep -q ': On$'; then dice acceso 1; else dice acceso 0; fi
dice blocco reti
networksetup -listpreferredwirelessnetworks "$D" 2>&1 | grezzo
dice blocco scansione
system_profiler SPAirPortDataType -json 2>/dev/null | grezzo
`,
      // macOS non dice quali reti sono a consumo: senza saperlo Filo non cambia da solo.
      'wifi-profili': `${SH_INIZIO}dice errore non-detto\n`,
      'wifi-collega': SH_INIZIO + MAC_DISPOSITIVO + String.raw`dice blocco esito
networksetup -setairportnetwork "$D" "$FILO_SIS_RETE" 2>&1 | grezzo
dice blocco attuale
networksetup -getairportnetwork "$D" 2>&1 | grezzo
`,
      'wifi-nuova': SH_INIZIO + MAC_DISPOSITIVO + String.raw`case "$FILO_SIS_SICUREZZA" in aperta|personale|wpa3) ;; *) dice errore parametro; exit 0 ;; esac
dice blocco esito
if [ "$FILO_SIS_SICUREZZA" = aperta ]; then networksetup -setairportnetwork "$D" "$FILO_SIS_RETE" 2>&1 | grezzo
else networksetup -setairportnetwork "$D" "$FILO_SIS_RETE" "$FILO_SIS_PAROLA" 2>&1 | grezzo; fi
dice blocco attuale
networksetup -getairportnetwork "$D" 2>&1 | grezzo
`,
      'wifi-dimentica': SH_INIZIO + MAC_DISPOSITIVO + String.raw`networksetup -removepreferredwirelessnetwork "$D" "$FILO_SIS_RETE" 2>&1 | grezzo
if networksetup -listpreferredwirelessnetworks "$D" 2>/dev/null | sed 's/^[[:space:]]*//' | grep -qxF -- "$FILO_SIS_RETE"; then dice uscita 1; else dice uscita 0; fi
`,
    },
  };
}

// ── Uscita → dati ──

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

// La protezione dall'algoritmo di Windows (DOT11_AUTH_ALGORITHM): 1 aperta (o WEP se cifrata), 2 WEP, 4 e 7 WPA/WPA2
// con password, 9 WPA3, 3 6 8 11 aziendale, 10 OWE (aperta cifrata).
function sicurezzaWindows(auth, sicura) {
  const a = Number(auth);
  if (a === 1) return sicura ? 'wep' : 'aperta';
  if (a === 2) return 'wep';
  if (a === 4 || a === 7) return 'personale';
  if (a === 9) return 'wpa3';
  if ([3, 6, 8, 11].includes(a)) return 'aziendale';
  if (a === 10) return 'aperta';
  return null;
}
const scansioneWindows = (lista) => (elencoPs(lista) || []).filter((v) => v && typeof v === 'object').map((v) => ({
  ssid: typeof v.Ssid === 'string' ? v.Ssid : '', segnale: Number(v.Segnale), sicurezza: sicurezzaWindows(v.Auth, v.Sicura === true),
  ...(typeof v.Profilo === 'string' && v.Profilo ? { profilo: v.Profilo } : {}), ...bandeDa(String(v.Mhz || '').split(',').map(bandaDaMhz)),
}));
const bandaDaMhz = (v) => require('./retiWifi').bandaDaMhz(v);
const segnaleDa = (v) => require('./retiWifi').segnaleDa(v);
const bandeDa = (l) => { const bande = l.filter(Boolean); return bande.length ? { bande } : {}; };

// nmcli: SECURITY vuoto è una rete aperta; «WPA2 802.1X» è aziendale.
function sicurezzaNmcli(s) {
  const t = String(s || '').trim();
  if (!t || t === '--') return 'aperta';
  if (/802\.1x/i.test(t)) return 'aziendale';
  if (/wpa3/i.test(t) && !/wpa[12]/i.test(t)) return 'wpa3';
  if (/wpa/i.test(t)) return 'personale';
  if (/wep/i.test(t)) return 'wep';
  return null;
}

// system_profiler -json: la rete collegata e le altre in vista, coi nomi nascosti tolti.
function scansioneMac(righe) {
  const j = jsonDi((righe || []).join('\n'));
  const interfacce = j && Array.isArray(j.SPAirPortDataType) ? j.SPAirPortDataType.flatMap((x) => (x && Array.isArray(x.spairport_airport_interfaces) ? x.spairport_airport_interfaces : [])) : null;
  if (!interfacce) return null;
  const dbm = (s) => { const m = /(-?\d+)\s*dBm/i.exec(String(s || '')); return m ? Number(m[1]) : null; };
  const sicurezza = (s) => {
    const t = String(s || '').replace(/^spairport_security_mode_/, '');
    if (!t) return null;
    if (t === 'none' || t === 'owe') return 'aperta';
    if (/enterprise/.test(t)) return 'aziendale';
    if (/wpa3/.test(t) && !/wpa2/.test(t)) return 'wpa3';
    if (/wpa/.test(t)) return 'personale';
    if (/wep/.test(t)) return 'wep';
    return null;
  };
  const redatto = (n) => typeof n === 'string' && /^<redacted>$/i.test(n.trim());
  const nascosto = (n) => typeof n !== 'string' || !n.trim() || redatto(n);
  // «36 (5GHz, 80MHz)»; i macOS più vecchi danno il solo numero del canale, di quando i 6 GHz non c'erano.
  const banda = (c) => {
    const m = /^\s*(\d+)(?:.*?\b(2|5|6)(?:[.,]4)?\s*GHz)?/i.exec(String(c ?? ''));
    if (!m) return null;
    if (m[2]) return m[2] === '2' ? '2,4' : m[2];
    return Number(m[1]) <= 14 ? '2,4' : '5';
  };
  let attuale = null;
  let bandaAttuale = null;
  let senzaNome = null;
  let redatti = false;
  const viste = [];
  for (const i of interfacce) {
    const c = i && i.spairport_current_network_information;
    const altre = Array.isArray(i && i.spairport_airport_other_local_wireless_networks) ? i.spairport_airport_other_local_wireless_networks : [];
    if ((c && redatto(c._name)) || altre.some((r) => r && redatto(r._name))) redatti = true;
    if (c && !nascosto(c._name)) {
      attuale = c._name;
      bandaAttuale = banda(c.spairport_network_channel);
      viste.push({ ssid: c._name, segnale: dbm(c.spairport_signal_noise), sicurezza: sicurezza(c.spairport_security_mode), inUso: true, ...bandeDa([bandaAttuale]) });
    } else if (c && redatto(c._name)) {
      senzaNome = { banda: banda(c.spairport_network_channel), segnale: segnaleDa(dbm(c.spairport_signal_noise) ?? NaN) };
    }
    for (const r of altre) {
      if (r && !nascosto(r._name)) viste.push({ ssid: r._name, segnale: dbm(r.spairport_signal_noise), sicurezza: sicurezza(r.spairport_security_mode), ...bandeDa([banda(r.spairport_network_channel)]) });
    }
  }
  // Tutti i nomi nascosti (manca il permesso della posizione): la scansione non dice niente, nessuna rete è lontana.
  // Banda e segnale della rete in uso il sistema li dà lo stesso (`senzaNome`).
  return { attuale, ...(bandaAttuale ? { banda: bandaAttuale } : {}), ...(senzaNome ? { senzaNome } : {}), viste: redatti && !viste.length ? null : viste };
}

function interpretaWifiElenco(u, piattaforma) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  if (piattaforma === 'win32') {
    return elencoWifiWindows({
      codice: intero(u.primo('codice')),
      interfacce: intero(u.primo('interfacce')),
      reti: u.voci.filter((v) => v.k === 'rete').map((v) => v.v),
      ...(u.primo('vicine-lette') === '1' ? {
        vicine: u.voci.filter((v) => v.k === 'vicina').map((v) => v.v),
        scansione: u.voci.filter((v) => v.k === 'vista').map((v) => jsonDi(v.v)).filter(Boolean),
      } : {}),
      attuale: u.primo('attuale'),
      mhz: u.primo('mhz'),
      segnale: intero(u.primo('segnale')),
      visto: intero(u.primo('visto')),
      ...(u.tempoScaduto ? { parziale: true } : {}),
    });
  }
  const righe = u.blocco('reti');
  let reti = [];
  let scansione;
  let nonViste = 'non-date';
  let senzaNome = null;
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
      const viste = u.blocco('vicine').map((r) => campiNmcli(r, 5)).filter(([s]) => s);
      const inUso = viste.find((v) => v[4] === 'yes');
      const banda = inUso ? bandaDaMhz(inUso[3]) : null;
      const vicine = new Set(viste.map(([s]) => s));
      const ssid = new Map(u.blocco('ssid').map((r) => campiNmcli(r, 2)).filter(([id, s]) => id && s));
      reti = reti.map((r) => ({ ...r, ...(ssid.get(r.id) ? { ssid: ssid.get(r.id) } : {}), inVista: r.attiva || vicine.has(ssid.get(r.id) || r.nome),
        ...(r.attiva && banda ? { banda } : {}) }));
      scansione = viste.map(([s, segnale, sic, mhz, uso]) => ({ ssid: s, segnale: intero(segnale), sicurezza: sicurezzaNmcli(sic), ...(uso === 'yes' ? { inUso: true } : {}), ...bandeDa([bandaDaMhz(mhz)]) }));
    }
  } else {
    reti = righe.filter((r) => /^\s/.test(r) && r.trim()).map((r) => ({ nome: r.replace(/^\t/, '').replace(/^\s+/, ''), attiva: false }));
    const mac = acceso !== false && u.voci.some((v) => v.k === 'blocco' && v.v === 'scansione') ? scansioneMac(u.blocco('scansione')) : null;
    if (mac) {
      if (mac.viste) scansione = mac.viste;
      else nonViste = 'posizione-mac';
      if (mac.senzaNome) senzaNome = mac.senzaNome;
      if (mac.attuale) reti = reti.map((r) => (r.nome === mac.attuale ? { ...r, attiva: true, ...(mac.banda ? { banda: mac.banda } : {}) } : r));
    }
  }
  const attiva = reti.find((r) => r.attiva);
  return { ok: true, acceso, reti, attuale: attiva ? attiva.nome : null, ...(scansione ? { scansione } : { nonViste: acceso === false ? 'radio-spenta' : nonViste }),
    ...(senzaNome ? { senzaNome } : {}), ...(u.tempoScaduto ? { parziale: true } : {}) };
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
  let scansione = o.scansione == null ? null : scansioneWindows(o.scansione);
  // Il profilo di Windows ha di solito il nome della rete; quando no, l'SSID è quello che la scansione gli lega.
  const ssidDi = new Map((scansione || []).filter((s) => s.profilo && s.ssid).map((s) => [s.profilo, s.ssid]));
  const banda = bandaDaMhz(o.mhz);
  // Il segnale di Windows vale per il nome della rete: quello del punto a cui si è collegati arriva a parte (#3234).
  if (scansione && attuale) {
    scansione = scansione.map((s) => ((s.profilo || s.ssid) === attuale ? { ...s, inUso: true, ...(banda && Number.isFinite(o.segnale) ? { segnale: o.segnale } : {}) } : s));
  }
  const rete =(nome) => ({ nome, attiva: nome === attuale, ...(nome === attuale && banda ? { banda } : {}), ...(ssidDi.get(nome) && ssidDi.get(nome) !== nome ? { ssid: ssidDi.get(nome) } : {}),
    ...(vicine ? { inVista: nome === attuale || vicine.has(nome) } : {}) });
  const perche = o.visto ? erroreWlan(Number(o.visto)) : '';
  return { ok: true, acceso: null, reti: [...new Set(nomi)].map(rete), attuale,
    ...(scansione ? { scansione } : { nonViste: ['posizione', 'radio-spenta'].includes(perche) ? perche : 'non-date' }), ...(o.parziale ? { parziale: true } : {}) };
}

// Le protezioni di un profilo che non si collega mai a un punto d'accesso senza password (né WEP né OWE).
const PROTEZIONI_VERE = new Set(['wpapsk', 'wpa2psk', 'wpa3sae', 'wpa', 'wpa2', 'wpa3', 'wpa3ent', 'wpa3ent192', // Windows
  'wpa-psk', 'sae', 'wpa-eap', 'wpa-eap-suite-b-192']); // nmcli

// { consumo, protette }: i nomi delle reti a consumo e di quelle col profilo protetto, o null se il computer non l'ha
// detto. Due profili con lo stesso nome sono protetti solo se lo sono tutti e due.
function interpretaProfili(u, piattaforma) {
  if (u.primo('errore') || u.primo('letto') !== '1') return null;
  const win = piattaforma === 'win32';
  const righe = win ? [] : u.blocco('reti').map((r) => campiNmcli(r, 5)).filter((c) => c[4]);
  const consumo = win ? u.voci.filter((v) => v.k === 'consumo').map((v) => v.v) : righe.filter(([c]) => /yes/.test(c)).map((c) => c[4]);
  const profili = win ? u.voci.filter((v) => v.k === 'protezione').map(({ v }) => [v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)]) : righe.map((c) => [c[1], c[4]]);
  const vera = ([p]) => PROTEZIONI_VERE.has(p.trim().toLowerCase());
  const no = new Set(profili.filter((x) => !vera(x)).map(([, nome]) => nome));
  return { consumo, protette: [...new Set(profili.filter(vera).map(([, nome]) => nome))].filter((nome) => !no.has(nome)) };
}

// I codici di wlanapi che l'utente può fare qualcosa per togliere.
function erroreWlan(codice) {
  if (codice === 5) return 'posizione';
  if (codice === 1062) return 'servizio-wlan';
  if (codice === 1168 || codice === 87) return 'non-trovata';
  // La radio spenta Windows la dice in due modi: lo stato della radio, o «interfaccia non pronta».
  if (codice === -2144067582 || codice === 5023) return 'radio-spenta';
  if (codice === -1) return 'tempo';
  // #2400 — il profilo nuovo non si è collegato in tempo: quasi sempre la password; o il profilo non va (1206).
  if (codice === -2) return 'nuova-non-collegata';
  if (codice === 1206) return 'password-non-valida';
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
    return { ok: false, errore: 'non-collegato' };
  }
  const attuale = u.blocco('attuale').join('\n');
  const m = /:\s(.+)$/m.exec(attuale);
  return { ok: true, confermato: !!(m && m[1].trim() === nome) };
}

// #2400 — una rete nuova: come il collegamento, ma un rifiuto vuol dire quasi sempre la password sbagliata.
function interpretaWifiNuova(u, piattaforma, nome) {
  const r = interpretaWifiCollega(u, piattaforma, nome);
  if (r.ok || piattaforma === 'win32') return r;
  const testo = u.grezze.join('\n');
  if (r.errore === 'non-collegato' && /secrets were required|psk|password|passphrase|incorrect|4-way|handshake|802-11-wireless-security/i.test(testo)) {
    return { ok: false, errore: 'nuova-non-collegata' };
  }
  if (r.errore === 'non-collegato' && piattaforma === 'linux') return { ok: false, errore: 'nuova-non-collegata' };
  return r;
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

// Una password WPA: da 8 a 63 caratteri stampabili, o 64 cifre esadecimali. null se va bene, se no il motivo.
function passwordValida(p, sicurezza) {
  if (sicurezza === 'aperta') return null;
  if (typeof p !== 'string' || !p.length) return 'vuota';
  if (/^[0-9a-fA-F]{64}$/.test(p) && sicurezza !== 'wpa3') return null;
  if (/[\u0000-\u001f\u007f]/.test(p)) return 'caratteri di controllo';
  const n = Array.from(p).length;
  if (n < 8) return 'corta';
  if (n > 63) return 'lunga';
  return null;
}

// ── La pagina d'accesso (alberghi, treni): dopo un collegamento a una rete aperta ──

// La pagina fissa che usa Firefox: a rete libera risponde 200 con CANONICO (un rimando alla guida di Mozilla, non
// «success»); se risponde altro, o rimanda altrove, davanti c'è la pagina d'accesso della rete.
const PROVA_PORTALE = 'http://detectportal.firefox.com/canonical.html';
const CANONICO = '<meta http-equiv="refresh" content="0;url=https://support.mozilla.org/kb/captive-portal"/>';
async function cercaPortale({ attesaMs = 1500, net = null } = {}) {
  if (!net) { try { net = require('electron').net; } catch (_) {} }
  if (!net || typeof net.fetch !== 'function') return null;
  await new Promise((r) => setTimeout(r, attesaMs));
  const ctrl = new AbortController();
  const fermo = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await net.fetch(PROVA_PORTALE, { redirect: 'manual', signal: ctrl.signal, cache: 'no-store' });
    if (r.status >= 300 && r.status < 400) {
      const dove = r.headers.get('location');
      try { const u = new URL(dove, PROVA_PORTALE); if (/^https?:$/.test(u.protocol)) return u.href; } catch (_) {}
      return PROVA_PORTALE;
    }
    const testo = await r.text();
    return r.status === 200 && testo.trim() === CANONICO ? null : PROVA_PORTALE;
  } catch (_) {
    return null;
  } finally { clearTimeout(fermo); }
}

// La pagina d'accesso si apre in una scheda di Filo, nella finestra davanti.
function apriPortale(url) {
  try {
    const { BrowserWindow } = require('electron');
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows().find((w) => w._filoTabs);
    const tm = win && win._filoTabs;
    if (!tm || typeof tm.openTab !== 'function') return false;
    tm.openTab(url, { activate: true, origine: { tipo: 'filo', gesto: true } });
    return true;
  } catch (_) { return false; }
}

// ── Il comando: la stessa porta per la chat e per la home ──

// La rete chiesta, per la conferma della chat e per il comando: il nome vero esatto prima (lo mandano la riga della
// home e la conferma), poi il nome detto fra le conosciute e, tranne per dimenticare, fra le nuove.
function scegliRete(chiesto, elenco, nuove, { dimentica = false, scegliDispositivo }) {
  const tutte = dimentica ? elenco : [...elenco, ...nuove];
  const esatte = tutte.filter((x) => x.nome === chiesto);
  if (esatte.length === 1) return { d: esatte[0] };
  const s = scegliDispositivo(chiesto, elenco);
  if (s.d || s.candidati || dimentica || !nuove.length) return s;
  const n = scegliDispositivo(chiesto, nuove);
  return n.candidati ? { ...n, nuovi: true } : n;
}

// I nomi che un esito senza una rete sola fa leggere, e se fra loro ce ne sono di mai usate (SN_SISTEMA.nomiDiSconosciuti).
function candidatiDi(s, elenco, nuove) {
  const conNuovi = s.candidati ? s.nuovi === true : nuove.length > 0;
  return { candidati: s.candidati || [...elenco, ...nuove].map((x) => x.mostrato || x.nome), ...(conNuovi ? { candidatiNuovi: true } : {}) };
}

// `aiuti` da comandiSistema.js: il computer (vero o delle prove), la radio, le frasi, la scelta di un nome.
async function wifi(q, aiuti) {
  const { computer, fallito, radio, radioLetta, annunciaCambio, statoLetto, scegliDispositivo, segnaNome } = aiuti;
  if (q.acceso != null) return radio(q);
  const W = require('./retiWifi');
  const letto = await computer().wifiElenco();
  if (!letto.ok) return fallito(letto.errore, { ...q, elenca: true });
  radioLetta('wifi', letto.acceso);
  if (process.platform === 'win32') W.segnaLetta().catch(() => {});
  let elenco = letto.reti.map((r) => ({ ...r }));
  let nuove = [];
  try {
    await W.elencoLetto({ reti: letto.reti, scansione: letto.scansione, acceso: letto.acceso });
    ({ elenco, nuove } = await W.decora({ reti: letto.reti, scansione: letto.scansione, acceso: letto.acceso }));
  } catch (e) { console.warn('[Filo] reti Wi-Fi senza ordine:', e && e.message ? e.message : e); }
  const parziale = letto.parziale ? { parziale: true } : {};
  if (q.elenca) return { ok: true, cosa: 'wifi', elenco, nuove, acceso: letto.acceso, attuale: letto.attuale,
    ...(letto.nonViste ? { nonViste: letto.nonViste } : {}), ...(letto.senzaNome ? { senzaNome: letto.senzaNome } : {}), ...parziale };
  const nomi = elenco.map((x) => x.mostrato || x.nome);
  const s = scegliRete(q.nome, elenco, nuove, { dimentica: !!q.dimentica, scegliDispositivo });
  const rete = s.d || null;
  if (!rete) {
    const tutte = [...nomi, ...nuove.map((x) => x.mostrato || x.nome)];
    const f = fallito(s.candidati ? 'ambiguo' : letto.parziale ? 'elenco-parziale' : 'nessuna-rete', { ...q, nomi: tutte });
    return { ...f, ...candidatiDi(s, elenco, nuove), chiesto: q.nome || '' };
  }
  // Il segno resta su ogni esito, anche andato male: chi lo rilegge sa che il nome è di una rete mai usata.
  const segno = rete.nuova ? { nuova: true } : {};
  if (q.rinomina != null) {
    await segnaNome(rete.nome, q.rinomina);
    return { ok: true, cosa: 'wifi', rete: rete.nome, rinominato: q.rinomina, prima: rete.mostrato || rete.nome, ...segno };
  }
  // #4309 — il cambio da solo: la rete scelta qui resta finché risponde, e di una dimenticata non resta lo storico.
  const daSola = globalThis.SN_RETE_MIGLIORE_MAIN && globalThis.SN_RETE_MIGLIORE_MAIN.regia();
  const scelta = async () => { try { if (daSola) await daSola.sceltaAMano(rete.nome, letto.attuale); } catch (e) { console.warn('[Filo] scelta della rete non ricordata:', e && e.message ? e.message : e); } };
  if (q.evita != null) {
    if (rete.nuova) return { ...fallito('nessuna-rete', { ...q, nomi }), chiesto: q.nome };
    await require('./reteMiglioreHome').evita(rete.nome, rete.mostrato, q.evita);
    W.avvisa();
    return { ok: true, cosa: 'wifi', rete: rete.nome, evitata: q.evita };
  }
  if (q.dimentica) {
    const r = await computer().wifiDimentica({ rete: rete.nome, uuid: rete.id });
    if (!r.ok) return { ...fallito(r.errore, { ...q, nome: rete.nome }), rete: rete.nome };
    if (daSola) await daSola.dimenticata(rete.nome);
    return { ok: true, cosa: 'wifi', rete: rete.nome, dimenticata: true };
  }
  if (rete.attiva) {
    await scelta();
    return { ok: true, cosa: 'wifi', rete: rete.nome, confermato: true, gia: true };
  }
  const male = (errore) => ({ ...fallito(errore, { ...q, nome: rete.nome }), rete: rete.nome, ...segno });
  if (rete.nuova) {
    // Protetta ma senza una password da scrivere nell'app (aziendale, WEP): si configura nelle impostazioni del sistema.
    if (rete.protetta && !rete.chiedePassword) return male('rete-non-gestita');
    if (rete.chiedePassword && !q.password) {
      // Chiesta a parole: la home apre già l'app Wi-Fi sul campo della sua password (l'app stessa la chiede da sé).
      try { require('./handlers').broadcastToFiloPages({ type: globalThis.SN_MSG.MSG.SISTEMA_WIFI_CHIEDE, rete: rete.nome }); } catch (_) {}
      return { ...male('serve-password'), servePassword: true };
    }
    const errore = passwordValida(q.password, rete.protetta ? rete.sicurezza : 'aperta');
    if (errore) return { ...male('password-non-valida'), servePassword: true };
  }
  let acceso = false;
  // Windows non dice la radio nell'elenco delle reti: la sa il lettore della home.
  const letta = statoLetto();
  const radioSpenta = letto.acceso === false || (letto.acceso == null && !!letta && !!letta.wifi && letta.wifi.acceso === false);
  const accendi = async () => {
    const on = await computer().radio({ radio: 'wifi', acceso: true });
    if (on.ok) { annunciaCambio({ wifi: { acceso: true } }); acceso = true; }
    return on;
  };
  if (radioSpenta) {
    const on = await accendi();
    if (!on.ok) return { ...fallito(on.errore, q), ...segno };
  }
  const collega = () => (rete.nuova
    ? computer().wifiNuova({ rete: rete.nome, password: rete.protetta ? q.password : '', sicurezza: rete.protetta ? rete.sicurezza : 'aperta' })
    : computer().wifiCollega({ rete: rete.nome, uuid: rete.id }));
  let r = await collega();
  // Windows dice «radio spenta» solo provando: si accende e si riprova una volta.
  if (!r.ok && r.errore === 'radio-spenta' && !acceso) {
    const on = await accendi();
    if (!on.ok) return { ...fallito(on.errore, q), ...segno };
    r = await collega();
  }
  if (!r.ok) {
    const extra = rete.nuova && r.errore === 'nuova-non-collegata' && rete.chiedePassword ? { servePassword: true } : {};
    return { ...male(r.errore), accesoPrima: acceso, ...extra };
  }
  annunciaCambio({ wifi: { acceso: true } });
  await scelta();
  // Una rete aperta può avere davanti la sua pagina d'accesso: si apre in una scheda, e l'esito lo dice.
  let portale = null;
  if (rete.sicurezza === 'aperta' && computer().portale) {
    try { portale = await computer().portale(); } catch (_) { portale = null; }
    if (portale && !(computer().apriPortale || apriPortale)(portale)) portale = null;
  }
  return { ok: true, cosa: 'wifi', rete: rete.nome, confermato: r.confermato, accesoPrima: acceso, ...segno, ...(portale ? { portale } : {}) };
}

module.exports = {
  CS_WLAN, CS_WLAN_ELENCO, script, campiNmcli, sicurezzaWindows, sicurezzaNmcli, scansioneMac, interpretaWifiElenco, elencoWifiWindows,
  erroreWlan, interpretaProfili, interpretaWifiCollega, interpretaWifiNuova, interpretaWifiDimentica, passwordValida, cercaPortale, apriPortale,
  PROVA_PORTALE, CANONICO, scegliRete, candidatiDi, wifi,
};
