// #2871, #4487 — Filo in «Apri con» di Windows e fra i suoi programmi predefiniti (src/main/aperturaDalSistema.js): cosa
// si scrive nel registro, e che la scelta di prima resta. Il nome che ne legge Windows lo prova scriptPowerShell.test.mjs;
// il cammino nell'app, tests/apri-con-filo.spec.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const Module = require('node:module');
const caricaVero = Module._load;
Module._load = function (req, ...resto) {
  if (req === 'electron') return { app: { isPackaged: true }, shell: {} };
  return caricaVero.call(this, req, ...resto);
};
const Apertura = require(join(ROOT, 'src', 'main', 'aperturaDalSistema.js'));
const Windows = require(join(ROOT, 'src', 'main', 'services', 'programmiWindows.js'));
const Doppio = require(join(ROOT, 'src', 'main', 'services', 'doppioClic.js'));

const EXE = 'C:\\Users\\agenti AI\\AppData\\Local\\Programs\\Filo\\Filo.exe';
const CLASSI = '[HKEY_CURRENT_USER\\Software\\Classes';
const reg = (extra) => Apertura.regWindows({ eseguibile: EXE, impacchettato: true, icone: 'C:\\Filo\\icone-tipi', ...extra });

test('ogni classe apre il file con Filo: eseguibile fra virgolette, barre raddoppiate, il file come argomento a sé', () => {
  const r = reg();
  assert.ok(r.startsWith('Windows Registry Editor Version 5.00\r\n'));
  for (const c of ['Filo.Pagina', 'Filo.Foto', 'Filo.Pdf', 'Filo.Codice']) {
    assert.ok(r.includes(`${CLASSI}\\${c}\\shell\\open\\command]\r\n`
      + '@="\\"C:\\\\Users\\\\agenti AI\\\\AppData\\\\Local\\\\Programs\\\\Filo\\\\Filo.exe\\" \\"%1\\""'), c);
  }
  // In sviluppo il punto d'ingresso di Filo viene prima del file, e il nome di Electron non si tocca.
  const dev = Apertura.regWindows({ eseguibile: 'C:\\e\\electron.exe', argomenti: ['C:\\Filo'] });
  assert.ok(dev.includes('@="\\"C:\\\\e\\\\electron.exe\\" \\"C:\\\\Filo\\" \\"%1\\""'), dev);
  assert.ok(!dev.includes('MuiCache') && !dev.includes('Applications\\electron.exe'));
});

test('Filo si offre per le foto, i testi e il codice senza togliere il predefinito di nessuno', () => {
  const r = reg();
  for (const [e, c] of [['png', 'Filo.Foto'], ['jpg', 'Filo.Foto'], ['pdf', 'Filo.Pdf'], ['txt', 'Filo.Codice'], ['md', 'Filo.Codice'], ['json', 'Filo.Codice']]) {
    assert.ok(r.includes(`${CLASSI}\\.${e}\\OpenWithProgids]\r\n"${c}"=hex(0):`), e);
    assert.ok(r.includes(`".${e}"="${c}"`), e);
    // Il valore predefinito di .ext è la scelta di chi c'era prima: non si scrive.
    assert.ok(!r.includes(`${CLASSI}\\.${e}]`), e);
  }
  assert.ok(!/\\\.(bat|cmd)\\/.test(r), 'un .bat col doppio clic si esegue');
  assert.ok(!/UserChoice|URLAssociations/.test(r), 'niente scelta forzata, niente link: solo i file');
});

// Chi aveva scelto Filo per PDF e HTML ha la scelta legata alla classe di prima: toglierla da lì gliela farebbe perdere.
test('la scelta fatta con la classe di prima resta, e altrove Filo non compare due volte', () => {
  const r = reg({ conVecchia: ['pdf'] });
  assert.ok(r.includes(`${CLASSI}\\.pdf\\OpenWithProgids]\r\n"Filo.Pdf"=hex(0):\r\n\r\n`), 'non si tocca');
  assert.ok(r.includes(`${CLASSI}\\.png\\OpenWithProgids]\r\n"Filo.Foto"=hex(0):\r\n"Filo.Pagina"=-`));
  const scelte = Windows.daRegistro([
    '', 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.pdf\\UserChoice', '    ProgId    REG_SZ    Filo.Pagina',
    '', 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.png\\UserChoice', '    ProgId    REG_SZ    Filo.Foto',
    '', 'HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\.png\\UserChoiceLatest\\ProgId', '    ProgId    REG_SZ    AppXfoto', ''].join('\r\n'));
  assert.deepEqual(scelte, { pdf: 'Filo.Pagina', png: 'AppXfoto' });
  assert.ok(Doppio.eFilo(scelte.pdf, 'win32') && !Doppio.eFilo(scelte.png, 'win32'));
});
