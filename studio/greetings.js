// Local wall clock only. The new conversation owns its greeting, not a paint cycle.
const leafGreetingCalendar=(()=>{
  const fixed={
    101:'元旦',214:'情人节',312:'植树节',322:'世界水日',422:'地球日',501:'劳动节',
    522:'生物多样性日',601:'儿童节',605:'环境日',1001:'国庆节',1224:'平安夜',1225:'圣诞节',1231:'跨年夜'
  };
  const periods=['清晨','上午','午间','下午','晚间','深夜'];
  const {terms,festivals,years}=leafAlmanac;
  const groups=[['平时',['日常',...periods]],['农历节日',festivals],['公历节日和纪念日',Object.values(fixed)],['二十四节气',terms]];
  function category(when,rules){
    const date=(when.getMonth()+1)*100+when.getDate();
    const row=years[when.getFullYear()];
    if(rules.festival){
      // A lunar holiday can coincide with a fixed holiday or a solar term.
      const i=row?.indexOf(date)??-1;
      if(i>=0&&i<festivals.length)return festivals[i];
      if(fixed[date])return fixed[date];
    }
    if(rules.solar&&row){
      const j=row.indexOf(date,festivals.length);
      if(j>=0)return terms[j-festivals.length];
    }
    if(!rules.timed)return '日常';
    const h=when.getHours();
    return periods[h<5||h>=22?5:h<9?0:h<11?1:h<14?2:h<18?3:4];
  }
  return {category,groups};
})();

// Each theme keeps its own unused phrases. Editing works on a copy so Cancel is lossless.
function leafGreetingDeck(source=new Map()){
  const bags=new Map(source);
  function draw(group){
    const last=bags.get(group);
    let rest=last?.rest;
    if(!rest?.length)rest=leafLines[group];
    // Exclude the last phrase at the boundary between two full rounds.
    const choices=rest.length===leafLines[group].length&&last?rest.filter(s=>s!==last.line):rest;
    const line=choices[Math.floor(Math.random()*choices.length)];
    bags.set(group,{line,rest:rest.filter(s=>s!==line)});
    return {group,line};
  }
  return {draw,copy:()=>leafGreetingDeck(bags)};
}
