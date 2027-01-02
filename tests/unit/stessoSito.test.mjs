// «Stesso sito» ha una definizione sola (src/shared/stessoSito.js): il rumore anti-impronta e i cookie la
// chiamano entrambi, così uno script presente su alice.github.io e bob.github.io vede due browser diversi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const Sito = require('../../src/shared/stessoSito.js');
const FP = require('../../src/main/services/fingerprint.js');
const Cookies = require('../../src/main/services/cookies.js');

const seme = (url) => FP.configForHref(url).seed;

for (const mode of ['default', 'privacy']) {
  test(`impronte (${mode}): siti diversi sulla stessa piattaforma, sotto un suffisso nazionale o su IP diversi hanno semi diversi`, () => {
    FP.setMode({ security: { fingerprint: { mode } } });
    for (const [a, b] of [
      ['https://alice.github.io/', 'https://bob.github.io/progetto/'],
      ['https://uno.vercel.app/', 'https://due.vercel.app/'],
      ['https://blog-a.blogspot.com/', 'https://blog-b.blogspot.com/'],
      ['https://shop.com.tw/', 'https://altro.com.tw/'],
      ['https://negozio.co.id/', 'https://toko.co.id/'],
      ['https://tienda.com.co/', 'https://otra.com.co/'],
      ['https://uno.com.pe/', 'https://due.com.pe/'],
      ['https://ena.com.gr/', 'https://dio.com.gr/'],
      ['https://comune.bergamo.it/', 'https://altro.bergamo.it/'],
      ['https://uno.com.pg/', 'https://due.com.pg/'],
      ['https://a.chiyoda.tokyo.jp/', 'https://b.chiyoda.tokyo.jp/'],
      ['https://a.lib.ca.us/', 'https://b.lib.ca.us/'],
      ['https://x.公司.cn/', 'https://y.公司.cn/'],
      ['http://192.168.1.10/', 'http://10.0.1.10/'],
      ['http://[::1]:8080/', 'http://[fe80::1]/'],
      ['http://localhost:3000/', 'http://127.0.0.1:3000/'],
    ]) {
      assert.ok(seme(a) > 0 && seme(b) > 0, `${a} e ${b} devono essere protetti`);
      assert.notEqual(seme(a), seme(b), `${a} e ${b} sono due siti`);
    }
  });

  test(`impronte (${mode}): i sottodomini dello stesso sito condividono il seme`, () => {
    FP.setMode({ security: { fingerprint: { mode } } });
    for (const [a, b] of [
      ['https://a.example.com/', 'https://b.example.com/x'],
      ['https://news.bbc.co.uk/', 'https://www.bbc.co.uk/'],
      ['https://www.shop.com.tw/', 'https://shop.com.tw/cart'],
      ['https://www.alice.github.io/', 'https://alice.github.io/'],
      ['https://www.tienda.com.co/', 'https://tienda.com.co/carrito'],
      ['https://example.com./', 'https://EXAMPLE.com/'],
    ]) assert.equal(seme(a), seme(b), `${a} e ${b} sono lo stesso sito`);
    // accounts.google.com è esente dal rumore (login): il seme del suo sito resta quello di google.com.
    assert.equal(FP.seedForHref('https://accounts.google.com/'), FP.seedForHref('https://www.google.com/'));
    assert.equal(FP.seedForHref('https://accounts.google.com/'), seme('https://www.google.com/search?q=filo'));
  });
}

test('il sito di un indirizzo: dominio registrabile, piattaforme comprese, IP e localhost interi', () => {
  for (const [url, sito] of [
    ['https://accounts.google.com/', 'google.com'],
    ['https://news.bbc.co.uk/', 'bbc.co.uk'],
    ['https://example.com/', 'example.com'],
    ['https://alice.github.io/', 'alice.github.io'],
    ['https://myblog.wordpress.com/', 'wordpress.com'],
    ['https://github.io/', 'github.io'],
    ['http://192.168.1.10:8080/x', '192.168.1.10'],
    ['http://localhost:3000/', 'localhost'],
    ['alice.github.io', 'alice.github.io'],
    // Regole a jolly, a tre etichette, con eccezione e non latine: la sezione ICANN della lista pubblica intera.
    ['https://uno.com.pg/', 'uno.com.pg'],
    ['https://www.scuola.distretto.sch.uk/', 'scuola.distretto.sch.uk'],
    ['https://www.a.chiyoda.tokyo.jp/', 'a.chiyoda.tokyo.jp'],
    ['https://www.city.kawasaki.jp/', 'city.kawasaki.jp'],
    ['https://www.x.公司.cn/', 'x.xn--55qx5d.cn'],
    ['https://www.foo.kw/', 'foo.kw'],
  ]) assert.equal(Sito.sitoDi(url), sito, url);
  for (const vuoto of ['', '   ', null, undefined, 'about:blank', 'data:text/plain,x', 'non è un indirizzo']) {
    assert.equal(Sito.sitoDi(vuoto), null, String(vuoto));
  }
});

test('impronte e cookie chiamano la stessa funzione', () => {
  const vera = Sito.sitoDi;
  const viste = [];
  Sito.sitoDi = (url) => { viste.push(url); return 'sito-spia.test'; };
  try {
    assert.equal(Cookies.registrableOf('https://uno.example/'), 'sito-spia.test');
    FP.setMode({ security: { fingerprint: { mode: 'default' } } });
    assert.equal(FP.configForHref('https://due.example/').seed, FP.seedForOrigin('sito-spia.test'));
    assert.deepEqual(viste, ['https://uno.example/', 'https://due.example/']);
  } finally {
    Sito.sitoDi = vera;
  }
});

// #876 — una lista di suffissi fuori dal modulo è una seconda risposta a «stesso sito»: le due divergono in silenzio.
// Conta come elenco un suffisso scritto come tale: un suffisso nazionale ('co.uk'), un nome col punto davanti
// ('.github.io') o un pezzo di espressione (`github\.io`). Un sito che è anche una piattaforma ('vercel.app' fra i siti
// noti) è un sito, non un suffisso.
const SUFFISSI_AMMESSI = {
  'src/shared/stessoSito.js': '*',
  'src/shared/pslIcann.js': '*',
  'src/vendor/public-suffix-list/privata.js': '*',
  // Le piattaforme che servono i file di chiunque, l'elenco che stessoSito legge per il giudizio (#1427).
  'src/shared/piattaformeCondivise.js': '*',
  // I marchi di safebrowse: i domini ufficiali di ogni marchio, compresi quelli ospitati.
  'src/main/services/safebrowse/brands.js': '*',
  // Finché il feedback sul seme anti-impronta non la toglie.
  'src/main/services/fingerprint.js': '*',
  // Le voci della whitelist di safebrowse: gov.it vi copre ogni sito dello Stato, googleapis.com i servizi di Google.
  'src/main/services/safebrowse/whitelist.js': ['gov.it', 'googleapis.com'],
  // Gli host d'accesso dei fornitori d'identità, non dei siti: la finestra di login si riconosce dal suo host.
  'src/shared/authPopup.js': ['firebaseapp.com', 'amazoncognito.com'],
  // Il nome delle reti di casa (RFC 8375), che non ha un sito.
  'src/shared/urlNav.js': ['home.arpa'],
  // La home di Google Drive fra i siti che il modello scrive a memoria: un host esatto da riconoscere, non un suffisso.
  'src/shared/sitiComuni.js': ['drive.google.com'],
  // I domini degli Stati, dove un privato non registra: dicono se una fonte è ufficiale, non se due siti sono lo stesso.
  'src/shared/compitiRicorrenti.js': ['gov.it', 'gov.uk', 'gouv.fr', 'gob.es', 'gov.pt', 'gov.ie', 'gv.at'],
  // Il link di una bozza: la forma esatta di un caricamento di Filo, non un giudizio sul sito (#2124).
  'src/shared/domande.js': ['firebasestorage.googleapis.com'],
  // L'indirizzo esatto da cui si installa il 7-Zip costruito da noi (#4394).
  'src/shared/librerie.js': ['raw.githubusercontent.com'],
};

test('una sola lista di suffissi: la Public Suffix List di src/shared/stessoSito.js', () => {
  const radice = fileURLToPath(new URL('../../', import.meta.url));
  const T = { tutteLePiattaforme: true };
  const nazionale = (l) => !!(Sito.getDomainInfo(l, { soloPsl: true }) || {}).suffixOnly;
  const trovati = {};
  const giro = (dir) => {
    for (const nome of readdirSync(dir)) {
      const p = join(dir, nome);
      if (statSync(p).isDirectory()) { giro(p); continue; }
      if (!/\.(m?js)$/.test(nome)) continue;
      const rel = relative(radice, p).split('\\').join('/');
      if (SUFFISSI_AMMESSI[rel] === '*') continue;
      const testo = readFileSync(p, 'utf8');
      const visti = new Set();
      for (const m of testo.matchAll(/['"`](\.?)([a-z0-9-]+(?:\.[a-z0-9-]+)+)['"`]/g)) {
        if (m[1] ? Sito.piattaforma(m[2], T) : nazionale(m[2])) visti.add(m[2]);
      }
      for (const m of testo.matchAll(/((?:[a-z0-9-]+\\\.)+[a-z]{2,})/g)) {
        const l = m[1].replace(/\\\./g, '.');
        if (Sito.piattaforma(l, T)) visti.add(l);
      }
      const ammessi = SUFFISSI_AMMESSI[rel] || [];
      const nuovi = [...visti].filter((l) => !ammessi.includes(l));
      if (nuovi.length) trovati[rel] = nuovi;
    }
  };
  giro(join(radice, 'src'));
  assert.deepEqual(trovati, {}, 'chi deve sapere se due indirizzi sono lo stesso sito chiede a SN_STESSO_SITO');
});

test('la sentinella dei suffissi riconosce un elenco scritto a mano', () => {
  const T = { tutteLePiattaforme: true };
  for (const l of ['github.io', 'vercel.app', 'co.uk', 'com.au', 'blogspot.com', 'wordpress.com']) assert.ok(Sito.piattaforma(l, T), l);
  for (const l of ['google.com', 'alice.github.io', 'bbc.co.uk', 'mail.google.com', '192.168.1.1', '']) {
    assert.equal(Sito.piattaforma(l, T), false, l);
  }
});

// Una scelta salvata quando gov.it o com.co contavano come un sito solo non deve smettere di valere: la voce copre ancora
// i siti sotto di lei (fidati, banner, accessi, regole di paese); una voce che non è un suffisso resta un sito solo.
test('scelte salvate su un dominio diventato suffisso pubblico continuano a valere sui siti sotto di lui', () => {
  assert.equal(Sito.voceSalvata('https://www.agenziaentrate.gov.it/portale/', ['gov.it']), 'gov.it');
  assert.equal(Sito.voceSalvata('https://tienda.com.co/', new Set(['com.co'])), 'com.co');
  assert.equal(Sito.voceSalvata('https://comune.milano.it/', ['milano.it']), 'milano.it');
  assert.equal(Sito.voceSalvata('https://www.example.com/', ['example.com']), 'example.com');
  assert.equal(Sito.voceSalvata('https://alice.github.io/', ['github.io']), null, 'una piattaforma non copre i suoi utenti');
  assert.equal(Sito.voceSalvata('https://shop.example.com/', ['other.example.com']), 'other.example.com',
    'una voce col sottodominio vale per il suo sito: il vaso di cookie è uno per sito');
  assert.equal(Sito.voceSalvata('https://shop.example.org/', ['other.example.com']), null);
  assert.equal(Sito.voceSalvata('http://10.0.1.10/', ['1.10']), null);

  assert.equal(Cookies.partitionForUrl('https://www.agenziaentrate.gov.it/', new Set(['gov.it'])), 'persist:filo-priv-agenziaentrate.gov.it',
    'la voce vecchia tiene connesso il sito, nel vaso persistente del sito');
  assert.match(Cookies.partitionForUrl('https://alice.github.io/', new Set(['github.io'])), /^filo-priv-alice\.github\.io/);
  assert.equal(Cookies.isBannerSiteIn(['gov.it'], 'https://www.salute.gov.it/'), true);
  assert.equal(Cookies.isBannerSiteIn(['salute.gov.it'], 'https://www.inps.gov.it/'), false);

  const elenco = new Sito.ElencoSiti(['gov.it', 'esempio.it']);
  assert.ok(elenco.has('salute.gov.it') && elenco.has('esempio.it') && elenco.has('gov.it'));
  assert.ok(!elenco.has('altro.it') && !elenco.has('x.esempio.it') && !elenco.has(''));
});

// #796 giro 5 — un sito fidato scritto col suo sottodominio vale per il suo sito; il vaso persistente è sempre del sito,
// così una voce suffisso (co.uk) non unisce i siti sotto di lei. Il ciclo di vita dei vasi: tests/cookies-fidati-siti.spec.mjs.
test('la voce scritta col sottodominio vale per il sito; il vaso persistente è del sito', () => {
  assert.equal(Sito.voceSalvata('https://webmail.libero.it/', ['webmail.libero.it']), 'webmail.libero.it');
  assert.equal(Sito.voceSalvata('https://mail.google.com/', new Set(['mail.google.com'])), 'mail.google.com');
  assert.match(Cookies.partitionForUrl('https://webmail.libero.it/', new Set(['webmail.libero.it'])), /^persist:/);
  assert.ok(new Sito.ElencoSiti(['webmail.libero.it']).has('libero.it'));
  assert.equal(Sito.voceSalvata('https://alice.github.io/', ['bob.github.io']), null, 'due utenti della piattaforma restano due siti');
  assert.equal(Sito.voceSalvata('https://www.bbc.co.uk/', ['www.argos.co.uk']), null);

  const fidati = new Set(['co.uk']);
  const bbc = Cookies.partitionForUrl('https://www.bbc.co.uk/', fidati);
  assert.match(bbc, /^persist:/);
  assert.notEqual(Cookies.partitionForUrl('https://www.argos.co.uk/', fidati), bbc, 'una voce suffisso non unisce i siti sotto di lei');
});

// #876 — la stessa regola nelle pagine interne: il modulo vive in src/shared e prende i dati dagli <script> che lo precedono.
test('nelle pagine il modulo legge i dati dagli script caricati prima, senza require', async () => {
  const { runInNewContext } = await import('node:vm');
  const radice = new URL('../../', import.meta.url);
  const pagina = { URL };
  pagina.globalThis = pagina;
  for (const f of ['src/shared/pslIcann.js', 'src/vendor/public-suffix-list/privata.js', 'src/shared/piattaformeCondivise.js',
    'src/shared/stessoSito.js']) {
    runInNewContext(readFileSync(new URL(f, radice), 'utf8'), pagina, { filename: f });
  }
  const S = pagina.SN_STESSO_SITO;
  assert.equal(S.sitoDi('https://mail.google.com/mail/u/0/'), 'google.com');
  assert.equal(S.sitoDi('https://news.bbc.co.uk/'), 'bbc.co.uk');
  assert.equal(S.sitoDi('https://alice.github.io/'), 'alice.github.io');
  assert.equal(S.piattaforma('github.io'), true);
  assert.equal(S.sitoDellaVoce('mail.google.com'), Sito.sitoDellaVoce('mail.google.com'));
});

test('safebrowse riesporta la regola del modulo, non una sua copia', () => {
  const Psl = require('../../src/main/services/safebrowse/psl.js');
  assert.equal(Psl.getDomainInfo, Sito.getDomainInfo);
  assert.equal(Psl.isIpAddress, Sito.isIpAddress);
  assert.equal(Psl.PRIVATE_AVVISO, Sito.PRIVATE_AVVISO);
});

test('i fidati dove si resta connessi si leggono al loro sito, scritti come sottodominio o come indirizzo', () => {
  const settings = (trustedSites) => ({ security: { cookies: { mode: 'privacy', trustedSites } } });
  assert.deepEqual(Cookies.getTrustedSites(settings(['mail.google.com'])), ['google.com']);
  assert.deepEqual(Cookies.getTrustedSites(settings(['https://mail.google.com/mail/u/0/'])), ['google.com']);
  assert.deepEqual(Cookies.getTrustedSites(settings(['news.bbc.co.uk', 'www.bbc.co.uk', 'gov.it', 'alice.github.io'])),
    ['bbc.co.uk', 'gov.it', 'alice.github.io']);
  assert.deepEqual(Cookies.getTrustedSites({ security: { cookies: { loginWhitelist: ['webmail.libero.it'] } } }), ['libero.it']);
  for (const voce of ['mail.google.com', 'https://mail.google.com/mail/u/0/']) {
    const fidati = new Set(Cookies.getTrustedSites(settings([voce])));
    assert.equal(Cookies.partitionForUrl('https://mail.google.com/mail/u/0/', fidati), 'persist:filo-priv-google.com', voce);
    assert.equal(Cookies.partitionForUrl('https://accounts.google.com/', fidati), 'persist:filo-priv-google.com', voce);
  }
  const bbc = new Set(Cookies.getTrustedSites(settings(['news.bbc.co.uk'])));
  assert.equal(Cookies.partitionForUrl('https://www.bbc.co.uk/', bbc), 'persist:filo-priv-bbc.co.uk');
  assert.doesNotMatch(Cookies.partitionForUrl('https://www.argos.co.uk/', bbc), /^persist:/);
});
