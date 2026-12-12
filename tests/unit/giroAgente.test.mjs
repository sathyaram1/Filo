// Gli agenti del giro di lettura (#3042) leggono testo non fidato: partono senza credenziali di Filo, con soli strumenti
// di lettura, senza permessi automatici e nella cartella temporanea del giro. Più la lettura dei blocchi che scrivono.

import '../helpers/senzaSessione.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cartellaTemporanea, fuoriDa, togliCartella } from '../helpers/percorsi.mjs';
import { ENV_FILE as ENV_BIGLIETTO } from '../../scripts/lib/biglietto-locale.mjs';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '..', '..');
const G = await import('../../scripts/giro-lettura.mjs');
const A = await import('../../scripts/lib/giro-agente.mjs');

// L'ambiente di chi lancia nel compito: biglietto, chiavi e token che l'agente non deve vedere, più l'accesso a Claude.
const ENV_DI_CHI_LANCIA = {
  PATH: '/usr/bin', HOME: '/home/x', HTTPS_PROXY: 'http://proxy:1', NODE_EXTRA_CA_CERTS: '/ca.pem', CLAUDE_CODE_OAUTH_TOKEN: 'accesso-claude',
  FILO_ROUTINE_TICKET: 'biglietto-del-compito', [ENV_BIGLIETTO]: '/tmp/biglietto.json', FILO_MANUTENTORE_KEY: 'chiave-manutentore',
  FILO_ADMIN_REFRESH_TOKEN: 'token-owner', GH_TOKEN: 'gh', GITHUB_TOKEN: 'gh2', FILO_ROUTINE: '1', CLAUDECODE: '1', GOOGLE_APPLICATION_CREDENTIALS: '/sa.json',
};
const CREDENZIALI = ['FILO_ROUTINE_TICKET', ENV_BIGLIETTO, 'FILO_MANUTENTORE_KEY', 'FILO_ADMIN_REFRESH_TOKEN', 'GH_TOKEN', 'GITHUB_TOKEN', 'GOOGLE_APPLICATION_CREDENTIALS'];

const candidati = [
  { numero: '3000', nato: '2026-10-01', giorni: 40, controllo: true, volte: 0, rimandi: 0, ultimaLettura: null, conScheda: false },
  { numero: '3001', nato: '2026-12-01', giorni: 10, controllo: false, volte: 0, rimandi: 0, ultimaLettura: null, conScheda: false },
];
const prepara = { ok: true, config: { tetto: 200, maxFila: 20, controlloDopoGiorni: 30 }, conteggi: {}, fusioniAlGiorno: 1, posti: 10, candidati };

test('Opus e Haiku partono senza credenziali di Filo, coi soli strumenti di lettura, senza permessi automatici, nella cartella del giro', async () => {
  const dir = cartellaTemporanea('giro-agente-');
  const lanci = [];
  const esegui = async (bin, args, o = {}) => {
    lanci.push({ args, cwd: o.cwd, env: o.env });
    if (args[0] === 'auth') return { code: 0, stdout: '{"loggedIn":true}', stderr: '' };
    return { code: 0, stderr: '', stdout: JSON.stringify({ type: 'result', is_error: false, result: '3000: ancora_valido', total_cost_usd: 0 }) };
  };
  const lancio = { trovaClaude: () => '/finto/claude', accessoDaStatus: (s) => JSON.parse(s).loggedIn === true, SENZA_ACCESSO: 'no',
    esegui, leggiUscitaClaude: (s) => { const j = JSON.parse(s.trim().split('\n').pop()); return { ok: !j.is_error, testo: j.result }; } };
  const [l, e] = [console.log, console.error];
  console.log = () => {};
  console.error = () => {};
  try {
    const cartella = join(dir, 'g');
    await G.giro(['--solo-lettura', '--cartella', cartella], { chiama: async () => prepara, lancio, env: ENV_DI_CHI_LANCIA });
    const agenti = lanci.filter((x) => x.args[0] !== 'auth');
    assert.deepEqual(agenti.map((x) => x.args[x.args.indexOf('--model') + 1]).sort(), ['haiku', 'opus'], 'Haiku solo per il vecchio, poi Opus');
    for (const x of lanci) {
      for (const k of CREDENZIALI) assert.equal(k in x.env, false, `${k} arriva all'agente`);
      assert.equal(x.env.CLAUDE_CODE_OAUTH_TOKEN, 'accesso-claude', 'l\'accesso a Claude sì, o non parte');
      assert.equal(x.env.HTTPS_PROXY, 'http://proxy:1');
      assert.equal(x.cwd, cartella, 'lavora nella cartella del giro');
      assert.ok(fuoriDa(ROOT, x.cwd), 'fuori dal repo');
    }
    for (const x of agenti) {
      const v = (f) => x.args[x.args.indexOf(f) + 1];
      assert.equal(v('--tools'), 'Read,Grep,Glob', 'solo strumenti di lettura');
      assert.equal(v('--allowedTools'), 'Read,Grep,Glob');
      for (const t of ['Bash', 'Write', 'Edit', 'WebFetch', 'Agent']) assert.ok(v('--disallowedTools').split(',').includes(t), t);
      assert.equal(v('--permission-mode'), 'dontAsk');
      assert.ok(x.args.includes('--restricted'), 'file confinati alla cartella, impostazioni dell\'utente ignorate');
      assert.ok(!x.args.includes('--add-dir'), 'nessuna cartella in più: il clone col marcatore del biglietto resta fuori');
      assert.ok(!x.args.some((a) => /bypassPermissions|^auto$|dangerously/.test(a)));
    }
  } finally { console.log = l; console.error = e; togliCartella(dir); }
});

test('l\'ambiente dell\'agente si costruisce per elenco: una credenziale nuova resta fuori da sé', () => {
  const env = A.envAgente({ ...ENV_DI_CHI_LANCIA, FILO_CHIAVE_DI_DOMANI: 'x', OPENROUTER_API_KEY: 'y', http_proxy: 'http://p' });
  assert.deepEqual(Object.keys(env).sort(), ['CLAUDE_CODE_OAUTH_TOKEN', 'HOME', 'HTTPS_PROXY', 'NODE_EXTRA_CA_CERTS', 'PATH', 'http_proxy']);
});

test('i blocchi scritti parlando: l\'ultimo per numero vale, un blocco storto vale null, i sotto-agenti non contano', () => {
  const msg = (text, parent = null) => JSON.stringify({ type: 'assistant', parent_tool_use_id: parent, message: { content: [{ type: 'text', text }] } });
  const stdout = [
    msg('```scheda 812\n{"numero":"812","v":1}\n```'),
    msg('```scheda 812\n{"numero":"812","v":2}\n```\n```domanda #815\nnon json\n```'),
    msg('```esito\n{"versione":1,"voci":[]}\n```', 'toolu_1'),
    msg('```esito\n{"versione":1,"voci":[{"numero":"812","esito":"rimandato"}]}\n```'),
    '{"type":"result","result":"ok"}',
  ].join('\n');
  const b = A.blocchiDelGiro(A.testiDelFlusso(stdout));
  assert.deepEqual(b.schede.get('812'), { numero: '812', v: 2 });
  assert.equal(b.domande.get('815'), null);
  assert.deepEqual(b.esito.voci, [{ numero: '812', esito: 'rimandato' }]);
});

test('la risposta di Haiku: la parola sulla riga del suo numero, altrimenti null', () => {
  const C = ['ancora_valido', 'gia_risolto', 'superato'];
  assert.equal(A.controlloDaRisposta('Guardato.\n812: gia_risolto', '812', C), 'gia_risolto');
  assert.equal(A.controlloDaRisposta('#812: superato', '812', C), 'superato');
  assert.equal(A.controlloDaRisposta('1812: superato', '812', C), null, 'un altro numero non vale');
  assert.equal(A.controlloDaRisposta('812: gia_risolto o superato', '812', C), null, 'due parole non decidono');
  assert.equal(A.controlloDaRisposta('', '812', C), null);
});
