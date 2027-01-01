// I programmi che partono da soli (#4268): elencarli, spegnerli come fa il sistema, riaccenderli com'erano. Si toccano
// solo quelli dell'utente: gli altri vogliono l'amministratore, e qui si contano e basta.
// Regole: patterns/il-modello-propone-e-il-codice-tocca-il-computer.md. Prove: tests/unit/saluteAvvii.test.mjs.
'use strict';

const { execFile } = require('node:child_process');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { idDi, nomeProcesso } = require('./file');

// StartupApproved è il registro di Gestione attività: il primo byte dispari vuol dire spento.
const PS_ELENCO = String.raw`Parte 'avvii' {
  $out = New-Object System.Collections.ArrayList
  $base = 'SOFTWARE\Microsoft\Windows\CurrentVersion'
  function Spento($radice, $dove, $nome) {
    $k = $radice.OpenSubKey("$base\Explorer\StartupApproved\$dove")
    if ($null -eq $k) { return $false }
    $b = $k.GetValue($nome)
    ($b -is [byte[]]) -and ($b.Length -gt 0) -and (($b[0] -band 1) -eq 1)
  }
  function Chi([string]$comando) {
    $t = [Environment]::ExpandEnvironmentVariables($comando).Trim()
    $exe = ''
    if ($t -match '^"([^"]+)"') { $exe = $matches[1] } elseif ($t -match '^(.+?\.exe)(\s|$)') { $exe = $matches[1] }
    $r = @{ file = ''; prodotto = ''; editore = '' }
    if ($exe) {
      $r.file = [IO.Path]::GetFileName($exe)
      # Un programma lanciato da un altro (rundll32, cmd) non dice chi è.
      if ($r.file -notmatch '^(rundll32|cmd|powershell|wscript|cscript|mshta|explorer|update)\.exe$') {
        try { $i = [Diagnostics.FileVersionInfo]::GetVersionInfo($exe); $r.prodotto = [string]$i.ProductName; $r.editore = [string]$i.CompanyName } catch {}
      }
    }
    $r
  }
  $cu = [Microsoft.Win32.Registry]::CurrentUser; $lm = [Microsoft.Win32.Registry]::LocalMachine
  foreach ($q in @(@($cu, "$base\Run", 'Run', 1), @($lm, "$base\Run", 'Run', 0), @($lm, 'SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Run', 'Run32', 0))) {
    $k = $q[0].OpenSubKey($q[1])
    if ($null -eq $k) { continue }
    foreach ($n in $k.GetValueNames()) {
      if (-not $n) { continue }
      $c = Chi ([string]$k.GetValue($n))
      $null = $out.Add(@{ dove = 'registro'; chiave = $n; mio = $q[3]; spento = [int](Spento $q[0] $q[2] $n); file = $c.file; prodotto = $c.prodotto; editore = $c.editore })
    }
  }
  $w = New-Object -ComObject WScript.Shell
  foreach ($q in @(@([Environment]::GetFolderPath('Startup'), $cu, 1), @([Environment]::GetFolderPath('CommonStartup'), $lm, 0))) {
    if (-not $q[0]) { continue }
    foreach ($f in @(Get-ChildItem -LiteralPath $q[0] -File -ErrorAction SilentlyContinue)) {
      if ($f.Name -eq 'desktop.ini') { continue }
      $c = Chi ''
      if ($f.Extension -eq '.lnk') { $c = Chi ('"' + $w.CreateShortcut($f.FullName).TargetPath + '"') }
      $null = $out.Add(@{ dove = 'cartella'; chiave = $f.Name; mio = $q[2]; spento = [int](Spento $q[1] 'StartupFolder' $f.Name); file = $c.file; prodotto = $c.prodotto; editore = $c.editore })
    }
  }
  try {
    foreach ($t in @(Get-ScheduledTask -ErrorAction Stop | Where-Object { $_.TaskPath -notlike '\Microsoft\*' -and $_.State -ne 'Disabled' })) {
      if (@($t.Triggers | Where-Object { $_.CimClass.CimClassName -in 'MSFT_TaskLogonTrigger', 'MSFT_TaskBootTrigger' }).Count -eq 0) { continue }
      $c = Chi ('"' + [string](@($t.Actions)[0].Execute).Trim('"') + '"')
      $null = $out.Add(@{ dove = 'pianificata'; chiave = [string]$t.TaskName; mio = 0; spento = 0; file = $c.file; prodotto = $c.prodotto; editore = $c.editore })
    }
  } catch {}
  Elenco $out
}
`;
// Il nome e i byte arrivano dall'ambiente e restano dati. Rimette i byte di prima, o toglie la voce se non c'era.
const PS_CAMBIA = String.raw`try {
  $dove = [string]$env:FILO_SIS_DOVE
  $nome = [string]$env:FILO_SIS_NOME
  if (($dove -ne 'Run' -and $dove -ne 'StartupFolder') -or (-not $nome)) { throw 'parametri' }
  $k = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey("SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\$dove")
  $b = $k.GetValue($nome)
  if ($b -is [byte[]]) { Dice 'prima' ([BitConverter]::ToString($b).Replace('-', '')) }
  if ($env:FILO_SIS_ACCESO -eq '1') {
    $p = [string]$env:FILO_SIS_PRIMA
    if ($p -match '^([0-9A-Fa-f]{2}){1,64}$') {
      $r = New-Object byte[] ($p.Length / 2)
      for ($i = 0; $i -lt $r.Length; $i++) { $r[$i] = [Convert]::ToByte($p.Substring($i * 2, 2), 16) }
      $k.SetValue($nome, $r, [Microsoft.Win32.RegistryValueKind]::Binary)
    } else { $k.DeleteValue($nome, $false) }
  } else {
    $r = [byte[]](@(3, 0, 0, 0) + [BitConverter]::GetBytes([DateTime]::UtcNow.ToFileTimeUtc()))
    $k.SetValue($nome, $r, [Microsoft.Win32.RegistryValueKind]::Binary)
  }
  $d = $k.GetValue($nome)
  $spento = ($d -is [byte[]]) -and (($d[0] -band 1) -eq 1)
  Dice 'fatto' ([int]($spento -eq ($env:FILO_SIS_ACCESO -ne '1')))
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`;

// Chi ne lancia un altro: il suo nome non dice quale.
const LANCIATORI = new Set(['rundll32', 'cmd', 'powershell', 'wscript', 'cscript', 'mshta', 'explorer', 'sh', 'bash', 'zsh', 'open', 'env', 'osascript']);
// Discord, Slack e simili partono dal loro aggiornatore, sempre «Update.exe»: il nome sta nella chiave dell'avvio, scritta
// dal programma stesso («Discord», «com.squirrel.slack.slack»).
function dallAggiornatore(chiave, file) {
  if (nomeProcesso(file) !== 'update') return '';
  const k = chiave.replace(/\.lnk$/i, '').replace(/^electron\.app\./i, '');
  const m = /^com\.squirrel\.(.+?)\.[^.]+$/i.exec(k);
  return m ? m[1] : k;
}
// Una voce senza un nome di programma è un file dell'utente o un comando: non si dà al modello e non si propone.
function voce({ dove, chiave, nome, file = '', editore = '', mio = true, ...altro }) {
  const suo = nome || dallAggiornatore(chiave, file) || (LANCIATORI.has(nomeProcesso(file)) ? '' : nomeProcesso(file));
  return { id: idDi('avvio', `${dove}|${chiave}`), tipo: 'avvio', dove, chiave, nome: suo || chiave, file, editore, mio: !!mio, conosciuto: !!(mio && suo), ...altro };
}
function daWindows(righe, uso) {
  const quando = (...nomi) => Math.max(0, ...uso.filter((u) => nomi.includes(nomeProcesso(u.nome).replace(/\.lnk$/, ''))).map((u) => u.quando)) || null;
  return righe.filter((r) => r && r.chiave && !r.spento).map((r) => {
    const chiave = String(r.chiave);
    const file = String(r.file || '');
    const nome = String(r.prodotto || '').trim() || dallAggiornatore(chiave, file);
    const usato = nomeProcesso(file) === 'update' ? quando(nome.toLowerCase(), chiave.toLowerCase()) : file ? quando(nomeProcesso(file)) : null;
    return voce({ dove: r.dove, chiave, nome, file, editore: String(r.editore || ''), mio: r.mio === 1, ultimoUso: usato });
  });
}

const esegui = (file, args) => new Promise((ok) => {
  execFile(file, args, { timeout: 15000, windowsHide: true, env: { ...process.env, LC_ALL: 'C' } }, (e, out) => ok({ ok: !e, out: String(out || '') }));
});

// ── Mac: gli agenti dell'utente, spenti con launchctl come fa Impostazioni ─────────────────────────────────────────
const dominio = () => `gui/${process.getuid()}`;
async function elencoMac(dir = path.join(os.homedir(), 'Library', 'LaunchAgents'), lancia = esegui) {
  const spenti = new Set([...(await lancia('/bin/launchctl', ['print-disabled', dominio()])).out.matchAll(/"([^"]+)"\s*=>\s*(true|disabled)/g)].map((m) => m[1]));
  const out = [];
  for (const f of await fsp.readdir(dir).catch(() => [])) {
    if (!f.endsWith('.plist')) continue;
    const r = await lancia('/usr/bin/plutil', ['-convert', 'json', '-o', '-', path.join(dir, f)]);
    let p;
    try { p = JSON.parse(r.out); } catch (_) { continue; }
    if (!p || typeof p.Label !== 'string' || (!p.RunAtLoad && !p.KeepAlive) || spenti.has(p.Label)) continue;
    const exe = String(p.Program || (Array.isArray(p.ProgramArguments) && p.ProgramArguments[0]) || '');
    const app = /\/([^/]+)\.app\//.exec(exe);
    out.push(voce({ dove: 'agente', chiave: p.Label, nome: app ? app[1] : '', file: path.basename(exe) }));
  }
  return out;
}
async function cambiaMac(v, acceso, lancia = esegui) {
  const r = await lancia('/bin/launchctl', [acceso ? 'enable' : 'disable', `${dominio()}/${v.chiave}`]);
  return r.ok ? { ok: true, prima: '' } : { ok: false, causa: 'permesso' };
}

// ── Linux: i file .desktop dell'utente ──────────────────────────────────────
const campo = (t, k) => { const m = new RegExp(`^${k}\\s*=\\s*(.*)$`, 'm').exec(t); return m ? m[1].trim() : ''; };
const cartellaLinux = () => path.join(process.env.XDG_CONFIG_HOME || path.join(os.homedir(), '.config'), 'autostart');
async function elencoLinux(dir = cartellaLinux()) {
  const out = [];
  for (const f of await fsp.readdir(dir).catch(() => [])) {
    if (!f.endsWith('.desktop')) continue;
    const t = await fsp.readFile(path.join(dir, f), 'utf8').catch(() => '');
    if (!campo(t, 'Exec') || campo(t, 'Hidden') === 'true' || campo(t, 'X-GNOME-Autostart-enabled') === 'false') continue;
    out.push(voce({ dove: 'autostart', chiave: f, nome: campo(t, 'Name'), file: path.basename(campo(t, 'Exec').split(/\s+/)[0].replace(/"/g, '')) }));
  }
  return out;
}
async function cambiaLinux(v, acceso, prima, dir = cartellaLinux()) {
  const p = path.join(dir, path.basename(v.chiave));
  try {
    const t = await fsp.readFile(p, 'utf8');
    // `prima` è il testo intero: rimetterlo riporta anche le righe che il sistema non scriverebbe da sé.
    const nuovo = acceso ? (prima || t.replace(/^Hidden\s*=.*\n?/m, '')) : `${t.replace(/^Hidden\s*=.*\n?/m, '').replace(/^\[Desktop Entry\]\s*$/m, '[Desktop Entry]\nHidden=true')}`;
    await require('../scritturaAtomica').scrivi(p, nuovo);
    return { ok: true, prima: acceso ? '' : t };
  } catch (_) { return { ok: false, causa: 'permesso' }; }
}

const elenco = () => (process.platform === 'darwin' ? elencoMac() : elencoLinux());
const cambia = (v, acceso, prima) => (process.platform === 'darwin' ? cambiaMac(v, acceso) : cambiaLinux(v, acceso, prima));

module.exports = { PS_ELENCO, PS_CAMBIA, daWindows, elenco, cambia, elencoMac, cambiaMac, elencoLinux, cambiaLinux };
