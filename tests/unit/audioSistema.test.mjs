// #2406 — uscite, microfoni e programmi che suonano (src/main/services/audioSistema.js). Gli script di Linux e Mac girano
// su una shell vera con programmi finti; quelli di Windows li legge e compila PowerShell (scriptPowerShell.test.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const C = require(join(ROOT, 'src', 'main', 'services', 'comandiSistema.js'));
const A = require(join(ROOT, 'src', 'main', 'services', 'audioSistema.js'));

const SENZA_SH = process.platform === 'win32' && 'gli script di Linux e Mac vogliono una shell POSIX';
const CASSE_WIN = '{0.0.0.00000000}.{11111111-2222-3333-4444-555555555555}';

function computerFinto(programmi) {
  const dove = cartellaTemporanea('filo-audio-');
  const bin = join(dove, 'bin');
  mkdirSync(bin, { recursive: true });
  for (const [nome, corpo] of Object.entries(programmi)) {
    const f = join(bin, nome);
    writeFileSync(f, `#!/bin/sh\nD="${dove}"\necho "$*" >> "$D/${nome}.log"\n${corpo}\n`);
    chmodSync(f, 0o755);
  }
  return {
    esegui(comando, p, piattaforma) {
      const b = C.costruisci(comando, p, piattaforma);
      return C.leggiUscita(execFileSync('/bin/sh', ['-c', b.script], { env: { PATH: `${bin}:/usr/bin:/bin`, ...b.env }, encoding: 'utf8' }));
    },
    chiamate: (nome) => (existsSync(join(dove, `${nome}.log`)) ? readFileSync(join(dove, `${nome}.log`), 'utf8').trim().split('\n') : []),
  };
}

const PACTL = String.raw`[ -f "$D/pred" ] || echo alsa_output.pci.analog-stereo > "$D/pred"
[ -f "$D/mic" ] || echo alsa_input.pci.analog-stereo > "$D/mic"
case "$*" in
  info) printf 'Server Name: PulseAudio (on PipeWire 1.0.5)\nDefault Sink: %s\nDefault Source: %s\n' "$(cat "$D/pred")" "$(cat "$D/mic")" ;;
  "list sinks") cat <<'FINE'
Sink #51
	State: RUNNING
	Name: alsa_output.pci.analog-stereo
	Description: Built-in Audio Analog Stereo
	Mute: no
	Volume: front-left: 26214 /  40% / -23.88 dB,   front-right: 26214 /  40% / -23.88 dB
	Properties:
		device.description = "Built-in Audio Analog Stereo"
	Ports:
		analog-output-speaker: Speakers (type: Speaker, priority: 100)
	Active Port: analog-output-speaker

Sink #60
	State: SUSPENDED
	Name: bluez_output.AC_BF_71_00_11_22.1
	Description: WH-1000XM4
	Mute: no
	Properties:
		device.bus = "bluetooth"
		api.bluez5.address = "AC:BF:71:00:11:22"
		device.form_factor = "headset"

Sink #61
	Name: alsa_output.pci.hdmi-stereo
	Description: LG HDR 4K
	Active Port: hdmi-output-0
FINE
  ;;
  "list sources") cat <<'FINE'
Source #51
	Name: alsa_output.pci.analog-stereo.monitor
	Description: Monitor of Built-in Audio
	Monitor of Sink: alsa_output.pci.analog-stereo
Source #52
	Name: alsa_input.pci.analog-stereo
	Description: Microfono interno
	Monitor of Sink: n/a
FINE
  ;;
  "list sink-inputs") V=70; M=no; [ -f "$D/v" ] && V=$(cat "$D/v"); [ -f "$D/m" ] && M=yes; cat <<FINE
Sink Input #812
	Driver: PipeWire
	Sink: 51
	Corked: no
	Mute: $M
	Volume: front-left: 45875 /  $V% / -9.29 dB,   front-right: 45875 /  $V% / -9.29 dB
	Properties:
		application.name = "Spotify"
		application.process.id = "4242"
		application.process.binary = "spotify"
Sink Input #900
	Sink: 60
	Corked: yes
	Mute: no
	Volume: mono: 65536 / 100% / 0.00 dB
	Properties:
		application.name = "Firefox"
		application.process.binary = "firefox"
FINE
  ;;
  "list short sinks") printf '51\talsa_output.pci.analog-stereo\tx\n60\tbluez_output.AC_BF_71_00_11_22.1\tx\n' ;;
  "list short sink-inputs") printf '812\t51\t9\n900\t60\t9\n' ;;
  "list short sources") printf '51\talsa_output.pci.analog-stereo.monitor\tx\n52\talsa_input.pci.analog-stereo\tx\n53\talsa_input.usb-Blue_Yeti.analog-stereo\tx\n' ;;
  "list short source-outputs") printf '77\t52\t9\n78\t51\t9\n' ;;
  "set-default-source "*) echo "$2" > "$D/mic" ;;
  "move-source-output "*) ;;
  "set-sink-input-volume 812 "*) echo "$3" | tr -d % > "$D/v" ;;
  "set-sink-input-mute 812 1") touch "$D/m" ;;
  "set-sink-input-mute 812 0") rm -f "$D/m" ;;
  "set-default-sink "*) echo "$2" > "$D/pred" ;;
  "move-sink-input "*) ;;
  *) exit 1 ;;
esac`;

test('Linux: pactl dà uscite, microfoni veri e programmi, col volume, la pausa e dove suonano', { skip: SENZA_SH }, () => {
  const r = A.interpretaElenco(computerFinto({ pactl: PACTL }).esegui('audio-elenco', {}, 'linux'), 'linux');
  assert.equal(r.ok, true);
  assert.deepEqual(r.uscite.map((u) => [u.nome, u.icona, u.attuale]), [
    ['Built-in Audio Analog Stereo', 'casse', true], ['WH-1000XM4', 'cuffie', false], ['LG HDR 4K', 'schermo', false]]);
  assert.equal(r.uscite[1].indirizzo, 'acbf71001122', 'l\'indirizzo che lega l\'uscita al dispositivo Bluetooth');
  assert.deepEqual(r.ingressi.map((u) => [u.nome, u.attuale]), [['Microfono interno', true]], 'le copie delle uscite non sono microfoni');
  assert.deepEqual(r.sessioni.map((s) => [s.id, s.nome, s.volume, s.muto, s.attivo, s.uscita, s.flussi]), [
    ['spotify', 'Spotify', 70, false, true, 'alsa_output.pci.analog-stereo', [812]],
    ['firefox', 'Firefox', 100, false, false, 'bluez_output.AC_BF_71_00_11_22.1', [900]]]);
});

test('Linux: il volume e il muto di un programma cambiano solo i suoi flussi, e l\'esito è riletto', { skip: SENZA_SH }, () => {
  const pc = computerFinto({ pactl: PACTL });
  const r = A.interpretaProgramma(pc.esegui('audio-programma', { programma: 'spotify', flussi: [812], livello: 25 }, 'linux'), 'linux', [812]);
  assert.deepEqual(r, { ok: true, volume: 25, muto: false, prima: null });
  const m = A.interpretaProgramma(pc.esegui('audio-programma', { programma: 'spotify', flussi: [812], muto: true }, 'linux'), 'linux', [812]);
  assert.equal(m.muto, true);
  assert.deepEqual(pc.chiamate('pactl').filter((c) => c.startsWith('set-')), ['set-sink-input-volume 812 25%', 'set-sink-input-mute 812 1']);
  const finito = A.interpretaProgramma(pc.esegui('audio-programma', { programma: 'spotify', flussi: [5], livello: 25 }, 'linux'), 'linux', [5]);
  assert.equal(finito.errore, 'programma-muto');
});

test('Linux: cambiare uscita porta con sé solo i suoni che stavano su quella di prima', { skip: SENZA_SH }, () => {
  const pc = computerFinto({ pactl: PACTL });
  const u = pc.esegui('audio-uscita', { uscita: 'alsa_output.pci.hdmi-stereo', flusso: 'uscita' }, 'linux');
  assert.deepEqual(A.interpretaSpostamento(u), { ok: true });
  assert.deepEqual(pc.chiamate('pactl').filter((c) => c.startsWith('move')), ['move-sink-input 812 alsa_output.pci.hdmi-stereo']);
  const uno = computerFinto({ pactl: PACTL });
  assert.deepEqual(A.interpretaSpostamento(uno.esegui('audio-uscita', { programma: 'spotify', flussi: [812], uscita: 'bluez_output.AC_BF_71_00_11_22.1', flusso: 'uscita' }, 'linux')), { ok: true });
  assert.deepEqual(uno.chiamate('pactl'), ['move-sink-input 812 bluez_output.AC_BF_71_00_11_22.1'], 'l\'uscita del computer resta la sua');
});

test('Linux: l\'uscita sulle cuffie appena collegate sposta gli stessi suoni di un clic nell\'app Volume', { skip: SENZA_SH }, () => {
  const pc = computerFinto({ pactl: PACTL });
  const u = pc.esegui('bt-uscita', { indirizzo: 'AC:BF:71:00:11:22', nome: 'WH-1000XM4' }, 'linux');
  assert.equal(u.primo('uscita'), 'spostata');
  assert.deepEqual(pc.chiamate('pactl').filter((c) => /^(set|move)/.test(c)),
    ['set-default-sink bluez_output.AC_BF_71_00_11_22.1', 'move-sink-input 812 bluez_output.AC_BF_71_00_11_22.1'], 'chi stava altrove resta lì');
  assert.equal(pc.esegui('bt-uscita', { indirizzo: 'AC:BF:71:00:11:22', nome: 'WH-1000XM4' }, 'linux').primo('uscita'), 'gia');
});

test('Linux: cambiare microfono cambia quello del computer, porta con sé chi stava su quello di prima e non tocca l\'uscita', { skip: SENZA_SH }, () => {
  const pc = computerFinto({ pactl: PACTL });
  const yeti = 'alsa_input.usb-Blue_Yeti.analog-stereo';
  assert.deepEqual(A.interpretaSpostamento(pc.esegui('audio-uscita', { uscita: yeti, flusso: 'ingresso' }, 'linux')), { ok: true });
  assert.deepEqual(pc.chiamate('pactl').filter((c) => /^(set|move)/.test(c)), [`set-default-source ${yeti}`, `move-source-output 77 ${yeti}`]);
  const sordo = computerFinto({ pactl: PACTL.replace('"set-default-source "*) echo "$2" > "$D/mic" ;;', '"set-default-source "*) ;;') });
  assert.equal(A.interpretaSpostamento(sordo.esegui('audio-uscita', { uscita: yeti, flusso: 'ingresso' }, 'linux')).errore, 'uscita-non-cambiata');
});

test('Linux senza pactl: si dice cosa manca', { skip: SENZA_SH }, () => {
  const dove = cartellaTemporanea('filo-audio-vuoto-');
  const b = C.costruisci('audio-elenco', {}, 'linux');
  const u = C.leggiUscita(execFileSync('/bin/sh', ['-c', b.script], { env: { PATH: dove }, encoding: 'utf8' }));
  assert.equal(A.interpretaElenco(u, 'linux').errore, 'manca-pactl');
  assert.match(C.spiega('manca-pactl', { cosa: 'volume', piattaforma: 'linux' }).dove, /pulseaudio-utils/);
});

const PROFILER = JSON.stringify({ SPAudioDataType: [{ _items: [
  { _name: 'MacBook Pro Speakers', coreaudio_device_output: 2, coreaudio_device_transport: 'coreaudio_device_type_builtin', coreaudio_default_audio_output_device: 'spaudio_yes' },
  { _name: 'WH-1000XM4', coreaudio_device_output: 2, coreaudio_device_input: 1, coreaudio_device_transport: 'coreaudio_device_type_bluetooth' },
  { _name: 'MacBook Pro Microphone', coreaudio_device_input: 1, coreaudio_device_transport: 'coreaudio_device_type_builtin', coreaudio_default_audio_input_device: 'spaudio_yes' },
] }] });

const SWITCH = `case "$*" in
  "-c -t "*) cat "$D/ora-$3" ;;
  "-a -t "*) printf 'MacBook Pro Speakers\\nWH-1000XM4\\n' ;;
  "-t "*" -s "*) echo "$4" > "$D/ora-$2" ;;
esac`;

test('Mac: il microfono si cambia come ingresso e l\'uscita resta la sua; le cuffie appena collegate passano dallo stesso programma', { skip: SENZA_SH }, () => {
  const pc = computerFinto({ SwitchAudioSource: SWITCH });
  assert.deepEqual(A.interpretaSpostamento(pc.esegui('audio-uscita', { uscita: 'WH-1000XM4', flusso: 'ingresso' }, 'darwin')), { ok: true });
  assert.deepEqual(pc.chiamate('SwitchAudioSource'), ['-t input -s WH-1000XM4', '-c -t input']);
  const sordo = computerFinto({ SwitchAudioSource: SWITCH.replace('echo "$4" > "$D/ora-$2"', ':') });
  assert.equal(A.interpretaSpostamento(sordo.esegui('audio-uscita', { uscita: 'WH-1000XM4', flusso: 'ingresso' }, 'darwin')).errore, 'uscita-non-cambiata');
  const cuffie = { indirizzo: 'ac-bf-71-00-11-22', nome: 'WH-1000XM4' };
  assert.equal(pc.esegui('bt-uscita', cuffie, 'darwin').primo('uscita'), 'spostata');
  assert.ok(pc.chiamate('SwitchAudioSource').includes('-t output -s WH-1000XM4'));
  assert.equal(pc.esegui('bt-uscita', cuffie, 'darwin').primo('uscita'), 'gia');
});

test('Mac: uscite e microfoni dal sistema, si cambiano per nome con SwitchAudioSource; nessun programma da regolare', { skip: SENZA_SH }, () => {
  const pc = computerFinto({
    system_profiler: `cat <<'FINE'\n${PROFILER}\nFINE`,
    SwitchAudioSource: 'case "$1" in -c) cat "$D/ora" ;; *) echo "$4" > "$D/ora" ;; esac',
  });
  const r = A.interpretaElenco(pc.esegui('audio-elenco', {}, 'darwin'), 'darwin');
  assert.deepEqual(r.uscite.map((u) => [u.nome, u.attuale, !!u.bluetooth]), [['MacBook Pro Speakers', true, false], ['WH-1000XM4', false, true]]);
  assert.deepEqual(r.ingressi.map((u) => [u.nome, u.attuale]), [['WH-1000XM4', false], ['MacBook Pro Microphone', true]]);
  assert.deepEqual([r.sessioni, r.porta], [[], false]);
  assert.deepEqual(A.interpretaSpostamento(pc.esegui('audio-uscita', { uscita: 'WH-1000XM4', flusso: 'uscita' }, 'darwin')), { ok: true });
  assert.ok(pc.chiamate('SwitchAudioSource').includes('-t output -s WH-1000XM4'));
  assert.throws(() => C.costruisci('audio-programma', { programma: 'x', livello: 3 }, 'darwin'), 'su Mac il comando non c\'è');
});

test('Windows: dispositivi e sessioni diventano dati, con l\'indirizzo del Bluetooth e non le cifre di un GUID', () => {
  const t = '\\u0009';
  const riga = (k, ...c) => `FILO:${k}=${c.join(t)}`;
  const u = C.leggiUscita([
    riga('uscita', CASSE_WIN, 'Altoparlanti (Realtek)', 'Altoparlanti', '1', '1', ''),
    riga('uscita', '{0.0.0.00000000}.{aaaaaaaa-2222-3333-4444-555555555555}', 'Cuffie (WH-1000XM4 Stereo)', 'Cuffie', '3', '0',
      '{2}.\\u005c\\u005c?\\u005cbthenum#{0000110b-0000-1000-8000-00805f9b34fb}_vid&0002054c#7&1&0&acbf71001122_c00000000'),
    riga('ingresso', '{0.0.1.00000000}.{bbbbbbbb-2222-3333-4444-555555555555}', 'Microfono (Realtek)', 'Microfono', '4', '1', ''),
    riga('sessione', '4242', 'spotify', 'Spotify', '70', '0', '1', CASSE_WIN, ''),
    riga('sessione', '0', '#sistema', '', '100', '0', '0', CASSE_WIN, ''),
    riga('porta', '1').replace(t, ''),
  ].join('\n'));
  const r = A.interpretaElenco(u, 'win32');
  assert.deepEqual(r.uscite.map((x) => [x.breve, x.icona, x.attuale, x.indirizzo]), [['Altoparlanti', 'casse', true, undefined], ['Cuffie', 'cuffie', false, 'acbf71001122']]);
  assert.deepEqual(r.sessioni.map((s) => [s.pid, s.id, s.volume, s.attivo, s.uscita]), [[4242, 'spotify', 70, true, CASSE_WIN], [0, '#sistema', 100, false, CASSE_WIN]]);
  assert.equal(r.porta, true);
  assert.deepEqual(A.interpretaProgramma(C.leggiUscita(`FILO:regolato=30${t}0${t}70`), 'win32'), { ok: true, volume: 30, muto: false, prima: 70 });
  assert.equal(A.interpretaElenco(C.leggiUscita(''), 'win32').ok, false, 'nessuna risposta non è «non suona niente»');
});

test('Windows: il vivavoce delle cuffie si riconosce dal driver, senza che il nome lo dica', () => {
  const riga = (id, filtro) => `FILO:uscita=${[id, 'Cuffie (WH-1000XM4)', 'Cuffie', '5', '0', filtro].join('\\u0009')}`;
  const r = A.interpretaElenco(C.leggiUscita([
    riga('a', '{2}.\\u005c\\u005c?\\u005cbthhfenum#bthhfpaudio#8&1&0&acbf71001122'),
    riga('b', '{2}.\\u005c\\u005c?\\u005cbthenum#x#7&1&0&acbf71001122_c00000000'),
  ].join('\n')), 'win32');
  assert.deepEqual(r.uscite.map((u) => [u.vivavoce === true, u.indirizzo]), [[true, 'acbf71001122'], [false, 'acbf71001122']]);
});

test('un passo in su o in giù arriva a Windows com\'è; Linux vuole il livello già calcolato', { skip: SENZA_SH }, () => {
  const env = (p, piattaforma) => C.costruisci('audio-programma', p, piattaforma).env;
  assert.deepEqual(env({ programma: 'spotify', passo: -10 }, 'win32'), { FILO_SIS_PROGRAMMA: 'spotify', FILO_SIS_PASSO: '-10' });
  assert.throws(() => env({ programma: 'spotify', flussi: [812], passo: -10 }, 'linux'));
  const pc = computerFinto({ pactl: PACTL });
  pc.esegui('audio-programma', { programma: 'spotify', flussi: [812], muto: true }, 'linux');
  const alzato = A.interpretaProgramma(pc.esegui('audio-programma', { programma: 'spotify', flussi: [812], livello: 80, muto: false }, 'linux'), 'linux', [812]);
  assert.deepEqual([alzato.volume, alzato.muto], [80, false]);
});

test('i valori che non passano il controllo non arrivano al sistema', () => {
  const rifiuta = (comando, p, piattaforma) => assert.throws(() => C.costruisci(comando, p, piattaforma), `${comando} ${JSON.stringify(p)}`);
  for (const uscita of ['', '-f', 'x; touch PRESO', '$(touch x)', 'a b']) rifiuta('audio-uscita', { uscita, flusso: 'uscita' }, 'linux');
  for (const uscita of ['', 'Altoparlanti', `${CASSE_WIN}'; exit`]) rifiuta('audio-uscita', { uscita, flusso: 'uscita' }, 'win32');
  rifiuta('audio-uscita', { uscita: CASSE_WIN, flusso: 'altro' }, 'win32');
  rifiuta('audio-programma', { programma: 'x', livello: 101 }, 'win32');
  rifiuta('audio-programma', { programma: 'x' }, 'win32');
  rifiuta('audio-programma', { programma: 'x', livello: 10, flussi: ['1; rm'] }, 'linux');
  assert.deepEqual(C.costruisci('audio-uscita', { programma: 'spotify', uscita: '', flusso: 'uscita' }, 'win32').env, { FILO_SIS_PROGRAMMA: 'spotify', FILO_SIS_FLUSSO: 'uscita' });
  // Un comando nel lettore sempre acceso (#2394) viaggia in una riga: oltre, partirebbe un PowerShell nuovo a ogni lettura.
  for (const c of Object.keys(A.AMBIENTE)) assert.ok(C.SCRIPT.win32[c].length < 32000, `${c}: ${C.SCRIPT.win32[c].length} caratteri`);
});
