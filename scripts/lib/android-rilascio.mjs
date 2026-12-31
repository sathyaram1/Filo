// La release dell'app Android: una sola, separata da quelle del PC, che a ogni versione cambia i suoi file.
// Qui le regole, l'accesso a GitHub e la prova sul telefono finto; chi le lancia è scripts/release-android.mjs.
// Regole: patterns/android-esce-in-una-release-sua.md; prove: tests/unit/androidRilascio.test.mjs.

import { createHash } from 'node:crypto';
import { setTimeout as pausa } from 'node:timers/promises';
import { aggiornaDallaRiga } from './android-aggiorna-dalla-riga.mjs';
import { eRimastaSpenta, riaccendiLaRete, spegniLaRete } from './android-rete.mjs';

export const TAG = 'android';
export const SCHEDA = 'filo-android.json';
// Il nome con cui la scheda nuova arriva: prende quello vero con un cambio di nome, così l'app non la legge mai a metà.
export const SCHEDA_IN_ARRIVO = 'filo-android.nuova.json';
export const NOVITA = 'android/novita.txt';
export const nomeApk = (versione) => `Filo-${versione}.apk`;
export const nomeVersione = (versione) => `0.0.${versione}`;
const APK = /^Filo-(\d+)\.apk$/;
// Quello di prima resta: un telefono può aver letto la scheda un attimo prima del cambio.
const APK_TENUTI = 2;
const SENZA_NOVITA = 'Correzioni e miglioramenti';
// L'app rifiuta una scheda oltre 256 KB: anche tutta di lettere accentate, così ci sta.
const MASSIMO = 60_000;

const ESADECIMALE = /^[0-9a-f]{64}$/;

/** La scheda che sta accanto al file, controllata: una rovinata non diventa «non è mai uscito niente». PURA. */
export function leggiScheda(testo) {
  let s;
  try { s = JSON.parse(testo); } catch { throw new Error('la scheda della versione pubblicata non si legge'); }
  if (!Number.isSafeInteger(s?.versione) || s.versione < 1 || !ESADECIMALE.test(s.sha256) || !ESADECIMALE.test(s.firma)) {
    throw new Error('la scheda della versione pubblicata è incompleta');
  }
  return s;
}

/**
 * Il numero della versione nuova: sempre sopra quello pubblicato, o Android la rifiuta. Il numero della corsa di GitHub
 * tiene la fila anche se la release viene cancellata; si parte da 2 perché la prova d'aggiornamento ne costruisce una prima. PURA.
 */
export const prossimaVersione = (pubblicata, corsa) => Math.max((pubblicata || 0) + 1, Number(corsa) || 0, 2);

const righe = (t) => String(t || '').split(/\r?\n/).map((r) => r.trim()).filter(Boolean);

/**
 * Cosa cambia, in una riga: le righe aggiunte ad android/novita.txt dall'ultima versione; senza, i numeri dei lavori
 * entrati (messaggi di fusione). PURA.
 */
export function rigaNovita({ adesso = '', prima = '', messaggi = '', primaVersione = false }) {
  const vecchie = new Set(righe(prima));
  const nuove = righe(adesso).filter((r) => !vecchie.has(r));
  if (nuove.length) return nuove.join(' ');
  if (primaVersione) return 'La prima versione di Filo per Android.';
  const numeri = [...new Set(String(messaggi).match(/#\d+(?:\.\d+)?/g) || [])];
  return `${SENZA_NOVITA}${numeri.length ? ` (${numeri.join(', ')})` : ''}.`;
}

/**
 * Le novità scritte di ogni versione, dalla più nuova: un telefono guarda una volta al giorno e ne salta diverse, e sceglie
 * da qui quelle che non ha. Oltre MASSIMO caratteri escono le più vecchie: la scheda deve restare breve da leggere. PURA.
 */
export function novitaScritte({ versione, novita }, pubblicata) {
  const nuova = novita.startsWith(SENZA_NOVITA) ? [] : [{ versione, novita }];
  let spazio = MASSIMO;
  return [...nuova, ...(pubblicata?.scritte || [])].filter((v) => (spazio -= v.novita.length) >= 0);
}

/** Cosa dichiara un APK (`aapt2 dump badging`). PURA. */
export function leggiEtichetta(testo) {
  const uno = (re) => re.exec(testo)?.[1] || '';
  return {
    pacchetto: uno(/^package: name='([^']+)'/m),
    versione: Number(uno(/versionCode='(\d+)'/)),
    nome: uno(/versionName='([^']*)'/),
    androidMinimo: Number(uno(/^(?:minSdkVersion|sdkVersion):'(\d+)'/m)),
    ispezionabile: /^application-debuggable/m.test(testo),
  };
}

/** Il numero e il nome chiesti sono arrivati davvero nel file, e il file è da consegnare. → '' se va bene. PURA. */
export function difettoApk(etichetta, versione) {
  if (etichetta.versione !== versione) return `il file dichiara la versione ${etichetta.versione}, ne ho chiesta una ${versione}`;
  if (etichetta.nome !== nomeVersione(versione)) return `il file si chiama ${etichetta.nome}, doveva essere ${nomeVersione(versione)}`;
  if (etichetta.ispezionabile) return 'il file è una costruzione di prova: chiunque colleghi il telefono leggerebbe i dati';
  return '';
}

export const improntaDi = (dati) => createHash('sha256').update(dati).digest('hex');

/** GitHub, con una riprova sugli errori passeggeri. `corpo`: un oggetto (JSON) o dei byte. */
export function clienteGitHub({ token, repo, api = 'https://api.github.com', fetchImpl = fetch, attendi = pausa }) {
  return async function chiama(metodo, dove, { corpo, accetta = 'application/vnd.github+json', ammessi = [] } = {}) {
    const byte = Buffer.isBuffer(corpo);
    for (let n = 1; ; n += 1) {
      let r; let errore;
      try {
        r = await fetchImpl(/^https?:/.test(dove) ? dove : `${api}/repos/${repo}/${dove}`, {
          method: metodo,
          headers: {
            Accept: accetta, 'User-Agent': 'filo-android', 'X-GitHub-Api-Version': '2022-11-28',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(corpo ? { 'Content-Type': byte ? 'application/octet-stream' : 'application/json' } : {}),
          },
          body: corpo ? (byte ? corpo : JSON.stringify(corpo)) : undefined,
          signal: AbortSignal.timeout(300_000),
        });
      } catch (e) { errore = e.cause?.message || e.message; }
      if (r && (r.ok || ammessi.includes(r.status))) return r;
      const detto = errore || `${r.status} ${(await r.text()).slice(0, 300)}`;
      // Un caricamento non si ripete da qui: può essere arrivato a metà, e il nome risulta preso (lo rifà `carica`).
      if (n >= 4 || (r && r.status < 500 && r.status !== 429) || byte) throw new Error(`GitHub, ${metodo} ${dove}: ${detto}`);
      await attendi(n * 5000);
    }
  };
}

/** La release Android e la scheda della versione pubblicata: { release, scheda }, tutti e due null se non è mai uscita. */
export async function statoPubblicato(chiama) {
  const r = await chiama('GET', `releases/tags/${TAG}`, { ammessi: [404] });
  if (r.status === 404) return { release: null, scheda: null };
  const release = await r.json();
  const allegati = release.assets.filter((a) => a.state !== 'starter');
  const suo = allegati.find((a) => a.name === SCHEDA) || allegati.find((a) => a.name === SCHEDA_IN_ARRIVO);
  if (!suo) {
    // Con un file e senza scheda non si sa né il numero né la firma: ripartire da capo bloccherebbe i telefoni.
    if (allegati.some((a) => APK.test(a.name))) throw new Error(`la release «${TAG}» ha un file da installare ma non la sua scheda (${SCHEDA}): va rimessa a mano prima di pubblicare`);
    return { release, scheda: null };
  }
  return { release, scheda: leggiScheda(await (await chiama('GET', suo.url, { accetta: 'application/octet-stream' })).text()) };
}

async function carica(chiama, release, nome, dati, attendi) {
  for (let n = 1; ; n += 1) {
    const ora = await (await chiama('GET', `releases/${release.id}`)).json();
    for (const a of ora.assets.filter((x) => x.name === nome)) await chiama('DELETE', `releases/assets/${a.id}`, { ammessi: [404] });
    try {
      return await (await chiama('POST', `${release.upload_url.replace(/\{.*$/, '')}?name=${encodeURIComponent(nome)}`, { corpo: dati })).json();
    } catch (e) {
      if (n >= 3) throw e;
      await attendi(n * 5000);
    }
  }
}

/** Perché questa versione non può uscire sopra quella pubblicata; '' se può. PURA. */
export function motivoDelNo(scheda, pubblicata) {
  if (!pubblicata) return '';
  if (scheda.firma !== pubblicata.firma) return `la chiave non è quella delle versioni uscite (${pubblicata.firma.slice(0, 16)}…): i telefoni rifiuterebbero l'aggiornamento. Rimetti quella giusta: npm run android:chiave -- --da <la copia>`;
  if (scheda.versione <= pubblicata.versione) return `è già uscita la ${pubblicata.versione}, questa è la ${scheda.versione}: una corsa più nuova è arrivata prima`;
  return '';
}

/**
 * Mette fuori il file e la sua scheda. L'ordine conta: prima il file, poi la scheda che lo nomina, per ultimi i vecchi da
 * togliere. Fermata a ogni passo, l'app trova ancora una scheda col suo file.
 */
export async function pubblica({ chiama, scheda, apk, istruzioni, attendi = pausa, log = console.log }) {
  const { release: prima, scheda: pubblicata } = await statoPubblicato(chiama);
  const no = motivoDelNo(scheda, pubblicata);
  if (no) throw new Error(no);
  // Anteprima e mai «latest»: l'aggiornamento del PC e il sito scaricano la release più recente, che resta del PC.
  const campi = { name: `Filo per Android ${scheda.nome}`, body: paginaRelease(scheda, istruzioni), prerelease: true, make_latest: 'false' };
  const release = prima || await (await chiama('POST', 'releases', { corpo: { tag_name: TAG, target_commitish: scheda.commit, draft: false, ...campi } })).json();
  await carica(chiama, release, scheda.file, apk, attendi);
  const nuova = await carica(chiama, release, SCHEDA_IN_ARRIVO, Buffer.from(`${JSON.stringify(scheda, null, 2)}\n`), attendi);
  const allegati = (await (await chiama('GET', `releases/${release.id}`)).json()).assets;
  for (const a of allegati.filter((x) => x.name === SCHEDA)) await chiama('DELETE', `releases/assets/${a.id}`, { ammessi: [404] });
  await chiama('PATCH', `releases/assets/${nuova.id}`, { corpo: { name: SCHEDA } });
  await chiama('PATCH', `releases/${release.id}`, { corpo: campi });
  const vecchi = allegati.filter((a) => APK.test(a.name)).sort((a, b) => APK.exec(b.name)[1] - APK.exec(a.name)[1]).slice(APK_TENUTI);
  for (const a of vecchi) await chiama('DELETE', `releases/assets/${a.id}`, { ammessi: [404] });

  const fuori = await statoPubblicato(chiama);
  if (fuori.scheda?.versione !== scheda.versione) throw new Error('la scheda riletta da GitHub non è quella appena messa');
  const ultima = await chiama('GET', 'releases/latest', { ammessi: [404] });
  if (ultima.status !== 404 && (await ultima.json()).tag_name === TAG) {
    throw new Error('la release Android risulta «latest»: l\'app del PC e il sito la scaricherebbero. Toglile il segno a mano.');
  }
  log(`✓ Pubblicata la ${scheda.nome}: ${release.html_url}`);
}

/** Il testo della pagina: l'owner la apre dal telefono, quindi prima cosa fare e in fondo i dettagli. PURA. */
export function paginaRelease(scheda, istruzioni) {
  return `**${scheda.novita}**\n\n[Scarica ${scheda.file}](${scheda.url})\n\n${istruzioni.replaceAll('Filo-<numero>.apk', scheda.file).trim()}\n\n---\nVersione ${scheda.nome}, commit ${scheda.commit}\nSHA-256 del file: \`${scheda.sha256}\`\nSHA-256 della firma: \`${scheda.firma}\`\n`;
}

/**
 * Due versioni di fila sul telefono finto: la seconda si installa sopra la prima, i dati restano, l'app si apre; la stessa
 * versione con un'altra firma viene rifiutata. `adb(args)` → { ok, uscita }. Lancia dicendo cosa non torna.
 */
export async function provaAggiornamento({ adb, base, nuova, altraFirma, pacchetto, versione, log = console.log, attendi = pausa }) {
  const telefoni = [...adb(['devices']).uscita.matchAll(/^(\S+)\tdevice$/gm)].map((m) => m[1]);
  // La prova disinstalla l'app: su un telefono vero cancellerebbe i dati di chi lo usa.
  if (telefoni.length !== 1 || !telefoni[0].startsWith('emulator-')) throw new Error(`serve un emulatore solo, e nessun telefono vero collegato: vedo ${telefoni.join(', ') || 'niente'}`);
  const fai = (args, cosa) => { const r = adb(args); if (!r.ok) throw new Error(`${cosa}: ${r.uscita.trim()}`); return r.uscita; };
  const shell = (comando, cosa = comando) => fai(['shell', comando], cosa);
  adb(['root']);
  fai(['wait-for-device'], 'il telefono finto non torna');
  if (shell('id -u').trim() !== '0') throw new Error('su questo emulatore non si entra come amministratore: serve un\'immagine senza Play Store');

  const dati = `/data/data/${pacchetto}`;
  const segno = `${dati}/prova-aggiornamento.txt`;
  const installata = () => {
    const d = shell(`dumpsys package ${pacchetto}`);
    return { versione: Number(/versionCode=(\d+)/.exec(d)?.[1]), utente: /(?:userId|appId)=(\d+)/.exec(d)?.[1], nata: /firstInstallTime=(.+)/.exec(d)?.[1]?.trim() };
  };
  const apri = async (quale) => {
    adb(['logcat', '-b', 'crash', '-c']);
    // `am start` col solo pacchetto non trova una schermata senza la categoria DEFAULT, che all'icona non serve: la si chiede.
    const schermata = shell(`cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.LAUNCHER ${pacchetto}`).trim().split(/\s+/).at(-1);
    if (!schermata.startsWith(`${pacchetto}/`)) throw new Error(`${quale}: non ha un'icona da aprire`);
    const aperta = shell(`am start -W -n ${schermata}`, `${quale}: non si apre`);
    if (!/^Status: ok/m.test(aperta)) throw new Error(`${quale}: non si apre: ${aperta.trim()}`);
    await attendi(5000);
    if (!adb(['shell', `pidof ${pacchetto}`]).uscita.trim()) throw new Error(`${quale}: si apre e si chiude.\n${adb(['logcat', '-b', 'crash', '-d']).uscita}`);
  };
  const intatti = (prima, quando) => {
    const ora = installata();
    if (shell(`cat ${segno}`, `${quando} i dati non ci sono più`).trim() !== 'dati di prima') throw new Error(`${quando} i dati sono cambiati`);
    if (ora.utente !== prima.utente || ora.nata !== prima.nata) throw new Error(`${quando} Android l'ha trattata come un'app nuova`);
    return ora;
  };

  adb(['uninstall', pacchetto]);
  try {
    await spegniLaRete({ adb, attendi, log });
    fai(['install', base], 'la versione di prima non si installa');
    await apri('la versione di prima');
    shell(`echo 'dati di prima' > ${segno}`);
    const prima = installata();
    log(`✓ installata la ${prima.versione}, con dei dati dentro`);

    fai(['install', '-r', nuova], 'la versione nuova non si installa sopra quella di prima');
    const dopo = intatti(prima, 'dopo l\'aggiornamento');
    if (dopo.versione !== versione || dopo.versione <= prima.versione) throw new Error(`dopo l'aggiornamento il telefono ha la ${dopo.versione}, doveva essere la ${versione}`);
    await apri('la versione nuova');
    log(`✓ la ${versione} si installa sopra la ${prima.versione}, i dati restano e l'app si apre`);

    const altra = adb(['install', '-r', altraFirma]);
    // Il motivo si guarda: un file rovinato viene rifiutato anche lui, e non proverebbe niente sulla firma.
    if (altra.ok || !/INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(altra.uscita)) throw new Error(`un file con un'altra firma non viene rifiutato per la firma: ${altra.uscita.trim()}`);
    if (intatti(prima, 'dopo il file con un\'altra firma').versione !== versione) throw new Error('il file con un\'altra firma ha cambiato la versione');
    log('✓ un file con un\'altra firma viene rifiutato, e l\'app resta com\'era');

    await aggiornaDallaRiga({ adb, base, nuova, pacchetto, versione, nome: nomeVersione(versione), installata, log, attendi });
    await eRimastaSpenta({ adb });
  } finally {
    await riaccendiLaRete({ adb, pacchetto });
  }
}
