"""Archive the starting dashboard from HEAD for before/after visual review."""
from pathlib import Path
import subprocess
ROOT=Path(__file__).resolve().parents[2]
DEST=ROOT/'dashboard/artifacts/pass3-baseline-site'
files=['index.html','vite.config.ts','src/main.tsx','src/App.tsx','src/Experience.tsx','src/styles.css','src/experience.css','src/model.ts','src/config.ts','public/data/report.json','public/data/memories.json','public/favicon.svg']
for file in files:
    result=subprocess.run(['git','show',f'HEAD:dashboard/{file}'],cwd=ROOT,capture_output=True)
    if result.returncode:
        print('Unavailable:',file)
        continue
    target=DEST/file
    target.parent.mkdir(parents=True,exist_ok=True)
    target.write_bytes(result.stdout)
print(DEST)
