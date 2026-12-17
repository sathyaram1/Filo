// #760 — il riquadro di terzi rotto dai cookie: quando le regole bastano, quando si chiede al modello, come si legge
// la sua risposta.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const R = require(join(__dirname, '..', '..', 'src', 'main', 'services', 'riquadriRottiRegole.js'));

test('il segnaposto noto di un servizio si riconosce a regole, col nome del servizio', () => {
  assert.deepEqual(R.riconosci({ host: 'www.instagram.com', testo: 'Log in to see photos and videos from friends.' }), { nome: 'Instagram', via: 'regola' });
  assert.deepEqual(R.riconosci({ host: 'platform.twitter.com', testo: 'Something went wrong, but don’t fret — let’s give it another shot.' }), { nome: 'X', via: 'regola' });
  assert.deepEqual(R.riconosci({ host: 'www.youtube-nocookie.com', testo: 'Accedi per confermare che non sei un bot' }), { nome: 'YouTube', via: 'regola' });
  assert.equal(R.riconosci({ host: 'disqus.com', testo: 'We were unable to load Disqus.' }).nome, 'Disqus');
});

test('la frase che chiede i cookie vale per qualunque riquadro, anche di un servizio che Filo non conosce', () => {
  assert.deepEqual(R.riconosci({ host: 'embed.sconosciuto.io', testo: 'Per vedere il contenuto attiva i cookie.' }), { nome: null, via: 'regola' });
  assert.ok(R.riconosci({ host: 'player.esempio.de', testo: 'Bitte Cookies aktivieren' }));
  assert.ok(R.riconosci({ host: 'x.example', testo: 'Please enable third-party cookies to continue' }));
});

test('un riquadro che funziona non si riconosce: il testo di un post qualunque, o il segnaposto di un altro servizio', () => {
  assert.equal(R.riconosci({ host: 'www.instagram.com', testo: 'Foto di gattini al mare, 120 like' }), null);
  // «Log in to see» su un dominio che non è Instagram non è il segnaposto di Instagram.
  assert.equal(R.riconosci({ host: 'www.esempio.it', testo: 'Log in to see more' }), null);
  assert.equal(R.riconosci({ host: 'www.instagram.com', testo: '' }), null);
});

test('google.com conta come Google Maps solo sull\'indirizzo delle mappe', () => {
  assert.equal(R.servizioDi('www.google.com', '/maps/embed?pb=1').nome, 'Google Maps');
  assert.equal(R.servizioDi('maps.google.com', '/').nome, 'Google Maps');
  assert.equal(R.servizioDi('accounts.google.com', '/signin'), null);
  assert.equal(R.riconosci({ host: 'accounts.google.com', percorso: '/signin', testo: 'Sign in to continue' }), null);
});

test('il modello si chiama solo per un riquadro che sembra rotto: vuoto, errore, invito ad accedere', () => {
  const misura = { larghezza: 500, altezza: 400 };
  assert.equal(R.sembraRotto({ ...misura, testo: '', media: 0 }), true);
  assert.equal(R.sembraRotto({ ...misura, testo: 'Errore: contenuto non disponibile', media: 0 }), true);
  assert.equal(R.sembraRotto({ ...misura, testo: 'Accedi per continuare', media: 0 }), true);
  assert.equal(R.sembraRotto({ ...misura, testo: 'Accedi', media: 0, password: true }), true);
});

test('un riquadro che funziona, una pubblicità o un pixel invisibile non arrivano al modello', () => {
  const misura = { larghezza: 500, altezza: 400 };
  // Contenuto vero con un «Accedi» accanto: funziona.
  assert.equal(R.sembraRotto({ ...misura, testo: 'Accedi · Il mio post sulle vacanze', media: 2 }), false);
  // Un articolo lungo che nomina un errore funziona.
  const lungo = Array.from({ length: 120 }, (_, i) => `parola${i}`).join(' ') + ' error';
  assert.equal(R.sembraRotto({ ...misura, testo: lungo, media: 0 }), false);
  // Formati delle pubblicità e riquadri troppo piccoli.
  assert.equal(R.sembraRotto({ larghezza: 300, altezza: 250, testo: '', media: 0 }), false);
  assert.equal(R.sembraRotto({ larghezza: 728, altezza: 90, testo: '', media: 0 }), false);
  assert.equal(R.sembraRotto({ larghezza: 1, altezza: 1, testo: '', media: 0 }), false);
  // Un video che si vede.
  assert.equal(R.sembraRotto({ ...misura, testo: '', media: 1 }), false);
});

test('la domanda al modello porta l\'immagine del riquadro e il sito che dice il main', () => {
  const m = R.messaggi({ immagine: 'data:image/jpeg;base64,AAA', sito: 'spotify.com' });
  const u = m.find((x) => x.role === 'user');
  assert.ok(u.content.some((p) => p.type === 'image_url' && p.image_url.url === 'data:image/jpeg;base64,AAA'));
  assert.ok(u.content.some((p) => p.type === 'text' && p.text.includes('spotify.com')));
});

test('la risposta del modello: solo il formato chiesto; il nome si mostra solo se il sito lo conferma', () => {
  assert.deepEqual(R.leggiRisposta('{"rotto": true, "servizio": "Spotify"}', 'spotify.com'), { rotto: true, nome: 'Spotify' });
  assert.deepEqual(R.leggiRisposta('Ecco: {"rotto": false, "servizio": "Spotify"}', 'spotify.com'), { rotto: false, nome: 'Spotify' });
  // Un nome che il sito non conferma (o un testo scritto dal riquadro) lascia il posto al nome del sito.
  assert.deepEqual(R.leggiRisposta('{"rotto": true, "servizio": "La tua banca"}', 'esempio.io'), { rotto: true, nome: 'esempio.io' });
  assert.equal(R.leggiRisposta('{"rotto": true, "servizio": "<b>x</b>"}', 'x.io').nome, 'x.io');
  // Fuori formato: «non so», e non si mostra niente.
  assert.equal(R.leggiRisposta('sì, è rotto', 'esempio.io'), null);
  assert.equal(R.leggiRisposta('{"rotto": "sì"}', 'esempio.io'), null);
  assert.equal(R.leggiRisposta('', 'esempio.io'), null);
});

test('un riquadro che mostra il suo contenuto non è rotto per una frase sui cookie o un segnaposto in mezzo al testo', () => {
  const lungo = Array.from({ length: 120 }, (_, i) => `notizia${i}`).join(' ');
  assert.equal(R.riconosci({ host: 'widget.esempio.org', testo: `${lungo} continue to accept cookies or change settings` }), null);
  assert.equal(R.riconosci({ host: 'www.facebook.com', percorso: '/plugins/page.php', testo: `${lungo} This content isn't available right now` }), null);
  // Le parole contate dal riquadro valgono anche quando il testo che arriva è tagliato.
  assert.equal(R.riconosci({ host: 'widget.esempio.org', testo: 'Please enable cookies', parole: 300 }), null);
  assert.ok(R.riconosci({ host: 'widget.esempio.org', testo: 'Please enable cookies to see this content', parole: 7 }));
});

test('il nome dato dal modello vale solo se è il nome del sito, non se il sito lo contiene', () => {
  assert.equal(R.leggiRisposta('{"rotto": true, "servizio": "Instagram"}', 'instagram-accesso.xyz').nome, 'instagram-accesso.xyz');
  assert.equal(R.leggiRisposta('{"rotto": true, "servizio": "Facebook"}', 'facebook-video-login.net').nome, 'facebook-video-login.net');
  assert.equal(R.leggiRisposta('{"rotto": true, "servizio": "BBC"}', 'bbc.co.uk').nome, 'BBC');
  assert.equal(R.leggiRisposta('{"rotto": true, "servizio": "Sound Cloud"}', 'soundcloud.com').nome, 'Sound Cloud');
  assert.equal(R.leggiRisposta('{"rotto": true, "servizio": "Ko-fi"}', 'ko-fi.com').nome, 'Ko-fi');
});

// #592.21 — Il nome sta nel titolo e nel testo della domanda, fra le parole di Filo: con le lettere del sito ma
// punteggiatura e a capo liberi chiudeva le virgolette, e un altro alfabeto ci scriveva una frase intera.
test('il nome del modello non porta virgolette, a capo o lettere di altri alfabeti nella domanda di Filo', () => {
  for (const servizio of ['Band»\n\n«Camp', 'Band" "Camp', 'Bandcamp Подтвердите это', 'Band,  Camp', 'Band\nCamp', 'Bandcamp: ok']) {
    assert.equal(R.leggiRisposta(JSON.stringify({ rotto: true, servizio: servizio }), 'bandcamp.com').nome, 'bandcamp.com', servizio);
  }
  assert.equal(R.leggiRisposta('{"rotto": true, "servizio": "Band Camp"}', 'bandcamp.com').nome, 'Band Camp');
});

test('un contenuto che non c\'è più non si propone a regole, di nessun servizio: decide il modello', () => {
  const casi = [
    ['www.tiktok.com', '/embed/v2/7212345678901234567', 'Video currently unavailable'],
    ['www.facebook.com', '/plugins/post.php', 'This content isn\'t available right now'],
    ['www.facebook.com', '/plugins/video.php', 'Questo contenuto non è disponibile al momento'],
    ['w.soundcloud.com', '/player/', 'This track is not available.'],
    ['www.instagram.com', '/p/abc/embed', 'Sorry, this post was deleted. Log in to see more'],
    ['platform.twitter.com', '/embed/Tweet.html', 'This post is private'],
  ];
  const misura = { larghezza: 400, altezza: 300, media: 0 };
  for (const [host, percorso, testo] of casi) {
    assert.equal(R.riconosci({ host, percorso, testo }), null, `${host}: «${testo}»`);
    assert.equal(R.sembraRotto({ ...misura, testo }), true, `al modello: «${testo}»`);
  }
  // Se il riquadro chiede proprio i cookie, la regola vale anche col contenuto non disponibile.
  assert.ok(R.riconosci({ host: 'player.esempio.io', testo: 'Video non disponibile: attiva i cookie per vederlo' }));
});

// Quattro punti con la stessa regola scritta a mano: correggerne uno lasciava una proposta che torna, o che si chiude
// dove non deve (#760.2).
test('il raggio del «No» si decide in un punto solo, e registro, racconto, proposta tardiva e ritiro passano da lì', () => {
  const src = readFileSync(join(__dirname, '..', '..', 'src', 'main', 'services', 'riquadriRotti.js'), 'utf8');
  const codice = src.split('\n').filter((r) => !/^\s*\/\//.test(r));
  const usi = codice.filter((r) => /\brifiutate\b/.test(r)).map((r) => r.trim().split(/[\s(]/).slice(0, 2).join(' '));
  assert.deepEqual(usi, ['const rifiutate', 'function ricordaNo', 'function sottoUnNo']);
  assert.equal(codice.filter((r) => /servizio\}\|\$\{/.test(r)).length, 1, 'la chiave del «No» si compone solo in chiaveNo');
  assert.doesNotMatch(src, /\.ospite\s*===/, 'nessun confronto a mano del sito: il raggio lo dice sottoUnNo');
  const corpo = (nome) => (src.match(new RegExp(`\\n(?:async )?function ${nome}\\([\\s\\S]*?\\n\\}\\n`)) || [''])[0];
  assert.match(corpo('proponi'), /\bsottoUnNo\(c\)/);
  assert.match(corpo('segnala'), /\bsottoUnNo\(c\)/);
  assert.match(corpo('risposta'), /\bricordaNo\(p\)[\s\S]*ritiraProposte\(sottoUnNo\)/);
});
