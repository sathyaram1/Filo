// Le piattaforme che servono file e pagine di chiunque, un elenco solo (#1427): lo leggono safebrowse (di chi è una pagina)
// e i programmi fidati (la fiducia in una piattaforma non copre il file di un altro utente). Un secondo elenco non si
// scrive, si estende questo. Sentinella: tests/unit/piattaformeCondivise.test.mjs.

(function (global) {
  'use strict';

  // Gli indirizzi di S3 per regione e da sito statico, uno per regione: il secchio è il sito, non la regione.
  const S3 = /^s3(?:[.-][a-z0-9-]+){0,3}\.amazonaws\.com$/;
  // Sui server di soli file la radice non è il file di nessuno: googleusercontent.com/ resta di Google.
  const FILE = /^\/[^/?#]/;

  // Una voce per host. `owner`: la parte del percorso che dice di chi è (il secchio, il sito, il documento); senza, l'host
  // intero conta come un proprietario solo. `path`: solo quei percorsi sono ospitati. `query`: la pagina sta in quel
  // parametro (tutti i questionari avrebbero lo stesso percorso). `intero`: ogni file dell'host è di qualcun altro, quindi
  // nessuna voce fra i programmi fidati lo copre, nemmeno l'host stesso.
  const ELENCO = [
    { host: /^sites\.google\.com$/, owner: /^\/[^/]+\/[^/]+/, platform: 'Google Sites', intero: true },
    { host: /^docs\.google\.com$/, owner: /^(\/a\/[^/]+)?\/[^/]+\/d\/(e\/)?[^/]+/, platform: 'Google Documenti e Moduli', intero: true },
    { host: /^drive\.google\.com$/, path: /^(\/a\/[^/]+)?\/(file\/d\/|uc(\?|$)|open(\?|$)|drive\/(u\/\d+\/)?folders\/)/, query: 'id',
      owner: /^(\/a\/[^/]+)?\/(file\/d\/[^/?]+|drive\/(u\/\d+\/)?folders\/[^/?]+|[^/]+)/, platform: 'Google Drive', intero: true },
    { host: /^drive\.usercontent\.google\.com$/, query: 'id', owner: /^\/[^/]+/, platform: 'Google Drive', intero: true },
    { host: /^script\.google\.com$/, path: /^\/(a\/macros\/[^/]+\/|(a\/[^/]+\/)?macros\/)/, owner: /^.*?\/s\/[^/]+/, platform: 'Google Apps Script' },
    { host: /^(forms|sway)\.(office\.com|cloud\.microsoft)$/, query: 'id', owner: /^\/[^/]+\/[^/]+/, platform: 'Microsoft Forms e Sway' },
    { host: /^customervoice\.microsoft\.com$/, query: 'id', owner: /^\/[^/]+\/[^/]+/, platform: 'Microsoft Customer Voice' },
    // L'app dell'utente gira in un riquadro su <utente>-<app>.hf.space; le impostazioni le vede solo chi l'ha pubblicata.
    { host: /^(www\.)?huggingface\.co$/, path: /^\/spaces\/[^/]+\/[^/]+(?=\/|$)(?!\/settings(\/|$))/, owner: /^\/spaces\/[^/]+\/[^/]+/, platform: 'Hugging Face Spaces', intero: true },
    { host: /^(www\.)?(huggingface|hf)\.co$/, path: /^\/(datasets\/)?[^/]+\/[^/]+\/(resolve|raw|blob)\//, owner: /^\/(datasets\/)?[^/]+\/[^/]+/, platform: 'Hugging Face', intero: true },
    { host: /^(cdn-lfs(-[a-z0-9-]+)?\.(huggingface|hf)\.co|cas-bridge\.xethub\.hf\.co)$/, path: FILE, platform: 'Hugging Face', intero: true },
    { host: /^(ia|dn)\d+\.[a-z]{2}\.archive\.org$/, owner: /^\/[^/]+\/items\/[^/]+/, platform: 'archive.org', intero: true },
    { host: /^(www\.)?archive\.org$/, path: /^\/download\//, owner: /^\/download\/[^/]+/, platform: 'archive.org', intero: true },
    // Una pagina di Notion si apre con qualunque titolo davanti al suo codice: conta il codice, non il titolo.
    { host: /^(www\.)?notion\.so$/, path: /^\/(?!(login|signup)(\/|$))[^/]+/, owner: (p) => { const s = p.split('/')[1] || ''; const id = /[0-9a-f]{32}$/i.exec(s); return '/' + (id ? id[0].toLowerCase() : s); }, platform: 'Notion' },
    { host: /^(www\.)?canva\.com$/, path: /^\/design\//, owner: /^\/design\/[^/]+/, platform: 'Canva' },
    // Indirizzi per percorso: s3.amazonaws.com/<secchio>/<file>, storage.googleapis.com/<secchio>/<file>.
    { host: S3, path: /^\/[^/]+\/./, owner: /^\/[^/]+/, platform: 'Amazon S3', intero: true },
    { host: /^(storage|commondatastorage|storage-download|firebasestorage)\.googleapis\.com$/, path: /^\/[^/]+\/./, owner: /^(\/v0\/b)?\/[^/]+/, platform: 'Google Cloud Storage', intero: true },
    { host: /^www\.googleapis\.com$/, path: /^\/(drive\/v\d\/files|(download\/)?storage\/v1\/b)\/[^/]+/, owner: /^\/(drive\/v\d\/files|(download\/)?storage\/v1\/b)\/[^/]+/, platform: 'Google Cloud Storage', intero: true },
    { host: /^(cdn\.discordapp\.com|media\.discordapp\.net)$/, path: /^\/(ephemeral-)?attachments\//, owner: /^\/(ephemeral-)?attachments\/[^/]+\/[^/]+/, platform: 'Discord', intero: true },
    // I file dei clienti di Backblaze, per numero di gruppo (f000…/file/<secchio>/…) o per regione nella forma di S3.
    { host: /^f\d+\.backblazeb2\.com$/, path: /^\/file\/[^/]+\/./, owner: /^\/file\/[^/]+/, platform: 'Backblaze B2', intero: true },
    { host: /^s3\.[a-z0-9-]+\.backblazeb2\.com$/, path: /^\/[^/]+\/./, owner: /^\/[^/]+/, platform: 'Backblaze B2', intero: true },
    // Qui ogni nome sotto è un server di file di tutti (release-assets.githubusercontent.com dà le release di ogni utente).
    { host: /(^|\.)githubusercontent\.com$/, path: FILE, platform: 'GitHub', intero: true },
    { host: /(^|\.)googleusercontent\.com$/, path: FILE, platform: 'Google', intero: true },
    { host: /(^|\.)dropboxusercontent\.com$/, path: FILE, platform: 'Dropbox', intero: true },
    { host: /^(github-production-release-asset-2e65be|bbuseruploads)\.s3\.amazonaws\.com$/, path: FILE, platform: 'Amazon S3', intero: true },
    // I CDN dei pacchetti e dei repo di chiunque, e i testi incollati: il proprietario è il repo, il pacchetto, l'incollato.
    { host: /^(cdn|fastly|gcore|testingcf)\.jsdelivr\.net$/, path: /^\/(gh|npm|wp)\/./,
      owner: /^\/(gh\/[^/@]+|npm\/(@[^/]+\/)?[^/@]+|wp\/[^/]+\/[^/@]+)/, platform: 'jsDelivr', intero: true },
    { host: /^unpkg\.com$/, path: FILE, owner: /^\/(@[^/]+\/)?[^/@]+/, platform: 'unpkg', intero: true },
    { host: /^(www\.)?(pastebin\.com|paste\.ee|hastebin\.com|dpaste\.org|rentry\.co)$/, path: FILE, owner: /^\/((raw|r|dl|p)\/)?[^/]+/, platform: 'testi incollati', intero: true },
  ];

  const normaleHost = (h) => String(h || '').toLowerCase().replace(/\.+$/, '');

  function voce(host, path) {
    const h = normaleHost(host);
    const p = String(path || '/');
    return ELENCO.find((x) => x.host.test(h) && (!x.path || x.path.test(p))) || null;
  }

  // Il percorso che dice QUALE pagina è, per verdetto, conferme e conto: dove la pagina sta in un parametro, tutti i
  // questionari avrebbero lo stesso percorso e il giudizio su uno varrebbe per gli altri.
  function pagePath(host, url) {
    let u;
    try { u = new URL(String(url)); } catch (_) { return '/'; }
    const r = voce(host, u.pathname);
    if (!r || !r.query) return u.pathname;
    const id = [...u.searchParams].filter(([k]) => k.toLowerCase() === r.query).map(([, v]) => r.query + '=' + encodeURIComponent(v));
    return id.length ? u.pathname + '?' + id.join('&') : u.pathname;
  }

  function hostedPlatform(host, path) {
    const r = voce(host, path);
    return r ? r.platform : null;
  }

  // Il proprietario di una pagina ospitata, come percorso ('/secchio'); '' se il percorso non lo dice; null se non è ospitata.
  function hostedOwner(host, path) {
    const r = voce(host, path);
    if (!r) return null;
    const p = String(path || '/');
    if (!r.owner) return '';
    if (typeof r.owner === 'function') return r.owner(p);
    const m = r.owner.exec(p);
    return m ? m[0] : '';
  }

  // Un host o un indirizzo che consegna file di chiunque: l'host intero (Drive, gli allegati di Discord, archive.org) o il
  // percorso sotto il proprietario (notion.so/<pagina>). Nessuna voce fra i programmi fidati lo copre.
  function condiviso(voceOUrl) {
    let s = String(voceOUrl == null ? '' : voceOUrl).trim();
    if (/^blob:/i.test(s)) s = s.slice(5);
    if (!s) return false;
    let u = null;
    try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `http://${s}`); } catch (_) { return false; }
    const host = normaleHost(u.hostname);
    if (!host) return false;
    if (ELENCO.some((x) => x.intero && x.host.test(host))) return true;
    // Un host scritto da solo (forms.office.com fra i fidati) resta un sito: conta il percorso del file, quando c'è.
    return (u.pathname !== '/' || !!u.search) && !!voce(host, pagePath(host, u.href));
  }

  // Un'app di Hugging Face Spaces, alla sua pagina sul sito o al suo indirizzo .hf.space (che la lista dei suffissi
  // pubblici fa già sito a sé): lì una chiave API chiesta in un campo nascosto ha l'avviso leggero (#729.1).
  function spazioHF(url) {
    let u = null;
    try { u = new URL(String(url)); } catch (_) { return false; }
    const host = normaleHost(u.hostname);
    return /(^|\.)hf\.space$/.test(host) || hostedPlatform(host, u.pathname) === 'Hugging Face Spaces';
  }

  const api = { S3, ELENCO, voce, pagePath, hostedPlatform, hostedOwner, condiviso, spazioHF };
  global.SN_PIATTAFORME_CONDIVISE = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : self);
