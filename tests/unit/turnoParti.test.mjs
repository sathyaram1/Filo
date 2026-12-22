// Il turno della chat diviso in pezzi (#3520): si parlano con T, lo stato del turno. Un nome che nessuno ci ha messo, o
// uno che cambia a turno in corso estratto in una costante, non dà errore: il turno va avanti con un valore vecchio o
// vuoto. Qui si legge dal codice.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileDelTurno, pezzoDelTurno } from '../helpers/sorgenteTurno.mjs';
import { percorsiDiHandlers } from '../helpers/sorgenteHandlers.mjs';

const senzaCommenti = (t) => t.split('\n').filter((r) => !/^\s*\/\//.test(r)).map((r) => r.replace(/\s\/\/ .*$/, '')).join('\n');
const nomi = (blocco) => blocco.replace(/\{[^{}]*\}/g, '').split(',').map((x) => x.trim().split(':')[0].trim()).filter((x) => /^[A-Za-z]\w*$/.test(x));
const SORGENTI = new Map(fileDelTurno().map((f) => [f, senzaCommenti(pezzoDelTurno(f))]));

const estratti = (src) => [...src.matchAll(/(?:const|let) \{([^=]*?)\} = T;/g)].flatMap((m) => nomi(m[1]));
const scritti = (src) => [...src.matchAll(/\bT\.(\w+) = /g)].map((m) => m[1]);
const messi = (src) => [...src.matchAll(/Object\.assign\(T, \{([\s\S]*?)\}\);/g), ...src.matchAll(/const T = \{([\s\S]*?)\n {2}\};/g)]
  .flatMap((m) => nomi(m[1]));

// Quello che ogni pezzo trova su T: ciò che c'è alla partenza del pezzo, nell'ordine in cui turnoChat.js li chiama.
test('#3520 — ogni nome che un pezzo del turno estrae da T ce l\'ha messo chi viene prima', () => {
  assert.ok(SORGENTI.size >= 7, [...SORGENTI.keys()].join(', '));
  const chat = SORGENTI.get('turnoChat.js');
  const passi = ['preparaContesto', 'componiRichiesta', 'misuraFinestra', 'eseguiGiri', 'chiudiTurno'];
  const pezzoDi = (fn) => [...SORGENTI].find(([, s]) => new RegExp(`function ${fn}\\(T\\)`).test(s));
  const suT = new Set();
  let visti = 0;
  let da = 0;
  for (const fn of passi) {
    const a = chat.indexOf(`${fn}(T);`);
    assert.ok(a > da, `turnoChat.js non chiama ${fn} al suo posto`);
    const prima = chat.slice(da, a);
    for (const n of [...messi(prima), ...scritti(prima)]) suT.add(n);
    da = a;
    const [file, src] = pezzoDi(fn);
    const presi = [...estratti(src), ...[...src.matchAll(/let \{ (\w+) \} = T;/g)].map((m) => m[1])];
    visti += presi.length;
    assert.ok(presi.length > 5, `${file}: non trovo più cosa estrae da T`);
    // archiviaGiaFatto e giudicaCollegamenti girano anche a turno in corso: leggono da T ciò che i pezzi prima ci hanno messo.
    assert.deepEqual(presi.filter((n) => !suT.has(n)), [], `${file} estrae da T nomi che nessuno ci ha messo`);
    for (const n of [...messi(src), ...scritti(src)]) suT.add(n);
  }
  assert.ok(visti > 80, `nomi estratti: ${visti}`);
  for (const [file, src] of SORGENTI) {
    const letti = [...src.matchAll(/\bT\.(\w+)/g)].map((m) => m[1]);
    assert.deepEqual([...new Set(letti)].filter((n) => !suT.has(n)), [], `${file} legge da T nomi che nessuno ci ha messo`);
  }
});

test('#3520 — un nome che cambia durante i giri non si estrae da T prima che i giri finiscano', () => {
  // Chi scrive su T mentre i giri vanno avanti: la richiesta (che si ricompone), la finestra, il giro e la diretta.
  const cambiano = new Set(['turnoRichiesta.js', 'turnoFinestra.js', 'turnoGiro.js', 'turnoChat.js'].flatMap((f) => scritti(SORGENTI.get(f))));
  // I tassi del giorno si leggono una volta, prima dei giri.
  cambiano.delete('cambiStimati');
  for (const n of ['filo', 'tettiChat', 'nascostiDellaChat', 'paroleUtente', 'richiesta', 'domandaDiAdesso', 'numeriScritti', 'scrittoNelGiro', 'ultimaStima', 'r']) {
    assert.ok(cambiano.has(n), `${n} non risulta più fra i nomi che cambiano: la sentinella non legge più le sue fonti`);
  }
  for (const f of ['turnoContesto.js', 'turnoRichiesta.js', 'turnoFinestra.js', 'turnoGiro.js']) {
    assert.deepEqual(estratti(SORGENTI.get(f)).filter((n) => cambiano.has(n)), [], `${f} si tiene un valore che poi cambia: va letto come T.nome`);
  }
});

test('#3520 — chi legge il sorgente di handlers.js per intero trova anche ogni pezzo del turno', () => {
  const letti = percorsiDiHandlers();
  assert.deepEqual(fileDelTurno().filter((f) => !letti.includes(`src/main/services/${f}`)), []);
});

test('#3520 — nessun file del turno supera le 1.000 righe', () => {
  for (const f of fileDelTurno()) {
    const righe = pezzoDelTurno(f).split('\n').length;
    assert.ok(righe <= 1000, `${f}: ${righe} righe`);
  }
});
