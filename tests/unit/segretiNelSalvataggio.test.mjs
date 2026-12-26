// Sentinella: un biglietto vivo o una chiave di accesso non escono sul repo pubblico (#3154). Il 12/12/2026 una routine ha
// incollato il suo biglietto come valore d'esempio: tolto all'Edit dopo, il salvataggio di mezzo l'aveva già spinto.
// Regole: scripts/lib/segreti-nel-lavoro.mjs. Qui i valori veri di forma nascono a caso, mai scritti nel file.

import '../helpers/senzaSessione.mjs';
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, git, mettiControlli, mettiControlliVeri, remoto, rigaJson, runHookRaw, scene, stdinEdit, togliScene } from '../helpers/scenaHook.mjs';
import { FORSE_SEGRETI, bigliettiNoti, chiaveFinta, formeChiave, segretiInScena, segretiNelTesto } from '../../scripts/lib/segreti-nel-lavoro.mjs';
import { installaControlloSpedizione } from '../../scripts/lib/copie-di-dati.mjs';

const { commitRestante, pushRamoCorrente } = await import('../../scripts/routine-channel.mjs');

after(togliScene);

const RAMO = 'worker/prova';
const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
// Senza parole né file dentro: una estratta a caso che per caso sembra finta farebbe un rosso ogni mille giri.
function aCaso(prefisso, n, alfabeto = ALFABETO) {
  for (;;) {
    const v = prefisso + [...randomBytes(n)].map((b) => alfabeto[b % alfabeto.length]).join('');
    if (!chiaveFinta(v)) return v;
  }
}
const biglietto = () => randomBytes(32).toString('base64url');
const HEX = '0123456789abcdef';
const CHIAVI = () => ({
  openrouter: aCaso('sk-or-v1-', 64, HEX),
  anthropic: aCaso('sk-ant-api03-', 95),
  github: aCaso('ghp_', 36),
  'token di una app GitHub': aCaso('ghs_', 36),
  'github fine': aCaso('github_pat_', 82),
  google: aCaso('AIza', 35),
  aws: aCaso('AKIA', 16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'),
  slack: aCaso('xoxb-', 50),
  gitlab: aCaso('glpat-', 20),
  jwt: `eyJ${aCaso('', 40)}.eyJ${aCaso('', 90)}.${aCaso('', 43)}`,
  tavily: aCaso('tvly-dev-', 32),
  stripe: aCaso('sk_live_', 24),
  'stripe di prova': aCaso('sk_test_', 24),
  'bot Telegram': `${aCaso('', 10, '2468')}:AA${aCaso('', 33)}`,
});
const RSA = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
const pem = () => RSA.export({ type: 'pkcs8', format: 'pem' });
const righe64 = (n) => Array.from({ length: n }, () => aCaso('', 64)).join('\n');
const PRIVATE = {
  pkcs8: pem,
  'RSA cifrata nel formato tradizionale': () => RSA.export({ type: 'pkcs1', format: 'pem', cipher: 'aes-256-cbc', passphrase: 'x' }),
  PGP: () => `-----BEGIN PGP ${'PRIVATE'} KEY BLOCK-----\n\n${righe64(12)}\n=${aCaso('', 4)}\n-----END PGP ${'PRIVATE'} KEY BLOCK-----\n`,
  PuTTY: () => `Private-Lines: 14\n${righe64(14)}\nPrivate-MAC: x\n`,
  'Ed25519 su una riga, senza intestazione': () => generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
  'EC su una riga, senza intestazione': () => generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64'),
};

function ramo(controlli = mettiControlli) {
  const s = scene();
  git(s.work, ['checkout', '-q', '-b', RAMO]);
  controlli(s.work);
  const ticket = biglietto();
  appendFileSync(join(s.work, '.git', 'info', 'exclude'), '\n.claude/routine-ticket.json\n.claude/routine-beat-hook.stamp\n.claude/biglietti/\n');
  writeFileSync(join(s.work, '.claude', 'routine-ticket.json'), JSON.stringify({ ticket, since: new Date().toISOString() }));
  // Il battito che l'hook rilancia non è di queste prove.
  writeFileSync(join(s.work, '.claude', 'routine-beat-hook.stamp'), '');
  mkdirSync(join(s.work, 'tests'), { recursive: true });
  return { ...s, ticket };
}
const salva = (s, file, testo) => { writeFileSync(join(s.work, file), testo); return runHookRaw(s.work, stdinEdit(join(s.work, file))); };
const commitAMano = (s, msg) => { git(s.work, ['add', '-A']); git(s.work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', msg]); };
const storiaSuOrigin = (s) => (remoto(s.work, RAMO) ? git(s.origin, ['log', '-p', '--text', '--cc', '--format=%B', RAMO]) : '');
const suOrigin = (s, f) => git(s.origin, ['show', `${RAMO}:${f}`]);

describe('il salvataggio automatico', () => {
  test('il biglietto incollato in una prova non parte, la sessione lo sa, e corretto il file parte senza lasciarlo nella storia', () => {
    const s = ramo();
    salva(s, 'tests/veglia.test.mjs', "assert.equal(corto('abc'), 'abc');\n");
    writeFileSync(join(s.work, 'altro.js'), 'export const a = 1;\n');
    const r = salva(s, 'tests/veglia.test.mjs', `assert.equal(corto('${s.ticket}'), 'abc');\n`);
    assert.equal(r.status, 0);
    assert.ok(!storiaSuOrigin(s).includes(s.ticket), 'il biglietto è arrivato sul repo pubblico');
    assert.ok(!git(s.work, ['log', '-p', '--format=%B', RAMO]).includes(s.ticket), 'nemmeno in un commit locale');
    assert.equal(suOrigin(s, 'altro.js'), 'export const a = 1;', 'il resto del lavoro parte');
    const avviso = JSON.parse(rigaJson(r)).hookSpecificOutput.additionalContext;
    assert.match(avviso, /NON committo e NON spedisco tests\/veglia\.test\.mjs \(il biglietto di una sessione\)/);
    assert.match(avviso, /valore finto .* composto a pezzi/);
    assert.ok(!r.stdout.includes(s.ticket) && !r.stderr.includes(s.ticket), 'l\'avviso non ripete il valore');

    const dopo = salva(s, 'tests/veglia.test.mjs', "assert.equal(corto('biglietto-finto'), 'abc');\n");
    assert.equal(rigaJson(dopo), undefined, 'corretto, niente avvisi');
    assert.match(suOrigin(s, 'tests/veglia.test.mjs'), /biglietto-finto/);
    assert.ok(!storiaSuOrigin(s).includes(s.ticket));
  });

  test('un file nuovo col biglietto resta visibile a git, e parte appena corretto', () => {
    const s = ramo();
    salva(s, 'nota.md', `il mio biglietto: ${s.ticket}\n`);
    assert.match(git(s.work, ['status', '--porcelain']), /\?\? nota\.md/);
    salva(s, 'nota.md', 'il mio biglietto: tolto\n');
    assert.equal(suOrigin(s, 'nota.md'), 'il mio biglietto: tolto');
    assert.ok(!storiaSuOrigin(s).includes(s.ticket));
  });

  test('ogni forma di chiave resta fuori, anche in un file di codice o in UTF-16', () => {
    const s = ramo();
    for (const [nome, v] of Object.entries(CHIAVI())) {
      const r = salva(s, 'tests/chiave.mjs', `const k = '${v}';\n`);
      assert.match(r.stdout, /tests\/chiave\.mjs \(una chiave di accesso/, nome);
      assert.ok(!storiaSuOrigin(s).includes(v), `${nome} è arrivata sul repo pubblico`);
    }
    for (const [nome, fa] of Object.entries(PRIVATE)) {
      const p = fa();
      for (const testo of [p, JSON.stringify({ private_key: p })]) assert.match(salva(s, 'tests/chiave.mjs', testo).stdout, /una chiave privata/, nome);
    }
    writeFileSync(join(s.work, 'uscita.txt'), Buffer.from(`\ufeff${s.ticket}\r\n`, 'utf16le'));
    assert.match(salva(s, 'tests/chiave.mjs', 'export {};\n').stdout, /uscita\.txt \(il biglietto/);
    assert.ok(!git(s.origin, ['ls-tree', '-r', '--name-only', RAMO]).includes('uscita.txt'));
  });

  test('il biglietto nel nome di un file vuoto non parte, e l\'avviso non lo ripete', () => {
    const s = ramo();
    writeFileSync(join(s.work, 'tests', s.ticket), '');
    const r = salva(s, 'a.js', 'a\n');
    assert.match(r.stdout, /NON committo e NON spedisco tests\/… \(il biglietto di una sessione, nel nome del file\)/);
    assert.ok(!r.stdout.includes(s.ticket) && !r.stderr.includes(s.ticket));
    assert.equal(suOrigin(s, 'a.js'), 'a');
    assert.ok(!git(s.origin, ['ls-tree', '-r', '--name-only', RAMO]).includes(s.ticket));
    commitAMano(s, 'a mano');
    assert.match(salva(s, 'a.js', 'a2\n').stdout, /NON spedisco il ramo: tests\/… \(/);
    assert.ok(!git(s.origin, ['ls-tree', '-r', '--name-only', RAMO]).includes(s.ticket));
  });

  test('con un file del controllo rotto a metà modifica il ramo aspetta e dice perché, e il biglietto si trova lo stesso', () => {
    for (const rotto of ['src/shared/guardianoStatico.js', 'scripts/lib/routine-ticket.mjs']) {
      const s = ramo(mettiControlliVeri);
      salva(s, 'a.js', 'a\n');
      const buono = readFileSync(join(s.work, rotto), 'utf8');
      writeFileSync(join(s.work, rotto), `${buono}\n}{ a metà`);
      const r = salva(s, 'b.js', `const t = '${s.ticket}';\n`);
      assert.ok(!storiaSuOrigin(s).includes(s.ticket), `${rotto}: il biglietto è arrivato sul repo pubblico`);
      if (rotto.startsWith('src/')) assert.match(r.stdout, /NON spedisco b\.js \(il biglietto di una sessione\)/);
      const chiave = salva(s, 'b.js', `const k = '${CHIAVI().github}';\n`);
      assert.match(chiave.stdout, /NON spedisco il ramo: il controllo d[^"]* \([^)]*(?:Unexpected|Invalid)[^)]*\)/, rotto);
      assert.equal(remoto(s.work, `${RAMO}`) && git(s.origin, ['ls-tree', '--name-only', RAMO]).includes('b.js'), false, rotto);
      writeFileSync(join(s.work, rotto), buono);
      salva(s, 'b.js', "const k = 'niente';\n");
      assert.equal(suOrigin(s, 'b.js'), "const k = 'niente';", `${rotto}: rimesso a posto, il ramo parte`);
      assert.ok(!storiaSuOrigin(s).includes(s.ticket));
    }
  });

  test('un ramo nato prima dei segreti usa il controllo accanto all\'hook', () => {
    const s = ramo((work) => {
      mkdirSync(join(work, 'scripts'), { recursive: true });
      writeFileSync(join(work, 'scripts', 'copie-in-scena.mjs'), '// un controllo di prima\n');
    });
    writeFileSync(join(s.work, 'b.js'), `const t = '${s.ticket}';\n`);
    const r = spawnSync('bash', [join(ROOT, '.claude', 'hooks', 'auto-commit-merge.sh')], {
      cwd: s.work, encoding: 'utf8', input: stdinEdit(join(s.work, 'b.js')), env: { ...process.env, CLAUDE_PROJECT_DIR: s.work },
    });
    assert.match(r.stdout, /NON committo e NON spedisco b\.js/);
    assert.ok(!storiaSuOrigin(s).includes(s.ticket));
  });

  test('una chiave finta, una già pubblica su main e un file che ne aveva già una non fermano niente', () => {
    const s = ramo();
    const pubblica = aCaso('AIza', 35);
    git(s.work, ['checkout', '-q', 'main']);
    writeFileSync(join(s.work, 'config.js'), `export const chiave = '${pubblica}';\n`);
    git(s.work, ['add', 'config.js']);
    git(s.work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-q', '-m', 'config']);
    git(s.work, ['push', '-q', 'origin', 'main']);
    git(s.work, ['checkout', '-q', RAMO]);
    git(s.work, ['merge', '-q', '--no-edit', 'main']);
    // A pezzi: intere, il cancello del server le prende per vere e rifiuta il ramo.
    const finte = [['sk-', 'or-v1-0123456789abcdef0123456789abcdef'], ['gh', 'p_chiavefintaPerLeProve00000000000000'], ['sk-', 'loading-spinner-molto-grande'],
      ['sk-', 'or-v1-own-key-962962'], ['AI', 'zaSyD-scritta-dopo-in-chiaro']].map((p) => `'${p.join('')}'`).concat(`/-----BEGIN ${'PRIVATE'} KEY-----/`);
    const r = salva(s, 'tests/finte.mjs', `${finte.join(';\n')};\nconst p = '${pubblica}';\n`);
    assert.equal(rigaJson(r), undefined, r.stdout);
    assert.match(suOrigin(s, 'tests/finte.mjs'), new RegExp(pubblica));
  });
});

describe('le altre strade che spediscono', () => {
  test('un segreto entrato in un commit a mano e già corretto esce dalla storia, messaggio compreso, e il lavoro parte', () => {
    const s = ramo();
    salva(s, 'a.js', 'a\n');
    writeFileSync(join(s.work, 'b.js'), `const t = '${s.ticket}';\n`);
    commitAMano(s, `provo con ${s.ticket}`);
    const fermo = salva(s, 'a.js', 'a2\n');
    assert.match(fermo.stdout, /NON spedisco il ramo: b\.js \(il biglietto di una sessione\)/);
    assert.ok(!storiaSuOrigin(s).includes(s.ticket));
    const r = salva(s, 'b.js', "const t = 'finto';\n");
    assert.match(r.stdout, /c'era un segreto/);
    assert.equal(suOrigin(s, 'b.js'), "const t = 'finto';");
    assert.equal(suOrigin(s, 'a.js'), 'a2');
    assert.ok(!storiaSuOrigin(s).includes(s.ticket));
  });

  test('un push a mano si ferma, anche dopo una fusione, e il motivo dice cosa fare senza ripetere il valore', () => {
    const s = ramo();
    commitAMano(s, 'strumenti');
    assert.equal(installaControlloSpedizione(s.work), 'installato');
    git(s.work, ['push', '-q', 'origin', RAMO]);
    writeFileSync(join(s.work, 'b.js'), `const t = '${s.ticket}';\n`);
    commitAMano(s, 'b');
    git(s.work, ['checkout', '-q', '-b', 'laterale', 'HEAD~1']);
    writeFileSync(join(s.work, 'c.js'), 'c\n');
    commitAMano(s, 'c');
    git(s.work, ['checkout', '-q', RAMO]);
    git(s.work, ['-c', 'user.email=t@t', '-c', 'user.name=t', 'merge', '-q', '--no-edit', 'laterale']);
    assert.throws(() => git(s.work, ['push', '-q', 'origin', RAMO]), (e) => /b\.js \(il biglietto di una sessione\)[\s\S]*git reset --soft/.test(e.stderr) && !e.stderr.includes(s.ticket));
    const p = pushRamoCorrente(s.work, { env: {} });
    assert.equal(p.ok, false);
    assert.match(p.reason, /NON spedisco il ramo/);
    assert.ok(!storiaSuOrigin(s).includes(s.ticket));
  });

  test('il rilascio non committa un file nato da shell col biglietto: si ferma e lo dice, corretto parte', () => {
    const s = ramo();
    writeFileSync(join(s.work, 'log.txt'), `release ${s.ticket}\n`);
    const c = commitRestante(s.work, { env: {} });
    assert.equal(c.ok, false);
    assert.match(c.reason, /log\.txt \(il biglietto di una sessione\)/);
    writeFileSync(join(s.work, 'log.txt'), 'release\n');
    assert.equal(commitRestante(s.work, { env: {} }).ok, true);
    assert.equal(pushRamoCorrente(s.work, { env: {} }).ok, true);
    assert.equal(suOrigin(s, 'log.txt'), 'release');
  });
});

describe('le regole', () => {
  test('si riconoscono il biglietto del giro, quello di una sessione locale e quello nella variabile', () => {
    const s = ramo();
    const [locale, daEnv] = [biglietto(), biglietto()];
    mkdirSync(join(s.work, '.claude', 'biglietti'), { recursive: true });
    writeFileSync(join(s.work, '.claude', 'biglietti', 'sessione-1.json'), JSON.stringify({ ticket: locale, fp: 'a'.repeat(64), natoIl: 1 }));
    assert.deepEqual(new Set(bigliettiNoti(s.work, { FILO_ROUTINE_TICKET: daEnv })), new Set([s.ticket, locale, daEnv]));
    writeFileSync(join(s.work, 'x.md'), `${locale}\n`);
    git(s.work, ['add', '-A']);
    assert.deepEqual(segretiInScena(s.work).map((x) => [x.file, x.cosa]), [['x.md', 'il biglietto di una sessione']]);
  });

  test('questo file non porta chiavi scritte intere, nemmeno finte: il cancello di fusione rifiuterebbe il ramo', () => {
    segretiNelTesto('');
    const righe = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n');
    const intere = righe.flatMap((r, i) => (globalThis.SN_GUARDIANO_STATICO.FORME_CHIAVE.some((re) => re.test(r)) ? [i + 1] : []));
    assert.deepEqual(intere, []);
  });

  test('il filtro senza node prende ogni segreto che node riconosce, e l\'hook ha lo stesso', () => {
    const filtro = new RegExp(FORSE_SEGRETI);
    for (let i = 0; i < 50; i++) {
      for (const [nome, v] of Object.entries({ ...CHIAVI(), biglietto: biglietto() })) {
        assert.ok(filtro.test(v), nome);
        assert.equal(segretiNelTesto(`x = "${v}"`, { biglietti: nome === 'biglietto' ? [v] : [] }).length, 1, nome);
      }
    }
    // Una riga per volta: il filtro è grep, e basta che ne prenda una.
    for (const [nome, fa] of Object.entries(PRIVATE)) {
      for (let i = 0; i < (nome.includes('senza intestazione') ? 200 : 1); i++) {
        const v = fa();
        assert.ok(v.split('\n').some((r) => filtro.test(r)), nome);
        assert.equal(segretiNelTesto(v).length > 0, true, nome);
      }
    }
    // Una forma aggiunta all'elenco vero vuole qui il suo esempio, o il filtro la lascerebbe passare con la prova verde.
    const esempi = [...Object.values(CHIAVI()), ...Object.values(PRIVATE).map((fa) => fa())];
    for (const re of formeChiave()) assert.ok(esempi.some((e) => e.search(re) >= 0), `manca un esempio di ${re.source.slice(0, 60)}`);
    const hook = readFileSync(join(ROOT, '.claude', 'hooks', 'auto-commit-merge.sh'), 'utf8');
    assert.equal((/^FORSE_SEGRETI='(.*)'$/m.exec(hook) || [])[1], FORSE_SEGRETI);
  });
});
