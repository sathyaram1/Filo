// I punti del giorno che sceglie il redattore delle novità (docs/SPEC-MANUTENTORE.md § 8, #3487): quanti, scritti come,
// controllati sul manifesto delle capacità. Il manifesto è quello vero.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import '../helpers/senzaSessione.mjs';
import '../../src/shared/capabilities.js';
import { cartellaTemporanea } from '../helpers/percorsi.mjs';
import { bloccoDaRiscrivere, contestoRedattore, controllaNovita, linkDi, minorPrima, righeDelMese, PUNTO_MAX, PRIMO_MAX, main } from '../../scripts/redattore.mjs';
import { applicaNovita, impronta } from '../../scripts/release-novita.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PN = globalThis.SN_PATCH_NOTES;
const blocco = {
  version: '0.3.38',
  features: [{ testo: 'La home può avere una foto come sfondo.', segnalazione: 2649 }, 'Le schede si zoomano. Guida su https://filo.app/guida'],
  fixes: [{ testo: 'Il download non si blocca.', segnalazione: [812, 815] }],
};
const SFONDO = 'Ora la home può avere una tua foto come sfondo: incollala in chat e chiedilo a Filo.';
const punto = (testo, altro = {}) => ({ testo, da: [1], capacita: 'sfondo-home', importanza: 3, ...altro });
const consegna = (punti, altro = {}) => controllaNovita({ versione: '0.3.38', punti, ...altro }, { blocco });
const errori = (r) => (r.errori || []).join('\n');

describe('i punti del giorno', () => {
  test('la frase dell\'owner passa, prende la segnalazione dalla riga da cui nasce e porta le impronte delle righe lette', () => {
    const r = consegna([punto(SFONDO)]);
    assert.equal(r.ok, true, errori(r));
    assert.deepEqual(r.novita, {
      versione: '0.3.38', punti: [{ testo: SFONDO, segnalazione: 2649 }], fonti: [{ righe: [impronta(blocco.features[0])] }], importanza: [3],
      originali: [...blocco.features, ...blocco.fixes].map(impronta),
    });
    const due = consegna([punto(SFONDO, { da: [1, 3] })]);
    assert.deepEqual(due.novita.punti[0].segnalazione, [2649, 812, 815]);
    assert.match(errori(consegna([punto(SFONDO, { segnalazione: 42 })])), /la segnalazione 42 non sta fra le righe/);
    assert.match(errori(consegna([punto(SFONDO, { segnalazione: 'tanti' })])), /segnalazione è un numero intero/);
  });

  test('sei punti non passano, zero sì: quel giorno il riquadro non compare', () => {
    const n = (k) => Array.from({ length: k }, (_, i) => punto(`Zooma la pagina ${i}: chiedilo a Filo.`, { capacita: 'page-zoom', da: [2] }));
    assert.equal(consegna(n(PN.PUNTI_MAX)).ok, true, errori(consegna(n(PN.PUNTI_MAX))));
    assert.match(errori(consegna(n(PN.PUNTI_MAX + 1))), /6 punti: il riquadro ne mostra al massimo 5/);
    assert.deepEqual(consegna([]).novita.punti, []);
    assert.match(errori(controllaNovita({ versione: '0.3.38' }, { blocco })), /punti è la lista/);
  });

  test('le righe dei worker non si riscrivono: restano tutte nella pagina Novità', () => {
    for (const k of ['features', 'fixes', 'promesse']) assert.match(errori(consegna([punto(SFONDO)], { [k]: ['x'] })), /non si consegna: le righe dei worker restano/);
  });

  test('una frase che manda a Filo dove serve allegare la foto lo dice, e dove la chat non può nulla non ci manda', () => {
    // Finta: dopo lo sfondo chiesto a parole (#3498) nessuna voce vera vuole per forza un allegato.
    const voce = { id: 'sfondo-home', title: 'Sfondo', desc: 'x', invoke: 'Chiedendolo a Filo in chat con l’immagine allegata.' };
    const manifesto = { SOLO_A_MANO: globalThis.SN_CAPABILITIES.SOLO_A_MANO, STRUMENTO: { 'sfondo-home': 'impostazioni(aspetto)' }, get: () => voce };
    for (const falsa of ['Ora la home può avere una tua foto come sfondo: chiedilo a Filo.', 'Vuoi una foto dietro la home? Basta chiedere a Filo.', 'Scrivilo a Filo e la home cambia sfondo.']) {
      assert.match(errori(controllaNovita({ versione: '0.3.38', punti: [punto(falsa)] }, { blocco, manifesto })), /non che serve allegare qualcosa in chat/, falsa);
    }
    assert.match(errori(consegna([punto('Per una finestra in incognito chiedi a Filo.', { capacita: 'incognito' })])), /dalla chat non si comanda/);
    assert.equal(consegna([punto('Trascini una scheda e la metti dove vuoi.', { capacita: 'drag-tab' })]).ok, true, 'un gesto si racconta senza la chat');
  });

  test('a chiedere a Filo mandano i segni del manifesto, non le parole della descrizione', () => {
    const C = globalThis.SN_CAPABILITIES;
    assert.match(C.get('incognito').invoke, /si chiedono a Filo/, 'il caso: la descrizione nomina la chat per altre cose');
    for (const falsa of ['Apri una finestra in incognito: basta chiederlo a Filo.', 'Navighi in incognito: scrivilo a Filo nella home.']) {
      assert.match(errori(consegna([punto(falsa, { capacita: 'incognito' })])), /dalla chat non si comanda/, falsa);
    }
    for (const [vera, capacita] of [
      ['Trascina una foto in chat e chiedi a Filo cosa mostra.', 'chat-immagini-trascinate'],
      ['Detta la richiesta col microfono e chiedi a Filo quello che vuoi.', 'dictate'],
      ['Salva un link per dopo: scrivilo a Filo con l\'indirizzo.', 'save-link'],
    ]) assert.equal(consegna([punto(vera, { capacita })]).ok, true, `${vera} ${errori(consegna([punto(vera, { capacita })]))}`);

    const nuova = { id: 'nuova', title: 'Nuova', desc: 'x', invoke: 'In chat, o chiedilo a Filo.' };
    const manifesto = (voce, s) => ({ SOLO_A_MANO: C.SOLO_A_MANO, STRUMENTO: { nuova: s }, get: () => voce });
    const esito = (voce, s) => errori(controllaNovita({ versione: '0.3.38', punti: [punto('La nuova: chiedila a Filo.', { capacita: 'nuova' })] }, { blocco, manifesto: manifesto(voce, s) }));
    assert.match(esito(nuova, C.SOLO_A_MANO), /dalla chat non si comanda/, 'una voce nuova solo a mano, senza segno, si respinge');
    assert.match(esito(nuova, undefined), /dalla chat non si comanda/);
    assert.equal(esito({ ...nuova, inChat: true }, C.SOLO_A_MANO), '');
    assert.equal(esito(nuova, 'scheda(apri)'), '');
  });

  test('ogni punto dice su quale voce del manifesto è stato controllato, e una voce solo di qualcuno non vale', () => {
    assert.match(errori(consegna([punto(SFONDO, { capacita: undefined })])), /non è nel manifesto/);
    assert.match(errori(consegna([punto(SFONDO, { capacita: 'teletrasporto' })])), /«teletrasporto» non è nel manifesto/);
    assert.match(errori(consegna([punto('Il tavolo di prova.', { capacita: 'red-team' })])), /non è di tutti/);
  });

  test('niente impostazioni, promesse, link nuovi, frasi lunghe, doppioni o punti senza fonte', () => {
    assert.match(errori(consegna([punto('Lo sfondo della home si sceglie in Preferenze → Sfondo della home.')])), /manda alle impostazioni/);
    for (const p of ['Domani arriva la chat condivisa.', 'Stiamo preparando i formati audio.', 'Verrà aggiunto il supporto ai PDF.', 'I PDF sono in arrivo.', 'Presto anche i PDF.',
      'Trascina un Word in chat. E il supporto per i PDF arriva con la versione dopo.', 'I PDF arrivano dalla prossima versione.']) {
      assert.match(errori(consegna([punto(p)])), /promette qualcosa/, p);
    }
    assert.equal(consegna([punto('Ora il prossimo video parte da solo.', { capacita: 'page-zoom' })]).ok, true);
    assert.match(errori(consegna([punto(`${SFONDO} Vedi www.altro.example/x`)])), /link che le righe non avevano: www\.altro\.example\/x/);
    assert.equal(consegna([punto('La guida allo zoom è su https://filo.app/guida', { capacita: 'page-zoom' })]).ok, true);
    const lunga = `${'a'.repeat(PUNTO_MAX)} b`;
    assert.equal(consegna([punto(lunga)]).ok, true, 'il primo può essere più lungo');
    assert.match(errori(consegna([punto(SFONDO), punto(lunga)])), new RegExp(`il massimo qui è ${PUNTO_MAX}`));
    assert.match(errori(consegna([punto('a'.repeat(PRIMO_MAX + 1))])), new RegExp(`il massimo qui è ${PRIMO_MAX}`));
    assert.match(errori(consegna([punto(SFONDO), punto(SFONDO)])), /scritto due volte/);
    for (const da of [undefined, [], [0], [4], ['1'], 1.5]) assert.match(errori(consegna([punto(SFONDO, { da })])), /numeri delle righe da cui nasce, da 1 a 3/, JSON.stringify(da));
    for (const storto of ['Solo testo.', null, { testo: '  ' }]) assert.match(errori(consegna([storto])), /il punto 1 non ha testo/);
    for (const importanza of [undefined, 0, 6, 2.5, '3']) assert.match(errori(consegna([punto(SFONDO, { importanza })])), /importanza è un numero da 1 a 5/, String(importanza));
    assert.match(errori(controllaNovita({ versione: '0.3.37', punti: [] }, { blocco })), /la prossima è 0\.3\.38/);
  });

  test('ciò che il redattore consegna entra nel registro, e le righe dei worker restano', () => {
    const registro = `const NOTES = [\n  { version: '0.3.38', date: '2026-12-24', features: ${JSON.stringify(blocco.features)}, fixes: ${JSON.stringify(blocco.fixes)} },\n];`;
    const r = applicaNovita(registro, [consegna([punto(SFONDO)]).novita]);
    assert.equal(r.ok, true, r.reason);
    assert.deepEqual(r.applicate, ['0.3.38']);
    assert.match(r.testo, /il download non si blocca/i);
    assert.match(r.testo, /incollala in chat/);
  });

  test('i link si leggono anche coi punti larghi', () => {
    assert.deepEqual([...linkDi('vedi altro。example/x.')], ['altro.example/x']);
  });
});

describe('il contesto del redattore', () => {
  test('le righe sono numerate di seguito con le loro segnalazioni, e i lavori in corso non ci sono più', () => {
    const ctx = contestoRedattore({ blocco, capacita: '- Sfondo [sfondo-home]', commit: 'abcdef0123456789' });
    assert.match(ctx, /Novità:\n1\. \[segnalazione 2649\] La home.*\n2\. Le schede.*\n\nCorrezioni:\n3\. \[segnalazioni 812, 815\] Il download/);
    assert.match(ctx, /al massimo 5 cose/);
    assert.match(ctx, /node scripts\/redattore\.mjs capacita/);
    assert.match(ctx, /- Sfondo \[sfondo-home\]/);
    assert.doesNotMatch(ctx, /Il mese:|Priorità 3|nell'ordine\n/);
  });

  test('la minor racconta il mese: sceglie fra le righe dei punti dei giorni, che il server nomina solo per impronta', () => {
    assert.equal(minorPrima('0.4.0'), '0.3.0');
    assert.equal(minorPrima('1.0.0'), '0.0.0');
    // Le minor del lunedì (0.4.0, 0.5.0, 0.6.0) non hanno un blocco: il mese comincia dalla minor che ce l'ha.
    assert.equal(minorPrima('0.7.0', ['0.7.0', '0.6.2', '0.3.0', '0.2.9'].map((version) => ({ version }))), '0.3.0');
    const scelta = { testo: 'Scelta del 30.', segnalazione: 900 };
    const note = [
      { version: '0.4.0', features: ['Sua.'] },
      { version: '0.3.41', features: ['Riga del 31.'], fixes: ['Correzione.'] },
      { version: '0.3.40', features: ['Non scelta del 30.', scelta], fixes: ['Correzione scelta.', { testo: 'Ritoccata.', segnalazione: [812, 815] }] },
      { version: '0.3.0', features: ['Del mese prima.'] },
    ];
    const giorni = [{ versione: '0.3.40', punti: [
      { righe: [impronta(scelta)], segnalazioni: [900] }, { righe: [impronta('Correzione scelta.')], segnalazioni: [] },
      { righe: [impronta('Com’era prima del ritocco.')], segnalazioni: [815] }, { righe: ['00000000'], segnalazioni: [] },
    ] }, { versione: '0.3.0', punti: [{ righe: [impronta('Del mese prima.')], segnalazioni: [] }] }];
    const mese = righeDelMese({ versione: '0.4.0', giorni, note });
    assert.deepEqual(mese.map((r) => r.testo || r), ['Scelta del 30.', 'Correzione scelta.', 'Ritoccata.', 'Riga del 31.', 'Non scelta del 30.'],
      'prima le righe dei punti scelti; poche, quindi anche le altre novità del mese');
    const cinque = ['A.', 'B.', 'C.', 'D.', 'E.'];
    assert.deepEqual(righeDelMese({ versione: '0.4.0', giorni: [{ versione: '0.3.42', punti: [{ righe: cinque.map(impronta), segnalazioni: [] }] }],
      note: [{ version: '0.3.42', features: [...cinque, 'F.'] }, ...note] }), cinque);
    const minor = { version: '0.4.0', features: [], fixes: [] };
    const ctx = contestoRedattore({ blocco: minor, mese });
    assert.match(ctx, /il riquadro racconta il mese finito/);
    assert.match(ctx, /Il mese:\n1\. \[segnalazione 900\] Scelta del 30\.\n2\. Correzione scelta\.\n3\. \[segnalazioni 812, 815\] Ritoccata\./);
    const r = controllaNovita({ versione: '0.4.0', punti: [punto(SFONDO)] }, { blocco: minor, mese, minor: '0.4.0' });
    assert.deepEqual(r.novita, { versione: '0.4.0', punti: [{ testo: SFONDO, segnalazione: 900 }], fonti: [{ righe: [impronta(scelta)] }], importanza: [3], riassume: '0.4.0', originali: [] });
  });
});

describe('le righe della prossima pubblicazione, quando main ha appena cambiato numero (#3487)', () => {
  const registro = (blocchi) => `const NOTES = [\n${blocchi.map(([v, f]) => `  { version: '${v}', date: '2027-01-01', features: ${JSON.stringify(f)}, fixes: [] },`).join('\n')}\n];`;
  // Le corse di GitHub: solo il commit `sha` ha le prove importanti finite.
  const verde = (sha) => ({ gh: async (u) => (/\/jobs/.test(u) ? { jobs: [{ name: 'unit-windows', conclusion: 'success' }] }
    : { workflow_runs: [{ id: 1, head_sha: sha, conclusion: 'success', status: 'completed', event: 'push', head_branch: 'main' }] }) });
  function repo() {
    const radice = cartellaTemporanea('filo-numero-');
    const g = (...a) => execFileSync('git', ['-C', radice, '-c', 'user.name=p', '-c', 'user.email=p@p', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8' }).trim();
    execFileSync('git', ['init', '-q', radice]);
    mkdirSync(join(radice, 'src', 'shared'), { recursive: true });
    // Non esiste: vale il main già scaricato. Come URL, perché un percorso di Windows ha le barre rovesce e un remoto vero no.
    g('remote', 'add', 'origin', pathToFileURL(join(radice, 'github.com', 'prova', 'filo')).href);
    const scrivi = (blocchi) => {
      writeFileSync(join(radice, 'src', 'shared', 'patchNotes.js'), registro(blocchi));
      g('add', 'src'); g('commit', '-qm', blocchi[0][0], '--no-verify');
      g('update-ref', 'refs/remotes/origin/main', 'HEAD');
      return g('rev-parse', 'HEAD');
    };
    return { radice, scrivi };
  }

  test('con la minor appena scritta e le prove in corsa, il redattore ha la minor e il mese; le righe fuse dopo no', async () => {
    const { radice, scrivi } = repo();
    const prima = scrivi([['0.3.45', ['Del 31.']], ['0.3.44', ['Del 30.']]]);
    const minor = scrivi([['0.4.0', ['Del 31.']], ['0.3.44', ['Del 30.']]]);
    scrivi([['0.4.0', ['Del 31.', 'Fusa dopo.']], ['0.3.44', ['Del 30.']]]);
    const b = await bloccoDaRiscrivere(radice, '', verde(prima));
    assert.deepEqual([b.motivo, b.blocco.version, b.blocco.features, b.commit, b.inCorsa], [undefined, '0.4.0', ['Del 31.'], minor, true]);
    assert.deepEqual(righeDelMese({ versione: '0.4.0', note: b.note }), ['Del 30.']);
    assert.match(contestoRedattore({ ...b, commit: b.commit }), /il primo di main con questo numero/);
    const poi = await bloccoDaRiscrivere(radice, '', verde(minor));
    assert.deepEqual([poi.commit, poi.inCorsa], [minor, undefined], 'verdi le sue prove, è l’ultimo verde');
  });

  test('stesso numero su main: valgono le righe dell’ultimo verde, non quelle arrivate dopo', async () => {
    const { radice, scrivi } = repo();
    const prima = scrivi([['0.3.45', ['Una.']]]);
    scrivi([['0.3.45', ['Una.', 'Dopo.']]]);
    const b = await bloccoDaRiscrivere(radice, '', verde(prima));
    assert.deepEqual([b.commit, b.blocco.features, b.inCorsa], [prima, ['Una.'], undefined]);
  });
});

test('il comando: la minor chiede al server il mese dalla minor prima, consegna i punti, e una consegna storta non parte', async (t) => {
  const root = cartellaTemporanea('filo-redattore-');
  mkdirSync(join(root, 'src', 'shared'), { recursive: true });
  copyFileSync(join(REPO, 'src', 'shared', 'capabilities.js'), join(root, 'src', 'shared', 'capabilities.js'));
  writeFileSync(join(root, 'src', 'shared', 'patchNotes.js'), "const NOTES = [\n  { version: '0.4.0', date: '2027-01-01', features: [], fixes: [] },\n  { version: '0.3.40', date: '2026-12-30', features: ['Riga del 30.'], fixes: [] },\n];");
  const corpi = [];
  const out = []; const log = console.log; const err = console.error;
  console.log = (x) => out.push(String(x)); console.error = (x) => out.push(String(x));
  t.after(() => { console.log = log; console.error = err; });
  let mese = { outcome: 'ok', body: { ok: true, giorni: [{ versione: '0.3.40', punti: [{ righe: [impronta('Riga del 30.')], segnalazioni: [] }] }] } };
  const opz = {
    root, verde: async () => ({ motivo: 'senza GitHub' }),
    mese: async (dopo) => { corpi.push(['mese', dopo]); return mese; },
    consegna: async (n) => { corpi.push(['consegna', n]); return { outcome: 'ok', body: { ok: true, versione: '0.4.0', righe: 1 } }; },
  };
  assert.equal(await main([], opz), 0, out.join('\n'));
  assert.deepEqual(corpi, [['mese', '0.3.0']]);
  assert.match(out.join('\n'), /1\. Riga del 30\./);
  const file = join(root, 'c.json');
  writeFileSync(file, JSON.stringify({ versione: '0.4.0', punti: [punto('Chiedilo a Filo.', { capacita: 'incognito' })] }));
  assert.equal(await main(['consegna', file], opz), 1);
  assert.equal(corpi.some(([op]) => op === 'consegna'), false);
  writeFileSync(file, JSON.stringify({ versione: '0.4.0', punti: [punto(SFONDO)] }));
  assert.equal(await main(['consegna', file], opz), 0, out.join('\n'));
  assert.deepEqual(corpi.at(-1), ['consegna', { versione: '0.4.0', punti: [SFONDO], fonti: [{ righe: [impronta('Riga del 30.')] }], originali: [] }]);
  mese = { outcome: 'fault', reason: 'giù' };
  assert.equal(await main([], opz), 3, 'senza il mese la minor non si scrive a metà');
  out.length = 0;
  assert.equal(await main(['capacita', 'sfondo-home'], opz), 0);
  assert.match(out.join('\n'), /Come si attiva: .*uno sfondo/);
});
