// #482.1 (decisione owner D-22): le app che una pagina può aprire dopo un sì sono un elenco di app note; i gestori di
// sistema usati negli attacchi non passano mai, comunque scritti.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const A = require('../../src/shared/appEsterne.js');
const N = require('../../src/shared/nomiPermessi.js');

test('le app dell\'elenco hanno il loro nome; l\'indirizzo è quello letto dal parser', () => {
  assert.deepEqual(A.appDi('zoommtg://zoom.us/join?confno=1'), { id: 'zoom', nome: 'Zoom', schema: 'zoommtg:', url: 'zoommtg://zoom.us/join?confno=1' });
  assert.equal(A.appDi('ZOOMUS://zoom.us/join').nome, 'Zoom');
  assert.equal(A.appDi('  zoommtg://zoom.us/join').url, 'zoommtg://zoom.us/join');
  for (const [u, nome] of [['msteams:/l/x', 'Microsoft Teams'], ['ms-teams:/l/x', 'Microsoft Teams'], ['spotify:track:1', 'Spotify'],
    ['slack://open', 'Slack'], ['discord://x', 'Discord'], ['webex://x', 'Webex'], ['wbx:x', 'Webex'], ['skype:anna?call', 'Skype'],
    ['whatsapp://send?text=ciao', 'WhatsApp'], ['tg://resolve?domain=x', 'Telegram'], ['maps:?q=Roma', 'Mappe'], ['bingmaps:?q=Roma', 'Mappe']]) {
    assert.equal(A.appDi(u)?.nome, nome, u);
  }
});

test('i gestori di sistema usati negli attacchi non passano mai, comunque travestiti', () => {
  for (const u of ['search-ms:query=x', 'SEARCH-MS:query=x', ' search-ms:query=x', '\tsearch-ms:query=x', 'Search-Ms:query=x',
    'search:query=x', 'ms-msdt:/id PCWDiagnostic', 'MS-MSDT:x', 'ms-officecmd:{}', 'ms-word:ofe|u|x', 'ms-excel:x', 'ms-settings:',
    'ms-appinstaller:?source=x', 'ms-cxh:x', 'ms-search:x', 'ms-its:x', 'its:x']) {
    assert.equal(A.appDi(u), null, u);
  }
  // Nemmeno se un giorno entrassero nell'elenco per sbaglio.
  assert.match(A.appDi.toString(), /MAI\.test\(schema\)/);
});

test('uno schema sconosciuto, posta e telefono, il web e indirizzi rotti non sono app dell\'elenco', () => {
  for (const u of ['sconosciuta:x', 'mailto:a@b.it', 'tel:123', 'sms:123', 'https://zoom.us/j/1', 'file:///C:/x', 'javascript:alert(1)',
    '', null, 'zoommtg', '%7Aoommtg://x']) {
    assert.equal(A.appDi(u), null, String(u));
  }
  assert.equal(A.appDi(`zoommtg://zoom.us/join?x=${'a'.repeat(9000)}`), null, 'un indirizzo lunghissimo non è un invito');
});

test('la scelta ricordata si legge col nome dell\'app e della cartella, e dice a cosa serve', () => {
  assert.equal(N.etichetta({ parte: 'app:zoom', si: true }), 'Apertura di Zoom: consentita');
  assert.equal(N.etichetta({ parte: `file:${encodeURIComponent('/home/anna/esportazioni')}`, si: false }), 'Modifica di esportazioni: negata');
  assert.equal(N.etichetta({ parte: `file:${encodeURIComponent('C:\\Users\\anna\\Documenti')}`, si: true }), 'Modifica di Documenti: consentita');
  assert.equal(N.base('file:%2Fx'), 'file');
  assert.match(N.aCosaServe('app:zoom'), /Zoom/);
  for (const p of Object.keys(N.PARTI)) assert.ok(N.aCosaServe(p), `manca a cosa serve: ${p}`);
});
