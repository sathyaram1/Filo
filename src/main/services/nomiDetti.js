// Il dispositivo o la rete che l'utente nomina a parole: maiuscole, accenti, spazi e qualche errore di battitura non
// contano. Logica pura: non legge il sistema e non scrive impostazioni (comandiSistema.js). Regole:
// tests/unit/comandiSistema.test.mjs.
'use strict';

const { piega } = require('./dispositiviVicini');

function distanza(a, b) {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  let prima = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const riga = [i];
    for (let j = 1; j <= n; j++) {
      riga[j] = Math.min(prima[j] + 1, riga[j - 1] + 1, prima[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prima = riga;
  }
  return prima[n];
}

// Le parole che si dicono intorno al nome («le cuffie Sony», «la rete di casa»): nel nome non ci sono quasi mai.
const CONTORNO = new Set(['il', 'lo', 'la', 'i', 'gli', 'le', 'l', 'un', 'uno', 'una', 'di', 'del', 'dello', 'della',
  'dei', 'degli', 'delle', 'd', 'a', 'al', 'allo', 'alla', 'ai', 'agli', 'alle', 'da', 'dal', 'dalla', 'in', 'nel',
  'nella', 'dell', 'all', 'dall', 'nell', 'sull', 'con', 'col', 'su', 'sul', 'sulla', 'per', 'mio', 'mia', 'miei', 'mie',
  'rete', 'wifi', 'wi', 'fi']);

// { scelto } se un nome solo corrisponde; { candidati } se più d'uno; {} se nessuno.
function scegliNome(chiesto, nomi) {
  const elenco = [...new Set((nomi || []).filter((n) => typeof n === 'string' && n))];
  const esatto = elenco.filter((n) => n === chiesto);
  if (esatto.length === 1) return { scelto: esatto[0] };
  const c = piega(chiesto);
  if (!c) return {};
  const parole = c.split(' ');
  const essenziali = parole.filter((w) => !CONTORNO.has(w));
  const nucleo = essenziali.length ? essenziali.join(' ') : c;
  const uguali = elenco.filter((n) => piega(n) === c || piega(n) === nucleo);
  if (uguali.length === 1) return { scelto: uguali[0] };
  if (uguali.length > 1) return { candidati: uguali };
  const cercate = nucleo.split(' ');
  // Ogni parola detta sta nel nome, oppure il nome intero sta fra le parole dette.
  const dentro = elenco.filter((n) => {
    const p = piega(n);
    const pw = p.split(' ');
    return p.includes(c) || cercate.every((w) => pw.some((x) => x.startsWith(w)))
      || (pw.some((w) => !CONTORNO.has(w)) && pw.every((w) => parole.includes(w)));
  });
  if (dentro.length === 1) return { scelto: dentro[0] };
  if (dentro.length > 1) return { candidati: dentro };
  const tolleranza = nucleo.length <= 4 ? 1 : 2;
  const vicini = elenco.map((n) => ({ n, d: Math.min(distanza(piega(n), c), distanza(piega(n), nucleo)) })).filter((x) => x.d <= tolleranza);
  if (!vicini.length) return {};
  const migliore = Math.min(...vicini.map((x) => x.d));
  const primi = vicini.filter((x) => x.d === migliore).map((x) => x.n);
  return primi.length === 1 ? { scelto: primi[0] } : { candidati: primi };
}

// Il dispositivo detto a parole: prima fra i nomi che la home mostra (unici), poi fra i nomi veri; due con lo stesso
// nome vero sono ambigui e tornano coi nomi mostrati, che li distinguono. { d } o { candidati }.
function scegliDispositivo(chiesto, elenco) {
  const mostrato = (x) => x.mostrato || x.nome;
  const s = scegliNome(chiesto, elenco.map(mostrato));
  if (s.scelto) return { d: elenco.find((x) => mostrato(x) === s.scelto) };
  const v = scegliNome(chiesto, elenco.map((x) => x.nome));
  if (v.scelto) {
    const stessi = elenco.filter((x) => x.nome === v.scelto);
    return stessi.length === 1 ? { d: stessi[0] } : { candidati: stessi.map(mostrato) };
  }
  return { candidati: s.candidati || (v.candidati ? elenco.filter((x) => v.candidati.includes(x.nome)).map(mostrato) : null) };
}

module.exports = { piega, scegliNome, scegliDispositivo, CONTORNO };
