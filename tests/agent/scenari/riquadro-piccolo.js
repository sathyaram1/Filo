// Per test:shoot (#1055): una pagina con un riquadro piccolo di un altro sito, servita su http://127.0.0.1:47813/; il
// tasto destro dentro il riquadro apre il menu nello strato sopra la scheda, intero. Uso:
// main-file:tests/agent/scenari/riquadro-piccolo.js; tab:http://127.0.0.1:47813/; wait:800; rclick-view:#riquadro; shot:riquadro-piccolo
const http = process.mainModule.require('node:http');
const dentro = `<!doctype html><meta charset="utf-8"><body style="margin:0;font:13px sans-serif;background:#fff">
<p style="margin:6px">Riquadro piccolo di un altro sito</p></body>`;
const pagina = `<!doctype html><meta charset="utf-8"><title>Riquadro piccolo</title>
<body style="margin:0;font:16px sans-serif;background:#faf7f2">
<h1 style="margin:24px 40px;font-size:22px">Una pagina con un riquadro piccolo</h1>
<iframe id="riquadro" src="http://localhost:47813/dentro" style="margin:0 40px;width:240px;height:48px;border:1px solid #bbb"></iframe>
</body>`;
if (!globalThis.__paginaRiquadro) {
  globalThis.__paginaRiquadro = http.createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    r.end(q.url.startsWith('/dentro') ? dentro : pagina);
  });
  await new Promise((ok) => globalThis.__paginaRiquadro.listen(47813, '127.0.0.1', ok));
}
return 'pronto';
