// I rilievi di una critica col loro numero (quello che le prove del giro portano nel nome), e quali escono dal giro.
// Tutto PURO; prove-tolte.mjs lo riesporta. Regola: routines/roles/_critica-e-livelli.md.

import { NUMERI_NEL_NOME, nomeDi, numeriDelNome } from './casi-delle-prove.mjs';

/**
 * I rilievi di `rilievi` davvero messi da parte: fuori quelli che il giro sta anche correggendo (un 2 col `?` esce in un
 * feedback con la domanda, ma il codice lo cambia questo giro, e la sua prova si toglie verde con quella durevole, #1202).
 * Li riconosce il segno `inCorrezione` o, se manca, il posto `n` fra quelli di `daCorreggere`. Unica regola, per le
 * routine e per la verifica locale. PURA.
 */
export function rilieviMessiDaParte(rilievi, daCorreggere) {
  const numeri = new Set((Array.isArray(daCorreggere) ? daCorreggere : []).map((f) => f && f.n).filter(Number.isInteger));
  return (Array.isArray(rilievi) ? rilievi : [])
    .filter((f) => f && typeof f === 'object' && f.inCorrezione !== true && !(Number.isInteger(f.n) && numeri.has(f.n)));
}

/**
 * Vero se il rilievo esce dal giro in un pass o in una correzione: un esterno (anche il vicino dello stato vecchio), o
 * un interno di livello 1 col `?` senza `!` (un 2 col `?` si corregge con la consigliata, #1202; un `?!` ferma).
 * La sua prova esce PRIMA del verdetto, col commit della critica (#1555; il perché: routines/roles/_critica-e-livelli.md). PURA.
 */
export function esceInOgniEsito(f) {
  const sede = String((f && f.sede) || 'i').toLowerCase();
  if (sede === 'e' || sede === 'v') return true;
  return !!(f && f.decision) && f.irreversibile !== true && Number(f.level) <= 1;
}

/**
 * Vero se la critica ferma di sicuro il lavoro: un interno col `?` di livello 3, o col `!` a ogni livello (#1202,
 * #2339). La domanda non conta: su un rilievo «blocca» non si scrive, la registrazione lo respinge (#1202.2).
 * Copia di decisioneFerma (le ricette fissate non portano src/shared): una sentinella le tiene uguali. PURA.
 */
export function fermaDiSicuro(findings) {
  return (Array.isArray(findings) ? findings : []).some((f) => f && f.decision === true
    && String(f.sede || 'i').toLowerCase() === 'i'
    && (Number(f.level) >= 3 || f.irreversibile === true));
}

/** Il nome della prova senza i numeri `via`: dice che il file non copre più quei rilievi. PURA. */
export function nomeSenza(prova, via) {
  const parti = String(prova).split('/');
  const nome = parti.pop();
  const m = NUMERI_NEL_NOME.exec(nome);
  const giro = /^giro\d+/.exec(nome);
  if (!m || !giro) return '';
  const restano = numeriDelNome(nome).filter((n) => !via.includes(n));
  return [...parti, `${giro[0]}${restano.map((n) => `-r${n}`).join('')}${nome.slice(m[0].length)}`].join('/');
}

/** Il rifiuto della critica con le prove che dovevano uscire prima di lei. PURA. */
export function testoProvePrimaDelVerdetto(fuori, findings) {
  const tutti = Array.isArray(findings) ? findings : [];
  const perche = (n) => (String((tutti[n - 1] || {}).sede || 'i').toLowerCase() === 'e'
    ? `il rilievo ${n} è esterno` : `il rilievo ${n} chiede una decisione e conta al più 1`);
  const r = (l) => l.map((n) => `r${n}`).join(', ');
  const rimedio = (x) => {
    if (x.intera) return 'toglila (`git rm`)';
    const casi = Array.isArray(x.casi) && x.casi.length
      ? `${x.casi.length === 1 ? 'il caso' : 'i casi'} ${x.casi.map((t) => `«${t}»`).join(', ')}`
      : `il caso di ${r(numeriDelNome(x.prova).filter((n) => !(x.restano || []).includes(n)))}`;
    return x.rinomina
      ? `copre anche ${r(x.restano)}, che resta: togli ${casi} e il numero dal nome (\`git mv ${x.prova} ${x.rinomina}\`)`
      : `togli ${casi}`;
  };
  return [
    'critica non registrata: queste prove portano rilievi che escono dal giro in ogni esito, e vanno tolti PRIMA della critica,',
    'nel suo commit: si sanno già, e ogni commit dopo il verdetto è un passo in più che i cancelli devono controllare (#1555).',
    ...fuori.map((x) => `  · ${x.prova}: ${x.numeri.map(perche).join(', ')}; ${rimedio(x)}`),
    'Poi `git add -A && git commit` e registra la stessa critica. Il caso di un rilievo che resta non si tocca.',
  ].join('\n');
}

/** Un nome che sembra numerato ma che numeriDelNome non legge per intero (r0, R3, il numero in coda…). PURA. */
export function nomeNumeratoStorto(percorso) {
  const nome = nomeDi(percorso);
  const m = NUMERI_NEL_NOME.exec(nome);
  return /(?:^|[-_.])r\d+(?=[-_.]|$)/i.test(m ? nome.slice(m[0].length) : nome);
}

/**
 * Ogni rilievo di `parte` col suo posto nella critica (`n`, da 1), ritrovato per livello, sede e testo fra
 * `tutti` (parseFindings della critica). `n` null se non si ritrova. PURA.
 */
export function numeraRilievi(tutti, parte) {
  const chiave = (f) => `${Number(f && f.level)}|${String((f && f.sede) || 'i').toLowerCase()}|${String((f && f.text) || '').trim()}`;
  const liberi = (Array.isArray(tutti) ? tutti : []).map((f, i) => ({ k: chiave(f), n: i + 1 }));
  return (Array.isArray(parte) ? parte : []).filter((f) => f && typeof f === 'object').map((f) => {
    const i = liberi.findIndex((l) => l.k === chiave(f));
    return { ...f, n: i < 0 ? null : liberi.splice(i, 1)[0].n };
  });
}

/** «- r3 [2i] testo»: la riga del rilievo col numero che le sue prove portano nel nome. PURA. */
export function rigaNumerata(f, formatta) {
  const riga = formatta(f);
  return Number.isInteger(f && f.n) ? riga.replace(/^- /, `- r${f.n} `) : riga;
}
