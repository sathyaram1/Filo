// Titolo, testo e allegati di una segnalazione mandata dalla chat (#1668, #1704.1): cosa ha indicato il modello, cosa c'è
// nella conversazione, cosa parte. PURA: il modello indica e basta, i byte li prende il main dalla conversazione.
// Limiti e tipi sono quelli del riquadro «Invia feedback» (src/shared/feedbackAttachTypes.js); oltre, si rifiuta col numero.

(function (global) {
  'use strict';

  const tipi = () => {
    if (!global.SN_FEEDBACK_ATTACH && typeof require === 'function') { try { require('./feedbackAttachTypes.js'); } catch (_) {} }
    return global.SN_FEEDBACK_ATTACH;
  };
  const limiti = () => tipi().LIMITI;
  const coda = () => {
    if (!global.SN_RIFERIMENTI_CHAT && typeof require === 'function') { try { require('./riferimentiChat.js'); } catch (_) {} }
    return global.SN_RIFERIMENTI_CHAT;
  };

  const lista = (v) => (Array.isArray(v) ? v : (v == null || v === '' ? [] : [v]));

  // `allegati` dell'azione: un numero è un'immagine della chat (1 la prima), «schermata» l'ultima finestra guardata,
  // il resto un percorso di una riga «File:». Ripulito: niente vuoti, niente doppioni.
  function richiesti(action) {
    const a = action && typeof action === 'object' ? action : {};
    const immagini = [];
    const file = [];
    let schermata = false;
    for (const v of lista(a.allegati)) {
      const s = String(v == null ? '' : v).trim();
      if (!s) continue;
      if (/^(immagine\s*)?#?\d+$/i.test(s)) {
        const n = Number(s.replace(/\D/g, ''));
        if (n > 0 && !immagini.includes(n)) immagini.push(n);
      } else if (/^schermata$/i.test(s)) schermata = true;
      else if (!file.includes(s)) file.push(s);
    }
    return { immagini, file, schermata };
  }

  function haAllegati(action) {
    const r = richiesti(action);
    return r.immagini.length > 0 || r.file.length > 0 || r.schermata;
  }

  // Le immagini e i file che l'utente ha mandato nella conversazione, nell'ordine. Le immagini si contano tutte
  // (anche quelle che il main non ha più in memoria), così il numero resta quello che vede il modello.
  // `fotoDi(m)`: i data URL ancora in memoria di quel messaggio, o null. `foto`: i percorsi delle immagini in memoria,
  // con le immagini del messaggio che per ordine possono venire da quel percorso (senzaDoppioni): una sola se ognuna ha
  // il suo file, qualcuna in più se accanto ce n'è di incollate, che un percorso non l'hanno.
  function inventario(messaggi, fotoDi) {
    const immagini = [];
    const file = [];
    const foto = [];
    let n = 0;
    for (const m of Array.isArray(messaggi) ? messaggi : []) {
      if (!m || m.role !== 'user' || m.daModello) continue;
      const quante = Math.max(0, Math.floor(Number(m.images) || 0));
      const urls = quante && typeof fotoDi === 'function' ? (fotoDi(m) || []) : [];
      const sue = [];
      for (let i = 0; i < quante; i++) {
        n += 1;
        const u = urls[i];
        if (typeof u === 'string' && /^data:image\//i.test(u)) sue.push({ numero: n, dataUrl: u });
      }
      immagini.push(...sue);
      const letto = coda().separaFile(m.text, sue.length);
      // Con un'immagine del messaggio persa dalla memoria l'ordine non dice più niente: nessuna candidata.
      const intere = sue.length === quante;
      const incollate = sue.length - letto.foto.length;
      letto.foto.forEach((p, i) => foto.push({ percorso: p, candidate: intere ? sue.slice(i, i + incollate + 1) : [] }));
      for (const p of [...letto.file, ...letto.foto]) if (!file.includes(p)) file.push(p);
    }
    return { immagini, file, foto };
  }

  // Le voci da allegare: solo quelle che esistono nella conversazione. Le altre finiscono in `scartati`, mai inventate.
  // `schermata`: { dataUrl, nome } dell'ultima finestra guardata in questa chat, o null.
  function scegli(action, inv, schermata) {
    const r = richiesti(action);
    const voci = [];
    const scartati = [];
    for (const n of r.immagini) {
      const im = (inv && Array.isArray(inv.immagini) ? inv.immagini : []).find((x) => x.numero === n);
      if (im) voci.push({ id: `immagine:${n}`, tipo: 'immagine', nome: `immagine ${n}.${estensione(im.dataUrl)}`, dataUrl: im.dataUrl });
      else scartati.push(`immagine ${n}`);
    }
    for (const p of r.file) {
      if (inv && Array.isArray(inv.file) && inv.file.includes(p)) {
        const foto = (inv.foto || []).filter((f) => f.percorso === p).map((f) => f.candidate);
        voci.push({ id: `file:${p}`, tipo: 'file', percorso: p, nome: nomeDi(p), ...(foto.length ? { fotoDi: foto } : {}) });
      } else scartati.push(nomeDi(p));
    }
    if (r.schermata) {
      if (schermata && typeof schermata.dataUrl === 'string' && /^data:image\//i.test(schermata.dataUrl)) {
        voci.push({ id: 'schermata', tipo: 'immagine', nome: `schermata${schermata.nome ? ` ${schermata.nome}` : ''}.${estensione(schermata.dataUrl)}`, dataUrl: schermata.dataUrl });
      } else scartati.push('schermata');
    }
    return { voci, scartati };
  }

  // Una foto dal disco sta nella chat due volte, come immagine e come percorso: indicata in tutti e due i modi parte una
  // volta. La chat tiene i byte del file, salvo un formato ridisegnato: lì è doppia solo se fra le immagini che possono
  // venire da quel file una sola può esserne il ridisegno (`ridisegno(dataUrl immagine, dataUrl file)`), ed è quella
  // indicata. Nel dubbio partono tutte e due: una foto in più si toglie nel riquadro, una sparita non la vede nessuno.
  function senzaDoppioni(voci, ridisegno = () => false) {
    const corpo = (u) => String(u || '').slice(String(u || '').indexOf(',') + 1);
    const immagini = voci.filter((v) => String(v.id).startsWith('immagine:'));
    const ridisegnoIndicato = (v) => v.fotoDi.some((candidate) => {
      const tornano = candidate.filter((im) => ridisegno(im.dataUrl, v.dataUrl));
      return tornano.length === 1 && immagini.some((im) => im.id === `immagine:${tornano[0].numero}`);
    });
    return voci.filter((v) => !(v.fotoDi && v.dataUrl && v.byte <= limiti().byte
      && (immagini.some((im) => corpo(im.dataUrl) === corpo(v.dataUrl))
        || (immagini.length && !lettaDallaChat(v.dataUrl) && ridisegnoIndicato(v)))));
  }
  // I formati che la chat tiene come sono: gli altri li ridisegna, e i byte non sono più quelli del file.
  function lettaDallaChat(dataUrl) {
    if (!global.SN_IMMAGINI_CHAT && typeof require === 'function') { try { require('./immaginiChat.js'); } catch (_) {} }
    return global.SN_IMMAGINI_CHAT.LETTA.test(dataUrl);
  }

  // Gli id che il riquadro di conferma rimanda indietro tornano nei campi dell'azione: il main li ricerca da capo.
  function soloQuesti(action, ids) {
    const tieni = new Set(lista(ids).map(String));
    const r = richiesti(action);
    return {
      ...action,
      allegati: [
        ...r.immagini.filter((n) => tieni.has(`immagine:${n}`)).map(String),
        ...r.file.filter((p) => tieni.has(`file:${p}`)),
        ...(r.schermata && tieni.has('schermata') ? ['schermata'] : []),
      ],
    };
  }

  function nomeDi(percorso) {
    const s = String(percorso || '').replace(/[\\/]+$/, '');
    return s.slice(Math.max(s.lastIndexOf('/'), s.lastIndexOf('\\')) + 1) || s;
  }

  function estensione(dataUrl) {
    const m = /^data:image\/([a-z0-9.+-]+)/i.exec(String(dataUrl || ''));
    const t = m ? m[1].toLowerCase() : 'png';
    return t === 'jpeg' ? 'jpg' : t;
  }

  function byteDi(dataUrl) {
    const FB = global.SN_FEEDBACK;
    if (FB && typeof FB.byteDiDataUrl === 'function') return FB.byteDiDataUrl(dataUrl);
    const s = String(dataUrl || '');
    const corpo = s.slice(s.indexOf(',') + 1);
    const pad = corpo.endsWith('==') ? 2 : (corpo.endsWith('=') ? 1 : 0);
    return Math.max(0, Math.floor((corpo.length * 3) / 4) - pad);
  }

  function mb(byte) {
    if (!global.SN_NUMERI && typeof require === 'function') { try { require('./numeri.js'); } catch (_) {} }
    return global.SN_NUMERI.byte(byte, { perEccesso: true });
  }

  // Il problema di una voce pronta ({ tipo, nome, dataUrl, byte?, problema? }) che le impedisce di partire, o ''.
  function problemaDi(v) {
    if (!v) return 'mancante';
    if (v.problema) return String(v.problema);
    if (!v.dataUrl) return 'non si legge';
    const L = limiti();
    const byte = Number.isFinite(v.byte) ? v.byte : byteDi(v.dataUrl);
    if (byte > L.byte) return `troppo grande: ${mb(byte)}, al massimo ${mb(L.byte)}`;
    return '';
  }

  // Le voci oltre i tetti del riquadro «Invia feedback»: la frase col numero, '' se ci stanno. Chi manda sceglie cosa
  // togliere. Il conto è uno solo: lo chiedono il riquadro di conferma, con le voci tenute, e l'invio (oltreIlimiti).
  function fraseDeiTetti(voci, L = limiti()) {
    const quante = (tipo) => voci.filter((v) => v.tipo === tipo).length;
    const im = quante('immagine');
    const fi = quante('file');
    const frasi = [];
    if (im > L.immagini) frasi.push(`${im} immagini, ne partono al massimo ${L.immagini}: togline ${im - L.immagini}`);
    if (fi > L.file) frasi.push(`${fi} file, ne partono al massimo ${L.file}: togline ${fi - L.file}`);
    return frasi.join('; ');
  }
  function oltreIlimiti(voci) {
    return fraseDeiTetti((Array.isArray(voci) ? voci : []).filter((v) => !problemaDi(v)));
  }

  // Il conto di chi aspetta, nel riquadro «Invia feedback» e nella conferma: `foto` sono solo quelle da preparare, con
  // `attesa` finché non sono pronte. '' se nessuna manca. PURA.
  function contoFoto(foto) {
    const pronte = foto.filter((v) => !v.attesa).length;
    return pronte < foto.length ? `Preparo le foto: ${pronte + 1} di ${foto.length}` : '';
  }

  // Il payload di SN_FEEDBACK.submit con gli allegati. Mai un taglio: una voce che non può partire o un tetto superato
  // tornano come `errore`, e la segnalazione non parte.
  function payload(base, voci) {
    const tutte = Array.isArray(voci) ? voci : [];
    const rotta = tutte.find((v) => problemaDi(v));
    if (rotta) return { errore: `l'allegato «${rotta.nome}» non può partire (${problemaDi(rotta)})` };
    const oltre = oltreIlimiti(tutte);
    if (oltre) return { errore: `troppi allegati: ${oltre}` };
    const images = tutte.filter((v) => v.tipo === 'immagine').map((v) => ({ name: v.nome, dataUrl: v.dataUrl }));
    const files = tutte.filter((v) => v.tipo === 'file').map((v) => ({ name: v.nome, type: v.type || '', dataUrl: v.dataUrl }));
    return { payload: { ...base, ...(images.length ? { images } : {}), ...(files.length ? { files } : {}) } };
  }

  // Quello che il riquadro di conferma mostra: niente byte dei file, l'anteprima solo delle immagini. Una `daPreparare`
  // (oltre il tetto o fuori elenco) la ridisegna il riquadro, che ha un canvas, come la casella «Invia feedback».
  function anteprime(voci) {
    return (Array.isArray(voci) ? voci : []).map((v) => ({
      id: v.id, tipo: v.tipo, nome: v.nome,
      ...(v.tipo === 'immagine' && v.dataUrl ? { anteprima: v.dataUrl } : {}),
      ...(v.daPreparare ? { daPreparare: true } : {}),
      ...(problemaDi(v) ? { problema: problemaDi(v) } : {}),
    }));
  }

  // Un'immagine già pronta per il deposito: in un formato dell'elenco unico (feedbackAttachTypes.js), lo stesso che
  // guarda chi la prepara, così quello che la conferma mostra è quello che parte.
  function formatoAmmesso(u) {
    const m = typeof u === 'string' ? /^data:([^;,]+);base64,/i.exec(u) : null;
    return !!m && tipi().RASTER_IMAGE_MIME.has(m[1].toLowerCase());
  }

  // Le miniature della conferma aperta dall'Aiuto: `date`, le immagini della conversazione nell'ordine; `ferma(dataUrl)`,
  // l'avviso di una GIF che lì è già rimasta a un fotogramma, o ''. File e schermata l'Aiuto non li ha.
  function confermaAiuto(action, date, ferma = () => '') {
    const r = richiesti(action);
    const c = (n) => typeof date[n - 1] === 'string';
    return {
      allegati: r.immagini.filter(c).map((n) => {
        const avviso = ferma(date[n - 1]);
        return { id: `immagine:${n}`, tipo: 'immagine', nome: `immagine ${n}`, anteprima: date[n - 1], ...(avviso ? { avviso } : {}) };
      }),
      scartati: [...r.immagini.filter((n) => !c(n)).map((n) => `immagine ${n}`), ...r.file.map(nomeDi), ...(r.schermata ? ['schermata'] : [])],
      limiti: limiti(),
    };
  }

  // Le voci che partono dall'Aiuto (#1664): le immagini indicate che l'utente ha tenuto ({ id: dataUrl }). `eraData(u)`
  // dice se l'utente l'aveva data all'Aiuto. Una che non va resta col suo problema, e `payload` la rifiuta dicendolo.
  function vociAiuto(action, immagini, eraData) {
    const im = immagini && typeof immagini === 'object' ? immagini : {};
    return richiesti(action).immagini.map((n) => [n, `immagine:${n}`]).filter(([, id]) => Object.prototype.hasOwnProperty.call(im, id)).map(([n, id]) => {
      const u = im[id];
      const problema = !formatoAmmesso(u) ? 'formato non ammesso' : (!eraData(u) ? 'non è fra quelle che hai dato all’Aiuto' : '');
      return { id, tipo: 'immagine', nome: `immagine ${n}.${estensione(u)}`, dataUrl: u, ...(problema ? { problema } : {}) };
    });
  }

  // Le immagini che il riquadro ha ridisegnato ({ id: dataUrl }) al posto di quelle da preparare: solo per le voci
  // segnate dal main, solo nei formati ammessi e sotto il tetto.
  function conPreparati(voci, preparati) {
    const p = preparati && typeof preparati === 'object' ? preparati : {};
    return (Array.isArray(voci) ? voci : []).map((v) => {
      const u = v && v.daPreparare && Object.prototype.hasOwnProperty.call(p, v.id) ? p[v.id] : null;
      if (!formatoAmmesso(u) || byteDi(u) > limiti().byte) return v;
      const pronta = { ...v, dataUrl: u };
      delete pronta.problema;
      delete pronta.daPreparare;
      delete pronta.byte;
      return pronta;
    });
  }

  // Titolo e testo come partono: invio, riquadro di conferma, fumetto e chat riaperta leggono da qui, così nessuno mostra
  // altro da quello che parte. Senza titolo scritto parte quello di ripiego del riquadro «Invia feedback», e si mostra lui.
  const primo = (...v) => v.map((x) => (typeof x === 'string' || typeof x === 'number' ? String(x).trim() : '')).find(Boolean) || '';
  // `ripiego: false` per una segnalazione già salvata: il titolo che non ha, ricavato oggi, non è quello partito allora.
  function campi(action, { ripiego = true } = {}) {
    const a = action && typeof action === 'object' ? action : {};
    const testo = primo(a.testo, a.text, a.messaggio);
    const scritto = primo(a.titolo, a.title, a.name);
    const FB = global.SN_FEEDBACK;
    const ricavato = ripiego && !scritto && testo && FB && typeof FB.fallbackName === 'function' ? primo(FB.fallbackName(testo)) : '';
    return { titolo: scritto || ricavato, testo };
  }
  function fumetto(action, opzioni) {
    const { titolo, testo } = campi(action, opzioni);
    return [titolo, testo].filter(Boolean).join('\n\n');
  }

  global.SN_ALLEGATI_SEGNALAZIONE = {
    richiesti, haAllegati, inventario, scegli, senzaDoppioni, soloQuesti, problemaDi, fraseDeiTetti, oltreIlimiti, payload, anteprime, conPreparati,
    confermaAiuto, vociAiuto, contoFoto,
    nomeDi, limiti, campi, fumetto,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
