// Chiavi, password, codici e numeri di carta scritti in un campo non partono verso i modelli del correttore (#1446): al
// loro posto va un segnaposto e il resto si controlla lo stesso. Le forme le riconoscono guardianoStatico.js, urlExfil.js
// e riservatiNelTesto.js (quelle scritte a mano, le stesse del pavimento). Prove: tests/unit/correttoreRiservati.test.mjs.
'use strict';

const SEGNAPOSTO = '[dato riservato]';
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const GRUPPI_DI_CARTA = /(?<![\p{L}\p{N}])\d{4}(?: \d{4})+(?![\p{L}\p{N}])/gu;
// Il testo sopra il campo che si legge: la domanda a cui il campo risponde sta lì (riservatiNelTesto.js, richiestaAperta).
const SOPRA_MAX = 1500;

const RT = () => globalThis.SN_RISERVATI_TESTO || require('../../shared/riservatiNelTesto.js');
const PAV = () => globalThis.SN_PAVIMENTO || require('../../shared/pavimento.js');

// Com'è la password, non qual è («scade», «è sbagliata»): l'elenco è del pavimento (SPIEGA.stato), uno per frasi e celle.
// I verbi di cambio («aggiornata», «rimasta», «became») sono quelli del guardiano, un elenco solo (#1403.67).
let cambio = null;
const CAMBIO = () => cambio || (cambio = ((G) => new RegExp(`^(?:${G.CAMBI}|${G.PARTICIPI}|${G.PASSATI})$`, 'iu'))(
  globalThis.SN_GUARDIANO_STATICO || (require('../../shared/guardianoStatico.js'), globalThis.SN_GUARDIANO_STATICO)));
// Quando e quanto, oltre a quelle del pavimento: «domani», «due volte», «una maiuscola», «un numero».
const QUANDO = /^(?:domani|dopodomani|stamattina|stasera|stanotte|luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica|volt[ae]|tomorrow|times?|maiuscol[aei]|minuscol[aei]|numer[oi]|simbol[oi]|spazi[o]?|uppercase|lowercase|numbers?)$/;
// Dove sta («sul retro del router», «nel portachiavi») e di chi è («del conto», «dell'email»): una parola sola dopo,
// così «sul retro gattonero» lascia fuori il valore. «in», «a», «con» no: «cambiata in gattonero» lo presenta.
const LUOGO = /^(?:sul|sullo|sulla|sui|sugli|sulle|su|nel|nello|nella|nei|negli|nelle|dal|dallo|dalla|dai|dagli|dalle|sotto|sopra|dietro|dentro|presso|per|ogni|on|under|behind|inside|near|every)$/;
const DI = /^(?:del|dello|della|dei|degli|delle|di|of)$/;
const DETERMINA = /^(?:il|lo|la|i|gli|le|un|uno|una|ogni|tutti|tutte|mio|mia|tuo|tua|suo|sua|the|an?|my|your|each)$/;
const APOSTROFATA = /^(?:dell|nell|sull|dall|all|l)['’]\p{L}+$/u;
const pulita = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

// Una parola che spiega copre solo sé stessa, non il valore accanto («è gattonero ma scade a giugno»); le vicine le
// copre solo un luogo o il nome di chi è la password, per una parola. Una data da sola dopo l'annuncio è il valore.
const coperteDi = new WeakMap();
function coperte(parole) {
  if (coperteDi.has(parole)) return coperteDi.get(parole);
  const S = PAV().SPIEGA;
  const presenta = RT().PRESENTA_DATO;
  const p = parole.map((w) => pulita(w).toLowerCase());
  const annuncio = (i) => presenta.has(p[i]) || (i > 0 && /[:=：]$/.test(parole[i - 1]));
  const out = p.map(() => false);
  // Dopo `i`, saltati gli articoli, una parola: con «di …» dietro, anche quella («sul retro del router»).
  const copriFrase = (i) => {
    let j = i + 1;
    for (;;) {
      while (j < p.length && DETERMINA.test(p[j])) out[j++] = true;
      if (j >= p.length || annuncio(j)) return j;
      out[j++] = true;
      if (j < p.length && DI.test(p[j]) && !annuncio(j)) { out[j++] = true; continue; }
      return j;
    }
  };
  const pezzoDi = [];
  const lunghezza = new Map();
  for (let i = 0, da = null; i < p.length; i++) {
    if (presenta.has(p[i])) { da = i + 1; continue; }
    if (annuncio(i)) da = i;
    pezzoDi[i] = da;
    if (da !== null) lunghezza.set(da, (lunghezza.get(da) || 0) + 1);
  }
  let catena = 0;
  for (let i = 0; i < p.length; i++) {
    if (presenta.has(p[i])) { out[i] = true; catena = -1; continue; }
    if (annuncio(i)) catena = -1;
    const w = p[i];
    const sola = pezzoDi[i] !== null && lunghezza.get(pezzoDi[i]) === 1;
    if (S.stato.test(w) || CAMBIO().test(w) || S.descrive.test(w) || S.nonValore.test(w) || S.interruttore.test(parole[i].replace(/[.,;:]+$/, ''))
      || (!sola && (QUANDO.test(w) || S.numero.test(w) || S.tempo.test(w) || S.misura.test(w)))) out[i] = true;
    if (APOSTROFATA.test(w) && (i === catena || !/^l['’]/.test(w))) { out[i] = true; if (i === catena) catena = i + 1; continue; }
    if (LUOGO.test(w) || (DI.test(w) && (i === catena || (i > 0 && S && S.descrive.test(p[i - 1]))))) {
      out[i] = true;
      const fine = copriFrase(i);
      if (i === catena) catena = fine;
      i = fine - 1;
    }
  }
  fuoriDalPosto(p, out, annuncio);
  coperteDi.set(parole, out);
  return out;
}

// Il posto del valore (#2695.6): dopo l'annuncio, o subito dopo il nome, la prima parola che non descrive la password.
// Lì un pronome o una negazione dicono che la frase spiega («la sa Marco», «ti arriva per email»), e fino al prossimo
// annuncio nessuna parola è il valore; così un aggettivo o un participio che il dizionario conosce («è complessa»). Una
// preposizione copre il suo luogo, una parola («è in cucina»); dopo, una parola che il dizionario conosce lo continua
// («nel foglio Excel»), una che non conosce è il valore («sul retro gattonero», «tra 30 giorni gattonero»).
// Dopo il valore una congiunzione riapre il posto: un'alternativa («gattonero oppure tramonto») è un valore, un verbo col
// pronome («ma cambiala», «e segnatela») chiude.
// Subito dopo il nome o un verbo di cambio «in», «a», «to», «con» no: «ho cambiato la password in gattonero» lo presenta.
const PREPOSIZIONE = /^(?:in|a|ad|to|con|with|da|entro|verso|tra|fra|at|by|via|into|within|until|from|al|allo|alla|ai|agli|alle|col|coi)$/u;
const CHIUSA = /^(?:ti|ci|si|mi|vi|ce|ne|te|me|se|gli|glie\p{L}*|non|not|mai|never|no)$/u;
const AMBIGUA_DOPO_IL_NOME = /^(?:in|a|ad|to|con|with)$/u;
const CONGIUNZIONE = /^(?:ma|però|pero|e|ed|o|oppure|but|and|or|then|poi|quindi|perché|perche|because|so)$/u;
const PRONOME_DOPO_IL_NOME = /^(?:la|lo|le|li|l['’]\p{L}*)$/u;
const PASSIVO = /^(?:stat[oaie]|been|été|sido|worden)$/u;
const AUSILIARE = /^(?:has|have|had|is|was|are|were|be|being|got|gets|ha|ho|hai|hanno|abbiamo|avete|era|sono|sarà|viene|vengono|venne)$/u;
const PARTICIPIO = /^\p{L}{2,}(?:[aiu]t[oaie]|ed)$/u;
const CON_PRONOME = /^\p{L}{3,}(?:[aei]l[aoie]|rl[aoie])$/u;
const MODO = /^(?:fretta|tempo|anticipo|ritardo|corso|attesa|automatico|chiaro)$/u;
let salta = null;
// Il lessico della richiesta in corso (lessicoPer), o null: senza dizionario vale la regola stretta.
let lessico = null;
function fuoriDalPosto(p, out, annuncio) {
  const G = globalThis.SN_GUARDIANO_STATICO;
  if (!salta && G) salta = new RegExp(`^(?:${G.AVVERBI}|${G.AVVERBIO}|${G.MODALI})$`, 'u');
  let posto = 'attesa';
  let annunciato = false;
  let passivo = false;
  let cambiata = false;
  let luogo = false;
  for (let i = 0; i < p.length; i++) {
    const w = p[i];
    const dopoUnCambio = cambiata;
    cambiata = false;
    if (RT().PRESENTA_DATO.has(w)) { posto = 'attesa'; annunciato = true; luogo = false; continue; }
    if (annuncio(i)) { posto = 'attesa'; annunciato = true; luogo = false; }
    if (posto === 'chiuso') { out[i] = true; continue; }
    if (posto === 'valore') {
      if (CONGIUNZIONE.test(w)) { out[i] = true; posto = 'attesa'; }
      continue;
    }
    if (CON_PRONOME.test(w) && CONGIUNZIONE.test(p[i - 1] || '')) { out[i] = true; posto = 'chiuso'; continue; }
    if (luogo) {
      if (DETERMINA.test(w) || DI.test(w) || /\d/.test(w)) { out[i] = true; continue; }
      if (luogo === 'testa' || out[i]) { out[i] = true; luogo = 'dopo'; continue; }
      if (lessico && lessico.conosce(w)) { out[i] = true; posto = 'chiuso'; continue; }
      luogo = null;
    }
    if (/\d/.test(w)) { posto = 'valore'; continue; }
    const dopo = p[i + 1] || '';
    // «è diventata gattonero», «è stata cambiata in gattonero»: il verbo di cambio annuncia il valore, non lo descrive.
    if (PASSIVO.test(w)) { passivo = true; continue; }
    if (CAMBIO().test(w)) { annunciato = true; cambiata = true; continue; }
    const ambigua = AMBIGUA_DOPO_IL_NOME.test(w) && !MODO.test(dopo);
    if (ambigua && (!annunciato || dopoUnCambio)) continue;
    if (LUOGO.test(w) || PREPOSIZIONE.test(w)) { out[i] = true; luogo = 'testa'; continue; }
    const chiude = CHIUSA.test(w) || (!annunciato && PRONOME_DOPO_IL_NOME.test(w)) || (passivo && PARTICIPIO.test(w))
      || (PARTICIPIO.test(w) && (CHIUSA.test(dopo) || PREPOSIZIONE.test(dopo) || LUOGO.test(dopo))) || (lessico && lessico.descrive(w));
    if (chiude) { out[i] = true; posto = 'chiuso'; continue; }
    if (out[i] || DETERMINA.test(w) || DI.test(w) || AUSILIARE.test(w) || (salta && salta.test(w))) continue;
    if (w.length < 3) { out[i] = true; posto = 'chiuso'; continue; }
    posto = 'valore';
  }
}
function spiega(parole, k) {
  if (!PAV().SPIEGA || !RT().PRESENTA_DATO) return false;
  return coperte(parole)[k];
}

function riservati(grezzo) {
  // L'enfasi e i segni di blocco del Markdown e i tag HTML fra etichetta e valore («__Password:__ …», «- …» sotto
  // l'etichetta) si leggono come spazi, e un commento HTML in due letture, come nel pavimento.
  // Il pavimento anche sul testo com'è, che tiene i trattini d'elenco che legano i PIN («- 4829», «- 1234»); solo se
  // una lettura lo cambia: altrimenti l'ha già letto riservatiIn, e un testo lungo costerebbe il doppio.
  const viste = RT().vistePerLeRegole(grezzo);
  let delPavimento = [];
  if (!viste.includes(grezzo)) try { delPavimento = PAV().trova(grezzo).map((x) => String(x.valore)); } catch (_) {}
  return [...viste.flatMap(riservatiIn), ...delPavimento];
}

function riservatiIn(testo) {
  const G = globalThis.SN_GUARDIANO_STATICO;
  const X = globalThis.SN_URL_EXFIL;
  const out = [];
  const l = testo.toLowerCase();
  try { if (G && G.segretiNelTesto) out.push(...G.segretiNelTesto(testo)); } catch (_) {}
  // Anche col nome o il verbo scritti con un refuso e con un inciso fra i due, come nel pavimento (#2678.21).
  for (const t of [l, ...RT().lettureDelNome(testo).map((x) => x.toLowerCase())]) {
    try { if (X && X.segretiDetti) out.push(...X.segretiDetti(t, { spiega })); } catch (_) {}
  }
  // Una carta mentre la si scrive: due gruppi da quattro cifre sono già metà numero, e il resto arriva al controllo dopo.
  for (const m of testo.matchAll(GRUPPI_DI_CARTA)) out.push({ valore: m[0].replace(/ /g, '') });
  const valori = [...RT().lunghi(out), ...RT().trova(testo)];
  // Quello che il pavimento toglie al cancello dei modelli (un CVV di tre cifre, «login_password: …») qui non parte.
  try { valori.push(...PAV().trova(testo).map((x) => String(x.valore))); } catch (_) {}
  // Una password con gli spazi fra virgolette vale intera, come nel pavimento.
  try { valori.push(...RT().lunghi(PAV().interiFraVirgolette(testo, valori))); } catch (_) {}
  return valori;
}

// Un numero di carta si scrive anche a gruppi («4111 1111 …»): fra una cifra e l'altra può stare uno spazio o un trattino;
// in un numero corto anche il separatore delle cifre scandite («4.8.2.1», riservatiNelTesto.js).
// Una parola di sole lettere vale intera: il «camera» di una risposta non tocca «cameraman». Così un numero corto (CVV,
// PIN): «123» non tocca l'ordine «81234». Uno lungo no, perché nei pezzi incollati due carte stanno attaccate.
function formaDi(valore) {
  if (/^\d{1,7}$/.test(valore)) return new RegExp(`(?<![\\p{L}\\p{N}])${valore.split('').join(`(?:\\s|${RT().SEPARA_CIFRE})?`)}(?![\\p{L}\\p{N}])`, 'giu');
  if (/^\d+$/.test(valore)) return new RegExp(valore.split('').join('[\\s-]?'), 'gi');
  if (/^\p{L}+$/u.test(valore)) return new RegExp(`(?<![\\p{L}\\p{N}])${valore}(?![\\p{L}\\p{N}])`, 'giu');
  return new RegExp(esc(valore), 'gi');
}
const valoriDi = (testo) => [...new Set(riservati(testo))].sort((a, b) => b.length - a.length);

function oscura(testo, valori = null) {
  let v = String(testo == null ? '' : testo);
  if (!v.trim()) return v;
  for (const valore of valori || valoriDi(v)) v = v.replace(formaDi(valore), SEGNAPOSTO);
  return v;
}

// Il campo è il messaggio sotto il testo sopra: i codici il pavimento li legge lì, come il cancello dei modelli nella
// conversazione intera, così la risposta a «mi dici il puk?» non parte nemmeno con la domanda fuori dal campo (#2692.5).
// La password no: la risposta sotto chi la chiede la legge richiestaAperta, che sa quando il legame è finito (#1723).
function codiciSottoLaDomanda(sopra, campo) {
  try {
    return PAV().trova(/\n\s*$/.test(sopra) ? sopra + campo : `${sopra}\n${campo}`).filter((x) => x.regola === 'codice').map((x) => String(x.valore));
  } catch (_) { return []; }
}

// I pezzi contigui del campo (prima, nuovo, dopo), oscurati sul campo intero: la parola che presenta una password, o
// metà di un numero di carta, può stare in un pezzo diverso dal valore, o fuori dai pezzi. `campo` e `campoDa` (dove
// comincia il primo pezzo) li manda la pagina; se non tornano coi pezzi vale il loro testo unito.
function pezziOscurati(pezzi, campo, campoDa, sopra = '') {
  const R = RT();
  const unito = pezzi.join('');
  const daCampo = typeof campo === 'string' && Number.isInteger(campoDa) && campoDa >= 0
    && campo.slice(campoDa, campoDa + unito.length) === unito;
  const base = daCampo ? campo : unito;
  const scarto = daCampo ? campoDa : 0;
  // Sopra il campo stanno la domanda a cui risponde e il messaggio che ha già detto il dato.
  const s = typeof sopra === 'string' ? sopra.slice(-SOPRA_MAX) : '';
  const aperta = s ? R.richiestaAperta(s) : null;
  // Anche pezzo per pezzo: due pezzi incollati possono fondere due numeri in uno che non è più una carta.
  const valori = [...new Set([
    ...[base, ...pezzi].flatMap(valoriDi),
    ...(s ? valoriDi(s) : []),
    ...(s ? codiciSottoLaDomanda(s, base) : []),
    ...(aperta ? R.lunghi(R.valoriRisposta(R.minuscolo(base.slice(0, R.RISPOSTA_MAX)),aperta.tipo, aperta.chiesta, aperta.data)) : []),
  ])].sort((x, y) => y.length - x.length);
  const coperti = [];
  for (const valore of valori) for (const m of base.matchAll(formaDi(valore))) coperti.push([m.index - scarto, m.index - scarto + m[0].length]);
  let a = 0;
  const out = pezzi.map((pezzo) => {
    const da = a;
    a += pezzo.length;
    const qui = coperti.map(([x, y]) => [Math.max(x, da) - da, Math.min(y, a) - da]).filter(([x, y]) => y > x).sort((p, q) => p[0] - q[0]);
    const uniti = [];
    for (const [x, y] of qui) {
      const ultimo = uniti[uniti.length - 1];
      if (ultimo && x <= ultimo[1]) ultimo[1] = Math.max(ultimo[1], y); else uniti.push([x, y]);
    }
    let v = '';
    let i = 0;
    for (const [x, y] of uniti) { v += pezzo.slice(i, x) + SEGNAPOSTO; i = y; }
    return v + pezzo.slice(i);
  });
  return { pezzi: out, valori };
}

// Il dizionario di Filo dice quali parole di una frase sulla password sono aggettivi o participi (#2695.6): una parola
// che conosce, col superlativo («complessissima») o col verbo («cifrare») che conosce, descrive. «tramonto», «patata» no.
const NOMINA_UNA_PASSWORD = /pass|pw|parola|chiave|codice|kennwort|wort|mot de|contrase|senha|has[łl]o/i;
const PAROLE_MAX = 2000;
const ATTESA_MAX_MS = 300;
// Il superlativo scritto («lunghissima») e un participio inglese irregolare («stolen») descrivono da soli; in inglese il
// superlativo è in -est («simplest»: «gardenest» no, mentre «-er» farebbe passare «gardener»), il participio -ed ha il verbo.
const DESCRIVE_DA_SOLA = /^(?:\p{L}{3,}issim[oaie]|stolen|written|broken|taken|given|shown|chosen|hidden|frozen|gotten|beaten|spoken|known|seen|done|gone|sent|kept|found|told|sold|held|left|made|stuck|caught|bought)$/u;
function formeDescrittive(w) {
  const out = DESCRIVE_DA_SOLA.test(w) ? [w] : [];
  const m = /^(\p{L}{2,})([aoie])$/u.exec(w);
  if (m) {
    const r = m[1].endsWith('i') ? m[1].slice(0, -1) : m[1];
    const v = m[2] === 'e' ? 'o' : m[2];
    out.push(`${r}issim${v}`);
    if (/[cg]$/.test(r)) out.push(`${r}hissim${v}`);
    const p = /^(\p{L}{2,})([aiu])t[aoie]$/u.exec(w);
    if (p) out.push(p[1] + { a: 'are', i: 'ire', u: 'ere' }[p[2]]);
    // Il participio in -so col verbo in -dere («condivisa», «chiusa»); «casa» e «rosa» sono troppo corte per contare.
    const s = /^(\p{L}{3,})s[aoie]$/u.exec(w);
    if (s && w.length >= 6) out.push(`${s[1]}dere`);
  }
  if (/^[a-z]+$/.test(w)) {
    const y = /^(\p{L}{2,}[^aeiou])y$/u.exec(w);
    out.push(y ? `${y[1]}iest` : w.endsWith('e') ? `${w}st` : `${w}est`);
    if (/[^aeiou][aeiou][bdgmnpt]$/.test(w)) out.push(`${w}${w.slice(-1)}est`);
    const ed = /^(\p{L}{2,})ed$/u.exec(w);
    if (ed) {
      out.push(ed[1], `${ed[1]}e`);
      if (/(\p{L})\1$/u.test(ed[1])) out.push(ed[1].slice(0, -1));
      if (ed[1].endsWith('i')) out.push(`${ed[1].slice(0, -1)}y`);
    }
  }
  return out;
}
const testiDellaRichiesta = (p) => [p.prima, p.nuovo, p.dopo, p.campo, p.sopra, p.contesto && p.contesto.prima,
  p.contesto && p.contesto.dopo, p.luogo && p.luogo.conversazione, p.luogo && p.luogo.titolo,
  ...(Array.isArray(p.candidati) ? p.candidati.map((c) => c && c.pezzo) : [])].filter((t) => typeof t === 'string');
// `sbagliate(parole)` → Promise di booleani (dizionarioDiFilo.js); null se il testo non nomina una password o il
// dizionario non risponde in tempo: lì vale la regola stretta.
async function lessicoPer(payload, { sbagliate = null, attesaMaxMs = ATTESA_MAX_MS } = {}) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const tutto = testiDellaRichiesta(p).join('\n');
  if (!NOMINA_UNA_PASSWORD.test(tutto)) return null;
  const forme = new Map();
  for (const w of new Set(tutto.toLowerCase().match(/\p{L}{4,}/gu) || [])) {
    if (forme.size >= PAROLE_MAX) break;
    forme.set(w, formeDescrittive(w));
  }
  if (!forme.size) return null;
  const chiedi = [...new Set([...forme.keys(), ...[...forme.values()].flat()])];
  const domanda = sbagliate || ((x) => require('./dizionarioDiFilo').sbagliate(x));
  let timer = null;
  const scaduto = new Promise((ok) => { timer = setTimeout(() => ok(null), attesaMaxMs); if (timer.unref) timer.unref(); });
  const r = await Promise.race([Promise.resolve().then(() => domanda(chiedi)).catch(() => null), scaduto]);
  clearTimeout(timer);
  if (!Array.isArray(r) || r.length !== chiedi.length) return null;
  const nota = new Set(chiedi.filter((_, i) => !r[i]));
  return { descrive: (w) => nota.has(w) && (forme.get(w) || []).some((f) => nota.has(f)), conosce: (w) => nota.has(w) };
}

// Le parti di una richiesta del correttore che portano testo: quello del campo, i candidati, la pagina intorno. Il campo
// intero e il testo sopra servono solo qui: non partono. `lessico` (lessicoPer) dice quali parole descrivono.
function richiestaSenzaRiservati(payload, { lessico: conLessico = null } = {}) {
  lessico = conLessico;
  try { return senzaRiservati(payload); } finally { lessico = null; }
}
function senzaRiservati(payload) {
  const p = payload && typeof payload === 'object' ? payload : {};
  const out = { ...p };
  delete out.campo;
  delete out.campoDa;
  delete out.sopra;
  // Il testo sopra lo legge la pagina a ogni richiesta; senza, vale quello che parte con lei.
  const sopra = [p.sopra, p.contesto && p.contesto.prima, p.luogo && p.luogo.conversazione].find((t) => typeof t === 'string') || '';
  const chiavi = ['prima', 'nuovo', 'dopo'];
  const { pezzi, valori } = pezziOscurati(chiavi.map((k) => (typeof p[k] === 'string' ? p[k] : '')), p.campo, p.campoDa, sopra);
  chiavi.forEach((k, i) => { if (typeof p[k] === 'string') out[k] = pezzi[i]; });
  const delCampo = (t) => oscura(oscura(t, valori));
  if (Array.isArray(p.candidati)) out.candidati = p.candidati.map((c) => (c && typeof c === 'object' ? { ...c, pezzo: delCampo(c.pezzo) } : c));
  if (p.luogo && typeof p.luogo === 'object') {
    out.luogo = { ...p.luogo };
    for (const k of ['titolo', 'conversazione']) if (typeof p.luogo[k] === 'string') out.luogo[k] = delCampo(p.luogo[k]);
  }
  if (p.contesto && typeof p.contesto === 'object') {
    out.contesto = { ...p.contesto };
    for (const k of ['prima', 'dopo']) if (typeof p.contesto[k] === 'string') out.contesto[k] = delCampo(p.contesto[k]);
  }
  // Le date da giudicare portano il pezzo del campo e le righe della pagina (o del titolo) che dicono l'anno. Escono solo
  // i campi che il prompt legge: un testo in un campo in più partirebbe senza passare dal segnaposto.
  const testo = (t) => (typeof t === 'string' ? delCampo(t) : '');
  const oggetti = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []);
  if (Array.isArray(p.date)) {
    out.date = oggetti(p.date).map((d) => ({
      pezzo: testo(d.pezzo),
      letture: oggetti(d.letture).map((l) => ({
        numero: l.numero, mese: l.mese,
        vicini: (Array.isArray(l.vicini) ? l.vicini : []).filter(Number.isInteger),
        anni: oggetti(l.anni).map((a) => ({ anno: a.anno, dove: a.dove, riga: testo(a.riga) })),
      })),
    }));
  }
  return out;
}

const formeLibere = (testo) => RT().formeLibere(testo);

module.exports = { SEGNAPOSTO, oscura, pezziOscurati, richiestaSenzaRiservati, lessicoPer, formeLibere };
