// I passi con cui l'app Android esce, eseguiti per intero (#3577): repo git vero, GitHub in memoria, strumenti Android
// finti che leggono e firmano un file di testo. Da un ramo la pubblicazione non gira: un errore qui si vedrebbe a versione uscita.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SEGRETO, creaFirma, leggiFirma } from '../../scripts/lib/android-firma.mjs';
import { SCHEDA, TAG, improntaDi } from '../../scripts/lib/android-rilascio.mjs';
import { esegui } from '../../scripts/release-android.mjs';
import { GitHubFinto, REPO } from '../helpers/githubRelease.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const casa = cartellaTemporanea('filo-passi-');
after(() => togliCartella(casa));
const [CHIAVE, ALTRA] = [creaFirma({ bit: 2048 }), creaFirma({ bit: 2048 })];

const SDK = join(casa, 'sdk');
for (const v of ['9.0.0', '37.0.0']) mkdirSync(join(SDK, 'build-tools', v), { recursive: true });

/** aapt2 e apksigner su un «APK» che è una riga JSON; `git` è quello vero. Riceve la chiave come la riceve apksigner: da due file. */
function lancia(cmd, args, { cwd, env }) {
  const ok = (testo = '') => ({ ok: true, uscita: testo, testo });
  if (cmd === 'git') {
    const r = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
    return { ok: r.status === 0, uscita: `${r.stdout}${r.stderr}`, testo: r.stdout };
  }
  assert.equal(dirname(cmd), join(SDK, 'build-tools', '37.0.0'), 'gli strumenti sono quelli più recenti');
  const leggi = (f) => JSON.parse(readFileSync(f, 'utf8'));
  if (basename(cmd) === 'aapt2') {
    const a = leggi(args.at(-1));
    return ok(`package: name='red.filo.app' versionCode='${a.versione}' versionName='${a.nome}'\nminSdkVersion:'26'\n${a.prova ? 'application-debuggable\n' : ''}`);
  }
  if (args[0] === 'sign') {
    const di = (o) => args[args.indexOf(o) + 1];
    assert.ok(existsSync(di('--key')));
    writeFileSync(di('--out'), JSON.stringify({ ...leggi(args.at(-1)), firma: improntaDi(new X509Certificate(readFileSync(di('--cert'))).raw) }));
    return ok();
  }
  return ok(`Signer #1 certificate SHA-256 digest: ${leggi(args.at(-1)).firma}\n`);
}

let n = 0;
/** Un main con tre fusioni che toccano android/, e i passi lanciati da un suo commit. */
function banco() {
  const radice = join(casa, `repo ${n += 1}`);
  const cartella = join(radice, 'dist', 'android');
  mkdirSync(join(radice, 'android'), { recursive: true });
  mkdirSync(join(radice, 'docs'));
  copyFileSync(join(ROOT, 'docs', 'filo-sul-telefono.md'), join(radice, 'docs', 'filo-sul-telefono.md'));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=p', '-c', 'user.email=p@p', '-c', 'core.autocrlf=false', ...a], { cwd: radice, encoding: 'utf8', stdio: 'pipe' }).trim();
  git('init', '-q');
  const fondi = (messaggio, novita) => {
    writeFileSync(join(radice, 'android', 'settings.gradle.kts'), `// ${messaggio}\n`);
    if (novita) writeFileSync(join(radice, 'android', 'novita.txt'), novita);
    git('add', 'android', 'docs');
    git('commit', '-qm', messaggio);
    return git('rev-parse', 'HEAD');
  };
  const gh = new GitHubFinto();
  const passo = async (comando, env = {}) => {
    const detto = [];
    const uscite = join(radice, 'uscite.txt');
    writeFileSync(uscite, '');
    await esegui([comando, cartella], {
      radice, lancia, fetchImpl: gh.fetch, attendi: async () => {}, log: (r) => detto.push(r),
      env: { ...process.env, ANDROID_HOME: SDK, GITHUB_REPOSITORY: REPO, GITHUB_API_URL: 'https://api.github.com', GH_TOKEN: 't', GITHUB_RUN_NUMBER: '1', GITHUB_OUTPUT: uscite, GITHUB_STEP_SUMMARY: '', [SEGRETO]: '', ...env },
    });
    return { detto: detto.join('\n'), uscite: Object.fromEntries(readFileSync(uscite, 'utf8').split('\n').filter(Boolean).map((r) => r.split(/=(.*)/s).slice(0, 2))) };
  };
  const nelBanco = (nome) => join(cartella, nome);
  /** Quello che fa Gradle fra un passo e l'altro. */
  const costruisci = (altro = {}) => {
    const { versione } = JSON.parse(readFileSync(nelBanco('versione.json'), 'utf8'));
    writeFileSync(nelBanco('nuova.apk'), JSON.stringify({ versione, nome: `0.0.${versione}`, ...altro }));
  };
  const esci = async (env = {}) => { const u = (await passo('numero', env)).uscite; costruisci(); await passo('controlla'); await passo('pubblica', { [SEGRETO]: CHIAVE }); return u; };
  const scheda = () => JSON.parse(gh.file(TAG, SCHEDA));
  return { git, fondi, gh, passo, nelBanco, costruisci, esci, scheda };
}

describe('dal commit alla scheda', () => {
  test('la prima versione: chiede di costruirne una prima, e la scheda che esce porta al file e lo descrive', async () => {
    const b = banco();
    const commit = b.fondi('merge-gate: #1 via server');
    const { uscite } = await b.passo('numero');
    assert.deepEqual(uscite, { pronta: 'si', versione: '2', nome: '0.0.2', costruisci_prima: '1', nome_prima: '0.0.1' });
    b.costruisci();
    await b.passo('pubblica', { [SEGRETO]: CHIAVE });

    const s = b.scheda();
    const apk = b.gh.scarica(s.url);
    assert.ok(apk, `all'indirizzo della scheda non c'è niente: ${s.url}`);
    assert.equal(s.url.split('/').at(-1), s.file);
    assert.equal(s.sha256, improntaDi(apk));
    assert.equal(s.dimensione, apk.length);
    assert.equal(s.firma, leggiFirma(CHIAVE).impronta);
    assert.equal(JSON.parse(apk).firma, s.firma, 'il file uscito è quello firmato');
    assert.deepEqual([s.versione, s.nome, s.androidMinimo, s.commit, s.novita], [2, '0.0.2', 26, commit, 'La prima versione di Filo per Android.']);
    assert.ok(Math.abs(Date.now() - Date.parse(s.data)) < 60_000);
    assert.ok(b.gh.scarica(`https://github.com/${REPO}/releases/download/android/filo-android.json`), 'l\'app cerca la scheda qui: l\'indirizzo non cambia mai');
  });

  test('le versioni dopo: si parte dal file uscito, e le novità vengono dalla storia del repo', async () => {
    const b = banco();
    b.fondi('merge-gate: #1 via server', 'Vecchia.\n');
    await b.esci();
    b.fondi('merge-gate: #7 via server');
    b.fondi('merge-gate: #8.2 via server');
    const { uscite } = await b.passo('numero');
    assert.deepEqual(uscite, { pronta: 'si', versione: '3', nome: '0.0.3', costruisci_prima: '', nome_prima: '' });
    assert.deepEqual(readFileSync(b.nelBanco('prima.apk')), b.gh.file(TAG, 'Filo-2.apk'), 'la prova d\'aggiornamento parte dal file che hanno i telefoni');
    b.costruisci();
    await b.passo('pubblica', { [SEGRETO]: CHIAVE });
    assert.equal(b.scheda().novita, 'Correzioni e miglioramenti (#8.2, #7).');
    b.fondi('merge-gate: #9 via server', 'Nuova.\nVecchia.\n');
    await b.esci();
    assert.equal(b.scheda().novita, 'Nuova.');
    assert.equal(b.scheda().versione, 4);
    b.fondi('merge-gate: #10 via server');
    await b.esci();
    assert.deepEqual(b.scheda().scritte, [{ versione: 4, novita: 'Nuova.' }, { versione: 2, novita: 'Vecchia.' }], 'chi ne salta una trova anche le sue');
  });

  test('un file pubblicato che non è più quello della sua scheda, o che manca, ferma tutto', async () => {
    const b = banco();
    b.fondi('merge-gate: #1 via server');
    await b.esci();
    b.fondi('merge-gate: #2 via server');
    const suo = b.gh.del(TAG).assets.find((a) => a.name === 'Filo-2.apk');
    suo.dati = Buffer.from('un altro');
    await assert.rejects(b.passo('numero'), /non è quello della sua scheda/);
    b.gh.del(TAG).assets = b.gh.del(TAG).assets.filter((a) => a !== suo);
    await assert.rejects(b.passo('numero'), /manca Filo-2\.apk/);
  });

  test('senza la chiave si avvisa e non esce niente; con una chiave rotta o un\'altra, un errore', async () => {
    const b = banco();
    b.fondi('merge-gate: #1 via server');
    await b.passo('numero');
    b.costruisci();
    const { detto } = await b.passo('pubblica');
    assert.match(detto, /^::warning::Manca la chiave/);
    assert.match(detto, /npm run android:chiave/);
    assert.deepEqual(b.gh.release, []);
    await assert.rejects(b.passo('pubblica', { [SEGRETO]: 'ciao' }), /mancano la chiave/);
    assert.deepEqual(b.gh.release, []);
    await b.passo('pubblica', { [SEGRETO]: CHIAVE });
    b.fondi('merge-gate: #2 via server');
    await b.passo('numero');
    b.costruisci();
    await assert.rejects(b.passo('pubblica', { [SEGRETO]: ALTRA }), /la chiave non è quella/);
    assert.equal(b.scheda().versione, 2);
  });

  test('un file col numero sbagliato o di prova non passa il controllo, né la pubblicazione', async () => {
    const b = banco();
    b.fondi('merge-gate: #1 via server');
    await b.passo('numero');
    for (const [altro, no] of [[{ versione: 9 }, /versione 9/], [{ prova: true }, /costruzione di prova/]]) {
      b.costruisci(altro);
      await assert.rejects(b.passo('controlla'), no);
      await assert.rejects(b.passo('pubblica', { [SEGRETO]: CHIAVE }), no);
    }
    assert.deepEqual(b.gh.release, []);
  });

  test('un commit senza l\'app per Android non prepara niente, e un comando sbagliato spiega l\'uso', async () => {
    const b = banco();
    b.fondi('merge-gate: #1 via server');
    b.git('rm', '-qr', 'android');
    assert.deepEqual((await b.passo('numero')).uscite, { pronta: 'no' });
    for (const argv of [[], ['numero'], ['toString', 'x']]) await assert.rejects(esegui(argv), /^Error: Uso:/);
  });
});

// GitHub rilancia una corsa sul commit di allora, e il numero nuovo la farebbe passare per un aggiornamento.
describe('una corsa rilanciata non riporta indietro i telefoni', () => {
  test('da un commit che quello uscito contiene già non si prepara niente, e si dice perché', async () => {
    const b = banco();
    const vecchio = b.fondi('merge-gate: #1 via server');
    b.fondi('merge-gate: #2 via server');
    await b.esci();
    b.git('checkout', '-q', vecchio);
    const { uscite, detto } = await b.passo('numero', { GITHUB_RUN_NUMBER: '40' });
    assert.deepEqual(uscite, { pronta: 'no' });
    assert.match(detto, /già uscita la 2/);
  });

  test('dal commit uscito, da uno dopo, e se quello uscito non è più nella storia, la versione si prepara', async () => {
    const b = banco();
    b.fondi('merge-gate: #1 via server');
    await b.esci();
    assert.equal((await b.passo('numero')).uscite.pronta, 'si');
    b.fondi('merge-gate: #2 via server');
    assert.equal((await b.passo('numero')).uscite.pronta, 'si');
    const suo = b.gh.del(TAG).assets.find((a) => a.name === SCHEDA);
    suo.dati = Buffer.from(JSON.stringify({ ...b.scheda(), commit: 'f'.repeat(40) }));
    assert.equal((await b.passo('numero')).uscite.pronta, 'si');
  });
});
