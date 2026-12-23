// The design master is 1920 × 1080 units, output at 2×. No remote images.
const $=id=>document.getElementById(id);
const art=$('sheet');
const makeCanvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
const makeImage=async src=>{const image=new Image();image.src=src;await image.decode();return image;};
function inkText(c,text,x,y,size,color,align='left',weight=500,spacing=0,max=800,font='Arial,sans-serif'){
  c.fillStyle=color;c.textAlign=align;c.font=weight+' '+size+'px '+font;
  c.letterSpacing=spacing+'px';c.fillText(text,x,y,max);c.letterSpacing='0px';
}
function stroke(c,d,color,width=1){
  c.lineWidth=width;c.strokeStyle=color;c.stroke(typeof d==='string'?new Path2D(d):d);
}
function circle(c,x,y,r,color,w=0) {
  c.beginPath();c.arc(x,y,r,0,2*Math.PI);
  if(w){c.lineWidth=w;c.strokeStyle=color;c.stroke()}else{c.fillStyle=color;c.fill()}
}
// Draw a fan-shaped leaf as a bundle of irregular radial veins. The seeded
// serrations stay fixed while dragging the scale and opacity controls.
function fan(c,x,y,size,theta,seed,hue){
  c.save(); c.translate(x,y); c.rotate(theta); c.scale(size,size);
  let state=seed;const rand=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const gradient=c.createLinearGradient(0,-118,12,2);
  gradient.addColorStop(0,hue[0]);gradient.addColorStop(.53,hue[1]);gradient.addColorStop(1,hue[2]);
  const leaf=new Path2D();leaf.moveTo(0,0);
  const tips=[];
  for(let j=0;j<=158;j++){
    const t=j/158*2-1, angle=t*1.103+.09*Math.sin(2*t);
    const r=104-27*Math.pow(Math.abs(t),2)-23*Math.exp(-Math.abs(t+.085)*33)+
      Math.sin(t*18+seed)*2.4+Math.sin(t*56+seed)*1.5+rand()*3.4;
    const xx=r*Math.sin(angle),yy=-r*Math.cos(angle);
    if(!j)leaf.bezierCurveTo(-12,-14,-61,-14,xx,yy);
    else leaf.lineTo(xx,yy);
    tips.push([xx,yy]);
  }
  leaf.bezierCurveTo(54,-12,17,-19,0,0);leaf.closePath();
  c.fillStyle=gradient;c.fill(leaf);stroke(c,leaf,hue[2],.75);c.clip(leaf);
  for(let i=0;i<tips.length;i++){
    const [x1,y1]=tips[i],v=new Path2D();v.moveTo(0,1);
    v.bezierCurveTo(x1*.14,y1*.4,x1*.68,y1*.57,x1,y1);
    stroke(c,v,i%3?'#fffbe8a6':'#1f413b76',i%3?.34:.6);
  }
  c.restore();
}
function ginkgo(c){
  const greens=['#b8b771','#699571','#224f48'],blue=['#9ebfa7','#477971','#143d40'],amber=['#f0c76d','#d5983d','#a35228'];
  c.save();c.translate(1721,742);
  const branches=[
    ['M-39 96 Q-69 -48 -8 -212 Q32 -331 -6 -379',-6,-379,1.26,-.18,greens],
    ['M-27 -143 Q-10 -234 55 -268',55,-268,1.07,.71,blue],
    ['M4 -263 Q-28 -319 -80 -301',-80,-301,.86,-1.05,blue],
    ['M-10 -208 Q-48 -250 -89 -207',-89,-207,.93,-.78,greens],
    ['M-41 -59 Q3 -149 76 -143',76,-143,.91,1.04,greens],
    ['M-45 -22 Q-72 -62 -91 -93',-91,-93,.8,-.84,amber],
    ['M-35 -90 Q18 -178 9 -182',9,-182,.92,-.11,amber],
    ['M-45 24 Q-9 -67 51 -61',51,-61,.96,.62,blue]
  ];
  for(const [d] of branches){stroke(c,d,'#355345',2);stroke(c,d,'#c5b87c',.85)}
  for(let j=0;j<branches.length;j++){const [,x,y,s,a,h]=branches[j];fan(c,x,y,s,a,j+8,h)}
  c.restore();
}
function trimAlpha(img) {
  const s=Math.min(1,560/Math.max(img.width,img.height));
  const t=makeCanvas(Math.max(1,Math.round(img.width*s)),Math.max(1,Math.round(img.height*s)));
  const c=t.getContext('2d');c.drawImage(img,0,0,t.width,t.height);
  const buf=c.getImageData(0,0,t.width,t.height).data;
  let minX=t.width,minY=t.height,maxX=-1,maxY=-1;
  for(let j=3;j<buf.length;j+=4){
    if(buf[j]<15)continue;
    const i=(j-3)/4,x=i%t.width,y=Math.floor(i/t.width);
    if(x<minX)minX=x;if(y<minY)minY=y;if(x>maxX)maxX=x;if(y>maxY)maxY=y;
  }
  if(maxX<0)throw Error('这张图片没有可见像素。');
  const x=Math.max(0,minX-2),y=Math.max(0,minY-2);
  return [x*img.width/t.width,y*img.height/t.height,(Math.min(t.width,maxX+3)-x)*img.width/t.width,
    (Math.min(t.height,maxY+3)-y)*img.height/t.height];
}
function printField(c,dark){
  const line=dark?'#bcbcbc':'#395445',ink=dark?'#e3e3e3':'#1e2d29',gold=dark?'#f59c58':'#d98037';
  const paper=dark?'#181818':'#ffffff';
  c.fillStyle=paper;c.fillRect(0,0,1920,1080);
  for(const x of [320,1536]){
    const wash=c.createRadialGradient(x+196,492,18,x+196,492,478);
    wash.addColorStop(0,dark?'#252525':'#f1f2ec');wash.addColorStop(1,paper);
    c.fillStyle=wash;c.fillRect(x,100,384,852);
    for(let i=1;i<18;i++)for(let j=0;j<38;j++) {
      c.globalAlpha=.19*Math.min(1,(j+1)/5,(38-j)/5,i/4,(18-i)/4);
      circle(c,x+22*i,130+j*21,.84,line)
    }
    c.globalAlpha=1;
  }
  {
    c.save();c.translate(371,154);
    stroke(c,'M1 29Q3 -4 34 2Q38 29 1 29M1 29L25 10M16 18L16 10M10 22L23 22M37 29Q39 -4 70 2Q74 29 37 29M37 29L61 10M51 18L51 10M46 22L59 22',ink,2.7);
    stroke(c,'M87 0V33 M116 61H174',line,.6);
    inkText(c,'LEAFVEIN',103,17,22,ink,'left',750,.9);
    inkText(c,'BOTANICAL ARCHIVE',104,33,9.5,line,'left',500,1.2);
    c.fillStyle=gold;c.fillRect(1,58,6,6);
    inkText(c,'ANALYSIS OS',17,65,11,line,'left',500,1.2);
    for(let i=0;i<3;i++)circle(c,186+i*10,61,2.9,'#83ab46',1.2);
    c.restore();
  }
  c.save();c.globalAlpha=.33;
  stroke(c,'M1550 630V151H1885V298 M1885 392V904H1550V806 M1557 196V158H1609 M1826 898H1878V853',line,.8);
  for(let i=0;i<4;i++)circle(c,i%2?1871:1564,i<2?165:890,2.3,line,.8);
  c.globalAlpha=.16;
  for(let j=0;j<2;j++)circle(c,1718,551,139+j*8,line,.7);
  for(let i=0;i<60;i++){
    const a=i*.104719755,r=i%5?153:158;
    stroke(c,'M'+(1718+Math.cos(a)*150)+' '+(551+Math.sin(a)*150)+'L'+(1718+Math.cos(a)*r)+' '+(551+Math.sin(a)*r),line,.9);
  }
  c.restore();stroke(c,'M1550 184V151H1590 M1845 904H1885V870',gold,1.7);
  stroke(c,'M1650 849V877',line,.65);
  inkText(c,'LV',1579,868,34,ink,'left',700,1.4);
  inkText(c,'BOTANICAL',1580,881,8,ink,'left',500,.9);
  inkText(c,'自然档案',1668,860,13,line,'left',500,2);
  inkText(c,'FIELD STUDIES',1668,877,10,line,'left',500,1.3);
  c.fillStyle=gold;c.fillRect(1839,868,10,2);
  c.fillStyle='#83ab46';c.fillRect(1579,233,6,6);
  inkText(c,'LV01',1594,241,13.5,ink,'left',600,1.1);
  for(let i=0;i<5;i++)stroke(c,'M'+(1652+i*8)+' 241l6 -9',gold,2.6);
  c.fillStyle=ink;c.fillRect(1738,226,92,18);
  inkText(c,'SPECIMEN',1784,239,10,paper,'center',600,1.5);
  for(let i=0;i<3;i++)circle(c,1844+i*10,236,3,'#83ab46',1.1);
}
const plate=makeCanvas(768,1728);
const field=makeCanvas(3840,2160);
let cachedTone='';
function drawPrint(dst,s,portrait,reference){
  const dark=s.tone==='dark',c=dst.getContext('2d',{alpha:false});
  c.save();c.setTransform(dst.width/1920,0,0,dst.height/1080,0,0);
  c.fillStyle=dark?'#181818':'#fff';c.fillRect(0,0,1920,1080);
  if(s.source==='print' && reference){
    c.globalAlpha=s.opacity/100;
    c.drawImage(reference,0,0,1920,1080);
    c.restore();return;
  }
  if(cachedTone!==s.tone){
    const f=field.getContext('2d');f.setTransform(2,0,0,2,0,0);
    printField(f,dark);cachedTone=s.tone;
  }
  c.drawImage(field,0,0,1920,1080);
  c.save();c.globalAlpha=.14;
  inkText(c,s.title||'ARCHIVE',1718,210,40,dark?'#dfdfdf':'#1d3029','center',800,3.6,290);
  c.restore();
  const g=plate.getContext('2d');
  g.save();g.resetTransform();g.clearRect(0,0,768,1728);
  g.setTransform(2,0,0,2,-3072,-216);
  const z=s.zoom/100;
  g.translate(1719+s.x,554+s.y);g.scale(z,z);g.translate(-1719,-554);
  if(s.source==='custom' && portrait){
    const [x,y,w,h]=portrait.crop,k=Math.min(362/w,569/h);
    g.filter='saturate('+s.color+'%)';
    g.imageSmoothingQuality='high';
    g.drawImage(portrait.img,x,y,w,h,1719-w*k*.5,554-h*k*.5,w*k,h*k);
  }else ginkgo(g);
  g.restore();
  g.save();g.setTransform(2,0,0,2,-3072,-216);
  const fade=g.createLinearGradient(0,249,0,834);
  fade.addColorStop(0,'transparent');fade.addColorStop(.06,'black');fade.addColorStop(.8,'black');fade.addColorStop(1,'transparent');
  g.globalCompositeOperation='destination-in';g.fillStyle=fade;g.fillRect(1536,108,384,864);
  if(s.dots){
    const mask=new Path2D();mask.rect(1536,108,384,589);
    for(let j=0;j<35;j++)for(let i=0;i<98;i++){
      const x=1536+i*4+(j%2)*2,y=697+j*4,r=3.12*(1-j/35);
      mask.moveTo(x+r,y);mask.arc(x,y,r,0,Math.PI*2);
    }
    g.fillStyle='#000';g.fill(mask);
  }
  g.restore();
  c.globalAlpha=s.opacity/100;c.globalCompositeOperation=dark?'screen':'multiply';
  c.drawImage(plate,1536,108,384,864);c.restore();
}
