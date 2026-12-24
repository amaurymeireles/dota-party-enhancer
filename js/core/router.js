const VIEWS=['roles','draft','review','ajustes','jogadores','usage','changelog','sobre'].filter(v=>v!=='draft'||DRAFT_ON);
document.querySelector('#nav a[data-v=draft]').hidden=!DRAFT_ON;
let routed=false;
function route(){
  if(!routed){routed=true;routeNow();return}
  vt(routeNow,()=>document.querySelector('[id^=view-]:not([hidden])'));
}
function routeNow(){
  const h=location.hash.slice(1), rm=h.match(/^review\/(\d{1,13})$/);
  const v=rm?'review':VIEWS.includes(h)?h:'roles';
  VIEWS.forEach(x=>{$('view-'+x).hidden=x!==v});
  document.querySelectorAll('#nav a,#msheet a').forEach(a=>a.classList.toggle('act',a.dataset.v===v));
  $('navMore').classList.toggle('act',v==='usage'||v==='sobre'||v==='changelog');
  sheet(false);
  usageOn(v==='usage');
  if(v==='draft') drShow();
  if(v==='changelog') renderChangelog();
  if(v==='review'&&rm){openReport(Number(rm[1]));if(rv.remote==null)loadReviews()}
  else{closeReport();$('rvList').hidden=false;$('rdView').hidden=true;$('rvRefresh').style.display='';if(v==='review'){renderReview();loadReviews()}}
  window.scrollTo(0,0);
}
window.addEventListener('hashchange',route);
