// Le misure della rete in uso (#4309): il router e Internet rispondono, in quanto, quanti byte arrivano, e se qualcuno
// sta usando il microfono. Una sonda apre una connessione e la chiude senza mandare niente: circa 400 byte. Nessun
// permesso e nessun PowerShell: dove il sistema non scrive il dato in un file, un programma suo da pochi millisecondi.
'use strict';

const net = require('node:net');
const dns = require('node:dns');
const os = require('node:os');
const fs = require('node:fs');
const { execFile } = require('node:child_process');

const TEMPO_MS = 2000;
// Indirizzi di aziende diverse, che rispondono da vicino ovunque: se tacciono tutti, è Internet che manca.
const INTERNET = ['1.1.1.1', '8.8.8.8', '9.9.9.9'];
const PORTE_ROUTER = [53, 80, 443];
// I nomi degli stessi: una pagina si apre solo se il server dei nomi della rete li trova.
const NOMI = ['one.one.one.one', 'dns.google', 'dns.quad9.net'];

function esegui(file, args, ms = 4000) {
  return new Promise((ok) => {
    execFile(file, args, { timeout: ms, windowsHide: true, maxBuffer: 1024 * 1024, encoding: 'utf8' }, (e, out) => ok(e && !out ? '' : String(out || '')));
  });
}
const leggi = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (_) { return ''; } };

// { ok, ms }: `ms` null se la porta è chiusa. Un rifiuto è comunque una risposta di chi c'è, ma Windows lo dice tardi.
function tocca(host, port, ms = TEMPO_MS) {
  return new Promise((fine) => {
    const t0 = performance.now();
    const s = net.connect({ host, port });
    let detto = false;
    const di = (r) => { if (detto) return; detto = true; clearTimeout(t); s.destroy(); fine(r); };
    const t = setTimeout(() => di({ ok: false, ms: null }), ms);
    s.once('connect', () => di({ ok: true, ms: performance.now() - t0 }));
    s.once('error', (e) => di({ ok: e.code === 'ECONNREFUSED' || e.code === 'ECONNRESET', ms: null }));
  });
}
const internet = (quanti = INTERNET.length, da = 0) => Promise.all(Array.from({ length: quanti }, (_, i) => tocca(INTERNET[(da + i) % INTERNET.length], 443)));

// Il server dei nomi che usa il computer risponde, anche solo «non esiste». Uno nuovo a ogni domanda: la rete può essere
// cambiata, e così non risponde la memoria del computer.
let giroNomi = 0;
async function nomi(server = null) {
  const r = new dns.promises.Resolver({ timeout: TEMPO_MS, tries: 1 });
  if (server) r.setServers(server);
  try { await r.resolve4(NOMI[giroNomi++ % NOMI.length]); return true; } catch (e) { return ['ENOTFOUND', 'ENODATA'].includes(e && e.code); }
}

// La porta a cui il router ha già risposto basta da sola; senza, la prima risposta di una delle solite.
async function router(ip, porta = null) {
  const porte = porta ? [porta] : PORTE_ROUTER;
  return new Promise((fine) => {
    let restano = porte.length;
    for (const p of porte) {
      tocca(ip, p).then((r) => {
        restano -= 1;
        if (r.ok) fine({ ...r, porta: p });
        else if (!restano) fine({ ok: false, ms: null });
      });
    }
  });
}

// ── Chi è il router ──

const esaIp = (h) => (/^[0-9A-F]{8}$/i.test(h) ? h.match(/../g).reverse().map((x) => parseInt(x, 16)).join('.') : '');
const IP = /^\d{1,3}(\.\d{1,3}){3}$/;
function daRouteLinux(testo) {
  const vie = testo.split('\n').slice(1).map((r) => r.trim().split(/\s+/)).filter((c) => c.length > 7 && c[1] === '00000000' && c[2] !== '00000000')
    .sort((a, b) => Number(a[6]) - Number(b[6]));
  return vie.length ? esaIp(vie[0][2]) : '';
}
// route print -4: rete, maschera, router, interfaccia, metrica. Vale la via di metrica più bassa.
function daRoutePrint(testo) {
  const vie = testo.split('\n').map((r) => r.trim().split(/\s+/)).filter((c) => c[0] === '0.0.0.0' && c[1] === '0.0.0.0' && IP.test(c[2])).sort((a, b) => Number(a[4]) - Number(b[4]));
  return vie.length ? vie[0][2] : '';
}
const daRouteMac = (testo) => { const m = /gateway:\s*(\d{1,3}(?:\.\d{1,3}){3})/.exec(testo); return m ? m[1] : ''; };
// L'indirizzo fisico, da /proc/net/arp o da `arp -a` (trattini su Windows, zeri tolti su Mac).
function fisicoDa(testo, ip) {
  const riga = testo.split('\n').find((r) => r.split(/[\s()]+/).includes(ip));
  const m = riga && /\b([0-9a-f]{1,2}(?:[:-][0-9a-f]{1,2}){5})\b/i.exec(riga);
  const mac = m ? m[1].split(/[:-]/).map((x) => x.padStart(2, '0').toLowerCase()).join(':') : '';
  return mac === '00:00:00:00:00:00' ? '' : mac;
}
async function trovaRouter(piattaforma = process.platform) {
  const ip = piattaforma === 'linux' ? daRouteLinux(leggi('/proc/net/route'))
    : piattaforma === 'win32' ? daRoutePrint(await esegui('route.exe', ['print', '-4', '0.0.0.0']))
      : daRouteMac(await esegui('/sbin/route', ['-n', 'get', 'default']));
  return IP.test(ip) ? ip : '';
}
async function fisico(ip, piattaforma = process.platform) {
  if (!IP.test(ip)) return '';
  return fisicoDa(piattaforma === 'linux' ? leggi('/proc/net/arp') : await esegui(piattaforma === 'win32' ? 'arp.exe' : '/usr/sbin/arp', piattaforma === 'win32' ? ['-a', ip] : ['-n', ip]), ip);
}

// ── Il traffico ──

const daDevLinux = (testo) => {
  let somma = null;
  for (const r of testo.split('\n')) {
    const m = /^\s*(wl[^:]*|ww[^:]*):\s*(\d+)/.exec(r);
    if (m) somma = (somma || 0) + Number(m[2]);
  }
  return somma;
};
// netstat -e: la prima riga con due numeri è quella dei byte, in qualunque lingua.
const daNetstat = (testo) => { const m = /^\D*?\s(\d{2,})\s+(\d{2,})\s*$/m.exec(testo); return m ? Number(m[1]) : null; };
// netstat -ibn su Mac: una riga «<Link#…>» per scheda; i byte ricevuti sono il quintultimo campo.
const daNetstatMac = (testo) => {
  let somma = null;
  for (const r of testo.split('\n')) {
    const c = r.trim().split(/\s+/);
    if (/^en\d/.test(c[0]) && /<Link#/.test(r) && /^\d+$/.test(c[c.length - 5])) somma = (somma || 0) + Number(c[c.length - 5]);
  }
  return somma;
};
/** I byte ricevuti dall'accensione, o null. Solo su Linux non costa un processo. */
async function byteRicevuti(piattaforma = process.platform) {
  if (piattaforma === 'linux') return daDevLinux(leggi('/proc/net/dev'));
  return piattaforma === 'win32' ? daNetstat(await esegui('netstat.exe', ['-e'])) : daNetstatMac(await esegui('/usr/sbin/netstat', ['-ibn']));
}

// Linux scrive da sé il segnale della rete in uso (qualità su 70): altrove lo dà solo l'elenco delle reti.
function segnaleLinux(testo = leggi('/proc/net/wireless')) {
  const m = /^\s*\S+:\s+\S+\s+(\d+)\./m.exec(testo);
  return m ? Math.min(100, Math.round((Number(m[1]) / 70) * 100)) : null;
}

// ── Il microfono ──

// Ogni programma che sta registrando ha LastUsedTimeStop a zero. Uno finito di colpo ci resta per sempre: come prima di un
// riavvio (riavvioPc/sistema.js, «ascolta»), vale solo se c'è ancora. Il suo percorso è il nome della chiave, coi «#».
const MIC_WINDOWS = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone';
function inAscolto(testo) {
  const out = [];
  for (const pezzo of testo.split(/^(?=HKEY_)/m)) {
    const val = (k) => { const m = new RegExp(`${k}\\s+REG_QWORD\\s+0x([0-9a-f]+)`, 'i').exec(pezzo); return m ? m[1] : null; };
    const inizio = val('LastUsedTimeStart');
    if (/^0+$/.test(val('LastUsedTimeStop') || '') && inizio && !/^0+$/.test(inizio)) out.push(pezzo.split(/\r?\n/)[0].trim().split('\\').pop());
  }
  return out;
}
// Di un'app dello Store non si sa il programma, e senza l'elenco dei processi non si sa niente: nel dubbio è una chiamata.
const ascolta = (chi, processi) => chi.some((n) => !n.includes('#') || !processi || processi.toLowerCase().includes(`"${n.split('#').pop().toLowerCase()}"`));
async function micWindows() {
  const chi = inAscolto(await esegui('reg.exe', ['query', MIC_WINDOWS, '/s']));
  return chi.length > 0 && ascolta(chi, await esegui('tasklist.exe', ['/fo', 'csv', '/nh']));
}
function micLinux() {
  try {
    for (const c of fs.readdirSync('/proc/asound')) {
      if (!/^card\d+$/.test(c)) continue;
      for (const p of fs.readdirSync(`/proc/asound/${c}`)) {
        if (/^pcm\d+c$/.test(p) && /state: RUNNING/.test(leggi(`/proc/asound/${c}/${p}/sub0/status`))) return true;
      }
    }
  } catch (_) {}
  return false;
}
async function microfono(piattaforma = process.platform) {
  if (piattaforma === 'linux') return micLinux();
  if (piattaforma === 'win32') return micWindows();
  return /audio-in/.test(await esegui('/usr/bin/pmset', ['-g', 'assertions']));
}

// ── Il permesso della posizione ──

// Windows la chiede a chi legge le reti in vista solo dalla 24H2, e solo se non è già permessa ai programmi.
const SENZA_POSIZIONE_FINO_A = 26100;
const POSIZIONE = ['HKLM', 'HKCU'].map((r) => `${r}\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\location`);
const permessa = (testo) => /^\s*Value\s+REG_SZ\s+Allow\s*$/im.test(testo);
async function posizioneLibera(piattaforma = process.platform, versione = os.release()) {
  if (piattaforma !== 'win32') return false;
  if (Number(versione.split('.')[2]) < SENZA_POSIZIONE_FINO_A) return true;
  const chiavi = [...POSIZIONE, `${POSIZIONE[1]}\\NonPackaged`];
  return (await Promise.all(chiavi.map((k) => esegui('reg.exe', ['query', k, '/v', 'Value'])))).every(permessa);
}

// ── Le schede di rete, senza processi ──

// Una VPN prende lei la strada verso Internet: se tace, un'altra rete Wi-Fi non c'entra. Tailscale e simili portano solo
// verso i computer dell'utente.
const DI_VPN = /^(tun|tap|wg|ppp|utun|ipsec|nordlynx|proton|mullvad)|vpn|wireguard/i;
function schede(interfacce = os.networkInterfaces()) {
  const su = Object.entries(interfacce).flatMap(([n, l]) => (l || []).filter((a) => !a.internal && (a.family === 'IPv4' || a.family === 4)).map((a) => ({ n, ip: a.address })));
  return { firma: su.map((x) => `${x.n}=${x.ip}`).sort().join(' '), vpn: su.some((x) => DI_VPN.test(x.n)) };
}

module.exports = {
  INTERNET, tocca, internet, nomi, inAscolto, ascolta, permessa, posizioneLibera, router, trovaRouter, fisico, byteRicevuti, segnaleLinux, microfono, schede,
  daRouteLinux, daRoutePrint, daRouteMac, fisicoDa, daNetstat, daNetstatMac, daDevLinux,
};
