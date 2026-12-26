// LeafVein controls adapted for Antigravity. Copyright (c) 2026 5942beat-dotcom and LeafVein contributors, MIT. See LICENSE-LeafVein.txt.
/* Offline city index · public-wheels/china-cities · adapted by LeafVein
MIT License

Copyright (c) 2017 Drfish

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
// Coordinates are CSS-pixel offsets from the native responsive print, not
// absolute screen positions. Screen fitting never rewrites a saved preference.
function leafLayoutModel(){
  const layers=['portrait','logo','meter'];
  const limits={x:[-4096,4096],y:[-4096,4096],size:[40,175],opacity:[5,100]};
  const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
  const blank=()=>({x:0,y:0,size:100,opacity:100,show:true});
  const defaults=()=>({v:1,protect:true,pair:true,portrait:blank(),logo:blank(),meter:blank()});
  function read(raw){
    if(!raw || raw.v!==1 || typeof raw.protect!=='boolean' || typeof raw.pair!=='boolean')return null;
    const result=defaults();
    result.protect=raw.protect;result.pair=raw.pair;
    for(const k of layers){
      const value=raw[k];
      if(typeof value?.show!=='boolean')return null;
      for(const [prop,[lo,hi]] of Object.entries(limits)){
        if(!Number.isInteger(value[prop])||value[prop]<lo||value[prop]>hi)return null;
        result[k][prop]=value[prop];
      }
      result[k].show=value.show;
    }
    return result;
  }
  function parse(text){
    if(typeof text!=='string'||text.length>1024)return null;
    try{return read(JSON.parse(text))}catch{return null}
  }
  function fit(key,raw,frame,screen,protect){
    const {w,h}=screen,{cx,cy,width,height}=frame;
    const side=key==='portrait'?'right':'left';
    const l=protect&&side==='right'?screen.rightStart:4;
    const r=protect&&side==='left'?screen.leftEnd:w-4;
    const t=protect?10:5,b=(protect?screen.band:h)-5;
    const limit=protect?Math.floor(100*Math.min((r-l)/Math.max(1,width),(b-t)/Math.max(1,height))):175;
    const cap=clamp(limit,40,175);
    const size=Math.min(raw.size,cap);
    const hw=width*size/200,hh=height*size/200;
    const horizontal=protect?hw:Math.min(18,hw);
    const vertical=protect?hh:Math.min(18,hh);
    function bounds(start,end,center,margin){
      const a=Math.max(-4096,Math.ceil(start+margin-center)),z=Math.min(4096,Math.floor(end-margin-center));
      return a<=z?[a,z]:[0,0];
    }
    const xRange=bounds(l,r,cx,horizontal),yRange=bounds(t,b,cy,vertical);
    const x=clamp(raw.x,...xRange),y=clamp(raw.y,...yRange);
    // Once the gutter can no longer carry a recognizable silhouette or
    // seal, collapse the layer without changing the saved size.
    const minWidth=screen.compact&&key==='portrait'?(screen.bust?35:64):screen.compact&&key==='logo'?28:10;
    const missing=width<minWidth||height<10||h<90||(protect&&limit<40);
    return {key,x,y,size,cap,xRange,yRange,opacity:raw.opacity,show:raw.show,missing,
      limited:!missing&&(x!==raw.x||y!==raw.y||size!==raw.size),
      left:cx+x-hw,top:cy+y-hh,width:2*hw,height:2*hh};
  }
  function solve(value,geometry){
    const result={};
    for(const key of layers)result[key]=fit(key,value[key],geometry[key],geometry,value.protect);
    const {logo,meter}=result;
    if(value.pair && logo.show && meter.show && !logo.missing && !meter.missing &&
       logo.left<meter.left+meter.width && meter.left<logo.left+logo.width){
      const [first,last]=logo.top+logo.height/2<=meter.top+meter.height/2?[logo,meter]:[meter,logo];
      const gap=Math.ceil(first.top+first.height+8-last.top);
      if(gap>0){
        const down=Math.min(gap,last.yRange[1]-last.y);
        const up=Math.min(gap-down,first.y-first.yRange[0]);
        last.y+=down;last.top+=down;first.y-=up;first.top-=up;
        meter.separated=logo.separated=!!(down||up);
      }
    }
    return result;
  }
  // Linking changes only relative motion. Size and opacity always belong to
  // the selected layer. Intersect both bounds to keep the measured gap.
  function axes(state,fitted,key){
    const a=fitted[key],other=key==='meter'?'logo':'meter';
    const pair=state.pair && key!=='portrait' && a.show && fitted[other].show && !a.missing && !fitted[other].missing;
    const keys=pair?[key,other]:[key];
    const range=axis=>{
      const min=Math.max(...keys.map(k=>fitted[k][axis+'Range'][0]-fitted[k][axis]));
      const max=Math.min(...keys.map(k=>fitted[k][axis+'Range'][1]-fitted[k][axis]));
      return [a[axis]+min,a[axis]+max];
    };
    return {keys,x:range('x'),y:range('y'),size:[40,a.cap],opacity:[5,100]};
  }
  function edit(state,fitted,key,patch){
    const next=read(state),ranges=axes(state,fitted,key),a=fitted[key];
    for(const prop of Object.keys(limits)){
      if(!Number.isFinite(patch[prop]))continue;
      const value=clamp(Math.round(patch[prop]),...ranges[prop]);
      if(prop==='x'||prop==='y'){
        for(const k of ranges.keys)next[k][prop]=fitted[k][prop]+value-a[prop];
      }else next[key][prop]=value;
    }
    return next;
  }
  return {layers,defaults,read,parse,solve,axes,edit,clamp};
}
const names=new Set(["北京","东城","西城","上海","黄浦","长宁","静安","普陀","虹口","杨浦","天津","和平","河东","河西","南开","河北","红桥","重庆","渝中","大渡口","江北","沙坪坝","九龙坡","南岸","开州","哈尔滨","齐齐哈尔","牡丹江","佳木斯","绥化","黑河","大兴安岭","伊春","大庆","七台河","鸡西","鹤岗","双鸭山","长春","吉林","延边","四平","通化","白城","辽源","松原","白山","沈阳","大连","鞍山","抚顺","本溪","丹东","锦州","营口","阜新","辽阳","铁岭","朝阳","盘锦","葫芦岛","呼和浩特","包头","乌海","乌兰察布","通辽","赤峰","鄂尔多斯","巴彦淖尔","锡林郭勒","呼伦贝尔","兴安盟","阿拉善盟","石家庄","保定","张家口","承德","唐山","廊坊","沧州","衡水","邢台","邯郸","秦皇岛","太原","大同","阳泉","晋中","长治","晋城","临汾","运城","朔州","忻州","吕梁","西安","咸阳","延安","榆林","渭南","商洛","安康","汉中","宝鸡","铜川","杨凌","济南","青岛","淄博","德州","烟台","潍坊","济宁","泰安","临沂","菏泽","滨州","东营","威海","枣庄","日照","莱芜","聊城","乌鲁木齐","克拉玛依","石河子","昌吉","吐鲁番","巴音郭楞","阿拉尔","阿克苏","喀什","伊犁","塔城","哈密","和田","阿勒泰","克州","博尔塔拉","图木舒克","五家渠","铁门关","拉萨","日喀则","山南","林芝","昌都","那曲","阿里","西宁","海东","黄南","海南","果洛","玉树","海西","海北","兰州","定西","平凉","庆阳","武威","金昌","张掖","酒泉","天水","陇南","临夏","甘南","白银","嘉峪关","银川","石嘴山","吴忠","固原","中卫","郑州","安阳","新乡","许昌","平顶山","信阳","南阳","开封","洛阳","商丘","焦作","鹤壁","濮阳","周口","漯河","驻马店","三门峡","济源","南京","无锡","镇江","苏州","南通","扬州","盐城","徐州","淮安","连云港","常州","泰州","宿迁","武汉","襄阳","鄂州","孝感","黄冈","黄石","咸宁","荆州","宜昌","恩施","十堰","神农架","随州","荆门","天门","仙桃","潜江","杭州","湖州","嘉兴","宁波","绍兴","台州","温州","丽水","金华","衢州","舟山","合肥","蚌埠","芜湖","淮南","马鞍山","安庆","宿州","阜阳","亳州","黄山","滁州","淮北","铜陵","宣城","六安","池州","福州","厦门","宁德","莆田","泉州","漳州","龙岩","三明","南平","钓鱼岛","南昌","九江","上饶","抚州","宜春","吉安","赣州","景德镇","萍乡","新余","鹰潭","长沙","湘潭","株洲","衡阳","郴州","常德","益阳","娄底","邵阳","岳阳","张家界","怀化","永州","湘西","贵阳","遵义","安顺","黔南","黔东南","铜仁","毕节","六盘水","黔西南","成都","攀枝花","自贡","绵阳","南充","达州","遂宁","广安","巴中","泸州","宜宾","内江","资阳","乐山","眉山","凉山","雅安","甘孜","阿坝","德阳","广元","广州","韶关","惠州","梅州","汕头","深圳","珠海","佛山","肇庆","湛江","江门","河源","清远","云浮","潮州","东莞","中山","阳江","揭阳","茂名","汕尾","昆明","大理","红河","曲靖","保山","文山","玉溪","楚雄","普洱","昭通","临沧","怒江","迪庆","丽江","德宏","西双版纳","南宁","崇左","柳州","来宾","桂林","梧州","贺州","贵港","玉林","百色","钦州","河池","北海","防城港","海口","三亚","东方","临高","澄迈","儋州","昌江","白沙","琼中","定安","屯昌","琼海","文昌","保亭","万宁","陵水","乐东","五指山","三沙","香港","澳门","台北","高雄","台中"])
export const knownCity=name=>names.has(name)
export {leafLayoutModel}
