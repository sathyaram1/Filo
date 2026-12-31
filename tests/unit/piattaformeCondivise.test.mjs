// #1427 — un elenco solo delle piattaforme che servono file e pagine di chiunque: lo leggono safebrowse e i programmi
// fidati. Un secondo elenco diverge in silenzio: chi ne corregge uno lascia aperta la porta dell'altro.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const P = require('../../src/shared/piattaformeCondivise.js');
const Sito = require('../../src/shared/stessoSito.js');
const W = require('../../src/main/services/safebrowse/whitelist.js');
const SB = require('../../src/main/services/safebrowse/index.js');
const RADICE = fileURLToPath(new URL('../../', import.meta.url));
const leggi = (f) => readFileSync(join(RADICE, f), 'utf8');

test('safebrowse e i programmi fidati leggono lo stesso modulo, e stessoSito.js non tiene più un suo elenco', () => {
  assert.equal(W.hostedPlatform, P.hostedPlatform);
  assert.equal(W.hostedOwner, P.hostedOwner);
  assert.equal(W.pagePath, P.pagePath);
  assert.equal(Sito.S3, P.S3);
  assert.doesNotMatch(leggi('src/shared/stessoSito.js'), /\bCONDIVISI\w*\b/);
  for (const voce of ['archive.org', 'https://archive.org/download/x/setup.exe', 'cdn.discordapp.com', 'notion.so',
    'https://www.notion.so/pagina-0123', 'f000.backblazeb2.com', 'raw.githubusercontent.com', 'mozilla.org']) {
    assert.equal(Sito.condiviso(voce), P.condiviso(voce), voce);
  }
});

test('nessun altro file scrive un elenco di piattaforme ospitanti', () => {
  const trovati = [];
  const giro = (dir) => {
    for (const nome of readdirSync(dir)) {
      const p = join(dir, nome);
      if (statSync(p).isDirectory()) { giro(p); continue; }
      if (!/\.m?js$/.test(nome)) continue;
      const rel = relative(RADICE, p).split('\\').join('/');
      if (rel === 'src/shared/piattaformeCondivise.js') continue;
      const testo = readFileSync(p, 'utf8');
      if (/\b(HOSTED|CONDIVISI(_HOST|_FORMA)?)\s*=/.test(testo) || /\bplatform:\s*['"]/.test(testo)) trovati.push(rel);
    }
  };
  giro(join(RADICE, 'src'));
  assert.deepEqual(trovati, []);
});

test('il modulo si carica prima di stessoSito, nel main e nella pagina Sicurezza', () => {
  const ordine = (testo, a, b) => testo.indexOf(a) >= 0 && testo.indexOf(a) < testo.indexOf(b);
  assert.ok(ordine(leggi('src/main/services/loader.js'), "'piattaformeCondivise.js'", "'stessoSito.js'"));
  assert.ok(ordine(leggi('src/pages/security/security.html'), 'shared/piattaformeCondivise.js', 'shared/stessoSito.js'));
});

test('safebrowse vede anche gli allegati di Discord, Backblaze, Drive e i file dei repository di Hugging Face', () => {
  for (const [url, piattaforma, proprietario] of [
    ['https://cdn.discordapp.com/attachments/111/222/login.html', 'Discord', '/attachments/111/222'],
    ['https://media.discordapp.net/attachments/111/222/foto.png', 'Discord', '/attachments/111/222'],
    ['https://f000.backblazeb2.com/file/secchio/login.html', 'Backblaze B2', '/file/secchio'],
    ['https://s3.us-west-004.backblazeb2.com/secchio/login.html', 'Backblaze B2', '/secchio'],
    ['https://drive.usercontent.google.com/download?id=1abc&export=download', 'Google Drive', '/download?id=1abc'],
    ['https://huggingface.co/qualcuno/repo/resolve/main/login.html', 'Hugging Face', '/qualcuno/repo'],
    ['https://huggingface.co/datasets/qualcuno/repo/raw/main/login.html', 'Hugging Face', '/datasets/qualcuno/repo'],
    ['https://cdn-lfs.huggingface.co/repos/ab/cd/0123?download=true', 'Hugging Face', ''],
    ['https://archive.org/download/pacco/login.html', 'archive.org', '/download/pacco'],
  ]) {
    const u = new URL(url);
    const percorso = P.pagePath(u.hostname, url);
    assert.equal(W.hostedPlatform(u.hostname, percorso), piattaforma, url);
    assert.equal(W.hostedOwner(u.hostname, percorso), proprietario, url);
    const v = SB.evaluate(url, { hasPassword: true }, {});
    assert.equal(v.whitelisted, false, url);
    assert.ok(v.hosted, url);
  }
  // Due utenti della stessa piattaforma hanno due verdetti, non uno.
  assert.equal(SB.ownerOf('https://huggingface.co/alice/repo/resolve/main/x.html'), 'huggingface.co/alice/repo');
  assert.equal(SB.ownerOf('https://huggingface.co/bob/repo/resolve/main/x.html'), 'huggingface.co/bob/repo');
  assert.equal(SB.ownerOf('https://cdn.discordapp.com/attachments/111/222/x.png'), 'cdn.discordapp.com/attachments/111/222');
  // Le pagine della piattaforma stessa restano sue: la pagina di un modello, l'accesso, la home.
  for (const url of ['https://huggingface.co/qualcuno/repo', 'https://huggingface.co/login', 'https://discord.com/app',
    'https://www.backblaze.com/', 'https://googleusercontent.com/', 'https://cdn-lfs.huggingface.co/']) {
    const u = new URL(url);
    assert.equal(W.hostedPlatform(u.hostname, u.pathname), null, url);
  }
  assert.equal(SB.evaluate('https://googleusercontent.com/', {}, {}).level, 'safe');
});

test('i siti che contano solo per i programmi lanciati non cambiano il giudizio sulle pagine', () => {
  for (const [url, autore] of [['https://github.com/Tizio/p', 'github.com/tizio'], ['https://bit.ly/Uno', 'bit.ly/Uno'],
    ['https://www.dropbox.com/s/uno/i.sh', 'www.dropbox.com/s/uno/i.sh'], ['https://sourceforge.net/projects/uno/files', 'sourceforge.net/projects/uno']]) {
    const u = new URL(url);
    assert.equal(P.autoreDelFile(u.hostname, u.pathname, u.search), autore, url);
    assert.equal(W.hostedPlatform(u.hostname, u.pathname), null, url);
    assert.equal(P.condiviso(url), false, url);
  }
  assert.equal(P.autoreDelFile('sito.example', '/x'), null);
});
