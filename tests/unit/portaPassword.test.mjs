// Le password portate da un altro browser (#4261): quali file Filo riconosce ed elimina, quali gesti fa nella finestra di
// Chrome, e cosa succede alle password che c'erano già.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';

const require = createRequire(import.meta.url);
const Browser = require('../../src/main/services/portaPassword/browser.js');
const Raccolta = require('../../src/main/services/portaPassword/raccolta.js');
const Chrome = require('../../src/main/services/portaPassword/chromePagina.js');
const { crea } = require('../../src/main/services/cassaforte.js');

const ESPORTATO = 'name,url,username,password,note\nbanca.example,https://banca.example/login,anna,Gatto-Blu-47!,\n';

test('i browser installati coi nomi dei profili: l’ultimo usato per primo, due nomi uguali si distinguono, mai aperto non conta', () => {
  const ci = new Set(['C:\\PF\\Google\\Chrome\\Application\\chrome.exe', 'C:\\PF\\BraveSoftware\\Brave-Browser\\Application\\brave.exe']);
  const l = Browser.installati({
    platform: 'win32', env: { PROGRAMFILES: 'C:\\PF', LOCALAPPDATA: 'C:\\L' }, casa: 'C:\\U', prove: false,
    esiste: (p) => ci.has(p) || /Google.Chrome.User Data.Local State$/.test(p),
  });
  assert.deepEqual(l.map((b) => b.nome), ['Chrome']);
  const stato = { profile: { last_used: 'Profile 2', info_cache: {
    Default: { name: 'Anna', user_name: 'anna@lavoro.example' }, 'Profile 1': { name: 'Anna' }, 'Profile 2': { name: 'Casa' }, 'Guest Profile': { name: 'Ospite' },
  } } };
  assert.deepEqual(Browser.profiliDi(l[0], { leggi: () => JSON.stringify(stato) }).map((p) => [p.cartella, p.nome, p.ultimo]), [
    ['Profile 2', 'Casa', true], ['Default', 'Anna (anna@lavoro.example)', false], ['Profile 1', 'Anna (Profile 1)', false],
  ]);
  assert.deepEqual(Browser.profiliDi(l[0], { leggi: () => 'rotto' }).map((p) => p.cartella), ['Default']);
});

function banco() {
  const dir = cartellaTemporanea('filo-porta-');
  const scaricati = join(dir, 'Download');
  mkdirSync(scaricati);
  const nuova = (ora) => Raccolta.crea({ cartella: () => join(dir, 'porta-password'), cartelle: () => [scaricati], passoMs: 10, ...(ora ? { ora } : {}) });
  return { scaricati, nuova, r: nuova() };
}

test('si prende ed elimina solo il file esportato dopo il sì: quelli di prima e le altre tabelle restano', async () => {
  const { scaricati, r } = banco();
  const vecchio = join(scaricati, 'vecchie.csv');
  writeFileSync(vecchio, ESPORTATO);
  const g = await r.apri();
  const ac = new AbortController();
  const arriva = g.aspetta(ac.signal);
  const spesa = join(scaricati, 'spesa.csv');
  writeFileSync(spesa, 'cosa,quanto\npane,2\n');
  const nuovo = join(scaricati, 'Password di Google Chrome.csv');
  writeFileSync(nuovo, ESPORTATO);
  assert.equal((await arriva).file, nuovo);
  assert.deepEqual(await g.spazza([nuovo]), []);
  await g.chiudi();
  assert.deepEqual([nuovo, vecchio, spesa].map(existsSync), [false, true, true]);
  // A giro finito un'esportazione fatta dall'utente è sua: si svuota solo la cartella di Filo.
  writeFileSync(nuovo, ESPORTATO);
  writeFileSync(g.privato, ESPORTATO);
  await r.svuota();
  assert.deepEqual([nuovo, g.privato].map(existsSync), [true, false]);
});

test('un file scelto a mano si elimina solo se è nato dopo il sì', async () => {
  const { scaricati, nuova } = banco();
  const altrove = join(scaricati, '..', 'chiavetta');
  mkdirSync(altrove);
  const [vecchio, dopo] = ['vecchio.csv', 'dopo.csv'].map((n) => join(altrove, n));
  writeFileSync(vecchio, ESPORTATO);
  const g = await nuova(() => Date.now() + 10_000).apri();
  writeFileSync(dopo, ESPORTATO);
  const t = new Date(Date.now() + 11_000);
  utimesSync(dopo, t, t);
  assert.deepEqual([await g.nato(vecchio), await g.nato(dopo)], [false, true]);
});

test('Filo cade a metà: all’avvio dopo il file esportato sparisce, e solo quello', async () => {
  const { scaricati, nuova } = banco();
  const prima = join(scaricati, 'prima.csv');
  writeFileSync(prima, ESPORTATO);
  // Un sì dato fra dieci secondi, oltre lo scarto concesso all'orologio del disco, e i file nati subito dopo.
  const g = await nuova(() => Date.now() + 10_000).apri();
  const fuori = join(scaricati, 'Password.csv');
  const dopo = new Date(Date.now() + 11_000);
  for (const f of [g.privato, fuori]) { writeFileSync(f, ESPORTATO); utimesSync(f, dopo, dopo); }
  await nuova().ripulisci();
  assert.deepEqual([g.privato, fuori, prima].map(existsSync), [false, false, true]);
});

test('un file che non si lascia eliminare si dice, e l’avvio dopo ci riprova', async () => {
  const dir = cartellaTemporanea('filo-porta-');
  const opz = { cartella: () => join(dir, 'p'), passoMs: 10 };
  const bloccato = Raccolta.crea({ ...opz, elimina: async () => { throw new Error('EBUSY'); } });
  const g = await bloccato.apri();
  writeFileSync(g.privato, ESPORTATO);
  const restati = await g.spazza();
  assert.deepEqual(restati, [g.privato]);
  await g.chiudi({ restati });
  await Raccolta.crea(opz).ripulisci();
  assert.equal(existsSync(g.privato), false);
});

// Una finestra di Chrome finta, con lo stato: la barra, la pagina delle password e la finestra del salvataggio.
function finestraFinta({ tasti, suExport = (s) => { s.salva = true; }, suSalva = () => {} } = {}) {
  const s = { aperta: false, barra: 'about:blank', pagina: '', salva: false, nome: 'Password.csv', altre: [], gesti: [] };
  const F = { id: 9, pid: 1, applicazione: 'Google Chrome', titolo: 'Google Chrome' };
  const driver = {
    windows: async () => ({ ok: true, finestre: [{ id: 1, pid: 5, applicazione: 'Google Chrome', titolo: 'già aperta' }, ...(s.aperta ? [F] : []), ...s.altre] }),
    tree: async (id) => {
      if (id !== F.id) return { ok: true, nodi: [{ id: 'f8', ruolo: 'finestra' }, { id: 'barra di prima', genitore: 'f8', ruolo: 'campo', valore: 'posta.example' }] };
      const nodi = [{ id: 'f', ruolo: 'finestra' }, { id: 'barra', genitore: 'f', ruolo: 'campo', nome: 'Barra degli indirizzi', valore: s.barra }, { id: 'doc', genitore: 'f', ruolo: 'documento' }];
      if (/password-manager/.test(s.pagina)) nodi.push(...(tasti || [
        { id: 'importa', nome: 'Seleziona file', idAutomazione: 'selectFileButtonLinkRow' },
        { id: 'esporta', nome: 'Scarica file', idAutomazione: 'exportPasswordsButton' },
        { id: 'elimina', nome: 'Elimina dati', idAutomazione: 'deleteAllButton' },
      ]).map((t) => ({ genitore: 'doc', ruolo: 'pulsante', stato: { abilitato: true }, ...t })));
      if (s.salva) nodi.push({ id: 'nome', genitore: 'f', ruolo: 'campo', idAutomazione: '1001', valore: s.nome }, { id: 'ok', genitore: 'f', ruolo: 'pulsante', nome: 'Salva', idAutomazione: '1' });
      return { ok: true, nodi };
    },
    act: async ({ elemento }, g) => {
      s.gesti.push(`${g.tipo} ${elemento}`);
      if (elemento === 'barra' && g.tipo === 'scrivi') s.barra = g.testo;
      else if (elemento === 'barra') s.pagina = s.barra;
      else if (elemento === 'esporta') suExport(s);
      else if (elemento === 'nome') s.nome = g.testo;
      else if (elemento === 'ok') suSalva(s);
      return { ok: true };
    },
  };
  return { s, driver };
}
const CHROME = { id: 'chrome', nome: 'Chrome', stessa: true, pagina: 'chrome://password-manager/settings' };
const TEMPI = { passo: 5, finestra: 200, pagina: 200, scritto: 200, assente: 30, rifiuto: 40, conferma: 1500, salvato: 200 };
const esporta = (f, altro = {}) => Chrome.esporta({
  driver: f.driver, browser: CHROME, lancia: async () => { f.s.aperta = true; return true; }, salvaIn: '/privata/p.csv', arrivato: () => !!f.s.arrivato,
  segnale: new AbortController().signal, tempi: TEMPI, ...altro,
});

test('dopo il sì: l’indirizzo, l’esportazione, il salvataggio nella cartella di Filo, e nessun altro gesto', async () => {
  const f = finestraFinta({ suSalva: (s) => { s.arrivato = s.nome === '/privata/p.csv'; } });
  assert.deepEqual(await esporta(f), { esito: 'fatto', premuto: true });
  assert.deepEqual(f.s.gesti, ['scrivi barra', 'tasto barra', 'clic esporta', 'scrivi nome', 'clic ok']);
});

test('se Chrome riapre anche le finestre di prima, l’indirizzo va solo in quella vuota; senza una vuota, guidata', async () => {
  const diPrima = { id: 8, pid: 1, applicazione: 'Google Chrome', titolo: 'Posta' };
  const f = finestraFinta({ suSalva: (s) => { s.arrivato = true; } });
  f.driver.windows = async () => ({ ok: true, finestre: f.s.aperta ? [diPrima, { ...diPrima, id: 9 }] : [] });
  assert.equal((await esporta(f)).esito, 'fatto');
  assert.ok(!f.s.gesti.some((g) => /di prima/.test(g)), f.s.gesti.join());
  const g = finestraFinta();
  g.driver.windows = async () => ({ ok: true, finestre: g.s.aperta ? [diPrima] : [] });
  assert.equal((await esporta(g)).esito, 'guidata');
  assert.deepEqual(g.s.gesti, []);
});

const CONFERMA = { id: 20, pid: 77, applicazione: 'CredentialUIBroker', titolo: 'Sicurezza di Windows' };
for (const [nome, opz, esito, premuto] of [
  ['la conferma negata', { suExport: (s) => { s.altre = [CONFERMA]; setTimeout(() => { s.altre = []; }, 40); } }, 'rifiutata', true],
  ['Chrome chiuso a metà', { suExport: (s) => { s.aperta = false; } }, 'chiuso', true],
  ['un profilo senza password', { tasti: [{ id: 'importa', nome: 'Seleziona file', idAutomazione: 'selectFileButtonLinkRow' }, { id: 'elimina', nome: 'Elimina dati' }] }, 'senzaTasto', false],
  ['il tasto rinominato', { tasti: [{ id: 'importa', nome: 'Seleziona file' }, { id: 'boh', nome: 'Esporta le password' }, { id: 'elimina', nome: 'Elimina dati' }] }, 'guidata', false],
  ['l’esportazione vietata', { tasti: [{ id: 'esporta', nome: 'Scarica file', idAutomazione: 'exportPasswordsButton', stato: { abilitato: false } }] }, 'vietato', false],
  ['la pagina cambiata', { tasti: [{ id: 'elimina', nome: 'Elimina tutte le password' }, { id: 'boh', nome: 'Gestisci' }] }, 'guidata', false],
]) {
  test(`${nome}: esito «${esito}», e nessun tasto premuto a caso`, async () => {
    const f = finestraFinta(opz);
    const r = await esporta(f);
    assert.deepEqual([r.esito, r.premuto], [esito, premuto]);
    assert.ok(f.s.gesti.every((g) => ['scrivi barra', 'tasto barra', 'clic esporta'].includes(g)), f.s.gesti.join());
  });
}

test('fermato mentre aspetta la conferma: nessun gesto dopo', async () => {
  const ac = new AbortController();
  const f = finestraFinta({ suExport: () => ac.abort() });
  assert.equal((await esporta(f, { segnale: ac.signal })).esito, 'fermato');
  assert.equal(f.s.gesti.at(-1), 'clic esporta');
});

function deposito() {
  let n = 0;
  const file = join(cartellaTemporanea('filo-porta-'), 'c.bin');
  return crea({ file: () => file, ora: () => 1e12 + n++, nuovoId: () => `id${n++}`, cifratura: { disponibile: () => true, cifra: (t) => Buffer.from(t), decifra: (b) => b.toString() } });
}
const A = { origine: 'https://a.example', utente: 'anna', password: 'DiFilo-1' };
const B = { origine: 'https://b.example', utente: 'anna', password: 'DiChrome-2' };
const accessi = (c) => c.leggi().accessi.map((x) => [x.origine, x.password, (x.altre || []).map((a) => a.password).join()]);
const quale = (c, password) => c.leggi().accessi[0].altre.find((a) => a.password === password).id;

test('portare aggiunge e basta: la password di Filo resta, quella diversa le sta accanto, e «Annulla» riporta com’era', () => {
  const c = deposito();
  c.salva('accessi', A);
  const r = c.porta([{ ...A, password: 'DiChrome-1' }, B], { da: 'Chrome' });
  assert.deepEqual([r.nuove.length, r.uguali.length, r.diverse.length], [1, 0, 1]);
  assert.deepEqual(accessi(c), [['https://a.example', 'DiFilo-1', 'DiChrome-1'], ['https://b.example', 'DiChrome-2', '']]);
  assert.deepEqual(c.accessiPer('https://a.example').map((x) => x.password), ['DiFilo-1'], 'nel sito se ne propone una');
  // Rifatta non aggiunge niente.
  const due = c.porta([{ ...A, password: 'DiChrome-1' }, B], { da: 'Chrome' });
  assert.deepEqual([due.nuove.length, due.uguali.length, due.giro.length], [0, 1, 0]);
  assert.deepEqual(c.annullaPorta(r.giro), { ok: true, tolte: 1, tenute: 0 });
  assert.deepEqual(accessi(c), [['https://a.example', 'DiFilo-1', '']]);
});

test('«Annulla» non tocca una voce cambiata nel frattempo; «Usa questa» scambia le due e torna indietro', () => {
  const c = deposito();
  const r = c.porta([B], { da: 'Chrome' });
  c.salva('accessi', { ...B, password: 'Cambiata-3' }, { id: r.nuove[0] });
  assert.deepEqual(c.annullaPorta(r.giro), { ok: true, tolte: 0, tenute: 1 });
  const s = c.porta([B], { da: 'Chrome' });
  const q = quale(c, 'DiChrome-2');
  c.usaAltra(s.diverse[0], q);
  assert.deepEqual(accessi(c), [['https://b.example', 'DiChrome-2', 'Cambiata-3']]);
  c.usaAltra(s.diverse[0], q);
  assert.deepEqual(accessi(c), [['https://b.example', 'Cambiata-3', 'DiChrome-2']]);
});

test('ogni password diversa dello stesso accesso resta: due profili, poi «Usa questa» e un’altra importazione', () => {
  const c = deposito();
  const { id } = c.salva('accessi', A);
  for (const [p, da] of [['DiCasa-1', 'Chrome (Casa)'], ['DiLavoro-2', 'Chrome (Lavoro)']]) assert.equal(c.porta([{ ...A, password: p }], { da }).diverse.length, 1);
  assert.deepEqual(accessi(c), [['https://a.example', 'DiFilo-1', 'DiCasa-1,DiLavoro-2']]);
  c.usaAltra(id, quale(c, 'DiLavoro-2'));
  c.porta([{ ...A, password: 'DiNuova-3' }], { da: 'Chrome' });
  assert.deepEqual(accessi(c), [['https://a.example', 'DiLavoro-2', 'DiCasa-1,DiFilo-1,DiNuova-3']]);
  const t = c.togliAltra(id, quale(c, 'DiFilo-1'));
  assert.deepEqual(accessi(c), [['https://a.example', 'DiLavoro-2', 'DiCasa-1,DiNuova-3']]);
  c.rimettiAltra(id, t.tolta, t.posto);
  assert.deepEqual(accessi(c), [['https://a.example', 'DiLavoro-2', 'DiCasa-1,DiFilo-1,DiNuova-3']]);
  assert.deepEqual(c.segreti().map((x) => x.valore).sort(), ['DiCasa-1', 'DiFilo-1', 'DiLavoro-2', 'DiNuova-3'], 'nei messaggi al modello si coprono tutte');
});
