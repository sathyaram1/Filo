import { test, expect } from '../../fixtures/electron.mjs';
import http from 'node:http';
import { livelloAutonomia } from '../../helpers/autonomia.mjs';
import { home } from '../../helpers/chatFinta.mjs';

const S = `<script>
const file = (nome) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['1 Sol Ring'], { type: 'text/csv' }));
  a.download = nome; document.body.appendChild(a); a.click(); a.remove(); };
</script>`;
const P = {
  '/finestra': `<button onclick="window.open('/f/finestra.csv')">Esporta CSV</button>`,
  '/finestra2': `<button onclick="window.open('/f/finestra2.csv','_blank')">Esporta CSV</button>`,
  '/dove': `<button onclick="location.href='/f/dove.csv'">Esporta CSV</button>`,
  '/tardi': `<button onclick="setTimeout(()=>file('tardi.csv'),3000)">Esporta CSV</button>`,
  '/tardissimo': `<button onclick="setTimeout(()=>file('tardissimo.csv'),7000)">Esporta CSV</button>`,
  '/div': `<div id="d" style="cursor:pointer">Esporta CSV</div><script>document.getElementById('d').addEventListener('click',()=>file('div.csv'))</script>`,
  '/li': `<ul class="menu"><li id="d" style="cursor:pointer">Esporta CSV</li></ul><script>document.getElementById('d').addEventListener('click',()=>file('li.csv'))</script>`,
  '/bottoneInLink': `<a href="/f/dentro.csv"><button>Esporta CSV</button></a>`,
  '/bottoneInLinkTesto': `<a href="/t/dentro.txt"><button>Esporta TXT</button></a>`,
  '/modulo': `<form action="/f/modulo.csv" method="get"><button>Esporta CSV</button></form>`,
  '/moduloPost': `<form action="/f/moduloPost.csv" method="post" target="_blank"><input type="hidden" name="id" value="3"><button>Esporta CSV</button></form>`,
  '/salvaCome': `<button onclick="file('salvacome.csv')">Salva come CSV</button>`,
  '/due': `<h2>Mazzo A</h2><button onclick="file('A.csv')">Esporta</button><h2>Mazzo B</h2><button onclick="file('B.csv')">Esporta</button>`,
  '/modale': `<button id="e">Export</button><dialog id="m"><textarea>1 Sol Ring</textarea><button type="button" onclick="file('modale.csv')">Download</button></dialog>
    <script>document.getElementById('e').onclick=()=>document.getElementById('m').showModal()</script>`,
  '/doppio': `<button onclick="file('uno.csv')">Esporta CSV</button><button onclick="file('due.txt')">Esporta TXT</button>`,
  '/ordini': `<button onclick="file('ordini.csv')">Scarica ordine PDF</button><button onclick="file('book.csv')">Download book list</button>`,
};

test('esplora', async ({ app, shell, openTab }) => {
  test.setTimeout(400_000);
  const visti = [];
  const srv = http.createServer((req, res) => {
    visti.push(`${req.method} ${req.url}`);
    const p = req.url.split('?')[0];
    if (p.startsWith('/f/')) { res.setHeader('content-type', 'text/csv'); res.setHeader('content-disposition', `attachment; filename="${p.slice(3)}"`); res.end('1 Sol Ring'); return; }
    if (p.startsWith('/t/')) { res.setHeader('content-type', 'text/plain'); res.end('1 Sol Ring'); return; }
    res.setHeader('content-type', 'text/html; charset=utf-8');
    res.end(`<!doctype html><meta charset="utf-8"><title>P</title><h1>P</h1>${S}${P[p] || ''}`);
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://sito-pubblico.test:${srv.address().port}`;
  const esegui = (a, ctx = {}) => app.evaluate((_e, [x, c]) => globalThis.SN_EXECUTE_FILO_ACTION(x, c), [a, ctx]);
  const lista = async () => (((await shell.evaluate(() => window.filoShell.downloads.list())) || {}).items || []).map((v) => `${v.filename}:${v.state}`);
  try {
    await home(app);
    await livelloAutonomia(app, 'automatico');
    const prova = async (p, scritte, conClic = true) => {
      const url = base + p;
      const scheda = await openTab(url);
      await expect(scheda.locator('h1')).toBeVisible({ timeout: 15_000 });
      for (const s of scritte) {
        const t = Date.now();
        const r = await esegui({ type: 'SCARICA_FILE', url, pulsante: s });
        console.log(p, '|', s, '|', Date.now() - t, 'ms |', JSON.stringify(r.output).slice(0, 300), r.executed);
        if (conClic && r.output && r.output.colSi && r.output.colSi.length) {
          const t2 = Date.now();
          const c = await esegui({ type: 'CLICCA', url, elemento: r.output.colSi[0].rif });
          console.log('   clicca senza sì', JSON.stringify(c).slice(0, 200));
          const c2 = await esegui({ type: 'CLICCA', url, elemento: r.output.colSi[0].rif }, { confirmed: true });
          console.log('   clicca col sì', Date.now() - t2, JSON.stringify(c2).slice(0, 400));
          await new Promise((k) => setTimeout(k, 2000));
        }
        await new Promise((k) => setTimeout(k, 700));
        console.log('   lista', (await lista()).join(', '), '| pagina', scheda.url());
      }
    };
    await prova('/finestra', ['Esporta CSV']);
    await prova('/finestra2', ['Esporta CSV']);
    await prova('/dove', ['Esporta CSV']);
    await prova('/tardi', ['Esporta CSV']);
    await prova('/tardissimo', ['Esporta CSV']);
    await prova('/div', ['Esporta CSV']);
    await prova('/li', ['Esporta CSV']);
    await prova('/bottoneInLink', ['Esporta CSV']);
    await prova('/bottoneInLinkTesto', ['Esporta TXT']);
    await prova('/modulo', ['Esporta CSV']);
    await prova('/moduloPost', ['Esporta CSV']);
    await prova('/salvaCome', ['Salva come CSV']);
    await prova('/due', ['Esporta']);
    await prova('/modale', ['Export', 'Download']);
    await prova('/doppio', ['Esporta CSV', 'Esporta TXT']);
    await prova('/ordini', ['Scarica ordine PDF', 'Download book list']);
    console.log(visti.filter((v) => /\/[ft]\/|POST/.test(v)).join('\n'));
  } finally { srv.closeAllConnections?.(); srv.close(); }
});
