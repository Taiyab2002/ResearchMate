/* ResearchMate Experience Motion — Phase 2 */
(()=>{'use strict';
 const boot=()=>{
  if(!document.querySelector('.rm-scroll-progress')){const p=document.createElement('div');p.className='rm-scroll-progress';p.innerHTML='<span></span>';document.body.append(p)}
  if(!document.querySelector('.rm-ambient')){const a=document.createElement('div');a.className='rm-ambient';a.setAttribute('aria-hidden','true');document.body.append(a)}
  const main=document.querySelector('.dashboard-main')||document.querySelector('main')||document.querySelector('.container-fluid');
  if(main&&!document.querySelector('.rm-mobile-menu')){const b=document.createElement('button');b.className='rm-mobile-menu';b.type='button';b.setAttribute('aria-label','Toggle navigation');b.setAttribute('aria-expanded','false');b.innerHTML='☰ <span style="margin-left:8px;font-size:11px">MENU</span>';b.addEventListener('click',()=>{const open=document.body.classList.toggle('rm-menu-open');b.setAttribute('aria-expanded',String(open))});main.prepend(b)}
  const candidates=[...document.querySelectorAll('.stat-card,.content-card,.project-card,.papers-grid>*,.notes-grid>*,.ai-card,.citation-card,.profile-card,.rm-feature-panel')];
  candidates.forEach((el,i)=>{if(!el.classList.contains('rm-reveal')){el.classList.add('rm-reveal');el.style.transitionDelay=Math.min(i%5,4)*65+'ms'}});
  if('IntersectionObserver'in window){const io=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('rm-in');io.unobserve(e.target)}}),{threshold:.08,rootMargin:'0px 0px -35px 0px'});candidates.forEach(el=>io.observe(el))}else candidates.forEach(el=>el.classList.add('rm-in'));
  const bar=document.querySelector('.rm-scroll-progress span');let ticking=false;const update=()=>{const max=document.documentElement.scrollHeight-innerHeight;bar.style.transform=`scaleX(${max>0?scrollY/max:0})`;ticking=false};addEventListener('scroll',()=>{if(!ticking){requestAnimationFrame(update);ticking=true}},{passive:true});update();
  document.addEventListener('click',e=>{if(document.body.classList.contains('rm-menu-open')&&!e.target.closest('.sidebar')&&!e.target.closest('.rm-mobile-menu'))document.body.classList.remove('rm-menu-open')});
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
