// I comandi del progetto Android (android/). I nomi degli script npm sono un contratto col cancello: non cambiano.
// Solo prepara va in rete: riempie un deposito di librerie, e Gradle gira sempre offline leggendo da lì.
// Regole in scripts/lib/android.mjs e android-deposito.mjs; il perché in patterns/android-si-costruisce-senza-rete.md.

import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as pausa } from 'node:timers/promises';
import {
  CARTELLA, PAUSA_MASSIMA_S, cartellaGradle, cartellaSdk, completaImpronte, fileSotto, installato, leggiGradle, leggiTelefoni, leggiVersioni,
  pacchettiSdk, pausaDopo, perche, segnoDiPronta, senzaTelefono,
} from './lib/android.mjs';
import {
  PER_SISTEMA, aperti, cercati, copiaDa, descrittori, giroDiScarico, haIlModulo, mancanti, nelDeposito, nomeDi, previsti, senzaDebug, senzaDoppi, versa,
} from './lib/android-deposito.mjs';
import { eRimastaSpenta, riaccendiLaRete, spegniLaRete } from './lib/android-rete.mjs';
import { PACCHETTO, provaRiavvio } from './lib/android-riavvio.mjs';
import { TRACCE, tracceVietate } from './lib/android-edizioni.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROGETTO = join(ROOT, CARTELLA);
const VERIFICA = join(PROGETTO, 'gradle', 'verification-metadata.xml');
const JAVA_MINIMO = 21; // Lo chiede Robolectric per l'API 37; ad AGP basterebbe il 17.
// Si cambiano dall'ambiente: le prove del comando non possono aspettare mezz'ora di pause.
const TETTO_LANCI = Number(process.env.FILO_ANDROID_TETTO_LANCI) || 60;
const PAUSA_MASSIMA = Number(process.env.FILO_ANDROID_PAUSA_MASSIMA) || PAUSA_MASSIMA_S;
// Quanto può durare in tutto: lo mettono i controlli di chiusura, che hanno annunciato una durata. A mano non c'è.
const MINUTI = Number(process.env.FILO_ANDROID_MINUTI) || Infinity;
const FINE = Date.now() + MINUTI * 60000;
const tempoFinito = () => Date.now() >= FINE;
// Un lancio di Gradle scopre uno strato di dipendenze: oggi ne servono una quarantina.
const GIRI_DI_SCOPERTA = 200;
const USO = `Uso: npm run android:prepara [-- --aggiorna-verifica]
     npm run android:test | android:immagini | android:costruisci | android:prova-telefono [-- <opzioni di Gradle>]
     npm run android:costruisci -- play [<numero di versione>]   (il pacchetto per il Play Store)
     npm run android:immagini -- play   (le immagini per la sua pagina)`;

// Non oltre la 22: dalla 23 sdkmanager è un programma nativo, che scarica da altri indirizzi e manda dati d'uso.
const STRUMENTI = {
  versione: '20.0',
  linux: ['commandlinetools-linux-14742923_latest.zip', '04453066b540409d975c676d781da1477479dde3761310f1a7eb92a1dfb15af7'],
  darwin: ['commandlinetools-mac-14742923_latest.zip', 'ed304c5ede3718541e4f978e4ae870a4d853db74af6c16d920588d48523b9dee'],
  win32: ['commandlinetools-win-14742923_latest.zip', 'cc610ccbe83faddb58e1aa68e8fc8743bb30aa5e83577eceb4cc168dae95f9ee'],
};

class Fermo extends Error {}
const secondi = (da) => `${((Date.now() - da) / 1000).toFixed(1).replace('.', ',')} s`;
const coda = (testo, righe = 60) => String(testo).split(/\r?\n/).slice(-righe).join('\n');

function trovaJava() {
  const bin = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin') : '';
  const java = bin ? join(bin, 'java') : 'java';
  const r = spawnSync(java, ['-version'], { encoding: 'utf8', windowsHide: true });
  const versione = Number(String(r.stderr || '').match(/version "(\d+)/)?.[1] || 0);
  if (r.status !== 0 || versione < JAVA_MINIMO) {
    throw new Fermo(`Serve un JDK ${JAVA_MINIMO} o più nuovo${versione ? `, e qui c'è il ${versione}` : ', e qui non ne trovo'}: installalo e metti la sua cartella in JAVA_HOME.`);
  }
  return { java, jar: bin ? join(bin, 'jar') : 'jar' };
}

/** Lancia e tiene l'uscita; con `mostra` la stampa anche mentre arriva. */
function lancia(cmd, args, { env = process.env, cwd = PROGETTO, ingresso = '', mostra = false } = {}) {
  return new Promise((fatto) => {
    const p = spawn(cmd, args, { cwd, env, windowsHide: true, ...(MINUTI < Infinity ? { timeout: Math.max(1, FINE - Date.now()) } : {}) });
    let uscita = '';
    for (const [flusso, qui] of [[p.stdout, process.stdout], [p.stderr, process.stderr]]) {
      flusso.setEncoding('utf8');
      flusso.on('data', (t) => { uscita += t; if (mostra) qui.write(t); });
    }
    p.stdin.on('error', () => {});
    p.stdin.end(ingresso);
    p.on('error', (e) => fatto({ ok: false, uscita: `${uscita}\n${e.message}` }));
    p.on('close', (codice) => fatto({ ok: codice === 0, uscita }));
  });
}

const gradleVoluto = () => leggiGradle(readFileSync(join(PROGETTO, 'gradle', 'wrapper', 'gradle-wrapper.properties'), 'utf8'));
const cartellaDiGradle = ({ versione }) => join(cartellaGradle(), 'filo-android', `gradle-${versione}`);
const lanciatore = (voluto = gradleVoluto()) => join(cartellaDiGradle(voluto), 'lib', `gradle-gradle-cli-main-${voluto.versione}.jar`);

/** Gradle dal suo jar: la stessa strada su ogni sistema, senza gradlew. Senza demone: non resta acceso niente. */
function gradle({ java, sdk, casa = cartellaGradle() }, args, opzioni = {}) {
  // Nel contenitore delle routine la lingua non è impostata, e Java non sa scrivere un file che si chiama come una prova
  // con un accento nel nome. Su Mac e Windows quei nomi non passano da qui.
  const lingua = process.platform === 'linux' ? { LC_ALL: 'C.UTF-8' } : {};
  return lancia(java, ['-jar', lanciatore(), '--no-daemon', '--console=plain', ...args], { ...opzioni, env: { ...process.env, ...lingua, ANDROID_HOME: sdk, GRADLE_USER_HOME: casa } });
}

const VIETATO = 'un indirizzo è vietato da qui, e riprovare non serve: va aperto nelle impostazioni di rete dell\'ambiente.';
const NON_PREVISTA = 'Una libreria non è fra quelle previste, o non è più lei (gradle/verification-metadata.xml).\n'
  + 'Se l\'hai cambiata tu: npm run android:prepara -- --aggiorna-verifica, e controlla il diff.';
const RESTA = 'Ciò che è arrivato resta: rilancia npm run android:prepara fra qualche minuto.';

/** Rilancia `prova` finché riesce, con una pausa crescente, solo se è caduta la rete. `manca()`: i nomi di ciò che aspetta. */
async function finoARiuscire(nome, prova, manca) {
  for (let n = 1; ; n += 1) {
    const inizio = Date.now();
    const r = await prova();
    if (r.ok) { console.log(`  ${nome}, lancio ${n}: riuscito in ${secondi(inizio)}`); return; }
    const causa = perche(r.uscita);
    // Fermato dal tempo, l'uscita è a metà e la causa non la dice.
    if (causa === 'vietato') throw new Fermo(`${coda(r.uscita)}\n\n${nome}: ${VIETATO}`);
    if (causa === 'altro' && !tempoFinito()) throw new Fermo(`${coda(r.uscita)}\n\n${nome}: si è fermato al lancio ${n}, e non per la rete.`);
    if (n >= TETTO_LANCI || tempoFinito()) {
      throw new Fermo(`${coda(r.uscita, 15)}\n\n${nome}: ${n} tentativi, e la rete rifiuta ancora${tempoFinito() ? ` (fermo dopo ${MINUTI} minuti)` : ''}. Mancano: ${manca().join(', ')}.\n${RESTA}`);
    }
    const attesa = pausaDopo(n, PAUSA_MASSIMA);
    console.log(`  ${nome}, lancio ${n}: la rete ha rifiutato dopo ${secondi(inizio)}, riprovo fra ${attesa / 1000} s`);
    await pausa(attesa);
  }
}

/** Scarica l'archivio `url`, lo apre solo se ha l'impronta `sha`, e mette in `dir` la sua cartella `dentro`. */
async function installaArchivio({ jar, nome, url, sha, dentro, dir }) {
  const file = basename(url);
  mkdirSync(dirname(dir), { recursive: true });
  // Accanto alla destinazione: il cambio di nome finale è un passo solo, e un'interruzione non lascia un programma a metà.
  const temp = mkdtempSync(join(dirname(dir), '.filo-'));
  try {
    const zip = join(temp, file);
    await finoARiuscire(nome, async () => {
      const r = await lancia('curl', ['-sSfL', '--retry', '3', '-o', zip, url], { cwd: temp });
      return r.ok ? r : { ok: false, uscita: r.uscita.replace(/^curl: \((?:6|7|18|28|35|52|55|56|92)\)/m, 'Connection reset $&') };
    }, () => [file]);
    const letto = createHash('sha256').update(readFileSync(zip)).digest('hex');
    if (letto !== sha) throw new Fermo(`${file} non è quello previsto (sha256 ${letto}, atteso ${sha}): non lo installo.`);
    const r = await lancia(jar, ['xf', zip], { cwd: temp });
    if (!r.ok) throw new Fermo(`Non riesco ad aprire ${file}: ${coda(r.uscita, 10)}`);
    // Un'altra preparazione può averlo installato intanto: la sua è intera, e vale.
    if (!existsSync(dir)) renameSync(join(temp, dentro), dir);
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

/** sdkmanager, installato una volta sola. → la cartella degli strumenti. */
async function strumentiSdk({ jar, sdk }) {
  const dir = join(sdk, 'cmdline-tools', STRUMENTI.versione);
  if (existsSync(join(dir, 'lib', 'sdkmanager-classpath.jar'))) return dir;
  const [file, sha] = STRUMENTI[process.platform] || STRUMENTI.linux;
  await installaArchivio({ jar, nome: 'Strumenti dell\'SDK', url: `https://dl.google.com/android/repository/${file}`, sha, dentro: 'cmdline-tools', dir });
  return dir;
}

/** Gradle, alla versione e con l'impronta del progetto. Una cartella senza il suo lanciatore è un resto: si rifà. */
async function installaGradle({ jar }) {
  const voluto = gradleVoluto();
  if (existsSync(lanciatore(voluto))) return;
  const dir = cartellaDiGradle(voluto);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  await installaArchivio({ jar, nome: 'Gradle', url: voluto.url, sha: voluto.sha, dentro: `gradle-${voluto.versione}`, dir });
}

async function preparaSdk(qui, versioni) {
  const inizio = Date.now();
  const mancano = () => pacchettiSdk(versioni).filter((p) => !installato(qui.sdk, p));
  if (!mancano().length) return;
  console.log(`▸ SDK di Android in ${qui.sdk}: mancano ${mancano().join(', ')}`);
  const strumenti = await strumentiSdk(qui);
  await finoARiuscire('sdkmanager', async () => {
    // Le licenze dell'SDK le accetta chi lancia il comando: una risposta per ognuna. Senza --verbose un elenco dei pacchetti
    // vietato e uno rifiutato per un momento si leggono uguali.
    const r = await lancia(qui.java, [`-Dcom.android.sdklib.toolsdir=${strumenti}`, '-cp', join(strumenti, 'lib', 'sdkmanager-classpath.jar'),
      'com.android.sdklib.tool.sdkmanager.SdkManagerCli', '--verbose', `--sdk_root=${qui.sdk}`, ...mancano()], { cwd: qui.sdk, ingresso: 'y\n'.repeat(50) });
    const uscita = r.uscita.replaceAll('\r', '\n').split('\n').filter((l) => l.trim() && !/^\[[= ]*\]|^\s+at /.test(l)).join('\n');
    // sdkmanager esce 0 anche quando un pacchetto non è arrivato: decide ciò che c'è sul disco. Se non dice niente si riprova.
    if (!mancano().length) return { ok: true, uscita };
    const diceLaCausa = /^(?:Warning|Error):|\b\w+(?:Exception|Error)\b/m.test(uscita);
    return { ok: false, uscita: diceLaCausa ? uscita : `${uscita}\nConnection reset: ${mancano().join(', ')} non installati` };
  }, mancano);
  console.log(`  SDK pronto in ${secondi(inizio)}`);
}

const DEPOSITO = join(cartellaGradle(), 'filo-android', 'deposito');
const iPrevisti = () => (existsSync(VERIFICA) ? previsti(readFileSync(VERIFICA, 'utf8')) : []);
const fileDelSegno = () => segnoDiPronta(PROGETTO);

/** Pronta: la prova senza rete è riuscita con questo progetto (il segno), e Gradle e ogni libreria prevista ci sono ancora. */
function cachePronta() {
  const lista = iPrevisti();
  return existsSync(fileDelSegno()) && existsSync(lanciatore()) && lista.length > 0 && !mancanti(DEPOSITO, lista).length;
}

const peso = (dir) => `${(fileSotto(dir).reduce((s, f) => s + (statSync(join(dir, f), { throwIfNoEntry: false })?.size || 0), 0) / 1e9).toFixed(1).replace('.', ',')} GB`;

function controllaCurl() {
  const r = spawnSync('curl', ['--version'], { encoding: 'utf8', windowsHide: true });
  const [, a, b] = String(r.stdout || '').match(/^curl (\d+)\.(\d+)/m) || [];
  // Dalla 7.84 dice il retry-after, che distingue un rifiuto da un file che non c'è.
  if (!(a > 7 || (a === '7' && b >= 84))) throw new Fermo(`Serve curl 7.84 o più nuovo${a ? `, e qui c'è il ${a}.${b}` : ', e qui non ne trovo'}.`);
}

/**
 * Porta nel deposito `cartella` i file di `lista`, un giro dopo l'altro. `sbloccati()`: quelli che si possono chiedere solo
 * adesso, dopo ciò che è arrivato. → { giri, assenti } (assenti: solo file non previsti).
 */
async function scarica(cartella, lista, sbloccati = () => []) {
  const assenti = [];
  const chiesti = new Set();
  let giri = 0;
  for (let restano = lista; restano.length;) {
    const inizio = Date.now();
    giri += 1;
    const rifiutati = [];
    const delGiro = new Set();
    for (let adesso = restano, esito; adesso.length; adesso = [...esito.altrove, ...sbloccati().filter((f) => !chiesti.has(nomeDi(f)))]) {
      for (const f of adesso) { chiesti.add(nomeDi(f)); delGiro.add(nomeDi(f)); }
      esito = await giroDiScarico({ cartella, lista: adesso, lancia });
      if (esito.vietati.length) throw new Fermo(`${[...new Set(esito.vietati)].join(', ')}: ${VIETATO}`);
      if (esito.diversi.length) throw new Fermo(`Arrivate con un'impronta diversa: ${esito.diversi.map(nomeDi).join(', ')}.\n\n${NON_PREVISTA}`);
      rifiutati.push(...esito.rifiutati);
      assenti.push(...esito.assenti);
    }
    if (!rifiutati.length) break;
    if (giri >= TETTO_LANCI || tempoFinito()) {
      throw new Fermo(`Librerie: ${giri} tentativi, e la rete rifiuta ancora${tempoFinito() ? ` (fermo dopo ${MINUTI} minuti)` : ''}. Mancano ${rifiutati.length}: ${rifiutati.map(nomeDi).join(', ')}.\n${RESTA}`);
    }
    const attesa = pausaDopo(giri, PAUSA_MASSIMA);
    console.log(`  Librerie, giro ${giri}: ${rifiutati.length} rifiutate dalla rete su ${delGiro.size} in ${secondi(inizio)}, riprovo fra ${attesa / 1000} s`);
    await pausa(attesa);
    restano = rifiutati;
  }
  return { giri, assenti };
}

/** Ogni libreria prevista nel deposito. Un .module che arriva sblocca i file della sua libreria. → quanti giri. */
async function riempiDeposito() {
  const mancano = () => mancanti(DEPOSITO, iPrevisti());
  return (await scarica(DEPOSITO, mancano(), mancano)).giri;
}

/** scaldaCache dal deposito `cartella`, senza rete: compila tutto, prove comprese, e dice se manca qualcosa. */
const scalda = (qui, cartella, extra = []) => gradle(qui, ['--offline', '--continue', `-PfiloDeposito=${cartella}`, 'scaldaCache', ...extra]);

/**
 * Riempie `cartella`, vuota, con ciò che Gradle chiede e nient'altro: a ogni lancio dice cosa ha cercato e non ha
 * trovato. Prima dal deposito, poi dalla rete. Finisce quando riesce senza chiedere altro: riuscire da solo non basta.
 */
async function riempiDaZero(qui, cartella, extra = []) {
  const inesistenti = new Set();
  for (let n = 1; ; n += 1) {
    const r = await scalda(qui, cartella, ['--debug', ...extra]);
    const detto = senzaDebug(r.uscita);
    const indispensabili = r.ok ? [] : cercati(detto, cartella);
    const chiesti = senzaDoppi([...indispensabili, ...aperti(r.uscita, cartella)]).filter((f) => !inesistenti.has(nomeDi(f)) && !existsSync(nelDeposito(cartella, f)));
    if (r.ok && !chiesti.length) return;
    if (!chiesti.length || n > GIRI_DI_SCOPERTA) throw new Fermo(`${coda(detto)}\n\nGradle: si è fermato al lancio ${n}, e non per la rete.`);
    console.log(`  Gradle, lancio ${n}: chiede ${chiesti.length} file in più`);
    for (let lista = chiesti; lista.length;) {
      const nuovi = lista.filter((f) => !copiaDa(DEPOSITO, cartella, f));
      const { assenti } = await scarica(cartella, nuovi);
      for (const f of assenti) inesistenti.add(nomeDi(f));
      // Di una libreria che è un .aar Gradle cerca anche il .jar: manca davvero solo se non è arrivato né l'uno né l'altro.
      const stesso = (a, b) => nomeDi(a).replace(/\.\w+\)$/, '') === nomeDi(b).replace(/\.\w+\)$/, '');
      const senza = assenti.filter((f) => indispensabili.some((g) => nomeDi(g) === nomeDi(f)) && !lista.some((g) => stesso(f, g) && existsSync(nelDeposito(cartella, g))));
      if (senza.length) throw new Fermo(`Nessuno dei due depositi ha ${senza.map(nomeDi).join(', ')}: la versione è giusta? Mi fermo al lancio ${n}, e non per la rete.`);
      lista = lista.filter((f) => f.file.endsWith('.pom') && !assenti.includes(f) && haIlModulo(readFileSync(nelDeposito(cartella, f), 'utf8')))
        .map((f) => ({ ...f, altro: false, file: f.file.replace(/pom$/, 'module') }));
    }
  }
}

/**
 * Riscrive le impronte da capo, così quelle delle librerie tolte non restano ammesse. Se si ferma rimette le vecchie.
 * In un deposito suo e vuoto: in quello di tutti ci sono file di altri rami, che non vanno ammessi. E con una cartella di
 * Gradle vuota, senza i resti della costruzione: ciò che ricorda già non lo chiede, e a un altro contenitore mancherebbe.
 */
async function aggiornaVerifica(chi, versioni) {
  const prima = existsSync(VERIFICA) ? readFileSync(VERIFICA) : null;
  const casa = join(cartellaGradle(), 'filo-android', 'impronte');
  const qui = { ...chi, casa };
  const nuovo = join(casa, 'deposito');
  const via = (cosa) => rmSync(cosa, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  const dimentica = () => [
    ...readdirSync(casa).filter((n) => n !== 'deposito').map((n) => join(casa, n)),
    ...['.gradle', 'build', join('app', 'build')].map((n) => join(PROGETTO, n)),
  ].forEach(via);
  console.log('▸ Cerco da capo ogni libreria per calcolare le impronte');
  try {
    via(casa);
    mkdirSync(nuovo, { recursive: true });
    dimentica();
    // Le vecchie restano al loro posto fino all'ultimo: dura minuti, e ucciso a metà il progetto resterebbe senza.
    const senzaControllo = ['--dependency-verification', 'off'];
    await riempiDaZero(qui, nuovo, senzaControllo);
    const compilati = PER_SISTEMA.flatMap(([gruppo, nome]) => {
      const dir = join(nuovo, ...gruppo.split('.'), nome);
      return (existsSync(dir) ? readdirSync(dir) : []).filter((v) => nome !== 'aapt2' || v.startsWith(`${versioni.agp}-`)).map((v) => `${gruppo}:${nome}:${v}`);
    });
    const extra = [`-PperOgniSistema=${compilati.join(',')}`];
    await riempiDaZero(qui, nuovo, [...senzaControllo, ...extra]);
    rmSync(VERIFICA, { force: true });
    // Da capo, a deposito pieno: ciò che apre adesso è tutto ciò che serve. Prima, con dei pezzi mancanti, provava anche
    // versioni che poi non usa.
    dimentica();
    const r = await scalda(qui, nuovo, ['--debug', '--write-verification-metadata', 'sha256', ...extra]);
    if (!r.ok || !existsSync(VERIFICA)) throw new Fermo(`${coda(senzaDebug(r.uscita))}\n\nLe impronte non si sono scritte.`);
    const serve = new Set(aperti(r.uscita, nuovo).map(nomeDi));
    writeFileSync(VERIFICA, completaImpronte(readFileSync(VERIFICA, 'utf8'), descrittori(nuovo).filter((f) => serve.has(nomeDi(f)))));
    versa(nuovo, DEPOSITO);
  } catch (e) {
    if (prima) writeFileSync(VERIFICA, prima);
    throw e;
  } finally {
    via(casa);
  }
  console.log('▸ gradle/verification-metadata.xml riscritto: guarda il diff prima di consegnare.');
}

async function prepara(qui, versioni, args) {
  const ignoti = args.filter((a) => a !== '--aggiorna-verifica');
  if (ignoti.length) throw new Fermo(`Argomento sconosciuto: ${ignoti.join(' ')}. Non ho toccato niente.\n${USO}`);
  const inizio = Date.now();
  mkdirSync(qui.sdk, { recursive: true });
  await preparaSdk(qui, versioni);
  if (!args.length && cachePronta()) { console.log(`✓ Android è già pronto: SDK in ${qui.sdk}, librerie in ${DEPOSITO} (${secondi(inizio)}).`); return; }
  controllaCurl();
  mkdirSync(DEPOSITO, { recursive: true });
  console.log(`▸ Gradle e librerie in ${cartellaGradle()}`);
  await installaGradle(qui);
  if (args.length) await aggiornaVerifica(qui, versioni);
  const inizioLibrerie = Date.now();
  const giri = await riempiDeposito();
  console.log(`  librerie pronte in ${secondi(inizioLibrerie)}, con ${giri} ${giri === 1 ? 'giro' : 'giri'} di scaricamento`);
  const inizioProva = Date.now();
  const r = await scalda(qui, DEPOSITO);
  if (!r.ok && tempoFinito()) throw new Fermo(`Le librerie ci sono, ma la prova senza rete non è finita in ${MINUTI} minuti.\n${RESTA}`);
  if (!r.ok) {
    const chiesti = cercati(r.uscita, DEPOSITO);
    const perche = chiesti.length || /Dependency verification failed/i.test(r.uscita) ? `\n\n${chiesti.length ? `Gradle chiede ${chiesti.map(nomeDi).join(', ')}.\n` : ''}${NON_PREVISTA}` : '';
    throw new Fermo(`${coda(r.uscita)}${perche}\n\nGradle: si è fermato al lancio 1, e non per la rete.`);
  }
  writeFileSync(fileDelSegno(), '');
  console.log(`  prova senza rete riuscita in ${secondi(inizioProva)}`);
  console.log(`✓ Android è pronto in ${secondi(inizio)}: SDK ${peso(qui.sdk)}, librerie ${peso(DEPOSITO)}, cartella di Gradle intera ${peso(cartellaGradle())}.`);
}

/** Un comando offline: l'uscita di Gradle si vede tutta, e se fallisce a cache fredda dice cosa lanciare. */
async function offline(qui, versioni, args) {
  const mancano = pacchettiSdk(versioni).filter((p) => !installato(qui.sdk, p));
  if (mancano.length) throw new Fermo(`In ${qui.sdk} mancano ${mancano.join(', ')}. Prima lancia: npm run android:prepara`);
  if (!existsSync(lanciatore())) throw new Fermo(`Qui manca Gradle ${gradleVoluto().versione}. Prima lancia: npm run android:prepara`);
  const r = await gradle(qui, ['--offline', `-PfiloDeposito=${DEPOSITO}`, ...args], { mostra: true });
  if (!r.ok) throw new Fermo(cachePronta() ? 'Gradle si è fermato: il perché è qui sopra.' : 'Gradle si è fermato, e le librerie per questo progetto non sono pronte. Prima lancia: npm run android:prepara');
}

/** Come `offline`, con un compito che disegna le immagini: quelle di prima si tolgono, o una vista tolta resterebbe lì. */
async function conImmagini(qui, versioni, compiti, edizione = '') {
  const dir = join(PROGETTO, 'app', 'build', edizione, 'immagini');
  rmSync(dir, { recursive: true, force: true });
  await offline(qui, versioni, compiti);
  const png = fileSotto(dir).filter((f) => f.endsWith('.png'));
  if (!png.length) throw new Fermo(`Nessuna immagine in ${dir}: le viste di app/src/screenshotTest vogliono @PreviewTest.`);
  console.log(`✓ ${png.length} ${png.length === 1 ? 'immagine' : 'immagini'} da guardare in ${dir}`);
  return dir;
}

const DEBUG = join('outputs', 'apk', 'debug', 'app-debug.apk');
const PLAY = join('play', 'outputs', 'bundle', 'release', 'app-release.aab');

/** Le tracce, nel pacchetto `file` sotto app/build, di ciò che il Play Store non ammette. */
async function tracceIn({ jar }, file) {
  const temp = mkdtempSync(join(PROGETTO, 'app', 'build', 'tracce-'));
  try {
    const pacchetto = join(PROGETTO, 'app', 'build', file);
    const r = await lancia(jar, ['xf', pacchetto], { cwd: temp });
    if (!r.ok) throw new Fermo(`Non riesco ad aprire ${pacchetto}: ${coda(r.uscita, 30)}`);
    return tracceVietate(temp);
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

function senzaTracce(trovate) {
  if (trovate.length) throw new Fermo(`L'edizione per il Play Store tiene tracce di ciò che Google non ammette:\n${trovate.join('\n')}`);
}

/** L'edizione da file, che ce le ha, dice se la ricerca delle tracce sa trovarle. */
function ricercaBuona(trovate) {
  const nonViste = TRACCE.filter((t) => !trovate.some((v) => v.startsWith(`${t} in `)));
  if (nonViste.length) throw new Fermo(`Nell'app intera non trovo ${nonViste.join(', ')}: la ricerca delle tracce non vale più (scripts/lib/android-edizioni.mjs).`);
  console.log('✓ Nell\'edizione per il Play Store non resta traccia di ciò che Google non ammette');
}

/** Il pacchetto da caricare nel Play Store, non firmato: la firma e il caricamento sono dell'owner (android/play/GUIDA.md). */
async function perIlPlayStore(qui, versioni, args) {
  // Il Play Store non accetta due volte lo stesso numero di versione.
  const numero = /^\d+$/.test(args[0] || '') ? args.shift() : '1';
  await offline(qui, versioni, ['-PfiloEdizione=play', '-I', join(ROOT, 'scripts', 'android-versione.init.gradle'), `-PfiloVersione=${numero}`, `-PfiloNome=0.0.${numero}`, ':app:bundleRelease', ...args]);
  senzaTracce(await tracceIn(qui, PLAY));
  const file = join(PROGETTO, 'app', 'build', PLAY);
  console.log(`✓ ${file}: ${(statSync(file).size / 1e6).toFixed(1).replace('.', ',')} MB, versione ${numero}, da Android con API ${versioni.sdkMinimo} in su. Da firmare e caricare: android/play/GUIDA.md`);
}

const COMANDI = {
  prepara,
  // --rerun: un verde preso dalla cache non è una prova eseguita adesso. La prova sul telefono si compila anche lei: dove
  // manca l'emulatore non ha altro controllo. --continue: il rosso di una non nasconde quello dell'altra. Le prove per
  // ultime: le opzioni in coda, come --tests, valgono per loro.
  async test(qui, versioni, args) {
    // Chi sceglie quali prove correre non aspetta l'altra edizione.
    const confronta = !args.length && existsSync(join(PROGETTO, 'app', 'src', 'soloPlay'));
    await conImmagini(qui, versioni, ['--continue', ...(confronta ? [':app:assembleDebug'] : []), 'assembleDebugAndroidTest', 'updateDebugScreenshotTest', '--rerun', 'testDebugUnitTest', '--rerun', ...args]);
    if (!confronta) return;
    const intera = await tracceIn(qui, DEBUG);
    await offline(qui, versioni, ['-PfiloEdizione=play', ':app:assembleDebug', 'testDebugUnitTest', '--rerun']);
    senzaTracce(await tracceIn(qui, join('play', DEBUG)));
    ricercaBuona(intera);
  },
  async immagini(qui, versioni, [prima, ...altri]) {
    const play = prima === 'play';
    const dir = await conImmagini(qui, versioni, [...(play ? ['-PfiloEdizione=play'] : []), 'updateDebugScreenshotTest', '--rerun', ...(prima && !play ? [prima] : []), ...altri], play ? 'play' : '');
    if (!play) return;
    const dove = join(PROGETTO, 'play', 'immagini');
    // Solo qui: porta con sé chi disegna le icone, e gli altri comandi non ne hanno bisogno.
    const { portaVetrina } = await import('./lib/android-vetrina.mjs');
    try {
      console.log(`✓ Per la pagina del Play Store, in ${dove}: ${portaVetrina(dir, dove).join(', ')}`);
    } catch (e) { throw new Fermo(e.message); }
  },
  async costruisci(qui, versioni, [prima, ...altri]) {
    if (prima === 'play') return perIlPlayStore(qui, versioni, altri);
    const args = prima ? [prima, ...altri] : [];
    await offline(qui, versioni, ['assembleDebug', ...args]);
    console.log(`✓ ${join(PROGETTO, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')}`);
  },
  async 'prova-telefono'(qui, versioni, args) {
    const adb = join(qui.sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
    if (!existsSync(adb)) throw new Fermo(`Manca adb in ${qui.sdk}. Prima lancia: npm run android:prepara`);
    // adb lascia acceso un server suo: nato nella cartella del lavoro, la terrebbe occupata anche dopo.
    const devices = (await lancia(adb, ['devices'], { cwd: qui.sdk })).uscita;
    const no = senzaTelefono(leggiTelefoni(devices));
    if (no) throw new Fermo(no);
    const foto = join(PROGETTO, 'app', 'build', 'outputs', 'connected_android_test_additional_output');
    rmSync(foto, { recursive: true, force: true });
    const collegati = [...String(devices).matchAll(/^(\S+)\tdevice\s*$/gm)].map((m) => m[1]);
    const prove = async () => {
      await offline(qui, versioni, ['connectedDebugAndroidTest', '--rerun', ...args]);
      const png = fileSotto(foto).filter((f) => f.endsWith('.png'));
      console.log(png.length ? `✓ Screenshot: ${png.map((f) => join(foto, f)).join(', ')}` : '✓ Prove verdi, ma nessuno screenshot è tornato dal telefono.');
    };
    // A un telefono vero non si spegne la rete né si mette un PIN.
    if (collegati.length !== 1 || !collegati[0].startsWith('emulator-')) return prove();
    const sulTelefono = (a) => lancia(adb, a, { cwd: qui.sdk });
    const fermo = (e) => { throw new Fermo(e.message); };
    try {
      await spegniLaRete({ adb: sulTelefono, attendi: pausa }).catch(fermo);
      await prove();
      await eRimastaSpenta({ adb: sulTelefono }).catch(fermo);
      // Chi sceglie quali prove correre non aspetta un riavvio.
      if (args.length) return;
      const uscite = join(PROGETTO, 'app', 'build', 'outputs', 'apk');
      const apk = join(uscite, 'debug', 'app-debug.apk');
      const apkDiProva = join(uscite, 'androidTest', 'debug', 'app-debug-androidTest.apk');
      await provaRiavvio({ adb: sulTelefono, apk, apkDiProva, pausa }).catch(fermo);
      await eRimastaSpenta({ adb: sulTelefono }).catch(fermo);
    } finally {
      await riaccendiLaRete({ adb: sulTelefono, pacchetto: PACCHETTO });
    }
  },
};

async function main([comando, ...args]) {
  if (!Object.hasOwn(COMANDI, comando || '')) throw new Fermo(USO);
  const { dir: sdk, errore } = cartellaSdk({ repo: ROOT });
  if (errore) throw new Fermo(errore);
  const versioni = leggiVersioni(readFileSync(join(PROGETTO, 'gradle', 'libs.versions.toml'), 'utf8'));
  await COMANDI[comando]({ ...trovaJava(), sdk }, versioni, args);
}

main(process.argv.slice(2)).catch((e) => {
  console.error(`\n✗ ${e instanceof Fermo ? e.message : e.stack}`);
  process.exitCode = 1;
});
