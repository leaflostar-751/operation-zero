@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo GOKU F35 installer
where py >nul 2>nul && (py -3 install_f35.py) || (where python >nul 2>nul && (python install_f35.py) || (echo Python nahi mila. python.org se Python 3.10+ install karo, phir dobara double-click karo. & pause))
