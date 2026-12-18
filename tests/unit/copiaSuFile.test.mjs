// La copia su file di una lettura già pagata: quando vale e quando no.
//
// Due usi, la stessa meccanica.
//   · La configurazione delle routine: lo stesso documento lo rileggevano
//     dispatch e verify-local a ogni invocazione, decine di volte per sessione.
//     Vale un minuto, non di più: una copia scaduta non deve far partire un giro
//     con un interruttore che l'owner ha appena spento.
//   · La prova a secco di uno script di manutenzione: l'applicazione che la
//     segue riusa quello che è già stato letto invece di riscansionare la
//     collezione (#680).
//
// Senza il fix questo file è rosso: la copia non esisteva.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sorgenteDispatch } from '../helpers/sorgenteDispatch.mjs';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { cartellaTemporanea, collegaCartella, collegaFile } from '../helpers/percorsi.mjs';

const { leggiCopia, scriviCopia, scordaCopia, percorsoCopia, rigaCopiaRiusata, cartellaCopie } =
  await import('../../scripts/lib/copia-su-file.mjs');
const { campiDaCopia, salvaCampiInCopia, copiaAttiva, TTL_MS } =
  await import('../../scripts/lib/config-routine-copia.mjs');
const { scansione, dopoApplicazione, TTL_MS: TTL_SCANSIONE } =
  await import('../../scripts/lib/scansione-secco.mjs');

const URL_VERO = 'https://firestore.example/config/routines?key=k';
const CAMPI = { enabled: { booleanValue: false }, cap3: { integerValue: '5' } };

test('la copia della configurazione: fresca risponde, scaduta no', () => {
  const dir = cartellaTemporanea('copia-config-');
  const t0 = 1_700_000_000_000;
  salvaCampiInCopia(URL_VERO, CAMPI, { now: t0, dir });

  const subito = campiDaCopia(URL_VERO, { now: t0 + 1_000, dir });
  assert.deepEqual(subito.fields, CAMPI, 'una copia di un secondo deve rispondere: è il caso che esiste per');
  assert.ok(subito.etaMs >= 1_000);

  assert.equal(campiDaCopia(URL_VERO, { now: t0 + TTL_MS - 1, dir }) !== null, true, 'entro il minuto vale');
  assert.equal(campiDaCopia(URL_VERO, { now: t0 + TTL_MS + 1, dir }), null,
    'oltre il minuto si rilegge: «spento» deve voler dire spento');
});

test('una copia illeggibile o di un altro documento non risponde: si rilegge dal server', () => {
  const dir = cartellaTemporanea('copia-rotta-');
  const t0 = 1_700_000_000_000;

  // Troncata a metà (il processo è morto mentre scriveva).
  salvaCampiInCopia(URL_VERO, CAMPI, { now: t0, dir });
  const file = percorsoCopia(`config-routines|${URL_VERO}`, dir);
  const intero = readFileSync(file, 'utf8');
  writeFileSync(file, intero.slice(0, Math.floor(intero.length / 2)));
  assert.equal(campiDaCopia(URL_VERO, { now: t0 + 1_000, dir }), null, 'una copia troncata non deve valere');

  // JSON valido ma senza i campi.
  writeFileSync(file, JSON.stringify({ at: t0, chiave: `config-routines|${URL_VERO}`, dati: { altro: 1 } }));
  assert.equal(campiDaCopia(URL_VERO, { now: t0 + 1_000, dir }), null);

  // Data nel futuro (orologio spostato): rileggere costa una lettura, fidarsi
  // di una data impossibile costa una decisione.
  salvaCampiInCopia(URL_VERO, CAMPI, { now: t0 + 60_000, dir });
  assert.equal(campiDaCopia(URL_VERO, { now: t0, dir }), null);

  // Assente del tutto.
  assert.equal(campiDaCopia('https://altro/doc', { now: t0, dir }), null);
});

test('chi legge col token dell\'owner e chi legge senza trovano la STESSA copia', () => {
  // Il documento è uno e le regole lo aprono a chiunque: due copie vorrebbero
  // dire pagarlo ancora due volte nello stesso minuto (#680, primo giro).
  const dir = cartellaTemporanea('copia-identita-');
  const t0 = 1_700_000_000_000;
  salvaCampiInCopia(URL_VERO, CAMPI, { now: t0, dir });
  const dallAltro = campiDaCopia(URL_VERO, { now: t0 + 1_000, dir });
  assert.ok(dallAltro, 'lo stesso documento resta letto due volte nello stesso minuto');
  assert.deepEqual(dallAltro.fields, CAMPI);
});

test('col server finto dei controlli la copia è spenta: lì si controlla la lettura vera', () => {
  assert.equal(copiaAttiva({}), true);
  assert.equal(copiaAttiva({ FILO_ROUTINE_CONFIG_URL: 'http://127.0.0.1:9/x' }), false);
  assert.equal(copiaAttiva({ FILO_ROUTINE_CONFIG_URL: '   ' }), true);
});

test('la copia della configurazione è UNA, condivisa dai due script che la leggono', async () => {
  // «Condivisa fra i due script»: se uno dei due si scrivesse la sua, la
  // seconda copia sarebbe una seconda verità con una scadenza sua.
  const { readFileSync: leggi } = await import('node:fs');
  const { join: unisci } = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const radice = fileURLToPath(new URL('../../', import.meta.url));
  // verify-local legge i bilanci da lib/bilanci-del-giro.mjs, e la copia passa da lì.
  const locale = () => {
    const testo = leggi(unisci(radice, 'scripts', 'verify-local.mjs'), 'utf8');
    return /from '\.\/lib\/bilanci-del-giro\.mjs'/.test(testo) ? leggi(unisci(radice, 'scripts', 'lib', 'bilanci-del-giro.mjs'), 'utf8') : testo;
  };
  for (const nome of ['dispatch.mjs', 'verify-local.mjs']) {
    assert.match(nome === 'dispatch.mjs' ? sorgenteDispatch(radice) : locale(), /config-routine-copia/,
      `${nome} non passa dalla copia condivisa di config/routines`);
  }
});

test('la copia si scrive solo per chi la lancia (0600) e si può buttare', () => {
  const dir = cartellaTemporanea('copia-permessi-');
  const file = scriviCopia('prova', { a: 1 }, { dir });
  assert.ok(file);
  if (process.platform !== 'win32') {
    // La copia di una lettura dei feedback non deve essere leggibile dagli
    // altri utenti della macchina.
    assert.equal(statSync(file).mode & 0o077, 0);
  }
  assert.deepEqual(leggiCopia('prova', { dir }).dati, { a: 1 });
  assert.equal(scordaCopia('prova', { dir }), true);
  assert.equal(leggiCopia('prova', { dir }), null);
});

test('la frase a video dice che si sta riusando una lettura, e da quanto', () => {
  assert.match(rigaCopiaRiusata(42_000), /42 s/);
  assert.match(rigaCopiaRiusata(42_000), /nessuna richiesta al server/);
});

// ── La prova a secco e l'applicazione che la segue ──────────────────────────

test('l\'applicazione riusa la lettura della prova a secco, e dopo aver scritto la butta', async () => {
  const dir = cartellaTemporanea('copia-secco-');
  const t0 = 1_700_000_000_000;
  let letture = 0;
  const detto = [];
  const giro = (dry, now) => scansione({
    nome: 'prova/segnalazioni',
    dry,
    now,
    dir,
    log: (r) => detto.push(r),
    confronta: () => '',
    scansiona: async () => { letture += 1; return [{ _id: 'a' }, { _id: 'b' }]; },
  });

  const secco = await giro(true, t0);
  assert.equal(letture, 1, 'la prova a secco legge');
  assert.equal(secco.dallaCopia, false);

  // L'applicazione che segue non ripaga la stessa scansione, e lo dice.
  const applica = await giro(false, t0 + 30_000);
  assert.equal(letture, 1, 'l\'applicazione ha riletto quello che la prova a secco aveva già letto');
  assert.equal(applica.dallaCopia, true);
  assert.deepEqual(applica.dati, [{ _id: 'a' }, { _id: 'b' }]);
  assert.match(detto.join(' '), /Riuso la lettura della prova a secco/);

  // Applicato: la copia va buttata, o un secondo giro deciderebbe sui documenti
  // che il primo ha già cambiato.
  dopoApplicazione('prova/segnalazioni', { dry: false, dir });
  await giro(false, t0 + 40_000);
  assert.equal(letture, 2, 'dopo un\'applicazione la copia deve essere buttata');
});

test('il riuso vuole un confronto col presente: senza, o con un «non so», si rilegge e la copia scartata torna', async () => {
  // #680.2: un conteggio che non risponde faceva saltare il confronto, e il riuso passava.
  const dir = cartellaTemporanea('copia-confronto-');
  const t0 = 1_700_000_000_000;
  const casi = {
    'nessun confronto': undefined,
    'un confronto che non risponde': () => undefined,
    'un confronto che fallisce': () => { throw new Error('rete giù'); },
    'il presente è diverso': () => 'le segnalazioni sono cambiate (5 → 6)',
  };
  for (const [come, confronta] of Object.entries(casi)) {
    let letture = 0;
    const detto = [];
    const giro = (dry) => scansione({
      nome: 'prova-confronto/segnalazioni', dry, now: t0, dir, log: (r) => detto.push(r), confronta,
      scansiona: async () => { letture += 1; return [`lettura ${letture}`]; },
    });
    // eslint-disable-next-line no-await-in-loop
    await giro(true);
    // eslint-disable-next-line no-await-in-loop
    const r = await giro(false);
    assert.equal(letture, 2, `${come}: la copia è stata riusata`);
    assert.equal(r.dallaCopia, false);
    assert.deepEqual(r.dati, ['lettura 2']);
    assert.deepEqual(r.scartata && r.scartata.dati, ['lettura 1'], `${come}: la copia scartata non torna a chi deve dire cosa è cambiato`);
    assert.match(detto.join(' '), /non la riuso/, come);
  }
});

test('una prova a secco non risponde con quello che ha letto un\'altra prova a secco', async () => {
  const dir = cartellaTemporanea('copia-secco-2-');
  const t0 = 1_700_000_000_000;
  let letture = 0;
  const giro = (now) => scansione({
    nome: 'prova2/segnalazioni', dry: true, now, dir, log: () => {},
    scansiona: async () => { letture += 1; return [1]; },
  });
  await giro(t0);
  await giro(t0 + 1_000);
  assert.equal(letture, 2, 'una prova a secco deve guardare il database di adesso, non una copia');
});

test('passata la finestra, l\'applicazione rilegge: una copia vecchia non descrive più il server', async () => {
  const dir = cartellaTemporanea('copia-secco-3-');
  const t0 = 1_700_000_000_000;
  let letture = 0;
  const giro = (dry, now) => scansione({
    nome: 'prova3/segnalazioni', dry, now, dir, log: () => {},
    scansiona: async () => { letture += 1; return [1]; },
  });
  await giro(true, t0);
  await giro(false, t0 + TTL_SCANSIONE + 1);
  assert.equal(letture, 2);
});

test('il riuso si può rifiutare: `--rileggi` o FILO_RILEGGI=1', async () => {
  // Chi ha cambiato qualcosa sul server fra la prova a secco e l'applicazione
  // deve poter ripartire dai dati di adesso: ciò che si aggiunge si può togliere.
  const { copiaChiesta } = await import('../../scripts/lib/scansione-secco.mjs');
  assert.equal(copiaChiesta(['node', 'x.mjs'], {}), true);
  assert.equal(copiaChiesta(['node', 'x.mjs', '--rileggi'], {}), false);
  assert.equal(copiaChiesta(['node', 'x.mjs'], { FILO_RILEGGI: '1' }), false);
  assert.equal(copiaChiesta(['node', 'x.mjs'], { FILO_RILEGGI: '0' }), true);

  // E col rifiuto la lettura si rifà davvero.
  const dir = cartellaTemporanea('copia-rileggi-');
  const t0 = 1_700_000_000_000;
  let letture = 0;
  const giro = (dry, usaCopia) => scansione({
    nome: 'prova4/segnalazioni', dry, usaCopia, now: t0, dir, log: () => {},
    scansiona: async () => { letture += 1; return [1]; },
  });
  await giro(true, true);
  await giro(false, false);
  assert.equal(letture, 2, 'con `--rileggi` l\'applicazione deve tornare al server');
});

// ── La copia si difende da quello che trova già lì ─────────────────────────
// Su Mac e Linux la cartella temporanea è di tutti e il nome di una copia è
// ricavabile: chi la prepara per primo deciderebbe cosa leggiamo e dove
// scriviamo (#680, primo giro). Su Windows `%TEMP%` sta dentro il profilo
// dell'utente e queste prove non hanno un caso da esercitare.
const CONDIVISA = process.platform !== 'win32';

test('la cartella delle copie nasce chiusa agli altri utenti della macchina', { skip: !CONDIVISA }, async () => {
  const { chmodSync, mkdirSync: crea } = await import('node:fs');
  const { join: unisci } = await import('node:path');
  const dentro = unisci(cartellaTemporanea('copia-permessi-cartella-'), 'copie');
  assert.equal(cartellaCopie(dentro), dentro);
  assert.equal(statSync(dentro).mode & 0o077, 0);

  // Una cartella nostra lasciata aperta da una versione di prima si chiude,
  // invece di far smettere di funzionare la copia in silenzio.
  const aperta = unisci(cartellaTemporanea('copia-cartella-aperta-'), 'copie');
  crea(aperta, { recursive: true });
  chmodSync(aperta, 0o777);
  assert.equal(cartellaCopie(aperta), aperta);
  assert.equal(statSync(aperta).mode & 0o077, 0);
});

test('una cartella preparata da qualcun altro non si usa', { skip: !CONDIVISA }, async () => {
  const { mkdirSync: crea } = await import('node:fs');
  const { join: unisci } = await import('node:path');
  // Un rimando al posto della cartella: chi lo lascia lì deciderebbe dove
  // finisce quello che abbiamo letto. Meglio ripagare la lettura.
  const base = cartellaTemporanea('copia-cartella-altrui-');
  const altrove = unisci(base, 'roba-sua');
  crea(altrove, { recursive: true, mode: 0o700 });
  const finta = unisci(base, 'copie');
  collegaCartella(altrove, finta);
  assert.equal(cartellaCopie(finta), '');
  assert.equal(percorsoCopia('x', finta), '');
  assert.equal(scriviCopia('x', { a: 1 }, { dir: finta }), '');
  assert.equal(leggiCopia('x', { dir: finta }), null);
});

test('un rimando lasciato lì da qualcun altro non fa scrivere lo strumento dove dice lui', { skip: !CONDIVISA }, async (t) => {
  const { mkdirSync: crea } = await import('node:fs');
  const { join: unisci } = await import('node:path');
  const base = cartellaTemporanea('copia-rimando-');
  const dir = unisci(base, 'copie');
  crea(dir, { recursive: true, mode: 0o700 });
  const altrui = unisci(base, 'file-di-un-altro.txt');
  writeFileSync(altrui, 'originale', 'utf8');
  const negato = collegaFile(altrui, percorsoCopia('prova/rimando', dir));
  if (negato) return t.skip(negato);

  assert.equal(scriviCopia('prova/rimando', [{ _id: 'x' }], { dir }), '');
  assert.equal(readFileSync(altrui, 'utf8'), 'originale');
  // E nemmeno si legge attraverso il rimando.
  assert.equal(leggiCopia('prova/rimando', { dir }), null);
});

test('una copia che non abbiamo scritto noi non si rilegge', { skip: !CONDIVISA }, async () => {
  const { chmodSync, mkdirSync: crea } = await import('node:fs');
  const { join: unisci } = await import('node:path');
  const dir = unisci(cartellaTemporanea('copia-non-nostra-'), 'copie');
  crea(dir, { recursive: true, mode: 0o700 });
  scriviCopia('prova/nostra', { enabled: false }, { dir });
  // Leggibile da chiunque = qualcuno ci può scrivere dentro quello che vuole:
  // per le routine sarebbero i numeri e l'interruttore con cui parte il giro.
  chmodSync(percorsoCopia('prova/nostra', dir), 0o666);
  assert.equal(leggiCopia('prova/nostra', { dir }), null);
});
