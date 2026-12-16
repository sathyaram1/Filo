// #1375 — le forme che in quattro giri di verifica tornavano senza avviso (sigla di un paese, lettera raddoppiata con
// una parola, trattino dentro il marchio, marchio davanti a un altro sito, nome intero fuori posto, refuso di una
// lettera): un modello rigenerato non le riapre. Con il pavimento delle regole di prima (D-167, signals.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { evaluate } = require('../../src/main/services/safebrowse/engine.js');
require('../../src/shared/linkSospetto.js');
const LS = globalThis.SN_LINK_SOSPETTO;

const nelMenu = (u) => LS.analizza(u).some((c) => /^(typosquatting|omografo|nome_altrui):/.test(c));
const senzaAvviso = (h) => evaluate('https://' + h + '/').level === 'safe' || !nelMenu('https://' + h + '/');

test('i nomi classici delle forme di prima danno l’avviso, all’apertura e nel menu', () => {
  const nomi = ['paypal-it.com', 'poste-it.com', 'it-poste.com', 'postepay-it.com', 'unicredit-it.com', 'google-it.com',
    'amazonn-account.com', 'microsoftt-login.com', 'ama-zon.com', 'micro-soft.com', 'goo-gle.com',
    'gmail.sicurezza-clienti.com', 'google.area-riservata.info', 'yahoo.avviso-conto.com', 'aople.com', 'gmsil.com',
    'googlehelp.com', 'appleaccount.github.io', 'posteitalia.com',
    'amazon.online', 'microsoft.site', 'google.xyz', 'apple.shop', 'poste.online', 'unicredit.info',
    'amazon.wixsite.com', 'microsoft.netlify.app', 'google.web.app', 'poste.firebaseapp.com',
    'microsoft.com.secure-verify.net', 'google.com.secure-verify.net', 'apple.com.secure-verify.net', 'login.gmail.com.verifica-utente.it',
    'amazon24.com', 'google-2024.com', 'myapple.com', 'myicloud.com', 'gmal.com', 'appe.com', 'iclud.com', 'postee.com'];
  assert.deepEqual(nomi.filter(senzaAvviso), []);
});

// Il marchio corto (ebay, poste) con una lettera raddoppiata o tolta non lo prendono né le regole di main dal #1816 né il
// modello di adesso: il tetto tiene quello che c'è, e il prossimo modello non deve perderne altri.
const TETTO = { 'lettera raddoppiata e parola': 0.11 };

const MARCHI = ['paypal', 'amazon', 'microsoft', 'google', 'apple', 'netflix', 'facebook', 'instagram', 'linkedin', 'ebay',
  'yahoo', 'gmail', 'icloud', 'poste', 'unicredit', 'outlook', 'dropbox', 'binance', 'coinbase'];
const FAMIGLIE = {
  'sigla di un paese': (b) => ['it', 'ita', 'italy', 'eu', 'us', 'de', 'es', 'ch'].map((s) => `${b}-${s}.com`),
  'lettera raddoppiata e parola': (b) => ['account', 'login', 'secure', 'online'].map((p) => `${b}${b.slice(-1)}-${p}.com`),
  'trattino dentro il marchio': (b) => Array.from({ length: b.length - 1 }, (_, i) => `${b.slice(0, i + 1)}-${b.slice(i + 1)}.com`),
  'marchio davanti a un altro sito': (b) => ['clienti-servizi.org', 'area-riservata.info', 'sicurezza-clienti.com', 'avviso-conto.com']
    .map((d) => `${b}.${d}`),
  'altro suffisso': (b) => ['xyz', 'top', 'shop', 'online', 'site', 'info', 'store', 'click', 'live'].map((t) => `${b}.${t}`),
  piattaforma: (b) => ['wixsite.com', 'netlify.app', 'web.app', 'vercel.app', 'pages.dev', 'firebaseapp.com', 'herokuapp.com',
    'weebly.com', 'blogspot.com', 'webflow.io'].map((p) => `${b}.${p}`),
  'davanti a un dominio finto': (b) => [`${b}.com.secure-verify.net`, `${b}.com.account-check.top`, `login.${b}.com.verifica-utente.it`,
    `www.${b}.it.sicurezza-conto.com`, `${b}.com.x7241.ru`],
  'numero o my': (b) => [`${b}24.com`, `${b}-2024.com`, `my${b}.com`, `${b}365.it`],
  'una lettera in più o in meno': (b) => [b + 'e', b + 'a', ...Array.from({ length: b.length - 2 }, (_, i) => b.slice(0, i + 1) + b.slice(i + 2))]
    .map((s) => s + '.com'),
};

for (const [nome, forme] of Object.entries(FAMIGLIE)) {
  test(`${nome}: quasi sempre un avviso`, () => {
    const tutti = MARCHI.flatMap(forme);
    const persi = tutti.filter(senzaAvviso);
    assert.ok(persi.length / tutti.length < (TETTO[nome] || 0.05), `${persi.length}/${tutti.length} senza avviso: ${persi.slice(0, 30).join(', ')}`);
  });
}
