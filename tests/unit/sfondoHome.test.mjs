// #2649 — l'immagine di sfondo della home è un token del registro: vale solo una copia di Filo, esce come url() solo
// sulle pagine di Filo (mai nello stile dei siti né nella shell), non arriva ai siti con le impostazioni, e nel
// registro dei cambi si legge «un'immagine scelta», non il nome del file. Il giro intero: tests/sfondo-home.spec.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
require(join(ROOT, 'src', 'shared', 'constants.js'));
require(join(ROOT, 'src', 'shared', 'themeTokens.js'));
require(join(ROOT, 'src', 'shared', 'cambi.js'));
const T = globalThis.SN_THEME_TOKENS;
const W = require(join(ROOT, 'src', 'main', 'services', 'impostazioniPerOrigine.js'));

const RIF = `filo://icone/${'0123456789abcdef'.repeat(3).slice(0, 40)}.jpg`;

test('vale solo una copia di Filo in un formato da foto: niente indirizzi del web, file locali o CSS di contrabbando', () => {
  assert.equal(T.validate('home.sfondo', RIF), true);
  assert.equal(T.validate('home.sfondo', RIF.replace('.jpg', '.webp')), true);
  for (const no of [
    'https://esempio.it/foto.jpg', 'file:///etc/passwd', 'data:image/png;base64,AAAA', '1', '',
    RIF.replace('.jpg', '.svg'), RIF.replace('.jpg', '.ico'), `${RIF}")}html{color:red`, RIF.toUpperCase(),
    `filo://icone/../chiave.jpg`,
  ]) assert.equal(T.validate('home.sfondo', no), false, no);
  assert.match(T.errorMessage('home.sfondo'), /Preferenze/);
  assert.equal(T.validate('home.sfondo.opacita', '0,4'), true);
  assert.equal(T.normalize('home.sfondo.opacita', '0,4'), '0.4');
});

test('esce come url() solo sulle pagine di Filo: i siti e la shell non lo ricevono', () => {
  const over = { 'home.sfondo': RIF, 'home.sfondo.opacita': '0.3', accent: '#1e90ff' };
  const filo = T.pageCss(over, { filo: true });
  assert.match(filo, new RegExp(`--dash-sfondo: url\\("${RIF.replace(/[./]/g, '\\$&')}"\\);`));
  assert.match(filo, /--sn-home-sfondo: url\("filo:\/\/icone\//);
  assert.match(filo, /--dash-sfondo-opacita: 0\.3;/);
  const sito = T.pageCss(over);
  assert.doesNotMatch(sito, /icone/);
  assert.match(sito, /--sn-accent: #1e90ff;/);
  assert.doesNotMatch(T.shellCss(over), /icone/);
});

test('le impostazioni che arrivano a un sito non portano l\'immagine, e quelle di Filo restano intere', () => {
  const settings = { theme: 'dark', themeTokens: { 'home.sfondo': RIF, accent: '#c0662f', 'home.sfondo.opacita': '0.5' } };
  const web = W.impostazioniPerWeb(settings, ['https://esempio.it/']);
  assert.deepEqual(web.themeTokens, { accent: '#c0662f', 'home.sfondo.opacita': '0.5' });
  assert.equal(settings.themeTokens['home.sfondo'], RIF, 'la copia per il sito non tocca le impostazioni vere');
});

test('il ritocco dell\'immagine è quanto si vede, e nel registro dei cambi l\'immagine non si legge per nome', () => {
  assert.equal(T.get('home.sfondo').ritocco, 'home.sfondo.opacita');
  assert.equal(T.get(T.get('home.sfondo').ritocco).type, 'opacity');
  const C = globalThis.SN_CAMBI;
  assert.equal(C.valore('themeTokens.home.sfondo', RIF), 'un\'immagine scelta');
  assert.equal(C.valore('themeTokens.home.sfondo', ''), 'predefinito');
  assert.equal(C.valore('themeTokens.accent', '#c0662f'), '#c0662f');
  assert.match(C.voce('themeTokens.home.sfondo').nome, /immagine di sfondo della home/);
});

test('la conferma dice in parole sue cosa succede allo sfondo: mettere l\'immagine N, o toglierla', () => {
  for (const f of ['capabilities.js', 'contenutoEsterno.js', 'preferences.js', 'cmdClassify.js', 'zoomPagina.js', 'actionLevels.js']) {
    require(join(ROOT, 'src', 'shared', f));
  }
  const AL = globalThis.SN_ACTION_LEVELS;
  assert.equal(AL.describe({ type: 'IMPOSTA_ESTETICA', token: 'home.sfondo', valore: '2' }), 'Mettere come sfondo della home l\'immagine 2 che hai allegato');
  for (const v of ['predefinito', 'Di serie', 'default']) {
    assert.equal(AL.describe({ type: 'IMPOSTA_ESTETICA', token: 'home.sfondo', valore: v }), 'Togliere l\'immagine di sfondo della home');
  }
  assert.equal(T.chiedeIlPredefinito(' ripristinalo '), true);
  assert.equal(T.chiedeIlPredefinito('rosso'), false);
});
