// L'installazione senza finestra su Windows (#4296): un PowerShell che resta mentre Filo è chiuso. L'installatore in
// silenzio, se fallisce, non lo dice e non riapre niente: il guardiano aspetta la sua fine e riapre Filo com'era.
// Il segno della riapertura fa da consenso: tolto quello, il guardiano lascia stare; consumato, Filo si è riaperto.
'use strict';

const path = require('node:path');
const { execFile } = require('node:child_process');
const { programmaIntero } = require('./services/programmaIntero');

const ARGOMENTI_SILENZIOSI = ['--updated', '/S', '--force-run'];
// Quanto il guardiano aspetta che Filo si chiuda. Oltre, updater.js dà il tentativo per fallito.
const CHIUSURA_S = 120;
const INSTALLAZIONE_S = 600;
const RIAPERTURA_S = 15;
// Dal segno alla riapertura, al più: per tutto questo tempo un clic sull'icona aspetta (riaperturaDopoAggiornamento.js).
const DURATA_MS = (CHIUSURA_S + INSTALLAZIONE_S + RIAPERTURA_S) * 1000;

// I valori arrivano dall'ambiente: un percorso con un apice o uno spazio non diventa mai codice.
const GUARDIANO = `$ErrorActionPreference='SilentlyContinue'
$fine=(Get-Date).AddSeconds(${CHIUSURA_S})
while((Get-Process -Id $env:FILO_G_PID) -and ((Get-Date) -lt $fine)){Start-Sleep -Milliseconds 200}
if(Get-Process -Id $env:FILO_G_PID){exit}
if(-not (Test-Path -LiteralPath $env:FILO_G_SEGNO)){exit}
if((Get-FileHash -LiteralPath $env:FILO_G_FILE -Algorithm SHA512).Hash -eq $env:FILO_G_SHA512){
$i=Start-Process -FilePath $env:FILO_G_FILE -ArgumentList '${ARGOMENTI_SILENZIOSI.join("','")}' -PassThru
if($i){[void]$i.WaitForExit(${INSTALLAZIONE_S * 1000})}
$fine=(Get-Date).AddSeconds(${RIAPERTURA_S})
while((Test-Path -LiteralPath $env:FILO_G_SEGNO) -and ((Get-Date) -lt $fine)){Start-Sleep -Milliseconds 300}}
if(Test-Path -LiteralPath $env:FILO_G_SEGNO){Start-Process -FilePath $env:FILO_G_FILO -ArgumentList '--updated'}`;

// Un figlio diretto di Filo morirebbe con lui: lo lancia un PowerShell di passaggio, che esce subito.
const LANCIO = "$ErrorActionPreference='Stop';Start-Process -FilePath $env:FILO_G_PS -WindowStyle Hidden -ArgumentList "
  + "'-NoLogo','-NoProfile','-NonInteractive','-Command','& ([scriptblock]::Create($env:FILO_G_COSA))'";

// Vero quando il guardiano è partito: solo allora Filo si può chiudere.
function lancia({ file, sha512, segno, filo = process.execPath, pid = process.pid }) {
  const ps = programmaIntero('powershell.exe');
  if (!ps) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      execFile(ps, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', LANCIO], {
        windowsHide: true,
        timeout: 30_000,
        // Fuori dalla cartella di Filo, che l'installatore deve poter sostituire.
        cwd: path.dirname(segno),
        env: {
          ...process.env,
          FILO_G_PS: ps,
          FILO_G_COSA: GUARDIANO,
          FILO_G_PID: String(pid),
          FILO_G_SEGNO: segno,
          FILO_G_FILE: file,
          FILO_G_SHA512: Buffer.from(sha512, 'base64').toString('hex').toUpperCase(),
          FILO_G_FILO: filo,
        },
      }, (e) => {
        if (e) console.error('[updater] guardiano non avviato:', e?.message || e);
        resolve(!e);
      });
    } catch (e) {
      console.error('[updater] guardiano non avviato:', e?.message || e);
      resolve(false);
    }
  });
}

module.exports = { lancia, CHIUSURA_S, DURATA_MS, SCRIPT: { guardiano: GUARDIANO, lancio: LANCIO } };
