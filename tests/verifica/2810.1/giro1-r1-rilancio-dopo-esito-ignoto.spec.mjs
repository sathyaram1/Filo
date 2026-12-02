// Verifica #2810.1, giro 1, rilievo 1: la critica registrata dal server che ha perso la sua risposta esce ESITO IGNOTO,
// ma il rilancio identico che lo strumento chiede riceve il no («verifica già superata») e si dice «rifiutata, non registrata».
import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { execFile, execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cartellaTemporanea, togliCartella } from '../../helpers/percorsi.mjs';

const ROOT = resolve(process.cwd());
const PAGINA = { status: 504, body: '<html><body>upstream request timeout</body></html>' };
const GIA_SUPERATA = { status: 401, body: { ok: false, reason: 'illegal_transition', detail: 'la verifica è già superata e il lavoro aspetta il controllo di sicurezza' } };
const CRITICA = 'Provato: aperta la pagina, salvato col titolo vuoto, trascinato in un\'altra finestra. Regge.';

test.setTimeout(120_000);

function fintoServer(risposta) {
  let n = 0;
  const srv = createServer((req, res) => {
    let b = '';
    req.on('data', (c) => { b += c; });
    req.on('end', () => {
      if (!req.url.includes('routineDeliver')) { res.setHeader('Content-Type', 'application/json'); res.end('{"ok":true}'); return; }
      const r = risposta(++n);
      res.statusCode = r.status;
      res.end(typeof r.body === 'string' ? r.body : JSON.stringify(r.body));
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ srv, port: srv.address().port })));
}

function casaSulRamo() {
  const casa = cartellaTemporanea('filo-verifica-2810-1-');
  const git = (...a) => execFileSync('git', a, { cwd: casa });
  git('init', '-q', '-b', 'main');
  git('config', 'user.email', 't@t');
  git('config', 'user.name', 't');
  writeFileSync(resolve(casa, 'segnaposto.txt'), 'x', 'utf8');
  writeFileSync(resolve(casa, '.gitignore'), 'stato/\n.claude/\n', 'utf8');
  git('add', '-A');
  git('commit', '-qm', 'init');
  git('checkout', '-q', '-b', 'worker/2810');
  mkdirSync(resolve(casa, 'stato'), { recursive: true });
  writeFileSync(resolve(casa, 'stato', 'fid-2810.json'), JSON.stringify({ id: 'fid-2810', branch: 'worker/2810', verifierVerdict: null }), 'utf8');
  return casa;
}

const critica = (casa, port) => new Promise((ok) => {
  const env = {
    ...process.env, FILO_ROUTINE_API: `http://127.0.0.1:${port}`, FILO_REPO_ROOT: casa, FILO_DISPATCH_STATE_DIR: resolve(casa, 'stato'),
    FILO_ROUTINES_ENABLED: '1', FILO_ROUTINE_TICKET: 'biglietto-di-prova', FILO_ROUTINE_ROLE: 'verifier', FILO_NO_BEAT: '1',
    FILO_ROUTINE_ATTESE_MS: '0,0,0',
  };
  execFile(process.execPath, [resolve(ROOT, 'scripts', 'dispatch.mjs'), '--record-verifier', 'fid-2810', CRITICA], { env },
    (err, so, se) => ok({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') }));
});

test('r1 rilancio identico dopo ESITO IGNOTO, col server che ha registrato ma non ricorda la risposta: non si dice «rifiutata, non registrata»', async () => {
  const casa = casaSulRamo();
  // La prima consegna il server la registra e risponde con una pagina; il ricordo della risposta è andato perso,
  // quindi ogni richiesta dopo (anche quelle del rilancio) riceve il no dello stato già passato oltre.
  const { srv, port } = await fintoServer((n) => (n === 1 ? PAGINA : GIA_SUPERATA));
  try {
    const prima = await critica(casa, port);
    expect(prima.se).toMatch(/ESITO IGNOTO/);
    expect(prima.se).toMatch(/Rilancia lo stesso comando identico/);
    const dopo = await critica(casa, port);
    // Il rilancio è quello che lo strumento stesso ha chiesto: la critica può essere registrata, e chi lavora non deve
    // leggere che non lo è, né fermarsi come davanti a un rifiuto.
    expect(dopo.se).not.toMatch(/RIFIUTATA|non viene registrata|NON è stata registrata/);
    expect(dopo.code).not.toBe(4);
  } finally { srv.close(); togliCartella(casa); }
});
