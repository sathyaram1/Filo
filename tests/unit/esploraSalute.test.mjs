import { test, beforeEach } from 'node:test';
import { createRequire } from 'node:module';
import Module from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const userData = cartellaTemporanea('filo-salute-esp-');
process.env.FILO_USER_DATA = userData;
process.env.NODE_ENV = 'test';
const origLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'electron') return { app: { getPath: () => userData, on() {} }, safeStorage: { isEncryptionAvailable: () => false }, BrowserWindow: { getAllWindows: () => [] } };
  return origLoad.call(this, request, parent, isMain);
};
const Disco = require(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
globalThis.self = globalThis;
globalThis.chrome = { storage: { local: { get: Disco.get, set: Disco.set, remove: Disco.remove }, onChanged: { addListener() {} } }, runtime: { sendMessage: async () => null } };
const servizio = (n) => require(join(ROOT, 'src', 'main', 'services', `${n}.js`));
for (const n of ['loader', 'handlers']) servizio(n);
const Salute = servizio('salute/index');
const Azione = servizio('azioni/salute');
const Chats = globalThis.SN_FILO_CHATS;
const S = globalThis.SN_SALUTE;
const SS = globalThis.SN_SALUTE_SISTEMA;
const St = globalThis.SN_STORAGE;
const GIORNO = 24 * 60 * 60 * 1000;
const ORA = Date.now();
const dico = (...a) => console.log('>>', ...a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))));

const programma = (id, nome, altro = {}) => ({ id, nome, chiave: nome, ramo: 'HKLM', dove: `C:\\Program Files\\${nome}`, icona: '', togli: `"C:\\Program Files\\${nome}\\unins000.exe"`, quieto: '', dati: false, ...altro });
const uso = (nome, quando) => ({ nome: `{6D80}\\${nome}\\${nome}.exe`, quando });
const win = (kb, altro) => ({ id: `w-${kb}`, uid: `u${kb}`, rev: 1, kb, bytes: S.GB, ...altro });
const video = { id: 'd-1', uid: 'v1', rev: 1, classe: 'Display', fornitore: 'Intel', versione: '31.0.2.2', data: ORA - 30 * GIORNO, hw: 'PCI\\A', adesso: { versione: '31.0.1.1', data: ORA - 900 * GIORNO, fornitore: 'Intel', inf: 'oem1.inf' } };
const rete = { id: 'd-2', uid: 'v2', rev: 1, classe: 'Net', fornitore: 'Realtek', versione: '10.2', data: ORA - 30 * GIORNO, hw: 'PCI\\B', adesso: { versione: '10.1', data: ORA - 900 * GIORNO, fornitore: 'Realtek', inf: 'oem3.inf' } };
const offerte = (altro = {}) => ({
  admin: true, altri: 0, predefinito: '', antivirus: { possibile: true, difesa: true, altri: [] }, video: [], pezzi: {}, nvidia: null, bios: { versione: '1.1.0', data: ORA - 400 * GIORNO },
  windows: [win('5001')], driver: [video], ...altro,
});
let c;
function computer(altro = {}) {
  c = {
    adesso: ORA, liberi: 100 * S.GB, permessi: [], passi: [], avviato: 0, riavvii: 0, offerte: offerte(), corrente: { batteria: false },
    installati: [programma('p-opera', 'Opera'), programma('p-word', 'Word')], uso: [uso('Word', ORA)], esiti: {}, apre: null, ...altro,
  };
}
Salute.imposta({
  chiama: async () => ({ text: '' }),
  leggi: async () => ({ quando: c.adesso, disco: { liberi: c.liberi, totali: 476 * S.GB }, file: [], avvii: [], programmi: [], installati: c.installati, uso: c.uso }),
  disco: async () => ({ liberi: c.liberi, totali: 476 * S.GB }), processi: async () => [], programmi: async () => [], avvii: async () => [],
  offerte: async () => { await c.cerca; return c.offerte; }, dettagli: async (p) => p,
  poteri: async (voci) => {
    c.permessi.push(voci.map((v) => v.id));
    if (c.apre) return c.apre;
    return {
      ok: true, chiudi: () => {},
      passo: async ({ fai, id }) => {
        c.passi.push(fai === 'passo' ? id : fai === 'ripristino' ? 'ripristino' : `${fai}:${id}`);
        const e = c.esiti[fai === 'passo' ? id : fai];
        return e || { ok: true, letto: true, ora: { versione: '31.0.2.2', inf: 'oem2.inf' } };
      },
    };
  },
  corrente: async () => c.corrente, difesa: async () => c.difesa ?? null, riavvia: async () => { c.riavvii += 1; return true; }, avviato: () => c.avviato, sveglio: () => () => {},
  adesso: () => c.adesso, fermo: () => 600, intervista: async () => ({ finita: true }), turnoInCorso: () => false, conta: () => {}, cambiata: () => {}, annuncia: () => {},
});
const messaggi = async () => (await Chats.list()).flatMap((x) => x.messages).filter((m) => m.spontaneo && m.salute);
const aspetta = (ms = 40) => new Promise((x) => setTimeout(x, ms));
async function altroComputer(altro) {
  for (const x of await Chats.list()) await Chats.remove?.(x.id);
  await Disco.remove(['filo_salute', 'filo_chats']);
  await St.updateSettings({ salute: { ...S.PREDEFINITA }, security: { privacy: { livello: 'anticipo' } } });
  Salute._azzera();
  computer(altro);
}
const righe = (r) => (r.piano ? { voci: r.piano.voci.map((v) => v.nome), lasciati: r.piano.lasciati.map((v) => `${v.nome}: ${v.motivo}`) } : { testo: r.testo, aParte: r.aParte });
beforeEach(() => altroComputer());

test('A lascia questo su un aggiornamento: il mese dopo', async () => {
  const r = await Salute.proponi({ chiesto: true });
  await aspetta();
  await Salute.lascia({ id: r.id, voce: 'w-5001' });
  dico('A subito', righe(await Salute.proponi({ chiesto: true })));
  c.adesso += 32 * GIORNO;
  c.offerte = offerte({ windows: [win('5099'), win('6001')] });
  await Salute.controlla();
  await aspetta();
  dico('A mese dopo, generale', righe(await Salute.proponi({ chiesto: true })));
  dico('A mese dopo, «aggiorna Windows»', righe(await Salute.proponi({ chiesto: true, gruppo: 'windows' })));
});
test('B lascia questo sul driver video: poi un driver di rete', async () => {
  const r = await Salute.proponi({ chiesto: true });
  await aspetta();
  await Salute.lascia({ id: r.id, voce: 'd-1' });
  dico('B «aggiorna i driver»', righe(await Salute.proponi({ chiesto: true, gruppo: 'driver' })));
  c.adesso += 32 * GIORNO;
  c.offerte = offerte({ driver: [rete] });
  await Salute.controlla();
  dico('B generale con la rete', righe(await Salute.proponi({ chiesto: true })));
  dico('B «aggiorna i driver» con la rete', righe(await Salute.proponi({ chiesto: true, gruppo: 'driver' })));
});
test('C lascia Opera, poi «togli Opera»', async () => {
  const r = await Salute.proponi({ chiesto: true });
  await aspetta();
  await Salute.lascia({ id: r.id, voce: 'p-opera' });
  dico('C', righe(await Salute.proponi({ chiesto: true, nome: 'Opera' })));
});
test('D solo upgrade o che chiede', async () => {
  c.offerte = offerte({ windows: [win('1', { aggiornamento: true })] });
  dico('D upgrade', righe(await Salute.proponi({ chiesto: true, gruppo: 'windows' })));
  await altroComputer({ offerte: offerte({ windows: [win('1', { chiede: true })] }) });
  dico('D chiede', righe(await Salute.proponi({ chiesto: true, gruppo: 'windows' })));
});
test('E Ferma durante la finestra di Windows e durante il punto di ripristino', async () => {
  for (const quando of ['permesso', 'ripristino']) {
    await altroComputer();
    let via;
    const att = new Promise((ok) => { via = ok; });
    if (quando === 'ripristino') c.esiti.ripristino = att.then(() => ({ ok: true }));
    const vero = { ok: true, chiudi() {}, passo: async ({ fai, id }) => { c.passi.push(id || fai); return (await c.esiti[id || fai]) || { ok: true, letto: true, ora: { versione: '31.0.2.2', inf: 'oem2.inf' } }; } };
    c.apre = quando === 'permesso' ? att.then(() => vero) : vero;
    const r = await Salute.proponi({ chiesto: true });
    await aspetta();
    const s = await Salute.sistema(r.id);
    await aspetta();
    dico('E vista', (await Salute.vista({ id: r.id })).avanzamento);
    dico('E ferma', await Salute.ferma(r.id));
    via();
    await s.fine;
    dico(`E ${quando}: passi dopo Ferma`, c.passi, (await Salute.vista({ id: r.id })).avanzamento);
  }
});
test('F Opera aperto dopo la proposta', async () => {
  const r = await Salute.proponi({ chiesto: true });
  await aspetta();
  c.adesso += 11 * 3600000;
  c.uso = [...c.uso, uso('Opera', c.adesso)];
  const s = await Salute.sistema(r.id);
  await s.fine;
  dico('F sì dopo 11 ore, Opera usato intanto: passi', c.passi, (await messaggi()).at(-1).text);
  await altroComputer({ apre: { ok: false, causa: 'rifiutato' } });
  const r2 = await Salute.proponi({ chiesto: true });
  await aspetta();
  await (await Salute.sistema(r2.id)).fine;
  c.adesso += 21 * GIORNO;
  c.apre = null;
  c.uso = [...c.uso, uso('Opera', c.adesso)];
  await (await Salute.riprova(r2.id)).fine;
  dico('F «Riprova» tre settimane dopo: passi', c.passi);
});
test('G Mac e Linux', async () => {
  c.offerte = null;
  c.installati = undefined;
  c.uso = undefined;
  for (const o of [{ nome: 'Opera' }, { gruppo: 'programma' }, { gruppo: 'driver' }, { gruppo: 'windows' }, { gruppo: 'bios' }]) dico('G', o, righe(await Salute.proponi({ chiesto: true, ...o })));
});
test('H «togli Opera» con due Opera, e nomi generici', async () => {
  c.installati = [programma('p-1', 'Opera Stable 115.0.5322.77'), programma('p-2', 'Opera GX Stable 115.0'), programma('p-3', 'Microsoft Visual C++ 2015 Redistributable (x64)'), programma('p-4', 'Microsoft Visual C++ 2013 Redistributable (x86)'), programma('p-5', 'Microsoft Visual Studio Code')];
  for (const nome of ['Opera', 'opera gx', 'Visual', 'Visual Studio Code', 'Opera browser', 'il programma Opera', 'VSCode']) { const r = await Salute.proponi({ chiesto: true, nome }); dico('H', nome, righe(r)); await aspetta(); }
});
test('I solo definizioni antivirus su un computer a posto', async () => {
  c.offerte = offerte({ windows: [win('2267602', { bytes: 1e6 })], driver: [] });
  c.installati = [];
  const r = await Salute.proponi({ chiesto: true });
  dico('I', r.testo, righe(r));
});
test('L «fra 45 minuti gioco»', async () => {
  for (const minuti of [45, 15, 5]) { const r = await Salute.proponi({ chiesto: true, minuti }); dico('L', minuti, r.testo, righe(r)); }
  const r = await Azione.SALUTE_COMPUTER({ type: 'SALUTE_COMPUTER', operazione: 'guarda', gruppo: 'driver', minuti: 45 });
  dico('L', r.output, Azione.perModello(r.output));
});
test('M solo dubbi, da solo', async () => {
  c.offerte = offerte({ windows: [], driver: [] });
  c.installati = [programma('p-mc', 'McAfee LiveSafe')];
  dico('M controlla', await Salute.controlla(), (await messaggi()).map((m) => m.text));
  c.uso.push(uso('McAfee LiveSafe', ORA));
  await altroComputer({ offerte: offerte({ windows: [], driver: [], altri: 1 }) });
  dico('M due account, Opera', await Salute.controlla(), (await messaggi()).map((m) => m.text));
});
test('N non admin da solo e chiesto', async () => {
  c.offerte = offerte({ admin: false });
  dico('N', await Salute.controlla(), righe(await Salute.proponi({ chiesto: true })));
  dico('N togli Opera', righe(await Salute.proponi({ chiesto: true, nome: 'Opera' })));
  dico('N bios', righe(await Salute.proponi({ chiesto: true, gruppo: 'bios' })));
});
test('O BIOS: mentre c\'è un riavvio in sospeso', async () => {
  const bios = { id: 'b-1', uid: 'b', rev: 1, classe: 'Firmware', sistema: true, versione: '1.5.0', data: ORA - 20 * GIORNO, hw: '', adesso: null };
  c.offerte = offerte({ driver: [bios] });
  c.installati = [];
  c.esiti['w-5001'] = { ok: true, riavvio: true };
  const r = await Salute.proponi({ chiesto: true });
  await aspetta();
  await (await Salute.sistema(r.id)).fine;
  dico('O in sospeso', righe(await Salute.proponi({ chiesto: true, gruppo: 'bios' })));
  await aspetta();
  dico('O', (await messaggi()).map((m) => [m.salute.tipo, m.text]));
});
test('P versioni', async () => {
  for (const [a, b] of [['F.34', 'F.50'], ['1.12.0', '1.5.0'], ['R70 Ver. 01.13.00', '1.14.0.0'], ['N2JET90W (1.68 )', '1.0.1.69'], ['302', '305'], ['A12', '1.13.0'], ['V1.20', '1.30']]) dico('P', a, b, SS.confronta(b, a), SS.piuNuovo({ versione: a, data: 1e12 }, { versione: b, data: 1.1e12 }, { severo: true }));
});
