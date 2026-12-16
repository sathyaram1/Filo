// #1304, #965.3 — l'elenco dei siti più visitati e i domini dei marchi: i siti veri non prendono l'avviso d'imitazione
// da nessuna delle tre strade (apertura, tasto destro, clic), i sosia sì. Regole: safebrowse/piuVisitati.js e signals.js.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const require = createRequire(import.meta.url);
require('../../src/shared/linkSospetto.js');
const LS = globalThis.SN_LINK_SOSPETTO;
const { evaluate, checkSync } = require('../../src/main/services/safebrowse/engine.js');
const { esaminaLink } = require('../../src/main/services/safebrowse/links.js');
const { piuVisitato, esente } = require('../../src/main/services/safebrowse/piuVisitati.js');
const { normalize } = require('../../src/main/services/safebrowse/normalize.js');
const { legitBrandOf } = require('../../src/main/services/safebrowse/brands.js');
const ELENCO = require('../../src/vendor/siti-piu-visitati/elenco.js');
const { dominiDa, pseudoRegistro, testoElenco } = await import('../../scripts/aggiorna-piu-visitati.mjs');

const url = (x) => (/^https?:/.test(x) ? x : 'https://' + x + '/');
// Le tre strade: l'avviso all'apertura, l'avviso del tasto destro, il verdetto pronto per il clic (#965).
const strade = (x) => ({
  apertura: !!evaluate(url(x)).imp,
  menu: LS.analizza(url(x)).some((c) => /^(typosquatting|omografo|nome_altrui):/.test(c)),
  clic: !!esaminaLink(url(x), checkSync),
});

const SITI_VERI = [
  // #1304: siti nazionali e ufficiali dei marchi, anche sulle piattaforme
  'www.amazon.com.mx', 'www.amazon.com.tr', 'www.amazon.sa', 'www.amazon.eg', 'www.amazon.com.be', 'www.ebay.com.hk',
  'www.yahoo.co.jp', 'www.google.com.mx', 'www.google.com.tr', 'www.google.co.za', 'www.netflixstudios.com', 'apple.news',
  'microsoftlearning.github.io', 'googlecreativelab.github.io', 'googleads.github.io', 'gmailblog.blogspot.com',
  'googleitalia.blogspot.com', 'microsoft-my.sharepoint.com', 'security.googleblog.com', 'android-developers.googleblog.com',
  'apple.co', 'revolut.me', 'www.aboutamazon.com', 'protonvpn.com', 'www.binance.us', 'transferwise.com', 'www.postemobile.it',
  // #965.3: accorciatori ufficiali e domini secondari
  'ebay.us', 'ebay.to', 'instagr.am', 'netflix.app.link', 'www.microsoft.it', 'www.microsoftedge.com', 'www.aboutamazon.it',
  'www.amazon.science', 'www.apple.com.cn', 'www.unicredit.eu',
  // i giri passati (#725.8, #732)
  'www.postepay.it', 'www.laposte.fr', 'service.ariba.com', 'www.isbank.com.tr', 'www.bancobpi.pt', 'steamdb.info', 'appleinsider.com',
  'www.telegraph.co.uk', 'www.cloud.it', 'www.imposte.it', 'spid.register.it', 'loginspid.infocamere.it', 'github.blog',
  'gls-poland.com', 'dhlecommerce.co.uk', 'steamuserimages-a.akamaihd.net', 'posteo.de', 'www.post.ch', 'www.mail.com',
  'netflix.shop', 'stripe.press', 'dropbox.tech', 'www.dropboxforum.com', 'www.google.com.hk', 'www.amazon.co.za', 'www.chase.co.uk',
  'www.microsofttranslator.com', 'www.unicreditbank.sk', 'www.dhlparcel.pl', 'www.poste.dz',
  // giro 3: siti ufficiali col nome che sembra una truffa (fra i marchi), e quelli tolti dai marchi perché l'elenco li copre
  'www.mybrt.it', 'www.tiktokshop.com', 'www.google.se', 'www.google.co.uk', 'ebay.com.my', 'aliexpress.ru', 'lnkd.in',
  'www.youtubekids.com', 'store.steampowered.com', 'www.steamgames.com', 'telegra.ph', 'www.jpmorganchase.com',
];

test('i siti veri dei marchi e quelli più visitati non prendono l’avviso d’imitazione da nessuna strada', () => {
  for (const s of SITI_VERI) assert.deepEqual(strade(s), { apertura: false, menu: false, clic: false }, s);
});

test('i sosia avvisano ancora da tutte e tre le strade, anche quando il dominio sotto è fra i più visitati', () => {
  for (const s of [
    'paypal-login.com', 'amazon-secure.net', 'paypal.support', 'netflix.top', 'amazon.shop', 'paypal-login.github.io',
    'paypallogin.github.io', 'paypal.com.be', 'paypal-login.posteo.de', 'www.paypal.com.posteo.de',
    // fra i più visitati, ma col marchio scritto con lettere finte
    'goog1e3111.com',
  ]) assert.deepEqual(strade(s), { apertura: true, menu: true, clic: true }, s);
  assert.equal(piuVisitato('goog1e3111.com'), true, 'l’esempio deve stare nell’elenco: se ne è uscito, scegline un altro');
  assert.equal(piuVisitato('posteo.de'), true, 'l’esempio deve stare nell’elenco: se ne è uscito, scegline un altro');
});

test('un sito in elenco perde l’avviso del marchio nel nome, non il resto dei controlli', () => {
  // posteo.de è a una lettera da Poste: fuori dall'elenco avviserebbe (safebrowseParoleComuni).
  const v = evaluate('https://posteo.de/', {}, { gsb: { listed: true, category: 'phishing' } });
  assert.equal(v.level, 'pericoloso');
  assert.equal(evaluate('https://posteo.de/', {}, { cert: { status: 'expired' } }).level, 'sospetto');
});

test('l’elenco è quello dei più visitati: in ordine, senza doppioni, ogni riga un sito, nel peso previsto', () => {
  const righe = ELENCO.domini.split('\n').filter(Boolean);
  assert.ok(righe.length > 50000 && righe.length < 150000, `${righe.length} domini`);
  for (let i = 1; i < righe.length; i++) assert.ok(righe[i - 1] < righe[i], `${righe[i - 1]} / ${righe[i]}`);
  assert.deepEqual(righe.filter(pseudoRegistro), []);
  const peso = statSync(new URL('../../src/vendor/siti-piu-visitati/elenco.js', import.meta.url)).size;
  assert.ok(peso > 500_000 && peso < 2_500_000, `${peso} byte`);
  for (const d of ['google.com', 'wikipedia.org', 'repubblica.it']) assert.equal(piuVisitato(d), true, d);
  for (const d of ['', 'paypal-login.com', 'com.be', 'zzzz-non-esiste.test']) assert.equal(piuVisitato(d), false, d);
});

test('la fonte e la licenza viaggiano con l’elenco', () => {
  const lic = readFileSync(new URL('../../src/vendor/siti-piu-visitati/LICENSE', import.meta.url), 'utf8');
  assert.match(lic, /Chrome UX Report/);
  assert.match(lic, /Creative Commons Attribution 4\.0/);
  assert.match(lic, new RegExp(ELENCO.mese));
  assert.match(ELENCO.fonte, /^https:\/\/raw\.githubusercontent\.com\/zakird\/crux-top-lists\//);
});

test('lo script tiene le origini fino al rango 100.000, ridotte al sito, senza i registri di secondo livello', () => {
  const csv = ['origin,rank', 'https://www.google.com,1000', 'https://mail.google.com,1000', 'https://www.amazon.com.be,10000',
    'https://utente.github.io,100000', 'https://1.2.3.4,1000', 'https://lontano.example,1000000', 'https://www.repubblica.it,50000'].join('\n');
  assert.deepEqual(dominiDa(csv), ['google.com', 'repubblica.it', 'utente.github.io']);
  assert.equal(pseudoRegistro('com.be'), true);
  assert.equal(pseudoRegistro('amazon.be'), false);
  assert.equal(pseudoRegistro('co.uk.esempio'), false);
  const testo = testoElenco({ fonte: 'x', mese: '2026-10', domini: ['a.it', 'b.it'] });
  const m = { exports: {} };
  new Function('module', testo)(m);
  assert.equal(m.exports.domini, '\na.it\nb.it\n');
  assert.ok(gzipSync(testo).length > 0);
});

// #725.8, #732 — un elenco solo: sui sosia e sui siti veri di tutti i giri le tre strade rispondono uguale.
test('confronto a tappeto: apertura, tasto destro e clic danno lo stesso verdetto su ogni esempio del pacchetto', () => {
  const SOSIA = [
    'poste.it.accesso-sicuro.net', 'intesasanpaolo.com.accesso.net', 'unicredit-sicurezza.com', 'whatsapp-web.com.accesso.net',
    'bancoposta-online.com', 'paypal.support', 'netflix.top', 'amazon.shop', 'paypallogin.github.io', 'apple-login.com',
    'chase-login.com', 'wise-transfer.com', 'аpplelogin.com', 'app1elogin.com', 'grnail.com', 'rnicrosoftlogin.com',
    'vvhatsapp-login.com', 'arnazonlogin.com', 'stearncommunity.com', 'paypa1.com', 'apply.com', 'goggle.com', 'amazone.com',
  ];
  const diversi = [];
  for (const s of [...SOSIA, ...SITI_VERI, 'amazonia.org', 'amazonite.com', 'rosebay.com', 'pineapple.github.io', 'otherwise.github.io',
    'google.github.io', 'amazon.github.io', 'improvvise.it', 'stearns.com']) {
    const r = strade(s);
    if (r.apertura !== r.menu || r.menu !== r.clic) diversi.push(`${s} ${JSON.stringify(r)}`);
  }
  assert.deepEqual(diversi, []);
  for (const s of SOSIA) assert.equal(strade(s).menu, true, s);
});

// #1816 — l'elenco misura le visite, non l'onestà: ci sono finiti dei sosia, che restano avvisati dalle tre strade.
test('un sosia che sta fra i più visitati avvisa ancora: nome da truffa o marchio con una lettera sbagliata', () => {
  const SOSIA_VISITATI = ['apple-paypal-inr.com', 'payindia-google.com', 'b2bamazon186.com', 'discord-ch.site', 'netflixsurveys.com',
    'tiktoklinksafety.com', 'stripe-club.com', 'winance.exchange', 'cocbase.net', 'googll.store', 'shopifya.net', 'icloudph.com'];
  for (const s of SOSIA_VISITATI) {
    assert.equal(piuVisitato(s), true, `${s} non è più nell'elenco: scegli un altro esempio`);
    assert.deepEqual(strade(s), { apertura: true, menu: true, clic: true }, s);
  }
});

test('una pagina ospitata fra i più visitati non è esente: il nome lo sceglie chi ci pubblica', () => {
  const ospitata = ELENCO.domini.split('\n').find((d) => /\.(github\.io|blogspot\.com)$/.test(d));
  assert.ok(ospitata, 'nessuna pagina ospitata nell’elenco: la prova va riscritta');
  assert.equal(piuVisitato(ospitata), true);
  assert.equal(esente(normalize(`https://${ospitata}/`)), false, ospitata);
  assert.equal(esente(normalize('https://repubblica.it/')), true);
});

// #1816 — il tasto destro e il clic leggono la destinazione di un rimando nello stesso modo.
test('dentro un rimando il tasto destro e il clic vedono lo stesso sosia', () => {
  for (const s of ['https://href.li/?https://paypal.support/', 'https://www.google.com/url?q=https://poste.it.accesso-sicuro.net/',
    'https://l.facebook.com/l.php?u=https%3A%2F%2Fpaypal.support%2F', 'https://urldefense.com/v3/__https://paypal.support/login__;!!abc',
    'https://web.archive.org/web/2020/https://paypal.support/', 'https://esempio.it/esci?next=https://paypal.support/',
    // giro 3: un rimando dentro un rimando, a due e a tre livelli
    'https://www.google.com/url?q=https://l.facebook.com/l.php?u=https%3A%2F%2Fpaypal.support%2F',
    'https://href.li/?https://www.google.com/url?q=https%3A%2F%2Fl.facebook.com%2Fl.php%3Fu%3Dhttps%253A%252F%252Fpaypal.support%252F']) {
    const r = strade(s);
    assert.deepEqual({ menu: r.menu, clic: r.clic }, { menu: true, clic: true }, s);
  }
  assert.deepEqual(strade('https://www.google.com/url?q=https://www.repubblica.it/'), { apertura: false, menu: false, clic: false });
  assert.deepEqual(strade('https://www.google.com/url?q=https://l.facebook.com/l.php?u=https%3A%2F%2Fwww.repubblica.it%2F'),
    { apertura: false, menu: false, clic: false });
});

// #1816 giro 3 — il nome di un sito vero prima della «@» si legge con la stessa regola dal tasto destro e al clic, anche
// quando è un indirizzo ufficiale intero (amazon.com.be) o un sito che l'elenco conosce e i marchi no (repubblica.it).
// google.se dal #1375 sta fra gli indirizzi di Google, e l'avviso nomina il marchio.
test('il nome di un sito vero prima della chiocciola: rosso dal tasto destro e avviso bloccante al clic', () => {
  for (const [u, nome] of [
    ['https://www.paypal.com@accesso-sicuro.net/login', 'PayPal'],
    ['https://www.poste.it%40verifica-conto.net@accesso-sicuro.net/', 'Poste Italiane'],
    ['https://www.amazon.com.be@accesso-sicuro.net/', 'Amazon'],
    ['https://netflix.app.link@accesso-sicuro.net/', 'Netflix'],
    ['https://www.amazon.de@accesso-sicuro.net/', 'Amazon'],
    ['https://www.google.se@accesso-sicuro.net/', 'Google'],
    ['https://www.repubblica.it@accesso-sicuro.net/', 'repubblica.it'],
    ['https://www.google.com/url?q=https://www.paypal.com@accesso-sicuro.net/', 'PayPal'],
  ]) {
    const e = LS.esame(u);
    assert.equal(e.grave, true, `${u}: ${JSON.stringify(e)}`);
    assert.ok(LS.avviso(e.codici).includes(nome), `${u}: ${LS.avviso(e.codici)}`);
    const c = esaminaLink(u, checkSync);
    assert.equal(c && c.level, 'pericoloso', `${u}: ${JSON.stringify(c)}`);
    assert.ok(c.message.title.includes(nome) && c.message.body.includes('accesso-sicuro.net'), JSON.stringify(c.message));
  }
  // Un nome che ricorda un marchio senza esserne il sito: avviso giallo da tutte e due.
  const u = 'https://secure-paypal@accesso-sicuro.net/';
  assert.equal(LS.esame(u).grave, false);
  assert.equal(esaminaLink(u, checkSync).level, 'sospetto');
  // Lo stesso sito prima e dopo, o un nome qualunque, non dice niente.
  for (const x of ['https://www.paypal.com@www.paypal.com/', 'https://mario@esempio-qualunque.it/', 'https://www.amazon.com.be@amazon.com.be/']) {
    assert.deepEqual(LS.analizza(x), [], x);
    assert.equal(esaminaLink(x, checkSync), null, x);
  }
});

test('telegra.ph, dove chiunque pubblica, non è un indirizzo di Telegram', () => {
  assert.equal(legitBrandOf('telegra.ph'), null);
  assert.deepEqual(strade('telegra.ph'), { apertura: false, menu: false, clic: false });
});
