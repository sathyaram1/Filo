// Il testo dei file dell'editor per i modelli: il riassunto per file che entra nel contesto di Filo al posto del testo
// intero (#379.5), quando rifarlo, e quanto del documento leggono chat, titolo e riassunto (#1475). Logica pura, niente
// DOM né storage; prove in tests/unit/editorSummary.test.mjs.

(function (global) {
  'use strict';

  // Le misure di rilettoDopoRifiuto: una pagina che non le carica la trova tests/unit/moduliDellePagine.test.mjs.
  if (!global.SN_FILO_CONTESTO && typeof require === 'function') require('./filoContesto.js');

  // Sotto questa soglia il testo È già la sua sintesi: basta un estratto, niente chiamata.
  const MIN_WORDS = 60;
  // Si rigenera quando le parole differiscono di almeno ABS OPPURE di almeno RATIO:
  // il più permissivo dei due copre sia un file corto sia uno lungo, senza rigenerare sempre.
  const CHANGE_ABS = 40;
  const CHANGE_RATIO = 0.4;
  // Taglio difensivo sul riassunto iniettato.
  const MAX_SUMMARY = 400;
  // Ripiego finché non c'è un riassunto.
  const EXCERPT_LEN = 200;

  // Quanto del documento leggono i modelli dell'Editor (#1475) e la chat di Filo quando ne legge uno (#1475.1): i 100.000
  // token del contesto di serie della chat di Filo, che stanno anche in un modello da 128.000 insieme al tetto della
  // risposta. Oltre si taglia, e lo si dice a tutti e due.
  const TESTO_AL_MODELLO_MAX = 350000;

  // L'inizio che leggono la chat dell'Editor, il titolo e il riassunto: il primo pezzo, col taglio della chat di Filo, così
  // le due chat leggono lo stesso documento allo stesso modo (#1702.1).
  function testoAlModello(testo, max = TESTO_AL_MODELLO_MAX) {
    const p = pezzoAlModello(testo, 0, max);
    return { testo: p.testo, letti: p.fino, totale: p.totale, tagliato: p.fino < p.totale };
  }

  // Il pezzo di un file dell'Editor o di un documento che legge la chat di Filo: lo stesso tetto, dal carattere `da` per
  // il seguito, senza spezzare un'emoji a nessuno dei due capi.
  function pezzoAlModello(testo, da = 0, max = TESTO_AL_MODELLO_MAX) {
    const t = String(testo == null ? '' : testo).trim();
    let inizio = Math.min(t.length, Math.max(0, Math.floor(Number(da) || 0)));
    const primo = t.charCodeAt(inizio);
    if (inizio > 0 && primo >= 0xDC00 && primo <= 0xDFFF) inizio -= 1;
    let fine = Math.min(t.length, inizio + max);
    const ultimo = t.charCodeAt(fine - 1);
    if (fine < t.length && ultimo >= 0xD800 && ultimo <= 0xDBFF) fine -= 1;
    return { testo: t.slice(inizio, fine), da: inizio, fino: fine, totale: t.length };
  }

  // Un modello dalla finestra più stretta del tetto rifiuta il documento: si rilegge più corto, misurato sul rifiuto con
  // la regola della chat di Filo. null se non è quel rifiuto, o se quello che resterebbe è troppo poco per servire.
  const RILETTO_MIN = 2000;
  function rilettoDopoRifiuto(testo, letto, rifiuto, caratteri) {
    const FC = global.SN_FILO_CONTESTO;
    const misure = FC && letto && letto.letti ? FC.troppoLungo(rifiuto) : null;
    if (!misure) return null;
    const token = FC.tettoDopoRifiuto({ ...misure, caratteri, caratteriTratto: letto.letti });
    const max = Math.floor((token || 0) * FC.CARATTERI_PER_TOKEN);
    if (max < RILETTO_MIN || max >= letto.letti) return null;
    return testoAlModello(testo, max);
  }

  const numero = (n) => Number(n).toLocaleString('it-IT', { useGrouping: true });

  // Per chi scrive, sotto la risposta o nell'avviso; `perCosa` dice quale lavoro ha letto solo l'inizio.
  function notaTaglio(letto, perCosa = '') {
    if (!letto || !letto.tagliato) return '';
    return `Il documento è lungo: ${perCosa ? `${perCosa} ` : ''}ho letto i primi ${numero(letto.letti)} caratteri su ${numero(letto.totale)}.`;
  }

  // Per chi usa la chat di Filo, sotto la risposta: quanto ha letto di un file oltre il tetto e come chiedere il resto.
  function notaPezzo(pezzo) {
    if (!pezzo || !(pezzo.fino < pezzo.totale)) return '';
    const quanto = pezzo.da > 0
      ? `Il documento è lungo: ho letto i caratteri da ${numero(pezzo.da)} a ${numero(pezzo.fino)} su ${numero(pezzo.totale)}.`
      : notaTaglio({ tagliato: true, letti: pezzo.fino, totale: pezzo.totale });
    return `${quanto} Se ti serve il resto, chiedimi di leggere il seguito.`;
  }

  // Per il modello, davanti al testo: sa che il resto esiste e non lo inventa.
  function avvisoTaglio(letto) {
    if (!letto || !letto.tagliato) return '';
    return `(Il documento è più lungo: qui ci sono i primi ${numero(letto.letti)} caratteri su ${numero(letto.totale)}. Il resto non lo vedi: se la richiesta lo riguarda, dillo.)`;
  }

  // Per il modello, attorno a un pezzo letto dalla chat (file dell'Editor e documento dal disco): un posto solo per dove
  // riprendere e per come lo si dice, così i due non ricevono indicazioni diverse (#2885.1). `letti`: quanto del pezzo
  // resta davanti al modello; `fuori`/`parziale`: la ripartizione delle letture del turno l'ha tolto o accorciato.
  // `avviso` va subito sotto l'intestazione, prima del testo: nei turni dopo l'esito arriva a pagine, e il modello che ha
  // davanti solo la prima deve trovarci da dove riprendere (#1702.1).
  function righePezzo({ soggetto, cosa, chiamata, da = 0, totale = 0, letti = 0, fuori = false, parziale = false }) {
    const rileggi = (n) => (n > 0 ? `${chiamata} e da: ${n}` : chiamata);
    if (fuori) return { fuori: global.SN_FILO_CONTESTO.avvisoRipartizione({ soggetto, rileggi, da, fuori: true }) };
    if (totale > 0 && da >= totale) {
      return { finito: `[${soggetto}: è lungo ${totale} caratteri, e dal carattere ${da} non c'è altro da leggere: il ${cosa} finisce prima.]` };
    }
    const fino = da + letti;
    const intervallo = totale > 0 && !(da === 0 && fino >= totale) ? `caratteri da ${da} a ${fino} su ${totale}` : '';
    const avviso = parziale
      ? global.SN_FILO_CONTESTO.avvisoRipartizione({ soggetto, rileggi, fino, totale })
      : totale > 0 && fino < totale
        ? `[Il ${cosa} continua oltre quello che Filo legge in una volta: il seguito con ${rileggi(fino)}. `
          + 'Sotto la tua risposta Filo dice all\'utente quanto hai letto.]'
        : '';
    return { intervallo, avviso, fino };
  }

  // Albero PM-like (doc → paragraph/heading/list… → text), blocchi separati da newline.
  // Robusto a nodi mancanti o forme inattese.
  function plainText(content) {
    const root = content && content.content ? content : (content && content.meta ? content.content : content);
    if (!root || !Array.isArray(root.content)) return '';
    const BLOCK = new Set(['paragraph', 'heading', 'blockquote', 'listItem', 'bulletList', 'orderedList', 'codeBlock']);
    let out = '';
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (typeof node.text === 'string') { out += node.text; return; }
      // Una riga di tabella è una riga di testo, con le celle divise.
      if (node.type === 'tableRow') { out += `${(node.content || []).map((c) => plainText({ content: [c] })).join('\t')}\n`; return; }
      if (Array.isArray(node.content)) {
        node.content.forEach(walk);
      }
      if (BLOCK.has(node.type) && !out.endsWith('\n')) out += '\n';
    };
    if (Array.isArray(root.content)) root.content.forEach(walk);
    return out.replace(/\n{3,}/g, '\n\n').trim();
  }

  function fileText(file) {
    if (!file) return '';
    return plainText(file.content);
  }

  function countWords(text) {
    const t = String(text == null ? '' : text).trim();
    if (!t) return 0;
    return t.split(/\s+/).filter(Boolean).length;
  }

  function fileWords(file) {
    return countWords(fileText(file));
  }

  // Nessun riassunto → non fresco.
  // Riassunto senza firma → fresco: non si rigenera ciò che è mantenuto altrove.
  function isSummaryFresh(file, currentWords) {
    const meta = (file && file.meta) || {};
    if (!meta.summary) return false;
    const sig = meta.summarySig;
    if (sig == null || typeof sig.words !== 'number') return true;
    return stessoTesto(sig, file, currentWords);
  }

  function pocoCambiato(sig, now) {
    const threshold = Math.max(CHANGE_ABS, Math.round(CHANGE_RATIO * sig.words));
    return Math.abs(now - sig.words) < threshold;
  }

  // Il testo è ancora quello firmato in `sig`: poche parole di differenza e lo stesso argomento (#1697).
  function stessoTesto(sig, file, currentWords) {
    if (!sig || typeof sig.words !== 'number') return false;
    return pocoCambiato(sig, Number.isFinite(currentWords) ? currentWords : fileWords(file))
      && !argomentoCambiato(sig, fileText(file));
  }

  // Un riassunto fermato dal tetto rifatto sullo stesso testo si ferma uguale, e si paga ogni volta (#1302):
  // si riprova solo quando il file è cambiato quanto basta per meritarne uno nuovo.
  function fallitoSuQuestoTesto(file, words) {
    return stessoTesto(file && file.meta && file.meta.summaryFailSig, file, words);
  }

  function needsSummary(file, opts) {
    const o = opts || {};
    const minWords = Number.isFinite(o.minWords) ? o.minWords : MIN_WORDS;
    const words = fileWords(file);
    if (words < minWords) return false;
    return !isSummaryFresh(file, words) && !fallitoSuQuestoTesto(file, words);
  }

  // Firma da salvare insieme al riassunto, per il confronto futuro.
  function makeSig(file) {
    return { words: fileWords(file), at: Date.now(), parole: impronta(fileText(file)) };
  }

  // Le parole che dicono di cosa parla il testo: le più frequenti fra quelle di almeno quattro lettere.
  const IMPRONTA_MAX = 60;
  const paroleDi = (testo) => String(testo || '').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || [];
  function impronta(testo) {
    const conta = new Map();
    for (const p of paroleDi(testo)) conta.set(p, (conta.get(p) || 0) + 1);
    return [...conta].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, IMPRONTA_MAX).map(([p]) => p);
  }

  // Riscritto su un altro argomento con lo stesso numero di parole (#1697): di quelle di prima ne resta meno di metà.
  // Si cercano nel testo intero, così aggiungere non conta mai come cambiare.
  function argomentoCambiato(sig, testo) {
    const prima = sig && Array.isArray(sig.parole) ? sig.parole : [];
    if (prima.length < 3) return false;
    const ora = new Set(paroleDi(testo));
    return prima.filter((p) => ora.has(p)).length / prima.length < 0.5;
  }

  // Un titolo che l'utente non ha scritto segue il contenuto (#1570): con la stessa soglia del riassunto, o quando
  // l'argomento cambia, e nella sua stessa chiamata. Quello scritto a mano non cambia mai da solo; il primo lo dà il
  // tiro a 100 parole. Una risposta che non l'ha portato (tagliata, o senza la riga del titolo) non si richiede sullo
  // stesso testo: ogni pausa nella scrittura sarebbe una chiamata pagata.
  function titoloDaRifare(file, currentWords) {
    const meta = (file && file.meta) || {};
    if (meta.titleManual || !meta.titleAuto) return false;
    if (stessoTesto(meta.titleFailSig, file, currentWords)) return false;
    const sig = meta.titleSig;
    if (sig == null || typeof sig.words !== 'number') return true;
    return !stessoTesto(sig, file, currentWords);
  }

  // La risposta della chiamata unica: «TITOLO: …» e «RIASSUNTO: …». Senza etichette è tutta riassunto, e il titolo resta.
  function titoloERiassunto(raw) {
    const testo = String(raw == null ? '' : raw);
    const parti = { prima: [], titolo: [], riassunto: [] };
    let dove = 'prima';
    for (const riga of testo.split(/\r?\n/)) {
      const m = riga.match(/^\s*[*_#]*\s*(titolo|riassunto)\s*[*_]*\s*[:\-–—]\s*[*_]*\s*(.*)$/i);
      if (m) { dove = m[1].toLowerCase(); parti[dove].push(m[2]); } else parti[dove].push(riga);
    }
    if (dove === 'prima') return { titolo: '', riassunto: testo.trim() };
    const unisci = (righe) => righe.join('\n').replace(/[*_]+$/, '').trim();
    return { titolo: unisci(parti.titolo).split('\n')[0].trim(), riassunto: unisci(parti.riassunto) };
  }

  function clip(s, n) {
    const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    return t.length > n ? t.slice(0, n).trim() + '…' : t;
  }

  function summaryFor(file) {
    const meta = (file && file.meta) || {};
    if (meta.summary && String(meta.summary).trim()) {
      return { text: clip(meta.summary, MAX_SUMMARY), source: 'ai' };
    }
    const excerpt = clip(fileText(file), EXCERPT_LEN);
    if (excerpt) return { text: excerpt, source: 'excerpt' };
    return { text: '(vuoto)', source: 'empty' };
  }

  // È questo che entra nel contesto di Filo: riassunti, non testo integrale.
  function buildContextFiles(collection) {
    const files = (collection && Array.isArray(collection.files)) ? collection.files : [];
    return files.map((f) => {
      const meta = (f && f.meta) || {};
      const s = summaryFor(f);
      return {
        id: f && f.id,
        title: (meta.title && String(meta.title).trim()) || 'Documento senza titolo',
        summary: s.text,
        source: s.source,
      };
    });
  }

  // Rende i riassunti in un blocco di testo per il prompt. Ogni riga porta l'id
  // del file (serve a Filo per chiederne il contenuto con LEGGI_FILE). Titoli e
  // riassunti arrivano recintati: un appunto lo può scrivere il modello (#592.4).
  function renderForPrompt(contextFiles) {
    const list = Array.isArray(contextFiles) ? contextFiles : [];
    if (!list.length) return '';
    if (!global.SN_ESTERNO && typeof require === 'function') require('./contenutoEsterno.js');
    const E = global.SN_ESTERNO;
    if (!E) throw new Error('SN_ESTERNO mancante: carica shared/contenutoEsterno.js prima di editorSummary.js');
    return E.imbusta({
      tipo: 'TESTO_SALVATO',
      conIntestazione: true,
      testo: list.map((f) => E.neutralizza(`- [${f.id}] ${f.title}: ${f.summary}`, { unaRiga: true })).join('\n'),
    });
  }

  global.SN_EDITOR_SUMMARY = {
    MIN_WORDS,
    CHANGE_ABS,
    CHANGE_RATIO,
    MAX_SUMMARY,
    TESTO_AL_MODELLO_MAX,
    testoAlModello,
    pezzoAlModello,
    rilettoDopoRifiuto,
    notaTaglio,
    notaPezzo,
    avvisoTaglio,
    righePezzo,
    plainText,
    fileText,
    countWords,
    fileWords,
    isSummaryFresh,
    needsSummary,
    makeSig,
    titoloDaRifare,
    titoloERiassunto,
    summaryFor,
    buildContextFiles,
    renderForPrompt,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
