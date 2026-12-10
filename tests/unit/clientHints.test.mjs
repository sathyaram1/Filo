// I client hints che Electron non manda (#1616): si aggiungono se mancano col marchio onesto «Chromium» e la versione
// vera, la lista delle versioni piene si riscrive solo se c'è già, mai «Google Chrome», e le intestazioni date restano
// intatte. Regole in src/main/services/clientHints.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { completaClientHints, piattaforma, origineSicura, ricordaRichiesti, chiestiPer, ricordaValoriNativi, valoriNativi } = require('../../src/main/services/clientHints.js');

const VERSIONE = '130.0.6723.59';
const base = () => ({ 'User-Agent': 'Mozilla/5.0 Chrome/130.0.0.0', Accept: '*/*' });

test('senza hint ne aggiunge tre, onesti, e lascia il resto com\'era', () => {
  const dati = base();
  const out = completaClientHints(dati, { versione: VERSIONE, platform: 'win32' });
  assert.equal(out['Sec-CH-UA'], '"Not?A_Brand";v="24", "Chromium";v="130"');
  assert.equal(out['Sec-CH-UA-Mobile'], '?0');
  assert.equal(out['Sec-CH-UA-Platform'], '"Windows"');
  assert.equal(out['Sec-CH-UA-Full-Version-List'], undefined, 'la lista piena non si aggiunge: Chrome la manda solo a chi la chiede');
  assert.equal(out['User-Agent'], dati['User-Agent']);
  assert.equal(out.Accept, '*/*');
  assert.deepEqual(dati, base(), 'le intestazioni date non si toccano');
});

test('la piattaforma segue il sistema: Windows, macOS, Linux', () => {
  assert.equal(piattaforma('win32'), 'Windows');
  assert.equal(piattaforma('darwin'), 'macOS');
  assert.equal(piattaforma('linux'), 'Linux');
  assert.equal(completaClientHints({}, { versione: VERSIONE, platform: 'darwin' })['Sec-CH-UA-Platform'], '"macOS"');
  assert.equal(completaClientHints({}, { versione: VERSIONE, platform: 'linux' })['Sec-CH-UA-Platform'], '"Linux"');
});

test('un hint già presente, con qualunque maiuscola, resta quello: gli altri si aggiungono', () => {
  const out = completaClientHints({ 'sec-ch-ua': '"Chromium";v="129"', 'Sec-Ch-Ua-Mobile': '?1' }, { versione: VERSIONE, platform: 'win32' });
  assert.equal(out['sec-ch-ua'], '"Chromium";v="129"');
  assert.equal(out['Sec-CH-UA'], undefined);
  assert.equal(out['Sec-Ch-Ua-Mobile'], '?1');
  assert.equal(out['Sec-CH-UA-Mobile'], undefined);
  assert.equal(out['Sec-CH-UA-Platform'], '"Windows"');
});

test('la lista delle versioni piene si riscrive solo se c\'è già, con la versione vera e lo stesso marchio di riempimento', () => {
  const out = completaClientHints({ 'sec-ch-ua-full-version-list': '"Not/A)Brand";v="8.0.0.0", "Chromium";v="1.2.3.4"' }, { versione: VERSIONE, platform: 'win32' });
  assert.equal(out['sec-ch-ua-full-version-list'], `"Not?A_Brand";v="24.0.0.0", "Chromium";v="${VERSIONE}"`);
  assert.equal(out['Sec-CH-UA-Full-Version-List'], undefined);
});

test('mai «Google Chrome», in nessun header', () => {
  const out = completaClientHints({ 'Sec-CH-UA-Full-Version-List': 'x' }, { versione: VERSIONE, platform: 'win32' });
  assert.ok(!JSON.stringify(out).includes('Google Chrome'), JSON.stringify(out));
});

// #1644: come Chrome, gli hint partono solo verso i contesti sicuri.
test('sicure: https, wss e la macchina stessa anche in chiaro; in chiaro verso altri host no', () => {
  for (const u of ['https://sito.test/', 'wss://sito.test/x', 'http://localhost:8080/', 'http://127.0.0.1/', 'http://127.4.5.6/',
    'http://[::1]:3000/', 'http://app.localhost/', 'ws://localhost/s', 'http://localhost./']) {
    assert.equal(origineSicura(u), true, u);
  }
  for (const u of ['http://sito-pubblico.test/', 'ws://sito-pubblico.test/s', 'http://192.168.1.1/', 'http://localhost.esempio.com/',
    'http://127.0.0.1.esempio.com/', 'ftp://localhost/', 'filo://shell/', 'data:text/html,x', '', null, 'non un indirizzo']) {
    assert.equal(origineSicura(u), false, String(u));
  }
});

// #1616.3: gli hint dettagliati chiesti con Accept-CH, coi valori di Chromium.
const NATIVI = { architecture: 'x86', bitness: '64', model: '', platformVersion: '15.0.0', wow64: false, formFactors: ['Desktop'] };
const TUTTI = ['Sec-CH-UA-Arch', 'Sec-CH-UA-Bitness', 'Sec-CH-UA-Full-Version', 'Sec-CH-UA-Full-Version-List', 'Sec-CH-UA-Model',
  'Sec-CH-UA-Platform-Version', 'Sec-CH-UA-WoW64', 'Sec-CH-UA-Form-Factors'];

test('gli hint dettagliati chiesti si aggiungono coi valori di Chromium, e solo quelli chiesti', () => {
  const out = completaClientHints(base(), { versione: VERSIONE, platform: 'win32', chiesti: new Set(TUTTI.map((n) => n.toLowerCase())), valori: NATIVI });
  assert.equal(out['Sec-CH-UA-Arch'], '"x86"');
  assert.equal(out['Sec-CH-UA-Bitness'], '"64"');
  assert.equal(out['Sec-CH-UA-Full-Version'], `"${VERSIONE}"`);
  assert.equal(out['Sec-CH-UA-Full-Version-List'], `"Not?A_Brand";v="24.0.0.0", "Chromium";v="${VERSIONE}"`);
  assert.equal(out['Sec-CH-UA-Model'], '""');
  assert.equal(out['Sec-CH-UA-Platform-Version'], '"15.0.0"');
  assert.equal(out['Sec-CH-UA-WoW64'], '?0');
  assert.equal(out['Sec-CH-UA-Form-Factors'], '"Desktop"');
  const due = completaClientHints(base(), { versione: VERSIONE, platform: 'win32', chiesti: ['sec-ch-ua-arch', 'sec-ch-ua-platform-version', 'sec-ch-dpr'], valori: NATIVI });
  assert.deepEqual(Object.keys(due).filter((k) => /^sec-ch-ua-(arch|bitness|full|model|platform-version|wow64|form)/i.test(k)).sort(),
    ['Sec-CH-UA-Arch', 'Sec-CH-UA-Platform-Version']);
  assert.equal(due['Sec-CH-DPR'], undefined, 'un hint che Filo non conosce non si inventa');
});

test('un hint dettagliato già presente non si sovrascrive; senza i valori di Chromium non si aggiunge niente', () => {
  const out = completaClientHints({ 'sec-ch-ua-arch': '"arm"' }, { versione: VERSIONE, platform: 'win32', chiesti: ['sec-ch-ua-arch', 'sec-ch-ua-bitness'], valori: NATIVI });
  assert.equal(out['sec-ch-ua-arch'], '"arm"');
  assert.equal(out['Sec-CH-UA-Arch'], undefined);
  assert.equal(out['Sec-CH-UA-Bitness'], '"64"');
  const senza = completaClientHints({}, { versione: VERSIONE, platform: 'win32', chiesti: ['sec-ch-ua-arch'], valori: null });
  assert.equal(senza['Sec-CH-UA-Arch'], undefined);
  assert.equal(senza['Sec-CH-UA'], '"Not?A_Brand";v="24", "Chromium";v="130"');
});

test('i valori di Chromium si accettano solo se stanno fra virgolette in un header', () => {
  assert.equal(ricordaValoriNativi({ ...NATIVI, architecture: 'x86"\r\nX-Altro: 1' }), false);
  assert.equal(ricordaValoriNativi({ ...NATIVI, wow64: 'no' }), false);
  assert.equal(ricordaValoriNativi({ ...NATIVI, formFactors: ['Desktop', 'a'.repeat(65)] }), false);
  assert.equal(ricordaValoriNativi(null), false);
  assert.equal(ricordaValoriNativi(NATIVI), true);
  assert.deepEqual(valoriNativi(), NATIVI);
});

test('Accept-CH di una pagina sicura vale per la sua origine dalla richiesta dopo; Critical-CH si somma; uno nuovo sostituisce', () => {
  const ses = {};
  const pagina = 'https://accounts.esempio.test/v3/signin';
  const risposta = (h, url = pagina, tipo = 'mainFrame') => ricordaRichiesti(ses, { url, resourceType: tipo, responseHeaders: h });
  risposta({ 'Accept-CH': ['Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-DPR'], 'critical-ch': ['Sec-CH-UA-Model'] });
  const stessaOrigine = { url: 'https://accounts.esempio.test/_/lookup', resourceType: 'xhr', frame: { url: pagina } };
  assert.deepEqual([...chiestiPer(ses, stessaOrigine)].sort(), ['sec-ch-ua-arch', 'sec-ch-ua-bitness', 'sec-ch-ua-model']);
  assert.ok(chiestiPer(ses, { url: 'https://accounts.esempio.test/', resourceType: 'mainFrame' }));
  assert.equal(chiestiPer(ses, { url: 'https://altro.test/x', resourceType: 'mainFrame' }), null, 'un\'altra origine no');
  assert.equal(chiestiPer({}, stessaOrigine), null, 'un\'altra sessione (l\'incognito) no');
  assert.equal(chiestiPer(ses, { url: 'https://accounts.esempio.test/img.png', resourceType: 'image', frame: { url: 'https://altro.test/' } }), null,
    'dentro la pagina di un altro sito non si delegano');
  risposta({ 'accept-ch': 'Sec-CH-UA-Platform-Version' });
  assert.deepEqual([...chiestiPer(ses, stessaOrigine)], ['sec-ch-ua-platform-version']);
  risposta({ 'content-type': 'text/html' });
  assert.deepEqual([...chiestiPer(ses, stessaOrigine)], ['sec-ch-ua-platform-version'], 'senza Accept-CH resta quello di prima');
  risposta({ 'accept-ch': '' });
  assert.equal(chiestiPer(ses, stessaOrigine), null, 'un Accept-CH vuoto li toglie');
  risposta({ 'accept-ch': 'Sec-CH-UA-Arch' }, 'https://accounts.esempio.test/x', 'image');
  assert.equal(chiestiPer(ses, stessaOrigine), null, 'conta solo la risposta di una pagina');
  risposta({ 'accept-ch': 'Sec-CH-UA-Arch' }, 'http://sito-pubblico.test/');
  assert.equal(chiestiPer(ses, { url: 'http://sito-pubblico.test/a', resourceType: 'mainFrame' }), null, 'in chiaro non si ricorda');
});

test('senza una versione di Chromium leggibile non inventa niente', () => {
  assert.deepEqual(completaClientHints({ Accept: '*/*' }, { versione: undefined, platform: 'win32' }), { Accept: '*/*' });
  assert.deepEqual(completaClientHints({ Accept: '*/*' }, { versione: 'boh', platform: 'win32' }), { Accept: '*/*' });
  assert.deepEqual(completaClientHints(undefined, { versione: 'boh', platform: 'win32' }), {});
});
