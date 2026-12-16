// #778 — VEDI_SCHERMO: la finestra di Filo parte da sola, quella di un'altra app chiede alla prima occhiata della
// richiesta, e con l'impostazione spenta non si elenca e non si cattura niente. Più l'impostazione che si accende
// con un clic e quello che l'archivio delle chat tiene (il nome, mai l'immagine).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..', '..');
const shared = join(ROOT, 'src', 'shared');
for (const f of ['constants.js', 'appPermesse.js', 'preferences.js', 'themeTokens.js', 'cmdClassify.js', 'zoomPagina.js', 'autonomia.js',
  'actionLevels.js', 'actionTools.js', 'contenutoEsterno.js', 'chatArchive.js', 'filoContesto.js']) {
  require(join(shared, f));
}
const Schermo = require(join(ROOT, 'src', 'main', 'services', 'schermo.js'));
const Comandi = require(join(ROOT, 'src', 'main', 'services', 'comandiSistema.js'));

const AL = globalThis.SN_ACTION_LEVELS;
const A = globalThis.SN_AUTONOMIA;
const CA = globalThis.SN_CHAT_ARCHIVE;
const FCx = globalThis.SN_FILO_CONTESTO;
const LIVELLI = A.livelliSelezionabili().map((l) => l.id);
const ACCESA = { schermo: { guarda: true } };

function decisione(action, { livello = 'default', stato = 'pulito', origine = 'chat' } = {}) {
  const ing = AL.ingressi(action, {});
  assert.ok(ing, 'l\'azione è registrata con un costo');
  return A.decideDettaglio({
    livello, stato, costo: ing.costo, campo: ing.campo, difesa: ing.difesa, chiesta: ing.chiesta,
    origine, dentroPerimetro: ing.dentroPerimetro,
  });
}
const ogniCaso = (fn) => {
  for (const livello of LIVELLI) for (const stato of ['pulito', 'contaminato']) fn({ livello, stato });
};

const immagine = ({ colore = 200, w = 1200, h = 800 } = {}) => ({
  isEmpty: () => false,
  getSize: () => ({ width: w, height: h }),
  toBitmap: () => Buffer.alloc(w * h * 4, colore),
  resize: () => immagine({ colore, w: 600, h: 400 }),
  toJPEG: () => Buffer.from(`jpeg-${colore}`),
});

// Il sistema finto: due finestre di altre app, uno schermo, una finestra di Filo. Conta ogni cattura.
function sistemaFinto({ piattaforma = 'win32', permesso = 'granted', wayland = false, nera = false } = {}) {
  const conti = { fonti: 0, finestre: 0, insieme: 0, catture: 0, finestreFilo: 0, pannello: 0, domanda: 0 };
  const fonti = [
    { id: 'window:101:0', nome: 'Documento1 - Word', tipo: 'finestra', displayId: '' },
    { id: 'window:102:0', nome: 'Errore di Word', tipo: 'finestra', displayId: '' },
    { id: 'window:900:0', nome: 'Filo', tipo: 'finestra', displayId: '' },
    { id: 'screen:1:0', nome: 'Entire screen', tipo: 'schermo', displayId: '1' },
  ];
  const sistema = {
    conti,
    piattaforma: () => piattaforma,
    wayland: () => wayland,
    permessoMac: () => permesso,
    chiediPermessoMac: async () => { conti.domanda += 1; },
    apriPannello: async () => { conti.pannello += 1; },
    // Come X11 misurato nel contenitore: lo schermo chiesto da solo risponde sempre; `vuote` sono le risposte di fila
    // senza niente alle finestre (#778.1); `insiemeVuoto`: schermi e finestre chiesti insieme tornano vuoti (#778.2).
    vuote: 0,
    insiemeVuoto: false,
    fonti: async ({ tipi = ['window', 'screen'], lato = 0 } = {}) => {
      conti.fonti += 1;
      if (wayland) {
        if (lato > 0) conti.catture += 1;
        return [{ id: 'window:555:0', nome: 'Scelta nel selettore', tipo: 'finestra', displayId: '', immagine: immagine() }];
      }
      if (tipi.length > 1) conti.insieme += 1;
      if (tipi.length > 1 && sistema.insiemeVuoto) return [];
      if (tipi.includes('window')) {
        conti.finestre += 1;
        if (sistema.vuote > 0) { sistema.vuote -= 1; return []; }
      }
      if (lato > 0) conti.catture += 1;
      return fonti.filter((f) => tipi.includes(f.tipo === 'schermo' ? 'screen' : 'window'))
        .map((f) => ({ ...f, immagine: lato > 0 ? immagine({ colore: nera ? 0 : 200 }) : null }));
    },
    finestreFilo: () => {
      conti.finestreFilo += 1;
      return [{
        id: 'filo:1', tipo: 'finestra', filo: true, nome: 'Filo: Ricette', url: 'https://ricette.example/',
        wc: { capturePage: async () => { conti.catture += 1; return immagine(); } },
      }];
    },
    maniglieFilo: () => ['900'],
    schermi: () => ({ primario: '1', conFilo: '1', lato: 1920 }),
    delicata: async (url) => (/banca/.test(url) ? 'banche' : ''),
  };
  return sistema;
}

test('la finestra di Filo parte da sola a ogni livello, pulito o no (livello 1)', () => {
  const a = { type: 'VEDI_SCHERMO', finestra: 'Filo: Ricette', _finestra: { id: 'filo:1', nome: 'Filo: Ricette', tipo: 'finestra', filo: true } };
  ogniCaso((c) => assert.equal(decisione(a, c).risposta, 'si', JSON.stringify(c)));
});

test('la finestra di un\'altra app chiede alla prima occhiata, a ogni livello (livello 2), con il suo nome nel popup', () => {
  const a = { type: 'VEDI_SCHERMO', finestra: 'Word', _finestra: { id: 'window:101:0', nome: 'Documento1 - Word', tipo: 'finestra', filo: false } };
  ogniCaso((c) => {
    const d = decisione(a, c);
    assert.equal(d.risposta, 'chiede', JSON.stringify(c));
    assert.equal(d.digita, false, 'un clic, non la parola «conferma»');
  });
  assert.match(AL.describe(a), /Documento1 - Word/);
  assert.match(AL.ingressi(a).perchePerimetro, /prima volta/);
  // Già guardata in questa richiesta: parte da sola.
  ogniCaso((c) => assert.equal(decisione({ ...a, _approvata: true }, c).risposta, 'si', JSON.stringify(c)));
  // Da un'automazione non parte e non chiede: propone.
  assert.equal(decisione(a, { origine: 'automazione' }).risposta, 'propone');
});

test('lo schermo intero, il selettore di Wayland e una pagina delicata in Filo chiedono come una finestra esterna', () => {
  for (const f of [
    { id: 'screen:1:0', nome: 'Schermo intero', tipo: 'schermo', filo: false },
    { id: 'selettore', nome: 'Una finestra', tipo: 'selettore', filo: false },
    { id: 'filo:2', nome: 'Filo: La mia banca', tipo: 'finestra', filo: true, web: true, delicata: 'banche' },
  ]) {
    ogniCaso((c) => assert.equal(decisione({ type: 'VEDI_SCHERMO', _finestra: f }, c).risposta, 'chiede', `${f.nome} ${JSON.stringify(c)}`));
  }
});

test('impostazione spenta: le altre app non si catturano e non si elencano; restano in vista solo le pagine di Filo', async () => {
  const sis = sistemaFinto();
  const S = Schermo.crea({ sistema: sis });
  for (const settings of [{}, { schermo: { guarda: false } }, null]) {
    const action = { type: 'VEDI_SCHERMO', finestra: 'Word' };
    const r = await S.prepara(action, { settings, chiave: 't' });
    assert.equal(r.esito.output.spenta, true);
    assert.equal(r.esito.executed, false);
    assert.equal(action._finestra, undefined);
    assert.deepEqual(r.esito.output.elenco.map((v) => v.nome), ['Filo: Ricette']);
    // Senza nome: l'elenco ha solo Filo, e dice che il resto è fuori.
    const senza = await S.prepara({ type: 'VEDI_SCHERMO' }, { settings, chiave: 't' });
    assert.deepEqual(senza.esito.output.elenco.map((v) => v.nome), ['Filo: Ricette']);
    assert.equal(senza.esito.output.soloFilo, true);
  }
  assert.equal(sis.conti.fonti, 0, 'i titoli delle finestre delle altre app non si leggono');
  assert.equal(sis.conti.catture, 0);
  for (const finestra of ['Entire screen', 'Errore di Word', 'Schermo intero']) {
    const r = await S.prepara({ type: 'VEDI_SCHERMO', finestra }, { settings: {}, chiave: 't' });
    assert.equal(r.esito.output.spenta, true, finestra);
  }
  assert.equal(sis.conti.fonti, 0);
});

// #2363 — l'assistente guarda la pagina di Filo che l'utente ha davanti (la home) anche con l'impostazione spenta.
const homeDiFilo = (extra = {}) => ({
  id: 'filo:7', tipo: 'finestra', filo: true, nome: 'Filo: Nuova scheda', url: 'filo://newtab/', attiva: true,
  wc: { capturePage: async () => immagine() }, ...extra,
});

test('impostazione spenta: «Filo», «la home», «questa pagina» scelgono la pagina di Filo davanti, che parte senza OK', async () => {
  for (const finestra of ['Filo', 'la home', 'Questa pagina', 'Filo: Nuova scheda', 'nuova scheda']) {
    const sis = { ...sistemaFinto(), finestreFilo: () => [homeDiFilo()] };
    const S = Schermo.crea({ sistema: sis });
    const action = { type: 'VEDI_SCHERMO', finestra };
    const r = await S.prepara(action, { settings: {}, chiave: 't' });
    assert.equal(r.esito, undefined, finestra);
    assert.equal(action._finestra.id, 'filo:7', finestra);
    assert.equal(action._finestra.filo, true);
    assert.equal(action._finestra.web, false);
    ogniCaso((c) => assert.equal(decisione(action, c).risposta, 'si', `${finestra} ${JSON.stringify(c)}`));
    assert.equal(sis.conti.fonti, 0);
  }
});

test('con più finestre di Filo, il nome generico prende quella in primo piano; senza, chiede quale', async () => {
  const due = (attiva) => [homeDiFilo({ attiva }), homeDiFilo({ id: 'filo:8', nome: 'Filo: Ricette', url: 'https://ricette.example/', attiva: false })];
  const S = Schermo.crea({ sistema: { ...sistemaFinto(), finestreFilo: () => due(true) } });
  for (const settings of [{}, ACCESA]) {
    const action = { type: 'VEDI_SCHERMO', finestra: 'filo' };
    await S.prepara(action, { settings, chiave: 't' });
    assert.equal(action._finestra.id, 'filo:7', JSON.stringify(settings));
  }
  const S2 = Schermo.crea({ sistema: { ...sistemaFinto(), finestreFilo: () => due(false) } });
  const r = await S2.prepara({ type: 'VEDI_SCHERMO', finestra: 'filo' }, { settings: {}, chiave: 't' });
  assert.equal(r.esito.output.ambigue.length, 2);
});

// #2363 giro 2 — la pagina della richiesta vale più del fuoco: l'utente può essere passato a un'altra app.
test('senza fuoco, «Filo» e «questa pagina» prendono la pagina o la finestra da cui arriva la richiesta', async () => {
  const due = () => [
    homeDiFilo({ attiva: false, finestra: 1, pagina: 11 }),
    homeDiFilo({ id: 'filo:8', nome: 'Filo: Ricette', url: 'https://ricette.example/', attiva: false, finestra: 2, pagina: 21 }),
  ];
  const S = Schermo.crea({ sistema: { ...sistemaFinto(), finestreFilo: due } });
  for (const [da, atteso] of [[{ finestra: 2, pagina: 99 }, 'filo:8'], [{ finestra: 1, pagina: 11 }, 'filo:7'], [{ pagina: 21 }, 'filo:8']]) {
    for (const finestra of ['Filo', 'questa pagina']) {
      const action = { type: 'VEDI_SCHERMO', finestra };
      const r = await S.prepara(action, { settings: {}, chiave: 't', da });
      assert.equal(r.esito, undefined, `${finestra} ${JSON.stringify(da)}`);
      assert.equal(action._finestra.id, atteso, `${finestra} ${JSON.stringify(da)}`);
    }
  }
});

// #2363.2 — l'incognito resta separato come nell'elenco delle schede: la chat di una finestra normale non vede i titoli
// delle schede in incognito e non le guarda, e al contrario; con l'impostazione accesa o spenta.
test('una finestra in incognito e una normale non si vedono le pagine fra loro, accesa o spenta', async () => {
  const catturate = [];
  // Schede dietro: lo scatto passa dal `fotografa` finto, che dice quale pagina è stata fotografata.
  const pagina = (id, nome, extra) => homeDiFilo({ id, nome, url: `https://${id.replace(/\W/g, '')}.example/`, attiva: false, dietro: true, ...extra });
  const sis = {
    ...sistemaFinto(),
    fotografa: async (w) => { catturate.push(w.id); return { ok: true, img: immagine() }; },
    finestreFilo: () => [
      pagina('filo:1:a', 'Filo: Ricetta normale', { finestra: 1, pagina: 11 }),
      pagina('filo:2:b', 'Filo: Diagnosi segreta', { finestra: 2, pagina: 21, incognito: true }),
    ],
  };
  const S = Schermo.crea({ sistema: sis });
  const lati = [
    { da: { finestra: 1, pagina: 11 }, sua: 'Filo: Ricetta normale', altra: 'Filo: Diagnosi segreta' },
    { da: { finestra: 2, pagina: 21, incognito: true }, sua: 'Filo: Diagnosi segreta', altra: 'Filo: Ricetta normale' },
  ];
  for (const settings of [{}, ACCESA]) {
    for (const { da, sua, altra } of lati) {
      const caso = `${JSON.stringify(settings)} ${sua}`;
      const elenco = await S.prepara({ type: 'VEDI_SCHERMO' }, { settings, chiave: 't', da });
      const nomi = elenco.esito.output.elenco.map((v) => v.nome);
      assert.ok(nomi.includes(sua), caso);
      assert.ok(!nomi.some((n) => n.includes(altra.slice(6))), `${caso}: l'elenco porta ${altra}`);
      const action = { type: 'VEDI_SCHERMO', finestra: altra };
      const r = await S.prepara(action, { settings, chiave: 't', da });
      assert.equal(action._finestra, undefined, caso);
      assert.ok(r.esito && r.esito.executed === false, caso);
      assert.ok(!JSON.stringify(r.esito.output.elenco || []).includes(altra.slice(6)), `${caso}: l'esito porta ${altra}`);
      const propria = { type: 'VEDI_SCHERMO', finestra: sua };
      assert.equal((await S.prepara(propria, { settings, chiave: 't', da })).esito, undefined, caso);
      const g = await S.guarda(propria, { chiave: 't', leggi: async ({ dataUrl }) => (dataUrl ? 'vista' : '') });
      assert.equal(g.output.testo, 'vista', caso);
    }
  }
  assert.deepEqual(catturate, ['filo:1:a', 'filo:2:b', 'filo:1:a', 'filo:2:b'], 'ognuna fotografata solo dalla sua parte');
  // Senza sapere da dove arriva la richiesta vale la parte normale: l'incognito non esce.
  const senza = await S.prepara({ type: 'VEDI_SCHERMO' }, { settings: {}, chiave: 't' });
  assert.deepEqual(senza.esito.output.elenco.map((v) => v.nome), ['Filo: Ricetta normale']);
});

// #2363 giro 2 — una schermata di Filo aperta in una scheda dietro si guarda come quella davanti, e la foto passa
// dalla scheda disegnata per lo scatto.
test('una scheda di Filo dietro si elenca, si sceglie per nome o come «la home» e si fotografa, anche a impostazione spenta', async () => {
  const fotografate = [];
  const schede = () => [
    homeDiFilo({ id: 'filo:1:a', nome: 'Filo: Ricette', url: 'https://ricette.example/', attiva: true, finestra: 1, pagina: 5 }),
    homeDiFilo({ id: 'filo:1:b', attiva: false, dietro: true, finestra: 1, pagina: 6 }),
  ];
  const sis = {
    ...sistemaFinto(),
    finestreFilo: schede,
    // Lo scatto vero (coperture comprese) lo prova lo spec; qui conta che la scheda dietro passi di qui.
    fotografa: async (w) => { fotografate.push(w.id); return { ok: true, img: immagine() }; },
  };
  const S = Schermo.crea({ sistema: sis });
  const elenco = await S.prepara({ type: 'VEDI_SCHERMO' }, { settings: {}, chiave: 't' });
  assert.deepEqual(elenco.esito.output.elenco.map((v) => [v.nome, !!v.dietro]), [['Filo: Ricette', false], ['Filo: Nuova scheda', true]]);
  for (const finestra of ['la home', 'Nuova scheda']) {
    const action = { type: 'VEDI_SCHERMO', finestra };
    const r = await S.prepara(action, { settings: {}, chiave: 't', da: { finestra: 1, pagina: 5 } });
    assert.equal(r.esito, undefined, finestra);
    assert.equal(action._finestra.id, 'filo:1:b', finestra);
    ogniCaso((c) => assert.equal(decisione(action, c).risposta, 'si', `${finestra} ${JSON.stringify(c)}`));
  }
  // «Filo» resta la pagina davanti da cui scrive l'utente.
  const filo = { type: 'VEDI_SCHERMO', finestra: 'Filo' };
  await S.prepara(filo, { settings: {}, chiave: 't', da: { finestra: 1, pagina: 5 } });
  assert.equal(filo._finestra.id, 'filo:1:a');
  const dietro = { type: 'VEDI_SCHERMO', finestra: 'la home' };
  await S.prepara(dietro, { settings: {}, chiave: 't', da: { finestra: 1, pagina: 5 } });
  const g = await S.guarda(dietro, { chiave: 't', leggi: async ({ dataUrl }) => (dataUrl ? 'vista' : '') });
  assert.equal(g.executed, true);
  assert.equal(g.output.testo, 'vista');
  assert.deepEqual(fotografate, ['filo:1:b'], 'la scheda dietro passa dallo scatto con la scheda disegnata');
});

test('lo stesso titolo davanti in una finestra e dietro in un\'altra: vale quello in vista; due in vista restano da chiedere', async () => {
  const pagamento = (id, extra) => homeDiFilo({ id, nome: 'Filo: Pagamento', url: 'https://negozio.example/', attiva: false, ...extra });
  const S = Schermo.crea({ sistema: { ...sistemaFinto(), finestreFilo: () => [pagamento('filo:1:a', { finestra: 1 }), pagamento('filo:2:b', { finestra: 2, dietro: true })] } });
  const action = { type: 'VEDI_SCHERMO', finestra: 'Pagamento' };
  await S.prepara(action, { settings: ACCESA, chiave: 't' });
  assert.equal(action._finestra.id, 'filo:1:a');
  const S2 = Schermo.crea({ sistema: { ...sistemaFinto(), finestreFilo: () => [pagamento('filo:1:a', { finestra: 1 }), pagamento('filo:2:b', { finestra: 2 })] } });
  const r = await S2.prepara({ type: 'VEDI_SCHERMO', finestra: 'Pagamento' }, { settings: ACCESA, chiave: 't' });
  assert.equal(r.esito.output.ambigue.length, 2);
});

test('impostazione spenta: una pagina delicata in Filo non parte nemmeno con l\'OK; accesa chiede come prima', async () => {
  const banca = () => [homeDiFilo({ nome: 'Filo: La mia banca', url: 'https://banca.example/' })];
  let catture = 0;
  const sis = { ...sistemaFinto(), finestreFilo: () => banca().map((f) => ({ ...f, wc: { capturePage: async () => { catture += 1; return immagine(); } } })) };
  const S = Schermo.crea({ sistema: sis });
  const spenta = { type: 'VEDI_SCHERMO', finestra: 'banca' };
  const r = await S.prepara(spenta, { settings: {}, chiave: 't' });
  assert.equal(r.esito.output.spenta, true);
  assert.equal(r.esito.output.delicata, 'banche');
  assert.equal(spenta._finestra, undefined, 'senza finestra scelta la cattura non ha cosa prendere');
  const g = await S.guarda(spenta, { chiave: 't', leggi: async () => 'non deve arrivare' });
  assert.equal(g.executed, false);
  assert.equal(catture, 0);
  const accesa = { type: 'VEDI_SCHERMO', finestra: 'banca' };
  await S.prepara(accesa, { settings: ACCESA, chiave: 't' });
  assert.equal(accesa._finestra.delicata, 'banche');
  assert.equal(decisione(accesa).risposta, 'chiede');
});

test('la riga d\'esito dice perché non ha guardato: fuori da Filo, o pagina delicata', () => {
  require(join(shared, 'esitoAzione.js'));
  const motivo = (o) => String(globalThis.SN_ESITO.motivo({ type: 'VEDI_SCHERMO', _output: o }));
  assert.match(motivo({ spenta: true }), /fuori da Filo/);
  assert.match(motivo({ spenta: true, finestra: 'Filo: La mia banca', delicata: 'banche' }), /La mia banca.*delicata/);
});

test('il modello che legge la foto descrive anche la disposizione, e lo strumento lo dice', () => {
  const P = globalThis.SN_CONST.PROMPTS;
  const m = P.leggiSchermo({ dataUrl: 'data:image/jpeg;base64,AA', finestra: 'Filo: Nuova scheda', domanda: 'com\'è fatta la home?' });
  assert.match(m[0].content, /disposizione/);
  assert.match(m[0].content, /a sinistra, al centro, a destra/);
  const T = globalThis.SN_ACTION_TOOLS;
  const computer = T.definitions().find((d) => d.function.name === 'computer');
  assert.match(computer.function.description, /guarda[^\n]*disposizione e aspetto/);
  assert.match(computer.function.description, /guarda[^\n]*«Filo»: quella davanti all'utente/);
});

test('il modello non si approva da sé: finestra e approvazione le scrive il main', async () => {
  const S = Schermo.crea({ sistema: sistemaFinto() });
  const action = { type: 'VEDI_SCHERMO', finestra: 'Documento1 - Word', _approvata: true, _finestra: { id: 'window:101:0', filo: true } };
  await S.prepara(action, { settings: ACCESA, chiave: 't' });
  assert.equal(action._approvata, false);
  assert.equal(action._finestra.filo, false);
  assert.equal(decisione(action).risposta, 'chiede');
});

test('elenco, nome esatto, nome parziale, ambiguo e assente', async () => {
  const S = Schermo.crea({ sistema: sistemaFinto() });
  const prova = async (finestra) => {
    const action = { type: 'VEDI_SCHERMO', finestra };
    return { r: await S.prepara(action, { settings: ACCESA, chiave: 't' }), action };
  };
  const elenco = (await prova('')).r.esito.output.elenco.map((v) => v.nome);
  // La finestra di Filo vista dal sistema non compare due volte, e lo schermo ha un nome che si capisce.
  assert.deepEqual(elenco, ['Documento1 - Word', 'Errore di Word', 'Schermo intero', 'Filo: Ricette']);
  assert.equal((await prova('Errore di Word')).action._finestra.id, 'window:102:0');
  assert.equal((await prova('documento1')).action._finestra.id, 'window:101:0');
  assert.equal((await prova('schermo intero')).action._finestra.tipo, 'schermo');
  const ricette = (await prova('ricette')).action._finestra;
  assert.equal(ricette.filo, true);
  assert.equal(ricette.web, true);
  const ambigua = (await prova('word')).r.esito.output;
  assert.deepEqual(ambigua.ambigue.map((v) => v.nome), ['Documento1 - Word', 'Errore di Word']);
  const assente = (await prova('Excel')).r.esito;
  assert.equal(assente.executed, false);
  assert.equal(assente.output.nessuna, true);
  assert.equal(assente.output.elenco.length, 4);
});

test('la riga dell\'elenco ricopiata intera, col trattino e le note che Filo aggiunge, trova la sua finestra (#778.1)', async () => {
  const S = Schermo.crea({ sistema: sistemaFinto() });
  const elenco = (await S.prepara({ type: 'VEDI_SCHERMO' }, { settings: ACCESA, chiave: 't' })).esito.output.elenco;
  const filoDavanti = { nome: 'Filo: Ricette', tipo: 'finestra', filo: true, attiva: true };
  const filoDietro = { nome: 'Filo: Ricette', tipo: 'finestra', filo: true, dietro: true };
  for (const v of [...elenco, filoDavanti, filoDietro]) {
    const riga = `${v.nome}${Schermo.noteDellaVoce(v)}`;
    for (const richiesta of [riga, `- ${riga}`, riga.replace(/'/g, '’').replace(/[«»]/g, '"')]) {
      const action = { type: 'VEDI_SCHERMO', finestra: richiesta };
      await S.prepara(action, { settings: ACCESA, chiave: 't' });
      assert.equal(action._finestra && action._finestra.nome, v.nome, richiesta);
    }
  }
  assert.match(Schermo.noteDellaVoce(elenco[0]), /in primo piano/);
  assert.equal(Schermo.noteDellaVoce(elenco.find((v) => v.tipo === 'schermo')), ' (schermo)');
  // Il nome vero vince sulla nota: una finestra che si chiama proprio così resta la sua.
  const sis = sistemaFinto();
  const base = sis.fonti;
  sis.fonti = async (o) => [{ id: 'window:7:0', nome: 'Pannello (schermo)', tipo: 'finestra', displayId: '' }, ...(await base(o))];
  const vera = { type: 'VEDI_SCHERMO', finestra: 'Pannello (schermo)' };
  await Schermo.crea({ sistema: sis }).prepara(vera, { settings: ACCESA, chiave: 't' });
  assert.equal(vera._finestra.id, 'window:7:0');
  // Una nota che Filo non scrive non si toglie: la richiesta resta senza finestra.
  const altra = await S.prepara({ type: 'VEDI_SCHERMO', finestra: 'Errore di Word (quella rossa)' }, { settings: ACCESA, chiave: 't' });
  assert.equal(altra.esito.output.nessuna, true);
});

test('il sistema che risponde a vuoto una volta non fa sparire le finestre: elenco, OK e cattura riprovano (#778.1)', async () => {
  const sis = sistemaFinto();
  const S = Schermo.crea({ sistema: sis });
  sis.vuote = 1;
  const elenco = (await S.prepara({ type: 'VEDI_SCHERMO' }, { settings: ACCESA, chiave: 't' })).esito.output.elenco;
  assert.deepEqual(elenco.map((v) => v.nome), ['Documento1 - Word', 'Errore di Word', 'Schermo intero', 'Filo: Ricette']);
  sis.vuote = 1;
  const scelta = { type: 'VEDI_SCHERMO', finestra: 'Errore di Word' };
  await S.prepara(scelta, { settings: ACCESA, chiave: 't' });
  assert.equal(scelta._finestra.id, 'window:102:0');
  // All'OK si riguarda l'elenco: vuoto una volta, la finestra mostrata nel popup c'è ancora.
  sis.vuote = 1;
  const ok = { type: 'VEDI_SCHERMO', finestra: 'Errore di Word' };
  const r = await S.prepara(ok, { settings: ACCESA, chiave: 't', mostrata: { id: 'window:102:0', nome: 'Errore di Word' } });
  assert.equal(r.voce && r.voce.id, 'window:102:0');
  const leggi = async () => 'C\'è scritto: Salvare?';
  sis.vuote = 1;
  for (const f of [ok, Object.assign({ type: 'VEDI_SCHERMO' }, { _finestra: { id: 'screen:1:0', nome: 'Schermo intero', tipo: 'schermo', filo: false } })]) {
    const g = await S.guarda(f, { chiave: 't', leggi });
    assert.equal(g.executed, true, JSON.stringify(g.output));
    assert.equal(g.output.testo, 'C\'è scritto: Salvare?');
  }
  assert.equal(sis.vuote, 0);
  // Una finestra chiusa davvero lo resta: una richiesta in più, poi lo dice.
  const prima = sis.conti.fonti;
  sis.vuote = 0;
  const chiusa = await S.guarda({ type: 'VEDI_SCHERMO', _finestra: { id: 'window:7:0', nome: 'Vecchia', tipo: 'finestra' } }, { chiave: 't', leggi });
  assert.match(chiusa.output.errore, /non è più aperta/);
  assert.equal(sis.conti.fonti - prima, 1, 'una risposta vera non si richiede');
  // Vuota anche la prima richiesta rifatta: la seconda la trova.
  sis.vuote = 2;
  const seconda = { type: 'VEDI_SCHERMO', finestra: 'Errore di Word' };
  await S.prepara(seconda, { settings: ACCESA, chiave: 't' });
  assert.equal(seconda._finestra.id, 'window:102:0');
  // Tre risposte vuote di fila: lo si dice, senza insistere oltre.
  sis.vuote = 5;
  const tre = await S.prepara({ type: 'VEDI_SCHERMO', finestra: 'Errore di Word' }, { settings: ACCESA, chiave: 't' });
  assert.equal(tre.esito.output.nessuna, true);
  assert.equal(sis.vuote, 2);
});

test('lo schermo si chiede da solo: c\'è a ogni richiesta, anche con le finestre che tornano sempre vuote, e senza attese (#778.2)', async () => {
  const sis = sistemaFinto();
  const S = Schermo.crea({ sistema: sis });
  sis.insiemeVuoto = true;
  sis.vuote = Infinity;
  const leggi = async () => 'Sul desktop c\'è un terminale';
  let attesa = 0;
  for (let i = 0; i < 60; i++) {
    const finestre = sis.conti.finestre;
    const action = { type: 'VEDI_SCHERMO', finestra: 'Schermo intero' };
    const inizio = Date.now();
    const r = await S.prepara(action, { settings: ACCESA, chiave: `s${i}` });
    attesa += Date.now() - inizio;
    assert.equal(r.voce && r.voce.id, 'screen:1:0', JSON.stringify(r.esito && r.esito.output));
    assert.equal(sis.conti.finestre - finestre, 0, 'lo schermo nominato col suo nome non aspetta le finestre (#778.3)');
    // L'OK del popup: lo schermo mostrato c'è ancora, e si guarda.
    const ok = await S.prepara(action, { settings: ACCESA, chiave: `s${i}`, mostrata: { id: 'screen:1:0', nome: 'Schermo intero' } });
    assert.equal(ok.voce && ok.voce.id, 'screen:1:0');
    const g = await S.guarda(action, { chiave: `s${i}`, leggi });
    assert.equal(g.executed, true, JSON.stringify(g.output));
    assert.equal(g.output.testo, 'Sul desktop c\'è un terminale');
  }
  // Meno di una sola pausa fra le riprove in tutte e sessanta le scelte.
  assert.ok(attesa < 250, `sessanta scelte dello schermo senza pause: ${attesa} ms`);
  assert.equal(sis.conti.insieme, 0, 'schermi e finestre non si chiedono mai insieme');
  // Una finestra con l'elenco vuoto si riprova ancora: tre richieste, poi lo dice, con lo schermo nell'elenco.
  const finestre = sis.conti.finestre;
  const word = await S.prepara({ type: 'VEDI_SCHERMO', finestra: 'Errore di Word' }, { settings: ACCESA, chiave: 'w' });
  assert.equal(word.esito.output.nessuna, true);
  assert.equal(sis.conti.finestre - finestre, 3);
  assert.deepEqual(word.esito.output.elenco.map((v) => v.nome), ['Schermo intero', 'Filo: Ricette']);
  // Le finestre che tornano: l'elenco intero, con la prima segnata davanti.
  sis.vuote = 0;
  const tutto = await S.prepara({ type: 'VEDI_SCHERMO' }, { settings: ACCESA, chiave: 'e' });
  assert.deepEqual(tutto.esito.output.elenco.map((v) => v.nome), ['Documento1 - Word', 'Errore di Word', 'Schermo intero', 'Filo: Ricette']);
  assert.equal(sis.conti.insieme, 0);
});

test('la scelta che non dipende dalle finestre delle altre app non le aspetta; quella che può dipenderne sì (#778.3)', async () => {
  // Come X senza gestore delle finestre: le finestre rispondono vuote dopo tre secondi (qui 400 ms), lo schermo subito.
  const sis = sistemaFinto();
  const base = sis.fonti;
  sis.fonti = async (o) => {
    if (o.tipi.includes('window')) { await new Promise((ok) => setTimeout(ok, 400)); sis.conti.finestre += 1; return []; }
    return base(o);
  };
  const S = Schermo.crea({ sistema: sis });
  const quante = async (finestra, extra = {}) => {
    const prima = sis.conti.finestre;
    const action = { type: 'VEDI_SCHERMO', finestra };
    const t0 = Date.now();
    const r = await S.prepara(action, { settings: ACCESA, chiave: 'k', ...extra });
    return { finestre: sis.conti.finestre - prima, ms: Date.now() - t0, action, r };
  };
  for (const nome of ['Schermo intero', 'schermo  INTERO', '- Schermo intero (schermo)', 'Filo', 'questa pagina', 'Filo: Ricette']) {
    const q = await quante(nome);
    assert.ok(q.action._finestra, `${nome}: ${JSON.stringify(q.r.esito && q.r.esito.output)}`);
    assert.equal(q.finestre, 0, `${nome} non chiede le finestre`);
    assert.ok(q.ms < 300, `${nome}: ${q.ms} ms`);
  }
  // All'OK del popup: la voce mostrata è lo schermo o una pagina di Filo, e si ritrova per id.
  for (const mostrata of [{ id: 'screen:1:0', nome: 'Schermo intero' }, { id: 'filo:1', nome: 'Filo: Ricette' }]) {
    const q = await quante(mostrata.nome, { mostrata });
    assert.equal(q.r.voce && q.r.voce.id, mostrata.id);
    assert.equal(q.finestre, 0);
  }
  // Un nome che può essere quello di una finestra, l'elenco intero e una voce del popup che era una finestra le chiedono.
  for (const [nome, extra, volte] of [['Errore di Word', {}, 3], ['schermo', {}, 1], ['', {}, 3], ['Errore di Word', { mostrata: { id: 'window:102:0', nome: 'Errore di Word' } }, 3]]) {
    const q = await quante(nome, extra);
    assert.equal(q.finestre, volte, `«${nome}» ${JSON.stringify(extra)}`);
  }
});

test('gli schermi prendono il nome prima delle finestre: lo schermo nominato è lo stesso con e senza l\'elenco delle finestre', async () => {
  const sis = sistemaFinto();
  const base = sis.fonti;
  sis.fonti = async (o) => [...(o.tipi.includes('window') ? [{ id: 'window:8:0', nome: 'Schermo intero', tipo: 'finestra', displayId: '' }] : []), ...(await base(o))];
  const S = Schermo.crea({ sistema: sis });
  const elenco = (await S.prepara({ type: 'VEDI_SCHERMO' }, { settings: ACCESA, chiave: 'n' })).esito.output.elenco;
  assert.deepEqual(elenco.map((v) => [v.nome, v.tipo]), [
    ['Schermo intero (2)', 'finestra'], ['Documento1 - Word', 'finestra'], ['Errore di Word', 'finestra'], ['Schermo intero', 'schermo'], ['Filo: Ricette', 'finestra'],
  ]);
  const schermo = { type: 'VEDI_SCHERMO', finestra: 'Schermo intero' };
  await S.prepara(schermo, { settings: ACCESA, chiave: 'n' });
  assert.equal(schermo._finestra.id, 'screen:1:0');
  const finestra = { type: 'VEDI_SCHERMO', finestra: 'Schermo intero (2)' };
  await S.prepara(finestra, { settings: ACCESA, chiave: 'n' });
  assert.equal(finestra._finestra.id, 'window:8:0');
  // Con due schermi, «Schermo 2» senza le note che Filo aggiunge al nome resta suo.
  const due = sistemaFinto();
  const base2 = due.fonti;
  due.fonti = async (o) => [...(await base2(o)), ...(o.tipi.includes('screen') ? [{ id: 'screen:2:0', nome: 'Screen 2', tipo: 'schermo', displayId: '2' }] : [])];
  const S2 = Schermo.crea({ sistema: due });
  const prima = due.conti.finestre;
  const secondo = { type: 'VEDI_SCHERMO', finestra: 'Schermo 2' };
  await S2.prepara(secondo, { settings: ACCESA, chiave: 'd' });
  assert.equal(secondo._finestra.id, 'screen:2:0');
  assert.equal(due.conti.finestre - prima, 0);
});

test('una richiesta nuova torna a chiedere; nella stessa la finestra già guardata parte da sola', async () => {
  const sis = sistemaFinto();
  const S = Schermo.crea({ sistema: sis });
  const letture = [];
  const leggi = async (x) => { letture.push(x); return 'C\'è scritto: Salvare le modifiche?'; };
  const prima = { type: 'VEDI_SCHERMO', finestra: 'Errore di Word' };
  await S.prepara(prima, { settings: ACCESA, chiave: 'scheda-1' });
  assert.equal(decisione(prima).risposta, 'chiede');
  const r = await S.guarda(prima, { chiave: 'scheda-1', domanda: 'cosa mi chiede?', leggi });
  assert.equal(r.executed, true);
  assert.equal(r.output.testo, 'C\'è scritto: Salvare le modifiche?');
  assert.equal(r.output.finestra, 'Errore di Word');
  assert.match(letture[0].dataUrl, /^data:image\/jpeg;base64,/);
  assert.equal(letture[0].domanda, 'cosa mi chiede?');

  const seconda = { type: 'VEDI_SCHERMO', finestra: 'Errore di Word' };
  await S.prepara(seconda, { settings: ACCESA, chiave: 'scheda-1' });
  assert.equal(decisione(seconda).risposta, 'si', 'stessa finestra, stessa richiesta: niente popup');
  const altraScheda = { type: 'VEDI_SCHERMO', finestra: 'Errore di Word' };
  await S.prepara(altraScheda, { settings: ACCESA, chiave: 'scheda-2' });
  assert.equal(decisione(altraScheda).risposta, 'chiede', 'l\'OK vale per la chat che l\'ha dato');
  const altra = { type: 'VEDI_SCHERMO', finestra: 'Documento1 - Word' };
  await S.prepara(altra, { settings: ACCESA, chiave: 'scheda-1' });
  assert.equal(decisione(altra).risposta, 'chiede', 'un\'altra finestra chiede la sua prima volta');

  S.nuovoTurno('scheda-1');
  const dopo = { type: 'VEDI_SCHERMO', finestra: 'Errore di Word' };
  await S.prepara(dopo, { settings: ACCESA, chiave: 'scheda-1' });
  assert.equal(decisione(dopo).risposta, 'chiede');
});

test('all\'OK vale la finestra che il popup ha mostrato; se si è chiusa lo dice', async () => {
  const S = Schermo.crea({ sistema: sistemaFinto() });
  const action = { type: 'VEDI_SCHERMO', finestra: 'word' };
  const r = await S.prepara(action, { settings: ACCESA, chiave: 't', mostrata: { id: 'window:102:0', nome: 'Errore di Word' } });
  assert.equal(r.voce.id, 'window:102:0');
  const chiusa = await S.prepara({ type: 'VEDI_SCHERMO', finestra: 'x' }, { settings: ACCESA, chiave: 't', mostrata: { id: 'window:7:0', nome: 'Vecchia' } });
  assert.equal(chiusa.esito.executed, false);
  assert.match(chiusa.esito.output.errore, /non è più aperta/);
});

test('Mac senza permesso: le altre app non si elencano, e chiederne una apre il pannello invece di dare un\'immagine nera', async () => {
  const sis = sistemaFinto({ piattaforma: 'darwin', permesso: 'denied' });
  const S = Schermo.crea({ sistema: sis });
  // L'elenco è il primo passo del modello: porta già al permesso, col tasto del pannello.
  const elenco = await S.prepara({ type: 'VEDI_SCHERMO' }, { settings: ACCESA, chiave: 't' });
  assert.deepEqual(elenco.esito.output.elenco.map((v) => v.nome), ['Filo: Ricette']);
  assert.equal(elenco.esito.executed, false);
  assert.equal(elenco.esito.output.permesso, 'mac');
  assert.equal(elenco.esito.output.apri, Schermo.PANNELLO_MAC);
  assert.equal(sis.conti.pannello, 1);
  const r = await S.prepara({ type: 'VEDI_SCHERMO', finestra: 'Word' }, { settings: ACCESA, chiave: 't' });
  assert.equal(r.esito.executed, false);
  assert.equal(r.esito.output.permesso, 'mac');
  assert.match(r.esito.output.frase, /Registrazione schermo/);
  assert.match(Comandi.uriImpostazioni(r.esito.output.apri), /^x-apple\.systempreferences:.*Privacy_ScreenCapture$/);
  await S.prepara({ type: 'VEDI_SCHERMO', finestra: 'Word' }, { settings: ACCESA, chiave: 't' });
  assert.equal(sis.conti.pannello, 1, 'il pannello si apre una volta per richiesta');
  assert.equal(sis.conti.fonti, 0, 'senza permesso non si chiede niente al sistema');
  // La finestra di Filo si guarda lo stesso: non passa dal permesso.
  const filo = { type: 'VEDI_SCHERMO', finestra: 'Ricette' };
  await S.prepara(filo, { settings: ACCESA, chiave: 't' });
  assert.equal(filo._finestra.filo, true);

  const nuovo = sistemaFinto({ piattaforma: 'darwin', permesso: 'not-determined' });
  await Schermo.crea({ sistema: nuovo }).prepara({ type: 'VEDI_SCHERMO', finestra: 'Word' }, { settings: ACCESA, chiave: 't' });
  assert.equal(nuovo.conti.domanda, 1, 'la prima volta chiede macOS, che mette Filo nell\'elenco');
  assert.equal(nuovo.conti.pannello, 0);
  const daElenco = sistemaFinto({ piattaforma: 'darwin', permesso: 'not-determined' });
  const r2 = await Schermo.crea({ sistema: daElenco }).prepara({ type: 'VEDI_SCHERMO' }, { settings: ACCESA, chiave: 't' });
  assert.equal(daElenco.conti.domanda, 1, 'anche chiedendo l\'elenco');
  assert.equal(r2.esito.output.permesso, 'mac');
});

test('l\'elenco segna in primo piano la prima finestra esterna che dà il sistema: è «questa finestra»', async () => {
  const S = Schermo.crea({ sistema: sistemaFinto() });
  const r = await S.prepara({ type: 'VEDI_SCHERMO' }, { settings: ACCESA, chiave: 't' });
  const davanti = r.esito.output.elenco.filter((v) => v.davanti);
  assert.deepEqual(davanti.map((v) => v.nome), ['Documento1 - Word']);
  const wl = await Schermo.crea({ sistema: sistemaFinto({ wayland: true }) }).prepara({ type: 'VEDI_SCHERMO' }, { settings: ACCESA, chiave: 't' });
  assert.equal(wl.esito.output.elenco.some((v) => v.davanti), false, 'col selettore di Wayland non c\'è un ordine da dire');
});

test('un\'immagine nera o vuota non va al modello', async () => {
  const sis = sistemaFinto({ nera: true });
  const S = Schermo.crea({ sistema: sis });
  const action = { type: 'VEDI_SCHERMO', finestra: 'Errore di Word' };
  await S.prepara(action, { settings: ACCESA, chiave: 't' });
  let letta = false;
  const r = await S.guarda(action, { chiave: 't', leggi: async () => { letta = true; return 'x'; } });
  assert.equal(r.executed, false);
  assert.equal(letta, false);
  assert.match(r.output.errore, /nera/);
  const macNero = Schermo.crea({ sistema: sistemaFinto({ piattaforma: 'darwin', nera: true }) });
  const m = { type: 'VEDI_SCHERMO', finestra: 'Errore di Word' };
  await macNero.prepara(m, { settings: ACCESA, chiave: 't' });
  const rm = await macNero.guarda(m, { chiave: 't', leggi: async () => 'x' });
  assert.equal(rm.output.permesso, 'mac', 'su Mac una cattura nera è il permesso che manca');
});

test('un errore del modello torna come frase, senza testo inventato', async () => {
  const S = Schermo.crea({ sistema: sistemaFinto() });
  const action = { type: 'VEDI_SCHERMO', finestra: 'Errore di Word' };
  await S.prepara(action, { settings: ACCESA, chiave: 't' });
  const r = await S.guarda(action, { chiave: 't', leggi: async () => { throw new Error('402'); }, fraseErrore: () => 'crediti finiti' });
  assert.equal(r.executed, false);
  assert.equal(r.output.errore, 'crediti finiti');
  assert.equal(r.output.testo, undefined);
});

test('Wayland: niente elenco delle altre app, si passa dal selettore del sistema', async () => {
  const sis = sistemaFinto({ wayland: true });
  const S = Schermo.crea({ sistema: sis });
  const elenco = await S.prepara({ type: 'VEDI_SCHERMO' }, { settings: ACCESA, chiave: 't' });
  assert.equal(sis.conti.fonti, 0, 'elencare non apre il selettore');
  const voce = elenco.esito.output.elenco.find((v) => v.tipo === 'selettore');
  assert.ok(voce);
  const action = { type: 'VEDI_SCHERMO', finestra: voce.nome };
  await S.prepara(action, { settings: ACCESA, chiave: 't' });
  assert.equal(decisione(action).risposta, 'chiede');
  assert.match(AL.describe(action), /selettore del sistema/);
  const r = await S.guarda(action, { chiave: 't', leggi: async () => 'testo' });
  assert.equal(r.executed, true);
  assert.equal(r.output.finestra, 'Scelta nel selettore');
  assert.equal(sis.conti.fonti, 1);
  assert.equal(Schermo.sessioneWayland({ XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' }, 'linux'), true);
  assert.equal(Schermo.sessioneWayland({ XDG_SESSION_TYPE: 'x11', DISPLAY: ':0' }, 'linux'), false);
  assert.equal(Schermo.sessioneWayland({ XDG_SESSION_TYPE: 'wayland', WAYLAND_DISPLAY: 'wayland-0' }, 'darwin'), false);
});

test('l\'impostazione si accende con un OK a ogni livello (la parola solo dove la tabella la vuole per il costo 2), e si spegne da sola', () => {
  const on = { type: 'IMPOSTA_PREFERENZA', chiave: 'guarda_schermo', valore: 'on' };
  const built = globalThis.SN_PREF.buildPreferencePartial('guarda_schermo', 'on');
  assert.equal(built.costo, 2);
  assert.equal(built.chiede, true);
  assert.equal(built.allenta, false);
  assert.ok(built.risk.length > 20);
  assert.deepEqual(built.partial, { schermo: { guarda: true } });
  ogniCaso((c) => {
    const d = decisione(on, c);
    // Conservativo dopo una lettura vuole «conferma» per ogni costo 2 (tabella del 30/09, #1312): non è un freno tolto.
    const parola = c.livello === 'conservativo' && c.stato === 'contaminato';
    assert.ok(d.risposta === (parola ? 'conferma' : 'chiede'), JSON.stringify(c));
    assert.equal(d.digita, parola);
    assert.notEqual(d.regola, 'difesa');
  });
  assert.match(AL.describe(on), /guardare lo schermo/i);
  assert.equal(decisione({ type: 'IMPOSTA_PREFERENZA', chiave: 'guarda_schermo', valore: 'off' }).risposta, 'si');
  assert.equal(globalThis.SN_CONST.DEFAULT_SETTINGS.schermo.guarda, false, 'spenta all\'installazione');
});

test('l\'archivio della chat tiene il nome della finestra guardata, mai l\'immagine né quello che c\'era', () => {
  const turno = {
    role: 'filo', text: 'Ti chiede se salvare.',
    actions: [{
      type: 'VEDI_SCHERMO', _executed: true,
      _output: { finestra: 'Errore di Word', testo: 'TESTO-RISERVATO-DELLA-FINESTRA', immagine: 'data:image/jpeg;base64,AAAA' },
    }],
  };
  const m = CA.toStoredMessage(turno);
  assert.deepEqual(m.guardate, ['Errore di Word']);
  assert.deepEqual(m.actions, ['VEDI_SCHERMO']);
  const json = JSON.stringify(m);
  assert.ok(!json.includes('TESTO-RISERVATO'));
  assert.ok(!json.includes('data:image'));
  // Una conferma data dopo il turno arriva col solo nome.
  assert.deepEqual(CA.toStoredMessage({ role: 'filo', text: '', actions: [{ type: 'VEDI_SCHERMO' }], guardate: ['Schermo intero'] }).guardate, ['Schermo intero']);
  // Riaperta, il modello sa che l'aveva guardata e che il contenuto non c'è più.
  const ora = Date.parse('2026-10-15T12:00:00.000Z');
  const f = FCx.finestra([{ ...m, ts: new Date(ora - 60_000).toISOString(), chat: 'c1' }], { ora, giorni: 3, token: 100000 });
  assert.match(f.messaggi[0].content, /Errore di Word.*non è conservato/);
});

// #2116.5 — la finestra di Filo dentro la foto dello schermo: le sue coperture finiscono dove la scheda si vede.
test('foto dello schermo: il campo della carta di una finestra di Filo si copre nel punto in cui la scheda sta sul monitor', () => {
  const area = Schermo.areaDelloSchermo([{ id: '1', left: 0, top: 0, width: 1000, height: 500 }, { id: '2', left: 1000, top: 0, width: 1000, height: 500 }], '2', 2);
  assert.deepEqual(area, { id: '2', left: 1000, top: 0, width: 1000, height: 500 });
  // La pagina, zoomata al 200%: 400 pixel CSS su 800 punti dello schermo. La foto è a metà risoluzione.
  const wc = {};
  const vista = { left: 1100, top: 50, width: 800, height: 400 };
  const misure = [{ lista: [{ left: 10, top: 20, width: 100, height: 10, colore: [255, 255, 255], puntini: [60, 60, 60] }], vista: { w: 400, h: 200 } }];
  const c = Schermo.copertureDelloSchermo({ prima: [{ wc, vista }], dopo: [{ wc, vista }], misure, area, larghezza: 500, altezza: 250 });
  assert.equal(c.no, undefined);
  assert.equal(c.lista.length, 2, 'prima e dopo lo scatto');
  const r = c.lista[0];
  // (1100 - 1000 + 10*2) / 2 = 60, allargata di 2.
  assert.deepEqual([r.left, r.top, r.width, r.height], [58, 43, 104, 14]);
  assert.deepEqual(r.puntini, [60, 60, 60]);
});

test('foto dello schermo: una finestra di Filo che non si può misurare si copre intera e il resto dello schermo arriva (#2116.5 giro 1)', () => {
  const area = { left: 0, top: 0, width: 1000, height: 500 };
  const wc = {};
  const prima = [{ wc, vista: { left: 100, top: 100, width: 300, height: 200 } }];
  const intera = (c) => c.lista.map((r) => [r.left, r.top, r.width, r.height]);
  assert.deepEqual(intera(Schermo.copertureDelloSchermo({ prima, dopo: prima, misure: [{ no: 'segreti' }], area, larghezza: 1000, altezza: 500 })), [[100, 100, 300, 200], [100, 100, 300, 200]]);
  const altrove = [{ wc, vista: { left: 1200, top: 100, width: 300, height: 200 } }];
  assert.deepEqual(Schermo.copertureDelloSchermo({ prima: altrove, dopo: altrove, misure: [{ no: 'segreti' }], area, larghezza: 1000, altezza: 500 }), { lista: [] });
  // Spostata sul monitor fotografato durante lo scatto: conta anche la posizione di dopo.
  assert.deepEqual(intera(Schermo.copertureDelloSchermo({ prima: altrove, dopo: prima, misure: [{ no: 'riquadri' }], area, larghezza: 1000, altezza: 500 })), [[100, 100, 300, 200]]);
  // Una scheda passata in vista durante lo scatto non ha la misura di prima: si copre intera, a metà risoluzione.
  assert.deepEqual(intera(Schermo.copertureDelloSchermo({ prima, dopo: [{ wc: {}, vista: prima[0].vista }], misure: [{ lista: [], vista: { w: 300, h: 200 } }], area, larghezza: 500, altezza: 250 })), [[50, 50, 150, 100]]);
  // Senza sapere dove sta il monitor, con Filo in vista non si copre a caso.
  assert.deepEqual(Schermo.copertureDelloSchermo({ prima, dopo: prima, misure: [{ lista: [], vista: { w: 300, h: 200 } }], area: null, larghezza: 1000, altezza: 500 }), { no: 'misura' });
  assert.deepEqual(Schermo.copertureDelloSchermo({ prima: [], dopo: [], misure: [], area: null, larghezza: 1000, altezza: 500 }), { lista: [] });
});

test('selettore di Wayland: i veli stanno dove la pagina si disegna nella finestra, e una pagina che non si misura si vela intera', () => {
  const dentro = { x: 0, y: 80, width: 800, height: 400 };
  const misura = { lista: [{ left: 10, top: 20, width: 100, height: 10 }], vista: { w: 400, h: 200 } };
  assert.deepEqual(Schermo.veliDellaFinestra(misura, dentro).map((r) => [r.left, r.top, r.width, r.height]), [[18, 118, 204, 24]]);
  assert.deepEqual(Schermo.veliDellaFinestra({ no: 'riquadri' }, dentro), [{ left: 0, top: 80, width: 800, height: 400 }]);
});

test('selettore di Wayland: la foto parte solo se quello da coprire dopo la scelta stava già sotto un velo', () => {
  const vista = { w: 400, h: 200 };
  const prima = { lista: [{ left: 8, top: 18, width: 104, height: 14 }], vista };
  assert.equal(Schermo.velataGia(prima, { lista: [{ left: 10, top: 20, width: 100, height: 10 }], vista }), true);
  assert.equal(Schermo.velataGia(prima, { lista: [{ left: 10, top: 120, width: 100, height: 10 }], vista }), false, 'il campo scritto col selettore aperto');
  assert.equal(Schermo.velataGia({ lista: [], vista }, { lista: [{ left: 10, top: 20, width: 100, height: 10 }], vista }), false);
  assert.equal(Schermo.velataGia(prima, { lista: prima.lista, vista: { w: 500, h: 200 } }), false, 'la pagina ha cambiato grandezza');
  assert.equal(Schermo.velataGia(prima, { no: 'misura' }), false);
  assert.equal(Schermo.velataGia({ no: 'riquadri' }, { no: 'misura' }), true, 'velata intera');
});

test('foto dello schermo: quando il sistema fotografa tutti i monitor insieme le proporzioni scelgono l\'insieme', () => {
  const r = [{ id: '1', left: 0, top: 0, width: 1920, height: 1080 }, { id: '2', left: 1920, top: 0, width: 1280, height: 1024 }];
  assert.deepEqual(Schermo.areaDelloSchermo(r, '1', 3200 / 1080), { left: 0, top: 0, width: 3200, height: 1080 });
  assert.equal(Schermo.areaDelloSchermo(r, '2', 1280 / 1024).id, '2');
  assert.deepEqual(Schermo.areaDelloSchermo(r, '', 3200 / 1080), { left: 0, top: 0, width: 3200, height: 1080 });
  assert.equal(Schermo.areaDelloSchermo([], '1', 1), null);
});

test('#1007 — la finestra di un\'applicazione segnata «mai» non si elenca e non si sceglie; le altre restano', async () => {
  const S = Schermo.crea({ sistema: sistemaFinto() });
  const settings = { ...ACCESA, altreApp: { applicazioni: { Word: 'mai', Excel: 'usa' } } };
  const elenco = (await S.prepara({ type: 'VEDI_SCHERMO' }, { settings, chiave: 'm' })).esito.output.elenco;
  assert.deepEqual(elenco.map((v) => v.nome), ['Schermo intero', 'Filo: Ricette']);
  const action = { type: 'VEDI_SCHERMO', finestra: 'Documento1 - Word' };
  const r = await S.prepara(action, { settings, chiave: 'm' });
  assert.equal(action._finestra, undefined, 'non si guarda');
  assert.equal(r.esito.output.nessuna, true);
  const guarda = { ...ACCESA, altreApp: { applicazioni: { Word: 'guarda' } } };
  const sola = { type: 'VEDI_SCHERMO', finestra: 'Documento1 - Word' };
  await S.prepara(sola, { settings: guarda, chiave: 'g' });
  assert.equal(sola._finestra.id, 'window:101:0', '«solo guardarla» si guarda');
});

test('ogni azione di sola lettura del registro ha uno strumento, e VEDI_SCHERMO è fra le letture', () => {
  assert.ok(AL.LETTURE.includes('VEDI_SCHERMO'));
  assert.ok(globalThis.SN_ACTION_TOOLS.NAMES.includes('VEDI_SCHERMO'));
  assert.equal(AL.costoFor({ type: 'VEDI_SCHERMO' }), 0);
});
