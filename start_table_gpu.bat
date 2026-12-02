@echo off
rem Local launcher (not part of the upstream repo): starts the table from the .venv with Whisper on the GPU
rem (see start_table_gpu.py). Open the address it prints, on this PC or on a phone on the same wifi.
cd /d "%~dp0"
".venv\Scripts\python.exe" start_table_gpu.py
pause
