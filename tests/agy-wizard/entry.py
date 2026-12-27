"""Start the exact local build on a fresh, non-interactive window desktop. Close only its own first screen."""
import ctypes as C
from ctypes import wintypes as W
from pathlib import Path
import hashlib, json, datetime, time, uuid, sys

U=C.WinDLL("user32",use_last_error=True)
K=C.WinDLL("kernel32",use_last_error=True)

class Startup(C.Structure):
    _fields_=[("size",W.DWORD),("reserved",W.LPWSTR),("desktop",W.LPWSTR),("title",W.LPWSTR),
              *((n,W.DWORD) for n in ("x","y","cx","cy","cols","rows","fill","flags")),
              ("show",W.WORD),("count",W.WORD),("extra",C.c_void_p),
              ("stdin",W.HANDLE),("stdout",W.HANDLE),("stderr",W.HANDLE)]

class Child(C.Structure):
    _fields_=[("process",W.HANDLE),("thread",W.HANDLE),("pid",W.DWORD),("tid",W.DWORD)]

def api(lib,name,res,*args):
    f=getattr(lib,name)
    f.restype=res
    f.argtypes=args
    return f

HANDLE,ptr=W.HANDLE,C.c_void_p
ENUM=C.WINFUNCTYPE(W.BOOL,W.HWND,W.LPARAM)
create=api(U,"CreateDesktopW",HANDLE,W.LPCWSTR,W.LPCWSTR,ptr,W.DWORD,W.DWORD,ptr)
close=api(U,"CloseDesktop",W.BOOL,HANDLE)
windows=api(U,"EnumDesktopWindows",W.BOOL,HANDLE,ENUM,W.LPARAM)
visible=api(U,"IsWindowVisible",W.BOOL,W.HWND)
caption=api(U,"GetWindowTextW",C.c_int,W.HWND,W.LPWSTR,C.c_int)
owner=api(U,"GetWindowThreadProcessId",W.DWORD,W.HWND,C.POINTER(W.DWORD))
post=api(U,"PostMessageW",W.BOOL,W.HWND,W.UINT,W.WPARAM,W.LPARAM)
spawn=api(K,"CreateProcessW",W.BOOL,W.LPCWSTR,W.LPWSTR,ptr,ptr,W.BOOL,W.DWORD,ptr,W.LPCWSTR,C.POINTER(Startup),C.POINTER(Child))
release=api(K,"CloseHandle",W.BOOL,HANDLE)
wait=api(K,"WaitForSingleObject",W.DWORD,HANDLE,W.DWORD)
exit_code=api(K,"GetExitCodeProcess",W.BOOL,HANDLE,C.POINTER(W.DWORD))

def check(ok):
    if not ok:
        raise C.WinError(C.get_last_error())

def now():
    return datetime.datetime.now().astimezone().isoformat(timespec="milliseconds")

def first(build,report):
    assert __debug__
    exe=build/"MorningDew-1.4.7-beta.1-Setup-win-x64.exe"
    with exe.open("rb") as stream:
        digest=hashlib.file_digest(stream,"sha256").hexdigest()
    assert digest==json.loads((report/"result.json").read_text("utf8"))["exe"]
    begin=now()
    name="MorningDew-QA-"+uuid.uuid4().hex
    # New private desktop only. Never switch or attach to the interactive desktop.
    desktop=create(name,None,None,0,0x0001|0x0002|0x0040|0x0080,None)
    check(desktop)
    child=Child()
    try:
        startup=Startup(size=C.sizeof(Startup),desktop=name)
        check(spawn(str(exe),None,None,None,False,0,None,str(exe.parent),C.byref(startup),C.byref(child)))
        release(child.thread)
        found={}
        @ENUM
        def visit(hwnd,unused):
            pid=W.DWORD()
            owner(hwnd,C.byref(pid))
            if pid.value==child.pid and visible(hwnd):
                title=C.create_unicode_buffer(512)
                caption(hwnd,title,len(title))
                if title.value:
                    found[hwnd]=title.value
            return True
        deadline=time.monotonic()+15
        while not found and wait(child.process,80)==258 and time.monotonic()<deadline:
            windows(desktop,visit,0)
        time.sleep(.45)
        windows(desktop,visit,0)
        for hwnd in found:
            pid=W.DWORD()
            owner(hwnd,C.byref(pid))
            if pid.value==child.pid:check(post(hwnd,0x0010,0,0))
        assert list(found.values())==["晨露 · Antigravity 安装向导　／　1.4.7 β1"],list(found.values())
        assert wait(child.process,10000)==0,"wizard did not exit"
        code=W.DWORD()
        check(exit_code(child.process,C.byref(code)))
        assert code.value==0,code.value
        proof=dict(begin=begin,end=now(),exe=digest,desktop="isolated",titles=list(found.values()),exit=code.value)
        (report/"entry.json").write_text(json.dumps(proof,ensure_ascii=False,indent=2),"utf8")
        print("PASS standalone process",proof)
    finally:
        if child.process:release(child.process)
        check(close(desktop))

if __name__=="__main__":
    first(*(Path(p).resolve() for p in sys.argv[1:]))
