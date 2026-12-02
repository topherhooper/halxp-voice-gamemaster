"""Local launcher (not part of the upstream repo): starts the table with the NVIDIA libraries that pip installed into the
.venv (nvidia-cublas-cu12, nvidia-cudnn-cu12) findable, so Whisper (speech recognition) runs on the GPU.

Without this, Whisper loads on the GPU but every transcription fails with "cublas64_12.dll is not found"."""
import os
import runpy
from pathlib import Path

nvidia = Path(__file__).resolve().parent / ".venv" / "Lib" / "site-packages" / "nvidia"
bins = [str(p) for p in (nvidia / "cublas" / "bin", nvidia / "cudnn" / "bin") if p.is_dir()]
os.environ["PATH"] = os.pathsep.join(bins + [os.environ.get("PATH", "")])
for b in bins:
    os.add_dll_directory(b)

runpy.run_module("server.app", run_name="__main__")
