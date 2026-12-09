// Verifica #3013, giro 1: con «Installa gli aggiornamenti da solo» spento l'utente ha premuto «Installa», la versione è
// pronta; un controllo a Filo aperto trova una versione più nuova. Deve restare una carta sola, della più nuova, e
// la più nuova deve arrivare (scaricata, o scaricata al suo «Installa»). Logica del main, senza aprire Filo.

import { test, expect } from '@playwright/test';
import { mock } from 'node:test';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
const U = require(join(ROOT, 'src', 'main', 'updater.js'));

const ORA = 3600 * 1000;
const lascia = () => new Promise((r) => setImmediate(r));
async function scorri(ms) {
  for (let i = 0; i < 20; i++) await lascia();
  mock.timers.tick(ms);
  for (let i = 0; i < 20; i++) await lascia();
}

test('r1 versione pronta dopo «Installa», un controllo a Filo aperto ne trova una più nuova: una carta sola, e la più nuova arriva', async () => {
  const notifiche = [];
  globalThis.SN_FILO_MEMORY = {
    listNotifications: async ({ includeDismissed = false } = {}) => notifiche.filter((n) => includeDismissed || !n.dismissed),
    addNotification: async (n) => { const e = { ...n, id: String(notifiche.length + 1), dismissed: false }; notifiche.unshift(e); return e; },
    dismissNotification: async (id) => { const n = notifiche.find((x) => x.id === id); if (n) n.dismissed = true; return notifiche; },
    setNotificationText: async () => false,
  };
  const archivio = new Map();
  globalThis.SN_STORAGE = { getRaw: async (k, d) => (archivio.has(k) ? archivio.get(k) : d), setRaw: async (k, v) => { archivio.set(k, v); } };

  const dati = cartellaTemporanea('filo-ver3013-dati-');
  const cache = join(cartellaTemporanea('filo-ver3013-cache-'), 'pending');
  mkdirSync(cache, { recursive: true });
  const installatore = join(cache, 'Filo-Setup.exe');
  writeFileSync(installatore, 'MZ installatore finto 0.2.234');
  const sha = createHash('sha512').update('MZ installatore finto 0.2.234').digest('base64');
  writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512: sha, isAdminRightsRequired: false }));

  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  try {
    const prova = U.perProva({ piattaforma: 'win32', versione: '0.2.233', cartella: dati, avvisoVero: false });
    prova.finto.removeAllListeners();
    prova.registro.risposta = { evento: 'update-available', dati: { version: '0.2.234', tag: 'v0.2.234' } };
    U.avviaAggiornatore(prova.finto, { automatici: false, chiesta: null, annuncia: () => {} });
    await scorri(50);

    // L'utente preme «Installa» sulla carta della 0.2.234: si scarica e diventa pronta.
    await U.installaAggiornamento();
    await scorri(50);
    expect(prova.registro.scaricamenti).toBe(1);
    prova.finto.emit('update-downloaded', { version: '0.2.234', downloadedFile: installatore });
    await scorri(50);
    const carte = () => notifiche.filter((n) => !n.dismissed && ['aggiornamento-pronto', 'aggiornamento-disponibile'].includes(n.action?.tipo));
    expect(carte().map((n) => `${n.action.tipo} ${n.action.versione}`)).toEqual(['aggiornamento-pronto 0.2.234']);

    // Esce la 0.2.235; Filo resta aperto e passa il giro del controllo.
    prova.registro.risposta = { evento: 'update-available', dati: { version: '0.2.235', tag: 'v0.2.235' } };
    await scorri(3 * ORA + 11 * 60 * 1000);
    await scorri(50);
    expect(prova.registro.controlli, 'il controllo a Filo aperto non è ripartito').toBeGreaterThanOrEqual(2);

    // L'«Installa» dell'utente non si perde: senza, alla riapertura la 0.2.234 della carta pronta non si installa.
    expect.soft(archivio.get('filo_aggiornamento_chiesto'), 'il controllo ha cancellato l\'«Installa» dell\'utente').toBeTruthy();
    expect.soft(carte().map((n) => `${n.action.tipo} ${n.action.versione}`), 'due carte, o la carta non parla della più nuova')
      .toEqual([expect.stringMatching(/ 0\.2\.235$/)]);
    // «Installa» sulla carta della più nuova (se non sta già scaricando da sé) deve scaricarla.
    await U.installaAggiornamento();
    await scorri(50);
    expect(prova.registro.scaricamenti, 'la 0.2.235 non si scarica, nemmeno con «Installa»').toBe(2);
  } finally {
    mock.timers.reset();
  }
});

test.skip('esplora automatici accesi', async () => {
  const notifiche = [];
  globalThis.SN_FILO_MEMORY = {
    listNotifications: async ({ includeDismissed = false } = {}) => notifiche.filter((n) => includeDismissed || !n.dismissed),
    addNotification: async (n) => { const e = { ...n, id: String(notifiche.length + 1), dismissed: false }; notifiche.unshift(e); return e; },
    dismissNotification: async (id) => { const n = notifiche.find((x) => x.id === id); if (n) n.dismissed = true; return notifiche; },
    setNotificationText: async () => false,
  };
  globalThis.SN_STORAGE = { getRaw: async (k, d) => d, setRaw: async () => {} };
  const dati = cartellaTemporanea('filo-ver3013-dati-');
  const cache = join(cartellaTemporanea('filo-ver3013-cache-'), 'pending');
  mkdirSync(cache, { recursive: true });
  const installatore = join(cache, 'Filo-Setup.exe');
  writeFileSync(installatore, 'MZ x');
  writeFileSync(join(cache, 'update-info.json'), JSON.stringify({ fileName: 'Filo-Setup.exe', sha512: createHash('sha512').update('MZ x').digest('base64') }));
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() });
  try {
    const prova = U.perProva({ piattaforma: 'win32', versione: '0.2.233', cartella: dati, avvisoVero: false });
    prova.finto.removeAllListeners();
    prova.registro.risposta = { evento: 'update-available', dati: { version: '0.2.234', tag: 'v0.2.234' } };
    U.avviaAggiornatore(prova.finto, { automatici: true, chiesta: null, annuncia: () => {} });
    await scorri(50);
    prova.finto.emit('update-downloaded', { version: '0.2.234', downloadedFile: installatore });
    await scorri(50);
    // giro che fallisce: niente carta d'errore
    prova.registro.risposta = { evento: 'error', dati: new Error('net::ERR_INTERNET_DISCONNECTED') };
    const origCheck = prova.finto.checkForUpdates;
    prova.finto.checkForUpdates = async () => { prova.finto.emit('checking-for-update'); return origCheck(); };
    await scorri(3 * ORA + 11 * 60 * 1000);
    await scorri(50);
    const dopoErrore = JSON.stringify(notifiche.filter((n) => !n.dismissed).map((n) => n.action));
    prova.registro.risposta = { evento: 'update-available', dati: { version: '0.2.235', tag: 'v0.2.235' } };
    await scorri(3 * ORA + 11 * 60 * 1000);
    await scorri(50);
    const scaricamentiDopoGiro = prova.registro.scaricamenti;
    // risveglio subito dopo: non deve ricontrollare
    const c0 = prova.registro.controlli;
    U.alRisveglio();
    await scorri(31 * 1000);
    const c1 = prova.registro.controlli;
    prova.finto.emit('update-downloaded', { version: '0.2.235', downloadedFile: installatore });
    await scorri(50);
    expect(JSON.stringify({ dopoErrore, scaricamentiDopoGiro, c0, c1, carte: notifiche.filter((n) => !n.dismissed).map((n) => n.action), stato: await U.statoAggiornamento() })).toBe('');
  } finally {
    mock.timers.reset();
  }
});
