// L'elenco del lavoro settimanale (#2501): i registri delle corse della suite diventano «quale prova è rossa, da quale
// fusione» e le instabili a parte. Un elenco sbagliato manda il lavoro settimanale a correggere la fusione sbagliata.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { casoDelRosso, leggiRegistro, rossiDaCorse, testoElenco } from '../../scripts/lib/rossiSuite.mjs';
import { righeRegistro, verdetto } from '../../scripts/suite-verdict.mjs';
import { leggiArgomenti, leggiCorse, ordinaCorse, repoDaRemoto } from '../../scripts/rossi-della-suite.mjs';

const P = (n) => `tests/p${n}.spec.mjs › caso ${n}`;
const reg = (completo, rossi = [], instabili = []) => ({ completo, rossi: new Set(rossi), instabili: new Set(instabili) });
const corsa = (sha, registro) => ({ sha, url: `https://x/${sha}`, quando: sha, registro });

describe('il registro di una corsa', () => {
  test('dal verdetto al log e ritorno: esito, rossi nuovi e instabili, coi timestamp di GitHub davanti', () => {
    const json = { suites: [{ title: 'a.spec.mjs', file: 'a.spec.mjs', specs: [
      { title: 'rotto', line: 3, tests: [{ results: [{ status: 'failed' }], status: 'unexpected' }] },
      { title: 'ballerino', line: 9, tests: [{ results: [{ status: 'failed' }, { status: 'passed' }], status: 'flaky' }] },
      { title: 'buono', line: 12, tests: [{ results: [{ status: 'passed' }], status: 'expected' }] },
    ] }] };
    const v = verdetto(json, { contenitore: { specs: [] } });
    const log = righeRegistro(v).map((r) => `2026-11-14T12:03:36.2401834Z ${r}`).join('\n');
    const r = leggiRegistro(log);
    assert.equal(r.completo, true);
    assert.deepEqual([...r.rossi], ['tests/a.spec.mjs › rotto']);
    assert.deepEqual([...r.instabili], ['tests/a.spec.mjs › ballerino']);
  });

  test('una parte senza esito o il tetto fanno la corsa incompleta', () => {
    const r = leggiRegistro(righeRegistro({ nuovi: [{ titolo: 'parte 2 di 4', parteMancante: 2 }] }).join('\n'));
    assert.equal(r.completo, false);
    assert.equal(leggiRegistro(righeRegistro({ nuovi: [] }, { completo: false }).join('\n')).completo, false);
  });

  test('una corsa di prima del registro si legge dal riassunto a schermo', () => {
    const log = [
      '2026-11-14T12:03:36Z Casi: 10 · verdi: 9 · flaky (verdi dopo un tentativo): 0 · saltati: 0',
      '2026-11-14T12:03:36Z Rossi NUOVI: 1',
      `2026-11-14T12:03:36Z   ✗ ${P(1)}`,
      '2026-11-14T12:03:36Z AVVISI (teardown scaduti dopo un rosso noto, non fermano): 0',
    ].join('\n');
    const r = leggiRegistro(log);
    assert.deepEqual([...r.rossi], [P(1)]);
    assert.equal(r.completo, true);
  });

  test('un log senza verdetto non è una corsa verde', () => {
    assert.equal(leggiRegistro('Install dipendenze\nfallito'), null);
  });
});

describe('dalle corse all\'elenco', () => {
  test('la prova rossa adesso porta la prima corsa rossa della serie e l\'ultima verde prima', () => {
    const r = rossiDaCorse([
      corsa('a', reg(true, [])),
      corsa('b', reg(true, [P(1)])),
      corsa('c', reg(true, [P(1), P(2)])),
    ]);
    assert.deepEqual(r.rossi.map((x) => [x.prova, x.rottaDa.sha, x.ultimaVerde?.sha]), [[P(1), 'b', 'a'], [P(2), 'c', 'b']]);
  });

  test('una corsa incompleta non fa verde la prova che non ha girato', () => {
    const r = rossiDaCorse([corsa('a', reg(true, [])), corsa('b', reg(true, [P(1)])), corsa('c', reg(false, [])), corsa('d', reg(true, [P(1)]))]);
    assert.equal(r.rossi[0].rottaDa.sha, 'b');
    assert.equal(r.rossi[0].ultimaVerde.sha, 'a');
  });

  test('l\'ultima corsa incompleta non toglie dall\'elenco le prove rosse della parte che non ha finito', () => {
    const fuori = 'parte 3 di 4 della suite senza esito';
    const r = rossiDaCorse([
      corsa('a', reg(true, [])), corsa('b', reg(true, [P(1), P(2)])), corsa('c', reg(false, ['parte 2 di 4 della suite senza esito'])),
      corsa('d', reg(false, [fuori, P(1)])),
    ]);
    assert.deepEqual(r.rossi.map((x) => x.prova).sort(), [P(1), P(2), fuori].sort(), 'la riga di una corsa vecchia non resta');
    const due = r.rossi.find((x) => x.prova === P(2));
    assert.equal(due.daRicontrollare, true);
    assert.equal(due.rottaDa.sha, 'b');
    assert.equal(due.ultimaVerde.sha, 'a');
    assert.equal(r.rossi.find((x) => x.prova === P(1)).daRicontrollare, undefined);
    assert.match(testoElenco(r), /caso 2 \(da ricontrollare/);
    const dopoUnaCompleta = rossiDaCorse([corsa('a', reg(true, [P(2)])), corsa('b', reg(true, [])), corsa('c', reg(false, []))]);
    assert.deepEqual(dopoUnaCompleta.rossi, [], 'verde nell\'ultima corsa completa: tornata verde');
  });

  test('il registro dice il commit provato, che vale più di quello della corsa', () => {
    const sha = 'f'.repeat(40);
    const log = righeRegistro({ nuovi: [], instabili: [] }, { commit: sha }).map((r) => `2026-11-15T00:00:00.0000000Z ${r}`).join('\n');
    assert.equal(leggiRegistro(log).commit, sha);
    assert.equal(leggiRegistro(righeRegistro({ nuovi: [] }, { commit: 'non-uno-sha' }).join('\n')).commit, undefined);
  });

  test('una prova tornata verde non è nell\'elenco', () => {
    const r = rossiDaCorse([corsa('a', reg(true, [P(1)])), corsa('b', reg(true, []))]);
    assert.deepEqual(r.rossi, []);
  });

  test('rossa e verde sullo stesso commit: instabile, non rossa', () => {
    const r = rossiDaCorse([corsa('a', reg(true, [])), corsa('b', reg(true, [])), corsa('b', reg(true, [P(3)]))]);
    assert.deepEqual(r.rossi, []);
    assert.deepEqual(r.instabili.map((x) => x.prova), [P(3)]);
  });

  test('le instabili di Playwright (verdi dopo un tentativo) vanno nel loro elenco, con le corse contate', () => {
    const r = rossiDaCorse([corsa('a', reg(true, [], [P(4)])), corsa('b', reg(true, [], [P(4)]))]);
    assert.deepEqual(r.instabili, [{ prova: P(4), corse: [{ sha: 'a', url: 'https://x/a' }, { sha: 'b', url: 'https://x/b' }] }]);
  });

  test('le corse senza registro si contano e non spezzano la serie', () => {
    const r = rossiDaCorse([corsa('a', reg(true, [])), corsa('b', reg(true, [P(1)])), corsa('c', null), corsa('d', reg(true, [P(1)]))]);
    assert.equal(r.senzaRegistro, 1);
    assert.equal(r.rossi[0].rottaDa.sha, 'b');
  });

  test('il testo nomina la prova, la corsa che l\'ha rotta e le fusioni in mezzo', () => {
    const r = rossiDaCorse([corsa('aaaa', reg(true, [])), corsa('bbbb', reg(true, [P(1)]))]);
    const t = testoElenco(r, { fusioni: (da, a) => (da === 'aaaa' && a === 'bbbb' ? ['bbbb finish: worker/x'] : []) });
    assert.match(t, /Prove rosse adesso: 1/);
    assert.match(t, new RegExp(`- ${P(1).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    assert.match(t, /rossa dalla corsa su bbbb/);
    assert.match(t, /bbbb finish: worker\/x/);
  });
});

const F = (n) => `tests/p${n}.spec.mjs`;
/** Una corsa incompleta che nomina i file non raggiunti. */
const aMeta = (nonRaggiunti, rossi = []) => ({ ...reg(false, rossi), nonRaggiunti: new Set(nonRaggiunti) });

describe('una corsa incompleta che nomina i file non raggiunti (#3411)', () => {
  test('dal verdetto al log e ritorno', () => {
    const log = righeRegistro({ nuovi: [] }, { completo: false, nonRaggiunti: [{ file: F(1) }, { file: F(2) }] });
    assert.deepEqual([...leggiRegistro(log.join('\n')).nonRaggiunti], [F(1), F(2)]);
    assert.equal('nonRaggiunti' in leggiRegistro('[registro-suite] esito\tincompleto'), false, 'una corsa di prima non li nomina');
  });

  test('una prova di un file raggiunto che non è fra i rossi lì è verde; quella di un file non raggiunto resta rossa', () => {
    const r = rossiDaCorse([corsa('a', reg(true, [P(1), P(2)])), corsa('b', aMeta([F(2)]))]);
    assert.deepEqual(r.rossi.map((x) => [x.prova, x.daRicontrollare]), [[P(2), true]]);
    assert.match(testoElenco(r), /File che l'ultima corsa non ha raggiunto, o solo in parte: 1\n- tests\/p2\.spec\.mjs$/);
  });
});

describe('una segnalazione «rosso su main» davanti alle corse (#3411)', () => {
  const G = (g) => `2026-12-${String(g).padStart(2, '0')}T06:00:00Z`;
  const c = (g, registro, x = {}) => ({ id: 1000 + g, sha: `s${g}`, quando: G(g), registro, ...x });
  const NATO = G(10);
  const intero = (file, corse, x = {}) => casoDelRosso({ file: [].concat(file), natoIl: NATO, corse, ...x });
  const caso = (...a) => { const r = intero(...a); if (r) delete r.casi; return r; };
  const D = (titolo) => `${F(1)} › un gruppo › ${titolo}`;

  test('il testo nomina un caso: conta quello, non un altro rosso dello stesso file', () => {
    const corse = [c(9, reg(true, [D('porta 8')])), c(11, reg(true, [D('porta 3')])), c(12, reg(true, [D('porta 3')]))];
    assert.deepEqual(intero(F(1), corse, { testo: `Rosso su main: ${F(1)} «porta 8»` }), { suite: 'verde' });
    assert.deepEqual(intero(F(1), corse, { testo: `Rosso su main: ${F(1)} › un gruppo › porta 3, da ieri` }), { suite: 'rossa', corsa: 1012, casi: [D('porta 3')] });
    assert.deepEqual(intero(F(1), corse, { testo: `Rosso su main: ${F(1)}, «porta 80» compresa` }), { suite: 'rossa', corsa: 1012, casi: [D('porta 3')] }, 'nessun caso riconosciuto: vale il file intero');
    assert.deepEqual(intero(F(1), corse, { testo: 'porta 8 e porta 3' }), { suite: 'rossa', corsa: 1012, casi: [D('porta 3')] }, 'basta uno dei nominati');
  });

  test('il caso nominato che le corse non hanno mai visto rosso si riconosce dai titoli del file su main', () => {
    const corse = [c(11, reg(true, [D('porta 3')])), c(12, reg(true, [D('porta 3')]))];
    assert.deepEqual(intero(F(1), corse, { testo: '«porta 5» rossa', titoli: () => ['porta 3', 'porta 5'] }), { suite: 'verde' });
    assert.equal(intero(F(1), corse, { testo: '«porta 5» rossa' }).suite, 'rossa');
  });

  test('rossa e verde sullo stesso commit: instabile come nell\'elenco settimanale, non rossa né verde', () => {
    const corse = [c(11, reg(true)), c(12, reg(true)), { ...c(13, reg(true, [P(1)])), sha: 's12' }];
    assert.deepEqual(rossiDaCorse(corse).rossi, []);
    assert.equal(caso(F(1), corse), null);
    assert.equal(caso(F(1), [c(11, reg(true)), { ...c(12, reg(true)), sha: 's13', chiesta: true }, c(13, reg(true, [P(1)]))]), null, 'il verde può venire da una corsa chiesta su quel commit');
    assert.deepEqual(caso(F(1), [...corse, c(14, reg(true, [P(1)]))]), { suite: 'rossa', corsa: 1014 }, 'rossa in una corsa dopo, senza un verde accanto');
  });

  test('rossa nell\'ultima corsa che l\'ha raggiunta: rossa, con quella corsa', () => {
    assert.deepEqual(caso(F(1), [c(9, reg(true)), c(11, reg(true, [P(1)])), c(12, reg(true, [P(1)]))]), { suite: 'rossa', corsa: 1012 });
    assert.deepEqual(caso(F(1), [c(11, reg(true, [P(1)])), c(12, aMeta([F(1)])), c(13, reg(false))]), { suite: 'rossa', corsa: 1011 }, 'chi non l\'ha raggiunta non la fa verde');
    assert.deepEqual(caso([F(1), F(2)], [c(11, reg(true, [P(1)])), c(12, reg(true, [P(1)]))]), { suite: 'rossa', corsa: 1012 }, 'basta una delle prove che segue');
    assert.deepEqual(caso(['tests/unit/x.test.mjs', F(1)], [c(11, reg(true, [P(1)]))]), { suite: 'rossa', corsa: 1011 }, 'anche accanto a un unit');
  });

  test('verde nelle ultime due corse nate dopo la segnalazione: verde', () => {
    assert.deepEqual(caso(F(1), [c(9, reg(true, [P(1)])), c(11, reg(true)), c(12, reg(true))]), { suite: 'verde' });
    assert.deepEqual(caso(F(1), [c(9, reg(true, [P(1)])), c(11, aMeta([F(2)])), c(12, aMeta([F(3)], [P(4)]))]), { suite: 'verde' }, 'anche incomplete, se il suo file l\'hanno girato');
  });

  test('la suite non basta a dirlo: resta com\'è oggi', () => {
    const verdi = [c(11, reg(true)), c(12, reg(true)), c(13, reg(true))];
    const muti = [
      ['mai raggiunta', F(1), [c(11, aMeta([F(1)])), c(12, reg(false))]],
      ['nessuna corsa letta', F(1), [c(11, null)]],
      ['prova unit', 'tests/unit/x.test.mjs', verdi],
      ['prova del server', 'functions/test/x.test.js', verdi],
      ['prova di un giro di verifica', 'tests/verifica/12/x.spec.mjs', verdi],
      ['una verde e un unit', [F(1), 'tests/unit/x.test.mjs'], verdi],
      ['nessun file', [], verdi],
      ['una sola corsa verde dopo la nascita', F(1), [c(8, reg(true)), c(9, reg(true)), c(11, reg(true))]],
      ['rossa a due riprese', F(1), [c(5, reg(true, [P(1)])), c(6, reg(true)), c(7, reg(true, [P(1)])), ...verdi]],
      ['instabile', F(1), [c(9, reg(true, [], [P(1)])), ...verdi]],
      ['verde solo in corse chieste per un commit vecchio', F(1), verdi.map((x) => ({ ...x, chiesta: true }))],
    ];
    for (const [nome, file, corse] of muti) assert.equal(caso(file, corse), null, nome);
    assert.equal(caso(F(1), verdi, { esiste: () => false }), null, 'tolta da main: la corsa completa non la gira, e non è un verde');
    assert.equal(caso(F(1), verdi, { noti: [F(1)] }), null, 'il registro non scrive i rossi noti del contenitore');
    assert.equal(casoDelRosso({ file: [F(1)], natoIl: null, corse: verdi }), null, 'senza data di nascita non si sa cosa è venuto dopo');
  });
});

describe('la riga di comando', () => {
  test('le corse da GitHub: id, commit provato, registro del verdetto; quella di un altro commit è segnata chiesta', () => {
    const [A, B] = ['a'.repeat(40), 'b'.repeat(40)];
    const log = { 71: `x [registro-suite] commit\t${A}\nx [registro-suite] esito\tcompleto`, 72: `x [registro-suite] commit\t${A}\nx [registro-suite] esito\tcompleto` };
    const sh = (cmd, args) => {
      const u = args.find((a) => a.startsWith('repos/')) || '';
      if (cmd === 'git') return args[0] === 'remote' ? 'https://github.com/o/Filo.git' : args[0] === 'rev-list' ? `${B}\n${A}\n` : '';
      if (u.includes('/workflows/suite.yml/runs')) {
        return JSON.stringify([{ id: 8, head_sha: B, html_url: 'u8', created_at: '2', event: 'workflow_dispatch' }, { id: 7, head_sha: A, html_url: 'u7', created_at: '1', event: 'push' },
          { id: 9, head_sha: B, html_url: 'u9', created_at: '3', event: 'schedule' }]);
      }
      const jobs = u.match(/runs\/(\d+)\/jobs/);
      if (jobs) return JSON.stringify([{ id: 1, name: 'suite (1)' }, { id: 64 + Number(jobs[1]), name: 'verdetto' }]);
      return log[u.match(/jobs\/(\d+)\/logs/)[1]];
    };
    const corse = leggiCorse({ giorni: 3, sh });
    assert.deepEqual(corse.map((x) => [x.id, x.sha, x.chiesta, x.registro.completo]), [[7, A, undefined, true], [8, A, true, true]]);
    assert.throws(() => leggiCorse({ sh: (cmd) => { if (cmd === 'gh') throw new Error('giù'); return 'https://github.com/o/Filo'; } }), (e) => e.codice === 3);
  });

  test('opzioni, repo dal remoto e ordine di main', () => {
    assert.deepEqual(leggiArgomenti(['--giorni', '3', '--json']), { giorni: 3, json: true });
    assert.ok(leggiArgomenti(['--giorni', '0']).errore);
    assert.equal(repoDaRemoto('https://github.com/o/Filo.git'), 'o/Filo');
    assert.equal(repoDaRemoto('git@github.com:o/Filo'), 'o/Filo');
    const ord = ordinaCorse([{ sha: 'nuovo', quando: '1' }, { sha: 'vecchio', quando: '2' }], ['nuovo', 'vecchio']);
    assert.deepEqual(ord.map((c) => c.sha), ['vecchio', 'nuovo']);
  });
});
