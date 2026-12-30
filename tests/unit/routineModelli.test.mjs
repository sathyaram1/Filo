// Modello e sforzo per fase (#1193): le regole di SN_ROUTINE_MODELLI e la forma che il main scrive in
// config/routines.roleModels, foglia per foglia, con la PATCH vera di defaultsStore e un fetch finto.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const radice = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const Defaults = require(join(radice, 'src', 'main', 'services', 'defaultsStore.js'));
require(join(radice, 'src', 'shared', 'consegna.js'));
const RM = globalThis.SN_ROUTINE_MODELLI;

const risposta = (fields) => ({ ok: true, status: 200, async json() { return { fields }; }, async text() { return ''; } });

async function conFetch(finto, fn) {
  const vero = global.fetch;
  global.fetch = finto;
  try { return await fn(); } finally { global.fetch = vero; }
}

test('le fasi e le scelte sono quelle che il server legge', () => {
  assert.deepEqual(RM.RUOLI.map((r) => r.id), ['perizia', 'new-work', 'verifier', 'verifier-riallineamento',
    'verifier-visibile', 'verifier-nascosto', 'verifier-irreparabile', 'fixer', 'secaudit', 'manutentore']);
  assert.deepEqual(RM.SCELTE.model.map((s) => s.id), ['opus', 'sonnet', 'haiku', 'fable']);
  assert.deepEqual(RM.SCELTE.effort.map((s) => s.id), ['low', 'medium', 'high', 'xhigh', 'max']);
  assert.equal(RM.CAMPO, 'roleModels');
});

test('la voce vuota dice cosa vale davvero: la partenza, l\'altra fase o la definizione dell\'agente (#2344)', () => {
  assert.equal(RM.vuotoDi('verifier-riallineamento', 'effort'), 'medium (partenza)');
  assert.equal(RM.vuotoDi('verifier-riallineamento', 'model'), 'Come in Verifica');
  assert.equal(RM.vuotoDi('verifier', 'model'), RM.VUOTO);
  assert.deepEqual(RM.valida({ ruolo: 'verifier-riallineamento', campo: 'effort', valore: 'low' }), { ok: true, ruolo: 'verifier-riallineamento', campo: 'effort', valore: 'low' });
  assert.equal(RM.percorso('verifier-riallineamento', 'effort'), 'roleModels.`verifier-riallineamento`.effort');
});

// La partenza la applica il server (functions/src/routine/modello.js di filo-security, PARTENZA): la sua prova la
// confronta con questa, ma gira solo con le prove del server. Cambiarla qui vuol dire cambiarla anche lì.
test('la partenza della verifica dopo un riallineamento è quella che il server applica: sforzo medium (#2344)', () => {
  const fase = RM.RUOLI.find((r) => r.id === 'verifier-riallineamento');
  assert.deepEqual({ ...fase.partenza }, { effort: 'medium' }, 'cambiata anche nel server, in PARTENZA di modello.js?');
  assert.equal(fase.come, 'verifier');
});

test('lo sforzo della verifica dopo un riallineamento porta la sua stima: costo al mese e durata (#2344)', () => {
  const partenza = RM.stimaDi('verifier-riallineamento', '');
  assert.match(partenza.testo, /^Sforzo medium: circa \d+ \$ al mese, una verifica in circa \d+ minuti\.$/);
  assert.equal(RM.stimaDi('verifier-riallineamento', 'medium').testo, partenza.testo);
  const mese = (e) => Number(/circa (\d+) \$/.exec(RM.stimaDi('verifier-riallineamento', e).testo)[1]);
  // Più sforzo costa di più; la base misurata (circa 3 $ a verifica, 50 a settimana) dà circa 650 $ ad high.
  assert.ok(mese('low') < mese('medium') && mese('medium') < mese('high') && mese('high') < mese('xhigh') && mese('xhigh') < mese('max'));
  assert.equal(mese('high'), 650);
  assert.match(partenza.perche, /748 \$ su 253 verifiche/);
  assert.equal(RM.stimaDi('verifier', 'high'), null, 'le fasi senza stima non ne inventano una');
  assert.equal(RM.stimaDi('verifier-riallineamento', 'inventato'), null);
});

test('cosa parte dopo la consegna porta la sua stima accanto: catena e verifica dai dati (#2506)', () => {
  const mese = (t) => Number(/circa (\d+) \$/.exec(t)[1]);
  const catena = RM.stimaParte('nascosto', 'catena');
  assert.equal(mese(catena.testo), 2040, '470 $ a settimana');
  assert.ok(mese(RM.stimaParte('nascosto', 'verifica').testo) < mese(catena.testo));
  assert.equal(RM.stimaParte('visibile', 'sguardo'), null, 'lo sguardo è spento: niente stima per una parte che non c\'è');
  assert.deepEqual(Object.keys(RM.NOMI_PARTI), ['verifica', 'catena']);
  assert.match(RM.stimaParte('irreparabile', 'catena').perche, /56 lavori di questa classe, 780 \$/);
  assert.equal(RM.stimaParte('altro', 'catena'), null);
  assert.equal(RM.stimaParte('nascosto', 'tutto'), null);
});

// Lo sforzo di chi verifica, per classe di rischio (#2506): alto per tutte finché il rigioco a sforzo medio non è misurato.
test('ogni classe di rischio ha la sua fase di verifica, alta di partenza, con la stima dai dati della settimana', () => {
  for (const [classe, lavori] of [['visibile', 8], ['nascosto', 68], ['irreparabile', 56]]) {
    const fase = RM.RUOLI.find((r) => r.id === `verifier-${classe}`);
    assert.deepEqual({ ...fase.partenza }, { effort: 'high' }, 'cambiata anche nel server, in PARTENZA di modello.js?');
    assert.equal(fase.come, 'verifier');
    assert.equal(RM.vuotoDi(fase.id, 'effort'), 'high (partenza)');
    const s = RM.stimaDi(fase.id, '');
    assert.match(s.testo, /^Sforzo high: circa \d+ \$ al mese/);
    assert.match(s.perche, new RegExp(`su ${lavori} lavori di questa classe`));
    assert.equal(RM.percorso(fase.id, 'effort'), `roleModels.\`verifier-${classe}\`.effort`);
  }
});

test('un documento senza roleModels vale la definizione dell\'agente per tutte le fasi', () => {
  const vuoto = RM.leggiDoc({});
  for (const r of RM.RUOLI) assert.deepEqual(vuoto[r.id], { model: '', effort: '' });
  assert.deepEqual(RM.leggiDoc(null), vuoto);
  assert.deepEqual(RM.leggiDoc({ roleModels: 'storto' }), vuoto);
  assert.deepEqual(RM.leggiDoc({ roleModels: ['opus'] }), vuoto);
});

test('il documento si legge com\'è, e un valore scritto a mano non diventa «definizione dell\'agente»', () => {
  const t = RM.leggiDoc({ roleModels: { 'new-work': { model: 'sonnet' }, verifier: { effort: 'low', model: 'opus' }, fixer: {} } });
  assert.deepEqual(t['new-work'], { model: 'sonnet', effort: '' });
  assert.deepEqual(t.verifier, { model: 'opus', effort: 'low' });
  assert.deepEqual(t.fixer, { model: '', effort: '' });
  // Fuori elenco: il server potrebbe usarlo, quindi la pagina deve vederlo.
  assert.equal(RM.leggiDoc({ roleModels: { secaudit: { model: 'claude-opus-4' } } }).secaudit.model, 'claude-opus-4');
  assert.equal(RM.inElenco('model', 'claude-opus-4'), false);
  // Una fase sconosciuta e le chiavi ereditate non entrano nella tabella.
  const strana = RM.leggiDoc(JSON.parse('{"roleModels":{"orchestrator":{"model":"opus"},"__proto__":{"model":"opus"}}}'));
  assert.deepEqual(Object.keys(strana), RM.RUOLI.map((r) => r.id));
  assert.equal(RM.leggiDoc({ roleModels: { verifier: { model: 7 } } }).verifier.model, '');
});

test('si valida una scelta sola, e una storta si rifiuta dicendo cosa vale', () => {
  assert.deepEqual(RM.valida({ ruolo: 'fixer', campo: 'effort', valore: 'max' }), { ok: true, ruolo: 'fixer', campo: 'effort', valore: 'max' });
  assert.equal(RM.valida({ ruolo: 'secaudit', campo: 'model', valore: '' }).ok, true, 'vuoto = torna alla definizione dell\'agente');
  for (const storto of [
    { ruolo: 'orchestrator', campo: 'model', valore: 'opus' },
    { ruolo: '__proto__', campo: 'model', valore: 'opus' },
    { ruolo: 'verifier', campo: 'temperature', valore: 'opus' },
    { ruolo: 'verifier', campo: 'model', valore: 'Opus' },
    { ruolo: 'verifier', campo: 'model', valore: 'xhigh' },
    { ruolo: 'verifier', campo: 'effort', valore: 'opus' },
    { ruolo: 'verifier', campo: 'effort', valore: null },
    { ruolo: 'verifier', campo: 'effort', valore: ' high' },
  ]) {
    const esito = RM.valida(storto);
    assert.equal(esito.ok, false, JSON.stringify(storto));
    assert.match(esito.testo, /Non salvato/);
  }
  assert.match(RM.valida({ ruolo: 'verifier', campo: 'effort', valore: 'altissimo' }).testo, /low, medium, high, xhigh, max/);
});

test('il percorso della foglia mette fra apici inversi il ruolo col trattino', () => {
  assert.equal(RM.percorso('new-work', 'model'), 'roleModels.`new-work`.model');
  assert.equal(RM.percorso('verifier', 'effort'), 'roleModels.verifier.effort');
});

test('la forma salvata: una foglia per scelta, e vuoto la toglie senza toccare il resto', async () => {
  const scritture = [];
  const doc = { roleModels: { mapValue: { fields: { verifier: { mapValue: { fields: { effort: { stringValue: 'low' } } } } } } } };
  await conFetch(async (url, opts = {}) => {
    if ((opts.method || 'GET') === 'PATCH') {
      scritture.push({ mask: new URL(String(url)).searchParams.getAll('updateMask.fieldPaths'), corpo: JSON.parse(opts.body) });
      return risposta({});
    }
    return risposta(doc);
  }, async () => {
    const r = await Defaults.setRoutineRoleModel({ ruolo: 'new-work', campo: 'model', valore: 'sonnet' }, 'tok');
    assert.equal(r.letto, true);
    assert.deepEqual(r.scritto, { ruolo: 'new-work', campo: 'model', valore: 'sonnet' });
    assert.deepEqual(r.roleModels.verifier, { model: '', effort: 'low' });

    await Defaults.setRoutineRoleModel({ ruolo: 'verifier', campo: 'effort', valore: '' }, 'tok');
  });
  assert.deepEqual(scritture[0], {
    mask: ['roleModels.`new-work`.model'],
    corpo: { fields: { roleModels: { mapValue: { fields: { 'new-work': { mapValue: { fields: { model: { stringValue: 'sonnet' } } } } } } } } },
  });
  // Nella maschera senza valore: Firestore toglie la foglia, e lo sforzo resta assente = definizione dell'agente.
  assert.deepEqual(scritture[1], { mask: ['roleModels.verifier.effort'], corpo: { fields: {} } });
});

test('un valore storto non arriva al server, e senza token non si scrive', async () => {
  let chiamate = 0;
  await conFetch(async () => { chiamate += 1; return risposta({}); }, async () => {
    await assert.rejects(() => Defaults.setRoutineRoleModel({ ruolo: 'verifier', campo: 'model', valore: 'gpt' }, 'tok'), /Non salvato/);
    await assert.rejects(() => Defaults.setRoutineRoleModel({ ruolo: 'verifier', campo: 'model', valore: 'opus' }, ''), /ID token/);
  });
  assert.equal(chiamate, 0);
});

test('non letto non vale «definizione dell\'agente»; scritto ma non riletto lo dice', async () => {
  await conFetch(async () => { throw new Error('offline'); }, async () => {
    await assert.rejects(() => Defaults.getRoutineRoleModels('tok'), /non raggiungibili/);
  });
  await conFetch(async (url, opts = {}) => {
    if ((opts.method || 'GET') === 'PATCH') return risposta({});
    throw new Error('offline');
  }, async () => {
    const r = await Defaults.setRoutineRoleModel({ ruolo: 'secaudit', campo: 'effort', valore: 'xhigh' }, 'tok');
    assert.deepEqual(r, { letto: false, scritto: { ruolo: 'secaudit', campo: 'effort', valore: 'xhigh' } });
  });
});
