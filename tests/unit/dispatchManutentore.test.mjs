// Il ruolo `manutentore`: la sessione che il pacemaker accende per lui riceve un biglietto senza feedback; dispatch lo sa
// eseguire, gli dà il suo ruolo e il contesto piccolo del server.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { scaricaPayload } from '../../scripts/lib/consegna-file.mjs';
import { checkEnvelope, buildPayload, serverCtx, readRoleInstructions } from '../../scripts/dispatch.mjs';
import { normalizeRole } from '../../scripts/lib/routine-role.mjs';

const CONTESTO = {
  motivo: 'mattino', stato: { ordine: [], segnali: [] }, taccuino: { testo: 'criterio', versione: 2 },
  schede: [{ num: '812', priorita: 3 }], endpoint: 'routineManutentore',
};

test('la busta del manutentore non ha un feedback, ma deve avere il suo contesto', () => {
  assert.equal(checkEnvelope({ role: 'manutentore', payload: { manutentore: CONTESTO } }), null);
  assert.match(checkEnvelope({ role: 'manutentore', payload: {} }), /manutentore senza il suo contesto/);
  assert.equal(normalizeRole('manutentore'), 'manutentore');
});

test('il payload è il contesto piccolo com\'è, col motivo dell\'accensione come caso', () => {
  const ctx = serverCtx({ role: 'manutentore' }, { payload: { manutentore: CONTESTO } });
  const p = buildPayload({ role: 'manutentore' }, ctx);
  assert.equal(p.case, 'mattino');
  assert.deepEqual(p.taccuino, CONTESTO.taccuino);
  assert.deepEqual(p.schede, CONTESTO.schede);
});

// Una fila come quella del 22/12: 189 lavori, più di metà solo in coda dietro ai posti.
function statoDi189() {
  const lavori = [];
  const metti = (quanti, campi) => {
    for (let k = 0; k < quanti; k += 1) {
      const i = lavori.length;
      lavori.push({ numero: String(3000 + i), priorita: 2, filaDal: '2026-12-10T10:11:12.345Z', davanti: i, giorni: i / 10, ...campi(i) });
    }
  };
  metti(3, () => ({ priorita: 3, parte: true }));
  metti(1, () => ({ priorita: 3, partito: true }));
  metti(1, () => ({ priorita: 3, perche: 'posti finiti' }));
  metti(20, () => ({ partito: true }));
  metti(2, () => ({ partito: true, perche: 'da controllare che serva ancora (tornato da un’approvazione): sblocca se serve, archivia se è superato' }));
  metti(4, () => ({ parte: true }));
  metti(22, (i) => ({ perche: `file occupati da #${3005 + (i % 5)} (src/main/services/handlers/cose.js)`, ...(i === 31 ? { prenota: true } : {}) }));
  metti(18, (i) => ({ perche: `attesa di #${3100 + i}` }));
  metti(15, () => ({ perche: 'fermo: guasto' }));
  metti(103, () => ({ perche: 'posti finiti' }));
  const motivi = ['è pronto, ma gli account sono in pausa', 'è pronto, ma il parallelismo del manutentore è pieno'];
  return {
    ok: true, ordine: [], segnali: [],
    fila: { accesa: true, tetto: 200, inFila: 184, emergenze: 5, posti: 0, lavori, incagliati: [{ numero: '3006', ore: 16, dietro: ['3032'] }], fermi: [{ numero: '12', su: 'domanda D-9' }] },
    attese: { atMs: 5, oltre: 2, generale: '', voci: lavori.slice(0, 110).map((l, i) => ({ numero: l.numero, motivo: i === 50 ? 'aspetta #7' : motivi[i % 2] })) },
    // Il resto dello stato vero, circa 8.700 caratteri: pause, voci, avvii.
    avvii: Array.from({ length: 87 }, (_, i) => ({ voce: `v${i}`, storia: 'x'.repeat(76) })),
  };
}

test('#3506: all\'accensione la fila di 189 lavori porta chi dice qualcosa, e il resto è un numero col suo comando', (t) => {
  const base = cartellaTemporanea('filo-manutentore-test-');
  t.after(() => togliCartella(base));
  const st = statoDi189();
  assert.equal(st.fila.lavori.length, 189);
  const contesto = { ...CONTESTO, stato: st };
  const pieno = buildPayload({ role: 'manutentore' }, serverCtx({ role: 'manutentore' }, { payload: { manutentore: contesto } }));
  assert.equal(st.fila.lavori.length, 189, 'il contesto arrivato non si tocca');
  const p = scaricaPayload(pieno, { root: base, base });
  const testo = readFileSync(p.fileEsterni.stato, 'utf8');
  assert.ok(testo.length < 20000, `${testo.length} caratteri`);
  const { fila, attese } = JSON.parse(testo);
  const attesi = st.fila.lavori.filter((l) => l.priorita === 3 || l.numero === '3006' || l.parte || (l.perche && l.perche !== 'posti finiti'));
  assert.deepEqual(fila.lavori, attesi, 'le 3, chi parte, i fermi, le attese, i file occupati e l\'incagliato, nell\'ordine');
  assert.deepEqual(fila.fuoriDallElenco, { quanti: 103, perche: 'posti finiti', tutti: 'npm run manutentore -- stato --fila' });
  assert.equal(fila.partiti.length, 19, 'i partiti restano per numero: stato --fila non li elenca');
  assert.equal(fila.lavori.length + fila.partiti.length + fila.fuoriDallElenco.quanti, 189, 'nessuno sparisce');
  assert.deepEqual([fila.incagliati, fila.fermi, fila.inFila], [st.fila.incagliati, st.fila.fermi, 184]);
  assert.equal(attese.voci.length, 3, 'una voce per motivo');
  assert.deepEqual(attese.voci.find((v) => v.motivo === 'aspetta #7').numeri, ['3050']);
  assert.deepEqual(attese.voci.flatMap((v) => v.numeri).sort(), st.attese.voci.map((v) => v.numero).sort());
  assert.deepEqual([attese.atMs, attese.oltre], [5, 2]);
});

test('#3506: una fila corta, illeggibile, assente o con un motivo nuovo arriva com\'è', () => {
  const stato = (st) => buildPayload({ role: 'manutentore' }, { manutentore: { motivo: 'battito', stato: st } }).stato;
  for (const st of [{}, { fila: { errore: 'timeout' }, attese: null }, { fila: { accesa: true, lavori: [] }, attese: { voci: [], generale: 'x' } },
    { fila: { lavori: [{ numero: '1', priorita: 2, perche: 'posti esauriti' }] } }]) assert.deepEqual(stato(st), st);
  assert.equal('stato' in buildPayload({ role: 'manutentore' }, { manutentore: { motivo: 'battito' } }), false);
});

test('#4059: le istruzioni stanno in una pagina, senza il contratto dei worker né numeri da cui far dipendere una mossa', () => {
  const t = readRoleInstructions('manutentore');
  assert.match(t, /^# Ruolo: manutentore/);
  assert.doesNotMatch(t, /Contratto comune dei worker/);
  const parole = t.split(/\s+/).filter(Boolean).length;
  // Il danno che evita: un ruolo che cresce a ogni richiesta, riletto a ogni turno. 800 prima di «Ha senso?» (#4305).
  assert.ok(parole > 300 && parole < 1100, `${parole} parole`);
  // «Uscita 0» e le priorità sono nomi, non soglie: il passo che le spiega ha scelto l'owner (#4317).
  assert.deepEqual(t.replace(/uscita 0|priorità\s+3|La priorità la scegli\s[\s\S]*?nel dubbio, 2\./g, '').match(/(?<![\w-])\d+/g), null);
});

test('#4059: le fusioni aprono il fascicolo, prima dello stato, e un server che non le manda non rompe la consegna', () => {
  const fusioni = { pronti: 40, fusi: { ultime6Ore: 2, ultime24Ore: 9 }, primo: { num: '#3700', minuti: 300 } };
  const p = buildPayload({ role: 'manutentore' }, { manutentore: { ...CONTESTO, stato: { ordine: [], fusioni } } });
  assert.deepEqual([Object.keys(p).slice(0, 2), p.fusioni, p.stato], [['case', 'fusioni'], fusioni, { ordine: [] }]);
  assert.equal('fusioni' in buildPayload({ role: 'manutentore' }, { manutentore: CONTESTO }), false);
});
