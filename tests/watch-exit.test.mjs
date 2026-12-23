import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {setTimeout as wait} from 'node:timers/promises';

const injector=fileURLToPath(new URL('../engine/scripts/injector.mjs',import.meta.url));
const theme=fileURLToPath(new URL('../themes',import.meta.url));

// Empty list = the native tray is still running. Closing the one browser
// connection is the exit event. No real app, profile or credentials.
for(const mode of ['empty','retry','listing']){
  test('watch ends with its original browser during '+mode,{timeout:12000},async t=>{
    let calls=0,socket,child;
    const ready=Promise.withResolvers();
    const server=createServer((req,res)=>{
      if(req.url==='/json/version'){
        return res.end(JSON.stringify({webSocketDebuggerUrl:'ws://127.0.0.1:'+server.address().port+'/devtools/browser/fixture'}));
      }
      if(req.url!=='/json/list'){res.writeHead(404).end();return}
      calls++;
      if(mode==='listing'){ready.resolve();return}
      if(mode==='retry'){res.writeHead(503).end();if(calls===2)ready.resolve();return}
      res.end('[]');
      if(calls===2)ready.resolve();
    });
    server.on('upgrade',(req,stream)=>{
      if(req.url!=='/devtools/browser/fixture'||socket)return stream.destroy();
      socket=stream;
      const accept=createHash('sha1').update(req.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
      stream.write(['HTTP/1.1 101 Switching Protocols','Connection: Upgrade','Upgrade: websocket','Sec-WebSocket-Accept: '+accept,'',''].join('\r\n'));
    });
    t.after(()=>{
      if(child&&child.exitCode===null)child.kill();
      socket?.destroy();
      server.closeAllConnections();server.close();
    });
    server.listen(0,'127.0.0.1');
    await once(server,'listening');
    child=spawn(process.execPath,[injector,'--watch','--browser-id','fixture','--port',String(server.address().port),'--theme-dir',theme],
      {windowsHide:true,stdio:['ignore','ignore','pipe'],env:{...process.env,LEAFVEIN_USAGE_CLI:''}});
    let logs='';
    child.stderr.on('data',b=>logs+=b);
    const exit=once(child,'exit');
    await Promise.race([ready.promise,exit.then(()=>{throw Error('premature exit '+logs)})]);
    await wait(90);
    assert.equal(child.exitCode,null);
    const before=calls;
    const start=performance.now();
    socket.destroy();
    const [code]=await exit;
    const elapsed=Math.round(performance.now()-start);
    t.diagnostic('browser closed to process exit '+elapsed+' ms');
    assert.equal(code,0,logs);
    assert.equal(calls,before,'must not reconnect to a reused port');
    assert.ok(elapsed<950,'blocked in poll or retry after quit');
  });
}
