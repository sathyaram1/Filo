// La suite completa gira in GitHub a ogni fusione su main (suite.yml) e registra i suoi rossi; le prove importanti
// (importanti.yml) decidono la pubblicazione (release.yml), che prende il loro ultimo verde (#2501). Qui si legge che i
// workflow lo fanno davvero: i testi del repo lo promettono, e un pezzo mancante pubblicherebbe senza prove, in silenzio.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { valutaCondizione, scriptDelPasso, usciteDelLavoro, eseguiPasso, haBash } from '../helpers/azioniGithub.mjs';
import { nodeDeiWorkflow } from '../helpers/nodeDeiWorkflow.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..', '..');
const YML = readFileSync(resolve(ROOT, '.github', 'workflows', 'release.yml'), 'utf8');
const SUITE_YML = readFileSync(resolve(ROOT, '.github', 'workflows', 'suite.yml'), 'utf8');
const IMP_YML = readFileSync(resolve(ROOT, '.github', 'workflows', 'importanti.yml'), 'utf8');
const SCEGLI_JS = readFileSync(resolve(ROOT, 'scripts', 'ultima-suite-verde.mjs'), 'utf8');
const { PASSI, casella } = await import('../../scripts/release-platform-alarm.mjs');
const { CHIAVE_FERMO, SOGLIA_ORE, LAVORO_UNIT_WINDOWS, WORKFLOW_VERDE } = await import('../../scripts/ultima-suite-verde.mjs');
const { nomeEsitoParte, rossiDellePartiMancanti } = await import('../../scripts/suite-verdict.mjs');
const { chiaviDelRegistroUnit } = await import('../../scripts/build-alarm.mjs');

// I commenti raccontano: si guardano solo le righe di comando/configurazione.
const senzaCommenti = (s) => s.split(/\r?\n/).filter((r) => !/^\s*#/.test(r)).join('\n');

/** Il testo di un job (dalla sua riga `  nome:` alla successiva). */
function job(nome, testo = YML) {
  const inizio = testo.search(new RegExp(`^\\s{2}${nome}:\\s*$`, 'm'));
  assert.ok(inizio >= 0, `nel workflow manca il job \`${nome}\``);
  const resto = testo.slice(inizio + 1);
  const fine = resto.search(/^\s{2}[a-z][\w-]*:\s*$/m);
  return fine >= 0 ? testo.slice(inizio, inizio + 1 + fine) : testo.slice(inizio);
}

/** I passi di un job: nome, corpo e id. */
const passi = (testoJob) => testoJob.split(/^ {6}- name: /m).slice(1).map((corpo) => ({
  nome: corpo.split('\n')[0].trim(),
  corpo,
  id: (corpo.match(/^ {8}id: (\S+)$/m) || [])[1] || '',
}));

const intestazione = (testo) => senzaCommenti(testo.slice(0, testo.search(/^jobs:/m)));

describe('suite.yml: la suite completa a ogni fusione su main', () => {
  const suite = senzaCommenti(job('suite', SUITE_YML));
  const elenco = passi(suite);
  const verdettoJob = senzaCommenti(job('verdetto', SUITE_YML));
  const elencoVerdetto = passi(verdettoJob);
  const unitJob = senzaCommenti(job(LAVORO_UNIT_WINDOWS, IMP_YML));
  const avvisoJob = senzaCommenti(job('avviso', IMP_YML));
  const importantiJob = senzaCommenti(job('importanti', IMP_YML));
  const catenaJob = senzaCommenti(job('aggiornamenti', IMP_YML));
  const elencoAvviso = passi(avvisoJob);
  const suitePasso = elenco.find((p) => /npx playwright test/.test(p.corpo));
  const parti = ((suite.match(/^\s+parte:\s*\[([^\]]*)\]\s*$/m) || [])[1] || '').split(',').map((x) => Number(x.trim()));
  const tetto = (testo) => Number((testo.match(/timeout-minutes:\s*(\d+)/) || [])[1]);

  test('parte a ogni spinta su main, e a mano su qualunque ramo', () => {
    const on = intestazione(SUITE_YML);
    assert.match(on, /^on:\s*\n\s+push:\s*\n\s+branches:\s*\[main\]/m, 'senza la spinta su main nessun commit viene provato');
    assert.match(on, /workflow_dispatch:/, 'senza l\'avvio a mano un ramo non si può provare');
    assert.doesNotMatch(on, /paths(-ignore)?:/, 'ogni fusione va provata: un filtro sui percorsi lascerebbe commit senza verdetto');
    assert.ok(suitePasso, 'nessun passo lancia la suite');
    assert.doesNotMatch(suitePasso.corpo, /^\s+if:/m, 'la suite gira sempre: nessun controllo «c\'è qualcosa di nuovo»');
  });

  test('una suite partita arriva in fondo; le fusioni arrivate intanto si raccolgono nell\'ultima', () => {
    const on = intestazione(SUITE_YML);
    assert.match(on, /concurrency:\s*\n\s+group:\s*suite-\$\{\{\s*github\.ref\s*\}\}-\$\{\{\s*inputs\.commit \|\| 'fusioni'\s*\}\}\s*\n\s+cancel-in-progress:\s*false/,
      'annullare una suite a metà butta un\'ora; e la corsa chiesta per una versione non si fa scavalcare da una fusione');
  });

  test('prova il commit della spinta, o quello chiesto per una versione; l\'avviso lo prende con la storia', () => {
    for (const lavoro of [suite, verdettoJob]) {
      assert.match(lavoro, /ref:\s*\$\{\{\s*inputs\.commit \|\| github\.sha\s*\}\}/);
    }
    assert.match(verdettoJob, /SUITE_COMMIT:\s*\$\{\{\s*inputs\.commit \|\| github\.sha\s*\}\}/, 'il registro dice il commit provato');
    assert.match(intestazione(SUITE_YML), /workflow_dispatch:\s*\n\s+inputs:\s*\n\s+commit:/);
    assert.match(avvisoJob, /ref:\s*\$\{\{\s*github\.sha\s*\}\}/);
    assert.match(avvisoJob, /fetch-depth:\s*0/);
  });

  test('permessi di sola lettura: scrive solo `stabile`, su main e nell\'ambiente fisso', () => {
    const on = intestazione(SUITE_YML);
    assert.match(on, /permissions:\s*\n\s+contents:\s*read\s*\n\s+actions:\s*read/);
    const stabile = senzaCommenti(job('stabile', SUITE_YML));
    assert.doesNotMatch(SUITE_YML.replace(job('stabile', SUITE_YML), ''), /:\s*write\b/, 'la suite non ha niente da scrivere');
    assert.match(stabile, /^ {6}contents:\s*write\s*$/m);
    assert.match(stabile, /^ {4}environment:\s*rilascio\s*$/m);
    assert.match(intestazione(IMP_YML), /permissions:\s*\n\s+contents:\s*read\s*\n\s+actions:\s*read/);
    assert.doesNotMatch(IMP_YML, /:\s*write\b/, 'le prove importanti non hanno niente da scrivere');
  });

  // #2501: un rosso della suite non apre più feedback; lo raccoglie il lavoro settimanale dalle righe del registro.
  test('un rosso della suite non apre feedback: il verdetto lo registra a macchina, nel registro del lavoro', () => {
    assert.doesNotMatch(senzaCommenti(SUITE_YML), /build-alarm|FILO_BUILD_PASSPHRASE/);
    assert.doesNotMatch(SUITE_YML, /^\s{2}avviso:\s*$/m);
    assert.doesNotMatch(SUITE_YML, /^\s{2}unit-windows:\s*$/m, 'gli unit su Windows stanno con le prove importanti');
    const v = elencoVerdetto.find((p) => p.id === 'verdetto');
    assert.match(v.corpo, /\| tee verdetto\.log/, 'le righe del registro stanno nel registro del lavoro, che dalla cloud si legge');
    assert.match(readFileSync(resolve(ROOT, 'scripts', 'rossi-della-suite.mjs'), 'utf8'), /j\.name === 'verdetto'/,
      'il lavoro settimanale legge il registro del lavoro che si chiama così');
  });

  test('suite verde su main: la versione di quel commit si segna stabile', () => {
    const stabile = senzaCommenti(job('stabile', SUITE_YML));
    const se = (stabile.match(/^ {4}if:\s*(.+)$/m) || [])[1] || '';
    const corsa = (ref, s, v) => ({ github: { ref }, needs: { suite: { result: s }, verdetto: { result: v } } });
    assert.equal(valutaCondizione(se, corsa('refs/heads/main', 'success', 'success')), true);
    assert.equal(valutaCondizione(se, corsa('refs/heads/main', 'success', 'failure')), false, 'una suite rossa non segna niente');
    assert.equal(valutaCondizione(se, corsa('refs/heads/prova', 'success', 'success')), false);
    assert.match(stabile, /PROVATO:\s*\$\{\{\s*inputs\.commit \|\| github\.sha\s*\}\}/);
    assert.match(stabile, /ref:\s*\$\{\{\s*github\.sha\s*\}\}/, 'col token che scrive gira lo strumento di main, non quello del commit chiesto');
    assert.match(stabile, /git merge-base --is-ancestor "\$PROVATO" HEAD[\s\S]*exit 1[\s\S]*node scripts\/segna-stabile\.mjs --commit "\$PROVATO"/,
      'un commit fuori da main non si segna');
    assert.match(stabile, /fetch-depth:\s*0/, 'il tag della versione si trova solo con la storia');
  });

  // #1485: in fila su una macchina la suite ha passato il tetto del passo (200 minuti) e cresceva ancora.
  test('su Linux, divisa in parti che girano insieme: matrice, --shard e verdetto contano le stesse parti', () => {
    assert.match(suite, /runs-on:\s*ubuntu-latest/, 'la suite gira su Linux, come nel contenitore delle routine');
    assert.match(verdettoJob, /runs-on:\s*ubuntu-latest/);
    assert.ok(parti.length >= 2, 'la suite in fila su una macchina sola passava il suo tetto');
    assert.deepEqual(parti, parti.map((_, i) => i + 1), 'le parti si contano da 1 senza buchi: una parte saltata è un pezzo di suite mai provato');
    assert.match(suite, /fail-fast:\s*false/, 'una parte rossa non deve fermare le altre: i loro rossi servono al feedback');
    assert.ok(suitePasso.corpo.includes(`--shard=\${{ matrix.parte }}/${parti.length}`), 'Playwright deve dividere la suite in tante parti quante la matrice');
    const v = elencoVerdetto.find((p) => p.id === 'verdetto');
    assert.ok(v?.corpo.includes(`--parti ${parti.length} --esiti blob-report`), 'il verdetto deve sapere quante parti aspettare');
  });

  test('lancia Playwright come nel contenitore senza schermo, e ogni parte lascia l\'esito col nome che il verdetto cerca', () => {
    assert.match(suitePasso.corpo, /run: ELECTRON_DISABLE_SANDBOX=1 PLAYWRIGHT_BLOB_OUTPUT_NAME=.+ xvfb-run -a npx playwright test --shard=.+ --global-timeout=\d+ --reporter=list,blob$/m,
      'senza sandbox spenta e schermo virtuale Electron non parte; senza l\'esito della parte il verdetto non ha niente da leggere');
    assert.ok(suitePasso.corpo.includes(`PLAYWRIGHT_BLOB_OUTPUT_NAME=${nomeEsitoParte('${{ matrix.parte }}')} `),
      'il verdetto cerca l\'esito di ogni parte con il suo nome: chiamato in un altro modo, la parte risulterebbe senza esito');
    assert.match(suite, /apt-get install -y xvfb/, 'xvfb va installato: sul runner non c\'è');
    assert.match(suite, /ensure-electron\.mjs/, 'il binario di Electron va assicurato');
    assert.match(suite, /node scripts\/npm-ci-ritenta\.mjs/, 'le dipendenze si installano con lo script che ritenta un download che non arriva');
  });

  test('tre tetti in fila: Playwright chiude la parte prima del passo, il passo prima del lavoro', () => {
    const globale = Number((suitePasso.corpo.match(/--global-timeout=(\d+)/) || [])[1]);
    const passo = tetto(suitePasso.corpo);
    const lavoro = tetto(suite.split(/^ {4}steps:/m)[0]);
    assert.ok(globale > 0 && passo > 0 && lavoro > 0, 'ognuno dei tre tetti va scritto');
    assert.ok(globale < passo * 60_000, 'scaduto il tetto di Playwright la parte chiude da sé e lascia l\'esito dei casi girati');
    assert.ok(passo < lavoro, 'il tetto del passo deve stare sotto quello del lavoro, o l\'esito della parte non si carica');
    assert.ok(passo * parti.length >= 400, 'tetti abbondanti: la suite intera deve poter durare il doppio di quando passava i 200 minuti in fila');
    assert.match(suitePasso.corpo, /continue-on-error:\s*true/, 'l\'uscita di Playwright è rossa anche per i soli rossi noti');
    assert.ok(tetto(verdettoJob.split(/^ {4}steps:/m)[0]) > 0, 'anche il verdetto ha il suo tetto');
  });

  test('il verdetto gira dopo tutte le parti, anche con una rossa, ma non a corsa annullata', () => {
    assert.match(verdettoJob, /^ {4}needs:\s*suite\s*$/m);
    const se = (verdettoJob.match(/^ {4}if:\s*(.+)$/m) || [])[1] || '';
    for (const result of ['success', 'failure']) {
      assert.equal(valutaCondizione(se, { needs: { suite: { result, outputs: {} } } }), true, `con le parti ${result} il verdetto deve girare`);
    }
    assert.equal(valutaCondizione(se, { needs: { suite: { result: 'failure', outputs: {} } }, cancellata: true }), false);
  });

  test('il verdetto unisce gli esiti di tutte le parti e lo dà suite-verdict.mjs, che scrive le chiavi dell\'allarme', () => {
    const carica = elenco.find((p) => /upload-artifact/.test(p.corpo) && /blob-report/.test(p.corpo));
    assert.ok(carica, 'ogni parte deve caricare il suo esito');
    assert.match(carica.corpo, /name:\s*suite-esito-\$\{\{\s*matrix\.parte\s*\}\}/);
    assert.match(carica.corpo, /if:\s*always\(\)/, 'una parte con rossi ha l\'esito che serve di più');
    const scarica = elencoVerdetto.find((p) => /download-artifact/.test(p.corpo));
    assert.ok(scarica);
    assert.match(scarica.corpo, /pattern:\s*suite-esito-\*/);
    assert.match(scarica.corpo, /merge-multiple:\s*true/, 'gli esiti delle parti vanno in una cartella sola, quella che il verdetto conta');
    assert.match(scarica.corpo, /path:\s*blob-report\s*$/m);
    assert.ok(elencoVerdetto.some((p) => /PLAYWRIGHT_JSON_OUTPUT_NAME=suite-risultati\.json npx playwright merge-reports --reporter=json blob-report/.test(p.corpo)));
    assert.match(verdettoJob, /node scripts\/suite-verdict\.mjs suite-risultati\.json --out rossi-nuovi\.txt --chiavi chiavi-allarme\.txt/);
    assert.match(verdettoJob, /steps\.verdetto\.outcome == 'failure'/, 'l\'allarme deve partire dal verdetto, non dall\'uscita di Playwright');
    assert.match(rossiDellePartiMancanti([2], 4)[0].titolo, /tetto del passo/, 'una parte senza esito può essere stata fermata dal tetto: si dice');
  });

  // #1429: dalla cloud registro e allegati non si scaricano, e chi risolve «pubblicazione ferma» non vedeva i rossi.
  test('i rossi nuovi restano leggibili con l\'API, come annotazioni, anche su un ramo', () => {
    const passo = elencoVerdetto.find((p) => /annotazioni-github\.mjs/.test(p.corpo));
    assert.ok(passo, 'senza annotazioni i rossi di una corsa li legge solo chi apre GitHub da un browser');
    assert.match(passo.corpo, /annotazioni-github\.mjs rossi-nuovi\.txt/);
    assert.match(passo.corpo, /if:\s*always\(\) && steps\.verdetto\.outcome == 'failure'\s*$/m);
    assert.match(passo.corpo, /continue-on-error:\s*true/, 'un\'annotazione non scritta non dice niente del commit');
    assert.ok(elencoVerdetto.indexOf(passo) > elencoVerdetto.findIndex((p) => p.id === 'verdetto'));
  });

  // #2313: con i soli titoli chi prende il feedback rilanciava la suite per vedere l'errore.
  test('anche l\'errore di ogni rosso nuovo resta leggibile con l\'API, in un passo suo', () => {
    assert.match(verdettoJob, /node scripts\/suite-verdict\.mjs [^\n]*--errori rossi-errori\.txt/);
    const passo = elencoVerdetto.find((p) => /annotazioni-github\.mjs rossi-errori\.txt/.test(p.corpo));
    assert.ok(passo, 'senza annotazioni gli errori di una corsa su un ramo li legge solo chi apre GitHub da un browser');
    assert.doesNotMatch(passo.corpo, /rossi-nuovi\.txt/, 'nello stesso passo i due file si dividerebbero le dieci annotazioni');
    assert.match(passo.corpo, /if:\s*always\(\) && steps\.verdetto\.outcome == 'failure'\s*$/m);
    assert.match(passo.corpo, /continue-on-error:\s*true/);
    const carica = elencoVerdetto.find((p) => /upload-artifact/.test(p.corpo));
    assert.match(carica.corpo, /rossi-errori\.txt/, 'l\'avviso lo legge dall\'allegato del verdetto');
  });

  test('esito, verdetto e tracce restano allegati per sette giorni, anche a suite rossa', () => {
    const finale = elencoVerdetto.find((p) => /upload-artifact/.test(p.corpo));
    const tracce = elenco.find((p) => /upload-artifact/.test(p.corpo) && /test-results\//.test(p.corpo));
    assert.ok(finale && tracce, 'senza screenshot e trace dei rossi, chi prende il feedback rilancia un\'ora di suite');
    for (const passo of [finale, tracce, ...elenco.filter((p) => /upload-artifact/.test(p.corpo))]) {
      assert.match(passo.corpo, /actions\/upload-artifact@v4/);
      assert.match(passo.corpo, /retention-days:\s*7/);
      assert.match(passo.corpo, /if:\s*always\(\)/, 'l\'artifact va caricato anche a suite rossa: è proprio allora che serve');
      assert.match(passo.corpo, /continue-on-error:\s*true/,
        'un caricamento fallito farebbe rossa una suite verde, e l\'allarme la chiamerebbe «suite non partita»');
    }
    assert.match(finale.corpo, /suite-risultati\.json/);
    assert.match(finale.corpo, /verdetto\.log/);
    assert.match(tracce.corpo, /name:\s*suite-tracce-\$\{\{\s*matrix\.parte\s*\}\}/, 'due parti con lo stesso nome di artifact: la seconda verrebbe respinta');
  });

  // #1504: la parola della costruzione sta in un lavoro suo, nell'ambiente fisso. I lavori che fanno girare il codice
  // provato (npm ci, prove) non nominano segreti: senza ambiente un segreto arriva col valore omonimo del repo.
  describe('importanti.yml: un rosso delle prove importanti o degli unit su main apre un feedback, da un lavoro a parte', () => {
    const allarme = elencoAvviso.find((p) => /build-alarm\.mjs/.test(p.corpo) && /Prove importanti rosse su main/.test(p.corpo));
    const allarmeUnit = elencoAvviso.find((p) => /build-alarm\.mjs/.test(p.corpo) && /Unit test rossi su Windows/.test(p.corpo));
    const seAvviso = (avvisoJob.match(/^ {4}if:\s*(.+)$/m) || [])[1] || '';
    const corsa = ({ ref = 'refs/heads/main', importanti = 'success', aggiornamenti = 'success', unit = 'success', cancellata = false } = {}) => ({
      github: { ref },
      cancellata,
      needs: {
        importanti: { result: importanti, outputs: {} },
        aggiornamenti: { result: aggiornamenti, outputs: {} },
        [LAVORO_UNIT_WINDOWS]: { result: unit, outputs: {} },
      },
    });
    const passoCon = (re) => elencoAvviso.find((p) => re.test(p.corpo));
    const condizione = (p) => (p.corpo.match(/^ {8}if:\s*(.+)$/m) || [])[1] || '';

    // #1788: col commit provato il server riconosce un rosso che una fusione arrivata dopo ha già corretto.
    test('ogni allarme dice al server il commit su cui le prove hanno girato', () => {
      for (const p of [allarme, allarmeUnit]) {
        assert.match(p.corpo, /^ {10}COMMIT_PROVATO: \$\{\{ github\.sha \}\}$/m, p.nome);
        assert.match(p.corpo, /node scripts\/build-alarm\.mjs .* --commit "\$COMMIT_PROVATO"/, p.nome);
      }
    });

    test('gira su main a ogni rosso; salta una corsa verde, un ramo, una corsa annullata', () => {
      assert.match(avvisoJob, /^ {4}needs:\s*\[\s*importanti,\s*aggiornamenti,\s*unit-windows,\s*unit-windows-punta\s*\]\s*$/m, '`avviso` legge gli esiti di tutti i lavori provati');
      const apre = {
        'prove importanti rosse o sopra il tetto': { importanti: 'failure' },
        'catena degli aggiornamenti rossa': { aggiornamenti: 'failure' },
        'unit rossi su Windows': { unit: 'failure' },
        'unit su Windows fermati dal tetto del lavoro': { unit: 'cancelled' },
        'prove importanti e unit rossi insieme': { importanti: 'failure', unit: 'failure' },
      };
      for (const [caso, esiti] of Object.entries(apre)) {
        assert.equal(valutaCondizione(seAvviso, corsa(esiti)), true, `${caso}: su main il feedback non partirebbe`);
      }
      assert.equal(valutaCondizione(seAvviso, corsa()), false, 'una corsa verde salta l\'avviso');
      assert.equal(valutaCondizione(seAvviso, corsa({ ref: 'refs/heads/prova', importanti: 'failure', unit: 'failure' })), false,
        'su un ramo l\'avviso si salta prima dell\'ambiente, che lo respingerebbe');
      assert.equal(valutaCondizione(seAvviso, corsa({ importanti: 'failure', cancellata: true })), false);
    });

    test('un passo per lavoro rosso, e il secondo parte anche se il primo non ha consegnato', () => {
      assert.ok(allarme && allarmeUnit, 'un rosso deve diventare un feedback, non un silenzio');
      const scaricaImp = passoCon(/download-artifact[\s\S]*name:\s*importanti-registro/);
      const scaricaUnit = passoCon(/download-artifact[\s\S]*name:\s*unit-windows-registro/);
      assert.equal(valutaCondizione(condizione(allarme), corsa({ aggiornamenti: 'failure' })), true, 'la catena rossa apre il suo feedback');
      for (const p of [allarme, scaricaImp]) {
        assert.equal(valutaCondizione(condizione(p), corsa({ importanti: 'failure' })), true, `«${p.nome}» salta a prove importanti rosse`);
        assert.equal(valutaCondizione(condizione(p), corsa({ unit: 'failure' })), false, `«${p.nome}» apre le prove importanti per un rosso degli unit`);
      }
      for (const p of [allarmeUnit, scaricaUnit]) {
        assert.equal(valutaCondizione(condizione(p), corsa({ unit: 'failure' })), true, `«${p.nome}» salta a unit rossi`);
        assert.equal(valutaCondizione(condizione(p), corsa({ importanti: 'failure' })), false, `«${p.nome}» apre gli unit per un rosso delle prove importanti`);
      }
      for (const p of [allarme, allarmeUnit, scaricaImp, scaricaUnit]) {
        assert.match(condizione(p), /^always\(\) && !cancelled\(\)/, `«${p.nome}» senza always(): dopo un passo rosso verrebbe saltato`);
      }
    });

    test('la credenziale sta solo in `avviso`, nell\'ambiente fisso, e lì il codice non si installa', () => {
      assert.match(allarme.corpo, /secrets\.FILO_BUILD_PASSPHRASE/);
      assert.match(allarmeUnit.corpo, /secrets\.FILO_BUILD_PASSPHRASE/);
      assert.match(senzaCommenti(job('release')), /secrets\.FILO_BUILD_PASSPHRASE/, 'il cancello unit usa FILO_BUILD_PASSPHRASE');
      assert.match(avvisoJob, /^ {4}environment:\s*rilascio\s*$/m, 'la parola si legge solo nell\'ambiente `rilascio`, scritto fisso');
      for (const [nome, testo] of [['suite', suite], ['verdetto', verdettoJob], [LAVORO_UNIT_WINDOWS, unitJob], ['importanti', importantiJob], ['aggiornamenti', catenaJob]]) {
        assert.doesNotMatch(testo, /secrets\.|environment:/, `\`${nome}\` fa girare il codice provato: niente segreti né ambiente`);
      }
      assert.doesNotMatch(avvisoJob, /npm-ci-ritenta|^\s*(?:run:\s*)?(?:npm|npx|yarn|pnpm)\s/m,
        'in `avviso` niente installazione: lo stesso lavoro che legge la parola non esegue dipendenze');
    });

    test('le prove importanti girano come nel contenitore, col loro tetto; la catena degli aggiornamenti a parte', () => {
      assert.match(importantiJob, /ELECTRON_DISABLE_SANDBOX=1 xvfb-run -a node scripts\/test-importanti\.mjs --chiavi chiavi-importanti\.txt/);
      assert.doesNotMatch(importantiJob, /--tetto/, 'il tetto è quello dello script: alzarlo qui farebbe verde una corsa lunga');
      assert.match(catenaJob, /node scripts\/test-importanti\.mjs --catena --chiavi chiavi-catena\.txt/);
      for (const j of [importantiJob, catenaJob]) {
        assert.match(j, /set -o pipefail/, 'col tee senza pipefail un rosso finirebbe verde');
        assert.match(j, /ref:\s*\$\{\{\s*github\.sha\s*\}\}/);
        assert.doesNotMatch(j, /^ {4}(?:if|continue-on-error):/m, 'saltato o tollerato, la corsa sarebbe verde senza averlo passato');
        const rossa = passi(j).find((p) => /la corsa resta rossa/.test(p.nome));
        assert.ok(rossa && /exit 1/.test(rossa.corpo), 'un rosso lascia la corsa rossa');
      }
      const on = intestazione(IMP_YML);
      assert.match(on, /^on:\s*\n\s+push:\s*\n\s+branches:\s*\[main\]/m);
      assert.doesNotMatch(on, /paths(-ignore)?:/, 'ogni fusione va provata');
    });

    test('gli strumenti dell\'avviso usano solo moduli di Node: senza npm ci un import da node_modules lo farebbe tacere', () => {
      const daVedere = [...new Set([...avvisoJob.matchAll(/node (scripts\/[\w./-]+\.mjs)/g)].map((m) => m[1]))];
      assert.ok(daVedere.length >= 2, 'l\'avviso chiama build-alarm.mjs e ultima-suite-verde.mjs');
      const visti = new Set();
      while (daVedere.length) {
        const rel = daVedere.pop();
        if (visti.has(rel)) continue;
        visti.add(rel);
        const src = readFileSync(resolve(ROOT, rel), 'utf8');
        const importati = [...src.matchAll(/^\s*import\s+(?:[^'"]*?\sfrom\s*)?['"]([^'"]+)['"]|\bimport\(\s*['"]([^'"]+)['"]\s*\)/gm)].map((m) => m[1] || m[2]);
        for (const spec of importati) {
          if (spec.startsWith('node:')) continue;
          assert.ok(spec.startsWith('.'), `${rel} importa «${spec}»: in \`avviso\` non c'è npm ci`);
          daVedere.push(posix.normalize(posix.join(posix.dirname(rel), spec)));
        }
      }
    });

    test('legge gli allegati dei lavori provati, gli stessi che loro caricano', () => {
      const caricaImp = passi(importantiJob).find((p) => /upload-artifact/.test(p.corpo));
      const caricaCatena = passi(catenaJob).find((p) => /upload-artifact/.test(p.corpo));
      const caricaUnit = passi(unitJob).find((p) => /upload-artifact/.test(p.corpo));
      for (const [scarica, carica, cartella] of [
        [passoCon(/download-artifact[\s\S]*name:\s*importanti-registro/), caricaImp, 'esiti-importanti'],
        [passoCon(/download-artifact[\s\S]*name:\s*catena-registro/), caricaCatena, 'esiti-catena'],
        [passoCon(/download-artifact[\s\S]*name:\s*unit-windows-registro/), caricaUnit, 'esiti-unit'],
      ]) {
        assert.ok(scarica && carica);
        const nome = (p) => (p.corpo.match(/^ {10}name:\s*(\S+)\s*$/m) || [])[1];
        assert.equal(nome(scarica), nome(carica), 'l\'avviso cerca un allegato con un altro nome: resterebbe senza dati');
        assert.match(scarica.corpo, /continue-on-error:\s*true/, 'un allegato che manca non ferma l\'avviso');
        assert.match(scarica.corpo, new RegExp(`path:\\s*${cartella}\\s*$`, 'm'), 'gli allegati in una cartella loro, lontano dagli strumenti');
        const letti = [...avvisoJob.matchAll(new RegExp(`${cartella}/([\\w.-]+)`, 'g'))].map((m) => m[1]);
        assert.ok(letti.length, `l'avviso non legge niente da ${cartella}`);
        for (const f of letti) assert.ok(carica.corpo.includes(f), `l'avviso legge ${f}, che «${carica.nome}» non carica`);
      }
    });

    test('il testo: il link alla corsa, i commit entrati dopo l\'ultimo verde, la coda delle prove', () => {
      assert.match(allarme.corpo, /actions\/runs\/\$\{\{ github\.run_id \}\}/, 'chi prende il feedback deve arrivare alla corsa');
      // Cosa dice con e senza un verde, e il taglio detto: tests/unit/ultimaSuiteVerde.test.mjs.
      assert.match(allarme.corpo, /node scripts\/ultima-suite-verde\.mjs --commit-dopo/);
      assert.match(allarme.corpo, /GH_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}/);
      assert.match(allarme.corpo, /il tetto non si alza/);
    });

    // I passi si fanno girare con lo strumento dell'allarme finto: gli allegati ci sono o mancano, l'invio va o no.
    describe('i passi dell\'avviso, fatti girare', { skip: !haBash && 'serve bash' }, () => {
      // Lanciato, scrive cosa avrebbe spedito; importato (da rossi-unit) dà quello che dà il vero.
      const ALLARME_FINTO = [
        "import { writeFileSync } from 'node:fs';",
        "import { resolve } from 'node:path';",
        "import { fileURLToPath } from 'node:url';",
        "export * from './build-alarm-vero.mjs';",
        'if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {',
        "  writeFileSync(new URL('../allarme.json', import.meta.url), JSON.stringify(process.argv.slice(2)));",
        '  process.exit(Number(process.env.INVIO_ESITO || 0));',
        '}',
      ].join('\n');
      const SHA_PROVATO = '1090323ab'.padEnd(40, '0');
      // Lo script vero: dice i rossi del registro col loro errore (#1429.2), e usa solo moduli di Node come l'avviso.
      const ROSSI_UNIT = readFileSync(resolve(ROOT, 'scripts', 'rossi-unit.mjs'), 'utf8');
      const ALLARME_VERO = readFileSync(resolve(ROOT, 'scripts', 'build-alarm.mjs'), 'utf8');
      const gira = (passo, { file = {}, env = {} } = {}) => {
        const r = eseguiPasso(`cd "$CARTELLA_PASSO"\n${scriptDelPasso(passo.corpo)}`, {
          env: { CARTELLA_PASSO: '{{dir}}', FILO_BUILD_PASSPHRASE: 'x', GH_TOKEN: '', ESECUZIONE: 'https://github.com/o/r/actions/runs/1', COMMIT_PROVATO: SHA_PROVATO, ...env },
          file: { 'scripts/build-alarm.mjs': ALLARME_FINTO, 'scripts/build-alarm-vero.mjs': ALLARME_VERO, 'scripts/ultima-suite-verde.mjs': '', 'scripts/rossi-unit.mjs': ROSSI_UNIT, ...file },
          leggi: ['allarme.json'],
        });
        const argv = r.letti['allarme.json'] ? JSON.parse(r.letti['allarme.json']) : null;
        return { stato: r.stato, registro: r.registro, riepilogo: r.riepilogo, titolo: argv?.[0], testo: argv?.[1] || '', chiavi: argv?.slice(2) };
      };

      test('prove importanti senza allegato: feedback con la chiave delle prove rosse', () => {
        const r = gira(allarme);
        assert.equal(r.stato, 0, r.registro);
        assert.equal(r.titolo, 'Prove importanti rosse su main: commit non pubblicabile');
        assert.deepEqual(r.chiavi, ['--chiave', 'importanti:rosse', '--commit', SHA_PROVATO]);
        assert.match(r.testo, /actions\/runs\/1/);
      });

      test('le chiavi scritte dallo script delle prove e dalla catena, tutte, e la coda dei registri nel testo', () => {
        const r = gira(allarme, {
          file: {
            'esiti-importanti/chiavi-importanti.txt': 'importanti:rosse\nimportanti:durata\n',
            'esiti-importanti/importanti.log': 'DURATA SOPRA IL TETTO: 300 s contro 240 s.\n',
            'esiti-catena/chiavi-catena.txt': 'importanti:catena-aggiornamenti\n',
          },
        });
        assert.equal(r.stato, 0, r.registro);
        assert.deepEqual(r.chiavi, ['--chiave', 'importanti:rosse', '--chiave', 'importanti:durata', '--chiave', 'importanti:catena-aggiornamenti', '--commit', SHA_PROVATO]);
        assert.match(r.testo, /Coda delle prove importanti:\nDURATA SOPRA IL TETTO/);
      });

      // #2313: dalla cloud gli artifact non si scaricano; i registri dei lavori si, con l'API.
      const REGISTRI = (avvisoJob.match(/^ {6}REGISTRI_DALLA_CLOUD:\s*"(.*)"\s*$/m) || [])[1] || '';
      const registriDellaCorsa = REGISTRI.replace(/\$\{\{ github\.repository \}\}/g, 'o/r').replace(/\$\{\{ github\.run_id \}\}/g, '1');

      test('i due feedback dicono la strada per i registri che dalla cloud passa', () => {
        assert.ok(REGISTRI, '`avviso` deve dire, una volta per i suoi due feedback, come leggere i registri dalla cloud');
        const r = gira(allarme, { env: { REGISTRI_DALLA_CLOUD: registriDellaCorsa } });
        assert.ok(r.testo.includes('gh api repos/o/r/actions/jobs/<id>/logs'), r.testo);
        const unit = gira(allarmeUnit, { env: { REGISTRI_DALLA_CLOUD: registriDellaCorsa }, file: { 'esiti-unit/unit.log': 'not ok 1 - a\n' } });
        assert.ok(unit.testo.includes('gh api repos/o/r/actions/jobs/<id>/logs'), 'anche il feedback degli unit dice la strada');
      });

      test('un allarme non consegnato fa rosso `avviso`', () => {
        const r = gira(allarme, { env: { INVIO_ESITO: '1' } });
        assert.notEqual(r.stato, 0);
        assert.match(r.registro, /non consegnato/);
      });

      test('unit senza registro: feedback con la chiave «non partiti»', () => {
        const r = gira(allarmeUnit);
        assert.equal(r.stato, 0, r.registro);
        assert.equal(r.titolo, 'Unit test rossi su Windows: commit non pubblicabile');
        assert.deepEqual(r.chiavi, ['--chiave', 'unit-windows:non-partiti', '--commit', SHA_PROVATO]);
        assert.match(r.testo, /Gli unit test NON sono partiti/);
      });

      test('unit rossi: feedback coi rossi del registro di Windows e le chiavi del cancello', () => {
        const registro = "not ok 3 - il percorso\n  ---\n  location: 'D:\\\\a\\\\Filo\\\\Filo\\\\tests\\\\unit\\\\x.test.mjs:12:3'\n"
          + "  error: |-\n    atteso 'C:/x', arrivato 'C:\\\\x'\n  ...\n";
        const r = gira(allarmeUnit, { file: { 'esiti-unit/unit.log': registro } });
        assert.equal(r.stato, 0, r.registro);
        assert.deepEqual(r.chiavi, ['--chiavi-unit', 'esiti-unit/unit.log', '--commit', SHA_PROVATO]);
        assert.match(r.testo, /Test rossi \(1\):\n✖ tests\/unit\/x\.test\.mjs:12:3 {2}il percorso — errore: atteso 'C:\/x', arrivato 'C:\\\\x'\n/,
          'ogni rosso col suo errore (#1429.2)');
        // Il registro è nato su Windows e lo legge Linux: le chiavi devono restare quelle del cancello.
        assert.deepEqual(chiaviDelRegistroUnit(registro, '/home/runner/work/Filo/Filo'), chiaviDelRegistroUnit(registro, 'D:\\a\\Filo\\Filo'));
        assert.deepEqual(chiaviDelRegistroUnit(registro, '/home/runner/work/Filo/Filo'), ['unit:tests/unit/x.test.mjs']);
      });

      // #2148: i rossi di #2145 li aveva già corretti una fusione arrivata mentre la suite girava.
      const REGISTRO_DUE = [
        "not ok 1 - a\n  location: 'D:\\\\a\\\\Filo\\\\Filo\\\\tests\\\\unit\\\\a.test.mjs:3:1'",
        "not ok 2 - b\n  location: 'D:\\\\a\\\\Filo\\\\Filo\\\\tests\\\\unit\\\\b.test.mjs:3:1'",
      ].join('\n');
      const PUNTA = 'fe'.padEnd(40, '1');

      test('unit rossi tutti già verdi su Windows sulla punta: nessun feedback, e il riepilogo dice quali', () => {
        const r = gira(allarmeUnit, {
          file: { 'esiti-unit/unit.log': REGISTRO_DUE },
          env: { PUNTA, GIA_VERDI: 'tests/unit/a.test.mjs tests/unit/b.test.mjs', TUTTI_GIA_VERDI: 'true' },
        });
        assert.equal(r.stato, 0, r.registro);
        assert.equal(r.titolo, undefined, 'il feedback chiederebbe un lavoro già fuso');
        assert.match(r.registro, /gia' verdi sulla punta di main \(fe11111111\)/);
        assert.match(r.riepilogo, /- tests\/unit\/a\.test\.mjs\n- tests\/unit\/b\.test\.mjs/);
      });

      test('unit rossi verdi sulla punta solo in parte: feedback, che dice quali non correggere', () => {
        const r = gira(allarmeUnit, {
          file: { 'esiti-unit/unit.log': REGISTRO_DUE },
          env: { PUNTA, GIA_VERDI: 'tests/unit/a.test.mjs', TUTTI_GIA_VERDI: 'false' },
        });
        assert.equal(r.stato, 0, r.registro);
        assert.equal(r.titolo, 'Unit test rossi su Windows: commit non pubblicabile');
        assert.deepEqual(r.chiavi, ['--chiavi-unit', 'esiti-unit/unit.log', '--commit', SHA_PROVATO]);
        assert.match(r.testo, /Gia verdi su Windows sulla punta di main \(fe11111111\), da non correggere: tests\/unit\/a\.test\.mjs/);
        assert.match(r.testo, /location: 'D:.*b\.test\.mjs/);
      });

      // #2402.1: oltre i 64 KB del tubo il taglio falliva e il passo usciva prima dell'allarme. Storia vera, `gh` finto.
      describe('con un elenco più lungo del tubo', { skip: process.platform === 'win32' && '`avviso` gira su Linux, e qui `gh` è uno script bash' }, () => {
        const N = 2500;
        const storia = Array.from({ length: N }, (_, i) => {
          const msg = `merge-gate: fusione numero ${i} ${'x'.repeat(40)}`;
          return `commit refs/heads/main\ncommitter p <p@f> ${1700000000 + i} +0000\ndata ${msg.length}\n${msg}\n`;
        }).join('\n');
        const GH = [
          '#!/usr/bin/env bash',
          'case "$*" in',
          '  *jobs*) echo \'{"jobs":[{"name":"unit-windows","conclusion":"success"}]}\' ;;',
          '  *) echo "{\\"workflow_runs\\":[{\\"id\\":1,\\"conclusion\\":\\"success\\",\\"head_sha\\":\\"$(git rev-list --max-parents=0 HEAD)\\"}]}" ;;',
          'esac',
        ].join('\n');
        const giraLungo = (passo, file = {}) => {
          const corpo = passo.corpo.replace(/^( {8}run: \|)$/m, '$1\n          chmod +x bin/gh; git init -q -b main; git fast-import --quiet < storia.txt');
          return gira({ corpo }, {
            env: { GITHUB_REPOSITORY: 'o/r' },
            file: { 'scripts/ultima-suite-verde.mjs': SCEGLI_JS, 'bin/gh': GH, 'storia.txt': storia, ...file },
          });
        };
        const soloITagliati = (testo) => {
          assert.equal((testo.match(/merge-gate: fusione numero/g) || []).length, 40);
          assert.match(testo, new RegExp(`\\), ${N - 1}:\\n[0-9a-f]+ merge-gate: fusione numero ${N - 1} `), 'dal più nuovo');
          assert.match(testo, new RegExp(`elenco tagliato: altri ${N - 1 - 40} commit`));
        };

        test('prove importanti: il feedback si apre, e dice quanti commit restano fuori', () => {
          const r = giraLungo(allarme);
          assert.equal(r.stato, 0, r.registro);
          assert.equal(r.titolo, 'Prove importanti rosse su main: commit non pubblicabile');
          soloITagliati(r.testo);
        });

        test('unit su Windows: il feedback si apre anche con migliaia di rossi', () => {
          const rossi = Array.from({ length: 3000 }, (_, i) => `not ok ${i + 1} - prova ${i} ${'y'.repeat(40)}`).join('\n');
          const r = giraLungo(allarmeUnit, { 'esiti-unit/unit.log': rossi });
          assert.equal(r.stato, 0, r.registro);
          assert.equal(r.titolo, 'Unit test rossi su Windows: commit non pubblicabile');
          assert.match(r.testo, /Test rossi \(3000\):\n✖ /);
          soloITagliati(r.testo);
        });
      });
    });
  });

  // Il lavoro di pubblicazione sceglie solo corse RIUSCITE: una corsa verde con un rosso nuovo dentro pubblicherebbe
  // proprio quel rosso. Su main come sui rami: è il rosso che `avviso` legge.
  test('un rosso lascia la corsa rossa da sé, su main e sui rami, senza credenziali', () => {
    const rossa = elencoVerdetto.find((p) => /la corsa resta rossa/.test(p.nome));
    assert.ok(rossa, 'un rosso nuovo finirebbe in una corsa verde');
    const se = (rossa.corpo.match(/^ {8}if:\s*(.+)$/m) || [])[1] || '';
    for (const ref of ['refs/heads/main', 'refs/heads/prova']) {
      assert.equal(valutaCondizione(se, { github: { ref }, steps: { verdetto: { outcome: 'failure' } } }), true, `su ${ref} un rosso nuovo lascerebbe la corsa verde`);
      assert.equal(valutaCondizione(se, { github: { ref }, steps: { verdetto: { outcome: 'success' } } }), false);
    }
    assert.match(se, /\|\| failure\(\)/, 'anche un passo rosso prima del verdetto');
    assert.match(rossa.corpo, /exit 1/);
    assert.doesNotMatch(verdettoJob, /secrets\.|build-alarm/);
  });

  test('nessun passo dopo il verdetto può far finire verde una suite rossa', () => {
    for (const lavoro of [suite, verdettoJob]) {
      assert.doesNotMatch(lavoro, /^ {4}continue-on-error:\s*true\s*$/m, 'col lavoro continue-on-error la corsa sarebbe verde a suite rossa');
    }
  });

  test('in GitHub una prova lasciata «a fuoco» ferma la suite invece di farla risultare verde', async () => {
    const carica = async (ci) => {
      const prima = process.env.CI;
      if (ci) process.env.CI = 'true'; else delete process.env.CI;
      try {
        const href = new URL(`file://${resolve(ROOT, 'playwright.config.js').replace(/\\/g, '/')}?ci=${ci}`).href;
        return (await import(href)).default;
      } finally {
        if (prima === undefined) delete process.env.CI; else process.env.CI = prima;
      }
    };
    assert.equal((await carica(true)).forbidOnly, true, 'con CI=true, come in GitHub, girerebbe solo la prova a fuoco: verde finto');
    assert.ok(!(await carica(false)).forbidOnly, 'in locale mettere a fuoco una prova resta lo strumento di chi prova');
    assert.doesNotMatch(SUITE_YML, /\bCI:\s*(false|'false'|"false"|''|"")/, 'spegnere CI nel lavoro della suite riaprirebbe il verde finto');
  });
});

// #1184: il cancello di pubblicazione rifà gli unit su Windows; se la suite non li prova, il «verde» scelto può essere
// un commit che il cancello rifiuta a ogni giro, e la pubblicazione si ferma per giorni.
describe('importanti.yml: gli unit test su Windows, gli stessi del cancello di pubblicazione', () => {
  const lavoro = senzaCommenti(job(LAVORO_UNIT_WINDOWS, IMP_YML));
  const elenco = passi(lavoro);
  const unit = elenco.find((p) => p.id === 'unit');

  test('il lavoro ha il nome che la scelta del verde chiede alle corse, e gira su Windows', () => {
    assert.match(lavoro, /runs-on:\s*windows-latest/);
    assert.doesNotMatch(lavoro, /^ {4}name:/m, 'nelle corse un lavoro si chiama come la sua chiave: rinominato, la scelta non lo troverebbe');
    assert.match(lavoro, /timeout-minutes:\s*\d+/);
  });

  test('niente lo salta o lo tollera: rosso lui, rossa la corsa', () => {
    assert.doesNotMatch(lavoro, /^ {4}if:/m, 'saltato, la corsa sarebbe verde senza averlo passato');
    assert.doesNotMatch(lavoro, /^ {4}continue-on-error:/m, 'tollerato, la corsa sarebbe verde a unit rossi');
  });

  test('prova il commit della spinta, con lo stesso comando e lo stesso Node del cancello', () => {
    assert.match(lavoro, /ref:\s*\$\{\{\s*github\.sha\s*\}\}/);
    assert.match(lavoro, /fetch-depth:\s*0/, 'come il cancello di pubblicazione, che prova con la storia intera');
    const cancello = passi(senzaCommenti(job('release'))).find((p) => p.id === 'gate');
    const comando = 'node scripts/unit-con-riprova.mjs --registro unit.log';
    assert.ok(cancello.corpo.includes(comando), 'il cancello di pubblicazione è cambiato: questo lavoro va allineato');
    assert.ok(unit?.corpo.includes(comando));
    assert.doesNotMatch(`${cancello.corpo}\n${unit.corpo}`, /npm run test:unit/,
      'senza la riprova un flaky su Windows butta un verde, o un giro di pubblicazione');
    assert.match(unit.corpo, /continue-on-error:\s*true/, 'il passo dopo deve poter aprire il feedback');
    const node = (testo, nome) => nodeDeiWorkflow(testo).filter((x) => x.lavoro === nome).map((x) => x.fonte);
    assert.deepEqual(node(IMP_YML, LAVORO_UNIT_WINDOWS), node(YML, 'release'));
    assert.deepEqual(node(YML, 'release'), [{ file: '.node-version' }]);
    assert.match(lavoro, /node scripts\/npm-ci-ritenta\.mjs/);
  });

  test('un rosso lascia la corsa rossa da sé, su main e sui rami, e il registro va all\'avviso', () => {
    const rossa = elenco.find((p) => /la corsa resta rossa/.test(p.nome));
    assert.ok(rossa, 'unit rossi in una corsa verde: la pubblicazione sceglierebbe un commit che il cancello rifiuta');
    const se = (rossa.corpo.match(/^ {8}if:\s*(.+)$/m) || [])[1] || '';
    for (const ref of ['refs/heads/main', 'refs/heads/prova']) {
      assert.equal(valutaCondizione(se, { github: { ref }, steps: { unit: { outcome: 'failure' } } }), true, `su ${ref} gli unit rossi lascerebbero la corsa verde`);
      assert.equal(valutaCondizione(se, { github: { ref }, steps: { unit: { outcome: 'success' } } }), false);
    }
    assert.match(se, /\|\| failure\(\)/, 'anche un npm ci rosso prima degli unit');
    assert.match(rossa.corpo, /exit 1/);
    assert.doesNotMatch(lavoro, /secrets\.|environment:|build-alarm/, 'qui gira il codice provato: il feedback lo apre `avviso`');
    const carica = elenco.find((p) => /upload-artifact/.test(p.corpo));
    assert.ok(carica, 'senza il registro l\'avviso direbbe «non partiti» anche a unit rossi');
    assert.match(carica.corpo, /path:\s*unit\.log\s*$/m);
    assert.match(carica.corpo, /if:\s*always\(\)/, 'il registro serve proprio a unit rossi');
    assert.match(carica.corpo, /continue-on-error:\s*true/);
    assert.match(carica.corpo, /retention-days:\s*7/);
    assert.ok(elenco.indexOf(carica) > elenco.indexOf(unit) && elenco.indexOf(carica) < elenco.indexOf(rossa),
      'il registro si carica dopo gli unit e prima del passo che chiude rosso');
  });

  // #2402.1: con tremila rossi il taglio col tubo falliva, e il registro diceva che non ce n'erano.
  test('il passo che chiude rosso elenca i rossi anche a migliaia, e dice che mancano solo se mancano', { skip: !haBash && 'serve bash' }, () => {
    const rossa = elenco.find((p) => /la corsa resta rossa/.test(p.nome));
    const leggi = (rel) => readFileSync(resolve(ROOT, 'scripts', rel), 'utf8');
    const gira = (registro) => eseguiPasso(`cd "$CARTELLA_PASSO"\n${scriptDelPasso(rossa.corpo)}`, {
      env: { CARTELLA_PASSO: '{{dir}}', GITHUB_REF: 'refs/heads/main' },
      file: { 'scripts/rossi-unit.mjs': leggi('rossi-unit.mjs'), 'scripts/build-alarm.mjs': leggi('build-alarm.mjs'), ...(registro ? { 'unit.log': registro } : {}) },
    });
    const tanti = gira(Array.from({ length: 3000 }, (_, i) => `not ok ${i + 1} - prova ${i} ${'y'.repeat(40)}`).join('\n'));
    assert.equal(tanti.stato, 1, 'la corsa resta rossa');
    assert.match(tanti.registro, /✖ \? {2}prova 0 y/);
    assert.match(tanti.registro, /elenco tagliato: altri \d+ rossi/, 'il taglio si dice');
    assert.doesNotMatch(tanti.registro, /nessuna riga not ok/);
    const nessuno = gira('');
    assert.equal(nessuno.stato, 1);
    assert.match(nessuno.registro, /nessuna riga not ok: gli unit non sono partiti/);
  });

  test('su main l\'avviso apre il feedback con le chiavi del cancello', () => {
    const allarme = passi(senzaCommenti(job('avviso', IMP_YML))).find((p) => /build-alarm\.mjs/.test(p.corpo) && /Unit test rossi su Windows/.test(p.corpo));
    assert.ok(allarme, 'un rosso che non diventa un feedback ferma la pubblicazione in silenzio');
    assert.match(allarme.corpo, /--chiavi-unit esiti-unit\/unit\.log/, 'le chiavi del cancello: lo stesso rosso visto qui e là apre un feedback solo');
    assert.match(allarme.corpo, /--chiave unit-windows:non-partiti/);
    assert.match(allarme.corpo, /secrets\.FILO_BUILD_PASSPHRASE/);
    assert.match(allarme.corpo, /GH_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}/);
    assert.match(allarme.corpo, /node scripts\/ultima-suite-verde\.mjs --commit-dopo/);
    // Il tetto dell'elenco e il taglio detto stanno nello script (tests/unit/rossiUnit.test.mjs).
    assert.match(allarme.corpo, /node scripts\/rossi-unit\.mjs esiti-unit\/unit\.log --max-caratteri \d+/);
    assert.match(allarme.corpo, /node scripts\/rossi-unit\.mjs esiti-unit\/unit\.log --conta/);
  });

  test('gli unit rossi restano leggibili con l\'API, come annotazioni, anche su un ramo', () => {
    const passo = elenco.find((p) => /annotazioni-github\.mjs/.test(p.corpo));
    assert.ok(passo);
    assert.match(passo.corpo, /if:\s*always\(\) && steps\.unit\.outcome == 'failure'\s*$/m);
    assert.match(passo.corpo, /continue-on-error:\s*true/);
    assert.ok(elenco.indexOf(passo) > elenco.indexOf(unit));
    // Una corsa caduta prima del riepilogo non ha casi «not ok»: senza la coda del registro dalla cloud non si legge niente.
    assert.match(passo.corpo, /if \[ -s unit-rossi\.txt \]/);
    assert.match(passo.corpo, /tail -n \d+ unit\.log > (\S+)[\s\S]*annotazioni-github\.mjs \1/);
  });

  test('la scelta del verde chiede alle corse se questo lavoro è passato', () => {
    assert.ok(SCEGLI_JS.includes('/actions/runs/${r.id}/jobs'), 'senza chiedere i lavori, un verde di prima del lavoro passerebbe');
    assert.match(SCEGLI_JS, /scegliUltimoVerde\(runs, primoGenitore, valida\)/);
  });

  // #2148: la suite dura ore, e una fusione arrivata intanto può aver già corretto i rossi del commit provato.
  describe('i rossi si rifanno su Windows sulla punta di main', () => {
    const punta = senzaCommenti(job('unit-windows-punta', IMP_YML));
    const passiPunta = passi(punta);
    const rifai = passiPunta.find((p) => p.id === 'rifai');
    const se = (punta.match(/^ {4}if:\s*(.+)$/m) || [])[1] || '';
    const corsa = ({ ref = 'refs/heads/main', unit: u = 'failure', cancellata = false } = {}) => ({
      github: { ref }, cancellata,
      needs: { [LAVORO_UNIT_WINDOWS]: { result: u } },
    });

    test('gira su Windows dopo gli unit, solo su main e a unit rossi, col codice della punta e senza segreti', () => {
      assert.match(punta, /runs-on:\s*windows-latest/, 'i rossi sono di Windows: su Linux passerebbero senza essere corretti');
      assert.match(punta, /^ {4}needs:\s*\[\s*unit-windows\s*\]\s*$/m, 'dopo gli unit, prima che l\'avviso apra il feedback');
      assert.equal(valutaCondizione(se, corsa()), true);
      assert.equal(valutaCondizione(se, corsa({ unit: 'success' })), false);
      assert.equal(valutaCondizione(se, corsa({ ref: 'refs/heads/prova' })), false);
      assert.equal(valutaCondizione(se, corsa({ cancellata: true })), false);
      assert.match(passiPunta[0].corpo, /actions\/checkout[\s\S]*ref:\s*main\s*$/m);
      assert.match(passiPunta[0].corpo, /fetch-depth:\s*0\s*$/m, 'storia intera come la prima corsa: in una copia corta un unit che la legge si salta e passa');
      assert.doesNotMatch(punta, /secrets\.|environment:|build-alarm/, 'qui gira il codice della punta');
      assert.match(punta, /node scripts\/npm-ci-ritenta\.mjs/);
    });

    test('legge il registro che carica il lavoro degli unit, e passa all\'avviso cosa ha trovato', () => {
      const scarica = passiPunta.find((p) => /download-artifact/.test(p.corpo));
      const carica = passi(senzaCommenti(job(LAVORO_UNIT_WINDOWS, IMP_YML))).find((p) => /upload-artifact/.test(p.corpo));
      const nome = (p) => (p.corpo.match(/^ {10}name:\s*(\S+)\s*$/m) || [])[1];
      assert.equal(nome(scarica), nome(carica));
      assert.match(scarica.corpo, /path:\s*esiti-unit\s*$/m);
      assert.match(rifai.corpo, /node scripts\/rossi-sulla-punta\.mjs esiti-unit\/unit\.log/);
      assert.deepEqual(usciteDelLavoro(punta), {
        punta: { passo: 'rifai', chiave: 'punta' }, gia_verdi: { passo: 'rifai', chiave: 'gia_verdi' }, tutti: { passo: 'rifai', chiave: 'tutti' },
      });
      const allarmeUnit = passi(senzaCommenti(job('avviso', IMP_YML))).find((p) => /Unit test rossi su Windows/.test(p.corpo) && /build-alarm/.test(p.corpo));
      for (const [env, uscita] of [['PUNTA', 'punta'], ['GIA_VERDI', 'gia_verdi'], ['TUTTI_GIA_VERDI', 'tutti']]) {
        assert.match(allarmeUnit.corpo, new RegExp(`^ {10}${env}: \\$\\{\\{ needs\\.unit-windows-punta\\.outputs\\.${uscita} \\}\\}$`, 'm'));
      }
    });

    test('con main fermo sul commit provato non rifà niente', () => {
      for (const p of passiPunta.slice(2)) {
        const c = (p.corpo.match(/^ {8}if:\s*(.+)$/m) || [])[1] || '';
        const sha = 'ab'.padEnd(40, '0');
        assert.equal(valutaCondizione(c, { github: { sha }, steps: { punta: { outputs: { sha } } } }), false, p.nome);
        assert.equal(valutaCondizione(c, { github: { sha }, steps: { punta: { outputs: { sha: 'cd'.padEnd(40, '0') } } } }), true, p.nome);
      }
    });

    describe('il passo, fatto girare', { skip: !haBash && 'serve bash' }, () => {
      const PUNTA = 'cd'.padEnd(40, '2');
      const FINTO = "process.stdout.write(process.env.FINTO_VERDI || ''); process.exit(Number(process.env.FINTO_ESITO || 0));";
      const gira = ({ registro = 'not ok 1\n', verdi = '', esito = 0 } = {}) => eseguiPasso(`cd "$CARTELLA_PASSO"\n${scriptDelPasso(rifai.corpo)}`, {
        env: { CARTELLA_PASSO: '{{dir}}', PUNTA, FINTO_VERDI: verdi, FINTO_ESITO: esito },
        file: { 'scripts/rossi-sulla-punta.mjs': FINTO, ...(registro ? { 'esiti-unit/unit.log': registro } : {}) },
      });

      test('tutti verdi sulla punta: lo dice all\'avviso, con la punta e i file', () => {
        const r = gira({ verdi: 'tests/unit/a.test.mjs\ntests/unit/b.test.mjs\n', esito: 0 });
        assert.equal(r.stato, 0, r.registro);
        assert.deepEqual(r.uscite, { punta: PUNTA, gia_verdi: 'tests/unit/a.test.mjs tests/unit/b.test.mjs', tutti: 'true' });
      });

      test('verdi solo in parte, o lo strumento che cade: non tutti', () => {
        assert.deepEqual(gira({ verdi: 'tests/unit/a.test.mjs\n', esito: 1 }).uscite, { punta: PUNTA, gia_verdi: 'tests/unit/a.test.mjs', tutti: 'false' });
        assert.equal(gira({ esito: 2 }).uscite.tutti, 'false');
      });

      test('senza registro non dice niente: l\'avviso apre come prima', () => {
        const r = gira({ registro: '' });
        assert.equal(r.stato, 0, r.registro);
        assert.deepEqual(r.uscite, {});
      });
    });
  });
});

describe('release.yml: si pubblica il commit più nuovo di main con le prove importanti verdi', () => {
  const release = () => senzaCommenti(job('release'));
  const scegli = senzaCommenti(job('scegli'));

  test('la suite non gira più qui, e `solo_suite` non c\'è più', () => {
    assert.doesNotMatch(YML, /^\s{2}suite:\s*$/m);
    assert.doesNotMatch(YML, /solo_suite/);
    assert.doesNotMatch(senzaCommenti(YML), /npx playwright test/);
    assert.match(intestazione(YML), /cron:/, 'la pubblicazione resta a orari fissi');
  });

  test('`scegli` legge main con storia e tag, può leggere le corse, e passa lo sha', () => {
    assert.ok(YML.search(/^\s{2}scegli:/m) < YML.search(/^\s{2}release:/m));
    assert.match(scegli, /runs-on:\s*ubuntu-latest/);
    assert.match(scegli, /ref:\s*main\b/);
    assert.match(scegli, /fetch-depth:\s*0/);
    assert.match(scegli, /permissions:\s*\n\s+contents:\s*read\s*\n\s+actions:\s*read/, 'senza actions: read le corse della suite non si leggono');
    assert.match(scegli, /GH_TOKEN:\s*\$\{\{\s*github\.token\s*\}\}/);
    assert.match(scegli, /node scripts\/ultima-suite-verde\.mjs/);
    assert.match(scegli, /outputs:\s*\n\s*sha:\s*\$\{\{\s*steps\.scelta\.outputs\.sha\s*\}\}/);
    assert.match(scegli, /id:\s*scelta/);
  });

  test('la scelta guarda solo corse riuscite di importanti.yml su main, non la suite completa (#2501)', () => {
    assert.equal(WORKFLOW_VERDE, 'importanti.yml');
    assert.match(SCEGLI_JS, /actions\/workflows\/\$\{WORKFLOW_VERDE\}\/runs\?branch=main&/);
    assert.doesNotMatch(senzaCommenti(SCEGLI_JS.split('\n').filter((r) => !/^\s*(\/\/|\*)/.test(r)).join('\n')), /workflows\/suite\.yml/);
    assert.match(SCEGLI_JS, /status=success/);
    assert.match(SCEGLI_JS, /--first-parent/);
    assert.match(readFileSync(resolve(ROOT, 'scripts', 'manutentore.mjs'), 'utf8'), /workflows\/\$\{WORKFLOW_VERDE\}\/runs/,
      'il redattore delle novità legge lo stesso verde che la pubblicazione costruisce');
  });

  test('dopo la pubblicazione la versione si segna stabile se la suite completa del suo commit è già verde', () => {
    const r = release();
    const passo = passi(r).find((p) => /segna-stabile/.test(p.corpo));
    assert.ok(passo, 'una versione con la suite già verde uscirebbe senza segno');
    assert.ok(r.indexOf('segna-stabile') > r.indexOf('--draft=false'), 'si segna una versione già pubblicata');
    assert.match(passo.corpo, /--commit "\$\{\{ steps\.applica\.outputs\.sha \}\}" --se-suite-verde/);
    assert.match(passo.corpo, /continue-on-error:\s*true/, 'un segno mancato non fa rossa una versione già uscita');
    assert.match(passo.corpo, /git show "\$\{GITHUB_SHA\}:scripts\/segna-stabile\.mjs"/, 'lo strumento di questa corsa: il commit provato può essere più vecchio');
  });

  // La suite gira su circa metà delle fusioni: senza una corsa sul commit di ogni versione, il segno arriva per caso.
  test('una versione uscita senza la suite verde sul suo commit chiede la sua corsa della suite', () => {
    const j = senzaCommenti(job('suite-della-versione'));
    assert.match(j, /^ {4}needs:\s*release\s*$/m);
    const se = (j.match(/^ {4}if:\s*\$\{\{\s*(.+?)\s*\}\}\s*$/m) || [])[1] || '';
    const corsa = (result, uscita, sha = 'a'.repeat(40)) => ({ needs: { release: { result, outputs: { should_release: uscita, sha } } } });
    assert.equal(valutaCondizione(se, corsa('success', 'true')), true);
    assert.equal(valutaCondizione(se, corsa('success', 'false')), false, 'niente di nuovo pubblicato: niente da provare');
    assert.equal(valutaCondizione(se, corsa('failure', 'true')), false);
    assert.match(j, /^ {6}actions:\s*write\s*$/m);
    assert.doesNotMatch(j, /secrets\.|environment:|actions\/checkout/, 'avvia un workflow e basta: niente segreti, niente codice');
    assert.match(j, /workflows\/suite\.yml\/runs\?head_sha=\$\{COMMIT\}&status=success/);
    assert.match(j, /gh workflow run suite\.yml --repo "\$\{GITHUB_REPOSITORY\}" --ref main -f commit="\$\{COMMIT\}"/);
    assert.match(j, /COMMIT:\s*\$\{\{\s*needs\.release\.outputs\.sha\s*\}\}/);
    assert.doesNotMatch(senzaCommenti(job('release')), /actions:\s*write/, 'dove si costruisce il token non avvia workflow');
  });

  test('pubblicazione ferma da più di 48 ore: un feedback con la sua chiave, e la corsa rossa', () => {
    assert.equal(CHIAVE_FERMO, 'rilascio:fermo');
    assert.equal(SOGLIA_ORE, 48);
    assert.match(scegli, /FILO_BUILD_PASSPHRASE:\s*\$\{\{\s*secrets\.FILO_BUILD_PASSPHRASE\s*\}\}/, 'senza credenziale l\'allarme non parte');
    assert.match(SCEGLI_JS, /inviaAllarme\(titolo, testo, \[chiaveDelFermo\(CHIAVE_FERMO, tag\)\]\)/,
      'la chiave porta la versione a cui è ferma: il feedback di un fermo vecchio non assorbe quello nuovo');
    const dopo = SCEGLI_JS.slice(SCEGLI_JS.indexOf('inviaAllarme(titolo, testo, [chiaveDelFermo(CHIAVE_FERMO, tag)])'));
    assert.match(dopo.slice(0, 110), /process\.exit\(1\)/, 'dopo l\'allarme la corsa deve finire rossa');
    assert.doesNotMatch(scegli, /continue-on-error/, 'un `scegli` rosso che lascia la corsa verde tace');
  });

  test('«codice nuovo dopo il tag» si conta come nel lavoro Windows', () => {
    assert.match(release(), /git rev-list --count --invert-grep --grep='\^release: v\[0-9\]' "\$\{LAST_TAG\}\.\.HEAD"/,
      'senza escludere il commit del server ogni corsa rilascerebbe di nuovo');
    assert.ok(SCEGLI_JS.includes("'--invert-grep', '--grep=^release: v[0-9]'"),
      'la guardia della pubblicazione ferma conterebbe come codice nuovo il commit del numero di versione');
  });

  test('il lavoro Windows aspetta `scegli` e parte solo con uno sha (e il Mac dipende ancora da Windows)', () => {
    const r = release();
    assert.match(r, /needs:\s*scegli/, 'senza `needs: scegli` si pubblicherebbe senza sapere cosa è verde');
    assert.match(r, /if:\s*\$\{\{\s*success\(\) && needs\.scegli\.outputs\.sha != ''\s*\}\}/,
      'senza un commit verde nuovo il lavoro Windows non deve partire');
    assert.match(senzaCommenti(job('release-mac')), /needs:\s*release/, 'il Mac resta appeso a Windows');
    assert.doesNotMatch(YML, /needs\.suite\./);
  });

  test('il lavoro Windows fa il checkout del commit scelto, non di main, e non rilegge main nell\'albero', () => {
    const r = release();
    assert.match(r, /uses: actions\/checkout@v4\s*\n\s*with:\s*\n\s*ref:\s*\$\{\{\s*needs\.scegli\.outputs\.sha\s*\}\}/,
      'il checkout deve partire dallo sha scelto');
    assert.doesNotMatch(r, /ref:\s*main\b/, 'costruire la punta di main pubblicherebbe codice mai provato');
    assert.doesNotMatch(r, /git (pull|merge|rebase|reset|checkout)\b/, 'niente deve spostare l\'albero dal commit provato');
  });

  test('senza lo sha scelto non si pubblica (il checkout cadrebbe sul ramo di default)', () => {
    const r = release();
    const check = r.slice(r.indexOf('id: check'), r.indexOf('git fetch --tags --force'));
    assert.match(check, /PROVATO="\$\{\{ needs\.scegli\.outputs\.sha \}\}"/);
    assert.match(check, /-z "\$PROVATO"/);
    assert.match(check, /"\$QUI" != "\$PROVATO"/);
    assert.match(check, /exit 1/);
  });

  test('il numero del server si applica in locale al commit provato, dopo il bump e prima della build', () => {
    const r = release();
    const bump = r.indexOf('release-bump.mjs');
    const applica = r.indexOf('release-apply-version.mjs');
    const build = r.indexOf('npm run release');
    assert.ok(bump >= 0 && applica > bump && build > applica, 'ordine: numero dal server, applicato in locale, poi build');
    assert.match(r, /release-apply-version\.mjs "\$ATTESA"/);
    assert.match(r, /ATTESA="\$\{\{ steps\.bump\.outputs\.version \}\}"/);
    assert.match(r, /PROVATO="\$\{\{ needs\.scegli\.outputs\.sha \}\}"\s*\n\s*ATTESA=/, 'il controllo dopo l\'applicazione confronta con lo sha scelto');
    assert.match(r, /sha:\s*\$\{\{\s*steps\.applica\.outputs\.sha\s*\}\}/, 'Mac e Linux ricevono lo sha costruito');
  });

  test('main andato avanti: resta una nota nel riassunto, con i due sha, e la pubblicazione prosegue', () => {
    const r = release();
    const passo = r.slice(r.indexOf('id: applica'), r.indexOf('name: Build e upload su GitHub Releases'));
    const nota = passo.slice(passo.indexOf('git fetch --quiet origin main'));
    assert.ok(passo.includes('git fetch --quiet origin main'), 'main si legge solo per la nota');
    assert.match(nota, /GITHUB_STEP_SUMMARY/);
    assert.match(nota, /\$\{PROVATO\}[\s\S]*\$\{MAIN_ORA\}/, 'con lo sha provato e quello attuale di main');
    assert.match(nota, /main si e' mosso/);
    assert.doesNotMatch(nota, /exit 1|should_release=false/, 'main mosso non ferma la pubblicazione');
  });

  test('il tag nasce sul commit costruito', () => {
    assert.match(release(), /gh release edit "\$\{\{ steps\.bump\.outputs\.version \}\}" --draft=false --latest --target "\$\{\{ steps\.applica\.outputs\.sha \}\}"/,
      'senza --target il tag cadrebbe sulla punta di main e le fusioni non pubblicate risulterebbero già uscite');
  });

  for (const nome of ['release-mac', 'release-linux']) {
    test(`${nome} ricostruisce lo stesso sha con lo stesso numero applicato in locale`, () => {
      const j = senzaCommenti(job(nome));
      // Lo sha di Windows passa dal passo che sceglie il bersaglio (#733).
      assert.match(j, /COMMIT_APPENA_USCITO:\s*\$\{\{\s*needs\.release\.outputs\.sha\s*\}\}/);
      assert.match(j, /ref:\s*\$\{\{\s*steps\.bersaglio\.outputs\.codice\s*\}\}/);
      const applica = j.indexOf('release-apply-version.mjs "$ATTESA"');
      assert.ok(applica >= 0, 'il numero va applicato anche qui, o il pacchetto esce col numero vecchio');
      assert.ok(applica < j.indexOf('npm run release:'), 'prima della build');
    });
  }
});

// Il server non apre un secondo feedback per un guasto già in coda: lo riconosce
// dalle chiavi. Un allarme senza chiavi torna al vecchio «uno per mittente», che
// ha buttato ogni allarme per tre settimane dietro a un feedback parcheggiato.
describe('ogni allarme dice al server cosa è rotto', () => {
  test('ogni passo che chiama build-alarm.mjs nei workflow passa le sue chiavi', () => {
    let chiamate = 0;
    for (const [nome, testo] of [['release.yml', YML], ['suite.yml', SUITE_YML], ['importanti.yml', IMP_YML]]) {
      for (const p of passi(senzaCommenti(testo)).filter((x) => /node scripts\/build-alarm\.mjs/.test(x.corpo))) {
        chiamate += 1;
        assert.match(p.corpo, /--chiav/, `${nome}: il passo «${p.nome}» apre un allarme senza chiavi`);
      }
    }
    assert.equal(chiamate, 3, 'le chiamate dirette sono tre: il cancello unit, le prove importanti rosse e gli unit rossi su Windows');
    assert.match(senzaCommenti(job('release')), /build-alarm\.mjs [^\n]*--chiavi-unit unit\.log/, 'il cancello unit dà una chiave per file di test');
  });

  test('ogni chiamata a inviaAllarme o spedisciAllarme negli script passa le sue chiavi', () => {
    for (const f of ['release-platform-alarm.mjs', 'ultima-suite-verde.mjs']) {
      const src = readFileSync(resolve(ROOT, 'scripts', f), 'utf8');
      const chiamate = src.match(/await (?:invia|spedisci)Allarme\([^)]*\)/g) || [];
      assert.ok(chiamate.length, `${f} non chiama più inviaAllarme`);
      for (const c of chiamate) assert.match(c, /Allarme\([^,]+,[^,]+,[^)]+\)/, `${f}: ${c} senza chiavi`);
    }
    assert.match(SCEGLI_JS, /spedisciAllarme\(titolo, testo, \[chiaveDelFermo\(CHIAVE_FERMO_DOPO_VERDE, tag\)\]\)/,
      'un verde fermo da giorni deve aprire il suo feedback');
    assert.match(readFileSync(resolve(ROOT, 'scripts', 'bake-default-config.mjs'), 'utf8'), /keys: chiaviAllarmeBake\(mancanti\)/);
  });
});

// Nel contenitore delle routine (Linux, senza schermo, da root) un comando
// con xvfb-run ma senza la sandbox spenta non fa partire Electron: un testo
// che lo scrive a metà è la trappola che ogni giro riscopriva. Dal #739
// `npx playwright test` se lo prepara da solo e i testi non lo chiedono più:
// dove resta scritto (i comandi fuori da Playwright), è intero.
describe('il comando del contenitore è scritto intero, dovunque compaia', () => {
  test('ogni riga con `xvfb-run -a` in CLAUDE.md, nei ruoli e nei rossi noti porta anche ELECTRON_DISABLE_SANDBOX=1', () => {
    const files = ['CLAUDE.md', 'tests/rossi-noti.json',
      ...readdirSync(resolve(ROOT, 'routines', 'roles')).filter((n) => n.endsWith('.md')).map((n) => `routines/roles/${n}`)];
    for (const f of files) {
      for (const riga of readFileSync(resolve(ROOT, f), 'utf8').split(/\r?\n/)) {
        if (!/xvfb-run -a/.test(riga)) continue;
        assert.match(riga, /ELECTRON_DISABLE_SANDBOX=1/, `${f}: «${riga.trim().slice(0, 120)}» — metà comando`);
      }
    }
  });
});

// ─── L'ultima rete delle metà di piattaforma, fatta girare ───────────────────
const PIATTAFORMA_DI = { 'release-mac': 'Mac', 'release-linux': 'Linux' };
const LAVORI_PIATTAFORMA = Object.keys(PIATTAFORMA_DI);
const nomiLavori = (testo) => [...testo.slice(testo.search(/^jobs:\s*$/m)).matchAll(/^ {2}([a-z][\w-]*):\s*$/gm)].map((m) => m[1]);
const needsDi = (nome, testo) => ((job(nome, testo).match(/^ {4}needs:\s*(.+)$/m) || [])[1] || '')
  .replace(/[[\]]/g, '').split(',').map((x) => x.trim()).filter(Boolean);
const condizioneDi = (nome, testo) => (job(nome, testo).match(/^ {4}if:\s*(.+)$/m) || [])[1] || '';

const AVVISO_FINTO = [
  "import { appendFileSync } from 'node:fs';",
  "appendFileSync(new URL('./tentativi.txt', import.meta.url), 'x');",
  'process.exit(Number(process.env.INVIO_ESITO || 0));',
].join('\n');

/** Le uscite che un lavoro di piattaforma lascia agli altri: riuscito, o fallito con l'invio dell'avviso che va o non va. */
function esitiDelLavoro(nomeJob, testo) {
  const t = senzaCommenti(job(nomeJob, testo));
  const elenco = passi(t);
  const dichiarate = usciteDelLavoro(t);
  const avviso = elenco.find((p) => /node\s+\S*release-platform-alarm\.mjs(?![^\n]*--attesi)/.test(p.corpo));
  const uscitePer = (eseguiti) => Object.fromEntries(Object.entries(dichiarate)
    .map(([nome, { passo, chiave }]) => [nome, (eseguiti[passo] || {})[chiave] ?? '']));
  const esegui = (p, opzioni) => eseguiPasso((scriptDelPasso(p.corpo) || '').replace(/\$\{\{[^}]*\}\}/g, ''), opzioni);

  // Riuscito: girano i passi senza `if:` da cui il lavoro prende le sue uscite.
  const riusciti = {};
  for (const { passo } of Object.values(dichiarate)) {
    const p = elenco.find((x) => x.id === passo);
    if (p && p !== avviso && !/^ {8}if:/m.test(p.corpo) && !(passo in riusciti)) riusciti[passo] = esegui(p).uscite;
  }
  const fallito = (invioOk) => {
    if (!avviso) return { uscite: {}, tentativi: 0, riepilogo: '' };
    const r = esegui(avviso, {
      env: { ALLARME: '{{dir}}/allarme', INVIO_ESITO: invioOk ? '0' : '1' },
      file: { 'allarme/release-platform-alarm.mjs': AVVISO_FINTO },
      leggi: ['allarme/tentativi.txt'],
    });
    return { uscite: uscitePer({ [avviso.id]: r.uscite }), tentativi: r.letti['allarme/tentativi.txt'].length, riepilogo: r.riepilogo };
  };
  return { avviso, riuscito: uscitePer(riusciti), fallito };
}

/**
 * Cosa non regge nell'ultima rete: per ogni metà, con l'altra finita bene, la rete scatta quando la metà non è
 * finita e il suo avviso non risulta aperto (fallita, stroncata, scaduta), e tace quando è finita o ha avvisato.
 * Senza bash i passi non girano: restano le prove sui lavori stroncati, con l'altra metà saltata.
 */
function problemiDellaRete(testo, { esegui = haBash } = {}) {
  const problemi = [];
  const reti = nomiLavori(testo).filter((n) => !LAVORI_PIATTAFORMA.includes(n)
    && needsDi(n, testo).some((x) => LAVORI_PIATTAFORMA.includes(x)));
  if (!reti.length) return ['nessun lavoro guarda le metà di piattaforma: un guasto senza feedback resterebbe verde'];
  for (const n of reti) {
    if (/^ {4}continue-on-error:\s*true\s*$/m.test(job(n, testo))) problemi.push(`\`${n}\` è continue-on-error: anche lui lascerebbe la corsa verde`);
    if (!/exit 1/.test(senzaCommenti(job(n, testo)))) problemi.push(`\`${n}\` non fa diventare rossa la corsa`);
  }
  const scatta = (needs) => reti.filter((n) => valutaCondizione(condizioneDi(n, testo), {
    needs: Object.fromEntries(needsDi(n, testo).map((x) => [x, needs[x] || { result: 'skipped', outputs: {} }])),
  }));
  const esiti = esegui ? Object.fromEntries(LAVORI_PIATTAFORMA.map((j) => [j, esitiDelLavoro(j, testo)])) : null;
  for (const j of LAVORI_PIATTAFORMA) {
    const P = PIATTAFORMA_DI[j];
    const altro = LAVORI_PIATTAFORMA.find((x) => x !== j);
    const base = esiti ? { [altro]: { result: 'success', outputs: esiti[altro].riuscito } } : {};
    const prova = (stato, deve, caso) => {
      const accese = scatta({ ...base, [j]: stato });
      if (deve && !accese.length) problemi.push(`${P}: ${caso}, e la corsa resta verde`);
      if (!deve && accese.length) problemi.push(`${P}: ${caso}, e la corsa diventa rossa lo stesso (${accese.join(', ')})`);
    };
    // `continue-on-error` può far leggere «success» anche a un lavoro fallito: la rete non deve fidarsi dell'esito.
    for (const result of ['failure', 'cancelled', 'success']) {
      prova({ result, outputs: {} }, true, `lavoro stroncato prima dell'avviso (esito «${result}»)`);
    }
    if (!esiti) continue;
    if (!esiti[j].avviso) { problemi.push(`${P}: manca il passo che apre il feedback`); continue; }
    prova({ result: 'success', outputs: esiti[j].riuscito }, false, 'lavoro finito bene');
    prova({ result: 'skipped', outputs: {} }, false, 'lavoro che non doveva girare');
    const muto = esiti[j].fallito(false);
    if (!muto.tentativi) problemi.push(`${P}: il passo dell'avviso non chiama lo strumento che lo spedisce`);
    for (const result of ['failure', 'success']) prova({ result, outputs: muto.uscite }, true, `avviso non consegnato (esito «${result}»)`);
    if (muto.tentativi && !muto.riepilogo.trim()) problemi.push(`${P}: avviso non consegnato, e il riepilogo della corsa non lo dice`);
    const aperto = esiti[j].fallito(true);
    for (const result of ['failure', 'success']) prova({ result, outputs: aperto.uscite }, false, `feedback aperto (esito «${result}»)`);
  }
  return problemi;
}

// ─── #733: una meta' di piattaforma che fallisce non tace ────────────────────
// `release-mac` e `release-linux` sono `continue-on-error` perche' un guasto su
// Linux non deve togliere l'aggiornamento a chi sta su Windows. Il prezzo era il
// silenzio: per sei giorni nessuno ha saputo che Filo per Linux non c'era.
describe('una meta\' di piattaforma che fallisce apre un feedback', () => {
  for (const [nomeJob, piattaforma] of [['release-mac', 'Mac'], ['release-linux', 'Linux']]) {
    describe(nomeJob, () => {
      const testo = senzaCommenti(job(nomeJob));
      const elenco = passi(testo);
      // Il passo dell'allarme è quello che parte A GUASTO: lo strumento lo
      // nominano anche il passo che lo mette al riparo e il controllo finale.
      const iAllarme = elenco.findIndex((p) => /release-platform-alarm\.mjs/.test(p.corpo) && /if:\s*failure\(\)/.test(p.corpo));

      test('un guasto qui non toglie la release Windows', () => {
        assert.match(testo, /continue-on-error:\s*true/, 'un problema su una piattaforma non deve fermare le altre');
      });

      test('a guasto apre un feedback, con la stessa credenziale del cancello unit', () => {
        assert.ok(iAllarme > 0, 'manca il passo che a guasto apre il feedback: il rosso resterebbe muto');
        const allarme = elenco[iAllarme];
        assert.match(allarme.corpo, /if:\s*failure\(\)/, 'l\'allarme deve partire da QUALSIASI passo rosso, non solo dall\'ultimo');
        assert.match(allarme.corpo, /secrets\.FILO_BUILD_PASSPHRASE/, 'stessa credenziale del cancello unit e della suite rossa');
        assert.match(allarme.corpo, new RegExp(`PIATTAFORMA: ${piattaforma}`), 'il feedback deve nominare la piattaforma');
        assert.match(allarme.corpo, /VERSIONE: \$\{\{ steps\.bersaglio\.outputs\.versione \}\}/, 'e la versione a cui il lavoro si stava attaccando');
        assert.match(allarme.corpo, /github\.run_id/, 'e portare il link all\'esecuzione');
        assert.match(allarme.corpo, /ESITI: \$\{\{ toJSON\(steps\) \}\}/, 'senza gli esiti dei passi non si sa quale si e\' fermato');
        assert.ok(iAllarme === elenco.length - 2, 'l\'allarme sta in fondo, prima del solo riepilogo: piu\' su non vedrebbe i passi dopo di lui');
      });

      test('ogni passo prima dell\'allarme ha un id, e lo script sa dire cosa stava facendo', () => {
        for (const p of elenco.slice(0, iAllarme)) {
          assert.ok(p.id, `il passo «${p.nome}» non ha un id: l'allarme non potrebbe nominarlo`);
          assert.ok(PASSI[p.id], `l'id «${p.id}» manca in PASSI (scripts/release-platform-alarm.mjs): il feedback direbbe solo l'id`);
        }
      });

      test('il controllo finale chiede i file attesi allo script, ed elenca TUTTI quelli mancanti', () => {
        const controllo = elenco.find((p) => p.id === 'controllo');
        assert.ok(controllo, 'manca il controllo "i file sono davvero nella release?"');
        assert.match(controllo.corpo, new RegExp(`release-platform-alarm\\.mjs\"? --attesi ${piattaforma}`),
          'i file attesi si chiedono allo script: qui e nel testo del feedback devono essere gli stessi');
        assert.doesNotMatch(controllo.corpo, /Filo-(Mac|Linux)\./,
          'l\'elenco dei file vive in un posto solo (PIATTAFORME dello script), qui non si ripete');
        assert.match(controllo.corpo, /mancanti=\$\{MANCANTI% \}/, 'i mancanti vanno passati all\'allarme');
        assert.match(controllo.corpo, /if \[ -n "\$MANCANTI" \]/, 'si guardano tutti i file, non si esce al primo che manca');
      });

      // Lo strumento che apre il feedback sta nel codice del progetto, e la
      // copia di lavoro diventa quella della versione a cui ci si attacca.
      test('lo strumento dell\'avviso è al sicuro prima di qualunque passo che possa fallire', () => {
        assert.ok(/actions\/checkout/.test(elenco[0].corpo),
          'il primo passo non preleva il codice: quello che fallisce prima lascia l\'avviso senza lo strumento per partire');
        const riparo = elenco.find((p) => /cp .*release-platform-alarm\.mjs/.test(p.corpo));
        assert.ok(riparo, 'lo strumento dell\'avviso non viene messo al riparo: il prelievo della versione se lo porta via');
        assert.match(riparo.corpo, /runner\.temp/, 'il riparo deve stare fuori dalla copia di lavoro, che il prelievo ripulisce');
        assert.doesNotMatch(elenco[iAllarme].corpo, /node scripts\/release-platform-alarm\.mjs/,
          'l\'avviso usa ancora lo strumento della copia di lavoro: su un tag vecchio non c\'è');
      });
    });
  }

  // L'ultima rete si fa GIRARE (#733.4, #733.6): la condizione del lavoro di rete si valuta con gli esiti di ogni
  // scenario, e il passo dell'avviso si esegue con un invio che fallisce. Letta come forma di una riga restava verde
  // con la rete che guardava solo il Mac, o con un invio che non può fallire seguito da «aperto».
  test('una metà non finita senza feedback fa rossa la corsa, per tutte e due le piattaforme', () => {
    assert.deepEqual(problemiDellaRete(YML), []);
  });

  test('la sentinella della rete diventa rossa se la rete smette di guardare Linux', () => {
    const rete = job('avviso-mancato');
    const soloMac = rete.replace(/needs\.release-linux\./g, 'needs.release-mac.');
    assert.notEqual(soloMac, rete, 'la mutazione «la rete guarda solo il Mac» non si applica più: aggiornala alla rete nuova');
    for (const esegui of haBash ? [false, true] : [false]) {
      assert.ok(problemiDellaRete(YML.replace(rete, () => soloMac), { esegui }).some((x) => /^Linux:/.test(x)),
        'con la rete che guarda solo il Mac la sentinella resta verde: un guasto Linux senza feedback tornerebbe muto');
    }
  });

  test('la sentinella della rete diventa rossa se l\'invio dell\'avviso non può fallire', { skip: !haBash && 'serve bash' }, () => {
    const linux = job('release-linux');
    const sordo = linux.replace(/^( *)if node "\$ALLARME\/release-platform-alarm\.mjs"; then ESITO=aperto; break; fi$/m,
      '$1node "$ALLARME/release-platform-alarm.mjs" || true; ESITO=aperto; break');
    assert.notEqual(sordo, linux, 'la mutazione «invio che non può fallire» non si applica più: aggiornala al passo nuovo');
    assert.ok(problemiDellaRete(YML.replace(linux, () => sordo)).some((x) => /^Linux: avviso non consegnato/.test(x)),
      'con un invio che non può fallire e l\'esito segnato riuscito la sentinella resta verde');
  });
});

// La regola sulla CAUSA, non sulla porta vista: `continue-on-error` su un
// lavoro vuol dire «se questo fallisce, la corsa resta verde». Un lavoro così
// che non apra un feedback è un rosso che nessuno vedrà mai.
test('ogni lavoro che può fallire lasciando la corsa verde apre un feedback', () => {
  for (const testo of [YML, SUITE_YML, IMP_YML]) {
    const jobs = testo.slice(testo.search(/^jobs:\s*$/m));
    const nomi = [...jobs.matchAll(/^ {2}([a-z][\w-]*):\s*$/gm)].map((m) => m[1]);
    // `continue-on-error` del LAVORO sta a quattro spazi; quello di un passo a otto.
    const silenziosi = nomi.filter((n) => /^ {4}continue-on-error:\s*true\s*$/m.test(job(n, testo)));
    for (const n of silenziosi) {
      assert.match(senzaCommenti(job(n, testo)), /-alarm\.mjs/,
        `\`${n}\` è continue-on-error: se fallisce la corsa resta verde, quindi DEVE aprire un feedback`);
    }
  }
  const silenziosiRelease = ['release-mac', 'release-linux'].filter((n) => /^ {4}continue-on-error:\s*true\s*$/m.test(job(n)));
  assert.deepEqual(silenziosiRelease, ['release-mac', 'release-linux'],
    'i due lavori di piattaforma devono restare continue-on-error: un guasto lì non toglie la release Windows');
});

// ─── #733: rimettere i file di una piattaforma su una versione gia' uscita ───
// Il feedback dell'allarme manda a quella strada: qui si legge che c'è ancora.
describe('rimettere i file di una piattaforma su una versione già uscita', () => {
  const avvioAMano = YML.slice(0, YML.search(/^jobs:/m));

  test('si chiede a mano, per Mac o per Linux, dicendo a quale versione', () => {
    for (const voce of ['ripubblica_mac', 'ripubblica_linux', 'ripubblica_versione']) {
      assert.match(avvioAMano, new RegExp(`^ {6}${voce}:$`, 'm'),
        `senza la voce \`${voce}\` non c'è modo di riattaccare i file a una versione già uscita`);
    }
  });

  test('il feedback manda a una casella che esiste davvero', () => {
    for (const piattaforma of ['Mac', 'Linux']) {
      assert.ok(YML.includes(casella(piattaforma)),
        `il feedback dice di spuntare «${casella(piattaforma)}», che nel workflow non si chiama così: chi lo legge la cerca e non la trova`);
    }
  });

  test('non sceglie un commit né pubblica una versione nuova: il codice è quello di una versione già provata', () => {
    assert.match(senzaCommenti(job('scegli')), /if:\s*\$\{\{ !inputs\.ripubblica_mac && !inputs\.ripubblica_linux \}\}/,
      'riallegare un file già costruito non deve passare dalla scelta né dalla pubblicazione Windows');
  });

  for (const [nomeJob, piattaforma] of [['release-mac', 'mac'], ['release-linux', 'linux']]) {
    test(`\`${nomeJob}\` parte anche senza la metà Windows, e si attacca alla versione chiesta`, () => {
      const testo = senzaCommenti(job(nomeJob));
      // Sulla strada a mano la metà Windows non gira: senza `!cancelled()`
      // questo lavoro verrebbe saltato insieme a lei e non ripubblicherebbe niente.
      assert.match(testo, /if:\s*\$\{\{ !cancelled\(\)/, 'saltato insieme alla metà Windows, che a mano non gira');
      assert.match(testo, new RegExp(`inputs\\.ripubblica_${piattaforma}`), 'la casella dell\'avvio a mano non fa partire niente');
      assert.match(testo, /needs\.release\.result == 'success'/,
        'sulla strada automatica si parte solo se la metà Windows è andata bene: attaccarsi a una release che non è uscita apre un feedback per niente');
      assert.match(testo, /avvio a mano senza il numero della versione/, 'senza numero il lavoro deve fermarsi, non indovinare');
      assert.match(testo, /CODICE="\$CHIESTA"/, 'a mano si deve ricostruire il codice della versione a cui ci si attacca');
      assert.match(testo, /tr -d '\[:space:\]'/, 'uno spazio incollato per sbaglio nel numero non deve costare un giro a vuoto');
      assert.match(testo, /CHIESTA="v\$\{CHIESTA\}"/, 'la «v» dimenticata davanti al numero non deve costare un giro a vuoto');
      const passiJob = testo.slice(testo.indexOf('    steps:'));
      const occorrenze = (passiJob.match(/needs\.release\.outputs\.version/g) || []).length;
      assert.equal(occorrenze, 1,
        'la versione del lavoro Windows va letta una volta sola, nel passo che la sceglie: negli altri passi sarebbe vuota sulla strada a mano');
    });
  }
});

// ─── #785: la sezione «Verifica» con commit, corsa e SHA-256 di ogni file ───
// Le regole della sezione stanno in tests/unit/releaseImpronte.test.mjs; qui il posto del passo nei tre lavori.
describe('ogni metà scrive le impronte dei suoi file nella pagina della versione', () => {
  const CORSA = /CORSA: \$\{\{ github\.server_url \}\}\/\$\{\{ github\.repository \}\}\/actions\/runs\/\$\{\{ github\.run_id \}\}[\s\S]*--corsa "\$CORSA"/;
  // I valori arrivano dall'ambiente: scritti nel comando con ${{ }}, una versione battuta a mano diventerebbe codice.
  const SENZA_ESPRESSIONI_NEL_COMANDO = (corpo) => assert.doesNotMatch(corpo.slice(corpo.indexOf('run: |')).replace(/\$\{\{ runner\.temp \}\}/g, ''), /\$\{\{/);

  test('Windows: dopo il controllo della bozza e prima che diventi pubblica, con lo strumento di questa corsa', () => {
    const r = senzaCommenti(job('release'));
    const elenco = passi(r);
    const iControllo = elenco.findIndex((p) => /I file per Windows sono davvero nella bozza/.test(p.nome));
    const iImpronte = elenco.findIndex((p) => /release-impronte\.mjs"? --piattaforma Windows/.test(p.corpo));
    const iPubblica = elenco.findIndex((p) => /gh release edit[^\n]*--draft=false/.test(p.corpo));
    assert.ok(iImpronte > iControllo && iImpronte < iPubblica,
      'le impronte vanno nella bozza dopo il controllo dei file e prima che diventi pubblica: una versione non esce senza «Verifica»');
    const p = elenco[iImpronte].corpo;
    assert.match(p, /if:\s*steps\.check\.outputs\.should_release == 'true'/);
    assert.match(p, /GH_TOKEN:\s*\$\{\{\s*steps\.app\.outputs\.token\s*\|\|\s*secrets\.GITHUB_TOKEN\s*\}\}/, 'la bozza si scrive con il token che l\'ha creata');
    // Il commit provato può essere più vecchio dello script: lo strumento si prende dal commit di questa corsa.
    assert.match(p, /git show "\$\{GITHUB_SHA\}:scripts\/release-impronte\.mjs" > "\$\{RUNNER_TEMP\}\/release-impronte\.mjs"/);
    assert.doesNotMatch(p, /node scripts\/release-impronte\.mjs/, 'lo strumento della copia di lavoro può non esserci');
    assert.match(p, /VERSIONE: \$\{\{ steps\.bump\.outputs\.version \}\}[\s\S]*--versione "\$VERSIONE"/);
    assert.match(p, /COMMIT: \$\{\{ steps\.applica\.outputs\.sha \}\}[\s\S]*--commit "\$COMMIT"/, 'il commit è quello costruito');
    assert.match(p, CORSA);
    SENZA_ESPRESSIONI_NEL_COMANDO(p);
    assert.match(p, /--cartella dist\b/);
  });

  for (const [nomeJob, piattaforma] of [['release-mac', 'Mac'], ['release-linux', 'Linux']]) {
    test(`${nomeJob}: dopo il controllo dei file e prima dell'allarme, con lo strumento al riparo`, () => {
      const testo = senzaCommenti(job(nomeJob));
      const elenco = passi(testo);
      const trovati = elenco.filter((x) => /release-impronte\.mjs"? --piattaforma/.test(x.corpo));
      assert.equal(trovati.length, 1, 'un passo solo scrive le impronte');
      const p = trovati[0];
      assert.equal(p.id, 'impronte', 'l\'allarme deve poter dire che si è fermato lì');
      const i = elenco.indexOf(p);
      assert.ok(i > elenco.findIndex((x) => x.id === 'controllo'), 'le righe si scrivono solo per file che sono davvero nella release');
      assert.ok(i < elenco.findIndex((x) => x.id === 'allarme'), 'un guasto qui deve aprire il feedback');
      assert.match(p.corpo, new RegExp(`--piattaforma ${piattaforma} --cartella dist\\b`));
      assert.match(p.corpo, /node "\$\{\{ runner\.temp \}\}\/strumenti\/release-impronte\.mjs"/, 'su un tag vecchio lo script della copia di lavoro non c\'è');
      assert.match(elenco.find((x) => x.id === 'riparo').corpo, /cp [^\n]*scripts\/release-impronte\.mjs "\$\{\{ runner\.temp \}\}\/strumenti\/"/);
      assert.match(p.corpo, /VERSIONE: \$\{\{ steps\.bersaglio\.outputs\.versione \}\}[\s\S]*--versione "\$VERSIONE"/);
      SENZA_ESPRESSIONI_NEL_COMANDO(p.corpo);
      assert.match(p.corpo, /--commit "\$\(git rev-parse HEAD\)"/, 'il commit è quello che la guardia ha appena controllato');
      assert.match(p.corpo, CORSA);
      assert.match(p.corpo, /--verifica-dopo \d+/, 'Mac e Linux scrivono in parallelo: senza rilettura uno cancella le righe dell\'altro');
      assert.match(p.corpo, /GH_TOKEN:\s*\$\{\{\s*secrets\.GITHUB_TOKEN\s*\}\}/);
    });
  }
});
