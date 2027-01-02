// Il cambio automatico della rete Wi-Fi (#4309) sul computer vero: da dove reteMigliore.js prende le letture, il suo giro,
// e la porta per chi lo mostra o lo comanda. Nelle prove `avvia({ computer })` riceve un computer finto.
'use strict';

const { creaRegia } = require('./reteMigliore');
const Sonde = require('./reteSonde');

const electron = () => require('electron');
const R = () => globalThis.SN_RETE_MIGLIORE;
const Sistema = () => globalThis.SN_SISTEMA_MAIN;
const Reti = () => require('./retiWifi');
const Wifi = () => require('./wifiSistema');
const Comandi = () => require('./comandiSistema');

const CHIAVE = 'storicoReti';
// Il giro si riguarda almeno ogni tanto: un cambio chiesto dall'utente non aspetta il passo già fissato.
const GIRO_MIN_MS = 500;
const GIRO_MAX_MS = 3000;
// Il sistema sa il nome della rete nuova qualche secondo dopo il collegamento.
const RILEGGI_MS = [1500, 6000];
// Due conti dei byte più lontani di così non dicono la velocità di adesso.
const TRAFFICO_VALE_MS = 15_000;

function schedeVive() {
  const out = [];
  try {
    for (const w of electron().BrowserWindow.getAllWindows()) {
      for (const t of (!w.isDestroyed() && w._filoTabs && w._filoTabs.tabs) || []) {
        const wc = t.view && t.view.webContents;
        if (wc && !wc.isDestroyed()) out.push(wc);
      }
    }
  } catch (_) {}
  return out;
}
const inArrivo = () => [...require('./downloads')._records.values()].filter((r) => r.state === 'progressing' && !r.paused && /^https?:/i.test(String(r.url || '')));

function computerVero() {
  const porte = new Map();
  let conto = null;
  const fermi = new Map();
  const rileggi = () => Sistema().letturaDiGuardia().catch(() => {});
  return {
    ora: () => Date.now(),
    // Chi guarda un film non tocca niente, ma la rete gli serve.
    presente: () => Sistema().utenteCe() || inArrivo().length > 0 || schedeVive().some((wc) => wc.isCurrentlyAudible()),
    rete() {
      const s = Sistema().stato();
      return s && s.rete ? { ...s.rete, wifiSpento: !!(s.wifi && s.wifi.acceso === false) } : null;
    },
    letto: () => (Sistema().stato() || {}).letto || 0,
    rileggi,
    schede: () => Sonde.schede(),
    async router(ip) {
      const r = await Sonde.router(ip, porte.get(ip) || null);
      if (r.ok) porte.set(ip, r.porta); else porte.delete(ip);
      return r;
    },
    async trovaRouter() {
      const ip = await Sonde.trovaRouter();
      return ip ? { ip, fisico: await Sonde.fisico(ip) } : null;
    },
    internet: (n, da) => Sonde.internet(n, da),
    nomi: () => Sonde.nomi(),
    async web() {
      try {
        await electron().net.fetch(Wifi().PROVA_PORTALE, { redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(4000) });
        return { ok: true, ms: null };
      } catch (_) { return { ok: false, ms: null }; }
    },
    // Fuori da Linux contare i byte costa un processo: solo quando serve, o quando qualcosa si muove dentro Filo.
    async traffico(serve) {
      if (!serve && process.platform !== 'linux' && !inArrivo().length && !schedeVive().some((wc) => wc.isLoading() || wc.isCurrentlyAudible())) { conto = null; return null; }
      const byte = await Sonde.byteRicevuti();
      const ora = Date.now();
      const prima = conto;
      conto = byte === null ? null : { byte, ora };
      if (!prima || !conto || byte < prima.byte || ora - prima.ora > TRAFFICO_VALE_MS || ora === prima.ora) return null;
      return ((byte - prima.byte) * 1000) / (ora - prima.ora);
    },
    segnale: () => (process.platform === 'linux' ? Sonde.segnaleLinux() : null),
    microfono: () => Sonde.microfono(),
    // Uno scaricamento che ricomincerebbe da zero e che va avanti: fermo, non ha niente da perdere.
    scaricoDaCapo() {
      let si = false;
      const visti = new Set();
      for (const r of inArrivo()) {
        if (r.canResume) continue;
        visti.add(r.id);
        const byte = Number(r.receivedBytes) || 0;
        const f = fermi.get(r.id);
        if (!f || f.byte !== byte) { fermi.set(r.id, { byte, ora: Date.now() }); if (byte) si = true; } else if (byte && Date.now() - f.ora < 10_000) si = true;
      }
      for (const id of fermi.keys()) if (!visti.has(id)) fermi.delete(id);
      return si;
    },
    async elenco() {
      if (!(await possibile()) || (await daPermettere())) return null;
      const r = await Comandi().comanda({ cosa: 'wifi', elenca: true });
      return r && r.ok ? [...r.elenco, ...(r.nuove || [])] : null;
    },
    consumo: () => Comandi().retiAConsumo(),
    portale: () => Wifi().cercaPortale({ attesaMs: 0 }),
    async collega(nome, voce, vale) {
      const r = await Comandi().passaARete(voce, vale);
      if (r.ok) for (const ms of RILEGGI_MS) setTimeout(rileggi, ms).unref?.();
      return r;
    },
    async impostazioni() {
      const s = await globalThis.SN_STORAGE.getSettings();
      return { cfg: R().normalizza(s && s.reteMigliore), escluse: (s && s.wifiEscluse) || {} };
    },
    carica: () => globalThis.SN_STORAGE.getRaw(CHIAVE, null),
    salva: (d) => globalThis.SN_STORAGE.setRaw(CHIAVE, d),
    // L'app Wi-Fi aperta vede la rete nuova: l'elenco si rilegge, non si ridisegna quello di prima.
    async cambiato() { rileggi(); await this.elenco(); Reti().avvisa(); },
    fraseCambiata: () => Reti().avvisa(),
  };
}

let regia = null;
let timer = null;
let agganciato = false;

function gira() {
  clearTimeout(timer);
  if (!regia) return;
  timer = setTimeout(async () => {
    const mia = regia;
    try { await mia.passo(); } catch (e) { console.warn('[Filo] rete migliore:', e && e.message ? e.message : e); }
    if (regia === mia) gira();
  }, Math.min(GIRO_MAX_MS, Math.max(GIRO_MIN_MS, regia.prossimo() - Date.now())));
  timer.unref?.();
}

function avvia({ computer = null } = {}) {
  ferma();
  regia = creaRegia(computer || computerVero());
  regia.carica().catch(() => {});
  if (!computer) {
    // Senza una home aperta nessuno ha ancora letto a quale rete si è collegati.
    setTimeout(() => { if (!Sistema().stato()) Sistema().letturaDiGuardia().catch(() => {}); }, 6000).unref?.();
    if (!agganciato) {
      agganciato = true;
      electron().powerMonitor.on('resume', () => { if (regia) regia.svegliato(); });
    }
  }
  gira();
  return regia;
}
function ferma() {
  clearTimeout(timer);
  regia = null;
}
// L'ultimo istante di Filo: lo storico delle misure non ancora scritte.
function allUscita() {
  const d = regia && regia.daSalvare();
  ferma();
  if (d) { try { require('../shim/storage').setSync({ [CHIAVE]: d }); } catch (_) {} }
}

// Il cambio da solo si offre dove il sistema dice le reti in vista e quali sono a consumo (macOS no): altrove resta lo
// storico.
const possibile = async () => process.platform === 'win32' || (process.platform !== 'darwin' && Reti().viste());
// Leggere le reti in vista farebbe chiedere a Windows il permesso della posizione, o l'utente l'ha già negato: da solo
// Filo non lo chiede.
const daPermettere = async () => process.platform === 'win32' && !(await Reti().viste()) && !(await Sonde.posizioneLibera());

const api = { avvia, ferma, allUscita, possibile, daPermettere, regia: () => regia, senzaInternet: () => require('./reteMiglioreChat').senzaInternet(), CHIAVE };
globalThis.SN_RETE_MIGLIORE_MAIN = api;
module.exports = { ...api, computerVero };
