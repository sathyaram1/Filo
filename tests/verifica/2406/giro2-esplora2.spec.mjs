import { execSync } from 'node:child_process';
import { test } from '@playwright/test';
import { apriFiloSenzaPlaywright } from '../../helpers/filoSenzaPlaywright.mjs';

const sh = (c) => { try { return execSync(c, { encoding: 'utf8' }); } catch (e) { return `ERR ${e.message}`; } };
const mic = () => sh('XDG_RUNTIME_DIR=/tmp/pulse-prova PULSE_SERVER=unix:/tmp/pulse-prova/s pactl list short source-outputs | grep native || true').trim();
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

test('microfono, visibilità vera', async () => {
  test.setTimeout(200000);
  const filo = await apriFiloSenzaPlaywright({ env: { FILO_HIDE_WINDOW: '', FILO_TEST_VISIBLE: '1', NODE_ENV: 'prova-vera' } });
  try {
    const attiva = (re) => filo.evaluate(({ BrowserWindow }, r) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); const t = w._filoTabs.tabs.find((x) => new RegExp(r).test(x.url)); w._filoTabs.activate(t.id); return t.url; }, re);
    const url = await attiva('^filo://newtab');
    await filo.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.show(); w.focus(); w._filoTabs.openTab('filo://history/'); return true; });
    await attiva('^filo://newtab');
    const h = (c) => filo.nelFrame(url, c);
    await attesa(4000);
    await h(`(() => { window.diario = []; const t0 = performance.now(); const d = (x) => diario.push(Math.round(performance.now() - t0) + ' ' + x);
      document.addEventListener('visibilitychange', () => d(document.visibilityState), true);
      const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      navigator.mediaDevices.getUserMedia = (...a) => { d('getUserMedia con pagina ' + document.visibilityState); return g(...a); }; return 1; })()`);
    await h('document.querySelector("#altro .dash-sis-voce[data-voce=volume]").click()');
    await attesa(2500);
    for (let i = 0; i < 12; i += 1) {
      await attiva('^filo://history');
      await attesa(1500);
      console.log(i, 'dietro | mic:', mic() ? 'ACCESO' : 'spento', await h('document.visibilityState'));
      await attiva('^filo://newtab');
      await attesa(1300 + i * 170);
    }
    console.log(await h('diario.join("\\n")'));
  } finally { await filo.chiudi(); }
});
