// «Salva video come…» su un video in streaming (#1488): yt-dlp lo scarica dalla pagina dentro una voce dei Download,
// con avanzamento, «Annulla» e «Riprova». Mai l'account dell'utente: niente cookie al programma (decisione dell'owner).
// Logica pura in ytdlp.js, programmi in strumentiVideo.js. Prove: tests/salva-video-streaming.spec.mjs.

'use strict';

const path = require('node:path');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const Y = require('./ytdlp');
const alberoProcessi = require('./alberoProcessi');
// Con RunAsNode spento nel pacchetto l'eseguibile aprirebbe Filo invece di fare da motore JavaScript (#1860).
const faDaNode = () => {
  let pacchetto = false;
  try { pacchetto = !!require('electron').app.isPackaged; } catch (_) {}
  return require('../../shared/fusibiliDelPacchetto.js').eseguibileFaDaNode(pacchetto);
};

const t = (k, ...a) => { try { return globalThis.SN_I18N.t(k, ...a); } catch (_) { return k; } };

// Le frasi dei motivi stanno in i18n.js come `streaming_<motivo>`; le pagine le mostrano tali e quali.
const MOTIVI = Object.freeze(['eta', 'accesso', 'robot', 'protetto', 'spazio', 'diretta', 'sito', 'elenco',
  'non_disponibile', 'rete', 'aggiornare', 'programma', 'programma_sito', 'bloccato', 'firma', 'piattaforma', 'proxy', 'generico']);
const frase = (motivo) => t(`streaming_${MOTIVI.includes(motivo) ? motivo : 'generico'}`);
// Quelli che ripetere non cambia: il video resta com'è.
const DEFINITIVI = Object.freeze(['eta', 'accesso', 'protetto', 'sito', 'elenco', 'piattaforma']);

// Il video cliccato può avere un indirizzo suo (l'anteprima di una home, il post di una bacheca): vale quello se è
// dello stesso sito della pagina, perché il programma parla solo col sito che l'utente sta guardando.
function indirizzoDaSalvare(pagina, delVideo) {
  const sito = (h) => {
    const p = String(h || '').toLowerCase().replace(/\.+$/, '').split('.');
    // «bbc.co.uk», «abc.com.au»: il nome del sito è il terzo pezzo da destra.
    const n = p.length >= 3 && p[p.length - 1].length === 2 && p[p.length - 2].length <= 3 ? 3 : 2;
    return p.slice(-n).join('.');
  };
  if (!delVideo) return pagina;
  try {
    const da = new URL(pagina);
    const v = new URL(delVideo, pagina);
    if (/^https?:$/.test(v.protocol) && sito(v.hostname) === sito(da.hostname)) return v.href;
  } catch (_) {}
  return pagina;
}

// Una cartella di lavoro sta fra i Download dell'utente col video a metà: non sopravvive al salvataggio. Uscendo da
// Filo si ferma il programma e la si toglie; quelle di un'uscita brusca le toglie l'avvio dopo, dall'elenco su disco.
const lavori = new Map();
function fileLavori() {
  try { return path.join(require('electron').app.getPath('userData'), 'programmi-video', 'lavori.json'); } catch (_) {}
  const prova = require('../variabiliDiProva').variabileDiProva('FILO_USER_DATA');
  return prova ? path.join(prova, 'programmi-video', 'lavori.json') : '';
}
function scriviLavori() {
  const f = fileLavori();
  if (!f) return;
  try {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify([...lavori.keys()]));
  } catch (_) {}
}
const togli = (dir) => { try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); } catch (_) {} };

// All'avvio nessun salvataggio è vivo: quello che l'elenco ricorda è rimasto da un'uscita che non ha pulito.
function pulisciAvanzi() {
  const f = fileLavori();
  if (!f) return;
  let rimasti = [];
  try { rimasti = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return; }
  for (const dir of Array.isArray(rimasti) ? rimasti : []) {
    // Solo una cartella di lavoro di Filo: l'elenco sta su disco, e un nome qualunque non si cancella.
    if (typeof dir === 'string' && path.isAbsolute(dir) && /^\.filo-video-[A-Za-z0-9]+$/.test(path.basename(dir)) && !lavori.has(dir)) togli(dir);
  }
  scriviLavori();
}

let uscitaAgganciata = false;
function agganciaUscita() {
  if (uscitaAgganciata) return;
  uscitaAgganciata = true;
  try {
    require('electron').app.on('will-quit', () => {
      for (const [dir, figlio] of lavori) { fermaAlbero(figlio, { subito: true }); togli(dir); }
      lavori.clear();
      scriviLavori();
    });
  } catch (_) {}
}

// In prova il programma è uno finto: `FILO_YTDLP_COMANDO` è il comando come JSON, `FILO_FFMPEG` il percorso.
function comandoDiProva() {
  const c = process.env.FILO_YTDLP_COMANDO;
  if (!c) return null;
  try { const a = JSON.parse(c); return Array.isArray(a) && a.length ? a.map(String) : null; } catch (_) { return null; }
}

// yt-dlp per Windows e macOS è un lanciatore che apre un secondo processo: si ferma tutto l'albero, ffmpeg compreso.
// `subito`: Filo sta uscendo, e la cartella si toglie appena il comando torna.
function fermaAlbero(figlio, { subito = false } = {}) {
  alberoProcessi.fermaAlbero(figlio, { subito, gruppo: true, segnale: subito ? 'SIGKILL' : 'SIGTERM' });
}

function eseguiYtdlp(comando, argomenti, { suEvento, fermato, cartella, proxy = '' }) {
  return new Promise((risolvi) => {
    let figlio;
    try {
      figlio = spawn(comando[0], [...comando.slice(1), ...argomenti], {
        // L'Electron di Filo fa da runtime JavaScript per le sfide di YouTube: nessun Node o Deno da installare.
        env: Y.ambiente({ ...process.env, ELECTRON_RUN_AS_NODE: '1', PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }, proxy),
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (e) {
      risolvi({ codice: -1, avvio: e });
      return;
    }
    if (cartella && lavori.has(cartella)) lavori.set(cartella, figlio);
    const leggi = (flusso) => {
      let resto = '';
      flusso.setEncoding('utf8');
      flusso.on('data', (pezzo) => {
        const righe = (resto + pezzo).split(/\r?\n/);
        resto = righe.pop();
        for (const r of righe) { const ev = Y.leggiRiga(r); if (ev) suEvento(ev, r); }
      });
      flusso.on('end', () => { if (resto) { const ev = Y.leggiRiga(resto); if (ev) suEvento(ev, resto); } });
    };
    leggi(figlio.stdout);
    leggi(figlio.stderr);
    const controlla = setInterval(() => { if (fermato()) fermaAlbero(figlio); }, 300);
    figlio.on('error', (e) => { clearInterval(controlla); risolvi({ codice: -1, avvio: e }); });
    figlio.on('close', (codice) => { clearInterval(controlla); risolvi({ codice }); });
  });
}

// Il file prodotto: l'unico «video.*» che non è un pezzo a metà.
function fileUscito(cartella) {
  let migliore = null;
  for (const nome of fs.readdirSync(cartella)) {
    if (!/^video\./.test(nome) || /\.(part|ytdl|temp|tmp)$|\.part-Frag|\.f\d+\./i.test(nome)) continue;
    const p = path.join(cartella, nome);
    const peso = fs.statSync(p).size;
    if (peso > 0 && (!migliore || peso > migliore.peso)) migliore = { p, peso, ext: path.extname(nome) };
  }
  return migliore;
}

// Il titolo è del sito: niente separatori né caratteri vietati da Windows, e al massimo 180 byte, perché Linux e
// macOS fermano un nome a 255 byte e un titolo giapponese ne usa tre per lettera.
function nomeSicuro(titolo, ext) {
  let pulito = String(titolo || '').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^\.+/, '');
  while (Buffer.byteLength(pulito, 'utf8') > 180) pulito = Array.from(pulito).slice(0, -1).join('');
  pulito = pulito.replace(/[\s.]+$/, '');
  if (/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(pulito)) pulito = `video ${pulito}`;
  return `${pulito || 'video'}${ext}`;
}

// yt-dlp scarica `url` in una cartella di lavoro dentro `base()`: la strada di «Salva video come…» e di «Trascrivi» su un
// video in streaming (#1815), con lo stesso proxy, gli stessi programmi e lo stesso aggiornamento. → { uscito, pulisci }
// (la cartella la toglie chi chiama), { motivo, dettaglio } o { annullato }. `su`: fermato(), paese(p), programma(ricevuti,
// totale) mentre scende il programma, tentativo() → (ev, lavoro) per le righe d'avanzamento di un tentativo.
async function scaricaInLavoro({ url, audio, ses, paese, base, strumenti, uscita, su }) {
  // La pagina esce da un proxy (la scheda, o la regola del sito): il programma esce dallo stesso, o non parte (#2301).
  let rete;
  try { rete = await uscita({ ses, url, paese }); } catch (_) { rete = { rifiuto: true, paese }; }
  su.paese(rete && rete.paese);
  if (!rete || rete.rifiuto) return { motivo: 'proxy' };
  if (su.fermato()) return { annullato: true };

  const prendi = async (forza) => {
    const prova = comandoDiProva();
    if (prova) return { comando: prova, ffmpeg: process.env.FILO_FFMPEG || '' };
    // L'audio scende senza unire niente: non aspetta ffmpeg, che pesa più di yt-dlp (#3076).
    const p = await strumenti().pronti({ forza, ffmpeg: !audio, avanza: ({ ricevuti, totale }) => { if (!su.fermato()) su.programma(ricevuti, totale); } });
    return { comando: [p.ytdlp], ffmpeg: p.ffmpeg };
  };
  let programmi;
  try {
    programmi = await prendi(false);
  } catch (e) {
    return { motivo: e && e.motivo ? e.motivo : Y.motivoProgramma(e), dettaglio: e && e.message };
  }
  if (su.fermato()) return { annullato: true };

  let lavoro;
  try {
    lavoro = fs.mkdtempSync(path.join(base(), '.filo-video-'));
  } catch (e) {
    return { motivo: Y.motivoErrore(e && e.message) === 'spazio' ? 'spazio' : 'generico', dettaglio: e && e.message };
  }
  agganciaUscita();
  lavori.set(lavoro, null);
  scriviLavori();
  const pulisci = () => { togli(lavoro); lavori.delete(lavoro); scriviLavori(); };

  const tentativo = async () => {
    const suRiga = su.tentativo();
    let motivo = '';
    let dettaglio = '';
    const esito = await eseguiYtdlp(programmi.comando, Y.argomenti({
      url, cartella: lavoro, audio, ffmpeg: programmi.ffmpeg, nodo: comandoDiProva() || !faDaNode() ? '' : process.execPath,
    }), {
      proxy: rete.proxy || '',
      cartella: lavoro,
      fermato: su.fermato,
      suEvento: (ev, riga) => {
        if (ev.tipo === 'errore') {
          if (!motivo || motivo === 'generico') { motivo = ev.motivo; dettaglio = riga; }
          return;
        }
        suRiga(ev, lavoro);
      },
    });
    // Un programma arrivato che non parte non è la rete: è il computer che lo ferma, o il disco pieno.
    if (esito.avvio) return { motivo: Y.motivoProgramma(esito.avvio) === 'spazio' ? 'spazio' : 'bloccato', dettaglio: `${esito.avvio.code || ''} ${esito.avvio.message || ''}`.trim() };
    if (su.fermato()) return { annullato: true };
    const uscito = fileUscito(lavoro);
    if (esito.codice === 0 && uscito && !motivo) return { uscito };
    return { motivo: motivo || 'generico', dettaglio: dettaglio || `codice ${esito.codice}` };
  };

  try {
    let r = await tentativo();
    // Un errore da programma vecchio: se ne cerca uno nuovo, e se c'è si riprova una volta sola.
    if (r.motivo === 'aggiornare' && !comandoDiProva()) {
      const prima = programmi.comando[0];
      try { programmi = await prendi(true); } catch (_) {}
      if (programmi.comando[0] !== prima && !su.fermato()) {
        for (const n of fs.readdirSync(lavoro)) { try { fs.rmSync(path.join(lavoro, n), { force: true, recursive: true }); } catch (_) {} }
        r = await tentativo();
      }
    }
    if (r.uscito) return { uscito: r.uscito, pulisci };
    pulisci();
    return r;
  } catch (e) {
    pulisci();
    throw e;
  }
}

// `scegli(nome)` → { filePath } | { cancelled } | { error }: la domanda su dove salvare, come per gli altri file.
// `sposta(da, a)`: la consegna nel posto scelto. `sessione` e `paese`: quelli del lavoro da rifare, per «Riprova».
async function salva({ url, titolo = '', audio = false, scope = '', webContents = null, sessione = null, paese = null,
  riusa = '', scegli, sposta, downloads = require('./downloads'), strumenti = () => require('./strumentiVideo').strumenti(),
  uscita = (o) => require('./proxyTab').uscitaPerProgramma(o) }) {
  const ext = audio ? '.m4a' : '.mp4';
  const proposto = nomeSicuro(Y.titoloDaPagina(titolo), ext);
  const voce = downloads.beginManual({ url, filename: proposto, totalBytes: 0, scope, webContents, via: 'streaming', riusa });
  voce.attesa(t(audio ? 'streaming_attesa_audio' : 'streaming_attesa_video'));
  let ses = sessione;
  try { if (!ses && webContents && !webContents.isDestroyed?.()) ses = webContents.session; } catch (_) {}
  const fallisci = (motivo, dettaglio) => {
    if (dettaglio) console.warn('[Filo video] salvataggio non riuscito:', motivo, String(dettaglio).slice(0, 400));
    if (voce.cancelled()) return { ok: false, cancelled: true };
    voce.fail(frase(motivo), { riprovabile: !DEFINITIVI.includes(motivo) });
    // `annunciato`: l'avviso con il perché l'ha già dato la finestra (downloads.js), la pagina non lo ripete.
    return { ok: false, motivo, frase: frase(motivo), annunciato: true };
  };

  let destinazione = null;
  let noAlDialogo = false;
  let titoloVero = '';
  let annunciato = false;
  const chiedi = () => {
    // Aperta la domanda su dove salvare, l'attesa la dice lei.
    if (!destinazione) { voce.attesa(''); destinazione = scegli(nomeSicuro(titoloVero || Y.titoloDaPagina(titolo), ext)); }
    return destinazione;
  };

  // La cartella di lavoro sta accanto a dove finirà il file: la consegna è una rinomina, non la copia di un film.
  const r = await scaricaInLavoro({
    url, audio, ses, paese, base: () => voce.cartella(), strumenti, uscita,
    su: {
      fermato: () => voce.cancelled() || noAlDialogo,
      paese: (p) => voce.paese(p),
      programma: (ricevuti, totale) => {
        if (!annunciato) { annunciato = true; voce.nota(t('streaming_fase_programma'), { azzera: true }); }
        voce.progress(ricevuti, totale);
      },
      tentativo: () => {
        const avanzamento = Y.creaAvanzamento();
        let pezziLetti = false;
        voce.nota(t('streaming_fase_leggo'), { azzera: true });
        return (ev, lavoro) => {
          if (ev.tipo === 'post') {
            if (ev.stato === 'started' && /Merger/i.test(ev.chi)) voce.nota(t('streaming_fase_unisco'));
            return;
          }
          // Il programma scrive i pezzi prima del primo byte: alla prima riga d'avanzamento ci sono già.
          if (!pezziLetti) {
            pezziLetti = true;
            try { avanzamento.pezzi(Y.leggiPezzi(fs.readFileSync(path.join(lavoro, Y.FILE_PEZZI), 'utf8'))); } catch (_) {}
          }
          avanzamento.leggi(ev);
          if (ev.titolo && ev.titolo !== titoloVero) { titoloVero = ev.titolo; voce.nomina(nomeSicuro(titoloVero, ext)); }
          // I primi byte vogliono dire che il video c'è: da qui si chiede dove salvarlo, intanto continua a scendere.
          if (!destinazione) {
            voce.nota('');
            chiedi().then((d) => {
              if (d && (d.cancelled || d.error)) { noAlDialogo = true; voce.cancel(); }
              else voce.cartellaScelta(d);
            });
          }
          const s = avanzamento.stato();
          voce.progress(s.ricevuti, s.totale);
        };
      },
    },
  });
  voce.trasferito();
  if (!r.uscito) {
    if (r.annullato || voce.cancelled()) return { ok: false, cancelled: true };
    // La rete è caduta: riparte da solo appena torna, nel posto già scelto (#4307). La domanda aperta si lascia finire.
    if (r.motivo === 'rete') {
      const d = destinazione ? await destinazione : null;
      if (voce.cancelled()) return { ok: false, cancelled: true };
      if (voce.attende?.({ posto: (d && d.filePath) || '', nota: frase('rete') })) return { ok: false, motivo: 'rete', annunciato: true };
    }
    return fallisci(r.motivo, r.dettaglio);
  }

  try {
    if (voce.cancelled()) return { ok: false, cancelled: true };
    const d = await chiedi();
    if (!d || d.cancelled || voce.cancelled()) { if (!voce.cancelled()) voce.cancel(); return { ok: false, cancelled: true }; }
    if (d.error || !d.filePath) return fallisci('generico', d.error || 'destinazione non disponibile');
    // Il contenitore lo decide il sito (un audio può essere .webm): l'estensione segue il file vero.
    let finale = d.filePath;
    if (path.extname(finale).toLowerCase() !== r.uscito.ext.toLowerCase()) {
      finale = downloads.uniquePath(path.dirname(finale), `${path.basename(finale, path.extname(finale))}${r.uscito.ext}`);
    }
    if (!(await voce.permesso(path.basename(finale)))) return { ok: false, cancelled: true };
    try {
      await sposta(r.uscito.p, finale);
    } catch (e) {
      return fallisci(Y.motivoErrore(e && e.message) === 'spazio' ? 'spazio' : 'generico', e && e.message);
    }
    voce.done(finale);
    return { ok: true, path: finale, filename: path.basename(finale), annunciato: true };
  } finally {
    r.pulisci();
  }
}

// L'audio di un video in streaming per «Trascrivi» (#1815): come «Salva audio come…», ma in una cartella temporanea e
// senza voce nei Download. → { byte } | { motivo } | { annullato }; `spento` nelle build senza la funzione.
// `avanza({ fase: 'programma'|'scarico', ricevuti, totale })`.
async function audioDaTrascrivere({ url, webContents = null, signal = null, avanza = () => {},
  strumenti = () => require('./strumentiVideo').strumenti(), uscita = (o) => require('./proxyTab').uscitaPerProgramma(o) }) {
  if (!require('./funzioniBuild').salvaVideoInStreaming) return { motivo: 'spento' };
  let ses = null;
  try { if (webContents && !webContents.isDestroyed?.()) ses = webContents.session; } catch (_) {}
  const r = await scaricaInLavoro({
    url, audio: true, ses, paese: null, base: () => require('electron').app.getPath('temp'), strumenti, uscita,
    su: {
      fermato: () => !!(signal && signal.aborted),
      paese: () => {},
      programma: (ricevuti, totale) => avanza({ fase: 'programma', ricevuti, totale }),
      tentativo: () => {
        const avanzamento = Y.creaAvanzamento();
        return (ev) => {
          avanzamento.leggi(ev);
          const s = avanzamento.stato();
          avanza({ fase: 'scarico', ricevuti: s.ricevuti, totale: s.totale });
        };
      },
    },
  });
  if (!r.uscito) return r;
  try {
    return { byte: await fs.promises.readFile(r.uscito.p) };
  } finally {
    r.pulisci();
  }
}

// L'indirizzo che yt-dlp scarica per conto di una scheda: quello del riquadro che chiede, o del video cliccato se è
// dello stesso sito. '' se chi chiede non è una pagina web.
function indirizzoPerScheda(sender, delVideo = '') {
  let pagina = '';
  try { pagina = String((sender.frame && sender.frame.url) || sender.url || ''); } catch (_) { pagina = String((sender && sender.url) || ''); }
  if (!/^https?:\/\//i.test(pagina)) return '';
  return indirizzoDaSalvare(pagina, typeof delVideo === 'string' ? delVideo.slice(0, 4000) : '');
}

module.exports = {
  salva, audioDaTrascrivere, scaricaInLavoro, comandoDiProva, MOTIVI, frase, nomeSicuro, fileUscito, pulisciAvanzi,
  indirizzoDaSalvare, indirizzoPerScheda, fermaAlbero,
};
