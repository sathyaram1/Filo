// #1275 A, #718.5 — una regola sola legge le righe degli elenchi di siti, dalla pagina (elencoDaTesto) e dalla chat
// (la chiave dell'elenco, poi applicaElenco): più siti per riga, righe hosts e adblock, jolly, nomi noti, e le parole
// dopo un indirizzo con percorso che non spariscono. Ogni sito si riduce alla forma dell'elenco, uguale da tutte e due.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
for (const m of ['constants', 'contenutoEsterno', 'nomiSito', 'stessoSito', 'dominiGoogle', 'eseguibili', 'tasti', 'preferences']) require(`../../src/shared/${m}.js`);
const N = globalThis.SN_NOMI_SITO;
const P = globalThis.SN_PREF;

const RIGHE = {
  'docs.google.com, figma.com': ['docs.google.com', 'figma.com'],
  'docs.google.com figma.com': ['docs.google.com', 'figma.com'],
  'docs.google.com\tfigma.com': ['docs.google.com', 'figma.com'],
  'https://docs.google.com/document/d/1 figma.com': ['docs.google.com', 'figma.com'],
  '0.0.0.0 reddit.com': ['reddit.com'],
  '127.0.0.1 reddit.com # pubblicità': ['reddit.com'],
  '||youtube.com^': ['youtube.com'],
  '||ads.esempio.it^$third-party': ['ads.esempio.it'],
  '*.twitch.tv': ['twitch.tv'],
  'facebook': ['facebook.com'],
  'twitter': ['x.com'],
};

test('pagina: ogni riga dà tutti i suoi siti, in ogni formato, senza avvisi', () => {
  for (const [riga, siti] of Object.entries(RIGHE)) {
    const r = N.elencoDaTesto(riga);
    assert.deepEqual([r.valid, r.invalid], [siti, []], riga);
  }
  // Un elenco hosts o adblock incollato intero: le intestazioni e i commenti non sono siti da dire.
  const lista = N.elencoDaTesto('[Adblock Plus 2.0]\n! Titolo: distrazioni\n||youtube.com^\n# hosts\n0.0.0.0 reddit.com\n0.0.0.0 www.tiktok.com');
  assert.deepEqual([lista.valid, lista.invalid], [['youtube.com', 'reddit.com', 'tiktok.com'], []]);
});

test('chat: le stesse righe aggiunte ai siti bloccati danno gli stessi siti della pagina', () => {
  const s = P.setterDi('security.siteBlock.blacklist');
  for (const [riga, siti] of Object.entries(RIGHE)) {
    const o = s.build(`aggiungi ${riga}`);
    assert.ok(o && o.elenco, `${riga}: ${o && o.rifiuto}`);
    assert.deepEqual(P.applicaElenco(o.elenco, { security: { siteBlock: { blacklist: [] } } }).partial.security.siteBlock.blacklist, siti, riga);
  }
});

test('#718.5: le parole dopo un indirizzo con percorso si dicono, dalla pagina e dalla chat', () => {
  for (const [riga, resto] of [['https://banca.it/login studio rossi', 'studio rossi'], ['https://banca.it/login conto di mario', 'conto di mario']]) {
    const r = N.elencoDaTesto(riga);
    assert.deepEqual(r.valid, ['banca.it'], riga);
    assert.deepEqual(r.invalid, [resto], riga);
    assert.equal(N.testoDaElenco(r.valid, r.scartate), `banca.it\n${resto}`, 'la parte non usata torna nella casella');
    const chat = P.setterDi('security.pagineDelicate.siti').build(`aggiungi ${riga}`);
    assert.match(String(chat && chat.rifiuto), new RegExp(`«${resto}»`), `${riga}: la chat dice la parte non usata`);
  }
});

test('una regola di blocco che non vuol dire il sito intero, o un nome ambiguo, ha l\'avviso', () => {
  for (const riga of ['@@||esempio.it^', 'youtube.com##.pubblicita', 'amazon', 'faceb']) {
    assert.deepEqual(N.elencoDaTesto(riga).invalid, [riga], riga);
  }
});

test('chat: un sito detto in un\'altra forma trova la voce dell\'elenco, ridotto come lo riduce la pagina', () => {
  const blocco = P.setterDi('security.siteBlock.blacklist').build('togli www.YouTube.com');
  const correnti = { security: { siteBlock: { blacklist: N.elencoDaTesto('youtube.com\nreddit.com').valid } } };
  assert.deepEqual(P.applicaElenco(blocco.elenco, correnti).partial.security.siteBlock.blacklist, ['reddit.com']);
  const banner = P.setterDi('security.cookies.bannerSites').build('aggiungi mail.google.com');
  assert.deepEqual(P.applicaElenco(banner.elenco, { security: { cookies: { bannerSites: [] } } }).partial.security.cookies.bannerSites, ['google.com']);
  const fidati = P.setterDi('security.cookies.trustedSites').build('aggiungi ||docs.google.com^');
  assert.deepEqual(fidati.elenco.voci, ['google.com']);
});
