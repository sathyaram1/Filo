// Il sistema Linux vero (gio, xdg-mime) in una casa finta: tre programmi, e nessuna scelta fatta.
import { argomentiScala, aspettaFinestraDelleSchede } from '../fixtures/electron.mjs';
import { electron } from './electronAlTurno.mjs';
import { cartellaTemporanea, collegaCartella } from './percorsi.mjs';
import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const voce = (nome, exec, mime) => `[Desktop Entry]\nType=Application\nName=${nome}\nExec="${exec}" %F\nTerminal=false\nMimeType=${mime.join(';')};\n`;

/** Perché il sistema vero qui non si può provare, o ''. */
export const manca = () => {
  if (process.platform !== 'linux') return 'solo Linux';
  try { execFileSync('sh', ['-c', 'command -v gio && command -v xdg-mime && command -v update-desktop-database && test -d /usr/share/mime'], { stdio: 'ignore' }); return ''; } catch (_) { return 'servono gio, xdg-mime e update-desktop-database'; }
};

export function casa() {
  const dir = cartellaTemporanea('filo-casa-');
  const sys = join(dir, 'sys');
  mkdirSync(join(sys, 'applications'), { recursive: true });
  collegaCartella('/usr/share/mime',join(sys, 'mime'));
  const log = join(dir, 'aperti.txt');
  const programma = (n) => { const p = join(dir, n); writeFileSync(p, `#!/bin/sh\necho "${n} $@" >> "${log}"\n`); chmodSync(p, 0o755); return p; };
  writeFileSync(join(sys, 'applications', 'eog.desktop'), voce('Visore', programma('eog'), ['image/png', 'image/jpeg', 'image/gif']));
  writeFileSync(join(sys, 'applications', 'vlc.desktop'), voce('VLC', programma('vlc'), ['video/mp4', 'audio/x-wav']));
  writeFileSync(join(sys, 'applications', 'gedit.desktop'), voce('Editor di testo', programma('gedit'), ['text/plain', 'application/json']));
  execFileSync('update-desktop-database', [join(sys, 'applications')]);
  const env = { ...process.env, HOME: dir, XDG_DATA_DIRS: sys, XDG_CURRENT_DESKTOP: 'GNOME', APPIMAGE: programma('Filo-Linux.AppImage'), NODE_ENV: 'test', FILO_USER_DATA: join(dir, 'dati'), FILO_TEST_ACCOLTO: '1' };
  delete env.XDG_DATA_HOME;
  delete env.XDG_CONFIG_HOME;
  const sh = (c, ...a) => execFileSync(c, a, { env }).toString();
  return {
    dir,
    env,
    sh,
    aperti: () => { try { return readFileSync(log, 'utf8'); } catch (_) { return ''; } },
    predefinito: (m) => sh('gio', 'mime', m).split('\n')[0].split(': ')[1] || '',
    offerti: (m) => [...new Set(sh('gio', 'mime', m).split('\n').slice(1).map((r) => r.trim()).filter((r) => r.endsWith('.desktop')))],
    // Come AppImageLauncher: scrive la voce del pacchetto, coi suoi tipi.
    integra() {
      const a = join(dir, '.local', 'share', 'applications');
      mkdirSync(a, { recursive: true });
      const { build } = JSON.parse(readFileSync(join(APP_ROOT, 'package.json'), 'utf8'));
      writeFileSync(join(a, 'appimagekit_abc123-Filo.desktop'), voce('Filo', join(dir, 'Filo-Linux.AppImage'), build.linux.mimeTypes));
      sh('update-desktop-database', a);
    },
  };
}

export async function avvia(c) {
  const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: c.env });
  await aspettaFinestraDelleSchede(app);
  return app;
}

/** Una funzione di un modulo del main, come se non fosse una prova: nelle prove Filo il sistema non lo tocca. */
export const davvero = (app, file, fn, ...args) => app.evaluate(async (_e, { file: f, fn: nome, args: a }) => {
  const rq = process.mainModule.require;
  const m = rq(rq('node:path').join(process.cwd(), f));
  process.env.NODE_ENV = 'vero';
  try { return await m[nome](...a); } finally { process.env.NODE_ENV = 'test'; }
}, { file, fn, args });
export const registra = (app) => davvero(app, 'src/main/aperturaDalSistema.js', 'sincronizza');
export const doppioClic = (app, fn, ...args) => davvero(app, 'src/main/services/doppioClic.js', fn, ...args);
