@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem Connexion Cloudflare propre a cette appli : celle de l'ESRP (Ateli'Go) n'est pas touchee.
set "XDG_CONFIG_HOME=%LOCALAPPDATA%\AtelierKreaness-cloudflare"
rem Compte personnel lessness972 (celui de dee-kreations.com) : jamais celui de l'ESRP.
set "CLOUDFLARE_ACCOUNT_ID=58bc07d21477f37bfbcbc9a30b6e3019"
echo.
echo  ATELIER KREANESS - mise en ligne
echo.
call npx --yes wrangler@4 whoami | findstr /i "associated" >nul
if errorlevel 1 (
  echo  Premiere fois : une page Cloudflare va s'ouvrir dans le navigateur.
  echo  Connecte-toi avec ton compte PERSONNEL lessness972, celui de dee-kreations.com,
  echo  pas celui de l'ESRP, puis clique sur Allow.
  echo.
  pause
  call npx --yes wrangler@4 login
)
echo.
echo  Compte connecte pour l'Atelier Kreaness :
call npx --yes wrangler@4 whoami | findstr /i "associated Account"
echo.
echo  Ce doit etre lessness972, pas esrpbeauvoirrs.
choice /c ON /m "Le compte est-il le bon"
if errorlevel 2 (
  call npx --yes wrangler@4 logout
  echo  Deconnecte. Relance ce fichier pour te connecter avec le bon compte.
  goto fin
)
call npx --yes wrangler@4 pages project create atelier-kreaness --production-branch main 2>nul
call npx --yes wrangler@4 pages deploy site --project-name atelier-kreaness --branch main --commit-dirty=true
echo.
echo  L'appli est en ligne a l'adresse en https://....pages.dev affichee ci-dessus.
echo  Pour l'adresse atelierkreaness.dee-kreations.com, voir le message de Claude.
:fin
echo.
pause
