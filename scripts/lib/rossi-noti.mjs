// La forma delle voci di tests/rossi-noti.json, in un posto solo: le due metà (`specs`, la macchina di chi sviluppa, e
// `contenitore.specs`) accettano la stessa voce, { spec, caso, perche, feedback } (#1323). Non giudica le corse: il
// confronto coi rossi della suite sta in suite-verdict. Regole: tests/unit/rossiNotiForma.test.mjs.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FORMA ='{ "spec": "tests/nome", "caso": "titolo del test", "perche": "…", "feedback": "#numero" }';

/** Il nome dello spec di una voce («tests/nome», senza estensione), o '' se la voce non ne ha uno. PURA. */
export function nomeDellaVoce(v) {
  const grezzo = typeof v === 'string' ? v : (v && typeof v === 'object' && typeof v.spec === 'string' ? v.spec : '');
  return grezzo.trim().replace(/\\+/g, '/').replace(/\.spec\.mjs$/, '');
}

/** I nomi degli spec di un elenco; una voce senza nome non spegne niente, e la sentinella la segnala. PURA. */
export function specDellElenco(lista) {
  return (Array.isArray(lista) ? lista : []).map(nomeDellaVoce).filter(Boolean);
}

/** Gli spec rossi anche su main sulla macchina di chi sviluppa (la metà `specs`); [] se il file non si legge. */
export function readKnownRed(root) {
  try {
    return specDellElenco(JSON.parse(readFileSync(resolve(root, 'tests', 'rossi-noti.json'), 'utf8')).specs);
  } catch (_) { return []; }
}

/**
 * Divide gli spec da lanciare fra quelli che DEVONO essere verdi e i rossi noti di questa macchina (#563): questi si
 * lanciano e si mostrano ma non fermano la pubblicazione. finish lancia per file, quindi una voce col `caso` toglie dal
 * blocco lo spec intero. PURA.
 */
export function splitKnownRed(specs, known) {
  const set = new Set(specDellElenco(known));
  const blocking = [];
  const informative = [];
  for (const s of specs || []) (set.has(s) ? informative : blocking).push(s);
  return { blocking, informative };
}

/**
 * Cosa non va nelle voci del file, una frase per voce; [] se va tutto. La forma si controlla PRIMA dell'esistenza dello
 * spec: una voce scritta male deve dire che è la forma, non mandare a cercare uno spec cancellato. Nella metà della
 * macchina di chi sviluppa vale anche il nome nudo, col motivo in `specsMotivi`; nel contenitore `caso` è obbligatorio,
 * perché suite-verdict spegne il caso e non lo spec. `esiste(nome)` dice se lo spec c'è. PURA.
 */
export function erroriDelleVoci(j, { esiste = () => true } = {}) {
  const errori = [];
  const motivi = Array.isArray(j?.specsMotivi) ? j.specsMotivi : null;
  const elenchi = [
    { dove: 'specs', lista: j?.specs, nudoAmmesso: true, casoObbligatorio: false },
    { dove: 'contenitore.specs', lista: j?.contenitore?.specs, nudoAmmesso: false, casoObbligatorio: true },
  ];
  for (const { dove, lista, nudoAmmesso, casoObbligatorio } of elenchi) {
    if (!Array.isArray(lista)) { errori.push(`rossi-noti.json deve avere l'elenco \`${dove}\` (anche vuoto)`); continue; }
    lista.forEach((v, i) => {
      const qui = `${dove}[${i}]`;
      const nome = nomeDellaVoce(v);
      if (typeof v === 'string') {
        if (!nome) { errori.push(`${qui}: voce vuota, toglila`); return; }
        if (!nudoAmmesso) { errori.push(`${qui} («${nome}»): qui la voce va scritta intera, ${FORMA}`); return; }
        const m = (motivi || []).find((x) => nomeDellaVoce(x) === nome);
        if (!m || !(String(m.perche || '').length > 20)) errori.push(`${qui} («${nome}»): manca il motivo in specsMotivi, o scrivi la voce intera, ${FORMA}`);
        else if (!/#\d+/.test(String(m.feedback || ''))) errori.push(`${qui} («${nome}»): manca in specsMotivi il feedback che la farà togliere`);
      } else if (!v || typeof v !== 'object' || Array.isArray(v)) {
        errori.push(`${qui}: la voce è scritta in una forma che l'elenco non legge (${JSON.stringify(v)}): va scritta ${FORMA}`);
        return;
      } else {
        if (!nome) { errori.push(`${qui}: manca \`spec\`, il nome dello spec senza estensione: la voce va scritta ${FORMA}`); return; }
        const casi = v.caso === undefined ? [] : (Array.isArray(v.caso) ? v.caso : [v.caso]);
        if ((casoObbligatorio || v.caso !== undefined) && !(casi.length && casi.every((c) => typeof c === 'string' && c.length > 3))) {
          errori.push(`${qui} («${nome}»): manca il caso preciso che è rosso (il titolo del test, o un elenco di titoli)`);
        }
        if (!(String(v.perche || '').length > 20)) errori.push(`${qui} («${nome}»): manca il motivo (\`perche\`), e senza motivo non si toglierà mai`);
        if (!/#\d+/.test(String(v.feedback || ''))) errori.push(`${qui} («${nome}»): manca il feedback che la farà togliere (\`feedback\`, col #numero)`);
      }
      if (!esiste(nome)) errori.push(`${qui}: lo spec ${nome}.spec.mjs non esiste più: togli la voce`);
    });
  }
  if (!motivi) errori.push('rossi-noti.json deve avere `specsMotivi` (anche vuoto)');
  else {
    const nudi = new Set((Array.isArray(j?.specs) ? j.specs : []).filter((v) => typeof v === 'string').map(nomeDellaVoce));
    for (const m of motivi) {
      if (!nudi.has(nomeDellaVoce(m))) errori.push(`specsMotivi: «${nomeDellaVoce(m) || JSON.stringify(m)}» è un motivo senza voce a nome nudo in specs, toglilo`);
    }
  }
  return errori;
}
