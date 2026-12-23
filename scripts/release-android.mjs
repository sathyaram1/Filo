// I passi con cui l'app Android esce, chiamati da .github/workflows/android.yml: numero, controlla, prova, pubblica.
// Non costruisce l'app: lo fa npm run android:costruisci. La chiave vera la vede solo `pubblica`.
// Regole: patterns/android-esce-in-una-release-sua.md; prove: tests/unit/androidRilascio.test.mjs.

import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEGRETO, creaFirma, leggiFirma } from './lib/android-firma.mjs';
import {
  NOVITA, TAG, clienteGitHub, difettoApk, improntaDi, leggiEtichetta, nomeApk, nomeVersione, prossimaVersione, provaAggiornamento, pubblica,
  rigaNovita, statoPubblicato,
} from './lib/android-rilascio.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USO = 'Uso: node scripts/android-rilascio.mjs <numero|controlla|prova|pubblica> <cartella dei file>';

function lancia(cmd, args, { cwd = ROOT, env = process.env } = {}) {
  const r = spawnSync(cmd, args, { cwd, env, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  return { ok: r.status === 0, uscita: `${r.stdout || ''}${r.stderr || ''}${r.error ? r.error.message : ''}`, testo: r.stdout || '' };
}
const git = (...args) => lancia('git', args);

function strumento(nome) {
  const sdk = process.env.ANDROID_HOME;
  if (!sdk) throw new Error('manca ANDROID_HOME');
  const base = join(sdk, 'build-tools');
  const versioni = readdirSync(base).filter((v) => /^\d+(\.\d+)+$/.test(v)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
  if (!versioni.length) throw new Error(`nessuno strumento di costruzione in ${base}`);
  return join(base, versioni.at(-1), nome);
}

function etichettaDi(apk) {
  const r = lancia(strumento('aapt2'), ['dump', 'badging', apk]);
  if (!r.ok) throw new Error(`${apk} non si legge: ${r.uscita}`);
  return leggiEtichetta(r.testo);
}

/** Firma una copia dell'APK e controlla che la firma dentro sia quella. La chiave sta su disco solo durante la chiamata. */
export function firma(da, a, pem, { apksigner = strumento('apksigner') } = {}) {
  const { chiaveDer, certificatoPem, impronta } = leggiFirma(pem);
  const temp = mkdtempSync(join(tmpdir(), 'filo-firma-'));
  try {
    writeFileSync(join(temp, 'k.pk8'), chiaveDer, { mode: 0o600 });
    writeFileSync(join(temp, 'c.pem'), certificatoPem);
    const r = lancia(apksigner, ['sign', '--key', join(temp, 'k.pk8'), '--cert', join(temp, 'c.pem'), '--out', a, da]);
    if (!r.ok) throw new Error(`apksigner non firma: ${r.uscita}`);
  } finally { rmSync(temp, { recursive: true, force: true }); }
  const v = lancia(apksigner, ['verify', '--print-certs', a]);
  const letta = /certificate SHA-256 digest: ([0-9a-f]{64})/.exec(v.uscita)?.[1];
  if (!v.ok || letta !== impronta) throw new Error(`la firma dentro il file non è quella chiesta: ${v.uscita}`);
  return impronta;
}

const github = () => clienteGitHub({ token: process.env.GH_TOKEN, repo: process.env.GITHUB_REPOSITORY, api: process.env.GITHUB_API_URL });
const uscita = (nome, valore) => { if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${nome}=${valore}\n`); console.log(`${nome}=${valore}`); };
const riassunto = (testo) => { if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${testo}\n`); console.log(testo); };

function novitaDa(pubblicata) {
  const qui = existsSync(join(ROOT, NOVITA)) ? readFileSync(join(ROOT, NOVITA), 'utf8') : '';
  if (!pubblicata) return rigaNovita({ adesso: qui, primaVersione: true });
  // I messaggi delle fusioni di main: i numeri dei lavori stanno lì, non nei commit di salvataggio.
  const messaggi = git('log', '--first-parent', '--format=%s', `${pubblicata.commit}..HEAD`, '--', 'android').testo;
  return rigaNovita({ adesso: qui, prima: git('show', `${pubblicata.commit}:${NOVITA}`).testo, messaggi });
}

const COMANDI = {
  /** Numero, nome e novità della versione nuova, e il file pubblicato da cui la prova parte. */
  async numero(cartella) {
    if (!existsSync(join(ROOT, 'android', 'settings.gradle.kts'))) {
      riassunto('Su questo commit l\'app per Android non c\'è: niente da costruire.');
      uscita('pronta', 'no');
      return;
    }
    const chiama = github();
    const { release, scheda } = await statoPubblicato(chiama);
    const versione = prossimaVersione(scheda?.versione, process.env.GITHUB_RUN_NUMBER);
    mkdirSync(cartella, { recursive: true });
    writeFileSync(join(cartella, 'versione.json'), JSON.stringify({ versione, novita: novitaDa(scheda), commit: git('rev-parse', 'HEAD').testo.trim() }));
    if (scheda) {
      const suo = release.assets.find((a) => a.name === scheda.file);
      if (!suo) throw new Error(`nella release «${TAG}» manca ${scheda.file}, il file che la scheda nomina`);
      const dati = Buffer.from(await (await chiama('GET', suo.url, { accetta: 'application/octet-stream' })).arrayBuffer());
      if (improntaDi(dati) !== scheda.sha256) throw new Error(`${scheda.file} pubblicato non è quello della sua scheda: qualcuno l'ha cambiato`);
      writeFileSync(join(cartella, 'prima.apk'), dati);
    }
    uscita('pronta', 'si');
    uscita('versione', versione);
    uscita('nome', nomeVersione(versione));
    // Mai uscita niente: la prova d'aggiornamento parte dallo stesso codice col numero prima.
    uscita('costruisci_prima', scheda ? '' : versione - 1);
    uscita('nome_prima', scheda ? '' : nomeVersione(versione - 1));
  },

  async controlla(cartella) {
    const { versione } = JSON.parse(readFileSync(join(cartella, 'versione.json'), 'utf8'));
    const e = etichettaDi(join(cartella, 'nuova.apk'));
    const no = difettoApk(e, versione);
    if (no) throw new Error(no);
    console.log(`✓ ${e.pacchetto} ${e.nome} (${e.versione}), da Android API ${e.androidMinimo}`);
  },

  /** Firme inventate: la prova vale su qualunque ramo e non tocca la chiave vera. */
  async prova(cartella) {
    const nuova = join(cartella, 'nuova.apk');
    const { pacchetto, versione } = etichettaDi(nuova);
    const temp = mkdtempSync(join(tmpdir(), 'filo-prova-apk-'));
    try {
      const [una, altra] = [creaFirma({ bit: 2048 }), creaFirma({ bit: 2048 })];
      const file = (n) => join(temp, n);
      firma(join(cartella, 'prima.apk'), file('prima.apk'), una);
      firma(nuova, file('nuova.apk'), una);
      firma(nuova, file('altra.apk'), altra);
      const adb = join(process.env.ANDROID_HOME, 'platform-tools', process.platform === 'win32' ? 'adb.exe' : 'adb');
      await provaAggiornamento({ adb: (args) => lancia(adb, args), base: file('prima.apk'), nuova: file('nuova.apk'), altraFirma: file('altra.apk'), pacchetto, versione });
      lancia(adb, ['uninstall', pacchetto]);
    } finally { rmSync(temp, { recursive: true, force: true }); }
  },

  async pubblica(cartella) {
    const pem = process.env[SEGRETO];
    if (!pem) {
      console.log(`::warning::Manca la chiave dell'app Android (${SEGRETO}): la versione è costruita e provata, ma non esce.`);
      riassunto('## Non pubblicata: manca la chiave\n\nLa crea l\'owner dal suo PC: `npm run android:chiave -- <cartella dove tenere la copia>`');
      return;
    }
    const { versione, novita, commit } = JSON.parse(readFileSync(join(cartella, 'versione.json'), 'utf8'));
    const file = nomeApk(versione);
    const impronta = firma(join(cartella, 'nuova.apk'), join(cartella, file), pem);
    const e = etichettaDi(join(cartella, file));
    const no = difettoApk(e, versione);
    if (no) throw new Error(no);
    const apk = readFileSync(join(cartella, file));
    const repo = process.env.GITHUB_REPOSITORY;
    const scheda = {
      versione, nome: e.nome, file, url: `https://github.com/${repo}/releases/download/${TAG}/${file}`, sha256: improntaDi(apk), dimensione: apk.length,
      firma: impronta, androidMinimo: e.androidMinimo, novita, commit, data: new Date().toISOString(),
    };
    await pubblica({ chiama: github(), scheda, apk, istruzioni: readFileSync(join(ROOT, 'docs', 'filo-sul-telefono.md'), 'utf8') });
    riassunto(`## Filo per Android ${scheda.nome}\n\n${novita}\n\nhttps://github.com/${repo}/releases/tag/${TAG}`);
  },
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [comando, cartella] = process.argv.slice(2);
  const fa = Object.hasOwn(COMANDI, comando || '') && cartella ? COMANDI[comando](resolve(cartella)) : Promise.reject(new Error(USO));
  fa.catch((e) => {
    console.error(`::error::${String(e.message).replace(/\r?\n/g, '%0A')}`);
    process.exitCode = 1;
  });
}
