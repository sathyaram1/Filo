// La riga che dice all'utente quale indirizzo Filo ha fermato per sicurezza e perché (#482). PURA, senza electron.
// Non decide cosa fermare (isWebUnsafeNav in tabs.js, navigazioneVersoFilo.js) e non offre «Apri comunque»: qui non c'è niente da scavalcare.
// Prova: tests/unit/indirizzoFermato.test.mjs.

// L'indirizzo lo può aver scritto una pagina o un modello: si accorcia in mezzo, così restano l'inizio e il nome del file.
const MAX_PERCORSO = 56;
const MAX_SCHEMA = 24;

function accorciato(s, max = MAX_PERCORSO) {
  // Per caratteri interi, non per unità UTF-16: un taglio in mezzo a un'emoji lascerebbe un «�».
  const t = Array.from(String(s || '').replace(/\s+/g, ' ').trim());
  if (t.length <= max) return t.join('');
  const testa = Math.ceil((max - 1) / 3);
  return `${t.slice(0, testa).join('')}…${t.slice(t.length - (max - 1 - testa)).join('')}`;
}

function decodificato(s) {
  try { return decodeURIComponent(s); } catch (_) { return s; }
}

// { testo, chiave } della notifica, o null se l'indirizzo non si legge. La chiave tiene una notifica per indirizzo.
function avvisoIndirizzoFermato(rawUrl) {
  let u;
  try { u = new URL(String(rawUrl || '').trim()); } catch (_) { return null; }
  const schema = u.protocol.toLowerCase();
  let testo;
  if (schema === 'file:') {
    // file:///C:/x arriva come «/C:/x»: la barra davanti alla lettera del disco non è del percorso.
    // Così anche «~/x», che arriva come «/~/x».
    const percorso = decodificato(u.pathname).replace(/^\/(?=[a-z]:|~(?:\/|$))/i, '') || '/';
    if (u.hostname) testo = `Percorso di rete bloccato per sicurezza: ${accorciato(`//${u.hostname}${percorso}`)}`;
    else if (/\/$/.test(percorso)) testo = `Cartella del computer bloccata per sicurezza: ${accorciato(percorso)}`;
    else testo = `File del computer bloccato per sicurezza: ${accorciato(percorso)}`;
  } else if (schema === 'filo:') {
    // Lo ferma solo il confine fra i siti e Filo (#1506): le pagine di Filo restano raggiungibili dal suo menu.
    testo = 'Un sito non può aprire le pagine di Filo';
  } else if (/^[a-z]:$/.test(schema)) {
    // «C:\Users\…» scritto così si legge come lo schema «c:»: è un percorso di Windows, e si mostra com'è.
    testo = `File del computer bloccato per sicurezza: ${accorciato(String(rawUrl).trim())}`;
  } else {
    testo = `Indirizzo «${accorciato(schema, MAX_SCHEMA)}» bloccato per sicurezza`;
  }
  return { testo, chiave: `indirizzo-fermato:${testo}` };
}

// Un .doc non è un .docx (#3494): chi lo dà a Filo deve sapere perché quello si apre e questo no. '' per gli altri.
function fraseFormatoVecchio(percorso) {
  const nome = String(percorso || '').split(/[\\/]/).pop();
  return /\.(?:doc|dot)$/i.test(nome) ? `«${accorciato(nome)}» è nel formato vecchio di Word: Filo apre i .docx e gli .odt.` : '';
}

// Un file del computer chiesto dall'utente che non si apre in una scheda per un motivo suo, non di sicurezza (#1905).
function avvisoFileNonAperto({ motivo, percorso } = {}) {
  const p = accorciato(percorso);
  const testo = motivo === 'assente' ? `File non trovato: ${p}`
    : motivo === 'cartella' ? `È una cartella, non un file: ${p}`
      : motivo === 'tipo' && globalThis.SN_LETTORE_AUDIO?.eAudioMuto(percorso) ? `Filo non sa suonare questo tipo di audio: ${p}`
      : motivo === 'tipo' ? fraseFormatoVecchio(percorso) || `Questo tipo di file non si mostra in una scheda: ${p}`
        : null;
  if (!testo) {
    const url = /^file:/i.test(String(percorso || '')) ? percorso : (globalThis.SN_URL_NAV?.normalizeUrl?.(percorso) || '');
    return avvisoIndirizzoFermato(url) || { testo: 'File del computer bloccato per sicurezza', chiave: 'indirizzo-fermato:file' };
  }
  return { testo, chiave: `indirizzo-fermato:${testo}` };
}

// Una pagina aperta dal computer che chiede il web: non c'è niente da riaprire con la rete, solo da sapere (#1905).
function avvisoSenzaRete(rawUrl) {
  let host = '';
  try { host = new URL(String(rawUrl || '').trim()).hostname; } catch (_) {}
  const testo = host ? `Le pagine aperte dal computer si mostrano senza rete: ${accorciato(host)} resta fuori`
    : 'Le pagine aperte dal computer si mostrano senza rete';
  return { testo, chiave: 'senza-rete' };
}

function avvisoNonIndirizzo(scritto) {
  return `«${accorciato(scritto, MAX_SCHEMA * 2)}» non è un indirizzo`;
}

// Quello che una pagina web si è visto rifiutare da Chromium: la riga in console la pagina la può imitare con un testo
// suo, quindi l'avviso nomina il sito che lo chiedeva e il tipo, mai il percorso (#1318 giro 1).
function avvisoDallaPagina(rawUrl, sito) {
  let u;
  try { u = new URL(String(rawUrl || '').trim()); } catch (_) { return null; }
  const schema = u.protocol.toLowerCase();
  let cosa;
  if (schema === 'file:') cosa = u.hostname ? 'Percorso di rete' : 'File del computer';
  else if (schema === 'data:') cosa = 'Indirizzo «data:»';
  else return null;
  const da = accorciato(sito, MAX_SCHEMA * 2);
  const testo = `${cosa} chiesto da ${da || 'questa pagina'}: bloccato per sicurezza`;
  return { testo, chiave: `indirizzo-fermato:${testo}` };
}

// Un file: o un data: che una pagina web apre (collegamento, script, finestra nuova) Chromium lo rifiuta prima che Filo
// lo veda, e resta solo la sua riga in console (#1318): l'indirizzo rifiutato, o ''. Testi di Chromium, non nostri.
const RIFIUTI_DI_CHROMIUM = [
  /^Not allowed to load local resource: (file:[\s\S]+)$/,
  /^Not allowed to navigate top frame to data URL: (data:[\s\S]+)$/,
];
function indirizzoRifiutatoDaChromium(messaggio) {
  const s = String(messaggio || '');
  for (const re of RIFIUTI_DI_CHROMIUM) {
    const m = re.exec(s);
    if (m) return m[1].trim();
  }
  return '';
}

module.exports = { avvisoIndirizzoFermato, avvisoFileNonAperto, fraseFormatoVecchio, avvisoSenzaRete, avvisoDallaPagina, avvisoNonIndirizzo, indirizzoRifiutatoDaChromium };
