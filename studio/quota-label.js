// A rounded endpoint must not imply that the allowance is empty or untouched.
function leafQuotaLabel(percent){
  const rounded=Math.round(percent*10)/10;
  if(rounded===0 && percent>0)return '<0.1%';
  if(rounded===100 && percent<100)return '>99.9%';
  return rounded+'%';
}
