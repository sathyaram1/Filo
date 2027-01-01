// Ciò che gli avvisi al centro (#4306) chiedono al sistema oltre alle letture della home: la finestra in cui si lavora, se
// è a schermo intero, la carica dei dispositivi Bluetooth. Gli script di Windows e Mac stanno in batteriaSistema.js, con
// quelli della batteria; su Linux si legge da qui. Prove: tests/unit/avvisiCentroSistema.test.mjs.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { conX11, comando } = require('./batteriaSistema');
const { jsonDi, elencoPs } = require('./uscitaScript');

const AMBIENTE = { 'av-finestra': [], 'av-intero-finito': [], 'av-carica': ['INDIRIZZI'] };
const TEMPI_MS = { 'av-finestra': 4000, 'av-intero-finito': 130_000, 'av-carica': 12_000 };

const esadecimale = (ind) => String(ind || '').toUpperCase().replace(/[^0-9A-F]/g, '');
function parametri(nome, p) {
  if (nome !== 'av-carica') return {};
  const lista = (Array.isArray(p.indirizzi) ? p.indirizzi : []).map(esadecimale).filter((x) => x.length === 12);
  if (!lista.length) throw new Error('nessun indirizzo Bluetooth');
  return { INDIRIZZI: lista.join(',') };
}

// «x,y,larghezza,altezza[,1]» → { x, y, width, height, intero }, null se davanti non c'è una finestra.
function finestraDa(testo) {
  const n = String(testo || '').split(',').map(Number);
  if (n.length < 4 || n.some((x) => !Number.isFinite(x)) || n[2] <= 0 || n[3] <= 0) return null;
  return { x: n[0], y: n[1], width: n[2], height: n[3], intero: n[4] === 1 };
}

// Ogni voce del sistema è un servizio del dispositivo: la carica sta in uno solo. → Map(indirizzo di Filo → 0..100)
function caricheDa(voci, indirizzi) {
  const out = new Map();
  for (const v of Array.isArray(voci) ? voci : []) {
    const n = Number(v && v.c);
    if (!Number.isInteger(n) || n < 0 || n > 100) continue;
    const suo = indirizzi.find((i) => String(v.i || '').toUpperCase().includes(esadecimale(i)));
    if (suo) out.set(suo, n);
  }
  return out;
}

// La radio a cui è collegato un dispositivo è il suo «hci»: il computer ne ha quasi sempre una.
async function caricheLinux(indirizzi, { esegui = comando, radice = '/' } = {}) {
  const out = new Map();
  let radio = [];
  try { radio = fs.readdirSync(path.join(radice, 'sys/class/bluetooth')).filter((x) => /^hci\d+$/.test(x)); } catch (_) {}
  await Promise.all(indirizzi.flatMap((i) => radio.map(async (h) => {
    const r = await esegui('busctl', ['get-property', 'org.bluez', `/org/bluez/${h}/dev_${esadecimale(i).match(/../g).join('_')}`, 'org.bluez.Battery1', 'Percentage'], 3000);
    const m = r.ok && /^y (\d{1,3})\b/.exec(r.uscita);
    if (m && Number(m[1]) <= 100) out.set(i, Number(m[1]));
  })));
  return out;
}
// Chi è collegato adesso, senza processi: il kernel tiene una voce «hci0:11» per ogni collegamento aperto.
function collegamentiLinux(radice = '/') {
  try { return fs.readdirSync(path.join(radice, 'sys/class/bluetooth')).sort().join(' '); } catch (_) { return null; }
}

// Con Wayland nessuno dice qual è la finestra davanti: null, e vale lo schermo del puntatore.
async function finestraLinux({ esegui = comando, si = conX11() } = {}) {
  if (!si) return null;
  const id = (/0x[0-9a-f]+/i.exec((await esegui('xprop', ['-root', '_NET_ACTIVE_WINDOW'], 2000)).uscita || '') || [])[0];
  if (!id || Number(id) === 0) return null;
  const [stato, misure] = await Promise.all([esegui('xprop', ['-id', id, '_NET_WM_STATE'], 2000), esegui('xwininfo', ['-id', id], 2000)]);
  const campo = (re) => { const m = re.exec(misure.uscita || ''); return m ? m[1] : ''; };
  const f = finestraDa([campo(/Absolute upper-left X:\s*(-?\d+)/), campo(/Absolute upper-left Y:\s*(-?\d+)/), campo(/Width:\s*(\d+)/), campo(/Height:\s*(\d+)/)].join(','));
  return f && { ...f, intero: /FULLSCREEN/.test(stato.uscita || '') };
}

// Il computer vero. `esegui(comando, parametri)` è eseguiScript di comandiSistema.
function computer(esegui, piattaforma = process.platform) {
  const daScript = async (nome) => finestraDa((await esegui(nome, {})).primo('finestra'));
  return {
    finestra: () => (piattaforma === 'linux' ? finestraLinux() : daScript('av-finestra')),
    // Solo Windows sa aspettare in un processo solo; altrove chi chiama ricontrolla da sé.
    interoFinito: piattaforma === 'win32' ? () => daScript('av-intero-finito') : null,
    async cariche(indirizzi) {
      if (!indirizzi.length || piattaforma === 'darwin') return new Map();
      if (piattaforma === 'linux') return caricheLinux(indirizzi);
      return caricheDa(elencoPs(jsonDi((await esegui('av-carica', { indirizzi })).primo('voci'))), indirizzi);
    },
    collegamenti: () => (piattaforma === 'linux' ? collegamentiLinux() : null),
  };
}

module.exports = { AMBIENTE, TEMPI_MS, parametri, finestraDa, caricheDa, caricheLinux, collegamentiLinux, finestraLinux, computer };
