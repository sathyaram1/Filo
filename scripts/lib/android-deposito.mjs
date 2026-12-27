// Il deposito locale delle librerie Android: android:prepara lo riempie con curl, e Gradle legge solo da lì, senza rete.
// Se un file manca lo dicono le impronte e la risposta del deposito, mai il testo di Gradle.
// Regole: patterns/android-si-costruisce-senza-rete.md; sentinella: tests/unit/androidDeposito.test.mjs.

import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, posix, sep } from 'node:path';
import { fileSotto } from './android.mjs';

export const GOOGLE = 'https://dl.google.com/dl/android/maven2';
export const CENTRAL = 'https://repo.maven.apache.org/maven2';
/** La copia di Maven Central che tiene Google: dà ciò che Central rifiuta a un indirizzo per ore. Solo per file con un'impronta. */
export const COPIA_DI_CENTRAL = 'https://maven-central.storage-download.googleapis.com/maven2';
const DI_GOOGLE = /^(?:androidx|com\.android|com\.google\.(?:android|testing\.platform))(?:\.|$)/;
// Il rifiuto di Maven Central vale per tutta la connessione: più file su poche connessioni, nuove a ogni giro.
const CONNESSIONI = 6;

const sha256 = (dati) => createHash('sha256').update(dati).digest('hex');
const via = (f) => posix.normalize(`${f.gruppo.replaceAll('.', '/')}/${f.nome}/${f.versione}/${f.file}`);
/** Come si nomina una libreria a chi legge: `gruppo:nome:versione (file)`. */
export const nomeDi = (f) => `${f.gruppo}:${f.nome}:${f.versione} (${f.file})`;
export const nelDeposito = (cartella, f) => join(cartella, ...via(f).split('/'));

/** Le librerie che sono un binario per sistema (gli altri nomi stanno in app/build.gradle.kts, perOgniSistema). */
export const PER_SISTEMA = [['com.android.tools.build', 'aapt2'], ['com.android.tools.layoutlib', 'layoutlib-runtime']];

/** Fra le impronte ci sono i binari di tutti i sistemi: qui quelli degli altri non servono. */
const diUnAltroSistema = (file, sistema, processore) => {
  const [, libreria, s] = file.match(/^(aapt2|layoutlib-runtime)-.*?-(linux|windows|osx|win|mac|mac-arm)\.jar$/) || [];
  if (!s) return false;
  if (libreria === 'aapt2') return s !== ({ win32: 'windows', darwin: 'osx' }[sistema] || 'linux');
  return s !== (sistema === 'darwin' ? `mac${processore === 'arm64' ? '-arm' : ''}` : { win32: 'win' }[sistema] || 'linux');
};

/** I file che il progetto prevede, dalle impronte: stanno lì, quindi esistono. PURA. */
export function previsti(xml, sistema = process.platform, processore = process.arch) {
  const file = [];
  for (const [, gruppo, nome, versione, dentro] of String(xml).matchAll(/<component group="([^"]*)" name="([^"]*)" version="([^"]*)">([\s\S]*?)<\/component>/g)) {
    for (const [, nomeFile, impronte] of dentro.matchAll(/<artifact name="([^"]*)">([\s\S]*?)<\/artifact>/g)) {
      if (!diUnAltroSistema(nomeFile, sistema, processore)) file.push({ gruppo, nome, versione, file: nomeFile, sha: [...impronte.matchAll(/value="([0-9a-f]{64})"/g)].map((m) => m[1]) });
    }
  }
  return file;
}

/**
 * Il nome con cui il file sta nel deposito: le impronte tengono quello che gli dà il .module, che a volte è un altro
 * (`ui-release.aar` si scarica come `ui-android-1.0.aar`) o sta accanto (guava: `../33-android/guava-33-android.jar`).
 */
export function colNomeVero(cartella, f) {
  if (/\.(?:pom|module)$/.test(f.file)) return f;
  let modulo;
  try { modulo = JSON.parse(readFileSync(nelDeposito(cartella, { ...f, file: `${f.nome}-${f.versione}.module` }), 'utf8')); } catch (_) { return f; }
  const url = (modulo.variants || []).flatMap((v) => v.files || []).find((x) => x.name === f.file)?.url;
  // Mai fuori dalla cartella della libreria: il .module lo scrive chi la pubblica.
  return url && /^(?:\.\.\/[\w.+-]+\/)?[\w.+-]+$/.test(url) && !/^\.\.\/\.\.?\//.test(url) ? { ...f, file: url } : f;
}

/** I previsti che nel deposito non ci sono, tranne quelli che aspettano il loro .module: senza, il nome vero non si sa. */
export function mancanti(cartella, lista) {
  const libreria = (f) => `${f.gruppo}:${f.nome}:${f.versione}`;
  const via = lista.map((f) => colNomeVero(cartella, f)).filter((f) => !existsSync(nelDeposito(cartella, f)));
  const aspettano = new Set(via.filter((f) => f.file.endsWith('.module')).map(libreria));
  return via.filter((f) => /\.(?:pom|module)$/.test(f.file) || !aspettano.has(libreria(f)));
}

/** Un `.pom` che dice di avere accanto un `.module`: Gradle senza ripiegherebbe in silenzio su un altro jar. PURA. */
export const haIlModulo = (pom) => String(pom).includes('published-with-gradle-metadata');

const daPezzi = (pezzi) => (pezzi.length < 4 ? null : { gruppo: pezzi.slice(0, -3).join('.'), nome: pezzi.at(-3), versione: pezzi.at(-2), file: pezzi.at(-1) });

/** Un file del deposito dall'indirizzo `file:` con cui lo nomina Gradle. → null se sta altrove. */
function daIndirizzo(url, cartella) {
  const base = cartella.split(sep).join('/').replace(/^\/?/, '/');
  let dove = url;
  try { dove = decodeURI(url); } catch (_) { /* un nome con un % suo resta com'è */ }
  dove = posix.normalize(dove.replace(/^\/*/, '/'));
  return dove.startsWith(`${base}/`) ? daPezzi(dove.slice(base.length + 1).split('/')) : null;
}

/** Ognuno una volta sola. */
export const senzaDoppi = (lista) => [...new Map(lista.filter(Boolean).map((f) => [via(f), f])).values()];

/** I file di cui Gradle si lamenta: li ha cercati nel deposito, non ci sono, e senza si ferma. PURA. */
export function cercati(uscita, cartella) {
  const testo = String(uscita);
  return senzaDoppi([
    ...[...testo.matchAll(/^\s+(?:- )?file:(\S.*?)\s*$/gm)].map(([, url]) => daIndirizzo(url, cartella)),
    // Di un plugin, e a volte anche di una libreria, dice solo le coordinate.
    ...[...testo.matchAll(/(?:could not resolve plugin artifact '|Could not find )([^:'\s]+):([^:'\s]+):([^:'\s]+?)(?:'|\.$)/gm)]
      .map(([, gruppo, nome, versione]) => daPezzi([...gruppo.split('.'), nome, versione, `${nome}-${versione}.pom`])),
  ]);
}

/**
 * Tutti i file che Gradle con `--debug` apre o vorrebbe aprire nel deposito. Quelli di una versione che perde contro una più
 * nuova, se mancano, non li nomina altrove e riesce lo stesso: dove ci sono invece li legge, e li vuole fra le impronte. PURA.
 */
export const aperti = (uscita, cartella) => senzaDoppi([...String(uscita).matchAll(/ Loading file:(\S.*?)\s*$/gm)].map(([, url]) => daIndirizzo(url, cartella)));

/** L'uscita di un lancio con `--debug` come sarebbe senza. PURA. */
export const senzaDebug = (uscita) => String(uscita).split(/\r?\n/)
  .map((riga) => riga.match(/^\d{4}-\d\d-\d\dT\S+ \[([A-Z]+)\] \[[^\]]*\] ?(.*)$/) || [riga, '', riga])
  .filter(([, livello]) => !['DEBUG', 'INFO'].includes(livello)).map(([, , testo]) => testo).join('\n');

/**
 * Cosa vuol dire una risposta. Maven Central rifiuta con 429 e anche con 404 su file che ha: il rifiuto porta un
 * retry-after, il «non ce l'ho» vero no. PURA.
 */
export function leggiRisposta({ codice, ripassa = '', errore = '' }) {
  const n = codice || Number(errore.match(/response (\d{3})/)?.[1] || 0);
  if ([401, 403, 407].includes(n)) return 'vietato';
  if (n === 200 && !errore) return 'arrivato';
  return n === 404 && !ripassa ? 'assente' : 'rifiutato';
}

const FORMATO = '%{urlnum}\\t%{http_code}\\t%header{retry-after}\\t%{errormsg}\\n';
const virgolette = (s) => `"${s.replace(/[\\"]/g, '\\$&')}"`;

/** Un curl, una connessione per indirizzo. → una risposta per file. */
async function chiedi(lancia, temp, lotto) {
  const conf = lotto.map(({ url, qui }) => `url = ${virgolette(url)}\noutput = ${virgolette(qui)}\n`).join('');
  const r = await lancia('curl', ['-sL','--parallel', '--parallel-max', '8', '--connect-timeout', '20', '--speed-limit', '1000', '--speed-time', '60',
    '-w', FORMATO, '-K', '-'], { cwd: temp, ingresso: conf });
  const risposte = lotto.map(() => ({ codice: 0, errore: r.uscita.trim().split('\n').pop() || 'curl non ha risposto' }));
  for (const riga of r.uscita.split(/\r?\n/)) {
    const [n, codice, ripassa, errore] = riga.split('\t');
    if (/^\d+$/.test(n) && errore !== undefined && risposte[n]) risposte[n] = { codice: Number(codice), ripassa, errore };
  }
  return risposte;
}

/**
 * Un giro: chiede una volta ogni file della lista e tiene ciò che arriva. Con `sha` il file deve essere lui.
 * → { arrivati, rifiutati, altrove, assenti, vietati, diversi }. `altrove`: il primo dei due indirizzi non ce l'ha
 * (`f.altro` lo ricorda), si chiede subito all'altro. Un file previsto esiste: non è mai `assente`, e se viene rifiutato
 * si chiede nello stesso giro alla copia di Central. Senza impronta no: di una copia non si crede la parola.
 */
export async function giroDiScarico({ cartella, lista, lancia }) {
  const temp = join(cartella, `.arrivo-${process.pid}`);
  const esito = { arrivati: [], rifiutati: [], altrove: [], assenti: [], vietati: [], diversi: [] };
  mkdirSync(temp, { recursive: true });
  /** Chiede ogni file a `depositoDi(f)`, tiene ciò che arriva e passa il resto ad `altrimenti`. */
  const chiediTutti = async (nome, file, depositoDi, altrimenti) => {
    const richieste = file.map((f, i) => ({ f, deposito: depositoDi(f), qui: join(temp, `${nome}${i}`) }))
      .map((r) => ({ ...r, url: `${r.deposito}/${via(r.f)}` }));
    const n = Math.min(CONNESSIONI, richieste.length);
    await Promise.all(Array.from({ length: n }, async (_, c) => {
      const lotto = richieste.filter((_r, i) => i % n === c);
      const risposte = await chiedi(lancia, temp, lotto);
      lotto.forEach(({ f, deposito, qui }, i) => {
        const cosa = leggiRisposta(risposte[i]);
        if (cosa !== 'arrivato' || !existsSync(qui)) { altrimenti(f, cosa, deposito); return; }
        if (f.sha && !f.sha.includes(sha256(readFileSync(qui)))) { esito.diversi.push(f); return; }
        const posto = nelDeposito(cartella, f);
        mkdirSync(dirname(posto), { recursive: true });
        renameSync(qui, posto);
        esito.arrivati.push(f);
      });
    }));
  };
  try {
    const allaCopia = [];
    await chiediTutti('a', lista, (f) => (DI_GOOGLE.test(f.gruppo) !== !!f.altro ? GOOGLE : CENTRAL), (f, cosa, deposito) => {
      if (cosa === 'vietato') { esito.vietati.push(new URL(deposito).host); return; }
      if (cosa === 'assente') {
        if (f.altro && !f.sha) { esito.assenti.push(f); return; }
        f.altro = !f.altro;
        if (f.altro) { esito.altrove.push(f); return; }
      }
      (f.sha ? allaCopia : esito.rifiutati).push(f);
    });
    // Qualunque no della copia, anche «vietato», lascia le cose come senza di lei: si riprova da Central al giro dopo.
    await chiediTutti('b', allaCopia, () => COPIA_DI_CENTRAL, (f) => esito.rifiutati.push(f));
  } finally {
    rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return esito;
}

/** I .pom e .module del deposito, con la loro impronta. */
export const descrittori = (cartella) => fileSotto(cartella).filter((f) => /\.(?:pom|module)$/.test(f)).map((f) => {
  const pezzi = f.split(sep);
  return { gruppo: pezzi.slice(0, -3).join('.'), nome: pezzi.at(-3), versione: pezzi.at(-2), file: pezzi.at(-1), sha256: sha256(readFileSync(join(cartella, f))) };
});

/** Copia con un cambio di nome finale: un'interruzione non lascia un file a metà, che nel deposito passerebbe per buono. */
function copia(da, a) {
  mkdirSync(dirname(a), { recursive: true });
  copyFileSync(da, `${a}.${process.pid}`);
  renameSync(`${a}.${process.pid}`, a);
}

/** Il file da un deposito che ce l'ha già. → false se non ce l'ha. */
export function copiaDa(da, a, f) {
  if (!existsSync(nelDeposito(da, f))) return false;
  copia(nelDeposito(da, f), nelDeposito(a, f));
  return true;
}

/** Porta ogni file di `da` in `a`: ciò che c'era in `a` e non serve più resta, serve a un altro ramo. */
export const versa = (da, a) => fileSotto(da).forEach((f) => copia(join(da, f), join(a, f)));
