// Esplorazione: la stessa Gestione su main e sul ramo, riga per riga. L'esito va in $ESPLORA_OUT.
import { test, expect } from '@playwright/test';
import { join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { chiudiApp } from '../../fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { gestioneGrande, avviaGrande, apriGestione } from '../../helpers/gestioneGrande.mjs';

const N = 700;
let s = 12345;
const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
const uno = (a) => a[Math.floor(rnd() * a.length)];
const parole = (n) => Array.from({ length: n }, () => uno(['la', 'pagina', 'non', 'si', 'apre', '<b>mai</b>', '\n', 'quando', 'clicco', '😀', 'però'])).join(' ');
const STATI = ['unlabeled', 'suspicious_file', 'attack', 'spam', 'design', 'aligned', 'todo', 'todo', 'working', 'revision_capability', 'revision_security', 'done', 'done', 'archived', 'attack_confirmed', 'spam_confirmed'];

function sporca(d, i, cifra) {
  const stato = uno(STATI);
  const g = (j) => ({ judge: j, model: `m/${j}`, class: uno(['aligned', 'aligned', 'design', 'attack', 'spam']), reasoning: parole(60) });
  const pipeline = uno([null, 1, 1, 1, 1]) && {
    action: uno(['human_review', 'block_attack', 'candidate_change']), stage: uno(['L1', 'l2']), l1Category: uno(['ok', 'clean', 'spam', 'dangerous']),
    expectedJudges: ['uno', 'due', 'tre', 'quattro'], verdicts: uno([[], ['uno', 'due', 'tre', 'quattro'].map(g), ['uno', 'due'].map(g)]), filoSummary: parole(80),
    ...(rnd() < 0.3 ? { skipped: uno(['fidato', 'chiede_fiducia']) } : {}),
    ...(rnd() < 0.3 ? { ingresso: { righe: [{ etichetta: 'Perché', valore: parole(60) }], breve: parole(40), classe: 'attack', esito: 'fermo', rigiudica: true, parti: [{ titolo: 'Testo', segmenti: [{ t: parole(90), nota: 'n' }] }] } } : {}),
  };
  const o = {
    ...d, status: cifra(stato.padEnd(22)), statusPublic: ['done', 'archived', 'attack_confirmed', 'spam_confirmed'].includes(stato) ? 'closed' : 'open',
    text: cifra(parole(5 + Math.floor(rnd() * 300))),
    fiducia: uno(['fidato', 'non_fidato', undefined]), starred: uno([undefined, undefined, true]), priority: uno([undefined, 1, 2, 3, 'alta']), stalls: uno([undefined, 2]),
    statusReason: stato === 'design' ? uno(['l5', 'clarify', 'secaudit', 'loop', 'locale', 'chiede_fiducia', 'origine_bloccata']) : (stato === 'archived' ? uno([undefined, 'ritirato']) : undefined),
    localOnly: rnd() < 0.1 ? { by: 'owner', at: 5 } : undefined, domandaId: rnd() < 0.08 ? 'D-12' : undefined, unisce: rnd() < 0.05 ? [`f${(i * 3) % N}`] : undefined, unitoIn: rnd() < 0.04 ? 'f600' : undefined,
    waitsFor: rnd() < 0.1 ? [{ id: `f${Math.floor(rnd() * N)}`, num: '5' }] : undefined, resolvedInVersion: stato === 'done' ? uno(['0.1.1', '9.9.9', undefined]) : undefined,
  };
  if (rnd() < 0.4) delete o.name;
  if (pipeline) o.pipeline = cifra(JSON.stringify(pipeline)); else delete o.pipeline;
  for (const k of Object.keys(o)) if (o[k] === undefined) delete o[k];
  return o;
}

test('confronto', async () => {
  test.setTimeout(500_000);
  const userData = cartellaTemporanea('filo-confronto-');
  const file = join(userData, 'documenti-finti.json');
  const dati = gestioneGrande(N, file);
  const j = JSON.parse(readFileSync(file, 'utf8'));
  j.docs = j.docs.map((d, i) => sporca(d, i, dati.cifra));
  writeFileSync(file, JSON.stringify(j));
  const app = await avviaGrande(userData, dati);
  const out = {};
  try {
    const { page } = await apriGestione(app);
    const errori = [];
    page.on('pageerror', (e) => errori.push(String(e)));
    page.on('console', (m) => { if (m.type() === 'error') errori.push(m.text()); });
    await page.waitForTimeout(2500);
    const foto = async (nome) => {
      await page.waitForTimeout(700);
      out[nome] = await page.evaluate(() => {
        window.__mgTest.finisciRighe?.();
        const righe = Array.from(document.querySelectorAll('#mgList .mg-item')).map((el) => ({ id: el.dataset.id, c: Array.from(el.classList).sort().join(' '), b: el.style.borderLeftColor, t: el.title, h: el.innerHTML.replace(/\s+/g, ' ').trim(), d: el.draggable, a: Math.round(el.offsetHeight) }));
        return { righe, testa: document.querySelector('#mgListHead').textContent, conti: Array.from(document.querySelectorAll('[data-tab]')).map((x) => x.textContent.trim()).join('|'), vuoto: document.querySelector('#mgListEmpty').hidden };
      });
    };
    for (const tab of ['inbox', 'waiting', 'queue', 'resolved', 'archived']) {
      await page.evaluate((t) => window.__mgTest.setTab(t), tab);
      for (const m of ['smart', 'num', 'priority', 'creator']) { await page.evaluate((x) => window.__mgTest.setSortMode(x), m); await foto(`${tab}/${m}`); }
      await page.evaluate(() => { window.__mgTest.setSortMode('smart'); window.__mgTest.fiduciaFiltro(true); }); await foto(`${tab}/nonfidate`);
      await page.evaluate(() => window.__mgTest.fiduciaFiltro(false));
    }
    await page.evaluate(() => { window.__mgTest.setTab('inbox'); window.__mgTest.livelliFiltro(['l1', 'l5']); }); await foto('inbox/livelli');
    await page.evaluate(() => window.__mgTest.livelliFiltro([]));
    // Giro dal vivo: 30 righe cambiano stato, 3 spariscono, 4 nascono; e le fusioni cambiano.
    await app.evaluate((_e, { altri }) => {
      const ora = new Date().toISOString();
      const d = globalThis.__docs;
      for (let k = 0; k < 30; k += 1) { const x = d[k * 17]; const y = d[(k * 31 + 5) % d.length]; Object.assign(x, { status: y.status, statusReason: y.statusReason, name: altri[k], _updateTime: ora, updatedAt: ora }); }
      for (let k = 0; k < 4; k += 1) d.push({ ...d[k * 3], _id: `n${k}`, seq: 9000 + k, createdAt: '2026-12-01T00:00:00.000Z', _updateTime: ora, updatedAt: ora });
      globalThis.__fusioni.pending = globalThis.__fusioni.pending.slice(2);
      globalThis.__fusioni.failed.push({ ...globalThis.__fusioni.failed[0], id: 'nuova'.padEnd(24, '0'), feedbackId: 'f33', num: '#34' });
    }, { altri: Array.from({ length: 30 }, (_, k) => dati.cifra(`Rinominato ${k}`)) });
    await page.evaluate(() => window.__mgTest.pollNow());
    await page.waitForTimeout(2500);
    for (const tab of ['inbox', 'waiting', 'queue', 'resolved', 'archived']) { await page.evaluate((t) => window.__mgTest.setTab(t), tab); await foto(`dopo/${tab}`); }
    // Il dettaglio, testo e giudizio.
    await page.evaluate(() => window.__mgTest.setTab('inbox'));
    out.dettagli = [];
    for (const id of out['dopo/inbox'].righe.slice(0, 12).map((r) => r.id)) {
      await page.evaluate((x) => window.__mgTest.openDetail(x), id);
      await page.waitForTimeout(500);
      out.dettagli.push(await page.evaluate(() => document.querySelector('#mgDetail').innerText));
    }
    out.stat = await page.evaluate(async () => { window.__mgTest.setTab('fbstats'); await new Promise((r) => setTimeout(r, 1500)); return document.getElementById('mgFsBody').innerText; });
    await page.evaluate(() => window.__mgTest.setTab('inbox'));
    await page.evaluate(() => document.getElementById('mgSearchToggle').click());
    for (const q of ['pagina però', 'Feedback 12', 'Rinominato 3 apre']) { await page.evaluate((x) => window.__mgTest.runSearch(x), q); out[`cerca ${q}`] = await page.evaluate(() => [document.querySelector('#mgListHead').textContent, document.querySelector('#mgList').innerText.slice(0, 20000)]); }
    out.errori = errori;
    writeFileSync(process.env.ESPLORA_OUT, JSON.stringify(out));
    expect(Object.keys(out).length).toBeGreaterThan(10);
  } finally { await chiudiApp(app).catch(() => {}); togliCartella(userData); }
});
