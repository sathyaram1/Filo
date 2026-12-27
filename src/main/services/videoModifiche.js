// Cosa cambia in un video quando esce dal lettore (#3491): giro, qualità, e se chiesto velocità e specchio. Solo
// argomenti per ffmpeg e numeri: li usano le clip e le copie (clipVideo.js) e la copia di lavoro (lettoreVideo.js).

'use strict';

// Verticale: il centro dell'inquadratura a 9:16, in 1080×1920; un video già più stretto si taglia in altezza.
const VERTICALE = "crop='if(gt(iw/ih,9/16),trunc(ih*9/32)*2,iw)':'if(gt(iw/ih,9/16),ih,trunc(iw*8/9)*2)',scale=1080:1920,setsar=1";
// «Leggera per i messaggi»: il lato lungo a 1280 e una banda fissa, così il peso si sa prima di cominciare.
const LEGGERA = "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'";
const LEGGERA_KBPS = 1300;
const QUALITA = Object.freeze(['normale', 'massima', 'leggera']);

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
const tempoAudio = (v) => (v < 0.5 ? `atempo=0.5,atempo=${(v / 0.5).toFixed(4)}` : `atempo=${v.toFixed(4)}`);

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

const codifica = (m) => (m.qualita === 'leggera'
  ? ['-c:v', 'libx264', '-preset', 'veryfast', '-b:v', '1200k', '-maxrate', '1500k', '-bufsize', '3000k', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k']
  : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', m.qualita === 'massima' ? '16' : '20', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '160k']);

// Si ricodifica sempre: un taglio senza ricodifica parte dal fotogramma chiave prima, cioè fino a secondi prima del momento.
// Senza `da` e `a` è il video intero.
function argomentiTaglio({ ingresso, uscita, da = null, a = null, formato, modifiche = {} }) {
  const m = pulisci(modifiche);
  const pezzo = Number.isFinite(da) && Number.isFinite(a);
  const vf = filtri(m, formato);
  return [
    '-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-progress', 'pipe:1',
    ...(pezzo ? ['-ss', da.toFixed(3)] : []), '-protocol_whitelist', 'file',
    ...(pezzo ? ['-t', (a - da).toFixed(3)] : []), '-i', ingresso,
    '-map', '0:v:0', '-map', '0:a:0?',
    '-vf', vf.join(','), ...(m.velocita ? ['-af', tempoAudio(m.velocita)] : []),
    ...codifica(m), '-movflags', '+faststart', uscita,
  ];
}

// Il giro già scritto nel file («rotation of -90.00 degrees», antiorario), letto dal rapporto di ffmpeg.
function giroScritto(rapporto) {
  const m = /rotation of (-?[\d.]+) degrees/.exec(String(rapporto || ''));
  return m ? Number(m[1]) : 0;
}

// Solo girato: il giro si scrive nel file senza toccare le immagini, ed è pronto in un attimo. null se serve altro.
function argomentiGiro({ ingresso, uscita, modifiche, rapporto = '' }) {
  const m = pulisci(modifiche);
  if (!m.ruota || Object.keys(m).length > 1 || !/\.(mp4|m4v|mov)$/i.test(ingresso)) return null;
  return [
    '-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-display_rotation:v:0', String(giroScritto(rapporto) - m.ruota),
    '-protocol_whitelist', 'file', '-i', ingresso, '-map', '0:v:0', '-map', '0:a:0?', '-c', 'copy', '-movflags', '+faststart', uscita,
  ];
}

// La copia di lavoro di un video che la scheda non mostra: i flussi che Chromium sa leggere passano come sono (secondi),
// gli altri si ricodificano. A frammenti, così si guarda mentre cresce.
function argomentiLavoro({ ingresso, uscita, rapporto = '' }) {
  const video = (/Stream #\S+.*?: Video: (.*)/.exec(rapporto) || ['', ''])[1];
  const audio = (/Stream #\S+.*?: Audio: (.*)/.exec(rapporto) || ['', ''])[1];
  const videoOk = /^(h264|vp9|av1)\b/i.test(video) && /yuvj?420p\b/i.test(video) && !/420p10|High 10/i.test(video);
  const audioOk = /^(aac|mp3|opus|flac)\b/i.test(audio);
  return [
    '-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-progress', 'pipe:1', '-protocol_whitelist', 'file', '-i', ingresso,
    '-map', '0:v:0', '-map', '0:a:0?',
    ...(videoOk ? ['-c:v', 'copy'] : ['-vf', "scale='if(gt(iw,ih),min(1920,iw),-2)':'if(gt(iw,ih),-2,min(1920,ih))',crop=trunc(iw/2)*2:trunc(ih/2)*2:0:0", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-g', '60', '-pix_fmt', 'yuv420p']),
    ...(audioOk ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '160k', '-ac', '2']),
    '-movflags', 'frag_keyframe+empty_moov+default_base_moof', '-f', 'mp4', uscita,
  ];
}

// Il peso previsto in byte: quello della leggera è la banda fissa, gli altri seguono il peso di partenza.
function pesoStimato({ secondi, durata = 0, peso = 0, modifiche = {} }) {
  const m = pulisci(modifiche);
  const s = (Number(secondi) || 0) / (m.velocita || 1);
  if (!(s > 0)) return 0;
  if (m.qualita === 'leggera') return Math.round(s * LEGGERA_KBPS * 125);
  if (!(durata > 0) || !(peso > 0)) return 0;
  return Math.round(peso * (s / durata) * (m.qualita === 'massima' ? 1.6 : 1));
}

module.exports = { pulisci, argomentiTaglio, argomentiGiro, argomentiLavoro, giroScritto, pesoStimato, VERTICALE, QUALITA };
