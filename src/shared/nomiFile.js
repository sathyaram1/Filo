// Nomi sensati per i file dell'utente (#950): quali file Filo sa leggere per dargli un nome, come si pulisce
// il nome proposto da un modello, quando un nome «non dice niente». Logica pura, niente disco: il servizio è
// src/main/services/nomiFile.js. Regole: tests/unit/nomiFile.test.mjs.

(function (global) {
  'use strict';

  // Senza estensione. Un nome che riassume un documento sta in poche parole: il tetto ferma solo una risposta
  // andata storta, e tagliando lo si dice a chi guarda (la casella mostra il nome intero, modificabile).
  const MAX_BASE = 120;

  const IMMAGINI = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.heif', '.tif', '.tiff']);
  // Di un video si guarda un fotogramma (#1266).
  const VIDEO = new Set(['.mp4', '.mov', '.m4v', '.3gp', '.webm', '.mkv', '.avi']);
  // I documenti di testo di Word e LibreOffice: chi li apre, li legge, li cerca o ne fa una copia usa questo elenco.
  const SCRITTI = new Set(['.docx', '.docm', '.dotx', '.odt', '.ott']);
  const DOCUMENTI = new Set([...SCRITTI, '.pptx', '.odp', '.xlsx', '.ods']);
  // I file di configurazione (.ini, .env, .conf…) restano fuori: un programma li cerca per nome.
  const TESTO = new Set(['.txt', '.md', '.markdown', '.csv', '.tsv', '.log', '.json', '.xml', '.srt', '.vtt', '.tex']);

  function scomponi(nome) {
    const s = String(nome == null ? '' : nome);
    const i = s.lastIndexOf('.');
    if (i <= 0 || i === s.length - 1) return { base: s, ext: '' };
    return { base: s.slice(0, i), ext: s.slice(i) };
  }

  // L'estensione di un documento di testo di Word o LibreOffice, minuscola; '' per tutto il resto.
  function estensioneScritto(nome) {
    const e = /\.[a-z]+$/i.exec(String(nome == null ? '' : nome));
    return e && SCRITTI.has(e[0].toLowerCase()) ? e[0].toLowerCase() : '';
  }

  // 'pdf' | 'immagine' | 'video' | 'documento' | 'testo' | null (Filo non sa leggerlo).
  function tipoDi(nome) {
    const s = String(nome == null ? '' : nome);
    const base = s.split(/[\\/]/).pop();
    if (!base || base.startsWith('.')) return null;
    const ext = scomponi(base).ext.toLowerCase();
    if (ext === '.pdf') return 'pdf';
    if (IMMAGINI.has(ext)) return 'immagine';
    if (VIDEO.has(ext)) return 'video';
    if (DOCUMENTI.has(ext)) return 'documento';
    if (TESTO.has(ext)) return 'testo';
    return null;
  }

  // Caratteri che girano il testo o non si vedono: «fattura<RLO>fdp.exe» si leggerebbe al contrario.
  const INVISIBILI = /[​-‏‪-‮⁠-⁯﻿­]/g;
  const CONTROLLO = /[\u0000-\u001f\u007f-\u009f]/g;
  // I nomi che Windows dà ai suoi dispositivi, con qualunque estensione: un file «NUL.txt» non si crea, o scrive altrove.
  const RISERVATI_WIN = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(?=\.|$)/i;
  const nonRiservato = (nome) => String(nome == null ? '' : nome).replace(RISERVATI_WIN, '$1 (file)');
  const ESTENSIONI_NOTE = new RegExp(`\\.(${['pdf', 'doc', 'ppt', 'xls', ...[...IMMAGINI, ...VIDEO, ...DOCUMENTI, ...TESTO].map((e) => e.slice(1))].join('|')})$`, 'i');
  const NESSUN_NOME = /^nessun\s+nome\b/i;

  function nomeVisibile(nome) {
    return String(nome == null ? '' : nome).replace(INVISIBILI, '').replace(CONTROLLO, ' ');
  }

  function tagliaAllaParola(s, max) {
    const segni = Array.from(s);
    if (segni.length <= max) return s;
    const corto = segni.slice(0, max).join('');
    const spazio = corto.lastIndexOf(' ');
    return (spazio > max / 2 ? corto.slice(0, spazio) : corto).trim();
  }

  // Dal testo del modello (o scritto dall'utente nella casella) al nome senza estensione; '' se non resta niente.
  // L'estensione non la decide mai chi propone: se la riscrive in coda, si toglie.
  function pulisci(proposta, { ext = '' } = {}) {
    let s = String(proposta == null ? '' : proposta).replace(/\r/g, '');
    s = s.split('\n').map((r) => r.trim()).find(Boolean) || '';
    s = s.replace(INVISIBILI, '').replace(CONTROLLO, ' ');
    s = s.replace(/^(nome( del file)?|nome proposto|file ?name|name)\s*[:=]\s*/i, '');
    s = s.replace(/[*_`#]{2,}|^[*_`#]+|[*_`#]+$/g, '').trim();
    s = s.replace(/^["'«“‘]+|["'»”’]+$/g, '').trim();
    if (NESSUN_NOME.test(s)) return '';
    const e = String(ext || '');
    if (e && s.toLowerCase().endsWith(e.toLowerCase())) s = s.slice(0, s.length - e.length);
    else s = s.replace(ESTENSIONI_NOTE, '');
    s = s.replace(/\s*:\s*/g, ' - ').replace(/[\\/]/g, '-').replace(/[<>"|?*]/g, '');
    s = s.replace(/\s+/g, ' ').replace(/\s*-\s*-+\s*/g, ' - ').trim();
    s = s.replace(/^[.\-\s]+/, '').replace(/[.\s]+$/, '');
    s = tagliaAllaParola(s, MAX_BASE).replace(/[.\s]+$/, '');
    return nonRiservato(s);
  }

  // Mai sovrascrivere: «Bolletta.pdf» c'è già → «Bolletta (2).pdf». `esiste(nome)` lo dice il disco.
  function nomeLibero(nome, esiste) {
    if (!esiste(nome)) return nome;
    const { base, ext } = scomponi(nome);
    for (let n = 2; n < 10000; n++) {
      const c = `${base} (${n})${ext}`;
      if (!esiste(c)) return c;
    }
    return '';
  }

  // Parole che da sole non dicono cos'è un file: le mettono le fotocamere, gli scanner, i programmi.
  const GENERICHE = new Set([
    'scan', 'scans', 'scansione', 'scansionato', 'scanned', 'img', 'image', 'images', 'immagine', 'dsc', 'dscn', 'dcim',
    'pxl', 'mvimg', 'photo', 'foto', 'pic', 'picture', 'screenshot', 'screen', 'shot', 'schermata', 'cattura',
    'document', 'documento', 'doc', 'docs', 'file', 'files', 'download', 'downloads', 'untitled', 'senza', 'titolo',
    'unnamed', 'nuovo', 'nuova', 'new', 'copy', 'copia', 'export', 'output', 'out', 'print', 'stampa', 'temp', 'tmp',
    'page', 'pagina', 'attachment', 'allegato', 'whatsapp', 'telegram', 'signal', 'wa', 'pdf', 'jpg', 'jpeg', 'png',
    'at', 'alle', 'del', 'di', 'da', 'the', 'of', 'and', 'e', 'pm', 'am', 'version', 'versione', 'final', 'finale',
    'gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic', 'jan', 'may', 'jun', 'jul',
    'aug', 'sep', 'oct', 'dec', 'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto',
    'settembre', 'ottobre', 'novembre', 'dicembre', 'january', 'february', 'march', 'april', 'june', 'july',
    'august', 'september', 'october', 'november', 'december',
    'vid', 'video', 'mov', 'movie', 'clip', 'rec', 'recording', 'registrazione', 'schermo', 'heic', 'tif', 'tiff', 'mp4',
  ]);

  // I nomi di serie delle app e dei sistemi (#1266): il prefisso non dice niente, quello che segue si giudica come
  // sempre («CamScanner 03-01-2026 10.12» sì, «CamScanner contratto affitto» no).
  // La fine del prefisso è un separatore qualunque, anche «_» («GeniusScan_20260301»).
  const SERIE = [
    'cam\\s?scanner', 'adobe\\s+scan', '(?:microsoft|office)\\s+lens', 'genius\\s?scan',
    'nuov[oa]\\s+(?:documento\\s+di\\s+testo|documento\\s+di\\s+microsoft\\s+word|foglio\\s+di\\s+lavoro\\s+di\\s+microsoft\\s+excel'
      + '|presentazione\\s+di\\s+microsoft\\s+powerpoint|immagine\\s+bitmap|documento\\s+rtf)',
    'new\\s+(?:text\\s+document|microsoft\\s+word\\s+document|microsoft\\s+excel\\s+worksheet'
      + '|microsoft\\s+powerpoint\\s+presentation|bitmap\\s+image|rich\\s+text\\s+document)',
    'senza\\s+nome', '(?:documento|presentazione|foglio(?:\\s+di\\s+lavoro)?|disegno|modulo)\\s+senza\\s+titolo',
    'untitled\\s+(?:document|presentation|spreadsheet|drawing|form)',
  ].map((s) => new RegExp(`^${s}(?![\\p{L}\\p{N}])`, 'iu'));
  // Gli screenshot di Android finiscono col nome dell'app che si vedeva: «Screenshot_20260301-101233_Chrome», su Samsung
  // anche in più parole («…_Google Play Store»), su Xiaomi data coi trattini e pacchetto («…-12-33-123_com.android.chrome»).
  // Le parole dell'app hanno la maiuscola: «…_Chrome ricevuta» l'ha scritto qualcuno, e resta.
  // Senza la «i»: con lei \p{Lu} prenderebbe anche le minuscole.
  const SCREENSHOT_ANDROID = /^(?:[Ss]creenshot|SCREENSHOT)[_-](?:\d{8}[-_]\d{6}|\d{4}(?:-\d{2}){5}(?:-\d{1,3})?)(?:_[^_\s]+(?: [\p{Lu}\p{N}][^_\s]*)*)?$/u;

  // Vero se il nome non dice niente del contenuto: «scan_00231», «IMG_20260301_1012», «document (3)», un codice.
  // Decide quali scaricamenti rinominare da soli e quali file di una cartella proporre: un nome scelto da
  // qualcuno non si tocca senza che l'utente lo chieda.
  function nomeSenzaSenso(nome) {
    const { base } = scomponi(nomeVisibile(nome).trim());
    let b = base.trim();
    if (!b) return true;
    if (/^[0-9a-f-]{8,}$/i.test(b)) return true;
    // «… (1)»: la copia che Windows numera quando lo stesso file arriva due volte.
    if (SCREENSHOT_ANDROID.test(b.replace(/ ?\(\d{1,3}\)$/, ''))) return true;
    // Molti siti riscrivono gli spazi: «Adobe_Scan_1_mar_2026», «New-Text-Document».
    b = b.replace(/[\s_-]+/g, ' ');
    const serie = SERIE.find((r) => r.test(b));
    if (serie) b = b.replace(serie, '');
    const pezzi = b.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    for (const p of pezzi) {
      const lettere = p.replace(/\p{N}+/gu, '');
      const misto = lettere.length && lettere.length < p.length;
      if (misto && (p.length >= 5 || /^[0-9a-f]+$/i.test(p))) continue;
      if (Array.from(lettere).length < 2) continue;
      if (GENERICHE.has(lettere.toLowerCase())) continue;
      return false;
    }
    return true;
  }

  // Un percorso sul disco di questo computer (assoluto, con ~ o con la lettera del disco), non un indirizzo web. Due
  // separatori in testa (`\\host`, `//host`, `\\?\UNC`) o `\??\` portano a un altro computer: non sono un file da qui (#1499).
  function percorsoLocale(p) {
    const s = String(p || '').trim();
    return !!s && !/^[a-z][a-z0-9+.-]*:\/\//i.test(s) && /^([\\/]|~([\\/]|$)|[a-z]:[\\/])/i.test(s)
      && !/^(?:[\\/]{2}|[\\/]\?\?[\\/])/.test(s);
  }

  // Il file che un bottone dei documenti apre: uno di questo computer, o uno di rete che il main ha visto dentro una
  // cartella dell'elenco (`inElenco`, l'esito della regola di #1499.1: l'elenco la pagina non lo conosce).
  function fileDelBottone(p, inElenco) {
    const s = String(p || '').trim();
    return percorsoLocale(s) || (inElenco === true && /^(?:[\\/]{2}[^\\/?.]|[a-z]:[\\/])/i.test(s));
  }

  global.SN_NOMI_FILE = { MAX_BASE, DOCUMENTI, estensioneScritto, scomponi, tipoDi, pulisci, nonRiservato, nomeLibero, nomeSenzaSenso, nomeVisibile, percorsoLocale, fileDelBottone };
})(typeof globalThis !== 'undefined' ? globalThis : self);
