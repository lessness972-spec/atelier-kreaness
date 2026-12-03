@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo.
echo  ATELIER KREANESS - mise en ligne
echo.
echo  1. Fabrication du site a partir de sources\ ...
python construire_site.py
if errorlevel 1 (
  echo.
  echo  La fabrication du site a echoue : rien n'a ete mis en ligne.
  goto fin
)
echo.
echo  2. Envoi sur GitHub (lessness972-spec/atelier-kreaness) ...
git add -A
git commit -q -m "Mise a jour de l'Atelier KreaNess"
git push -q origin main
if errorlevel 1 (
  echo.
  echo  L'envoi sur GitHub a echoue (connexion Internet ? compte GitHub ?).
  echo  Rien n'a change en ligne. Reessaie, ou demande a Claude.
  goto fin
)
echo.
echo  C'est envoye. L'hebergeur alwaysdata (Paris) recupere la nouvelle version
echo  tout seul : elle sera en ligne d'ici 5 minutes sur
echo  https://atelierkreaness.dee-kreations.com
:fin
echo.
pause
