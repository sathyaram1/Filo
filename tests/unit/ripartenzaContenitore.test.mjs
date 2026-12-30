// Il contenitore ripartito da solo sotto un worker (#4028): il lavoro torna in coda al primo giro della veglia, senza
// guasto. Resta un guasto se la memoria c'entra o alla seconda di fila; una macchina mai ripartita aspetta come prima.

import '../helpers/senzaSessione.mjs';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';
import { senzaSessione } from '../helpers/sessione.mjs';
import { NOTA_FERMO, NOTA_RIPARTENZA, segniDiVita, SOGLIA_FERMO_MS, ultimoPasso, USCITA_FERMO, USCITA_LAVORA, veglia } from '../../scripts/lib/veglia-worker.mjs';
import { identitaContenitore, letturaMemoria } from '../../scripts/lib/memoria-contenitore.mjs';
import { aggiornaCampione } from '../../scripts/lib/campione-memoria.mjs';
import { fileCorsa } from '../../scripts/lib/corsa-controlli.mjs';
import { memoriaSpecVerdi, seminaVerdiDalPiano } from '../../scripts/lib/spec-verdi.mjs';
import { campoRiavvio, leggiRipresa, RIPARTENZA_MAX, RIPRESA_MAX, VERDI_MAX } from '../../scripts/lib/rilascio-ripresa.mjs';
import { leggiMarcatoreBiglietto, writeTicket } from '../../scripts/lib/routine-ticket.mjs';
import { buildPayload } from '../../scripts/lib/dispatch-payload.mjs';

const REPO = resolve(import.meta.dirname, '..', '..');
const B = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';
const SID = 'sessione-del-giro-4028';
const MIN = 60 * 1000;
// Il caso di #2560: fermo alle 09:40, durante i controlli di logica.
const PASSO = Date.parse('2026-12-26T09:38:00Z');
const AVVIO = Date.parse('2026-12-26T09:40:00Z');
const ADESSO = Date.parse('2026-12-26T09:41:00Z');

const fatti = [];
test.after(() => { for (const d of fatti) { try { togliCartella(d); } catch (_) {} } });
const cartella = (nome) => { const d = cartellaTemporanea(nome); fatti.push(d); return d; };
const git = (cwd, args, env = {}) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, ...env } }).trim();

const campione = (extra = {}) => ({ ora: '2026-12-26T09:39:55Z', usataMb: 3072, tettoMb: 16384, uccisioniSistema: 0, uccisioniComandi: 0, fase: 'controlli di logica', spec: [], ...extra });
const corsa = (ultimo = {}) => ({
  pid: 4242, fase: 'controlli di logica', faseDa: '2026-12-26T09:35:00Z', inizio: '2026-12-26T09:30:00Z',
  memoria: { avvioS: AVVIO / 1000 - 7200, uccisioniSistema: 0, uccisioniComandi: 0 },
  campione: { campioni: 12, ogniMs: 5000, picco: campione(ultimo), ultimo: campione(ultimo) },
});
const memoria = (extra = {}) => ({ avvioS: AVVIO / 1000, uccisioniSistema: 0, uccisioniComandi: 0, ...extra });
const segni = ({ passoMs = PASSO, ...extra } = {}) => ({
  mio: true, finito: false, tempi: [passoMs], segniPropri: [passoMs - 5 * MIN], processi: 0, comandi: [], processiLetti: true, altroContenitore: true, chiusoMs: NaN,
  tracce: { viste: true, attesa: null, ultimoMs: passoMs, elenco: [{ nome: 'worker', ms: passoMs, rigaMs: passoMs, strumento: { nome: 'Bash', ms: passoMs, risposta: false } }] },
  ...extra,
});

/** Una veglia con segni e memoria finti, e l'orologio finto: { esito, rilasci, durataMs }. */
async function vegliaFinta({ s = segni(), a = { corsa: corsa(), memoria: memoria() }, server = 'in_coda', partenza = ADESSO, fetta = 90_000 } = {}) {
  let t = partenza;
  const rilasci = [];
  const esito = await veglia({
    adesso: () => t, dorme: async (ms) => { t += ms; }, fetta, passo: 10_000, leggi: () => s, autopsia: () => a,
    rilascia: (guasto, mio, quadro, ripresa) => { rilasci.push({ guasto, mio, quadro, ripresa }); return { ok: true, ripresa: !!ripresa && server === 'in_coda' }; },
  });
  return { esito, rilasci, durataMs: t - partenza };
}

describe('la veglia davanti a un contenitore ripartito', () => {
  test('ripartito dopo l\'ultimo passo e memoria bassa: ripresa al primo giro, con fase, ora e ultimo campione', async () => {
    const { esito, rilasci, durataMs } = await vegliaFinta();
    assert.equal(durataMs, 0, 'nessuna attesa');
    assert.equal(esito.uscita, USCITA_FERMO);
    assert.equal(rilasci.length, 1);
    assert.match(rilasci[0].ripresa, /ripartito da solo alle 09:40:00 UTC, dopo l'ultimo passo del worker \(09:38:00 UTC\)/);
    assert.match(rilasci[0].ripresa, /finish:check era in fase «?controlli di logica/);
    assert.match(rilasci[0].ripresa, /ultimo campione alle 09:39:55 UTC: 3,0 GB su 16,0 GB/);
    assert.match(rilasci[0].quadro, /^contenitore ripartito alle 09:40:00 UTC\. /, 'la frase che si conta');
    assert.equal(esito.testo, 'Worker fermato da una ripartenza del contenitore: biglietto rilasciato per la ripresa, il lavoro torna in coda. Chiudi il giro: non chiedere biglietti e non lanciare altri worker.');
  });

  test('anche senza finish:check in corso, e il testo dice che un campione non c\'è', async () => {
    const { rilasci } = await vegliaFinta({ a: { corsa: null, memoria: memoria() } });
    assert.match(rilasci[0].ripresa, /finish:check non girava: nessun campione della memoria/);
  });

  test('la seconda di fila la dice il server: guasto, e chi guida lo legge', async () => {
    const { esito, rilasci } = await vegliaFinta({ server: 'guasto' });
    assert.match(rilasci[0].guasto, /^guasto: strumento finish-check: .*contenitore ripartito alle 09:40:00 UTC/, 'il guasto di riserva dice la ripartenza');
    assert.match(esito.testo, /ripartenza del contenitore: biglietto rilasciato con un guasto dichiarato\. Chiudi il giro come dopo un guasto/);
  });

  test('il guasto di riserva non parla di permessi, anche con uno strumento senza risposta o nessuno strumento', async () => {
    const attesa = { nome: 'Bash', comando: 'npm run finish:check', ms: PASSO };
    const aperto = segni();
    aperto.tracce.attesa = attesa;
    const g = async (s, corsaDi) => (await vegliaFinta({ s, a: { corsa: corsaDi, memoria: memoria() }, server: 'guasto' })).rilasci[0].guasto;
    assert.match(await g(aperto, corsa()), /^guasto: strumento finish-check: /);
    assert.match(await g(aperto, null), /^guasto: strumento npm: processo interrotto durante Bash delle 09:38:00 UTC: il contenitore è ripartito alle 09:40:00 UTC/);
    const muto = segni({ tracce: { viste: true, attesa: null, elenco: [{ nome: 'worker', ms: PASSO, rigaMs: PASSO }] } });
    assert.match(await g(muto, null), /^guasto: strumento worker: processo interrotto: il contenitore è ripartito alle 09:40:00 UTC/);
  });

  test('la memoria c\'entra: guasto subito, senza ripresa', async () => {
    const casi = {
      'ucciso prima della ripartenza, dall\'ultimo campione': { corsa: corsa({ uccisioniComandi: 1 }), memoria: memoria() },
      'ucciso dal nuovo avvio': { corsa: corsa(), memoria: memoria({ uccisioniSistema: 1 }) },
      'ultimo campione vicino al tetto': { corsa: corsa({ usataMb: 15000 }), memoria: memoria() },
    };
    for (const [nome, a] of Object.entries(casi)) {
      const { esito, rilasci, durataMs } = await vegliaFinta({ a });
      assert.equal(rilasci.length, 1, nome);
      assert.equal(rilasci[0].ripresa, '', nome);
      assert.match(rilasci[0].guasto, /^guasto: /, nome);
      assert.equal(durataMs, 0, nome);
      assert.match(esito.testo, /con un guasto dichiarato/, nome);
    }
  });

  test('un worker lento con la macchina mai ripartita aspetta venti minuti, poi il guasto di prima', async () => {
    const vecchia = { corsa: null, memoria: memoria({ avvioS: PASSO / 1000 - 7200 }) };
    const s = segni({ altroContenitore: false });
    const prima = await vegliaFinta({ s, a: vecchia, partenza: PASSO + SOGLIA_FERMO_MS - 5 * MIN });
    assert.equal(prima.esito.uscita, USCITA_LAVORA);
    assert.equal(prima.rilasci.length, 0);
    const dopo = await vegliaFinta({ s, a: vecchia, partenza: PASSO + SOGLIA_FERMO_MS + 1000 });
    assert.equal(dopo.rilasci[0].ripresa, '');
    assert.match(dopo.esito.testo, /^Worker fermo da 20 minuti senza segni di vita: biglietto rilasciato con un guasto dichiarato/);
  });

  test('senza la prova si aspetta: macchina in pausa, qualcuno al lavoro, processi non letti, un segno dopo l\'avvio', async () => {
    const dopoAvvio = AVVIO + 20_000;
    const casi = {
      'stesso contenitore, orologio spostato da una pausa': segni({ altroContenitore: false }),
      'un processo lavora': segni({ processi: 1 }),
      'processi non letti': segni({ processiLetti: false }),
      'il worker ha scritto dopo l\'avvio': segni({ passoMs: dopoAvvio }),
      'un salvataggio dopo l\'avvio': segni({ segniPropri: [dopoAvvio] }),
      'un sotto-agente ha scritto dopo l\'avvio': segni({ tracce: { viste: true, attesa: null, elenco: [{ nome: 'worker', ms: PASSO, rigaMs: PASSO }, { nome: 'sotto', ms: dopoAvvio, rigaMs: dopoAvvio }] } }),
      'cartella di un altro biglietto': segni({ mio: false }),
      'transcript non visti': segni({ tracce: { viste: false, attesa: null } }),
    };
    for (const [nome, s] of Object.entries(casi)) {
      const { esito, rilasci } = await vegliaFinta({ s });
      assert.equal(rilasci.length, 0, nome);
      assert.equal(esito.uscita, USCITA_LAVORA, nome);
    }
  });

  test('processi non letti: passati i venti minuti è comunque una ripresa', async () => {
    const { rilasci } = await vegliaFinta({ s: segni({ processiLetti: false }), partenza: PASSO + SOGLIA_FERMO_MS + 1000 });
    assert.match(rilasci[0].ripresa, /ripartito da solo/);
  });

  test('la riga scritta da Claude Code al posto del modello non è un passo del worker', () => {
    const riga = (type, ms, message) => JSON.stringify({ type, timestamp: new Date(ms).toISOString(), message });
    const vera = riga('user', PASSO, { content: [{ type: 'text', text: 'x' }] });
    const finta = riga('assistant', AVVIO + MIN, { model: '<synthetic>', content: [{ type: 'text', text: 'interrotta' }] });
    assert.equal(ultimoPasso([vera, finta]).rigaMs, PASSO);
  });
});

describe('il contenitore riconosciuto', () => {
  const proc = ({ kernel = 'k1', tick = 100, btime = 1000 } = {}) => (p) => ({
    '/proc/sys/kernel/random/boot_id': `${kernel}\n`, '/proc/stat': `cpu 1\nbtime ${btime}\n`, '/proc/1/stat': `1 (in it) S ${'0 '.repeat(18)}${tick} 0 0`,
  }[p] ?? null);

  test('cambia col kernel o col processo 1, non con l\'orologio; illeggibile è vuoto', () => {
    const base = identitaContenitore(proc());
    assert.equal(base, 'k1:100');
    assert.equal(identitaContenitore(proc({ btime: 9000 })), base, 'una pausa sposta btime');
    assert.notEqual(identitaContenitore(proc({ tick: 500 })), base);
    assert.notEqual(identitaContenitore(proc({ kernel: 'k2' })), base);
    assert.equal(identitaContenitore(() => null), '');
  });

  test('il biglietto preso porta il contenitore in cui è nato, e i segni lo confrontano', () => {
    const work = cartella('filo-ripartenza-marcatore-');
    git(work, ['init', '-q', '--initial-branch=main']);
    writeTicket(work, B);
    const nato = identitaContenitore();
    assert.equal(leggiMarcatoreBiglietto(work).macchina || '', nato);
    const leggi = (contenitore) => segniDiVita({ root: work, ticket: B, sessione: SID, configDir: cartella('filo-ripartenza-claude-'), contenitore }).altroContenitore;
    assert.equal(leggi(() => nato), false);
    assert.equal(leggi(() => ''), false, 'non letto: nessuna prova');
    if (nato) assert.equal(leggi(() => 'altro:1'), true);
  });

  test('il campione su disco tiene le uccisioni: dopo una ripartenza i contatori sono da zero', () => {
    const c = aggiornaCampione(null, { memoria: { usataMb: 10, tettoMb: 100, uccisioniSistema: 2, uccisioniComandi: 1 }, ora: '2026-12-26T09:39:55Z', fase: 'unit' });
    assert.equal(c.ultimo.uccisioniSistema, 2);
    assert.equal(c.ultimo.uccisioniComandi, 1);
  });
});

describe('il rilascio e chi riprende', () => {
  test('--se-ripetuta è solo della veglia, e allunga il testo ammesso', () => {
    const veg = { role: 'orchestrator', 'se-ripetuta': 'guasto: x' };
    assert.deepEqual(leggiRipresa({ ...veg, ripresa: 'dove' }), { ripresa: 'dove', seRipetuta: 'guasto: x' });
    assert.match(leggiRipresa({ ...veg, role: 'resolver', ripresa: 'dove' }).errore, /solo con --ripresa e --role orchestrator/);
    assert.match(leggiRipresa(veg).errore, /--se-ripetuta/);
    assert.ok(leggiRipresa({ ...veg, ripresa: 'x'.repeat(RIPRESA_MAX + 1) }).ripresa);
    assert.match(leggiRipresa({ ...veg, ripresa: 'x'.repeat(RIPARTENZA_MAX + 1) }).errore, /il massimo è 4000/);
    assert.match(leggiRipresa({ role: 'resolver', ripresa: 'x'.repeat(RIPRESA_MAX + 1) }).errore, /il massimo è 1000/);
  });

  test('i verdi della punta viaggiano col rilascio, e chi riprende li semina dal testo in busta', () => {
    const prima = cartella('filo-ripartenza-verdi-');
    git(prima, ['init', '-q', '--initial-branch=main']);
    writeFileSync(join(prima, 'a.js'), 'x\n');
    git(prima, ['add', '-A']);
    git(prima, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'a']);
    assert.deepEqual(campoRiavvio('dove', prima), { testo: 'dove' });
    const memo = memoriaSpecVerdi(prima, git(prima, ['rev-parse', 'HEAD']));
    memo.segna(['tests/uno.spec.mjs', 'tests/due.spec.mjs']);
    const campo = campoRiavvio('dove', prima);
    assert.match(campo.verdi, /^Controlli già verdi su [0-9a-f]{40}: \["tests\/due/);

    const dopo = join(cartella('filo-ripartenza-dopo-'), 'clone');
    execFileSync('git', ['clone', '-q', prima, dopo]);
    // La forma in cui il server lo consegna: in busta, coi verdi come ultima riga.
    assert.equal(seminaVerdiDalPiano(dopo, `⟦INIZIO abc⟧ Dov’era\n${campo.testo}\n${campo.verdi}\n⟦FINE abc⟧`), 2);

    memo.segna([`tests/${'x'.repeat(VERDI_MAX)}.spec.mjs`]);
    const lungo = campoRiavvio('dove', prima);
    assert.equal(lungo.verdi, undefined);
    assert.match(lungo.testo, /troppo lungo \(\d+ caratteri\): si rifanno/, 'mai un taglio muto');
  });

  test('chi riprende riceve dov\'era il lavoro, il controllo di sicurezza no', () => {
    const riavvio = { volte: 1, alle: '2026-12-26T09:41:00.000Z', testo: 'dove' };
    const b = { id: 'x', num: '#1', branch: 'worker/x' };
    for (const role of ['new-work', 'verifier', 'fixer']) assert.deepEqual(buildPayload({ ...b, role }, { riavvio }).riavvio, riavvio, role);
    assert.deepEqual(buildPayload({ ...b, role: 'fixer' }, { riavvio, ripresa: { domanda: 'a', risposta: 'b' } }).riavvio, riavvio);
    assert.equal(JSON.stringify(buildPayload({ ...b, role: 'secaudit' }, { riavvio })).includes('dove'), false);
    assert.equal('riavvio' in buildPayload({ ...b, role: 'new-work' }, {}), false);
  });
});

// La strada intera, coi processi e l'avvio veri di questa macchina: dove /proc non c'è (Mac, Windows) la prova non esiste.
const SENZA_PROC = identitaContenitore() ? false : 'senza /proc';
describe('veglia da riga di comando, col contenitore ripartito', { skip: SENZA_PROC }, () => {
  /** Un worker il cui ultimo passo è due minuti prima dell'avvio vero della macchina, con una corsa interrotta a metà. */
  function scena() {
    const avvioMs = letturaMemoria().avvioS * 1000;
    const passoMs = avvioMs - 2 * MIN;
    const base = cartella('filo-ripartenza-cli-');
    const origin = join(base, 'origin.git');
    const work = join(base, 'work');
    mkdirSync(origin); mkdirSync(join(work, '.claude'), { recursive: true });
    git(origin, ['init', '--bare', '-q', '--initial-branch=main']);
    git(work, ['init', '-q', '--initial-branch=main']);
    git(work, ['remote', 'add', 'origin', origin]);
    writeFileSync(join(work, '.gitignore'), '.claude/\n');
    writeFileSync(join(work, 'a.txt'), 'a\n');
    git(work, ['add', '-A']);
    const allora = new Date(passoMs - 10 * MIN).toISOString();
    git(work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'a'], { GIT_COMMITTER_DATE: allora, GIT_AUTHOR_DATE: allora });
    git(work, ['push', '-q', 'origin', 'main']);
    git(work, ['checkout', '-q', '-b', 'worker/x-4028']);
    writeFileSync(join(work, '.claude', 'routine-ticket.json'), JSON.stringify({ ticket: B, since: allora, macchina: 'altra:1' }));
    memoriaSpecVerdi(work, git(work, ['rev-parse', 'HEAD'])).segna(['tests/uno.spec.mjs']);
    writeFileSync(fileCorsa(work), JSON.stringify({ pid: 2 ** 22 + 1, ramo: 'worker/x-4028', inizio: allora, fase: 'lotto 3 di 18', faseDa: allora, memoria: { avvioS: avvioMs / 1000 - 7200 } }));
    const claude = cartella('filo-ripartenza-cli-claude-');
    const sub = join(claude, 'projects', '-home-user-Filo', SID, 'subagents');
    mkdirSync(sub, { recursive: true });
    const f = join(sub, 'agent-w1.jsonl');
    writeFileSync(f, `${JSON.stringify({ type: 'assistant', timestamp: new Date(passoMs).toISOString(), message: { content: [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'npm run finish:check' } }] } })}\n`);
    utimesSync(f, new Date(passoMs), new Date(passoMs));
    return { work, claude };
  }

  async function lancia(risposta) {
    const ricevute = [];
    const srv = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        let json = {}; try { json = JSON.parse(body); } catch (_) {}
        ricevute.push({ url: req.url, body: json });
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ ok: true, ...risposta }));
      });
    });
    await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
    const { work, claude } = scena();
    try {
      const r = await new Promise((done) => {
        execFile(process.execPath, [join(REPO, 'scripts', 'routine-channel.mjs'), 'veglia', B], {
          env: {
            ...senzaSessione(process.env), FILO_ROUTINE_API: `http://127.0.0.1:${srv.address().port}`, FILO_REPO_ROOT: work, FILO_NO_BEAT: '1',
            FILO_VEGLIA_FETTA_MS: '0', CLAUDE_CONFIG_DIR: claude, CLAUDE_CODE_SESSION_ID: SID,
          },
        }, (err, so, se) => done({ code: err ? (err.code ?? 1) : 0, so: String(so || ''), se: String(se || '') }));
      });
      return { ...r, work, rilascio: (ricevute.find((x) => x.url.includes('routineRelease')) || {}).body };
    } finally { srv.close(); }
  }

  test('il server lo rimette in coda: exit 3 al primo sguardo, con testo, verdi, guasto di riserva e nota che si conta', async () => {
    const r = await lancia({ riavvio: 'in_coda' });
    assert.equal(r.code, USCITA_FERMO, `${r.so}\n${r.se}`);
    assert.match(r.so, /^Worker fermato da una ripartenza del contenitore: biglietto rilasciato per la ripresa, il lavoro torna in coda\. Chiudi il giro:/);
    assert.match(r.rilascio.riavvio.testo, /ripartito da solo alle .*lotto 3 di 18/);
    assert.match(r.rilascio.riavvio.verdi, /^Controlli già verdi su [0-9a-f]{40}: \["tests\/uno\.spec\.mjs"\]$/);
    assert.match(r.rilascio.fault, /^guasto: strumento finish-check: /);
    assert.ok(r.rilascio.report.notes.some((n) => n.startsWith(`${NOTA_FERMO} ${NOTA_RIPARTENZA}`)), JSON.stringify(r.rilascio.report.notes));
    assert.ok(!r.rilascio.report.notes.some((n) => n.startsWith('ripresa: la sessione si spegne')), 'non è la fine della sessione');
    assert.ok(JSON.parse(readFileSync(join(r.work, '.claude', 'routine-ticket.json'), 'utf8')).morto, 'il biglietto è segnato finito');
  });

  test('la seconda di fila, o un server che non conosce il campo: chi guida legge un guasto', async () => {
    for (const risposta of [{ riavvio: 'guasto' }, {}]) {
      const r = await lancia(risposta);
      assert.equal(r.code, USCITA_FERMO, r.se);
      assert.match(r.so, /ripartenza del contenitore: biglietto rilasciato con un guasto dichiarato\. Chiudi il giro come dopo un guasto/);
    }
  });
});
