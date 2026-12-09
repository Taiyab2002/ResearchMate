/* ResearchMate app shell: scroll progress + mobile navigation (replaces motion.js / experience.js on redesigned pages) */
(() => {
  'use strict';
  const boot = () => {
    const bar = document.createElement('div');
    bar.className = 'rm-scroll-progress';
    bar.setAttribute('aria-hidden', 'true');
    bar.innerHTML = '<span></span>';
    document.body.append(bar);
    const fill = bar.firstElementChild;
    let ticking = false;
    const update = () => {
      const max = document.documentElement.scrollHeight - innerHeight;
      fill.style.transform = `scaleX(${max > 0 ? scrollY / max : 0})`;
      ticking = false;
    };
    addEventListener('scroll', () => { if (!ticking) { requestAnimationFrame(update); ticking = true; } }, { passive: true });
    update();

    const main = document.querySelector('.dashboard-main');
    if (main && document.querySelector('.sidebar')) {
      const btn = document.createElement('button');
      btn.className = 'rm-mobile-menu';
      btn.type = 'button';
      btn.setAttribute('aria-label', 'Toggle navigation');
      btn.setAttribute('aria-expanded', 'false');
      btn.textContent = 'Menu';
      btn.addEventListener('click', () => {
        const open = document.body.classList.toggle('rm-menu-open');
        btn.setAttribute('aria-expanded', String(open));
      });
      main.prepend(btn);
      document.addEventListener('click', e => {
        if (document.body.classList.contains('rm-menu-open') && !e.target.closest('.sidebar') && !e.target.closest('.rm-mobile-menu')) {
          document.body.classList.remove('rm-menu-open');
          btn.setAttribute('aria-expanded', 'false');
        }
      });
      document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && document.body.classList.contains('rm-menu-open')) {
          document.body.classList.remove('rm-menu-open');
          btn.setAttribute('aria-expanded', 'false');
          btn.focus();
        }
      });
    }
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
