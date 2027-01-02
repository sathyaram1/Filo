// #1435 — Filo programma predefinito per i file di codice (src/main/associazioniCodice.js): i tre sistemi, il ritorno ai
// programmi di prima, la scelta spenta che non tocca niente, la ricetta del Mac allineata all'elenco unico. Il formato
// dei byte di un file aperto (src/main/services/fileCodiceFormato.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const Module = require('node:module');
const caricaVero = Module._load;
const archivio = {};
const cambi = [];
Module._load = function (req, ...resto) {
  if (req === 'electron') return { app: { isPackaged: true }, BrowserWindow: { getAllWindows: () => [] } };
  return caricaVero.call(this, req, ...resto);
};
require(join(ROOT, 'src', 'shared', 'linguaggiCodice.js'));
const storagePath = require.resolve(join(ROOT, 'src', 'main', 'shim', 'storage.js'));
require.cache[storagePath] = {
  id: storagePath, filename: storagePath, loaded: true,
  exports: {
    get: async (k) => Object.fromEntries(k.map((x) => [x, archivio[x]])),
    set: async (o) => { Object.assign(archivio, o); },
    onChanged: (fn) => cambi.push(fn),
  },
};
const A = require(join(ROOT, 'src', 'main', 'associazioniCodice.js'));
const F = require(join(ROOT, 'src', 'main', 'services', 'fileCodiceFormato.js'));
const L = globalThis.SN_LINGUAGGI_CODICE;

const ctx = { eseguibile: 'C:\\Users\\agenti AI\\AppData\\Local\\Programs\\Filo\\Filo.exe', argomenti: [], temp: 'C:\\Temp', casa: '/home/u', precedenti: {} };

test('Windows: acceso registra la classe di Filo sotto HKCU, coi tipi e il comando che apre il file', () => {
  const p = A.piano('win32', true, ctx);
  assert.deepEqual(p.passi.map((x) => x.tipo), ['scrivi', 'esegui', 'togli']);
  assert.deepEqual(p.passi[1].args.slice(0, 1), ['import']);
  const reg = p.passi[0].contenuto;
  assert.match(reg, /^Windows Registry Editor Version 5\.00/);
  assert.match(reg, /\[HKEY_CURRENT_USER\\Software\\Classes\\Filo\.Codice\\shell\\open\\command\]\r\n@="\\"C:\\\\Users\\\\agenti AI\\\\AppData\\\\Local\\\\Programs\\\\Filo\\\\Filo\.exe\\" \\"%1\\""/);
  assert.match(reg, /\[HKEY_CURRENT_USER\\Software\\Classes\\\.py\]\r\n@="Filo\.Codice"/);
  assert.match(reg, /\[HKEY_CURRENT_USER\\Software\\Classes\\\.js\\OpenWithProgids\]\r\n"Filo\.Codice"=hex\(0\):/);
  assert.doesNotMatch(reg, /HKEY_LOCAL_MACHINE/, 'niente fuori dall\'utente');
  assert.doesNotMatch(reg, /Classes\\\.(bat|cmd|html|txt)\]/, 'un .bat si esegue col doppio clic, una pagina la apre il browser');
});

test('Windows: spento rimette il programma di prima dove c\'era, e Filo resta in «Apri con»', () => {
  const reg = A.piano('win32', false, { ...ctx, precedenti: { py: 'Python.File', js: null } }).passi[0].contenuto;
  assert.doesNotMatch(reg, /\[-|OpenWithProgids/, 'l\'offerta non dipende dalla scelta');
  assert.match(reg, /\[HKEY_CURRENT_USER\\Software\\Classes\\\.py\]\r\n@="Python\.File"/);
  assert.match(reg, /\[HKEY_CURRENT_USER\\Software\\Classes\\\.js\]\r\n@=-/);
  assert.match(reg, /\[HKEY_CURRENT_USER\\Software\\Classes\\\.js\\OpenWithProgids\]\r\n"Filo\.Codice"=-/);
  assert.doesNotMatch(reg, /@="Filo\.Codice"/);
  assert.equal(A.leggiRegQuery('\r\nHKEY_CURRENT_USER\\Software\\Classes\\.py\r\n    (Predefinito)    REG_SZ    Python.File\r\n'), 'Python.File');
  assert.equal(A.leggiRegQuery('    (Default)    REG_SZ    Filo.Codice'), null, 'il valore di Filo non è un programma di prima');
});

test('Linux: una voce .desktop nascosta col percorso protetto, e xdg-mime per i tipi', () => {
  const p = A.piano('linux', true, { ...ctx, eseguibile: '/home/u/Scaricati/Filo $1 "x".AppImage' });
  const voce = p.passi[0];
  assert.equal(voce.percorso, join('/home/u', '.local', 'share', 'applications', 'filo-codice.desktop'));
  assert.match(voce.contenuto, /^Exec="\/home\/u\/Scaricati\/Filo \\\$1 \\"x\\"\.AppImage" %F$/m);
  assert.match(voce.contenuto, /^NoDisplay=true$/m);
  assert.match(voce.contenuto, /^MimeType=.*text\/x-python;.*$/m);
  assert.deepEqual(p.passi[1].args.slice(0, 2), ['default', 'filo-codice.desktop']);
  assert.ok(p.passi[1].args.includes('application/json'));
});

test('Linux: spento rimette i programmi di prima, pulisce mimeapps.list e toglie la voce', () => {
  const p = A.piano('linux', false, { ...ctx, precedenti: { 'text/x-python': 'org.gnome.TextEditor.desktop', 'application/json': 'code.desktop' } });
  const tipi = p.passi.map((x) => x.tipo);
  assert.deepEqual(tipi.slice(-3), ['pulisci', 'togli', 'esegui']);
  const rimessi = p.passi.filter((x) => x.tipo === 'esegui' && x.file === 'xdg-mime');
  assert.deepEqual(rimessi.map((x) => x.args.slice(0, 3)).sort(), [['default', 'code.desktop', 'application/json'], ['default', 'org.gnome.TextEditor.desktop', 'text/x-python']]);
  const lista = '[Default Applications]\ntext/x-python=filo-codice.desktop;\napplication/json=filo-codice.desktop;code.desktop;\n# nota\n';
  assert.equal(A.pulisciMimeapps(lista), '[Default Applications]\napplication/json=code.desktop;\n# nota\n');
});

test('Mac: LaunchServices per ogni tipo, e allo spegnimento il programma di prima', () => {
  const su = A.piano('darwin', true, ctx).passi[0];
  assert.equal(su.file, 'osascript');
  assert.deepEqual(su.args.slice(0, 2), ['-l', 'JavaScript']);
  assert.match(su.args[3], /LSSetDefaultRoleHandlerForContentType/);
  assert.match(su.args[3], /"u":"public\.python-script","a":"ai\.filo\.desktop"/);
  const giu = A.piano('darwin', false, { ...ctx, precedenti: { 'public.python-script': 'com.microsoft.VSCode' } }).passi[0];
  assert.match(giu.args[3], /"u":"public\.python-script","a":"com\.microsoft\.VSCode"/);
  assert.doesNotMatch(giu.args[3], /"a":"ai\.filo\.desktop"/);
});

test('la ricetta del Mac dichiara gli stessi tipi dell\'elenco unico, come programma alternativo e mai predefinito', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const tipiDoc = pkg.build.mac.extendInfo.CFBundleDocumentTypes;
  const a = L.associazioni({ csv: true, log: true, txt: true });
  assert.ok(tipiDoc.every((t) => t.LSHandlerRank === 'Alternate'), 'installato, Filo non si prende nessun tipo da solo');
  const codice = tipiDoc.filter((t) => t.CFBundleTypeName.startsWith('Codice'));
  assert.deepEqual(codice.flatMap((t) => t.LSItemContentTypes || []).sort(), a.uti.slice().sort());
  assert.deepEqual(codice.flatMap((t) => t.CFBundleTypeExtensions || []).sort(), a.ext.slice().sort());
  const { OFFERTI_AL_SISTEMA } = require('../../src/main/services/fileDelComputer.js');
  const archivi = tipiDoc.filter((t) => t.CFBundleTypeName === 'Archivio').flatMap((t) => t.CFBundleTypeExtensions);
  assert.ok(archivi.includes('zip') && archivi.every((e) => OFFERTI_AL_SISTEMA.includes(e)));
  assert.ok(!(pkg.build.nsis && pkg.build.nsis.fileAssociations) && !pkg.build.fileAssociations,
    'l\'installatore non associa niente: lo fa la scelta in Preferenze');
  require(join(ROOT, 'src', 'shared', 'lettoreAudio.js'));
  const audio = tipiDoc.filter((t) => t.CFBundleTypeName.startsWith('Audio'));
  assert.deepEqual(audio.flatMap((t) => t.CFBundleTypeExtensions || []).sort(), [...globalThis.SN_LETTORE_AUDIO.ESTENSIONI].sort(),
    'gli audio che il Mac offre a Filo sono quelli che il lettore apre');
});

test('con la scelta spenta e mai accesa il sistema non si tocca; accesa e poi spenta, sì', async () => {
  const prima = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  try {
    A.registro.length = 0;
    assert.deepEqual(await A.sincronizza({ editorCodice: { predefinito: false } }), { ok: true, fatto: false });
    assert.equal(A.registro.length, 0);
    assert.equal(archivio[A.CHIAVE], undefined);
    await A.sincronizza({ editorCodice: { predefinito: true } });
    assert.equal(A.registro.length, 1);
    assert.equal(A.registro[0].acceso, true);
    assert.equal(archivio[A.CHIAVE].acceso, true);
    assert.deepEqual(await A.sincronizza({ editorCodice: { predefinito: true } }), { ok: true, fatto: false }, 'già fatto, niente di nuovo');
    await A.sincronizza({ editorCodice: { predefinito: false } });
    assert.equal(A.registro.length, 2);
    assert.equal(A.registro[1].acceso, false);
    assert.deepEqual(archivio[A.CHIAVE], { acceso: false });
  } finally { process.env.NODE_ENV = prima; }
});

// #3493 — un tipo tolto deve tornare al programma di prima: si rimettono tutti e si riprendono quelli scelti.
test('cambiando i tipi scelti il sistema torna ai programmi di prima e poi riceve i nuovi; i .bat mai', async () => {
  const prima = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  try {
    delete archivio[A.CHIAVE];
    A.registro.length = 0;
    await A.sincronizza({ editorCodice: { predefinito: true, md: true, json: true } });
    await A.sincronizza({ editorCodice: { predefinito: true, md: false, json: true, txt: true } });
    assert.deepEqual(A.registro.map((r) => r.acceso), [true, false, true]);
    const { ext } = archivio[A.CHIAVE].tipi;
    assert.ok(ext.includes('txt') && ext.includes('json') && ext.includes('js'));
    assert.ok(!ext.includes('md') && !ext.includes('csv') && !ext.includes('bat') && !ext.includes('cmd'));
  } finally { process.env.NODE_ENV = prima; }
});

test('i byte del file tornano uguali: BOM, a capo di Windows, latin1, UTF-16', () => {
  const casi = [
    Buffer.from('const a = 1;\nconst b = "è";\n', 'utf8'),
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('uno\r\ndue\r\n', 'utf8')]),
    Buffer.from('caf\xe9\r\n', 'latin1'),
    Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('x = 1\r\n', 'utf16le')]),
  ];
  for (const b of casi) {
    const d = F.decodifica(b);
    assert.ok(d.ok);
    assert.ok(!d.testo.includes('\r'), 'la pagina vede solo \\n');
    assert.ok(F.codifica(d.testo, d.formato).buffer.equals(b), `ritorno identico per ${JSON.stringify(d.formato)}`);
  }
  assert.equal(F.decodifica(Buffer.from('caf\xe9', 'latin1')).testo, 'café');
  const lat = F.decodifica(Buffer.from('a\xe9', 'latin1'));
  assert.deepEqual([...F.codifica('é€', lat.formato).buffer], [0xe9, 0x80], 'l\'euro di Windows ci sta, e il file resta suo');
  const conEmoji = F.codifica('a🙂', lat.formato);
  assert.equal(conEmoji.formato.codifica, 'utf8', 'un carattere che non ci sta porta il file in UTF-8, non si perde');
  assert.equal(conEmoji.buffer.toString('utf8'), 'a🙂');
  // Un file con a capo di due specie cambia solo nella riga toccata.
  const misto = Buffer.from('uno\r\ndue\ntre\r\nquattro\r\n');
  const m = F.decodifica(misto);
  assert.equal(F.codifica(m.testo.replace('tre', '3'), m.formato, misto).buffer.toString(), 'uno\r\ndue\n3\r\nquattro\r\n');
  assert.deepEqual(F.decodifica(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 1])), { ok: false, motivo: 'binario' });
});
