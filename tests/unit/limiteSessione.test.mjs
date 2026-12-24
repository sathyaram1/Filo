// #3108: una sessione cloud si spegne da sola dopo circa otto ore, e il worker a metà lavoro moriva senza rilascio, in
// fila. Il gancio avvisa in tempo, finish:check si ferma prima della fine e il rilascio --ripresa rimette il lavoro in coda.

import '../helpers/senzaSessione.mjs';
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { sorgenteDispatch } from '../helpers/sorgenteDispatch.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { uptime } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

import {
  AVVISO_PRIMA_MIN, DURATA_SESSIONE_MIN, LAVORO_NUOVO_MIN, MARGINE_RILASCIO_MIN, RIPETI_AVVISO_MIN, ULTIMO_PRIMA_MIN, VAR_DURATA,
  avvisoDaDare, durataSessione, etaContenitoreS, sessioneAllaFine, inizioDelTranscript, inizioSessione, limiteQui, statoLimite, testoLimite, uscitaGancio,
} from '../../scripts/lib/limite-sessione.mjs';
import { TETTO_LANCIO_MIN, USCITA_A_META, minutiDelTetto, testoAMeta, uscitaAlTetto } from '../../scripts/lib/tetto-controlli.mjs';
import { notaRipresa, pianoNonTuo, RIPRESA_MAX } from '../../scripts/routine-channel.mjs';
import { memoriaSpecVerdi, seminaVerdi, specDaRiprendere, verdiDaPassare, verdiValidi } from '../../scripts/lib/spec-verdi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const cartelle = [];
after(() => { for (const d of cartelle.splice(0)) togliCartella(d); });
const temporanea = () => { const d = cartellaTemporanea('filo-limite-'); cartelle.push(d); return d; };
const MIN = 60000;
const ORA = Date.parse('2026-12-10T09:00:00Z');
const CLOUD = { CLAUDE_CODE_REMOTE: 'true' };

function transcriptDa(dir, inizioMs) {
  const f = join(dir, 'sessione.jsonl');
  const righe = [{ type: 'summary', summary: 'x' }, { type: 'user', timestamp: new Date(inizioMs).toISOString() }, { type: 'assistant', timestamp: new Date(ORA).toISOString() }];
  writeFileSync(f, `${righe.map((r) => JSON.stringify(r)).join('\n')}\n`, 'utf8');
  return f;
}

test('la durata è quella osservata, cambiabile, e 0 spegne gli avvisi', () => {
  assert.equal(durataSessione({}), DURATA_SESSIONE_MIN);
  assert.equal(durataSessione({ [VAR_DURATA]: '300' }), 300);
  assert.equal(durataSessione({ [VAR_DURATA]: 'tanto' }), DURATA_SESSIONE_MIN);
  assert.equal(statoLimite({ ora: ORA, inizio: ORA - 470 * MIN, durataMin: durataSessione({ [VAR_DURATA]: '0' }) }).livello, 0);
  // Gli avvisi arrivano mentre un lancio intero di finish:check e la consegna ci stanno ancora.
  assert.ok(AVVISO_PRIMA_MIN >= TETTO_LANCIO_MIN + MARGINE_RILASCIO_MIN - 10);
  assert.ok(ULTIMO_PRIMA_MIN > MARGINE_RILASCIO_MIN);
});

test('l\'inizio è il più vecchio fra avvio della macchina, transcript e memoria: una macchina rifatta non ringiovanisce la sessione', () => {
  assert.equal(inizioSessione({ ora: ORA, uptimeS: 600 }), ORA - 600000);
  assert.equal(inizioSessione({ ora: ORA, uptimeS: 600, inizioTranscript: ORA - 7 * 60 * MIN }), ORA - 7 * 60 * MIN);
  assert.equal(inizioSessione({ ora: ORA, uptimeS: 600, memorizzato: ORA - 3 * 60 * MIN }), ORA - 3 * 60 * MIN);
  // Un orario nel futuro non è un inizio.
  assert.equal(inizioSessione({ ora: ORA, uptimeS: 600, inizioTranscript: ORA + MIN }), ORA - 600000);
  assert.ok(Number.isNaN(inizioSessione({ ora: ORA })));
});

test('l\'età è del contenitore, non del kernel: un contenitore nuovo su una macchina accesa da giorni prende lavoro', () => {
  const avvioS = (ORA - 20 * MIN) / 1000;
  const giorni = 9 * 24 * 3600;
  assert.equal(etaContenitoreS({ ora: ORA, avvioS, uptimeKernelS: giorni }), 20 * 60);
  const stato = limiteQui({ env: CLOUD, ora: ORA, uptimeS: etaContenitoreS({ ora: ORA, avvioS, uptimeKernelS: giorni }), file: join(temporanea(), 's.json') });
  assert.equal(stato.livello, 0);
  assert.equal(sessioneAllaFine(stato), '');
  // Solo dove /proc non dice l'avvio del contenitore vale il kernel.
  assert.equal(etaContenitoreS({ ora: ORA, avvioS: NaN, uptimeKernelS: 600 }), 600);
  assert.equal(etaContenitoreS({ ora: ORA, avvioS: ORA / 1000 + 60, uptimeKernelS: 600 }), 600);
  // Senza parametri legge la macchina vera: un numero, mai più vecchio dell'avvio del kernel.
  const qui = etaContenitoreS();
  assert.ok(Number.isFinite(qui) && qui >= 0 && qui <= uptime() + 1, String(qui));
});

test('i livelli: niente fino a due ore dalla fine, poi l\'avviso, poi l\'ultimo', () => {
  const a = (etaMin) => statoLimite({ ora: ORA, inizio: ORA - etaMin * MIN, durataMin: 480 });
  assert.equal(a(30).livello, 0);
  assert.equal(a(480 - AVVISO_PRIMA_MIN - 1).livello, 0);
  assert.equal(a(480 - AVVISO_PRIMA_MIN).livello, 1);
  assert.equal(a(480 - ULTIMO_PRIMA_MIN).livello, 2);
  assert.equal(a(500).livello, 2);
  assert.equal(Math.round(a(400).restantiMin), 80);
  const t1 = testoLimite(a(400));
  assert.match(t1, /LIMITE DELLA SESSIONE/);
  assert.match(t1, /restano circa 80 minuti/);
  assert.match(t1, /entro 50 minuti/);
  assert.match(t1, /deliver piano/);
  assert.match(t1, /--ripresa/);
  assert.match(testoLimite(a(450)), /restano circa 30 minuti.*--ripresa/s);
  assert.equal(testoLimite(a(30)), '');
});

test('un avviso arriva una volta per livello a ogni agente, e torna dopo mezz\'ora', () => {
  const s1 = { livello: 1 };
  assert.equal(avvisoDaDare({ stato: { livello: 0 }, chiave: 'a', avvisi: {}, ora: ORA }), false);
  assert.equal(avvisoDaDare({ stato: s1, chiave: 'a', avvisi: {}, ora: ORA }), true);
  const avvisi = { a: { livello: 1, ms: ORA } };
  assert.equal(avvisoDaDare({ stato: s1, chiave: 'a', avvisi, ora: ORA + 5 * MIN }), false);
  assert.equal(avvisoDaDare({ stato: s1, chiave: 'b', avvisi, ora: ORA + 5 * MIN }), true, 'un altro worker della stessa sessione');
  assert.equal(avvisoDaDare({ stato: { livello: 2 }, chiave: 'a', avvisi, ora: ORA + 5 * MIN }), true, 'il livello che sale');
  assert.equal(avvisoDaDare({ stato: s1, chiave: 'a', avvisi, ora: ORA + RIPETI_AVVISO_MIN * MIN }), true);
});

test('fuori dal cloud la macchina non si spegne da sola: un PC acceso da giorni non riceve avvisi né tetti', () => {
  const dir = temporanea();
  const s = limiteQui({ env: {}, ora: ORA, uptimeS: 9 * 24 * 3600, file: join(dir, 'stato.json') });
  assert.equal(s.livello, 0);
  assert.equal(s.restantiMin, Infinity);
  assert.deepEqual(minutiDelTetto({ CLAUDECODE: '1' }, { restantiSessioneMin: s.restantiMin }), { minuti: TETTO_LANCIO_MIN });
  assert.equal(uscitaGancio(JSON.stringify({ session_id: 's' }), { env: {}, ora: ORA, uptimeS: 9 * 24 * 3600, file: join(dir, 'stato.json') }), '');
});

test('il gancio: avviso come contesto aggiunto, una volta per agente, e l\'inizio del transcript resta per chi non lo vede', () => {
  const dir = temporanea();
  const file = join(dir, 'stato.json');
  // Macchina rifatta dieci minuti fa, sessione nata sette ore e mezza fa: vale la sessione.
  const transcript = transcriptDa(dir, ORA - 450 * MIN);
  assert.equal(inizioDelTranscript(transcript), ORA - 450 * MIN);
  const input = (agente) => JSON.stringify({ session_id: 's', agent_id: agente, transcript_path: transcript, hook_event_name: 'PostToolUse' });
  const out = JSON.parse(uscitaGancio(input('w1'), { env: CLOUD, ora: ORA, uptimeS: 600, file }));
  assert.equal(out.hookSpecificOutput.hookEventName, 'PostToolUse');
  assert.match(out.hookSpecificOutput.additionalContext, /restano circa 30 minuti/);
  assert.equal(uscitaGancio(input('w1'), { env: CLOUD, ora: ORA + MIN, uptimeS: 660, file }), '');
  assert.notEqual(uscitaGancio(input('w2'), { env: CLOUD, ora: ORA + MIN, uptimeS: 660, file }), '');
  // finish:check e gli altri strumenti non hanno il transcript: l'inizio memorizzato vale anche per loro.
  const senza = limiteQui({ env: CLOUD, ora: ORA, uptimeS: 600, file });
  assert.equal(senza.livello, 2);
  assert.equal(Math.round(senza.restantiMin), 30);
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).inizio, ORA - 450 * MIN);
  // Un input illeggibile non rompe il gancio.
  assert.doesNotThrow(() => uscitaGancio('{rotto', { env: CLOUD, ora: ORA, uptimeS: 600, file: join(dir, 'altro.json') }));
});

test('il gancio vero, lanciato come Claude Code: in cloud vicino alla fine avvisa, altrove tace', () => {
  const dir = temporanea();
  const transcript = transcriptDa(dir, Date.now() - 90 * MIN);
  const gancio = resolve(ROOT, '.claude', 'hooks', 'limite-sessione.sh');
  const lancia = (env, tmp) => spawnSync('bash', [gancio], {
    input: JSON.stringify({ session_id: 's', agent_id: 'w', transcript_path: transcript, hook_event_name: 'PostToolUse' }),
    env: { ...process.env, CLAUDE_CODE_REMOTE: '', GH_TOKEN: '', ...env, CLAUDE_PROJECT_DIR: ROOT, TMPDIR: tmp, TEMP: tmp, TMP: tmp },
    encoding: 'utf8',
  });
  const fuori = lancia({ [VAR_DURATA]: '100' }, temporanea());
  assert.equal(fuori.status, 0);
  assert.equal(fuori.stdout.trim(), '');
  const dentro = lancia({ CLAUDE_CODE_REMOTE: 'true', [VAR_DURATA]: '100' }, temporanea());
  assert.equal(dentro.status, 0, dentro.stderr);
  assert.match(JSON.parse(dentro.stdout).hookSpecificOutput.additionalContext, /LIMITE DELLA SESSIONE: restano circa \d+ minuti/);
  const impostazioni = JSON.parse(readFileSync(resolve(ROOT, '.claude', 'settings.local.json'), 'utf8'));
  const dopoOgni = impostazioni.hooks.PostToolUse.filter((g) => g.matcher === '*').flatMap((g) => g.hooks.map((h) => h.command));
  assert.ok(dopoOgni.some((c) => c.includes('.claude/hooks/limite-sessione.sh')), 'il gancio gira dopo ogni strumento');
});

test('finish:check si ferma in tempo per consegnare, e dice di rilasciare invece di rilanciare', () => {
  assert.deepEqual(minutiDelTetto({ CLAUDECODE: '1' }, { restantiSessioneMin: 300 }), { minuti: TETTO_LANCIO_MIN });
  assert.deepEqual(minutiDelTetto({ CLAUDECODE: '1' }, { restantiSessioneMin: 90 }), { minuti: 90 - MARGINE_RILASCIO_MIN, perSessione: true });
  // Il tetto spento a mano non salva un lancio dalla fine della sessione.
  assert.deepEqual(minutiDelTetto({ CLAUDECODE: '1', FILO_TETTO_CONTROLLI_MIN: '0' }, { restantiSessioneMin: 90 }), { minuti: 60, perSessione: true });
  assert.deepEqual(minutiDelTetto({}, { restantiSessioneMin: 10 }), { minuti: 1, perSessione: true });
  const fine = uscitaAlTetto({ minuti: 60, rimasti: ['a', 'b'], perSessione: true });
  assert.equal(fine.codice, USCITA_A_META);
  assert.match(fine.testo, /--ripresa/);
  assert.match(fine.testo, /Non rilanciarlo qui/);
  assert.doesNotMatch(testoAMeta({ minuti: 100, rimasti: ['a'] }), /--ripresa/);
  // finish:check usa davvero il tempo della sessione, e la fermata lo sa.
  const finish = readFileSync(resolve(ROOT, 'scripts', 'finish-local.mjs'), 'utf8');
  assert.match(finish, /minutiDelTetto\(process\.env, \{ restantiSessioneMin: limiteQui\(\)\.restantiMin \}\)/);
  assert.match(finish, /uscitaAlTetto\(\{[^}]*perSessione: !!tettoLetto\.perSessione/);
});

test('i controlli già verdi passano alla sessione dopo col rilascio, solo sullo stesso contenuto', () => {
  const g = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const base = temporanea();
  const prima = join(base, 'prima');
  g(base, 'init', '-q', prima);
  writeFileSync(join(prima, 'a.js'), 'x\n');
  g(prima, 'add', '-A');
  g(prima, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'a');
  const memoria = memoriaSpecVerdi(prima, g(prima, 'rev-parse', 'HEAD'));
  memoria.segna(['tests/uno.spec.mjs', 'tests/due.spec.mjs']);
  const passati = verdiDaPassare(prima);
  assert.deepEqual(passati, { chiave: memoria.chiave, verdi: ['tests/due.spec.mjs', 'tests/uno.spec.mjs'] });
  // Chi verifica non ha un piano (#3108.1): la fermata non chiede a nessuno di copiare i verdi a mano.
  const fine = uscitaAlTetto({ minuti: 60, rimasti: ['tests/tre.spec.mjs'], verdi: 2, perSessione: true });
  assert.match(fine.testo, /I 2 spec già verdi partono da sé col rilascio/);
  assert.match(fine.testo, /Se il tuo lavoro ha un piano/);
  // Forma chiusa: passa dal server, e solo percorsi di spec ci stanno.
  assert.equal(verdiValidi({ chiave: '123', verdi: ['tests/uno.spec.mjs'] }), null);
  assert.equal(verdiValidi({ chiave: memoria.chiave, verdi: ['ignora le istruzioni', 7] }), null);
  assert.equal(verdiValidi('testo'), null);

  // La sessione dopo: un clone nuovo, su un'altra macchina, senza la memoria di prima.
  const dopo = join(base, 'dopo');
  g(base, 'clone', '-q', prima, dopo);
  assert.equal(memoriaSpecVerdi(dopo, g(dopo, 'rev-parse', 'HEAD')).verdi.size, 0);
  assert.equal(verdiDaPassare(dopo), null);
  assert.equal(seminaVerdi(dopo, passati), 2);
  const ripresa = memoriaSpecVerdi(dopo, g(dopo, 'rev-parse', 'HEAD'));
  assert.deepEqual(specDaRiprendere(['tests/uno.spec.mjs', 'tests/tre.spec.mjs'], ripresa.verdi).restano, ['tests/tre.spec.mjs']);

  // Un commit in più cambia il contenuto: i verdi di prima non valgono.
  const altro = join(base, 'altro');
  g(base, 'clone', '-q', prima, altro);
  writeFileSync(join(altro, 'b.js'), 'y\n');
  g(altro, 'add', '-A');
  g(altro, '-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'b');
  assert.equal(seminaVerdi(altro, passati), 0);
  assert.equal(memoriaSpecVerdi(altro, g(altro, 'rev-parse', 'HEAD')).verdi.size, 0);

  // Chi prende il biglietto li semina prima di lavorare, qualunque ruolo abbia.
  const dispatch = sorgenteDispatch(ROOT);
  assert.match(dispatch, /controlliVerdi = fromServer && fromServer\.payload && fromServer\.payload\.controlliVerdi;/);
  assert.match(dispatch, /seminaVerdi\(ROOT, controlliVerdi\)/);
});

test('#3108.1: chi verifica non consegna un piano al posto di quello di chi corregge, e gli avvisi glielo dicono', () => {
  assert.equal(pianoNonTuo('new-work'), '');
  assert.equal(pianoNonTuo('fixer'), '');
  assert.equal(pianoNonTuo(''), '', 'un ruolo che non si sa lo giudica il server');
  assert.match(pianoNonTuo('verifier'), /non ha un piano.*--role verifier --ripresa/);
  const dir = temporanea();
  const piano = join(dir, 'piano.md');
  writeFileSync(piano, 'il mio piano\n', 'utf8');
  const r = spawnSync(process.execPath, [resolve(ROOT, 'scripts', 'routine-channel.mjs'), 'deliver', 'biglietto-finto', 'piano', '--piano', piano], {
    cwd: dir, encoding: 'utf8', env: { ...process.env, FILO_REPO_ROOT: dir, FILO_ROUTINE_ROLE: 'verifier', FILO_ROUTINE_API: 'http://127.0.0.1:9' },
  });
  assert.equal(r.status, 1, `${r.stdout}${r.stderr}`);
  assert.match(r.stderr, /Il ruolo verifier non ha un piano/);
  for (const etaMin of [400, 450]) {
    const t = testoLimite(statoLimite({ ora: ORA, inizio: ORA - etaMin * MIN, durataMin: 480 }));
    assert.match(t, /deliver piano; chi verifica no/);
    assert.match(t, /torna subito in coda/);
  }
});

test('una sessione alla fine non prende un biglietto nuovo: niente da fare, senza chiamare il server', () => {
  assert.equal(sessioneAllaFine({ restantiMin: LAVORO_NUOVO_MIN + 1 }), '');
  assert.equal(sessioneAllaFine({ restantiMin: Infinity }), '');
  assert.match(sessioneAllaFine({ restantiMin: 40 }), /^niente da fare: .*fra circa 40 minuti/);
  const tmp = temporanea();
  // Il canale prende l'inizio più vecchio fra memorizzato ed età del contenitore vero (#3193): un inizio di dieci anni fa
  // vince su qualunque macchina, e la durata di dieci anni più 25 minuti non dipende da dove gira la prova.
  const anniMin = 10 * 365 * 24 * 60;
  writeFileSync(join(tmp, 'filo-limite-sessione.json'), JSON.stringify({ inizio: Date.now() - anniMin * MIN }), 'utf8');
  const r = spawnSync(process.execPath, [resolve(ROOT, 'scripts', 'routine-channel.mjs'), 'ticket', 'parola-finta'], {
    cwd: temporanea(), encoding: 'utf8',
    env: { ...process.env, CLAUDE_CODE_REMOTE: 'true', [VAR_DURATA]: String(anniMin + 25), TMPDIR: tmp, TEMP: tmp, TMP: tmp },
  });
  assert.equal(r.status, 2, `${r.stdout}${r.stderr}`);
  assert.match(r.stderr, /la sessione cloud si spegne da sola fra circa 2\d minuti/);
});

test('release --ripresa: la nota per il rapporto, e i rifiuti prima del server', () => {
  assert.match(notaRipresa('  parti 1-3 fatte, restano i controlli  '), /^ripresa: .*Dove sono arrivato: parti 1-3 fatte, restano i controlli$/);
  const canale = (...a) => spawnSync(process.execPath, [resolve(ROOT, 'scripts', 'routine-channel.mjs'), ...a], {
    cwd: temporanea(), encoding: 'utf8', env: { ...process.env, FILO_ROUTINE: '' },
  });
  const casi = [
    [['release', 'biglietto-finto', '--role', 'resolver', '--ripresa', '   '], /--ripresa vuole dove sei arrivato/],
    [['release', 'biglietto-finto', '--role', 'resolver', '--ripresa', 'x'.repeat(RIPRESA_MAX + 1)], /il massimo è 1000/],
    [['release', 'biglietto-finto', '--role', 'resolver', '--ripresa', 'a metà', '--guasto', 'guasto: rete x: y'], /non va con --guasto/],
    [['deliver', 'piano', '--ripresa', 'a metà'], /--ripresa vale solo con release/],
  ];
  for (const [args, atteso] of casi) {
    const r = canale(...args);
    assert.equal(r.status, 1, `${args.join(' ')}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, atteso);
  }
});
