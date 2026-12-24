import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';

const {leafSpeedClock,leafTokenWeight}=vm.runInNewContext(
  readFileSync(new URL('../studio/leaf-usage.js',import.meta.url),'utf8')+
  '\n({leafSpeedClock,leafTokenWeight})'
);
const usage=(n,chunk=n)=>({
  total:{outputTokens:n,inputTokens:999999,cachedInputTokens:800000},
  last:{outputTokens:chunk,reasoningOutputTokens:7}
});

test('settled intervals use output only, with monotonic local elapsed time',()=>{
  const meter=leafSpeedClock();
  meter.reset(1000);
  meter.account(usage(5240,240),5000);
  assert.equal(meter.read(5000).mode,'measured');
  assert.equal(meter.read(5000).rate,60);
  assert.equal(meter.account(usage(5240,240),6000),false);
  meter.account(usage(5270,200),6500);
  assert.equal(meter.read(6500).rate,20);
  assert.equal(meter.read(12500).mode,'held');
  assert.equal(meter.read(12500).rate,20);
  meter.reset();assert.equal(meter.read(12500),null);
});

test('joining late, rollover and a suspended clock never turn the accumulated total into a speed',()=>{
  const meter=leafSpeedClock();
  meter.account(usage(90100),8000);
  assert.equal(meter.read(8000),null);
  meter.account(usage(90120),10000);
  assert.equal(meter.read(10000).rate,10);
  meter.account(usage(12),12000);
  assert.equal(meter.read(12000),null);
  meter.account(usage(32),13000);
  assert.equal(meter.read(13000).rate,20);
  meter.account(usage(300),713000);
  assert.equal(meter.read(713000),null);
  meter.reset(715000);
  meter.account(usage(12,90),716000);
  assert.equal(meter.read(716000),null);
});

test('invalid and clustered events do not overwrite a valid sample or lose tokens',()=>{
  const meter=leafSpeedClock();
  meter.reset(0);
  meter.account(usage(80),2000);
  for(const n of [-1,0.1,NaN,Infinity,null,'8192',undefined]){
    assert.equal(meter.account(usage(n),2050),false);
  }
  assert.equal(meter.account(usage(84),2160),false);
  assert.equal(meter.read(2200).rate,40);
  meter.account(usage(92),2600);
  assert.equal(meter.read(2600).rate,20);
});

test('short bursts need a time span, stale windows and resets discard live readings',()=>{
  const meter=leafSpeedClock();
  assert.equal(leafTokenWeight(''),0);
  assert.equal(leafTokenWeight('x'.repeat(20000)),0);
  assert.ok(leafTokenWeight('生态科')>0);
  meter.add(3,0);meter.add(1,50);
  assert.equal(meter.read(620).mode,'waiting');
  meter.add(4,800);
  assert.equal(meter.read(800).mode,'live');
  assert.equal(meter.read(800).rate,5/.8); // 3 already present at the first observation
  meter.add(6,2100);meter.add(9,3300);
  // At 400 ms, only the last 400/750 of the interval from 50 to 800 remains.
  assert.ok(Math.abs(meter.read(3400).rate-(4*400/750+6+9)/3)<1e-8);
  assert.equal(meter.read(6300),null);
  meter.add(20,7500);meter.add(20,8200);
  meter.reset();
  assert.equal(meter.read(8400),null);
});

test('the untimed first batch and renderer polling phase do not inflate throughput',()=>{
  for(const first of [1,4000]){
    const meter=leafSpeedClock();
    let last=87;
    meter.add(first,last);
    for(const now of [490,890,1290,1698,2101,2503,2904,3306,3708,4109,4511,4912]){
      meter.add((now-last)*.028,now);
      const view=meter.read(now);
      if(now>=890)assert.ok(Math.abs(view.rate-28)<1e-8);
      last=now;
    }
    meter.add(5000,9000);
    assert.equal(meter.read(9000).mode,'waiting');
    meter.add(16,9800);
    assert.equal(meter.read(9800).rate,20);
    meter.clearStream();
    assert.equal(meter.read(9900),null);
  }
});

test('continuous raw events, pauses and the left edge of a three-second window',()=>{
  const meter=leafSpeedClock();
  for(let i=0;i<=600;i++)meter.add(.3,i*10);
  assert.ok(Math.abs(meter.read(6000).rate-30)<1e-8);
  assert.ok(Math.abs(meter.read(7500).rate-15)<1e-8);
  assert.equal(meter.read(9000),null);
  meter.add(5,9200);meter.add(Infinity,9400);meter.add(50,100);meter.add(20,NaN);
  assert.equal(meter.read(10200).mode,'waiting');
});

test('new text preserves short Han words, code and digit groups across transport splits',()=>{
  assert.equal(leafTokenWeight('数据库'),1);
  assert.equal(leafTokenWeight('123456'),2);
  for(const text of ['数据库','输出速度和剩余额度','从温室走到食堂，路边的花也开了。','openPanel(123456) + nextItem','用 3 秒统计 100 tokens。']){
    const total=leafTokenWeight(text);
    for(let i=1;i<text.length;i++){
      const edge={};
      const n=leafTokenWeight(text.slice(0,i),edge)+leafTokenWeight(text.slice(i),edge);
      assert.ok(Math.abs(n-total)<1e-8,text+' @ '+i);
      assert.ok((edge.tail||'').length<=3);
    }
  }
});
