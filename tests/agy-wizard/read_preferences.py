"""Read actual wizard saves with each packaged sidecar in an isolated directory."""
from pathlib import Path
import json
import os
import subprocess
import sys
import tempfile
import zipfile


def exercise(packages, report, effects):
    suffix = "" if effects else "-Voice"
    bundle = packages / ("MorningDew-1.0.1" + suffix + "-win-x64.zip")
    with tempfile.TemporaryDirectory(prefix="dew-prefs-") as tmp:
        folder = Path(tmp)
        data = folder / "private"
        data.mkdir()
        with zipfile.ZipFile(bundle) as z:
            for name in ("bridge.mjs", "layout-model.mjs"):
                (folder / name).write_bytes(z.read("rhinelab-dew/sidecars/opening/" + name))
        env = dict(os.environ, USERPROFILE=tmp, HOME=tmp, ANTIGRAVITY_EXECUTABLE_DATA_DIR=str(data))
        env.pop("NODE_OPTIONS", None)
        script = """import {settings,effectsOnly,releaseBuild} from './bridge.mjs';
            console.log(JSON.stringify({prefs:settings(),effectsOnly,releaseBuild}))"""
        result = {}
        for sample in ("defaults", "first-voice", "switched-effects", "switched-voice"):
            file = data / "settings.json"
            if sample != "defaults":
                raw = (report / (sample + ".json")).read_bytes()
                file.write_bytes(raw)
            out = subprocess.run(["node", "--input-type=module", "-e", script], cwd=folder,
                                 env=env, capture_output=True, check=True, timeout=15)
            parsed = json.loads(out.stdout)
            assert parsed["effectsOnly"] is effects and parsed["releaseBuild"] is True
            p = parsed["prefs"]
            ext = p["ext"]
            active = (sample in ("switched-effects", "switched-voice") if effects else
                      sample in ("first-voice", "switched-effects"))
            assert p["muted"] is not active and p["whispers"] is active and ext["completionSound"] is active, sample
            if sample == "defaults":
                assert not file.exists() and p["mode"] == "short" and p["voice"] == "ja"
                assert not ext["completionEnabled"] and not ext["quietHoursEnabled"]
            else:
                assert file.read_bytes() == raw
                expected = dict(mode="full" if sample == "first-voice" else "short", enabled=True,
                                voice="zh", frame="contain", volume=62, live=False, switchMotion=False,
                                whisperMinutes=45, whisperVolume=25, showTimer=True,
                                speed=True, quota=True, landing="new", look="dark")
                extra = dict(quietHoursEnabled=True, quietHoursStart=1380, quietHoursEnd=420,
                             completionEnabled=True, completionBackgroundOnly=True,
                             completionMinSec=60, completionVolume=40, planTier="pro",
                             bodyFont="wenkai", codeFont="sarasa", fontScale=115,
                             chatBacking=10, codeBacking=15)
                if sample.startswith("switched-"):
                    extra["greetingName"] = "保留呼号"
                for group, profile in ((expected, p), (extra, ext)):
                    for key, value in group.items():
                        assert profile[key] == value, (bundle.name, sample, key, profile[key], value)
            result[sample] = dict(mode=p["mode"], voice=p["voice"], muted=p["muted"],
                                  rest=p["whispers"], taskSound=ext["completionSound"])
            print("PASS", bundle.name, sample, result[sample], flush=True)
        return result


if __name__ == "__main__":
    assert __debug__
    packages, report = map(Path, sys.argv[1:])
    checks = {ed: exercise(packages, report, ed == "effects") for ed in ("voice", "effects")}
    (report / "preference-readback.json").write_text(json.dumps(checks, indent=2), "utf8")
