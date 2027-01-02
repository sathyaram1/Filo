// #4487 — un elenco solo dei tipi che Filo apre (src/shared/tipiDiFile.js): ciò che apre si trova in «Apri con», ciò che
// offre lo apre, e Windows, Mac e Linux ricevono gli stessi tipi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const shared = (f) => require(join(ROOT, 'src', 'shared', f));
for (const f of ['linguaggiCodice.js', 'tipiDiFile.js', 'foglioLettura.js', 'lettoreAudio.js', 'lettoreVideo.js', 'nomiFile.js']) shared(f);
const T = globalThis.SN_TIPI_DI_FILE;
const F = require(join(ROOT, 'src', 'main', 'services', 'fileDelComputer.js'));
const { build } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));

test('ogni tipo che Filo sa mostrare è offerto al sistema, e ogni tipo offerto si apre', () => {
  const g = globalThis;
  const apre = new Set([
    ...F.VISIBILI, ...F.CONTENITORI, ...g.SN_FOGLIO_LETTURA.ESTENSIONI, ...g.SN_LETTORE_AUDIO.ESTENSIONI, ...g.SN_LETTORE_VIDEO.ESTENSIONI,
    ...[...g.SN_NOMI_FILE.SCRITTI].map((e) => e.slice(1)), ...Object.values(g.SN_LINGUAGGI_CODICE.LINGUE).flatMap((l) => l.ext),
  ]);
  for (const e of T.MAI_OFFERTI) assert.ok(apre.delete(e), `.${e} è un'eccezione di un tipo che Filo non apre`);
  const offerti = new Set(T.ESTENSIONI);
  assert.deepEqual([...apre].filter((e) => !offerti.has(e)), [], 'si aprono in Filo e in «Apri con» Filo non c\'è: vanno in tipiDiFile.js');
  assert.deepEqual([...offerti].filter((e) => !apre.has(e)), [], 'Filo si offre e poi non li apre');
});

test('le ricette di Mac e Linux portano l\'elenco, come alternativa: installato, Filo non si prende il doppio clic di nessuno', () => {
  assert.deepEqual(build.mac.extendInfo.CFBundleDocumentTypes, JSON.parse(JSON.stringify(T.perMac())));
  assert.ok(build.mac.extendInfo.CFBundleDocumentTypes.every((t) => t.LSHandlerRank === 'Alternate'));
  assert.deepEqual(build.linux.mimeTypes, T.perLinux());
  assert.ok(!build.fileAssociations && !build.nsis.fileAssociations);
});

test('ogni famiglia ha il suo file d\'icona nel pacchetto di Windows, e disinstallando se ne va', () => {
  assert.deepEqual(build.win.extraResources, [{ from: 'assets/icons/tipi', to: 'icone-tipi' }]);
  const disinstalla = readFileSync(join(ROOT, 'build', 'installer.nsh'), 'utf8');
  for (const f of T.FAMIGLIE) {
    assert.ok(existsSync(join(ROOT, 'assets', 'icons', 'tipi', `${f.id}.ico`)), f.id);
    assert.ok(disinstalla.includes(`DeleteRegKey HKCU "Software\\Classes\\${f.progid}"`), `${f.progid} resta in «Apri con» dopo la disinstallazione`);
  }
});
