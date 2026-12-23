// I quattro comandi del progetto Android (android/). I nomi degli script npm sono un contratto col cancello: non cambiano.
// Solo prepara va in rete: gli altri girano offline sulla cache che lei ha scaldato.
// Regole pure in scripts/lib/android.mjs; il perché di ogni scelta in patterns/android-si-costruisce-senza-rete.md.

import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as pausa } from 'node:timers/promises';
import {
  CARTELLA, cartellaGradle, cartellaSdk, completaImpronte, cosaManca, descrittori, fileSotto, improntaDelProgetto, installato, leggiTelefoni, leggiVersioni,
  pacchettiSdk, pausaDopo, perche, pluginNonTrovato, senzaTelefono,
} from './lib/android.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PROGETTO = join(ROOT, CARTELLA);
const VERIFICA = join(PROGETTO, 'gradle', 'verification-metadata.xml');
const JAVA_MINIMO = 21; // Lo chiede Robolectric per l'API 37; ad AGP basterebbe il 17.
// Si cambiano dall'ambiente: le prove del comando non possono aspettare mezz'ora di pause.
const TETTO_LANCI = Number(process.env.FILO_ANDROID_TETTO_LANCI) || 60;
const PAUSA_MASSIMA = Number(process.env.FILO_ANDROID_PAUSA_MASSIMA) || 30;
const USO = `Uso: npm run android:prepara [-- --aggiorna-verifica]
     npm run android:test | android:costruisci | android:prova-telefono [-- <opzioni di Gradle>]`;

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
    const p = spawn(cmd, args, { cwd, env, windowsHide: true });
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

/** Gradle dal jar del wrapper: la stessa strada su ogni sistema, senza gradlew.bat. Senza demone: non resta acceso niente. */
function gradle({ java, sdk, casa = cartellaGradle() }, args, opzioni = {}) {
  const jar = join(PROGETTO, 'gradle', 'wrapper', 'gradle-wrapper.jar');
  return lancia(java, ['-jar', jar, '--no-daemon', '--console=plain', ...args], { ...opzioni, env: { ...process.env, ANDROID_HOME: sdk, GRADLE_USER_HOME: casa } });
}

/**
 * Rilancia `prova` finché riesce, con una pausa crescente, solo se è caduta la rete. → quanti lanci sono serviti.
 * Gradle tiene ciò che ha scaricato anche in un lancio fallito: ogni giro avanza.
 */
async function finoARiuscire(nome, prova) {
  for (let n = 1; ; n += 1) {
    const inizio = Date.now();
    const r = await prova();
    if (r.ok) { console.log(`  ${nome}, lancio ${n}: riuscito in ${secondi(inizio)}`); return n; }
    const causa = perche(r.uscita);
    const manca = cosaManca(r.uscita);
    if (causa === 'verifica') {
      throw new Fermo(`${coda(r.uscita)}\n\nUna libreria scaricata non è fra quelle previste, o non è più lei (gradle/verification-metadata.xml).\n`
        + 'Se l\'hai cambiata tu: npm run android:prepara -- --aggiorna-verifica, e controlla il diff.');
    }
    if (causa === 'vietato') throw new Fermo(`${coda(r.uscita)}\n\nUn indirizzo è vietato da qui, e riprovare non serve: va aperto nelle impostazioni di rete dell'ambiente.`);
    if (causa === 'altro') throw new Fermo(`${coda(r.uscita)}\n\n${nome}: si è fermato al lancio ${n}, e non per la rete.`);
    if (n >= TETTO_LANCI) {
      throw new Fermo(`${nome}: ${n} tentativi, e la rete rifiuta ancora. ${manca.length ? `Mancano: ${manca.join(', ')}.` : coda(r.uscita, 15)}\nCiò che è arrivato resta: rilancia npm run android:prepara fra qualche minuto.`);
    }
    const attesa = pausaDopo(n, PAUSA_MASSIMA);
    console.log(`  ${nome}, lancio ${n}: la rete ha rifiutato dopo ${secondi(inizio)} (${manca.length ? `${manca.length} mancanti in vista` : 'non dice cosa'}), riprovo fra ${attesa / 1000} s`);
    await pausa(attesa);
  }
}

/** sdkmanager, scaricato una volta sola e controllato con la sua impronta. → la cartella degli strumenti. */
async function strumentiSdk({ jar, sdk }) {
  const dir = join(sdk, 'cmdline-tools', STRUMENTI.versione);
  if (existsSync(join(dir, 'lib', 'sdkmanager-classpath.jar'))) return dir;
  const [file, sha] = STRUMENTI[process.platform] || STRUMENTI.linux;
  mkdirSync(dirname(dir), { recursive: true });
  // Accanto alla destinazione: il cambio di nome finale è un passo solo, e un'interruzione non lascia strumenti a metà.
  const temp = mkdtempSync(join(sdk, '.filo-'));
  try {
    const zip = join(temp, file);
    await finoARiuscire('Strumenti dell\'SDK', async () => {
      const r = await lancia('curl', ['-sSfL', '--retry', '3', '-o', zip, `https://dl.google.com/android/repository/${file}`], { cwd: temp });
      return r.ok ? r : { ok: false, uscita: r.uscita.replace(/^curl: \((?:6|7|18|28|35|52|55|56|92)\)/m, 'Connection reset $&') };
    });
    const letto = createHash('sha256').update(readFileSync(zip)).digest('hex');
    if (letto !== sha) throw new Fermo(`${file} non è quello previsto (sha256 ${letto}, atteso ${sha}): non lo installo.`);
    const r = await lancia(jar, ['xf', zip], { cwd: temp });
    if (!r.ok) throw new Fermo(`Non riesco ad aprire ${file}: ${coda(r.uscita, 10)}`);
    if (!existsSync(dir)) renameSync(join(temp, 'cmdline-tools'), dir);
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return dir;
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
  });
  console.log(`  SDK pronto in ${secondi(inizio)}`);
}

const cartellaModuli = (casa = cartellaGradle()) => join(casa, 'caches', 'modules-2', 'files-2.1');
const fileDelSegno = () => join(cartellaGradle(), 'filo-android', `${improntaDelProgetto(PROGETTO)}.json`);

/**
 * La cache è già scaldata per questo progetto? Il segno elenca i file che c'erano: Gradle butta da sé quelli fermi da un
 * mese, e un segno che dice solo «fatto» mentirebbe.
 */
function cachePronta() {
  let segno;
  try { segno = JSON.parse(readFileSync(fileDelSegno(), 'utf8')); } catch (_) { return false; }
  const ci = new Set(fileSotto(cartellaModuli()));
  return existsSync(segno.gradle) && segno.file.length > 0 && segno.file.every((f) => ci.has(f));
}

function segnaPronta() {
  const { distributionUrl } = Object.fromEntries(readFileSync(join(PROGETTO, 'gradle', 'wrapper', 'gradle-wrapper.properties'), 'utf8')
    .split('\n').filter((r) => r.includes('=')).map((r) => [r.slice(0, r.indexOf('=')), r.slice(r.indexOf('=') + 1)]));
  const nome = distributionUrl.split('/').pop().replace(/\.zip$/, '');
  const base = join(cartellaGradle(), 'wrapper', 'dists', nome);
  const segno = fileDelSegno();
  mkdirSync(dirname(segno), { recursive: true });
  writeFileSync(segno, JSON.stringify({ gradle: join(base, readdirSync(base)[0]), file: fileSotto(cartellaModuli()) }));
}

const peso = (dir) => `${(fileSotto(dir).reduce((s, f) => s + statSync(join(dir, f), { throwIfNoEntry: false })?.size || s, 0) / 1e9).toFixed(1).replace('.', ',')} GB`;

// Il 429 di Maven Central è della connessione, non della richiesta: sulla stessa risponde 429 a tutto, su una nuova una
// volta su due passa. Una connessione che dura 1 ms non si riusa, così ogni tentativo di Gradle ne apre un'altra.
const SCALDA = ['--continue', '-Dorg.gradle.internal.http.idleConnectionTimeout=1', '-Dorg.gradle.internal.repository.max.tentatives=10',
  '-Dorg.gradle.internal.repository.initial.backoff=50', 'scaldaCache'];

async function scalda(qui, extra = []) {
  const lanci = await finoARiuscire('Gradle', async () => {
    const r = await gradle(qui, [...SCALDA, ...extra]);
    // Il descrittore di un plugin è la prima cosa che chiede, e un 429 lì si legge solo con --info.
    return !r.ok && pluginNonTrovato(r.uscita) ? gradle(qui, ['--info', ...SCALDA, ...extra]) : r;
  });
  const r = await gradle(qui, ['--offline', 'scaldaCache', ...extra]);
  if (!r.ok) throw new Fermo(`${coda(r.uscita)}\n\nCon la rete riesce e senza no: qualcosa si scarica fuori dalla cache di Gradle.`);
  return lanci;
}

/**
 * Riscrive le impronte da capo, così quelle delle librerie tolte non restano ammesse. Se si ferma rimette le vecchie.
 * In una cache sua e vuota: in quella di tutti ci sono file di altri progetti, che non vanno ammessi.
 */
async function aggiornaVerifica(chi, versioni) {
  const prima = existsSync(VERIFICA) ? readFileSync(VERIFICA) : null;
  const casa = join(cartellaGradle(), 'filo-android', 'impronte');
  const via = () => rmSync(casa, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  const qui = { ...chi, casa };
  const moduli = cartellaModuli(casa);
  console.log('▸ Riscarico tutto da capo per calcolare le impronte');
  try {
    via();
    rmSync(VERIFICA, { force: true });
    await scalda(qui);
    const aapt2 = readdirSync(join(moduli, 'com.android.tools.build', 'aapt2')).find((v) => v.startsWith(`${versioni.agp}-`));
    const extra = [`-Paapt2PerOgniSistema=${aapt2}`];
    await scalda(qui, extra);
    const r = await gradle(qui, ['--offline', '--write-verification-metadata', 'sha256', 'scaldaCache', ...extra]);
    if (!r.ok || !existsSync(VERIFICA)) throw new Fermo(`${coda(r.uscita)}\n\nLe impronte non si sono scritte.`);
    writeFileSync(VERIFICA, completaImpronte(readFileSync(VERIFICA, 'utf8'), descrittori(moduli)));
  } catch (e) {
    if (prima) writeFileSync(VERIFICA, prima);
    throw e;
  } finally {
    via();
  }
  console.log('▸ gradle/verification-metadata.xml riscritto: guarda il diff prima di consegnare.');
}

async function prepara(qui, versioni, args) {
  const ignoti = args.filter((a) => a !== '--aggiorna-verifica');
  if (ignoti.length) throw new Fermo(`Argomento sconosciuto: ${ignoti.join(' ')}. Non ho toccato niente.\n${USO}`);
  const inizio = Date.now();
  mkdirSync(qui.sdk, { recursive: true });
  await preparaSdk(qui, versioni);
  if (args.length) await aggiornaVerifica(qui, versioni);
  else if (cachePronta()) { console.log(`✓ Android è già pronto: SDK in ${qui.sdk}, cache di Gradle in ${cartellaGradle()} (${secondi(inizio)}).`); return; }
  console.log(`▸ Scaldo la cache di Gradle in ${cartellaGradle()}`);
  const inizioCache = Date.now();
  const lanci = await scalda(qui);
  segnaPronta();
  console.log(`  cache pronta in ${secondi(inizioCache)}, con ${lanci} ${lanci === 1 ? 'lancio' : 'lanci'}; prova senza rete riuscita`);
  console.log(`✓ Android è pronto in ${secondi(inizio)}: SDK ${peso(qui.sdk)}, cache di Gradle ${peso(cartellaGradle())}.`);
}

/** Un comando offline: l'uscita di Gradle si vede tutta, e se fallisce a cache fredda dice cosa lanciare. */
async function offline(qui, versioni, args) {
  const mancano = pacchettiSdk(versioni).filter((p) => !installato(qui.sdk, p));
  if (mancano.length) throw new Fermo(`In ${qui.sdk} mancano ${mancano.join(', ')}. Prima lancia: npm run android:prepara`);
  const r = await gradle(qui, ['--offline', ...args], { mostra: true });
  if (!r.ok) throw new Fermo(cachePronta() ? 'Gradle si è fermato: il perché è qui sopra.' : 'Gradle si è fermato, e la cache per questo progetto non è pronta. Prima lancia: npm run android:prepara');
}

const COMANDI = {
  prepara,
  // --rerun: un verde preso dalla cache non è una prova eseguita adesso.
  test: (qui, versioni, args) => offline(qui, versioni, ['testDebugUnitTest', '--rerun', ...args]),
  async costruisci(qui, versioni, args) {
    await offline(qui, versioni, ['assembleDebug', ...args]);
    console.log(`✓ ${join(PROGETTO, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk')}`);
  },
  async 'prova-telefono'(qui, versioni, args) {
    const adb = join(qui.sdk, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
    if (!existsSync(adb)) throw new Fermo(`Manca adb in ${qui.sdk}. Prima lancia: npm run android:prepara`);
    // adb lascia acceso un server suo: nato nella cartella del lavoro, la terrebbe occupata anche dopo.
    const no = senzaTelefono(leggiTelefoni((await lancia(adb, ['devices'], { cwd: qui.sdk })).uscita));
    if (no) throw new Fermo(no);
    const foto = join(PROGETTO, 'app', 'build', 'outputs', 'connected_android_test_additional_output');
    rmSync(foto, { recursive: true, force: true });
    await offline(qui, versioni, ['connectedDebugAndroidTest', '--rerun', ...args]);
    const png = fileSotto(foto).filter((f) => f.endsWith('.png'));
    console.log(png.length ? `✓ Screenshot: ${png.map((f) => join(foto, f)).join(', ')}` : '✓ Prove verdi, ma nessuno screenshot è tornato dal telefono.');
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
