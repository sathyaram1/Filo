// Il sistema Linux vero (gio, xdg-mime) in una casa finta, con tre programmi e nessuna scelta fatta.
import { argomentiScala, chiudiApp, aspettaFinestraDelleSchede } from '../../fixtures/electron.mjs';
import { electron } from '../../helpers/electronAlTurno.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { symlinkSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const voce = (nome, exec, mime) => `[Desktop Entry]\nType=Application\nName=${nome}\nExec="${exec}" %F\nTerminal=false\nMimeType=${mime.join(';')};\n`;

export function casa() {
  const dir = cartellaTemporanea('filo-casa-');
  const sys = join(dir, 'sys');
  mkdirSync(join(sys, 'applications'), { recursive: true });
  symlinkSync('/usr/share/mime', join(sys, 'mime'));
  const log = join(dir, 'aperti.txt');
  const prog = (n) => { const p = join(dir, n); writeFileSync(p, `#!/bin/sh\necho "${n} $@" >> "${log}"\n`); chmodSync(p, 0o755); return p; };
  writeFileSync(join(sys, 'applications', 'eog.desktop'), voce('Visore', prog('eog'), ['image/png', 'image/jpeg', 'image/gif']));
  writeFileSync(join(sys, 'applications', 'vlc.desktop'), voce('VLC', prog('vlc'), ['video/vnd.avi', 'video/x-msvideo', 'video/mp4', 'audio/vnd.wave', 'audio/x-wav']));
  writeFileSync(join(sys, 'applications', 'gedit.desktop'), voce('Editor di testo', prog('gedit'), ['text/plain', 'application/json']));
  execFileSync('update-desktop-database', [join(sys, 'applications')]);
  const appimage = prog('Filo-Linux.AppImage');
  const env = { ...process.env, HOME: dir, XDG_DATA_DIRS: sys, XDG_CURRENT_DESKTOP: 'GNOME', APPIMAGE: appimage, NODE_ENV: 'test', FILO_USER_DATA: join(dir, 'dati'), FILO_TEST_ACCOLTO: '1' };
  delete env.XDG_DATA_HOME; delete env.XDG_CONFIG_HOME;
  const sh = (c, ...a) => execFileSync(c, a, { env }).toString();
  return { dir, env, log, sh };
}
export const avvia = async (c) => { const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: APP_ROOT, env: c.env }); await aspettaFinestraDelleSchede(app); return app; };
// Chiama un modulo del main come se non fosse una prova.
export const davvero = (app, file, fn, ...args) => app.evaluate(async (_e, { file, fn, args }) => {
  const rq = process.mainModule.require;
  const m = rq(rq('node:path').join(process.cwd(), file));
  process.env.NODE_ENV = 'vero';
  try { return await m[fn](...args); } finally { process.env.NODE_ENV = 'test'; }
}, { file, fn, args });
export const D = 'src/main/services/doppioClic.js';
export const A = 'src/main/aperturaDalSistema.js';
export const predefinito = (c, m) => c.sh('gio', 'mime', m).split('\n')[0].split(': ')[1] || '';
export const offerti = (c, m) => [...new Set(c.sh('gio', 'mime', m).split('\n').slice(1).map((r) => r.trim()).filter((r) => r.endsWith('.desktop')))];
export const manca = () => { try { execFileSync('sh', ['-c', 'command -v gio && command -v xdg-mime && command -v update-desktop-database'], { stdio: 'ignore' }); return process.platform !== 'linux'; } catch (_) { return true; } };
export { chiudiApp };

