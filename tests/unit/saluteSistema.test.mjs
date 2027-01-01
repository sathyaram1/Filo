// #4269 — cosa può installare e togliere la salute del computer: lo decide il codice, sui dati letti, e nel dubbio è no.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const S = require('../../src/shared/saluteComputer.js');
const SS = require('../../src/shared/saluteSistema.js');
const { _prove: O } = require('../../src/main/services/salute/offerte.js');
const { perIlModello } = require('../../src/main/services/salute/lettura.js')._prove;
const GB = S.GB;
const MESE = 30 * 24 * 60 * 60 * 1000;
const ORA = Date.now();

const firmware = (altro = {}) => ({ id: 'd-b', uid: 'b', rev: 1, classe: 'Firmware', sistema: true, versione: '1.20.0', data: ORA - MESE, hw: '', ...altro });
const scheda = (altro = {}) => ({ versione: '1.10.0', data: ORA - 12 * MESE, fornitore: 'Dell Inc.', ...altro });
const driver = (altro = {}) => ({ id: 'd-v', uid: 'v', rev: 1, classe: 'Display', fornitore: 'Intel', versione: '31.0.101.5186', data: ORA - MESE, hw: 'PCI\\A', adesso: { versione: '31.0.101.2111', data: ORA - 24 * MESE, fornitore: 'Intel' }, ...altro });

test('BIOS: solo una versione di sicuro più nuova, e solo il firmware che accende il computer', () => {
  const bios = (d, b = scheda()) => SS.aggiornamenti({ driver: [d], bios: b }).bios;
  assert.equal(bios(firmware()).nuova.versione, '1.20.0');
  for (const [perche, d, b] of [
    ['più vecchia', firmware({ versione: '1.9.0' })],
    ['più vecchia ma pubblicata dopo, come a volte fa Windows Update', firmware({ versione: '1.9.0', data: ORA })],
    ['la stessa', firmware({ versione: '1.10.0' })],
    ['più nuova di numero ma con una data di prima', firmware({ data: ORA - 20 * MESE })],
    ['due scritture che non si confrontano', firmware(), scheda({ versione: 'F14b' })],
    ['la versione installata non si legge', firmware(), null],
    ['il firmware di un altro pezzo', firmware({ sistema: false })],
    ['più nuova del pacchetto di Windows, ma non del BIOS messo col programma del produttore', firmware({ versione: '1.8.0', adesso: { versione: '1.5.0', data: ORA - 24 * MESE, fornitore: 'Dell Inc.' } }), scheda({ versione: '1.12.0' })],
  ]) assert.equal(bios(d, b), null, perche);
  const generico = { versione: '10.0.26100.1', data: Date.UTC(2006, 5, 21), fornitore: 'Microsoft' };
  assert.equal(bios(firmware({ adesso: generico })).prima, '1.10.0', 'il pacchetto generico di Microsoft non è un BIOS');
  assert.equal(bios(firmware({ versione: '1.14.0' }), scheda({ versione: 'R70 Ver. 01.13.00' })).prima, 'R70 Ver. 01.13.00', 'come scrive HP');
  assert.equal(SS.mancaPerIlBios({ batteria: true, collegata: true, livello: 80 }), '');
  assert.equal(SS.mancaPerIlBios({ batteria: false }), '', 'un fisso non ha batteria');
  for (const a of [null, { batteria: true, collegata: false, livello: 100 }, { batteria: true, collegata: true, livello: 20 }]) assert.ok(SS.mancaPerIlBios(a));
});

test('driver: mai più vecchio, solo dal sito del produttore e con la sua firma', () => {
  const dr = (d, altro) => SS.aggiornamenti({ driver: d, ...altro }).driver.map((v) => v.fonte);
  assert.deepEqual(dr([driver()]), ['windows']);
  assert.deepEqual(dr([driver({ versione: '31.0.101.1999' })]), []);
  assert.deepEqual(dr([driver({ data: ORA - 40 * MESE })]), [], 'numero più alto ma data di prima: non si sa, quindi no');
  const nvidia = (x) => ({ nvidia: { id: 'n', url: 'https://us.download.nvidia.com/Windows/566.36/a.exe', versione: '566.36', data: ORA, hw: 'PCI\\N', portatile: false, adesso: { versione: '31.0.15.5222', data: ORA - 24 * MESE }, ...x } });
  assert.deepEqual(dr([], nvidia()), ['nvidia']);
  for (const url of ['http://us.download.nvidia.com/a.exe', 'https://download-nvidia.com/a.exe', 'https://us.download.nvidia.com.driver.example/a.exe', 'https://us.download.nvidia.com/a.zip', 'https://x@us.download.nvidia.com:444/a.exe']) assert.deepEqual(dr([], nvidia({ url })), [], url);
  assert.deepEqual(dr([], nvidia({ adesso: { versione: '32.0.15.7000', data: ORA } })), [], 'quello installato è più nuovo');
  assert.equal(SS.firmaValida({ stato: 'Valid', firmatario: 'NVIDIA Corporation' }, 'nvidia'), true);
  for (const f of [null, { stato: 'NotSigned', firmatario: '' }, { stato: 'HashMismatch', firmatario: 'NVIDIA Corporation' }, { stato: 'Valid', firmatario: 'Driver Booster Ltd' }]) assert.equal(SS.firmaValida(f, 'nvidia'), false);
  // Di due schede col nome simile non si prende quella a caso.
  const xml = (v) => v.map(([padre, nome, id]) => `<LookupValue ParentID="${padre}"><Name>${nome}</Name><Value>${id}</Value></LookupValue>`).join('');
  const serie = xml([[1, 'GeForce RTX 40 Series', 127], [1, 'GeForce RTX 40 Series (Notebooks)', 129]]);
  const prodotti = xml([[127, 'GeForce RTX 4070', 1015], [129, 'GeForce RTX 4070', 1006], [127, 'GeForce RTX 4070 Ti', 1001]]);
  assert.deepEqual([false, true].map((p) => O.prodottoNvidia('NVIDIA GeForce RTX 4070', p, serie, prodotti)), ['1015', '1006']);
  assert.equal(O.prodottoNvidia('NVIDIA GeForce RTX 4070 SUPER', false, serie, prodotti), '');
  // Windows aggiunge la memoria e «Max-Q», ma se NVIDIA le distingue valgono le sue.
  const vecchie = xml([[127, 'GeForce GTX 1060', 815], [129, 'GeForce RTX 2060', 900], [127, 'GeForce RTX 3050', 1], [127, 'GeForce RTX 3050 6GB', 2]]);
  assert.deepEqual(['GTX 1060 6GB', 'RTX 3050 6GB', 'RTX 3050'].map((n) => O.prodottoNvidia(`NVIDIA GeForce ${n}`, false, serie, vecchie)), ['815', '2', '1']);
  assert.equal(O.prodottoNvidia('NVIDIA GeForce RTX 2060 with Max-Q Design', true, serie, vecchie), '900');
});

test('chi decide se scrivere all\'utente legge quanto è vecchio il driver della scheda video', () => {
  const l = { quando: ORA, disco: { liberi: 200 * GB, totali: 476 * GB }, file: [], avvii: [], programmi: [] };
  Object.assign(l, SS.prepara({ offerte: { admin: true, altri: 0, antivirus: {}, windows: [], driver: [driver()] } }));
  assert.match(S.messaggi(l)[1].content, /quello di adesso ha 2[34] mesi/);
});

test('lo spazio per un aggiornamento: un peso che non può essere vero non chiede decine di GB', () => {
  assert.equal(SS.spazioManca({ tipo: 'windows', scarica: 90 * GB }, 15 * GB), 0);
  assert.equal(SS.spazioManca({ tipo: 'windows', scarica: 8 * GB }, 15 * GB), GB);
});

const opera = (altro = {}) => ({ id: 'p-opera', nome: 'Opera Stable 115.0', chiave: 'Opera 115', ramo: 'HKLM', dove: 'C:\\Program Files\\Opera', icona: 'C:\\Program Files\\Opera\\opera.exe', togli: '"C:\\Program Files\\Opera\\opera.exe" /uninstall', dati: false, nsis: false, ...altro });
const altroUso = { nome: '{6D80}\\blender\\blender.exe', quando: ORA - MESE };
const smista = (p, { uso = [altroUso], altri = 0, antivirus = { possibile: true, difesa: true, altri: [] }, ...o } = {}) => {
  const r = SS.prepara({ offerte: { altri, antivirus, windows: [], driver: [], ...o }, programmi: [p], uso });
  return r.passi.length ? 'tolto' : r.chiedere.length ? 'chiesto' : 'lasciato';
};

test('un programma aggressivo mai usato si toglie col sì generale; usato o senza data si chiede dopo; coi dati resta', () => {
  assert.equal(smista(opera()), 'tolto');
  for (const [perche, p, o] of [
    ['usato una volta', opera(), { uso: [altroUso, { nome: '{6D80}\\Opera\\opera.exe', quando: ORA - 20 * MESE }] }],
    ...['{9E3995AB}\\TaskBar\\Opera Browser.lnk', '{A77F5D77}\\Browser Opera.lnk', 'OperaSoftware.OperaWebBrowser.1712345678'].map((nome) => [`usato, scritto come ${nome}`, opera(), { uso: [altroUso, { nome, quando: ORA }] }]),
    ['aperto, ma senza la data', opera(), { uso: [altroUso, { nome: '{6D80}\\Opera\\opera.exe', quando: 0 }] }],
    ['l\'uso non si legge', opera(), { uso: [] }],
    ['ci sono altri account, e il loro uso non si vede', opera(), { altri: 1 }],
    ['non si sa quanti account ci sono', opera(), { altri: null }],
    ['è il browser che apre i link', opera(), { predefinito: 'OperaStable' }],
    ['chiede qualcuno davanti per andarsene', opera({ nome: 'Ask Toolbar', togli: '"C:\\Program Files\\Ask\\remove.exe"' }), {}],
  ]) assert.equal(smista(p, o), 'chiesto', perche);
  assert.equal(smista(opera({ ramo: 'HKCU' }), { altri: 2 }), 'tolto', 'installato per un account solo: gli altri non c\'entrano');
  assert.equal(smista(opera({ dati: true })), 'lasciato');
  // Ciò che l'utente nomina è già la sua scelta; il modello da solo non trasforma un programma utile in pubblicità.
  assert.equal(SS.candidato({ id: 'p1', nome: 'Bitwarden', chiave: 'x' }, ['p1']), false);
  assert.equal(SS.candidato({ id: 'p1', nome: 'Super Coupon', chiave: 'x' }, ['p1']), true);
  assert.equal(SS.candidato({ id: 'p1', nome: 'Super Coupon', chiave: 'x' }, []), false);
});

test('un antivirus si toglie da solo solo se quello di Windows è già acceso; se non può prenderne il posto resta', () => {
  const mcafee = opera({ nome: 'McAfee LiveSafe', chiave: 'MSC', quieto: '"C:\\Program Files\\McAfee\\u.exe" /q' });
  const altri = [{ nome: 'McAfee', attivo: true }];
  assert.equal(smista(mcafee), 'tolto');
  assert.equal(smista(mcafee, { antivirus: { possibile: true, difesa: false, altri } }), 'chiesto');
  assert.equal(smista(mcafee, { antivirus: { possibile: false, difesa: false, altri } }), 'lasciato');
  // Uno che nessun elenco conosce vale come antivirus se lo dice Windows.
  const ignoto = opera({ nome: 'Zorblax Shield', chiave: 'zx', quieto: '"C:\\Program Files\\Zorblax\\u.exe" /q' });
  const dice = { possibile: false, difesa: false, altri: [{ nome: 'Zorblax Shield', attivo: true }] };
  assert.equal(smista(ignoto), 'tolto');
  assert.equal(smista(ignoto, { antivirus: dice }), 'lasciato');
  const v = { ...mcafee, tipo: 'programma', antivirus: true };
  const fatta = { ...v, ...SS.esito(v, { ok: true, letto: true, difesa: false }) };
  assert.match(S.testoResoconto({ prima: {}, dopo: {}, fatte: [fatta], piano: {}, scade: ORA }), /^Attenzione: ho tolto l'antivirus e quello di Windows non risulta acceso\. Riavvia il computer/, 'è la prima cosa che si legge, e di solito basta il riavvio');
});

test('chi si toglie solo dalla sua finestra lo dice prima del sì e mentre aspetta i clic', () => {
  const r = SS.prepara({ offerte: { altri: 0, antivirus: { possibile: true, difesa: true, altri: [] }, windows: [], driver: [] }, programmi: [opera({ nome: 'McAfee LiveSafe', chiave: 'MSC', togli: '"C:\\Program Files\\McAfee\\mcuihost.exe" /uninstall' })], uso: [altroUso] });
  assert.match(SS.testoProgrammi(r.chiedere), /Si toglie dalla sua finestra: quando si apre, segui i passi/);
  assert.match(SS.avvisi({ voci: r.chiedere }, {}).join(' '), /segui i passi/);
  assert.match(SS.faccio(r.chiedere[0]), /Si apre la sua finestra/);
});

test('i programmi del Microsoft Store si trovano col loro nome e si tolgono senza amministratore', () => {
  const l = SS.conNegozio({
    installati: [], uso: [{ nome: 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0!Spotify', quando: ORA }],
    programmi: [
      { nome: 'SpotifyAB.SpotifyMusic', pacchetto: 'SpotifyAB.SpotifyMusic_zpdnekdrzrea0', titolo: 'Spotify' },
      { nome: 'king.com.CandyCrushSaga', pacchetto: 'king.com.CandyCrushSaga_kgqvnymyfvs32', titolo: '' },
      { nome: 'Microsoft.WindowsCalculator', pacchetto: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe', titolo: 'Calcolatrice' },
    ],
  });
  const [spotify, candy, calcolatrice] = l.installati;
  assert.deepEqual([spotify, candy].map((p) => [p.nome, SS.come(p), SS.serveAdmin({ ...p, tipo: 'programma' })]), [['Spotify', 'negozio', false], ['Candy Crush Saga', 'negozio', false]]);
  assert.ok(l.programmi.every((p) => p.id), 'anche il modello li può indicare');
  assert.deepEqual([smista(candy, { uso: l.uso, altri: 2 }), smista(spotify, { uso: l.uso })], ['tolto', 'chiesto']);
  assert.equal(SS.candidato(calcolatrice, [calcolatrice.id]), false, 'un pezzo di Windows non è pubblicità neanche se lo dice il modello');
  assert.equal(SS.come({ ...candy, chiave: 'x" & calc' }), '');
});

test('il modello legge lo stesso ultimo uso con cui il codice decide', () => {
  const p = { id: 'p1', nome: 'Opera Stable', chiave: 'Opera', dove: '', icona: '' };
  assert.equal(perIlModello([p], [{ nome: '{A77F5D77}\\Browser Opera.lnk', quando: ORA }])[0].ultimoUso, ORA);
});

const voci = [
  { id: 'p', tipo: 'programma', nome: 'Opera', ramo: 'HKLM', come: 'opera', incerto: true }, { id: 'm', tipo: 'programma', nome: 'Barra', ramo: 'HKLM', come: 'msi' },
  { id: 'n', tipo: 'driver', fonte: 'nvidia', classe: 'Display', nome: 'Driver della scheda video NVIDIA', incerto: true }, { id: 'd', tipo: 'driver', fonte: 'windows', classe: 'Net', nome: 'Driver della rete' },
  { id: 'w', tipo: 'windows', nome: 'Aggiornamento KB1', scarica: 0 },
];
const lettura = (altro) => ({ quando: ORA, disco: { liberi: 3 * GB, totali: 476 * GB }, file: [{ id: 'c', tipo: 'cache', nome: 'Chrome', peso: 20 * GB }], avvii: [], passi: voci, ...altro });

test('l\'ordine è spazio, Windows, driver, programmi, con gli incerti per ultimi; col tempo contato resta fuori il resto', () => {
  assert.deepEqual(S.componi({ lettura: lettura() }).voci.map((v) => v.id), ['c', 'w', 'd', 'n', 'm', 'p']);
  const pezzo = { id: 'z', tipo: 'programma', nome: 'Aiutante', dove: 'C:\\Program Files\\Barra\\aiuto', togli: '"C:\\Program Files\\Barra\\u.exe"', come: 'mano', incerto: true };
  const barra = { id: 'm', tipo: 'programma', nome: 'Barra', dove: 'C:\\Program Files\\Barra', come: 'msi' };
  assert.deepEqual(SS.ordina([barra, pezzo]).map((v) => v.id), ['z', 'm'], 'chi si toglie con un pezzo di un altro va prima di lui');
  const corto = S.componi({ lettura: lettura(), minuti: 12 });
  assert.ok(SS.minuti(corto.voci) <= 12 && corto.voci.some((v) => v.id === 'w'));
  assert.ok(corto.lasciati.some((v) => v.id === 'n' && /tempo/.test(v.motivo)));
  for (const v of [...voci, { tipo: 'bios' }, { tipo: 'avvio' }, { tipo: 'zip', peso: GB }]) assert.ok(SS.massimo(v) > 0 && Number.isFinite(SS.massimo(v)), v.tipo);
});

test('prima del sì si sa che Windows chiede il permesso; senza un account amministratore si dice, e il resto si fa', () => {
  const testo = (l) => S.testoProposta({ piano: S.componi({ lettura: l }), lettura: l });
  assert.match(testo(lettura()), /Windows ti chiederà il permesso una volta/);
  const offerte = { admin: false, altri: 0, antivirus: {}, windows: [{ id: 'w', uid: 'w', rev: 1, kb: '5' }], driver: [] };
  const l = lettura();
  Object.assign(l, SS.prepara({ offerte, programmi: [opera(), opera({ id: 'p-mio', ramo: 'HKCU' })], uso: [altroUso] }));
  assert.deepEqual(S.componi({ lettura: l }).voci.map((v) => v.id), ['c', 'p-mio']);
  assert.match(testo(l), /non è amministratore/);
  assert.doesNotMatch(testo(l), /ti chiederà il permesso/);
  // Anche quando non resta altro da fare, e anche con Windows fermo da un anno.
  for (const ultimo of [ORA - MESE / 6, ORA - 13 * MESE]) {
    const solo = { quando: ORA, disco: { liberi: 200 * GB, totali: 476 * GB }, file: [], avvii: [], aggiornamenti: { ultimo, falliti: [] } };
    Object.assign(solo, SS.prepara({ offerte }));
    const detto = S.testoProposta({ piano: S.componi({ lettura: solo }), lettura: solo, chiesto: true });
    assert.match(detto, /un aggiornamento di Windows, ma il tuo account non è amministratore/);
    assert.doesNotMatch(detto, /in ordine|non trovo/);
  }
});

test('i dati dell\'utente in un programma si trovano dove stanno davvero, e le figure del programma non lo sono', async () => {
  const conFile = async (...percorso) => {
    const casa = cartellaTemporanea('filo-dati-');
    const f = join(casa, ...percorso);
    mkdirSync(dirname(f), { recursive: true });
    writeFileSync(f, percorso.at(-1) === 'Login Data' ? 'SQLite https://posta.example' : 'x');
    return O.haDati({ nome: 'OneLaunch', dove: join(casa, 'AppData', 'Local', 'OneLaunch') }, casa);
  };
  assert.equal(await conFile('Documents', 'OneLaunch', 'appunti.txt'), true);
  assert.equal(await conFile('Saved Games', 'OneLaunch', 'partita.dat'), true);
  assert.equal(await conFile('AppData', 'Roaming', 'OneLaunch', 'Default', 'Login Data'), true);
  assert.equal(await conFile('AppData', 'Roaming', 'OneLaunch', 'lettera.docx'), true);
  assert.equal(await conFile('AppData', 'Local', 'OneLaunch', 'archivio.mdb'), true, 'un gestionale tiene gli archivi in casa sua');
  assert.equal(await conFile('AppData', 'Local', 'OneLaunch', '5.1', 'logo.png'), false);
  assert.equal(await conFile('Documents', 'Altro', 'lettera.docx'), false);
});

test('«fatto» lo dice lo stato riletto, non chi ha finito', () => {
  const d = { tipo: 'driver', adesso: { versione: '1' } };
  assert.equal(SS.esito(d, { ok: true, ora: { versione: '1' } }).causa, 'uguale');
  assert.equal(SS.esito(d, { ok: true, ora: { versione: '2' } }).ok, true);
  for (const tipo of ['windows', 'programma', 'bios']) assert.equal(SS.esito({ tipo }, { ok: true, letto: false }).causa, 'uguale', tipo);
});
