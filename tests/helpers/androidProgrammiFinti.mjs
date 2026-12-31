// I programmi che scripts/android.mjs lancia, finti: java (sdkmanager e Gradle), jar, curl, adb. Cosa rispondono sta in
// scena.json, nella cartella di androidFinto.mjs, che li mette al posto di quelli veri; ciò che ricevono va in lanci.txt.

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

const [casa, programma, ...args] = process.argv.slice(2);
const scena = JSON.parse(readFileSync(join(casa, 'scena.json'), 'utf8'));
const scrivi = (f, testo) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, testo); };
const segna = (riga) => appendFileSync(join(casa, 'lanci.txt'), `${riga}\n`);

/** La voce della scena per questa volta: ogni chiamata ne consuma una. */
function prossima(nome, voci = []) {
  const f = join(casa, `volta.${nome}`);
  const n = existsSync(f) ? Number(readFileSync(f, 'utf8')) : 0;
  writeFileSync(f, String(n + 1));
  return voci[n];
}
const esce = (codice, testo = '') => { process.stdout.write(testo); process.exit(codice); };
const cade = (nome, voci, sempre) => { const t = prossima(nome, voci) || sempre; if (t) esce(1, t); };

function sdkmanager() {
  segna(`sdkmanager ${args.slice(args.indexOf('--verbose')).join(' ')}`);
  cade('sdk', scena.sdk);
  for (const p of args.filter((a) => /^(?:platform-tools$|platforms;|build-tools;)/.test(a))) scrivi(join(process.env.ANDROID_HOME, ...p.split(';'), 'package.xml'), '');
}

function gradle() {
  segna(`gradle ${args.slice(args.indexOf('--console=plain') + 1).join(' ')}`);
  if (!existsSync(args[args.indexOf('-jar') + 1])) esce(1, 'Error: Unable to access jarfile\n');
  // Con --debug ogni riga porta data, livello e classe, e in più si leggono i file che apre o vorrebbe aprire.
  const debug = args.includes('--debug');
  const riga = (livello, testo) => `2026-12-23T17:02:14.804+0000 [${livello}] [org.gradle.Finto] ${testo}\n`;
  const finisce = (codice, testo) => esce(codice, debug ? testo.trimEnd().split('\n').map((t) => riga(codice ? 'ERROR' : 'LIFECYCLE', t)).join('') : testo);
  const caduta = prossima('gradle', scena.gradle) || scena.sempre;
  if (caduta) finisce(1, caduta);
  const deposito = args.find((a) => a.startsWith('-PfiloDeposito='))?.split('=')[1];
  if (!deposito || !args.includes('--offline')) esce(1, `Gradle finto: senza deposito o senza --offline andrebbe in rete: ${args.join(' ')}\n`);
  // Il vero non chiede ciò che ha già letto: qui lo dice, e le impronte scritte così sarebbero monche.
  const memoria = join(process.env.GRADLE_USER_HOME, 'caches', 'letto');
  if (args.includes('--write-verification-metadata') && existsSync(memoria)) esce(1, 'Gradle finto: ricorda i file già letti\n');
  scrivi(memoria, deposito);
  // Accanto a un .pom apre anche il .module, se c'è.
  const conModulo = (nomi) => [...nomi, ...nomi.filter((f) => f.endsWith('.pom')).map((f) => f.replace(/pom$/, 'module')).filter((f) => existsSync(join(deposito, f)))];
  const apre = (nomi) => { if (debug) for (const f of conModulo(nomi)) process.stdout.write(riga('DEBUG', `Loading file:${join(deposito, f)}`)); };
  apre(scena.tollera);
  for (const strato of scena.chiede) {
    // «a|b»: vuole a, e quando manca dice di aver cercato tutti e due.
    const mancano = strato.map((f) => f.split('|')).filter(([f]) => !existsSync(join(deposito, f)));
    apre(strato.flatMap((f) => f.split('|')));
    if (mancano.length) apre(scena.provvisori);
    if (mancano.length) finisce(1, `${mancano.map((nomi) => `> Could not find ${basename(nomi.at(-1))}.\n     Searched in the following locations:\n${nomi.map((f) => `       - file:${join(deposito, f)}\n`).join('')}`).join('')}\nBUILD FAILED\n`);
  }
  if (args.includes('--write-verification-metadata')) {
    writeFileSync(scena.fileImpronte, scena.impronte);
    if (scena.impronteRosse) esce(1, 'e: errore a metà\n');
  }
  if (args.includes('updateDebugScreenshotTest')) for (const nome of scena.immagini || ['Righe_chiaro.png']) scrivi(join('app', 'build', 'immagini', nome), 'png');
  esce(0, `BUILD SUCCESSFUL\nLC_ALL=${process.env.LC_ALL || ''}\n`);
}

function curl() {
  if (args.includes('--version')) esce(0, `curl ${scena.curl || '8.5.0'} (finto)\n`);
  if (!args.includes('-K')) {
    segna(`curl ${args.at(-1)}`);
    const t = args.at(-1).includes('services.gradle.org') ? prossima('zipGradle', scena.zipGradle) : prossima('strumenti', scena.strumenti);
    if (t) esce(56, t);
    scrivi(args[args.indexOf('-o') + 1], scena.zip);
    return;
  }
  const voci = [...readFileSync(0, 'utf8').matchAll(/^url = "(.*)"\noutput = "(.*)"$/gm)];
  let uscita = '';
  voci.forEach(([, url, qui], i) => {
    segna(`curl ${url}`);
    const risposta = url.startsWith(`${scena.indirizzoCopia}/`) ? scena.copia[basename(url)] || '404'
      : prossima(url.replaceAll('/', '_'), scena.rete[basename(url)]) || (url in scena.pubblicati ? 'ok' : '404');
    if (risposta === 'ok') writeFileSync(qui, scena.pubblicati[url]);
    if (risposta === 'altro file') writeFileSync(qui, 'non sono io');
    uscita += {
      ok: `${i}\t200\t\t\n`,
      'altro file': `${i}\t200\t\t\n`,
      404: `${i}\t404\t\t\n`,
      '404 finto': `${i}\t404\t70235\t\n`,
      429: `${i}\t429\t35149\t\n`,
      vietato: `${i}\t000\t\tCONNECT tunnel failed, response 403\n`,
      cade: `${i}\t000\t\tRecv failure: Connection reset by peer\n`,
    }[risposta];
  });
  esce(0, uscita);
}

if (programma === 'java' && args[0] === '-version') { process.stderr.write('openjdk version "21.0.1"\n'); process.exit(0); }
if (programma === 'java') (args.some((a) => a.includes('SdkManagerCli')) ? sdkmanager : gradle)();
if (programma === 'jar') {
  const versione = basename(args[1]).match(/^gradle-(.+)-bin\.zip$/)?.[1];
  segna(`jar ${basename(args[1])}`);
  scrivi(join(process.cwd(), ...(versione ? [`gradle-${versione}`, 'lib', `gradle-gradle-cli-main-${versione}.jar`] : ['cmdline-tools', 'lib', 'sdkmanager-classpath.jar'])), '');
}
if (programma === 'curl') curl();
if (programma === 'adb') { segna(`adb ${args.join(' ')}`); esce(0, args[1]?.startsWith('dumpsys connectivity') ? 'Active default network: none\n' : ''); }
if (false) { esce(0, `List of devices attached\n${scena.telefoni}\n`); }
