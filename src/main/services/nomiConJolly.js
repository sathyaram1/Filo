// I nomi di file scritti in un comando, coi jolly e coi pezzi che si sanno solo eseguendolo: per cosaNomina.js, che li legge
// dal comando, e codiciNeiFile.js, che li trova sul disco. Prove: tests/unit/usciteDopoUnCodice.test.mjs.

const path = require('node:path');

// Un pezzo di testo che si sa solo eseguendo il comando: `$(…)`, una variabile. Vale come un jolly.
const CALCOLATO = '\uE000';

const dentro = (cartella, file, maiuscole) => {
  const [a, b] = maiuscole ? [cartella.toLowerCase(), file.toLowerCase()] : [cartella, file];
  return a === b || b.startsWith(/[\\/]$/.test(a) ? a : `${a}${path.sep}`);
};

// `nome`, coi suoi jolly, può essere `vero`? Il tempo non cresce coi jolly, come farebbe un'espressione regolare.
function combacia(nome, vero) {
  const n = [...nome.replace(/\[[^\]]*\]/g, '?')];
  const v = [...vero];
  let i = 0;
  let stella = -1;
  let ripresa = 0;
  for (let j = 0; j < v.length;) {
    if (n[i] === '*' || n[i] === CALCOLATO) {
      stella = i;
      ripresa = j;
      i += 1;
    } else if (i < n.length && (n[i] === '?' || n[i] === v[j])) {
      i += 1;
      j += 1;
    } else if (stella >= 0) {
      i = stella + 1;
      ripresa += 1;
      j = ripresa;
    } else return false;
  }
  return n.slice(i).every((x) => x === '*' || x === CALCOLATO);
}

module.exports = { CALCOLATO, dentro, combacia };
