// #4487, giro 2, rilievo 1: «apri i .md con Filo» dà a Filo i .md e lascia il codice al suo editor.
import { test, expect, chiudiApp } from '../../fixtures/electron.mjs';
import { casa, avvia, registra, doppioClic, manca } from '../../helpers/casaLinux.mjs';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

test.beforeEach(() => { test.skip(!!manca(), manca()); });

test('r1: chiesti a parole i .md, il doppio clic su Python e JavaScript resta all\'editor di prima', async () => {
  const c = casa();
  const voci = join(c.dir, 'sys', 'applications');
  writeFileSync(join(voci, 'code.desktop'), `[Desktop Entry]\nType=Application\nName=VS Code\nExec="${join(c.dir, 'gedit')}" %F\nMimeType=text/x-python;text/javascript;application/json;text/markdown;\n`);
  execFileSync('update-desktop-database', [voci]);
  const app = await avvia(c);
  try {
    await registra(app);
    expect(c.predefinito('text/x-python')).toBe('code.desktop');
    expect((await doppioClic(app, 'daParole', ['testi'], 'scegli', ['md'])).ok).toBe(true);
    expect(c.predefinito('text/markdown')).toMatch(/filo/i);
    expect([c.predefinito('text/x-python'), c.predefinito('text/javascript'), c.predefinito('application/json')]).toEqual(['code.desktop', 'code.desktop', 'code.desktop']);
  } finally { await chiudiApp(app); }
});
