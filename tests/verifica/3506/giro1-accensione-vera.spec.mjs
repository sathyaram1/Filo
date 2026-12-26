// Giro 1 di #3506: dispatch vero, col biglietto e contro un server finto, come lo lancia una sessione. Si legge quello
// che la sessione legge: la stampa e i file della consegna. Prove di chi ha lavorato: tests/unit/dispatchManutentore.test.mjs.
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';
import { righeFila } from '../../../scripts/lib/fila-stato.mjs';
import { jsonPerFile } from '../../../scripts/lib/consegna-file.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

async function giro(lavoro) {
  const srv = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      if (req.url.endsWith('/routineWork')) res.end(JSON.stringify(lavoro));
      else if (req.url.includes('config')) res.end(JSON.stringify({ fields: { enabled: { booleanValue: true } } }));
      else res.end(JSON.stringify({ ok: true }));
    });
  });
  await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
  const casa = cartellaTemporanea('filo-3506-');
  try {
    mkdirSync(resolve(casa, '.claude'), { recursive: true });
    cpSync(resolve(REPO, 'routines', 'roles'), resolve(casa, 'routines', 'roles'), { recursive: true });
    const git = (args) => execFileSync('git', args, { cwd: casa, stdio: 'ignore' });
    execFileSync('git', ['init', '-q', '--bare', resolve(casa, 'altrove.git')]);
    git(['init', '-q', '-b', 'main']);
    git(['config', 'user.email', 't@t']); git(['config', 'user.name', 't']);
    writeFileSync(resolve(casa, '.gitignore'), '.claude/\nstato/\naltrove.git/\n', 'utf8');
    git(['add', '-A']); git(['commit', '-qm', 'init']);
    git(['remote', 'add', 'origin', resolve(casa, 'altrove.git')]); git(['push', '-q', '-u', 'origin', 'main']);
    const url = `http://127.0.0.1:${srv.address().port}`;
    const { so, se } = await new Promise((fatto) => {
      const p = spawn(process.execPath, [resolve(REPO, 'scripts', 'dispatch.mjs'), '--ticket', 'biglietto-di-prova'], {
        cwd: casa,
        env: {
          ...process.env, FILO_ROUTINE_API: url, FILO_ROUTINE_CONFIG_URL: `${url}/config`, FILO_REPO_ROOT: casa, FILO_TOOLS_ROOT: casa,
          FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'), FILO_ROUTINES_ENABLED: '1', FILO_FEEDBACK_PRIVKEY: '', FILO_NO_BEAT: '1',
        },
      });
      let so = ''; let se = '';
      p.stdout.on('data', (c) => { so += c; });
      p.stderr.on('data', (c) => { se += c; });
      p.on('close', () => fatto({ so, se }));
    });
    const i = so.indexOf('{');
    expect(i, se).toBeGreaterThanOrEqual(0);
    const json = JSON.parse(so.slice(i, so.lastIndexOf('}') + 1));
    const file = Object.fromEntries(Object.entries(json.payload.fileEsterni || {}).map(([k, f]) => [k, readFileSync(f, 'utf8')]));
    return { json, file, stampa: so.length };
  } finally {
    srv.close();
    togliCartella(casa);
  }
}

// Tarato sulla misura del 22/12: 58.158 caratteri coi rientri, 36.765 senza.
function statoVero() {
  const lavori = [];
  const metti = (n, campi) => { for (let k = 0; k < n; k += 1) { const i = lavori.length; lavori.push({ numero: String(3100 + i), priorita: 2, filaDal: '2026-12-10T10:11:12.345Z', davanti: i, giorni: Math.round(i / 0.7) / 10,...campi(i) }); } };
  metti(2, () => ({ priorita: 3, parte: true }));
  metti(2, () => ({ priorita: 3, perche: 'posti finiti' }));
  metti(12, () => ({ partito: true }));
  metti(1, () => ({ partito: true, perche: 'fermo: processo' }));
  metti(20, (i) => ({ perche: `file occupati da #${3104 + (i % 3)} (src/pages/manage/manage.js, src/main/services/handlers/feedback.js)` }));
  metti(8, (i) => ({ perche: `file prenotati per #${3120 + i}` }));
  metti(12, (i) => ({ perche: `attesa di #${3200 + i}` }));
  metti(12, () => ({ perche: 'fermo: aspetta l’owner (note non fidate)' }));
  metti(120, () => ({ perche: 'posti finiti' }));
  const stato = {
    ok: true, ordine: [], segnali: [{ id: 's1', testo: 'un segnale' }],
    fila: { accesa: true, tetto: 200, inFila: 185, emergenze: 4, posti: 0, lavori, incagliati: [{ numero: '3106', ore: 15, dietro: ['3118'] }], fermi: [{ numero: '40', su: 'domanda D-1' }] },
    attese: { atMs: 5, oltre: 0, generale: '', voci: lavori.slice(17, 127).map((l) => ({ numero: l.numero, motivo: 'è pronto, ma gli account sono in pausa' })) },
    avvii: Array.from({ length: 80 }, (_, i) => ({ voce: `v${i}`, storia: 'y'.repeat(80) })),
  };
  return stato;
}

test('all\'accensione il manutentore legge meno di 20.000 caratteri di stato, con tutti quelli che dicono qualcosa', async () => {
  const st = statoVero();
  expect(st.fila.lavori).toHaveLength(189);
  const { json, file } = await giro({ ok: true, role: 'manutentore', id: '', payload: { manutentore: { motivo: 'battito', stato: st, taccuino: { testo: 'c'.repeat(4000), versione: 1 }, schede: [] } } });
  expect(json.role).toBe('manutentore');
  const testo = file.stato;
  console.log(`rientrato ${JSON.stringify(st, null, 2).length}, compatto ${JSON.stringify(st).length}, consegnato ${testo.length}`);
  expect(testo.length).toBeLessThan(20000);
  const s = JSON.parse(testo);
  const resta = new Set(s.fila.lavori.map((l) => l.numero));
  for (const l of st.fila.lavori) {
    const dice = l.priorita === 3 || l.parte || (l.perche && l.perche !== 'posti finiti') || l.numero === '3106';
    expect(resta.has(l.numero), l.numero).toBe(Boolean(dice));
  }
  expect(s.fila.fuoriDallElenco.quanti).toBe(120);
  expect(s.fila.fuoriDallElenco.tutti).toContain('stato --fila');
  // Il comando nominato li mostra davvero tutti.
  const righe = righeFila(st.fila).join('\n');
  for (const l of st.fila.lavori.filter((x) => x.perche === 'posti finiti')) expect(righe).toContain(`#${l.numero} `);
  expect(s.attese.voci).toEqual([{ motivo: 'è pronto, ma gli account sono in pausa', numeri: st.attese.voci.map((v) => v.numero) }]);
  expect({ ...s, fila: 0, attese: 0 }).toEqual({ ...st, fila: 0, attese: 0 });
  expect(testo).not.toMatch(/\n +/);
});

test('un altro ruolo riceve il suo gruppo in file senza rientri e intero', async () => {
  const conversazione = Array.from({ length: 300 }, (_, i) => ({ autore: 'owner', testo: `riga ${i} con «accenti», "virgolette" e\na capo ${'z'.repeat(120)}` }));
  const { json, file } = await giro({
    ok: true, role: 'new-work', id: 'fid-1', num: '#1', branch: '',
    payload: { role: 'new-work', num: '#1', feedback: { name: 'Titolo', text: 'Testo.', num: '#1', conversazione } },
  });
  expect(json.role).toBe('new-work');
  const testi = Object.values(file);
  expect(testi.length).toBeGreaterThan(0);
  for (const t of testi) expect(t).not.toMatch(/\n {2}/);
  expect(testi.join('')).toContain('riga 299 con');
});

test('il testo compatto è sempre lo stesso dato', () => {
  let seme = 7;
  const r = (n) => { seme = (seme * 1103515245 + 12345) % 2147483648; return seme % n; };
  const crea = (p) => {
    const t = r(p > 4 ? 5 : 8);
    if (t === 0) return null;
    if (t === 1) return r(2) === 1;
    if (t === 2) return r(100000) / 7;
    if (t < 5) return ['', 'a"b\\c\n', 'è\u2028\u0000', 'q'.repeat(r(3000))][r(4)];
    if (t < 7) return Object.fromEntries(Array.from({ length: r(9) }, (_, i) => [`k${i} "x"`, crea(p + 1)]));
    return Array.from({ length: r(9) }, () => crea(p + 1));
  };
  for (let i = 0; i < 2000; i += 1) {
    const v = crea(0);
    expect(JSON.parse(jsonPerFile(v))).toEqual(JSON.parse(JSON.stringify(v)));
  }
});
