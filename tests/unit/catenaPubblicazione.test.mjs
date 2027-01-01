// La catena di pubblicazione non si apre da un ramo (#1073): i segreti stanno nell'ambiente `rilascio`,
// aperto al solo main, e il tag v* lo crea l'app di pubblicazione. La difesa vera la fa GitHub (ambiente,
// regola sui tag): qui si tiene che i workflow onesti non la scavalchino e non si rompano quando si accende.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import yaml from 'js-yaml';
import { valutaCondizione } from '../helpers/azioniGithub.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CARTELLA = resolve(ROOT, '.github', 'workflows');
const WORKFLOW = readdirSync(CARTELLA)
  .filter((f) => /\.ya?ml$/.test(f))
  .map((f) => ({ nome: f, testo: readFileSync(resolve(CARTELLA, f), 'utf8') }));
const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));

const AMBIENTE = 'rilascio';

const senzaCommenti = (s) => s.split(/\r?\n/).filter((r) => !/^\s*#/.test(r)).join('\n');

/** I segreti che un testo nomina, GITHUB_TOKEN escluso; anche quelli passati in blocco (`toJSON(secrets)`, `secrets: inherit`). */
function segreti(testo) {
  const righe = senzaCommenti(testo);
  const nomi = [...righe.matchAll(/secrets\.([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]).filter((n) => n !== 'GITHUB_TOKEN');
  if (/secrets\s*\[|toJSON\(\s*secrets\s*\)|^\s*secrets:\s*inherit\b/m.test(righe)) nomi.push('(tutti)');
  return nomi;
}

function jobs(testo) {
  const righe = testo.split(/\r?\n/);
  const da = righe.findIndex((r) => /^jobs:\s*$/.test(r));
  assert.ok(da >= 0, 'workflow senza `jobs:`');
  const out = [];
  for (let i = da + 1; i < righe.length; i++) {
    const m = /^ {2}([A-Za-z_][\w-]*):\s*$/.exec(righe[i]);
    if (m) out.push({ nome: m[1], righe: [] });
    else if (out.length) out[out.length - 1].righe.push(righe[i]);
  }
  return out.map((j) => ({ nome: j.nome, testo: j.righe.join('\n') }));
}

function ambiente(testoJob) {
  const righe = testoJob.split('\n');
  const i = righe.findIndex((r) => /^ {4}environment:/.test(r));
  if (i < 0) return null;
  const valore = righe[i].replace(/^ {4}environment:\s*/, '').trim();
  const nome = valore || (righe.slice(i + 1).find((r) => /^ {6}name:/.test(r)) || '').replace(/^ {6}name:\s*/, '').trim();
  return nome.replace(/^(['"])(.*)\1$/, '$2');
}

function passi(testoJob) {
  return senzaCommenti(testoJob).split(/\n(?= {6}- )/).filter((p) => /^ {6}- /.test(p));
}

/**
 * I job che nominano un segreto fuori dall'ambiente fisso. Un ambiente condizionale non basta (#1504): dove vale
 * vuoto, cioè su un ramo, il segreto arriva lo stesso, col valore omonimo del repo, a un job che fa girare quel ramo.
 */
function jobSenzaAmbiente(testo) {
  return jobs(testo)
    .map((j) => ({ job: j.nome, segreti: [...new Set(segreti(j.testo))], ambiente: ambiente(j.testo) }))
    .filter((j) => j.segreti.length && j.ambiente !== AMBIENTE);
}

describe('i segreti si leggono solo dentro l\'ambiente rilascio', () => {
  for (const { nome, testo } of WORKFLOW) {
    test(`${nome}: nessun segreto fuori da un job`, () => {
      const prima = testo.split(/^jobs:\s*$/m)[0];
      assert.deepEqual(segreti(prima), [],
        `${nome} legge segreti a livello di workflow: li vedrebbe ogni job, anche quelli senza ambiente`);
    });

    test(`${nome}: ogni job che nomina un segreto dichiara \`environment: ${AMBIENTE}\`, fisso`, () => {
      const scoperti = jobSenzaAmbiente(testo)
        .map((j) => `${j.job} legge ${j.segreti.join(', ')} con l'ambiente ${j.ambiente === null ? 'assente' : `«${j.ambiente}»`}`);
      assert.deepEqual(scoperti, [],
        `in ${nome}, senza \`environment: ${AMBIENTE}\` il segreto arriva col valore omonimo del repo, se c'è, anche alla corsa di un ramo. ` +
        'Il lavoro che legge il segreto sta a parte, nell\'ambiente fisso, con un `if:` che lo salta fuori da main');
    });
  }

  test('la regola riconosce i job che la scavalcano', () => {
    const wf = (corpo) => `on: workflow_dispatch\njobs:\n  lavoro:\n    runs-on: ubuntu-latest\n${corpo}    steps:\n      - name: x\n        env:\n          P: \${{ secrets.FILO_BUILD_PASSPHRASE }}\n        run: true\n`;
    const scoperti = (corpo) => jobSenzaAmbiente(wf(corpo)).map((j) => j.job);
    assert.deepEqual(scoperti(''), ['lavoro'], 'senza ambiente');
    assert.deepEqual(scoperti("    environment: ${{ github.ref == 'refs/heads/main' && 'rilascio' || '' }}\n"), ['lavoro'],
      'l\'ambiente solo su main lascia il segreto del repo alla corsa di un ramo');
    assert.deepEqual(scoperti("    environment:\n      name: ${{ github.ref == 'refs/heads/main' && 'rilascio' || '' }}\n"), ['lavoro']);
    assert.deepEqual(scoperti('    environment: rilascio\n'), []);
    assert.deepEqual(scoperti("    environment: 'rilascio'\n"), []);
    assert.deepEqual(scoperti('    environment:\n      name: rilascio\n'), []);
    const inBlocco = 'on: push\njobs:\n  chiama:\n    uses: ./.github/workflows/altro.yml\n    secrets: inherit\n';
    assert.deepEqual(jobSenzaAmbiente(inBlocco).map((j) => j.job), ['chiama'], '`secrets: inherit` passa tutti i segreti');
  });

  test('le metà della pubblicazione dichiarano l\'ambiente per intero, non solo su main', () => {
    const rel = WORKFLOW.find((w) => w.nome === 'release.yml');
    assert.ok(rel, 'manca release.yml');
    const per = Object.fromEntries(jobs(rel.testo).map((j) => [j.nome, ambiente(j.testo)]));
    for (const n of ['scegli', 'avviso-cancello', 'release', 'release-mac', 'release-linux']) {
      assert.equal(per[n], AMBIENTE, `il job ${n} di release.yml deve stare nell'ambiente ${AMBIENTE}`);
    }
  });
});

// #1139.1: le prove sono codice che nessuna fusione legge per intero. Dove girano possono riscrivere i file che girano
// dopo e leggere quello che il job ha in mano: lì niente segreti, ambiente o scrittura.
// Gli strumenti si riconoscono dal file; i comandi generici solo a inizio comando, perché il testo di un avviso li nomina.
const STRUMENTI_DI_PROVA = /scripts\/(?:unit-con-riprova|run-unit-tests|rossi-sulla-punta|test-importanti)\.mjs/;
const COMANDO_DI_PROVA = new RegExp(String.raw`(?:^|&&|\|\||[;|(\x60!]|\b(?:then|do|else|if|while|until|exec|time)\b|\brun:)\s*` +
  String.raw`(?:[A-Za-z_]\w*=(?:\$\{\{[^}]*\}\}|\S)*\s+)*(?:xvfb-run(?:\s+-\S+)*\s+)?(?:npx\s+)?` +
  String.raw`(?:playwright test|npm (?:run )?test|node --test)\b`, 'm');

/** Le righe di permesso che un job vede: le sue se le dichiara, se no quelle del workflow. */
function permessi(testoWorkflow, testoJob) {
  const blocco = (testo, rientro) => {
    const righe = senzaCommenti(testo).split('\n');
    const i = righe.findIndex((r) => new RegExp(`^ {${rientro}}permissions:`).test(r));
    if (i < 0) return null;
    const fine = righe.slice(i + 1).findIndex((r) => !new RegExp(`^ {${rientro + 2}}\\S`).test(r));
    return [righe[i].replace(/^\s*permissions:/, ''), ...righe.slice(i + 1, fine < 0 ? undefined : i + 1 + fine)]
      .map((r) => r.replace(/\s+#.*$/, '').trim()).filter(Boolean);
  };
  return blocco(testoJob, 4) ?? blocco(testoWorkflow.split(/^jobs:\s*$/m)[0], 0) ?? ['predefinito del repo: write'];
}

function proveScoperte(testo) {
  return jobs(testo).filter((j) => {
    const t = senzaCommenti(j.testo);
    return STRUMENTI_DI_PROVA.test(t) || COMANDO_DI_PROVA.test(t);
  }).flatMap((j) => {
    const problemi = [...new Set(segreti(j.testo))].map((s) => `legge ${s}`);
    if (ambiente(j.testo) !== null) problemi.push(`sta nell'ambiente «${ambiente(j.testo)}»`);
    problemi.push(...permessi(testo, j.testo).filter((p) => /\bwrite\b|write-all/.test(p)).map((p) => `può scrivere (${p})`));
    return problemi.map((x) => `${j.nome} fa girare prove e ${x}`);
  });
}

describe('le prove girano dove non ci sono chiavi né permessi di scrittura', () => {
  for (const { nome, testo } of WORKFLOW) {
    test(`${nome}: chi fa girare prove non ha segreti, ambiente né scrittura`, () => {
      assert.deepEqual(proveScoperte(testo), [],
        `in ${nome} una prova potrebbe riscrivere quello che gira dopo con le chiavi, o leggerle: le prove vanno in un job a parte`);
    });
  }

  test('la regola riconosce le prove accanto alle chiavi, e non il testo di un avviso che le nomina', () => {
    const wf = (cima, lavoro, run) => `on: workflow_dispatch\n${cima}jobs:\n  lavoro:\n    runs-on: windows-latest\n${lavoro}    steps:\n      - name: x\n        run: |\n          ${run}\n`;
    const UNIT = 'node scripts/unit-con-riprova.mjs --registro unit.log';
    const LEGGE = 'permissions:\n  contents: read\n';
    const SCRIVE = 'permissions:\n  contents: write            # pubblicare\n';
    const conta = (...a) => proveScoperte(wf(...a)).length;
    assert.equal(conta(SCRIVE, '    environment: rilascio\n', UNIT), 2, 'ambiente e scrittura ereditata');
    assert.equal(conta('', '', UNIT), 1, 'senza permessi dichiarati vale il predefinito del repo');
    assert.equal(conta('', '    permissions: write-all\n', UNIT), 1);
    assert.equal(conta(LEGGE, '    env:\n      K: ${{ secrets.FILO_BUILD_PASSPHRASE }}\n', UNIT), 1);
    assert.equal(conta(SCRIVE, '    permissions:\n      contents: read\n', UNIT), 0, 'i permessi del job valgono su quelli del workflow');
    for (const comando of ['npm run test:unit', 'if npm test; then echo ok; fi', 'OUT=$(node --test tests/unit/a.test.mjs)',
      'A=1 xvfb-run -a npx playwright test --shard=1/4', 'VERDI="$(node scripts/rossi-sulla-punta.mjs unit.log)"']) {
      assert.equal(conta(LEGGE, '    environment: rilascio\n', comando), 1, `non vista: ${comando}`);
    }
    assert.equal(conta(LEGGE, '    environment: rilascio\n', 'P="Le prove (i cammini, npm run test:importanti) sono rosse"'), 0);
  });

  const rel = WORKFLOW.find((w) => w.nome === 'release.yml').testo;
  const per = Object.fromEntries(jobs(rel).map((j) => [j.nome, senzaCommenti(j.testo)]));
  const condizione = (n) => (per[n].match(/^ {4}if:\s*(.+)$/m) || [])[1] || '';
  const corsa = (result, outputs, cancellata = false) => ({ cancellata, needs: { scegli: { result: 'success', outputs: { sha: 'a'.repeat(40) } }, cancello: { result, outputs } } });

  test('release.yml: si pubblica solo col cancello verde e qualcosa di nuovo', () => {
    assert.match(per.cancello, /unit-con-riprova\.mjs/);
    assert.match(per.release, /^ {4}needs:\s*\[[^\]]*\bcancello\b/m);
    const parte = (...a) => valutaCondizione(condizione('release'), corsa(...a));
    assert.equal(parte('success', { should_release: 'true', unit: 'success' }), true);
    assert.equal(parte('success', { should_release: 'true', unit: 'failure' }), false, 'unit rossi tollerati: si pubblicherebbe');
    assert.equal(parte('failure', { should_release: 'true', unit: 'success' }), false);
    assert.equal(parte('success', { should_release: 'false', unit: 'skipped' }), false, 'niente di nuovo: niente numero di versione');
    assert.equal(parte('skipped', {}), false);
  });

  test('release.yml: il cancello rosso apre il feedback in un job che non installa niente', () => {
    const avvisa = (...a) => valutaCondizione(condizione('avviso-cancello'), corsa(...a));
    assert.equal(avvisa('failure', { unit: 'failure' }), true, 'un cancello rosso senza feedback ferma le pubblicazioni in silenzio');
    assert.equal(avvisa('success', { unit: 'success' }), false);
    assert.equal(avvisa('failure', { unit: 'failure' }, true), false);
    assert.doesNotMatch(per['avviso-cancello'], /npm-ci-ritenta|^\s*(?:run:\s*)?(?:npm|npx|yarn|pnpm)\s/m, 'chi legge la parola d\'ordine non esegue dipendenze');
  });

  test('release.yml: quello che esce dal cancello non entra nei comandi dei job con le chiavi', () => {
    for (const [n, testo] of Object.entries(per).filter(([, t]) => segreti(t).length)) {
      assert.doesNotMatch(testo.slice(testo.search(/^ {4}steps:/m)), /needs\.cancello\.outputs/, `${n}: un'uscita del job delle prove scritta in un comando diventa codice`);
    }
  });
});

test('ogni workflow dichiara i propri permessi: il predefinito del repo può stare su sola lettura', () => {
  for (const { nome, testo } of WORKFLOW) {
    assert.match(testo, /^permissions:/m,
      `${nome} non dichiara \`permissions:\`: con il predefinito del repo su sola lettura perderebbe quello che gli serve`);
  }
});

/** I passi di un workflow letti come li legge Actions: `run` a blocchi, in riga o fra virgolette è la stessa cosa. */
const passiLetti = (testo) => Object.entries(yaml.load(testo).jobs || {})
  .flatMap(([job, j]) => (j.steps || []).map((p) => ({ dove: `${job}, ${p.name || p.id || p.uses || 'passo senza nome'}`, p })));

// La cache è una per tutto il repo: un lavoro che fa girare le prove, senza chiavi, ci scrive ciò che chi pubblica rilegge.
function passiConCache(testo) {
  return passiLetti(testo).filter(({ p }) => /cache|setup-gradle/i.test(p.uses || '')
    || Object.entries(p.with || {}).some(([k, v]) => /cache/i.test(k) && !['', 'false'].includes(String(v ?? '').trim())))
    .map(({ dove }) => dove);
}

// Actions scrive il valore nel testo del comando prima di lanciarlo: `"; altro; "` in una casella diventa un comando.
// Anche passando da `env.`: dentro il comando vale `$NOME`.
function valoriAManoNeiComandi(testo) {
  return passiLetti(testo).filter(({ p }) => [p.run, p.with?.script].some((c) => [...String(c ?? '').matchAll(/\$\{\{([\s\S]*?)\}\}/g)]
    .some(([, e]) => /(?<![\w.-])(inputs|env|github\s*(\.\s*event|\[))(?![\w-])/i.test(e)))).map(({ dove }) => dove);
}

describe('chi pubblica non rilegge una cache, e una casella non diventa un comando (#4074)', () => {
  for (const { nome, testo } of WORKFLOW) {
    test(nome, () => {
      assert.deepEqual(passiConCache(testo), [], 'niente cache di Actions: un altro lavoro può averci scritto');
      assert.deepEqual(valoriAManoNeiComandi(testo), [], 'il valore passa da `env:` e nel comando si scrive "$NOME"');
    });
  }

  test('le due regole riconoscono chi le scavalca', () => {
    const wf = (passo) => `on: push\njobs:\n  lavoro:\n    steps:\n      - ${passo}\n`;
    const cache = (passo) => passiConCache(wf(passo)).length;
    assert.equal(cache('uses: actions/cache@v4'), 1);
    assert.equal(cache('uses: actions/cache/restore@v4'), 1);
    assert.equal(cache('uses: actions/setup-node@v4\n        with: { node-version: 22, cache: npm }'), 1);
    assert.equal(cache('uses: docker/build-push-action@v6\n        with:\n          cache-from: type=gha'), 1);
    assert.equal(cache('uses: actions/setup-node@v5\n        with:\n          package-manager-cache: false'), 0);

    const aMano = (passo) => valoriAManoNeiComandi(wf(passo)).length;
    assert.equal(aMano('run: echo ${{ inputs.versione }}'), 1);
    assert.equal(aMano('run: |\n          set -e\n          echo "${{ github.event.inputs.versione }}"'), 1);
    assert.equal(aMano("run: echo ${{ format('{0}', inputs['versione']) }}"), 1);
    assert.equal(aMano('env: { V: "${{ inputs.versione }}" }\n        run: echo ${{ env.V }}'), 1);
    assert.equal(aMano('uses: actions/github-script@v7\n        with:\n          script: console.log("${{ inputs.versione }}")'), 1);
    assert.equal(aMano('env: { V: "${{ inputs.versione }}" }\n        run: echo "$V" ${{ github.event_name }} ${{ steps.env.outputs.x }}'), 0);
  });
});

describe('chi costruisce la versione non tiene in mano più del necessario (#3779)', () => {
  const rel = WORKFLOW.find((w) => w.nome === 'release.yml').testo;
  const lavori = Object.fromEntries(jobs(rel).map((j) => [j.nome, j.testo]));
  const SCRIVONO = ['release', 'release-linux', 'release-mac'];
  const valore = (p, chiave) => (p.match(new RegExp(`^ {8}${chiave}:\\s*(.*)$`, 'm')) || [])[1];
  const comando = (p) => p.slice(p.search(/^ {8}run:/m));
  const idDi = (n) => passi(lavori[n]).map((p) => valore(p, 'id') || '');

  test('il token non resta sul disco dopo un checkout, e scrive solo dove si caricano i file', () => {
    const checkout = Object.values(lavori).flatMap(passi).filter((p) => /uses:\s*actions\/checkout@/.test(p));
    assert.ok(checkout.length >= 6);
    for (const p of checkout) assert.match(p, /^ {10}persist-credentials: false$/m, p);
    assert.match(senzaCommenti(rel.split(/^jobs:/m)[0]), /^permissions:\n {2}contents: read\s*$/m);
    const scrivono = Object.entries(lavori).filter(([, t]) => /^ {6}contents: write\s*$/m.test(senzaCommenti(t))).map(([n]) => n);
    assert.deepEqual(scrivono.sort(), SCRIVONO);
  });

  test('ogni azione che gira nell\'ambiente rilascio è fissata a un commit intero, con la versione accanto', () => {
    const usate = WORKFLOW.flatMap((w) => jobs(w.testo).filter((j) => ambiente(j.testo) === AMBIENTE)
      .flatMap((j) => [...senzaCommenti(j.testo).matchAll(/uses:\s*(.*)$/gm)].map((m) => `${w.nome}, ${j.nome}: ${m[1]}`)));
    assert.ok(usate.length >= 20, 'non trovo più le azioni');
    assert.deepEqual(usate.filter((u) => !/: [\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/.test(u)), [],
      'un tag come @v4 si sposta: chi lo sposta gira accanto ai segreti del rilascio');
  });

  test('a ogni scelta si guarda se Electron è indietro, e un errore del controllo non ferma la scelta', () => {
    const ps = passi(lavori.scegli);
    const i = ps.findIndex((p) => /node scripts\/motore-ultima-patch\.mjs \|\| echo "::warning::/.test(p));
    assert.ok(i >= 0, 'nessuno lancia il controllo: Electron resta indietro in silenzio');
    assert.ok(i < ps.findIndex((p) => /ultima-suite-verde\.mjs/.test(p)), 'la scelta può fermare il lavoro prima');
    assert.match(ps[i], /FILO_BUILD_PASSPHRASE:\s*\$\{\{\s*secrets\.FILO_BUILD_PASSPHRASE\s*\}\}/);
  });

  // La prima impronta registrata accende il controllo per tutti: una piattaforma senza il passo non aggiornerebbe più.
  test('Windows registra le impronte subito dopo la pubblicazione, senza fermare il lavoro ma avvisando', () => {
    const ps = passi(lavori.release);
    const i = ps.findIndex((p) => valore(p, 'id') === 'ancora');
    assert.ok(i > 0, 'nessun passo registra le impronte');
    assert.match(ps[i - 1], /gh release edit[^\n]*--draft=false/, 'il server rifiuta le bozze');
    assert.match(ps[i], /git show "\$\{GITHUB_SHA\}:scripts\/release-ancora\.mjs"/);
    assert.match(ps[i], /release-ancora\.mjs" --piattaforma Windows --cartella dist --versione "\$VERSIONE"/);
    assert.match(ps[i], /FILO_BUILD_PASSPHRASE:/);
    assert.equal(valore(ps[i], 'continue-on-error'), 'true', 'con Windows rosso Mac e Linux non partono');
    assert.match(valore(ps[i + 1], 'if'), /steps\.ancora\.outcome == 'failure'/);
    assert.match(ps[i + 1], /release-platform-alarm\.mjs"/);
    assert.equal(valore(ps[i + 1], 'continue-on-error'), 'true');
    assert.doesNotMatch(ps[i + 1], /toJSON\(\s*steps/, 'negli esiti c\'è il token dell\'app di pubblicazione');
  });

  for (const [n, piattaforma] of [['release-mac', 'Mac'], ['release-linux', 'Linux']]) {
    test(`${n}: registra le impronte dopo la pagina e prima dell'avviso, anche se la pagina non si è scritta`, () => {
      const ids = idDi(n);
      const i = ids.indexOf('ancora');
      assert.equal(ids[i - 1], 'impronte');
      assert.equal(ids[i + 1], 'allarme');
      const p = passi(lavori[n])[i];
      assert.match(p, new RegExp(`strumenti/release-ancora\\.mjs" --piattaforma ${piattaforma} --cartella dist --versione "\\$VERSIONE"`));
      assert.match(p, /FILO_BUILD_PASSPHRASE:/);
      assert.equal(valore(p, 'if'), "${{ !cancelled() && steps.controllo.outcome == 'success' }}");
      assert.match(passi(lavori[n])[ids.indexOf('riparo')], /cp [^\n]*scripts\/release-ancora\.mjs[^\n]*strumenti\//);
    });

    test(`${n}: la versione da costruire si controlla prima di scaricarla e di installare, e non entra mai in un comando`, () => {
      const ids = idDi(n);
      const ps = passi(lavori[n]);
      const b = ids.indexOf('bersaglio');
      assert.match(ps[b], /run: node scripts\/release-bersaglio\.mjs$/m, 'le regole: tests/unit/releaseBersaglio.test.mjs');
      assert.match(ps[b], new RegExp(`PIATTAFORMA: ${piattaforma}$`, 'm'));
      assert.ok(b < ids.indexOf('checkout') && b < ids.indexOf('dipendenze'));
      assert.match(ps[ids.indexOf('strumento')], /fetch-depth: 0/, 'senza storia e tag il controllo non trova la versione');
      assert.match(ps[ids.indexOf('checkout')], /ref: \$\{\{ steps\.bersaglio\.outputs\.codice \}\}/);
      for (const p of ps.filter((x) => /^ {8}run:/m.test(x))) {
        assert.doesNotMatch(comando(p), /\$\{\{\s*(steps\.bersaglio|inputs)\./, 'il testo della casella diventerebbe un comando');
      }
    });
  }
});

// Il server ferma finché l'owner non dice sì una modifica a `scripts/release-*.mjs`, `scripts/build-alarm.mjs` e
// `scripts/lib/` (gates.js di filo-security): un comando con un altro nome cambierebbe senza di lui.
test('chi vede la chiave Android, o gira coi segreti della sua pubblicazione, ha un nome protetto', () => {
  const PROTETTI = /^scripts\/(release-[^/]+\.mjs|build-alarm\.mjs|lib\/.+)$/;
  const android = WORKFLOW.find((w) => w.nome === 'android.yml');
  const comandi = jobs(android.testo).filter((j) => segreti(j.testo).length)
    .flatMap((j) => [...senzaCommenti(j.testo).matchAll(/scripts\/[\w./-]+/g)].map((m) => m[0]));
  assert.ok(comandi.length >= 2, 'nel workflow non trovo più i comandi');
  assert.deepEqual([...comandi, pkg.scripts['android:chiave'].match(/scripts\/\S+/)[0]].filter((c) => !PROTETTI.test(c)), []);
});

describe('il tag lo crea l\'app di pubblicazione, quando c\'è', () => {
  const rel = WORKFLOW.find((w) => w.nome === 'release.yml');
  const win = jobs(rel.testo).find((j) => j.nome === 'release');
  const ps = passi(win.testo);
  const conia = (p) => /uses:\s*actions\/create-github-app-token@/.test(p);
  const iApp = ps.findIndex(conia);
  const iPubblica = ps.findIndex((p) => /gh release edit[^\n]*--draft=false/.test(p));
  const iBuild = ps.findIndex((p) => /run:\s*npm run release\s*$/m.test(p));
  const iNumero = ps.findIndex((p) => /scripts\/release-bump\.mjs/.test(p));
  // Chi crea un tag, e il passo che lo crea: `v*` per il PC, `android` per il telefono.
  const CREANO_IL_TAG = { 'release.yml: release': /gh release edit[^\n]*--draft=false/, 'android.yml: pubblica': /scripts\/release-android\.mjs pubblica/ };
  const COL_FALLBACK = /GH_TOKEN:\s*\$\{\{\s*steps\.app\.outputs\.token\s*\|\|\s*secrets\.GITHUB_TOKEN\s*\}\}/;
  // I nomi che la guida fa creare all'owner nell'ambiente: con un altro nome il passo si salta muto e il tag
  // lo crea il GITHUB_TOKEN (#1406). Si cambia il codice, non la sua configurazione.
  const APP_ID = 'FILO_PUBLISH_APP_ID';
  const APP_KEY = 'FILO_PUBLISH_APP_KEY';
  const NOMI_GUIDA = `l'app si legge da vars.${APP_ID} e secrets.${APP_KEY}, i nomi configurati nell'ambiente`;

  test('ogni lavoro che crea un tag conia il token dell\'app coi nomi della guida, solo se la variabile c\'è, e poi lo usa', () => {
    const tutti = WORKFLOW.flatMap((w) => jobs(w.testo).map((j) => ({ chi: `${w.nome}: ${j.nome}`, suoi: passi(j.testo) })));
    assert.deepEqual(tutti.filter((j) => j.suoi.some(conia)).map((j) => j.chi).sort(), Object.keys(CREANO_IL_TAG).sort());
    for (const { chi, suoi } of tutti.filter((j) => CREANO_IL_TAG[j.chi])) {
      const i = suoi.findIndex(conia);
      assert.match(suoi[i], /^\s*id:\s*app\s*$/m, chi);
      assert.match(suoi[i], new RegExp(`^\\s*if:[^\\n]*vars\\.${APP_ID} != ''`, 'm'),
        `${chi}: senza la condizione sulla variabile il passo fallisce finché l'app non esiste, e non esce più niente`);
      assert.match(suoi[i], new RegExp(`app-id:\\s*\\$\\{\\{\\s*vars\\.${APP_ID}\\s*\\}\\}`), `${chi}: ${NOMI_GUIDA}`);
      assert.match(suoi[i], new RegExp(`private-key:\\s*\\$\\{\\{\\s*secrets\\.${APP_KEY}\\s*\\}\\}`), `${chi}: ${NOMI_GUIDA}`);
      const crea = suoi.findIndex((p) => CREANO_IL_TAG[chi].test(p));
      assert.ok(crea > i, `${chi}: il passo che crea il tag deve venire dopo il token`);
      assert.match(suoi[crea], COL_FALLBACK, `${chi}: il tag nasce senza il token dell'app`);
    }
  });

  test('il token si conia prima del numero di versione', () => {
    assert.ok(iApp >= 0 && iNumero > iApp && iBuild > iNumero,
      'il token va coniato prima del numero di versione: un\'app configurata male non deve consumarne uno');
  });

  test('build, controllo e pubblicazione usano il token dell\'app, e senza app il GITHUB_TOKEN', () => {
    assert.ok(iPubblica > iApp, 'il passo che rende pubblica la bozza (e crea il tag) deve venire dopo il token');
    for (const i of [iBuild, iPubblica]) assert.match(ps[i], COL_FALLBACK, `passo senza il token dell'app:\n${ps[i].split('\n')[0]}`);
    const controllo = ps.find((p) => /I file per Windows sono davvero nella bozza/.test(p));
    assert.match(controllo, COL_FALLBACK, 'una bozza si legge con lo stesso token che l\'ha creata');
  });

  test('nessun altro passo crea tag v* fuori dall\'app', () => {
    for (const { nome, testo } of WORKFLOW) {
      const righe = senzaCommenti(testo);
      assert.doesNotMatch(righe, /git tag\s+v|git push[^\n]*--tags|git push[^\n]*refs\/tags|gh release create/,
        `${nome} crea un tag a mano: la regola sui tag lo respingerebbe, e il tag v* deve nascere dall'app`);
    }
  });
});

// Senza firma electron-updater controlla solo lo sha512 del latest.yml, che sta nella release stessa: il nome
// dell'editore, quando la firma arriva (#887), è ciò che gli fa verificare anche chi ha firmato l'installer.
const CHIAVI_FIRMA = ['certificateFile', 'certificateSubjectName', 'certificateSha1', 'azureSignOptions', 'sign'];

function firmaAccesa(win, testoJobWindows) {
  if (CHIAVI_FIRMA.some((k) => win?.[k])) return true;
  if (win?.signtoolOptions && Object.keys(win.signtoolOptions).some((k) => k !== 'publisherName')) return true;
  const righe = senzaCommenti(testoJobWindows);
  if (/\b(WIN_)?CSC_LINK\b|\bAZURE_(TENANT|CLIENT)_ID\b/.test(righe)) return true;
  return !/CSC_IDENTITY_AUTO_DISCOVERY:\s*["']?false/.test(righe);
}

function editoreDichiarato(win) {
  const pieno = (v) => (Array.isArray(v) ? v.some((x) => String(x).trim()) : !!String(v ?? '').trim());
  return pieno(win?.signtoolOptions?.publisherName) || pieno(win?.publisherName) || pieno(win?.azureSignOptions?.publisherName);
}

describe('quando l\'installer per Windows si firma, l\'editore è dichiarato', () => {
  const NON_FIRMA = '        env:\n          CSC_IDENTITY_AUTO_DISCOVERY: "false"\n';

  test('il riconoscimento della firma regge i casi tipici', () => {
    assert.equal(firmaAccesa({ target: 'nsis' }, NON_FIRMA), false);
    assert.equal(firmaAccesa({ signtoolOptions: { publisherName: 'X' } }, NON_FIRMA), false);
    assert.equal(firmaAccesa({ certificateSubjectName: 'X' }, NON_FIRMA), true);
    assert.equal(firmaAccesa({ signtoolOptions: { certificateSha1: 'ab' } }, NON_FIRMA), true);
    assert.equal(firmaAccesa({ azureSignOptions: { endpoint: 'e' } }, NON_FIRMA), true);
    assert.equal(firmaAccesa({}, '          WIN_CSC_LINK: ${{ secrets.X }}\n' + NON_FIRMA), true);
    assert.equal(firmaAccesa({}, '        run: npm run release\n'), true, 'senza lo spegnimento della ricerca il certificato si cerca');
    assert.equal(editoreDichiarato({ signtoolOptions: { publisherName: ['Filo'] } }), true);
    assert.equal(editoreDichiarato({ signtoolOptions: { publisherName: '  ' } }), false);
    assert.equal(editoreDichiarato({ azureSignOptions: { publisherName: 'Filo' } }), true);
  });

  test('package.json e release.yml: firma accesa → publisherName presente', () => {
    const rel = WORKFLOW.find((w) => w.nome === 'release.yml');
    const win = jobs(rel.testo).find((j) => j.nome === 'release');
    if (!firmaAccesa(pkg.build?.win, win.testo)) return;
    assert.ok(editoreDichiarato(pkg.build.win),
      'la build per Windows si firma ma build.win.signtoolOptions.publisherName (o azureSignOptions.publisherName) è vuoto: ' +
      'l\'aggiornamento automatico non controllerebbe chi ha firmato il pacchetto scaricato');
  });
});
