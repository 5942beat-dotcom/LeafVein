// Apparent sunrise at a level horizon. Solar coordinates from USNO
// https://aa.usno.navy.mil/faq/sun_approx and the 90.833° zenith from
// https://gml.noaa.gov/grad/solcalc/solareqns.PDF. Longitude is east-positive.
function leafSolar(now,latitude,longitude){
  const rad=Math.PI/180,day=86400000;
  const sinLat=Math.sin(latitude*rad),cosLat=Math.cos(latitude*rad);
  const horizon=Math.sin(.833*rad);
  function above(ms){
    const d=ms/day-10957.5; // Days from J2000 noon UTC.
    const g=(357.529+.98560028*d)*rad,mean=280.459+.98564736*d;
    const e=(23.439-.00000036*d)*rad;
    const l=(mean+1.915*Math.sin(g)+.020*Math.sin(2*g))*rad;
    const rightAscension=Math.atan2(Math.cos(e)*Math.sin(l),Math.cos(l));
    const declinationSin=Math.sin(e)*Math.sin(l);
    const angle=((ms%day)/240000-180+longitude+mean)*rad-rightAscension;
    return sinLat*declinationSin+cosLat*Math.sqrt(1-declinationSin**2)*Math.cos(angle)+horizon;
  }

  // Crossings use UTC instants. Only the calendar labels and end of day
  // depend on the device time zone (local days can be 23 or 25 hours).
  const date=new Date(now);
  const midnight=offset=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+offset).getTime();
  const start=midnight(0),tomorrow=midnight(1),end=midnight(2);
  const step=30*60000,events=[];
  function segment(a,b){
    const before=above(a)>=0;
    if(before===(above(b)>=0))return;
    while(b-a>1){
      const mid=Math.floor((a+b)/2);
      if((above(mid)>=0)===before)a=mid;else b=mid;
    }
    if(b>=start&&b<end)events.push({at:b,tone:before?'dark':'light'});
  }
  // A very short polar day or night can fit between two samples. Split
  // at each local maximum/minimum before bracketing the two crossings.
  let left=start-step;
  for(let t=start;t<=end+step;t+=step){
    const prev=above(t-step),cur=above(t),next=above(t+step);
    const sign=cur>prev&&cur>=next?1:cur<prev&&cur<=next?-1:0;
    if(!sign)continue;
    let a=t-step,b=t+step;
    while(b-a>2){
      const third=Math.floor((b-a)/3);
      if(sign*above(a+third)<sign*above(b-third))a+=third;else b-=third;
    }
    segment(left,a+1);
    left=a+1;
  }
  if(left<end)segment(left,end);
  return {tone:above(now)>=0?'light':'dark',tomorrow,
    today:events.filter(e=>e.at<tomorrow),next:events.find(e=>e.at>now)};
}
