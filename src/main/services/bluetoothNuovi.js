// I dispositivi Bluetooth mai abbinati (#2396): cercarli, abbinarli e collegarli, con la conferma del codice chiesta alla
// home. Script fissi per piattaforma come in comandiSistema.js (patterns/il-computer-si-comanda-con-script-fissi.md); chi
// è nuovo e in che ordine lo decide dispositiviVicini.js. Prove: tests/unit/bluetoothNuovi.test.mjs.
'use strict';

const { spawn } = require('node:child_process');

if (!globalThis.SN_SISTEMA) require('../../shared/sistema.js');
const { CODICE_BT, codiceDaMostrare, codiceScritto } = globalThis.SN_SISTEMA;

// Quanto si aspetta la risposta dell'utente a un codice: il dispositivo di solito rinuncia da sé dopo trenta secondi.
const RISPOSTA_MS = 60 * 1000;
// L'ultima ricerca vale per «abbina» detto a parole finché il dispositivo è ancora in modalità abbinamento.
const RICERCA_VALE_MS = 5 * 60 * 1000;

// ── Gli script: li monta comandiSistema.js con le sue parti comuni (una sola copia delle intestazioni) ──

// Per le cuffie Windows chiede di confermare un codice dentro un gestore di evento WinRT, su un altro thread: lì
// PowerShell non può girare. Il gestore è C# e usa solo la riflessione (niente winmd da referenziare): ConfirmOnly e
// DisplayPin li accetta subito (il clic dell'utente è già il sì), gli altri aspettano la risposta con un rinvio.
const CS_ASCOLTO = String.raw`using System;
using System.Threading;
namespace FiloAbbina {
  public class Ascolto {
    public string Tipo = "";
    public string Pin = "";
    public bool Aspetta = false;
    public ManualResetEvent Chiesto = new ManualResetEvent(false);
    object richiesta;
    object rinvio;
    static object Leggi(object o, string nome) { return o.GetType().GetProperty(nome).GetValue(o, null); }
    static void Accetta(object a, string pin) {
      if (pin == null) a.GetType().GetMethod("Accept", Type.EmptyTypes).Invoke(a, null);
      else a.GetType().GetMethod("Accept", new Type[] { typeof(string) }).Invoke(a, new object[] { pin });
    }
    public void Su(object mittente, object a) {
      Tipo = Convert.ToString(Leggi(a, "PairingKind"));
      Pin = Convert.ToString(Leggi(a, "Pin"));
      if (Tipo == "ConfirmOnly" || Tipo == "DisplayPin") {
        Accetta(a, null);
        Aspetta = false;
      } else {
        richiesta = a;
        rinvio = a.GetType().GetMethod("GetDeferral").Invoke(a, null);
        Aspetta = true;
      }
      if (Tipo != "ConfirmOnly") Chiesto.Set();
    }
    public void Rispondi(string risposta) {
      object a = richiesta;
      richiesta = null;
      if (a == null) return;
      try {
        if (risposta == "si") Accetta(a, null);
        else if (risposta != null && risposta.StartsWith("pin:") && risposta.Length > 4) Accetta(a, risposta.Substring(4));
      } finally {
        if (rinvio != null) { rinvio.GetType().GetMethod("Complete").Invoke(rinvio, null); rinvio = null; }
      }
    }
  }
}
`;

const BLUEUTIL = String.raw`B=
for c in "$(command -v blueutil 2>/dev/null)" /opt/homebrew/bin/blueutil /usr/local/bin/blueutil; do
  if [ -n "$c" ] && [ -x "$c" ]; then B=$c; break; fi
done
[ -n "$B" ] || { dice errore manca-blueutil; exit 0; }
`;

const MAC_LINUX = '[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]';
const MAC_DARWIN = '[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]';

function script({ PS_INIZIO, PS_ATTESA, SH_INIZIO, psCompila }) {
  return {
    win32: {
      // Quelli in vista e non abbinati, classici e LE: una riga JSON ciascuno, così una ricerca fermata a metà vale.
      'bt-cerca': PS_INIZIO + String.raw`try {
` + PS_ATTESA + String.raw`  $null = [Windows.Devices.Radios.Radio,Windows.System.Devices,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Enumeration.DeviceInformation,Windows.Devices.Enumeration,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Enumeration.DeviceInformationKind,Windows.Devices.Enumeration,ContentType=WindowsRuntime]
} catch { Dice 'errore' 'winrt'; Dice 'dettaglio' $_.Exception.Message; exit 0 }
function AttendiFino($op, [Type]$tipo, [int]$ms) {
  $t = $asTask.MakeGenericMethod($tipo).Invoke($null, @($op))
  if ($t.Wait($ms)) { $t.Result } else { $null }
}
try {
  $tutte = AttendiFino ([Windows.Devices.Radios.Radio]::GetRadiosAsync()) ([System.Collections.Generic.IReadOnlyList[Windows.Devices.Radios.Radio]]) 5000
  if ($null -eq $tutte) { Dice 'errore' 'tempo-comando'; exit 0 }
  $bt = @($tutte | Where-Object { [string]$_.Kind -eq 'Bluetooth' })
  if ($bt.Count -eq 0) { Dice 'errore' 'nessuna-radio'; exit 0 }
  if (@($bt | Where-Object { [string]$_.State -eq 'On' }).Count -eq 0) { Dice 'acceso' '0'; exit 0 }
  Dice 'acceso' '1'
  $classico = 'e0cbf06c-cd8b-4647-bb8a-263b43f0f974'
  $basso = 'bb7bb05e-5972-42b5-94fc-76eaa7084d49'
  $proprieta = [string[]]@('System.Devices.Aep.DeviceAddress', 'System.Devices.Aep.SignalStrength', 'System.Devices.Aep.Bluetooth.Cod', 'System.Devices.Aep.Bluetooth.Le.IsConnectable')
  $tipo = [Windows.Devices.Enumeration.DeviceInformationKind]::AssociationEndpoint
  $q = [string][char]34
  $insieme = [Windows.Devices.Enumeration.DeviceInformationCollection]
  foreach ($p in @($classico, $basso)) {
    $filtro = 'System.Devices.Aep.ProtocolId:=' + $q + '{' + $p + '}' + $q + ' AND System.Devices.Aep.IsPaired:=System.StructuredQueryType.Boolean#False'
    $trovati = AttendiFino ([Windows.Devices.Enumeration.DeviceInformation]::FindAllAsync($filtro, $proprieta, $tipo)) $insieme 25000
    if ($null -eq $trovati) { continue }
    foreach ($d in @($trovati)) {
      $ind = ''
      try { $ind = ([string]$d.Properties['System.Devices.Aep.DeviceAddress']) -replace '[^0-9A-Fa-f]', '' } catch {}
      if ($ind.Length -ne 12) { continue }
      $segnale = $null; try { $s = $d.Properties['System.Devices.Aep.SignalStrength']; if ($null -ne $s) { $segnale = [int]$s } } catch {}
      $classe = $null; try { $c = $d.Properties['System.Devices.Aep.Bluetooth.Cod']; if ($null -ne $c) { $classe = [int64]$c } } catch {}
      $collegabile = $null; try { $k = $d.Properties['System.Devices.Aep.Bluetooth.Le.IsConnectable']; if ($null -ne $k) { $collegabile = [bool]$k } } catch {}
      Dice 'trovato' (ConvertTo-Json -InputObject ([ordered]@{ indirizzo = $ind.ToLower(); nome = [string]$d.Name; le = ($p -eq $basso); segnale = $segnale; classe = $classe; collegabile = $collegabile }) -Compress)
    }
  }
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
      // Interattivo: «chiede»/«pin» quando il dispositivo vuole un codice, e la risposta arriva su stdin (si, no, pin:…).
      'bt-abbina': PS_INIZIO + String.raw`$indirizzo = [string]$env:FILO_SIS_INDIRIZZO
if ($indirizzo -notmatch '^[0-9a-f]{12}$') { Dice 'errore' 'indirizzo'; exit 0 }
$le = ([string]$env:FILO_SIS_LE -eq '1')
try {
` + PS_ATTESA + String.raw`  $null = [Windows.Devices.Bluetooth.BluetoothDevice,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Bluetooth.BluetoothLEDevice,Windows.Devices.Bluetooth,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Enumeration.DevicePairingKinds,Windows.Devices.Enumeration,ContentType=WindowsRuntime]
  $null = [Windows.Devices.Enumeration.DevicePairingResult,Windows.Devices.Enumeration,ContentType=WindowsRuntime]
} catch { Dice 'errore' 'winrt'; Dice 'dettaglio' $_.Exception.Message; exit 0 }
` + psCompila(CS_ASCOLTO) + String.raw`try {
  $numero = [Convert]::ToUInt64($indirizzo, 16)
  $dev = $null
  if ($le) { try { $dev = Attendi ([Windows.Devices.Bluetooth.BluetoothLEDevice]::FromBluetoothAddressAsync($numero)) ([Windows.Devices.Bluetooth.BluetoothLEDevice]) } catch {} }
  else { try { $dev = Attendi ([Windows.Devices.Bluetooth.BluetoothDevice]::FromBluetoothAddressAsync($numero)) ([Windows.Devices.Bluetooth.BluetoothDevice]) } catch {} }
  if ($null -eq $dev) { Dice 'errore' 'nessun-dispositivo'; exit 0 }
  $info = $dev.DeviceInformation
  if ($info.Pairing.IsPaired) { Dice 'stato' 'AlreadyPaired'; exit 0 }
  $custom = $info.Pairing.Custom
  $ascolto = New-Object FiloAbbina.Ascolto
  $evento = $custom.GetType().GetEvent('PairingRequested')
  $evento.AddEventHandler($custom, [Delegate]::CreateDelegate($evento.EventHandlerType, $ascolto, [FiloAbbina.Ascolto].GetMethod('Su')))
  $tipi = [Windows.Devices.Enumeration.DevicePairingKinds]'ConfirmOnly, ConfirmPinMatch, DisplayPin, ProvidePin'
  $compito = $asTask.MakeGenericMethod([Windows.Devices.Enumeration.DevicePairingResult]).Invoke($null, @($custom.PairAsync($tipi)))
  $fine = (Get-Date).AddSeconds(100)
  while (-not $compito.Wait(200)) {
    if ($ascolto.Chiesto.WaitOne(0)) {
      $null = $ascolto.Chiesto.Reset()
      Dice 'chiede' $ascolto.Tipo
      Dice 'pin' $ascolto.Pin
      if ($ascolto.Aspetta) { $ascolto.Rispondi([string][Console]::In.ReadLine()) }
    }
    if ((Get-Date) -gt $fine) { Dice 'errore' 'tempo-comando'; exit 0 }
  }
  Dice 'stato' ([string]$compito.Result.Status)
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
    },
    linux: {
      // Il nome che il dispositivo annuncia («Name:»): l'Alias senza Name è solo l'indirizzo che BlueZ ci mette.
      'bt-cerca': SH_INIZIO + String.raw`command -v bluetoothctl >/dev/null 2>&1 || { dice errore manca-bluetoothctl; exit 0; }
if timeout 5 bluetoothctl show 2>/dev/null | grep -q '^[[:space:]]*Powered: yes'; then dice acceso 1
elif timeout 5 bluetoothctl show 2>/dev/null | grep -q '^[[:space:]]*Powered:'; then dice acceso 0; exit 0
else dice errore nessuna-radio; exit 0; fi
timeout 16 bluetoothctl --timeout 12 scan on >/dev/null 2>&1 || timeout 12 bluetoothctl scan on >/dev/null 2>&1
timeout 8 bluetoothctl devices 2>/dev/null | while read -r tipo ind resto; do
  [ "$tipo" = Device ] || continue
  case "$ind" in ` + MAC_LINUX + String.raw`) ;; *) continue ;; esac
  INFO=$(timeout 5 bluetoothctl info "$ind" 2>/dev/null </dev/null)
  printf '%s\n' "$INFO" | grep -q '^[[:space:]]*Paired: yes$' && continue
  dice trovato "$ind"
  printf '%s\n' "$INFO" | grep -E '^[[:space:]]*(Name|Class|Icon|RSSI|AddressType):' | grezzo
done
`,
      // bluetoothctl parla su stderr (le sue righe portano nomi scelti da altri: su stdout scrive solo Filo); i comandi
      // dopo «pair» li scrive il main su stdin: yes, no o il codice. Chiuso stdin, si fida il dispositivo e si rilegge.
      'bt-abbina': SH_INIZIO + String.raw`I="$FILO_SIS_INDIRIZZO"
case "$I" in ` + MAC_LINUX + String.raw`) ;; *) dice errore indirizzo; exit 0 ;; esac
command -v bluetoothctl >/dev/null 2>&1 || { dice errore manca-bluetoothctl; exit 0; }
dice pronto 1
if command -v stdbuf >/dev/null 2>&1; then
  { printf 'agent KeyboardDisplay\ndefault-agent\npair %s\n' "$I"; cat; } | stdbuf -o0 bluetoothctl >&2 2>/dev/null
else
  { printf 'agent KeyboardDisplay\ndefault-agent\npair %s\n' "$I"; cat; } | bluetoothctl >&2 2>/dev/null
fi
if timeout 5 bluetoothctl info "$I" 2>/dev/null | grep -q '^[[:space:]]*Paired: yes$'; then
  timeout 5 bluetoothctl trust "$I" >/dev/null 2>&1
  dice abbinato 1
else dice abbinato 0; fi
`,
    },
    darwin: {
      'bt-cerca': SH_INIZIO + BLUEUTIL + String.raw`OUT=$("$B" --power 2>&1); RC=$?
dice uscita "$RC"
dice acceso "$OUT"
[ "$OUT" = 1 ] || exit 0
dice blocco trovati
"$B" --inquiry 10 --format json 2>/dev/null | grezzo
dice blocco abbinati
"$B" --paired --format json 2>/dev/null | grezzo
`,
      // Su Mac la conferma del codice la chiede macOS nella sua finestra: blueutil abbina e collega.
      'bt-abbina': SH_INIZIO + String.raw`I="$FILO_SIS_INDIRIZZO"
case "$I" in ` + MAC_DARWIN + String.raw`) ;; *) dice errore indirizzo; exit 0 ;; esac
` + BLUEUTIL + String.raw`OUT=$("$B" --pair "$I" 2>&1); RC=$?
printf '%s\n' "$OUT" | grezzo
dice uscita "$RC"
if "$B" --paired --format json 2>/dev/null | grep -qiF "\"address\":\"$I\""; then dice abbinato 1; else dice abbinato 0; fi
`,
    },
  };
}

// ── Uscita → dati ──

const intero = (v) => (v != null && /^-?\d+$/.test(String(v).trim()) ? Number(String(v).trim()) : null);

// «RSSI: -60» o «RSSI: 0xffffffc4 (-60)»: il numero col segno.
function rssi(testo) {
  const m = /\((-?\d{1,3})\)\s*$/.exec(testo) || /^\s*(-?\d{1,3})\s*$/.exec(testo);
  return m ? Number(m[1]) : null;
}

function trovatiLinux(u) {
  const out = [];
  for (const { k, v, righe } of u.voci) {
    if (k !== 'trovato') continue;
    const campo = (nome) => { const r = righe.find((x) => new RegExp(`^\\s*${nome}:`).test(x)); return r ? r.replace(/^\s*\w+:\s?/, '') : ''; };
    const d = { indirizzo: v, nome: campo('Name').trim(), le: /random|le/i.test(campo('AddressType')) && !campo('Class') };
    const s = rssi(campo('RSSI'));
    if (s != null) d.segnale = s;
    const classe = /^0x([0-9a-f]{1,6})$/i.exec(campo('Class').trim());
    if (classe) d.classe = parseInt(classe[1], 16);
    if (/^[a-z-]{2,40}$/.test(campo('Icon').trim())) d.iconaSistema = campo('Icon').trim();
    out.push(d);
  }
  return out;
}

function trovatiWindows(u) {
  const out = [];
  for (const { k, v } of u.voci) {
    if (k !== 'trovato') continue;
    let j = null;
    try { j = JSON.parse(v); } catch (_) { continue; }
    if (!j || typeof j !== 'object') continue;
    const d = { indirizzo: String(j.indirizzo || ''), nome: typeof j.nome === 'string' ? j.nome : '', le: j.le === true };
    if (Number.isInteger(j.segnale)) d.segnale = j.segnale;
    if (Number.isInteger(j.classe) && j.classe > 0 && j.classe < 0x1000000) d.classe = j.classe;
    if (typeof j.collegabile === 'boolean') d.collegabile = j.collegabile;
    out.push(d);
  }
  return out;
}

// La ricerca come { ok, acceso, dispositivi } con gli indirizzi nella forma del sistema; `parziale` se fermata a metà.
function interpretaCerca(u, piattaforma) {
  const C = require('./comandiSistema');
  const errore = u.primo('errore');
  if (errore) return { ok: false, errore };
  const bit = (x) => (x == null ? null : String(x).trim() === '1' ? true : String(x).trim() === '0' ? false : null);
  const acceso = bit(u.primo('acceso'));
  if (piattaforma === 'darwin' && intero(u.primo('uscita')) > 0) return { ok: false, errore: 'permesso-bluetooth' };
  if (acceso === false) return { ok: true, acceso: false, dispositivi: [] };
  let dispositivi;
  if (piattaforma === 'win32') dispositivi = trovatiWindows(u);
  else if (piattaforma === 'darwin') {
    const visti = C.dispositiviMac(u.blocco('trovati')) || [];
    const abbinati = new Set((C.dispositiviMac(u.blocco('abbinati')) || []).map((d) => d.indirizzo));
    dispositivi = visti.filter((d) => !abbinati.has(d.indirizzo)).map((d) => ({ indirizzo: d.indirizzo, nome: d.nome === d.indirizzo ? '' : d.nome, le: false }));
  } else dispositivi = trovatiLinux(u);
  const valide = dispositivi.filter((d) => C.normalizzaIndirizzo(d.indirizzo, piattaforma))
    .map((d) => ({ ...d, indirizzo: C.normalizzaIndirizzo(d.indirizzo, piattaforma) }));
  return { ok: true, acceso: acceso === true ? true : null, dispositivi: valide, ...(u.tempoScaduto ? { parziale: true } : {}) };
}

// Una richiesta di bluetoothctl (dopo «[agent]», a inizio riga): cosa chiede e il codice, o null.
function richiestaAgente(riga) {
  const t = String(riga || '').replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/[\u0001\u0002\r]/g, '');
  const m = /(?:^|#\s)\[agent\]\s+(.*)$/.exec(t);
  if (!m) return null;
  const s = m[1];
  let x;
  if ((x = /Confirm passkey\s+(\d{1,6})/i.exec(s))) return { tipo: CODICE_BT.CONFERMA, pin: x[1].padStart(6, '0') };
  if (/Enter (PIN code|passkey)/i.test(s)) return { tipo: CODICE_BT.SCRIVI, pin: '' };
  if ((x = /(?:Passkey|PIN code):\s*(\S{1,16})/i.exec(s))) return { tipo: CODICE_BT.MOSTRA, pin: x[1] };
  if (/Authorize service|Accept pairing/i.test(s)) return { tipo: 'ConfirmOnly', pin: '' };
  return null;
}
const FINE_LINUX = /Pairing successful|Failed to pair|Device [0-9A-F:]{17} not available/i;
// Una riga a metà vale solo se la domanda è finita: «Confirm passkey 12» spezzato in due non è il codice 12.
const DOMANDA_FINITA = /(\(yes\/no\)|\(number in 0-999999\)|PIN code):\s*$/i;

// L'esito dell'abbinamento. `annullato`: l'utente ha detto no; `scaduto`: non ha risposto in tempo.
function interpretaAbbina(u, piattaforma, { annullato = false, scaduto = false } = {}) {
  const dalloScript = u.primo('errore');
  if (dalloScript) return { ok: false, errore: dalloScript };
  let errore = null;
  if (scaduto) errore = 'abbina-senza-risposta';
  else if (annullato) errore = 'abbina-annullato';
  const negato = errore;
  if (piattaforma === 'win32') {
    const stato = String(u.primo('stato') || '');
    if (stato === 'Paired' || stato === 'AlreadyPaired') return { ok: true };
    if (negato) return { ok: false, errore: negato };
    if (stato === 'AccessDenied' || stato === 'RejectedByHandler' || stato === 'PairingCanceled') return { ok: false, errore: 'abbina-negato' };
    return { ok: false, errore: 'bt-non-abbinato' };
  }
  if (piattaforma === 'darwin' && intero(u.primo('uscita')) > 128) return { ok: false, errore: 'permesso-bluetooth' };
  if (String(u.primo('abbinato') || '').trim() === '1') return { ok: true };
  return { ok: false, errore: negato || 'bt-non-abbinato' };
}

// ── Eseguire ──

// Uno script che parla mentre gira: righe «FILO:» su stdout (decodificate come quelle di eseguiScript), il testo del
// programma su stderr. `scrivi` gli risponde su stdin; `chiudi` gli dice che non arriva altro.
function eseguiInterattivo(comando, p, { suVoce, suTesto, scadenzaMs }) {
  const C = require('./comandiSistema');
  const terminale = require('./terminal');
  const piattaforma = process.platform;
  const { shell, script: testo, env } = C.costruisci(comando, p, piattaforma);
  const { file, args } = terminale.shellInvocation(terminale.resolveShell(shell), testo);
  const lingua = piattaforma === 'linux' ? { LC_ALL: 'C.UTF-8' } : {};
  return new Promise((resolve) => {
    let figlio;
    try {
      const programma = require('./programmaIntero').programmaIntero(file);
      if (!programma) throw new Error(`${file} non è nel PATH`);
      figlio = spawn(programma, args, { env: terminale.ambienteDelModello({ ...process.env, ...lingua, ...env }), windowsHide: true, shell: false });
    } catch (e) {
      console.warn('[Filo] abbinamento Bluetooth non partito:', e && e.message ? e.message : e);
      resolve(C.leggiUscita('FILO:errore=sconosciuto'));
      return;
    }
    let uscita = '';
    let resto = '';
    let tempoScaduto = false;
    const ingresso = {
      scrivi: (s) => { try { if (figlio.stdin.writable) figlio.stdin.write(`${s}\n`); } catch (_) {} },
      chiudi: () => { try { figlio.stdin.end(); } catch (_) {} },
    };
    figlio.stdin.on('error', () => {});
    figlio.stdout.setEncoding('utf8');
    figlio.stderr.setEncoding('utf8');
    figlio.stdout.on('data', (pezzo) => {
      uscita += pezzo;
      resto += pezzo;
      const righe = resto.split(/\r?\n/);
      resto = righe.pop();
      for (const r of righe) {
        const m = /^FILO:([a-z][a-z0-9-]*)=(.*)$/.exec(r);
        if (m && suVoce) suVoce(m[1], C.decodifica(m[2]), ingresso);
      }
    });
    let testoErr = '';
    figlio.stderr.on('data', (pezzo) => {
      testoErr = (testoErr + pezzo).slice(-8192);
      if (suTesto) suTesto(pezzo, ingresso);
    });
    // L'albero intero: bluetoothctl e il cat che gli passa le risposte non restano vivi dopo la shell.
    const timer = setTimeout(() => { tempoScaduto = true; require('./alberoProcessi').fermaAlbero(figlio, { segnale: 'SIGKILL' }); }, scadenzaMs);
    figlio.on('close', () => {
      clearTimeout(timer);
      const u = C.leggiUscita(uscita);
      if (tempoScaduto && !u.primo('errore')) u.voci.unshift({ k: 'errore', v: 'tempo-comando', righe: [] });
      if (u.primo('errore')) console.warn('[Filo] abbinamento Bluetooth:', u.primo('errore'), u.primo('dettaglio') || testoErr.slice(-300));
      resolve(u);
    });
  });
}

// La conversazione col sistema durante l'abbinamento: le sue domande vanno a `chiedi`, le risposte su `ingresso`. La
// piattaforma è un argomento perché le prove girano su un sistema solo.
function dialogo(piattaforma, chiedi) {
  const stato = { annullato: false, scaduto: false };
  const rispondi = async (c, ingresso, risposta) => {
    const r = await chiedi(c);
    if (r && r.scaduto) stato.scaduto = true;
    if (!r || !r.si) stato.annullato = true;
    risposta(r, ingresso);
  };
  let tipo = '';
  let testo = '';
  let finito = false;
  return {
    stato,
    suVoce: (k, v, ingresso) => {
      if (k === 'chiede') tipo = v;
      if (k !== 'pin' || piattaforma !== 'win32' || !codiceDaMostrare(tipo)) return;
      const c = { tipo, pin: v };
      if (c.tipo === CODICE_BT.MOSTRA) { chiedi(c); return; }
      rispondi(c, ingresso, (r, i) => i.scrivi(r && r.si ? (c.tipo === CODICE_BT.SCRIVI ? `pin:${r.pin}` : 'si') : 'no'));
    },
    suTesto: (pezzo, ingresso) => {
      if (piattaforma !== 'linux' || finito) return;
      testo += pezzo;
      const righe = testo.split(/\r?\n/);
      // Una domanda di bluetoothctl non va a capo: resta in fondo, e si legge anche lei.
      testo = righe.pop();
      const aMeta = testo;
      for (const r of [...righe, aMeta]) {
        const c = r === aMeta && !DOMANDA_FINITA.test(r) ? null : richiestaAgente(r);
        if (c && r === aMeta) testo = '';
        if (c && c.tipo === 'ConfirmOnly') ingresso.scrivi('yes');
        else if (c && c.tipo === CODICE_BT.MOSTRA) chiedi(c);
        else if (c) rispondi(c, ingresso, (x, i) => i.scrivi(x && x.si ? (c.tipo === CODICE_BT.SCRIVI ? x.pin : 'yes') : 'no'));
        if (FINE_LINUX.test(r)) { finito = true; ingresso.chiudi(); break; }
      }
    },
  };
}

// Il computer vero. `chiedi({ tipo, pin })` → Promise<{ si, pin? }>: lo passa chi abbina (la domanda va alla home).
async function abbinaSulComputer(p, { chiedi }) {
  const C = require('./comandiSistema');
  const piattaforma = process.platform;
  if (piattaforma === 'darwin') return interpretaAbbina(await C.eseguiScript('bt-abbina', { indirizzo: p.indirizzo }), piattaforma);
  const { stato, suVoce, suTesto } = dialogo(piattaforma, chiedi);
  const u = await eseguiInterattivo('bt-abbina', { indirizzo: p.indirizzo, ...(piattaforma === 'win32' ? { le: p.le === true } : {}) }, { scadenzaMs: 120 * 1000, suVoce, suTesto });
  return interpretaAbbina(u, piattaforma, stato);
}

async function cercaSulComputer() {
  const C = require('./comandiSistema');
  return interpretaCerca(await C.eseguiScript('bt-cerca', {}), process.platform);
}

// ── La domanda del codice: alla home, e la risposta da lì ──

const inAttesa = new Map();
let giri = 0;
let annuncioFinto = null;
function annuncia(dati) {
  if (annuncioFinto) { annuncioFinto(dati); return; }
  try {
    const { MSG } = globalThis.SN_MSG;
    require('./handlers').broadcastToFiloPages({ type: MSG.SISTEMA_ABBINA, ...dati });
  } catch (_) {}
}

// Il codice da confermare o da scrivere: la home lo mostra nell'app Bluetooth (anche se la chiesta arriva dalla chat).
function chiediCodice(giro, d, c) {
  const nome = d.mostrato || d.nome;
  annuncia({ giro, fase: 'chiede', tipo: c.tipo, pin: String(c.pin || ''), nome, indirizzo: d.indirizzo });
  if (c.tipo === CODICE_BT.MOSTRA) return Promise.resolve({ si: true });
  return new Promise((resolve) => {
    const timer = setTimeout(() => { inAttesa.delete(giro); resolve({ si: false, scaduto: true }); }, RISPOSTA_MS);
    if (timer.unref) timer.unref();
    inAttesa.set(giro, { tipo: c.tipo, fatto: (r) => { clearTimeout(timer); inAttesa.delete(giro); resolve(r); } });
  });
}

// Da MSG.SISTEMA_ABBINA_RISPOSTA: vale solo per la domanda aperta con quel giro, e un codice scritto solo se ha la forma.
function risposta(msg) {
  const giro = String((msg && msg.giro) || '');
  const a = inAttesa.get(giro);
  if (!a) return { ok: false };
  if (msg.si !== true) { a.fatto({ si: false }); return { ok: true }; }
  if (a.tipo === CODICE_BT.SCRIVI) {
    const pin = codiceScritto(msg.pin);
    if (!pin) return { ok: false, motivo: 'codice' };
    a.fatto({ si: true, pin });
    return { ok: true };
  }
  a.fatto({ si: true });
  return { ok: true };
}

// ── Cercare e abbinare, dalla porta di comandiSistema.js ──

let ultimaRicerca = { quando: 0, nuovi: [] };

// `aiuti`: il computer (vero o delle prove) e le regole di comandiSistema.js, passati da lui per non legarsi in cerchio.
async function cerca(q, aiuti) {
  const { computer, fallito, rifinisci } = aiuti;
  const V = require('./dispositiviVicini');
  const letto = await computer.btCerca();
  if (!letto.ok) return { ...fallito(letto.errore, { ...q, cerca: true }), cerca: true };
  // `spento`, non `acceso`: chi legge un esito con `acceso` lo prende per un cambio della radio.
  if (letto.acceso === false) return { ok: true, cosa: 'bluetooth', nuovi: [], spento: true };
  // Gli abbinati restano fuori anche se il sistema li rivede (l'altra metà LE delle stesse cuffie).
  let conosciuti = [];
  try { const k = await computer.btElenco(); if (k && k.ok) conosciuti = k.dispositivi || []; } catch (_) {}
  const nuovi = rifinisci(V.separaNuovi(letto.dispositivi, conosciuti));
  let decorati = nuovi;
  try {
    await V.nuoviLetti(nuovi);
    decorati = await V.decoraNuovi(nuovi);
  } catch (e) { console.warn('[Filo] dispositivi nuovi senza ordine:', e && e.message ? e.message : e); }
  ultimaRicerca = { quando: Date.now(), nuovi: decorati };
  return { ok: true, cosa: 'bluetooth', nuovi: decorati, ...(letto.parziale ? { parziale: true } : {}) };
}

// Il dispositivo nuovo chiesto: per indirizzo (la riga dell'app) o per nome (la chat), fra quelli dell'ultima ricerca.
async function trovaNuovo(q, aiuti) {
  const { normalizzaIndirizzo, scegliDispositivo } = aiuti;
  if (!ultimaRicerca.nuovi.length || Date.now() - ultimaRicerca.quando > RICERCA_VALE_MS) {
    const r = await cerca(q, aiuti);
    if (!r.ok) return { esito: r };
  }
  const lista = ultimaRicerca.nuovi;
  const stesso = (a, b) => !!normalizzaIndirizzo(a) && normalizzaIndirizzo(a) === normalizzaIndirizzo(b);
  if (q.indirizzo) {
    const d = lista.find((x) => stesso(x.indirizzo, q.indirizzo));
    if (d) return { d };
  }
  const s = q.nome ? scegliDispositivo(q.nome, lista) : {};
  return s.d ? { d: s.d } : { candidati: s.candidati || null, nomi: lista.map((x) => x.mostrato || x.nome) };
}

async function abbina(q, aiuti) {
  const { computer, fallito, annunciaCambio } = aiuti;
  const t = await trovaNuovo(q, aiuti);
  if (t.esito) return t.esito;
  if (!t.d) {
    const errore = t.candidati ? 'ambiguo' : 'nessun-nuovo';
    return { ...fallito(errore, { ...q, nomi: t.nomi }), candidati: t.candidati || t.nomi, candidatiNuovi: true, chiesto: q.nome || '' };
  }
  const d = t.d;
  const nome = d.mostrato || d.nome;
  const giro = `${Date.now().toString(36)}-${(giri += 1)}`;
  annuncia({ giro, fase: 'inizio', nome, indirizzo: d.indirizzo });
  let r;
  try {
    r = await computer.btAbbina({ indirizzo: d.indirizzo, le: d.le === true }, { chiedi: (c) => chiediCodice(giro, d, c) });
  } catch (e) {
    console.warn('[Filo] abbinamento Bluetooth non riuscito:', e && e.message ? e.message : e);
    r = { ok: false, errore: 'sconosciuto' };
  } finally {
    const a = inAttesa.get(giro);
    if (a) a.fatto({ si: false });
  }
  annuncia({ giro, fase: 'fine', ok: !!(r && r.ok), nome, indirizzo: d.indirizzo });
  if (!r || !r.ok) return { ...fallito((r && r.errore) || 'sconosciuto', { ...q, nome }), dispositivo: d.nome, nuovo: true };
  ultimaRicerca = { ...ultimaRicerca, nuovi: ultimaRicerca.nuovi.filter((x) => x.indirizzo !== d.indirizzo) };
  // Abbinato, si collega: cuffie e casse lo vogliono subito. Il resto Windows lo collega da sé (non-audio non è un guasto).
  let collegato = null;
  try {
    const c = await computer.btCollega({ indirizzo: d.indirizzo, collega: true });
    collegato = c && c.ok ? (typeof c.collegato === 'boolean' ? c.collegato : null) : false;
    if (c && !c.ok && c.errore === 'non-audio') collegato = null;
  } catch (_) { collegato = false; }
  annunciaCambio({ bluetooth: {} });
  return { ok: true, cosa: 'bluetooth', dispositivo: d.nome, indirizzo: d.indirizzo, abbinato: true, nuovo: true, collegato, ...(nome !== d.nome ? { mostrato: nome } : {}) };
}

const _perProve = {
  azzera() { ultimaRicerca = { quando: 0, nuovi: [] }; for (const a of [...inAttesa.values()]) a.fatto({ si: false }); },
  inAttesa: () => [...inAttesa.keys()],
  // Le prove senza Electron sentono gli annunci alle pagine qui.
  usaAnnuncio(fn) { annuncioFinto = typeof fn === 'function' ? fn : null; },
};

module.exports = {
  CS_ASCOLTO, RISPOSTA_MS, script, interpretaCerca, interpretaAbbina, richiestaAgente, rssi,
  cerca, abbina, risposta, trovaNuovo, cercaSulComputer, abbinaSulComputer, eseguiInterattivo, dialogo, _perProve,
};
