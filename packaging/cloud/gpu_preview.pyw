"""Open the local marine demo in its own high-performance Edge process."""
from pathlib import Path
import os
import subprocess
import sys
import time
from urllib.request import urlopen

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
ORIGIN = "http://127.0.0.1:8776/"
PROFILE = Path(os.environ["LOCALAPPDATA"]) / "MarineRoboStudio" / "EdgeGPU"


def running():
    try:
        with urlopen(ORIGIN, timeout=1) as page:
            if b"MarineRoboStudio" not in page.read(24000):
                raise RuntimeError("本地端口 8776 正由其他项目使用。")
        return True
    except OSError:
        return False


def main():
    edge = next((p for key in ("ProgramFiles(x86)", "ProgramFiles", "LOCALAPPDATA")
                 if key in os.environ
                 if (p := Path(os.environ[key]) / "Microsoft/Edge/Application/msedge.exe").is_file()), None)
    if not edge:
        raise RuntimeError("未找到 Microsoft Edge。")
    if not running():
        if not (ROOT / "dist/cloud/index.html").is_file():
            subprocess.run([sys.executable, "-X", "utf8", "-B", str(HERE / "build.py")],
                           cwd=ROOT, check=True)
        subprocess.Popen([sys.executable, "-X", "utf8", "-B", str(HERE / "preview.py")],
                         cwd=ROOT, creationflags=subprocess.CREATE_NO_WINDOW,
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(45):
            time.sleep(.15)
            if running():
                break
        else:
            raise RuntimeError("本地演示服务未能启动。")
    # A separate profile keeps the GPU choice scoped to this app. The user's
    # existing Edge process and Windows graphics preferences remain unchanged.
    subprocess.Popen([str(edge), "--user-data-dir=" + str(PROFILE), "--no-first-run",
                      "--enable-gpu", "--force-high-performance-gpu",
                      "--app=" + ORIGIN + "?vessel=tender", "--start-maximized"])


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        import ctypes
        ctypes.windll.user32.MessageBoxW(None, str(error), "MarineRoboStudio", 0x10)
