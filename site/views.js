/* NHL-STATS.RU — экраны */
"use strict";

/* ===================== оболочка ===================== */
function isNav(k){return VIEW===k||(k==="picks"&&VIEW==="power")||(k==="more"&&MORE.some(m=>m[0]===VIEW))}
setInterval(tick,15000);
function go(v){VIEW=v;try{history.replaceState(null,"","#"+v)}catch(e){}render();window.scrollTo(0,0)}
const VIEWS={home:vHome,games:vGames,news:vNews,results:vResults,table:vTable,picks:vPicks,more:vMore,teams:vTeams,lead:vLead,power:vPower,inj:vInj,rus:vRus};
function render(){if(!D)return;renderChrome();const f=VIEWS[VIEW]||vHome;$("#app").innerHTML=f();afterRender()}
function afterRender(){const tb=$(".pf .tabs"),ta=tb&&tb.querySelector('[aria-pressed="true"]');if(ta)tb.scrollLeft=ta.offsetLeft-tb.offsetLeft-(tb.clientWidth-ta.offsetWidth)/2;const dc=$(".dch");if(dc){const on=dc.querySelector('[aria-pressed="true"]');on&&on.scrollIntoView({inline:"center",block:"nearest"})}}

/* лента счетов */
/* ===================== матчи: строка и разбор ===================== */
/* полоса вероятностей: подпись, левое %, полоса, правое % */
/* травмы: без дублей (Daily Faceoff повторяет игроков), статус по-русски; у дублей берём самый тяжёлый статус */
const INJ_RU={LTIR:"долго вне игры",IR:"в лазарете",OUT:"не сыграет",DTD:"под вопросом"},INJ_W={LTIR:4,IR:3,OUT:2,DTD:1};
function injList(a){const m=new Map();for(const x of (((D.teams||{})[a]||{}).injuries||[])){const st=String(x.status||"").trim().toUpperCase();if(!INJ_W[st]||!x.name)continue;const k=nrm(x.name),o=m.get(k);if(!o||INJ_W[st]>INJ_W[o.st])m.set(k,{...x,st,ru:INJ_RU[st]})}
  return [...m.values()].sort((x,y)=>INJ_W[y.st]-INJ_W[x.st])}
function injOut(a){return injList(a)}
const MISS={xg:"нет xG команд (сила только по голам)",shares:"нет долей игры 5 на 5",danger:"нет данных о давлении команд",goalie_away:"вратарь гостей неизвестен",goalie_home:"вратарь хозяев неизвестен",goalie_away_unknown:"вратаря гостей нет в данных",goalie_home_unknown:"вратаря хозяев нет в данных",injuries_unmatched:"травмированный игрок не найден в данных"};
function incNote(p){if(!p.incomplete)return"";const w=(p.missing||[]).map(k=>MISS[k]).filter(Boolean);return `<p class="note">Неполные данные${w.length?": "+w.join("; "):""} — оценка менее надёжна.</p>`}
function todayGames(){return (D.upcoming||[]).slice().sort((a,b)=>String(a.start).localeCompare(String(b.start)))}
/* ===================== главная ===================== */
function topScorer(t){return (D.skaters||[]).filter(s=>s.team===t).sort((a,b)=>b.pts-a.pts||b.g-a.g)[0]}
/* Only an archived full slate is a day result; wall-clock estimates never close it. */
function dayComplete(day,withBox=false){
  if(!day)return false;
  const status=D.results_status||{},official=status.date===day;
  const ids=new Set(official?(status.scheduled_ids||[]):[...(D.week||[]),...(D.upcoming||[])].filter(g=>g.date===day).map(g=>g.id));
  if(!ids.size)return false;
  if(official){const done=new Set(status.finished_ids||[]);if([...ids].some(id=>!done.has(id)))return false}
  const finished=new Set(A.games.filter(g=>g.date===day&&g.as!=null&&g.hs!=null).map(g=>g.id));
  if(finished.size!==ids.size||[...ids].some(id=>!finished.has(id)))return false;
  if(withBox){const protocols=new Set(BOX&&BOX.date===day?(BOX.games||[]).filter(g=>(g.players||[]).length).map(g=>g.id):[]);if([...ids].some(id=>!protocols.has(id)))return false}
  return true
}
/* после дня без игр results_date уходит вперёд: берём последнюю ночь, когда действительно играли */
function playedDate(){const r=D.results_date||"",s=D.results_status||{};if(s.date!==r||(s.scheduled_ids||[]).length)return r;return A.games.reduce((m,g)=>g.date>m&&g.date<=r?g.date:m,"")||r}
function dailyReady(){const n=D.daily,pd=playedDate();if(!n||n.date!==pd||(pd===D.results_date&&!dayComplete(n.date,true)))return false;
  if(n.auto){const used=new Set(n.game_ids||[]),done=A.games.filter(g=>g.date===n.date);if(used.size!==done.length||done.some(g=>!used.has(g.id)))return false}
  return true
}

/* герои игрового дня */
/* Сенсация дня: самый неожиданный результат ночи.
   Неожиданность = разница в основное время у победителя минус разница, которой от него ждали по линии (60% → +0,4 гола, 40% → −0,4).
   Овертайм и буллиты — ничья в основное время (буллиты — почти монетка, сенсацией быть не могут). Аутсайдеру, выигравшему в основное время, +1.
   Тотал — отдельный кандидат: на сколько голов промахнулась линия. Порог 2,5 — меньше уже не сенсация. */
function sensation(n){if(n.sensation)return n.sensation;const d=n.date;const J=(D.journal||[]).filter(x=>x.date===d);const out=[];
  for(const g of A.games.filter(x=>x.date===d)){const jw=J.find(x=>(x.type||"win")==="win"&&x.away===g.away&&x.home===g.home),jt=J.find(x=>x.type==="total"&&x.away===g.away&&x.home===g.home);
    const w=g.as>g.hs?g.away:g.home,l=w===g.away?g.home:g.away,diff=Math.abs(g.as-g.hs),reg=g.end==="REG"?diff:0;
    const pp=jw&&jw.odds?Math.min(.9,Math.max(.1,1/jw.odds/1.04)):.5,pw=jw?(jw.pick===w?pp:1-pp):.5,fav=pw>=.5?w:l,pf=Math.max(pw,1-pw);
    const dog=pw<.45&&g.end==="REG";const sc=reg-(pw-.5)*4+(dog?1:0);
    const kind=dog?"исход":reg>=4?"разгром":"исход";
    const head=dog?`Победа аутсайдера: ${EN[w]}`:reg>=4?`Разгром в пользу ${EN[w]}`:`${EN[w]} сильнее, чем ждали`;
    out.push({id:g.id,kind,head,fav:jw?fav:null,p:jw?Math.round(pf*100)/100:null,eq:pf<.56,score:sc});
    if(jt&&jt.line!=null){const tot=g.as+g.hs,miss=Math.abs(tot-jt.line);out.push({id:g.id,kind:"тотал",head:`${plural(tot,"гол","гола","голов")} при линии ${String(jt.line).replace(".",",")}`,tot:`${tot>jt.line?"меньше":"больше"} ${String(jt.line).replace(".",",")}`,score:miss*.8})}}
  const best=out.sort((a,b)=>b.score-a.score)[0];return best&&best.score>=2.5?best:null}
function svp(l){const m=/(\d+)\s*из\s*(\d+)/.exec(l||"");return m&&+m[2]?nz(m[1]/m[2]*100)+"% отражённых":""}
/* все россияне, сыгравшие в игровой день daily, — по протоколам box.json, без Claude */
function ruNight(n){if(!BOX||!(BOX.games||[]).length||(n&&n.date&&BOX.date&&BOX.date!==n.date))return[];const ru=new Set((D.russians||[]).map(x=>x.name));const out=[];
  for(const g of BOX.games)for(const p of g.players||[]){if(!ru.has(p.name))continue;const opp=p.team===g.away?g.home:g.away;
    if(p.pos==="G"){if(!p.shots&&!p.saves)continue;out.push({name:p.name,team:p.team,pos:"G",g:1,line:`${p.saves} из ${p.shots}`,k:1+(p.shots?p.saves/p.shots:0),sub:`${EN[p.team]} — ${EN[opp]}, ${p.toi||""}`});continue}
    const pts=(p.g||0)+(p.a||0);out.push({name:p.name,team:p.team,pos:p.pos,line:`${p.g||0}+${p.a||0}`,k:pts*10+(p.g||0)+(p.pm||0)*.1,sub:`${EN[p.team]} — ${EN[opp]}, ${p.pm>0?"+"+p.pm:p.pm<0?"−"+(-p.pm):"0"}, ${p.toi||""}`})}
  return out.sort((a,b)=>b.k-a.k)}
function heroTabs(n){return [["stars","Три звезды",n.heroes&&n.heroes.length],["goalie","Вратарь дня",n.goalie],["russian","Россияне",n.russian||ruNight(n).length],["sense","Сенсация",sensation(n)],["flop","Неудачники",(n.antiheroes||[]).length||n.worst_team]].filter(t=>t[2])}
/* новости */
/* правая колонка */
function jAll(){return (D.journal||[]).map(x=>{const lv=typeof liveRes==="function"?liveRes(x):null;return lv&&lv.fin&&!x.result?{...x,result:lv.r}:x})}
const LTABS=[["points","Очки"],["goals","Голы"],["assists","Передачи"],["pm","+/−"],["gk","Вратари"]];
function leaderRows(k,n=10){const S=(D.skaters||[]).filter(s=>s.gp>0);
  if(k==="points")return S.slice().sort((a,b)=>b.pts-a.pts||b.g-a.g||a.gp-b.gp).slice(0,n).map(s=>({...s,v:s.pts,sub:`${s.g} Г, ${s.a} П, ${s.gp} И`}));
  if(k==="goals")return S.slice().sort((a,b)=>b.g-a.g||b.pts-a.pts||a.gp-b.gp).slice(0,n).map(s=>({...s,v:s.g,sub:`${s.gp} И`}));
  if(k==="assists")return S.slice().sort((a,b)=>b.a-a.a||b.pts-a.pts||a.gp-b.gp).slice(0,n).map(s=>({...s,v:s.a,sub:`${s.gp} И`}));
  if(k==="pm")return S.slice().sort((a,b)=>b.pm-a.pm||b.pts-a.pts).slice(0,n).map(s=>({...s,v:(s.pm>0?"+":"")+s.pm,sub:`${s.pts} очк.`}));
  return (D.goalies||[]).filter(g=>g.gp>=3).sort((a,b)=>b.sv-a.sv||a.gaa-b.gaa).slice(0,n).map(g=>({...g,pos:"G",v:nz(g.sv*100)+"%",sub:`${g.w}-${g.l}-${g.otl}, ${nz(g.gaa,2)} КН`}))}
function staleBanner(){const f=freshness();return f.old?`<div class="banner">Данные давно не обновлялись — последний сбор ${esc(kdt(D.generated))}. Счёт матчей обновляется сам, остальное подтянется со следующим сбором.</div>`:""}
/* «Цифра дня» — NHL EDGE: текст Claude (data.daily.number) или запасная строка из находок скрипта (edge.json) */
function freshEdge(x){if(!x||!/^\d{4}-\d{2}-\d{2}$/.test(x.date||""))return false;
  const today=new Date().toLocaleDateString("en-CA",{timeZone:"America/New_York"}),ref=[D.results_date||"",today].sort().pop();
  const age=(Date.parse(ref+"T12:00:00Z")-Date.parse(x.date+"T12:00:00Z"))/864e5;return age>=0&&age<=4}
/* пауза: до ближайшего матча больше 30 часов и сейчас ничего не идёт. Новости и цифры сезона поднимаются наверх */
function onPause(){const s=nextStart();return !!s&&new Date(s)-Date.now()>30*36e5}
function dayWord(){const s=nextStart();if(!s)return"Сегодня";const n=Math.round((Date.parse(D.upcoming_date)-Date.parse(nhlDate(Date.now())))/864e5);return n<=0?"Сегодня":n===1?"Завтра":"Ближайшие матчи"}
const PTABS=[["scorers","Бомбардиры"],["russians","Россияне"],["rookies","Новички"],["goalies","Вратари"],["snipers","Снайперы"],["defense","Защитники"]];
function pauseRows(k){const all=leaderRows("points",9999),rus=new Set((D.russians||[]).map(x=>x.name)),rk=new Set((D.pause||{}).rookies||[]);
  if(k==="russians")return all.filter(s=>rus.has(s.name)).slice(0,10);
  if(k==="rookies")return all.filter(s=>rk.has(s.name)).slice(0,10);
  if(k==="defense")return all.filter(s=>s.pos==="D").slice(0,10);
  if(k==="snipers")return leaderRows("goals",10);
  if(k==="goalies"){const mx=Math.max(0,...(D.goalies||[]).map(g=>g.gp));return leaderRows("gk",999).filter(g=>g.gp>=Math.floor(mx/2)).slice(0,10)}
  return all.slice(0,10)}
/* ===================== итоги ===================== */
/* голы: время, клуб, автор (ассистенты ниже), счёт после гола */
/* статистика: значения по краям, полосы расходятся от центра; сторона и цвет команды постоянны */
function sbars(g){const s=g.stats;const parse=v=>typeof v==="string"?+v.split("/")[0]:v;
  if(!s)return g.sog?`<div class="sbars">${sbHead(g.away,g.home)}${sbar("Броски в створ",g.sog,g.away,g.home)}</div>`:"";
  const rows=[["Броски в створ",s.sog],["Большинство",s.pp],["Вбрасывания, %",s.fo],["Силовые",s.hits],["Блок-шоты",s.blk],["Штрафные минуты",s.pim]].filter(r=>r[1]);
  return `<div class="sbars">${sbHead(g.away,g.home)}${rows.map(([l,v])=>sbar(l,v,g.away,g.home,parse)).join("")}</div>`}
/* ===================== таблица ===================== */
/* ===================== прогнозы ===================== */
function mRes(x){if(!x.result||x.result==="void"||!x.mkt_side)return x.result;return x.mkt_side===x.side?x.result:x.result==="hit"?"miss":"hit"}
/* журнал по дням: два свежих дня раскрыты, остальные свёрнуты */
/* ===================== ещё ===================== */
function lastNPoints(n=5){const teamG={};A.games.slice().sort((x,y)=>x.date<y.date?-1:1).forEach(g=>{for(const t of [g.away,g.home])(teamG[t]=teamG[t]||[]).push(g)});
  const pts={};for(const t in teamG)for(const g of teamG[t].slice(-n))for(const x of (g.goals||[])){if(x[1]!==t||x[3]===5)continue;const add=(s,k)=>{s=String(s||"").trim();if(!s)return;const key=t+"|"+s;pts[key]=pts[key]||{g:0,a:0};pts[key][k]++};
    if(x[6]){add("#"+x[6],"g");String(x[7]||"").split(",").forEach(s=>s&&add("#"+s,"a"))}else{add(x[0],"g");String(x[5]||"").split(",").forEach(s=>add(s,"a"))}}
  return pts}
function hotList(){const L=lastNPoints(5);const rows=(D.skaters||[]).filter(s=>s.gp>=3).map(s=>{const id=nameId(s.name),a=id&&L[s.team+"|#"+id],b=L[s.team+"|"+s.name.split(" ").slice(1).join(" ")]||L[s.team+"|"+s.name.split(" ").pop()];const p=a||b?{g:(a?a.g:0)+(b?b.g:0),a:(a?a.a:0)+(b?b.a:0)}:{g:0,a:0};return {...s,l5g:p.g,l5a:p.a,l5:p.g+p.a}});
  return {hot:rows.slice().sort((a,b)=>b.l5-a.l5||b.l5g-a.l5g||b.pts-a.pts).slice(0,10),cold:rows.filter(r=>r.l5===0).sort((a,b)=>b.pts/b.gp-a.pts/a.gp).slice(0,10)}}
/* ===================== карточки ===================== */
function closeSheet(){$("#sheet").hidden=true;document.body.style.overflow=""}
function specTeams(a){const off=(D.team_stats||{})[a];if(!off)return null;const all=Object.values(D.team_stats||{});const rank=k=>all.map(x=>x[k]).filter(x=>x!=null).sort((p,q)=>q-p).indexOf(off[k])+1;
  return {pp:off.pp_pct,pk:off.pk_pct,ppr:rank("pp_pct"),pkr:rank("pk_pct"),fo:off.fo_pct,sf:off.sf_pg,sa:off.sa_pg,gf:off.gf_pg,ga:off.ga_pg}}

/* состав клуба из фото-путей НХЛ (20262027/MIN/id) */
function rosterOf(a){const H=(D&&D.heads)||{};return Object.keys(H).filter(n=>String(H[n]).split("/")[1]===a)}
function rosterBlock(a){const ns=rosterOf(a);if(!ns.length)return"";const P=(D.ppos||{});
  const grp=[["Нападающие",n=>["C","LW","RW"].includes(P[n])],["Защитники",n=>["LD","RD","D"].includes(P[n])],["Вратари",n=>P[n]==="G"]];
  const card=n=>{const s=skater(n),g=goalie(n);const st=g?`${g.gp} И, ${nz(g.sv*100,1)}%`:s?`${s.gp} И, ${s.g} Г, ${s.a} П`:"нет матчей";const num=pnum(n);
    return `<button class="rc" data-player="${esc(n)}" data-pteam="${a}">${photo(n,a,46)}<span class="nm2"><span><b>${esc(pn(n))}</b>${posTag(n)}</span><small>${num?"#"+num+", ":""}${st}</small></span></button>`};
  const sortK=n=>{const s=skater(n),g=goalie(n);return -((s&&s.pts)||(g&&g.gp)||0)};
  return `<div class="sec"><h4 class="sub">Состав</h4>${grp.map(([l,f])=>{const xs=ns.filter(f).sort((x,y)=>sortK(x)-sortK(y));return xs.length?`<h5 class="rg">${l}, ${xs.length}</h5><div class="rcs">${xs.map(card).join("")}</div>`:""}).join("")}</div>`}
const PO_RU={"Stanley Cup Final":"Финал Кубка","Conference Finals":"Финал конференции","Second Round":"2-й раунд","2nd Round":"2-й раунд","1st Round":"1-й раунд","First Round":"1-й раунд","Division Finals":"Финал дивизиона","Division Semi-Finals":"Полуфинал дивизиона","Quarter-Finals":"Четвертьфинал","Semi-Finals":"Полуфинал","Qualifying Round":"Квалификация","Stanley Cup Qualifiers":"Квалификация","Round Robin":"Турнир за посев","First Round Robin":"Турнир за посев","Preliminary Round":"Предварительный раунд"};
function poRu(x){if(!x.po)return `<span class="po no">не попали</span>`;if(x.title==="Stanley Cup Final"&&x.dec==="W")return `<span class="po cup">Кубок Стэнли</span>`;
  if(!x.title)return `<span class="po">плей-офф</span>`;return `<span class="po${x.title==="Stanley Cup Final"?" fin":""}">${esc(PO_RU[x.title]||x.title)}</span>`}
async function fillTeamHist(a){const fr=await loadFR();const h=(fr||{})[a];const box=$("#thist");if(!box)return;if(!h){box.innerHTML="";return}
  const cups=[...(a==="MTL"?[19151916]:[]),...(h.cups||[])],fin=h.finals||[];const top=$("#cupsTop");
  if(top)top.innerHTML=cups.length?`<span class="cupb">${cups.length} ${plural(cups.length,"Кубок","Кубка","Кубков").split(" ").slice(1).join(" ")} Стэнли</span>`:`<span class="cupb no">Кубков Стэнли пока нет</span>`;
  const cur=curSeason(),tn=TEAMS[a];const last=(h.seasons||[]).filter(x=>String(x.s)!==cur&&x.gp>=20).slice(0,10);const rows=tn?[{s:cur,gp:tn.gp,w:tn.w,l:tn.l,otl:tn.otl,pts:tn.pts,div:place(a),now:1},...last.slice(0,9)]:last;
  const yr=s=>String(s).slice(4);const firstS=h.first?seasonLab(h.first):null;
  const chart=last.length?storyChart({title:"Очки по сезонам",color:tcol(a),items:last.slice().reverse().map(x=>({label:seasonLab(x.s).slice(2),value:x.pts,hl:x.title==="Stanley Cup Final"&&x.dec==="W"}))}):"";
  box.innerHTML=`<div class="sec"><h4 class="sub">История клуба</h4>
   <div class="kv"><div><small>Кубки Стэнли</small><b>${cups.length}</b></div><div><small>Финалы</small><b>${cups.length+fin.length}</b></div>${firstS?`<div><small>В НХЛ с сезона</small><b>${firstS}</b></div>`:""}<div><small>Плей-офф за 10 лет</small><b>${last.filter(x=>x.po).length} из ${last.length}</b></div></div>
   ${cups.length?`<h5 class="rg">Кубки Стэнли</h5><div class="cupy">${cups.slice().reverse().map(s=>`<span>${yr(s)}</span>`).join("")}</div>`:""}
   ${fin.length?`<h5 class="rg">Проигранные финалы</h5><div class="cupy fin">${fin.slice().reverse().map(s=>`<span>${yr(s)}</span>`).join("")}</div>`:""}
   ${chart}
   ${last.length?`<h5 class="rg">Последние сезоны</h5><div class="tw"><table class="mt st5"><thead><tr><th>Сезон</th><th>И</th><th>В-П-ОТ</th><th>О</th><th>Место</th><th>Плей-офф</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${seasonLab(x.s)}</td><td>${x.gp}</td><td>${x.w}-${x.l}-${x.otl??x.t??0}</td><td><b>${x.pts}</b></td><td>${x.div?x.div+"-е":"—"}</td><td>${x.now?`<span class="po no">сезон идёт</span>`:poRu(x)}</td></tr>`).join("")}</tbody></table></div><p class="note">Место — в дивизионе по итогам регулярки. Данные: records.nhl.com.</p>`:""}</div>`}
function teamSheet(a){const t=TEAMS[a],md=(M.teams||{})[a],r=(D.teams||{})[a]||{};const sp=specTeams(a);
  const nxt=(D.week||[]).filter(g=>(g.away===a||g.home===a)&&state(g.start)==="pre").slice(0,5);const last=(t.games||[]).slice(-8).reverse();
  const ln=(k,arr)=>arr&&arr.length?`<div><span class="k">${k}</span>${arr.map(p=>{const f=findP(p,a)||p;return `<button class="plink" data-player="${esc(f)}" data-pteam="${a}">${esc(pn(f))}</button>`}).join(", ")}</div>`:"";
  const rus=(D.russians||[]).filter(x=>x.team===a);const f=v=>v==null?"—":nz(v)+"%";
  openSheet(`<div class="ph-hero tm-hero" style="--c:${tdeep(a)};--c2:${tcol(a)}"><span class="mesh"></span><img class="ghost" src="${esc(logoUrl(a,true))}" alt="" aria-hidden="true">
   <img class="tlogo big" src="${esc(logoUrl(a,true))}" alt=""><div class="tx"><small class="fn">${esc(DIV_OF[a]||"")} дивизион</small><h2>${esc(FULL[a])}</h2><p>${t.w}-${t.l}-${t.otl}, ${plural(t.pts,"очко","очка","очков")}, ${place(a)}-е место в дивизионе${t.streak?`, серия ${esc(t.streak)}`:""}</p><div id="cupsTop"></div></div><button class="sh-x" data-close aria-label="Закрыть">×</button></div>
   <div class="sh-b">
    <div class="kv"><div><small>Форма, 5 матчей</small><b>${formDots(a,5)||"—"}</b></div><div><small>Серия</small><b>${esc(t.streak||"—")}</b></div><div><small>Дома / в гостях</small><b>${t.hw}-${t.hl}-${t.ho} / ${t.aw}-${t.al}-${t.ao}</b></div>${md?`<div><small>Индекс силы</small><b>${Math.round(md.power*100)}</b></div>`:""}</div>
    ${sp?`<div class="sec"><h4 class="sub">Игра команды</h4><div class="kv"><div><small>Большинство</small><b>${f(sp.pp)}</b><small>${sp.ppr}-е в лиге</small></div><div><small>Меньшинство</small><b>${f(sp.pk)}</b><small>${sp.pkr}-е в лиге</small></div><div><small>Голы за игру</small><b>${nz(sp.gf,2)} – ${nz(sp.ga,2)}</b></div><div><small>Броски за игру</small><b>${nz(sp.sf)} – ${nz(sp.sa)}</b></div><div><small>Вбрасывания</small><b>${f(sp.fo)}</b></div></div></div>`:""}
    ${nxt.length?`<div class="sec"><h4 class="sub">Ближайшие матчи</h4><div class="box">${nxt.map(g=>{const o=g.home===a?g.away:g.home;return `<button class="lr" style="grid-template-columns:minmax(0,1fr) auto;width:100%" data-team="${o}"><span class="who">${logo(o,34)}<b>${EN[o]}</b><small class="mute">${g.home===a?"дома":"в гостях"}</small></span><span class="note">${esc(kdt(g.start))}</span></button>`}).join("")}</div></div>`:""}
    ${last.length?`<div class="sec"><h4 class="sub">Последние матчи</h4><div class="box">${last.map(g=>`<button class="lr" style="grid-template-columns:22px minmax(0,1fr) auto;width:100%" data-res="${g.date}" data-gid="${g.id}"><span class="fd"><i class="${g.r}">${g.r==="W"?"В":g.r==="O"?"О":"П"}</i></span><span class="who">${logo(g.opp,32)}<b>${EN[g.opp]}</b><small class="mute">${g.home?"дома":"в гостях"}</small></span><span><b>${g.gf}:${g.ga}</b>${g.end!=="REG"?" "+endTag(g.end):""} <span class="note">${esc(dShort(g.date))}</span></span></button>`).join("")}</div></div>`:""}
    ${rosterBlock(a)}
    <div id="thist"><p class="note">Загружаю историю клуба…</p></div>
    ${r.forwards?`<div class="sec"><h4 class="sub">Звенья</h4><div class="lines">${(r.forwards||[]).map((l,i)=>ln(`${i+1}-е`,l)).join("")}${(r.defense||[]).map((l,i)=>ln(`З${i+1}`,l)).join("")}${ln("Вр",r.goalies)}${ln("ПП1",r.pp1)}${ln("ПП2",r.pp2)}</div><p class="note">Звенья по Daily Faceoff${r.updated?`, обновлено ${esc(dShort(r.updated.slice(0,10)))}`:""}.</p></div>`:""}
    ${injList(a).length?`<div class="sec"><h4 class="sub">Травмы</h4><ul class="ul">${injList(a).map(x=>`<li><b>${pref(x.name,a)}</b>, <span class="inj ${x.st}">${x.ru}</span></li>`).join("")}</ul></div>`:""}
    ${rus.length?`<div class="sec"><h4 class="sub">Россияне</h4><div class="acts">${rus.map(x=>`<button class="btn" data-player="${esc(x.name)}" data-pteam="${a}">${photo(x.name,a,32)}${esc(pn(x.name))}</button>`).join("")}</div></div>`:""}
   </div>`);fillTeamHist(a)}
function playerGames(name,tm){const id=nameId(name);const ln=name.split(" ").slice(1).join(" ")||name;const short=name.split(" ").pop();const out=[];
  for(const g of A.games.slice().sort((x,y)=>x.date<y.date?-1:1)){if(g.away!==tm&&g.home!==tm)continue;let G=0,As=0;for(const x of g.goals||[]){if(x[1]!==tm||x[3]===5)continue;if(x[6]&&id){if(String(x[6])===id)G++;if(String(x[7]||"").split(",").includes(id))As++;continue}if(x[0]===ln||x[0]===short)G++;if(String(x[5]||"").split(",").map(s=>s.trim()).some(s=>s===ln||s===short))As++}out.push({g,G,As})}return out}
/* шапка игрока как в профиле НХЛ: цвет клуба → чёрный, фактура джерси, призрачный логотип, фото снизу */
const CTRY={RUS:["RU","РОС"],CAN:["CA","КАН"],USA:["US","США"],SWE:["SE","ШВЕ"],FIN:["FI","ФИН"],CZE:["CZ","ЧЕХ"],SVK:["SK","СЛК"],DEU:["DE","ГЕР"],CHE:["CH","ШВА"],AUT:["AT","АВС"],DNK:["DK","ДАН"],NOR:["NO","НОР"],LVA:["LV","ЛАТ"],BLR:["BY","БЛР"],FRA:["FR","ФРА"],GBR:["GB","ВБР"],AUS:["AU","АВЛ"],KAZ:["KZ","КАЗ"],UKR:["UA","УКР"],SVN:["SI","СЛО"],NLD:["NL","НИД"],JPN:["JP","ЯПО"],POL:["PL","ПОЛ"],ITA:["IT","ИТА"],LTU:["LT","ЛИТ"],EST:["EE","ЭСТ"],HUN:["HU","ВЕН"],KOR:["KR","КОР"],CHN:["CN","КИТ"],BRA:["BR","БРА"],JAM:["JM","ЯМА"],NGA:["NG","НИГ"],ZAF:["ZA","ЮАР"]};
/* флаг картинкой: эмодзи-флаги Windows не рисует (показывает буквы «SE»), поэтому SVG из flag-icons; не загрузился — прячем */
const flag=iso2=>iso2?`<img class="flg" src="https://cdn.jsdelivr.net/npm/flag-icons@7.2.3/flags/4x3/${iso2.toLowerCase()}.svg" alt="" width="20" height="15" loading="lazy" onerror="this.remove()">`:"";
function bioOf(name){const B=(D&&D.bio)||{};if(B[name])return B[name];const k=Object.keys(B).find(x=>nrm(x)===nrm(name));return k?B[k]:null}
function ageOf(d){if(!d)return null;const b=new Date(d),n=new Date();let a=n.getFullYear()-b.getFullYear();if(n<new Date(n.getFullYear(),b.getMonth(),b.getDate()))a--;return a}
function playerHero(name,tm,s){const h=headOf(name),n=pnum(name,s&&s.pos),pos=posOf(name,s&&s.pos),bio=bioOf(name)||[];const parts=pn(name).split(" ");const first=parts.length>1?parts[0]:"",last=parts.length>1?parts.slice(1).join(" "):parts[0];const cc=CTRY[bio[3]];
  const age=ageOf(bio[2]);const meta=[n?"#"+n:"",POSRU[pos]||pos,age?plural(age,"год","года","лет"):"",bio[0]?bio[0]+" см":"",bio[1]?bio[1]+" кг":""].filter(Boolean);
  return `<div class="ph-hero" style="--c:${tdeep(tm)};--c2:${tcol(tm)}"><span class="mesh"></span><img class="ghost" src="${esc(logoUrl(tm,true))}" alt="" aria-hidden="true">
   ${h?`<img class="cut" src="${MG}${esc(h)}.png" alt="" onerror="this.outerHTML='<span class=&quot;num&quot;>${n?"#"+n:""}</span>'">`:`<span class="num">${n?"#"+n:""}</span>`}
   <div class="tx"><small class="fn">${esc(first)}</small><h2${last.length>10?' class="lng"':""}>${esc(last)}</h2><p>${meta.map(esc).join(", ")}${cc||bio[3]?`, <span class="ctry"><span class="fl">${cc?flag(cc[0]):""}</span>${esc(cc?cc[1]:bio[3])}</span>`:""}</p><button class="tm" data-team="${tm}">${esc(FULL[tm]||tm)}</button></div>
   <img class="tlogo" src="${esc(logoUrl(tm,true))}" alt="${esc(FULL[tm]||tm)}"><button class="sh-x" data-close aria-label="Закрыть">×</button></div>`}

/* ===================== история: клубы и карьеры ===================== */
let FR=null,PC={};
async function loadFR(){if(FR)return FR;try{FR=await fetch(DATA+"hist/franchises.json?v="+Math.floor(Date.now()/36e5)).then(r=>r.ok?r.json():{})}catch(e){FR={}}return FR}
async function loadPC(id){if(PC[id])return PC[id];try{PC[id]=await fetch(DATA+"p/"+id+".json?v="+Math.floor(Date.now()/36e5)).then(r=>r.ok?r.json():null)}catch(e){PC[id]=null}return PC[id]}
const seasonLab=s=>{s=String(s);return s.length===8?s.slice(0,4)+"/"+s.slice(6):s};
const cupYear=s=>String(s).slice(4);
/* латиница → кириллица для городов и клубов вне НХЛ (приблизительно, со словарём исключений) */
const TRX={"Moskva":"Москва","Moscow":"Москва","St. Petersburg":"Санкт-Петербург","Saint Petersburg":"Санкт-Петербург","Toronto":"Торонто","Montreal":"Монреаль","Montréal":"Монреаль","Quebec City":"Квебек","Vancouver":"Ванкувер","Calgary":"Калгари","Edmonton":"Эдмонтон","Winnipeg":"Виннипег","Ottawa":"Оттава","Stockholm":"Стокгольм","Gothenburg":"Гётеборг","Göteborg":"Гётеборг","Helsinki":"Хельсинки","Tampere":"Тампере","Turku":"Турку","Prague":"Прага","Praha":"Прага","Bratislava":"Братислава","Minsk":"Минск","Riga":"Рига","Zurich":"Цюрих","Zürich":"Цюрих","Bern":"Берн","Boston":"Бостон","Chicago":"Чикаго","Detroit":"Детройт","Buffalo":"Баффало","Pittsburgh":"Питтсбург","Philadelphia":"Филадельфия","Minneapolis":"Миннеаполис","St. Louis":"Сент-Луис","Dallas":"Даллас","Denver":"Денвер","Los Angeles":"Лос-Анджелес","New York":"Нью-Йорк","Ufa":"Уфа","Kazan":"Казань","Yaroslavl":"Ярославль","Chelyabinsk":"Челябинск","Magnitogorsk":"Магнитогорск","Omsk":"Омск","Novosibirsk":"Новосибирск","Nizhny Novgorod":"Нижний Новгород","Yekaterinburg":"Екатеринбург","Tolyatti":"Тольятти","Togliatti":"Тольятти","Khabarovsk":"Хабаровск","Cherepovets":"Череповец","Novokuznetsk":"Новокузнецк","Perm":"Пермь","Kurgan":"Курган","Tyumen":"Тюмень","Penza":"Пенза","Saratov":"Саратов","Voskresensk":"Воскресенск","Elektrostal":"Электросталь","Podolsk":"Подольск","Mytishchi":"Мытищи","Balashikha":"Балашиха","Krasnoyarsk":"Красноярск","Sochi":"Сочи","Vladivostok":"Владивосток","Almaty":"Алматы","Astana":"Астана"};
const CLUB={"CSKA Moskva":"ЦСКА","CSKA Moscow":"ЦСКА","SKA St. Petersburg":"СКА","SKA Saint Petersburg":"СКА","Dynamo Moskva":"«Динамо» Москва","Dynamo Moscow":"«Динамо» Москва","Spartak Moskva":"«Спартак»","Spartak Moscow":"«Спартак»","Lokomotiv Yaroslavl":"«Локомотив»","Ak Bars Kazan":"«Ак Барс»","Salavat Yulaev Ufa":"«Салават Юлаев»","Metallurg Magnitogorsk":"«Металлург» Мг","Metallurg Novokuznetsk":"«Металлург» Нк","Novokuznetsk":"«Металлург» Нк","Avangard Omsk":"«Авангард»","Traktor Chelyabinsk":"«Трактор»","Torpedo Nizhny Novgorod":"«Торпедо»","Severstal Cherepovets":"«Северсталь»","Avtomobilist Yekaterinburg":"«Автомобилист»","Sibir Novosibirsk":"«Сибирь»","Amur Khabarovsk":"«Амур»","Neftekhimik Nizhnekamsk":"«Нефтехимик»","Lada Togliatti":"«Лада»","Vityaz Podolsk":"«Витязь»","Admiral Vladivostok":"«Адмирал»","HC Sochi":"«Сочи»","Barys Astana":"«Барыс»","Dinamo Minsk":"«Динамо» Минск","Kunlun Red Star":"«Куньлунь»","Jokerit Helsinki":"«Йокерит»","Dinamo Riga":"«Динамо» Рига"};
const LEAGUE={NHL:"НХЛ",Russia:"Россия",KHL:"КХЛ",AHL:"АХЛ",ECHL:"ECHL",MHL:"МХЛ",VHL:"ВХЛ",SHL:"Швеция",Liiga:"Финляндия","SM-liiga":"Финляндия",NL:"Швейцария",DEL:"Германия",ELH:"Чехия",Extraliga:"Чехия",OHL:"OHL",WHL:"WHL",QMJHL:"QMJHL",USHL:"USHL",NCAA:"NCAA","Russia-Jr.":"юниоры","H-East":"NCAA","Hockey East":"NCAA","Big Ten":"NCAA","NCHC":"NCAA","WCHA":"NCAA","ECAC":"NCAA","CCHA":"NCAA","NTDP":"США U18","USDP":"США U18","USNTDP":"США U18","J20 SuperElit":"Швеция, мол.","J20 Nationell":"Швеция, мол.","U20 SM-liiga":"Финляндия, мол.","Fin-Jr.":"Финляндия, мол.","HockeyAllsvenskan":"Швеция-2","Sweden":"Швеция","Finland":"Финляндия","Sweden-2":"Швеция-2","Russia2":"ВХЛ","Russia3":"ВХЛ"};
/* путь по клубам — только профессиональные и основные юниорские лиги; турниры сборных — отдельным блоком */
const CLUB_LG=new Set(["NHL","AHL","ECHL","KHL","VHL","MHL","Russia","Russia-Jr.","SHL","Sweden","HockeyAllsvenskan","Sweden-2","J20 SuperElit","J20 Nationell","Liiga","Finland","Mestis","U20 SM-liiga","Fin-Jr.","NL","Swiss","DEL","Germany","ELH","Czech","Czechia","Extraliga","Slovakia","OHL","WHL","QMJHL","USHL","NCAA","H-East","Big Ten","NCHC","WCHA","ECAC","CCHA","Hockey East","NTDP","USDP","USNTDP","Austria","ICEHL","Norway","Denmark","Latvia","Belarus","BCHL","AJHL"]);
const NAT={"OG":["ОИ",9],"Olympics":["ОИ",9],"4 Nations":["Турнир четырёх наций",8],"WCup":["Кубок мира",8],"WC":["ЧМ",7],"WC-A":["ЧМ",7],"WJC-20":["МЧМ",5],"WJC-A":["МЧМ",5],"WJC-18":["ЮЧМ U18",4],"WJ18-A":["ЮЧМ U18",4]};
const NATC={"Canada":"Канада","USA":"США","United States":"США","Russia":"Россия","Sweden":"Швеция","Finland":"Финляндия","Czechia":"Чехия","Czech Republic":"Чехия","Slovakia":"Словакия","Germany":"Германия","Switzerland":"Швейцария","Latvia":"Латвия","Denmark":"Дания","Norway":"Норвегия","Austria":"Австрия","Belarus":"Беларусь","France":"Франция","Slovenia":"Словения","Kazakhstan":"Казахстан","Team Europe":"Сборная Европы","Team North America":"Северная Америка","Team Canada":"Канада","Team USA":"США"};
const INTL={test:lg=>!CLUB_LG.has(lg)};
function trl(s){if(!s)return"";if(TRX[s])return TRX[s];if(CLUB[s])return CLUB[s];if(/[А-яЁё]/.test(s))return s;
  let t=" "+String(s)+" ";const R=[["shch","щ"],["sch","ш"],["sh","ш"],["ch","ч"],["zh","ж"],["kh","х"],["ts","ц"],["tz","ц"],["ya","я"],["yu","ю"],["yo","ё"],["ye","е"],["ee","и"],["oo","у"],["ou","у"],["th","т"],["ph","ф"],["ck","к"],["qu","кв"],["x","кс"],["w","в"],["j","дж"],["ä","я"],["ö","ё"],["ü","ю"],["å","о"],["é","е"],["è","е"],["ç","с"]];
  t=t.toLowerCase();for(const [a,b] of R)t=t.split(a).join(b);
  t=t.replace(/c(?=[eiy])/g,"с").replace(/c/g,"к").replace(/(?<=[aeiouаеёиоуыэюя])y/g,"й").replace(/y/g,"и");
  const M={a:"а",b:"б",d:"д",e:"е",f:"ф",g:"г",h:"х",i:"и",k:"к",l:"л",m:"м",n:"н",o:"о",p:"п",r:"р",s:"с",t:"т",u:"у",v:"в",z:"з"};t=t.replace(/[a-z]/g,ch=>M[ch]||ch).trim();
  return t.replace(/(^|[\s\-.])([а-яё])/g,(m,p,c)=>p+c.toUpperCase())}
const CLUB2={"USNTDP":"Программа сборной США","USNTDP Juniors":"Программа сборной США","USA U-18":"Программа сборной США","U.S. National U18 Team":"Сборная США U18","U.S. National U17 Team":"Сборная США U17","USAHNTDP":"Программа сборной США","USNTDP U18":"Сборная США U18","USNTDP U17":"Сборная США U17","Boston University":"Бостонский университет","Boston College":"Бостонский колледж"};
function clubRu(team,lg){const ab=team_ab(team);if(ab)return EN[ab];if(CLUB2[team])return CLUB2[team];if(CLUB[team])return CLUB[team];
  let m=/^(.*?)\s+(Jr\.|J20|U20|J18|U18)$/.exec(team||"");if(m)return clubRu(m[1],lg)+" (мол.)";
  m=/^Univ\.? of (.+)$/i.exec(team||"")||/^University of (.+)$/i.exec(team||"");if(m)return "Университет "+trl(m[1]);
  m=/^(.+?) (State )?Univ(\.|ersity)?$/i.exec(team||"");if(m)return "Университет "+trl(m[1])+(m[2]?" (штат)":"");
  return trl(team)}
function team_ab(name){if(!name)return null;if(OLD_TEAMS[name])return OLD_TEAMS[name];const k=nrm(name);for(const a in FULL_LAT){if(nrm(FULL_LAT[a])===k)return a}return null}
const TROPHY={"Hart Memorial Trophy":"Харт Трофи — самый ценный игрок","Art Ross Trophy":"Арт Росс Трофи — лучший бомбардир","Maurice \"Rocket\" Richard Trophy":"Морис Ришар Трофи — лучший снайпер","Maurice Richard Trophy":"Морис Ришар Трофи — лучший снайпер","Ted Lindsay Award":"Тед Линдсей Эворд — лучший по версии игроков","Vezina Trophy":"Везина Трофи — лучший вратарь","James Norris Memorial Trophy":"Джеймс Норрис Трофи — лучший защитник","Calder Memorial Trophy":"Колдер Трофи — лучший новичок","Conn Smythe Trophy":"Конн Смайт Трофи — MVP плей-офф","Frank J. Selke Trophy":"Фрэнк Дж. Селки Трофи — лучший оборонительный нападающий","William M. Jennings Trophy":"Уильям Дженнингс Трофи — меньше всех пропустили","Lady Byng Memorial Trophy":"Леди Бинг Трофи — за благородство","Bill Masterton Memorial Trophy":"Билл Мастертон Трофи — за преданность хоккею","King Clancy Memorial Trophy":"Кинг Клэнси Трофи — за лидерство и благотворительность","Mark Messier Leadership Award":"Марк Мессье Эворд — за лидерство","Jack Adams Award":"Джек Адамс Эворд","NHL Foundation Player Award":"Премия фонда НХЛ","Willie O'Ree Community Hero Award":"Премия Вилли О'Ри","Stanley Cup":"Кубок Стэнли"};
const TRK=[["richard","Морис Ришар Трофи — лучший снайпер"],["messier","Марк Мессье Эворд — за лидерство"],["hart","Харт Трофи — самый ценный игрок"],["art ross","Арт Росс Трофи — лучший бомбардир"],["lindsay","Тед Линдсей Эворд — лучший по версии игроков"],["pearson","Лестер Пирсон Эворд — лучший по версии игроков"],["vezina","Везина Трофи — лучший вратарь"],["norris","Джеймс Норрис Трофи — лучший защитник"],["calder","Колдер Трофи — лучший новичок"],["conn smythe","Конн Смайт Трофи — MVP плей-офф"],["selke","Фрэнк Селки Трофи — лучший оборонительный нападающий"],["jennings","Уильям Дженнингс Трофи — меньше всех пропустили"],["lady byng","Леди Бинг Трофи — за благородство"],["masterton","Билл Мастертон Трофи — за преданность хоккею"],["clancy","Кинг Клэнси Трофи — за лидерство и благотворительность"],["jack adams","Джек Адамс Эворд — лучший тренер"],["o'ree","Премия Вилли О'Ри"],["foundation","Премия фонда НХЛ"],["plus-minus","Лучший показатель плюс-минус"],["all-star","Матч всех звёзд — MVP"]];
const tro=t=>{if(TROPHY[t])return TROPHY[t];const k=String(t||"").toLowerCase().replace(/[“”"]/g,"");const m=TRK.find(([w])=>k.includes(w));return m?m[1]:t};
const MON=["января","февраля","марта","апреля","мая","июня","июля","августа","сентября","октября","ноября","декабря"];
function dateRu(d){if(!d)return"";const [y,m,dd]=String(d).split("-");return `${+dd} ${MON[+m-1]} ${y}`}
function draftRu(dr){if(!dr)return"Не выбирался на драфте НХЛ — пришёл в лигу свободным агентом.";const t=dr.teamAbbrev;return `Драфт ${dr.year}: ${dr.round}-й раунд, ${dr.overallPick}-й номер, выбран «${RU[t]||OLD_RU[t]||t}».`}
function careerBio(c,tm){if(!c)return"";const cr=(c.career||{}).regularSeason,cp=(c.career||{}).playoffs;const nhl=(c.seasons||[]).filter(x=>x.lg==="NHL"&&x.gt===2);
  const first=nhl.length?seasonLab(nhl[0].s):null;const cc=CTRY[c.country];const city=c.city?trl(c.city):"";
  const isG=c.pos==="G";const parts=[];
  parts.push(`Родился ${dateRu(c.born)}${city?` — ${city}`:""}${cc?`, ${({RU:"Россия",CA:"Канада",US:"США",SE:"Швеция",FI:"Финляндия",CZ:"Чехия",SK:"Словакия",DE:"Германия",CH:"Швейцария",AT:"Австрия",DK:"Дания",NO:"Норвегия",LV:"Латвия",BY:"Беларусь",FR:"Франция"})[cc[0]]||cc[1]}`:""}.`);
  parts.push(draftRu(c.draft));
  if(first&&cr)parts.push(isG?`В НХЛ с сезона ${first}: ${cr.gamesPlayed} ${plural(cr.gamesPlayed,"матч","матча","матчей").split(" ").slice(1).join(" ")}, ${cr.wins||0} ${plural(cr.wins||0,"победа","победы","побед").split(" ").slice(1).join(" ")}, ${cr.shutouts||0} «на ноль».`:`В НХЛ с сезона ${first}: ${cr.gamesPlayed} ${plural(cr.gamesPlayed,"матч","матча","матчей").split(" ").slice(1).join(" ")}, ${cr.points} ${plural(cr.points,"очко","очка","очков").split(" ").slice(1).join(" ")} (${cr.goals} Г, ${cr.assists} П).`);
  if(cp&&cp.gamesPlayed)parts.push(isG?`В плей-офф — ${cp.gamesPlayed} ${plural(cp.gamesPlayed,"матч","матча","матчей").split(" ").slice(1).join(" ")}.`:`В плей-офф — ${cp.gamesPlayed} ${plural(cp.gamesPlayed,"матч","матча","матчей").split(" ").slice(1).join(" ")} и ${cp.points} ${plural(cp.points,"очко","очка","очков").split(" ").slice(1).join(" ")}.`);
  if((c.cups||[]).length)parts.push(`Обладатель Кубка Стэнли: ${c.cups.map(x=>cupYear(x.s)).join(", ")}.`);
  return parts.join(" ")}
const curSeason=()=>{const d=lastDate()||D.upcoming_date||"";const y=+d.slice(0,4),m=+d.slice(5,7);return m>=9?`${y}${y+1}`:`${y-1}${y}`};
/* карьера лежит в снимке раз в несколько дней: текущий сезон и суммы доводим до сегодняшних цифр */
function freshCareer(c,name){const s=skater(name),g=goalie(name),cur=curSeason();const rows=(c.seasons||[]).filter(x=>String(x.s)===cur&&x.lg==="NHL"&&x.gt===2);const L=s||g;if(rows.length!==1||!L||L.gp<rows[0].gp)return c;const o=rows[0];
  const n=s?{...o,gp:s.gp,g:s.g,a:s.a,pts:s.pts,pm:s.pm}:{...o,gp:g.gp,w:g.w,gaa:g.gaa,sv:g.sv,so:g.so||0};const d=k=>(+n[k]||0)-(+o[k]||0);const cr=(c.career||{}).regularSeason;
  const R=cr?{...cr,gamesPlayed:cr.gamesPlayed+d("gp"),...(s?{goals:cr.goals+d("g"),assists:cr.assists+d("a"),points:cr.points+d("pts")}:{wins:(cr.wins||0)+d("w"),shutouts:(cr.shutouts||0)+d("so")})}:cr;
  return {...c,seasons:c.seasons.map(x=>x===o?n:x),career:{...c.career,regularSeason:R}}}
function seasonsTable(c){const isG=c.pos==="G";const nhl=(c.seasons||[]).filter(x=>x.lg==="NHL"&&x.gt===2);
  const by={};nhl.forEach(x=>{const k=x.s;(by[k]=by[k]||[]).push(x)});const keys=Object.keys(by).sort().slice(-5).reverse();if(!keys.length)return"";
  const row=k=>{const xs=by[k];const sum=f=>xs.reduce((s,x)=>s+(+x[f]||0),0);const tms=xs.map(x=>team_ab(x.team)).filter(Boolean);
    const tl=tms.length?tms.map(t=>`<button data-team="${t}" class="tmi">${logo(t,22)}</button>`).join(""):"";
    return isG?`<tr><td>${seasonLab(k)}</td><td>${tl}</td><td>${sum("gp")}</td><td>${sum("w")}</td><td>${xs.length===1&&xs[0].gaa!=null?nz(xs[0].gaa,2):"—"}</td><td>${xs.length===1&&xs[0].sv!=null?nz(xs[0].sv*100,1)+"%":"—"}</td><td>${sum("so")}</td></tr>`
      :`<tr><td>${seasonLab(k)}</td><td>${tl}</td><td>${sum("gp")}</td><td>${sum("g")}</td><td>${sum("a")}</td><td><b>${sum("pts")}</b></td><td>${(v=>v>0?"+"+v:v)(sum("pm"))}</td></tr>`};
  return `<div class="sec"><h4 class="sub">Последние сезоны в НХЛ</h4><div class="tw"><table class="mt st5"><thead><tr><th>Сезон</th><th>Клуб</th>${isG?"<th>И</th><th>В</th><th>КН</th><th>%ОБ</th><th>«0»</th>":"<th>И</th><th>Г</th><th>П</th><th>О</th><th>+/−</th>"}</tr></thead><tbody>${keys.map(row).join("")}</tbody></table></div></div>`}
function milestones(c){const it=[];const Y=s=>String(s).slice(4);
  (c.cups||[]).forEach(x=>{const t=team_ab(x.team);it.push({k:x.s,y:Y(x.s),t:"Кубок Стэнли",x:t?`с «${RU[t]}»`:""})});
  (c.awards||[]).filter(a=>a.t!=="Stanley Cup"&&(a.s||[]).length).forEach(a=>{const ys=a.s.slice().sort((x,y)=>x-y);const n=ys.length;it.push({k:+ys[n-1],y:n>1?`×${n}`:Y(ys[0]),t:tro(a.t).replace(" — ",", "),x:n>1?ys.map(Y).join(", "):""})});
  if(c.draft&&c.draft.overallPick===1)it.push({k:+(c.draft.year+"0000"),y:String(c.draft.year),t:"Первый номер драфта",x:""});
  const cr=(c.career||{}).regularSeason,ex=[];
  if(cr&&c.pos!=="G"){if(cr.points>=1000)ex.push(["1000+","очков в НХЛ"]);else if(cr.points>=500)ex.push(["500+","очков в НХЛ"]);if(cr.goals>=500)ex.push(["500+","голов в НХЛ"]);}
  if(cr&&c.pos==="G"&&cr.wins>=300)ex.push([cr.wins>=500?"500+":"300+","побед в НХЛ"]);
  if(cr&&cr.gamesPlayed>=1000)ex.push(["1000+","матчей в НХЛ"]);
  if(c.hof)ex.unshift(["","Член Зала хоккейной славы"]);if(c.top100)ex.unshift(["","В списке 100 величайших игроков НХЛ"]);
  if(!it.length&&!ex.length)return"";it.sort((a,b)=>b.k-a.k);
  return `<div class="sec"><h4 class="sub">Вехи и трофеи</h4><ul class="mls">${it.map(m=>`<li><span class="y">${esc(m.y)}</span><span>${esc(m.t)}${m.x?`<small>${esc(m.x)}</small>`:""}</span></li>`).join("")}${ex.map(([n,t])=>`<li class="ex"><span class="y">${esc(n)}</span><span>${esc(t)}</span></li>`).join("")}</ul></div>`}
function transfers(c){const rows=(c.seasons||[]).filter(x=>x.gt===2&&!INTL.test(x.lg||""));const segs=[];
  rows.sort((a,b)=>a.s-b.s).forEach(x=>{const last=segs[segs.length-1];if(last&&last.team===x.team&&last.lg===x.lg){last.to=x.s;last.gp+=x.gp||0;last.pts+=x.pts||0}else segs.push({team:x.team,lg:x.lg,from:x.s,to:x.s,gp:x.gp||0,pts:x.pts||0})});
  if(!segs.length)return"";const isG=c.pos==="G";const yr=(a,b)=>a===b?seasonLab(a):`${String(a).slice(0,4)}–${String(b).slice(6)}`;
  return `<div class="sec"><h4 class="sub">Путь по клубам</h4><ol class="path">${segs.reverse().map(s=>{const ab=s.lg==="NHL"?team_ab(s.team):null;return `<li${ab?` data-team="${ab}" class="nhl"`:""}><span class="y">${yr(s.from,s.to)}</span><span class="c">${ab?logo(ab,22):""}<b>${esc(ab?RU[ab]:clubRu(s.team))}</b> <small>${esc(LEAGUE[s.lg]||s.lg)}</small></span><span class="n">${s.gp} И${isG?"":`, ${s.pts} О`}</span></li>`}).join("")}</ol></div>`}
function nationalBlock(c){const rows=(c.seasons||[]).filter(x=>NAT[x.lg]);if(!rows.length)return"";const by={};
  rows.forEach(x=>{const [t,w]=NAT[x.lg];const y=String(x.s).slice(4);const k=t+y;const ctry=NATC[String(x.team||"").replace(/\s*U\d+$/,"").replace(/\s*\(.*\)$/,"")]||trl(String(x.team||"").replace(/\s*U\d+$/,""));if(!by[k]||(x.gp||0)>(by[k].gp||0))by[k]={t,w,y,gp:x.gp||0,g:x.g||0,a:x.a||0,pts:x.pts||0,ctry}});
  const it=Object.values(by).sort((a,b)=>b.y-a.y||b.w-a.w);const isG=c.pos==="G";const ctry=it.find(x=>x.w>=7)?.ctry||it[0].ctry;
  return `<div class="sec"><h4 class="sub">Сборная: ${esc(ctry)}</h4><div class="nat">${it.map(x=>`<div class="${x.w>=7?"sen":""}"><b>${esc(x.t)} ${x.y}</b><small>${x.gp} И${isG?"":`, ${x.g} Г, ${x.a} П`}</small></div>`).join("")}</div><p class="note">МЧМ — молодёжный чемпионат мира, ЮЧМ — юниорский. Медали в данных НХЛ не указаны.</p></div>`}
async function fillCareer(name,tm){const h=headOf(name);const id=h?String(h).split("/").pop():null;const box=$("#career");if(!box||!id)return;let c=await loadPC(id);
  if(!c){box.innerHTML="";return}c=freshCareer(c,name);box.innerHTML=`<div class="sec"><h4 class="sub">Биография</h4><p class="txt">${T(careerBio(c,tm))}</p></div>${seasonsTable(c)}${milestones(c)}${transfers(c)}${nationalBlock(c)}`}
function playerSheet(name,tm){const s=skater(name),gk=goalie(name);tm=tm||(s||gk||{}).team;const pg=gk?[]:playerGames(name,tm);const mx=Math.max(1,...pg.map(x=>x.G+x.As));
  const withPts=pg.filter(x=>x.G||x.As).reverse();
  openSheet(`${playerHero(name,tm,s)}
   <div class="sh-b">${s?`<div class="kv"><div><small>Игры</small><b>${s.gp}</b></div><div><small>Голы</small><b>${s.g}</b></div><div><small>Передачи</small><b>${s.a}</b></div><div><small>Очки</small><b>${s.pts}</b></div><div><small>+/−</small><b>${s.pm>0?"+":""}${s.pm}</b></div>${s.toi?`<div><small>Время на льду</small><b>${mmss(s.toi_s?s.toi_s/60:s.toi)}</b><small>в среднем за матч</small></div>`:""}</div>`
     :gk?`<div class="kv"><div><small>Игры</small><b>${gk.gp}</b></div><div><small>В-П-ПО</small><b>${gk.w}-${gk.l}-${gk.otl}</b></div><div><small>% отражённых</small><b>${nz(gk.sv*100)}%</b></div><div><small>Коэф. надёжности</small><b>${nz(gk.gaa,2)}</b></div><div><small>Сухие матчи</small><b>${gk.so||0}</b></div></div>`:'<p class="note">Сезонной статистики по игроку пока нет в сводке.</p>'}
   ${pg.length?`<div class="sec"><h4 class="sub">Очки по матчам${pg.length>12?", последние\u00a012":""}</h4><div class="spk" style="--c:${tcol(tm)}">${pg.slice(-12).map(x=>{const p=x.G+x.As,op=x.g.home===tm?x.g.away:x.g.home;return `<div class="c" title="${esc(dShort(x.g.date))}, ${x.g.home===tm?"дома":"в гостях"}, ${EN[op]||op}: ${x.G} Г, ${x.As} П"><b>${p||""}</b><span class="bar"><i class="${p?"":"z"}" style="height:${p?p/mx*100:0}%"></i></span>${logo(op,24)}<small>${x.g.home===tm?"дома":"выезд"}</small></div>`}).join("")}</div></div>`:""}
   ${gk?"":`<div class="sec"><h4 class="sub">Матчи с очками</h4>${withPts.length?`<div class="box">${withPts.map(({g,G,As})=>{const opp=g.away===tm?g.home:g.away;return `<button class="lr" style="grid-template-columns:minmax(0,1fr) auto;width:100%" data-res="${g.date}" data-gid="${g.id}"><span class="who">${logo(opp,30)}<b>${EN[opp]}</b><small class="mute">${esc(dShort(g.date))}, ${g.away===tm?"в гостях":"дома"}</small></span><b>${gaHtml(G,As)}</b></button>`}).join("")}</div>`:'<p class="note">В архиве матчей пока нет его голов и передач.</p>'}<p class="note">Голы и передачи — по протоколам матчей из нашего архива.</p></div>`}<div id="career"><p class="note">Загружаю карьеру…</p></div></div>`);fillCareer(name,tm)}
function playersOf(x){const out=[];const seen=new Set();for(const n of x.players||[]){const s=skater(n)||goalie(n);const t=(s&&s.team)||(x.teams||[])[0];if(!seen.has(n)&&t){seen.add(n);out.push([n,t])}}return out}
/* элементы лонгрида: «## подзаголовок», «> выноска», {img,credit,link,cap} — фото внутри текста */
function bodyItem(p){if(p&&typeof p==="object"){if(p.img)return `<figure class="bimg"><img src="${esc(p.img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.parentNode.remove()">${p.cap||p.credit?`<figcaption>${p.cap?esc(p.cap):""}${p.credit?` <span>Фото: ${p.link?`<a href="${esc(p.link)}" target="_blank" rel="noopener">${esc(p.credit)}</a>`:esc(p.credit)}</span>`:""}</figcaption>`:""}</figure>`;return""}
  const s=String(p);if(s.startsWith("## "))return `<h3>${T(s.slice(3))}</h3>`;if(s.startsWith("> "))return `<blockquote>${T(s.slice(2))}</blockquote>`;return `<p>${T(s)}</p>`}
function readMin(x){const w=(x.body||[]).filter(p=>typeof p==="string").join(" ").split(/\s+/).length;return Math.max(1,Math.round(w/180))}
function storyChart(ch){const it=ch.items||[];if(!it.length)return"";const mx=Math.max(...it.map(x=>+x.value||0))||1;const cs=ch.color?` style="--hc:${ch.color}"`:"";
  return `<figure class="hch${ch.color?" tc":""}"${cs}><figcaption>${esc(ch.title||"")}</figcaption><div class="cols">${it.map(x=>`<div class="c${x.hl?" hl":""}"><b>${esc(x.value)}</b><span class="bar"><i style="height:${(+x.value||0)/mx*100}%"></i></span><small>${esc(x.label)}</small></div>`).join("")}</div>${ch.note?`<p class="note">${esc(ch.note)}</p>`:""}</figure>`}
function openArticle(k){const x=articles().find(a=>a.k===k);if(!x)return;const all=articles();const relA=all.filter(a=>a.k!==k&&(a.teams||[]).some(t=>(x.teams||[]).includes(t))).slice(0,3);const pls=playersOf(x);
  openSheet(`<article class="reader"><div class="rc-t">${coverHtml(x)}<button class="sh-x" data-close aria-label="Закрыть">×</button></div><div class="rb">
   ${metaHtml(x)}<h1>${T(x.title)}</h1>${x.dek&&x.body[0]!==x.dek?`<p class="dek">${T(x.dek)}</p>`:""}
   ${(x.teams||[]).length||pls.length?`<div class="who">${(x.teams||[]).map(t=>`<button data-team="${t}">${logo(t,32)}${EN[t]}</button>`).join("")}${pls.map(([n,t])=>`<button data-player="${esc(n)}" data-pteam="${t}">${photo(n,t,38)}${esc(pn(n))}</button>`).join("")}</div>`:""}
   ${x.facts&&x.facts.length?`<div class="facts">${x.facts.map(f=>`<div><b>${esc(f.v)}</b><small>${esc(f.l)}</small></div>`).join("")}</div>`:""}
   <div class="body">${x.body.map((p,i)=>bodyItem(p)+(x.chart&&i===(x.chart.after??1)?storyChart(x.chart):"")+((x.charts||[]).filter(c=>c.after===i).map(storyChart).join(""))).join("")}</div>
   ${x.image_link?`<p class="note">Фото: <a href="${esc(x.image_link)}" target="_blank" rel="noopener">${esc(x.image_src||"источник")}</a></p>`:""}
   ${x.sources&&x.sources.length?`<p class="note">Данные: ${x.sources.map(s=>esc(s)).join(", ")}</p>`:""}
   ${x.url?`<div class="acts"><a class="btn" href="${esc(x.url)}" target="_blank" rel="noopener">${IC.ext}Оригинал: ${esc(x.source||"источник")}</a></div>`:""}
   ${relA.length?`<div class="sec"><h4 class="sub">По теме</h4>${relA.map(r=>`<button class="plink" data-art="${r.k}" >${esc(r.title)}</button>`).join("")}</div>`:""}</div></article>`,"read")}

/* ===================== события ===================== */
document.addEventListener("click",e=>{const t=e.target.closest("button,a,[data-team],[data-player]");if(!t)return;const ds=t.dataset;
  if(ds.close!==undefined){closeSheet();return}
  if(ds.theme!==undefined){flipTheme();return}
  if(ds.search!==undefined){openSearch();return}
  if(ds.ht){HERO_TAB=ds.ht;const w=$("#hb");if(w)w.innerHTML=heroesBody();return}
  if(ds.art){openArticle(ds.art);return}
  if(ds.nav){closeSheet();go(ds.nav);return}
  if(ds.go){closeSheet();if(ds.open)OPEN.add(ds.open);go(ds.go);if(ds.open)setTimeout(()=>{const el=document.getElementById("g-"+ds.open);el&&el.scrollIntoView({behavior:"smooth",block:"start"})},80);return}
  if(ds.res){closeSheet();RES_DATE=ds.res;if(ds.gid)OPEN.add("r"+ds.gid);go("results");if(ds.gid)setTimeout(()=>{const el=document.getElementById("g"+ds.gid);el&&el.scrollIntoView({behavior:"smooth",block:"start"})},80);return}
  if(ds.rd!==undefined){if(ds.rd){RES_DATE=ds.rd;render()}return}
  if(ds.tog){OPEN.has(ds.tog)?OPEN.delete(ds.tog):OPEN.add(ds.tog);render();if(OPEN.has(ds.tog))liveTouch&&liveTouch();return}
  if(ds.tm){TBL_MODE=ds.tm;render();return}
  if(ds.jf){JF=ds.jf;render();return}
  if(ds.rconf){RAIL_CONF=ds.rconf;render();return}
  if(ds.rlead){RAIL_LEAD=ds.rlead;render();return}
  if(ds.ptab){PAUSE_TAB=ds.ptab;render();return}
  if(ds.hot){HOT_MODE=ds.hot;render();return}
  if(ds.team){teamSheet(ds.team);return}
  if(ds.player){playerSheet(ds.player,ds.pteam);return}
});
$("#sheet").addEventListener("click",e=>{if(e.target.id==="sheet")closeSheet()});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeSheet()});

/* ===================== умный поиск: игроки и команды ===================== */
const TEAM_ALIAS={WSH:"кэпиталз столичные капиталс",PIT:"пингвинз пингвины",SJS:"шаркс акулы",EDM:"ойлерз нефтяники",FLA:"пантерз пантеры",TBL:"лайтнинг молния тампа-бэй",CAR:"харрикейнз ураганы",MIN:"уайлд дикие",NJD:"девилз дьяволы",DET:"ред уингз красные крылья",CHI:"блэкхокс чёрные ястребы",BOS:"брюинз медведи",TOR:"мейпл лифс кленовые листья",MTL:"канадиенс хабс монреаль",VGK:"голден найтс золотые рыцари",COL:"эвеланш лавина",DAL:"старз звёзды",NYR:"рейнджерс нью-йорк",NYI:"айлендерс островитяне",UTA:"мамонт юта хоккей клаб аризона",SEA:"кракен",LAK:"кингз короли",ANA:"дакс утки",STL:"блюз",NSH:"предаторз хищники",WPG:"джетс",VAN:"кэнакс",CGY:"флэймз",OTT:"сенаторз",BUF:"сейбрз",PHI:"флайерз",CBJ:"блю джекетс"};
let SIDX=null;
const snorm=s=>String(s||"").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"").replace(/ё/g,"е").replace(/[^a-zа-я0-9 ]/g," ").replace(/\s+/g," ").trim();
function buildSIdx(){const H=(D&&D.heads)||{};const names=new Set([...Object.keys(H),...Object.keys(RUN),...((D.skaters||[]).map(x=>x.name)),...((D.goalies||[]).map(x=>x.name))]);const pl=[];
  names.forEach(n=>{const s=skater(n),g=goalie(n);const team=(H[n]?String(H[n]).split("/")[1]:null)||(s&&s.team)||(g&&g.team);if(!team)return;const ru=pn(n);
    pl.push({n,team,ru,key:" "+snorm(n)+" "+snorm(ru)+" ",tkey:" "+snorm([team,AB[team],RU[team],FULL[team],FULL_LAT[team],TEAM_ALIAS[team]||""].join(" "))+" ",pts:(s&&s.pts)||(g&&g.gp)||0})});
  const tm=Object.keys(FULL).map(a=>({a,key:" "+snorm([a,AB[a],RU[a],FULL[a],FULL_LAT[a],TEAM_ALIAS[a]||""].join(" "))+" "}));SIDX={pl,tm}}
function searchAll(q){if(!SIDX)buildSIdx();q=snorm(q);if(q.length<2)return {tm:[],pl:[]};const words=q.split(" ");
  const score=k=>{let s=0;for(const w of words){const i=k.indexOf(" "+w);if(i>=0)s+=10;else if(k.includes(w))s+=3;else return -1}return s};
  const tm=SIDX.tm.map(t=>({t,s:score(t.key)})).filter(x=>x.s>=0).sort((a,b)=>b.s-a.s).slice(0,4).map(x=>x.t.a);
  const score2=p=>{let s=0;for(const w of words){const i=p.key.indexOf(" "+w);if(i>=0)s+=10;else if(p.key.includes(w))s+=3;else if(p.tkey.indexOf(" "+w)>=0)s+=1;else return -1}return s};
  const pl=SIDX.pl.map(p=>({p,s:score2(p)})).filter(x=>x.s>=0).sort((a,b)=>b.s-a.s||b.p.pts-a.p.pts).slice(0,tm.length&&words.length===1?8:10).map(x=>x.p);
  return {tm,pl}}
function srchRender(){const q=$("#sq").value;const out=$("#sr");if(snorm(q).length<2){out.innerHTML=`<div class="empty">Начни вводить фамилию игрока или название клуба — по-русски или латиницей.</div>`;return}
  const {tm,pl}=searchAll(q);if(!tm.length&&!pl.length){out.innerHTML=`<div class="empty">Ничего не нашёл. Попробуй иначе: «Овечкин», «Ovechkin», «Вашингтон», «WSH».</div>`;return}
  out.innerHTML=`${tm.length?`<h5>Команды</h5>${tm.map(a=>{const t=TEAMS[a]||{};return `<button class="it" data-team="${a}">${logo(a,36)}<span><b>${esc(FULL[a])}</b><small>${t.gp!=null?`${t.w}-${t.l}-${t.otl}, ${plural(t.pts,"очко","очка","очков")}, ${place(a)}-е место`:""}</small></span></button>`}).join("")}`:""}
   ${pl.length?`<h5>Игроки</h5>${pl.map(p=>{const s=skater(p.n),g=goalie(p.n);const st=g?`${g.gp} И, ${nz(g.sv*100,1)}%`:s?`${s.gp} И, ${s.g} Г, ${s.a} П`:"";return `<button class="it" data-player="${esc(p.n)}" data-pteam="${p.team}">${photo(p.n,p.team,40)}<span><b>${esc(p.ru)} ${posTag(p.n)}</b><small>${esc(RU[p.team]||p.team)}${st?", "+st:""}</small></span></button>`}).join("")}`:""}`;
  const f=out.querySelector(".it");f&&f.classList.add("on")}
function openSearch(){const s=$("#srch");s.hidden=false;const i=$("#sq");i.value="";srchRender();setTimeout(()=>i.focus(),30)}
function closeSearch(){$("#srch").hidden=true}
document.addEventListener("DOMContentLoaded",()=>{});
(function initSearch(){const b=$("#sbtn");if(!b)return;b.onclick=openSearch;$("#sx").onclick=closeSearch;
  $("#srch").addEventListener("click",e=>{if(e.target.id==="srch")closeSearch();const it=e.target.closest(".it");if(it)closeSearch()});
  $("#sq").addEventListener("input",srchRender);
  $("#sq").addEventListener("keydown",e=>{const its=[...document.querySelectorAll("#sr .it")];let i=its.findIndex(x=>x.classList.contains("on"));
    if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();if(!its.length)return;its[i]&&its[i].classList.remove("on");i=(i+(e.key==="ArrowDown"?1:-1)+its.length)%its.length;its[i].classList.add("on");its[i].scrollIntoView({block:"nearest"})}
    if(e.key==="Enter"&&its[i]){its[i].click()}if(e.key==="Escape")closeSearch()});
  document.addEventListener("keydown",e=>{if(e.key==="/"&&!/input|textarea/i.test((document.activeElement||{}).tagName||"")){e.preventDefault();openSearch()}})})();


function renderChrome(){
  const cur=k=>isNav(k)?'aria-current="page"':"";
  $("#dock").innerHTML=DOCK.map(([k,l])=>`<button data-nav="${k}" ${k==="more"?(DOCK.some(d=>d[0]===VIEW&&d[0]!=="more")?"":'aria-current="page"'):cur(k)}>${IC[k]}<span>${l}</span></button>`).join("");
  $("#tnav").innerHTML=TOP.map(([k,l])=>`<button data-nav="${k}" ${VIEW===k||(k==="picks"&&VIEW==="power")?'aria-current="page"':""}>${l}</button>`).join("");
  const th=$("#theme");if(th){th.setAttribute("aria-label",isDark()?"Включить светлую тему":"Включить тёмную тему");th.title=isDark()?"Светлая тема":"Тёмная тема";}
  tick();const s=$("#strip .wrap");const h=stripHtml();if(s.dataset.h!==h){const x0=s.scrollLeft,first=!s.dataset.h;s.innerHTML=h;s.dataset.h=h;const on=s.querySelector(".sg.on");s.scrollLeft=x0||(on&&!s.dataset.l?(s.dataset.l=1,on.offsetLeft-90):x0)}}
/* дата и время по Москве: матчи на сайте тоже по Москве */
const DOCK=[["home","Главная"],["games","Матчи"],["results","Итоги"],["news","Новости"],["more","Ещё"]];
const TOP=[["home","Главная"],["games","Матчи"],["news","Новости"],["results","Итоги"],["table","Таблица"],["picks","Прогнозы"],["lead","Лидеры"],["teams","Команды"],["rus","Россияне"],["inj","Травмы"]];
function tick(){const u=$("#now");if(!u)return;const d=new Date();u.textContent=d.toLocaleDateString("ru-RU",{timeZone:"Europe/Moscow",weekday:"long",day:"numeric",month:"long"})+", "+kt(d)+" МСК"}
/* «в ночь на воскресенье, 27 декабря»: у матчей игрового дня по Москве обычно уже следующая дата */
const WDA=["воскресенье","понедельник","вторник","среду","четверг","пятницу","субботу"],WDI=["в воскресенье","в понедельник","во вторник","в среду","в четверг","в пятницу","в субботу"];
function mskDay(iso){return new Date(iso).toLocaleDateString("en-CA",{timeZone:"Europe/Moscow"})}
function nextDay(day){return new Date(Date.parse(day+"T12:00:00Z")+864e5).toISOString().slice(0,10)}
function dmLong(day){return new Date(day+"T12:00:00Z").toLocaleDateString("ru-RU",{day:"numeric",month:"long"})}
function nightOf(day,starts){if(!day)return"";const nx=nextDay(day);const late=!starts||!starts.length||starts.filter(s=>mskDay(s)===nx).length*2>=starts.length;
  return late?`в ночь на ${WDA[new Date(nx+"T12:00:00Z").getUTCDay()]}, ${dmLong(nx)}`:dLong(day)}
function upNight(){return nightOf(D.upcoming_date,todayGames().map(m=>m.start))}
function startWords(iso){const d=mskDay(iso),t=mskDay(Date.now()),h=+kt(iso).slice(0,2);if(d===t)return `сегодня в ${kt(iso)}`;if(d===nextDay(t))return h<9?`этой ночью в ${kt(iso)}`:`завтра в ${kt(iso)}`;return `${WDI[new Date(d+"T12:00:00Z").getUTCDay()]}, ${dmLong(d)}, в ${kt(iso)}`}
/* «Коротко»: одна строка о том, что происходит прямо сейчас */
function digest(){const out=[];const u=todayGames(),lv=u.filter(m=>{const L=liveOf(m);return L&&L.state==="in"});const d=lastDate(),gs=A.games.filter(g=>g.date===d);const ago_=d?Math.round((Date.parse(nhlDate(Date.now()))-Date.parse(d))/864e5):9;
  if(lv.length)out.push(`На льду ${plural(lv.length,"матч","матча","матчей")} прямо сейчас.`);
  if(gs.length&&ago_<=1&&!lv.length){const j=(D.journal||[]).filter(x=>x.date===d&&(x.type||"win")==="win"&&x.result&&x.result!=="void");const hit=j.filter(x=>x.result==="hit").length;
    out.push(`Ночью ${plural(gs.length,"матч","матча","матчей")}${j.length?`, модель угадала ${hit} из ${j.length}`:""}.`)}
  const s=nextStart();if(s){const n=u.length;const f=u.filter(m=>m.start===s)[0];out.push(onPause()?`Лига на паузе. Лёд зальют ${startWords(s)}: «${EN[f.home]}» — «${EN[f.away]}» и ещё ${plural(n-1,"матч","матча","матчей")}.`:`${out.length?"Следующий":"Первый"} матч ${startWords(s)}, всего ${plural(n,"игра","игры","игр")}.`)}
  return out.join(" ")}
function stripHtml(){if(!D)return"";const d=lastDate();const gs=A.games.filter(g=>g.date===d);
  const up=(D.upcoming||[]).filter(m=>!A.games.some(g=>g.away===m.away&&g.home===m.home&&g.date>=nhlDate(m.start)));
  const row=(t,s,lo)=>`<span class="r ${lo?"lo":""}">${logo(t,20)}<i>${AB[t]||t}</i><b>${s}</b></span>`;
  const day=iso=>`<span class="sday">${esc(dShort(iso))}</span>`;let h="";
  if(gs.length)h+=day(d)+gs.map(g=>{const aw=g.as>g.hs;return `<button class="sg" data-res="${g.date}" data-gid="${g.id}" aria-label="${EN[g.home]} ${g.hs}, ${EN[g.away]} ${g.as}">${row(g.home,g.hs,aw)}${row(g.away,g.as,!aw)}<small>${endTag(g.end)||"итог"}</small></button>`}).join("");
  const upd=D.upcoming_date||(up[0]&&nhlDate(up[0].start));
  const pre=m=>{const p=modelOf(m);return `<button class="sg" data-go="games" data-open="${m.away}-${m.home}" aria-label="${kt(m.start)}, ${EN[m.home]} — ${EN[m.away]}">${row(m.home,p&&pB(p,"home")!=null?pp2(pB(p,"home"))[0]:"",p&&p.p_home<.5)}${row(m.away,p&&pB(p,"home")!=null?pp2(pB(p,"home"))[1]:"",p&&p.p_away<.5)}<small>${kt(m.start)}</small></button>`};
  if(up.length)h+=(gs.length&&d===upd?"":day(upd))+up.map(m=>{const L=liveOf(m);if(L&&L.state!=="pre"){const aw=L.as>L.hs,po=L.state==="post";return `<button class="sg ${po?"":"on"}" data-go="games" data-open="${m.away}-${m.home}">${row(m.home,L.hs,po&&aw)}${row(m.away,L.as,po&&!aw)}<small>${po?(L.end||"итог"):esc(L.short).replace(" · ","<br>")}</small></button>`}return pre(m)}).join("");
  const fut=(D.week||[]).filter(w=>w.date>(upd||"")&&state(w.start)==="pre");const days=[...new Set(fut.map(w=>w.date))].sort();let n=0;
  for(const dd of days){if(n>=8)break;const gg=fut.filter(w=>w.date===dd).sort((a,b)=>a.start<b.start?-1:1);n+=gg.length;h+=day(dd)+gg.map(pre).join("")}
  return h}
/* ---------- матч: строка ---------- */
function pp2(ph){const f=Math.round(Math.max(ph,1-ph)*100);return ph>=.5?[f+"%",100-f+"%"]:[100-f+"%",f+"%"]}
function side_(a,cls,lo,extra=true){return `<span class="tm ${cls} ${lo?"lo":""}">${logo(a,44)}<span class="n"><b>${EN[a]}</b>${extra?`<small>${rec(a)}</small>`:""}</span></span>`}
function timeCell(m,L){if(L&&L.state==="in")return `<span class="t live">${/пер/.test(L.ps||"")?`${esc(L.ps.split(" ")[0])}<small>период${L.clock==="перерыв"?" окончен, перерыв":L.clock?",\u00a0"+esc(L.clock):""}</small>`:`${esc(L.ps||L.per)}<small>${esc(L.clock||"идёт")}</small>`}</span>`;
  if(L&&L.state==="post")return `<span class="t">Финал<small>${L.end?endLong(L.end):kt(m.start)}</small></span>`;
  const s=state(m.start);return `<span class="t">${kt(m.start)}${s==="pre"&&rel(m.start)&&!/ д$/.test(rel(m.start))?`<small>${rel(m.start)}</small>`:s==="live"?"<small>идёт</small>":s==="done"?"<small>завершён</small>":""}</span>`}
function whyLine(p){const ph=pB(p,"home");if(ph==null)return"";const f=Math.max(ph,1-ph),w=f<.545?"Почти равный матч":f<.62?"Небольшой перевес":f<.7?"Заметный перевес":"Большой перевес";const mk=p.mkt_home;if(mk==null)return w;
  const same=(mk>=.5)===(ph>=.5),mf=ph>=.5?mk:1-mk;return `${w}, рынок ${!same?"за соперника":Math.abs(mf-f)<.03?"думает так же":"даёт "+Math.round(mf*100)+"%"}`}
function midIce(m,p){const ph=pB(p,"home");if(ph==null)return `<span class="mid"></span>`;const [x,y]=pp2(ph);return `<span class="mid"><b class="${ph>=.5?"on":""}">${x}</b>${iceBar(m.home,m.away,ph)}<b class="${ph<.5?"on":""}">${y}</b><small>${whyLine(p)}</small></span>`}
function gRow(m,{mo=false,rep=false}={}){const key=`${m.away}-${m.home}`,open=OPEN.has(key);const p=modelOf(m);const L=liveOf(m);
  const pickT=m.pick_side?sideTeam(m,m.pick_side):(p?fcOf(p,m).t:null);const tp=m.total_pick;const po=oddsOf(m,m.pick_side);const vs=vsOf(p,m);
  const lv=L&&L.state!=="pre",post=lv&&L.state==="post",aw=lv&&L.as>L.hs;const sure=p&&p.verdict&&p.verdict.sure&&!lv;
  const tags=[sure?`<span class="tag blue">Уверенный фаворит</span>`:"",vs&&!lv&&(vs.win||vs.tot)?`<span class="tag gold">Против рынка${vs.win?"":" по голам"}</span>`:"",lv?liveChips(m,L):""].join("");
  return `<div class="g${mo?" mo":""}${rep?" rep":""}${L&&L.flash?" flash":""}" id="g-${key}" style="--fc:${L&&L.flash?tcol(L.flash):"transparent"}"><button class="gr${L&&L.state!=="pre"?" lv":""}" data-tog="${key}" aria-expanded="${open}">${timeCell(m,L)}
    ${side_(m.home,"h",post&&aw)}${lv?`<span class="mid sc"><b>${L.hs}</b><i>:</i><b>${L.as}</b></span>`:midIce(m,p)}${side_(m.away,"a",post&&!aw)}
    <span class="pk">${pickT?`<span class="k"><small>Победа</small>${RU[pickT]}${po?` <em>${f2(po)}</em>`:""}</span>`:""}${tp?`<span class="k${(picksOf(m).find(x=>/^(Больше|Меньше)/.test(x.t))||{}).p<.53?" weak":""}"><small>Голы</small>${tp.side==="over"?"Больше":"Меньше"} ${esc(dc(tp.line))}${tp.odds?` <em>${f2(tp.odds)}</em>`:""}</span>`:""}${tags?`<span class="tags">${tags}</span>`:""}</span>${IC.chev}
    ${mo&&D.motd&&D.motd.text?`<span class="mo-t"><b>Матч дня.</b> ${T(D.motd.text)}</span>`:""}</button>${open?gDetail(m,p,L):""}</div>`}
/* что с прогнозом прямо сейчас: r — hit, miss или пусто, если ещё не решено */
function winNow(side,L){if(!L||L.state==="pre")return null;const fin=L.state==="post",w=L.hs===L.as?null:L.hs>L.as?"home":"away";
  return !w?{r:"",t:"пока ничья"}:w===side?{r:"hit",t:fin?"угадан":"заходит"}:{r:"miss",t:fin?"мимо":"пока не заходит"}}
function totNow(tp,L){if(!L||L.state==="pre")return null;const fin=L.state==="post",n=+tp.line,t=L.hs+L.as,gl=k=>plural(k,"гол","гола","голов");
  if(tp.side==="over")return t>n?{r:"hit",t:fin?"угадан":"уже зашёл"}:fin?(t===n?{r:"void",t:"возврат"}:{r:"miss",t:"мимо"}):{r:"",t:`нужно ещё ${gl(Math.floor(n)+1-t)}`};
  if(t>n)return {r:"miss",t:fin?"мимо":"уже не зайдёт"};if(fin)return t===n?{r:"void",t:"возврат"}:{r:"hit",t:"угадан"};
  const k=Math.ceil(n)-1-t;return k<0?{r:"",t:"пока возврат"}:{r:"hit",t:k?`заходит, запас ${k}`:"заходит впритык"}}
function picksOf(m){const p=modelOf(m),L=liveOf(m),side=m.pick_side||(p?fcOf(p,m).side:null),tp=m.total_pick,o=[];
  if(side){const ph=pB(p,side);o.push({t:RU[sideTeam(m,side)],p:ph,s:winNow(side,L)})}
  if(tp){const q=p&&p.p_over!=null?(tp.side==="over"?p.p_over:1-p.p_over):null;o.push({t:`${tp.side==="over"?"Больше":"Меньше"} ${dc(tp.line)}`,p:q,s:totNow(tp,L)})}
  return o}
function pickLines(m,short){const l=picksOf(m);return(short&&l.length>1?l.slice(1):l).map(x=>`<span class="ml${!x.s&&x.p!=null&&x.p<.53?" weak":""}">${x.s?MK[x.s.r]||MK.wait:MK.wait}<b>${x.t}</b><em class="${x.s?(x.s.r==="hit"?"pos":x.s.r==="miss"?"neg":""):""}">${x.s?x.s.t:x.p==null?"":x.p<.505?"почти 50 на 50":"шанс "+pct(x.p)}</em></span>`).join("")}
function liveClock(L){return /пер/.test(L.ps||"")?`${L.ps.split(" ")[0]} период${L.clock==="перерыв"?", перерыв":L.clock?", "+L.clock:""}`:`${L.ps||L.per}${L.clock?", "+L.clock:""}`}
function mCard(m,i,fit=""){const key=`${m.away}-${m.home}`,p=modelOf(m),L=liveOf(m),lv=L&&L.state!=="pre",go=lv&&L.state==="in",ph=pB(p,"home"),vs=vsOf(p,m),sure=p&&p.verdict&&p.verdict.sure;const st=state(m.start);
  const val=t=>lv?(t===m.home?L.hs:L.as):ph==null?"":pp2(ph)[t===m.home?0:1],hi=t=>lv?(t===m.home?L.hs>=L.as:L.as>=L.hs):ph==null||(t===m.home)===(ph>=.5);
  const row=t=>`<span class="mr${hi(t)?" on":""}">${logo(t,28)}<b>${EN[t]}</b><i>${val(t)}</i></span>`;
  const tm=go?`<b class="live">${esc(liveClock(L))}</b>`:lv?`<b>Финал${L.end?", "+endLong(L.end):""}</b>`:`<b>${kt(m.start)}</b>${st!=="pre"?"<small>идёт</small>":rel(m.start)?`<small>${rel(m.start)}</small>`:""}`;
  return `<button class="mc${fit}${go?" lv":""}${i>5&&!go?" xt":""}${L&&L.flash?" flash":""}" style="--fc:${L&&L.flash?tcol(L.flash):"transparent"}" data-go="games" data-open="${key}"><span class="mh">${tm}${sure?'<span class="chp b">уверенный фаворит</span>':vs&&(vs.win||vs.tot)?`<span class="chp">против рынка</span>`:""}</span>
   ${row(m.home)}${row(m.away)}<span class="mp">${pickLines(m,!lv)}</span></button>`}
function todaySec(){const u=todayGames(),md=onPause()?null:motdOf();if(!u.length||onPause())return"";const w=m=>{const L=liveOf(m);return L&&L.state==="in"?0:L&&L.state==="post"?2:1},l=u.filter(m=>m!==md).sort((a,b)=>w(a)-w(b));
  const all=u.flatMap(picksOf).filter(x=>x.s&&x.s.r!=="void"),h=all.filter(x=>x.s.r==="hit").length,fin=u.every(m=>w(m)===2),n=l.length,q=n%4;
  /* последняя строка без пустых мест: одиночная карточка широкая, пара и тройка растягиваются */
  const fit=i=>(q===1&&i===n-1?" w4":q===2&&i>=n-2||q===3&&i===n-1?" w2":"")+(n%2&&i===n-1?" odd":"");
  return `<section class="sec">${hd(dayWord()==="Сегодня"?"Матчи сегодня":dayWord()==="Завтра"?"Матчи завтра":dayWord(),esc(upNight()),more_("games","Все матчи"))}<p class="lead-n">${all.length?`${fin?"Сбылось":"Сейчас заходит"} <b>${h}\u00a0из\u00a0${all.length}</b> прогнозов.`:"Процент — шанс на победу, ниже прогноз по голам."}</p>
   <div class="mcs${md?" md":""}${n===1?" one1":""}">${md?posterCard(md,w(md)===1&&l.some(m=>w(m)===0)):""}${l.map((m,i)=>mCard(m,i,fit(i))).join("")}</div>${n>6?`<button class="btn mcm" data-go="games">Все ${plural(u.length,"матч","матча","матчей")}</button>`:""}</section>`}
function liveChips(m,L){const k=["Победа","Голы"];return picksOf(m).map((x,i)=>x.s?`<span class="tag ${x.s.r==="hit"?"ok":x.s.r==="miss"?"red":""}">${/^(Больше|Меньше)/.test(x.t)?k[1]:k[0]}: ${x.s.t}</span>`:"").join("")}
function gMini(m,showT){const key=`${m.away}-${m.home}`,p=modelOf(m),L=liveOf(m),lv=L&&L.state!=="pre";const ph=pB(p,"home");const hw=lv?L.hs>=L.as:ph==null||ph>=.5,aw=lv?L.as>=L.hs:ph==null||ph<=.5;
  if(lv)return `<button class="gm res${L.flash?" flash":""}" style="--fc:${L.flash?tcol(L.flash):"transparent"}" data-go="games" data-open="${key}">${logo(m.home,28)}<b class="${hw?"":"lo"}">${EN[m.home]}</b><span class="gs">${L.hs}:${L.as}<small class="${L.state==="in"?"live":""}">${L.state==="in"?esc(L.short.replace(" · "," ").replace(/^перерыв после .*/,"перерыв")):endTag(L.end)||"итог"}</small></span><b class="a ${aw?"":"lo"}">${EN[m.away]}</b>${logo(m.away,28)}</button>`;
  return `<button class="gm" data-go="games" data-open="${key}"><span class="gt">${showT?kt(m.start):""}</span>${logo(m.home,28)}<span class="gn"><span><b class="${hw?"":"lo"}">${EN[m.home]}</b><b class="${aw?"":"lo"}">${EN[m.away]}</b></span>${ph==null?"":`<span class="gp2"><b class="${hw?"on":""}">${pp2(ph)[0]}</b>${iceBar(m.home,m.away,ph)}<b class="${aw?"on":""}">${pp2(ph)[1]}</b></span>`}</span>${logo(m.away,28)}</button>`}
function rMini(g){const aw=g.as>g.hs;return `<button class="gm res" data-res="${g.date}" data-gid="${g.id}">${logo(g.home,28)}<b class="${aw?"lo":""}">${EN[g.home]}</b><span class="gs">${g.hs}:${g.as}${endTag(g.end)?`<small>${endTag(g.end)}</small>`:""}</span><b class="a ${aw?"":"lo"}">${EN[g.away]}</b>${logo(g.away,28)}</button>`}
function pbar(lab,h,a,ph){const [x,y]=pp2(ph);return `<div class="pbr"><small>${lab}</small><b class="${ph>=.5?"on":""}">${x}</b>${iceBar(h,a,ph)}<b class="${ph<.5?"on":""}">${y}</b></div>`}
function vsBox(p,m){if(!p||p.p_home==null)return"";const vs=vsOf(p,m);const tl=m.total_pick?m.total_pick.line:(m.odds||{}).total;
  const msg=!vs?"":vs.win&&vs.tot?"Модель против рынка и в исходе, и в голах.":vs.win?`Модель против рынка: рынок за «${RU[vs.mk.t]}», модель за «${RU[vs.f.t]}».`:vs.tot?"В исходе модель с рынком согласна, а в голах нет.":"Модель согласна с рынком.";
  const two=(l,ov)=>`<div class="ou"><small>${l}</small><b class="${ov>=.5?"on":""}">Больше ${pct(ov)}</b><span><i style="width:${ov*100}%"></i></span><b class="${ov<.5?"on":""}">Меньше ${pct(1-ov)}</b></div>`;
  return `<div class="vsb full"><h4>Кто победит</h4><div class="pbh"><span>${EN[m.home]}</span><span>${EN[m.away]}</span></div>
   ${pbar("Модель",m.home,m.away,p.p_home)}${p.mkt_home!=null?pbar("Рынок",m.home,m.away,p.mkt_home):""}
   ${p.p_over!=null?`<h4>Сколько голов${tl!=null?`, линия ${esc(dc(tl))}`:""}</h4>${two("Модель",p.p_over)}${p.mkt_over!=null?two("Рынок",p.mkt_over):""}`:""}
   ${msg?`<p class="msg ${vs.win||vs.tot?"df":""}">${msg}</p>`:""}</div>`}
function booksTable(m){const o=m.odds,x=m.odds_1x,bk=m.books||{};if(!o&&!x&&!Object.keys(bk).length)return"";
  const r=(name,note,a,h,t)=>`<tr><td>${name}<small>${note}</small></td><td>${f2(h)}</td><td>${f2(a)}</td><td>${t&&t.total!=null?`${dc(t.total)}: ${f2(t.over)} / ${f2(t.under)}`:"—"}</td></tr>`;
  const BN={marathonbet:"Линия 3",onexbet:"Линия 2"};
  return `<div class="tw"><table class="mt"><thead><tr><th>Линия</th><th>${EN[m.home]}</th><th>${EN[m.away]}</th><th>Больше / меньше</th></tr></thead><tbody>
   ${o?r("Линия 1","ориентир, победа с овертаймом",o.away,o.home,o):""}${x&&x.home?r("Линия 2",`основное время, ничья ${f2(x.draw)}`,x.away,x.home,x):""}
   ${Object.entries(bk).filter(([k])=>k!=="onexbet"||!x).map(([k,b])=>r(BN[k]||esc(k),b.draw?`основное время, ничья ${f2(b.draw)}`:"с овертаймом",b.away,b.home,b)).join("")}</tbody></table></div>`}
function modelBlk(p,m,openIt){if(!p)return"";const es=essayOf(p);const h2h=p.h2h||[];
  return `<details class="more full"${openIt?" open":""}><summary>Как считала модель</summary><div class="in">
    <div class="blk">${es.length?`<div class="ess">${es.map(x=>`<p>${esc(x)}</p>`).join("")}</div>`:""}
     <div class="kv"><div><small>Ожидаемые голы</small><b>${nz(p.lam_home)} : ${nz(p.lam_away)}</b></div>${p.p_home_reg!=null?`<div><small>Победа ${RU[p.home]} в основное</small><b>${pct(p.p_home_reg)}</b></div><div><small>Ничья в основное</small><b>${pct(p.p_ot)}</b></div><div><small>Победа ${RU[p.away]} в основное</small><b>${pct(p.p_away_reg)}</b></div>`:`<div><small>Ничья в основное</small><b>${pct(p.p_ot)}</b></div>`}</div>${incNote(p)}</div>
    <div class="blk"><h4>Из чего складывается оценка</h4><ul class="ul">${modelWhy(m||p,p).map(x=>`<li>${x}</li>`).join("")}</ul>
     ${h2h.length?`<h4>Личные встречи в сезоне</h4><ul class="ul">${h2h.map(g=>`<li>${esc(dShort(g.date))}: ${EN[g.home]} — ${EN[g.away]} <b>${esc(scH(g.score))}</b>${g.end&&g.end!=="REG"?" "+endTag(g.end):""}</li>`).join("")}</ul>`:""}</div></div></details>`}
function gDetail(m,p,L){const tp=m.total_pick;const pickT=m.pick_side?sideTeam(m,m.pick_side):(p?fcOf(p,m).t:null);const po=oddsOf(m,m.pick_side);
  const ga=m.goalies||[];const injA=injOut(m.away),injH=injOut(m.home);
  const pick=pickT||tp?`<div class="picks full">${pickT?`<div><small>Модель: кто победит</small><b>${RU[pickT]}${po?`<em>${f2(po)}</em>`:""}</b>${m.lean?`<p>${T(m.lean)}</p>`:""}</div>`:""}${tp?`<div><small>Модель: сколько голов</small><b>${tp.side==="over"?"Больше":"Меньше"} ${esc(dc(tp.line))}${tp.odds?`<em>${f2(tp.odds)}</em>`:""}</b>${tp.lean?`<p>${T(tp.lean)}</p>`:""}</div>`:""}</div>`:"";
  const fac=(m.factors||[]).length?`<div class="blk"><h4>Перед матчем</h4><ul class="ul">${m.factors.map(x=>`<li>${esc(x)}</li>`).join("")}</ul></div>`:"";
  const gl=`<div class="blk"><h4>Вратари</h4><div class="gls">${[1,0].map(i=>{const t=i?m.home:m.away;const gp=p&&(i?p.goalie_home:p.goalie_away);const raw=String(ga[i]||"");const nm=raw.split(" (")[0];const note=(/\((.*)\)/.exec(raw)||[])[1];const has=nm&&nm!=="не объявлен";
      return `<div>${has?photo(nm,t,56):logo(t,48)}<span><b>${has?pref(nm,t):"Не объявлен"}</b><small>${EN[t]}${has&&note?`, ${esc(note==="не подтв."?"не подтверждён":note)}`:""}</small>${gp&&gp.sv?`<small>${nz(gp.sv*100)}% отражённых, ${plural(gp.gp,"матч","матча","матчей")}</small>`:""}</span></div>`}).join("")}</div>
    ${(injA.length||injH.length)?`<h4>Без кого играют</h4><ul class="ul">${[[m.home,injH],[m.away,injA]].filter(x=>x[1].length).map(([t,l])=>`<li><b>${EN[t]}:</b> ${l.map(x=>pref(x.name,t)).join(", ")}</li>`).join("")}</ul>`:""}</div>`;
  const lines=(m.odds||m.books||m.odds_1x)?`<div class="blk full"><h4>Линии</h4>${booksTable(m)}</div>`:"";
  const live=L&&L.state!=="pre"?liveBlock(m,L):"";
  return `<div class="x">${live}${pick}${live?"":vsBox(p,m)}${fac}${gl}${lines}${modelBlk(p,m)}<div class="acts full"><button class="btn" data-team="${m.home}">${logo(m.home,24)}${EN[m.home]}</button><button class="btn" data-team="${m.away}">${logo(m.away,24)}${EN[m.away]}</button></div></div>`}
function wRow({p,m,start,rep}){const key="w"+(p.id||p.away+p.home),open=OPEN.has(key);
  const b2b=[p.b2b_home&&RU[p.home],p.b2b_away&&RU[p.away]].filter(Boolean);
  return `<div class="g${rep?" rep":""}" id="${key}"><button class="gr" data-tog="${key}" aria-expanded="${open}"><span class="t">${kt(start)}</span>${side_(p.home,"h")}${midIce(p,p)}${side_(p.away,"a")}
    <span class="pk"><span class="k"><small>Победа</small>${RU[p.p_home>=p.p_away?p.home:p.away]}</span>${b2b.length?`<span class="tags"><span class="tag">Второй день подряд: ${b2b.join(", ")}</span></span>`:""}</span>${IC.chev}</button>${open?`<div class="x">${modelBlk(p,m,true)}</div>`:""}</div>`}
function hd(t,sub,btn,tag="h2"){return `<div class="hd"><${tag}>${t}</${tag}>${sub?`<p>${sub}</p>`:""}${btn||""}</div>`}
const more_=(go_,l)=>`<button class="lnk" data-go="${go_}">${l}</button>`;
function weekList(){const ids=new Set((D.upcoming||[]).map(x=>x.away+x.home));const all=mGames().filter(g=>(g.p.date||g.m.date)>(D.upcoming_date||"")&&!ids.has(g.p.away+g.p.home));if(!all.length)return"";
  const by={};all.forEach(g=>{const d=g.p.date||g.m.date;(by[d]=by[d]||[]).push(g)});
  return `<section class="sec">${hd("Дальше на неделе","Предварительно: по модели, без линии и вратарей")}${Object.entries(by).map(([d,gs],k)=>`<details class="day" ${k?"":"open"}><summary>${esc(nightOf(d,gs.map(g=>g.start)).replace(/^./,c=>c.toUpperCase()))}<small>${plural(gs.length,"матч","матча","матчей")}</small></summary><div class="list">${gs.map((g,i)=>wRow({...g,rep:i>0&&gs[i-1].start===g.start})).join("")}</div></details>`).join("")}</section>`}
function confLine(){const ex=confLegs();return ex.length?`<p class="txt">Увереннее всего модель в этих командах: ${ex.map(x=>`<b>${RU[x.t]}</b> ${pct(x.p)}`).join(", ")}.</p>`:""}
function vGames(){const u=todayGames();const mo=D.motd?u.find(x=>x.away===D.motd.away&&x.home===D.motd.home):null;
  if(!u.length)return `<div class="page">${noGames()}${weekList()}</div>`;
  return `<div class="page"><section class="sec">${hd(dayWord()==="Ближайшие матчи"?"Матчи":dayWord()==="Сегодня"?"Матчи сегодня":"Матчи завтра",esc(upNight())+", время московское","","h1")}
    <p class="lead-n">Процент — шанс на победу по нашей модели, с овертаймом и буллитами. Под линией коротко: насколько силён перевес и что думает рынок.</p>
    <div class="list">${u.map((m,i)=>gRow(m,{mo:m===mo,rep:i>0&&u[i-1].start===m.start})).join("")}</div>${confLine()}
    <p class="note">Проценты считает наша модель, мнение рынка в них не подмешано. Кэфы показаны для ориентира. «Против рынка» значит, что модель выбрала не ту сторону, что фаворит линии; такие прогнозы мы считаем отдельно в разделе «Прогнозы». Во время матча счёт обновляется сам.</p></section>${weekList()}</div>`}
function noGames(){const nx=(D.week||[]).filter(g=>state(g.start)==="pre").sort((a,b)=>a.start<b.start?-1:1)[0];
  return `<section class="sec">${hd("Матчи","","","h1")}<p class="empty">Сегодня матчей нет.${nx?` Следующий ${startWords(nx.start)}: «${EN[nx.home]}» — «${EN[nx.away]}».`:""}</p></section>`}
/* ===================== главная ===================== */
/* афиша матча дня: цвета двух клубов сходятся к счёту */
function motdOf(){const mo=D.motd,m=mo&&(D.upcoming||[]).find(x=>x.away===mo.away&&x.home===mo.home);return !m||state(m.start)==="done"&&!(liveOf(m)&&liveOf(m).state==="in")?null:m}
/* голы идущего матча под счётом: слева хозяева, справа гости */
function motdGoals(m,L){const S=LSUM[L.id],G=S?S.goals.filter(g=>g.per<5):null;if(!G)return"";if(L.as+L.hs===0)return '<p class="pst-g0">Голов пока нет.</p>';if(!G.length)return"";
  const col=t=>`<ul>${G.filter(g=>g.team===t).slice(-5).map(g=>`<li><b>${pref(g.who,g.team,true)}</b> <small>${g.per===4?"ОТ":g.per+"-й"}, ${esc(g.clock)}</small></li>`).join("")}</ul>`;
  return `<div class="pst-g" aria-label="Голы">${col(m.home)}${col(m.away)}</div>`}
function posterCard(m,late){const mo=D.motd,p=modelOf(m),L=liveOf(m),lv=L&&L.state!=="pre",go=lv&&L.state==="in";const ph=pB(p,"home");const dk=isDark(),[cH,cA]=dk?tpair(m.away,m.home).reverse():icePair(m.home,m.away),vs=vsOf(p,m),sure=p&&p.verdict&&p.verdict.sure;
  const nm=(t,cls)=>`<button class="pst-t ${cls}" data-team="${t}">${dk?badge(t,60):logo(t,60)}<span><b>${EN[t]}</b><small>${rec(t)}<span>, ${place(t)}-е место</span></small></span></button>`;
  const ln=(l,x)=>{const H=x>=.5,[a,b]=pp2(x);return `<div class="pst-l"><small>${l}</small><b class="${H?"on":""}">${a}</b><span class="wl" role="img" aria-label="${esc(EN[m.home])} ${a}, ${esc(EN[m.away])} ${b}" style="--p:${x*100}%;--c:${H?cH:cA}"><i class="${H?"f":""}"></i><i class="${H?"":"f"}"></i></span><b class="${H?"":"on"}">${b}</b></div>`};
  return `<section class="pst${go?" lv":""}${late?" late":""}" style="--h:${dk?tdeep(m.home):cH};--a:${dk?tdeep(m.away):cA}" aria-label="Матч дня">
   <div class="pst-h"><h3>Матч дня</h3>${sure?'<span class="chp b">уверенный фаворит</span>':vs&&(vs.win||vs.tot)?`<span class="chp">против рынка${vs.win?"":" по голам"}</span>`:""}<button class="lnk" data-go="games" data-open="${m.away}-${m.home}">Разбор матча</button></div>
   <div class="pst-v">${nm(m.home,"h")}<div class="pst-c">${lv?`<b>${L.hs}<i>:</i>${L.as}</b><small class="${go?"live":""}">${go?esc(liveClock(L)):`Финал${L.end?", "+endLong(L.end):""}`}</small>`:`<b class="tm">${kt(m.start)}</b><small>${esc(rel(m.start)||"скоро начнётся")}</small>`}</div>${nm(m.away,"a")}</div>
   <div class="pst-f">${ph!=null?`<div>${ln("Модель",ph)}${p.mkt_home!=null?ln("Рынок",p.mkt_home):""}</div>`:""}<div class="mp">${pickLines(m)}</div></div>
   ${go&&motdGoals(m,L)||(mo.text&&!go?`<p>${T(mo.text)}</p>`:"")}</section>`}
function nextStart(){const u=todayGames();return u.length&&u.every(m=>state(m.start)==="pre")?u[0].start:null}
function lineWords(l){let m=/^\s*(\d+)\s*\+\s*(\d+)\s*$/.exec(String(l||""));if(m){const g=+m[1],a=+m[2];return [g?plural(g,"гол","гола","голов"):"",a?plural(a,"передача","передачи","передач"):""].filter(Boolean).join(" и ")||"без очков"}
  m=/^\s*(\d+)\s*из\s*(\d+)/.exec(String(l||""));return m?`${plural(+m[1],"сейв","сейва","сейвов")} из ${m[2]} бросков`:String(l||"")}
function nightSec(){const d=lastDate();if(!d)return"";if(D.upcoming_date&&d>=D.upcoming_date)return"";const gs=A.games.filter(g=>g.date===d);
  return `<section class="sec">${hd("Последняя игровая ночь",esc(nightOf(d)),more_("results","Протоколы"))}<div class="scores">${gs.map(rMini).join("")}</div></section>`}
function tsec(t){const c=COLORS[t]||[],a=lum(tdeep(t));return [c[1],c[0],c[2]].find(x=>x&&(Math.max(lum(x),a)+.05)/(Math.min(lum(x),a)+.05)>=2.6)||"#FFFFFF"}
const jnum=n=>n?`<span class="jn">${String(n).split("").map(x=>`<i>${x}</i>`).join("")}</span>`:"";
function card3(x,i){const n=pnum(x.name,x.pos),h=headOf(x.name);
  return `<article class="jer" style="--c:${tdeep(x.team)};--c2:${tsec(x.team)};--c3:${tsec(x.team)==="#FFFFFF"?"#0A1B33":tsec(x.team)}"><button class="jb" data-player="${esc(x.name)}" data-pteam="${x.team}" aria-label="${esc(pn(x.name))}">${jnum(n)}${h?`<img src="${MG}${h}.png" alt="" loading="lazy" onerror="this.remove()">`:""}</button>
   <div class="jt"><small>${["Первая звезда","Вторая звезда","Третья звезда"][i]}</small><h3>${plink(x.name,x.team)}</h3><p class="ln">${logo(x.team,26)}${EN[x.team]}, ${esc(lineWords(x.line))}</p>${x.text?`<p>${T(x.text)}</p>`:""}</div></article>`}
function feat(x,role,big,sub){return `<div class="feat">${photo(x.name,x.team,132)}<div>${role?`<small>${role}</small>`:""}<h3>${plink(x.name,x.team)}</h3><p class="ln">${esc(lineWords(big))}${sub?`, ${sub}`:""}, ${EN[x.team]}</p>${x.text?`<p>${T(x.text)}</p>`:""}</div></div>`}
function heroPanel(n){if(!dailyReady())return "";const t=HERO_TAB;
  if(t==="stars")return `<div class="jers">${n.heroes.slice(0,3).map(card3).join("")}</div>`;
  if(t==="goalie")return feat(n.goalie,"",n.goalie.line,svp(n.goalie.line));
  if(t==="russian"){const r=ruNight(n);const top=n.russian;const rest=top?r.filter(x=>x.name!==top.name):r;
    return `${top?feat(top,"Лучший за ночь",top.line):""}${rest.length?`<div class="cols2 list">${rest.filter(x=>x.k>=1).map((x,i)=>lrow(x,i,x.g?esc(x.line):lineHtml(x.line),x.sub)).join("")}</div>${(z=>z.length?`<p class="note">Без очков: ${z.map(x=>plink(x.name,x.team)).join(", ")}.</p>`:"")(rest.filter(x=>x.k<1))}`:""}`}
  if(t==="sense"){const x=sensation(n);const g=x&&A.games.find(y=>y.id===x.id);if(!g)return"";
    const why=x.kind==="тотал"?`Линия ждала: <b>${esc(x.tot)}</b>.`:x.fav&&x.eq?`Ждали равную игру: у ${EN[x.fav]} было около ${Math.round(x.p*100)}% по линии.`:x.fav?`Фаворитом был <b>${EN[x.fav]}</b>, линия давала около ${Math.round(x.p*100)}%.`:"";
    return `<div class="sense"><div class="sc"><span>${logo(g.home,84)}<i>${EN[g.home]}</i></span><b>${g.hs}:${g.as}</b><span>${logo(g.away,84)}<i>${EN[g.away]}</i></span></div><div><h3>${esc(x.head||"")}</h3>${why?`<p>${why}</p>`:""}${x.text?`<p>${T(x.text)}</p>`:""}<button class="lnk" data-res="${g.date}" data-gid="${g.id}">Протокол матча</button></div></div>`}
  if(t==="flop"){const x=(n.antiheroes||[])[0],tm=n.worst_team;
    return `<div class="flops">${x?feat(x,"Игрок",x.line):""}${tm?`<div class="feat">${logo(tm.abbr,120)}<div><small>Команда</small><h3><button class="plink" data-team="${tm.abbr}">${esc(EN[tm.abbr]||tm.abbr)}</button></h3><p class="ln">${rec(tm.abbr)} ${formDots(tm.abbr)}</p>${tm.text?`<p>${T(tm.text)}</p>`:""}</div></div>`:""}</div>`}
  return""}
function heroesBody(){if(!dailyReady())return "";const n=D.daily;const t=heroTabs(n);if(!t.some(x=>x[0]===HERO_TAB))HERO_TAB=t[0][0];
  return `<div class="tabs" role="tablist">${t.map(x=>`<button role="tab" data-ht="${x[0]}" aria-selected="${x[0]===HERO_TAB}">${x[1]}</button>`).join("")}</div><div class="hp">${heroPanel(n)}</div>`}
function heroesSec(){const n=D.daily;if(!dailyReady()||!n.heroes||!n.heroes.length)return"";
  return `<section class="sec">${hd("Герои ночи",esc(nightOf(n.date||lastDate())))}<div id="hb">${heroesBody()}</div></section>`}
/* новости */
const dekOf=x=>T(x.dek||(typeof x.body[0]==="string"?x.body[0]:"")||"");
function leadCard(x,big){return `<button class="lead ${big?"xl":""}" data-art="${x.k}">${coverHtml(x)}<span class="tx">${metaHtml(x)}<h3>${T(x.title)}</h3><p>${dekOf(x)}</p></span></button>`}
function nrow(x){return `<button class="nr" data-art="${x.k}">${coverHtml(x,"th",false)}<span>${metaHtml(x)}<h4>${T(x.title)}</h4><p>${dekOf(x)}</p></span></button>`}
function feedRow(x){return `<button class="fr" data-art="${x.k}"><h4>${T(x.title)}</h4>${metaHtml(x)}</button>`}
function storyFeat(x){return `<button class="story" data-art="${x.k}">${coverHtml(x,"cv",true)}<span class="tx"><small>История, ${readMin(x)} мин чтения</small><h3>${T(x.title)}</h3><p>${dekOf(x)}</p></span></button>`}
function colFeat(x){const p=(x.players||[])[0],s=p&&(skater(p)||goalie(p)),t=(s&&s.team)||(x.teams||[])[0];return `<button class="colf" data-art="${x.k}">${p?photo(p,t,88):t?logo(t,80):""}<span class="tx"><small>${esc(x.kicker&&x.kicker!=="Колонка Claude"?x.kicker:"Колонка")}</small><h3>${T(x.title)}</h3><p>${dekOf(x)}</p></span></button>`}
function vNews(){const arts=articles(),news=arts.filter(x=>x.kind==="news"),col=arts.filter(x=>x.kind==="column"),sty=arts.filter(x=>x.kind==="story");
  return `<div class="page"><section class="sec">${hd("Новости","Пересказываем по-русски, обновляем в течение дня","","h1")}${news.length?`<div class="nw"><div>${leadCard(news[0],true)}</div><div class="feed">${news.slice(1,9).map(feedRow).join("")}</div></div><div class="nrs">${news.slice(9).map(nrow).join("")}</div>`:`<p class="empty">Новостей пока нет. Они появятся после утреннего обновления.</p>`}</section>
   ${sty.length?`<section class="sec">${storyFeat(sty[0])}</section>`:""}
   ${col.length?`<section class="sec">${hd("Колонки","Разборы и итоги недели")}<div class="nrs">${col.map(nrow).join("")}</div></section>`:""}
   ${storiesList()}</div>`}
function storiesList(){const s=articles().filter(x=>x.kind==="story");if(s.length<2)return"";return `<section class="sec">${hd("История","Все материалы рубрики")}<div class="stg">${s.slice(1).map(x=>leadCard(x)).join("")}</div></section>`}
/* правая колонка */
const settled=t=>jAll().filter(x=>(t==="all"?(x.type||"win")!=="sure":(x.type||"win")===t)&&x.result&&x.result!=="void");
function accLine(lab,xs,why){if(!xs.length)return"";const h=xs.filter(x=>x.result==="hit").length,p=h/xs.length;return `<div class="al"><span>${lab}</span><b>${Math.round(p*100)}%</b><i style="--p:${(p*100).toFixed(1)}%"></i><small>${why?why+". ":""}Угадано ${h} из ${xs.length}</small></div>`}
function accW(){const w=settled("win");if(!w.length)return"";const d0=w.map(x=>x.date).sort()[0];return `<section class="wg">${hd("Точность модели","",more_("picks","Журнал"),"h3")}${accLine("Победители",w)}${accLine("Голы",settled("total"))}<p class="note">Сколько прогнозов сбылось с ${dmLong(d0)}. Монетка угадала бы 50%.</p></section>`}
function standW(){const list=ALL.filter(a=>CONF_OF[a]===RAIL_CONF).map(a=>TEAMS[a]).sort(cmp);
  return `<section class="wg">${hd("Таблица","",more_("table","Полностью"),"h3")}<div class="tabs sm">${["Восток","Запад"].map(c=>`<button data-rconf="${c}" aria-pressed="${RAIL_CONF===c}">${c}</button>`).join("")}</div>
   <table class="st w"><thead><tr><th></th><th class="l">Команда</th><th>И</th><th>О</th></tr></thead><tbody>${list.map((t,i)=>`<tr class="${i===8?"cut":""}" data-team="${t.abbr}"><td class="n">${i+1}</td><td class="l"><span class="tn">${logo(t.abbr,26)}${EN[t.abbr]}</span></td><td>${t.gp}</td><td class="p">${t.pts}</td></tr>`).join("")}</tbody></table></section>`}
function lrow(r,i,v,sub){return `<div class="lr"><span class="n">${i+1}</span>${photo(r.name,r.team,40)}<span class="nm2"><span>${plink(r.name,r.team)}${posTag(r.name,r.pos)}</span><small>${esc(sub||"").replace(/, /g,", ")}</small></span><span class="v">${v}</span></div>`}
function leadersW(){return `<section class="wg">${hd("Лидеры","",more_("lead","Все"),"h3")}<div class="tabs sm">${LTABS.map(([k,l])=>`<button data-rlead="${k}" aria-pressed="${RAIL_LEAD===k}">${l}</button>`).join("")}</div><div class="fill">${leaderRows(RAIL_LEAD,12).map((r,i)=>lrow(r,i,r.v,`${EN[r.team]}, ${r.sub}`)).join("")}</div></section>`}
function powerW(){const t=Object.entries(M.teams||{}).sort((a,b)=>b[1].power-a[1].power).slice(0,8);if(!t.length)return"";const mx=t[0][1].power;
  return `<section class="wg dsk">${hd("Сила команд","",more_("power","Все клубы"),"h3")}<div class="pwm">${t.map(([a,v],i)=>`<button data-team="${a}"><span class="n">${i+1}</span>${logo(a,28)}<b>${EN[a]}</b><span class="v">${Math.round(v.power*100)}</span></button>`).join("")}</div><p class="note">Индекс модели: ожидаемые и реальные голы с поправкой на соперников, 100 — середина лиги.</p></section>`}
function numberDay(){const n=(D.daily||{}).number;const f=EDGE&&(EDGE.findings||[]).find(freshEdge);
  const x=n&&n.big&&freshEdge(n)?n:f?{head:f.head,text:f.line,big:f.big,unit:f.unit,sub:f.sub,teams:f.teams,players:f.players,date:f.date}:null;if(!x)return"";
  const pl=(x.players||[])[0],tm=(x.teams||[])[0];
  return `<section class="numd"><div class="nv"><b>${esc(x.big)}${x.unit?`<i>${esc(x.unit)}</i>`:""}</b>${x.sub?`<p>${esc(x.sub)}</p>`:""}</div>
   <div class="nt"><small>Цифра дня</small><h3>${esc(x.head||"")}</h3><p>${esc(x.text||"")}</p><div class="nw2">${pl?`${photo(pl,tm,44)}${plink(pl,tm)}`:tm?`${logo(tm,40)}<button class="plink" data-team="${tm}">${esc(FULL[tm]||tm)}</button>`:""}<span class="note">Трекинг НХЛ EDGE${x.date?`, матчи по ${esc(dShort(x.date))}`:""}</span></div></div></section>`}
function pauseSec(){const tabs=PTABS.filter(([k])=>pauseRows(k).length>=5);if(!tabs.length)return"";
  const k=tabs.some(t=>t[0]===PAUSE_TAB)?PAUSE_TAB:tabs[0][0],P=D.pause||{},txt=P.rd===playedDate()?(P.texts||{})[k]:"";const rows=pauseRows(k),f=rows[0],n=pnum(f.name),h=headOf(f.name);
  return `<section class="sec">${hd("Сезон в цифрах","Кто как провёл первую часть чемпионата",more_("lead","Все лидеры"))}<div class="tabs">${tabs.map(([t,l])=>`<button data-ptab="${t}" aria-pressed="${t===k}">${l}</button>`).join("")}</div>
   <div class="ssn"><button class="jb tall" style="--c:${tdeep(f.team)};--c2:${tsec(f.team)}" data-player="${esc(f.name)}" data-pteam="${f.team}">${jnum(n)}${h?`<img src="${MG}${h}.png" alt="" loading="lazy" onerror="this.remove()">`:""}<span class="jc">${badge(f.team,46)}<b>${esc(pn(f.name))}</b><i>${f.v}</i></span></button>
   <div>${txt?`<p class="say">${T(txt)}</p>`:""}<div class="cols2 list">${rows.map((r,i)=>lrow(r,i,r.v,`${EN[r.team]}, ${r.sub}`)).join("")}</div></div></div></section>`}
/* первая полоса: лёд делится синими линиями на три зоны — матчи, главная новость, лента */
let ACC_LOW=false; /* утром после большой ночи точность уходит в правую колонку ниже */
function frontPage(eve){const arts=articles(),news=arts.filter(x=>x.kind==="news");const u=todayGames();let z1="";
  const d=lastDate(),gs=A.games.filter(g=>g.date===d),fresh=gs.length&&d!==D.upcoming_date&&!onPause()&&(mskHour()>=8&&mskHour()<15)&&Math.round((Date.parse(nhlDate(Date.now()))-Date.parse(d))/864e5)<=1;
  if(fresh)z1=`${hd("Итоги ночи",esc(nightOf(d).replace("в ночь на ","")),"","h2")}<div class="gms">${gs.map(rMini).join("")}</div><button class="lnk" data-go="results">Протоколы и голы</button>`;
  else if(u.length&&onPause()){let pt="";z1=`${hd(dayWord(),esc(upNight()),"","h2")}<div class="gms">${u.map(m=>{const t=kt(m.start),s=t!==pt;pt=t;return gMini(m,s)}).join("")}</div><p class="note">Процент — шанс на победу по нашей модели, с овертаймом и буллитами.</p><button class="lnk" data-go="games">Все матчи и разборы</button>`}
  ACC_LOW=!!fresh&&gs.length>6;z1+=(ACC_LOW?"":accW())+(u.length&&!fresh&&(!onPause()||u.length<6)?leadersW():"");
  if(!news.length&&!u.length&&!fresh)return"";
  return `<div class="front${eve?" eve":""}"><section class="z z1">${z1}</section><section class="z z2">${news[0]?leadCard(news[0],true):""}${news.length>2?`<div class="duo">${news.slice(1,3).map(x=>leadCard(x)).join("")}</div>`:""}</section>
   <section class="z z3">${hd("Лента","",more_("news","Все"),"h2")}<div class="feed fill">${news.slice(3,15).map(feedRow).join("")}</div></section></div>`}
const mskHour=()=>+new Date().toLocaleString("en-GB",{timeZone:"Europe/Moscow",hour:"2-digit",hour12:false}).slice(0,2);
function vHome(){const ps=onPause(),arts=articles(),sty=arts.find(x=>x.kind==="story"),col=arts.find(x=>x.kind==="column");
  const lv=todayGames().some(m=>{const L=liveOf(m);return L&&L.state==="in"});const eve=!ps&&(lv||mskHour()>=15||mskHour()<8&&todayGames().some(m=>state(m.start)!=="done"));
  const fp=frontPage(eve),top=todaySec();
  return `${staleBanner()}<div class="home">${lv?"":`<p class="dig">${T(digest())}</p>`}${eve?top+fp:fp+top}${ps?pauseSec():""}${sty?storyFeat(sty):""}
   <div class="split"><div class="page">${heroesSec()}${numberDay()}${ps||eve?nightSec():""}${col?`<section class="sec">${colFeat(col)}</section>`:""}</div><aside>${ACC_LOW?accW():""}${standW()}${powerW()}</aside></div></div>`}
/* ===================== итоги ===================== */
function goalList(items,away,home){if(!items.length)return"";let sa=0,sh=0;const pn_=k=>k==4?"Овертайм":k==5?"Буллиты":`${k}-й период`;const ST={pp:"большинство",sh:"меньшинство",en:"пустые ворота"},SK={"бол.":"большинство","мен.":"меньшинство","п.в.":"пустые ворота"};
  const per={};items.forEach(x=>(per[x.per]=per[x.per]||[]).push(x));
  return `<div class="goals">${Object.keys(per).sort().map(k=>`<div class="per">${pn_(+k)}</div>${per[k].map(x=>{if(+k!==5){x.team===away?sa++:sh++}
    const as=[...new Set(String(x.as||"").split(",").map(s=>s.trim()).filter(Boolean))];const kd=ST[x.kind]||SK[x.kind]||"";
    return `<div class="goal"><time>${+k===5?"":esc(x.time)}</time>${logo(x.team,30)}<span class="who"><b>${pref(x.who,x.team)}</b><small>${[as.length?as.map(a=>pref(a,x.team,true)).join(", "):+k===5?"":"без передач",kd].filter(Boolean).join("; ")}</small></span>${+k===5?"":`<span class="gsc"><b class="${x.team===home?"on":""}">${sh}</b>:<b class="${x.team===away?"on":""}">${sa}</b></span>`}</div>`}).join("")}`).join("")}</div>`}
/* ход матча: 60 минут как площадка во времени, голы хозяев сверху, гостей снизу */
function goalLine(items,home,away){const xs=items.filter(x=>+x.per<5);if(!xs.length)return"";const at=x=>{const m=/(\d+):(\d+)/.exec(x.time||"0:0")||[0,0,0];return (x.per-1)*20+ +m[1]+m[2]/60};const T=Math.max(60,...xs.map(at));const [ch,ca]=(isDark()?tpair(home,away):icePair(home,away));
  return `<div class="gline" aria-hidden="true"><span class="tr">${[20,40,...(T>60?[60]:[])].map(t=>`<i class="tk" style="left:${t/T*100}%"></i>`).join("")}${xs.map(x=>`<i class="gp ${x.team===home?"h":"a"}" style="left:${at(x)/T*100}%;--c:${x.team===home?ch:ca}" title="${esc(x.time)} ${esc(EN[x.team])}"></i>`).join("")}</span><small>${EN[home]}</small><small>${EN[away]}</small></div>`}
function goalsBlock(g){if(!g.goals||!g.goals.length)return g.end==="SO"&&g.as+g.hs===1?'<p class="note">Голов в игре не было, победа в серии буллитов.</p>':"";
  const it=g.goals.map(x=>({per:x[3],time:x[4],team:x[1],who:idName(x[6])||x[0],kind:x[2],as:x[7]?String(x[7]).split(",").map((id,i)=>idName(id)||String(x[5]||"").split(",")[i]||"").join(","):x[5]}));
  return goalLine(it,g.home,g.away)+goalList(it,g.away,g.home)}
function sbar(l,v,a,h,parse=x=>x){const x=+parse(v[1])||0,y=+parse(v[0])||0;const s=x+y||1;const [ch,ca]=tpair(h,a);
  return `<div class="sbar"><b class="${x>y?"on":""}">${esc(v[1])}</b><small>${l}</small><b class="${y>x?"on":""}">${esc(v[0])}</b><span class="tr"><i style="width:${x/s*100}%;background:${ch}"></i><i style="width:${y/s*100}%;background:${ca}"></i></span></div>`}
function sbHead(a,h){return `<div class="sbh"><span>${logo(h,28)}${EN[h]}</span><span>${EN[a]}${logo(a,28)}</span></div>`}
/* кто забил: прямо в строке, у своей стороны счёта */
const sur=n=>{const w=n.split(" ");return w.slice(w[0]===w[1]?2:1).join(" ")||n};
function scorers(g,t){const by={};(g.goals||[]).filter(x=>x[1]===t&&+x[3]<5).forEach(x=>{const n=pn(idName(x[6])||x[0]);by[n]=(by[n]||0)+1});return Object.entries(by).map(([n,c])=>`${esc(sur(n))}${c>1?`\u00A0×${c}`:""}`).join(", ")}
function resRow(g){const key="r"+g.id,open=OPEN.has(key);const aw=g.as>g.hs;
  return `<div class="g" id="g${g.id}"><button class="gr rs" data-tog="${key}" aria-expanded="${open}">${side_(g.home,"h",aw)}<span class="sco h">${scorers(g,g.home)}</span><span class="mid sc"><b class="${aw?"lo":""}">${g.hs}</b><i>:</i><b class="${aw?"":"lo"}">${g.as}</b>${endTag(g.end)?`<small>${endLong(g.end)}</small>`:""}</span><span class="sco">${scorers(g,g.away)}</span>${side_(g.away,"a",!aw)}${IC.chev}</button>
   ${open?`<div class="x">${g.recap?`<p class="say full">${T(g.recap)}</p>`:""}<div class="blk">${goalsBlock(g)}</div><div class="blk">${sbars(g)}${g.stars&&g.stars.length?`<h4>Три звезды матча</h4><ol class="ul">${g.stars.map(s=>{if(!s||s==="—")return"";const m=/^(.*)\s\((\w+)\)$/.exec(s);return `<li>${m?pref(m[1],m[2])+", "+EN[m[2]]:esc(s)}</li>`}).join("")}</ol>`:""}</div>
   <div class="acts full">${g.video?`<a class="btn" href="${esc(g.video)}" target="_blank" rel="noopener">${IC.play}Обзор матча</a>`:""}${g.gc?`<a class="btn" href="${esc(g.gc)}" target="_blank" rel="noopener">${IC.ext}Матч на NHL.com</a>`:""}<button class="btn" data-team="${g.home}">${logo(g.home,24)}${EN[g.home]}</button><button class="btn" data-team="${g.away}">${logo(g.away,24)}${EN[g.away]}</button></div></div>`:""}</div>`}
function vResults(){const ds=dates();if(!ds.length)return `<p class="empty">Архив пока пуст.</p>`;if(!RES_DATE||!ds.includes(RES_DATE))RES_DATE=ds[ds.length-1];const i=ds.indexOf(RES_DATE);
  const gs=A.games.filter(g=>g.date===RES_DATE);const ongoing=RES_DATE===D.results_date&&!dayComplete(RES_DATE);
  return `<div class="page"><section class="sec">${hd(ongoing?"Завершённые матчи":"Итоги",esc(nightOf(RES_DATE).replace(/^./,c=>c.toUpperCase()))+", "+plural(gs.length,"матч","матча","матчей"),"","h1")}
   <div class="dates"><button class="arr" data-rd="${ds[i-1]||""}" ${i?"":"disabled"} aria-label="Предыдущий день"><svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6"/></svg></button>
   <div class="dch">${ds.map((d,k)=>`${k&&ds[k-1].slice(0,7)!==d.slice(0,7)?`<span class="mth">${new Date(d+"T12:00:00Z").toLocaleDateString("ru-RU",{month:"long"})}</span>`:""}<button data-rd="${d}" aria-pressed="${d===RES_DATE}"><b>${+d.slice(8)}</b><span>${esc(dWd(d))}</span></button>`).join("")}</div>
   <button class="arr" data-rd="${ds[i+1]||""}" ${i<ds.length-1?"":"disabled"} aria-label="Следующий день"><svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button></div>
   ${ongoing?`<p class="note">Игровой день ещё не завершён. Здесь результаты законченных матчей; итоги дня появятся после последней игры.</p>`:""}<div class="list">${gs.map(resRow).join("")}</div>
   <p class="note">Дни в ленте даны по Северной Америке, поэтому московская дата обычно на день позже. Нажми на матч, чтобы увидеть голы и статистику.</p></section></div>`}
/* ===================== таблица ===================== */
function stTable(title,list,opt={}){return `<div class="stc"><h3>${esc(title)}${opt.sub?`<small>${esc(opt.sub)}</small>`:""}</h3><table class="st"><thead><tr><th></th><th class="l">Команда</th><th>И</th><th>В</th><th>П</th><th class="c-otl">ПО</th><th>О</th><th class="c-gd">Шайбы</th><th class="l c-form">Форма</th></tr></thead><tbody>
  ${list.map((t,i)=>`<tr class="${opt.cut&&i===opt.cut?"cut":""}" data-team="${t.abbr}"><td class="n">${i+1}</td><td class="l"><span class="tn">${logo(t.abbr,30)}${EN[t.abbr]}</span></td><td>${t.gp}</td><td>${t.w}</td><td>${t.l}</td><td class="c-otl">${t.otl}</td><td class="p">${t.pts}</td><td class="c-gd">${t.gf}:${t.ga}</td><td class="l c-form">${formDots(t.abbr)}</td></tr>`).join("")}</tbody></table></div>`}
function vTable(){const modes=[["div","Дивизионы"],["conf","Конференции"],["league","Лига"],["wc","Плей-офф сейчас"]];let body="";const T=l=>l.map(a=>TEAMS[a]).sort(cmp);
  if(TBL_MODE==="div")body=`<div class="tgrid">${DIVS.map(d=>stTable(`${d[1]} дивизион`,T(d[2]),{sub:d[0]})).join("")}</div>`;
  else if(TBL_MODE==="conf")body=`<div class="tgrid">${["Восток","Запад"].map(c=>stTable(c,T(ALL.filter(a=>CONF_OF[a]===c)),{cut:8})).join("")}</div>`;
  else if(TBL_MODE==="league")body=stTable("Вся лига",T(ALL));
  else body=`<div class="tgrid">${["Восток","Запад"].map(c=>{const ds=DIVS.filter(d=>d[0]===c);const tops=ds.map(d=>T(d[2]));const rest=tops.flatMap(t=>t.slice(3)).sort(cmp);
    return `<div>${ds.map((d,i)=>stTable(`${d[1]}, первая тройка`,tops[i].slice(0,3),{sub:c})).join("")}${stTable("Уайлд-кард",rest,{cut:2,sub:"две путёвки"})}</div>`}).join("")}</div>`;
  return `<div class="page"><section class="sec">${hd("Таблица",plural(A.games.length,"матч сыгран","матча сыграно","матчей сыграно"),"","h1")}<div class="tabs">${modes.map(([k,l])=>`<button data-tm="${k}" aria-pressed="${TBL_MODE===k}">${l}</button>`).join("")}</div>${body}
   <p class="note">Красная линия отделяет зону плей-офф. И — игры, В — победы, П — поражения в основное время, ПО — в овертайме или по буллитам, О — очки. При равенстве очков выше команда с лучшим процентом очков, затем с большим числом побед в основное время. Форма: свежие матчи справа.</p></section></div>`}
/* ===================== прогнозы ===================== */
const JT=[["all","Все"],["win","Победители"],["total","Голы"],["vs","Против рынка"],["sure","Уверенный фаворит"],["express","Уверенные исходы"]];
const ty=x=>x.type||"win",jEnd=x=>x.result==="hit"||x.result==="miss";
const isVs=x=>!!x.mkt_side&&x.mkt_side!==x.side&&(ty(x)==="win"||ty(x)==="total");
const inJ=(x,f)=>f==="all"?ty(x)!=="sure":f==="vs"?isVs(x):ty(x)===f;
/* сводка по набору прогнозов: доходность только по тем, у кого записан кэф */
function jStat(xs){const d=xs.filter(jEnd),h=d.filter(x=>x.result==="hit").length,o=d.filter(x=>x.odds),pl=o.reduce((s,x)=>s+plOf(x.result,x.odds),0);return {n:d.length,h,no:o.length,pl,roi:o.length?pl/o.length:null}}
const sg=(v,d)=>{const r=+(+v).toFixed(d);return (r>0?"+":r<0?"−":"")+nz(Math.abs(r),d)};
const cl=(v,d)=>sgn(+(+v).toFixed(d));
const roiS=s=>s.roi==null?'<i class="m">—</i>':`<i class="${cl(s.roi*100,0)}">${sg(s.roi*100,0)}%</i>`;
const accS=s=>s.n?Math.round(s.h/s.n*100)+"%":"—";
const pfHead=(a,...c)=>`<div class="pf-r h"><span>${a}</span>${c.map(x=>`<i>${x}</i>`).join("")}</div>`;
function pfRow(lab,xs,f,sub){const s=jStat(xs);if(!s.n)return"";const c=`<span>${lab}</span><i class="m">${s.h} из ${s.n}</i><i>${accS(s)}</i>${roiS(s)}`;
  return f?`<button class="pf-r${sub?" s":""}" data-jf="${f}">${c}</button>`:`<div class="pf-r${sub?" s":""}">${c}</div>`}
const PFC=["Угадано","Точность","Доходность"];
const MONTH=["Январь","Февраль","Март","Апрель","Май","Июнь","Июль","Август","Сентябрь","Октябрь","Ноябрь","Декабрь"];
const nightM=x=>nextDay(x.date).slice(0,7);
function pfKinds(all){return `<div class="pf-t"><h3>По видам прогнозов</h3>${pfHead("Вид",...PFC)}${pfRow("Победители",all.filter(x=>inJ(x,"win")),"win")}${pfRow("Голы",all.filter(x=>inJ(x,"total")),"total")}${pfRow("Уверенные исходы",all.filter(x=>inJ(x,"express")),"express")}${pfRow("Уверенный фаворит",all.filter(x=>inJ(x,"sure")),"sure")}
  <p class="note">«Уверенные исходы» — две-три команды сразу, победить должны все: сбываются реже, но кэф выше. «Уверенный фаворит» — часть победителей, в общий счёт второй раз не входит.</p></div>`}
function pfMonths(xs){const by=new Map();for(const x of xs)(by.get(nightM(x))||by.set(nightM(x),[]).get(nightM(x))).push(x);
  return `<div class="pf-t"><h3>По месяцам</h3>${pfHead("Месяц",...PFC)}${[...by.keys()].sort().map(k=>pfRow(MONTH[+k.slice(5)-1],by.get(k))).join("")}</div>`}
/* спор с рынком: только прогнозы, рядом с которыми записан фаворит рынка */
function pfVs(all,f){const xs=all.filter(x=>x.mkt_side&&(f==="win"||f==="total"?ty(x)===f:ty(x)==="win"||ty(x)==="total")&&jEnd(x));const ag=xs.filter(isVs);if(!ag.length)return"";
  const a=ag.filter(x=>x.result==="hit").length,b=ag.length-a,one=f==="win"||f==="total";const d=a/ag.length-.5;
  return `<div class="pf-t"><h3>Модель против рынка</h3><div class="pf-d"><span>Модель</span><span>Рынок</span><b class="${a>=b?"on":""}">${a}</b><i class="ln" role="img" aria-label="Модель права ${a} раз, рынок ${b}"><i style="flex:${a}"></i><i style="flex:${b}"></i></i><b class="${b>=a?"on":""}">${b}</b></div>
  <p class="pf-s">${plural(ag.length,"раз","раза","раз")} модель выбрала не ту сторону, что рынок. ${!d?"Правы пока поровну.":Math.abs(d)<.03?"Правы пока почти поровну.":d>0?"Чаще права модель.":"Чаще прав рынок."}</p>
  ${pfHead("Прогнозы",...PFC)}${pfRow("Заодно с рынком",xs.filter(x=>!isVs(x)))}${pfRow("Против рынка",ag,one||f==="vs"?"":"vs")}${one?"":pfRow("победители",ag.filter(x=>ty(x)==="win"),"",1)+pfRow("голы",ag.filter(x=>ty(x)==="total"),"",1)}
  <p class="note">Считаем с 13 октября: с этого дня рядом с прогнозом записан выбор рынка.</p></div>`}
const pfRule={sure:["Как отбираем","Модель даёт команде 65% и больше, и это минимум на 3 пункта выше, чем у рынка. На истории пяти сезонов (1008 матчей) такой отбор давал условную доходность +4%. Правило нашли по прошлым матчам, поэтому с 16 октября проверяем его на новых."],express:["Как считаем","Две-три самые надёжные команды ночи одним прогнозом. Он сбылся, только если победили все, поэтому угадывается реже половины. Зато кэфы перемножаются, и попадание приносит больше."]};

/* журнал: одна строка на матч, в ней победа и голы рядом */
const MK={hit:'<svg class="mk hit" viewBox="0 0 20 20" role="img" aria-label="угадан"><circle cx="10" cy="10" r="10"/><path d="M5.6 10.4l3 3 5.8-6.4"/></svg>',miss:'<svg class="mk miss" viewBox="0 0 20 20" role="img" aria-label="мимо"><circle cx="10" cy="10" r="9"/><path d="M6.8 6.8l6.4 6.4M13.2 6.8l-6.4 6.4"/></svg>',void:'<svg class="mk" viewBox="0 0 20 20" role="img" aria-label="не засчитан"><circle cx="10" cy="10" r="9"/><path d="M6 10h8"/></svg>',wait:'<svg class="mk" viewBox="0 0 20 20" role="img" aria-label="ждём матча"><circle cx="10" cy="10" r="9"/></svg>'};
function pCell(x,f,sure){if(!x)return '<div class="pf-p"></div>';const lv=liveRes(x),r=x.result||(lv&&lv.fin?lv.r:null);
  const nt=[];if(lv&&!lv.fin)nt.push(lv.r==="hit"?'<i class="pos">заходит</i>':lv.r==="miss"?'<i class="neg">не заходит</i>':esc(lv.txt||"идёт"));if(x.cancelled)nt.push("снят до матча");else if(r==="void")nt.push("возврат");
  if(ty(x)==="sure"&&x.p)nt.push(`модель ${pct(x.p)}, рынок ${pct(x.mkt)}`);if(x.changed)nt.push("уточнён вечером");
  if(f==="express"){const sc=String(x.score||"").split(";");nt.push((x.legs||[]).map((l,i)=>`${RU[l.home]} ${/\d:\d/.test(sc[i]||"")?esc(scH(sc[i].trim())).replace(/ /g," "):"—"} ${RU[l.away]}`).join(", "))}
  const ch=(f!=="vs"&&isVs(x)?'<span class="chp">против рынка</span>':"")+(sure?'<span class="chp b">уверенный фаворит</span>':"");
  return `<div class="pf-p ${r||""}">${MK[r]||MK.wait}<span><b>${pickLabel(x)}</b>${x.odds?` <em>${f2(x.odds)}</em>`:""}${ch}${nt.length?`<small>${nt.join(", ")}</small>`:""}</span></div>`}
function jNight(d,xs,f){const ms=new Map(),ex=[];for(const x of xs){if(ty(x)==="express"){ex.push(x);continue}const k=x.away+"-"+x.home;(ms.get(k)||ms.set(k,{a:x.away,h:x.home}).get(k))[ty(x)]=x}
  const up=d===D.upcoming_date?new Map(todayGames().map(m=>[m.away+"-"+m.home,m])):new Map();const two=(f==="all"||f==="vs")&&xs.some(x=>ty(x)==="total"),fv=f==="all"||f==="vs"?"win":f;
  const S=[...ms.entries()];if(up.size){const o=[...up.keys()];S.sort((a,b)=>o.indexOf(a[0])-o.indexOf(b[0]))}
  const mid=(k,m)=>{const sc=(m.win||m.total||m.sure||{}).score;if(sc){const q=scH(sc).match(/^(\d+:\d+)\s*(.*)$/);return q?`<b>${q[1]}</b>${q[2]?`<small>${esc(q[2])}</small>`:""}`:esc(sc)}const L=LIVE[k];if(L&&L.state!=="pre")return `<b class="${L.state==="in"?"live":""}">${L.hs}:${L.as}</b>`;const g=up.get(k);return g?kt(g.start):"—"};
  const rest=xs.some(x=>x.restored);
  return `<div class="pf-l${two?" two":""}">${S.length?`<div class="pf-m h"><span>Матч</span><span>${f==="total"?"Голы":f==="sure"?"Фаворит":"Победа"}</span>${two?"<span>Голы</span>":""}</div>`:""}${S.map(([k,m])=>`<div class="pf-m"><div class="pf-g">${logo(m.h,30)}<b>${RU[m.h]}</b><span>${mid(k,m)}</span><b>${RU[m.a]}</b>${logo(m.a,30)}</div>${pCell(m[fv],f,SURE.has(d+k)&&fv==="win")}${two?pCell(m.total,f):""}</div>`).join("")}
  ${ex.map(x=>`<div class="pf-m x"><div class="pf-g"><b>Уверенные исходы</b></div>${pCell(x,f)}</div>`).join("")}${rest?'<p class="note">Прогнозы этой ночи восстановлены по записи до матчей. Кэфов в ней не было, поэтому в прибыль они не входят.</p>':""}</div>`}
/* какие ночи и месяцы человек раскрыл: живой счёт перерисовывает страницу и не должен их закрывать */
const wd=(d,w)=>new Date(d+"T12:00:00Z").toLocaleDateString("ru-RU",{weekday:w,timeZone:"UTC"});
const JOPEN={};let SURE=new Set();
document.addEventListener("toggle",e=>{const k=e.target.dataset&&e.target.dataset.jd;if(k)JOPEN[k]=e.target.open},true);
function jDays(list,f){const by=new Map();for(const x of list)(by.get(x.date)||by.set(x.date,[]).get(x.date)).push(x);const days=[...by.keys()].sort().reverse();
  const wait=days.filter(d=>d>=(D.upcoming_date||"9")&&by.get(d).some(x=>!x.result)).reverse(),done=days.filter(d=>!wait.includes(d));const op=(k,def)=>`data-jd="${k}"${(JOPEN[k]??def)?" open":""}`;
  const pl=s=>s.no?`<i class="${cl(s.pl,1)}">${sg(s.pl,1)}</i>`:'<i class="m">—</i>';
  let h=wait.map(d=>`<section class="sec">${hd(d===D.upcoming_date&&Object.values(LIVE).some(L=>L&&L.state!=="pre")?"Сейчас":"Ждут матча",esc(nightOf(d)))}${jNight(d,by.get(d),f)}</section>`).join("");
  if(done.length){const mm=new Map();for(const d of done){const k=nextDay(d).slice(0,7);(mm.get(k)||mm.set(k,[]).get(k)).push(d)}
    h+=`<section class="sec">${hd("Что сбылось","Нажми на ночь, чтобы увидеть матчи. Прибыль в единицах")}<div class="pf-j"><div class="pf-n h"><span>Ночь на</span><i>Угадано</i><i>Прибыль</i></div>${[...mm.entries()].map(([k,ds],i)=>{const s=jStat(ds.flatMap(d=>by.get(d)));
      return `<details class="pf-mo" ${op(f+k,i===0)}><summary class="pf-n"><span>${MONTH[+k.slice(5)-1]}</span><i class="m">${s.h} из ${s.n}</i>${pl(s)}</summary>${ds.map((d,j)=>{const t=jStat(by.get(d)),nx=nextDay(d);return `<details class="pf-da" ${op(f+d,i===0&&j===0)}><summary class="pf-n"><span>${dmLong(nx)}<small class="wd">${wd(nx,"long")}</small><small class="ws">${wd(nx,"short")}</small></span><i class="m">${t.h} из ${t.n}</i>${pl(t)}</summary>${jNight(d,by.get(d),f)}</details>`}).join("")}</details>`}).join("")}</div></section>`}
  return h}
function vPicks(){const all=jAll();SURE=new Set(all.filter(x=>ty(x)==="sure"&&!x.cancelled).map(x=>x.date+x.away+"-"+x.home));const list=all.filter(x=>inJ(x,JF)),s=jStat(list);
  const ch=all.filter(x=>x.changed&&jEnd(x)&&ty(x)!=="express");const no=s.n-s.no,rl=pfRule[JF];
  return `<div class="page pf"><section class="sec">${hd("Прогнозы","Что прогнозировали и что вышло",more_("power","Сила команд"),"h1")}
   <div class="tabs">${JT.map(([k,l])=>`<button data-jf="${k}" aria-pressed="${JF===k}">${l}</button>`).join("")}</div>
   ${s.n?`<div class="pf-k"><div><b>${roiS(s)}</b><small>условная доходность</small></div><div><b>${accS(s)}</b><small>точность</small></div><div><b>${s.h}</b><small>угадано из ${s.n}</small></div></div>
   <div class="pf-2">${JF==="all"?pfKinds(all):pfMonths(list)}${rl?`<div class="pf-t"><h3>${rl[0]}</h3><p>${rl[1]}</p></div>`:pfVs(all,JF)}</div>`:""}</section>
   ${list.length?jDays(list,JF):'<p class="empty">Прогнозов этого вида пока нет.</p>'}
   <section class="sec pf-h"><h3>Как считаем</h3><p>Прогноз фиксируется до начала матча и задним числом не меняется. Доходность и прибыль условные: сколько вышло бы, если на каждый прогноз шла одна и та же единица по кэфу линии-ориентира.${no>0?` ${plural(no,"прогноз","прогноза","прогнозов")} без записанного кэфа в неё не ${no%10===1&&no%100!==11?"входит":"входят"}.`:""}</p><p>Победа считается с овертаймом и буллитами, голы с овертаймом.</p>${ch.length?`<p>Вечером, когда известны вратари, травмы и поздняя линия, прогноз менялся ${plural(ch.length,"раз","раза","раз")}. Вечерний вариант сбылся ${plural(ch.filter(x=>x.result==="hit").length,"раз","раза","раз")}, утренний сбылся бы ${plural(ch.filter(x=>amRes(x)==="hit").length,"раз","раза","раз")}.</p>`:""}</section></div>`}
/* ===================== остальные разделы ===================== */
const back=()=>`<button class="back" data-go="more">Все разделы</button>`;
const MORE2=[["table","Таблица","дивизионы, конференции, плей-офф"],["picks","Прогнозы","журнал и точность модели"],["power","Сила команд","индекс модели по всем клубам"],["lead","Лидеры","очки, голы, вратари, форма"],["teams","Команды","составы, звенья, история"],["rus","Россияне","все наши в НХЛ"],["inj","Травмы","кто пропускает матчи"]];
function vMore(){return `<div class="page"><section class="sec">${hd("Все разделы","","","h1")}<div class="menu">${MORE2.map(([k,l,s])=>`<button data-go="${k}">${IC[k]}<span><b>${l}</b><small>${s}</small></span></button>`).join("")}</div></section></div>`}
function vTeams(){return `<div class="page">${back()}<section class="sec">${hd("Команды","Нажми на клуб: состав, звенья, матчи, история и кубки","","h1")}
  ${DIVS.map(d=>`<div class="dv"><h3>${d[1]}<small>${d[0]}</small></h3><div class="teams">${d[2].map(a=>TEAMS[a]).sort(cmp).map(t=>`<button data-team="${t.abbr}" style="--c:${tcol(t.abbr)}">${logo(t.abbr,72)}<b>${EN[t.abbr]}</b><small>${rec(t.abbr)}</small></button>`).join("")}</div></div>`).join("")}</section></div>`}
function board(title,rows,tail="",tabs=""){const f=rows[0];if(!f)return"";return `<section class="brd-l"><div class="bh"><h3>${title}</h3>${tabs}</div><button class="one" data-player="${esc(f.name)}" data-pteam="${f.team}" style="--c:${tdeep(f.team)}">${photo(f.name,f.team,96)}<span><b>${esc(pn(f.name))}</b><small>${EN[f.team]}, ${esc(String(f.sub)).replace(/, /g,", ")}</small></span><i>${f.v}</i></button>${rows.slice(1).map((r,i)=>lrow(r,i+1,r.v,`${EN[r.team]}, ${r.sub}`)).join("")}${tail}</section>`}
function vLead(){const {hot,cold}=hotList();const list=(HOT_MODE==="hot"?hot:cold).map(r=>HOT_MODE==="hot"?{...r,v:r.l5,sub:`${r.l5g} Г, ${r.l5a} П за 5 игр`}:{...r,v:"0",sub:`сезон ${r.g} Г, ${r.a} П, ${r.gp} И`});
  return `<div class="page">${back()}<section class="sec">${hd("Лидеры","Текущий сезон","","h1")}<div class="bgrid">${LTABS.map(([k,l])=>board(k==="gk"?"Вратари, от 3 игр":l,leaderRows(k,10))).join("")}
  ${board("Форма",list,`<p class="note">${HOT_MODE==="hot"?"Больше всех очков за последние 5 матчей команды.":"Были среди результативных, но без очков 5 матчей."}</p>`,`<div class="tabs sm">${[["hot","Горячие"],["cold","Холодные"]].map(([k,l])=>`<button data-hot="${k}" aria-pressed="${HOT_MODE===k}">${l}</button>`).join("")}</div>`)}</div></section></div>`}
function vPower(){const t=Object.entries(M.teams||{}).sort((a,b)=>b[1].power-a[1].power);const mx=Math.max(...t.map(x=>Math.max(x[1].att,1/x[1].dfn)),1.3);
  return `<div class="page"><button class="back" data-go="picks">Прогнозы</button><section class="sec">${hd("Сила команд",M.league?`${M.league.games} матчей, ${nz(M.league.goals_pg,2)} гола на команду за игру`:"","","h1")}
  <div class="lgd"><span><i class="sq b"></i>атака</span><span><i class="sq r"></i>оборона</span><span>100 — средняя команда лиги, длиннее — лучше</span></div>
  <div class="list pws">${t.map(([a,v],i)=>`<button class="pw" data-team="${a}"><span class="n">${i+1}</span>${logo(a,38)}<b>${EN[a]}</b><span class="bars"><i class="b" style="width:${v.att/mx*100}%"></i><i class="r" style="width:${(1/v.dfn)/mx*100}%"></i></span><small>голы ${nz(v.gf_pg,2)}:${nz(v.ga_pg,2)}, броски ${nz(v.sf_pg,1)}:${nz(v.sa_pg,1)}</small><span class="v">${Math.round(v.power*100)}</span></button>`).join("")}</div>
  <p class="note">Индекс считается по всем матчам сезона: 70% веса у ожидаемых голов (xG MoneyPuck), 30% у реальных, с поправкой на соперников и на уровень прошлого сезона, которая слабеет с каждым матчем.</p></section></div>`}
function vInj(){const rows=ALL.map(a=>[a,injList(a)]).filter(x=>x[1].length).sort((x,y)=>EN[x[0]].localeCompare(EN[y[0]]));
  return `<div class="page">${back()}<section class="sec">${hd("Травмы","По данным Daily Faceoff","","h1")}<div class="injs">${rows.map(([a,l])=>`<div><button class="tmh" data-team="${a}">${logo(a,40)}<b>${EN[a]}</b></button><ul>${l.map(x=>`<li>${pref(x.name,a)}<span class="inj ${x.st}">${x.ru}</span></li>`).join("")}</ul></div>`).join("")}</div>
  <p class="note">«В лазарете» и «долго вне игры»: игрок в списке травмированных клуба. «Не сыграет»: точно пропустит ближайший матч. «Под вопросом»: решение примут перед игрой.</p></section></div>`}
function vRus(){const r=(D.russians||[]).map(x=>({...x,s:skater(x.name),g:goalie(x.name)}));const sk=r.filter(x=>!x.g).sort((a,b)=>((b.s||{}).pts||0)-((a.s||{}).pts||0)||((b.s||{}).g||0)-((a.s||{}).g||0)),gk=r.filter(x=>x.g).sort((a,b)=>b.g.gp-a.g.gp);
  const S=sk.map(x=>({name:x.name,team:x.team,pos:x.s&&x.s.pos,v:x.s?x.s.pts:"—",sub:x.s?`${x.s.g} Г, ${x.s.a} П, ${x.s.gp} И`:"нет матчей"}));
  return `<div class="page">${back()}<section class="sec">${hd("Россияне",plural(r.length,"игрок","игрока","игроков")+" в НХЛ","","h1")}<div class="bgrid two">${board("Полевые, очки",S)}${board("Вратари",gk.map(x=>({name:x.name,team:x.team,pos:"G",v:nz(x.g.sv*100)+"%",sub:`${x.g.w}-${x.g.l}-${x.g.otl}, ${x.g.gp} И`})))}</div></section></div>`}
function openSheet(html,cls=""){const s=$("#sheet");s.className="sheet "+cls;$("#panel").innerHTML=html;s.hidden=false;document.body.style.overflow="hidden";$("#panel").scrollTop=0;const c=$("#panel [data-close]");c&&c.focus({preventScroll:true})}
