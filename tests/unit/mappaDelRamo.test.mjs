// La mappa prova → file letta da GitHub (#2502 giro 2), con un `gh` finto: se un passo si rompe finish:check torna alla
// scelta per area con una riga sola, il problema da cui la segnalazione è partita.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { leggiMappa } from '../../scripts/lib/mappaDelRamo.mjs';
import { righeDellaMappa } from '../../scripts/lib/mappaProve.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const MAPPA = { versione: 1, commit: 'abc', corsa: '', prove: [{ spec: 'tests/a.spec.mjs', ms: 5 }], insiemi: [[0]], file: { 'src/x.js': { carico: 0, funzioni: [[1, 3, 0]] } }, senzaProva: 0 };
const registro = (m) => ['2026-12-01T00:00:00.0000000Z altro', ...righeDellaMappa(m).map((r) => `2026-12-01T00:00:01.0000000Z ${r}`), 'fine'].join('\n');

/** Un clone col remoto su GitHub, e un `gh` che risponde per percorso e conta le chiamate. */
function scena({ corse, lavori = {}, registri = {} }) {
  const root = cartellaTemporanea('mappa-ramo-');
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/uno/due.git'], { cwd: root });
  const chiamate = [];
  const gh = (args) => {
    const via = args[1];
    chiamate.push(via);
    let m;
    if (/^repos\/uno\/due\/actions\/workflows\/suite\.yml\/runs\?/.test(via)) return JSON.stringify(corse);
    if ((m = via.match(/^repos\/uno\/due\/actions\/runs\/(\d+)\/jobs/))) return JSON.stringify(lavori[m[1]] || []);
    if ((m = via.match(/^repos\/uno\/due\/actions\/jobs\/(\d+)\/logs$/)) && registri[m[1]] !== undefined) return registri[m[1]];
    throw new Error(`404 ${via}`);
  };
  return { root, copie: join(root, 'copie'), gh, chiamate };
}
const verdetto = (id, status = 'completed') => [{ id: id * 10 + 1, name: 'suite (1)', status: 'completed' }, { id: id * 10, name: 'verdetto', status }];

test('l\'ultima corsa arrivata in fondo che ha una mappa: le annullate si saltano, il lavoro si trova per nome', () => {
  const s = scena({
    corse: [{ id: 9, conclusion: 'cancelled' }, { id: 8, conclusion: 'failure' }, { id: 7, conclusion: 'success' }, { id: 6, conclusion: 'success' }],
    lavori: { 8: verdetto(8), 7: verdetto(7), 6: verdetto(6) },
    registri: { 80: 'la mappa qui non è nata', 81: 'suite', 70: registro(MAPPA), 60: registro({ ...MAPPA, commit: 'vecchia' }) },
  });
  try {
    const letta = leggiMappa(s);
    assert.deepEqual(letta, { mappa: MAPPA, fonte: 'corsa 7' });
    assert.ok(!s.chiamate.some((c) => c.includes('/runs/9/')), 'una corsa annullata non ha un verdetto');
    // La seconda domanda chiede solo l'elenco: la mappa è conservata, e la corsa senza non si riscarica.
    const prima = s.chiamate.length;
    assert.deepEqual(leggiMappa(s), { mappa: MAPPA, fonte: 'corsa 7' });
    assert.equal(s.chiamate.length, prima + 1);
    assert.deepEqual(readdirSync(s.copie).sort(), ['7.json', '8.senza']);
  } finally { togliCartella(s.root); }
});

test('una corsa chiesta per numero, e un verdetto non ancora finito che non si ricorda come senza mappa', () => {
  const s = scena({ corse: [], lavori: { 5: verdetto(5, 'in_progress'), 4: verdetto(4) }, registri: { 50: '', 40: registro(MAPPA) } });
  try {
    assert.deepEqual(leggiMappa({ ...s, corsa: '4' }).mappa, MAPPA);
    assert.match(leggiMappa({ ...s, corsa: '5' }).errore, /la corsa 5 non ha una mappa/);
    assert.deepEqual(readdirSync(s.copie), ['4.json']);
  } finally { togliCartella(s.root); }
});

test('senza GitHub, senza corse o senza remoto torna un motivo, non un\'eccezione', () => {
  const s = scena({ corse: [] });
  try {
    assert.match(leggiMappa(s).errore, /nessuna delle ultime 0 corse/);
    assert.match(leggiMappa({ ...s, gh: () => { throw Object.assign(new Error('x'), { stderr: 'gh: Not Found\naltro' }); } }).errore, /non si leggono: gh: Not Found$/);
    execFileSync('git', ['remote', 'remove', 'origin'], { cwd: s.root });
    assert.match(leggiMappa(s).errore, /origin non è su GitHub/);
  } finally { togliCartella(s.root); }
});

test('la mappa si legge anche da un file, JSON o registro', () => {
  const dir = cartellaTemporanea('mappa-file-');
  try {
    writeFileSync(join(dir, 'm.json'), JSON.stringify(MAPPA));
    writeFileSync(join(dir, 'registro.txt'), registro(MAPPA));
    assert.deepEqual(leggiMappa({ file: join(dir, 'm.json') }).mappa, MAPPA);
    assert.deepEqual(leggiMappa({ file: join(dir, 'registro.txt') }).mappa, MAPPA);
    assert.match(leggiMappa({ file: join(dir, 'manca.json') }).errore, /non leggo/);
  } finally { togliCartella(dir); }
});
