// I tempi di risposta dei contatori (#3181): gli elenchi chiusi confrontati col codice, la sentinella della privacy (un
// indirizzo, un titolo, un testo libero non escono), il servizio del main e le somme dell'owner.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
for (const f of ['constants', 'tasti', 'modelUsage', 'capabilities', 'actionLevels', 'autonomia', 'onboarding', 'cambi', 'contatoriGiornalieri', 'disposizioneIcone', 'contatoriTempi']) {
  require(join(ROOT, 'src', 'shared', `${f}.js`));
}
const T = globalThis.SN_CONTATORI_TEMPI;
const Tempi = require(join(ROOT, 'src', 'main', 'services', 'contatoriTempi.js'));
const TempiSomme = require(join(ROOT, 'src', 'main', 'services', 'contatoriTempiSomme.js'));
const leggi = (p) => readFileSync(join(ROOT, p), 'utf8');

// Un servizio dei contatori finto: tiene l'ora in memoria e ricorda con che incognito è stato chiamato.
function finto() {
  const ora = {};
  const chiamate = [];
  return { ora, chiamate, contatori: { tempi: (fn, opz) => { chiamate.push(opz); fn(ora); return Promise.resolve(true); } } };
}
const PC = () => ({ ram: 'g8', core: 'c4' });

test('gli elenchi chiusi sono copie del codice: icone, schede di Gestione, pagine e selettori', () => {
  assert.deepEqual([...T.ICONE], Object.keys(globalThis.SN_DISPOSIZIONE_ICONE.ICONE), 'le icone di SN_DISPOSIZIONE_ICONE');
  const tabs = [...leggi('src/pages/manage/manage.html').matchAll(/class="mg-tab[^"]*" data-tab="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...T.SCHEDE_GESTIONE].sort(), [...new Set(tabs)].sort(), 'le schede di Gestione');
  const cartelle = readdirSync(join(ROOT, 'src', 'pages')).filter((d) => statSync(join(ROOT, 'src', 'pages', d)).isDirectory());
  for (const d of cartelle) {
    if (['menu', 'riquadri', 'dashboard'].includes(d)) continue;
    assert.ok(T.PAGINE_INTERNE.includes(d), `la pagina ${d} manca: i suoi gesti sarebbero «altro.altro»`);
  }
  const shell = leggi('src/renderer/shell.html');
  for (const [sel] of T.DERIVATI.shell) {
    const id = /#([\w-]+)/.exec(sel);
    if (id) assert.match(shell, new RegExp(`id="${id[1]}"`), `${sel} non c'è più nella shell`);
  }
  const home = leggi('src/pages/dashboard/dashboard.html');
  for (const [sel] of T.DERIVATI.newtab) assert.match(home, new RegExp(`id="${sel.slice(1)}"`), `${sel} non c'è più nella home`);
  // Ogni nome intero di un selettore è nell'elenco della sua pagina.
  for (const [p, regole] of Object.entries(T.DERIVATI)) {
    for (const [, zona, attr] of regole) if (!attr) assert.ok(T.ELEMENTI[p].includes(zona), `${p}.${zona} fuori dall'elenco`);
  }
  // Ogni data-misura scritto nel codice è un nome dell'elenco della sua pagina.
  for (const [file, pagina] of [['src/pages/manage/manage.html', 'manage'], ['src/pages/manage/manageTempi.js', 'manage']]) {
    for (const m of leggi(file).matchAll(/(?:data-misura="|dataset\.misura = ')([^"']+)/g)) {
      assert.ok(T.ELEMENTI[pagina].includes(m[1]), `${m[1]} in ${file} non è nell'elenco di ${pagina}`);
    }
  }
});

test('la superficie viene dall’indirizzo di Filo; una pagina web non ne ha', () => {
  assert.equal(T.paginaDi('filo://shell/shell.html'), 'shell');
  assert.equal(T.paginaDi('filo://shell/barra.html'), 'barra');
  assert.equal(T.paginaDi('filo://shell/avvisi.html'), 'avvisi');
  assert.equal(T.paginaDi('filo://menu/'), 'menu');
  assert.equal(T.paginaDi('filo://riquadri/riquadri.html#12'), 'riquadri');
  assert.equal(T.paginaDi('filo://manage/manage.html?tab=contatori'), 'manage');
  assert.equal(T.paginaDi('filo://newtab/'), 'newtab');
  assert.equal(T.paginaDi('filo://sconosciuta/'), 'altro');
  assert.equal(T.paginaDi('https://banca.example/filo://manage/'), '');
  assert.equal(T.paginaDi('file:///home/x/filo.html'), '');
});

test('il nome lo dà il codice: data-misura, poi gli attributi già scritti, mai il testo dell’elemento', () => {
  const el = (attrs, padre = null) => ({
    attrs, dataset: Object.fromEntries(Object.entries(attrs).filter(([k]) => k.startsWith('data-')).map(([k, v]) => [k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase()), v])),
    textContent: 'Estratto conto di Mario',
    getAttribute(k) { return this.attrs[k]; },
    closest(sel) {
      for (let n = this; n; n = n.padre) {
        if (sel === '[data-misura]' && n.attrs['data-misura']) return n;
        if (sel === '[data-id]' && n.attrs['data-id']) return n;
        if (sel === '.mg-tab[data-tab]' && n.attrs['data-tab']) return n;
      }
      return null;
    },
    padre,
  });
  assert.equal(T.candidatoDi('manage', el({}, el({ 'data-misura': 'contatori.rileggi' }))), 'contatori.rileggi');
  assert.equal(T.candidatoDi('barra', el({ 'data-id': 'help' })), 'icone.help');
  assert.equal(T.candidatoDi('manage', el({ 'data-tab': 'contatori' })), 'schede.contatori');
  assert.equal(T.candidatoDi('editor', el({})), '', 'senza attributi non ha nome');
  assert.equal(T.candidatoDi('barra', null), '');
});

test('privacy: chi scrive accetta solo nomi dell’elenco chiuso e fasce; un indirizzo, un titolo, un testo libero diventano «altro»', () => {
  const f = finto();
  const s = Tempi.crea({ contatori: f.contatori, pc: PC, log: () => {} });
  s.gesti('barra', [
    { e: 'icone.help', g: 'clic', ms: 12 },
    { e: 'https://banca.example/conto?id=42', g: 'clic', ms: 140 },
    { e: 'Estratto conto - Banca Rossi', g: 'destro', ms: 40 },
    { e: 'ciao come stai, mi chiamo Mario', g: 'tasto', ms: 900, testo: 'ciao come stai', url: 'https://x.example' },
    { e: 'icone.help', g: 'clic', ms: '35' },
    { e: 'icone.help', g: 'scorri', ms: 10 },
    { a: 'barra_home', ms: 30 },
  ]);
  const g = T.dati(f.ora).gesti;
  assert.deepEqual(Object.keys(g).sort(), ['barra.altro:clic:ms200', 'barra.altro:destro:ms50', 'barra.altro:tasto:s1', 'barra.icone.help:clic:ms50']);
  assert.deepEqual(T.dati(f.ora).attese, {}, 'la barra della home vale solo dalla home');
  const doc = T.documento({ pseudonimo: 'b'.repeat(20), chiave: '2026-12-14T09', app: '0.3.13', os: 'win', dati: f.ora });
  assert.equal(T.valida(doc).ok, true, T.valida(doc).motivo);
  const uscita = JSON.stringify(doc);
  for (const parola of ['banca', 'http', 'Estratto', 'Mario', 'ciao', 'example']) assert.ok(!uscita.includes(parola), `«${parola}» è uscito`);
  assert.deepEqual([doc.ram, doc.core], ['g8', 'c4'], 'la classe del PC accanto alle misure');
  // Una chiave scritta a mano nell'ora (un disco manomesso, un modulo che sbaglia) non esce: il documento si ricostruisce.
  T.dati(f.ora).gesti['barra.https://banca.example:clic:ms50'] = 3;
  T.dati(f.ora).gesti['manage.schede.banca-example:clic:ms50'] = 3;
  const doc2 = T.documento({ pseudonimo: 'b'.repeat(20), chiave: '2026-12-14T09', app: '0.3.13', os: 'win', dati: f.ora });
  assert.ok(!JSON.stringify(doc2).includes('banca'), 'fuori dall’elenco chiuso non esce, anche con la forma giusta');
  assert.equal(T.valida({ ...doc2, gesti: { ...doc2.gesti, 'manage.schede.banca-example:clic:ms50': '1' } }).ok, false);
});

test('ogni chiave di un documento sta nell’elenco chiuso intero (confronto a macchina)', () => {
  const f = finto();
  const s = Tempi.crea({ contatori: f.contatori, pc: PC, adesso: () => 1000, fotogramma: async () => 1050, log: () => {} });
  for (const p of T.PAGINE) for (const g of T.GESTI) s.gesti(p, [{ e: (T.ELEMENTI[p] || ['x.y'])[0], g, ms: 3000 }]);
  s.gesti('newtab', [{ a: 'barra_home', ms: 220 }]);
  s.strato('menu', 'apri', 900);
  const doc = T.documento({ pseudonimo: 'c'.repeat(20), chiave: '2026-12-14T10', app: '0.3.13', os: 'mac', dati: f.ora });
  const elenco = Object.fromEntries(T.MAPPE.map((c) => [c, new Set(T.chiaviDi(c))]));
  for (const c of T.MAPPE) for (const k of Object.keys(doc[c])) assert.ok(elenco[c].has(k), `${c}: ${k}`);
  assert.deepEqual(Object.keys(doc), [...T.CAMPI]);
  assert.equal(doc.attese['barra_home:ms500'], '1');
  assert.equal(doc.attese['menu:apri:ms100'], '1');
});

test('apertura di una pagina interna: la prima dall’avvio e le altre sono due misure distinte, la riserva a parte', async () => {
  const f = finto();
  let t = 10000;
  const s = Tempi.crea({ contatori: f.contatori, pc: PC, adesso: () => t, fotogramma: async () => t + 20, log: () => {} });
  const wc1 = {};
  assert.equal(s.apertura(wc1, 'filo://options/', { schedaNuova: true }), true);
  assert.equal(s.paginaPronta(wc1, 'filo://options/', { disegno: 10080, usabile: 10350 }), true);
  const wc2 = {};
  t = 20000;
  s.apertura(wc2, 'filo://options/');
  s.paginaPronta(wc2, 'filo://options/', { disegno: 20030, usabile: 20040 });
  const wc3 = {};
  t = 30000;
  // La riserva si misura dal main, al primo fotogramma in vista: quello che la pagina dice non conta.
  s.apertura(wc3, 'filo://newtab/', { riserva: true, schedaNuova: true });
  await new Promise((r) => setImmediate(r));
  const a = T.dati(f.ora).attese;
  assert.deepEqual(a, {
    'pagina:options:prima:nuova:disegno:ms100': 1, 'pagina:options:prima:nuova:usabile:ms500': 1,
    'pagina:options:dopo:nuova:disegno:ms50': 1, 'pagina:options:dopo:nuova:usabile:ms50': 1,
    'pagina:newtab:prima:riserva:disegno:ms50': 1, 'pagina:newtab:prima:riserva:usabile:ms50': 1,
    'scheda_nuova:riserva:ms50': 1,
  });
  assert.equal(s.paginaPronta(wc3, 'filo://newtab/', { disegno: 30020, usabile: 30020 }), false, 'la riserva non aspetta la pagina');
  assert.equal(s.paginaPronta(wc1, 'filo://options/', { disegno: 10080, usabile: 10350 }), false, 'una volta sola per apertura');
  assert.equal(s.apertura({}, 'https://sito.example/'), false, 'una pagina web non si misura');
  const wc4 = {};
  s.apertura(wc4, 'filo://editor/');
  assert.equal(s.paginaPronta(wc4, 'filo://history/', { disegno: 30010, usabile: 30010 }), false, 'un’altra pagina nella stessa vista non chiude l’attesa');
  assert.equal(s.paginaPronta({}, 'filo://editor/', { disegno: 1, usabile: 2 }), false, 'senza apertura chiesta non conta niente');
});

test('un link fra pagine di Filo apre un’attesa; la stessa navigazione chiesta dal main non ne apre una seconda', () => {
  const f = finto();
  let t = 1000;
  const s = Tempi.crea({ contatori: f.contatori, pc: PC, adesso: () => t, log: () => {} });
  const wc = {};
  assert.equal(s.navigazione(wc, 'filo://transparency/transparency.html'), true);
  t = 1300;
  s.paginaPronta(wc, 'filo://transparency/transparency.html', { disegno: 1400, usabile: 1500 });
  assert.deepEqual(T.dati(f.ora).attese, {
    'pagina:transparency:prima:nuova:disegno:ms500': 1, 'pagina:transparency:prima:nuova:usabile:ms500': 1,
  });
  const chiesta = {};
  s.apertura(chiesta, 'filo://editor/editor.html', { t0: 900 });
  assert.equal(s.navigazione(chiesta, 'filo://editor/editor.html'), false, 'già chiesta dal main');
  assert.equal(s.navigazione({}, 'https://sito.example/'), false, 'una pagina web non si misura');
  assert.equal(s.navigazione({}, 'filo://shell/fumetto.html'), false, 'una vista della finestra non è una pagina');
});

test('la chiusura di menu e riquadri: dal gesto al fotogramma della scheda sotto; senza gesto non conta', async () => {
  const f = finto();
  const s = Tempi.crea({ contatori: f.contatori, pc: PC, adesso: () => 5000, fotogramma: async () => 5260, log: () => {} });
  assert.equal(s.strato('menu', 'chiudi', 4900, { sotto: {} }), true);
  assert.equal(s.strato('riquadro', 'chiudi', 0, { sotto: {} }), false, 'senza gesto');
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(T.dati(f.ora).attese, { 'menu:chiudi:ms500': 1 });
});

test('il lento si conta dalla soglia: le fasce oltre i 100 ms, qualunque sia il loro nome', () => {
  assert.deepEqual(TempiSomme.fasceLente(T), ['ms200', 'ms500', 's1', 's2', 'oltre']);
  const altra = { FASCE: [['a', 80], ['b', 150], ['c', Infinity]], LENTO_MS: 150 };
  assert.deepEqual(TempiSomme.fasceLente(altra), ['c']);
});

test('la tabella di Gestione prende fasce, classi e soglia dagli elenchi dei contatori, senza copie scritte a mano', () => {
  const src = leggi('src/pages/manage/manageTempi.js');
  for (const k of [...T.RAM, ...T.CORE].map(([x]) => x)) assert.ok(!new RegExp(`['"](ram|core):${k}['"]`).test(src), `classe ${k} scritta a mano`);
  assert.ok(!/100 ms|0,5 s|oltre 2 s/.test(src), 'fasce o soglia scritte a mano');
  assert.match(leggi('src/pages/manage/manage.html'), /filo:\/\/shared\/contatoriTempi\.js"><\/script>\s*<script src="manageTempi\.js">/);
});

test('il cambio di scheda: età in fasce e attesa fino al fotogramma; senza fotogramma non conta', async () => {
  const f = finto();
  let t = 0;
  const s = Tempi.crea({ contatori: f.contatori, pc: PC, adesso: () => t, fotogramma: async () => t + 140, log: () => {} });
  s.cambio({}, 45 * 60 * 1000);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(T.dati(f.ora).attese, { 'cambio_scheda:h1:ms200': 1 });
  const g = finto();
  const muta = Tempi.crea({ contatori: g.contatori, pc: PC, fotogramma: () => Promise.reject(new Error('distrutta')), log: () => {} });
  muta.cambio({}, 1000);
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(T.dati(g.ora).attese, {});
});

test('incognito: passa al servizio, che non conta; un lotto enorme si taglia col log', () => {
  const f = finto();
  const log = [];
  const s = Tempi.crea({ contatori: f.contatori, pc: PC, log: (...a) => log.push(a.join(' ')) });
  s.gesti('shell', [{ e: 'schede.nuova', g: 'clic', ms: 5 }], { incognito: true });
  assert.deepEqual(f.chiamate.at(-1), { incognito: true });
  s.gesti('shell', [{ e: 'schede.nuova', g: 'clic', ms: 5 }]);
  assert.deepEqual(f.chiamate.at(-1), { incognito: null }, 'senza incognito decide il contesto della chiamata');
  s.gesti('shell', Array.from({ length: Tempi.LOTTO_MAX + 5 }, () => ({ e: 'schede.nuova', g: 'clic', ms: 5 })));
  assert.equal(T.dati(f.ora).gesti['shell.schede.nuova:clic:ms50'], 2 + Tempi.LOTTO_MAX);
  assert.ok(log.some((l) => l.includes(String(Tempi.LOTTO_MAX + 5))), 'il taglio si dice');
});

// Il servizio vero dei contatori, col server al posto di fetch: cosa parte, e verso quale collezione.
function servizioVero({ accesi = true, incognito = false } = {}) {
  const Servizio = require(join(ROOT, 'src', 'main', 'services', 'contatori.js'));
  const disco = new Map();
  const inviati = [];
  let t = new Date(2026, 11, 13, 10, 0, 0).getTime();
  let n = 0;
  const s = Servizio.crea({
    storage: { getRaw: async (k, d) => (disco.has(k) ? disco.get(k) : d), setRaw: async (k, v) => { disco.set(k, JSON.parse(JSON.stringify(v))); } },
    impostazioni: async () => ({ contatori: { attivi: accesi } }),
    inIncognito: () => incognito,
    runNormale: (fn) => fn(),
    adesso: () => t,
    versione: () => '0.3.13',
    piattaforma: 'win32',
    casuale: () => `${'de'.repeat(9)}${String(++n).padStart(2, '0')}`,
    rest: () => ({ FIRESTORE_BASE: 'http://127.0.0.1:9/v1/projects/p/databases/(default)/documents', API_KEY: 'k' }),
    idToken: async () => 'token',
    fetch: async (url, opz) => { inviati.push({ url: String(url), corpo: JSON.parse(opz.body) }); return { ok: true, status: 200 }; },
    finestraNormale: () => true,
    log: () => {},
  });
  return { s, inviati, avanti: (ms) => { t += ms; } };
}
const collezioneDi = (url) => /documents\/([a-z-]+)\?/.exec(url)[1];

test('il documento dei tempi parte nella sua collezione con le sole chiavi dell’elenco; spenti o in incognito non parte niente', async () => {
  const acceso = servizioVero();
  const m = Tempi.crea({ contatori: acceso.s, pc: PC, log: () => {} });
  m.gesti('barra', [{ e: 'icone.help', g: 'clic', ms: 30 }, { e: 'https://banca.example/', g: 'clic', ms: 130 }]);
  await new Promise((r) => setTimeout(r, 30));
  acceso.avanti(60 * 60 * 1000);
  await acceso.s.controlla();
  const tempi = acceso.inviati.filter((x) => collezioneDi(x.url) === T.COLLEZIONE);
  assert.equal(tempi.length, 1, 'un documento dei tempi per l’ora');
  const gesti = Object.keys(tempi[0].corpo.fields.gesti.mapValue.fields);
  assert.deepEqual(gesti.sort(), ['barra.altro:clic:ms200', 'barra.icone.help:clic:ms50']);
  assert.ok(!JSON.stringify(tempi[0].corpo).includes('banca'));
  assert.equal(tempi[0].corpo.fields.ram.stringValue, 'g8');

  for (const [come, opz] of [['spenti', { accesi: false }], ['in incognito', { incognito: true }]]) {
    const x = servizioVero(opz);
    const mx = Tempi.crea({ contatori: x.s, pc: PC, log: () => {} });
    mx.gesti('barra', [{ e: 'icone.help', g: 'clic', ms: 30 }]);
    await new Promise((r) => setTimeout(r, 30));
    x.avanti(60 * 60 * 1000);
    await x.s.controlla();
    assert.equal(x.inviati.filter((i) => collezioneDi(i.url) === T.COLLEZIONE).length, 0, `${come}: niente tempi spediti`);
    const stato = await x.s.letto();
    assert.ok(Object.values(stato.ore || {}).every((o) => !o.tempi), `${come}: niente tempi nell’ora`);
  }
});

test('le somme dell’owner: peso, soglia di cinque copie, filtro della classe e confronto fra versioni', () => {
  const doc = (p, app, ram, gesti) => ({ v: 1, pseudonimo: p.padEnd(20, '0'), giorno: '2026-12-10', app, os: 'win', ram, core: 'c4', gesti, attese: {} });
  const docs = [];
  for (let i = 0; i < 6; i++) {
    docs.push(doc(`a${i}`, '0.3.13', 'g8', { 'barra.icone.help:clic:ms50': '10', 'barra.icone.help:clic:s1': '2', 'shell.schede.nuova:clic:ms500': '5' }));
    docs.push(doc(`b${i}`, '0.3.12', 'g16', { 'barra.icone.help:clic:ms50': '4', 'barra.icone.help:clic:ms200': '8' }));
  }
  docs.push(doc('c0', '0.3.13', 'g8', { 'manage.altro:clic:oltre': '50' }));
  const conta = (c) => !!c && !c.sotto;
  const viste = (s) => s.righe.filter((r) => conta(r.a) || conta(r.b));
  const s = TempiSomme.somma(docs, { app: '0.3.13', confronto: '0.3.12', T });
  assert.deepEqual(viste(s).map((r) => r.chiave), ['shell.schede.nuova:clic', 'barra.icone.help:clic']);
  const [nuova, aiuto] = viste(s);
  assert.equal(nuova.a.peso, 30);
  assert.deepEqual(nuova.b, { sotto: true }, 'mai contata nella versione di confronto: lo zero è sotto soglia come gli altri');
  assert.equal(aiuto.a.n, 72);
  assert.equal(aiuto.a.peso, 12);
  assert.equal(Math.round(aiuto.b.quota * 100), 67);
  assert.deepEqual(aiuto.a.fasce[2], { sotto: true }, 'una fascia vuota non dice zero');
  const altro = s.righe.find((r) => r.chiave === 'manage.altro:clic');
  assert.deepEqual(altro.a, { sotto: true }, 'una copia sola non mostra numeri');
  // Le voci dell'elenco chiuso ci sono tutte, anche mai viste: una sotto soglia non dice di esistere per qualcuno.
  assert.ok(s.righe.some((r) => r.chiave === 'avvisi.avviso.chiudi:rilascio'), 'una voce mai vista c’è');
  assert.ok(s.righe.some((r) => r.chiave === 'cambio_scheda:g1'));
  const fuori = TempiSomme.somma([...docs, doc('d0', '0.3.14', 'g8', { 'editor.nuovo.pezzo:clic:ms50': '1' })], { T });
  assert.ok(!fuori.righe.some((r) => r.chiave.startsWith('editor.nuovo')), 'un nome fuori elenco sotto soglia non esce');
  assert.deepEqual(s.versioni, ['0.3.13', '0.3.12']);
  const g16 = TempiSomme.somma(docs, { classe: 'ram:g16', T });
  assert.deepEqual(viste(g16).map((r) => r.chiave), ['barra.icone.help:clic']);
  // La quota nasce dalle volte lente: se quelle stanno su meno di cinque copie, la quota non si mostra.
  const poche = TempiSomme.somma(docs.map((d) => (d.app === '0.3.12' ? d : { ...d, gesti: { ...d.gesti, 'barra.icone.help:clic:s1': d.pseudonimo.startsWith('a0') ? '2' : '0' } })), { app: '0.3.13', T });
  const h = poche.righe.find((r) => r.chiave === 'barra.icone.help:clic');
  assert.equal(h.a.lentiSotto, true);
  assert.equal(h.a.quota, null);
  assert.equal(h.a.peso, null);
  assert.equal(TempiSomme.richiestaStorta({ dal: '2026-12-01', al: '2026-12-14', classe: 'ram:banca' }, globalThis.SN_CONTATORI, T), 'Classe del computer non valida.');
});
