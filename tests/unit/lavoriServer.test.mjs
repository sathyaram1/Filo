// Lavori server dalla cloud (#1159), lato app: il clone di filo-security non entra mai nel repo pubblico, e la busta
// `lavoroServer` porta al worker le istruzioni del clone coi percorsi veri.
import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sorgenteDispatch } from '../helpers/sorgenteDispatch.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CANALE = join(REPO, 'scripts', 'routine-channel.mjs');
// Come in dispatch.test.mjs: stato e marcatori in una cartella usa-e-getta, letti all'import.
const TMP = cartellaTemporanea('filo-lavori-server-');
process.env.FILO_DISPATCH_STATE_DIR = TMP;
process.env.FILO_REPO_ROOT = TMP;
process.env.FILO_TOOLS_ROOT = REPO;
process.env.CLAUDE_CONFIG_DIR = cartellaTemporanea('filo-claude-utente-');

const {
  cartellaCloneServer, cloneDentroIlRepo, rigaCartellaDiPartenza, testoLavoroServer, serverCtx, readRoleInstructions,
} = await import('../../scripts/dispatch.mjs');
const { writeExpectation } = await import('../../scripts/lib/branch-integrity.mjs');

test('il clone del server non si committa: .gitignore lo esclude ovunque stia', () => {
  const righe = readFileSync(join(REPO, '.gitignore'), 'utf8').split(/\r?\n/).map((l) => l.trim());
  assert.ok(righe.includes('filo-security/'), '.gitignore deve escludere filo-security/');
  for (const p of ['filo-security/functions/index.js', 'tests/filo-security/x.js']) {
    const out = execFileSync('git', ['check-ignore', '-v', p], { cwd: REPO, encoding: 'utf8' });
    assert.match(out, /filo-security\//, p);
  }
});

test('dispatch rifiuta un clone dentro il checkout di Filo', () => {
  const root = resolve('/progetti/Filo');
  assert.equal(cloneDentroIlRepo(join(root, 'filo-security'), root), true);
  assert.equal(cloneDentroIlRepo(root, root), true);
  assert.equal(cloneDentroIlRepo(join(root, 'a', 'b'), root), true);
  assert.equal(cloneDentroIlRepo(resolve('/progetti/filo-security'), root), false);
  assert.equal(cloneDentroIlRepo(resolve('/progetti/Filo-copia'), root), false);
  if (process.platform === 'win32') assert.equal(cloneDentroIlRepo('C:\\PROGETTI\\filo\\filo-security', 'c:\\progetti\\Filo'), true);
  assert.equal(cartellaCloneServer({}), resolve(join(homedir(), 'filo-security')));
  assert.equal(cartellaCloneServer({ FILO_SERVER_CLONE: '/altrove/fs' }), resolve('/altrove/fs'));
});

test('le istruzioni del lavoro server: git verso GitHub solo da git-server, percorsi veri, registro dopo il push', () => {
  const t = testoLavoroServer({ clone: '/home/user/filo-security', canale: 'C:\\x\\scripts\\routine-channel.mjs' });
  assert.ok(t.length > 400);
  assert.ok(!t.includes('<CLONE>') && !t.includes('<CANALE>'), 'segnaposti sostituiti');
  assert.ok(!/<!--\s*includi:/.test(t));
  const canale = 'node "C:/x/scripts/routine-channel.mjs"';
  for (const azione of ['ls-remote', 'fetch', 'push']) {
    assert.ok(t.includes(`${canale} git-server ${azione} "/home/user/filo-security"`), `git-server ${azione}, barre in avanti e percorso assoluto`);
  }
  // #3279: il clone lo fa dispatch; il ruolo non ha un comando di clone da lanciare.
  assert.ok(!t.includes(`${canale} git-server clone`), 'il ruolo non riceve il comando di clone');
  assert.ok(t.includes(`${canale} ramo-server`));
  // #1233: l'aiutante di credenziali lo blocca il controllo dei permessi della sessione, e git fuori da git-server non ha il token.
  assert.ok(!/credential\.|git-credenziali|--global/.test(t), 'niente aiutanti né configurazione di credenziali');
  assert.ok(!/git (-C "[^"]+" )?(clone|fetch|push|pull|ls-remote)\b/.test(t), 'nessun git di rete fuori da git-server');
  assert.match(t, /messaggio esatto/, 'un blocco del controllo dei permessi si riporta parola per parola');
  // #2093: chi risolve conta anche le prove del server, con lo strumento messo da parte e non con quello del ramo.
  const conta = `node "${REPO.split('\\').join('/')}/scripts/conta-prove.mjs" --server "/home/user/filo-security"`;
  assert.ok(t.includes(conta), `il conto delle prove col clone vero: ${conta}`);
});

test('#2190: le prove del giro sul server hanno un nome che il cancello riconosce, ed escono dal ramo del server anche dopo un pass', () => {
  const t = testoLavoroServer({ clone: '/home/user/filo-security' });
  // Come si nomina una prova del giro lo dice un testo solo (testiDiRuolo.test.mjs): qui solo il prefisso del server.
  assert.match(t, /nome e i titoli dei\s+casi delle prove del giro dell'app, preceduti da `verifica-<numero>-` e con `\.test\.js` in fondo/);
  const pulizia = t.slice(t.indexOf('si tolgono come quelle dell\'app'));
  assert.match(pulizia, /anche dopo un pass/, 'dopo il verdetto superato si toglie anche dal ramo del server');
  assert.match(pulizia, /commit\s+che toglie solo quelle[^]*ramo-server/, 'commit di sola rimozione, poi spinta e registro');
  assert.match(pulizia, /prima di registrare la critica/, 'quelle che escono in ogni esito stanno fuori dalla punta verificata');
  // Il cancello confronta la punta del server col verdetto (#1222): la pulizia non lo fa decadere, un'aggiunta sì.
  assert.match(t, /toglie soltanto prove del giro, file interi o casi, e niente aggiunge o cambia/);
});

// #2433: il registro conta solo i commit dichiarati sotto il nome del ramo nuovo; partire dalla vecchia punta (col
// riallineamento scritto dal cancello) lasciava il ramo del server non fidato per sempre.
test('ripartenza di un lavoro server: la ricetta del testo dà un ramo da main con un solo commit nuovo, il lavoro di prima dentro', () => {
  const dir = cartellaTemporanea('filo-ripartenza-server-');
  try {
    const remoto = join(dir, 'remoto.git');
    const vecchio = join(dir, 'vecchio');
    const clone = join(dir, 'clone');
    // Con autocrlf acceso (Windows) il merge riscrive lavoro.txt a CRLF e il confronto col contenuto cade.
    const git = (cwd, ...a) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
    const identita = (cwd, nome) => { git(cwd, 'config', 'user.email', `${nome}@t`); git(cwd, 'config', 'user.name', nome); git(cwd, 'config', 'commit.gpgsign', 'false'); };
    const scrivi = (cwd, f, s) => { writeFileSync(join(cwd, f), s); git(cwd, 'add', f); git(cwd, 'commit', '-m', f); };
    execFileSync('git', ['init', '--bare', '-b', 'main', remoto]);
    execFileSync('git', ['clone', '-q', '-c', 'core.autocrlf=false', remoto, vecchio]);
    identita(vecchio, 'worker');
    git(vecchio, 'checkout', '-q', '-b', 'main');
    scrivi(vecchio, 'a.txt', 'a\n');
    git(vecchio, 'push', '-q', 'origin', 'main');
    git(vecchio, 'checkout', '-q', '-b', 'worker/X-1');
    scrivi(vecchio, 'lavoro.txt', 'il lavoro di prima\n');
    const lavoroVecchio = git(vecchio, 'rev-parse', 'HEAD');
    git(vecchio, 'checkout', '-q', 'main');
    scrivi(vecchio, 'b.txt', 'b\n');
    git(vecchio, 'push', '-q', 'origin', 'main');
    git(vecchio, 'checkout', '-q', 'worker/X-1');
    identita(vecchio, 'cancello');
    git(vecchio, 'merge', '-q', '--no-ff', '-m', 'riallineamento: main (dal cancello)', 'main');
    const riallineamento = git(vecchio, 'rev-parse', 'HEAD');
    git(vecchio, 'push', '-q', 'origin', 'worker/X-1');
    identita(vecchio, 'worker');
    git(vecchio, 'checkout', '-q', 'main');
    scrivi(vecchio, 'c.txt', 'c\n');
    git(vecchio, 'push', '-q', 'origin', 'main');

    execFileSync('git', ['clone', '-q', '-c', 'core.autocrlf=false', remoto, clone]);
    identita(clone, 'nuovo');
    const t = testoLavoroServer({ clone, canale: CANALE });
    const sezione = t.slice(t.indexOf('payload.ripartenza'));
    const ricetta = sezione.slice(0, sezione.indexOf('```', sezione.indexOf('```') + 3));
    assert.match(t, /Lavoro nuovo: il ramo nasce da `origin\/main`/, 'il ramo nuovo nasce da main');
    assert.doesNotMatch(ricetta, /git-server/, 'il tentativo di prima è già nel clone: lo ha scaricato dispatch (#3279)');
    const passi = ricetta.split('\n').filter((l) => l.startsWith('node "'));
    assert.equal(passi.length, 1, `il passo della ricetta: ${passi.join(' | ')}`);
    git(clone, 'checkout', '-q', '-b', 'worker/X-2', 'origin/main');
    git(clone, 'fetch', '-q', 'origin', 'worker/X-1');
    // Lo strumento lavora solo in un clone di filo-security: l'indirizzo si cambia a scaricamento fatto.
    git(clone, 'remote', 'set-url', 'origin', 'https://github.com/sathyaram1/filo-security.git');
    writeExpectation(vecchio, { branch: 'worker/X-2', id: 'X', tentativi: ['worker/X-1'] });
    const args = [...passi[0].replace(/<ripartenza\.ramo>/g, 'worker/X-1').matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]).slice(1);
    execFileSync(process.execPath, args, { cwd: REPO, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, FILO_REPO_ROOT: vecchio } });
    assert.equal(git(clone, 'log', '-1', '--format=%s'), 'worker/X-1 portato sul ramo nuovo');

    const propri = git(clone, 'rev-list', 'origin/main..HEAD').split('\n').filter(Boolean);
    assert.equal(propri.length, 1, 'un solo commit da dichiarare, scritto da chi riparte');
    assert.equal(git(clone, 'log', '-1', '--format=%an'), 'nuovo');
    for (const sha of [lavoroVecchio, riallineamento]) {
      assert.throws(() => git(clone, 'merge-base', '--is-ancestor', sha, 'HEAD'), `${sha.slice(0, 8)} non entra nel ramo nuovo`);
    }
    assert.equal(readFileSync(join(clone, 'lavoro.txt'), 'utf8'), 'il lavoro di prima\n');
    for (const f of ['a.txt', 'b.txt', 'c.txt']) assert.ok(readFileSync(join(clone, f), 'utf8'), `${f} di main resta`);
  } finally {
    togliCartella(dir);
  }
});

test('token negato: ogni ruolo trova la sua strada nel testo che riceve, e chi verifica non passa senza il server', () => {
  const server = testoLavoroServer({ clone: '/home/user/filo-security' });
  // Chi verifica consegna uno stato solo per attacco o spam (#1358): ogni altro gli sarebbe rifiutato.
  const verifica = `${readRoleInstructions('verifier', { scope: 'pieno' })}\n\n${server}`;
  const stati = [...verifica.matchAll(/deliver status --status (\S+)/g)].map((m) => m[1]);
  assert.ok(stati.length > 0 && stati.every((s) => s === 'attack' || s === 'spam'), `al verificatore solo attacco o spam: ${stati.join(', ')}`);
  // Un no al token è un guasto per tutti (#1226.1): chi verifica non passa senza il server, e nessuno lo rimanda al PC.
  assert.match(server, /per qualunque ruolo è un\s+guasto da dichiarare[^]*Chi verifica non passa il lavoro guardando\s+solo l'app/);
  // Tranne il no per la fiducia (#1969): niente guasto, rilascio semplice, e il server rimette il lavoro in coda.
  assert.match(server, /`biglietto_sporco` o `feedback_non_fidato`[^]*rilascia il biglietto senza `--guasto`[^]*rimette il\s+lavoro in coda/);
  assert.doesNotMatch(server, /rimanda la pratica in locale|lavorarlo in locale/);
  const sezioni = [...server.matchAll(/sezione «([^»]+)»/g)].map((m) => m[1]);
  assert.ok(sezioni.length > 0);
  for (const role of ['new-work', 'fixer']) {
    const t = `${readRoleInstructions(role)}\n\n${server}`;
    for (const titolo of sezioni) assert.ok(t.includes(`## ${titolo}`), `${role} riceve la sezione «${titolo}»`);
  }
});

test('la busta del server passa il segno `lavoroServer` ai ruoli che lavorano, mai al controllo di sicurezza', () => {
  const busta = { payload: { feedback: { text: 'x' }, lavoroServer: { repo: 'sathyaram1/filo-security' } } };
  for (const role of ['new-work', 'fixer', 'verifier']) {
    assert.deepEqual(serverCtx({ role }, busta).lavoroServer, { repo: 'sathyaram1/filo-security' }, role);
  }
  assert.equal(serverCtx({ role: 'verifier' }, { payload: { feedback: { text: 'x' } } }).lavoroServer, undefined);
  assert.equal(serverCtx({ role: 'secaudit' }, busta).lavoroServer, undefined);
});

test('#2500: il primo lavoro di un fidato riceve il server «se serve»: niente clone se resta nell’app, niente ripresa se lo tocca', () => {
  const busta = { payload: { feedback: { text: 'x' }, lavoroServer: { repo: 'sathyaram1/filo-security', seServe: true } } };
  assert.deepEqual(serverCtx({ role: 'new-work' }, busta).lavoroServer, { repo: 'sathyaram1/filo-security', seServe: true });
  const certo = testoLavoroServer({ clone: '/home/user/filo-security' });
  const seServe = testoLavoroServer({ clone: '/home/user/filo-security', seServe: true });
  assert.doesNotMatch(certo, /solo se il lavoro lo tocca/i, 'un lavoro server certo non riceve il paragrafo');
  assert.ok(seServe.endsWith(certo.trim()) || seServe.includes(certo.trim()), 'le istruzioni intere del lavoro server restano');
  const prima = seServe.slice(0, seServe.indexOf(certo.trim()));
  assert.match(prima, /Se resta tutto nell'app[^]*il clone che dispatch\s+ti ha preparato resta com'è/, 'se il lavoro resta nell’app il clone non si tocca');
  assert.match(prima, /«Serve il codice del server»[^]*non è\s+la tua/, 'il ripiego della ripresa non è la sua strada');
  assert.match(prima, /ramo-server[^]*diventa lavoro\s+server/, 'la spinta registrata segna il feedback');
  // La busta arriva da dispatch con il campo del server: il paragrafo entra nelle istruzioni stampate.
  const src = sorgenteDispatch(REPO);
  assert.match(src, /testoLavoroServer\(\{ clone: cartellaCloneServer\(\), seServe: ctx\.lavoroServer\.seServe === true \}\)/);
});

test('una sessione partita sopra i cloni: il preflight manda l’orchestratore nella radice di Filo (#1761)', () => {
  const sopra = resolve('/home/user');
  const filo = join(sopra, 'Filo');
  const riga = rigaCartellaDiPartenza(sopra, filo);
  assert.ok(riga.includes(`cd "${filo.split('\\').join('/')}"`), riga);
  for (const cwd of [filo, join(filo, 'scripts'), '']) assert.equal(rigaCartellaDiPartenza(cwd, filo), '', cwd);
  const src = sorgenteDispatch(REPO);
  assert.match(src, /rigaCartellaDiPartenza\(process\.cwd\(\), ROOT\)[^]*Le tue istruzioni/, 'la riga esce prima delle istruzioni');
});

test('il comando del compito programmato trova dispatch sopra i cloni e dentro Filo, qualunque nome abbia la cartella', { skip: process.platform === 'win32' && 'il comando gira nella shell della cloud' }, () => {
  const spec = readFileSync(join(REPO, 'docs/ROUTINE-AUTH-SPEC.md'), 'utf8');
  const comando = (spec.match(/^\s*(node "\$\(ls -d [^\n]*--preflight)\s*$/m) || [])[1];
  assert.ok(comando, 'il comando sta in docs/ROUTINE-AUTH-SPEC.md § 14');
  const sopra = cartellaTemporanea('filo-sopra-i-cloni-');
  try {
    const filo = join(sopra, 'un nome qualunque');
    mkdirSync(join(filo, 'scripts'), { recursive: true });
    mkdirSync(join(sopra, 'filo-security', 'functions'), { recursive: true });
    const finto = join(filo, 'scripts', 'dispatch.mjs');
    writeFileSync(finto, "import { realpathSync } from 'node:fs';\nconsole.log(JSON.stringify([realpathSync(process.argv[1]), ...process.argv.slice(2)]));\n");
    for (const cwd of [sopra, filo]) {
      const out = execFileSync('bash', ['-c', comando], { cwd, encoding: 'utf8' });
      assert.deepEqual(JSON.parse(out), [realpathSync(finto), '--preflight'], cwd);
    }
  } finally {
    togliCartella(sopra);
  }
});
