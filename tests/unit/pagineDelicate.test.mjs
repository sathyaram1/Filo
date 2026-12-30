// #1004 — quali pagine sono delicate: campo password visto, dominio negli elenchi di serie o remoti, dominio aggiunto
// dall'utente. Cosa ne parte da solo lo decidono i livelli di privacy (#1589), che il filtro del main applica.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.self = globalThis;
require('../../src/shared/pagineDelicate.js');
const PD = globalThis.SN_PAGINE_DELICATE;
const Delicate = require('../../src/main/services/pagineDelicate.js');

const conSiti = (siti, enabled = true) => ({ security: { pagineDelicate: { enabled, siti } } });

test('un dominio degli elenchi di serie è delicato, anche nei sottodomini, col suo motivo', () => {
  assert.equal(PD.classifica('https://mail.google.com/mail/u/0/#inbox'), 'posta');
  assert.equal(PD.classifica('https://www.intesasanpaolo.com/it/persone-e-famiglie.html'), 'banche');
  assert.equal(PD.classifica('https://login.intesasanpaolo.com/'), 'banche');
  assert.equal(PD.classifica('https://www.fascicolosanitario.gov.it/it/referti'), 'sanita');
  assert.equal(PD.nome('banche'), 'banca');
});

// #1274 — ci si entra con SPID o CIE: la password si scrive sul sito del fornitore, e qui il campo non compare mai.
test('le aree riservate della pubblica amministrazione sono delicate di serie', () => {
  assert.equal(PD.classifica('https://serviziweb2.inps.it/PassiWeb/jsp/AreaRiservata/home.jsp'), 'pa');
  assert.equal(PD.classifica('https://www.inps.it/it/it/dati-e-bilanci.html'), 'pa');
  assert.equal(PD.classifica('https://portale.agenziaentrate.gov.it/PortaleWeb/servizi/cassetto-fiscale'), 'pa');
  assert.equal(PD.classifica('https://telematici.agenziaentrate.gov.it/Servizi/CassettoFiscale.jsp'), 'pa');
  assert.equal(PD.classifica('https://checkout.pagopa.it/'), 'pa');
  assert.equal(PD.classifica('https://www.inail.it/portale/it.html'), 'pa');
  assert.equal(PD.nome('pa'), 'pubblica amministrazione');
  assert.equal(PD.classifica('https://inps.it.truffa.example/'), null);
  // L'elenco remoto la cambia sostituendola per intero, come le altre categorie: Gestione la mostra intera.
  assert.equal(PD.classifica('https://www.comune.esempio.it/', { elenco: PD.elenco({ pa: ['comune.esempio.it'] }) }), 'pa');
});

// #1589.7 — la sanità chiede prima di serie solo dove Filo la riconosce: fascicoli regionali, ASL, ospedali e MyChart.
test('la sanità si riconosce anche dal nome del sito, senza scambiarla per altro', () => {
  const siti = ['fascicolosanitario.regione.toscana.it', 'www.salutepiemonte.it', 'fse.sardegnasalute.it', 'salute.regione.veneto.it',
    'sinfonia.regione.campania.it', 'www.sanita.puglia.it', 'www.fascicolo.basilicata.it', 'fse.regione.molise.it',
    'fascicolosanitario.liguria.it', 'sanita.regione.abruzzo.it', 'sesamo.sanita.fvg.it', 'www.aslroma1.it', 'asl.vt.it',
    'www.ausl.bologna.it', 'www.aulss2.veneto.it', 'www.uslcentro.toscana.it', 'www.asst-monza.it', 'www.asp.messina.it',
    'aou-careggi.toscana.it', 'sportello.asppalermo.org', 'www.ospedaleniguarda.it', 'referti.policlinico.pa.it',
    'www.policlinicogemelli.it', 'mychart.clevelandclinic.org', 'epicmychart.nychhc.org', 'www.uchospitals.edu', 'www.nhs.uk'];
  for (const s of siti) assert.equal(PD.classifica(`https://${s}/area`), 'sanita', s);
  assert.equal(PD.classifica('https://www.salute-donna.example.org/MyChart/Authentication/Login'), 'sanita');
  // Vale anche se l'owner cambia l'elenco da remoto, e l'eccezione dell'utente vince.
  assert.equal(PD.classifica('https://www.aslroma1.it/', { elenco: PD.elenco({ sanita: ['altro.example'] }) }), 'sanita');
  assert.equal(PD.classifica('https://www.aslroma1.it/', { sitiUtente: ['aslroma1.it'] }), 'utente');
  const altri = ['www.sanitairwinkel.nl', 'sanitaer-shop.de', 'arredosanitari.it', 'nissanitalia.it', 'hospitalityclub.org',
    'salutemilitary.com', 'aslpro.com', 'comune.ospedaletti.im.it', 'comune.courmayeur.ao.it','cupraofficial.it', 'worldcup.it', 'asp.net', 'www.ciao.it'];
  for (const s of altri) assert.equal(PD.classifica(`https://${s}/`), null, s);
  assert.equal(PD.classifica('https://www.google.com/search?q=/mychart/ospedale'), null);
});

test('un nome che contiene quello di una banca non è la banca, e una pagina qualunque non è delicata', () => {
  assert.equal(PD.classifica('https://notpaypal.com/'), null);
  assert.equal(PD.classifica('https://paypal.com.truffa.example/'), null);
  assert.equal(PD.classifica('https://www.google.com/search?q=gatti'), null);
  assert.equal(PD.classifica('https://it.wikipedia.org/wiki/Gatto'), null);
});

test('solo le pagine web: filo://, file:// e indirizzi rotti non sono pagine da classificare', () => {
  assert.equal(PD.classifica('filo://newtab/'), null);
  assert.equal(PD.classifica('file:///C:/Users/x/estratto.pdf'), null);
  assert.equal(PD.classifica('non è un indirizzo'), null);
  assert.equal(PD.classifica(''), null);
  assert.equal(PD.classifica(null), null);
});

test('un sito aggiunto dall\'utente è delicato, coi suoi sottodomini; scritto con www o il punto davanti vale lo stesso', () => {
  const s = conSiti(['studiorossi.it', 'www.commercialista.example', '.medico.example', 42, '']);
  const opz = { sitiUtente: PD.sitiUtente(s) };
  assert.equal(PD.classifica('https://area.studiorossi.it/clienti', opz), 'utente');
  assert.equal(PD.classifica('https://commercialista.example/', opz), 'utente');
  assert.equal(PD.classifica('https://www.medico.example/referti', opz), 'utente');
  assert.equal(PD.classifica('https://studiorossi.it.example/', opz), null);
});

test('un sito che ha mostrato un campo password o carta è delicato', () => {
  const visti = new Set(['portale.example']);
  assert.equal(PD.classifica('https://portale.example/conto', { campi: (h) => visti.has(h) }), 'campi');
  assert.equal(PD.classifica('https://altro.example/', { campi: (h) => visti.has(h) }), null);
});

test('la configurazione remota sostituisce una categoria per intero e ne può aggiungere', () => {
  const el = PD.elenco({ banche: ['MiaBanca.example', 'www.altra.example'], pa: ['inps.it'], posta: 'non un elenco' });
  assert.deepEqual(el.banche, ['miabanca.example', 'altra.example']);
  assert.ok(el.posta.includes('mail.google.com'), 'una categoria remota che non è un elenco non tocca quella di serie');
  assert.equal(PD.classifica('https://www.intesasanpaolo.com/', { elenco: el }), null);
  assert.equal(PD.classifica('https://servizi2.inps.it/', { elenco: el }), 'pa');
  assert.equal(PD.classifica('https://www.miabanca.example/', { elenco: el }), 'banche');
  assert.deepEqual(PD.elenco(null).banche, PD.PREDEFINITI.banche);
});

const livello = (l, privacy = {}) => ({ security: { privacy: { livello: l, ...privacy } } });

test('main: il campo password segna tutto il sito per la sessione, dall\'accesso alla pagina del conto', async () => {
  Delicate.segnaCampi('https://accesso.banca-di-prova.example/login');
  const delicate = await Delicate.filtro(livello('delicate'));
  assert.equal(delicate('https://online.banca-di-prova.example/movimenti'), 'campi');
  assert.equal(delicate('https://un-altro-sito.example/'), null);
  // #1589 — di serie il testo parte, l'immagine no: il pavimento vale a ogni livello.
  assert.equal((await Delicate.filtro({}))('https://online.banca-di-prova.example/movimenti'), null);
  assert.equal((await Delicate.filtro({}, { tipo: 'immagine' }))('https://online.banca-di-prova.example/movimenti'), 'campi');
  assert.equal((await Delicate.filtro(livello('anticipo', { chiedi: [] }), { tipo: 'immagine' }))('https://un-altro-sito.example/'), null);
});

test('main: il pavimento delle immagini guarda la pagina della scheda, non il ricordo del sito', async () => {
  const scheda = {};
  Delicate.segnaCampi('https://accounts.google.com/signin');
  const f = await Delicate.filtro({}, { tipo: 'immagine', wc: scheda });
  assert.equal(f('https://mail.google.com/mail/u/0/'), null, 'da Gmail l\'immagine parte anche dopo un accesso a Google');
  Delicate.mostraCampi(scheda, 'https://accounts.google.com/signin');
  assert.equal(f('https://accounts.google.com/signin'), 'campi');
  assert.equal(f('https://mail.google.com/mail/u/0/'), null, 'cambiata pagina, il campo non è più a schermo');
});

test('main: una scheda archiviata porta quello che era, e si decide coi livelli di adesso', async () => {
  const delicate = await Delicate.filtro(livello('delicate'));
  const serie = await Delicate.filtro({});
  const voce = { url: 'https://sito-qualunque.example/', delicata: 'campi' };
  assert.equal(delicate.voce(voce), 'campi');
  assert.equal(serie.voce(voce), null);
  assert.equal(delicate.voce({ url: 'https://mail.google.com/' }), 'posta');
  assert.equal(serie.voce({ url: 'https://mail.google.com/' }), null, 'la posta parte in anticipo di serie');
  assert.equal(serie.voce({ url: 'https://www.miodottore.it/' }), 'sanita', 'la sanità chiede di serie');
  assert.equal(serie.voce({ url: 'https://it.wikipedia.org/', delicata: 'sempre' }), null, '«sempre» è una decisione, non una classe');
  assert.equal((await Delicate.filtro(livello('sempre'))).voce({ url: 'https://it.wikipedia.org/' }), 'sempre');
});

test('main: in incognito vale il livello dell\'incognito, di serie «Chiedi sempre»', async () => {
  const f = await Delicate.filtro({}, { incognito: true });
  assert.equal(f('https://it.wikipedia.org/wiki/Gatto'), 'incognito');
  assert.equal(f('filo://newtab/'), null);
  assert.equal(await Delicate.chiede('https://it.wikipedia.org/', { incognito: false }), null);
});

test('a parole: si spegne il riassunto, si cambia il livello di privacy, si aggiunge un sito delicato', () => {
  for (const m of ['constants', 'contenutoEsterno', 'storage', 'nomiSito', 'preferences', 'cambi']) require(`../../src/shared/${m}.js`);
  const P = globalThis.SN_PREF;
  const r = P.buildPreferencePartial('riassunto_schede_chiuse', 'no');
  assert.deepEqual(r.partial, { riassuntoSchede: { enabled: false } });
  assert.equal(r.costo, 1);
  const p = P.buildPreferencePartial('pagine_delicate', 'tutto in anticipo', { attuali: livello('delicate') });
  assert.deepEqual(p.partial, { security: { privacy: { livello: 'anticipo' } } });
  assert.equal(p.costo, 4, 'mandare di più toglie un freno: costo 4 (#1312)');
  assert.equal(p.allenta, true);
  // Chi alza sa cosa torna ai modelli, e che il pavimento resta.
  for (const cosa of [/posta, banca e sanità/, /correttore/, /password, carte e codici/i]) assert.match(p.risk, cosa);
  const d = P.buildPreferencePartial('descrizione automatica delle immagini', 'no');
  assert.deepEqual(d.partial, { descriviImmagini: { enabled: false } });
  const s = P.buildPreferencePartial('siti_delicati', 'aggiungi https://www.studiorossi.it/area-clienti');
  assert.deepEqual(s.elenco.voci, ['studiorossi.it']);
  assert.match(P.buildPreferencePartial('siti_delicati', 'aggiungi commercialista').rifiuto, /«commercialista» non è un dominio/);
  // Un nome con lo spazio si ridice intero, come nell'avviso della pagina Sicurezza (#718.3).
  assert.match(P.buildPreferencePartial('siti_delicati', 'aggiungi il sito studio rossi e banca.it').rifiuto,
    /^«studio rossi» non è un dominio/);
  assert.match(P.buildPreferencePartial('siti_delicati', 'aggiungi faceb e youtub').rifiuto, /^«faceb», «youtub» non sono domini/);
});

test('main: il campo password visto resta dopo un riavvio, e dall\'incognito non si scrive', async () => {
  const disco = {};
  const prima = globalThis.SN_STORAGE;
  globalThis.SN_STORAGE = {
    getRaw: async (k, d) => (k in disco ? JSON.parse(JSON.stringify(disco[k])) : d),
    setRaw: async (k, v) => { disco[k] = JSON.parse(JSON.stringify(v)); },
    getSettings: async () => livello('delicate'),
  };
  const nuovo = () => {
    delete require.cache[require.resolve('../../src/main/services/pagineDelicate.js')];
    return require('../../src/main/services/pagineDelicate.js');
  };
  try {
    const D1 = nuovo();
    await D1.segnaCampi('https://accesso.portale-commercialista.example/login');
    await D1.segnaCampi('https://banca-in-incognito.example/login', { incognito: true });
    assert.equal((await D1.filtro())('https://banca-in-incognito.example/conto'), 'campi', 'in incognito vale per la sessione');

    const D2 = nuovo();
    const fuori = await D2.filtro();
    assert.equal(fuori('https://area.portale-commercialista.example/documenti'), 'campi');
    assert.equal(fuori('https://banca-in-incognito.example/conto'), null);

    // Cancellate le pagine visitate di quel sito, o tutte, il ricordo se ne va anche dal disco.
    await D2.segnaCampi('https://posta-ufficio.example/owa');
    await D2.dimentica({ da: Date.now() - 3600_000, a: null });
    assert.equal((await D2.filtro())('https://posta-ufficio.example/owa'), 'campi', 'un periodo parziale non basta');
    await D2.dimentica({ sito: 'portale-commercialista' });
    assert.equal((await D2.filtro())('https://area.portale-commercialista.example/'), null);
    assert.deepEqual(disco.filo_siti_con_campi, ['posta-ufficio.example']);
    await D2.dimentica({});
    assert.deepEqual(disco.filo_siti_con_campi, []);
  } finally {
    globalThis.SN_STORAGE = prima;
    delete require.cache[require.resolve('../../src/main/services/pagineDelicate.js')];
  }
});

// #2219 — in Privacy Filo non tiene sul disco cosa sa dei siti non fidati, nemmeno dove ha visto un campo password.
test('main: in Privacy un sito non fidato col campo password vale per la sessione e non va sul disco', async () => {
  const disco = { filo_siti_con_campi: ['vecchio-non-fidato.example', 'banca-fidata.example'] };
  const prima = globalThis.SN_STORAGE;
  globalThis.SN_STORAGE = {
    getRaw: async (k, d) => (k in disco ? JSON.parse(JSON.stringify(disco[k])) : d),
    setRaw: async (k, v) => { disco[k] = JSON.parse(JSON.stringify(v)); },
    // A «Chiedi sulle delicate» (#1589) un sito col campo password chiede prima; di serie partirebbe in anticipo.
    getSettings: async () => ({ security: { privacy: { livello: 'delicate' } } }),
  };
  // La regola dei cookie la dà services/cookies.js: qui una finta con la stessa domanda e lo stesso avviso.
  let modo = 'privacy';
  let fidati = ['banca-fidata.example'];
  const avvisi = new Set();
  const cookiesFinti = { keepsSiteData: (s) => modo !== 'privacy' || fidati.includes(s), onConfigChange: (fn) => avvisi.add(fn) };
  const percorsoCookies = require.resolve('../../src/main/services/cookies.js');
  const cookiesVeri = require.cache[percorsoCookies];
  require.cache[percorsoCookies] = { id: percorsoCookies, filename: percorsoCookies, loaded: true, exports: cookiesFinti };
  const nuovo = () => {
    avvisi.clear();
    delete require.cache[require.resolve('../../src/main/services/pagineDelicate.js')];
    return require('../../src/main/services/pagineDelicate.js');
  };
  const passa = () => new Promise((r) => setTimeout(r, 20));
  const cambia = async (m, f) => { modo = m; fidati = f; for (const fn of avvisi) fn(); await passa(); };
  try {
    const D = nuovo();
    const f = await D.filtro();
    assert.deepEqual(disco.filo_siti_con_campi, ['banca-fidata.example'], 'un elenco di prima perde i non fidati alla prima lettura');
    assert.equal(f('https://vecchio-non-fidato.example/'), 'campi', 'per questa sessione resta delicato');

    await D.segnaCampi('http://127.0.0.1:8080/login');
    await D.segnaCampi('http://localhost:3000/accedi');
    assert.deepEqual(disco.filo_siti_con_campi, ['banca-fidata.example']);
    assert.equal((await D.filtro())('http://localhost:3000/area'), 'campi');
    assert.deepEqual(await D.elencoCampi(), ['127.0.0.1', 'banca-fidata.example', 'localhost', 'vecchio-non-fidato.example'],
      'Sicurezza li mostra tutti, anche quelli che durano la sessione');

    await cambia('privacy', ['banca-fidata.example', 'localhost']);
    assert.deepEqual(disco.filo_siti_con_campi, ['banca-fidata.example', 'localhost'], 'un sito che diventa fidato va sul disco');
    await cambia('privacy', ['banca-fidata.example']);
    assert.deepEqual(disco.filo_siti_con_campi, ['banca-fidata.example'], 'uno che esce dai fidati lo lascia');
    await cambia('default', []);
    assert.deepEqual(disco.filo_siti_con_campi, ['127.0.0.1', 'banca-fidata.example', 'localhost', 'vecchio-non-fidato.example']);
    await cambia('privacy', []);
    assert.deepEqual(disco.filo_siti_con_campi, [], 'accesa la Privacy, il disco si svuota dei non fidati');

    const dopo = await nuovo().filtro();
    assert.equal(dopo('http://127.0.0.1:8080/area'), null, 'dopo un riavvio Filo non sa più dove hai visto il campo');
  } finally {
    globalThis.SN_STORAGE = prima;
    if (cookiesVeri) require.cache[percorsoCookies] = cookiesVeri; else delete require.cache[percorsoCookies];
    delete require.cache[require.resolve('../../src/main/services/pagineDelicate.js')];
  }
});

test('a parole: «questo sito» e «scheda: <titolo>» diventano il sito della scheda aperta', () => {
  const schede = [
    { url: 'https://www.studiorossi.it/area-clienti', title: 'Studio Rossi – Area clienti' },
    { url: 'https://it.wikipedia.org/wiki/Gatto', title: 'Gatto - Wikipedia' },
    { url: 'https://it.wikipedia.org/wiki/Cane', title: 'Cane - Wikipedia' },
  ];
  const r = (v, attiva = '') => PD.risolviSchede(v, { schede, attiva });
  assert.deepEqual(r('aggiungi scheda: Studio Rossi - Area clienti'), { valore: 'aggiungi studiorossi.it' });
  assert.deepEqual(r('aggiungi la scheda «studio rossi»'), { valore: 'aggiungi studiorossi.it' });
  assert.deepEqual(r('aggiungi questo sito', 'https://www.studiorossi.it/x'), { valore: 'aggiungi studiorossi.it' });
  assert.deepEqual(r('aggiungi scheda: wikipedia'), { valore: 'aggiungi it.wikipedia.org' }, 'più schede dello stesso sito sono un sito solo');
  assert.match(r('aggiungi questo sito').rifiuto, /non c'è una pagina web aperta/);
  assert.match(r('aggiungi scheda: Commercialista Bianchi').rifiuto, /nessuna scheda aperta/);
  assert.match(PD.risolviSchede('aggiungi scheda: a', { schede: [schede[0], schede[1]] }).rifiuto, /più schede/);
  assert.deepEqual(r('aggiungi studiorossi.it'), { valore: 'aggiungi studiorossi.it' });
  // Nel benvenuto Filo vede solo il sito della scheda, non il titolo: la trova anche da lì (#1840).
  const senzaTitolo = [{ url: 'https://www.studiorossi.it/area-clienti', title: 'Titolo che non dice il sito' }];
  assert.deepEqual(PD.risolviSchede('aggiungi scheda: studiorossi.it', { schede: senzaTitolo }), { valore: 'aggiungi studiorossi.it' });
});

test('un sito tolto dai segnati per il campo password non è più delicato per quel motivo, e solo per quello', () => {
  const campi = (h) => ['google.com', 'banca-locale.it'].some((d) => h === d || h.endsWith(`.${d}`));
  const c = (url, nonDelicati) => PD.classifica(url, { campi, nonDelicati, sitiUtente: ['studiorossi.it'] });
  assert.equal(c('https://docs.google.com/document/d/1', []), 'campi');
  assert.equal(c('https://docs.google.com/document/d/1', ['google.com']), null, 'vale anche per i sottodomini');
  assert.equal(c('https://online.banca-locale.it/', ['google.com']), 'campi', 'gli altri siti segnati restano');
  assert.equal(c('https://mail.google.com/', ['google.com']), 'posta', 'la posta di serie resta delicata');
  assert.equal(c('https://www.studiorossi.it/', ['studiorossi.it']), 'utente', 'un sito aggiunto dall\'utente resta delicato');
  assert.deepEqual(PD.nonDelicati({ security: { pagineDelicate: { nonDelicati: ['www.Google.com', '', 3] } } }), ['google.com']);
});

test('la pagina Privacy, fra quello che parte senza che lo si chieda, nomina anche la spiegazione preparata alla selezione', async () => {
  const { readFile } = await import('node:fs/promises');
  const testo = await readFile(new URL('../../transparency/privacy-completa.md', import.meta.url), 'utf8');
  const da = testo.indexOf('## Quello che parte senza che tu lo chieda');
  assert.ok(da >= 0);
  const sezione = testo.slice(da, testo.indexOf('\n\n', testo.indexOf('\n- ', da) + 1) + 1 || undefined);
  const voci = sezione.split('\n').filter((r) => r.startsWith('- **'));
  assert.ok(voci.some((r) => /selezion/i.test(r)), 'manca la spiegazione preparata quando si seleziona del testo');
  const numeri = { tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9 };
  const detto = /\b(tre|quattro|cinque|sei|sette|otto|nove) funzioni/iu.exec(sezione);
  if (detto) assert.equal(numeri[detto[1].toLowerCase()], voci.length, 'il numero detto e le voci elencate coincidono');
});

// Un campo password o carta conta per le pagine delicate solo se la pagina lo mostra: il modulo di accesso tenuto
// pronto e nascosto no. Il finto documento dice dove sta ogni campo; per il sito pericoloso conta anche il nascosto.
test('un campo password nascosto non è un campo mostrato; a schermo, sotto la piega, sì', () => {
  const { pageHints } = require('../../src/content/safebrowseHints.js');
  const campo = ({ rect = { left: 10, top: 10, right: 210, bottom: 40, width: 200, height: 30 }, stile = {}, attr = {} } = {}) => ({
    getAttribute: (k) => (k in attr ? attr[k] : null),
    labels: [],
    getClientRects: () => (rect ? [rect] : []),
    getBoundingClientRect: () => rect || { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 },
    stile: { visibility: 'visible', opacity: '1', ...stile },
  });
  const documento = (pw = [], testo = []) => ({
    defaultView: { scrollX: 0, scrollY: 0, getComputedStyle: (el) => el.stile },
    querySelector: (sel) => (sel === 'input[type="password"]' ? pw[0] || null : null),
    querySelectorAll: (sel) => (sel === 'input[type="password"]' ? pw : sel.startsWith('input:not') ? testo : []),
    getElementById: () => null,
  });
  const nascosto = campo({ rect: null });
  const h1 = pageHints(documento([nascosto]));
  assert.equal(h1.hasPassword, true);
  assert.equal(h1.shownPassword, false);
  assert.equal(pageHints(documento([campo({ stile: { visibility: 'hidden' } })])).shownPassword, false);
  assert.equal(pageHints(documento([campo({ stile: { opacity: '0' } })])).shownPassword, false);
  assert.equal(pageHints(documento([campo({ rect: { left: -10000, top: 10, right: -9800, bottom: 40, width: 200, height: 30 } })])).shownPassword, false);
  assert.equal(pageHints(documento([nascosto, campo({ rect: { left: 10, top: 3000, right: 210, bottom: 3030, width: 200, height: 30 } })])).shownPassword, true);
  // La carta chiesta in un campo di testo: conta la sua etichetta, e se si vede.
  const carta = (rect) => campo({ rect, attr: { placeholder: 'Numero della carta' } });
  assert.equal(pageHints(documento([], [carta(null)])).hasPayment, true);
  assert.equal(pageHints(documento([], [carta(null)])).shownPayment, false);
  assert.equal(pageHints(documento([], [carta(undefined)])).shownPayment, true);
});
