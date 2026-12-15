// #1067, #1540 — Il pacchetto esce con le protezioni dell'eseguibile accese (cookie cifrati, niente Node da riga di
// comando, archivio verificato), scritte in after-pack prima della firma del Mac e del lanciatore di Linux, rilette
// prima della pubblicazione. Un pacchetto senza l'impronta dell'archivio non esce: Filo non partirebbe.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { pacchettoFinto, filiDi, asarFinto } from '../helpers/pacchettoFinto.mjs';

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, '..', '..');
const P = require('../../scripts/lib/fusibili-pacchetto.js');
const { FILA, eseguibileFaDaNode } = require('../../src/main/fusibiliDelPacchetto.js');
const { default: smistatore } = require('../../scripts/after-pack.js');

// Il filo atteso dopo after-pack su un filo tutto acceso: i posti non nominati restano com'erano.
const attesa = () => {
  const filo = '111111111'.split('');
  for (const [nome, acceso] of Object.entries(FILA)) filo[P.POSTI[nome]] = acceso ? '1' : '0';
  return filo.join('');
};

test('le protezioni decise per il pacchetto (#1067, decisione D17): cookie cifrati, niente Node da fuori, archivio verificato', () => {
  const { RunAsNode, ...resto } = FILA;
  assert.deepEqual(resto, {
    EnableCookieEncryption: true,
    EnableNodeOptionsEnvironmentVariable: false,
    EnableNodeCliInspectArguments: false,
    EnableEmbeddedAsarIntegrityValidation: true,
    OnlyLoadAppFromAsar: true,
    GrantFileProtocolExtraPrivileges: false,
  });
  // RunAsNode aspetta la scelta dell'owner (#1860): chi usa l'eseguibile come Node segue il valore, qualunque sia.
  assert.equal(typeof RunAsNode, 'boolean');
  assert.equal(eseguibileFaDaNode(true), RunAsNode, 'nel pacchetto l\'eseguibile fa da Node solo col fusibile acceso');
  assert.equal(eseguibileFaDaNode(false), true, 'dai sorgenti il motore di Electron fa sempre da Node');
  const video = readFileSync(join(ROOT, 'src', 'main', 'services', 'salvaVideoStreaming.js'), 'utf8');
  assert.match(video, /eseguibileFaDaNode\(/, 'yt-dlp riceve l\'eseguibile come motore JavaScript senza chiedere al fusibile');
  assert.match(video, /nodo: comandoDiProva\(\) \|\| !faDaNode\(\) \? '' : process\.execPath/);
});

test('i posti dei fusibili sono quelli di @electron/fuses', async () => {
  const { FuseV1Options } = await import('@electron/fuses');
  for (const [nome, posto] of Object.entries(P.POSTI)) assert.equal(FuseV1Options[nome], posto, nome);
  for (const nome of Object.keys(FILA)) assert.notEqual(FuseV1Options[nome], undefined, `@electron/fuses non conosce ${nome}`);
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.match(pkg.devDependencies['@electron/fuses'] || '', /^\d+\.\d+\.\d+$/, '@electron/fuses a versione fissata');
});

test('after-pack scrive la fila in ogni filo, su ogni sistema, prima della firma del Mac e del lanciatore di Linux', async () => {
  const dir = cartellaTemporanea('fusibili-pacchetto-');
  try {
    for (const sistema of ['win32', 'darwin', 'linux']) {
      const { context, filo } = pacchettoFinto(join(dir, sistema), sistema);
      await P.afterPack(context);
      const attesi = sistema === 'darwin' ? [attesa(), attesa()] : [attesa()];
      assert.deepEqual(filiDi(filo), attesi, sistema);
      assert.deepEqual(P.difformi(sistema === 'darwin' ? join(dir, sistema, 'Filo.app') : filo), [], sistema);
    }
    const testo = readFileSync(join(ROOT, 'scripts', 'after-pack.js'), 'utf8');
    assert.match(testo, /require\('\.\/lib\/fusibili-pacchetto'\)/);
    const chiamate = ['fusibili.afterPack', 'mac.default', 'linux.default'].map((c) => testo.indexOf(c));
    assert.ok(chiamate.every((i) => i > 0) && chiamate[0] < chiamate[1] && chiamate[0] < chiamate[2],
      'i fusibili vanno prima della firma del Mac e del lanciatore di Linux');
  } finally { togliCartella(dir); }
});

test('lo smistatore di after-pack porta la fila anche nel pacchetto per Linux, dietro il lanciatore', async () => {
  const dir = cartellaTemporanea('fusibili-pacchetto-');
  try {
    const { context } = pacchettoFinto(dir, 'linux');
    await smistatore(context);
    assert.ok(existsSync(join(dir, 'filo-bin')), 'il lanciatore non ha spostato il programma');
    assert.deepEqual(filiDi(join(dir, 'filo-bin')), [attesa()]);
  } finally { togliCartella(dir); }
});

test('senza l\'impronta dell\'archivio, o con una sbagliata, il pacchetto non esce e il binario resta com\'era', async () => {
  const dir = cartellaTemporanea('fusibili-pacchetto-');
  try {
    for (const sistema of ['win32', 'darwin']) {
      for (const impronta of ['assente', 'sbagliata']) {
        const { context, filo } = pacchettoFinto(join(dir, `${sistema}-${impronta}`), sistema, { impronta });
        await assert.rejects(() => P.afterPack(context), /Filo non partirebbe/, `${sistema}, impronta ${impronta}`);
        assert.ok(filiDi(filo).every((f) => f === '111111111'), 'il filo è stato toccato prima del controllo');
      }
    }
  } finally { togliCartella(dir); }
});

test('le copie intermedie del Mac universale restano identiche: la fusione le pretende uguali', async () => {
  const dir = cartellaTemporanea('fusibili-pacchetto-');
  try {
    for (const copia of ['mac-universal--x64-temp', 'mac-universal--arm64-temp']) {
      const { context, filo } = pacchettoFinto(join(dir, copia), 'darwin', { impronta: 'assente' });
      await P.afterPack(context);
      assert.deepEqual(filiDi(filo), ['111111111', '111111111'], copia);
    }
  } finally { togliCartella(dir); }
});

test('l\'impronta è quella che calcola electron-builder: SHA-256 dell\'intestazione dell\'archivio', async () => {
  const dir = cartellaTemporanea('fusibili-pacchetto-');
  try {
    const file = asarFinto(join(dir, 'app.asar'));
    const { getRawHeader } = require('@electron/asar');
    const attesa = createHash('sha256').update(getRawHeader(file).headerString).digest('hex');
    assert.equal(P.improntaAsar(file), attesa);
  } finally { togliCartella(dir); }
});

test('il controllo della pubblicazione legge ogni filo e ferma un pacchetto diverso dall\'atteso', async () => {
  const { controllaPacchetto } = await import('../../scripts/controlla-fusibili.mjs');
  const dir = cartellaTemporanea('fusibili-pacchetto-');
  const pkg = { name: 'filo', build: { productName: 'Filo' } };
  try {
    for (const sistema of ['win32', 'darwin', 'linux']) {
      const cartella = join(dir, sistema);
      const { context } = pacchettoFinto(cartella, sistema);
      assert.ok(controllaPacchetto({ sistema, cartella, pkg }).difformi.length > 0, `${sistema}: un pacchetto senza protezioni passa`);
      await P.afterPack(context);
      const esito = controllaPacchetto({ sistema, cartella, pkg });
      assert.deepEqual(esito.difformi, [], sistema);
      assert.equal(esito.impronta, null, sistema);
    }
    const cli = (...a) => spawnSync(process.execPath, [join(ROOT, 'scripts', 'controlla-fusibili.mjs'), ...a], { encoding: 'utf8' });
    assert.equal(cli('win32', join(dir, 'win32')).status, 0);
    const { filo } = pacchettoFinto(join(dir, 'grezzo'), 'win32');
    const rosso = cli('win32', join(dir, 'grezzo'));
    assert.equal(rosso.status, 1, 'un exe senza protezioni non ferma la pubblicazione');
    assert.match(rosso.stdout, /::error::fusibile diverso dall'atteso, EnableCookieEncryption|::error::fusibile diverso dall'atteso, EnableNodeOptions/);
    assert.ok(filo);
    assert.equal(cli('linux', join(dir, 'non-esiste')).status, 1, 'un pacchetto che non c\'è non passa per buono');
  } finally { togliCartella(dir); }
});

test('la pubblicazione rilegge le protezioni su Windows prima di pubblicare, e su Mac e Linux dopo la costruzione', () => {
  const wf = readFileSync(join(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
  const lavoro = (nome) => {
    const da = wf.search(new RegExp(`^\\s{2}${nome}:`, 'm'));
    const dopo = wf.slice(da + 1);
    const fine = dopo.search(/^\s{2}[a-z][\w-]*:\s*$/m);
    return fine === -1 ? dopo : dopo.slice(0, fine);
  };
  const win = wf.indexOf('node scripts/controlla-fusibili.mjs win32 dist/win-unpacked');
  assert.ok(win > 0, 'la pubblicazione non rilegge le protezioni dell\'exe');
  assert.ok(win > wf.indexOf('run: npm run release\n') && win < wf.indexOf('- name: Pubblica la release (da bozza a pubblicata)'),
    'il controllo dell\'exe va dopo la costruzione e prima di rendere pubblica la bozza');
  for (const [nome, sistema, cartella, comando] of [['release-mac', 'darwin', 'dist/mac-universal', 'npm run release:mac'], ['release-linux', 'linux', 'dist/linux-unpacked', 'npm run release:linux']]) {
    const testo = lavoro(nome);
    const i = testo.indexOf(`node scripts/controlla-fusibili.mjs ${sistema} ${cartella}`);
    assert.ok(i > testo.indexOf(comando), `${nome}: le protezioni non si rileggono dopo la costruzione`);
    const passo = testo.slice(testo.lastIndexOf('- name:', i), i);
    assert.match(passo, /\bid: fusibili\b/, `${nome}: senza id l'allarme non sa dire quale passo si è fermato`);
  }
});
