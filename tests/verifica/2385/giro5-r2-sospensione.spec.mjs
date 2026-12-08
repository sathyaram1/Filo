// Verifica #2385 giro 5: il computer che si sospende e riprende (coperchio chiuso) non fa passare per bloccate le pagine.
import { test, expect } from '../../fixtures/electron.mjs';
import { execFileSync } from 'node:child_process';
import { home, modelloFinto, chiedi, ripristina } from '../../helpers/chatFinta.mjs';

const pagina = (id, html, titolo = 'Prova') => ({ id, name: 'home', arguments: JSON.stringify({ azione: 'pagina', html, titolo }) });
const giri = (...calls) => [{ text: '', toolCalls: calls }, { text: 'Ecco.' }];
const CONTATORE = '<body style="margin:12px;font:15px system-ui"><button id="b">+1</button> <span id="n">0</span>'
  + '<script>let n=0;document.getElementById("b").onclick=()=>{document.getElementById("n").textContent=++n;};</script></body>';

const aperte = (app) => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x._filoTabs && !x._filoIncognito)._filoTabs.pagineBolle.aperte());

// Tutti i processi di Filo, il main e i suoi figli: fermarli insieme è quello che fa il sistema quando si sospende.
function albero(pid) {
  const out = [pid];
  for (let i = 0; i < out.length; i++) {
    let figli = '';
    try { figli = execFileSync('pgrep', ['-P', String(out[i])], { encoding: 'utf8' }); } catch (_) { figli = ''; }
    for (const f of figli.split(/\s+/).filter(Boolean)) out.push(Number(f));
  }
  return out;
}

test('r2 dopo una sospensione del computer la pagina è ancora lì, non «la pagina non risponde»', async ({ app }) => {
  if (process.platform === 'win32') test.skip();
  const page = await home(app);
  try {
    await modelloFinto(app, giri(pagina('p1', CONTATORE, 'Contatore')));
    await chiedi(page, 'fammi un contatore');
    await expect.poll(() => aperte(app), { timeout: 15000 }).toHaveLength(1);
    await page.waitForTimeout(2500);
    const pid = app.process().pid;
    const tutti = albero(pid);
    for (const p of tutti) { try { process.kill(p, 'SIGSTOP'); } catch (_) {} }
    await new Promise((r) => setTimeout(r, 8000));
    for (const p of tutti) { try { process.kill(p, 'SIGCONT'); } catch (_) {} }
    await page.waitForTimeout(4000);
    await expect(page.locator('.dash-pagina-ferma'), 'dopo il risveglio la pagina è data per bloccata').toHaveCount(0);
    expect(await aperte(app)).toHaveLength(1);
  } finally {
    await ripristina(app);
  }
});
