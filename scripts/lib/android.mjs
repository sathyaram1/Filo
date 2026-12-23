// Le regole del progetto Android che non hanno bisogno di Java: quando serve provarlo, dove sta l'SDK, cosa installare,
// e se un lancio di Gradle fallito si può riprovare. Chi lancia davvero è scripts/android.mjs.
// Regole: patterns/android-si-costruisce-senza-rete.md; sentinella: tests/unit/android.test.mjs.

import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CARTELLA = 'android';
// Anche lo strumento che le lancia: un suo errore si vedrebbe solo al prossimo lavoro su android/.
const STRUMENTI = ['scripts/android.mjs', 'scripts/lib/android.mjs'];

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
  const da = relative(repo, dir);
  if (!da || (!da.startsWith('..') && !isAbsolute(da))) return { errore: `ANDROID_HOME è dentro il repo (${dir}): l'SDK sta fuori, o finirebbe spedito col lavoro.` };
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

/** Tutti i file sotto `dir`, relativi a lei. Cartella che non c'è: nessuno. */
export function fileSotto(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => relative(dir, join(e.parentPath, e.name)));
}

/** I .pom e .module nella cache di Gradle (gruppo/nome/versione/sha1/file), con la loro impronta. */
export const descrittori = (moduli) => fileSotto(moduli).filter((f) => /\.(?:pom|module)$/.test(f)).map((f) => {
  const [gruppo, nome, versione, , file] = f.split(sep);
  return { gruppo, nome, versione, file, sha256: createHash('sha256').update(readFileSync(join(moduli, f))).digest('hex') };
});

/**
 * Le impronte scritte da Gradle, più i descrittori che ha scaricato e non ha segnato: quelli che aveva già letto in un
 * lancio prima (genitori dei .pom, bom) li salta, e in un contenitore pulito la costruzione si fermerebbe su di loro. PURA.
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
    if (!artefatti.has(f.file)) artefatti.set(f.file, `<artifact name="${f.file}">\n            <sha256 value="${f.sha256}" origin="Letto dalla cache di Gradle"/>\n         </artifact>`);
  }
  const inOrdine = (m) => [...m].sort(([a], [b]) => (a < b ? -1 : 1));
  const testo = inOrdine(componenti).map(([apre, artefatti]) => `      ${apre}\n${inOrdine(artefatti).map(([, b]) => `         ${b}\n`).join('')}      </component>\n`).join('');
  return xml.replace(/<components>[\s\S]*<\/components>/, () => `<components>\n${testo}   </components>`);
}

// Le ultime tre sono di sdkmanager: l'elenco dei pacchetti non è arrivato, o un archivio è arrivato a metà.
const RETE = /Too Many Requests|timed out|Connection (?:reset|refused|closed)|Remote host terminated|UnknownHostException|SocketException|SSLHandshakeException|Premature end of|unexpected end of|Unexpected EOF|No route to host|Network is unreachable|Failed to download any source lists|IO exception while downloading manifest|not a ZIP archive/i;
// Come scrivono il codice di una risposta Gradle, Java, curl e un proxy che rifiuta la connessione.
const CODICE = /(?:status code|response code:?|returned error:|tunnel failed, response|\bHTTP(?:\/\d(?:\.\d)?)?|HTTP code)\s+(\d{3})\b/gi;
const VERIFICA = /Dependency verification failed/i;

/** Gradle non ha trovato un plugin. Lo dice uguale se il plugin non c'è e se il deposito non ha risposto: decide `--info`. */
export const pluginNonTrovato = (uscita) => /^Plugin \[.*\] was not found in any of the following sources:/m.test(String(uscita || ''));

/** In un lancio con `--info`, ogni deposito cercato ha detto «non ce l'ho». Quello che la rete ha fermato può anche tacere. PURA. */
function nessunoHaIlPlugin(t) {
  const m = t.match(/could not resolve plugin artifact '([^:']+):([^:']+):([^']+)'\)\s*\n\s*Searched in the following repositories:\n((?:[ \t]+\S.*\n?)+)/);
  if (!m) return true;
  const via = `/${m[1].replaceAll('.', '/')}/${m[2]}/${m[3]}/`;
  const senza = [...t.matchAll(/Resource missing\. \[HTTP \w+: ([^\]\s]+)\]/g)].filter((r) => r[1].includes(via)).map((r) => r[1].split(via)[0]);
  return new Set(senza).size >= m[4].trim().split('\n').length;
}

/**
 * Perché un lancio di Gradle (o di sdkmanager) è fallito, letto dalla sua uscita. Si riprova solo la rete: un indirizzo
 * vietato, una libreria non prevista o un errore del progetto al decimo lancio sono ancora lì. PURA.
 */
export function perche(uscita) {
  const t = String(uscita || '');
  if (VERIFICA.test(t)) return 'verifica';
  const senzaPlugin = pluginNonTrovato(t);
  if (senzaPlugin && nessunoHaIlPlugin(t)) return 'altro';
  const codici = [...t.matchAll(CODICE)].map((m) => Number(m[1]));
  // Prima della rete: chi rifiuta un indirizzo spesso chiude anche la connessione, e quel no resta.
  if (codici.some((c) => [401, 403, 407].includes(c))) return 'vietato';
  if (codici.some((c) => c === 408 || c === 429 || c >= 500) || RETE.test(t) || depositoMuto(t)) return 'rete';
  return 'altro';
}

/** `…/maven2/org/x/nome/1.0/nome-1.0.jar` → `org.x:nome:1.0`; un indirizzo di un'altra forma resta il nome del file. PURA. */
function nomeDallIndirizzo(url) {
  const pezzi = url.split(/\/maven2\//)[1]?.split('/') || [];
  return pezzi.length > 3 ? `${pezzi.slice(0, -3).join('.')}:${pezzi.at(-3)}:${pezzi.at(-2)}` : url.split('/').pop();
}

/** Le librerie non ancora arrivate, dall'uscita dell'ultimo lancio: Gradle nomina la stessa in tre righe diverse. PURA. */
export function cosaManca(uscita) {
  const trovati = [...String(uscita || '').matchAll(/Could not (?:GET|HEAD|get resource) '([^']+)'|Could not (?:resolve|download) (?!all )([^\s'][^\n]*?)\.?$/gm)]
    .map((m) => (m[1] ? nomeDallIndirizzo(m[1]) : m[2].replace(/^\S+\.(?:jar|aar|pom|module) \((.*)\)$/, '$1')));
  return [...new Set(trovati)];
}

/** La pausa dopo il lancio `n` (il 429 passa col tempo, non col numero di richieste). PURA. */
export const pausaDopo = (n, massima = 30) => Math.min(5 * n, massima) * 1000;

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
