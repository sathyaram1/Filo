// #873 — i lettori di batteria, rete e Bluetooth per piattaforma (src/main/services/statoSistema.js).
// Linux su un sysfs finto, Mac e Windows sulle loro uscite: qui gira tutto ovunque, senza Electron.
// Che Filo legga davvero un Mac o un Windows non lo prova nessuna di queste righe: lo dice il report.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import fs, { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea, nomeSuDisco, nomiVeri, togliCartella } from '../helpers/percorsi.mjs';
import { TETTO_ATTESA_MS } from '../helpers/attese.mjs';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const L = require(join(ROOT, 'src', 'main', 'services', 'statoSistema.js'));
const SORGENTE = readFileSync(join(ROOT, 'src', 'main', 'services', 'statoSistema.js'), 'utf8');
require(join(ROOT, 'src', 'shared', 'sistema.js'));
const SIS = globalThis.SN_SISTEMA;

function albero(file, sistema) {
  const radice = cartellaTemporanea('filo-sysfs-');
  for (const [p, contenuto] of Object.entries(file)) {
    const pieno = join(radice, ...p.split('/').map((s) => nomeSuDisco(s, sistema)));
    mkdirSync(dirname(pieno), { recursive: true });
    if (contenuto === null) mkdirSync(pieno, { recursive: true });
    else writeFileSync(pieno, contenuto);
  }
  return radice;
}

const ROUTE = 'Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT\n';

test('Linux, portatile: due batterie pesate sulla capacità, il mouse non conta, il caricatore dice «collegata»', () => {
  const r = albero({
    'sys/class/power_supply/BAT0/type': 'Battery\n', 'sys/class/power_supply/BAT0/capacity': '80\n',
    'sys/class/power_supply/BAT0/status': 'Discharging\n', 'sys/class/power_supply/BAT0/energy_full': '60000000\n',
    'sys/class/power_supply/BAT1/type': 'Battery\n', 'sys/class/power_supply/BAT1/capacity': '20\n',
    'sys/class/power_supply/BAT1/status': 'Discharging\n', 'sys/class/power_supply/BAT1/energy_full': '20000000\n',
    'sys/class/power_supply/hidpp_battery_0/type': 'Battery\n', 'sys/class/power_supply/hidpp_battery_0/scope': 'Device\n',
    'sys/class/power_supply/hidpp_battery_0/capacity': '3\n',
    'sys/class/power_supply/AC/type': 'Mains\n', 'sys/class/power_supply/AC/online': '0\n',
  });
  try {
    assert.deepEqual(L.batteriaLinux(r), { livello: 65, inCarica: false, collegata: false });
    writeFileSync(join(r, 'sys/class/power_supply/AC/online'), '1\n');
    writeFileSync(join(r, 'sys/class/power_supply/BAT0/status'), 'Charging\n');
    assert.deepEqual(L.batteriaLinux(r), { livello: 65, inCarica: true, collegata: true });
    writeFileSync(join(r, 'sys/class/power_supply/BAT0/status'), 'Not charging\n');
    assert.deepEqual(L.batteriaLinux(r), { livello: 65, inCarica: false, collegata: true });
  } finally { togliCartella(r); }
});

test('Linux: senza «capacity» la carica si conta da energia o carica; un fisso non ha batteria', () => {
  const r = albero({
    'sys/class/power_supply/BAT0/type': 'Battery\n', 'sys/class/power_supply/BAT0/charge_now': '1500\n',
    'sys/class/power_supply/BAT0/charge_full': '3000\n', 'sys/class/power_supply/BAT0/status': 'Full\n',
  });
  try {
    assert.deepEqual(L.batteriaLinux(r), { livello: 50, inCarica: false, collegata: true });
  } finally { togliCartella(r); }
  // I «:» di un sysfs vero Windows non li scrive (#961): la strada codificata gira anche qui, o si rompe e lo vede solo il cancello di pubblicazione (#1000).
  const USBC = 'sys/class/power_supply/ucsi-source-psy-USBC000:001';
  for (const sistema of new Set([process.platform, 'win32'])) {
    const fisso = albero({ [`${USBC}/type`]: 'USB\n', [`${USBC}/online`]: '1\n' }, sistema);
    const portatile = albero({
      'sys/class/power_supply/BAT0/type': 'Battery\n', 'sys/class/power_supply/BAT0/capacity': '40\n',
      'sys/class/power_supply/BAT0/status': 'Unknown\n', [`${USBC}/type`]: 'USB\n', [`${USBC}/online`]: '1\n',
    }, sistema);
    const ripristina = [nomiVeri(fs, fisso, sistema), nomiVeri(fs, portatile, sistema)];
    try {
      assert.deepEqual(fs.readdirSync(join(fisso, 'sys', 'class', 'power_supply')), ['ucsi-source-psy-USBC000:001'], sistema);
      assert.equal(fs.readFileSync(join(fisso, ...USBC.split('/'), 'online'), 'utf8'), '1\n', sistema);
      assert.equal(L.batteriaLinux(fisso), null, sistema);
      assert.equal(L.batteriaLinux(join(fisso, 'non-esiste')), null, sistema);
      assert.deepEqual(L.batteriaLinux(portatile), { livello: 40, inCarica: false, collegata: true }, `${sistema}: «collegata» lo dice solo l'alimentatore coi «:»`);
    } finally {
      ripristina.reverse().forEach((f) => f());
      togliCartella(fisso);
      togliCartella(portatile);
    }
  }
});

test('Linux: la rotta predefinita dice da dove si esce, e la cartella dell\'interfaccia se è Wi-Fi o cavo', async () => {
  const r = albero({
    'proc/net/route': `${ROUTE}docker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0\n`
      + 'eth0\t00000000\t0101A8C0\t0003\t0\t0\t600\t00000000\t0\t0\t0\n'
      + 'wlp2s0\t00000000\t0101A8C0\t0003\t0\t0\t100\t00000000\t0\t0\t0\n',
    'sys/class/net/wlp2s0/type': '1\n', 'sys/class/net/wlp2s0/wireless': null,
    'sys/class/net/eth0/type': '1\n', 'sys/class/net/eth0/device': null,
    'sys/class/net/tun0/type': '65534\n',
  });
  try {
    assert.equal(L.interfacciaVersoFuori(r), 'wlp2s0', 'vince la metrica più bassa');
    assert.equal(L.tipoInterfacciaLinux(r, 'wlp2s0'), 'wifi');
    assert.equal(L.tipoInterfacciaLinux(r, 'eth0'), 'cavo');
    assert.equal(L.tipoInterfacciaLinux(r, 'tun0'), null);
    assert.equal(L.tipoInterfacciaLinux(r, '../../etc'), null);
    const chiesti = [];
    const esec = async (file, args) => {
      chiesti.push(file);
      if (file === 'iw') return 'Connected to 00:11:22:33:44:55 (on wlp2s0)\n\tSSID: Caff\\xc3\\xa8 \\x5cBar\\x20\n\tfreq: 2412\n';
      return null;
    };
    const letto = await L.leggiLinux(r, esec);
    assert.deepEqual(letto.rete, { tipo: 'wifi', nome: 'Caffè \\Bar ' });
    assert.equal(letto.batteria, null);
    assert.equal(letto.bluetooth, null);
    assert.ok(!chiesti.includes('nmcli'), 'con iw che risponde non serve chiedere a NetworkManager');
  } finally { togliCartella(r); }
});

test('Linux: solo IPv6, oppure nessuna rotta: l\'interfaccia la dice ipv6_route, o non c\'è', () => {
  const v6 = albero({
    'proc/net/route': ROUTE,
    'proc/net/ipv6_route': '00000000000000000000000000000000 00 00000000000000000000000000000000 00 00000000000000000000000000000000 ffffffff 00000001 00000000 00200200       lo\n'
      + '00000000000000000000000000000000 00 00000000000000000000000000000000 00 fe800000000000000000000000000001 00000400 00000001 00000000 00000003   enp0s3\n',
  });
  const niente = albero({ 'proc/net/route': ROUTE });
  try {
    assert.equal(L.interfacciaVersoFuori(v6), 'enp0s3');
    assert.equal(L.interfacciaVersoFuori(niente), null);
  } finally {
    togliCartella(v6);
    togliCartella(niente);
  }
});

test('Linux: senza iw il nome lo dà NetworkManager, coi suoi due punti protetti', async () => {
  assert.equal(L.connessioneDaNmcli('Rete\\: di casa\\\\2\n'), 'Rete: di casa\\2');
  assert.equal(L.connessioneDaNmcli('--\n'), null);
  assert.equal(L.connessioneDaNmcli(''), null);
  assert.equal(L.ssidDaIw('Not connected.\n'), null);
});

const BLUEZ = (powered, dispositivi) => JSON.stringify({
  type: 'a{oa{sa{sv}}}',
  data: [{
    '/org/bluez': { 'org.bluez.AgentManager1': {} },
    '/org/bluez/hci0': { 'org.bluez.Adapter1': { Powered: { type: 'b', data: powered }, Alias: { type: 's', data: 'pc' } } },
    ...Object.fromEntries(dispositivi.map(([nome, conn], i) => [`/org/bluez/hci0/dev_0${i}`, {
      'org.bluez.Device1': { Alias: { type: 's', data: nome }, Connected: { type: 'b', data: conn } },
    }])),
  }],
});

test('Linux: BlueZ dal bus dice acceso o spento e chi è collegato; senza adattatore non dice niente', async () => {
  assert.deepEqual(L.bluetoothDaBluez(BLUEZ(true, [['Cuffie', true], ['Tastiera', false], ['Mouse', true]])),
    { acceso: true, dispositivi: ['Cuffie', 'Mouse'] });
  assert.deepEqual(L.bluetoothDaBluez(BLUEZ(false, [['Cuffie', true]])), { acceso: false, dispositivi: [] });
  assert.equal(L.bluetoothDaBluez(JSON.stringify({ type: 'a{oa{sa{sv}}}', data: [{ '/org/bluez': {} }] })), null);
  assert.equal(L.bluetoothDaBluez('Failed to connect to bus'), null);
  assert.equal(L.bluetoothDaBluez('{"data":[null]}'), null);
});

test('Linux: senza BlueZ resta l\'interruttore radio; acceso, spento, o nessuna radio Bluetooth', async () => {
  const r = albero({
    'sys/class/rfkill/rfkill0/type': 'wlan\n', 'sys/class/rfkill/rfkill0/soft': '0\n', 'sys/class/rfkill/rfkill0/hard': '0\n',
    'sys/class/rfkill/rfkill1/type': 'bluetooth\n', 'sys/class/rfkill/rfkill1/soft': '1\n', 'sys/class/rfkill/rfkill1/hard': '0\n',
  });
  try {
    assert.deepEqual(L.bluetoothDaRfkill(r), { acceso: false, dispositivi: [] });
    writeFileSync(join(r, 'sys/class/rfkill/rfkill1/soft'), '0\n');
    assert.deepEqual(L.bluetoothDaRfkill(r), { acceso: true, dispositivi: null });
    const letto = await L.leggiLinux(r, async () => null);
    assert.deepEqual(letto.bluetooth, { acceso: true, dispositivi: null }, 'busctl assente: si ripiega sulla radio');
    const conBus = await L.leggiLinux(r, async (f) => (f === 'busctl' ? BLUEZ(true, [['Cuffie', true]]) : null));
    assert.deepEqual(conBus.bluetooth, { acceso: true, dispositivi: ['Cuffie'] });
    assert.ok(togliCartella(join(r, 'sys/class/rfkill/rfkill1')));
    assert.equal(L.bluetoothDaRfkill(r), null);
  } finally { togliCartella(r); }
});

test('Mac: pmset in carica, scarica, carica completa, alimentatore senza carica, Mac senza batteria', () => {
  const batt = (riga, fonte = 'AC Power') => `Now drawing from '${fonte}'\n -InternalBattery-0 (id=4653155)\t${riga} present: true\n`;
  assert.deepEqual(L.batteriaDaPmset(batt('56%; charging; 1:20 remaining')), { livello: 56, inCarica: true, collegata: true });
  assert.deepEqual(L.batteriaDaPmset(batt('81%; discharging; 4:12 remaining', 'Battery Power')), { livello: 81, inCarica: false, collegata: false });
  assert.deepEqual(L.batteriaDaPmset(batt('100%; charged; 0:00 remaining')), { livello: 100, inCarica: false, collegata: true });
  assert.deepEqual(L.batteriaDaPmset(batt('80%; AC attached; not charging')), { livello: 80, inCarica: false, collegata: true });
  assert.equal(L.batteriaDaPmset("Now drawing from 'AC Power'\n"), null);
  assert.equal(L.batteriaDaPmset(null), null);
});

test('Mac: da route e networksetup Wi-Fi o cavo; l\'SSID nascosto senza permesso non compare', async () => {
  const porte = 'Hardware Port: Wi-Fi\nDevice: en0\nEthernet Address: aa\n\nHardware Port: Thunderbolt Bridge\nDevice: bridge0\nEthernet Address: bb\n\nHardware Port: USB 10/100/1000 LAN\nDevice: en7\nEthernet Address: cc\n';
  assert.equal(L.interfacciaDaRoute('   route to: default\ndestination: default\n  gateway: 192.168.1.1\n  interface: en0\n'), 'en0');
  assert.equal(L.tipoDaPortaMac(L.portaDaNetworksetup(porte, 'en0')), 'wifi');
  assert.equal(L.tipoDaPortaMac(L.portaDaNetworksetup(porte, 'en7')), 'cavo');
  assert.equal(L.tipoDaPortaMac(L.portaDaNetworksetup(porte, 'bridge0')), null);
  assert.equal(L.ssidDaIpconfig('<dictionary> {\n  SSID : Casa\n}'), 'Casa');
  assert.equal(L.ssidDaIpconfig('<dictionary> {\n  SSID : <redacted>\n}'), null);
  assert.deepEqual(L.bluetoothDaDefaults('1\n'), { acceso: true, dispositivi: null });
  assert.deepEqual(L.bluetoothDaDefaults('0'), { acceso: false, dispositivi: [] });
  assert.equal(L.bluetoothDaDefaults(null), null);
  const uscite = {
    pmset: "Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t30%; discharging; 2:00 remaining present: true\n",
    route: 'interface: en0\n', networksetup: porte, ipconfig: '  SSID : Ufficio\n', defaults: '1\n', osascript: '40,true\n',
  };
  const letto = await L.leggiMac(async (file, args) => (file === 'networksetup' && args[0] === '-getairportpower'
    ? `Wi-Fi Power (${args[1]}): On\n` : uscite[file] ?? null));
  assert.deepEqual(letto, {
    batteria: { livello: 30, inCarica: false, collegata: false },
    rete: { tipo: 'wifi', nome: 'Ufficio' },
    bluetooth: { acceso: true, dispositivi: null },
    volume: { livello: 40, muto: true },
    wifi: { acceso: true },
  });
});

test('#874 — Mac: volume da osascript (anche senza uscita regolabile) e radio del Wi-Fi da networksetup', () => {
  assert.deepEqual(L.volumeDaOsascript('25,false\n'), { livello: 25, muto: false });
  assert.equal(L.volumeDaOsascript('missing value,false'), null);
  assert.equal(L.volumeDaOsascript(null), null);
  assert.equal(L.dispositivoWifiMac('Hardware Port: Ethernet\nDevice: en1\n\nHardware Port: Wi-Fi\nDevice: en0\n'), 'en0');
  assert.equal(L.dispositivoWifiMac('Hardware Port: Ethernet\nDevice: en1\n'), null);
  assert.deepEqual(L.wifiDaNetworksetup('Wi-Fi Power (en0): Off\n'), { acceso: false });
  assert.equal(L.wifiDaNetworksetup('** Error'), null);
});

test('#874 — Linux: il volume da wpctl, pactl o amixer, e la radio del Wi-Fi dall\'interruttore del kernel', async () => {
  assert.deepEqual(L.volumeDaWpctl('Volume: 0.40\n'), { livello: 40, muto: false });
  assert.deepEqual(L.volumeDaWpctl('Volume: 1.25 [MUTED]\n'), { livello: 125, muto: true });
  assert.deepEqual(L.volumeDaPactl('Volume: front-left: 26214 /  40% / -23.87 dB,   front-right: 26214 /  40%', 'Mute: yes'), { livello: 40, muto: true });
  assert.deepEqual(L.volumeDaAmixer('  Front Left: Playback 26 [40%] [on]\n'), { livello: 40, muto: false });
  assert.equal(L.volumeDaWpctl(''), null);
  const chiesti = [];
  const v = await L.leggiLinux('/inesistente', async (file, args) => {
    chiesti.push(file);
    if (file === 'pactl') return args[0] === 'get-sink-volume' ? 'Volume: front-left: 1 /  15% / x' : 'Mute: no';
    return null;
  });
  assert.deepEqual(v.volume, { livello: 15, muto: false });
  assert.ok(chiesti.includes('wpctl') && chiesti.indexOf('wpctl') < chiesti.indexOf('pactl'), 'PipeWire prima, PulseAudio dopo');
  const r = albero({
    'sys/class/rfkill/rfkill0/type': 'wlan\n', 'sys/class/rfkill/rfkill0/soft': '1\n', 'sys/class/rfkill/rfkill0/hard': '0\n',
  });
  try {
    assert.deepEqual(L.wifiDaRfkill(r), { acceso: false });
    writeFileSync(join(r, 'sys/class/rfkill/rfkill0/soft'), '0\n');
    assert.deepEqual(L.wifiDaRfkill(r), { acceso: true });
  } finally { togliCartella(r); }
  assert.equal(L.wifiDaRfkill('/inesistente'), null);
});

// ── Windows ──

test('Windows: una riga del PowerShell diventa una lettura; una riga storta non cancella quella buona', () => {
  const riga = JSON.stringify({
    batteria: { livello: 73, inCarica: true, collegata: true },
    rete: { profili: [{ id: '0f8a6b4f-1c2d-4e5f-8a9b-0c1d2e3f4a5b', livello: 3, iana: 71 }], connessioni: [{ id: null, internet: true, nome: 'Caffè' }] },
    bluetooth: { acceso: true, dispositivi: ['Cuffie'] },
  });
  assert.deepEqual(L.datiDaWindows(riga), {
    batteria: { livello: 73, inCarica: true, collegata: true },
    rete: { tipo: 'wifi', nome: 'Caffè' },
    bluetooth: { acceso: true, dispositivi: ['Cuffie'] },
    volume: null,
    wifi: null,
  });
  assert.deepEqual(L.datiDaWindows('{"batteria":null,"rete":null,"bluetooth":null}'), { batteria: null, rete: null, bluetooth: null, volume: null, wifi: null });
  const conVolume = L.datiDaWindows('{"volume":{"livello":40,"muto":false},"wifi":{"acceso":false}}');
  assert.deepEqual([conVolume.volume, conVolume.wifi], [{ livello: 40, muto: false }, { acceso: false }]);
  assert.deepEqual(L.datiDaWindows('{"bluetooth":{"acceso":true,"dispositivi":{"value":["Mouse"],"Count":1}}}').bluetooth,
    { acceso: true, dispositivi: ['Mouse'] }, 'la forma {value, Count} di PowerShell 5.1');
  for (const storta of ['', 'WARNING: qualcosa', '[1,2]', 'null', '{"batteria":']) assert.equal(L.datiDaWindows(storta), null, storta);
});

function figlioFinto() {
  const f = new EventEmitter();
  f.stdout = new PassThrough();
  f.uccisi = 0;
  f.kill = () => { f.uccisi += 1; setImmediate(() => f.emit('exit', null, 'SIGTERM')); };
  return f;
}

test('Windows: un processo solo, nascosto, che scrive a pezzi; il lettore aspetta la prima riga e la tiene', async () => {
  const avviati = [];
  let cambi = 0;
  const w = L.lettoreWindows({
    pid: 4242,
    quandoCambia: () => { cambi += 1; },
    avvia: (file, args, opzioni) => { const f = figlioFinto(); avviati.push({ file, args, opzioni, f }); return f; },
  });
  w.assicura();
  w.assicura();
  assert.equal(avviati.length, 1, 'un PowerShell solo, non uno per richiesta');
  const { file, args, opzioni, f } = avviati[0];
  assert.equal(file, 'powershell.exe');
  assert.equal(opzioni.windowsHide, true, 'su Windows nessuna finestra di console');
  assert.ok(args.includes('-NoProfile') && args.includes('-NonInteractive'));
  assert.ok(args[args.length - 1].includes('$genitore = 4242'), 'il PowerShell esce quando Filo non c\'è più');
  const pronto = w.pronto(5000);
  // La riga arriva spezzata, e la «è» a metà fra due pezzi non si perde.
  const rete = { profili: [{ id: '0f8a6b4f-1c2d-4e5f-8a9b-0c1d2e3f4a5b', livello: 3, iana: 71 }], connessioni: [{ id: null, internet: true, nome: 'Caffè' }] };
  const riga = Buffer.from(`${JSON.stringify({ batteria: { livello: 55, inCarica: false, collegata: false }, rete, bluetooth: null })}\n`, 'utf8');
  const taglio = riga.indexOf(0xc3) + 1;
  f.stdout.write(riga.subarray(0, taglio));
  f.stdout.write(riga.subarray(taglio));
  await pronto;
  assert.deepEqual(w.ultimo().rete, { tipo: 'wifi', nome: 'Caffè' });
  assert.equal(cambi, 1);
  w.ferma();
  assert.equal(f.uccisi, 1);
  await new Promise((r) => setImmediate(r));
  w.assicura();
  assert.equal(avviati.length, 2, 'fermato da noi non è un guasto: riparte alla richiesta dopo');
  w.ferma();
});

test('Windows: dopo il sonno chi chiede aspetta la riga nuova, non riceve quella di prima come fresca', async () => {
  let avvii = 0;
  const w = L.lettoreWindows({
    avvia: () => {
      const f = figlioFinto();
      avvii += 1;
      const b = avvii === 1 ? { livello: 80, inCarica: true, collegata: true } : { livello: 30, inCarica: false, collegata: false };
      setTimeout(() => f.stdout.write(`${JSON.stringify({ batteria: b })}\n`), 30);
      return f;
    },
  });
  w.assicura();
  await w.pronto(2000);
  assert.equal(w.ultimo().batteria.livello, 80);
  w.ferma();
  assert.equal(w.ultimo(), null, 'fermo, il lettore non ha niente di vero da dire');
  // Il caricatore si stacca mentre il lettore dorme; poi qualcuno chiede.
  w.assicura();
  assert.equal(w.ultimo(), null, 'mentre riparte la riga di prima non è una lettura');
  assert.equal(w.ultimaRiga().batteria.livello, 80, 'mentre riparte chi disegna tiene l\'ultima riga');
  assert.equal(w.inAttesa(), true);
  await w.pronto(2000);
  assert.deepEqual(w.ultimo().batteria, { livello: 30, inCarica: false, collegata: false });
  assert.equal(w.inAttesa(), false);
  w.ferma();
});

test('Windows: un PowerShell che riparte più lento dell\'attesa non fa passare la riga di prima del sonno per nuova', async () => {
  let avvii = 0;
  const w = L.lettoreWindows({
    avvia: () => {
      const f = figlioFinto();
      avvii += 1;
      const b = avvii === 1 ? { livello: 80, inCarica: true, collegata: true } : { livello: 30, inCarica: false, collegata: false };
      setTimeout(() => f.stdout.write(`${JSON.stringify({ batteria: b })}\n`), avvii === 1 ? 10 : 400);
      return f;
    },
  });
  w.assicura();
  await w.pronto(2000);
  w.ferma();
  w.assicura();
  await w.pronto(100);
  assert.equal(w.ultimo(), null, 'scaduta l\'attesa, il lettore non ha ancora niente di nuovo da dire');
  assert.equal(w.inAttesa(), true);
  await w.pronto(2000);
  assert.equal(w.ultimo().batteria.livello, 30);
  w.ferma();
});

test('Windows: un PowerShell che muore subito si riprova tre volte, poi il lettore si arrende senza girare a vuoto', async () => {
  const avviati = [];
  const w = L.lettoreWindows({ avvia: () => { const f = figlioFinto(); avviati.push(f); setImmediate(() => f.emit('exit', 1, null)); return f; } });
  for (let i = 0; i < 6; i++) {
    w.assicura();
    await w.pronto(1000);
    await new Promise((r) => setImmediate(r));
  }
  assert.equal(avviati.length, 3);
  assert.equal(w.ultimo(), null);
  const senza = L.lettoreWindows({ avvia: () => { throw new Error('ENOENT'); } });
  senza.assicura();
  await senza.pronto(1000);
  assert.equal(senza.attivo(), false);
});

// #2394 — l'elenco degli abbinati lo legge il PowerShell già acceso: niente processo nuovo per ogni apertura.
test('Windows: gli elenchi si chiedono al PowerShell del lettore su stdin, e la sua risposta non è una lettura dello stato', async () => {
  const richieste = [];
  let f = null;
  const w = L.lettoreWindows({
    avvia: (_file, _args, opzioni) => {
      assert.deepEqual(opzioni.stdio, ['pipe', 'pipe', 'ignore']);
      f = figlioFinto();
      f.stdin = new PassThrough();
      f.stdin.setEncoding('utf8');
      f.stdin.on('data', (r) => {
        richieste.push(r);
        const elenco = { cosa: 'bluetooth', acceso: true, dispositivi: [{ indirizzo: '001122334455', nome: 'PulseSound', collegato: true, le: false, contenitore: 'c' }] };
        setTimeout(() => f.stdout.write(`${JSON.stringify({ elenco })}\n`), 20);
      });
      setTimeout(() => f.stdout.write(`${JSON.stringify({ batteria: { livello: 50, inCarica: false, collegata: false } })}\n`), 5);
      return f;
    },
  });
  w.assicura();
  await w.pronto(2000);
  const [a, b] = await Promise.all([w.chiedi('bluetooth'), w.chiedi('bluetooth')]);
  assert.deepEqual(richieste, ['bluetooth\n'], 'due richieste uguali in volo sono una');
  assert.equal(a, b);
  assert.equal(a.dispositivi[0].nome, 'PulseSound');
  assert.equal(w.ultimo().batteria.livello, 50, 'la risposta a un elenco non prende il posto dello stato');
  assert.equal(L.elencoDaRiga(JSON.stringify({ batteria: {} })), null);
  assert.equal(await w.chiedi('stampante'), null);
  w.ferma();
  assert.equal(await w.chiedi('bluetooth'), null, 'col lettore fermo si passa allo script');
});

test('Windows: un PowerShell vivo che non risponde agli elenchi li rimanda allo script; uno che sta partendo dice «tempo scaduto»', async () => {
  const w = L.lettoreWindows({
    avvia: () => {
      const f = figlioFinto();
      f.stdin = new PassThrough();
      setTimeout(() => f.stdout.write(`${JSON.stringify({ volume: { livello: 10, muto: false } })}\n`), 5);
      return f;
    },
  });
  w.assicura();
  assert.deepEqual(await w.chiedi('wifi', 30), { tempo: true }, 'prima della prima riga è ancora la partenza');
  await w.pronto(2000);
  assert.equal(await w.chiedi('wifi', 30), null);
  assert.equal(await w.chiedi('bluetooth', 1000), null, 'da lì in poi senza aspettare');
  w.ferma();
  // Un processo che muore con una richiesta in volo la scioglie subito.
  const m = L.lettoreWindows({ avvia: () => { const f = figlioFinto(); f.stdin = new PassThrough(); f.stdin.on('data', () => setImmediate(() => f.emit('exit', 1, null))); return f; } });
  m.assicura();
  assert.equal(await m.chiedi('bluetooth', 5000), null);
});

// #2394.1 — una risposta lenta (PC occupato, ripresa dalla sospensione) segna muto quel PowerShell, non il lettore: la
// sua risposta, arrivata tardi, lo toglie; e il processo nuovo che riparte con la home non lo eredita.
test('Windows: il PowerShell che ha risposto tardi torna a dare gli elenchi, e quello nuovo non nasce muto', async () => {
  let lento = true;
  let figli = 0;
  const w = L.lettoreWindows({
    avvia: () => {
      figli += 1;
      const f = figlioFinto();
      f.stdin = new PassThrough();
      f.stdin.setEncoding('utf8');
      f.stdin.on('data', (r) => {
        const cosa = String(r).trim();
        setTimeout(() => f.stdout.write(`${JSON.stringify({ elenco: { cosa, acceso: true, dispositivi: [] } })}\n`), lento ? 120 : 5);
      });
      setTimeout(() => f.stdout.write(`${JSON.stringify({ volume: { livello: 10, muto: false } })}\n`), 5);
      return f;
    },
  });
  w.assicura();
  await w.pronto(2000);
  assert.equal(await w.chiedi('bluetooth', 30), null, 'la risposta non arriva in tempo: si passa allo script');
  assert.equal(await w.chiedi('wifi', 1000), null, 'finché quel PowerShell tace, senza aspettarlo');
  // La risposta di prima arriva: il PowerShell c'è, e gli elenchi tornano a lui.
  await new Promise((r) => setTimeout(r, 200));
  lento = false;
  const r = await w.chiedi('wifi', 1000);
  assert.equal(r && r.cosa, 'wifi');
  // Muto di nuovo, poi la home si chiude e il lettore riparte con un processo nuovo che risponde subito.
  lento = true;
  assert.equal(await w.chiedi('bluetooth', 30), null);
  w.ferma();
  lento = false;
  w.assicura();
  await w.pronto(2000);
  assert.equal(figli, 2);
  const nuovo = await w.chiedi('bluetooth', 1000);
  w.ferma();
  assert.equal(nuovo && nuovo.cosa, 'bluetooth');
});

// #2395 — la ricerca di un dispositivo vicino passa dal PowerShell del lettore: la richiesta porta l'indirizzo, vale solo
// la risposta di quel dispositivo, e una ricerca lenta non toglie gli elenchi al lettore né ferma il suo giro.
test('Windows: la sonda di un dispositivo vicino va e torna dal lettore, e una lenta non lo fa muto', async () => {
  const chieste = [];
  let risposta = (ind) => ({ elenco: { cosa: 'sonda', indirizzo: ind, presente: true } });
  let ritardo = 5;
  const w = L.lettoreWindows({
    avvia: () => {
      const f = figlioFinto();
      f.stdin = new PassThrough();
      f.stdin.setEncoding('utf8');
      f.stdin.on('data', (r) => {
        for (const riga of String(r).split('\n').filter(Boolean)) {
          chieste.push(riga);
          const m = /^sonda ([0-9a-f]{12}) ([01])$/.exec(riga);
          const dopo = m ? risposta(m[1]) : { elenco: { cosa: riga, acceso: true, dispositivi: [] } };
          setTimeout(() => f.stdout.write(`${JSON.stringify(dopo)}\n`), m ? ritardo : 5);
        }
      });
      setTimeout(() => f.stdout.write(`${JSON.stringify({ volume: { livello: 10, muto: false } })}\n`), 5);
      return f;
    },
  });
  w.assicura();
  await w.pronto(2000);
  assert.deepEqual(await L.sondaCon(w, '00:1A:7D:DA:71:13', { le: true }), { presente: true });
  assert.equal(chieste.at(-1), 'sonda 001a7dda7113 1', 'l\'indirizzo arriva al PowerShell senza separatori, col tipo');
  risposta = () => ({ elenco: { cosa: 'sonda', indirizzo: 'ffffffffffff', presente: true } });
  assert.equal(await L.sondaCon(w, '00:1A:7D:DA:71:13'), null, 'la risposta di un altro dispositivo non vale');
  risposta = (ind) => ({ elenco: { cosa: 'sonda', indirizzo: ind, presente: null } });
  assert.equal(await L.sondaCon(w, '00:1A:7D:DA:71:13'), null, 'Windows non lo trova: non si sa, non è «lontano»');
  assert.equal(await L.sondaCon(w, 'niente'), null);
  // Una sonda che non risponde in tempo non fa muto il lettore: l'elenco dopo arriva da lui.
  ritardo = 60_000;
  risposta = (ind) => ({ elenco: { cosa: 'sonda', indirizzo: ind, presente: false } });
  assert.equal(await w.chiedi('sonda', 30, 'sonda 001a7dda7113 0'), null);
  const elenco = await w.chiedi('bluetooth', 1000);
  w.ferma();
  assert.equal(elenco && elenco.cosa, 'bluetooth');
});

test('Windows: nel PowerShell del lettore la sonda non ferma il giro dello stato', () => {
  const s = L.scriptWindows(1234);
  const attesa = s.slice(s.indexOf('$fine = (Get-Date).AddMilliseconds(2000)'));
  assert.match(attesa, /SondaAvanza/, 'l\'attesa delle richieste guarda la sonda in volo');
  assert.match(s, /SondaParte \$ind \$le/, 'la richiesta fa partire la sonda e torna subito al giro');
  assert.doesNotMatch(s, /AttendiElenco \(\$dev\.Get(Rfcomm|Gatt)ServicesAsync/, 'nessuna attesa bloccante dei servizi');
});

test('una radio letta più di due giri fa è «vecchia» per chi riceve lo stato, finché il lettore o un elenco non la rileggono', async () => {
  const P = L._perProve;
  let bt = { acceso: false, dispositivi: [] };
  await P.usaLettore(async () => ({ bluetooth: bt, wifi: { acceso: true }, batteria: { livello: 50, inCarica: false, collegata: false } }));
  try {
    assert.equal(L.stato().vecchio, undefined);
    P.invecchia(L.VECCHIO_MS + 1000);
    assert.deepEqual(L.stato().vecchio, ['bluetooth', 'wifi']);
    assert.equal(L.stato().bluetooth.acceso, false, 'il dato resta, ma chi lo mostra sa che è vecchio');
    // L'elenco dei dispositivi ha letto la radio accesa: vale per il Bluetooth, non per il Wi-Fi.
    L.radioLetta('bluetooth', true);
    assert.deepEqual(L.stato().vecchio, ['wifi']);
    assert.equal(L.stato().bluetooth.acceso, true);
    // Una lettura nuova del lettore rinfresca tutto, e vale lei.
    bt = { acceso: false, dispositivi: [] };
    await P.leggiOra();
    assert.equal(L.stato().vecchio, undefined);
    assert.equal(L.stato().bluetooth.acceso, false);
    L.radioLetta('wifi', 'forse');
    assert.equal(L.stato().wifi.acceso, true, 'una lettura che non dice sì o no non cambia niente');
    // Il lettore non si rende al computer vero: su Windows partirebbe un PowerShell che non esce e il file non finisce più.
  } finally { await P.usaLettore(async () => ({ batteria: null, rete: null, bluetooth: null })).catch(() => {}); }
});

test('Windows: «Unknown» della radio non è spento', () => {
  const d = L.datiDaWindows(JSON.stringify({ bluetooth: { acceso: null, dispositivi: null } }));
  const x = SIS.descrivi(d).bluetooth;
  assert.equal(x.spento, false);
  assert.equal(x.ignoto, true);
});

// #2394.1 — acceso solo se Windows dice On, spento solo se dice Off o Disabled: una funzione sola, che usano il giro
// del lettore (Bluetooth e Wi-Fi) e l'elenco dei dispositivi, nello script e nel lettore. Una copia a parte tornerebbe
// a scrivere «spento» sopra il «non so».
test('Windows: la regola di acceso e spento delle radio sta in AccesoRadio, e la usano tutte le letture', () => {
  const C = require(join(ROOT, 'src', 'main', 'services', 'comandiSistema.js'));
  const elenco = C._interni.PS_ELENCO_BT;
  const regola = /function AccesoRadio\(\$radio\) \{\n  if \(@\(\$radio \| Where-Object \{ \[string\]\$_\.State -eq 'On' \}\)\.Count -gt 0\) \{ return \$true \}\n  if \(@\(\$radio \| Where-Object \{ @\('Off', 'Disabled'\) -contains \[string\]\$_\.State \}\)\.Count -gt 0\) \{ return \$false \}\n  return \$null\n\}/;
  assert.match(elenco, regola);
  const fuori = (s) => s.replace(regola, '');
  for (const [dove, s] of [['lettore', L.scriptWindows(1)], ['elenco', elenco], ['sorgenti', SORGENTE + readFileSync(join(ROOT, 'src', 'main', 'services', 'comandiSistema.js'), 'utf8')]]) {
    assert.ok(!/'Disabled'\)? -contains|-contains \[string\]\$_\.State|\.State -eq 'On'/.test(fuori(s)), `${dove}: una copia della regola fuori da AccesoRadio`);
  }
  assert.match(elenco, /\$esito\.acceso = AccesoRadio \$bt\n/);
  const giro = L.scriptWindows(1).slice(L.scriptWindows(1).indexOf('while ($true)'));
  assert.match(giro, /\$wfAcceso = AccesoRadio \$wf\n\s*if \(\$null -ne \$wfAcceso\) \{ \$o\.wifi = \[ordered\]@\{ acceso = \$wfAcceso \} \}/);
  assert.match(giro, /\$acceso = AccesoRadio \$bt\n/);
  // La funzione è definita prima del giro che la chiama.
  assert.ok(L.scriptWindows(1).indexOf('function AccesoRadio') < L.scriptWindows(1).indexOf('while ($true)'));
});

test('Windows: lo script non chiede permessi e non usa le API del Wi-Fi, e scrive solo ASCII', () => {
  const s = L.SCRIPT_WINDOWS;
  // Le reti conosciute (wlanapi, che da Windows 11 24H2 vuole la posizione) solo quando l'utente apre il riquadro del
  // Wi-Fi e la pagina lo chiede (#2394): il giro delle letture non le tocca.
  const giro = s.slice(s.indexOf('while ($true)'));
  const risposte = /function Rispondi[\s\S]*?\n}\n/.exec(s)[0];
  assert.ok(!/RequestAccessAsync|netsh|Wlan|WiFiAdapter|Geolocat|Get-WmiObject|GetConnectedSsid/i.test(s.replace(risposte, '')),
    'una lettura che vuole un permesso (radio, posizione) si omette, non si chiede');
  assert.ok(!/Wlan|Rispondi \$|ElencoBt/.test(giro.replace(/Rispondi \$riga\.Trim\(\)/, '')), 'il giro risponde solo alle richieste, non legge elenchi da sé');
  for (const parte of [L.scriptWindows(1)]) assert.ok(!/RequestAccessAsync|netsh|Geolocat|GetConnectedSsid/i.test(parte));
  assert.ok(!/"/.test(require(join(ROOT, 'src', 'main', 'services', 'comandiSistema.js'))._interni.PS_ELENCO_BT),
    'niente virgolette doppie neanche nell\'elenco dei dispositivi, che il lettore incorpora');
  // La riga di comando di Windows sta in 32.767 caratteri, virgolette protette comprese.
  assert.ok(JSON.stringify(L.scriptWindows(123456)).length < 30000);
  assert.match(s, /GetProcessById\(\$genitore\)/);
  assert.match(s, /\[regex\]::Replace\(\$json, '\[\^ -~\]'/, 'l\'uscita è tutta ASCII: la console non può storpiare un nome');
  assert.match(s, /OutputEncoding/);
  assert.match(s, /Start-Sleep -Milliseconds \d+/);
  assert.ok(!/"/.test(s), 'niente virgolette doppie: la riga di comando di Windows le riscriverebbe');
  assert.ok(!/`/.test(s), 'niente apici inversi: in PowerShell sono escape');
  assert.ok(!/\$\{/.test(s));
  assert.match(SORGENTE, /'-Command', scriptWindows\(pid\)\]/);
  // Ogni lettura del sistema passa da execFile/spawn con la finestra nascosta.
  for (const m of SORGENTE.matchAll(/\b(execFile|avvia)\(([^;]*?)\{([^}]*)\}/g)) {
    assert.match(m[3], /windowsHide: true/, `${m[1]} senza windowsHide`);
  }
});

test('nessuna strada verso fuori vuol dire offline anche se Chromium dice online (ponti di Docker, WSL2, macchine virtuali)', async () => {
  // Linux: col Wi-Fi staccato resta solo la rete interna del ponte di Docker, nessuna rotta predefinita.
  const ponte = albero({
    'proc/net/route': 'Iface\tDestination\tGateway \tFlags\tRefCnt\tUse\tMetric\tMask\t\tMTU\tWindow\tIRTT\n'
      + 'docker0\t000011AC\t00000000\t0001\t0\t0\t0\t0000FFFF\t0\t0\t0\n',
    'proc/net/ipv6_route': '',
    'sys/class/net/docker0': null,
  });
  // Senza le rotte leggibili non si sa niente: non si dice offline.
  const muto = albero({ 'sys/class/net': null });
  try {
    const parti = await L.leggiLinux(ponte, async () => null);
    assert.deepEqual(L.componi(parti, true).rete, { online: false });
    assert.deepEqual(L.componi(await L.leggiLinux(muto, async () => null), true).rete, { online: true, tipo: null, nome: null });
  } finally {
    togliCartella(ponte);
    togliCartella(muto);
  }
  // Mac: `route` risponde senza interfaccia (nessuna rotta predefinita); se non risponde affatto, non si sa.
  const mac = (route) => L.leggiMac(async (file) => ({ pmset: '', route, defaults: null })[file] ?? null);
  assert.deepEqual(L.componi(await mac(''), true).rete, { online: false });
  assert.deepEqual(L.componi(await mac(null), true).rete, { online: true, tipo: null, nome: null });
  // Windows: nessuna connessione con Internet o un gateway (gli adattatori virtuali lato computer non ne hanno).
  assert.match(L.SCRIPT_WINDOWS, /GatewayAddresses/);
  const veth = 'a1b2c3d4-0000-4000-8000-00000000abcd';
  const cavo = '5e6f7a8b-1111-4222-8333-444455556666';
  const vEthernet = { id: veth, tipo: 'Ethernet', gateway: false };
  const solaVeth = { schede: [vEthernet], profili: [{ id: veth, livello: 1, iana: 6 }], principale: null, connessioni: [] };
  assert.deepEqual(L.componi(L.datiDaWindows(JSON.stringify({ rete: solaVeth })), true).rete, { online: false });
  assert.deepEqual(L.reteDaWindows({ ...solaVeth, profili: null, connessioni: [{ id: veth, internet: false, nome: 'Rete non identificata' }] }), { uscita: false });
  const conCavo = { schede: [vEthernet, { id: cavo, tipo: 'Ethernet', gateway: true }], profili: [...solaVeth.profili, { id: cavo, livello: 3, iana: 6 }], principale: cavo, connessioni: [] };
  assert.deepEqual(L.componi(L.datiDaWindows(JSON.stringify({ rete: conCavo })), true).rete, { online: true, tipo: 'cavo', nome: null });
});

// ── Windows: quale connessione e come esce (#1114) ──
// Una riga come la scrive il PowerShell: gli adattatori accesi, i profili di Windows, quello che usa per Internet
// e le connessioni del gestore delle reti (coi nomi).

const WIFI = '0f8a6b4f-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const VETH = 'a1b2c3d4-0000-4000-8000-00000000abcd';
const CAVO = '5e6f7a8b-1111-4222-8333-444455556666';
const VPN = '99999999-aaaa-4bbb-8ccc-dddddddddddd';
const schedaWifi = { id: WIFI, tipo: 'Wireless80211', gateway: true };
const schedaVeth = { id: VETH, tipo: 'Ethernet', gateway: false };
const rigaWindows = (rete) => JSON.stringify({ batteria: { livello: 43, inCarica: false, collegata: false }, rete, bluetooth: { acceso: true, dispositivi: [] }, volume: { livello: 62, muto: false }, wifi: { acceso: true } });

test('#1114 Windows: col Guid del gestore delle reti illeggibile la home dice il Wi-Fi col suo nome, non il globo', () => {
  // Il caso della segnalazione: portatile sul Wi-Fi con l'adattatore virtuale di Hyper-V, e un gestore delle reti
  // che via PowerShell non dice l'adattatore delle sue connessioni. Prima la riga dava il globo.
  const riga = rigaWindows({
    schede: [schedaWifi, schedaVeth],
    profili: [{ id: WIFI, livello: 3, iana: 71 }, { id: VETH, livello: 1, iana: 6 }],
    principale: WIFI,
    connessioni: [{ id: null, internet: true, nome: 'Caffè' }, { id: null, internet: false, nome: 'Rete non identificata' }],
  });
  const stato = SIS.normalizza(L.componi(L.datiDaWindows(riga), true));
  assert.deepEqual(stato.rete, { online: true, tipo: 'wifi', nome: 'Caffè' });
  const voce = SIS.descrivi(stato).rete;
  assert.equal(voce.icona, 'wifi');
  assert.equal(voce.testo, 'Caffè');
  assert.equal(voce.hover, 'Wi-Fi');
  // Staccato il Wi-Fi resta solo l'adattatore virtuale: offline, anche se Chromium dice online.
  const staccato = rigaWindows({ schede: [schedaVeth], profili: [{ id: VETH, livello: 1, iana: 6 }], principale: null, connessioni: [{ id: null, internet: false, nome: 'Rete non identificata' }] });
  assert.deepEqual(L.componi(L.datiDaWindows(staccato), true).rete, { online: false });
});

test('Windows: senza i profili di Windows decide il gestore delle reti, legato all\'adattatore dal suo Guid', () => {
  const conGuid = { schede: [schedaWifi, schedaVeth], profili: null, connessioni: [
    { id: `{${VETH.toUpperCase()}}`, internet: false, nome: 'Rete non identificata' },
    { id: `{${WIFI.toUpperCase()}}`, internet: true, nome: 'Casa' },
  ] };
  assert.deepEqual(L.reteDaWindows(conGuid), { tipo: 'wifi', nome: 'Casa' });
  // Senza né profili né Guid si sa che si esce, non come: il globo, senza un nome preso a caso.
  const senza = { ...conGuid, connessioni: conGuid.connessioni.map((c) => ({ ...c, id: 'System.__ComObject' })) };
  assert.deepEqual(L.reteDaWindows(senza), { tipo: null, nome: null });
  // Nessuna delle due letture riuscita: la piattaforma non sa niente, decide Chromium.
  assert.equal(L.reteDaWindows({ schede: [schedaWifi], profili: null, connessioni: null }), null);
  assert.deepEqual(L.datiDaWindows(rigaWindows(null)).rete, null);
});

test('Windows: fra due uscite vince chi ha Internet, poi chi sa come esce, poi quella che Windows usa', () => {
  const schedaCavo = { id: CAVO, tipo: 'Ethernet', gateway: true };
  const schedaVpn = { id: VPN, tipo: 'Ppp', gateway: true };
  const entrambe = { schede: [schedaWifi, schedaCavo], profili: [{ id: WIFI, livello: 3, iana: 71 }, { id: CAVO, livello: 3, iana: 6 }], connessioni: [] };
  assert.equal(L.reteDaWindows({ ...entrambe, principale: CAVO }).tipo, 'cavo');
  assert.equal(L.reteDaWindows({ ...entrambe, principale: WIFI }).tipo, 'wifi');
  // Una VPN che Windows usa per Internet non nasconde il Wi-Fi sotto; il nome, con due reti su Internet, si dice
  // solo se il gestore lega la connessione all'adattatore o se lo porta il profilo del Wi-Fi.
  const vpn = { schede: [schedaWifi, schedaVpn], profili: [{ id: VPN, livello: 3, iana: 23 }, { id: WIFI, livello: 3, iana: 71 }], principale: VPN };
  const nomi = [{ id: null, internet: true, nome: 'Ufficio VPN' }, { id: null, internet: true, nome: 'Casa' }];
  assert.deepEqual(L.reteDaWindows({ ...vpn, connessioni: nomi }), { tipo: 'wifi', nome: null });
  assert.deepEqual(L.reteDaWindows({ ...vpn, connessioni: [{ ...nomi[0], id: VPN }, { ...nomi[1], id: WIFI }] }), { tipo: 'wifi', nome: 'Casa' });
  const conNomeProfilo = { ...vpn, profili: [{ id: VPN, livello: 3, iana: 23, nome: 'Ufficio VPN' }, { id: WIFI, livello: 3, iana: 71, nome: 'Casa' }] };
  assert.deepEqual(L.reteDaWindows({ ...conNomeProfilo, connessioni: nomi }), { tipo: 'wifi', nome: 'Casa' });
  assert.match(L.SCRIPT_WINDOWS, /\$pr\.ProfileName/);
  // Un portale da accettare (Internet limitata) è comunque una strada fuori: Wi-Fi, non offline.
  assert.equal(L.reteDaWindows({ schede: [schedaWifi], profili: [{ id: WIFI, livello: 2, iana: 71 }], connessioni: [] }).tipo, 'wifi');
  // Un adattatore Wi-Fi che si presenta senza il numero IANA lo dice il suo tipo.
  assert.equal(L.reteDaWindows({ schede: [schedaWifi], profili: [{ id: WIFI, livello: 3, iana: 0 }], connessioni: [] }).tipo, 'wifi');
});

// #1114.1 — una VPN su TAP (o aziendale) si presenta come scheda Ethernet: non deve vincere sul Wi-Fi sotto di lei.
test('VPN vista come cavo: Wi-Fi + VPN virtuale dà il Wi-Fi col nome; Wi-Fi + cavo fisico dà il cavo (Windows, Mac, Linux)', async () => {
  // Windows: la scheda della VPN si dice Ethernet (IANA 6) ed è la principale; MSFT_NetAdapter la dice non fisica.
  const tap = { id: VPN, tipo: 'Ethernet', gateway: true, fisica: false };
  const wifiFisico = { ...schedaWifi, fisica: true };
  const conVpn = {
    schede: [wifiFisico, tap],
    profili: [{ id: VPN, livello: 3, iana: 6, nome: 'Rete aziendale' }, { id: WIFI, livello: 3, iana: 71, nome: 'Casa' }],
    principale: VPN, connessioni: [],
  };
  assert.deepEqual(L.reteDaWindows(conVpn), { tipo: 'wifi', nome: 'Casa' });
  const cavo = { id: CAVO, tipo: 'Ethernet', gateway: true, fisica: true };
  const conCavo = { schede: [wifiFisico, cavo], profili: [{ id: CAVO, livello: 3, iana: 6 }, { id: WIFI, livello: 3, iana: 71, nome: 'Casa' }], principale: CAVO, connessioni: [] };
  assert.deepEqual(L.reteDaWindows(conCavo), { tipo: 'cavo', nome: null });
  // Lo script legge fisica e virtuale da MSFT_NetAdapter, senza permessi.
  assert.match(L.SCRIPT_WINDOWS, /MSFT_NetAdapter/);
  assert.match(L.SCRIPT_WINDOWS, /HardwareInterface/);

  // Mac: la rotta predefinita passa da utun3 (la VPN), che non è una porta del Mac; scutil mette prima en0.
  const porte = 'Hardware Port: Wi-Fi\nDevice: en0\nEthernet Address: aa\n\nHardware Port: USB 10/100/1000 LAN\nDevice: en7\nEthernet Address: cc\n';
  const mac = (iface, nwi) => {
    const uscite = {
      pmset: null, defaults: null, osascript: null,
      route: `   route to: default\ndestination: default\n  interface: ${iface}\n`,
      networksetup: porte,
      scutil: nwi,
      ipconfig: '<dictionary> {\n  SSID : Casa\n}',
    };
    return async (file, args) => (file === 'networksetup' && args[0] === '-getairportpower' ? 'Wi-Fi Power (en0): On' : uscite[file] ?? null);
  };
  assert.deepEqual((await L.leggiMac(mac('utun3', 'Network information\n\nNetwork interfaces: utun3 en0\n'))).rete, { tipo: 'wifi', nome: 'Casa' });
  assert.deepEqual((await L.leggiMac(mac('en7', 'Network interfaces: en7 en0\n'))).rete, { tipo: 'cavo', nome: null });
  assert.deepEqual(L.portaFisicaMac('Network interfaces: utun3 en7 en0\n', porte), { iface: 'en7', tipo: 'cavo' });

  // Linux: la VPN su tap0 ha la rotta predefinita di metrica più bassa; il Wi-Fi porta fuori sotto di lei.
  const vpnLinux = albero({
    'proc/net/route': `${ROUTE}tap0\t00000000\t0108080A\t0003\t0\t0\t50\t00000000\t0\t0\t0\n`
      + 'wlp2s0\t04030201\t0101A8C0\t0007\t0\t0\t600\tFFFFFFFF\t0\t0\t0\n',
    'sys/class/net/wlp2s0/type': '1\n', 'sys/class/net/wlp2s0/wireless': null, 'sys/class/net/wlp2s0/device': null,
    'sys/class/net/tap0/type': '1\n',
  });
  const cavoLinux = albero({
    'proc/net/route': `${ROUTE}eth0\t00000000\t0101A8C0\t0003\t0\t0\t100\t00000000\t0\t0\t0\n`
      + 'wlp2s0\t00000000\t0101A8C0\t0003\t0\t0\t600\t00000000\t0\t0\t0\n',
    'sys/class/net/wlp2s0/type': '1\n', 'sys/class/net/wlp2s0/wireless': null,
    'sys/class/net/eth0/type': '1\n', 'sys/class/net/eth0/device': null,
  });
  const iw = async (file) => (file === 'iw' ? 'Connected to 00:11:22:33:44:55 (on wlp2s0)\n\tSSID: Casa\n' : null);
  try {
    assert.deepEqual((await L.leggiLinux(vpnLinux, iw)).rete, { tipo: 'wifi', nome: 'Casa' });
    assert.deepEqual((await L.leggiLinux(cavoLinux, iw)).rete, { tipo: 'cavo', nome: null });
  } finally {
    togliCartella(vpnLinux);
    togliCartella(cavoLinux);
  }
});

test('Windows: profili vuoti e gestore che vede Internet, elenchi alla PowerShell 5.1 e Guid storti', () => {
  // Se i profili non dicono niente ma il gestore vede una connessione con Internet, non si dice offline.
  assert.deepEqual(L.reteDaWindows({ schede: [schedaWifi], profili: [], connessioni: [{ id: WIFI, internet: true, nome: 'Casa' }] }), { tipo: 'wifi', nome: 'Casa' });
  const r = L.reteDaWindows({
    schede: { value: [schedaWifi], Count: 1 },
    profili: { value: [{ id: `{${WIFI}}`, livello: 3, iana: 71 }, { id: 'eth0', livello: 3, iana: 6 }, null, 'x'], Count: 4 },
    connessioni: { value: [{ id: null, internet: true, nome: '  ' }], Count: 1 },
  });
  assert.deepEqual(r, { tipo: 'wifi', nome: null }, 'un nome vuoto non si inventa');
});

test('Windows: lo script raccoglie i fatti della rete, e un dato che non arriva non si porta via gli altri', () => {
  const s = L.SCRIPT_WINDOWS;
  for (const pezzo of ['GetConnectionProfiles', 'GetInternetConnectionProfile', 'NetworkAdapterId', 'IanaInterfaceType', 'GetNetworkConnectivityLevel', 'GetNetworkConnections', 'GetAdapterId']) {
    assert.ok(s.includes(pezzo), pezzo);
  }
  assert.match(s, /try \{ \$a = \(\[string\]\$c\.GetAdapterId\(\)\)[^\n]*\} catch \{\}/, 'il Guid illeggibile di una connessione non cancella la lettura');
  assert.match(s, /try \{ \$nome = \[string\]\$c\.GetNetwork\(\)\.GetName\(\) \} catch \{\}/);
  assert.match(s, /\(\$null -ne \$rete\.profili\) -or \(\$null -ne \$rete\.connessioni\)/, 'un elenco vuoto è una lettura (offline), non un dato mancante');
});

test('online lo decide Chromium: offline toglie tipo e nome, online tiene quello che la piattaforma sa', () => {
  const parti = { batteria: { livello: 5 }, rete: { tipo: 'wifi', nome: 'Casa' }, bluetooth: null };
  assert.deepEqual(L.componi(parti, false).rete, { online: false });
  assert.deepEqual(L.componi(parti, true).rete, { online: true, tipo: 'wifi', nome: 'Casa' });
  assert.deepEqual(L.componi({}, true).rete, { online: true, tipo: null, nome: null });
  assert.deepEqual(L.componi(parti, null).rete, { online: true, tipo: 'wifi', nome: 'Casa' });
  assert.equal(L.componi({}, null).rete, null);
});

test('ogni piattaforma ha il suo ramo, scritto intero', () => {
  const f = SORGENTE.slice(SORGENTE.indexOf('async function lettoreDiSistema'), SORGENTE.indexOf('function annuncia'));
  assert.match(f, /process\.platform === 'win32'/);
  assert.match(f, /process\.platform === 'darwin'/);
  assert.match(f, /\} else \{[\s\S]*leggiLinux/);
});

// Il monitor gira in un Node a parte, con la piattaforma e l'avviso del caricatore finti: qui il contenitore è Linux.
// Il tempo del figlio è finto e passa a passi di 10 ms: i giri, le letture e la validità dell'avviso si contano in tick,
// e una macchina carica non sposta niente (#1063).
function simula(corpo) {
  const MODULO = JSON.stringify(join(ROOT, 'src', 'main', 'services', 'statoSistema.js'));
  const codice = `
const { EventEmitter } = require('node:events');
const Module = require('node:module');
const { mock } = require('node:test');
mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: Date.now() });
const pm = new EventEmitter();
const vero = Module._load;
const BrowserWindow = { getAllWindows: () => globalThis.__finestre || [] };
Module._load = function (r, ...a) { return r === 'electron' ? { powerMonitor: pm, app: { on() {} }, net: { isOnline: () => true }, BrowserWindow } : vero.call(this, r, ...a); };
const svuota = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const attesa = async (ms) => {
  for (let fatto = 0; fatto < ms; fatto += 10) { await svuota(); mock.timers.tick(Math.min(10, ms - fatto)); }
  await svuota();
};
const storia = [];
const MODULO = ${MODULO};
const nota = (S) => storia.push(S.stato() && S.stato().batteria ? S.stato().batteria.collegata : null);
${corpo}`;
  return JSON.parse(execFileSync(process.execPath, ['-e', codice], { encoding: 'utf8', timeout: TETTO_ATTESA_MS }).trim().split('\n').pop());
}

test('staccando il caricatore la voce non torna «collegata» per una lettura fatta prima dell\'avviso (Windows e Mac)', () => {
  // Windows: l'avviso arriva subito, il PowerShell scrive la riga nuova al suo giro.
  const windows = simula(`
Object.defineProperty(process, 'platform', { value: 'win32' });
const cp = require('node:child_process');
const { PassThrough } = require('node:stream');
let figlio;
cp.spawn = () => { figlio = new EventEmitter(); figlio.stdout = new PassThrough(); figlio.kill = () => {}; return figlio; };
const S = require(MODULO);
const riga = (c) => JSON.stringify({ batteria: { livello: 100, inCarica: false, collegata: c }, rete: null, bluetooth: null }) + '\\n';
(async () => {
  S.richiedi();
  await attesa(50); figlio.stdout.write(riga(true)); await attesa(100);
  pm.emit('on-battery');
  for (let i = 0; i < 6; i++) { await attesa(100); nota(S); }
  figlio.stdout.write(riga(false)); await attesa(50); nota(S);
  pm.emit('on-ac'); await attesa(50); nota(S);
  console.log(JSON.stringify(storia)); process.exit(0);
})();`);
  assert.deepEqual(windows, [false, false, false, false, false, false, false, true]);
  // Mac: il caricatore si stacca mentre la lettura del giro è in corso.
  const mac = simula(`
Object.defineProperty(process, 'platform', { value: 'darwin' });
const cp = require('node:child_process');
let collegata = true;
cp.execFile = (file, args, opts, cb) => {
  const c = collegata;
  const out = file === 'pmset' ? "Now drawing from '" + (c ? 'AC Power' : 'Battery Power') + "'\\n -InternalBattery-0 (id=1)\\t100%; " + (c ? 'charged' : 'discharging') + "; 0:00 remaining present: true\\n" : '';
  setTimeout(() => cb(null, out), 400);
};
const S = require(MODULO);
(async () => {
  S.richiedi();
  await attesa(3100);
  collegata = false; pm.emit('on-battery');
  for (let i = 0; i < 6; i++) { await attesa(150); nota(S); }
  console.log(JSON.stringify(storia)); process.exit(0);
})();`);
  assert.deepEqual(mac, [false, false, false, false, false, false]);
});

// #2394.1 — il volume cambiato da Filo e l'avviso del caricatore ritoccano lo stato senza rileggere le radio: mentre il
// lettore riparte, il Bluetooth di prima della pausa resta «vecchio» finché non lo rilegge una lettura vera o un comando.
test('il volume cambiato da Filo e il caricatore non fanno passare per letta la radio di prima della pausa', () => {
  const esito = simula(`
const S = require(MODULO);
const pc = (bt) => ({ batteria: { livello: 50, inCarica: false, collegata: false }, rete: null, bluetooth: { acceso: bt, dispositivi: [] }, wifi: { acceso: true }, volume: { livello: 20, muto: false } });
(async () => {
  await S._perProve.usaLettore(async () => pc(false));
  S.richiedi();
  await attesa(50);
  // Il lettore ha dormito e riparte lento: la sua lettura resta in volo finché la prova non la libera.
  let libera = null;
  S._perProve.usaLettore(() => new Promise((r) => { libera = r; }));
  S._perProve.invecchia(5 * 60 * 1000);
  const vecchie = () => (S.stato().vecchio || []).join(',');
  const prima = vecchie();
  S.dopoComando({ volume: { livello: 40, muto: false } });
  const volume = [vecchie(), S.stato().volume.livello];
  pm.emit('on-ac');
  const caricatore = [vecchie(), S.stato().batteria.collegata, S.stato().bluetooth.acceso];
  S.dopoComando({ bluetooth: { acceso: true } });
  const comandoBt = vecchie();
  libera(pc(true));
  await attesa(50);
  const letto = vecchie();
  S.ferma();
  console.log(JSON.stringify({ prima, volume, caricatore, comandoBt, letto })); process.exit(0);
})();`);
  assert.deepEqual(esito, {
    prima: 'bluetooth,wifi',
    volume: ['bluetooth,wifi', 40],
    caricatore: ['bluetooth,wifi', true, false],
    comandoBt: 'wifi',
    letto: '',
  });
});

// #1561.1 (D-176) — a home chiusa il Bluetooth si legge solo leggendo: ogni dieci minuti, alla corrente come a batteria.
test('a home chiusa la lettura intera passa ogni dieci minuti, alla corrente e a batteria, su ogni sistema', () => {
  assert.equal(L.GUARDIA_PERIODICA_MS, 10 * 60 * 1000);
  assert.equal(L.guardiaPeriodica(10 * 60 * 1000, 0), true);
  assert.equal(L.guardiaPeriodica(20 * 60 * 1000 - 1, 10 * 60 * 1000), false);
  // Con una home in vista la stessa regola legge ogni minuto (#873.1, #1696.1).
  assert.equal(L.LETTURA_RADA_MS, 60 * 1000);
  assert.equal(L.guardiaPeriodica(60 * 1000, 0, { homeInVista: true }), true);
  assert.equal(L.guardiaPeriodica(60 * 1000 - 1, 0, { homeInVista: true }), false);
  // Al minuto solo con una batteria da mostrare che il file non dà già: un fisso resta ai dieci minuti (#1696.2).
  const bat = { livello: 40, inCarica: false, collegata: false };
  assert.equal(L.letturaRada(true, bat, null), true);
  assert.equal(L.letturaRada(true, null, null), false, 'un fisso senza batteria');
  assert.equal(L.letturaRada(true, { livello: null }, null), false, 'una batteria senza livello');
  assert.equal(L.letturaRada(true, bat, bat), false, 'Linux la legge dal file');
  assert.equal(L.letturaRada(false, bat, null), false, 'nessuna home in vista');
  assert.doesNotMatch(SORGENTE, /isOnBatteryPower/, 'la lettura di guardia non guarda più l\'alimentazione');
  for (const piattaforma of ['win32', 'darwin', 'linux']) {
    for (const batteria of [false, true]) {
      const esito = simula(`
Object.defineProperty(process, 'platform', { value: ${JSON.stringify(piattaforma)} });
pm.isOnBatteryPower = () => ${batteria};
const sistemi = [];
const caricaVero = Module._load;
Module._load = function (r, ...a) {
  if (/[\\\\/]accaduti$/.test(r)) return { sistema: (p, n) => sistemi.push({ ora: Date.now(), dispositivi: n.bluetooth && n.bluetooth.dispositivi }) };
  return caricaVero.call(this, r, ...a);
};
const S = require(MODULO);
let dispositivi = [];
let letture = 0;
const avanza = async (ms) => { for (let fatto = 0; fatto < ms; fatto += 30000) { await svuota(); mock.timers.tick(30000); } await svuota(); };
(async () => {
  await S._perProve.usaLettore(async () => { letture += 1; return { batteria: { livello: 80, collegata: ${!batteria}, inCarica: false }, rete: { online: true }, bluetooth: { acceso: true, dispositivi: dispositivi.slice() } }; });
  S._perProve.batteriaDaFile(() => null);
  S._perProve.sorveglianza(true);
  S.sorveglia();
  const inizio = Date.now();
  await avanza(3 * 60 * 1000);
  dispositivi = ['Cuffie'];
  const primaDelControllo = letture;
  await avanza(8 * 60 * 1000);
  console.log(JSON.stringify({ primaDelControllo, letture, sistemi: sistemi.map((s) => ({ dopo: s.ora - inizio, dispositivi: s.dispositivi })) }));
  process.exit(0);
})();`);
      const caso = `${piattaforma}, ${batteria ? 'a batteria' : 'alla corrente'}`;
      assert.equal(esito.primaDelControllo, 1, `${caso}: prima dei dieci minuti nessuna lettura in più`);
      assert.equal(esito.letture, 2, `${caso}: una lettura intera ai dieci minuti`);
      assert.equal(esito.sistemi.length, 1, `${caso}: il collegamento entra nel filo una volta`);
      assert.deepEqual(esito.sistemi[0].dispositivi, ['Cuffie']);
      // Entra con l'ora del controllo, non con quella di un ritorno della home che non c'è stato.
      assert.ok(esito.sistemi[0].dopo >= 10 * 60 * 1000 && esito.sistemi[0].dopo <= 10 * 60 * 1000 + 30000, `${caso}: entrato a ${esito.sistemi[0].dopo} ms`);
    }
  }
});

// #1696.1 — l'utente fermo davanti alla home vede la batteria anche in carica (Windows e Mac non hanno un file da
// leggere), e a decidere quando leggere è la sola sorveglianza: l'attesa del suo ritorno non legge.
test('home in vista e utente fermo: una lettura al minuto, a batteria e in carica; senza home in vista no', () => {
  for (const piattaforma of ['win32', 'darwin']) {
    for (const collegata of [false, true]) {
      for (const inVista of [true, false]) {
        const esito = simula(`
Object.defineProperty(process, 'platform', { value: ${JSON.stringify(piattaforma)} });
globalThis.__finestre = [{ isDestroyed: () => false, _filoTabs: { tabs: [{ id: 1, view: { webContents: { id: 7 } } }], inVista: () => ${inVista} } }];
const S = require(MODULO);
let letture = 0;
let livello = 40;
(async () => {
  await S._perProve.usaLettore(async () => { letture += 1; return { batteria: { livello, collegata: ${collegata}, inCarica: ${collegata} }, rete: { online: true }, bluetooth: null }; });
  S._perProve.batteriaDaFile(() => null);
  S._perProve.sorveglianza(true);
  S.sorveglia();
  S._perProve.inattivita('idle');
  S.richiedi({ chi: { id: 7, once() {} } });
  const prima = letture;
  livello = 75;
  for (let i = 0; i < 10; i++) await attesa(30000);
  console.log(JSON.stringify({ letture: letture - prima, livello: S.stato().batteria.livello, attivo: S._perProve.attivo() }));
  process.exit(0);
})();`);
        const caso = `${piattaforma}, ${collegata ? 'in carica' : 'a batteria'}, home ${inVista ? 'in vista' : 'dietro'}`;
        if (inVista) {
          assert.ok(esito.letture >= 4 && esito.letture <= 5, `${caso}: ${esito.letture} letture in cinque minuti`);
          assert.equal(esito.livello, 75, `${caso}: il livello resta quello di quando l'utente si è fermato`);
        } else assert.equal(esito.letture, 0, `${caso}: ${esito.letture} letture senza nessuno che guarda`);
        assert.equal(esito.attivo, false, `${caso}: il lettore resta addormentato`);
      }
    }
  }
});

test('con un adattatore virtuale Chromium dice online a rete giù: la sorveglianza rilegge poche volte, non ogni 30 secondi', () => {
  const g = { visto: null, riletture: 0 };
  const giri = Array.from({ length: 120 }, () => L.reteDaRileggere(g, true, false));
  assert.equal(giri.filter(Boolean).length, L.RILETTURE_RETE, 'un\'ora di rete giù rilegge il sistema a ogni giro');
  // Chromium che cambia idea è un fatto nuovo: si rilegge di nuovo, e quando i due sono d'accordo no.
  assert.equal(L.reteDaRileggere(g, false, true), true);
  assert.equal(L.reteDaRileggere(g, false, false), false);
  assert.equal(L.reteDaRileggere(g, null, false), false);
});

// #1302: il riscaldamento a tempo della home (una bozza lasciata lì) non sveglia il lettore con l'utente via da minuti;
// un gesto vero (un tasto, il ritorno alla finestra) sì, anche dopo una pausa lunga.
test('il riscaldamento a tempo non legge con l\'utente assente; un gesto per la chat sì', () => {
  const esito = simula(`
const S = require(MODULO);
let letture = 0;
(async () => {
  await S._perProve.usaLettore(async () => { letture += 1; return { batteria: null, rete: null, bluetooth: null }; });
  const prima = letture;
  S._perProve.inattivita('idle');
  S.richiedi({ unaVolta: true, riscalda: true });
  await attesa(S._perProve.GIRO_MS * 2);
  const assente = { letture: letture - prima, attivo: S._perProve.attivo() };
  S.richiedi({ unaVolta: true });
  await attesa(50);
  const gesto = letture - prima;
  S.ferma();
  S._perProve.inattivita('active');
  S.richiedi({ unaVolta: true, riscalda: true });
  await attesa(50);
  const presente = letture - prima - gesto;
  S.ferma();
  console.log(JSON.stringify({ assente, gesto, presente })); process.exit(0);
})();`);
  assert.deepEqual(esito.assente, { letture: 0, attivo: false });
  assert.ok(esito.gesto >= 1, 'un gesto per la chat legge comunque');
  assert.ok(esito.presente >= 1, 'con l\'utente presente il riscaldamento legge');
});
