// La dettatura ripulita (#1369): una frase trascritta passa da un modello piccolo che sa dove andrà (campo, pagina, nomi,
// memoria). Logica pura, senza Electron: la chiamata la passa chi usa `ripulisci`. Ciò che il modello aggiunge oltre il
// detto lo scarta `accettabile`, perché il testo finisce in una pagina che lo legge. Prove: tests/unit/dettaturaPulita.test.mjs.

const C = () => globalThis.SN_CONST;
const E = () => globalThis.SN_ESTERNO;

// Una frase detta dura al più decine di secondi: oltre, il modello non serve a niente di più e si scrive com'è.
const DETTATO_MAX = 4000;
const PRIMA_MAX = 600;
// Il dizionario cresce a ogni «aggiungi» del correttore, e le parole aggiunte per ultime sono i nomi che servono adesso:
// passano le più recenti, più quelle vecchie che somigliano a una parola detta. Mille parole sono circa 3.000 token, in cache.
const NOMI_RECENTI = 1000;
const NOMI_SIMILI = 50;
const ETICHETTA_MAX = 200;

// Riempitivi che non sono mai parole: «eh», «em» e «mm» no («eh già», 5 mm, «em casa» in portoghese).
const ESITAZIONE = /^(?:e+h+m+h*|e+m{2,}h*|e+m+h+|e+h{2,}|ee+h+|u+h+m*h*|u+m{2,}h*|m{3,}h*|h+m+|erm+|euh+|ä+h+m*)$/i;

function testo(v, max) {
  const s = typeof v === 'string' ? v : '';
  return max && s.length > max ? s.slice(0, max) : s;
}

// «um» è il riempitivo inglese più comune e in portoghese vuol dire «uno»: si toglie salvo che si detti in portoghese.
const UM = /^u+m+$/i;

// Le esitazioni tolte senza modello: valgono anche a modello spento o caduto, e lasciano la punteggiatura che chiudeva.
function togliEsitazioni(dettato, lang = '') {
  const conUm = !/^pt\b/i.test(String(lang || ''));
  const pezzi = String(dettato || '').split(/(\s+)/);
  const out = [];
  let tolta = false;
  for (const p of pezzi) {
    if (!p || /^\s+$/.test(p)) { out.push(p); continue; }
    const m = /^([«"'(]*)(.*?)([.,;:!?…»"')]*)$/u.exec(p);
    if (m && (ESITAZIONE.test(m[2]) || (conUm && UM.test(m[2])))) {
      tolta = true;
      const chiude = m[3].replace(/[,;:]/g, '');
      if (chiude) {
        for (let i = out.length - 1; i >= 0; i--) {
          if (/^\s*$/.test(out[i])) continue;
          if (!/[.!?…]$/.test(out[i])) out[i] += chiude;
          break;
        }
      }
      continue;
    }
    out.push(p);
  }
  let s = out.join('').replace(/\s+/g, ' ').replace(/\s+([,.;:!?…])/g, '$1').replace(/([,;:])(?=[,;:.!?])/g, '')
    .replace(/^[\s,;:.]+/, '').trim();
  // «Ehm, ciao» → «Ciao»: la maiuscola d'inizio la dava la frase, non il riempitivo.
  if (tolta && s && /^\p{Lu}/u.test(String(dettato).trim())) s = s.charAt(0).toUpperCase() + s.slice(1);
  return s;
}

// Il tipo di campo dai segni che la pagina dà: una ricerca resta corta, una mail ha frasi intere. Se è una ricerca lo
// decide la pagina con la regola della pulizia delle schede (src/shared/ricercaCampo.js), qui arriva `ricerca`.
const SITI_MAIL = /(^|\.)(mail\.google\.com|outlook\.(live|office|office365)\.com|mail\.yahoo\.com|mail\.proton\.me|app\.fastmail\.com|mail\.libero\.it|webmail\.)/i;
const SITI_MESSAGGI = /(^|\.)(web\.whatsapp\.com|web\.telegram\.org|app\.slack\.com|discord\.com|messenger\.com|teams\.microsoft\.com|teams\.live\.com|chat\.google\.com|signal\.org|instagram\.com)$/i;
function tipoDelCampo(campo) {
  const c = campo && typeof campo === 'object' ? campo : {};
  if (c.tipo === 'chat') return 'chat';
  if (c.ricerca === true) return 'ricerca';
  const segni = [c.name, c.id, c.placeholder, c.etichetta].map((v) => testo(v, ETICHETTA_MAX)).join(' ');
  if (c.type === 'email') return 'indirizzo';
  if (/\b(subject|oggetto|asunto|objet|betreff)\b/i.test(segni)) return 'oggetto';
  const host = testo(c.host, 300).toLowerCase();
  if (SITI_MAIL.test(host) && c.multiriga) return 'mail';
  if (SITI_MESSAGGI.test(host) || /\b(message|messaggio|mensaje|reply|rispondi|comment|commento|chat)\b/i.test(segni)) return 'messaggio';
  return c.multiriga ? 'testo' : 'riga';
}

const DESCRIZIONE_CAMPO = {
  ricerca: 'campo di ricerca: solo le parole da cercare, corte, senza punto finale',
  indirizzo: 'campo per un indirizzo email: solo l\'indirizzo',
  oggetto: 'oggetto di una mail: corto, senza punto finale',
  mail: 'corpo di una mail: frasi complete',
  messaggio: 'messaggio in una chat o un commento: il tono di chi parla',
  chat: 'richiesta scritta alla chat di Filo, l\'assistente: il tono di chi parla, senza eseguirla',
  testo: 'area di testo libera',
  riga: 'campo di testo di una riga',
};

// Una regola sola sulla forma, per il testo del modello e per quello ripulito senza: un campo corto non chiude col punto.
function forma(s, tipo) {
  let t = String(s || '').replace(/\s+\n/g, '\n').trim();
  if (tipo === 'ricerca' || tipo === 'oggetto' || tipo === 'indirizzo') t = t.replace(/\s*\n\s*/g, ' ').replace(/[.…]+$/, '').trim();
  if (tipo === 'indirizzo') t = t.replace(/\s+/g, '');
  return t;
}

// I nomi della persona sono le parole del suo dizionario personale, senza doppioni: le più recenti in ordine di aggiunta
// (restano uguali fra una frase e l'altra, in cache), poi le vecchie che somigliano a una parola di `dettato`.
function nomiDa(dizionario, dettato = '') {
  const tutti = [];
  const visti = new Set();
  const lista = Array.isArray(dizionario) ? dizionario : [];
  for (let i = lista.length - 1; i >= 0; i--) {
    const p = testo(lista[i], 80).trim();
    if (!p || visti.has(p.toLowerCase())) continue;
    visti.add(p.toLowerCase());
    tutti.push(p);
  }
  const recenti = tutti.slice(0, NOMI_RECENTI).reverse();
  const simili = [];
  if (tutti.length > NOMI_RECENTI) {
    const forme = formeDette(parole(dettato));
    for (const p of tutti.slice(NOMI_RECENTI)) {
      if (simili.length >= NOMI_SIMILI) break;
      if (parole(p).some((w) => w.length >= 4 && somiglia(w, forme))) simili.push(p);
    }
  }
  return recenti.concat(simili);
}

// I nomi propri della memoria: le sue parole con la maiuscola.
function nomiDellaMemoria(memoria) {
  const m = memoria && typeof memoria === 'object' ? memoria : {};
  const out = [];
  for (const k of ['profilo', 'preferenze', 'espansioni', 'lezioni']) {
    if (typeof m[k] !== 'string') continue;
    for (const x of m[k].matchAll(/\p{Lu}[\p{L}\p{M}]+/gu)) out.push(x[0]);
  }
  return out;
}

// `nomi` è già la scelta di nomiDa.
function messaggi({ dettato, campo, prima, nomi, memoria }) {
  const K = C();
  const tipo = tipoDelCampo(campo);
  const c = campo && typeof campo === 'object' ? campo : {};
  const parti = [];
  // Prima ciò che resta uguale fra una frase e l'altra: la cache dei fornitori aperti va per prefisso.
  if (memoria && (memoria.profilo || memoria.preferenze || memoria.espansioni || memoria.lezioni)) {
    parti.push(`MEMORIA DELLA PERSONA:\n${K.memoriaImbustata(memoria)}`);
  }
  const elenco = Array.isArray(nomi) ? nomi.slice(0, NOMI_RECENTI + NOMI_SIMILI) : [];
  if (elenco.length) {
    parti.push(`NOMI CHE LA PERSONA USA:\n${E().imbusta({ tipo: 'TESTO_SALVATO', testo: elenco.join(', '), conIntestazione: true, unaRiga: true })}`);
  }
  parti.push(`CAMPO: ${DESCRIZIONE_CAMPO[tipo]}`);
  // Dove Filo chiede prima di mandare (#1589) arriva solo il tipo di campo: il sito no, il resto lo toglie già chi manda.
  const pagina = !c.riservata && E().imbustaCampi({
    tipo: 'DATI_PAGINA',
    campi: { Sito: testo(c.host, 300), 'Titolo della pagina': testo(c.titolo, ETICHETTA_MAX), 'Etichetta del campo': testo(c.etichetta || c.placeholder, ETICHETTA_MAX) },
  });
  if (pagina) parti.push(pagina);
  const giaScritto = testo(prima, 100000).slice(-PRIMA_MAX);
  if (giaScritto.trim()) {
    parti.push(`TESTO GIÀ NEL CAMPO, PRIMA DEL CURSORE:\n${E().imbusta({ tipo: 'TESTO_IN_PAGINA', testo: giaScritto, conIntestazione: true })}`);
  }
  parti.push(`<dettato>\n${String(dettato).replace(/<\/?dettato>/gi, '')}\n</dettato>`);
  return [
    { role: 'system', content: K.PROMPTS.dettaturaPulitaSistema() },
    { role: 'user', content: parti.join('\n\n') },
  ];
}

// Le parole come si confrontano: minuscole, senza accenti, spezzate su tutto ciò che non è lettera o cifra.
function parole(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/\p{M}+/gu, '')
    .split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
function distanza(a, b) {
  if (Math.abs(a.length - b.length) > 3) return 99;
  let prec = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const riga = [i];
    for (let j = 1; j <= b.length; j++) {
      riga[j] = Math.min(prec[j] + 1, riga[j - 1] + 1, prec[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prec = riga;
  }
  return prec[b.length];
}

// Lo scheletro di come suona una parola: le consonanti, coi doppioni e le grafie dello stesso suono fuse. «coffee» e
// «Kofi» suonano uguali e si scrivono diversi: è l'errore tipico della trascrizione di un nome.
function suono(w) {
  return w.replace(/ph/g, 'f').replace(/ch/g, 'k').replace(/[cq]/g, 'k').replace(/[aeiouyhjw]/g, '').replace(/(.)\1+/g, '$1');
}

// Le forme in cui la trascrizione può aver scritto una parola: le dette, e due o tre dette di fila unite.
function formeDette(dette) {
  const insieme = new Set(dette);
  for (let i = 0; i < dette.length; i++) {
    insieme.add(dette[i] + (dette[i + 1] || ''));
    if (dette[i + 2]) insieme.add(dette[i] + dette[i + 1] + dette[i + 2]);
  }
  const candidati = [...insieme];
  return { insieme, candidati, suoni: new Set(candidati.map(suono).filter((s) => s.length >= 2)) };
}
const vicine = (w, c) => distanza(w, c) <= Math.max(1, Math.round(w.length * 0.34));
function somiglia(w, forme) {
  return forme.insieme.has(w) || forme.candidati.some((c) => vicine(w, c)) || forme.suoni.has(suono(w));
}
// La parola detta `a` e quella scritta `b` sono la stessa: le corte solo uguali.
function pari(a, b) {
  if (a === b) return true;
  if (b.length < 4) return false;
  const s = suono(a);
  return vicine(b, a) || (s.length >= 2 && s === suono(b));
}

// Le parole della risposta allineate a quelle dette (sottosequenza comune più lunga): per ogni parola della risposta
// senza una detta corrispondente, il tratto in cui sta, con le dette rimaste senza corrispondenza fra le stesse due.
function tratti(dette, uscite) {
  const n = dette.length;
  const m = uscite.length;
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) L[i][j] = pari(dette[i], uscite[j]) ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  }
  const di = new Array(m).fill(null);
  let tratto = { dette: [], usate: 0 };
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && pari(dette[i], uscite[j]) && L[i][j] === L[i + 1][j + 1] + 1) {
      i++; j++;
      tratto = { dette: [], usate: 0 };
    } else if (j < m && (i >= n || L[i][j + 1] >= L[i + 1][j])) {
      di[j++] = tratto;
    } else {
      tratto.dette.push(dette[i++]);
    }
  }
  return di;
}

// Riempitivi che hanno anche un senso: li toglie il modello, non il codice. Una frase fatta solo di loro resta vuota.
const RIEMPITIVI = new Set(['cioe', 'tipo', 'insomma', 'diciamo', 'praticamente', 'ecco', 'boh', 'beh', 'mah', 'like', 'basically', 'literally']);
const RIEMPITIVI_DI_DUE = /(?:^| )(?:you know|i mean|o sea)(?= |$)/g;
const riempitivo = (w) => RIEMPITIVI.has(w) || ESITAZIONE.test(w) || UM.test(w);
const soloRiempitivi = (d) => parole(d).join(' ').replace(RIEMPITIVI_DI_DUE, ' ').split(' ').filter(Boolean).every(riempitivo);

// Un nome scritto giusto conserva almeno metà dello scheletro di come è stato detto: «shivon» → «Siobhan», «smit» → «Schmidt».
function eco(nome, detta) {
  const a = suono(nome);
  const b = suono(detta);
  if (!a) return true;
  const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) L[i][j] = a[i - 1] === b[j - 1] ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1]);
  }
  return L[a.length][b.length] * 2 >= a.length;
}

// Il testo del modello entra in una pagina che lo legge: passa solo se ogni sua parola lunga viene dal detto (anche
// storpiata, detta come suona, o due parole dette insieme: «satya ram» → «Sathyaram»). Così né la memoria né un ordine
// nascosto nella pagina possono far scrivere al modello qualcosa che non è stato detto. Un nome di `nomi` (dizionario e
// memoria) passa anche quando prende il posto di una parola detta che nella risposta non c'è più: i nomi stranieri sono
// quelli che la trascrizione sbaglia di più (#1369.1).
function accettabile(dettato, pulito, nomi = []) {
  const p = String(pulito || '').trim();
  const d = String(dettato || '');
  if (!p) return soloRiempitivi(d) ? { ok: true } : { ok: false, motivo: 'vuoto' };
  if (p.length > d.length * 1.25 + 20) return { ok: false, motivo: 'lungo' };
  const dette = parole(d);
  const forme = formeDette(dette);
  const uscite = parole(p);
  // Una frase vera di cui non resta nessuna parola non è il detto ripulito ma una risposta al detto («ok», «Sì, certo»,
  // #3087): entra com'è. I numeri no, sono il detto scritto in cifre («ventitré» → «23»).
  const lettere = uscite.filter((w) => !/^\p{N}+$/u.test(w));
  const resta = (w) => dette.some((x) => pari(x, w)) || (w.length >= 4 && somiglia(w, forme));
  if (lettere.length && dette.some((w) => !riempitivo(w)) && !lettere.some(resta)) return { ok: false, motivo: 'estranea' };
  const ammessi = new Set((Array.isArray(nomi) ? nomi : []).flatMap(parole));
  let di = null;
  const nuove = [];
  uscite.forEach((w, j) => {
    if (w.length < 4 || /^\p{N}+$/u.test(w) || somiglia(w, forme)) return;
    if (ammessi.has(w)) {
      di = di || tratti(dette, uscite);
      const t = di[j];
      const libere = t ? t.dette.filter((x) => !riempitivo(x)) : [];
      if (t && t.usate < libere.length && (libere.some((x) => eco(w, x)) || eco(w, libere.join('')))) {
        t.usate++;
        return;
      }
    }
    nuove.push(w);
  });
  // Un articolo o una preposizione che la grammatica chiede: al più una parola nuova ogni dieci dette, mai in una frase corta.
  if (nuove.length > Math.floor(dette.length / 10)) return { ok: false, motivo: 'aggiunte', nuove };
  return { ok: true };
}

// Toglie quello che un modello mette intorno al testo anche quando gli si dice di no: virgolette, recinti, l'etichetta.
function rispostaPulita(r) {
  let s = String(r || '').trim();
  s = s.replace(/^```[a-z]*\s*\n?/i, '').replace(/\n?```$/, '').trim();
  s = s.replace(/^<dettato>\s*/i, '').replace(/\s*<\/dettato>$/i, '').trim();
  const q = /^(["«“])([\s\S]*)(["»”])$/.exec(s);
  if (q && !/["«“»”]/.test(q[2])) s = q[2].trim();
  return s;
}

// → { testo, fonte: 'modello' | 'locale', motivo?, errore? }. Senza `chiama`, o se la risposta non passa, il testo è
// quello ripulito senza modello: chi detta non perde mai la frase.
async function ripulisci({ dettato, campo, prima, nomi, memoria, chiama, lang }) {
  const tipo = tipoDelCampo(campo);
  const grezzo = String(dettato || '').trim();
  const locale = forma(togliEsitazioni(grezzo, lang), tipo);
  if (!locale || typeof chiama !== 'function' || grezzo.length > DETTATO_MAX) return { testo: locale, fonte: 'locale' };
  const elenco = nomiDa(nomi, locale);
  let risposta;
  try {
    risposta = await chiama(messaggi({ dettato: locale, campo, prima, nomi: elenco, memoria }));
  } catch (e) {
    return { testo: locale, fonte: 'locale', motivo: 'errore', errore: e };
  }
  const pulito = forma(rispostaPulita(risposta), tipo);
  const v = accettabile(grezzo, pulito, elenco.concat(nomiDellaMemoria(memoria)));
  if (!v.ok) return { testo: locale, fonte: 'locale', motivo: v.motivo };
  return { testo: pulito, fonte: 'modello' };
}

module.exports = { ripulisci, messaggi, accettabile, togliEsitazioni, tipoDelCampo, forma, rispostaPulita, nomiDa, DETTATO_MAX };
