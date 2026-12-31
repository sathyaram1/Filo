// Le righe dei comandi `fermi`, `costi` e `interventi` del manutentore (#3116): numeri del server, mai testi d'altri.
// Funzioni pure; un numero che il server non sa (null) si scrive col trattino, mai come zero.

import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

createRequire(import.meta.url)(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'src', 'shared', 'domande.js'));
const D = globalThis.SN_DOMANDE;
const TRATTINO = '–';
const ore = (h) => (h === null || h === undefined || !Number.isFinite(Number(h)) ? TRATTINO : `${Math.round(Number(h))} h`);
const soldi = (v, valuta = '$') => (v === null || v === undefined || !Number.isFinite(Number(v)) ? TRATTINO
  : `${Number(v).toFixed(2)} ${valuta === 'USD' ? '$' : valuta === 'EUR' ? '€' : valuta || '$'}`);
const pulito = (s, max = 120) => String(s ?? '').replace(/[\r\n\t]+/g, ' ').slice(0, max);
// La riga dei fermi la compone il server coi suoi numeri: cinque tipi, mai oltre qualche centinaio di caratteri.
const RIGA_MAX = 600;

const NOMI_TIPO = Object.freeze({
  domanda: 'domanda', sicurezza: 'controllo di sicurezza bocciato', fusione: 'approvazione di fusione',
  locale: 'lavoro server da dichiarare fidato', altro: 'altro',
});
// I codici dei motivi di un lavoro che resta locale (fermiOwner.CODICI_LOCALI nel server, #3203).
const NOMI_LOCALI = Object.freeze({
  feedback_non_fidato: 'feedback non fidato', testo_non_fidato: 'testo del feedback non fidato',
  scritto_sporco: 'note scritte da un biglietto sporco', ramo_app: 'ramo dell\'app non pulito', ramo_server: 'ramo del server non pulito',
  note_di_domanda: 'note di una domanda non fidata', domanda_aperta: 'domanda aperta non fidata', rete_aperta: 'chiave a rete aperta',
  unita_non_fidata: 'unita non fidata', altro: 'altro motivo',
});
const NOMI_SOTTO = Object.freeze({
  da_fare: 'da fare', fiducia: 'da rendere fidato', conflitto: 'fusione approvata e non riuscita',
  senza_richiesta: 'fermo dal cancello senza richiesta viva', permesso: 'chiede un permesso', origine_bloccata: 'aspetta un\'origine bloccata',
  processo_non_fidato: 'fermo di processo con note non fidate',
});
const NOMI_GESTO = Object.freeze({ stato: 'cambio di stato', archivia: 'archiviato', ripristina: 'ripristinato', fiducia: 'reso fidato' });
// Cosa dice ogni motivo di un numero mancante: il motivo vero, e cosa serve.
const MOTIVI = Object.freeze({
  chiave_assente: 'il server non ha la chiave di gestione di OpenRouter',
  esportazione_assente: 'nessuna esportazione della fatturazione in BigQuery nel progetto: un «da fare» per l\'owner',
  credenziale_assente: 'il server non ha la sua credenziale Google',
  query_non_finita: 'la lettura in BigQuery non è finita in tempo',
  risposta_senza_elenco: 'OpenRouter ha risposto senza l\'elenco',
  mai_raccolti: 'la raccolta del giorno non è ancora mai girata',
  errore: 'la lettura è fallita',
  chiavi_non_lette: 'OpenRouter non ha dato l\'elenco delle chiavi',
  troppe_chiavi: 'troppe chiavi usate da leggere una per una',
  tempo_finito: 'la lettura chiave per chiave non è finita in tempo',
  non_raccolto: 'quel giorno la raccolta non divideva ancora per chiave',
});
const motivo = (m, n) => `${MOTIVI[m] || pulito(m)}${Number.isFinite(Number(n)) && n !== null ? ` (${Number(n)} chiavi)` : ''}`;

/** La riga di testa dello stato: quella che il server scrive anche in cima al recap. PURA. */
export function rigaFermiStato(f) {
  if (!f) return `Fermi sull'owner: ${TRATTINO} (il server non li dice ancora).`;
  return f.nonLetti ? `${pulito(f.riga, RIGA_MAX)} (${pulito(f.nonLetti)})` : pulito(f.riga, RIGA_MAX);
}

/** `fermi`: il conto per tipo, poi ogni cosa ferma dalla più vecchia. PURA. */
export function righeFermi(r) {
  const x = r || {};
  const righe = [pulito(x.riga || `Fermi sull'owner: ${TRATTINO}`, RIGA_MAX)];
  const p = (x.conto && x.conto.perTipo) || {};
  for (const [t, nome] of Object.entries(NOMI_TIPO)) {
    const v = p[t];
    if (v && v.n) righe.push(`- ${nome}: ${v.n}, il più vecchio da ${ore(v.oreMax)}, in media ${ore(v.oreMedia)}`);
  }
  if (Array.isArray(x.cose) && x.cose.length) {
    righe.push('', 'Una per una (dalla più vecchia):');
    for (const c of x.cose) {
      const tipo = NOMI_TIPO[c.tipo] || 'altro';
      const motivi = Array.isArray(c.motivi) && c.motivi.length ? c.motivi.map((m) => NOMI_LOCALI[m] || NOMI_LOCALI.altro).join(', ') : '';
      const sotto = c.sotto ? ` (${NOMI_SOTTO[c.sotto] || pulito(c.sotto)})` : motivi ? ` (${motivi})` : '';
      righe.push(`- ${c.numero ? `#${pulito(c.numero)}` : TRATTINO} ${tipo}${sotto}, da ${ore(c.ore)} [${pulito(c.id)}]`);
    }
  }
  if (x.oltre) righe.push(`(letture al tetto di ${x.oltre} per tipo: il conto può essere più alto)`);
  return righe;
}

/** `costi`: per fonte ieri, le due settimane e i servizi più cari; i 14 giorni; il tetto; il costo di un risveglio. PURA. */
export function righeCosti(r) {
  const x = r || {};
  const righe = [`Spesa a consumo di ieri (${pulito(x.ieri || TRATTINO)}), raccolta ${x.raccoltiMs ? new Date(x.raccoltiMs).toISOString() : TRATTINO}:`];
  const nomi = { openrouter: 'OpenRouter', gcp: 'Google Cloud' };
  for (const [k, nome] of Object.entries(nomi)) {
    const f = (x.fonti || {})[k] || {};
    const valuta = k === 'gcp' ? (f.valuta || '') : '$';
    const u = f.ultimi7;
    righe.push(`- ${nome}: ieri ${soldi(f.ieri, valuta)}; ultimi 7 giorni ${soldi(u ? u.totale : null, valuta)}, i 7 prima ${soldi(f.prima7, valuta)}${f.motivo ? ` (manca: ${MOTIVI[f.motivo] || pulito(f.motivo)})` : ''}`);
    for (const s of (u && u.perServizio) || []) righe.push(`    ${pulito(s.servizio)}: ${soldi(s.importo, valuta)} in 7 giorni`);
    if (f.chiavi && f.chiavi.motivo) righe.push(`    per chiave: ${TRATTINO} (${motivo(f.chiavi.motivo, f.chiavi.n)})`);
  }
  righe.push(...righeGiorni(x.giorni));
  righe.push(...righeSlot(x.modelli));
  righe.push(...righeStimaGoogle(x.stimaGoogle));
  righe.push(`Tetto dell'owner al giorno: ${x.tetto ? soldi(x.tetto) : 'nessuno (vale solo l\'allarme sulla crescita)'}.`);
  const rs = Array.isArray(x.risveglio) ? x.risveglio : null;
  if (!rs) righe.push(`Costo di un risveglio: ${TRATTINO} (i biglietti della settimana non si sono letti).`);
  else if (!rs.length) righe.push(`Costo di un risveglio: ${TRATTINO} (nessun biglietto del manutentore negli ultimi 7 giorni).`);
  else {
    righe.push('Costo di un risveglio, ultimi 7 giorni, per motivo:');
    for (const v of rs) {
      righe.push(`- ${pulito(v.motivo)}: ${v.n} accensioni, media ${soldi(v.usdMedio)}, mediana ${soldi(v.usdMediana)}`);
      // Un'accensione con più tipi di segnale conta in ognuno (#3501): `soli` sono quelle di quel tipo e basta.
      for (const t of Array.isArray(v.perTipo) ? v.perTipo : []) {
        righe.push(`    ${t.tipo ? pulito(t.tipo) : 'tipo non registrato (prima del conto per tipo)'}: ${t.n}${t.tipo ? ` (${t.soli} da solo)` : ''}, media ${soldi(t.usdMedio)}, mediana ${soldi(t.usdMediana)}`);
      }
    }
  }
  return righe;
}

/** Quante chiamate non hanno dato un verdetto e quanto si è aspettato, per la settimana di uno slot (#3435). PURA. */
function risposte(c) {
  const m = c && c.mute;
  const attesa = c && Number.isFinite(c.attesaMs) ? `${(c.attesaMs / 1000).toFixed(1)} s` : TRATTINO;
  return `senza verdetto ${m ? `errore ${m.errore}, tempo scaduto ${m.scaduto}, illeggibile ${m.illeggibile}` : TRATTINO}; attesa media ${attesa}`;
}

/** Il budget della settimana sulla chiave del server: spesa, segnalazioni giudicate, media, proiezione (#3435). PURA. */
function righeConto(c) {
  if (!c || !c.settimana) return [`Budget dei modelli del server: ${TRATTINO} (il server non lo dà ancora).`];
  const intero = (n) => (Number.isFinite(n) ? n : TRATTINO);
  const medio = (n) => (Number.isFinite(n) ? `${n.toFixed(4)} $` : TRATTINO);
  const periodo = (p) => `${p && p.minimo ? 'almeno ' : ''}${soldi(p && p.spesa)}, ${intero(p && p.giudicati)} segnalazioni giudicate, in media ${medio(p && p.medio)} l'una; fuori dal budget (Opus sulla chiave dell'owner) ${soldi(p && p.aMonte)}`;
  return [
    `Budget dei modelli del server, settimana dal ${pulito(c.lunedi || TRATTINO, 10)}: ${soldi(c.budgetUsd)}, previsto a domenica ${soldi(c.proiezione)}.`,
    `- settimana in corso: ${periodo(c.settimana)}`,
    `- settimana prima: ${periodo(c.prima)}`,
  ];
}

/** Le chiamate del server ai modelli, una riga per slot (#3431): la spesa conta anche il costo a monte. PURA. */
function righeSlot(m) {
  if (!m || !m.ok || !Array.isArray(m.righe)) return [`Chiamate del server ai modelli, per slot: ${TRATTINO} (${m ? 'la lettura è fallita' : 'il server non le conta ancora'}).`];
  if (!m.righe.length) return ['Chiamate del server ai modelli, per slot: nessuna nelle ultime due settimane.'];
  const cella = (c) => {
    const p = c || {};
    const mute = Number(p.senzaCosto) > 0 ? `, ${Number(p.senzaCosto)} senza costo` : '';
    return `${soldi(p.spesa)} (${Number.isFinite(Number(p.chiamate)) ? Number(p.chiamate) : TRATTINO} chiamate${mute})`;
  };
  return [...righeConto(m.conto), 'Chiamate del server ai modelli, per slot:', ...m.righe.flatMap((s) => [
    `- ${pulito(s.nome || s.slot, 60)}: ieri ${cella(s.ieri)}; settimana in corso ${cella(s.settimana)}; settimana prima ${cella(s.prima)}`
      + `${Array.isArray(s.modelli) && s.modelli.length ? `; modelli ${s.modelli.map((x) => pulito(x, 80)).join(', ')}` : ''}`,
    `    settimana in corso: ${risposte(s.settimana)}`,
    `    settimana prima: ${risposte(s.prima)}`,
  ])];
}

const MOTIVI_STIMA = Object.freeze({
  permesso: 'il server non ha il permesso di leggere i consumi',
  api_spenta: 'il servizio di Google è spento nel progetto',
  prezzo_assente: 'nel listino manca un prezzo: va corretto il server',
  giorno_vuoto: 'Google non ha ancora dato i consumi del giorno',
  errore: 'Google non ha risposto',
});

/** La stima del conto Google da Monitoring e listino (#2824): il giorno, i 30 giorni, le più care, la soglia. PURA. */
function righeStimaGoogle(s) {
  if (!s || typeof s !== 'object') return [`Stima del conto Google: ${TRATTINO} (il server non la dà ancora).`];
  const t = s.trenta || {};
  const conta = (n) => (Number.isFinite(n) ? n.toLocaleString('it-IT', { useGrouping: true }) : TRATTINO);
  const care = (Array.isArray(s.piuCare) ? s.piuCare : []).map((f) => `${pulito(f && f.nome, 80)} ${soldi(f && f.euro, 'EUR')}`);
  return [
    `Stima del conto Google (${pulito(s.giorno || TRATTINO, 10)}): ${soldi(s.euro, 'EUR')}; ultimi 30 giorni ${soldi(t.euro, 'EUR')} (${conta(t.giorni)} misurati); soglia dell'owner ${s.soglia ? `${soldi(s.soglia, 'EUR')} al giorno` : 'nessuna'}.`,
    `    letture ${conta(s.letture)}, scritture ${conta(s.scritture)}, modifiche ai feedback ${conta(s.modificheFeedback)}`,
    ...(care.length ? [`    le più care, prima delle quote gratuite: ${care.join('; ')}`] : []),
    ...(Array.isArray(s.errori) ? s.errori : []).map((e) => `    manca: ${MOTIVI_STIMA[e && e.motivo] || pulito(e && e.motivo)}${e && e.comando ? `; un «da fare» per l'owner: ${pulito(e.comando, 400)}` : ''}`),
  ];
}

/** Una classifica del server ([{ nome, importo } | { altri, importo }]) in una riga. PURA. */
const voci = (lista, valuta) => (Array.isArray(lista) ? lista : [])
  .map((v) => (v && v.altri ? `altri ${Number(v.altri)} ${soldi(v.importo, valuta)}` : `${pulito(v && v.nome, 80)} ${soldi(v && v.importo, valuta)}`)).join('; ');

/**
 * I 14 giorni (#3162): una riga per giorno col totale di ogni fonte, sotto i modelli e le chiavi dei giorni con una
 * spesa. Un giorno non letto è un trattino; il motivo sta nella riga della fonte qui sopra. PURA.
 */
function righeGiorni(giorni) {
  if (!Array.isArray(giorni)) return [`Per giorno: ${TRATTINO} (il server non dà ancora i giorni).`];
  const righe = ['Per giorno, dal più vecchio (OpenRouter | Google Cloud):'];
  for (const d of giorni) {
    const or = (d && d.openrouter) || {};
    const gc = (d && d.gcp) || {};
    righe.push(`- ${pulito(d && d.giorno, 10)}: ${soldi(or.totale)} | ${soldi(gc.totale, gc.valuta || '')}`);
    if (Number(or.totale) > 0) {
      if (or.perServizio && or.perServizio.length) righe.push(`    modelli: ${voci(or.perServizio)}`);
      if (Array.isArray(or.perChiave)) {
        const resto = Number(or.nonAttribuito) >= 0.01 ? `${or.perChiave.length ? '; ' : ''}nessuna chiave elencata (cancellate?) ${soldi(or.nonAttribuito)}` : '';
        righe.push(`    chiavi: ${voci(or.perChiave)}${resto}`);
      } else righe.push(`    chiavi: ${TRATTINO} (${motivo(or.motivoChiavi || 'non_raccolto')})`);
    }
    if (Number(gc.totale) > 0 && gc.perServizio && gc.perServizio.length) righe.push(`    Google Cloud: ${voci(gc.perServizio, gc.valuta || '')}`);
  }
  return righe;
}

// Le scelte chiuse di una risposta (#3213): un valore fuori elenco diventa «altro» o il trattino, mai una parola d'altri.
const NOMI_ORIGINE = Object.freeze({
  fermata: 'fermata di chi lavora', rilievo: 'rilievo con domanda della verifica', giri_finiti: 'giri finiti',
  guasto: 'terzo guasto uguale', processo: 'processo passato all\'owner', da_fare: 'da fare', altro: 'altro',
});
const RUOLI = Object.freeze(['new-work', 'fixer', 'verifier', 'secaudit', 'risposta', 'smistamento', 'compito', 'perizia', 'manutentore', 'server', 'sessione']);
const AZIONI = Object.freeze(['riprendi', 'priorita', 'archivia', 'attendi', 'automazione', 'manopola', 'ambito', 'esperimento', 'compito', 'nessuna', 'altro']);
const VERSO_OWNER = Object.freeze({ ...D.TOCCA_OWNER, ...D.NIENTE_MANUTENTORE });
const DA = Object.freeze(['owner', 'chiave', 'sessione']);
const daElenco = (elenco, v, altrimenti = '') => (typeof v === 'string' && elenco.includes(v) ? v : altrimenti);

/**
 * Una risposta di `interventi` ridotta a valori da elenco e numeri: `origine`, `ruolo` (null se non si sa), `consigliata`
 * (true, false o null), `principi` (intero o null), `versoOwner` (perché è arrivata a lui e non al manutentore, #3478).
 * Un server vecchio senza i campi dà null, che si stampa col trattino. PURA.
 */
export function formaRisposta(d) {
  const x = d && typeof d === 'object' ? d : {};
  const intero = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
  return {
    id: /^D-\d{1,7}$/.test(String(x.id)) ? String(x.id) : null,
    tipo: x.tipo === 'da_fare' ? 'da_fare' : 'domanda',
    numero: /^\d{1,7}(\.\d{1,4})?$/.test(String(x.numero)) ? String(x.numero) : null,
    azione: daElenco(AZIONI, x.azione, x.azione ? 'altro' : '') || null,
    da: daElenco(DA, x.da) || null,
    il: Number(x.il) > 0 ? Number(x.il) : null,
    origine: x.origine === undefined ? null : daElenco(Object.keys(NOMI_ORIGINE), x.origine, 'altro'),
    ruolo: daElenco(RUOLI, x.ruolo) || null,
    consigliata: typeof x.consigliata === 'boolean' ? x.consigliata : null,
    principi: intero(x.principi),
    versoOwner: Array.isArray(x.versoOwner) ? x.versoOwner.filter((v) => typeof v === 'string' && Object.hasOwn(VERSO_OWNER, v)) : null,
  };
}

/** Il conto per origine, delle consigliate e di quelle con un principio già nel registro. PURA. */
function contoRisposte(rs) {
  const perOrigine = {};
  for (const d of rs) if (d.origine) perOrigine[d.origine] = (perOrigine[d.origine] || 0) + 1;
  const note = (f) => rs.filter((d) => f(d) !== null);
  const origini = Object.entries(perOrigine).map(([o, n]) => `${NOMI_ORIGINE[o]} ${n}`).join(', ');
  const cons = note((d) => d.consigliata);
  const pri = note((d) => d.principi);
  // La misura di #3478, che deve restare a zero: l'owner ha solo confermato quello che un suo principio diceva già.
  const tutte = rs.filter((d) => d.consigliata !== null && d.principi !== null);
  return `Per origine: ${origini || TRATTINO}. Consigliata scelta: ${cons.length ? `${cons.filter((d) => d.consigliata).length} su ${cons.length}` : TRATTINO}. `
    + `Con un principio già nel registro sul tema: ${pri.length ? `${pri.filter((d) => d.principi > 0).length} su ${pri.length}` : TRATTINO}. `
    + `Consigliata scelta con un principio già scritto (attese che toccavano a me): ${tutte.length ? `${tutte.filter((d) => d.consigliata && d.principi > 0).length} su ${tutte.length}` : TRATTINO}.`;
}

/** `interventi`: cosa ha chiesto, sbloccato o fatto notare l'owner nella finestra. PURA. */
export function righeInterventi(r) {
  const x = r || {};
  const risposte = (Array.isArray(x.risposte) ? x.risposte : []).map(formaRisposta);
  const appr = Array.isArray(x.approvazioni) ? x.approvazioni : [];
  const fb = Array.isArray(x.feedback) ? x.feedback : [];
  const gesti = Array.isArray(x.gesti) ? x.gesti : [];
  const giorno = (ms) => (Number(ms) > 0 ? new Date(Number(ms)).toISOString().slice(0, 10) : TRATTINO);
  const righe = [`Interventi dell'owner negli ultimi ${x.giorni ?? TRATTINO} giorni: ${risposte.length} risposte, ${appr.length} approvazioni di fusione, ${gesti.length} gesti sulle schede, ${fb.length} feedback suoi.`];
  // #3412: il dato che dice se l'elenco chiuso di SPEC-DOMANDE § 3.1 è giusto; un server vecchio non lo manda.
  const conta = (v) => (Number.isInteger(v) && v >= 0 ? v : TRATTINO);
  righe.push(`Risposte automatiche fuori dall'elenco chiuso: ${conta(x.fuoriElenco?.date)}, riaperte da lui: ${conta(x.fuoriElenco?.riaperte)}.`);
  if (gesti.length) {
    righe.push('Gesti sulla scheda di un lavoro (rimanda in correzione, in coda, archivia, fiducia): potevo farlo io?');
    for (const g of gesti) {
      const da = g.da && typeof g.da === 'object' ? [pulito(g.da.stato), pulito(g.da.motivo)].filter(Boolean).join('/') : '';
      righe.push(`- #${pulito(g.numero) || TRATTINO} ${NOMI_GESTO[g.gesto] || pulito(g.gesto)}: ${da || TRATTINO} → ${pulito(g.a) || TRATTINO}, il ${giorno(g.il)}`);
    }
  }
  if (risposte.length) {
    righe.push('Risposte a domande e «da fare» (per ognuna: potevo farlo io? cosa mi mancava?):', contoRisposte(risposte));
    const si = (v) => (v === null ? TRATTINO : v ? 'sì' : 'no');
    for (const d of risposte) {
      righe.push(`- ${d.id || TRATTINO} ${d.tipo === 'da_fare' ? 'da fare' : 'domanda'} su ${d.numero ? `#${d.numero}` : TRATTINO}, azione ${d.azione || TRATTINO}, da ${d.da || TRATTINO}, il ${giorno(d.il)}`
        + `; origine ${d.origine ? NOMI_ORIGINE[d.origine] : TRATTINO}, aperta da ${d.ruolo || TRATTINO}, consigliata ${si(d.consigliata)}, principi già nel registro ${d.principi ?? TRATTINO}`
        + `${d.versoOwner && d.versoOwner.length ? `, arrivata a lui perché: ${d.versoOwner.map((v) => VERSO_OWNER[v]).join(', ')}` : ''}`);
    }
  }
  if (appr.length) righe.push(`Approvazioni di fusione date da lui: ${appr.map((a) => `#${pulito(a.numero)} (${giorno(a.il)})`).join(', ')}`);
  if (fb.length) righe.push(`Feedback scritti da lui: ${fb.map((n) => `#${pulito(n)}`).join(', ')} (leggi <N> per il testo)`);
  if (x.oltre) righe.push(`(letture al tetto di ${x.oltre}: stringi la finestra)`);
  return righe;
}

/** `--giorni` di interventi: un intero da 1 a 31, o null se manca; un valore storto è un errore. PURA. */
export function giorniInterventi(v) {
  if (v === undefined) return { ok: true, giorni: null };
  return /^\d{1,2}$/.test(String(v)) && Number(v) >= 1 && Number(v) <= 31 ? { ok: true, giorni: Number(v) } : { ok: false, motivo: `--giorni: «${String(v).slice(0, 20)}» non è un intero da 1 a 31` };
}
