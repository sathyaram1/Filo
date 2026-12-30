// Le regole del lettore video di Filo (#3491), senza schermo né disco: quali file apre, da dove riparte, quando nasce
// una proposta, dove stanno gli strumenti, cosa accetta un comando dato a parole. Le usano il main, la pagina e la chat.
// Prove: tests/unit/lettoreVideo.test.mjs.

(function (global) {
  'use strict';

  // `ts` e `mts` mancano apposta: sul computer di chi programma sono TypeScript, e quelli vanno nell'Editor.
  const ESTENSIONI = Object.freeze(['mp4', 'm4v', 'webm', 'ogv', 'mov', 'mkv', 'avi', 'wmv', 'mpg', 'mpeg', 'm2ts', '3gp', 'flv']);
  // Ciò che ffmpeg taglia: gli stessi, più quelli che si aprono nell'Editor ma in una richiesta di clip sono video. Niente
  // elenchi di riproduzione (.m3u8), che rimandano alla rete.
  const TAGLIABILI = Object.freeze([...ESTENSIONI, 'ts', 'mts']);
  // Le velocità stanno in constants.js, le stesse del tasto destro sui video delle pagine. Lette quando servono: la barra
  // e la cornice della finestra caricano queste regole senza le costanti.
  const velocita = () => {
    if (!global.SN_CONST && typeof require === 'function') { try { require('./constants.js'); } catch (_) {} }
    return global.SN_CONST.VELOCITA_VIDEO;
  };
  const PAUSE_RIPETI = Object.freeze([0, 2, 5]);

  const estensione = (nome) => (/\.([a-z0-9]+)$/i.exec(String(nome || '')) || ['', ''])[1].toLowerCase();
  const eVideo = (nome) => ESTENSIONI.includes(estensione(nome));
  const tagliabile = (nome) => TAGLIABILI.includes(estensione(nome));

  // Durante un trascinamento il nome non si legge: vale il tipo.
  function inArrivo(dt) {
    try { return Array.from((dt && dt.items) || []).some((it) => it && it.kind === 'file' && /^video\//i.test(it.type)); } catch (_) { return false; }
  }

  const num = (v, min, max) => {
    const n = Number(v);
    return v !== null && v !== '' && typeof v !== 'boolean' && Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  const GIORNI = 400 * 24 * 3600;

  // «40:12», «1:02:03»; un tempo che non si sa è un trattino.
  function tempo(s) {
    const n = Number(s);
    if (s == null || !Number.isFinite(n) || n < 0) return '-';
    const t = Math.floor(n + 0.001);
    const due = (x) => String(x).padStart(2, '0');
    const h = Math.floor(t / 3600);
    const m = Math.floor((t % 3600) / 60);
    return h ? `${h}:${due(m)}:${due(t % 60)}` : `${m}:${due(t % 60)}`;
  }

  // «1:20», «1:02:03», «80», «80,5s», «[1:20]», 80 → secondi; null se non è un tempo. I due punti o la virgola in coda sono
  // quelli prima di un titolo («1:20-2:05: Il momento»), non un pezzo del tempo.
  function secondi(v) {
    if (typeof v === 'number') return num(v, 0, GIORNI);
    const s = String(v ?? '').trim().replace(/[:,.;]+$/, '').replace(/^\[|\]$/g, '').replace(',', '.');
    if (/^\d+(\.\d+)?s?$/i.test(s)) return num(s.replace(/s$/i, ''), 0, GIORNI);
    const m = /^(?:(\d+):)?(\d{1,3}):(\d{1,2}(?:\.\d+)?)$/.exec(s);
    if (!m || Number(m[3]) >= 60 || (m[1] && Number(m[2]) >= 60)) return null;
    return (Number(m[1]) || 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }

  // Si riparte da dove eri se avevi passato il primo minuto; a meno di un minuto dalla fine era finito, e si ricomincia.
  function riprendiDa(t, durata) {
    const p = num(t, 0, GIORNI);
    if (p === null || p < 60) return 0;
    if (Number.isFinite(durata) && durata > 0 && durata - p < 60) return 0;
    return p;
  }

  // Tre ritorni indietro sullo stesso passo: `salti` è [{ da, a }] in secondi, dal più vecchio. → { da, a } o null.
  // Gli arrivi devono cadere vicini e il tratto essere breve: chi torna qua e là in una lezione sta cercando, non ripetendo.
  const TRATTO_MAX_S = 120;
  function trattoRipetuto(salti) {
    const ultimi = (Array.isArray(salti) ? salti : []).slice(-3);
    if (ultimi.length < 3 || ultimi.some((s) => !(s && s.da - s.a >= 1))) return null;
    const arrivi = ultimi.map((s) => s.a);
    const partenze = ultimi.map((s) => s.da);
    const da = Math.min(...arrivi);
    const a = Math.max(...partenze);
    const vicini = Math.max(3, (a - da) / 3);
    if (a - da > TRATTO_MAX_S || Math.max(...arrivi) - da > vicini || a - Math.min(...partenze) > vicini) return null;
    return { da, a };
  }

  // Le proposte sopra la casella, la più recente per prima, al più tre. `s`: quello che il lettore sa adesso.
  const PROPOSTE = Object.freeze(['ripeti', 'salvaPezzo', 'tieniCopia']);
  const LUNGO_S = 20 * 60;
  function proposteVere(s, nonProporre = []) {
    const no = new Set(Array.isArray(nonProporre) ? nonProporre : []);
    const out = [];
    const c = s || {};
    if (c.tratto && !c.pezzo) out.push({ id: 'ripeti', da: c.tratto.da, a: c.tratto.a });
    if (c.pezzo && c.giri > 0 && c.taglia && !c.pezzoSalvato) out.push({ id: 'salvaPezzo', da: c.pezzo.da, a: c.pezzo.a });
    if (c.dalWeb && c.durata > LUNGO_S && c.durata - c.t > 60 && !c.copiaTenuta) out.push({ id: 'tieniCopia' });
    return out.filter((p) => !no.has(p.id)).slice(0, 3);
  }

  // Gli strumenti della colonna: `piu` sta dietro il «+» finché l'utente non lo porta fuori. `taglia`: vuole ffmpeg.
  const st = (id, nome, icona, tasto, extra = {}) => Object.freeze({ id, nome, icona, tasto, ...extra });
  const STRUMENTI = Object.freeze([
    st('ripeti', 'Ripeti un pezzo', 'repeat', 'R'),
    st('velocita', 'Velocità', 'timer', '<  >'),
    st('fotogramma', 'Copia il fotogramma', 'camera', 'C'),
    st('pezzo', 'Salva un pezzo', 'cut', 'P', { taglia: true }),
    st('specchia', 'Specchia', 'specchia', '', { piu: true }),
    st('ruota', 'Ruota', 'ruota', '', { piu: true }),
    st('intero', 'Schermo intero', 'zoom', 'F', { piu: true }),
    st('mobile', 'Finestra mobile', 'pip', '', { piu: true }),
    st('copia', 'Salva una copia', 'download', '', { piu: true }),
    st('condividi', 'Condividi', 'share', '', { piu: true }),
  ]);
  const NOTI = STRUMENTI.map((s) => s.id);
  const DI_SERIE = Object.freeze({ vista: Object.freeze(STRUMENTI.filter((s) => !s.piu).map((s) => s.id)), piu: Object.freeze(STRUMENTI.filter((s) => s.piu).map((s) => s.id)) });

  // La disposizione salvata, ripulita: ogni strumento una volta sola, quelli nuovi al loro posto di serie.
  function disposizione(salvata) {
    const visti = new Set();
    const pulisci = (l) => (Array.isArray(l) ? l : []).filter((id) => NOTI.includes(id) && !visti.has(id) && visti.add(id));
    const vista = pulisci(salvata && salvata.vista);
    const piu = pulisci(salvata && salvata.piu);
    for (const id of DI_SERIE.vista) if (!visti.has(id)) vista.push(id);
    for (const id of DI_SERIE.piu) if (!visti.has(id)) piu.push(id);
    return { vista, piu };
  }

  // Uno strumento lasciato su un altro ci si scambia; lasciato in uno spazio vuoto (`su`: 'vista' o 'piu') ci va in fondo.
  function sposta(attuale, id, su) {
    const d = disposizione(attuale);
    if (!NOTI.includes(id) || id === su) return d;
    const lista = (x) => (d.vista.includes(x) ? d.vista : d.piu);
    if (su === 'vista' || su === 'piu') {
      const da = lista(id);
      da.splice(da.indexOf(id), 1);
      d[su].push(id);
    } else if (NOTI.includes(su)) {
      const a = lista(id);
      const b = lista(su);
      const i = a.indexOf(id);
      const j = b.indexOf(su);
      a[i] = su;
      b[j] = id;
    }
    return d;
  }

  // Il confronto lascia un millesimo: 5,2 meno 5 fa meno di 0,2, e il pezzo più corto che la barra segna deve valere.
  const PEZZO_MIN_S = 0.2;
  const PEZZO_CORTO = 'Il pezzo è troppo corto: allontana la fine dall’inizio.';
  function pezzoValido(p) {
    if (!p || typeof p !== 'object') return null;
    const da = num(p.da, 0, GIORNI);
    const a = num(p.a, 0, GIORNI);
    return da !== null && a !== null && a - da >= PEZZO_MIN_S - 0.001 ? { da, a } : null;
  }

  // Ciò che resta di un video fra una volta e l'altra: solo numeri e sì o no, mai testo della pagina.
  const PEZZI_MAX = 12;
  function daRicordare(s) {
    const c = s && typeof s === 'object' ? s : {};
    const out = { t: num(c.t, 0, GIORNI) || 0 };
    const durata = num(c.durata, 0, GIORNI);
    if (durata) out.durata = durata;
    const v = num(c.velocita, 0.0625, 16);
    if (v && v !== 1) out.velocita = v;
    if (c.specchio === true) out.specchio = true;
    const giro = num(c.ruota, 0, 270);
    if (giro && giro % 90 === 0) out.ruota = giro;
    const pezzo = pezzoValido(c.pezzo);
    if (pezzo) out.pezzo = pezzo;
    const pausa = num(c.pausa, 0, 60);
    if (pausa) out.pausa = pausa;
    const pezzi = (Array.isArray(c.pezzi) ? c.pezzi : []).map(pezzoValido).filter(Boolean).slice(0, PEZZI_MAX);
    if (pezzi.length) out.pezzi = pezzi;
    return out;
  }

  // Un comando dato a parole in chat → { ok, comando } o { ok: false, frase }. Le parole sono quelle della descrizione
  // dello strumento (actionTools.js). Schermo intero e finestra mobile mancano: il browser li dà solo a un gesto nella
  // pagina, e Filo non ne fabbrica (tests/unit/gestoNonRegalato.test.mjs).
  const COMANDI = Object.freeze(['stato', 'riproduci', 'pausa', 'vai', 'ripeti', 'smetti', 'velocita', 'specchia', 'ruota', 'fotogramma', 'salva_pezzo', 'salva_copia', 'condividi', 'audio']);
  // Quelli che lasciano qualcosa fuori dal lettore: un file nei Download, un indirizzo negli appunti.
  const SCRIVONO = Object.freeze(['fotogramma', 'salva_pezzo', 'salva_copia', 'condividi']);
  function comando(c) {
    const cosa = String((c && (c.cosa ?? c.comando)) || '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/à/g, 'a');
    if (!COMANDI.includes(cosa)) return { ok: false, frase: `Il lettore non ha il comando «${cosa.slice(0, 40)}»: ha ${COMANDI.join(', ')}.` };
    const da = secondi(c.da);
    const a = secondi(c.a);
    if (cosa === 'vai' && da === null) return { ok: false, frase: 'Per andare a un punto serve da, come 12:03.' };
    if ((cosa === 'ripeti' || cosa === 'salva_pezzo') && (c.da != null || c.a != null) && !pezzoValido({ da, a })) {
      return { ok: false, frase: 'Il pezzo vuole da e a, con a dopo da, come 12:03 e 12:14.' };
    }
    const out = { cosa };
    if (da !== null) out.da = da;
    if (a !== null) out.a = a;
    if (cosa === 'velocita') {
      const VELOCITA = velocita();
      const v = num(String(c.valore ?? '').replace(',', '.').replace(/[x×]/gi, ''), VELOCITA[0], VELOCITA[VELOCITA.length - 1]);
      if (v === null) return { ok: false, frase: `La velocità va da ${VELOCITA[0]} a ${VELOCITA[VELOCITA.length - 1]}.` };
      out.valore = v;
    }
    // Lo stato che si vuole, non «il contrario di adesso»: ripetere il comando non lo disfa.
    const detto = String(c.valore ?? '').trim();
    const si = !/^(no|false|0|off|spent[oa]|togli)$/i.test(detto);
    if (cosa === 'specchia') out.valore = si;
    if (cosa === 'audio' && detto) out.valore = si;
    if (cosa === 'ruota' && detto) {
      const gradi = num(detto.replace(/\s*(°|gradi)$/i, ''), -270, 360);
      if (gradi === null || gradi % 90 !== 0) return { ok: false, frase: 'Il video si ruota a 0, 90, 180 o 270 gradi.' };
      out.valore = (gradi + 360) % 360;
    }
    if (cosa === 'ripeti' && c.valore != null) out.valore = num(c.valore, 0, 60) || 0;
    if (cosa === 'salva_pezzo') out.valore = /^vert/i.test(String(c.valore || '')) ? 'verticale' : 'originale';
    return { ok: true, comando: out };
  }

  // Il peso previsto in byte, 0 se non si sa: «leggera» ha un tetto di banda e non supera mai la partenza
  // (videoModifiche.js), gli altri seguono il peso di partenza.
  const LEGGERA_KBPS = 1300;
  function pesoStimato({ secondi: s = 0, durata = 0, peso = 0, qualita = 'normale', velocita: v = 1 }) {
    const parte = Number(s) || 0;
    const dura = parte / (Number(v) || 1);
    if (!(dura > 0)) return 0;
    const noto = durata > 0 && peso > 0;
    if (qualita === 'leggera') return Math.round(Math.min(dura * LEGGERA_KBPS * 125, noto ? peso * (parte / durata) : Infinity));
    if (!noto) return 0;
    return Math.round(peso * (dura / durata) * (qualita === 'massima' ? 1.6 : 1));
  }

  // Come si vede il video se è girato o allo specchio, detto alla chat; '' se è com'è nel file.
  const vista = (s) => [s && s.specchio ? 'allo specchio' : '', s && s.ruota ? `ruotato di ${s.ruota}°` : ''].filter(Boolean).join(' e ');
  // Dove finisce ciò che un comando fa uscire: la riga della chat e il modello dicono questo, non «fatto».
  const USCITE = Object.freeze(['preparo', 'chiede', 'salvato', 'riquadro', 'cartella', 'appunti']);

  // Di quale video parla un messaggio: `contesto` lo scrive nel riferimento della chat, `delContesto` lo rilegge per i
  // minuti da cliccare. `dove`: il percorso di un file del computer, o l'indirizzo.
  function contesto({ nome, percorso, url }, s) {
    const c = daRicordare(s);
    return [
      `Video aperto adesso nel lettore di Filo: ${nome}`,
      percorso ? `Percorso sul computer: ${percorso}` : `Indirizzo: ${url}`,
      `Punto: ${tempo(c.t)} di ${c.durata ? tempo(c.durata) : '-'}`,
      ...(c.pezzo ? [`Pezzo segnato: da ${tempo(c.pezzo.da)} a ${tempo(c.pezzo.a)}`] : []),
      ...(c.velocita ? [`Velocità: ${c.velocita}×`] : []),
      ...(vista(c) ? [`Si vede ${vista(c)}`] : []),
      'Il lettore si comanda con web(video); i minuti scritti nella risposta (12:03) si cliccano e il video ci va.',
    ].join('\n');
  }
  function delContesto(testo) {
    const m = /^Video aperto adesso nel lettore di Filo: [^\n]*\n(?:Percorso sul computer|Indirizzo): ([^\n]+)\nPunto: \S+ di (\S+)/.exec(String(testo || ''));
    return m ? { dove: m[1], durata: secondi(m[2]) || 0 } : null;
  }

  global.SN_LETTORE_VIDEO = Object.freeze({
    vista, USCITE, contesto, delContesto,
    pesoStimato, LEGGERA_KBPS, ESTENSIONI, get VELOCITA() { return velocita(); }, PAUSE_RIPETI, PROPOSTE, STRUMENTI, COMANDI, SCRIVONO, DI_SERIE, PEZZI_MAX, PEZZO_MIN_S, PEZZO_CORTO,
    estensione, eVideo, tagliabile, inArrivo, tempo, secondi, riprendiDa, trattoRipetuto, proposteVere, disposizione, sposta, pezzoValido, daRicordare, comando,
  });
})(typeof globalThis !== 'undefined' ? globalThis : self);
