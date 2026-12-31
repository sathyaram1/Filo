// Cosa cambia in un video quando esce dal lettore (#3491): giro, qualità, e se chiesto velocità e specchio. Solo
// argomenti per ffmpeg e numeri: li usano le clip e le copie (clipVideo.js) e la copia di lavoro (lettoreVideo.js).

'use strict';

require('../../shared/lettoreVideo.js');

// Verticale: il centro dell'inquadratura a 9:16, in 1080×1920; un video già più stretto si taglia in altezza.
const VERTICALE = "crop='if(gt(iw/ih,9/16),trunc(ih*9/32)*2,iw)':'if(gt(iw/ih,9/16),ih,trunc(iw*8/9)*2)',scale=1080:1920,setsar=1";
// «Leggera per i messaggi»: il lato lungo a 1280 e la banda sotto un tetto (quello di SN_LETTORE_VIDEO.pesoStimato), così
// il peso si sa prima di cominciare; un video che pesa già meno non cresce.
const LEGGERA_KBPS = globalThis.SN_LETTORE_VIDEO.LEGGERA_KBPS;
const LEGGERA ="scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'";
const QUALITA = Object.freeze(['normale', 'massima', 'leggera']);

// Davanti a ogni `-i`. ffmpeg riconosce il formato dal contenuto: un elenco (DASH, concat) chiamato .avi gli farebbe aprire
// i file che nomina, anche su un altro computer. Si leggono solo i contenitori, quelli dei file TAGLIABILI (SN_LETTORE_VIDEO),
// e solo i codec che lì dentro si trovano davvero: gli altri decodificatori di ffmpeg, vecchi e poco curati, girano fuori
// dal recinto del browser e un video fatto apposta sceglierebbe il più fragile. I nomi sono quelli di `ffmpeg -decoders`.
const CODEC = Object.freeze([
  'h264', 'hevc', 'av1', 'libdav1d', 'libaom-av1', 'vp8', 'vp9', 'libvpx', 'libvpx-vp9', 'theora',
  'mpeg1video', 'mpeg2video', 'mpegvideo', 'mpeg4', 'msmpeg4v1', 'msmpeg4v2', 'msmpeg4', 'h263', 'h263p',
  'wmv1', 'wmv2', 'wmv3', 'vc1', 'flv', 'vp6', 'vp6a', 'vp6f', 'mjpeg', 'dvvideo', 'prores', 'dnxhd',
  'aac', 'aac_latm', 'mp3', 'mp3float', 'mp2', 'mp2float', 'mp1', 'mp1float', 'ac3', 'eac3', 'dca', 'truehd', 'alac', 'flac',
  'opus', 'libopus', 'vorbis', 'wmav1', 'wmav2', 'wmapro', 'wmalossless', 'wmavoice', 'amrnb', 'amrwb', 'nellymoser', 'speex', 'libspeex',
  'adpcm_ms', 'adpcm_ima_wav', 'adpcm_ima_qt', 'adpcm_swf', 'pcm_alaw', 'pcm_mulaw', 'pcm_u8', 'pcm_s8', 'pcm_s16le', 'pcm_s16be',
  'pcm_s24le', 'pcm_s24be', 'pcm_s32le', 'pcm_s32be', 'pcm_f32le', 'pcm_f32be', 'pcm_bluray', 'pcm_dvd',
]);
const SOLO_IL_FILE = Object.freeze(['-protocol_whitelist', 'file',
  '-format_whitelist', 'mov,mp4,avi,matroska,webm,asf,flv,mpeg,mpegts,mpegvideo,m4v,ogg', '-codec_whitelist', CODEC.join(',')]);

function pulisci(m) {
  const c = m && typeof m === 'object' ? m : {};
  const out = {};
  const ruota = Number(c.ruota);
  if ([90, 180, 270].includes(ruota)) out.ruota = ruota;
  if (c.specchia === true) out.specchia = true;
  const v = Number(c.velocita);
  if (v >= 0.25 && v <= 4 && v !== 1) out.velocita = v;
  if (QUALITA.includes(c.qualita) && c.qualita !== 'normale') out.qualita = c.qualita;
  return out;
}

const GIRI = { 90: 'transpose=1', 180: 'transpose=1,transpose=1', 270: 'transpose=2' };

// atempo regge da 0,5 in su: sotto si mette due volte.
const perFfmpeg = (x) => String(Math.round(x * 1000) / 1000);
const tempoAudio = (v) => (v < 0.5 ? `atempo=0.5,atempo=${perFfmpeg(v / 0.5)}` : `atempo=${perFfmpeg(v)}`);

function filtri(m, formato) {
  const f = [];
  if (m.ruota) f.push(GIRI[m.ruota]);
  if (m.specchia) f.push('hflip');
  if (formato === 'verticale') f.push(VERTICALE);
  if (m.qualita === 'leggera') f.push(LEGGERA);
  else if (formato !== 'verticale') f.push('crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0');
  if (m.velocita) f.push(`setpts=PTS/${m.velocita}`);
  return f;
}

// La banda del file di partenza in kbit al secondo, 0 se non si sa.
const bandaDi = (peso, durata) => (peso > 0 && durata > 0 ? (peso * 8) / durata / 1000 : 0);

function codifica(m, banda) {
  if (m.qualita !== 'leggera') return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', m.qualita === 'massima' ? '16' : '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k'];
  // Un margine sotto la partenza: ricodificando, la banda chiesta si supera di poco. Più veloce, gli stessi byte in meno tempo.
  const tetto = banda > 0 ? Math.min(LEGGERA_KBPS, banda * 0.92 * (m.velocita || 1)) : LEGGERA_KBPS;
  const audio = Math.round(Math.min(96, Math.max(32, tetto / 4)));
  const video = Math.round(Math.max(40, tetto - audio));
  return ['-c:v', 'libx264', '-preset', 'veryfast', '-b:v', `${video}k`, '-maxrate', `${Math.round(video * 1.25)}k`, '-bufsize', `${Math.round(video * 2.5)}k`,
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', `${audio}k`];
}

// Si ricodifica sempre: un taglio senza ricodifica parte dal fotogramma chiave prima, cioè fino a secondi prima del momento.
// Senza `da` e `a` è il video intero. `banda`: quella del file di partenza (bandaDi).
function argomentiTaglio({ ingresso, uscita, da = null, a = null, formato, modifiche = {}, banda = 0 }) {
  const m = pulisci(modifiche);
  const pezzo = Number.isFinite(da) && Number.isFinite(a);
  const vf = filtri(m, formato);
  return [
    '-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-progress', 'pipe:1',
    ...(pezzo ? ['-ss', perFfmpeg(da)] : []), ...SOLO_IL_FILE,
    ...(pezzo ? ['-t', perFfmpeg(a - da)] : []), '-i', ingresso,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-vf', vf.join(','), ...(m.velocita ? ['-af', tempoAudio(m.velocita)] : []),
    ...codifica(m, banda), '-movflags', '+faststart', uscita,
  ];
}

// Il giro già scritto nel file («rotation of -90.00 degrees», antiorario), letto dal rapporto di ffmpeg.
function giroScritto(rapporto) {
  const m = /rotation of (-?[\d.]+) degrees/.exec(String(rapporto || ''));
  return m ? Number(m[1]) : 0;
}

// La copia pronta in un attimo, senza rifare le immagini: il giro si scrive nel file, e «leggera» per un video già leggero
// è lui com'è. null se serve altro.
function argomentiSenzaRifare({ ingresso, uscita, modifiche, rapporto = '', banda = 0 }) {
  const { ruota, qualita, ...altro } = pulisci(modifiche);
  const giaLeggero = qualita === 'leggera' && banda > 0 && banda <= LEGGERA_KBPS;
  if (Object.keys(altro).length || !(ruota || giaLeggero) || (qualita && !giaLeggero) || !/\.(mp4|m4v|mov)$/i.test(ingresso)) return null;
  return [
    '-hide_banner', '-nostdin', '-y', '-loglevel', 'error', ...(ruota ? ['-display_rotation:v:0', String(giroScritto(rapporto) - ruota)] : []),
    ...SOLO_IL_FILE, '-i', ingresso, '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', '-movflags', '+faststart', uscita,
  ];
}

// Un file che ha solo da sentire: la copertina di un brano è scritta fra i video, ma è una figura ferma.
const soloAudio = (rapporto) => /Stream #\S+.*?: Audio: /.test(rapporto) && !String(rapporto).split('\n').some((r) => /Stream #\S+.*?: Video: /.test(r) && !/attached pic/.test(r));

// La copia di lavoro di un video che la scheda non mostra: i flussi che Chromium sa leggere passano come sono (secondi),
// gli altri si ricodificano. A frammenti, così si guarda mentre cresce.
function argomentiLavoro({ ingresso, uscita, rapporto = '' }) {
  const video = (/Stream #\S+.*?: Video: (.*)/.exec(rapporto) || ['', ''])[1];
  const audio = (/Stream #\S+.*?: Audio: (.*)/.exec(rapporto) || ['', ''])[1];
  if (soloAudio(rapporto)) {
    return ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-progress', 'pipe:1', ...SOLO_IL_FILE, '-i', ingresso,
      '-map', '0:a:0','-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', uscita];
  }
  const videoOk = /^(h264|vp9|av1)\b/i.test(video) && /yuvj?420p\b/i.test(video) && !/420p10|High 10/i.test(video);
  const audioOk = /^(aac|mp3|opus|flac)\b/i.test(audio);
  return [
    '-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-progress', 'pipe:1', ...SOLO_IL_FILE, '-i', ingresso,
    '-map', '0:v:0','-map', '0:a:0?',
    ...(videoOk ? ['-c:v', 'copy'] : ['-vf', "scale='if(gt(iw,ih),min(1920,iw),-2)':'if(gt(iw,ih),-2,min(1920,ih))',crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-g', '60', '-pix_fmt', 'yuv420p']),
    // L'AAC di una registrazione (.m2ts, .ts) ha un'intestazione per pezzo, che un mp4 rifiuta: senza toglierla la copia non esce.
    ...(audioOk ? ['-c:a', 'copy', ...(/^aac\b/i.test(audio) ? ['-bsf:a', 'aac_adtstoasc'] : [])] : ['-c:a', 'aac', '-b:a', '160k', '-ac', '2']),
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', uscita,
  ];
}

module.exports = { SOLO_IL_FILE, pulisci, bandaDi, argomentiTaglio, argomentiSenzaRifare, argomentiLavoro, soloAudio, giroScritto, VERTICALE, QUALITA };
