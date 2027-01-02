// Un sito che serve file con le riprese (Range, If-Range, ETag), lento quanto serve, e che si può far cadere e tornare:
// per le prove dei download che ripartono da soli (#4307).
import { createHash, randomBytes } from 'node:crypto';
import { createServer } from 'node:http';

export const MB = 1024 * 1024;
export const impronta = (b) => createHash('sha256').update(b).digest('hex');

/**
 * `file`: nome → { corpo, riprese, etag, pezzo (byte ogni 20 ms), rispondi(req, res), altre (intestazioni in più), distratto
 * (riprende senza guardare la versione) }. I campi si cambiano a server acceso: così un file «cambia a metà».
 * `richieste`: cosa è stato chiesto e quanti byte sono partiti. `pagina`: testo in più, o una funzione che lo ridà ogni volta.
 */
export async function serverCheCade(file, { pagina = '', host = '127.0.0.1' } = {}) {
  let giu = false;
  const prese = new Set();
  const richieste = [];
  const srv = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    const nome = decodeURIComponent(u.pathname.slice(1));
    if (!nome) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><html><body style="padding:40px">${Object.keys(file).map((n) => `<p><a href="/${n}">${n}</a></p>`).join('')}${typeof pagina === 'function' ? pagina() : pagina}</body></html>`);
      return;
    }
    const f = file[nome];
    if (!f) { res.writeHead(404); res.end(); return; }
    const r = { nome, range: req.headers.range || '', ifRange: req.headers['if-range'] || '', cookie: req.headers.cookie || '', mandati: 0 };
    richieste.push(r);
    if (f.rispondi && f.rispondi(req, res) !== false) return;
    const intestazioni = {
      'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${nome}"`,
      ...(f.etag ? { ETag: f.etag } : {}), ...(f.riprese ? { 'Accept-Ranges': 'bytes' } : {}), ...f.altre,
    };
    const m = /^bytes=(\d+)-$/.exec(r.range);
    const da = f.riprese && m && (!r.ifRange || r.ifRange === f.etag || f.distratto) ? Number(m[1]) : 0;
    const corpo = f.corpo.subarray(da);
    if (da) res.writeHead(206, { ...intestazioni, 'Content-Length': corpo.length, 'Content-Range': `bytes ${da}-${f.corpo.length - 1}/${f.corpo.length}` });
    else res.writeHead(200, { ...intestazioni, 'Content-Length': corpo.length });
    for (let i = 0; i < corpo.length && !res.destroyed;) {
      const p = corpo.subarray(i, i + (f.pezzo || MB));
      res.write(p);
      i += p.length;
      r.mandati += p.length;
      await new Promise((fatto) => setTimeout(fatto, 20));
    }
    if (!res.destroyed) res.end();
  });
  srv.on('connection', (s) => {
    if (giu) { s.destroy(); return; }
    prese.add(s);
    s.on('close', () => prese.delete(s));
    s.on('error', () => {});
  });
  await new Promise((r) => srv.listen(0, host, r));
  return {
    base: `http://${host}:${srv.address().port}`,
    richieste,
    cadi() { giu = true; for (const s of prese) s.destroy(); },
    torna() { giu = false; },
    // La connessione cade e il sito risponde di nuovo subito.
    singhiozza() { this.cadi(); this.torna(); },
    async close() {
      for (const s of prese) s.destroy();
      await new Promise((r) => srv.close(r));
    },
  };
}

// Byte a caso: due versioni attaccate o un pezzo fuori posto cambiano l'impronta.
export const corpoACaso = (mb = 6) => randomBytes(mb * MB);
