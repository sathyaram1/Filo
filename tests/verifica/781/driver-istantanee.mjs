// Un Cua Driver finto che fa come quello vero sui gettoni dei controlli: ogni lettura della finestra è un'istantanea nuova
// (`s<numero>:<indice>`), quella prima non vale più e un gesto con un gettone vecchio viene rifiutato (stale_element_token).
// La finestra la dà FINTO_SCENA ({ windows, app_name, window_title, elements } senza gettoni), i gesti finiscono in FINTO_REGISTRO.
import { appendFileSync, readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const REGISTRO = process.env.FINTO_REGISTRO || '';
const registra = (voce) => { if (REGISTRO) appendFileSync(REGISTRO, `${JSON.stringify(voce)}\n`); };
let istantanea = 0;

const finestra = { pid: { type: 'integer' }, window_id: { type: 'integer' } };
const schemi = {
  list_windows: { type: 'object', properties: { pid: { type: 'integer' }, on_screen_only: { type: 'boolean' } } },
  get_window_state: {
    type: 'object', required: ['pid', 'window_id'],
    properties: { ...finestra, include_screenshot: { type: 'boolean' }, include_accessibility_tree: { type: 'boolean' }, tree_format: { type: 'string' }, max_elements: { type: 'integer' }, timeout_ms: { type: 'integer' }, query: { type: 'string' } },
  },
  get_desktop_state: { type: 'object', properties: {} },
  check_permissions: { type: 'object', properties: {} },
  type_text: { type: 'object', required: ['pid', 'text'], properties: { ...finestra, text: { type: 'string' }, element_token: { type: 'string' }, delivery_mode: { type: 'string' } } },
  scroll: { type: 'object', required: ['direction'], properties: { ...finestra, direction: { type: 'string' }, amount: { type: 'integer' }, by: { type: 'string' }, element_token: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' } } },
  press_key: { type: 'object', required: ['pid', 'key'], properties: { ...finestra, key: { type: 'string' }, modifiers: { type: 'array' }, element_token: { type: 'string' }, delivery_mode: { type: 'string' } } },
  hotkey: { type: 'object', required: ['pid', 'keys'], properties: { pid: { type: 'integer' }, keys: { type: 'array' } } },
  drag: { type: 'object', required: ['from_x', 'from_y', 'to_x', 'to_y'], properties: { ...finestra, from_x: { type: 'number' }, from_y: { type: 'number' }, to_x: { type: 'number' }, to_y: { type: 'number' } } },
  click: {
    type: 'object', required: ['pid'],
    properties: { ...finestra, element_token: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, button: { type: 'string' }, count: { type: 'integer' }, delivery_mode: { type: 'string' } },
  },
};

const scena = () => JSON.parse(readFileSync(process.env.FINTO_SCENA, 'utf8'));
const testo = (t, structuredContent, isError = false) => ({ content: [{ type: 'text', text: t }], structuredContent, ...(isError ? { isError: true } : {}) });
const sigla = (n) => `s${String(n).padStart(8, '0')}`;

function chiama(nome, a) {
  const sc = scena();
  if (nome === 'list_windows') return testo('finestre', { windows: sc.windows });
  if (nome === 'check_permissions') return testo('ok', { x11: true, wayland: false, atspi: true });
  if (nome === 'get_window_state') {
    const prima = istantanea ? [sigla(istantanea)] : [];
    istantanea += 1;
    const id = sigla(istantanea);
    const elements = sc.elements.map((e) => ({ ...e, element_token: `${id}:${e.element_index}` }));
    return testo('(tree is in structuredContent.elements)', {
      pid: a.pid, window_id: a.window_id, app_name: sc.app_name, window_title: sc.window_title, snapshot_id: id,
      invalidated_snapshot_ids: prima, elements, total_element_count: elements.length, truncated: false,
    });
  }
  if (a.element_token && !a.element_token.startsWith(`${sigla(istantanea)}:`)) {
    registra({ rifiutato: nome, argomenti: a });
    return testo(`stale_element_token: current snapshot is ${sigla(istantanea)}`, { code: 'stale_element_token', current_snapshot_ids: [sigla(istantanea)] }, true);
  }
  registra({ chiamata: nome, argomenti: a });
  return testo('ok', { effect: 'confirmed', route: 'accessibility' });
}

const righe = createInterface({ input: process.stdin });
righe.on('line', (riga) => {
  let m;
  try { m = JSON.parse(riga); } catch (_) { return; }
  const rispondi = (result) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, result })}\n`);
  if (m.method === 'initialize') return rispondi({ protocolVersion: m.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'cua-driver', version: 'finto-istantanee' } });
  if (m.method === 'notifications/initialized') return undefined;
  if (m.method === 'tools/list') return rispondi({ tools: Object.entries(schemi).map(([name, inputSchema]) => ({ name, description: name, inputSchema })) });
  if (m.method === 'tools/call') return rispondi(chiama(m.params.name, m.params.arguments || {}));
  if (m.id !== undefined) process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32601, message: 'method not found' } })}\n`);
  return undefined;
});
righe.on('close', () => process.exit(0));
