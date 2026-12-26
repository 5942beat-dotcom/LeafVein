import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {existsSync, copyFileSync, mkdtempSync, unlinkSync, rmdirSync} from 'node:fs';
import path from 'node:path';
import {tmpdir} from 'node:os';

// Use the actual Windows PowerShell host, with just the entry point in a fresh
// folder. Any attempt to load desktop integration would fail before launch.
test('PowerShell 5.1 dry runs stop before desktop checks and writes',
  {skip:process.platform !== 'win32'}, () => {
    const dir=mkdtempSync(path.join(tmpdir(),'LeafVein WhatIf '));
    const script=path.join(dir,'LeafVein.ps1');
    const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe');
    copyFileSync(new URL('../engine/LeafVein.ps1',import.meta.url),script);
    try {
      for(const action of ['Open','Original','Apply','Default','Settings','Check','Doctor','Restore']){
        const run=spawnSync(shell,['-NoLogo','-NoProfile','-NonInteractive','-STA',
          '-File',script,'-Action',action,'-WhatIf'],{
          env:{...process.env,LOCALAPPDATA:dir},windowsHide:true,encoding:'utf8',timeout:12000
        });
        assert.equal(run.status,0,action+' '+(run.error||run.stderr));
        assert.match(run.stdout,/LeafVein/);
        assert.equal(existsSync(path.join(dir,'LeafVein')),false);
      }
    } finally {
      unlinkSync(script);
      rmdirSync(dir);
    }
  });
