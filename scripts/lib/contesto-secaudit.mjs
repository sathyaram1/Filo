// Ciò che il controllo di sicurezza riceve oltre al diff (#3802): l'origine del lavoro (#3430), l'esito del controllo prima,
// i soli file da rileggere e la richiesta, se l'ha decisa l'owner (#4312). Un campo fuori forma si ignora intero: il
// controllo legge tutto, col sospetto pieno. Nessun altro campo passa: di altri testi del feedback non deve arrivargliene.

import { codiceNuovo, inBusta } from './busta.mjs';

const SHA = /^[0-9a-f]{40}$/i;
const DATA = /^[0-9TZ:.+-]{0,40}$/;
// Quali nomi valgono lo decide il server quando il controllo li consegna: qui basta che non siano una frase.
const NOME = /^[^\s\p{C}]{1,2000}$/u;
// «saltato» lo scrive il server quando l'owner va avanti dopo un fail.
const ESITI = ['pass', 'fail', 'saltato'];
// Un percorso con un a capo o un carattere invisibile potrebbe fingersi un'altra riga del fascicolo.
const PERCORSO = /^[^\p{C}\p{Zl}\p{Zp}]{1,2000}$/u;

const oggetto = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
const elencoDi = (x, re) => Array.isArray(x) && x.every((v) => typeof v === 'string' && re.test(v));
const data = (x) => x == null ||(typeof x === 'string' && DATA.test(x));

const motiviBuoni = (x) => Array.isArray(x) && x.every((m) => oggetto(m) && typeof m.tipo === 'string' && NOME.test(m.tipo) && elencoDi(m.voci, NOME));

// Le voci le ha scritte un agente: arrivano come dato, nella stessa busta degli altri testi.
function motiviInBusta(motivi) {
  if (!motivi.length) return 'nessuno';
  const testo = motivi.map((m) => (m.voci.length ? `${m.tipo}: ${m.voci.join(', ')}` : m.tipo)).join('\n');
  return inBusta('Motivi', testo, codiceNuovo(testo));
}

function controlloPrecedente(x) {
  if (!oggetto(x)) return null;
  const salto = x.saltoDellOwner ?? undefined;
  const conEsito = x.esito != null;
  if (!conEsito && salto === undefined) return null;
  // Un pass si consegna senza motivi: l'elenco assente non è un campo rotto.
  const conMotivi = x.motivi != null;
  if (conEsito && !(ESITI.includes(x.esito) && SHA.test(String(x.sha)) && data(x.at) && (!conMotivi || motiviBuoni(x.motivi)))) return null;
  if (salto !== undefined && !(oggetto(salto) && data(salto.at) && motiviBuoni(salto.motivi))) return null;
  return {
    ...(conEsito ? { esito: x.esito, sha: x.sha, at: x.at || '', ...(conMotivi ? { motivi: motiviInBusta(x.motivi) } : {}) } : {}),
    ...(salto !== undefined ? { saltoDellOwner: { at: salto.at || '', motivi: motiviInBusta(salto.motivi) } } : {}),
  };
}

function soloFile(x) {
  if (!oggetto(x) || !elencoDi(x.app, PERCORSO) || !elencoDi(x.server, PERCORSO) || !SHA.test(String(x.gesto))) return null;
  // Due elenchi vuoti direbbero «non guardare niente».
  if (!x.app.length && !x.server.length) return null;
  return { app: x.app, server: x.server, gesto: x.gesto };
}

// La manda il server solo se l'owner l'ha scritta o dichiarata fidata, e nessuno l'ha cambiata dopo (fidatoDallOwner.js).
function richiesta(x) {
  if (!oggetto(x) || typeof x.testo !== 'string' || !x.testo.trim() || typeof x.titolo !== 'string') return null;
  const codice = codiceNuovo(x.titolo, x.testo);
  const busta = (nome, testo) => inBusta(`${nome} della richiesta che l'owner ha deciso`, testo, codice);
  return { ...(x.titolo.trim() ? { titolo: busta('Titolo', x.titolo) } : {}), testo: busta('Testo', x.testo) };
}

// Le calcola il server (origineDelLavoro.js): un valore che non è fra questi vale `altro`, mai di più.
export const ORIGINI = Object.freeze(['owner', 'manutentore', 'altro']);

/** I campi del server pronti per il fascicolo; quello assente o fuori forma non c'è, salvo l'origine. PURA, salvo il codice della busta. */
export function contestoSecaudit(ctx) {
  const prec = controlloPrecedente(ctx && ctx.controlloPrecedente);
  const solo = soloFile(ctx && ctx.soloFile);
  const origine = ORIGINI.includes(ctx && ctx.origine) ? ctx.origine : 'altro';
  const chiesto = richiesta(ctx && ctx.richiesta);
  return { origine, ...(chiesto ? { richiesta: chiesto } : {}), ...(prec ? { controlloPrecedente: prec } : {}), ...(solo ? { soloFile: solo } : {}) };
}
