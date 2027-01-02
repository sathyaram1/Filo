// I tipi di file che Filo apre e offre al sistema (#4487), un elenco solo: le famiglie, i nomi che si leggono in Esplora
// file, come li chiamano Linux (mime) e Mac (uti). Ne nascono il registro di Windows, la voce di Linux, la ricetta del
// pacchetto (package.json) e Preferenze. Sentinella: tests/unit/tipiDiFile.test.mjs.
(function (global) {
  'use strict';

  const L = global.SN_LINGUAGGI_CODICE;

  // Un .bat col doppio clic si esegue: offrirsi lì metterebbe Filo fra l'utente e il suo programma.
  const MAI_OFFERTI = Object.freeze(['bat', 'cmd']);

  const PAGINE = { html: 'text/html', htm: 'text/html', xhtml: 'application/xhtml+xml' };
  const FOTO = {
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif',
    bmp: 'image/bmp', svg: 'image/svg+xml', ico: 'image/vnd.microsoft.icon', apng: 'image/apng',
  };
  const VIDEO = {
    mp4: 'video/mp4', m4v: 'video/x-m4v', webm: 'video/webm', ogv: 'video/ogg', mov: 'video/quicktime', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
    wmv: 'video/x-ms-wmv', mpg: 'video/mpeg', mpeg: 'video/mpeg', m2ts: 'video/mp2t', '3gp': 'video/3gpp', flv: 'video/x-flv',
  };
  const AUDIO = {
    mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/x-wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg',
    opus: 'audio/x-opus+ogg', weba: 'audio/webm',
  };
  const DOCUMENTI = {
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', odt: 'application/vnd.oasis.opendocument.text',
    docm: 'application/vnd.ms-word.document.macroEnabled.12', dotx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.template',
    ott: 'application/vnd.oasis.opendocument.text-template',
  };
  const FOGLI = {
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', xlsm: 'application/vnd.ms-excel.sheet.macroEnabled.12',
    xls: 'application/vnd.ms-excel', ods: 'application/vnd.oasis.opendocument.spreadsheet', csv: 'text/csv', tsv: 'text/tab-separated-values',
  };
  const ARCHIVI = { zip: 'application/zip', '7z': 'application/x-7z-compressed', rar: 'application/vnd.rar' };

  // Testi e codice: i linguaggi che l'Editor riconosce, meno ciò che ha già la sua famiglia. Un .ts è codice: se dentro
  // c'è un video lo scopre chi lo apre.
  function testi() {
    const altrove = { ...PAGINE, ...FOTO, ...FOGLI };
    const ext = {};
    for (const l of Object.values(L.LINGUE)) {
      for (const e of l.ext) if (!altrove[e] && !MAI_OFFERTI.includes(e)) ext[e] = (l.mime || [])[0] || 'text/plain';
    }
    ext.log = 'text/x-log';
    return ext;
  }
  const delCodice = L.associazioni({ log: true, txt: true });

  // `tipo`: il nome nella colonna Tipo di Esplora file. `plurale`: nelle frasi, con l'articolo. `propone`: la proposta di
  // diventare predefinito (i documenti, i fogli e il codice di solito si modificano nel loro programma).
  // `mime` e `uti`: gli altri nomi con cui un sistema li chiama, oltre a quelli delle estensioni.
  const FAMIGLIE = Object.freeze([
    { id: 'foto', tipo: 'Foto', nome: 'Foto', plurale: 'le foto', genere: 'f', progid: 'Filo.Foto', propone: true, ext: FOTO, mime: ['image/x-icon', 'image/x-ms-bmp'],
      uti: ['public.jpeg', 'public.png', 'com.compuserve.gif', 'org.webmproject.webp', 'public.avif', 'com.microsoft.bmp', 'public.svg-image', 'com.microsoft.ico'] },
    { id: 'pdf', tipo: 'Documento PDF', nome: 'PDF', plurale: 'i PDF', genere: 'm', progid: 'Filo.Pdf', propone: true, ext: { pdf: 'application/pdf' }, uti: ['com.adobe.pdf'] },
    { id: 'video', tipo: 'Video', nome: 'Video', plurale: 'i video', genere: 'm', progid: 'Filo.Video', propone: true, ext: VIDEO, uti: ['public.movie'] },
    { id: 'audio', tipo: 'Audio', nome: 'Audio', plurale: 'gli audio', genere: 'm', progid: 'Filo.Audio', propone: true, ext: AUDIO, mime: ['audio/x-m4a', 'audio/wav', 'audio/x-flac', 'audio/opus', 'audio/x-vorbis+ogg'],
      uti: ['public.mp3', 'public.mpeg-4-audio', 'com.apple.m4a-audio', 'public.aac-audio', 'com.microsoft.waveform-audio', 'org.xiph.flac', 'org.xiph.ogg-audio', 'org.xiph.opus'] },
    { id: 'pagine', tipo: 'Pagina web', nome: 'Pagine web', plurale: 'le pagine web', genere: 'f', progid: 'Filo.PaginaWeb', propone: true, ext: PAGINE, uti: ['public.html', 'public.xhtml'] },
    { id: 'documenti', tipo: 'Documento', nome: 'Documenti', plurale: 'i documenti', genere: 'm', progid: 'Filo.Documento', ext: DOCUMENTI,
      uti: ['org.openxmlformats.wordprocessingml.document', 'org.oasis-open.opendocument.text'] },
    // Non è un archivio né un documento Word, ma in Preferenze sta coi documenti: una riga per un tipo solo è di troppo.
    { id: 'firmati', tipo: 'Documento firmato', riga: 'documenti', progid: 'Filo.Firmato', ext: { p7m: 'application/pkcs7-mime' }, uti: [] },
    { id: 'fogli', tipo: 'Foglio di calcolo', nome: 'Fogli di calcolo', plurale: 'i fogli di calcolo', genere: 'm', progid: 'Filo.Foglio', ext: FOGLI,
      uti: ['org.openxmlformats.spreadsheetml.sheet', 'org.openxmlformats.spreadsheetml.sheet.macroenabled', 'com.microsoft.excel.xls', 'org.oasis-open.opendocument.spreadsheet',
        'public.comma-separated-values-text', 'public.tab-separated-values-text'] },
    { id: 'archivi', tipo: 'Archivio', nome: 'Archivi', plurale: 'gli archivi', genere: 'm', progid: 'Filo.Archivio', propone: true, ext: ARCHIVI, mime: ['application/x-zip-compressed', 'application/x-rar'],
      uti: ['public.zip-archive', 'org.7-zip.7-zip-archive', 'com.rarlab.rar-archive'] },
    // Il ProgID è quello che l'opzione «Apri i file di codice con Filo» usava già: chi l'ha scelta la tiene.
    { id: 'testi', tipo: 'Testo o codice', nome: 'Testo e codice', plurale: 'testo e codice', genere: 'm', progid: 'Filo.Codice', ruoloMac: 'Editor', ext: testi(), mime: delCodice.mime, uti: delCodice.uti },
  ].map((f) => Object.freeze({ ...f, riga: f.riga || f.id })));

  const PER_EXT = new Map(FAMIGLIE.flatMap((f) => Object.keys(f.ext).map((e) => [e, f])));
  const ESTENSIONI = Object.freeze([...PER_EXT.keys()]);
  const estensione = (p) => { const m = /\.([^.\\/]+)$/.exec(String(p || '')); return m ? m[1].toLowerCase() : ''; };
  const famigliaDi = (percorso) => PER_EXT.get(estensione(percorso)) || null;
  const mimeDi = (ext) => { const f = PER_EXT.get(ext); return f ? f.ext[ext] : ''; };
  const mimeDella = (f) => [...new Set([...Object.values(f.ext), ...(f.mime || [])])];

  // Le righe di Preferenze, nell'ordine: prima ciò che si guarda, poi ciò che di solito si modifica altrove.
  const RIGHE = Object.freeze(FAMIGLIE.filter((f) => f.riga === f.id)
    .map((f) => Object.freeze({ id: f.id, nome: f.nome, plurale: f.plurale, genere: f.genere, propone: !!f.propone, ext: Object.freeze(FAMIGLIE.filter((x) => x.riga === f.id).flatMap((x) => Object.keys(x.ext))) })));
  const riga = (id) => RIGHE.find((r) => r.id === id) || null;

  // `mimeTypes` della voce di menu di Linux.
  const perLinux = () => [...new Set(FAMIGLIE.flatMap(mimeDella))];
  // CFBundleDocumentTypes del Mac. Dove ci sono i tipi del Mac le estensioni della stessa voce non contano: due voci.
  // «Alternate»: installato, Filo non si prende il doppio clic di nessuno.
  function perMac() {
    const voce = (f, nome, resto) => ({ CFBundleTypeName: nome, CFBundleTypeRole: f.ruoloMac || 'Viewer', LSHandlerRank: 'Alternate', ...resto });
    return FAMIGLIE.flatMap((f) => [
      ...(f.uti.length ? [voce(f, f.tipo, { LSItemContentTypes: [...f.uti] })] : []),
      voce(f, f.uti.length ? `${f.tipo} (altre estensioni)` : f.tipo, { CFBundleTypeExtensions: Object.keys(f.ext) }),
    ]);
  }

  // «.jpg, .png e .gif»: le prime, poi quante ne restano. Se ne resta una sola si scrive lei.
  function elenca(ext, max = 4) {
    const v = ext.map((e) => `.${e}`);
    if (v.length > max + 1) return `${v.slice(0, max).join(', ')} e altre ${v.length - max}`;
    return v.length > 1 ? `${v.slice(0, -1).join(', ')} e ${v[v.length - 1]}` : v[0] || '';
  }

  // Chi apre una riga, da [{ nome, ext }]: «Filo», o «Filo per .jpg, Foto per .png e .gif». '' se non si sa.
  function inParole(chi) {
    if (!chi) return '';
    if (!chi.length) return 'nessun programma';
    return chi.length === 1 ? chi[0].nome : chi.map((c) => `${c.nome} per ${elenca(c.ext, 3)}`).join(', ');
  }

  global.SN_TIPI_DI_FILE = Object.freeze({ FAMIGLIE, RIGHE, ESTENSIONI, MAI_OFFERTI, riga, estensione, famigliaDi, mimeDi, mimeDella, perLinux, perMac, elenca, inParole });
})(typeof globalThis !== 'undefined' ? globalThis : this);
