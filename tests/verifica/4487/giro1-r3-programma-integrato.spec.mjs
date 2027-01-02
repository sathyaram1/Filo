import { test, expect } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { casa, avvia, davvero, predefinito, offerti, voce, manca, chiudiApp, A, D } from './casaLinux.mjs';

// Chi integra i programmi a file solo scrive la voce del pacchetto, coi suoi tipi.
function integra(c) {
  const a = join(c.dir, '.local/share/applications');
  mkdirSync(a, { recursive: true });
  const { build } = JSON.parse(readFileSync('package.json', 'utf8'));
  writeFileSync(join(a, 'appimagekit_abc123-Filo.desktop'), voce('Filo', join(c.dir, 'Filo-Linux.AppImage'), build.linux.mimeTypes));
  c.sh('update-desktop-database', a);
}

test('r3 Linux, Filo integrato da AppImageLauncher: il doppio clic di foto e testi resta al programma di prima', async () => {
  test.skip(manca(), 'servono gio e xdg-mime');
  const c = casa();
  expect([predefinito(c, 'image/jpeg'), predefinito(c, 'text/plain')]).toEqual(['eog.desktop', 'gedit.desktop']);
  integra(c);
  const app = await avvia(c);
  try {
    await davvero(app, A, 'sincronizza');
    expect([predefinito(c, 'image/jpeg'), predefinito(c, 'text/plain')]).toEqual(['eog.desktop', 'gedit.desktop']);
  } finally { await chiudiApp(app); }
});

test('r3 Linux, Filo integrato: scelto per le foto, in «Apri con» c\'è una volta sola', async () => {
  test.skip(manca(), 'servono gio e xdg-mime');
  const c = casa();
  integra(c);
  const app = await avvia(c);
  try {
    await davvero(app, D, 'scegli', 'foto', true);
    expect(offerti(c, 'image/jpeg').filter((v) => /filo/i.test(v))).toHaveLength(1);
  } finally { await chiudiApp(app); }
});
