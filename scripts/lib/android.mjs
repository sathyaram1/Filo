// Le regole del progetto Android che non hanno bisogno di Java: quando serve provarlo, dove sta l'SDK, cosa installare,
// e se uno scaricamento fallito si può riprovare. Chi lancia davvero è scripts/android.mjs.
// Regole: patterns/android-si-costruisce-senza-rete.md; sentinella: tests/unit/android.test.mjs.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { dentroIlRepo } from './dentro-il-repo.mjs';

export const CARTELLA = 'android';
// Anche lo strumento che le lancia: un suo errore si vedrebbe solo al prossimo lavoro su android/.
const STRUMENTI = ['scripts/android.mjs', 'scripts/lib/android.mjs', 'scripts/lib/android-deposito.mjs', 'scripts/lib/android-rete.mjs', 'scripts/lib/android-riavvio.mjs', 'scripts/lib/android-edizioni.mjs'];

/**
 * Le prove Android nei controlli di chiusura: partono se il ramo tocca android/, e sul PC dell'owner si saltano con la
 * loro riga (lì niente SDK, come per unit e spec arrivati da main). PURA.
 */
export function proveAndroid({ cambiati = [], lontane = false }) {
  if (!cambiati.some((f) => f.startsWith(`${CARTELLA}/`) || STRUMENTI.includes(f))) return { corre: false, nota: '' };
  if (lontane) return { corre: false, nota: '▸ Il ramo tocca android/: sul tuo PC le prove Android non le giro, si fanno in cloud (npm run android:prepara, poi npm run android:test).' };
  return { corre: true, nota: '▸ Il ramo tocca android/: giro anche le prove Android (la prima volta scaricano SDK e librerie).' };
}

/** Le versioni di android/gradle/libs.versions.toml, l'unico posto dove si scrivono. PURA. */
export function leggiVersioni(toml) {
  const sezione = String(toml).split(/^\[versions\]\s*$/m)[1]?.split(/^\[/m)[0] || '';
  return Object.fromEntries([...sezione.matchAll(/^([A-Za-z]\w*)\s*=\s*"([^"]*)"/gm)].map((m) => [m[1], m[2]]));
}

/** I pacchetti di sdkmanager che servono, coi nomi che usa lui. PURA. */
export function pacchettiSdk({ sdk, sdkMinore, strumentiSdk }) {
  return ['platform-tools', `platforms;android-${sdk}.${sdkMinore}`, `build-tools;${strumentiSdk}`];
}

/** Il pacchetto è installato intero: package.xml lo scrive sdkmanager per ultimo. */
export const installato = (sdk, pacchetto) => existsSync(join(sdk, ...pacchetto.split(';'), 'package.xml'));

/**
 * La cartella dell'SDK: ANDROID_HOME se c'è, se no quella che usa Android Studio sullo stesso sistema.
 * → { dir } | { errore }: dentro il repo il salvataggio automatico spedirebbe mezzo giga.
 */
export function cartellaSdk({ env = process.env, sistema = process.platform, casa = homedir(), repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..') } = {}) {
  const dato = String(env.ANDROID_HOME || '').trim();
  let dir;
  if (dato) dir = resolve(dato);
  else if (sistema === 'win32') dir = join(env.LOCALAPPDATA || join(casa, 'AppData', 'Local'), 'Android', 'Sdk');
  else if (sistema === 'darwin') dir = join(casa, 'Library', 'Android', 'sdk');
  else dir = join(casa, 'Android', 'Sdk');
  if (dentroIlRepo(dir, repo)) return { errore: `ANDROID_HOME è dentro il repo (${dir}): l'SDK sta fuori, o finirebbe spedito col lavoro.` };
  return { dir };
}

export const cartellaGradle = (env = process.env, casa = homedir()) => (env.GRADLE_USER_HOME ? resolve(env.GRADLE_USER_HOME) : join(casa, '.gradle'));

/** I file che decidono cosa Gradle scarica: se nessuno è cambiato, la cache scaldata per loro vale ancora. */
export function improntaDelProgetto(progetto) {
  const file = ['settings.gradle.kts', 'build.gradle.kts', 'app/build.gradle.kts', 'gradle.properties',
    'gradle/libs.versions.toml', 'gradle/verification-metadata.xml', 'gradle/wrapper/gradle-wrapper.properties'];
  const h = createHash('sha256');
  for (const f of file) h.update(`${f}\0`).update(existsSync(join(progetto, f)) ? readFileSync(join(progetto, f)) : '').update('\0');
  return h.digest('hex').slice(0, 24);
}

/** Il segno che `prepara` lascia quando la prova senza rete di questo progetto è riuscita: con lui non riscarica niente. */
export const segnoDiPronta = (progetto, gradle = cartellaGradle()) => join(gradle, 'filo-android', `${improntaDelProgetto(progetto)}.json`);

/** Il Gradle del progetto, da gradle-wrapper.properties: lo stesso file che legge Android Studio. PURA. */
export function leggiGradle(proprieta) {
  const di = (chiave) => String(proprieta).match(new RegExp(`^${chiave}=(.*?)\\s*$`, 'm'))?.[1].replace(/\\(.)/g, '$1') || '';
  const [url, sha] = [di('distributionUrl'), di('distributionSha256Sum')];
  const versione = url.match(/^https:\/\/services\.gradle\.org\/distributions\/gradle-(\d[\w.-]*)-(?:bin|all)\.zip$/)?.[1];
  if (!versione || !/^[0-9a-f]{64}$/.test(sha)) throw new Error('gradle-wrapper.properties: servono un distributionUrl di services.gradle.org e il suo distributionSha256Sum.');
  return { url, sha, versione };
}

/** Tutti i file sotto `dir`, relativi a lei. Cartella che non c'è: nessuno. */
export function fileSotto(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name)));
}

/**
 * Le impronte scritte da Gradle, più i descrittori che ha letto e non ha segnato (genitori dei .pom, bom): senza, nel
 * deposito non arriverebbero e la costruzione si fermerebbe su di loro. PURA.
 */
export function completaImpronte(xml, file) {
  const componenti = new Map();
  const di = (gruppo, nome, versione) => {
    const chiave = `<component group="${gruppo}" name="${nome}" version="${versione}">`;
    if (!componenti.has(chiave)) componenti.set(chiave, new Map());
    return componenti.get(chiave);
  };
  for (const [, gruppo, nome, versione, dentro] of xml.matchAll(/<component group="([^"]*)" name="([^"]*)" version="([^"]*)">([\s\S]*?)<\/component>/g)) {
    for (const [blocco, artefatto] of dentro.matchAll(/<artifact name="([^"]*)">[\s\S]*?<\/artifact>/g)) di(gruppo, nome, versione).set(artefatto, blocco);
  }
  for (const f of file) {
    const artefatti = di(f.gruppo, f.nome, f.versione);
    if (!artefatti.has(f.file)) artefatti.set(f.file, `<artifact name="${f.file}">\n            <sha256 value="${f.sha256}" origin="Letto dal deposito"/>\n         </artifact>`);
  }
  const inOrdine = (m) => [...m].sort(([a], [b]) => (a < b ? -1 : 1));
  const testo = inOrdine(componenti).map(([apre, artefatti]) => `      ${apre}\n${inOrdine(artefatti).map(([, b]) => `         ${b}\n`).join('')}      </component>\n`).join('');
  return xml.replace(/<components>[\s\S]*<\/components>/, () => `<components>\n${testo}   </components>`);
}

// Le ultime tre sono di sdkmanager: l'elenco dei pacchetti non è arrivato, o un archivio è arrivato a metà.
const RETE = /Too Many Requests|timed out|Connection (?:reset|refused|closed)|Remote host terminated|UnknownHostException|SocketException|SSLHandshakeException|Premature end of|unexpected end of|Unexpected EOF|No route to host|Network is unreachable|Failed to download any source lists|IO exception while downloading manifest|not a ZIP archive/i;
// Come scrivono il codice di una risposta Gradle, Java, curl e un proxy che rifiuta la connessione.
const CODICE = /(?:status code|response code:?|returned error:|tunnel failed, response|\bHTTP(?:\/\d(?:\.\d)?)?|HTTP code)\s+(\d{3})\b/gi;

/**
 * Perché uno scaricamento degli strumenti (l'SDK, Gradle stesso) è fallito, letto dalla sua uscita. Si riprova solo la
 * rete. Per le librerie no: di loro risponde il deposito (android-deposito.mjs), il testo di Gradle mente. PURA.
 */
export function perche(uscita) {
  const t = String(uscita || '');
  const codici = [...t.matchAll(CODICE)].map((m) => Number(m[1]));
  // Prima della rete: chi rifiuta un indirizzo spesso chiude anche la connessione, e quel no resta.
  if (codici.some((c) => [401, 403, 407].includes(c))) return 'vietato';
  if (codici.some((c) => c === 408 || c === 429 || c >= 500) || RETE.test(t)) return 'rete';
  return 'altro';
}

export const PAUSA_MASSIMA_S = 30;
/** La pausa dopo il lancio `n`, in millisecondi. PURA. */
export const pausaDopo = (n, massima) => Math.min(5 * n, massima) * 1000;

/** I telefoni pronti da `adb devices`, e gli altri con lo stato che li ferma. PURA. */
export function leggiTelefoni(uscita) {
  const righe = String(uscita || '').split(/\r?\n/).map((r) => r.match(/^(\S+)\s+(device|offline|unauthorized|authorizing|recovery|no permissions.*)\b/)).filter(Boolean);
  return { pronti: righe.filter((m) => m[2] === 'device').map((m) => m[1]), altri: righe.filter((m) => m[2] !== 'device').map((m) => `${m[1]} (${m[2]})`) };
}

/** Perché non c'è un telefono su cui provare. '' se c'è. PURA. */
export function senzaTelefono({ pronti, altri }) {
  if (pronti.length) return '';
  if (altri.length) return `Il telefono è collegato ma non risponde: ${altri.join(', ')}. Sbloccalo e accetta «Consenti debug USB», poi rilancia.`;
  return 'Nessun telefono collegato: collega un telefono col debug USB acceso, o accendi un emulatore, e rilancia.';
}
