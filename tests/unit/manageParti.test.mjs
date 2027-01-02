// Le parti di Gestione uscite da manage.js (#634, #998, #3522). Quattro rotture silenziose possibili, come per la home
// (dashboardParti.test.mjs): un file che la pagina non carica, o carica dopo chi lo usa; un modulo che tocca il DOM
// mentre si carica; una parte che nessuno inizializza; un nome chiesto a `pagina` che nessuno offre.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'pages', 'manage');
const leggi = (f) => readFileSync(join(DIR, f), 'utf8');

// file → [globale, file che lo inizializza]
const PARTI = {
  'manageAutomazioni.js': ['SN_MANAGE_AUTOMAZIONI', 'manage.js'],
  'manageFasi.js': ['SN_MANAGE_FASI', 'manage.js'],
  'manageFusioni.js': ['SN_MANAGE_FUSIONI', 'manage.js'],
  'manageLivelli.js': ['SN_MANAGE_LIVELLI', 'manage.js'],
  'manageModelli.js': ['SN_MANAGE_MODELLI', 'manage.js'],
  'manageModelliSpesa.js': ['SN_MANAGE_MODELLI_SPESA', 'manageModelli.js'],
  'manageRighe.js': ['SN_MANAGE_RIGHE', 'manageLista.js'],
  'manageStatistiche.js': ['SN_MANAGE_STATISTICHE', 'manage.js'],
  'manageStatisticheDisegni.js': ['SN_MANAGE_STATISTICHE_DISEGNI', 'manageStatistiche.js'],
};
// Quelle che manage.js monta su `pagina`, in quest'ordine: una costante si legge solo da chi è già montato.
const MONTATE = Object.freeze({
  'manageAutori.js': 'SN_MANAGE_AUTORI',
  'manageRegistri.js': 'SN_MANAGE_REGISTRI',
  'manageAvviso.js': 'SN_MANAGE_AVVISO',
  'manageImmagini.js': 'SN_MANAGE_IMMAGINI',
  'manageFrase.js': 'SN_MANAGE_FRASE',
  'manageVivo.js': 'SN_MANAGE_VIVO',
  'manageCaricamento.js': 'SN_MANAGE_CARICAMENTO',
  'manageLettura.js': 'SN_MANAGE_LETTURA',
  'manageSegni.js': 'SN_MANAGE_SEGNI',
  'manageRisposta.js': 'SN_MANAGE_RISPOSTA',
  'manageAzioni.js': 'SN_MANAGE_AZIONI',
  'manageLista.js': 'SN_MANAGE_LISTA',
  'manageSezioni.js': 'SN_MANAGE_SEZIONI',
  'manageFiltri.js': 'SN_MANAGE_FILTRI',
  'manageConteggi.js': 'SN_MANAGE_CONTEGGI',
  'manageOrdine.js': 'SN_MANAGE_ORDINE',
  'manageLavorazione.js': 'SN_MANAGE_LAVORAZIONE',
  'manageBlocco.js': 'SN_MANAGE_BLOCCO',
  'manageRicerca.js': 'SN_MANAGE_RICERCA',
  'manageFiducia.js': 'SN_MANAGE_FIDUCIA',
  'manageSicurezza.js': 'SN_MANAGE_SICUREZZA',
  'manageAttese.js': 'SN_MANAGE_ATTESE',
  'manageMenuLista.js': 'SN_MANAGE_MENU_LISTA',
  'manageNatiFidati.js': 'SN_MANAGE_NATI_FIDATI',
  'manageMittente.js': 'SN_MANAGE_MITTENTE',
  'manageConversazione.js': 'SN_MANAGE_CONVERSAZIONE',
  'manageDettaglio.js': 'SN_MANAGE_DETTAGLIO',
  'manageAppScritte.js': 'SN_MANAGE_APP_SCRITTE',
  'manageApp.js': 'SN_MANAGE_APP',
});
for (const [f, globale] of Object.entries(MONTATE)) PARTI[f] = [globale, 'manage.js'];

// I nomi di un oggetto scritto su più righe: quelli elencati e quelli coi loro `get`; a parte, chi ha anche un `set`.
function nomiDi(testo) {
  const con = (verbo) => [...testo.matchAll(new RegExp(`\\b${verbo} (\\w+)\\(`, 'g'))].map((m) => m[1]);
  const elencati = testo.replace(/^\s*[gs]et .*$/gm, '').split(/[,\s]+/).filter((n) => /^\w+$/.test(n));
  return { nomi: [...elencati, ...con('get')], scrivibili: con('set') };
}
const fra = (s, da, a) => { const i = s.indexOf(da); assert.ok(i >= 0, `manca «${da}»`); return s.slice(i + da.length, s.indexOf(a, i + da.length)); };

test('ogni parte è fra gli <script> di Gestione, prima di chi la inizializza', () => {
  const html = leggi('manage.html');
  for (const [f, [, chi]] of Object.entries(PARTI)) {
    const at = html.indexOf(`src="${f}"`);
    assert.ok(at > 0, `${f} non è fra gli <script> di manage.html: il suo globale non esiste e Gestione muore all'avvio`);
    assert.ok(at < html.indexOf(`src="${chi}"`), `${f} è caricato dopo ${chi}, che lo inizializza mentre si carica`);
  }
});

test('una parte si carica senza toccare il DOM e registra solo il suo oggetto con init', () => {
  for (const [f, [globale]] of Object.entries(PARTI)) {
    // Né document né getElementById: se il modulo tocca il DOM mentre si carica, qui esplode.
    const sandbox = {};
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    assert.doesNotThrow(() => vm.runInContext(leggi(f), sandbox, { filename: f }),
      `${f} non si carica senza DOM: al caricamento registra e basta, il DOM lo tocca dentro init()`);
    const nuovi = Object.keys(sandbox).filter((k) => k !== 'window');
    assert.deepEqual(nuovi, [globale], `${f} deve registrare solo ${globale}`);
    assert.equal(typeof sandbox[globale].init, 'function', `${globale} non espone init(pagina)`);
  }
});

test('ogni parte viene inizializzata da chi la carica', () => {
  for (const [f, [globale, chi]] of Object.entries(PARTI)) {
    const n = leggi(chi).split(`window.${globale}.init(`).length - 1;
    assert.equal(n, 1, `${chi} deve chiamare ${globale}.init una volta (trovate ${n}): ${f} senza init non fa niente`);
  }
});

test('ogni nome che una parte chiede a `pagina` c’è quando le serve, e chi lo scrive ne trova il set', () => {
  const manage = leggi('manage.js');
  assert.deepEqual([...manage.matchAll(/monta\(window\.(\w+)\.init\(pagina\)\);/g)].map((m) => m[1]), Object.values(MONTATE));
  const base = nomiDi(fra(manage, 'const pagina = {', '\n  };'));
  const rimandi = fra(manage, 'for (const nome of [', ']) pagina[nome]').match(/\w+/g);
  const pronti = new Set([...base.nomi, ...rimandi]);
  const scrivibili = new Set(base.scrivibili);
  const offerti = new Set();
  for (const f of Object.keys(MONTATE)) {
    const s = leggi(f);
    const chiesti = s.includes('} = pagina;') ? nomiDi(fra(s, 'const {', '} = pagina;')).nomi : [];
    for (const n of chiesti) assert.ok(pronti.has(n), `${f} chiede «${n}» e quando si monta non c'è: resterebbe undefined`);
    const { nomi, scrivibili: suoi } = nomiDi(s.slice(s.lastIndexOf('\n    return {') + 13, s.lastIndexOf('};\n  }')));
    for (const n of nomi) { offerti.add(n); pronti.add(n); }
    for (const n of suoi) scrivibili.add(n);
  }
  for (const n of rimandi) assert.ok(offerti.has(n), `«${n}» è fra i rimandi di manage.js e nessuna parte lo offre: chiamarlo esplode`);
  for (const f of [...Object.keys(MONTATE), 'manage.js']) {
    for (const [, n, scritto] of leggi(f).matchAll(/\bpagina\.(\w+)( = )?/g)) {
      assert.ok(pronti.has(n), `${f} legge pagina.${n}, che nessuno offre`);
      if (scritto) assert.ok(scrivibili.has(n), `${f} scrive pagina.${n}, che si può solo leggere`);
    }
  }
});
