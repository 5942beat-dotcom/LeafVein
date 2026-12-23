// Geometry is in CSS pixels throughout. The movie, the opening in the paper
// and the edge fades always share the same source-to-window transform.
function leafFrame(w,h,mode,cut,sw=1920,sh=1080){
  const fit=Math.min(w/sw,h/sh),fill=Math.max(w/sw,h/sh);
  // 16:9 master, critical ink at 3.6% on the left and the small satellite
  // bead within 1% of the right edge. Keep both on narrow displays. A little
  // more paper can be trimmed vertically, below the raised hand.
  const safe=Math.min(w/(.984*sw),h/(.923*sh));
  const scale=mode==='contain'?fit:mode==='cover'?fill:Math.min(fill,safe);
  const width=sw*scale,height=sh*scale;
  const dx=w-width,dy=h-height;
  const left=dx<0?dx*(mode==='cover' ? .59 : .86):dx/2;
  const top=dy<0?dy*(mode==='cover' ? .32 : .35):dy*.46;
  const full=cut==='full';
  // The long cut opens from the bead above the palm just before the
  // miniature workspace grows. The short cut follows its existing ripple.
  const x=left+width*(full?361:190)/960;
  const y=top+height*(full?247:234)/540;
  const corner=Math.hypot(Math.max(x,w-x),Math.max(y,h-y));
  // Do not outrun the photographed wave on the short cut. A tall split
  // view may need more travel to clear its paper margins, never less.
  const core=full ? .89 : .967;
  const radius=full?corner*1.04:Math.max(corner*1.003,width*Math.hypot(770,306)*1.04/960*.988);
  return {left,top,width,height,x,y,diameter:2*radius/core,core,
    wing:dx>.5?'x':dy>.5?'y':'',start:full?11.1:4.19,end:full?12.55:5.5};
}
