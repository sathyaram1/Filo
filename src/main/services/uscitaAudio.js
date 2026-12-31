// L'uscita audio del computer su un dispositivo Bluetooth appena collegato (#2398), quando il sistema non ce la porta da
// sé. Script fissi montati da comandiSistema.js (patterns/il-computer-si-comanda-con-script-fissi.md); su Windows bastano
// quelli di audioSistema.js. Prove: tests/unit/audioSistema.test.mjs, bluetoothAccesi.test.mjs.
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

// L'uscita compare qualche istante dopo il collegamento: si riprova per otto secondi.
const ASPETTA_USCITA_MS = 8000;
const RIPROVA_MS = 500;

// Windows: l'uscita con l'indirizzo del dispositivo, dall'elenco dell'app Volume. Fra stereo e vivavoce delle stesse
// cuffie vince lo stereo: il vivavoce suona male e serve alle chiamate.
async function spostaDallElenco({ indirizzo }, { audioElenco, audioUscita }, { aspetta = ASPETTA_USCITA_MS, riprova = RIPROVA_MS } = {}) {
  const fine = Date.now() + aspetta;
  for (;;) {
    const e = await audioElenco();
    if (!e.ok) return e;
    const sue = e.uscite.filter((x) => x.bluetooth && x.indirizzo === String(indirizzo).toLowerCase());
    const u = sue.find((x) => !x.vivavoce) || sue[0];
    if (u && u.attuale) return { ok: true, uscita: 'gia' };
    if (u) {
      const r = await audioUscita({ uscita: u.id, flusso: 'uscita' });
      return r.ok ? { ok: true, uscita: 'spostata' } : r;
    }
    if (Date.now() >= fine) return { ok: false, errore: 'nessuna-uscita' };
    await new Promise((ok) => { setTimeout(ok, riprova); });
  }
}

const MAC_LINUX = '[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]:[0-9A-F][0-9A-F]';
const MAC_DARWIN = '[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]-[0-9a-f][0-9a-f]';

function script({ SH_INIZIO }) {
  return {
    // PulseAudio e PipeWire chiamano l'uscita bluez_output.AA_BB_… (bluez_sink.… i vecchi).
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
` + LINUX_CAMBIA + String.raw`if [ "$(predefinito sink)" = "$S" ]; then dice uscita gia; exit 0; fi
cambia_predefinito sink "$S" || { dice errore rifiutata; exit 0; }
dice uscita spostata
`,
    },
    // macOS sposta l'audio da sé sulle cuffie appena collegate; se non lo fa, SwitchAudioSource (Homebrew) per nome.
    darwin: {
      'bt-uscita': SH_INIZIO + String.raw`I="$FILO_SIS_INDIRIZZO"
N="$FILO_SIS_NOME"
case "$I" in ` + MAC_DARWIN + String.raw`) ;; *) dice errore indirizzo; exit 0 ;; esac
` + MAC_TROVA + String.raw`[ -n "$A" ] || { dice errore manca-switchaudio; exit 0; }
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

module.exports = { MAC_TROVA, LINUX_CAMBIA, script, spostaDallElenco, interpretaUscita, audioSpostato };
