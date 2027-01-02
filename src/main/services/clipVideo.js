// Clip da un video (#3076): yt-dlp lo scarica come «Salva video come…», ffmpeg ne taglia i momenti scelti dal modello
// (verticali 9:16 per Shorts, Reels e TikTok, o come l'originale) e ognuno diventa una voce dei Download.
// Non sceglie i momenti e non chiama modelli. Prove: tests/unit/clipVideo.test.mjs, tests/clip-video.spec.mjs.

'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const Y = require('./ytdlp');
require('../../shared/lettoreVideo.js');

const L = globalThis.SN_LETTORE_VIDEO;
const t= (k, ...a) => { try { return globalThis.SN_I18N.t(k, ...a); } catch (_) { return k; } };

// Tetti larghi, detti col numero: trenta momenti e venti minuti l'uno stanno oltre ogni Short, Reel o TikTok.
const MAX_CLIP = 30;
const MAX_DURATA_S = 20 * 60;

// I tempi si leggono e si scrivono come nel lettore e nella trascrizione, così una clip si ritrova nel testo da cui è
// nata; qui un tempo che non si legge è NaN.
const secondi = (v) => L.secondi(v) ?? NaN;
const tempo = (s) => L.tempo(Number(s) || 0);

const formatoDi = (f) => (/^(originale|orizzontale|intero|16:9)$/i.test(String(f || '').trim()) ? 'originale' : 'verticale');

// «1:20-2:05 Il titolo» (o «[1:20] – [2:05]: Il titolo») → { da, a, titolo } coi tempi ancora da leggere.
const RIGA = /^\s*\[?([\d:.,]+s?)\]?\s*(?:-|–|—|→|>|a)\s*\[?([\d:.,]+s?)\]?\s*[:\-–—|]?\s*([\s\S]*)$/i;
function daRiga(riga) {
  const m = RIGA.exec(String(riga));
  return m ? { da: m[1], a: m[2], titolo: m[3] } : { da: String(riga).slice(0, 40) };
}

// «0:01-0:03, 0:05-0:08»: un «titolo» che comincia con un altro intervallo in minuti è il momento dopo, non il nome del
// primo; «3-4 cose» resta un titolo. Il titolo si accorcia a ogni giro, quindi il ciclo finisce.
function daRighe(riga) {
  const out = [];
  let resto = String(riga);
  for (;;) {
    const p = daRiga(resto);
    out.push(p);
    const dopo = p.titolo ? RIGA.exec(p.titolo) : null;
    const minuti = (s) => s.includes(':') && Number.isFinite(secondi(s));
    if (!dopo || !minuti(dopo[1]) || !minuti(dopo[2])) break;
    resto = p.titolo;
    p.titolo = '';
  }
  return out;
}

// I momenti come li manda il modello → { pezzi: [{ da, a, titolo }] } o { frase } col perché, prima di scaricare niente.
// Un momento è una riga «da-a titolo» o un oggetto { da, a, titolo }; più righe in una stringa sola valgono come elenco.
function normalizza(pezzi, { durataMax = MAX_DURATA_S } = {}) {
  const grezzi = typeof pezzi === 'string' ? pezzi.split(/[\n;]+/) : (Array.isArray(pezzi) ? pezzi : []);
  const lista = grezzi.filter((p) => p != null && String(typeof p === 'object' ? 'x' : p).trim())
    .flatMap((p) => (typeof p === 'object' ? [p] : daRighe(p)));
  if (!lista.length) return { frase: 'Mancano i momenti da tagliare: per ognuno servono da e a, come i tempi della trascrizione (per esempio 1:20-2:05).' };
  if (lista.length > MAX_CLIP) return { frase: `Sono ${lista.length} clip: ne taglio al massimo ${MAX_CLIP} per volta. Dividile in più richieste.` };
  const out = [];
  for (let i = 0; i < lista.length; i++) {
    const p = lista[i];
    const daGrezzo = p.da ?? p.inizio ?? p.start;
    const aGrezzo = p.a ?? p.fine ?? p.end;
    const da = secondi(daGrezzo);
    const a = secondi(aGrezzo);
    if (!Number.isFinite(da)) return { frase: `Nella clip ${i + 1} «${String(daGrezzo ?? '').slice(0, 40)}» non è un tempo: scrivilo come 1:20 o 1:02:03.` };
    if (!Number.isFinite(a)) return { frase: `Nella clip ${i + 1} «${String(aGrezzo ?? '').slice(0, 40)}» non è un tempo: scrivilo come 1:20 o 1:02:03.` };
    if (a <= da) return { frase: `La clip ${i + 1} finisce prima di cominciare (da ${tempo(da)} a ${tempo(a)}).` };
    if (a - da > durataMax) return { frase: `La clip ${i + 1} dura ${tempo(a - da)}: una clip arriva al massimo a ${tempo(durataMax)}.` };
    const titolo = String(p.titolo ?? p.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    out.push({ da, a, titolo });
  }
  return { pezzi: out };
}

function durataDa(testo) {
  const m = /Duration:\s*(\d+):(\d{2}):(\d{2}(?:\.\d+)?)/.exec(String(testo || ''));
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0;
}

// → { codice, errore, avvio }; `fermato()` si guarda mentre gira, e ferma il programma. `avanza(secondi)`: quanto video è
// già pronto, quando gli argomenti chiedono `-progress pipe:1`.
function eseguiFfmpeg(ffmpeg, argomenti, { fermato = () => false, avanza = null } = {}) {
  return new Promise((risolvi) => {
    let figlio;
    try {
      figlio = spawn(ffmpeg, argomenti, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    } catch (e) { risolvi({ codice: -1, avvio: e, errore: '' }); return; }
    let errore = '';
    figlio.stdout.setEncoding('utf8');
    figlio.stdout.on('data', (d) => {
      const m = [...String(d).matchAll(/out_time_(?:us|ms)=(\d+)/g)].pop();
      if (m && avanza) { try { avanza(Number(m[1]) / 1e6); } catch (_) {} }
    });
    figlio.stderr.setEncoding('utf8');
    figlio.stderr.on('data', (d) => { errore = (errore + d).slice(-4000); });
    const controlla = setInterval(() => { if (fermato()) { try { figlio.kill('SIGKILL'); } catch (_) {} } }, 300);
    figlio.on('error', (e) => { clearInterval(controlla); risolvi({ codice: -1, avvio: e, errore }); });
    figlio.on('close', (codice) => { clearInterval(controlla); risolvi({ codice, errore }); });
  });
}

async function rapportoDi(ffmpeg, file) {
  return (await eseguiFfmpeg(ffmpeg, ['-hide_banner', '-nostdin', ...require('./videoModifiche').SOLO_IL_FILE, '-i', file])).errore;
}

// ffmpeg pronto da usare, il primo che serve lo fa scendere (`avanza`: i byte). '' se qui non si può avere.
async function trovaFfmpeg({ soloQuello = false, avanza = null, strumenti = () => require('./strumentiVideo').strumenti() } = {}) {
  if (require('./salvaVideoStreaming').comandoDiProva() || process.env.FILO_FFMPEG) return process.env.FILO_FFMPEG || '';
  return (await strumenti().pronti(soloQuello ? { ytdlp: false, ...(avanza ? { avanza } : {}) } : {})).ffmpeg;
}

// Un video del computer, scritto come percorso o come file:// → { percorso, url } o { frase } col perché; null se
// l'indirizzo non è di questo computer. Il giudizio sul file è quello delle schede (fileDelComputer.js).
async function videoDelComputer(input) {
  const N = globalThis.SN_URL_NAV;
  if (!N || !N.fileDiQuestoComputer(input)) return null;
  const FD = require('./fileDelComputer');
  const g = await FD.giudica(input);
  const nome = path.basename(String(g.percorso || input)).slice(0, 120);
  if (g.motivo === 'rete') return { frase: `«${nome}» sta su un altro computer: copialo su questo e chiedi di nuovo le clip.` };
  if (g.motivo === 'cartella') return { frase: `«${nome}» è una cartella, non un video.` };
  if (g.motivo === 'assente') {
    const simili = (g.ambigui || []).slice(0, 5).map((p) => `«${path.basename(p)}»`);
    return { frase: `Sul computer non c'è «${nome}».${simili.length > 1 ? ` Ci sono ${simili.join(', ')}: quale?` : ''}` };
  }
  if (!g.ok && g.motivo !== 'tipo') return { frase: `Non riesco ad aprire «${nome}».` };
  if (!L.tagliabile(g.percorso)) return { frase: `«${nome}» non è un video.` };
  return { percorso: g.percorso, url: FD.indirizzoDi(g.percorso), ...(g.richiesto ? { richiesto: g.richiesto } : {}) };
}

// Il solo nome di un video arrivato nei Download (quello che la chat vede dello scaricamento) → il suo percorso, il più
// recente se sono più d'uno; '' per un percorso, un indirizzo o un nome che non è fra gli scaricamenti.
function videoScaricato(nome, scope = '', downloads = require('./downloads')) {
  const s = String(nome || '').trim().replace(/^[«"'“]+|[»"'”]+$/g, '');
  if (!s || /[\\/]/.test(s) || /^[a-z][a-z0-9+.-]*:/i.test(s)) return '';
  const chiave = s.toLowerCase();
  let voci = [];
  try { voci = downloads.list(scope); } catch (_) { return ''; }
  const trovate = voci.filter((r) => r && r.state === 'completed' && !r.missing && r.savePath
    && L.tagliabile(r.savePath)
    && [String(r.filename || ''), path.basename(r.savePath)].some((n) => n.toLowerCase() === chiave || n.toLowerCase().replace(/\.[^.]+$/, '') === chiave));
  trovate.sort((x, y) => String(y.endedAt || y.startedAt || '').localeCompare(String(x.endedAt || x.startedAt || '')));
  return trovate.length ? trovate[0].savePath : '';
}

// Un video del computer non scende: si taglia dov'è, e le clip nascono in una cartella di lavoro accanto ai Download.
function daTagliareQui(file, base) {
  let lavoro;
  try { lavoro = fs.mkdtempSync(path.join(base, '.filo-video-')); } catch (e) {
    return { motivo: Y.motivoErrore(e && e.message) === 'spazio' ? 'spazio' : 'generico', dettaglio: e && e.message };
  }
  return { uscito: { p: file }, lavoro, pulisci: () => { try { fs.rmSync(lavoro, { recursive: true, force: true }); } catch (_) {} } };
}

// Il video che una scheda mostra nel lettore si chiede come lo chiede lei, coi suoi accessi (#3491): yt-dlp esce senza, e
// da un sito dove si entra riceve un no.
async function scaricaPerLaScheda(url, contesto, base, { fermato, avanza }) {
  const q = daTagliareQui('', base);
  if (q.motivo) return q;
  let nome = '';
  try { nome = path.basename(new URL(url).pathname); } catch (_) {}
  const file = path.join(q.lavoro, `video.${L.tagliabile(nome) ? L.estensione(nome) : 'mp4'}`);
  try {
    await require('./handlers/misc').fetchToFile({
      contesto, url, kind: 'video', shouldStop: fermato, onProgress: avanza,
      onHeaders: ({ contentType }) => {
        if (/^text\/html/i.test(contentType)) throw new Error('HTTP 401'); // la pagina d'accesso al posto del video
        return file;
      },
    });
    return { ...q, uscito: { p: file } };
  } catch (e) {
    q.pulisci();
    const detto = String((e && e.message) || '');
    if (detto === 'annullato') return { annullato: true };
    if (/^HTTP 40[13]$/.test(detto)) return { motivo: 'accesso', frase: t('clip_accesso'), dettaglio: detto };
    const motivo = /^HTTP (404|410)$/.test(detto) ? 'non_disponibile' : e.cause && e.cause.code === 'ENOSPC' ? 'spazio' : 'rete';
    return { motivo, dettaglio: detto };
  }
}

// L'azione della chat: { url, pezzi, formato } → l'esito per il modello. `url` è l'indirizzo web del video o un suo file
// del computer. `riusa`: la riga dei Download su cui l'utente ha premuto «Riprova» (una clip sola); `sessione` e `paese`:
// quelli della prima volta, perché il sito veda la stessa connessione. Le dipendenze si cambiano nelle prove.
// Dal lettore video (#3491) arrivano anche le `modifiche` (videoModifiche.js), `intero`: il video tutto, col suo `titolo`, e
// `durataMax`: il tetto è per i momenti scelti da un modello, un pezzo segnato dall'utente dura quanto vuole lui.
async function perLaChat({ url, pezzi, formato, modifiche = null, intero = false, titolo = '', suVoce = null, webContents = null, sessione = null, paese = null, scope = '', riusa = '',
  durataMax = MAX_DURATA_S, contesto = null,
  downloads = require('./downloads'), strumenti = () => require('./strumentiVideo').strumenti(),
  uscita = (o) => require('./proxyTab').uscitaPerProgramma(o) }) {
  const SV = require('./salvaVideoStreaming');
  const no = (frase, extra = {}) => ({ executed: false, kept: true, output: { errore: 'clip', frase, ...extra } });
  const scritto = String(url || '').trim();
  const locale = scritto ? await videoDelComputer(scritto) : null;
  if (locale && locale.frase) return no(locale.frase, { sulFile: true });
  if (!locale && !/^https?:\/\//i.test(scritto)) return no(scritto ? `«${scritto.slice(0, 200)}» non è l'indirizzo di un video.` : 'Manca l\'indirizzo del video da tagliare.');
  const indirizzo = locale ? locale.url : scritto;
  const n = intero ? { pezzi: [{ da: 0, a: 0, titolo: String(titolo || '').slice(0, 120) }] } : normalizza(pezzi, { durataMax });
  if (!n.pezzi) return no(n.frase);
  const scheda = !locale && !contesto ? require('./lettoreVideo').schedaDelVideo(indirizzo, scope) : null;
  if (scheda) { webContents = scheda.wc; contesto = scheda.contesto; }
  const { ses: _ses, ...daRifare } = contesto || {};
  const M = require('./videoModifiche');
  const cambi = M.pulisci(modifiche);
  const faseDelLavoro = t(intero ? 'copia_fase_lavoro' : 'clip_fase_taglio');
  if (!require('./funzioniBuild').salvaVideoInStreaming) {
    return no(locale ? 'Questa versione di Filo non taglia i video.' : 'Questa versione di Filo non scarica i video in streaming, quindi non ne taglia le clip.');
  }
  const verso = formatoDi(formato);

  let ses = sessione;
  try { if (!ses && webContents && !webContents.isDestroyed?.()) ses = webContents.session; } catch (_) {}
  const voci = n.pezzi.map((p, i) => {
    const v = downloads.beginManual({
      url: indirizzo, filename: SV.nomeSicuro(p.titolo || `Clip ${i + 1}`, '.mp4'), totalBytes: 0, scope, webContents,
      sessione: ses, via: 'clip', clip: { ...p, formato: verso, ...(intero ? { intero } : {}), ...(Object.keys(cambi).length ? { modifiche: cambi } : {}) }, riusa: n.pezzi.length === 1 ? riusa : '',
      ...(contesto ? { paese, perConto: { ...daRifare, kind: 'video' } } : {}),
    });
    v.nota(locale ? faseDelLavoro : t('clip_fase_scarico'));
    if (suVoce) suVoce(v);
    return v;
  });
  const vive = () => voci.filter((v) => !v.cancelled());
  const tutte = (f) => { for (const v of vive()) { try { f(v); } catch (_) {} } };

  let annunciato = false;
  const programma = (ricevuti, totale) => {
    if (!annunciato) { annunciato = true; tutte((v) => v.nota(t('streaming_fase_programma'), { azzera: true })); }
    tutte((v) => v.progress(ricevuti, totale));
  };
  const r = locale ? daTagliareQui(locale.percorso, voci[0].cartella()) : contesto ? await scaricaPerLaScheda(indirizzo, contesto, voci[0].cartella(), {
    fermato: () => !vive().length, avanza: (ricevuti, totale) => tutte((v) => v.progress(ricevuti, totale)),
  }) : await SV.scaricaInLavoro({
    url: indirizzo, audio: false, ses, paese, base: () => voci[0].cartella(), strumenti, uscita,
    su: {
      fermato: () => !vive().length,
      paese: (p) => tutte((v) => v.paese(p)),
      programma,
      tentativo: () => {
        const avanzamento = Y.creaAvanzamento();
        let pezziLetti = false;
        tutte((v) => v.nota(t('clip_fase_scarico'), { azzera: true }));
        return (ev, lavoro) => {
          if (ev.tipo === 'post') return;
          if (!pezziLetti) {
            pezziLetti = true;
            try { avanzamento.pezzi(Y.leggiPezzi(fs.readFileSync(path.join(lavoro, Y.FILE_PEZZI), 'utf8'))); } catch (_) {}
          }
          avanzamento.leggi(ev);
          const s = avanzamento.stato();
          tutte((v) => v.progress(s.ricevuti, s.totale));
        };
      },
    },
  });
  tutte((v) => v.trasferito());
  if (!r.uscito) {
    if (r.annullato || !vive().length) return no('Hai annullato le clip prima che il video arrivasse.', { annullato: true });
    if (r.dettaglio) console.warn('[Filo video] clip: video non scaricato:', r.motivo, String(r.dettaglio).slice(0, 400));
    const frase = r.frase || SV.frase(r.motivo);
    // La rete è caduta: le righe aspettano e rifanno le clip da sole (#4307).
    if (r.motivo === 'rete' && !locale && voci[0].attende) {
      tutte((v) => v.attende({ nota: frase }));
      return no(`Il video non è arrivato perché manca la connessione. ${downloads.riprendeDaSolo?.() ? 'Le clip restano nei Download in attesa, e si fanno da sole appena la rete torna: non richiederle.' : 'Dai Download, «Riprova» le rifà.'}`);
    }
    tutte((v) => v.fail(frase, { riprovabile: false }));
    const causa = Y.causaBreve(r.dettaglio);
    return no(`${locale ? 'Non ho potuto preparare le clip.' : 'Non ho potuto scaricare il video.'} ${frase}.`, causa ? { causa } : {});
  }

  try {
    let ffmpeg = '';
    try {
      // Un video del computer non aspetta yt-dlp: serve solo ffmpeg, che la prima volta scende con la sua barra.
      ffmpeg = await trovaFfmpeg({ soloQuello: !!(locale || contesto), avanza: ({ ricevuti, totale }) => programma(ricevuti, totale), strumenti });
    } catch (e) {
      const frase = SV.frase(e && e.motivo ? e.motivo : Y.motivoProgramma(e));
      tutte((v) => v.fail(frase, { riprovabile: false }));
      return no(`${locale ? 'Non è arrivato' : 'Il video è arrivato ma non'} il programma che taglia i video. ${frase}.`);
    }
    if (!ffmpeg) {
      const frase = t('clip_senza_ffmpeg');
      tutte((v) => v.fail(frase, { riprovabile: false }));
      return no(frase);
    }
    const rapporto = await rapportoDi(ffmpeg, r.uscito.p);
    const durata = durataDa(rapporto);
    let banda = 0;
    try { banda = M.bandaDi(fs.statSync(r.uscito.p).size, durata); } catch (_) {}
    const lavoro = r.lavoro || path.dirname(r.uscito.p);
    const fatte = [];
    const errori = [];
    for (let i = 0; i < n.pezzi.length; i++) {
      const p = n.pezzi[i];
      const v = voci[i];
      const nome = `clip ${i + 1}${p.titolo ? ` «${p.titolo}»` : ''}`;
      if (v.cancelled()) { errori.push({ clip: i + 1, perche: 'Salvataggio annullato', frase: `Hai annullato la ${nome}.` }); continue; }
      if (durata && p.da >= durata) {
        const frase = t('clip_oltre_la_fine', tempo(durata));
        v.fail(frase, { riprovabile: false });
        errori.push({ clip: i + 1, perche: frase, frase: `La ${nome} comincia a ${tempo(p.da)}, ma il video dura ${tempo(durata)}.` });
        continue;
      }
      const a = intero ? durata : durata ? Math.min(p.a, durata) : p.a;
      v.nota(faseDelLavoro, { azzera: true });
      const temporaneo = path.join(lavoro, `clip-${i + 1}.mp4`);
      const lungo = (a - p.da) / (cambi.velocita || 1);
      let detto = -1;
      const avanza = (s) => {
        const quota = lungo > 0 ? Math.min(99, Math.floor((s / lungo) * 100)) : 0;
        if (quota > detto) { detto = quota; if (quota) v.nota(`${faseDelLavoro} · ${quota}%`); }
      };
      const subito = intero ? M.argomentiSenzaRifare({ ingresso: r.uscito.p, uscita: temporaneo, modifiche: cambi, rapporto, banda }) : null;
      let e = subito ? await eseguiFfmpeg(ffmpeg, subito, { fermato: v.cancelled }) : null;
      // Un ffmpeg vecchio non sa scrivere il giro nel file: allora si gira ogni immagine.
      if (!e || (e.codice !== 0 && !v.cancelled())) {
        e = await eseguiFfmpeg(ffmpeg, M.argomentiTaglio({
          ingresso: r.uscito.p, uscita: temporaneo, formato: verso, modifiche: cambi, banda, ...(intero ? {} : { da: p.da, a }),
        }), { fermato: v.cancelled, avanza });
      }
      if (v.cancelled()) { errori.push({ clip: i + 1, perche: 'Salvataggio annullato', frase: `Hai annullato la ${nome}.` }); continue; }
      let peso = 0;
      try { peso = fs.statSync(temporaneo).size; } catch (_) {}
      if (e.codice !== 0 || !peso) {
        console.warn('[Filo video] clip non tagliata:', e.avvio ? `${e.avvio.code || ''} ${e.avvio.message}` : `codice ${e.codice}`, String(e.errore || '').slice(-400));
        const motivo = e.avvio ? Y.motivoProgramma(e.avvio) : '';
        const frase = motivo === 'bloccato' || motivo === 'spazio' ? SV.frase(motivo) : t('clip_non_tagliata');
        v.fail(frase, { riprovabile: false });
        errori.push({ clip: i + 1, perche: frase, frase: `La ${nome} non si è tagliata: ${frase}.` });
        continue;
      }
      try {
        const finale = downloads.uniquePath(v.cartella(), SV.nomeSicuro(p.titolo || `Clip ${i + 1}`, '.mp4'));
        fs.renameSync(temporaneo, finale);
        v.progress(peso, peso);
        v.done(finale);
        fatte.push({
          clip: i + 1, ...(p.titolo ? { titolo: p.titolo } : {}), file: path.basename(finale), da: tempo(p.da), a: tempo(a),
          ...(a < p.a ? { nota: `il video finisce a ${tempo(a)}: la clip si ferma lì` } : {}),
        });
      } catch (err) {
        const frase = SV.frase(Y.motivoErrore(err && err.message) === 'spazio' ? 'spazio' : 'generico');
        v.fail(frase, { riprovabile: false });
        errori.push({ clip: i + 1, perche: frase, frase: `La ${nome} non si è salvata: ${frase}.` });
      }
    }
    return {
      executed: fatte.length > 0, kept: true,
      output: {
        video: indirizzo, formato: verso, durataVideo: durata ? tempo(durata) : '-', clip: fatte, dove: 'nella cartella Download',
        ...(errori.length ? { errori } : {}),
      },
    };
  } finally {
    r.pulisci();
  }
}

// «Riprova» o «Ri-scarica» su una clip (downloads.js, quandoRiprovaClip): la ritaglia coi suoi tempi e il suo formato,
// dalla sessione e dal paese della prima volta. `perConto`: gli accessi della scheda da cui era partita, se il video era nel
// lettore. `dip`: le dipendenze di perLaChat, nelle prove.
async function riprova({ id = '', url, scope = '', sessione = null, paese = null, clip, perConto = null }, dip = {}) {
  const uscita = perConto ? await require('./uscitaRifacimento').sessionePerRifare({ ses: sessione, url, paese, scope }) : null;
  return perLaChat({
    durataMax: Infinity, contesto: uscita && uscita.ses ? { ...perConto, ses: uscita.ses } : null,
    url, pezzi: [{ da: clip.da, a: clip.a, titolo: clip.titolo }], formato: clip.formato, scope,
    modifiche: clip.modifiche || null, intero: clip.intero === true, titolo: clip.titolo, riusa: id, sessione, paese, ...dip,
  });
}

// L'esito di RITAGLIA_VIDEO come lo legge il modello della chat. Nell'esito non c'è testo del sito: titoli e nomi dei file
// li ha scelti il modello, l'indirizzo passa ripulito.
function esitiPerModello(actions) {
  if (!Array.isArray(actions)) return '';
  const E = globalThis.SN_ESTERNO;
  const pulito = (s) => (E && E.perCanaleSistema ? E.perCanaleSistema(String(s || '')) : String(s || ''));
  const blocchi = [];
  for (const a of actions) {
    if (!a || String(a.type || '').toUpperCase() !== 'RITAGLIA_VIDEO' || !a._output) continue;
    const o = a._output;
    if (o.errore) {
      blocchi.push(`[Clip NON tagliate: ${pulito(o.frase)}${o.causa ? ` (causa tecnica: ${pulito(o.causa)})` : ''} Dillo all'utente con parole sue; non dire che le clip ci sono.]`);
      continue;
    }
    const clip = (Array.isArray(o.clip) ? o.clip : []).map((c) => `- «${pulito(c.file)}», da ${c.da} a ${c.a}${c.nota ? ` (${pulito(c.nota)})` : ''}`);
    const errori = (Array.isArray(o.errori) ? o.errori : []).map((e) => `- ${pulito(e.frase)}`);
    blocchi.push(`[Clip salvate nella cartella Download, ${o.formato === 'originale' ? 'con l\'inquadratura del video' : 'verticali 9:16 (1080×1920)'}, `
      + `dal video "${pulito(String(o.video || '').slice(0, 500))}" che dura ${o.durataVideo || '-'}:\n${clip.join('\n')}`
      + `${errori.length ? `\nNon riuscite:\n${errori.join('\n')}` : ''}\n`
      + 'L\'utente le apre dalla pagina Download, una riga per clip; da lì «Riprova» rifà quelle non riuscite.]');
  }
  return blocchi.join('\n\n');
}

module.exports = { perLaChat, riprova, videoDelComputer, videoScaricato, esitiPerModello, normalizza, secondi, tempo, formatoDi, durataDa, eseguiFfmpeg, rapportoDi, trovaFfmpeg, MAX_CLIP, MAX_DURATA_S };
