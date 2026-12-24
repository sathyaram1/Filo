import { execSync } from 'node:child_process';
import { test } from '@playwright/test';
import { apriFiloSenzaPlaywright } from '../../helpers/filoSenzaPlaywright.mjs';

const sh = (c) => { try { return execSync(c, { encoding: 'utf8' }); } catch (e) { return `ERR ${e.message}`; } };
const mic = () => sh('XDG_RUNTIME_DIR=/tmp/pulse-prova PULSE_SERVER=unix:/tmp/pulse-prova/s pactl list short source-outputs | grep native || true').trim();
const attesa = (ms) => new Promise((r) => setTimeout(r, ms));

test('microfono, visibilità vera', async () => {
  test.setTimeout(150000);
  const filo = await apriFiloSenzaPlaywright({ env: { FILO_HIDE_WINDOW: '', FILO_TEST_VISIBLE: '1', NODE_ENV: 'prova-vera' } });
  try {
    const attiva = (re) => filo.evaluate(({ BrowserWindow }, r) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); const t = w._filoTabs.tabs.find((x) => new RegExp(r).test(x.url)); w._filoTabs.activate(t.id); return t.url; }, re);
    const url = await attiva('^filo://newtab');
    await filo.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows().find((x) => x._filoTabs); w.show(); w.focus(); return true; });
    const h = (c) => filo.nelFrame(url, c);
    await attesa(4000);
    const foto = async (n) => console.log(n, '| mic:', mic(), '| vis:', await h('document.visibilityState'), '| aperta:', await h('SN_DASH_VOLUME.aperta()'));
    await foto('prima');
    await h('document.querySelector("#altro .dash-sis-voce[data-voce=volume]").click()');
    await attesa(2500);
    await foto('aperta');
    await filo.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs)._filoTabs.openTab('https://example.org/'); return true; });
    await attesa(2500);
    await foto('altra scheda');
    await attiva('^filo://newtab');
    await attesa(2500);
    await foto('tornata');
    await filo.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows().find((x) => x._filoTabs).minimize(); return true; });
    await attesa(2500);
    await foto('ridotta');
  } finally { await filo.chiudi(); }
});
