import { test, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-riavvio-');
process.env.FILO_USER_DATA = userData;
process.env.NODE_ENV = 'test';
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData, on() {} }, shell: { openPath: async () => '' }, safeStorage: { isEncryptionAvailable: () => false }, BrowserWindow: { getAllWindows: () => [] } };
  return origLoad.call(this, request, parent, isMain);
};
const Disco = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
globalThis.self = globalThis;
globalThis.chrome = { storage: { local: { get: Disco.get, set: Disco.set, remove: Disco.remove }, onChanged: { addListener() {} } }, runtime: { sendMessage: async () => null } };
const servizio = (n) => require(join(ROOT, 'src', 'main', 'services', `${n}.js`));
for (const n of ['loader', 'handlers']) servizio(n);
const Riavvio = servizio('riavvioPc/index');
const Azione = servizio('azioni/riavvio');
const St = globalThis.SN_STORAGE;
const Mem = globalThis.SN_FILO_MEMORY;
const MINUTO = 60 * 1000;
const ORA = 60 * MINUTO;

const finestra = (nome, altro = {}) => ({ h: `h-${nome}`, p: nome.length, exe: `C:\\Programmi\\${nome}.exe`, app: '', titolo: nome, nome, appesa: false, chiede: false, ...altro });
let c;
const stato = () => {
  c.letture += 1;
  return {
    aspetta: c.aspetta, quali: ['kb1'], installa: false, scade: null, finestre: c.finestre, copia: false, utenti: false, stampa: false, ascolta: false, corrente: true, password: false,
    misura: { ora: c.letture * MINUTO, rete: 0, processi: c.processi.map((x) => ({ ...x, b: x.b * c.letture })) }, ...c.stato,
  };
};
// Oggi vero, perché ciò che legge il modello si racconta da adesso.
const oggi = new Date();
const alle = (piu, ore, minuti = 0) => new Date(oggi.getFullYear(), oggi.getMonth(), oggi.getDate() + piu, ore, minuti).getTime();
beforeEach(async () => {
  c = {
    adesso: alle(0, 15), letture: 0, finestre: [], processi: [], stato: {}, aspetta: true, fermoS: 5, perse: [], schede: {}, suona: false, rit: { cartelle: [], recenti: [], vicino: [] },
    avviso: { intatto: true, toccato: false }, avvisi: 0, riavvii: 0, chiusi: [], davanti: [], riaperti: [], cartelle: [], salvati: 0, salva: true, unaVolta: false, notifiche: [], avviato: 0, bios: false, svegli: 0, male: 0,
  };
  await St.setRaw(Riavvio.CHIAVE, null);
  await Disco.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS]: [] });
  for (const n of await Mem.listNotifications()) await Mem.dismissNotification(n.id);
  await St.updateSettings({ riavvioPc: { acceso: true, minuti: 30, soloAvviso: false } });
  Riavvio._azzera();
});
Riavvio.imposta({
  adatto: () => true, aspetta: async () => ({ aspetta: c.aspetta, quali: ['kb1'] }), stato: async () => stato(), finestre: async () => ({ finestre: c.finestre, copia: false }),
  ritorno: async () => c.rit, esito: async () => ({ aspetta: false, male: c.male }), suona: async () => c.suona,
  chiudi: async (w) => { c.chiusi.push(...w.map((x) => x.nome)); c.finestre = []; return {}; }, davanti: async () => {},
  riavvia: async () => { c.riavvii += 1; return !c.fallisce; }, riapriUnaVolta: async (si) => { c.unaVolta = si; return true; }, riapri: async (g) => { c.riaperti.push(g); c.finestre = [...c.finestre, finestra(g.nome, { exe: g.exe })]; return true; },
  apriCartella: async () => true, vicino: (_v, p) => p.map((x) => ({ nome: x.e, exe: x.e })), icona: async () => '',
  perse: async () => c.perse, comeEra: async () => null, filo: () => ({ incognito: 0, suona: false, ascolta: false, ...c.schede }), quanteSchede: () => 3, salva: async () => { c.salvati += 1; return c.salva; }, bios: async () => c.bios,
  avviso: async () => { c.avvisi += 1; return { intatto: c.avviso.intatto, toccato: () => c.avviso.toccato, chiudi() {} }; },
  fermoS: () => c.fermoS, avviato: () => c.avviato, adesso: () => c.adesso, pausa: async (ms) => { c.adesso += ms; }, sveglio: () => { c.svegli += 1; return () => { c.svegli -= 1; }; }, annuncia: () => {}, notifica: (t) => c.notifiche.push(t),
});
async function giri(n = 6) { for (let i = 0; i < n; i++) { await Riavvio.giro(); c.adesso += MINUTO; } }
const carta = async () => (Riavvio.conStato(await Mem.listNotifications()).find((n) => n.action.tipo === 'riavvio-pc') || {}).riavvio || null;
const sveglieAlle = (...ms) => Disco.set({ [globalThis.SN_CONST.STORAGE_KEYS.FILO_TIMERS]: ms.map((x, i) => ({ id: `s${i}`, kind: 'alarm', label: 'Sveglia', endsAt: new Date(x).toISOString() })) });
const aParole = async (operazione, minuti) => { const r = await Azione.RIAVVIO_PC({ operazione, ...(minuti ? { minuti } : {}) }); return Azione.perModello(r.output); };
const log = (...a) => console.log('   »', ...a);

test('A pensionato: due sveglie, perche dice quale', async () => {
  c.stato = { password: true };
  await sveglieAlle(alle(0, 20), alle(1, 7));
  log(await aParole('quando', 12 * 60));
  log('perche:', await aParole('perche'));
  log('svegli subito', c.svegli);
  await giri(3); log('svegli alle 15', c.svegli);
  c.adesso = alle(0, 20, 30); await giri(2); log('svegli alle 20:30', c.svegli);
  c.adesso = alle(1, 3, 1); c.fermoS = 9999; await giri(3); log('alle 3: svegli', c.svegli, 'riavvii', c.riavvii);
  c.adesso = alle(1, 7, 1); c.fermoS = 5; await sveglieAlle(); await giri(1);
  log('carta', JSON.stringify(await carta()));
  log('perche:', await aParole('perche'));
});
test('A2 pensionato che si alza e non tocca il PC', async () => {
  c.stato = { password: true };
  await sveglieAlle(alle(1, 7));
  await aParole('quando', 12 * 60);
  c.adesso = alle(1, 3, 1); c.fermoS = 9999; await giri(3);
  c.adesso = alle(1, 7, 2); await sveglieAlle(); await giri(6);
  log('dopo la sveglia riavvii', c.riavvii);
});
test('B avvisami soltanto: annulla, riprendi, quando', async () => {
  await St.updateSettings({ riavvioPc: { acceso: true, minuti: 30, soloAvviso: true } });
  log(await aParole('annulla')); log(await aParole('riprendi')); log('perche', await aParole('perche'));
  log(JSON.stringify(await Riavvio.fermo()));
});
test('B2 spento: annulla, riprendi', async () => {
  await St.updateSettings({ riavvioPc: { acceso: false, minuti: 30, soloAvviso: false } });
  log(await aParole('annulla')); log(await aParole('riprendi'));
});
test('C Windows alle 3, annulla; anche appena aperto Filo', async () => {
  c.adesso = alle(0, 23); c.stato = { scade: alle(1, 3) };
  log('senza giri:', await aParole('annulla'));
  await giri(1);
  log('dopo un giro:', await aParole('annulla'));
  log('quando dopo scade:', await aParole('quando', 5 * 60));
});
test('D un riavvio da solo non riuscito: chi l’ha fermato?', async () => {
  c.fermoS = 9999; c.fallisce = true; await giri(6);
  log('riavvii', c.riavvii, 'fase', Riavvio.vista().fase, JSON.stringify(await Riavvio.fermo()), await aParole('perche'));
});
test('E finestra che si chiude durante l’attesa', async () => {
  c.adesso = alle(0, 22); c.finestre = [finestra('Excel')];
  log(await aParole('quando', 5 * 60)); await giri(1); log('svegli con Excel', c.svegli);
  c.finestre = []; await giri(1); log('svegli dopo', c.svegli);
  c.adesso = alle(1, 3, 1); c.fermoS = 9999; await giri(6); log('riavvii', c.riavvii, 'svegli', c.svegli);
});
test('F batteria, portatile', async () => {
  c.stato = { corrente: false, portatile: true }; log(await aParole('quando', 12 * 60));
  c.stato = { corrente: true, portatile: true }; log(await aParole('quando', 12 * 60));
  c.stato = { corrente: false, portatile: true }; c.finestre = [finestra('Excel')]; log(await aParole('quando', 12 * 60));
});
test('G dormiva', async () => {
  c.adesso = alle(0, 22); await aParole('quando', 5 * 60); await giri(2);
  c.adesso = alle(1, 8); await giri(1); log(JSON.stringify(await carta())); log(await aParole('perche'));
});
test('H annulla fino a venerdì, poi quando, poi saltato', async () => {
  log(await aParole('annulla', 3 * 24 * 60)); log(await aParole('perche'));
  log(await aParole('annulla', 999999)); log(await aParole('annulla', -5));
});
test('I firefox anonimo', async () => {
  c.finestre = [finestra('firefox', { nome: 'Firefox', titolo: 'Banca — Mozilla Firefox (Navigazione anonima)' }), finestra('chrome', { nome: 'Google Chrome', titolo: 'Posta - Google Chrome' }), finestra('msedge', { nome: 'Edge', titolo: 'Regalo - [InPrivate] - Microsoft​ Edge' })];
  await Riavvio.chiedi({ da: 'chat', conferma: true });
  for (const r of Riavvio.vista().righe) log(JSON.stringify(r));
});
test('J ricorda a funzione spenta, scade fra', async () => {
  await St.updateSettings({ riavvioPc: { acceso: false, minuti: 30, soloAvviso: false } });
  c.adesso = alle(0, 11); c.stato = { scade: alle(0, 20) };
  log('prima del giro:', await aParole('ricorda'));
  await giri(1); log('carta', !!(await carta()));
  log(await aParole('ricorda')); log('carta', !!(await carta())); await giri(3); log('carta dopo giri', !!(await carta()));
  c.adesso = alle(0, 18, 50); await giri(1); log('18:50', !!(await carta()));
  c.adesso = alle(0, 19, 1); await giri(1); log('19:01', !!(await carta()), c.notifiche);
  log('notifiche');
  Riavvio._azzera(); await giri(3); log('filo riaperto', !!(await carta()));
  c.adesso = alle(1, 10); c.stato = {}; await giri(3); log('giorno dopo senza risposta', !!(await carta()));
  c.aspetta = false; await giri(1); log('riavviato', !!(await carta()));
});
test('K due finestre di Chrome, ne torna una; nessuna incognito riconosciuta', async () => {
  c.fermoS = 5;
  c.finestre = [finestra('chrome', { nome: 'Google Chrome', titolo: 'Posta - Google Chrome' }), finestra('chrome', { nome: 'Google Chrome', h: 'h2', titolo: 'Mappe - Google Chrome' })];
  await Riavvio.chiedi(); log(JSON.stringify(Riavvio.vista().righe)); await Riavvio.conferma();
  for (let i = 0; i < 200 && !c.riavvii; i++) await new Promise((r) => setTimeout(r, 5));
  Riavvio._azzera(); c.avviato = c.adesso + MINUTO; c.adesso += 3 * MINUTO;
  await Riavvio.allAvvio(); await Riavvio.dopoIlRiavvio();
  log(JSON.stringify(Riavvio.conStato(await Mem.listNotifications()).map((n) => [n.text, n.riavvio])));
});
test('L lascia stare non è un fermo', async () => {
  c.finestre = [finestra('Excel')]; await Riavvio.chiedi(); await Riavvio.lascia(); log(JSON.stringify(await Riavvio.fermo()));
  const A = globalThis.SN_FILO_ACCADUTI; log(Object.keys(A || {}).join(','));
});
test('M annulla durante guardo e durante la chiusura', async () => {
  c.finestre = [finestra('Excel')]; const p = Riavvio.chiedi(); await aParole('annulla'); log('chiedi', JSON.stringify(await p), Riavvio.vista().fase);
});
