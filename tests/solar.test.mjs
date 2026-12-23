import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const load=(file,name)=>runInNewContext(readFileSync(
  new URL('../studio/'+file+'.js',import.meta.url),'utf8')+'\n'+name);
const solar=load('solar','leafSolar'),catalog=load('cities','leafCities')();
const minute=60000;
function zone(t,tz){
  const previous=process.env.TZ;
  t.after(()=>{if(previous===undefined)delete process.env.TZ;else process.env.TZ=previous});
  process.env.TZ=tz;
}

test('offline lookup has unambiguous names, valid east-positive coordinates and pinyin',()=>{
  assert.equal(catalog.length,new Set(catalog.map(r=>r[0])).size);
  for(const [name,province,keys,lat,lon] of catalog){
    assert.ok(name&&province&&/^[a-z]+( [a-z]+)*$/.test(keys),name);
    assert.ok(Number.isFinite(lat)&&lat>15&&lat<54&&Number.isFinite(lon)&&lon>73&&lon<136,name);
  }
  assert.equal(catalog.filter(c=>c[2]==='fuzhou').length,2);
  assert.equal(catalog.find(c=>c[0]==='重庆')[4],106.56);
});

test('seasonal crossings agree with the Tokyo almanac within one minute',t=>{
  zone(t,'Asia/Tokyo');
  // National Astronomical Observatory of Japan. Tokyo, height 0 m.
  // https://eco.mtk.nao.ac.jp/koyomi/dni/2026/s1303.html (also s1306, s1309, s1312)
  for(const [date,rise,set] of [['03-20','05:45','17:52'],['06-21','04:25','19:00'],
    ['09-23','05:29','17:37'],['12-24','06:48','16:33']]){
    const at=h=>Date.parse('2026-'+date+'T'+h+':00+09:00');
    const day=solar(at('12:00'),35.6581,139.7414);
    assert.equal(day.today.length,2);
    assert.ok(Math.abs(day.today[0].at-at(rise))<minute,date+' sunrise');
    assert.ok(Math.abs(day.today[1].at-at(set))<minute,date+' sunset');
    assert.equal(day.tone,'light');assert.equal(day.next.tone,'dark');
  }
});

test('local midnight handles both DST boundaries and west longitudes',t=>{
  zone(t,'America/New_York');
  for(const [month,day,length] of [[2,8,23],[10,1,25]]){
    const midnight=+new Date(2026,month,day);
    const {tomorrow,today,tone}=solar(midnight,40.71,-74.01);
    assert.equal(tomorrow-midnight,length*60*minute);
    assert.equal(tone,'dark');assert.equal(today.length,2);
    const [rise,set]=today;
    assert.ok([6,7].includes(new Date(rise.at).getHours()));
    assert.ok([16,17,18,19].includes(new Date(set.at).getHours()));
    for(const event of today){
      const before=solar(event.at-1,40.71,-74.01),after=solar(event.at,40.71,-74.01);
      assert.equal(before.next.at,event.at);
      assert.notEqual(before.tone,event.tone);assert.equal(after.tone,event.tone);
      assert.ok(after.next.at>event.at);
    }
  }
});

test('daylight is independent of the device zone even across the date line',t=>{
  zone(t,'Pacific/Kiritimati');
  const now=Date.parse('2026-12-24T20:00:00Z');
  const a=solar(now,-33.87,151.21);
  process.env.TZ='Pacific/Honolulu';
  const b=solar(now,-33.87,151.21);
  assert.equal(a.tone,'light');assert.equal(b.tone,a.tone);
  assert.equal(a.next.at,b.next.at);
  assert.equal(a.today.length,2);assert.equal(b.today.length,2);
});

test('polar day, polar night and short daylight entirely between half-hour samples',t=>{
  zone(t,'UTC');
  const summer=Date.parse('2026-06-21T12:00:00Z'),winter=Date.parse('2026-12-21T12:00:00Z');
  for(const [stamp,lat,tone] of [[summer,69.65,'light'],[winter,69.65,'dark'],[winter,-90,'light'],[summer,-90,'dark']]){
    const result=solar(stamp,lat,18.96);
    assert.equal(result.tone,tone);assert.equal(result.today.length,0);assert.equal(result.next,undefined);
  }
  const {today}=solar(winter,67.39,3.3);
  assert.equal(today.length,2);
  assert.ok(today[1].at-today[0].at<15*minute);
  assert.equal(solar((today[1].at+today[0].at)/2,67.39,3.3).tone,'light');
});
