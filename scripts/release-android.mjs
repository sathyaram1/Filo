// I passi con cui l'app Android esce, chiamati da .github/workflows/android.yml: numero, controlla, prova, pubblica.
// Non costruisce l'app: lo fa npm run android:costruisci. La chiave vera la vede solo `pubblica`.
// Regole: patterns/android-esce-in-una-release-sua.md; prove: tests/unit/androidPassi.test.mjs.

import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { setTimeout as pausa } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { SEGRETO, creaFirma, leggiFirma } from './lib/android-firma.mjs';
import {
  NOVITA, TAG, clienteGitHub, difettoApk, improntaDi, leggiEtichetta, nomeApk, nomeVersione, novitaScritte, prossimaVersione, provaAggiornamento,
  pubblica, rigaNovita, statoPubblicato,
} from './lib/android-rilascio.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USO = 'Uso: node scripts/release-android.mjs <numero|controlla|prova|pubblica> <cartella dei file>';

function lanciaVero(cmd, args, { cwd, env }) {
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, uscita: `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}`, testo: r.stdout || '' };
}

/** Ciò che un passo usa di fuori: repo, ambiente, programmi e GitHub. Le prove ne cambiano i pezzi, il passo resta quello vero. */
function contesto({ radice = ROOT, env = process.env, lancia = lanciaVero, fetchImpl = fetch, attendi = pausa, log = console.log } = {}) {
  const fai = (cmd, args) => lancia(cmd, args, { cwd: radice, env });
  const nelFile = (nome, riga) => { if (env[nome]) appendFileSync(env[nome], `${riga}\n`); log(riga); };
  return {
    radice, env, attendi, log, lancia: fai,
    git: (...args) => fai('git', args),
    github: () => clienteGitHub({ token: env.GH_TOKEN, repo: env.GITHUB_REPOSITORY, api: env.GITHUB_API_URL, fetchImpl, attendi }),
    uscita: (nome, valore) => nelFile('GITHUB_OUTPUT', `${nome}=${valore}`),
    riassunto: (testo) => nelFile('GITHUB_STEP_SUMMARY', testo),
    strumento(nome) {
      if (!env.ANDROID_HOME) throw new Error('manca ANDROID_HOME');
      const base = join(env.ANDROID_HOME, 'build-tools');
      const versioni = readdirSync(base).filter((v) => /^\d+(\.\d+)+$/.test(v)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
      if (!versioni.length) throw new Error(`nessuno strumento di costruzione in ${base}`);
      return join(base, versioni.at(-1), nome);
    },
  };
}

function etichettaDi(c, apk) {
  const r = c.lancia(c.strumento('aapt2'), ['dump', 'badging', apk]);
  if (!r.ok) throw new Error(`${apk} non si legge: ${r.uscita}`);
  return leggiEtichetta(r.testo);
}

/** Firma una copia dell'APK e controlla che la firma dentro sia quella. La chiave sta su disco solo durante la chiamata. */
function firma(c, da, a, pem) {
  const apksigner = c.strumento('apksigner');
  const { chiaveDer, certificatoPem, impronta } = leggiFirma(pem);
  const temp = mkdtempSync(join(tmpdir(), 'filo-firma-'));
  try {
    writeFileSync(join(temp, 'k.pk8'), chiaveDer, { mode: 0o600 });
    writeFileSync(join(temp, 'c.pem'), certificatoPem);
    const r = c.lancia(apksigner, ['sign', '--key', join(temp, 'k.pk8'), '--cert', join(temp, 'c.pem'), '--out', a, da]);
    if (!r.ok) throw new Error(`apksigner non firma: ${r.uscita}`);
  } finally { rmSync(temp, { recursive: true, force: true }); }
  const v = c.lancia(apksigner, ['verify', '--print-certs', a]);
  const letta = /certificate SHA-256 digest: ([0-9a-f]{64})/.exec(v.uscita)?.[1];
  if (!v.ok || letta !== impronta) throw new Error(`la firma dentro il file non è quella chiesta: ${v.uscita}`);
  return impronta;
}

function novitaDa(c, pubblicata) {
  const file = join(c.radice, NOVITA);
  const qui = existsSync(file) ? readFileSync(file, 'utf8') : '';
  if (!pubblicata) return rigaNovita({ adesso: qui, primaVersione: true });
  // I messaggi delle fusioni di main: i numeri dei lavori stanno lì, non nei commit di salvataggio.
  const messaggi = c.git('log', '--first-parent', '--format=%s', `${pubblicata.commit}..HEAD`, '--', 'android').testo;
  return rigaNovita({ adesso: qui, prima: c.git('show', `${pubblicata.commit}:${NOVITA}`).testo, messaggi });
}

const COMANDI = {
  /** Numero, nome e novità della versione nuova, e il file pubblicato da cui la prova parte. */
  async numero(cartella, c) {
    const niente = (perche) => { c.riassunto(perche); c.uscita('pronta', 'no'); };
    if (!existsSync(join(c.radice, 'android', 'settings.gradle.kts'))) return niente('Su questo commit l\'app per Android non c\'è: niente da costruire.');
    const chiama = c.github();
    const { release, scheda } = await statoPubblicato(chiama);
    const commit = c.git('rev-parse', 'HEAD').testo.trim();
    // GitHub rilancia una corsa sul commit di allora: col numero nuovo, il codice vecchio andrebbe sopra quello uscito dopo.
    if (scheda && scheda.commit !== commit && c.git('merge-base', '--is-ancestor', commit, String(scheda.commit)).ok) {
      return niente(`È già uscita la ${scheda.versione}, da un commit che viene dopo questo: da qui i telefoni tornerebbero indietro. Niente da costruire.`);
    }
    const versione = prossimaVersione(scheda?.versione, c.env.GITHUB_RUN_NUMBER);
    mkdirSync(cartella, { recursive: true });
    const novita = novitaDa(c, scheda);
    writeFileSync(join(cartella, 'versione.json'), JSON.stringify({ versione, novita, scritte: novitaScritte({ versione, novita }, scheda), commit }));
    if (scheda) {
      const suo = release.assets.find((a) => a.name === scheda.file);
      if (!suo) throw new Error(`nella release «${TAG}» manca ${scheda.file}, il file che la scheda nomina`);
      const dati = Buffer.from(await (await chiama('GET', suo.url, { accetta: 'application/octet-stream' })).arrayBuffer());
      if (improntaDi(dati) !== scheda.sha256) throw new Error(`${scheda.file} pubblicato non è quello della sua scheda: qualcuno l'ha cambiato`);
      writeFileSync(join(cartella, 'prima.apk'), dati);
    }
    c.uscita('pronta', 'si');
    c.uscita('versione', versione);
    c.uscita('nome', nomeVersione(versione));
    // Mai uscita niente: la prova d'aggiornamento parte dallo stesso codice col numero prima.
    c.uscita('costruisci_prima', scheda ? '' : versione - 1);
    c.uscita('nome_prima', scheda ? '' : nomeVersione(versione - 1));
  },

  async controlla(cartella, c) {
    const { versione } = JSON.parse(readFileSync(join(cartella, 'versione.json'), 'utf8'));
    const e = etichettaDi(c, join(cartella, 'nuova.apk'));
    const no = difettoApk(e, versione);
    if (no) throw new Error(no);
    c.log(`✓ ${e.pacchetto} ${e.nome} (${e.versione}), da Android API ${e.androidMinimo}`);
  },

  /** Firme inventate: la prova vale su qualunque ramo e non tocca la chiave vera. */
  async prova(cartella, c) {
    const nuova = join(cartella, 'nuova.apk');
    const { pacchetto, versione } = etichettaDi(c, nuova);
    const temp = mkdtempSync(join(tmpdir(), 'filo-prova-apk-'));
    try {
      const [una, altra] = [creaFirma({ bit: 2048 }), creaFirma({ bit: 2048 })];
      const file = (n) => join(temp, n);
      firma(c, join(cartella, 'prima.apk'), file('prima.apk'), una);
      firma(c, nuova, file('nuova.apk'), una);
      firma(c, nuova, file('altra.apk'), altra);
      const adb = join(c.env.ANDROID_HOME, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
      {
        const { racconta } = await import('./lib/diag-casa.mjs');
        const { aggiornaDallaRiga } = await import('./lib/android-aggiorna-dalla-riga.mjs');
        const { riaccendiLaRete, spegniLaRete } = await import('./lib/android-rete.mjs');
        const a = (args) => c.lancia(adb, args);
        a(['root']); a(['wait-for-device']);
        const installata = () => {
          const d = a(['shell', `dumpsys package ${pacchetto}`]).uscita;
          return { versione: Number(/versionCode=(\d+)/.exec(d)?.[1]), utente: /(?:userId|appId)=(\d+)/.exec(d)?.[1], nata: /firstInstallTime=(.+)/.exec(d)?.[1]?.trim() };
        };
        const modi = [...Array(12).fill('com-e'), 'forzata', 'forzata', 'da-aggiornata', 'da-aggiornata', 'da-esito', 'da-esito', ...Array(6).fill('com-e')];
        let raccontate = 0;
        try {
          for (const [i, modo] of modi.entries()) {
            try {
              await spegniLaRete({ adb: a, attendi: c.attendi, log: () => {} });
              a(['install', '-r', file('nuova.apk')]);
              const r = await aggiornaDallaRiga({
                adb: a, base: file('prima.apk'), nuova: file('nuova.apk'), pacchetto, versione, nome: nomeVersione(versione), installata, log: c.log, attendi: c.attendi,
                diag: (tocca) => racconta({ adb: a, pacchetto, attendi: c.attendi, modo, tocca, installata, versione }),
              });
              c.log(`\n#### ${i} ${modo}: da sé ${r.daSe}, col tasto ${r.colTasto}\n${r.cambi.join('\n')}`);
              if (modo !== 'com-e' || !r.daSe || raccontate++ < 2) c.log(`---- registro\n${r.registro}`);
            } catch (e) { c.log(`\n#### ${i} ${modo}: non arrivata: ${e.message.slice(0, 1500)}`); }
          }
        } finally { await riaccendiLaRete({ adb: a, pacchetto }); }
        throw new Error('PROVA TEMPORANEA finita');
      }
      await provaAggiornamento({
        adb: (args) => c.lancia(adb, args), base: file('prima.apk'), nuova: file('nuova.apk'), altraFirma: file('altra.apk'), pacchetto, versione, log: c.log, attendi: c.attendi,
      });
      c.lancia(adb, ['uninstall', pacchetto]);
    } finally { rmSync(temp, { recursive: true, force: true }); }
  },

  async pubblica(cartella, c) {
    const pem = c.env[SEGRETO];
    if (!pem) {
      c.log(`::warning::Manca la chiave dell'app Android (${SEGRETO}): la versione è costruita e provata, ma non esce.`);
      c.riassunto('## Non pubblicata: manca la chiave\n\nLa crea l\'owner dal suo PC: `npm run android:chiave -- <cartella dove tenere la copia>`');
      return;
    }
    const { versione, novita, scritte, commit } = JSON.parse(readFileSync(join(cartella, 'versione.json'), 'utf8'));
    const file = nomeApk(versione);
    const impronta = firma(c, join(cartella, 'nuova.apk'), join(cartella, file), pem);
    const e = etichettaDi(c, join(cartella, file));
    const no = difettoApk(e, versione);
    if (no) throw new Error(no);
    const apk = readFileSync(join(cartella, file));
    const repo = c.env.GITHUB_REPOSITORY;
    const scheda = {
      versione, nome: e.nome, file, url: `https://github.com/${repo}/releases/download/${TAG}/${file}`, sha256: improntaDi(apk), dimensione: apk.length,
      firma: impronta, androidMinimo: e.androidMinimo, novita, scritte, commit, data: new Date().toISOString(),
    };
    await pubblica({ chiama: c.github(), scheda, apk, istruzioni: readFileSync(join(c.radice, 'docs', 'filo-sul-telefono.md'), 'utf8'), attendi: c.attendi, log: c.log });
    c.riassunto(`## Filo per Android ${scheda.nome}\n\n${novita}\n\nhttps://github.com/${repo}/releases/tag/${TAG}`);
  },
};

export async function esegui([comando, cartella] = [], opzioni = {}) {
  if (!Object.hasOwn(COMANDI, comando || '') || !cartella) throw new Error(USO);
  await COMANDI[comando](resolve(cartella), contesto(opzioni));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  esegui(process.argv.slice(2)).catch((e) => {
    console.error(`::error::${String(e.message).replace(/\r?\n/g, '%0A')}`);
    process.exitCode = 1;
  });
}
