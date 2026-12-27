// Profilo di un gesto del banco: la linea del tempo del main (profilo CPU) e di Chromium (traccia) mentre il gesto corre
// su un Filo a riposo. Uso: node tests/banco/profila.mjs <scenario> <cartella d'uscita> [giri]. Non misura: spiega.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import primaDellaCorsa from './prima-della-corsa.mjs';
import { usaSchermoDelLavoratore } from '../../scripts/lib/schermo-virtuale.mjs';

const RADICE = resolve(process.env.BANCO_APP || fileURLToPath(new URL('../..', import.meta.url)));
const [nome, uscita, giri = '1'] = process.argv.slice(2);
if (!nome || !uscita) { console.error('Uso: node tests/banco/profila.mjs <scenario> <cartella> [giri]'); process.exit(2); }

const spegni = await primaDellaCorsa({ workers: 1 });
usaSchermoDelLavoratore();
Object.assign(process.env, { FILO_TEST_ACCOLTO: '1' });
process.env.FILO_RISERVA_NUOVA_SCHEDA ??= '0';
process.env.FILO_PREPARA_IMPOSTAZIONI ??= '0';
delete process.env.FILO_HIDE_WINDOW;
const { PASSI } = await import('./passi.mjs');
const { serverDellePagine, preparaModello } = await import('./profilo.mjs');
const { apriEChiudi, schedeCaricate, quiete } = await import('./comuni.mjs');
const { chiudiApp } = await import('../fixtures/electron.mjs');

mkdirSync(uscita, { recursive: true });
const scenario = JSON.parse(readFileSync(new URL('./scenari.json', import.meta.url), 'utf8')).scenari.find((s) => s.nome === nome);
if (!scenario) { console.error(`Scenario sconosciuto: ${nome}`); process.exit(2); }

const accendi = (app, file) => app.evaluate(async ({ contentTracing }) => {
  const { Session } = process.getBuiltinModule('node:inspector');
  const s = globalThis.__profilo = new Session();
  s.connect();
  const p = (m, a) => new Promise((ok, no) => s.post(m, a, (e, r) => (e ? no(e) : ok(r))));
  await p('Profiler.enable');
  await p('Profiler.setSamplingInterval', { interval: 200 });
  await contentTracing.startRecording({ included_categories: ['toplevel', 'devtools.timeline', 'blink.user_timing', 'loading', 'navigation', 'input', 'latencyInfo', 'v8', 'electron', 'viz', 'benchmark'] });
  await p('Profiler.start');
}, file);
const raccogli = (app, base) => app.evaluate(async ({ contentTracing }, b) => {
  const s = globalThis.__profilo;
  const { profile } = await new Promise((ok, no) => s.post('Profiler.stop', (e, r) => (e ? no(e) : ok(r))));
  process.getBuiltinModule('node:fs').writeFileSync(`${b}.cpuprofile`, JSON.stringify(profile));
  await contentTracing.stopRecording(`${b}.trace.json`);
  s.disconnect();
}, base);

const server = await serverDellePagine();
try {
  const modello = await preparaModello(server.origine, apriEChiudi(RADICE));
  for (let g = 1; g <= Number(giri); g += 1) {
    const ctx = { modello, radiceApp: RADICE, ambiente: scenario.ambiente };
    try {
      for (const p of scenario.prima || []) await PASSI[p.passo](ctx, p);
      if (!ctx.app) throw new Error('lo scenario di avvio non si profila da qui');
      if (!scenario.subito) { await schedeCaricate(ctx.app); await quiete(ctx.app); }
      await accendi(ctx.app);
      const tempi = [];
      for (const p of scenario.gesto) { const t = performance.now(); await PASSI[p.passo](ctx, p); tempi.push(`${p.passo} ${Math.round(performance.now() - t)} ms`); }
      const t = performance.now();
      await ctx.pagina.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))).catch(() => {});
      tempi.push(`due frame ${Math.round(performance.now() - t)} ms`);
      await raccogli(ctx.app, join(resolve(uscita), `${nome}-${g}`));
      console.log(`${nome} #${g}: ${tempi.join(', ')}`);
    } finally { if (ctx.app) await chiudiApp(ctx.app); }
  }
} finally { await server.chiudi(); await spegni?.(); }
process.exit(0);
