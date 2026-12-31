// #2871 — Filo fra i programmi di Windows che aprono pagine, PDF e immagini (src/main/aperturaDalSistema.js): cosa si
// scrive nel registro, che il predefinito resta quello dell'utente, e quali file dati dal sistema vanno in una scheda.
// Il cammino nell'app: tests/apri-con-filo.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const Module = require('node:module');
const caricaVero = Module._load;
const aperti = [];
Module._load = function (req, ...resto) {
  if (req === 'electron') return { app: { isPackaged: true }, shell: { openExternal: async (u) => { aperti.push(u); } } };
  return caricaVero.call(this, req, ...resto);
};
const Apertura = require(join(ROOT, 'src', 'main', 'aperturaDalSistema.js'));
const FileDelComputer = require(join(ROOT, 'src', 'main', 'services', 'fileDelComputer.js'));

const EXE = 'C:\\Users\\agenti AI\\AppData\\Local\\Programs\\Filo\\Filo.exe';
const reg = (ext = ['html', 'htm', 'pdf']) => Apertura.regWindows({ eseguibile: EXE, ext });

test('il ProgID apre il file con Filo: eseguibile fra virgolette, barre raddoppiate, il file come argomento a sé', () => {
  const r = reg();
  assert.ok(r.startsWith('Windows Registry Editor Version 5.00\r\n'));
  assert.ok(r.includes('[HKEY_CURRENT_USER\\Software\\Classes\\Filo.Pagina\\shell\\open\\command]\r\n'
    + '@="\\"C:\\\\Users\\\\agenti AI\\\\AppData\\\\Local\\\\Programs\\\\Filo\\\\Filo.exe\\" \\"%1\\""'), r);
  // In sviluppo il punto d'ingresso di Filo viene prima del file.
  const dev = Apertura.regWindows({ eseguibile: 'C:\\e\\electron.exe', argomenti: ['C:\\Filo'], ext: ['html'] });
  assert.ok(dev.includes('@="\\"C:\\\\e\\\\electron.exe\\" \\"C:\\\\Filo\\" \\"%1\\""'), dev);
});

test('Filo si offre per ogni tipo in «Apri con» e nelle App predefinite, senza togliere il predefinito di nessuno', () => {
  const r = reg();
  for (const e of ['html', 'htm', 'pdf']) {
    assert.ok(r.includes(`[HKEY_CURRENT_USER\\Software\\Classes\\.${e}\\OpenWithProgids]\r\n"Filo.Pagina"=hex(0):`), e);
    assert.ok(r.includes(`".${e}"="Filo.Pagina"`), e);
    // Il valore predefinito di .ext è la scelta di chi c'era prima: non si scrive.
    assert.ok(!r.includes(`[HKEY_CURRENT_USER\\Software\\Classes\\.${e}]`), e);
  }
  assert.ok(r.includes('[HKEY_CURRENT_USER\\Software\\Clients\\StartMenuInternet\\Filo\\Capabilities\\FileAssociations]'));
  assert.ok(r.includes('[HKEY_CURRENT_USER\\Software\\RegisteredApplications]\r\n"Filo"="Software\\\\Clients\\\\StartMenuInternet\\\\Filo\\\\Capabilities"'));
  assert.ok(r.includes('"ApplicationName"="Filo"'));
  assert.ok(!/UserChoice|URLAssociations/.test(r), 'niente scelta forzata, niente link: solo i file');
  // La pagina delle App predefinite che la chat apre è quella del nome registrato.
  assert.equal(Apertura.PAGINA_PREDEFINITE, 'ms-settings:defaultapps?registeredAppUser=Filo');
});

test('i tipi offerti al sistema si aprono in una scheda o nella pagina del contenuto; testo e codice dati dal sistema vanno nel lettore', () => {
  assert.ok(FileDelComputer.OFFERTI_AL_SISTEMA.includes('html') && FileDelComputer.OFFERTI_AL_SISTEMA.includes('htm'));
  require(join(ROOT, 'src', 'shared', 'foglioLettura.js'));
  const siApre = (p) => FileDelComputer.daSistemaInScheda(p) || globalThis.SN_FOGLIO_LETTURA.eFoglio(p);
  const contenitori = ['zip', '7z', 'rar', 'p7m'];
  for (const e of contenitori) assert.ok(FileDelComputer.OFFERTI_AL_SISTEMA.includes(e), e);
  for (const e of FileDelComputer.OFFERTI_AL_SISTEMA.filter((x) => !contenitori.includes(x))) assert.ok(siApre(`C:\\x\\pagina.${e}`), e);
  assert.ok(FileDelComputer.daSistemaInScheda('/home/a/Pagina.HTM'), 'maiuscole');
  for (const p of ['/a/b.js', '/a/b.py', '/a/note.txt', '/a/dati.json', '/a/c.xml', '/a/senza', '/a/doc.doc']) {
    assert.equal(FileDelComputer.daSistemaInScheda(p), false, p);
  }
});

test('fuori da Windows la chat non apre niente e dice dove si sceglie; il registro non si tocca', async () => {
  for (const piattaforma of ['darwin', 'linux']) {
    const r = await Apertura.portaAllaScelta({ piattaforma });
    assert.equal(r.ok, false);
    assert.equal(r.frase, Apertura.FRASI[piattaforma]);
  }
  assert.deepEqual(aperti, []);
  assert.deepEqual((await Apertura.sincronizza({ piattaforma: 'linux' })).motivo, 'piattaforma');
  assert.equal(Apertura.registro.length, 0);
});
