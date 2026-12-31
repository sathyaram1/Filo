// Un ffmpeg vero per le prove delle clip (#3076): FILO_FFMPEG, quello del sistema, o la stessa build che scarica l'app
// (controllata con l'hash fissato in ytdlp.js), tenuta nella cartella temporanea fra una corsa e l'altra.

import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, chmodSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const Y = require(join(ROOT, 'src', 'main', 'services', 'ytdlp.js'));

const funziona = (p) => { try { execFileSync(p, ['-hide_banner', '-version'], { stdio: 'ignore', timeout: 20000 }); return true; } catch (_) { return false; } };

export async function ffmpegDiProva() {
  if (process.env.FILO_FFMPEG && funziona(process.env.FILO_FFMPEG)) return process.env.FILO_FFMPEG;
  if (funziona('ffmpeg')) return 'ffmpeg';
  const asset = Y.assetFfmpeg(process.platform, process.arch);
  if (!asset) throw new Error(`nessuna build di ffmpeg per ${process.platform}-${process.arch}`);
  const cartella = join(tmpdir(), 'filo-ffmpeg-prove');
  const file = join(cartella, `ffmpeg-${Y.FFMPEG_VERSIONE}${process.platform === 'win32' ? '.exe' : ''}`);
  if (existsSync(file) && funziona(file)) return file;
  const r = await fetch(`${Y.RILASCIO_FFMPEG}${asset}`);
  if (!r.ok) throw new Error(`ffmpeg per le prove: HTTP ${r.status}`);
  const gz = Buffer.from(await r.arrayBuffer());
  if (createHash('sha256').update(gz).digest('hex') !== Y.FFMPEG_SHA256[asset]) throw new Error('ffmpeg per le prove: hash diverso');
  mkdirSync(cartella, { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, gunzipSync(gz));
  if (process.platform !== 'win32') chmodSync(tmp, 0o755);
  renameSync(tmp, file);
  return file;
}

// Un video vero di `secondi`, con audio, largo `w`×`h`: barre di prova e un tono.
export function videoDiProva(ffmpeg, file, { secondi = 12, w = 1280, h = 720, fps = 25 } = {}) {
  execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=${w}x${h}:rate=${fps}`,
    '-f', 'lavfi', '-i', 'sine=frequency=440', '-t', String(secondi), '-c:v', 'libx264', '-preset', 'ultrafast',
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file], { stdio: 'ignore', timeout: 120000 });
  return file;
}

// { larghezza, altezza, secondi, audio } letti da ffmpeg stesso (ffprobe non è in ogni build).
export function comeE(ffmpeg, file) {
  let testo = '';
  try { execFileSync(ffmpeg, ['-hide_banner', '-nostdin', '-i', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { testo = String(e.stderr || ''); }
  const v = /Video:.*?(\d{2,5})x(\d{2,5})/.exec(testo);
  const d = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(testo);
  return {
    larghezza: v ? Number(v[1]) : 0, altezza: v ? Number(v[2]) : 0,
    secondi: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0,
    audio: /Audio:/.test(testo),
  };
}
