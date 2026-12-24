// Client Firebase REST per i feedback: niente SDK, solo fetch(),
// così gira sia nei content script sia nelle pagine interne.

(function (global) {
  'use strict';

  const PROJECT_ID = 'filo-8b9cb';
  const BUCKET = 'filo-8b9cb.firebasestorage.app';
  const API_KEY = 'AIzaSyDN_fpshLW_K78QLV0MMiX1gd-OfO7x-CY';
  const COLLECTION = 'feedback';
  // La vista pubblica: un documento per feedback, stesso id, solo i campi sicuri (#583).
  // La collezione vera non si legge senza credenziali: vedi feedbackPublicView.js.
  const VIEW_COLLECTION = 'feedback-public';
  const COUNTERS_COLLECTION = 'counters';
  const SEQ_COUNTER = 'feedbackSeq';

  const FIRESTORE_BASE = `https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
  const STORAGE_BASE = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o`;

  // Fuori da Electron chi carica questo modulo è uno strumento, e può scansionare le schede pubbliche senza credenziali:
  // il freno sulle scansioni si installa qui, comunque il modulo sia stato nominato (#1335). Una copia del modulo fuori
  // dal repo non ha il freno accanto, e va avanti senza.
  if (typeof require === 'function' && typeof __dirname === 'string' && typeof process !== 'undefined'
      && process.versions && process.versions.node && !process.versions.electron) {
    try {
      require(require('path').join(__dirname, '..', '..', 'scripts', 'lib', 'freno-letture.cjs'));
    } catch (e) {
      if (!e || e.code !== 'MODULE_NOT_FOUND') throw e;
    }
  }

  // L'uuid è ANCHE il segreto del percorso di un allegato: storage.rules concede la creazione
  // solo su un nome che lo contiene, quindi i bit vengono dal generatore crittografico.
  function uuid() {
    const c = global.crypto;
    if (c?.randomUUID) return c.randomUUID();
    if (c?.getRandomValues) {
      const b = c.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80;
      const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
    return 'xxxxxxxxxxxx4xxxyxxxxxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
      const r = (Math.random() * 16) | 0;
      const v = ch === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  // Nel deposito entrano solo blob cifrati (#602), e storage.rules ammette solo questo tipo con
  // questa estensione (#1518): il tipo vero del file sta nel documento del feedback, non qui.
  const ATTACHMENT_CONTENT_TYPE = 'application/octet-stream';
  const ATTACHMENT_EXT = 'octetstream';

  // FONTE UNICA della forma del nome di un allegato: storage.rules concede la creazione SOLO
  // su un nome fatto così. Cambiarla qui e non là = dal deploy nessun allegato si carica.
  function attachmentPath(label) {
    const et = String(label || '').toLowerCase().replace(/[^a-z]/g, '').slice(0, 16);
    return `${COLLECTION}/${et ? `${et}_` : ''}${Date.now()}_${uuid()}.${ATTACHMENT_EXT}`;
  }

  // La voce di `files[]` come la ammettono le regole (documentoAllegato in firestore.rules): solo url, nome e tipo,
  // nei tetti. Un nome oltre il tetto perde la parte centrale, non l'estensione; un tipo oltre il tetto non è un tipo.
  const VOCE_DOCUMENTO = Object.freeze({ NOME_MAX: 500, TIPO_MAX: 255 });
  function voceDocumento(url, name, type) {
    let nome = Array.from(String(name || 'allegato'));
    if (nome.length > VOCE_DOCUMENTO.NOME_MAX) {
      const punto = nome.lastIndexOf('.');
      const ext = punto > 0 && nome.length - punto <= 20 ? nome.slice(punto) : [];
      nome = nome.slice(0, VOCE_DOCUMENTO.NOME_MAX - ext.length - 1).concat('…', ext);
    }
    const tipo = String(type || '');
    return { url: String(url), name: nome.join(''), type: tipo.length <= VOCE_DOCUMENTO.TIPO_MAX ? tipo : '' };
  }

  // Host → inizi ammessi, NOME DEL DEPOSITO compreso: REST di Firebase e diretto di Storage.
  // I nomi del deposito sono due: senza quello storico un allegato vecchio non si apre più.
  const DEPOSITI = [BUCKET, `${PROJECT_ID}.appspot.com`];
  // Tabella SENZA eredità: la chiave la scrive chi manda, e su `__proto__` o `toString`
  // una tabella normale esplodeva invece di dire «no»: una domanda di sicurezza risponde.
  const PREFISSI_ALLEGATO = Object.assign(Object.create(null), {
    'firebasestorage.googleapis.com': DEPOSITI.map((b) => `/v0/b/${b}/o/`),
    'storage.googleapis.com': DEPOSITI.map((b) => `/${b}/`),
  });

  // Un URL è un allegato del bucket dei feedback? Il confronto è sul BUCKET, non sull'host:
  // un feedback lo crea chiunque, e col solo host basterebbe un altro bucket di Google.
  function isAttachmentUrl(url) {
    let u;
    try { u = new URL(String(url || '')); } catch (_) { return false; }
    if (u.protocol !== 'https:') return false;
    const prefissi = PREFISSI_ALLEGATO[u.hostname];
    // `Array.isArray` e non `!!`: se la tabella tornasse un oggetto normale qui si dice «no»
    // invece di esplodere su una domanda che decide se firmare col gettone dell'owner.
    return Array.isArray(prefissi) && prefissi.some((p) => u.pathname.startsWith(p));
  }

  // Quello che apre un allegato è il download token nell'URL, non questo Bearer (#583).
  // Il token dell'owner esce SOLO verso il deposito di Filo, altrove niente intestazioni.
  function attachmentFetchHeaders(url, idToken) {
    const t = String(idToken || '');
    if (!t || !isAttachmentUrl(url)) return {};
    return { Authorization: `Bearer ${t}` };
  }

  // Etichetta di un indirizzo che arriva da fuori: deve dire dove si va, o è un'esca.
  // La parte prima della chiocciola non si mostra; l'host non si taglia MAI dalla coda.
  const LINK_LABEL_MAX = 80;
  function linkLabel(rawUrl, max) {
    const limite = Number.isFinite(max) && max >= 8 ? Math.floor(max) : LINK_LABEL_MAX;
    let u;
    try { u = new URL(String(rawUrl || '')); } catch (_) { return ''; }
    // Solo indirizzi che portano su un sito: `javascript:alert(1)` si parsa, ha host vuoto,
    // e l'etichetta diventerebbe `alert(1)`, che non dice dove si va.
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return '';
    const host = u.host; // host = dominio + porta, senza credenziali davanti
    const resto = `${u.pathname}${u.search}${u.hash}`;
    if (host.length >= limite) return `…${host.slice(host.length - (limite - 1))}`;
    if (host.length + resto.length <= limite) return `${host}${resto}`;
    return `${host}${resto.slice(0, limite - host.length - 1)}…`;
  }

  // Anti-duplicati (#370): col submissionId il documento nasce con QUELL'id, e un secondo invio uguale viene rifiutato.
  // Id fuori dalla forma che le regole chiedono alla create anonima (#1517) → '', cioè nessuna idempotenza.
  function sanitizeDocId(id) {
    if (!id) return '';
    const s = String(id).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 128);
    if (s.length < 20 || /^__.*__$/.test(s)) return '';
    return s;
  }

  // Un id che nessuno indovina, della forma degli id automatici di Firestore: un invio che occupa un id ricavato da
  // dati pubblici fa passare un 409 per «già scritto da me» (#1517).
  const ALFABETO_ID = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  function idCasuale(lunghezza = 24) {
    const byte = new Uint8Array(lunghezza);
    global.crypto.getRandomValues(byte);
    let s = '';
    for (const b of byte) s += ALFABETO_ID[b % ALFABETO_ID.length];
    return s;
  }

  function dataUrlToBlob(dataUrl) {
    const [head, b64] = dataUrl.split(',');
    const mime = /data:([^;]+)/.exec(head)?.[1] || 'application/octet-stream';
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }

  // Upload diretto a Firebase Storage. Ritorna { url, name }.
  //
  // L'upload è una CREAZIONE e basta: dal #582 le regole non concedono la
  // sovrascrittura, quindi un nome già esistente (che l'uuid rende comunque
  // improbabile) torna 403 invece di calpestare l'allegato di qualcun altro.
  // L'URL che torna porta il download token: da quando la lettura del bucket è
  // riservata all'owner, quel token È il permesso di leggere l'allegato — va
  // trattato come il contenuto, non come un indirizzo qualunque.
  //
  // ⚠️ DA QUI NON ESCE NIENTE IN CHIARO (#602). Questo è l'unico punto dell'app
  // che scrive nel deposito, ed è qui che il controllo va messo: i chiamanti
  // erano tre e la cifratura la ricordavano in due. Chi carica passa da
  // `sealForUpload`; se i byte che arrivano non sono un ciphertext la chiamata
  // si ferma prima della rete. Il tetto di lettura di quel deposito è il link
  // col codice di scarico, che vive dentro il documento del feedback e gira: un
  // allegato in chiaro lì dentro lo legge chiunque si sia portato via il link.
  async function uploadImage(blob) {
    await assertSealed(blob);
    const name = attachmentPath();
    const url = `${STORAGE_BASE}?uploadType=media&name=${encodeURIComponent(name)}`;
    const res = await fetch(url, {
      method: 'POST',
      // Il tipo del blob non conta: un ciphertext è opaco, e il deposito ammette solo questo.
      headers: { 'Content-Type': ATTACHMENT_CONTENT_TYPE },
      body: blob,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw Object.assign(new Error(`upload storage fallito (${res.status}): ${text.slice(0, 200)}`), { status: res.status });
    }
    const json = await res.json();
    const token = json.downloadTokens || (json.metadata?.downloadTokens) || '';
    // Il token di scarico è la CHIAVE dell'allegato (#583): senza, l'indirizzo non apre nulla.
    // Meglio dirlo subito: chi invia lo ritrova fra i non caricati e riprova.
    if (!token) {
      throw new Error('il deposito non ha rilasciato il codice di scarico: '
        + "senza, l'allegato non sarebbe più leggibile da nessuno.");
    }
    const publicUrl = `${STORAGE_BASE}/${encodeURIComponent(name)}?alt=media&token=${token}`;
    return { url: publicUrl, name };
  }

  // Mapping status fine → pubblico. Gli stati CANONICI stanno in SN_FB_STATUS.PUBLIC_MAP:
  // qui resta solo il mapping dei LEGACY ritirati, e non si duplica altrove.
  const STATUS_PUBLIC_MAP = {
    new:     'open',
    draft:   'open',
    todo:    'open',
    clarify: 'open',
    review:  'open',
    blocked: 'open', // sicurezza: collassa sugli «in lavorazione» (feedbackTransitions.js)
    done:     'closed',
    verified: 'closed',
    ignored:  'closed',
    archived: 'closed',
  };

  // Un unico posto per tutti i percorsi di scrittura.
  // Lookup pigra su SN_FB_STATUS: i due file non impongono un ordine di caricamento.
  function statusToPublic(fineStatus) {
    const FS = global.SN_FB_STATUS;
    if (FS && FS.PUBLIC_MAP[fineStatus]) return FS.PUBLIC_MAP[fineStatus];
    return STATUS_PUBLIC_MAP[fineStatus] || 'open'; // default safe: unknown → 'open'
  }

  // ---- cifratura campi sensibili (S1.2) ----

  // PERCHÉ NON ESISTE PIÙ UN RIPIEGO IN CHIARO (#602)
  //   Fin qui la cifratura era una cortesia: se la chiave pubblica non c'era, o
  //   se l'operazione andava storta, il testo e gli allegati partivano lo stesso
  //   in chiaro, con una riga nella console che non legge nessuno. Il risultato
  //   è il contrario di quello che la cifratura serve a ottenere: il momento in
  //   cui qualcosa si rompe è esattamente il momento in cui il contenuto va
  //   protetto di più, e chi manda non lo sa. Adesso una cifratura che non si
  //   può fare FERMA la scrittura, e chi l'ha chiesta legge cosa è mancato.
  //
  //   Il cutover è del 25 giugno 2026 e non torna indietro: `isEnabled()` falso
  //   vuol dire chiave pubblica assente o interruttore spento a mano, cioè una
  //   copia dell'app messa male — non uno stato di esercizio.

  // Il motivo per cui la cifratura non si può fare, in una frase leggibile da
  // chi non sa niente di codice. Stringa vuota = si può cifrare.
  function encryptionUnavailable() {
    const C = global.SN_FEEDBACK_CRYPTO;
    if (!C || typeof C.isEnabled !== 'function') {
      return 'la parte di Filo che cifra non è stata caricata';
    }
    if (!C.hasPublicKey()) return 'manca la chiave con cui si cifra';
    if (!C.isEnabled()) return 'la cifratura è spenta su questa copia di Filo';
    return '';
  }

  // Frase unica per chi manda: dice cosa è mancato E che non è partito niente.
  // La leggono il riquadro dentro le pagine, Gestione e la board.
  // Va bene sia per un invio sia per un singolo allegato, perché in tutti e due
  // i casi la cosa vera da dire è la stessa: non è arrivato niente da nessuna
  // parte, e il motivo.
  function encryptionBlockedMessage(motivo) {
    return `Non ho mandato niente: ${motivo || 'non riesco a cifrare'}. `
      + 'Senza cifratura quel contenuto lo può leggere chiunque.';
  }

  // Per chi allega più file di fila: quelli già saliti restano attaccati, quindi la frase nomina i file che mancano e
  // quelli allegati invece di dire che non è partito niente (#602.1).
  function encryptionBlockedForFiles(motivo, mancati, allegati) {
    const elenco = (nomi) => {
      const q = (Array.isArray(nomi) ? nomi : []).filter(Boolean).map((n) => `«${n}»`);
      return q.length > 1 ? `${q.slice(0, -1).join(', ')} e ${q[q.length - 1]}` : (q[0] || '');
    };
    const quali = elenco(mancati);
    let frase = `Non ho allegato ${quali || 'il file'}: ${motivo || 'non riesco a cifrare'}. `
      + 'Senza cifratura quel contenuto lo può leggere chiunque.';
    const fatti = (Array.isArray(allegati) ? allegati : []).filter(Boolean);
    if (fatti.length) frase += ` ${elenco(fatti)} invece ${fatti.length > 1 ? 'sono allegati' : 'è allegato'}.`;
    return frase;
  }

  // Cifra un campo testo. Se non si può cifrare, LANCIA: il chiamante decide se
  // fermarsi (l'invio) o lasciare il campo com'era (le scritture della
  // dashboard), ma nessuno scrive il valore in chiaro al posto del cifrato.
  async function maybeEncrypt(value) {
    if (value == null || value === '') return value;
    const motivo = encryptionUnavailable();
    // Stesso tipo di errore degli allegati: chi lo riceve deve poter distinguere
    // «non si è potuto cifrare» da «la rete non c'era», perché il primo non si
    // risolve riprovando (scripts/claude-feedback.mjs lo usa per il codice
    // d'uscita, la pagina per decidere che frase mostrare).
    if (motivo) throw new ErroreCifratura(motivo);
    const C = global.SN_FEEDBACK_CRYPTO;
    let out;
    try { out = await C.encryptForOwner(String(value)); }
    catch (e) {
      throw new ErroreCifratura(
        `la cifratura non è riuscita (${e?.message || e})`);
    }
    // Cintura: se quello che torna non è un ciphertext, qualcuno ha sostituito
    // il modulo di cifratura con qualcosa che restituisce l'originale.
    if (!C.isEncrypted(out)) {
      throw new ErroreCifratura('il testo non risulta cifrato');
    }
    return out;
  }

  // `statusPublic` si calcola PRIMA e si scrive sempre in chiaro accanto allo status cifrato:
  // i lettori senza chiave privata (bacheca, popup ricompense) usano quello.
  async function encryptStatus(status) {
    const publicStatus = statusToPublic(status);
    // Lunghezza fissa dello status cifrato: regola in feedbackTransitions.js (#476).
    const FS = global.SN_FB_STATUS;
    const daCifrare = FS && FS.padForCipher ? FS.padForCipher(status) : status;
    const fineStatus = await maybeEncrypt(daCifrare);
    return { fineStatus, publicStatus };
  }

  // L'errore che dice «questo non si è potuto cifrare». Ha una classe sua
  // perché chi invia lo tratta diversamente da un caricamento andato storto:
  // un caricamento fallito lascia partire il resto della segnalazione, una
  // cifratura mancata ferma tutto.
  // `motivo` resta da solo per chi deve dire anche COSA non è partito (più allegati di fila, #602.1).
  class ErroreCifratura extends Error {
    constructor(motivo) {
      super(encryptionBlockedMessage(motivo));
      this.name = 'ErroreCifratura';
      this.cifratura = true;
      this.motivo = String(motivo || 'non riesco a cifrare');
    }
  }
  function isEncryptionError(e) { return !!(e && e.cifratura === true); }

  // Un feedback senza testo e senza nessun allegato salito non nasce (#1667): per chi lo legge sarebbe una scheda
  // vuota. `permanente`: riprovare non cambia niente (troppo grande, vuoto, rifiutato dal deposito).
  const TETTO_ALLEGATO = 4 * 1024 * 1024;
  const TROPPO_GRANDE = 'troppo grande (max 4 MB)';
  function messaggioVuoto(failed) {
    const elenco = fraseAllegatiSaltati(failed);
    return elenco
      ? `Il feedback non è partito: senza testo, e nessun allegato è salito (${elenco}).`
      : 'Il feedback non è partito: era vuoto.';
  }
  class ErroreVuoto extends Error {
    constructor(failed) {
      super(messaggioVuoto(failed));
      this.name = 'ErroreVuoto';
      this.vuoto = true;
      this.allegatiFalliti = Array.isArray(failed) ? failed : [];
      this.permanente = this.allegatiFalliti.every((f) => f && f.permanente);
    }
  }

  /** «nome»: motivo; «nome»: motivo. PURA. */
  function fraseAllegatiSaltati(failed) {
    return (Array.isArray(failed) ? failed : [])
      .map((f) => `«${String((f && f.name) || 'allegato')}»: ${String((f && f.reason) || 'caricamento non riuscito')}`)
      .join('; ');
  }

  /** I byte di un data URL base64, senza decodificarlo. PURA. */
  function byteDiDataUrl(dataUrl) {
    const s = String(dataUrl || '');
    const corpo = s.slice(s.indexOf(',') + 1);
    const pad = corpo.endsWith('==') ? 2 : (corpo.endsWith('=') ? 1 : 0);
    return Math.max(0, Math.floor((corpo.length * 3) / 4) - pad);
  }

  /** Gli allegati che non saliranno comunque, decisi senza rete: lo stesso vaglio per chi accoda e per submit. PURA. */
  function vagliaAllegati(images, files) {
    const failed = [];
    const immagini = [];
    (Array.isArray(images) ? images.slice(0, 5) : []).forEach((img, i) => {
      if (!img || !img.dataUrl) return;
      const name = String(img.name || `immagine ${i + 1}`);
      if (byteDiDataUrl(img.dataUrl) > TETTO_ALLEGATO) failed.push({ name, reason: TROPPO_GRANDE, permanente: true });
      else immagini.push({ name, dataUrl: img.dataUrl });
    });
    const documenti = [];
    for (const f of (Array.isArray(files) ? files.slice(0, 5) : [])) {
      const name = String((f && f.name) || 'allegato');
      if (!f || !f.dataUrl) failed.push({ name, reason: 'file vuoto', permanente: true });
      else if (byteDiDataUrl(f.dataUrl) > TETTO_ALLEGATO) failed.push({ name, reason: TROPPO_GRANDE, permanente: true });
      else documenti.push({ name, type: f.type, dataUrl: f.dataUrl });
    }
    return { immagini, documenti, failed };
  }

  /** null se il feedback avrebbe qualcosa dentro, altrimenti gli allegati che già si sa che non saliranno. PURA. */
  function vuotoInPartenza({ text, images, files } = {}) {
    if (String(text || '').trim()) return null;
    const v = vagliaAllegati(images, files);
    return v.immagini.length || v.documenti.length ? null : v.failed;
  }

  // Un 4xx del deposito (tranne attesa e troppe richieste) è un no: riprovare dà lo stesso no.
  function motivoCaricamento(e) {
    const s = Number(e && e.status) || 0;
    return s >= 400 && s < 500 && s !== 408 && s !== 429
      ? { reason: 'rifiutato dal deposito', permanente: true }
      : { reason: 'caricamento non riuscito', permanente: false };
  }

  // `opts.tuttiGliAllegati` (lo script delle sessioni, #3137): un allegato che non sale ferma il feedback prima che nasca.
  class ErroreAllegati extends Error {
    constructor(failed) {
      super(`Il feedback non è partito: ${fraseAllegatiSaltati(failed)}.`);
      this.name = 'ErroreAllegati';
      this.allegatiFalliti = Array.isArray(failed) ? failed : [];
      this.permanente = this.allegatiFalliti.every((f) => f && f.permanente);
    }
  }

  // `opts.tentativi` (al più 5) riprova solo un guasto che riprovando può passare; `opts.pausa(i)` attende fra un tentativo e l'altro.
  async function caricaConTentativi(blob, opts) {
    const n = Math.max(1, Math.min(5, Math.floor(Number(opts && opts.tentativi)) || 1));
    const pausa = opts && typeof opts.pausa === 'function' ? opts.pausa : () => Promise.resolve();
    for (let i = 1; ; i++) {
      try {
        // eslint-disable-next-line no-await-in-loop
        return await uploadImage(blob);
      } catch (e) {
        if (i >= n || motivoCaricamento(e).permanente) throw Object.assign(e, { tentativi: i });
        // eslint-disable-next-line no-await-in-loop
        await pausa(i);
      }
    }
  }

  // Cifra i byte di un allegato prima dell'upload su Storage. Ritorna un Blob
  // con contentType application/octet-stream (il contenuto è opaco: ciphertext
  // Uint8Array). Se non si può cifrare LANCIA un ErroreCifratura: il blob
  // originale da qui non esce (#602).
  async function sealForUpload(blob) {
    const motivo = encryptionUnavailable();
    if (motivo) throw new ErroreCifratura(motivo);
    const C = global.SN_FEEDBACK_CRYPTO;
    let sealed;
    try {
      const ab = await blob.arrayBuffer();
      sealed = await C.encryptBytesForOwner(new Uint8Array(ab));
    } catch (e) {
      throw new ErroreCifratura(
        `la cifratura dell'allegato non è riuscita (${e?.message || e})`);
    }
    if (!C.isEncryptedBytes(sealed)) {
      throw new ErroreCifratura("l'allegato non risulta cifrato");
    }
    return new Blob([sealed], { type: ATTACHMENT_CONTENT_TYPE });
  }

  // Il controllo all'imbocco del deposito: i byte che stanno per partire devono
  // essere un ciphertext. Legge solo l'intestazione (78 byte), non l'allegato
  // intero. Un `Blob` senza `slice` (i finti dei test) viene letto per intero.
  async function assertSealed(blob) {
    const C = global.SN_FEEDBACK_CRYPTO;
    if (!C || !C.isEncryptedBytes) {
      throw new ErroreCifratura(encryptionUnavailable()
        || 'la parte di Filo che cifra non è stata caricata');
    }
    const HEAD = 1 + 65 + 12; // versione + chiave effimera + nonce
    let testa;
    try {
      const pezzo = (blob && typeof blob.slice === 'function') ? blob.slice(0, HEAD) : blob;
      testa = new Uint8Array(await pezzo.arrayBuffer());
    } catch (e) {
      throw new ErroreCifratura(
        `non ho potuto controllare che l'allegato fosse cifrato (${e?.message || e})`);
    }
    if (!C.isEncryptedBytes(testa)) {
      throw new ErroreCifratura("l'allegato non risulta cifrato");
    }
  }

  /** `testo` in fondo a `prima` dopo una riga vuota, una volta sola: chi salva il testo rimesso e il riquadro che lo
   * rimette nel campo usano questa (#602.1). PURA. */
  function accodaTesto(prima, testo) {
    const p = typeof prima === 'string' ? prima : '';
    const t = String(testo || '');
    if (!t.trim() || p.includes(t)) return p;
    return p.trim() ? `${p}\n\n${t}` : t;
  }

  // Il tipo con cui ogni allegato si dichiara, in un posto solo: quello della lista, mai l'alias del sistema (.log su
  // Linux, .csv con Excel), che il gate del server non conosce. Fuori lista resta quello del file, e il gate lo rifiuta.
  function tipoAllegato(name, type) {
    if (!global.SN_FEEDBACK_ATTACH && typeof require === 'function') {
      try { require('./feedbackAttachTypes.js'); } catch (_) {}
    }
    const A = global.SN_FEEDBACK_ATTACH;
    const dichiarato = A && typeof A.tipoDichiarato === 'function' ? A.tipoDichiarato({ name, type }) : '';
    return dichiarato || String(type || '');
  }

  // Carica un allegato (immagine O file) su Storage e lo classifica per la UI.
  // Usata dalla dashboard per allegare immagini/file ai COMMENTI dei feedback
  // (#190.3). Su feedback/* chiunque può CREARE un allegato nuovo senza login
  // (storage.rules), ma nessuno può sovrascriverne uno: niente token da passare
  // di qui. Ritorna { kind:'img'|'file', url, name, type }.
  //
  // #602: qui si cifra come nell'invio di un feedback. Gli allegati dei commenti
  // salivano in chiaro, ed è il caso peggiore — nei commenti finiscono proprio
  // le schermate e i log del lavoro. `kind` e `type` restano quelli del file
  // VERO (non dell'involucro cifrato): sono il modo in cui la dashboard sa se
  // mostrare un'immagine o un collegamento, e con che tipo riaprire il file
  // dopo averlo decifrato.
  async function uploadAttachment(blob, name) {
    const type = tipoAllegato(name || (blob && blob.name), blob && blob.type);
    const kind = type.startsWith('image/') ? 'img' : 'file';
    const sealed = await sealForUpload(blob);
    const u = await uploadImage(sealed);
    return {
      kind,
      url: u.url,
      name: String(name || (kind === 'img' ? 'immagine' : 'allegato')),
      type,
    };
  }

  function toFsValue(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'string') return { stringValue: v };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') {
      return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    }
    if (Array.isArray(v)) {
      return { arrayValue: { values: v.map(toFsValue) } };
    }
    if (typeof v === 'object') {
      const fields = {};
      for (const [k, vv] of Object.entries(v)) fields[k] = toFsValue(vv);
      return { mapValue: { fields } };
    }
    return { stringValue: String(v) };
  }

  function fromFsValue(val) {
    if (!val) return null;
    if ('stringValue' in val) return val.stringValue;
    if ('integerValue' in val) return Number(val.integerValue);
    if ('doubleValue' in val) return val.doubleValue;
    if ('booleanValue' in val) return val.booleanValue;
    if ('timestampValue' in val) return val.timestampValue;
    if ('nullValue' in val) return null;
    if ('arrayValue' in val) return (val.arrayValue.values || []).map(fromFsValue);
    if ('mapValue' in val) {
      const out = {};
      for (const [k, v] of Object.entries(val.mapValue.fields || {})) out[k] = fromFsValue(v);
      return out;
    }
    return null;
  }

  // La collezione vera la leggono solo owner e server (#583), e il token dell'owner vive nel
  // main: da una pagina la lettura si CHIEDE al main, che torna le righe già decodificate.
  function pageBridge() {
    const w = (typeof window !== 'undefined') ? window : null;
    if (w && w.filo && typeof w.filo.message === 'function') return (m) => w.filo.message(m);
    return null;
  }

  // La risposta GREZZA del main, con gli errori già tradotti. Sta a parte da
  // `readViaMain` perché la lettura completa ha bisogno anche di `complete`:
  // sapere che il freno è scattato è metà della risposta, e buttarlo via qui
  // vorrebbe dire far passare un troncamento per un totale (#496).
  async function replyViaMain(bridge, payload) {
    // 'feedback_fetch' = MSG.FEEDBACK_FETCH (src/shared/messages.js). Qui il
    // vocabolario non è caricato: questo modulo gira anche fuori dalle pagine.
    const r = await bridge({ type: 'feedback_fetch', ...payload });
    if (!r || r.ok !== true) {
      const code = r && r.code;
      if (code === 'not_admin' || code === 'forbidden') {
        // Non è un guasto ma un permesso che manca: «controlla la connessione» sarebbe fuorviante.
        const e = new Error('i feedback li legge solo chi li gestisce: accedi con l\'account amministratore per vederli.');
        e.code = 'FEEDBACK_READ_DENIED';
        throw e;
      }
      throw new Error((r && r.error) || 'lettura dei feedback non riuscita');
    }
    return r;
  }

  async function readViaMain(bridge, payload) {
    const r = await replyViaMain(bridge, payload);
    return Array.isArray(r.rows) ? r.rows : [];
  }

  function fsDocToObject(doc) {
    const out = {};
    for (const [k, v] of Object.entries(doc.fields || {})) out[k] = fromFsValue(v);
    out._id = doc.name?.split('/').pop() || '';
    // È il segno con cui la dashboard riconosce cosa è cambiato senza rileggere tutto.
    out._updateTime = doc.updateTime || null;
    return out;
  }

  // `subSeq` è SOLO STORICO: la spezzatura delle spec in sotto-feedback è abolita.
  // I sub-feedback esistenti restano visibili, quindi si produce ancora la forma #N.M.
  function formatNum(seq, subSeq) {
    const s = Number(seq);
    if (!Number.isInteger(s) || s <= 0) return '';
    const sub = Number(subSeq);
    return Number.isInteger(sub) && sub > 0 ? `${s}.${sub}` : String(s);
  }

  // Tronca senza spezzare un carattere: `slice` lavora su unità UTF-16 e taglierebbe un'emoji
  // a metà. Si conta per grafema con Intl.Segmenter, con ripiego a code point.
  function truncateSafe(str, max) {
    const s = String(str == null ? '' : str);
    let units;
    try {
      if (typeof Intl !== 'undefined' && Intl.Segmenter) {
        const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
        units = Array.from(seg.segment(s), (g) => g.segment);
      } else {
        units = Array.from(s); // iteratore stringa → per code point, no surrogati soli
      }
    } catch {
      units = Array.from(s);
    }
    if (units.length <= max) return s;
    return units.slice(0, max).join('');
  }

  // Titolo di ripiego quando l'LLM non è disponibile: prime parole del testo.
  function fallbackName(text, maxWords = 6) {
    const words = String(text || '').trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
    if (!words.length) return '';
    let out = words.slice(0, maxWords).join(' ');
    if (out.length > 60) return truncateSafe(out, 57).trimEnd() + '…';
    return words.length > maxWords ? out + '…' : out;
  }

  // Il numero viene da un contatore, non da una query: la collezione non si legge senza
  // credenziali e l'invio resta anonimo. Torna `null` invece di lanciare: meglio senza numero.
  const SEQ_RETRIES = 5;

  async function nextSeq() {
    const docUrl = `${FIRESTORE_BASE}/${COUNTERS_COLLECTION}/${SEQ_COUNTER}`;
    for (let attempt = 0; attempt < SEQ_RETRIES; attempt++) {
      const res = await fetch(`${docUrl}?key=${API_KEY}`);
      if (res.status === 404) return null;      // contatore non ancora creato
      if (!res.ok) throw new Error(`firestore nextSeq fallito (${res.status})`);
      const doc = await res.json();
      const current = Number(fromFsValue(doc.fields?.value));
      const base = Number.isInteger(current) && current > 0 ? current : 0;
      const next = base + 1;
      const qs = [
        'updateMask.fieldPaths=value',
        `currentDocument.updateTime=${encodeURIComponent(doc.updateTime || '')}`,
        `key=${API_KEY}`,
      ].join('&');
      const w = await fetch(`${docUrl}?${qs}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fields: { value: { integerValue: String(next) } } }),
      });
      if (w.ok) return next;
      // 400/409/412: qualcun altro ha scritto nel frattempo, si rilegge e si riprova.
      if (w.status === 400 || w.status === 409 || w.status === 412) continue;
      throw new Error(`firestore nextSeq fallito (${w.status})`);
    }
    return null;
  }

  // La prova del mittente (#595) la scrivono solo l'owner e il server: gemello di SENDER_PROOFS in feedbackThread.js.
  const PROVE_MITTENTE = ['admin', 'server'];

  // Il `seq` più alto fra le righe con la prova del mittente: l'unico che può ALZARE il contatore (#923).
  // Un `seq` anonimo lo sceglie chi manda, fino al tetto delle regole.
  function maxSeqProvato(rows) {
    let max = 0;
    for (const r of Array.isArray(rows) ? rows : []) {
      if (!r || !PROVE_MITTENTE.includes(r.senderProof)) continue;
      const n = Number(r.seq);
      if (Number.isInteger(n) && n > max) max = n;
    }
    return max;
  }

  // Rimette il contatore in pari; solo owner (token admin). Torna il valore in vigore.
  // `provato` lo ALZA (o lo crea): un seq con la prova del mittente o assegnato da chi chiama, mai il
  // massimo di tutti, che un anonimo porta a un milione, oltre il tetto delle regole (#923).
  // `opts.pavimento` lo ABBASSA, contro chi lo gonfia di uno in uno: il seq più alto di TUTTI, esatto
  // (maxSeq; mai i soli caricati), perché sotto si riuserebbero numeri già dati. Si scende solo oltre
  // SEQ_LOWER_MARGIN: un invio fra lettura e scrittura è una corsa, e un numero saltato vale meno di due uguali.
  const SEQ_LOWER_MARGIN = 10;

  async function ensureSeqCounter(provato, opts = {}) {
    const alza = Math.max(0, Math.trunc(Number(provato) || 0));
    const p = Math.trunc(Number(opts.pavimento));
    const pavimento = Number.isInteger(p) && p > 0 ? Math.max(p, alza) : null;
    const docUrl = `${FIRESTORE_BASE}/${COUNTERS_COLLECTION}/${SEQ_COUNTER}`;
    const headers = { 'Content-Type': 'application/json' };
    if (opts.idToken) headers.Authorization = `Bearer ${opts.idToken}`;
    // La lettura del contatore è pubblica: qui il token non serve.
    const res = await fetch(`${docUrl}?key=${API_KEY}`);
    let current = -1;
    if (res.ok) {
      const doc = await res.json();
      const v = Number(fromFsValue(doc.fields?.value));
      current = Number.isInteger(v) ? v : -1;
    } else if (res.status !== 404) {
      throw new Error(`firestore contatore non leggibile (${res.status})`);
    }
    let value = null;
    if (current < 0) {
      // Un contatore che manca rinasce oltre ogni numero in uso: dal solo provato i prossimi invii riprenderebbero
      // numeri già dati a chi non ha la prova (#923). Senza il massimo vero non lo si crea.
      const tetto = pavimento !== null ? pavimento : await maxSeq({ idToken: opts.idToken || '' });
      value = Math.max(alza, Number.isInteger(tetto) ? tetto : 0);
      if (!(value > 0)) return current;
    } else if (alza > 0 && current < alza) value = alza;
    else if (pavimento !== null && current - pavimento >= SEQ_LOWER_MARGIN) value = pavimento;
    if (value === null) return current;
    const w = await fetch(`${docUrl}?updateMask.fieldPaths=value&key=${API_KEY}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ fields: { value: { integerValue: String(value) } } }),
    });
    if (!w.ok) {
      const t = await w.text().catch(() => '');
      throw new Error(`firestore contatore non scritto (${w.status}): ${t.slice(0, 200)}`);
    }
    return value;
  }

  // Invia un feedback. images: array di { dataUrl } (max ~5).
  // files: array di { name, type, dataUrl } per allegati non-immagine (pdf,
  // txt, md, json…), max ~5. `name` è il titolo breve (generato da un LLM nel
  // main process prima della chiamata). Ritorna { id, url } del documento creato.
  // `parentId` (DC4): se presente, questo feedback nasce COLLEGATO a un altro
  // (es. la riapertura di un fix "Risolti" dalla board). Nessuna sub-numerazione
  // automatica (la spezzatura in #seq.subSeq è abolita; i .x esistenti sono
  // storico): il collegato nasce come un feedback normale (numero
  // proprio), `parentId` serve solo a far comparire "collegato a #N" in
  // dashboard e a far risalire chi triagia all'originale.
  // `opts.idToken` (#595): solo il token admin. Create autenticata con `senderProof: 'admin'`;
  // token rifiutato (401/403) → si riparte anonimi e il risultato lo dice (`authRefused`).
  // I nomi che valgono solo con la prova (gemello di RESERVED_SENDER_RE in feedbackThread.js).
  const NOME_RISERVATO_RE = /^(owner|routine|agent|local):/i;
  // Il testo di versione ed errori ne fa al massimo una ventina di migliaia; cifrato sta sotto il tetto delle regole
  // (firestore.rules, `diagnosi`) anche tutto in caratteri da tre byte.
  const DIAGNOSI_MAX = 30000;
  // L'identità anonima dell'installazione (#1075), dal main (SN_FEEDBACK_IDENTITA): `{ idToken, uid }` o null. Mai un
  // motivo per non far partire il feedback: senza rete, persa o lenta, si parte senza.
  const IDENTITA_ATTESA_MS = 15000;
  async function identitaAnonima() {
    const fonte = global.SN_FEEDBACK_IDENTITA;
    if (!fonte || typeof fonte.ottieni !== 'function') return null;
    let timer = null;
    try {
      const r = await Promise.race([
        fonte.ottieni(),
        new Promise((ok) => { timer = setTimeout(() => ok(null), IDENTITA_ATTESA_MS); }),
      ]);
      const idToken = typeof (r && r.idToken) === 'string' ? r.idToken : '';
      const uid = typeof (r && r.uid) === 'string' ? r.uid : '';
      return idToken && uid && uid.length <= 128 ? { idToken, uid } : null;
    } catch (_) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // Nelle pagine manutenzione.js non c'è, ma da lì non parte nessun feedback: spedisce il main, o uno script.
  function manutenzione() {
    if (!global.SN_MANUTENZIONE && typeof require === 'function') {
      try { require('./manutenzione.js'); } catch (_) { /* una copia del modulo fuori dal repo */ }
    }
    return global.SN_MANUTENZIONE || null;
  }

  async function submit({ text, url, title, userAgent, clientId, clientIdHash, images, files, name, parentId, capabilityGapId, submissionId, diagnosi }, opts = {}) {
    const idToken = (opts && typeof opts.idToken === 'string') ? opts.idToken : '';
    // #908: un lavoro locale nasce solo con la prova; da anonimo diventerebbe un feedback d'utente.
    const localOnly = (opts && opts.localOnly && typeof opts.localOnly === 'object') ? opts.localOnly : null;
    // `soloAdmin`: chi chiama vuole la prova o niente (lo script delle sessioni locali).
    // #903: le attese le scrive solo l'admin; da anonimo il feedback partirebbe senza, e senza dirlo.
    const attese = (opts && Array.isArray(opts.waitsFor) && opts.waitsFor.length) ? attesePerScrittura(opts.waitsFor) : [];
    const soloAdmin = !!((opts && opts.soloAdmin) || localOnly || attese.length);
    // `accessoOwner`: chi chiama distingue l'accesso che manca dalla rete che manca (la coda d'invio aspetta, non rinuncia).
    if (soloAdmin && !idToken) throw Object.assign(new Error('create senza token admin (401): questo feedback non parte da anonimo'), { accessoOwner: true });
    // NIENTE PARTE SE NON SI PUÒ CIFRARE (#602). Il controllo sta QUI, prima di
    // qualunque caricamento e prima di creare il documento: così «non è partito
    // niente» è vero alla lettera, e non «è partito tutto tranne il testo».
    // Chi chiama trasforma questo errore in una frase per l'utente.
    {
      const motivo = encryptionUnavailable();
      if (motivo) throw new ErroreCifratura(motivo);
    }
    // Allegati che NON sono riusciti a caricarsi: li riportiamo al chiamante
    // così la UI può avvisare l'utente (un upload fallito veniva ingoiato in
    // silenzio e il feedback partiva senza il file, senza alcun segnale).
    // Il limite si misura sul raw: la cifratura aggiunge una novantina di byte fissi.
    const vaglio = vagliaAllegati(images, files);
    const failed = vaglio.failed.slice();
    const M = manutenzione();
    // Il deposito dei file non si ferma con la manutenzione (#2825): senza chiederlo prima, ogni tentativo della coda
    // ricaricherebbe tutti gli allegati per poi trovare chiusa la scheda.
    if (M && (vaglio.immagini.length || vaglio.documenti.length) && await M.attiva()) throw M.errore();
    const uploaded = [];
    for (const img of vaglio.immagini) {
      try {
        // S1.2: cifra i byte prima dell'upload. Da #602 `sealForUpload` lancia
        // invece di ripiegare sul blob in chiaro.
        const blobToUpload = await sealForUpload(dataUrlToBlob(img.dataUrl));
        const u = await caricaConTentativi(blobToUpload, opts);
        uploaded.push(u.url);
      } catch (e) {
        // Una cifratura mancata NON è un caricamento andato storto: quella
        // lascia partire il resto della segnalazione, questa ferma tutto. Le
        // immagini già caricate sono cifrate, e il documento non esiste ancora.
        if (isEncryptionError(e)) throw e;
        console.warn('[SN feedback] upload immagine fallito:', e);
        failed.push({ name: img.name, ...motivoCaricamento(e) });
      }
    }

    // Nome e tipo originali si conservano: in dashboard diventano link scaricabili.
    const uploadedFiles = [];
    for (const f of vaglio.documenti) {
      const fname = f.name;
      try {
        // S1.2: cifra anche gli allegati non-immagine.
        const rawBlob = dataUrlToBlob(f.dataUrl);
        const blobToUpload = await sealForUpload(rawBlob);
        const u = await caricaConTentativi(blobToUpload, opts);
        uploadedFiles.push(voceDocumento(u.url, fname, tipoAllegato(fname, f.type || rawBlob.type || '')));
      } catch (e) {
        if (isEncryptionError(e)) throw e; // come sopra: si ferma tutto
        console.warn('[SN feedback] upload file fallito:', e);
        failed.push({ name: fname, ...motivoCaricamento(e) });
      }
    }
    // I file già saliti di un feedback mai nato non li cita nessuno: il server li toglie dal deposito (pulizia oraria, #601).
    if (opts && opts.tuttiGliAllegati && failed.length) throw new ErroreAllegati(failed);
    if (!String(text || '').trim() && !uploaded.length && !uploadedFiles.length) throw new ErroreVuoto(failed);

    // Best-effort: il feedback parte anche senza numero, invece di bloccare l'invio.
    let seq = null;
    try { seq = await nextSeq(); }
    catch (e) {
      // Se la manutenzione finisse fra il numero rifiutato e la scheda, il feedback nascerebbe senza numero.
      if (M && /\(403\)/.test(String(e && e.message))) await M.fermaSe(403);
      console.warn('[SN feedback] numerazione non disponibile:', e?.message || e);
    }

    // Si cifra SOLO il contenuto che nessun altro utente deve leggere: `text` e `url`.
    // `title`/`name` no: li mostra il popup ricompense, sulla macchina di chi ha inviato.
    // Versione ed errori (#2117): gli errori partono solo dal riquadro, dove chi scrive li vede; chi non la porta (chat,
    // segnalazione automatica, riapertura) prende dal main la sola riga delle versioni, perché gli errori portano gli
    // indirizzi delle pagine aperte. Fuori dall'app (lo script delle sessioni) il modulo non c'è e il campo non parte.
    let testoDiagnosi = typeof diagnosi === 'string' ? diagnosi : '';
    if (diagnosi === undefined && global.SN_FEEDBACK_DIAGNOSI && typeof global.SN_FEEDBACK_DIAGNOSI.versioni === 'function') {
      try { testoDiagnosi = global.SN_FEEDBACK_DIAGNOSI.versioni() || ''; } catch (_) {}
    }
    const [encText, encUrl, encDiagnosi] = await Promise.all([
      maybeEncrypt(text || ''),
      maybeEncrypt(url || ''),
      maybeEncrypt(testoDiagnosi.length > DIAGNOSI_MAX ? `${testoDiagnosi.slice(0, DIAGNOSI_MAX)}… [tagliato]` : testoDiagnosi),
    ]);

    // L'hash del clientId si calcola SEMPRE, anche a cifratura spenta: il match passa da lì.
    let resolvedClientIdHash = (typeof clientIdHash === 'string' && clientIdHash.length === 32) ? clientIdHash : '';
    if (!resolvedClientIdHash) {
      try {
        const H = global.SN_FEEDBACK_CLIENT_ID_HASH;
        if (H && H.hashClientId) {
          resolvedClientIdHash = await H.hashClientId(clientId || '');
        }
      } catch (_) {}
    }

    // Il `clientId` si può cifrare perché il match passa dall'hash.
    const encClientId = await maybeEncrypt(clientId || '');

    // #652 — lo pseudonimo del portafoglio, se c'è: lega la segnalazione al posto di questa installazione senza dire
    // chi è. Nessun premio ne dipende più (#3148). Senza portafoglio il campo non si scrive.
    let walletPseudonym = '';
    try {
      const raw = String((global.SN_WALLET_MAIN && global.SN_WALLET_MAIN.pseudonym && global.SN_WALLET_MAIN.pseudonym()) || '');
      if (/^[0-9a-f]{16}$/.test(raw)) walletPseudonym = raw;
    } catch (_) {}

    const doc = {
      fields: {
        text: toFsValue(encText),
        url: toFsValue(encUrl),
        title: toFsValue(title || ''),
        name: toFsValue(String(name || '').slice(0, 200)),
        userAgent: toFsValue(userAgent || ''),
        clientId: toFsValue(encClientId),
        clientIdHash: toFsValue(resolvedClientIdHash),
        images: toFsValue(uploaded),
        files: toFsValue(uploadedFiles),
        statusPublic: toFsValue('open'),
      },
    };
    // Le due date le mette Firestore (REQUEST_TIME), come le regole chiedono alla create anonima (#1517). Su `updatedAt`
    // la dashboard chiede «cosa è cambiato da allora?»: OGNI cammino che tocca un feedback lo rimette (`touchUpdatedAt`).
    let dateDelServer = ['createdAt', 'updatedAt'];
    if (seq) {
      doc.fields.seq = { integerValue: String(seq) };
      doc.fields.subSeq = { integerValue: '0' };
    }
    if (parentId) {
      doc.fields.parentId = toFsValue(String(parentId));
    }
    if (walletPseudonym) {
      doc.fields.walletPseudonym = toFsValue(walletPseudonym);
    }
    if (encDiagnosi) doc.fields.diagnosi = toFsValue(encDiagnosi);
    // F4 — auto-feedback: id strutturale del gap di capacità (per dedup F5).
    // Solo per feedback auto (`clientId` inizia con 'auto:'), non per quelli utente.
    if (capabilityGapId && String(clientId || '').startsWith('auto:')) {
      doc.fields.capabilityGapId = toFsValue(String(capabilityGapId).slice(0, 100));
    }

    // Idempotenza: vedi sanitizeDocId (#370). Senza un id d'invio valido il documento ne prende uno casuale: la
    // create passa da `:commit` (le date di Firestore, sotto) e lì l'id lo sceglie chi scrive.
    const idInvio = sanitizeDocId(submissionId);
    const docId = idInvio || idCasuale();
    const endpoint = `${FIRESTORE_BASE}:commit?key=${API_KEY}`;
    // `exists: false` è la create: un id già scritto torna 409 ALREADY_EXISTS, come la POST di prima.
    let manutenzioneChiesta = false;
    const scrivi = async (headers) => {
      const r = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(headers || {}) },
        body: JSON.stringify({
          writes: [{
            update: { name: `projects/${PROJECT_ID}/databases/(default)/documents/${COLLECTION}/${docId}`, fields: doc.fields },
            currentDocument: { exists: false },
            updateTransforms: dateDelServer.map((fieldPath) => ({ fieldPath, setToServerValue: 'REQUEST_TIME' })),
          }],
        }),
      });
      // Prima dei ripieghi qui sotto (#2825): un 403 della manutenzione toglierebbe al feedback firma, numero e titolo.
      if (M && !manutenzioneChiesta && (r.status === 403 || r.status === 404)) {
        manutenzioneChiesta = true;
        await M.fermaSe(r.status);
      }
      return r;
    };
    let res = null;
    let senderProof = '';
    let authRefused = 0;
    if (idToken) {
      doc.fields.senderProof = toFsValue('admin');
      // L'impronta del biglietto della sessione locale (#1148): il server ne legge la fiducia alla nascita.
      const biglietto = opts && typeof opts.bigliettoLocale === 'string' && /^[0-9a-f]{64}$/.test(opts.bigliettoLocale) ? opts.bigliettoLocale : '';
      if (biglietto) doc.fields.bigliettoLocale = toFsValue(biglietto);
      // Il biglietto che non può dare fiducia dà almeno il segno riservato, e quello rimasto sul PC si dichiara (#2027.4).
      const delSegno = opts && typeof opts.bigliettoDelSegno === 'string' && /^[0-9a-f]{64}$/.test(opts.bigliettoDelSegno) ? opts.bigliettoDelSegno : '';
      if (delSegno && !biglietto) doc.fields.bigliettoDelSegno = toFsValue(delSegno);
      if (opts && opts.riservatoDichiarato === true) doc.fields.riservatoDichiarato = toFsValue(true);
      if (localOnly) {
        doc.fields.localOnly = toFsValue({
          by: String(localOnly.by || '').slice(0, 120),
          at: Math.round(Number(localOnly.at) || Date.now()),
        });
      }
      if (attese.length) doc.fields.waitsFor = toFsValue(attese);
      // La priorità scelta da chi apre nasce col documento (#914): il server decide alla nascita se giudicarla,
      // e una scritta dopo arriverebbe quando il giudice ha già scelto. Solo admin: il create anonimo non la ammette.
      const prioritaScelta = opts && opts.priority;
      if (Number.isInteger(prioritaScelta) && prioritaScelta >= 0 && prioritaScelta <= 3) {
        doc.fields.priority = { stringValue: await maybeEncrypt(String(prioritaScelta)) };
        doc.fields.priorityManual = { booleanValue: true };
      }
      res = await scrivi({ Authorization: `Bearer ${idToken}` });
      // #912: un nome riservato col token rifiutato non riparte da anonimo: sarebbe un utente che nessuno può dire suo.
      if ((soloAdmin || NOME_RISERVATO_RE.test(String(clientId || ''))) && (res.status === 401 || res.status === 403)) {
        throw Object.assign(new Error(`firestore create fallito (${res.status}): token admin rifiutato, e questo feedback non parte da anonimo`), { accessoOwner: true });
      }
      if (res.status === 401 || res.status === 403) {
        authRefused = res.status;
        delete doc.fields.senderProof;
        delete doc.fields.bigliettoLocale;
        delete doc.fields.bigliettoDelSegno;
        delete doc.fields.riservatoDichiarato;
        delete doc.fields.priority;
        delete doc.fields.priorityManual;
        res = null;
      } else {
        senderProof = 'admin';
      }
    }
    if (!res) {
      // #912: un nome riservato senza token è un utente, nello stesso spazio in cui lo mette il server
      // (senderOf in feedbackThread.js).
      if (NOME_RISERVATO_RE.test(String(clientId || ''))) {
        doc.fields.clientId = toFsValue(await maybeEncrypt('non-provato:' + String(clientId)));
      }
      // #1075: l'uid dell'installazione è il mittente su cui il server conta il tetto (le regole lo vogliono uguale al
      // token). Senza, il feedback finisce nel secchio di chi non dice chi è, che una raffica altrui riempie.
      const identita = await identitaAnonima();
      if (identita) {
        doc.fields.authUid = toFsValue(identita.uid);
        res = await scrivi({ Authorization: `Bearer ${identita.idToken}` });
        // Token scaduto o regole pubblicate dopo l'app: parte come prima, senza uid.
        if (res.status === 401 || res.status === 403) {
          delete doc.fields.authUid;
          res = null;
        }
      }
      if (!res) res = await scrivi();
    }
    // Regole pubblicate dopo l'app (#2117): il feedback parte senza versione ed errori piuttosto che non partire.
    if (!senderProof && res.status === 403 && doc.fields.diagnosi) {
      delete doc.fields.diagnosi;
      res = await scrivi();
    }
    if (!senderProof && res.status === 403 && dateDelServer.includes('updatedAt')) {
      // Regole senza `updatedAt` ancora in produzione: si toglie solo quello,
      // non numero e titolo con tutto lo schema.
      dateDelServer = dateDelServer.filter((f) => f !== 'updatedAt');
      res = await scrivi();
    }
    if (!senderProof && res.status === 403) {
      // Rules non ancora aggiornate ai campi nuovi (name/seq/subSeq/parentId/clientIdHash):
      // meglio un feedback senza numero/titolo/collegamento che un invio
      // fallito. Ritenta con il solo schema storico.
      delete doc.fields.name;
      delete doc.fields.seq;
      delete doc.fields.subSeq;
      delete doc.fields.parentId;
      delete doc.fields.clientIdHash; // S1.F2.2: rules vecchie potrebbero rifiutarlo
      delete doc.fields.walletPseudonym; // #652: idem, finché le regole non sono deployate
      seq = null;
      res = await scrivi();
    }
    // 409 ALREADY_EXISTS con l'id d'invio → il feedback è già stato scritto da un
    // tentativo precedente (identico submissionId). Non è un errore: successo
    // idempotente, nessun duplicato creato.
    const prova = idToken ? { senderProof, ...(authRefused ? { authRefused } : {}), ...(localOnly ? { localOnly: true } : {}) } : {};
    if (idInvio && res.status === 409) {
      return { id: docId, seq: null, images: uploaded, files: uploadedFiles, failed, deduped: true, ...prova };
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`firestore create fallito (${res.status}): ${errText.slice(0, 300)}`);
    }
    return { id: docId, seq, images: uploaded, files: uploadedFiles, failed, ...prova };
  }

  // È un TETTO, non un totale: oltre la soglia i più vecchi restano fuori,
  // e nessun conteggio calcolato in pagina può vederli.
  const LIST_PAGE_SIZE = 500;

  // ── Cosa si scarica per ELENCARE, e cosa solo per APRIRE ─────────────────
  //
  // Un feedback può pesare oltre cento KB, e quasi tutto sta in cinque campi
  // che una riga d'elenco non mostra mai. Moltiplicati per il tetto qui sopra
  // sono i dieci MB che ogni apertura di Gestione scaricava per disegnare
  // cinquecento titoli. La lista chiede una PROIEZIONE; il resto arriva quando
  // l'owner apre quel feedback.
  //
  // `text` resta nella proiezione di proposito: è il titolo di ripiego dei
  // feedback senza `name` ed è il campo su cui cercano tutte e due le pagine.
  // Toglierlo svuoterebbe la ricerca invece di alleggerirla.
  // `noteFidate` va con `notes`: le impronte delle note fidate (#1919) contano solo accanto al testo che le ha.
  const CAMPI_DETTAGLIO = ['notes', 'noteFidate', 'livelli', 'reviewComment', 'images', 'files', 'consegna', 'diagnosi'];

  // I campi della fila sono un dato della macchina a stati (CAMPI_FILA): nelle pagine feedbackTransitions.js si carica
  // prima di questo file, altrove lo si chiede qui. Una pagina che non li ha non mostra posti (feedbackCampiLista.test).
  function campiFila() {
    if (!global.SN_FB_TRANSITIONS && typeof require === 'function') {
      try { require('./feedbackTransitions.js'); } catch (_) { /* fuori da Node: la pagina lo carica prima */ }
    }
    const c = global.SN_FB_TRANSITIONS && global.SN_FB_TRANSITIONS.CAMPI_FILA;
    return Array.isArray(c) ? c.slice() : [];
  }

  // I campi che un elenco mostra, ordina o filtra: tutti quelli che le regole
  // Firestore ammettono meno quelli di dettaglio, più `pipeline` (lo scrive il
  // server con l'SDK admin, che le regole non attraversa, e da lì viene il
  // colore del bordo di ogni riga). Un campo nuovo dimenticato qui sparirebbe
  // dagli elenchi senza un errore, quindi la sentinella
  // `tests/unit/feedbackCampiLista.test.mjs` confronta questi due elenchi con
  // `firestore.rules` e diventa rossa se divergono.
  const CAMPI_LISTA = [
    'archiveOverride', 'attesa', 'authUid', 'beatAt', 'blockReason', 'branch', 'capabilityGapId',
    'claimExpiresAt', 'claimNum', 'claimedAt', 'claimedBy', 'clientId',
    'clientIdHash', 'createdAt', 'domandaId', 'domandeBloccanti', 'fiducia', 'fiduciaDa', 'genitori', 'localApproval', 'localMerges', 'localOnly',
    'mittenteClasse', 'mittenteRuolo', 'name', 'parentId', 'pipeline',
    'priority', 'priorityManual', 'reopenRequests', 'resolvedAt', 'restaLocale',
    'resolvedInVersion', 'reviewDecision', 'reviewedAt', 'senderProof', 'seq', 'stalls',
    'starred', 'status', 'statusPublic', 'statusReason', 'subSeq', 'text',
    'title', 'url', 'userAgent', 'userNote', 'verifiedAt', 'votes',
    'updatedAt', 'waitsFor', 'walletPseudonym', 'workingResets', 'workingSince',
    // Li scrive solo il server (#2270): il pacchetto e il rimando dei suoi originali, che le liste non contano.
    'unisce', 'unitoIn',
    // Li scrive solo il server alla fusione: le Statistiche contano le fusioni del giorno (#3115).
    'fusoIl', 'fusioneSha',
    // Li scrive solo il server (SPEC-FILA § 2.1, § 2.7): Gestione ne legge il posto e il fermo di ogni riga.
    ...campiFila(),
  ];

  // Un documento letto con la proiezione della lista porta questo marchio: chi
  // sta per mostrare il dettaglio sa di doverlo completare, invece di mostrare
  // una conversazione vuota credendola vuota davvero.
  function soloLista(fb) {
    return !!(fb && fb._proiezione);
  }

  // Il «+» dice che è un minimo: un numero che afferma un totale che non conosce
  // sembra una risposta ed è peggio di nessun numero.
  function countLabel(n, truncated) {
    const v = Math.max(0, Math.trunc(Number(n) || 0));
    return truncated ? `(${v}+)` : `(${v})`;
  }

  // Chi legge TUTTI i feedback (la Gestione, #676) non ha un tetto: il «+» lì
  // vuol dire che il freno sulle pagine ha interrotto la lettura.
  const COUNT_INCOMPLETE_HINT =
    'La lettura di tutti i feedback si è fermata prima della fine: i più vecchi non sono in pagina e non entrano nel conto.';

  // Lista tutti i feedback (più recenti prima). Usata dalla dashboard e dalla
  // bacheca. `timeoutMs` (opzionale): se > 0, la fetch si arrende dopo quel tempo
  // invece di restare muta finché il sistema operativo non decide di mollare
  // (offline, un `fetch` del renderer può impiegare ~13 s prima di fallire da
  // solo). Chi lo passa vuole poter mostrare uno stato d'errore in tempi umani;
  // chi lo omette mantiene il comportamento storico (nessun timeout).
  // `fields` (opzionale): i soli campi da scaricare (proiezione). Senza, arriva
  // il documento intero. La dashboard di gestione lo usa in due modi: per
  // rimandare i campi pesanti che servono solo nel dettaglio, e — con il solo
  // `__name__` — per chiedere a Firestore "cosa è cambiato?" pagando pochi
  // byte: ogni riga porta comunque `updateTime`.
  // `afterName` (anche la stringa vuota, che vuol dire «dall'inizio»): la
  // pagina è ordinata per NOME del documento e comincia dopo quello passato. È
  // il cursore di `listAll`, e non passa dal ponte con il main: da una pagina
  // filo:// una lettura completa della collezione vera non si fa.
  // `op`: che cosa sta chiedendo chi legge, non come. Il main se ne serve per
  // sapere se vale la pena riunire le schede pubbliche e rimettere in pari la
  // bacheca (una lista vera sì, il giro leggero del battito no) — e la
  // domanda non si può dedurre dai campi senza indovinare.
  // `uguale` ({ campo, valore }): il filtro che il database applica da sé, solo nella lettura col cursore sul nome.
  async function list({ pageSize = 200, timeoutMs = 0, fields = null, idToken = '', afterName = null, op = 'list', uguale = null } = {}) {
    // Un filtro che la strada scelta non sa portare si rifiuta: ignorato, tornerebbe tutto in silenzio (#1335).
    if (uguale && typeof afterName !== 'string') throw new Error('filtro sul server disponibile solo nella lettura completa');
    // Da una pagina filo:// la lettura passa dal main, che ha il token admin
    // (#583): qui non c'è nessuna credenziale, e la collezione non è più
    // pubblica. Il main torna le righe già decodificate.
    const bridge = pageBridge();
    if (bridge) {
      if (typeof afterName === 'string') {
        throw new Error('lettura completa dei feedback non disponibile da una pagina: passa dal main');
      }
      return marcaProiezione(await readViaMain(bridge, { op, pageSize, timeoutMs, fields }), fields);
    }
    if (typeof afterName === 'string') {
      const { rows, readTime } = await listByNameDirect(COLLECTION, { pageSize, timeoutMs, afterName, idToken, fields, uguale });
      if (readTime) Object.defineProperty(rows, 'readTime', { value: readTime, enumerable: false });
      return marcaProiezione(rows, fields);
    }
    return marcaProiezione(await listDirect(COLLECTION, { pageSize, timeoutMs, fields, idToken }), fields);
  }

  // Una riga arrivata da una proiezione va marcata: chi mostra il dettaglio
  // deve poter distinguere «questo feedback non ha note» da «le note non sono
  // state chieste», o mostrerebbe una conversazione vuota credendola vuota.
  function marcaProiezione(rows, fields) {
    if (!Array.isArray(fields) || fields.length === 0) return rows;
    for (const r of Array.isArray(rows) ? rows : []) {
      if (r && typeof r === 'object') r._proiezione = true;
    }
    return rows;
  }

  // I feedback CHIUSI più di recente (data di chiusura decrescente), non i più
  // recenti per data d'invio. Serve a chi tiene aggiornata la bacheca: una
  // segnalazione vecchia chiusa oggi sta in fondo alla lista per data d'invio,
  // cioè fuori dalla pagina che si carica, e senza questa domanda la sua scheda
  // non verrebbe scritta mai (niente bacheca, niente annuncio e niente crediti
  // per chi l'aveva mandata). Qui invece è in cima. La data di chiusura è in
  // chiaro sul documento, quindi si può ordinare; i feedback che non sono mai
  // stati chiusi non ce l'hanno e Firestore li lascia fuori da sé.
  // Serve il token dell'owner: la collezione non si legge senza.
  //
  // `sinceIso`: la data dell'ultima sincronizzazione riuscita. Chiedere ogni
  // volta gli ultimi cinquecento chiusi vuol dire rileggere cinquecento
  // documenti per trovarne, quasi sempre, zero o uno: quelli chiusi PRIMA
  // dell'ultimo giro hanno già la loro scheda. Con la data il conto scende a
  // quello che è davvero cambiato, e il tetto diventa una rete di sicurezza
  // invece del solito prezzo. Senza data (primo giro dopo l'avvio, o memoria
  // persa) si torna alla finestra di prima: meglio pagare una volta che
  // saltare una chiusura.
  //
  // `fields`: chi vuole solo decidere la scheda non ha bisogno del documento
  // intero (vedi CAMPI_LISTA).
  async function listResolved({
    pageSize = LIST_PAGE_SIZE, timeoutMs = 0, idToken = '', sinceIso = '',
    fields = null, maxPages = ALL_PAGES_MAX,
  } = {}) {
    const since = String(sinceIso || '').trim();
    const limit = Math.max(1, Math.min(LIST_PAGE_SIZE, Number(pageSize) || LIST_PAGE_SIZE));
    const comune = { timeoutMs, idToken, fields, orderField: 'resolvedAt' };
    if (!since) return listDirect(COLLECTION, { ...comune, pageSize: limit });
    // Con il filtro la risposta è di solito cortissima, ma non si può contare
    // su questo: se l'app è rimasta chiusa un mese le chiusure arretrate sono
    // tante, e una finestra sola le taglierebbe di nuovo in silenzio.
    const rows = [];
    const visti = new Set();
    let cursore = null;
    for (let page = 0; page < Math.max(1, Number(maxPages) || ALL_PAGES_MAX); page += 1) {
      // eslint-disable-next-line no-await-in-loop
      const batch = await listDirect(COLLECTION, {
        ...comune, pageSize: limit, where: { field: 'resolvedAt', op: 'GREATER_THAN', timestamp: since }, startAfter: cursore,
      });
      let nuove = 0;
      for (const r of batch) {
        const id = String((r && r._id) || '');
        if (id && visti.has(id)) continue;
        if (id) visti.add(id);
        rows.push(r);
        nuove += 1;
      }
      const ultimo = batch[batch.length - 1];
      const coda = ultimo && ultimo.resolvedAt ? String(ultimo.resolvedAt) : '';
      if (batch.length < limit || nuove === 0 || !coda) break;
      cursore = { timestamp: coda, name: nomeDocumento(COLLECTION, ultimo) };
    }
    return rows;
  }

  // ── TUTTE le segnalazioni, non una pagina ────────────────────────────────
  //
  // `list` è una FINESTRA sui più recenti per data d'invio, e va benissimo per
  // chi guarda gli ultimi arrivati: la posta dell'owner, una diagnostica. Non
  // va bene per chi fa una domanda sull'INSIEME.
  //
  // Il caso che l'ha fatta nascere è l'archiviazione automatica: decide quali
  // fix chiusi possono uscire dalla bacheca, e chiedendo una finestra sui
  // cinquecento più recenti non guardava nemmeno le segnalazioni più vecchie —
  // cioè quelle che dovrebbe prendere per prime. Con 711 segnalazioni le 211
  // più vecchie restavano fuori: i loro fix non uscivano mai dalla bacheca,
  // restavano votabili e riapribili a pagamento, e per loro non si accendeva
  // nemmeno il segnale «gli utenti dicono che non va». Il numero peggiorava da
  // solo, perché la finestra sta ferma e le segnalazioni crescono. È lo stesso
  // difetto della vista pubblica, da un'altra porta: vedi
  // patterns/una-pagina-dei-piu-recenti-non-e-tutto.md.
  //
  // Come `listAllPublic`: si pagina col nome del documento, che è unico e
  // stabile, si passa sempre dalla porta ESPOSTA (`SN_FEEDBACK.list`) così chi
  // la sostituisce in una prova sostituisce anche questa, e il freno sulle
  // pagine non mente — se scatta, la risposta lo dice.
  // `lista` (solo da una pagina): è il caricamento della Gestione, e il main ci
  // riunisce le schede e ci fa ripartire il giro (#676).
  // `uguale` ({ campo, valore }): solo le righe che il database trova uguali, filtrate da lui (#1335).
  async function listAllPaged({ pageSize = LIST_PAGE_SIZE, timeoutMs = 0, idToken = '', maxPages = ALL_PAGES_MAX, fields = null, lista = false, uguale = null } = {}) {
    // Da una pagina filo:// il cursore non è percorribile: `list` rifiuta
    // apposta `afterName` (le credenziali stanno nel main, non qui). Quindi la
    // lettura completa la fa il main e torna di là, col suo `complete`. Senza
    // questo ramo una pagina che chiede l'insieme si prendeva un'eccezione
    // alla prima riga (#496).
    const bridge = pageBridge();
    if (bridge) {
      // Il main il filtro non lo riceve: senza questo rifiuto la pagina avrebbe tutte le righe credendole filtrate.
      if (uguale) throw new Error('il filtro sul server non passa dalla porta delle pagine: chiedi le righe e filtrale qui');
      const r = await replyViaMain(bridge, { op: 'listAll', timeoutMs, ...(fields ? { fields } : {}), ...(lista ? { lista: true } : {}) });
      return { rows: marcaProiezione(Array.isArray(r.rows) ? r.rows : [], fields), complete: r.complete !== false, readTime: String(r.readTime || '') };
    }
    const limit = Math.max(1, Math.min(LIST_PAGE_SIZE, Number(pageSize) || LIST_PAGE_SIZE));
    const rows = [];
    const visti = new Set();
    let cursor = '';
    let complete = false;
    let readTime = '';
    for (let page = 0; page < Math.max(1, Number(maxPages) || ALL_PAGES_MAX); page += 1) {
      const porta = (global.SN_FEEDBACK && global.SN_FEEDBACK.list) || list;
      // eslint-disable-next-line no-await-in-loop
      const batch = await porta({ pageSize: limit, timeoutMs, idToken, afterName: cursor, fields, ...(uguale ? { uguale } : {}) });
      // Le pagine si leggono in momenti diversi: il giro della Gestione riparte dalla PRIMA (#676).
      if (page === 0 && batch && batch.readTime) readTime = String(batch.readTime);
      const arr = Array.isArray(batch) ? batch : [];
      let nuove = 0;
      for (const r of arr) {
        const id = String((r && r._id) || '');
        if (id && visti.has(id)) continue;
        if (id) visti.add(id);
        rows.push(r);
        nuove += 1;
      }
      const ultimo = nomeDocumento(COLLECTION, arr[arr.length - 1]);
      if (arr.length < limit || nuove === 0 || !ultimo || ultimo === cursor) { complete = true; break; }
      cursor = ultimo;
    }
    return { rows, complete, readTime };
  }

  async function listAll(opts = {}) {
    const { rows } = await listAllPaged(opts);
    return rows;
  }

  // La query vera e propria, senza ponti: la usano il main (col token
  // dell'owner), gli script e la vista pubblica (che non ha bisogno di token).
  // `where` ({ field, op, timestamp }) e `startAfter` ({ timestamp, name })
  // servono a chi chiede «solo quello che è cambiato da allora»: senza, ogni
  // giro ripaga la finestra intera per trovarci in media niente. Il cursore
  // nomina anche il documento perché due chiusure possono cadere nello stesso
  // istante, e senza il nome la pagina dopo le salterebbe o le ripeterebbe.
  async function listDirect(collectionId, {
    pageSize = 200, timeoutMs = 0, fields = null, idToken = '',
    orderField = 'createdAt', where = null, startAfter = null,
  } = {}) {
    // structuredQuery via runQuery, ordinamento decrescente sul campo chiesto
    // (per data d'invio salvo che il chiamante ne chieda un altro).
    const endpoint = `${FIRESTORE_BASE}:runQuery?key=${API_KEY}`;
    const body = {
      structuredQuery: {
        from: [{ collectionId }],
        orderBy: [
          { field: { fieldPath: String(orderField || 'createdAt') }, direction: 'DESCENDING' },
        ],
        limit: pageSize,
      },
    };
    if (Array.isArray(fields) && fields.length > 0) {
      body.structuredQuery.select = { fields: fields.map((f) => ({ fieldPath: String(f) })) };
    }
    if (where && where.field && where.timestamp) {
      body.structuredQuery.where = {
        fieldFilter: {
          field: { fieldPath: String(where.field) },
          op: String(where.op || 'GREATER_THAN'),
          value: { timestampValue: String(where.timestamp) },
        },
      };
    }
    if (startAfter && startAfter.timestamp) {
      body.structuredQuery.orderBy.push({ field: { fieldPath: '__name__' }, direction: 'DESCENDING' });
      body.structuredQuery.startAt = {
        before: false,
        values: [
          { timestampValue: String(startAfter.timestamp) },
          { referenceValue: String(startAfter.name || '') },
        ],
      };
    }
    const headers = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const opts = {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    };
    // L'errore porta «timeout» nel messaggio: SN_CHAT_ERRORS lo riconosce come guasto di rete
    // e non come annullamento volontario, che invece non va segnalato.
    let timer = null;
    let timedOut = false;
    if (timeoutMs > 0 && typeof AbortController !== 'undefined') {
      const controller = new AbortController();
      opts.signal = controller.signal;
      timer = setTimeout(() => { timedOut = true; try { controller.abort(); } catch (_) {} }, timeoutMs);
    }
    let res;
    try {
      res = await fetch(endpoint, opts);
    } catch (e) {
      if (timedOut) throw new Error('firestore list: timeout di rete');
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`firestore list fallito (${res.status}): ${errText.slice(0, 300)}`);
    }
    const arr = await res.json();
    const out = [];
    for (const row of arr) {
      if (!row.document) continue;
      out.push(fsDocToObject(row.document));
    }
    return out;
  }

  // Il numero più alto MAI assegnato, chiesto al server con una query sua
  // (ordinata per `seq`, un documento solo). Serve il token dell'owner: la
  // collezione non si legge senza.
  //
  // Perché non basta il massimo dei feedback caricati: il caricamento si ferma
  // ai 500 più recenti PER DATA, e Filo quel numero l'ha passato. Chi guardava
  // solo quella pagina non poteva sapere se il contatore era più alto del
  // dovuto o solo più alto di quello che aveva visto, e per prudenza non lo
  // toccava: la cura scritta per un contatore gonfiato non è mai partita.
  // Questa domanda costa UNA lettura e la risposta è esatta.
  // Conta anche i numeri scelti da chi manda: è il pavimento del contatore,
  // mai il numero a cui alzarlo (vedi ensureSeqCounter, #923).
  async function maxSeq({ idToken = '', timeoutMs = 0 } = {}) {
    const endpoint = `${FIRESTORE_BASE}:runQuery?key=${API_KEY}`;
    const headers = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const opts = {
      method: 'POST',
      headers,
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: COLLECTION }],
          orderBy: [{ field: { fieldPath: 'seq' }, direction: 'DESCENDING' }],
          limit: 1,
        },
      }),
    };
    let timer = null;
    if (timeoutMs > 0 && typeof AbortController !== 'undefined') {
      const controller = new AbortController();
      opts.signal = controller.signal;
      timer = setTimeout(() => { try { controller.abort(); } catch (_) {} }, timeoutMs);
    }
    let res;
    try { res = await fetch(endpoint, opts); } finally { if (timer) clearTimeout(timer); }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`firestore maxSeq fallito (${res.status}): ${t.slice(0, 200)}`);
    }
    const arr = await res.json();
    for (const row of Array.isArray(arr) ? arr : []) {
      if (!row || !row.document) continue;
      const n = Number(fromFsValue(row.document.fields?.seq));
      if (Number.isInteger(n) && n >= 0) return n;
    }
    // `null`, non 0: «non lo so» non è «zero», o il contatore tornerebbe a zero.
    return null;
  }

  // Id e `_updateTime`, niente campi: la dashboard si aggiorna senza riscaricare tutto.
  async function listVersions({ pageSize = LIST_PAGE_SIZE, timeoutMs = 0 } = {}) {
    const rows = await list({ pageSize, timeoutMs, fields: ['__name__'], op: 'versions' });
    return rows.map((r) => ({ _id: r._id, _updateTime: r._updateTime }));
  }

  // ── Il giro della Gestione: solo quello che è cambiato (#676) ────────────
  // Un giro a vuoto costa una lettura. Ordine (updatedAt, nome): due scritture
  // nello stesso istante non si saltano paginando, e non serve un indice
  // composto. Regola: patterns/chi-guarda-in-continuo-chiede-cosa-e-cambiato.md.
  async function listChangedDirect({ since, after = null, pageSize = LIST_PAGE_SIZE, timeoutMs = 0, idToken = '', fields = null } = {}) {
    const structuredQuery = {
      from: [{ collectionId: COLLECTION }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'updatedAt' },
          op: 'GREATER_THAN',
          value: { timestampValue: String(since) },
        },
      },
      orderBy: [
        { field: { fieldPath: 'updatedAt' }, direction: 'ASCENDING' },
        { field: { fieldPath: '__name__' }, direction: 'ASCENDING' },
      ],
      limit: Math.max(1, Math.min(LIST_PAGE_SIZE, Number(pageSize) || LIST_PAGE_SIZE)),
    };
    // Il cursore della pagina dopo si scrive con `updatedAt`: in proiezione va chiesto.
    const campi = Array.isArray(fields) && fields.length ? Array.from(new Set([...fields, 'updatedAt'])) : null;
    const select = selectFields(campi);
    if (select) structuredQuery.select = select;
    if (after && after.name) {
      structuredQuery.startAt = {
        before: false,
        values: [{ timestampValue: String(after.at) }, { referenceValue: String(after.name) }],
      };
    }
    return marcaProiezione(await runQueryDirect(structuredQuery, { timeoutMs, idToken, what: 'cambiati' }), fields);
  }

  // Tutti i cambiati, paginati: `maxPages` è un freno contro un ciclo, e se
  // scatta la risposta lo dice (`complete: false`).
  async function listChangedSince({ since, after = null, pageSize = LIST_PAGE_SIZE, timeoutMs = 0, idToken = '', maxPages = ALL_PAGES_MAX, fields = null } = {}) {
    const limit = Math.max(1, Math.min(LIST_PAGE_SIZE, Number(pageSize) || LIST_PAGE_SIZE));
    const rows = [];
    const visti = new Set();
    let cursor = after || null;
    let complete = false;
    let readTime = '';
    for (let page = 0; page < Math.max(1, Number(maxPages) || ALL_PAGES_MAX); page += 1) {
      const porta = (global.SN_FEEDBACK && global.SN_FEEDBACK.listChangedDirect) || listChangedDirect;
      // eslint-disable-next-line no-await-in-loop
      const batch = await porta({ since, after: cursor, pageSize: limit, timeoutMs, idToken, fields });
      const arr = Array.isArray(batch) ? batch : [];
      // La prima pagina: quello scritto dopo può mancare alle pagine successive, mai al giro dopo.
      if (page === 0 && batch && batch.readTime) readTime = String(batch.readTime);
      let nuove = 0;
      for (const r of arr) {
        const id = String((r && r._id) || '');
        if (id && visti.has(id)) continue;
        if (id) visti.add(id);
        rows.push(r);
        nuove += 1;
      }
      const ultima = arr[arr.length - 1];
      const nome = nomeDocumento(COLLECTION, ultima);
      // Una sorgente che ignora il cursore tornerebbe sempre la stessa pagina.
      if (arr.length < limit || nuove === 0 || !nome) { complete = true; break; }
      cursor = { at: String((ultima && ultima.updatedAt) || since), name: nome };
    }
    return { rows, complete, readTime };
  }

  // Legge i documenti indicati (interi) in UNA richiesta (batchGet). Ritorna
  // solo quelli trovati: un id cancellato nel frattempo non compare. Vuoto → [].
  async function getMany(ids, { timeoutMs = 0, idToken = '', fields = null } = {}) {
    const wanted = (Array.isArray(ids) ? ids : []).map((s) => String(s || '')).filter(Boolean);
    if (wanted.length === 0) return [];
    const bridge = pageBridge();
    if (bridge) return marcaProiezione(await readViaMain(bridge, { op: 'getMany', ids: wanted, timeoutMs, fields }), fields);
    return batchGetDirect(COLLECTION, wanted, { timeoutMs, idToken, fields });
  }

  // Le righe leggere della Gestione (SN_RIGHE_RIDOTTE) lasciano il testo e il giudizio interi nel main: qui si
  // richiedono a lui, senza letture. Fuori da una pagina non c'è a chi chiederli.
  async function interiDalMain(ids) {
    const bridge = pageBridge();
    return bridge ? readViaMain(bridge, { op: 'interi', ids: ids.map(String) }) : [];
  }
  /** Per chi cerca: { id: { testo, parole } } (SN_MANAGE_SEARCH.nelTesto). */
  async function cercaNelMain(ids, query) {
    const bridge = pageBridge();
    if (!bridge || !ids.length) return {};
    return (await replyViaMain(bridge, { op: 'cerca', ids: ids.map(String), query: String(query || '') })).testi || {};
  }

  // Le SCHEDE pubbliche indicate, in una richiesta sola. È la domanda «mi
  // spetta una ricompensa?» fatta bene (#678): chi ha segnalato conosce gli id
  // dei propri feedback, quindi chiede quelli — zero, una o due letture —
  // invece di scaricare la bacheca intera per cercarsi dentro. Niente token:
  // questa collezione si legge senza credenziali.
  async function getManyPublic(ids, { timeoutMs = 0, fields = null } = {}) {
    const wanted = [...new Set((Array.isArray(ids) ? ids : []).map((s) => String(s || '')).filter(Boolean))];
    if (wanted.length === 0) return [];
    // A pezzi, e TUTTI: chi ha mandato molte segnalazioni non ne deve perdere
    // una per strada. Una richiesta sola con centinaia di documenti dentro è
    // il modo di scoprirlo il giorno in cui il server la rifiuta.
    const out = [];
    for (let i = 0; i < wanted.length; i += BATCH_GET_MAX) {
      // eslint-disable-next-line no-await-in-loop
      const parte = await batchGetDirect(VIEW_COLLECTION, wanted.slice(i, i + BATCH_GET_MAX), { timeoutMs, fields });
      for (const r of parte) out.push(r);
    }
    return out;
  }

  const BATCH_GET_MAX = 100;

  // L'ora di Firestore (`_updateTime`) dei soli id indicati, a pezzi e tutti:
  // regge anche su chi scrive senza firmare `updatedAt` o con l'orologio
  // indietro. La maschera tiene i byte a zero; le letture si pagano a documento.
  async function versionsOf(ids, { timeoutMs = 0, idToken = '' } = {}) {
    const wanted = [...new Set((Array.isArray(ids) ? ids : []).map((s) => String(s || '')).filter(Boolean))];
    const out = [];
    for (let i = 0; i < wanted.length; i += BATCH_GET_MAX) {
      // eslint-disable-next-line no-await-in-loop
      const parte = await batchGetDirect(COLLECTION, wanted.slice(i, i + BATCH_GET_MAX), { timeoutMs, idToken, fields: ['createdAt'] });
      for (const r of parte) out.push({ _id: r._id, _updateTime: r._updateTime });
    }
    return out;
  }

  // Quanti documenti si leggono per un numero: il padre e i suoi figli stanno larghi qui dentro. Pieno vuol dire
  // che oltre ce ne possono essere altri, e allora non si sceglie.
  const NUMERO_RIGHE_MAX = 200;

  // Il solo documento #seq.sub fra le righe lette per quel `seq`, o null. Due o più (un numero doppio, #1517) o una
  // lettura piena: lancia con gli id in `numeroDoppio`, invece di legare il primo che capita. PURA.
  function unicoDelNumero(rows, seq, sub, limite = NUMERO_RIGHE_MAX) {
    const righe = Array.isArray(rows) ? rows : [];
    const etichetta = `#${seq}${sub ? `.${sub}` : ''}`;
    const trovati = righe.filter((r) => r && (Number(r.subSeq) || 0) === sub).map((r) => String(r._id));
    if (trovati.length > 1) {
      throw Object.assign(new Error(`${etichetta} è il numero di ${trovati.length} feedback (${trovati.join(', ')}): non scelgo io quale`), { numeroDoppio: trovati });
    }
    if (righe.length >= limite) {
      throw Object.assign(new Error(`${etichetta}: più di ${limite - 1} feedback col numero ${seq}, non so dire se è uno solo`), { numeroDoppio: trovati });
    }
    return trovati[0] || null;
  }

  // L'id del feedback col numero dato («676», «#676.1»): il registro dei
  // worker porta il numero, il giro vuole l'id (#676.1). Si legge chi ha quel
  // `seq` (il padre e i suoi figli), non la lista.
  async function idDelNumero(num, { timeoutMs = 0, idToken = '' } = {}) {
    const m = /^#?(\d+)(?:\.(\d+))?$/.exec(String(num || '').trim());
    if (!m) return null;
    const seq = Number(m[1]);
    const sub = Number(m[2] || 0);
    const rows = await runQueryDirect({
      from: [{ collectionId: COLLECTION }],
      where: { fieldFilter: { field: { fieldPath: 'seq' }, op: 'EQUAL', value: { integerValue: String(seq) } } },
      select: selectFields(['seq', 'subSeq']),
      limit: NUMERO_RIGHE_MAX,
    }, { timeoutMs, idToken, what: 'numero' });
    return unicoDelNumero(rows, seq, sub);
  }

  // Quanti invii in tutto: il contatore avanza PRIMA che il documento sia
  // scritto, e nessun orologio ci entra. `null` = non lo so, non «zero».
  async function submissionCount({ timeoutMs = 0, idToken = '' } = {}) {
    const url = `${FIRESTORE_BASE}/${COUNTERS_COLLECTION}/${SEQ_COUNTER}?key=${API_KEY}`;
    const headers = {};
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const opts = { headers };
    let timer = null;
    if (timeoutMs > 0 && typeof AbortController !== 'undefined') {
      const controller = new AbortController();
      opts.signal = controller.signal;
      timer = setTimeout(() => { try { controller.abort(); } catch (_) {} }, timeoutMs);
    }
    let res;
    try { res = await fetch(url, opts); } finally { if (timer) clearTimeout(timer); }
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`firestore contatore invii fallito (${res.status})`);
    const doc = await res.json();
    const n = Number(fromFsValue(doc.fields?.value));
    return Number.isInteger(n) && n >= 0 ? n : null;
  }

  // Quanti feedback ci sono: il conto di Firestore costa una lettura ogni mille documenti (#2470). `null` = non lo so.
  // `fra` ({ campo, valori }): solo quelli col campo uguale a uno dei valori (testi).
  async function countAll({ timeoutMs = 0, idToken = '', fra = null } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const structuredQuery = { from: [{ collectionId: COLLECTION }] };
    if (fra) {
      if (!fra.campo || !Array.isArray(fra.valori) || !fra.valori.length) throw new Error('conto filtrato senza campo o valori');
      structuredQuery.where = { fieldFilter: { field: { fieldPath: String(fra.campo) }, op: 'IN', value: { arrayValue: { values: fra.valori.map((v) => ({ stringValue: String(v) })) } } } };
    }
    const body = { structuredAggregationQuery: { structuredQuery, aggregations: [{ alias: 'n', count: {} }] } };
    const opts = { method: 'POST', headers, body: JSON.stringify(body) };
    let timer = null;
    if (timeoutMs > 0 && typeof AbortController !== 'undefined') {
      const controller = new AbortController();
      opts.signal = controller.signal;
      timer = setTimeout(() => { try { controller.abort(); } catch (_) {} }, timeoutMs);
    }
    let res;
    try { res = await fetch(`${FIRESTORE_BASE}:runAggregationQuery?key=${API_KEY}`, opts); } finally { if (timer) clearTimeout(timer); }
    if (!res.ok) throw new Error(`firestore conto dei feedback fallito (${res.status})`);
    const arr = await res.json();
    const campo = Array.isArray(arr) ? arr.map((r) => r && r.result && r.result.aggregateFields && r.result.aggregateFields.n).find(Boolean) : null;
    const n = Number(campo && campo.integerValue);
    return Number.isInteger(n) && n >= 0 ? n : null;
  }

  // Il controllo leggero del giro della Gestione: quanti sono e l'ultimo firmato, con la sua ora di Firestore.
  async function controlloLeggero({ timeoutMs = 0, idToken = '' } = {}) {
    const [count, ultimi] = await Promise.all([
      countAll({ timeoutMs, idToken }),
      runQueryDirect({
        from: [{ collectionId: COLLECTION }],
        orderBy: [{ field: { fieldPath: 'updatedAt' }, direction: 'DESCENDING' }],
        select: selectFields(['updatedAt']),
        limit: 1,
      }, { timeoutMs, idToken, what: 'ultimo cambiato' }),
    ]);
    const u = Array.isArray(ultimi) ? ultimi[0] : null;
    return { count, ultimo: u && u._id ? { _id: String(u._id), _updateTime: u._updateTime || null } : null };
  }

  async function batchGetDirect(collectionId, wanted, { timeoutMs = 0, idToken = '', fields = null } = {}) {
    const endpoint = `${FIRESTORE_BASE}:batchGet?key=${API_KEY}`;
    // batchGet vuole il NOME della risorsa: con l'indirizzo intero risponde 400 a ogni richiesta.
    const prefix = `projects/${PROJECT_ID}/databases/(default)/documents/${collectionId}/`;
    const headers = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const corpo = { documents: wanted.map((id) => prefix + id) };
    // Stessa proiezione delle liste: chi rilegge una riga d'elenco non deve
    // riscaricare note e allegati per riscrivere un titolo.
    if (Array.isArray(fields) && fields.length > 0) corpo.mask = { fieldPaths: fields.map((f) => String(f)) };
    const opts = {
      method: 'POST',
      headers,
      body: JSON.stringify(corpo),
    };
    let timer = null;
    let timedOut = false;
    if (timeoutMs > 0 && typeof AbortController !== 'undefined') {
      const controller = new AbortController();
      opts.signal = controller.signal;
      timer = setTimeout(() => { timedOut = true; try { controller.abort(); } catch (_) {} }, timeoutMs);
    }
    let res;
    try {
      res = await fetch(endpoint, opts);
    } catch (e) {
      if (timedOut) throw new Error('firestore batchGet: timeout di rete');
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`firestore batchGet fallito (${res.status}): ${errText.slice(0, 300)}`);
    }
    const arr = await res.json();
    const out = [];
    for (const row of Array.isArray(arr) ? arr : []) {
      if (row && row.found) out.push(fsDocToObject(row.found));
    }
    return marcaProiezione(out, fields);
  }

  // La vista pubblica (#583): una scheda per feedback chiuso, coi soli campi pubblici.
  // La leggono bacheca e popup ricompense: niente token, qui non c'è nulla da proteggere.

  // UNA pagina di schede pubbliche.
  //
  // Senza `afterName`: le più recenti per data d'invio, come la lista vera, così
  // chi la mostra non cambia ragionamento.
  //
  // Con `afterName` (anche la stringa vuota, che vuol dire «dall'inizio»): la
  // pagina è ordinata per NOME del documento e comincia dopo quello passato. È
  // il cursore con cui `listAllPublic` arriva in fondo alla raccolta. Il nome è
  // unico e stabile, quindi non salta né ripete righe; una data no (due schede
  // possono averla identica).
  async function listPublic({ pageSize = LIST_PAGE_SIZE, timeoutMs = 0, afterName = null, fields = null } = {}) {
    if (typeof afterName === 'string') {
      const { rows } = await listByNameDirect(VIEW_COLLECTION, { pageSize, timeoutMs, afterName, fields });
      return marcaProiezione(rows, fields);
    }
    return marcaProiezione(await listDirect(VIEW_COLLECTION, { pageSize, timeoutMs, fields }), fields);
  }

  // TUTTE le schede: la finestra sui più recenti per DATA D'INVIO non risponde a «mi spetta
  // una ricompensa?» né a «quale scheda va tolta?». `maxPages` è un freno: se scatta lo dice.
  const ALL_PAGES_MAX = 40;

  async function listAllPublicPaged({ pageSize = LIST_PAGE_SIZE, timeoutMs = 0, maxPages = ALL_PAGES_MAX, fields = null } = {}) {
    const limit = Math.max(1, Math.min(LIST_PAGE_SIZE, Number(pageSize) || LIST_PAGE_SIZE));
    const rows = [];
    const visti = new Set();
    let cursor = '';
    let complete = false;
    for (let page = 0; page < Math.max(1, Number(maxPages) || ALL_PAGES_MAX); page += 1) {
      // Si passa dalla porta ESPOSTA: chi sostituisce `listPublic` in una prova sostituisce
      // anche questa lettura, o si ritrova la rete vera sotto una pagina che crede finta.
      const porta = (global.SN_FEEDBACK && global.SN_FEEDBACK.listPublic) || listPublic;
      // eslint-disable-next-line no-await-in-loop
      const batch = await porta({ pageSize: limit, timeoutMs, afterName: cursor, fields });
      const arr = Array.isArray(batch) ? batch : [];
      let nuove = 0;
      for (const r of arr) {
        const id = String((r && r._id) || '');
        if (id && visti.has(id)) continue;
        if (id) visti.add(id);
        rows.push(r);
        nuove += 1;
      }
      // Una sorgente che ignora il cursore ripete la pagina: niente di nuovo = si è in fondo.
      const ultimo = nomeDocumento(VIEW_COLLECTION, arr[arr.length - 1]);
      if (arr.length < limit || nuove === 0 || !ultimo || ultimo === cursor) { complete = true; break; }
      cursor = ultimo;
    }
    return { rows, complete };
  }

  // ── La memoria breve della lettura completa ──────────────────────────────
  //
  // L'annuncio della ricompensa gira a ogni caricamento della home, e la home
  // è la pagina di OGNI SCHEDA NUOVA. Senza memoria, chi ha mandato almeno una
  // segnalazione si riscarica tutte le schede della bacheca ogni volta che apre
  // una scheda: misurato, quattro aperture costavano 2208 schede in otto
  // richieste, e il numero cresce da solo a ogni fix che esce. La risposta che
  // serve («c'è un mio fix appena uscito?») cambia una volta ogni mai.
  //
  // Trenta secondi sono gli stessi che si dà chi gestisce i feedback dal lato
  // suo: era l'asimmetria da chiudere, due cammini uguali di cui uno solo
  // ricordava.
  //
  // La memoria tiene anche il riferimento della PORTA da cui è stata riempita.
  // Chi la sostituisce (una prova, la bacheca in modalità test) mette una
  // funzione nuova, quindi la memoria non combacia più e si rilegge: una prova
  // non si ritrova mai davanti le schede della scena precedente. E si ricorda
  // solo una lettura COMPLETA: memorizzare un troncamento vorrebbe dire
  // ripeterlo per mezzo minuto.
  //
  // La memoria ricorda anche QUALI CAMPI erano stati chiesti: chi legge una
  // proiezione non deve poter far trovare a chi vuole il documento intero delle
  // righe mutilate (né viceversa pagare una lettura intera già fatta).
  const ALL_CACHE_TTL_MS = 30_000;
  let allCache = { at: 0, rows: null, porta: null, campi: null };

  /** Firma dei campi chiesti: due letture combaciano solo se chiedono lo stesso. */
  function firmaCampi(fields) {
    return Array.isArray(fields) && fields.length ? fields.map((f) => String(f)).join(',') : '';
  }

  async function listAllPublic(opts = {}) {
    const porta = (global.SN_FEEDBACK && global.SN_FEEDBACK.listPublic) || listPublic;
    const fresca = !!(opts && opts.fresh);
    const campi = firmaCampi(opts && opts.fields);
    if (!fresca && allCache.rows && allCache.porta === porta && allCache.campi === campi
        && (Date.now() - allCache.at) < ALL_CACHE_TTL_MS) {
      return allCache.rows;
    }
    const { rows, complete } = await listAllPublicPaged(opts);
    allCache = complete ? { at: Date.now(), rows, porta, campi } : { at: 0, rows: null, porta: null, campi: null };
    return rows;
  }

  /** Butta via la memoria breve: dopo aver scritto o tolto una scheda. */
  function forgetAllPublic() { allCache = { at: 0, rows: null, porta: null, campi: null }; }

  // ── Le domande MIRATE alla bacheca (#678) ────────────────────────────────
  //
  // Leggere tutte le schede è la risposta giusta a «quali schede esistono?»,
  // e la risposta sbagliata alle due domande che si fanno da una macchina
  // utente: «cosa metto nella prima schermata della bacheca?» e «mi spetta una
  // ricompensa?». Costavano una lettura per scheda a ogni apertura di pagina,
  // per ogni utente: con 550 schede e cento tester, oltre un milione di letture
  // al giorno per una risposta che cambia una volta ogni mai.
  //
  // Le tre domande mirate qui sotto rispondono con le letture che servono:
  // una pagina (`listPublicPage`), solo ciò che è cambiato
  // (`listPublicChangedSince`), solo le proprie (`getManyPublic`).

  // Quante schede per pagina nella bacheca. Non è il tetto di niente: è quanto
  // si mostra prima di dover scorrere, e lo scorrimento chiede la pagina dopo.
  const BOARD_PAGE_SIZE = 50;

  // Il corpo comune di ogni lettura via `runQuery`: fetch con timeout
  // opzionale, errore parlante, righe già decodificate.
  async function runQueryDirect(structuredQuery, { timeoutMs = 0, idToken = '', what = 'list' } = {}) {
    const endpoint = `${FIRESTORE_BASE}:runQuery?key=${API_KEY}`;
    const headers = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const opts = { method: 'POST', headers, body: JSON.stringify({ structuredQuery }) };
    let timer = null;
    let timedOut = false;
    if (timeoutMs > 0 && typeof AbortController !== 'undefined') {
      const controller = new AbortController();
      opts.signal = controller.signal;
      timer = setTimeout(() => { timedOut = true; try { controller.abort(); } catch (_) {} }, timeoutMs);
    }
    let res;
    try {
      res = await fetch(endpoint, opts);
    } catch (e) {
      if (timedOut) throw new Error(`firestore ${what}: timeout di rete`);
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`firestore ${what} fallito (${res.status}): ${t.slice(0, 300)}`);
    }
    const arr = await res.json();
    const out = [];
    let readTime = '';
    for (const row of Array.isArray(arr) ? arr : []) {
      if (row && row.document) out.push(fsDocToObject(row.document));
      if (!readTime && row && row.readTime) readTime = String(row.readTime);
    }
    // L'ora del server della lettura, fuori dalle righe: il giro dei cambiati ci prende il confine (#676).
    if (readTime) Object.defineProperty(out, 'readTime', { value: readTime, enumerable: false });
    return out;
  }

  function selectFields(fields) {
    const arr = (Array.isArray(fields) ? fields : []).map((f) => String(f || '')).filter(Boolean);
    if (!arr.length) return null;
    // `__name__` sempre dentro: senza, le righe tornerebbero senza id e il
    // cursore della pagina dopo non si potrebbe nemmeno scrivere.
    if (!arr.includes('__name__')) arr.push('__name__');
    return { fields: arr.map((f) => ({ fieldPath: f })) };
  }

  // UNA pagina di schede nell'ordine in cui la bacheca le mostra (dalla più
  // recente per data d'invio), con i soli campi chiesti.
  //
  // Il cursore porta anche il NOME del documento: due schede con la stessa
  // data d'invio, senza quel secondo criterio, farebbero saltare o ripetere
  // una riga al confine fra due pagine. L'ordine `createdAt DESC, __name__
  // DESC` lo serve l'indice che Firestore tiene da sé su ogni campo: non c'è
  // nessun indice composto da creare.
  //
  // Torna il cursore per la pagina dopo (`after`) e se la raccolta è finita
  // (`complete`). Chi chiama NON deve indovinarlo dalla lunghezza.
  // Ordinare per un campo ESCLUDE i documenti che non ce l'hanno: chi pubblica
  // una scheda scrive sempre `createdAt`, anche vuoto, ed è ciò che tiene in
  // piedi questa lettura. Se un giorno una scheda nascesse senza, sparirebbe
  // dalla bacheca senza che niente lo dica.
  async function listPublicPage({ pageSize = BOARD_PAGE_SIZE, timeoutMs = 0, fields = null, after = null } = {}) {
    const limit = Math.max(1, Math.min(LIST_PAGE_SIZE, Number(pageSize) || BOARD_PAGE_SIZE));
    const structuredQuery = {
      from: [{ collectionId: VIEW_COLLECTION }],
      orderBy: [
        { field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' },
        { field: { fieldPath: '__name__' }, direction: 'DESCENDING' },
      ],
      limit,
    };
    const sel = selectFields(fields);
    if (sel) structuredQuery.select = sel;
    if (after && after.name) {
      structuredQuery.startAt = {
        before: false,
        values: [
          { stringValue: String(after.createdAt || '') },
          { referenceValue: String(after.name) },
        ],
      };
    }
    const rows = await runQueryDirect(structuredQuery, { timeoutMs, what: 'pagina della bacheca' });
    const ultima = rows[rows.length - 1] || null;
    const cursore = ultima
      ? { createdAt: String(ultima.createdAt || ''), name: nomeDocumento(VIEW_COLLECTION, ultima) }
      : null;
    return { rows, after: cursore, complete: rows.length < limit };
  }

  // Le schede scritte (o riscritte) dopo `since`. `publishedAt` è il timbro che
  // il publisher mette a ogni pubblicazione, e lo mette SOLO quando la scheda
  // è davvero cambiata: è la domanda «cosa è successo da quando non guardavo»,
  // e costa una lettura per scheda cambiata invece che per scheda esistente.
  //
  // `since` vuoto vuol dire «dall'inizio»: allora è una pagina come le altre.
  async function listPublicChangedSince({ since = '', pageSize = BOARD_PAGE_SIZE, timeoutMs = 0, fields = null } = {}) {
    const limit = Math.max(1, Math.min(LIST_PAGE_SIZE, Number(pageSize) || BOARD_PAGE_SIZE));
    const structuredQuery = {
      from: [{ collectionId: VIEW_COLLECTION }],
      // Crescente: la pagina si ferma alle più vecchie fra le cambiate, e chi
      // chiama sa che oltre il cursore c'è altro da chiedere.
      orderBy: [{ field: { fieldPath: 'publishedAt' }, direction: 'ASCENDING' }],
      limit,
    };
    if (since) {
      structuredQuery.where = {
        fieldFilter: {
          field: { fieldPath: 'publishedAt' },
          op: 'GREATER_THAN',
          value: { stringValue: String(since) },
        },
      };
    }
    const sel = selectFields(fields);
    if (sel) {
      // Senza `publishedAt` nella proiezione chi chiama non potrebbe spostare
      // il proprio segnalibro e richiederebbe le stesse schede per sempre.
      if (!sel.fields.some((f) => f.fieldPath === 'publishedAt')) sel.fields.push({ fieldPath: 'publishedAt' });
      structuredQuery.select = sel;
    }
    const rows = await runQueryDirect(structuredQuery, { timeoutMs, what: 'schede cambiate' });
    return { rows, complete: rows.length < limit };
  }

  // Il nome intero del documento, quello che Firestore vuole come cursore.
  function nomeDocumento(collectionId, row) {
    const id = String((row && row._id) || '');
    if (!id) return '';
    return `${FIRESTORE_BASE.replace(/^https:\/\/firestore\.googleapis\.com\/v1\//, '')}/${collectionId}/${id}`;
  }

  // Una pagina ordinata per nome del documento, con cursore. È il mattone
  // delle letture complete: l'ordine è quello degli id, che a chi mostra le
  // righe non serve — ordina lui come gli pare. `idToken` serve per la
  // collezione vera, che senza credenziali non si legge (#583); la vista
  // pubblica lo lascia vuoto.
  async function listByNameDirect(collectionId, { pageSize = LIST_PAGE_SIZE, timeoutMs = 0, afterName = '', idToken = '', fields = null, uguale = null } = {}) {
    const endpoint = `${FIRESTORE_BASE}:runQuery?key=${API_KEY}`;
    const structuredQuery = {
      from: [{ collectionId }],
      orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
      limit: pageSize,
    };
    if (uguale) {
      if (!uguale.campo || typeof uguale.valore !== 'string') throw new Error('filtro sul server senza campo o valore');
      structuredQuery.where = {
        fieldFilter: { field: { fieldPath: String(uguale.campo) }, op: 'EQUAL', value: { stringValue: uguale.valore } },
      };
    }
    // La proiezione vale anche qui: è la porta da cui passano le letture
    // COMPLETE (il cursore sul nome), cioè quelle che pagano di più. Senza,
    // chiedere tutta la collezione voleva dire scaricarne i documenti interi
    // anche per guardarne tre campi (#680).
    if (Array.isArray(fields) && fields.length > 0) {
      structuredQuery.select = { fields: fields.map((f) => ({ fieldPath: String(f) })) };
    }
    if (afterName) {
      structuredQuery.startAt = { before: false, values: [{ referenceValue: afterName }] };
    }
    const headers = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    const opts = { method: 'POST', headers, body: JSON.stringify({ structuredQuery }) };
    let timer = null;
    let timedOut = false;
    if (timeoutMs > 0 && typeof AbortController !== 'undefined') {
      const controller = new AbortController();
      opts.signal = controller.signal;
      timer = setTimeout(() => { timedOut = true; try { controller.abort(); } catch (_) {} }, timeoutMs);
    }
    let res;
    try {
      res = await fetch(endpoint, opts);
    } catch (e) {
      if (timedOut) throw new Error('firestore list: timeout di rete');
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`firestore list fallito (${res.status}): ${errText.slice(0, 300)}`);
    }
    const arr = await res.json();
    const rows = [];
    let lastName = '';
    let readTime = '';
    for (const row of arr) {
      if (!readTime && row && row.readTime) readTime = String(row.readTime);
      if (!row.document) continue;
      lastName = row.document.name || lastName;
      rows.push(fsDocToObject(row.document));
    }
    return { rows, lastName, readTime };
  }

  // Torna null se non c'è: un feedback che non è in bacheca semplicemente non ha scheda.
  async function getPublic(id, { idToken = '' } = {}) {
    const key = String(id || '');
    if (!key) return null;
    const url = `${FIRESTORE_BASE}/${VIEW_COLLECTION}/${encodeURIComponent(key)}?key=${API_KEY}`;
    const headers = idToken ? { Authorization: `Bearer ${idToken}` } : undefined;
    const res = await fetch(url, headers ? { headers } : undefined);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`firestore vista pubblica fallita (${res.status})`);
    return fsDocToObject(await res.json());
  }

  // La maschera elenca SOLO i campi della scheda: `votes` (di chi vota) e `reopenRequests` (del server, #1076) una
  // ripubblicazione non li scrive mai, né per cancellarli né portandoceli dal documento.
  async function publishPublicCard(id, card, opts = {}) {
    const key = String(id || '');
    if (!key) throw new Error('id mancante');
    const V = global.SN_FEEDBACK_PUBLIC_VIEW;
    const names = (V && V.CARD_FIELDS) ? V.CARD_FIELDS : Object.keys(card || {});
    const fields = {};
    const mask = [];
    for (const f of names) {
      if (f === 'publishedAt') continue;
      const v = (card || {})[f];
      fields[f] = toFsValue(v === undefined ? '' : v);
      mask.push(f);
    }
    fields.publishedAt = toFsValue(new Date().toISOString());
    mask.push('publishedAt');
    const qs = mask.map((m) => `updateMask.fieldPaths=${encodeURIComponent(m)}`).join('&');
    const url = `${FIRESTORE_BASE}/${VIEW_COLLECTION}/${encodeURIComponent(key)}?${qs}&key=${API_KEY}`;
    const headers = { 'Content-Type': 'application/json' };
    if (opts.idToken) headers.Authorization = `Bearer ${opts.idToken}`;
    const res = await fetch(url, { method: 'PATCH', headers, body: JSON.stringify({ fields }) });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`firestore pubblicazione scheda fallita (${res.status}): ${t.slice(0, 300)}`);
    }
    return true;
  }

  // Un fix riaperto esce dalla bacheca perché la scheda non c'è più, non perché è nascosta.
  async function unpublishPublicCard(id, opts = {}) {
    const key = String(id || '');
    if (!key) throw new Error('id mancante');
    const url = `${FIRESTORE_BASE}/${VIEW_COLLECTION}/${encodeURIComponent(key)}?key=${API_KEY}`;
    const headers = {};
    if (opts.idToken) headers.Authorization = `Bearer ${opts.idToken}`;
    const res = await fetch(url, { method: 'DELETE', headers });
    // 404 = già tolta: l'esito voluto è lo stesso.
    if (!res.ok && res.status !== 404) {
      const t = await res.text().catch(() => '');
      throw new Error(`firestore rimozione scheda fallita (${res.status}): ${t.slice(0, 300)}`);
    }
    return true;
  }

  // Ogni scrittura su un feedback firma l'ora: è l'unico modo che ha la
  // dashboard di chiedere «cosa è cambiato da allora?» invece di rileggere la
  // collezione intera a ogni giro. Un cammino che scrive senza passare di qui
  // rende quel cambiamento invisibile fino alla riconciliazione.
  function touchUpdatedAt(fields, mask, iso) {
    fields.updatedAt = { timestampValue: String(iso || new Date().toISOString()) };
    if (Array.isArray(mask) && !mask.includes('updatedAt')) mask.push('updatedAt');
    return fields;
  }

  // Le attese (#903) nella forma che le regole ammettono: [{ id, num }], al più 20. Oltre si rifiuta, mai un taglio.
  function attesePerScrittura(lista) {
    const A = global.SN_FB_ATTESE;
    const grezze = Array.isArray(lista) ? lista : [];
    if (!A) {
      if (grezze.length) throw new Error('attese non scritte: SN_FB_ATTESE non è caricato');
      return [];
    }
    const pulite = A.atteseDi({ waitsFor: grezze });
    if (pulite.length !== grezze.length) throw new Error('attese non scritte: c’è un id non valido o doppio');
    if (pulite.length > A.MAX) throw new Error(`un feedback aspetta al più ${A.MAX} feedback: qui sono ${pulite.length}`);
    return pulite.map((w) => ({ id: w.id, num: w.num }));
  }

  // Una pratica chiusa che torna aperta riparte col registro delle parti vuoto (#938): le parti già su main erano del
  // giro chiuso, e lette nel giro nuovo lo chiuderebbero prima del tempo o ne rifiuterebbero le parti.
  function riapre(statusPublicPrima, statusDopo) {
    return statusPublicPrima === 'closed' && statusToPublic(statusDopo) === 'open';
  }

  // Il tetto di `reviewComment` cifrato nelle regole (firestore.rules): sentinella in tests/unit/commentoRevisioneTetto.
  const TETTO_COMMENTO_REVISIONE = 4000;
  /** null se il commento entra; se no { caratteri, entrano }, contati come li vede chi scrive (#3093.1). PURA. */
  function commentoRevisioneTroppoLungo(testo) {
    const C = global.SN_FEEDBACK_CRYPTO;
    // Senza il modulo che cifra la scrittura si ferma già in maybeEncrypt, col suo motivo.
    if (!C || !C.byteChiariMassimi) return null;
    const massimo = C.byteChiariMassimi(TETTO_COMMENTO_REVISIONE);
    const lettere = Array.from(String(testo == null ? '' : testo));
    let byte = 0;
    let entrano = 0;
    for (const ch of lettere) {
      const cp = ch.codePointAt(0);
      byte += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
      if (byte > massimo) return { caratteri: lettere.length, entrano };
      entrano += 1;
    }
    return null;
  }
  function erroreCommentoLungo({ caratteri, entrano }) {
    const n = (x) => x.toLocaleString('it-IT', { useGrouping: true });
    const err = new Error(`Il testo è troppo lungo: ${n(caratteri)} caratteri, ne entrano ${n(entrano)}. Accorcialo e riprova.`);
    err.tettoSuperato = true;
    return err;
  }

  // Aggiorna stato/note di un feedback esistente. status ∈ new|todo|done|verified|ignored.
  // opts.idToken (Firebase ID token) viene allegato come Bearer: serve perché le
  // Firestore rules verifichino che l'utente è un admin. Senza token la scrittura
  // riuscirà solo se le regole consentono l'accesso anonimo (sconsigliato).
  async function updateStatus(id, { status, notes, userNote, priority, priorityManual, reviewDecision, reviewComment, reviewedAt, starred, archiveOverride, localOnly, localApproval, localMerges, waitsFor }, opts = {}) {
    if (!id) throw new Error('id mancante');
    // Prima di ogni cifratura e scrittura: oltre il tetto le regole rifiutano tutto il gesto, con un 403 senza causa.
    const commentoLungo = reviewComment !== undefined ? commentoRevisioneTroppoLungo(reviewComment) : null;
    if (commentoLungo) throw erroreCommentoLungo(commentoLungo);
    const idToken = opts.idToken;
    const fields = {};
    const mask = [];
    if (status !== undefined) {
      const { fineStatus, publicStatus } = await encryptStatus(status);
      fields.status = toFsValue(fineStatus);
      mask.push('status');
      fields.statusPublic = toFsValue(publicStatus);
      mask.push('statusPublic');
    }
    // `notes` è il report per l'OWNER e viaggia CIFRATO: racconta come è stato chiuso un fix
    // di sicurezza. Ha un tetto: oltre, le regole respingono OGNI scrittura sul feedback.
    if (notes !== undefined) {
      const T = global.SN_FEEDBACK_THREAD;
      const capped = T && T.capNotes ? T.capNotes(notes) : notes;
      const C = global.SN_FEEDBACK_CRYPTO;
      let value = capped;
      if (capped && !(C && C.isEncrypted && C.isEncrypted(capped))) {
        // Se la cifratura non riesce NON si scrive il report in chiaro. E non
        // si tace nemmeno: fino al #602 il campo veniva lasciato cadere in
        // silenzio, cioè chi aveva appena scritto il report vedeva la scheda
        // salvarsi e il testo sparire senza una parola. L'errore risale e la
        // dashboard lo mostra; niente di questa scrittura parte.
        value = await maybeEncrypt(capped);
      }
      if (value !== undefined) { fields.notes = toFsValue(value); mask.push('notes'); }
    }
    // La frase per chi ha mandato il feedback: in chiaro per forza, la legge senza chiave.
    // Il tetto è in CARATTERI e combacia con quello delle regole, provato su un documento-cavia.
    if (userNote !== undefined) {
      // Il taglio degli spazi si fa alla consegna, non mentre l'owner scrive: riscrivere
      // la casella sotto le dita mangia lo spazio appena battuto.
      fields.userNote = toFsValue(String(userNote || '').trim().slice(0, 500)); mask.push('userNote');
    }
    // La revisione dell'owner viaggia TUTTA cifrata (#476): in chiaro diceva a chi ha mandato
    // un attacco che è stato beccato e perché. Vanno insieme: anche solo `reviewedAt` basta.
    if (reviewDecision !== undefined) {
      fields.reviewDecision = toFsValue(await maybeEncrypt(reviewDecision));
      mask.push('reviewDecision');
    }
    if (reviewComment !== undefined) {
      fields.reviewComment = toFsValue(await maybeEncrypt(reviewComment));
      mask.push('reviewComment');
    }
    if (reviewedAt !== undefined) {
      fields.reviewedAt = toFsValue(await maybeEncrypt(reviewedAt));
      mask.push('reviewedAt');
    }
    // Preferito (DB2): le rules accettano `starred` nel ramo update admin.
    if (starred !== undefined) { fields.starred = { booleanValue: !!starred }; mask.push('starred'); }
    // Override owner per l'auto-archiviazione a punteggio (DC3, boardArchive.js).
    if (archiveOverride !== undefined) { fields.archiveOverride = toFsValue(archiveOverride); mask.push('archiveOverride'); }
    // La fiducia (#1148) non si scrive da qui: la scrive solo il server, e le regole la vietano a ogni client.
    // Il segno «solo in locale» (#908): `{ by, at }` per metterlo (`at` in millisecondi), `null` per toglierlo: la
    // maschera lo nomina e i campi non lo portano, che per Firestore vuol dire "via".
    if (localOnly !== undefined) {
      if (localOnly && typeof localOnly === 'object') {
        fields.localOnly = toFsValue({
          by: String(localOnly.by || '').slice(0, 120),
          at: Math.round(Number(localOnly.at) || Date.now()),
        });
      }
      mask.push('localOnly');
    }
    // L'approvazione dell'owner come lavoro locale (#913): stessa forma del segno; `null` la toglie.
    if (localApproval !== undefined) {
      if (localApproval && typeof localApproval === 'object') {
        fields.localApproval = toFsValue({
          by: String(localApproval.by || '').slice(0, 120),
          at: Math.round(Number(localApproval.at) || Date.now()),
        });
      }
      mask.push('localApproval');
    }
    // Le attese (#903): [{ id, num }] già controllate da SN_FB_ATTESE.valida; vuota o null le toglie (campo cancellato).
    if (waitsFor !== undefined) {
      if (!opts.versione) throw new Error('attese non scritte: si scrivono solo sulla versione letta (SN_FB_ATTESE.scriviSullaLettura)');
      const lista = attesePerScrittura(waitsFor);
      if (lista.length) fields.waitsFor = toFsValue(lista);
      mask.push('waitsFor');
    }
    // Il registro delle parti dall'app si toglie e basta, alla riapertura: lo scrivono il server e server:fondi.
    if (localMerges === null) mask.push('localMerges');
    if (priority !== undefined) {
      // Clamp PRIMA di cifrare.
      const p = Math.max(0, Math.min(3, Math.round(Number(priority) || 0)));
      // S1.priority: `priority` va scritto come stringValue (ciphertext FENC1:).
      // #602 — niente più ripiego su `integerValue` in chiaro quando la
      // cifratura non riesce: la priorità dice quanto ci tiene chi lavora un
      // feedback, e su un documento pubblico in chiaro è un'informazione
      // regalata. Se non si può cifrare la scrittura si ferma qui.
      fields.priority = { stringValue: await maybeEncrypt(String(p)) };
      mask.push('priority');
    }
    // `priorityManual` non è cifrato: dice che l'owner ha fissato la priorità a mano,
    // e il backend di sicurezza lo legge per saltare l'override automatico.
    if (priorityManual === true) {
      fields.priorityManual = { booleanValue: true };
      mask.push('priorityManual');
    }
    if (status === 'done') {
      fields.resolvedAt = { timestampValue: new Date().toISOString() };
      mask.push('resolvedAt');
    }
    if (status === 'verified') {
      fields.verifiedAt = { timestampValue: new Date().toISOString() };
      mask.push('verifiedAt');
    }
    touchUpdatedAt(fields, mask);
    const headers = { 'Content-Type': 'application/json' };
    if (idToken) headers.Authorization = `Bearer ${idToken}`;
    // `opts.versione` (l'updateTime letto): si scrive solo se il documento è ancora quello (SN_FB_ATTESE.scriviSullaLettura).
    const condizione = opts.versione ? `&currentDocument.updateTime=${encodeURIComponent(opts.versione)}` : '';
    const scrivi = () => {
      const qs = mask.map((m) => `updateMask.fieldPaths=${encodeURIComponent(m)}`).join('&');
      const endpoint = `${FIRESTORE_BASE}/${COLLECTION}/${encodeURIComponent(id)}?${qs}${condizione}&key=${API_KEY}`;
      return fetch(endpoint, { method: 'PATCH', headers, body: JSON.stringify({ fields }) });
    };
    let res = await scrivi();
    if (res.status === 403) {
      // Regole senza `updatedAt` ancora in produzione: la scrittura dell'owner
      // passa lo stesso, e il giro la vede al riallineamento.
      delete fields.updatedAt;
      mask.splice(mask.indexOf('updatedAt'), 1);
      res = await scrivi();
    }
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      const err = new Error(`firestore update fallito (${res.status}): ${errText.slice(0, 300)}`);
      const A = global.SN_FB_ATTESE;
      if (condizione && A && A.conflittoDiScrittura(res.status, errText)) err.conflitto = true;
      throw err;
    }
    return true;
  }

  // Un voto per utente, cambiabile; le rules vincolano ognuno a scrivere solo la sua chiave.
  // Stanno sulla SCHEDA pubblica (#583): il documento vero chi vota non lo può aprire.
  const VOTE_WORKS = 'works';
  const VOTE_BROKEN = 'broken';
  const VOTE_VALUES = [VOTE_WORKS, VOTE_BROKEN];

  // Credibilità di default 1: finché non c'è il substrato per-utente ogni voto pesa uguale. Il peso lo scrive chi
  // vota: oltre il tetto delle regole (#1076) non conta, nemmeno nei voti scritti prima che il tetto ci fosse.
  const CREDIBILITY_MAX = 1;
  function normalizeCredibility(v) {
    const c = Number(v);
    return Number.isFinite(c) && c >= 0 ? Math.min(c, CREDIBILITY_MAX) : 1;
  }

  // Tiene solo le entry ben formate: i voti non validi si scartano.
  function normalizeVotes(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const [uid, v] of Object.entries(raw)) {
      if (!uid || !v || typeof v !== 'object') continue;
      if (v.vote !== VOTE_WORKS && v.vote !== VOTE_BROKEN) continue;
      out[uid] = {
        vote: v.vote,
        at: typeof v.at === 'string' ? v.at : '',
        credibilitySnapshot: normalizeCredibility(v.credibilitySnapshot),
      };
    }
    return out;
  }

  // score = Σ credibilità(«works») − Σ credibilità(«broken»); total = votanti validi.
  function tallyVotes(raw) {
    const votes = normalizeVotes(raw);
    let works = 0;
    let broken = 0;
    let score = 0;
    for (const v of Object.values(votes)) {
      if (v.vote === VOTE_WORKS) { works += 1; score += v.credibilitySnapshot; }
      else { broken += 1; score -= v.credibilitySnapshot; }
    }
    return { works, broken, total: works + broken, score };
  }

  // Il voto corrente di un utente: 'works' | 'broken' | null.
  function userVote(raw, uid) {
    if (!uid) return null;
    const votes = normalizeVotes(raw);
    return votes[uid] ? votes[uid].vote : null;
  }

  // Scrive solo `votes.<uid>` con updateMask mirato: non tocca altri voti né altri campi.
  // Le rules verificano chiave == uid.
  async function castVote(id, { uid, vote, credibilitySnapshot } = {}, opts = {}) {
    if (!id) throw new Error('id mancante');
    if (!uid) throw new Error('uid mancante');
    if (vote !== VOTE_WORKS && vote !== VOTE_BROKEN) {
      throw new Error("vote dev'essere 'works' o 'broken'");
    }
    const entry = {
      vote,
      at: new Date().toISOString(),
      credibilitySnapshot: normalizeCredibility(credibilitySnapshot),
    };
    const fieldPath = `votes.\`${uid}\``;
    const qs = `updateMask.fieldPaths=${encodeURIComponent(fieldPath)}`;
    const endpoint = `${FIRESTORE_BASE}/${VIEW_COLLECTION}/${encodeURIComponent(id)}?${qs}&key=${API_KEY}`;
    const headers = { 'Content-Type': 'application/json' };
    if (opts.idToken) headers.Authorization = `Bearer ${opts.idToken}`;
    const body = { fields: { votes: { mapValue: { fields: { [uid]: toFsValue(entry) } } } } };
    const res = await fetch(endpoint, { method: 'PATCH', headers, body: JSON.stringify(body) });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`firestore castVote fallito (${res.status}): ${t.slice(0, 300)}`);
    }
    return entry;
  }

  // updateMask sul field path SENZA metterlo nel body: Firestore elimina quella chiave
  // e lascia intatti i voti altrui.
  async function clearVote(id, uid, opts = {}) {
    if (!id) throw new Error('id mancante');
    if (!uid) throw new Error('uid mancante');
    const fieldPath = `votes.\`${uid}\``;
    const qs = `updateMask.fieldPaths=${encodeURIComponent(fieldPath)}`;
    const endpoint = `${FIRESTORE_BASE}/${VIEW_COLLECTION}/${encodeURIComponent(id)}?${qs}&key=${API_KEY}`;
    const headers = { 'Content-Type': 'application/json' };
    if (opts.idToken) headers.Authorization = `Bearer ${opts.idToken}`;
    const res = await fetch(endpoint, { method: 'PATCH', headers, body: JSON.stringify({ fields: {} }) });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`firestore clearVote fallito (${res.status}): ${t.slice(0, 300)}`);
    }
    return true;
  }

  // Si marca sulla scheda che l'uid ha chiesto la riapertura. La scrive solo l'owner, col ramo admin delle regole:
  // per tutti gli altri lo fa il server (callable `bachecaRiapri`, #1076).
  async function castReopenRequest(id, uid, opts = {}) {
    if (!id) throw new Error('id mancante');
    if (!uid) throw new Error('uid mancante');
    const entry = { at: new Date().toISOString() };
    const fieldPath = `reopenRequests.\`${uid}\``;
    const qs = `updateMask.fieldPaths=${encodeURIComponent(fieldPath)}`;
    const endpoint = `${FIRESTORE_BASE}/${VIEW_COLLECTION}/${encodeURIComponent(id)}?${qs}&key=${API_KEY}`;
    const headers = { 'Content-Type': 'application/json' };
    if (opts.idToken) headers.Authorization = `Bearer ${opts.idToken}`;
    const body = { fields: { reopenRequests: { mapValue: { fields: { [uid]: toFsValue(entry) } } } } };
    const res = await fetch(endpoint, { method: 'PATCH', headers, body: JSON.stringify(body) });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`firestore castReopenRequest fallito (${res.status}): ${t.slice(0, 300)}`);
    }
    return entry;
  }

  // RETE: toglie la PROPRIA richiesta di riapertura (cancella
  // `reopenRequests.<uid>`), stessa forma di `clearVote`.
  //
  // Serve quando la riapertura non arriva in fondo. Il segnale si scrive PRIMA
  // di creare il feedback collegato, ed è lui a chiudere la porta ai duplicati;
  // ma se il feedback non è nato, di duplicati non ce n'è nessuno da temere, e
  // quel segnale rimasto lì dice a chi ha provato a riaprire che il fix è «già
  // stato segnalato»: la spiegazione appena scritta non ha più dove andare, e
  // non c'è modo di rimandarla. Toglierlo rimette la porta com'era.
  async function clearReopenRequest(id, uid, opts = {}) {
    if (!id) throw new Error('id mancante');
    if (!uid) throw new Error('uid mancante');
    const fieldPath = `reopenRequests.\`${uid}\``;
    const qs = `updateMask.fieldPaths=${encodeURIComponent(fieldPath)}`;
    const endpoint = `${FIRESTORE_BASE}/${VIEW_COLLECTION}/${encodeURIComponent(id)}?${qs}&key=${API_KEY}`;
    const headers = { 'Content-Type': 'application/json' };
    if (opts.idToken) headers.Authorization = `Bearer ${opts.idToken}`;
    // Nessun valore per quel campo nel corpo: con la maschera d'aggiornamento è
    // così che Firestore lo cancella. Le regole lo prevedono — un utente tocca
    // solo la propria chiave, e la propria chiave può anche non esserci più.
    const res = await fetch(endpoint, { method: 'PATCH', headers, body: JSON.stringify({ fields: {} }) });
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error(`firestore clearReopenRequest fallito (${res.status}): ${t.slice(0, 300)}`);
    }
    return true;
  }

  global.SN_FEEDBACK = {
    submit,
    vuotoInPartenza, messaggioVuoto, fraseAllegatiSaltati, byteDiDataUrl, TETTO_ALLEGATO,
    list,
    listResolved,
    listAll,
    listAllPaged,
    listVersions,
    // Il giro al minuto della dashboard: i soli feedback scritti dopo un
    // istante. Un giro a vuoto costa una lettura, non una per feedback.
    listChangedSince,
    listChangedDirect,
    getMany,
    interiDalMain, cercaNelMain,
    versionsOf,
    idDelNumero, unicoDelNumero,
    submissionCount,
    countAll, controlloLeggero,
    // #583 — la vista pubblica: l'unica lettura dei feedback che non chiede
    // credenziali. Ci sono dentro i soli campi pubblici dei feedback chiusi.
    listPublic,
    listAllPublic,
    listAllPublicPaged,
    // #678 — le domande MIRATE, quelle che una macchina utente deve poter fare
    // senza pagare una lettura per scheda esistente: una pagina della bacheca,
    // solo ciò che è cambiato, solo le schede dei propri feedback.
    listPublicPage,
    listPublicChangedSince,
    getManyPublic,
    BOARD_PAGE_SIZE,
    // La memoria breve di `listAllPublic` si butta via da qui, dopo aver
    // scritto o tolto una scheda.
    forgetAllPublic,
    getPublic,
    publishPublicCard,
    unpublishPublicCard,
    ensureSeqCounter,
    nextSeq,
    maxSeq,
    maxSeqProvato,
    // Tetto del caricamento e resa onesta dei conteggi che ne derivano (#495).
    LIST_PAGE_SIZE,
    // La proiezione degli elenchi e il suo complemento: chi elenca chiede
    // CAMPI_LISTA, chi apre un feedback completa con CAMPI_DETTAGLIO.
    CAMPI_LISTA,
    CAMPI_DETTAGLIO,
    soloLista,
    countLabel,
    COUNT_INCOMPLETE_HINT,
    updateStatus,
    TETTO_COMMENTO_REVISIONE,
    commentoRevisioneTroppoLungo,
    // Esportata perché owner-feedback.mjs la riusa per scrivere statusPublic.
    statusToPublic,
    // La riapertura svuota il registro delle parti (#938).
    riapre,
    // Voti di verifica (DB4): substrato letto da board (DC*) e archiviazione (DC3).
    castVote,
    clearVote,
    normalizeVotes,
    tallyVotes,
    userVote,
    VOTE_VALUES,
    CREDIBILITY_MAX,
    // Riapertura a pagamento (DC4).
    castReopenRequest,
    clearReopenRequest,
    uploadImage,
    uploadAttachment,
    // #602 — la cifratura degli allegati non ha più un ripiego in chiaro.
    // `encryptionUnavailable()` dice in una frase perché non si può cifrare
    // ('' se si può): il main la chiede PRIMA di accodare un invio, così chi
    // manda si sente dire subito che non è partito niente invece di ricevere
    // un «grazie» e vedere la segnalazione riprovare in eterno nella coda.
    encryptionUnavailable,
    encryptionBlockedMessage,
    encryptionBlockedForFiles,
    isEncryptionError,
    tipoAllegato,
    accodaTesto,
    sealForUpload,
    // #582 — il confine degli allegati: la forma del nome e il tipo (che storage.rules
    // pretende), il riconoscimento di un URL del bucket e le intestazioni con
    // cui l'owner lo scarica. Pure, e usate anche dal main.
    attachmentPath,
    ATTACHMENT_CONTENT_TYPE,
    ATTACHMENT_EXT,
    VOCE_DOCUMENTO,
    voceDocumento,
    isAttachmentUrl,
    attachmentFetchHeaders,
    // La scritta di un collegamento che arriva da fuori: dice dove si va (#582).
    linkLabel,
    LINK_LABEL_MAX,
    formatNum,
    fallbackName,
    // L'API_KEY è la chiave web pubblica Firebase, già nel client: non è un segreto.
    toFsValue,
    fromFsValue,
    fsDocToObject,
    rest: { FIRESTORE_BASE, API_KEY, PROJECT_ID, VIEW_COLLECTION },
    configPublic: { projectId: PROJECT_ID, bucket: BUCKET, collection: COLLECTION },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
