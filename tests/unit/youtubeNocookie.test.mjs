// #755 / #755.1 — la regola degli embed di YouTube verso youtube-nocookie.com (una per rete, pagina e mondo della pagina)
// e le decisioni della rete: chi si devia, quando un lettore comandato dal sito resta su youtube.com, la provenienza.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Y = require('../../src/shared/youtubeNocookie.js');
const Rete = require('../../src/main/services/youtubeNocookie.js');
const { buildYouTubeCorpo } = require('../../src/preload/youtube-nocookie.js');

test('solo youtube.com, www. e m. con /embed/ vanno su www.youtube-nocookie.com, con query, frammento e porta', () => {
  assert.equal(Y.versoNocookie('https://www.youtube.com/embed/ID?start=30&rel=0#x'), 'https://www.youtube-nocookie.com/embed/ID?start=30&rel=0#x');
  assert.equal(Y.versoNocookie('https://youtube.com/embed/ID'), 'https://www.youtube-nocookie.com/embed/ID');
  assert.equal(Y.versoNocookie('https://M.YouTube.com/embed/ID'), 'https://www.youtube-nocookie.com/embed/ID');
  assert.equal(Y.versoNocookie('https://www.youtube.com:8443/embed/ID'), 'https://www.youtube-nocookie.com:8443/embed/ID');
  assert.equal(Y.versoNocookie('/embed/ID?start=1', 'https://www.youtube.com/watch?v=x'), 'https://www.youtube-nocookie.com/embed/ID?start=1');
  for (const no of ['https://music.youtube.com/embed/ID', 'https://www.youtube.com/watch?v=ID', 'https://youtube.com.evil.test/embed/ID',
    'https://www.youtube-nocookie.com/embed/ID', 'javascript:alert(1)', 'ftp://www.youtube.com/embed/ID', '', 'non un indirizzo']) {
    assert.equal(Y.versoNocookie(no), null, no);
  }
});

test('enablejsapi acceso dice un lettore comandato dal sito', () => {
  assert.equal(Y.comandato('https://www.youtube.com/embed/x?enablejsapi=1'), true);
  assert.equal(Y.comandato('https://www.youtube.com/embed/x?enablejsapi=true'), true);
  assert.equal(Y.comandato('https://www.youtube.com/embed/x?enablejsapi=0'), false);
  assert.equal(Y.comandato('https://www.youtube.com/embed/x'), false);
});

test('l\'origine di destinazione di YouTube ha il suo gemello senza cookie, le altre no', () => {
  assert.equal(Y.origineNocookie('https://www.youtube.com'), 'https://www.youtube-nocookie.com');
  assert.equal(Y.origineNocookie('http://youtube.com:99/'), 'http://www.youtube-nocookie.com:99');
  assert.equal(Y.origineNocookie('https://music.youtube.com'), null);
  assert.equal(Y.origineNocookie('https://www.youtube-nocookie.com'), null);
  assert.equal(Y.origineNocookie('*'), null);
});

// Un albero di frame finto, come lo dà Electron: il riquadro che parte e chi lo contiene.
function frame(url, parent = null, id = Math.floor(Math.random() * 1e9)) {
  return { url, parent, processId: 1, routingId: id };
}

test('la rete devia riquadri e object in Automatico, non in Manuale, e mai le altre risorse', () => {
  const pagina = frame('https://sito.test/');
  const d = (resourceType, extra = {}) => ({ id: Math.random(), resourceType, url: 'https://www.youtube.com/embed/a?start=3', referrer: 'https://sito.test/articolo', frame: frame('about:blank', pagina), ...extra });
  assert.equal(Rete.deviazione(d('subFrame'), true), 'https://www.youtube-nocookie.com/embed/a?start=3');
  assert.equal(Rete.deviazione(d('object'), true), 'https://www.youtube-nocookie.com/embed/a?start=3');
  assert.equal(Rete.deviazione(d('subFrame'), false), null);
  assert.equal(Rete.deviazione(d('mainFrame'), true), null);
  assert.equal(Rete.deviazione(d('script'), true), null);
});

test('sulle pagine di YouTube stesso i suoi video non sono «dentro un altro sito»: niente deviazione né adattamento', () => {
  const yt = frame('https://www.youtube.com/watch?v=x');
  assert.equal(Rete.deviazione({ id: 'y1', resourceType: 'subFrame', url: 'https://www.youtube.com/embed/a', referrer: '', frame: frame('about:blank', yt) }, true), null);
  assert.equal(Rete.segnaCanale(yt, true), false);
  assert.equal(Rete.segnaCanale(frame('https://sito.test/'), true), true);
  assert.equal(Y.diYouTube('https://m.youtube.com/'), true);
  assert.equal(Y.diYouTube('https://www.youtube-nocookie.com/embed/x'), true);
  assert.equal(Y.diYouTube('https://notyoutube.com/'), false);
});

test('un lettore comandato si devia solo se la pagina che lo ospita ha l\'adattamento del canale', () => {
  const conCanale = frame('https://notizie.test/');
  const senza = frame('https://statistiche.test/');
  Rete.segnaCanale(conCanale, true);
  Rete.segnaCanale(senza, false);
  const url = 'https://www.youtube.com/embed/a?enablejsapi=1';
  const d = (parent) => ({ id: Math.random(), resourceType: 'subFrame', url, referrer: '', frame: frame('about:blank', parent) });
  assert.equal(Rete.deviazione(d(conCanale), false), 'https://www.youtube-nocookie.com/embed/a?enablejsapi=1', 'segue la pagina, non la modalità di adesso');
  assert.equal(Rete.deviazione(d(senza), true), null);
  // Un riquadro vuoto della pagina (about:blank, srcdoc) vale per chi lo contiene; un documento web mai segnato no.
  assert.ok(Rete.deviazione(d(frame('about:srcdoc', conCanale)), true));
  assert.equal(Rete.deviazione(d(frame('https://altro.test/', conCanale)), true), null);
  assert.equal(Rete.deviazione({ ...d(conCanale), frame: null }, true), null);
});

test('la provenienza della richiesta deviata è l\'origine della pagina; con no-referrer non se ne manda', () => {
  const pagina = frame('https://sito.test/');
  const base = { resourceType: 'subFrame', url: 'https://www.youtube.com/embed/a', frame: frame('about:blank', pagina) };
  Rete.deviazione({ ...base, id: 'r1', referrer: 'https://sito.test/articolo?x=1' }, true);
  const h1 = { referer: 'https://sbagliato.test/' };
  Rete.provenienza({ id: 'r1' }, h1);
  assert.deepEqual(h1, { Referer: 'https://sito.test/' });
  Rete.deviazione({ ...base, id: 'r2', referrer: '' }, true);
  const h2 = { Referer: 'https://sito.test/' };
  Rete.provenienza({ id: 'r2' }, h2);
  assert.deepEqual(h2, {});
  // Le altre richieste non si toccano, e una deviata si sistema una volta sola.
  const h3 = { Referer: 'https://x.test/' };
  Rete.provenienza({ id: 'r1' }, h3);
  Rete.provenienza({ id: 'altra' }, h3);
  assert.deepEqual(h3, { Referer: 'https://x.test/' });
});

test('i registri hanno un tetto: migliaia di riquadri non fanno crescere la memoria', () => {
  for (let i = 0; i < 12000; i++) {
    Rete.segnaCanale(frame('https://s.test/', null, 1e9 + i), true);
    Rete.deviazione({ id: `t${i}`, resourceType: 'subFrame', url: 'https://www.youtube.com/embed/a', referrer: '', frame: null }, true);
  }
  const s = Rete._stato();
  assert.ok(s.frame <= 5000 && s.richieste <= 2000, JSON.stringify(s));
});

test('il corpo per il mondo della pagina è un\'espressione valida che porta la stessa regola', () => {
  const src = buildYouTubeCorpo();
  assert.doesNotThrow(() => new Function(`return ${src}`));
  assert.ok(src.includes(Y.versoNocookie.toString()) && src.includes(Y.origineNocookie.toString()));
});
