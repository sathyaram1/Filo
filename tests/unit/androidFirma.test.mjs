// La firma dell'app Android (#3577): si crea senza Java, si rilegge, e un comando solo la mette al sicuro e su GitHub senza
// mai farne una seconda, che bloccherebbe gli aggiornamenti di chi ha già l'app.

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { X509Certificate } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AMBIENTE, SEGRETO, creaFirma, leggiFirma } from '../../scripts/lib/android-firma.mjs';
import { SCHEDA, SCHEDA_IN_ARRIVO, TAG } from '../../scripts/lib/android-rilascio.mjs';
import { esegui, firmaPubblicata } from '../../scripts/release-android-chiave.mjs';
import { GitHubFinto, REPO } from '../helpers/githubRelease.mjs';
import { cartellaTemporanea, togliCartella } from '../helpers/percorsi.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const BIT = 2048; // la vera è da 4096: qui conta il giro, non la robustezza
const casa = cartellaTemporanea('filo-chiave-');
after(() => togliCartella(casa));
let n = 0;
const posto = () => { const d = join(casa, `posto ${n += 1}`); mkdirSync(d); return d; };

describe('la firma', () => {
  test('certificato valido, firmato da sé, che scade nel 2100', () => {
    const testo = creaFirma({ bit: BIT, adesso: new Date('2026-12-23T10:00:00Z') });
    const c = new X509Certificate(testo.slice(testo.indexOf('-----BEGIN CERTIFICATE')));
    assert.equal(c.subject, 'CN=Filo');
    assert.ok(c.verify(c.publicKey), 'la firma del certificato non torna');
    assert.equal(new Date(c.validFrom).toISOString(), '2026-12-22T10:00:00.000Z');
    assert.equal(new Date(c.validTo).getUTCFullYear(), 2100);
    assert.equal(leggiFirma(testo).impronta, c.fingerprint256.replaceAll(':', '').toLowerCase());
  });

  test('si rilegge anche coi fine riga di Windows; due firme sono diverse', () => {
    const una = creaFirma({ bit: BIT });
    assert.equal(leggiFirma(una.replaceAll('\n', '\r\n')).impronta, leggiFirma(una).impronta);
    assert.notEqual(leggiFirma(creaFirma({ bit: BIT })).impronta, leggiFirma(una).impronta);
  });

  test('un testo monco, rovinato o con due pezzi di firme diverse si rifiuta', () => {
    const [una, altra] = [creaFirma({ bit: BIT }), creaFirma({ bit: BIT })];
    const [chiave, certificato] = una.split(/(?=-----BEGIN CERTIFICATE)/);
    for (const t of ['', undefined, 'ciao', chiave, certificato]) assert.throws(() => leggiFirma(t), /mancano la chiave o il certificato/);
    assert.throws(() => leggiFirma(una.replace(/\n[A-Za-z0-9+/]{64}\n/, '\n')), /rovinata|non vanno insieme/);
    assert.throws(() => leggiFirma(chiave + altra.split(/(?=-----BEGIN CERTIFICATE)/)[1]), /non vanno insieme/);
  });
});

/** GitHub CLI finta: tiene i segreti e registra i comandi. */
function ghFinta({ segreti = {}, manca = false, rifiuta = '' } = {}) {
  const chiamate = [];
  const gh = (args, ingresso = '') => {
    chiamate.push(args.join(' '));
    if (manca) return { manca, ok: false, uscita: '', errore: '' };
    if (rifiuta && args.join(' ').startsWith(rifiuta)) return { ok: false, uscita: '', errore: 'HTTP 403' };
    if (args[1] === 'list') return { ok: true, uscita: JSON.stringify(Object.keys(segreti).map((name) => ({ name }))), errore: '' };
    if (args[1] === 'set') { assert.deepEqual(args.slice(3, 5), ['--env', AMBIENTE]); segreti[args[2]] = ingresso; }
    return { ok: true, uscita: '', errore: '' };
  };
  return { gh, segreti, chiamate };
}
const MAI = async () => '';
const con = (g, extra = {}) => { const righe = []; return { righe, opzioni: { gh: g.gh, pubblicata: MAI, log: (r) => righe.push(r), bit: BIT, ...extra } }; };

describe('npm run android:chiave', () => {
  test('crea la chiave, ne lascia la copia dove si è detto, la mette su GitHub e fa partire la prima versione', async () => {
    const g = ghFinta(); const dove = posto(); const { opzioni, righe } = con(g);
    const { file } = await esegui([dove], opzioni);
    const copia = readFileSync(file, 'utf8');
    assert.equal(dirname(file), dove);
    assert.equal(g.segreti[SEGRETO], copia, 'la copia e il segreto sono la stessa chiave');
    leggiFirma(copia);
    if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o077, 0, 'la legge solo chi l\'ha creata');
    assert.ok(g.chiamate.some((c) => c.startsWith('workflow run android.yml')));
    assert.ok(!righe.join('\n').includes('PRIVATE KEY'), 'la chiave è finita sullo schermo');
  });

  test('non ne fa mai una seconda: segreto già su GitHub, app già uscita, copia già lì, rete spenta', async () => {
    const dove = posto();
    await assert.rejects(esegui([dove], con(ghFinta({ segreti: { [SEGRETO]: 'x' } })).opzioni), /c'è già su GitHub/);
    await assert.rejects(esegui([dove], con(ghFinta(), { pubblicata: async () => 'a'.repeat(64) }).opzioni), /già uscita con una chiave/);
    await assert.rejects(esegui([dove], con(ghFinta(), { pubblicata: async () => { throw new Error('offline'); } }).opzioni), /offline[\s\S]*non tocco niente/);
    await assert.rejects(esegui([dove], con(ghFinta({ rifiuta: 'secret list' })).opzioni), /gh auth login/);
    assert.deepEqual(readdirSync(dove), [], 'ha scritto una chiave prima di fermarsi');
    await esegui([dove], con(ghFinta()).opzioni);
    await assert.rejects(esegui([dove], con(ghFinta()).opzioni), /c'è già una chiave/);
  });

  test('la rimette da una copia, e rifiuta quella sbagliata', async () => {
    const buona = creaFirma({ bit: BIT }); const g = ghFinta();
    const file = join(posto(), 'copia.pem');
    writeFileSync(file, buona);
    const pubblicata = async () => leggiFirma(buona).impronta;
    await esegui(['--da', file], con(g, { pubblicata }).opzioni);
    assert.equal(g.segreti[SEGRETO], buona);
    writeFileSync(file, creaFirma({ bit: BIT }));
    await assert.rejects(esegui(['--da', file], con(g, { pubblicata }).opzioni), /Non è|non è la chiave/);
    assert.equal(g.segreti[SEGRETO], buona, 'il segreto buono è stato coperto');
    writeFileSync(file, 'niente');
    await assert.rejects(esegui(['--da', file], con(g).opzioni), /mancano la chiave/);
    await assert.rejects(esegui(['--da', `${file}.no`], con(g).opzioni), /Non trovo/);
  });

  test('senza GitHub CLI, o se GitHub la rifiuta, la copia c\'è e si dice come metterla a mano e far uscire la versione', async () => {
    // Mettendola il comando la versione parte; a mano no, e chi non lo sa aspetta la prossima modifica dell'app.
    const passi = (file) => [SEGRETO, AMBIENTE, file, 'Environment secrets', 'actions/workflows/android.yml', '«Run workflow»', `releases/tag/${TAG}`];
    const senza = con(ghFinta({ manca: true }));
    const { file, suGitHub } = await esegui([posto()], senza.opzioni);
    assert.equal(suGitHub, false);
    leggiFirma(readFileSync(file, 'utf8'));
    for (const pezzo of passi(file)) assert.ok(senza.righe.join('\n').includes(pezzo), pezzo);
    const dove = posto();
    const no = await esegui([dove], con(ghFinta({ rifiuta: 'secret set' })).opzioni).then(() => assert.fail('GitHub ha rifiutato la chiave'), (e) => e.message);
    assert.match(no, /non ha preso la chiave/);
    assert.equal(readdirSync(dove).length, 1);
    for (const pezzo of passi(join(dove, readdirSync(dove)[0]))) assert.ok(no.includes(pezzo), pezzo);
  });

  test('mai nella cartella di Filo, da qualunque copia parta il comando e con qualunque nome ci si arrivi', async () => {
    const filo = posto();
    const git = (...a) => execFileSync('git', ['-c', 'user.name=p', '-c', 'user.email=p@p', ...a], { cwd: filo, stdio: 'pipe' });
    const docs = join(filo, 'docs');
    mkdirSync(docs);
    copyFileSync(join(ROOT, 'package.json'), join(filo, 'package.json'));
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'uno');
    const copia = join(posto(), 'copia');
    git('worktree', 'add', '-q', copia, '-b', 'claude/a');
    const link = join(posto(), 'chiavi');
    symlinkSync(docs, link, 'junction');
    for (const [dove, radice] of [[docs, filo], [docs, copia], [copia, filo], [link, filo], [link, copia]]) {
      await assert.rejects(esegui([dove], con(ghFinta(), { radice }).opzioni), /mai nella cartella di Filo/, `${dove} da ${radice}`);
    }
    assert.deepEqual([readdirSync(docs), readdirSync(copia).filter((f) => f.endsWith('.pem'))], [[], []]);
    const g = ghFinta();
    writeFileSync(join(docs, 'copia.pem'), creaFirma({ bit: BIT }));
    await assert.rejects(esegui(['--da', join(link, 'copia.pem')], con(g, { radice: copia }).opzioni), /mai nella cartella di Filo/);
    assert.deepEqual(g.segreti, {});
  });

  test('un argomento sbagliato spiega l\'uso', async () => {
    for (const dove of [ROOT, join(ROOT, 'docs')]) await assert.rejects(esegui([dove], con(ghFinta()).opzioni), /mai nella cartella di Filo/);
    await assert.rejects(esegui([join(casa, 'non c\'è')], con(ghFinta()).opzioni), /creala/);
    for (const argv of [[], ['--da'], ['--boh'], ['a', 'b']]) await assert.rejects(esegui(argv, con(ghFinta()).opzioni), /^Error: Uso:/);
  });

});

describe('la firma pubblicata è quella che vede chi pubblica', () => {
  const FIRMA = 'd'.repeat(64);
  const SUA = JSON.stringify({ versione: 5, file: 'Filo-5.apk', sha256: 'c'.repeat(64), firma: FIRMA });
  const subito = async () => {};
  const con5 = (allegati) => { const gh = new GitHubFinto(); gh.aggiungi({ tag: TAG, allegati, prerelease: true }); return gh; };
  const vista = (gh) => firmaPubblicata(REPO, gh.fetch, subito);

  test('nessuna se la release non c\'è; mai «nessuna» quando non si è potuto leggere', async () => {
    assert.equal(await vista(new GitHubFinto()), '');
    assert.equal(await vista(con5({ 'Filo-5.apk': 'x', [SCHEDA]: SUA })), FIRMA);
    await assert.rejects(firmaPubblicata(REPO, async () => new Response('', { status: 503 }), subito), /503/);
    await assert.rejects(firmaPubblicata(REPO, async () => { throw new Error('offline'); }, subito), /offline/);
    await assert.rejects(vista(con5({ [SCHEDA]: '<html>' })), /non si legge/);
  });

  test('una pubblicazione ferma a metà, o la scheda tolta a mano, non fanno passare un\'altra chiave', async () => {
    const buona = creaFirma({ bit: BIT });
    const inArrivo = con5({ 'Filo-5.apk': 'x', [SCHEDA_IN_ARRIVO]: SUA.replace(FIRMA, leggiFirma(buona).impronta) });
    const senzaScheda = con5({ 'Filo-5.apk': 'x' });
    const file = join(posto(), 'copia.pem');
    writeFileSync(file, creaFirma({ bit: BIT }));
    for (const [gh, no] of [[inArrivo, /non è la chiave/], [senzaScheda, /non la sua scheda[\s\S]*non tocco niente/]]) {
      const g = ghFinta();
      await assert.rejects(esegui(['--da', file], con(g, { pubblicata: () => vista(gh) }).opzioni), no);
      assert.deepEqual(g.segreti, {}, 'il segreto buono è stato coperto');
      // Senza GitHub CLI il segreto non si vede: a fermare la seconda chiave resta solo ciò che è uscito.
      const dove = posto();
      await assert.rejects(esegui([dove], con(ghFinta({ manca: true }), { pubblicata: () => vista(gh) }).opzioni));
      assert.deepEqual(readdirSync(dove), []);
    }
    writeFileSync(file, buona);
    const g = ghFinta();
    await esegui(['--da', file], con(g, { pubblicata: () => vista(inArrivo) }).opzioni);
    assert.equal(g.segreti[SEGRETO], buona);
  });
});
