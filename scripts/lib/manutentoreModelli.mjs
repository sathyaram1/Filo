// `npm run manutentore -- modelli …` (#3180, #3226): il manutentore cambia i modelli predefiniti e quelli di servizio del
// server, li riporta a prima, legge le novità del catalogo e il registro. Le regole le tiene il server; qui i comandi.
// Prove: tests/unit/manutentoreModelli.test.mjs.

export const USO_MODELLI = `  modelli [registro [<campo>]] | modelli cambia <campo> - | modelli annulla <campo> "<perché>"
                                           (campo: models.<funzione>, profiloLeggero.<funzione>, modelRegistry.<nome>,
                                           supportModels.<slot> con slot judge1, judge2, judge3, judgeDynamic,
                                           judgeDesign, summary, sanitizer; cambia vuole da stdin { valore, motivo };
                                           i prezzi li legge il server, che rifiuta uno slot oltre il budget della
                                           settimana; su una funzione, se cambia famiglia o fascia, anche
                                           misura: { casi, qualita, attesaMs, costoMilleUsiUsd }, ognuno { prima, dopo };
                                           una voce del registro è { model, reasoning?, sort? }, col nome che le dà il
                                           modello; l'etichetta la scrive l'owner)
  modelli novita [--giorni N]              (i modelli in uso coi prezzi e la versione successiva se è uscita, e quelli
                                           usciti negli ultimi N giorni, da 1 a 60, di serie 8)
  modelli uso <campo> [--giorni N]         (l'uso vero della funzione per giorno, dai contatori anonimi: usi, attese,
                                           errori, spesa; N da 1 a 60, di serie 14)`;

const fasce = (m) => Object.entries(m || {}).map(([k, n]) => `${k} ${n}`).join(', ') || '-';
const usd = (n) => `${(Math.round((Number(n) || 0) * 10000) / 10000).toString()} $`;

/** Le righe dell'uso vero, un giorno per riga dal più vecchio. PURA. */
export function righeUso(x) {
  const giorni = x && Array.isArray(x.giorni) ? x.giorni : [];
  const righe = giorni.map((g) => {
    const errori = Object.values(g.errori || {}).reduce((s, n) => s + n, 0);
    const perModello = (m, f) => Object.entries(m || {}).map(([k, v]) => `${k} ${f(v)}`).join(', ');
    return `${g.giorno}  usi ${g.usi}; prima risposta: ${fasce(g.visto)}; fine: ${fasce(g.fine)}; errori ${errori}`
      + `${errori ? ` (${fasce(g.errori)}; per modello: ${perModello(g.erroriPerModello, (n) => n)})` : ''}`
      + `; spesa ${usd(g.spesaUsd)}${Object.keys(g.spesaPerModello || {}).length ? ` (${perModello(g.spesaPerModello, usd)})` : ''}`;
  });
  if (!righe.length) righe.push(`Nessun uso contato dal ${(x && x.dal) || '-'}.`);
  if (x && x.troncato) righe.push(`Attenzione: letti solo i primi ${x.documentiMax} documenti per raccolta; restringi i giorni.`);
  if (x && x.nonLetti) righe.push(`Attenzione: i conti sono parziali, ${x.nonLetti} documenti hanno una forma che il server non conosce. Non decidere su questi numeri: segnalalo.`);
  return righe;
}

const mostra = (v) => (v === null || v === undefined ? 'niente' : typeof v === 'string' ? `«${v}»` : JSON.stringify(v));
const quandoDi = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') : '-');

/** I numeri della misura sui casi (#3180). Il registro ha anche righe vecchie con numeri d'altra forma: non si mostrano. PURA. */
export function numeriMisura(m) {
  if (!m || !m.qualita || !m.attesaMs || !m.costoMilleUsiUsd) return '';
  return `[${m.casi} casi; qualità ${m.qualita.prima}→${m.qualita.dopo}%; attesa ${m.attesaMs.prima}→${m.attesaMs.dopo} ms; costo ${m.costoMilleUsiUsd.prima}→${m.costoMilleUsiUsd.dopo} $/1000]`;
}

const TRATTINO = '–';
/** I prezzi di un modello, per milione di token. PURA. */
const listino = (p) => (p ? `${[p.ingresso, p.uscita, p.cache].map((n) => (Number.isFinite(n) ? n : TRATTINO)).join(' / ')} $` : TRATTINO);

// La revisione del lunedì: sta qui e non nel ruolo, così la legge solo chi la fa (#3435).
const REVISIONE = `Come si rivedono, un campo alla volta:
1. I numeri: \`costi\` dà per slot spesa, chiamate senza verdetto e attesa, della settimana chiusa e di quella prima. Per una
   funzione: \`modelli uso\`. Un cambio che li ha peggiorati si annulla (\`modelli annulla\`); con troppo poche chiamate per
   dirlo resta, e il recap lo dice.
2. La versione successiva della stessa famiglia si mette, sugli slot e sulle funzioni. Se il campo è una voce del registro,
   si riscrive quella voce; se il nome della voce porta la versione, si aggiunge la voce nuova e si cambia la funzione.
3. Uno slot del server prende anche un modello più capace di un'altra famiglia, se sta nel budget: la fascia di prezzo è il
   budget diviso per le segnalazioni attese, quelle della settimana chiusa. Se il volume cresce si scende di fascia.
4. Un cambio annullato non si rimette: aspetta la versione dopo. L'owner chiama gli slot per ciò che fanno («primo giudice»).`;

/** Le righe delle novità del catalogo: prima i modelli in uso, poi gli usciti di recente. PURA. */
export function righeNovita(x) {
  const voce = (m) => `${m.model} (uscito il ${m.uscito || TRATTINO}; ${listino(m.prezzi)})`;
  const lista = (v) => (Array.isArray(v) ? v : []);
  const righe = ['Modelli in uso (prezzi per milione di token: ingresso / uscita / cache):'];
  for (const m of lista(x && x.inUso)) {
    righe.push(`- ${voce(m)}: ${lista(m.campi).join(', ')}`);
    if (m.successiva) righe.push(`    versione successiva: ${voce(m.successiva)}`);
  }
  righe.push(`Usciti negli ultimi ${(x && x.giorni) || TRATTINO} giorni, dagli stessi produttori:`);
  const usciti = lista(x && x.usciti);
  righe.push(...(usciti.length ? usciti.map((m) => `- ${voce(m)}`) : ['- nessuno']));
  if (x && x.altri) righe.push(`(altri ${x.altri} non mostrati: stringi i giorni)`);
  return righe;
}

/** Dopo un cambio o un annullo: i prezzi letti dal server e il conto della settimana, se ci sono. PURA. */
const coda = (x) => `${x.prezzi ? ` Prezzi per milione di token (ingresso / uscita / cache): ${listino(x.prezzi.prima)} → ${listino(x.prezzi.dopo)}.` : ''}${x.conto ? ` ${x.conto}.` : ''}`;

/** Le righe del registro dei cambi, dalla più nuova. PURA. */
export function righeRegistroModelli(x) {
  const righe = (x && Array.isArray(x.righe) ? x.righe : []).map((r) => {
    const quando = quandoDi(r.atMs);
    const misura = numeriMisura(r.misura);
    const numeri = misura ? ` ${misura}` : '';
    if (r.valoriNonFidati) return `${quando}  ${r.tipo === 'annullo' ? 'annullo' : 'cambio'} di ${r.chi} da un biglietto ritirato: nomi e valori non mostrati${numeri}`;
    return `${quando}  ${r.campo}  ${r.tipo === 'annullo' ? 'annullo' : 'cambio'} di ${r.chi}: ${mostra(r.prima)} → ${mostra(r.dopo)}${numeri}  ${r.motivo || ''}`.trimEnd();
  });
  return righe.length ? righe : ['Nessun cambio nel registro.'];
}

/** I dati di `modelli cambia` letti da stdin: { dati } o { errore }. PURA. */
export function datiCambio(campo, testo) {
  if (!campo || campo === '-') return { errore: 'modelli cambia <campo> - (il campo: models.<funzione>, profiloLeggero.<funzione>, modelRegistry.<nome> o supportModels.<slot>)' };
  let j;
  try { j = JSON.parse(String(testo || '')); } catch (e) { return { errore: `stdin non è JSON: ${e.message}` }; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { errore: 'stdin è un oggetto { valore, motivo } (misura solo per una funzione che cambia famiglia o fascia)' };
  return { dati: Object.assign({}, j, { campo }) };
}

/** Il sottocomando intero: { chiama, cred, stdin, esito } li passa lo script del manutentore. */
export async function comandoModelli(argv, { chiama, cred, stdin, esito }) {
  const [, sotto, campo] = argv;
  if (!sotto || sotto === 'registro') {
    const r = await chiama(cred, 'modelli.registro', campo ? { campo } : {});
    return esito(r, (x) => righeRegistroModelli(x).join('\n'));
  }
  if (sotto === 'cambia') {
    const d = datiCambio(campo, await stdin());
    if (d.errore) { console.error(`RIFIUTATO: ${d.errore}. Non ho scritto niente.`); return 1; }
    const r = await chiama(cred, 'modelli.cambia', d.dati);
    return esito(r, (x) => `${x.campo}: ${mostra(x.prima)} → ${mostra(x.dopo)}.${coda(x)} L'avviso all'owner è nel recap; per tornare indietro: modelli annulla ${x.campo} "<perché>".`);
  }
  if (sotto === 'uso') {
    const i = argv.indexOf('--giorni');
    const giorni = i >= 0 ? Number(argv[i + 1]) : undefined;
    if (!campo || campo.startsWith('--')) { console.error('RIFIUTATO: modelli uso <campo> [--giorni N] (campo: models.<funzione> o profiloLeggero.<funzione>). Non ho chiesto niente.'); return 1; }
    const r = await chiama(cred, 'modelli.uso', giorni === undefined ? { campo } : { campo, giorni });
    return esito(r, (x) => righeUso(x).join('\n'));
  }
  if (sotto === 'novita') {
    const i = argv.indexOf('--giorni');
    const r = await chiama(cred, 'modelli.novita', i >= 0 ? { giorni: Number(argv[i + 1]) } : {});
    return esito(r, (x) => [...righeNovita(x), '', REVISIONE].join('\n'));
  }
  if (sotto === 'annulla') {
    const motivo = argv.slice(3).filter((a) => !String(a).startsWith('--')).join(' ').trim();
    if (!campo || !motivo) { console.error('RIFIUTATO: modelli annulla <campo> "<perché, coi numeri dell\'uso vero>". Non ho scritto niente.'); return 1; }
    const r = await chiama(cred, 'modelli.annulla', { campo, motivo });
    return esito(r, (x) => `${x.campo} è tornato a ${mostra(x.dopo)} (era ${mostra(x.prima)}).${coda(x)} L'avviso all'owner è nel recap.`);
  }
  console.error(`RIFIUTATO: modelli ${sotto}: si usa così\n${USO_MODELLI}`);
  return 1;
}
