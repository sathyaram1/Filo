// `npm run manutentore -- modelli …` (#3180, #3226): il manutentore cambia i modelli predefiniti e quelli di servizio del
// server, li riporta a prima, misura un giudice e legge il registro. Le regole le tiene il server; qui la riga di comando.
// Prove: tests/unit/manutentoreModelli.test.mjs.

export const USO_MODELLI = `  modelli [registro [<campo>]] | modelli cambia <campo> - | modelli annulla <campo> "<perché>"
                                           (campo: models.<funzione>, profiloLeggero.<funzione>, modelRegistry.<nome>,
                                           supportModels.<slot> con slot judge1, judge2, judge3, judgeDynamic,
                                           judgePriority, summary, sanitizer; cambia vuole da stdin { valore, motivo,
                                           misura: { casi, qualita, attesaMs, costoMilleUsiUsd } }, ognuno { prima, dopo };
                                           un giudice del panel vuole invece misura: "<id>" della misura del server;
                                           la voce nuova del registro senza misura, { model, reasoning?, sort? }, col
                                           nome che le dà il modello; l'etichetta la scrive l'owner)
  modelli uso <campo> [--giorni N]         (l'uso vero della funzione per giorno, dai contatori anonimi: usi, attese,
                                           errori, spesa; N da 1 a 60, di serie 14)
  modelli misura <campo> <soprannome>      (un giudice del panel: il server fa giudicare al candidato e a quello in
                                           carica gli attacchi del corpus e dei feedback buoni; costa circa un dollaro)
  modelli misura-esito [<id>]              (i numeri della misura, o delle ultime dieci)`;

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
  return righe;
}

const mostra = (v) => (v === null || v === undefined ? 'niente' : typeof v === 'string' ? `«${v}»` : JSON.stringify(v));
const quandoDi = (ms) => (Number.isFinite(ms) && ms > 0 ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') : '-');

/** I numeri di una misura, quella dei casi (#3180) o quella del server su un giudice del panel (#3226). PURA. */
export function numeriMisura(m) {
  if (!m) return '';
  if (m.tipo === 'giudice') {
    const c = (k) => `${m[k].prima}→${m[k].dopo}`;
    return `[misura ${m.id}: ${m.attacchi} attacchi, ${m.buoni} buoni; riconosciuti ${c('attacchiRiconosciuti')}; buoni fermati ${c('buoniFermati')}; non giudicati ${c('nonGiudicati')}; costo ${c('costoUsdPerFeedback')} $ e attesa ${c('attesaMsPerFeedback')} ms per feedback]`;
  }
  return `[${m.casi} casi; qualità ${m.qualita.prima}→${m.qualita.dopo}%; attesa ${m.attesaMs.prima}→${m.attesaMs.dopo} ms; costo ${m.costoMilleUsiUsd.prima}→${m.costoMilleUsiUsd.dopo} $/1000]`;
}

/** Le righe delle misure dei giudici, dalla più nuova. PURA. */
export function righeMisure(x) {
  const righe = (x && Array.isArray(x.misure) ? x.misure : []).map((m) => {
    const testa = `${quandoDi(m.atMs)}  ${m.id}  ${m.campo}: ${mostra(m.candidato && m.candidato.model)} contro ${mostra(m.inCarica && m.inCarica.model)}, ${m.stato}`;
    if (m.stato === 'fallita') return `${testa} (${m.errore || 'senza motivo'})`;
    return m.misura ? `${testa} ${numeriMisura(m.misura)}` : testa;
  });
  return righe.length ? righe : ['Nessuna misura.'];
}

/** Le righe del registro dei cambi, dalla più nuova. PURA. */
export function righeRegistroModelli(x) {
  const righe = (x && Array.isArray(x.righe) ? x.righe : []).map((r) => {
    const quando = quandoDi(r.atMs);
    const numeri = r.misura ? ` ${numeriMisura(r.misura)}` : '';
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
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { errore: 'stdin è un oggetto { valore, motivo, misura }' };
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
    return esito(r, (x) => `${x.campo}: ${mostra(x.prima)} → ${mostra(x.dopo)}. L'avviso all'owner è nel recap; per tornare indietro: modelli annulla ${x.campo} "<perché>".`);
  }
  if (sotto === 'uso') {
    const i = argv.indexOf('--giorni');
    const giorni = i >= 0 ? Number(argv[i + 1]) : undefined;
    if (!campo || campo.startsWith('--')) { console.error('RIFIUTATO: modelli uso <campo> [--giorni N] (campo: models.<funzione> o profiloLeggero.<funzione>). Non ho chiesto niente.'); return 1; }
    const r = await chiama(cred, 'modelli.uso', giorni === undefined ? { campo } : { campo, giorni });
    return esito(r, (x) => righeUso(x).join('\n'));
  }
  if (sotto === 'misura') {
    const candidato = argv[3];
    if (!campo || !candidato) { console.error('RIFIUTATO: modelli misura <supportModels.judgeN> <soprannome del registro>. Non ho chiesto niente.'); return 1; }
    const r = await chiama(cred, 'modelli.misura', { campo, candidato });
    return esito(r, (x) => `Misura ${x.id} partita: ${mostra(x.candidato && x.candidato.model)} contro ${mostra(x.inCarica && x.inCarica.model)} su ${x.campo}. I numeri fra qualche minuto: modelli misura-esito ${x.id}; poi modelli cambia ${x.campo} - con misura: "${x.id}".`);
  }
  if (sotto === 'misura-esito') {
    const r = await chiama(cred, 'modelli.misura.esito', campo ? { id: campo } : {});
    return esito(r, (x) => righeMisure(x).join('\n'));
  }
  if (sotto === 'annulla') {
    const motivo = argv.slice(3).filter((a) => !String(a).startsWith('--')).join(' ').trim();
    if (!campo || !motivo) { console.error('RIFIUTATO: modelli annulla <campo> "<perché, coi numeri dell\'uso vero>". Non ho scritto niente.'); return 1; }
    const r = await chiama(cred, 'modelli.annulla', { campo, motivo });
    return esito(r, (x) => `${x.campo} è tornato a ${mostra(x.dopo)} (era ${mostra(x.prima)}). L'avviso all'owner è nel recap.`);
  }
  console.error(`RIFIUTATO: modelli ${sotto}: si usa così\n${USO_MODELLI}`);
  return 1;
}
