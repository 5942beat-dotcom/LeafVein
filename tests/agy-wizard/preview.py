"""Compile a local-only walkthrough of the test screenshots, without an executable or install APIs."""
from pathlib import Path
import base64, hashlib, json, re, sys

def main(report,output):
    info=json.loads((report/"result.json").read_text("utf8"))
    assert len(info["exe"])==64
    frames={}
    for key,frame in info["pictures"].items():
        # The moved-profile test reports physical paths and is not part of the walkthrough.
        if key in ("02-links", "02-links-detail"):
            continue
        if not re.fullmatch(r"(0[1-6]-[a-z-]+|L0[4678]|Help|About|AboutFx)",key):
            continue
        png=(report/(key+".png")).read_bytes()
        assert hashlib.sha256(png).hexdigest()==frame["sha"]
        if frame["dialog"]:
            frames[key]={"dialog":frame["dialog"]}
            continue
        assert frame["w"]>1024 and frame["h"]>700
        if not frame["elements"]:frame["elements"]={}
        frame["src"]="data:image/png;base64,"+base64.b64encode(png).decode()
        frames[key]=frame
    assert "01-editions" in frames and "L08" in frames
    template=Path(__file__).with_suffix(".html").read_text("utf8")
    data=json.dumps(frames,separators=(",",":"),ensure_ascii=False).replace("<",r"\u003c")
    html=template.replace("__SCENES__",data)
    assert not re.search(r'(?i)[AB]:[/\\]+Codex|[C]:[/\\]+Users[/\\]+Administrator|127[.]0[.]0[.]1:\d+',html)
    output.write_text(html,"utf8",newline="\n")
    print(len(frames),"screens & dialogs",output.stat().st_size,"bytes")

if __name__=="__main__":
    assert __debug__
    main(*(Path(p).resolve() for p in sys.argv[1:]))
