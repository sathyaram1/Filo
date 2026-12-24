// L'uscita audio del computer su un dispositivo Bluetooth appena collegato (#2398), quando il sistema non ce la porta da
// sé. Script fissi per piattaforma, montati da comandiSistema.js come quelli di bluetoothNuovi.js
// (patterns/il-computer-si-comanda-con-script-fissi.md). Prove: tests/unit/audioSistema.test.mjs, bluetoothAccesi.test.mjs.
'use strict';

// Il programma di Homebrew che cambia uscita e ingresso: macOS non ha un comando suo. Anche per audioSistema.js.
const MAC_TROVA = String.raw`A=
for c in "$(command -v SwitchAudioSource 2>/dev/null)" /opt/homebrew/bin/SwitchAudioSource /usr/local/bin/SwitchAudioSource; do
  if [ -n "$c" ] && [ -x "$c" ]; then A=$c; break; fi
done
`;

// Su PulseAudio i suoni in corso non seguono l'uscita nuova: si portano dietro solo quelli che stavano su quella di prima,
// e chi l'utente ha messo altrove resta lì. Vale per ogni strada che la cambia (audioSistema.js compreso).
// `cambia_predefinito sink|source <nome>`: 1 se il sistema rifiuta.
const LINUX_CAMBIA = String.raw`predefinito() {
  if [ "$1" = source ]; then V='Default Source'; else V='Default Sink'; fi
  pactl info 2>/dev/null | sed -n "s/^$V: //p" | head -n 1
}
cambia_predefinito() {
  if [ "$1" = source ]; then F=source-output; else F=sink-input; fi
  P=$(predefinito "$1")
  X=$(pactl list short "$1"s 2>/dev/null | awk -v p="$P" '$2 == p { print $1; exit }')
  pactl "set-default-$1" "$2" >/dev/null 2>&1 || return 1
  [ -n "$X" ] || return 0
  pactl list short "$F"s 2>/dev/null | awk -v i="$X" '$2 == i { print $1 }' | while read -r k; do pactl "move-$F" "$k" "$2" >/dev/null 2>&1; done
  return 0
}
`;

// Windows: l'uscita del dispositivo è quella il cui filtro audio porta «bth» e l'indirizzo (come in CS_CUFFIE);
// la predefinita si cambia con IPolicyConfig, la stessa interfaccia del pannello Audio. Fra stereo e vivavoce delle
// stesse cuffie vince lo stereo: il vivavoce (BTHHFENUM) suona male e serve alle chiamate.
const CS_USCITA = String.raw`using System;
using System.Runtime.InteropServices;
namespace FiloUscita {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class EnumeratoreDispositivi { }
  [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceEnumerator {
    int EnumAudioEndpoints(int flusso, int stati, out IMMDeviceCollection elenco);
    int GetDefaultAudioEndpoint(int flusso, int ruolo, out IMMDevice uscita);
  }
  [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDeviceCollection {
    int GetCount(out int quanti);
    int Item(int indice, out IMMDevice dispositivo);
  }
  [Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMMDevice {
    int Activate(ref Guid iid, int contesto, IntPtr parametri, [MarshalAs(UnmanagedType.IUnknown)] out object oggetto);
    int OpenPropertyStore(int accesso, out IntPtr proprieta);
    int GetId([MarshalAs(UnmanagedType.LPWStr)] out string id);
    int GetState(out int stato);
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
  [Guid("F8679F50-850A-41CF-9C72-430F290290C8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IPolicyConfig {
    int GetMixFormat([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr formato);
    int GetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, int predefinito, IntPtr formato);
    int ResetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id);
    int SetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr a, IntPtr b);
    int GetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string id, int predefinito, IntPtr a, IntPtr b);
    int SetProcessingPeriod([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr a);
    int GetShareMode([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr modo);
    int SetShareMode([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr modo);
    int GetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr chiave, IntPtr valore);
    int SetPropertyValue([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr chiave, IntPtr valore);
    int SetDefaultEndpoint([MarshalAs(UnmanagedType.LPWStr)] string id, int ruolo);
  }
  [ComImport, Guid("870AF99C-171D-4F9E-AF0D-E63DF40C2BC9")] class PolicyConfigClient { }
  public static class Uscita {
    // "" se il dispositivo non ha ancora un'uscita attiva, "gia" se è già la predefinita, altrimenti "spostata".
    public static string Sposta(string indirizzo) {
      IMMDeviceEnumerator e = (IMMDeviceEnumerator)(new EnumeratoreDispositivi());
      IMMDeviceCollection attive;
      Marshal.ThrowExceptionForHR(e.EnumAudioEndpoints(0, 1, out attive));
      int n;
      Marshal.ThrowExceptionForHR(attive.GetCount(out n));
      string cerca = indirizzo.ToLowerInvariant();
      string stereo = null;
      string vivavoce = null;
      for (int i = 0; i < n; i++) {
        try {
          IMMDevice d;
          if (attive.Item(i, out d) != 0) continue;
          Guid iidTopologia = typeof(IDeviceTopology).GUID;
          object o;
          if (d.Activate(ref iidTopologia, 23, IntPtr.Zero, out o) != 0) continue;
          IConnector c;
          if (((IDeviceTopology)o).GetConnector(0, out c) != 0) continue;
          string filtro;
          if (c.GetDeviceIdConnectedTo(out filtro) != 0 || filtro == null) continue;
          string basso = filtro.ToLowerInvariant();
          if (basso.IndexOf("bth") < 0 || basso.IndexOf(cerca) < 0) continue;
          string id;
          if (d.GetId(out id) != 0 || id == null) continue;
          if (basso.IndexOf("bthhfenum") >= 0) { if (vivavoce == null) vivavoce = id; }
          else if (stereo == null) stereo = id;
        } catch (Exception) { }
      }
      string scelta = stereo != null ? stereo : vivavoce;
      if (scelta == null) return "";
      IMMDevice predefinita;
      string adesso = null;
      if (e.GetDefaultAudioEndpoint(0, 1, out predefinita) == 0 && predefinita != null) predefinita.GetId(out adesso);
      if (adesso == scelta) return "gia";
      IPolicyConfig p = (IPolicyConfig)(new PolicyConfigClient());
      for (int ruolo = 0; ruolo < 3; ruolo++) Marshal.ThrowExceptionForHR(p.SetDefaultEndpoint(scelta, ruolo));
      return "spostata";
    }
  }
}
`;

const MAC_LINUX = '[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]';
const MAC_DARWIN = '[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]';

function script({ PS_INIZIO, SH_INIZIO, psCompila }) {
  return {
    // L'uscita compare qualche istante dopo il collegamento: si riprova per otto secondi.
    win32: {
      'bt-uscita': PS_INIZIO + String.raw`$indirizzo = [string]$env:FILO_SIS_INDIRIZZO
if ($indirizzo -notmatch '^[0-9a-f]{12}$') { Dice 'errore' 'indirizzo'; exit 0 }
` + psCompila(CS_USCITA) + String.raw`$fine = (Get-Date).AddSeconds(8)
$esito = ''
while ($true) {
  try { $esito = [FiloUscita.Uscita]::Sposta($indirizzo) } catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message; exit 0 }
  if ($esito -ne '' -or (Get-Date) -gt $fine) { break }
  Start-Sleep -Milliseconds 500
}
if ($esito -eq '') { Dice 'errore' 'nessuna-uscita'; exit 0 }
Dice 'uscita' $esito
`,
    },
    // PulseAudio e PipeWire chiamano l'uscita bluez_output.AA_BB_… (bluez_sink.… i vecchi); i suoni già in corso si
    // spostano anche loro, perché PulseAudio li lascia dov'erano.
    linux: {
      'bt-uscita': SH_INIZIO + String.raw`I="$FILO_SIS_INDIRIZZO"
case "$I" in ` + MAC_LINUX + String.raw`) ;; *) dice errore indirizzo; exit 0 ;; esac
command -v pactl >/dev/null 2>&1 || { dice errore manca-pactl; exit 0; }
U=$(printf '%s' "$I" | tr ':' '_')
S=
n=0
while [ $n -lt 16 ]; do
  S=$(pactl list short sinks 2>/dev/null | awk '{print $2}' | grep -iF "$U" | grep -i '^bluez_' | head -n 1)
  [ -n "$S" ] && break
  n=$((n + 1)); sleep 0.5
done
[ -n "$S" ] || { dice errore nessuna-uscita; exit 0; }
if [ "$(pactl get-default-sink 2>/dev/null)" = "$S" ]; then dice uscita gia; exit 0; fi
pactl set-default-sink "$S" >/dev/null 2>&1 || { dice errore rifiutata; exit 0; }
pactl list short sink-inputs 2>/dev/null | awk '{print $1}' | while read -r k; do pactl move-sink-input "$k" "$S" >/dev/null 2>&1; done
dice uscita spostata
`,
    },
    // macOS sposta l'audio da sé sulle cuffie appena collegate; se non lo fa, SwitchAudioSource (Homebrew) per nome.
    darwin: {
      'bt-uscita': SH_INIZIO + String.raw`I="$FILO_SIS_INDIRIZZO"
N="$FILO_SIS_NOME"
case "$I" in ` + MAC_DARWIN + String.raw`) ;; *) dice errore indirizzo; exit 0 ;; esac
A=
for c in "$(command -v SwitchAudioSource 2>/dev/null)" /opt/homebrew/bin/SwitchAudioSource /usr/local/bin/SwitchAudioSource; do
  if [ -n "$c" ] && [ -x "$c" ]; then A=$c; break; fi
done
[ -n "$A" ] || { dice errore manca-switchaudio; exit 0; }
[ -n "$N" ] || { dice errore nessuna-uscita; exit 0; }
n=0
while [ $n -lt 16 ]; do
  "$A" -a -t output 2>/dev/null | grep -qxF "$N" && break
  n=$((n + 1)); sleep 0.5
done
"$A" -a -t output 2>/dev/null | grep -qxF "$N" || { dice errore nessuna-uscita; exit 0; }
if [ "$("$A" -c -t output 2>/dev/null)" = "$N" ]; then dice uscita gia; exit 0; fi
"$A" -t output -s "$N" >/dev/null 2>&1 || { dice errore rifiutata; exit 0; }
dice uscita spostata
`,
    },
  };
}

// { ok, uscita: 'spostata' | 'gia' } o { ok: false, errore }. Un errore «manca-…» o «nessuna-uscita» non dice che
// l'audio è rimasto indietro: il sistema può averlo spostato da sé, o il dispositivo non suona.
function interpretaUscita(u) {
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  const v = String(u.primo('uscita') || '').trim();
  return v === 'spostata' || v === 'gia' ? { ok: true, uscita: v } : { ok: false, errore: 'sconosciuto' };
}
const SENZA_COLPA = new Set(['manca-pactl', 'manca-switchaudio', 'nessuna-uscita', 'non-supportato']);
// true: l'audio è sul dispositivo; false: doveva andarci e non c'è andato; null: non si sa, o non serviva.
function audioSpostato(r) {
  if (r && r.ok) return true;
  return r && r.errore && !SENZA_COLPA.has(r.errore) ? false : null;
}

module.exports = { CS_USCITA, script, interpretaUscita, audioSpostato };
