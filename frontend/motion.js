(() => {
  'use strict';
  if (document.querySelector('.rm-page-progress')) return;
  const progress = document.createElement('div'); progress.className='rm-page-progress'; progress.innerHTML='<span></span>'; document.body.appendChild(progress);
  const ambient=document.createElement('div'); ambient.className='rm-ambient'; ambient.setAttribute('aria-hidden','true'); document.body.appendChild(ambient);
  const update=()=>{const max=document.documentElement.scrollHeight-innerHeight;progress.firstElementChild.style.transform=`scaleX(${max>0?scrollY/max:0})`};
  addEventListener('scroll',update,{passive:true}); update();
  const candidates=[...document.querySelectorAll('.dashboard-header,.dashboard-main>section,.dashboard-main>.row,.dashboard-main .card,.dashboard-main .stat-card,.citation-page .card,.ai-page .card,.profile-page .card,.rm-studio-section,.rm-studio-panel')];
  candidates.forEach((el,i)=>{if(el.closest('.sidebar')||el.classList.contains('reveal'))return;el.classList.add('reveal');el.style.transitionDelay=`${Math.min(i%4,3)*65}ms`});
  if('IntersectionObserver' in window){const io=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('is-visible');io.unobserve(e.target)}}),{threshold:.08,rootMargin:'0px 0px -35px 0px'});document.querySelectorAll('.reveal').forEach(el=>io.observe(el))}else document.querySelectorAll('.reveal').forEach(el=>el.classList.add('is-visible'));
})();
