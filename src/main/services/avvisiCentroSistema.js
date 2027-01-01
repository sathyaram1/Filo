// Ciò che gli avvisi al centro (#4306) chiedono al sistema oltre alle letture della home: la finestra in cui si lavora, se
// è a schermo intero, la carica dei dispositivi Bluetooth. Script fissi montati da comandiSistema.js; su Linux si legge da
// qui. Prove: tests/unit/avvisiCentroSistema.test.mjs. Regole: patterns/il-computer-si-comanda-con-script-fissi.md.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { conX11, comando } = require('./batteriaSistema');
const { jsonDi, elencoPs } = require('./uscitaScript');

// La finestra davanti in pixel veri, col suo schermo. Il desktop e la barra non sono una finestra in cui si lavora. A
// schermo intero: copre tutto lo schermo, e non è una finestra ingrandita con la barra di Windows nascosta.
const CS_DAVANTI = String.raw`using System;
using System.Text;
using System.Runtime.InteropServices;
namespace FiloDavanti {
  public static class Davanti {
    [StructLayout(LayoutKind.Sequential)] struct Rett { public int l, t, r, b; }
    [StructLayout(LayoutKind.Sequential)] struct Schermo { public int cb; public Rett tutto; public Rett lavoro; public uint segni; }
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out Rett r);
    [DllImport("user32.dll")] static extern IntPtr MonitorFromWindow(IntPtr h, uint come);
    [DllImport("user32.dll")] static extern bool GetMonitorInfo(IntPtr m, ref Schermo s);
    [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h);
    [DllImport("user32.dll")] static extern int GetWindowLong(IntPtr h, int cosa);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr come);
    public static string Leggi() {
      try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch (EntryPointNotFoundException) {}
      IntPtr h = GetForegroundWindow();
      if (h == IntPtr.Zero) return "";
      StringBuilder nome = new StringBuilder(64);
      GetClassName(h, nome, 64);
      string c = nome.ToString();
      if (c == "Progman" || c == "WorkerW" || c.StartsWith("Shell_")) return "";
      Rett r;
      Schermo s = new Schermo();
      s.cb = Marshal.SizeOf(typeof(Schermo));
      if (!GetWindowRect(h, out r) || !GetMonitorInfo(MonitorFromWindow(h, 2), ref s)) return "";
      bool copre = r.l <= s.tutto.l && r.t <= s.tutto.t && r.r >= s.tutto.r && r.b >= s.tutto.b;
      bool ingrandita = IsZoomed(h) && (GetWindowLong(h, -16) & 0x00C00000) == 0x00C00000;
      return s.tutto.l + "," + s.tutto.t + "," + (s.tutto.r - s.tutto.l) + "," + (s.tutto.b - s.tutto.t) + "," + (copre && !ingrandita ? "1" : "0");
    }
  }
}
`;

function script({ PS_INIZIO, SH_INIZIO, psCompila }) {
  return {
    win32: {
      'av-finestra': PS_INIZIO + psCompila(CS_DAVANTI) + String.raw`Dice 'finestra' ([FiloDavanti.Davanti]::Leggi())
`,
      // Aspetta qui la fine dello schermo intero: un processo solo che dorme, non uno nuovo a ogni controllo.
      'av-intero-finito': PS_INIZIO + psCompila(CS_DAVANTI) + String.raw`$fine = (Get-Date).AddSeconds(120)
while ((Get-Date) -lt $fine) {
  $f = [FiloDavanti.Davanti]::Leggi()
  if (-not $f.EndsWith(',1')) { break }
  Start-Sleep -Seconds 3
}
Dice 'finestra' ([FiloDavanti.Davanti]::Leggi())
`,
      'av-carica': PS_INIZIO + String.raw`$chiesti = @(([string]$env:FILO_SIS_INDIRIZZI) -split ',' | Where-Object { $_ -match '^[0-9A-F]{12}$' })
if ($chiesti.Count -eq 0) { Dice 'voci' '[]'; exit 0 }
try {
  $suoi = @(Get-PnpDevice -PresentOnly | Where-Object { $id = [string]$_.InstanceId; ($id -like 'BTH*') -and (@($chiesti | Where-Object { $id.ToUpper().Contains($_) }).Count -gt 0) })
  $voci = New-Object System.Collections.ArrayList
  if ($suoi.Count -gt 0) {
    foreach ($p in @($suoi | Get-PnpDeviceProperty -KeyName '{104EA319-6EE2-4701-BD47-8DDBF425BBE5} 2' -ErrorAction SilentlyContinue)) {
      if ($null -ne $p.Data) { $null = $voci.Add([ordered]@{ i = [string]$p.InstanceId; c = [int]$p.Data }) }
    }
  }
  Dice 'voci' (ConvertTo-Json -InputObject @($voci) -Compress)
} catch { Dice 'errore' 'eccezione'; Dice 'dettaglio' $_.Exception.Message }
`,
    },
    darwin: {
      // La prima finestra normale dall'alto: i suoi bordi non chiedono il permesso di registrare lo schermo.
      'av-finestra': SH_INIZIO + String.raw`r=$(osascript -l JavaScript -e 'ObjC.import("CoreGraphics"); var l = ObjC.deepUnwrap(ObjC.castRefToObject($.CGWindowListCopyWindowInfo(17, 0))) || []; var f = l.filter(function (w) { return w.kCGWindowLayer === 0; })[0]; f ? [f.kCGWindowBounds.X, f.kCGWindowBounds.Y, f.kCGWindowBounds.Width, f.kCGWindowBounds.Height].join(",") : ""' 2>/dev/null)
dice finestra "$r"
`,
    },
    linux: {},
  };
}

const AMBIENTE = { 'av-finestra': [], 'av-intero-finito': [], 'av-carica': ['INDIRIZZI'] };
const TEMPI_MS = { 'av-finestra': 4000, 'av-intero-finito': 130_000, 'av-carica': 12_000 };

const esadecimale = (ind) => String(ind || '').toUpperCase().replace(/[^0-9A-F]/g, '');
function parametri(nome, p) {
  if (nome !== 'av-carica') return {};
  const lista = (Array.isArray(p.indirizzi) ? p.indirizzi : []).map(esadecimale).filter((x) => x.length === 12);
  if (!lista.length) throw new Error('nessun indirizzo Bluetooth');
  return { INDIRIZZI: lista.join(',') };
}

// «x,y,larghezza,altezza[,1]» → { x, y, width, height, intero }, null se davanti non c'è una finestra.
function finestraDa(testo) {
  const n = String(testo || '').split(',').map(Number);
  if (n.length < 4 || n.some((x) => !Number.isFinite(x)) || n[2] <= 0 || n[3] <= 0) return null;
  return { x: n[0], y: n[1], width: n[2], height: n[3], intero: n[4] === 1 };
}

// Ogni voce del sistema è un servizio del dispositivo: la carica sta in uno solo. → Map(indirizzo di Filo → 0..100)
function caricheDa(voci, indirizzi) {
  const out = new Map();
  for (const v of Array.isArray(voci) ? voci : []) {
    const n = Number(v && v.c);
    if (!Number.isInteger(n) || n < 0 || n > 100) continue;
    const suo = indirizzi.find((i) => String(v.i || '').toUpperCase().includes(esadecimale(i)));
    if (suo) out.set(suo, n);
  }
  return out;
}

// La radio a cui è collegato un dispositivo è il suo «hci»: il computer ne ha quasi sempre una.
async function caricheLinux(indirizzi, { esegui = comando, radice = '/' } = {}) {
  const out = new Map();
  let radio = [];
  try { radio = fs.readdirSync(path.join(radice, 'sys/class/bluetooth')).filter((x) => /^hci\d+$/.test(x)); } catch (_) {}
  await Promise.all(indirizzi.flatMap((i) => radio.map(async (h) => {
    const r = await esegui('busctl', ['get-property', 'org.bluez', `/org/bluez/${h}/dev_${esadecimale(i).match(/../g).join('_')}`, 'org.bluez.Battery1', 'Percentage'], 3000);
    const m = r.ok && /^y (\d{1,3})\b/.exec(r.uscita);
    if (m && Number(m[1]) <= 100) out.set(i, Number(m[1]));
  })));
  return out;
}
// Chi è collegato adesso, senza processi: il kernel tiene una voce «hci0:11» per ogni collegamento aperto.
function collegamentiLinux(radice = '/') {
  try { return fs.readdirSync(path.join(radice, 'sys/class/bluetooth')).sort().join(' '); } catch (_) { return null; }
}

// Con Wayland nessuno dice qual è la finestra davanti: null, e vale lo schermo del puntatore.
async function finestraLinux({ esegui = comando, si = conX11() } = {}) {
  if (!si) return null;
  const id = (/0x[0-9a-f]+/i.exec((await esegui('xprop', ['-root', '_NET_ACTIVE_WINDOW'], 2000)).uscita || '') || [])[0];
  if (!id || Number(id) === 0) return null;
  const [stato, misure] = await Promise.all([esegui('xprop', ['-id', id, '_NET_WM_STATE'], 2000), esegui('xwininfo', ['-id', id], 2000)]);
  const campo = (re) => { const m = re.exec(misure.uscita || ''); return m ? m[1] : ''; };
  const f = finestraDa([campo(/Absolute upper-left X:\s*(-?\d+)/), campo(/Absolute upper-left Y:\s*(-?\d+)/), campo(/Width:\s*(\d+)/), campo(/Height:\s*(\d+)/)].join(','));
  return f && { ...f, intero: /FULLSCREEN/.test(stato.uscita || '') };
}

// Il computer vero. `esegui(comando, parametri)` è eseguiScript di comandiSistema.
function computer(esegui, piattaforma = process.platform) {
  const daScript = async (nome) => finestraDa((await esegui(nome, {})).primo('finestra'));
  return {
    finestra: () => (piattaforma === 'linux' ? finestraLinux() : daScript('av-finestra')),
    interoFinito: () => (piattaforma === 'win32' ? daScript('av-intero-finito') : null),
    async cariche(indirizzi) {
      if (!indirizzi.length || piattaforma === 'darwin') return new Map();
      if (piattaforma === 'linux') return caricheLinux(indirizzi);
      return caricheDa(elencoPs(jsonDi((await esegui('av-carica', { indirizzi })).primo('voci'))), indirizzi);
    },
    collegamenti: () => (piattaforma === 'linux' ? collegamentiLinux() : null),
  };
}

module.exports = { script, AMBIENTE, TEMPI_MS, parametri, finestraDa, caricheDa, caricheLinux, collegamentiLinux, finestraLinux, computer };
