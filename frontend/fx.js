
/* ResearchMate FX: reveal, headline split, count-up, pointer glow, tilt, magnetic buttons,
   spotlight, paper-network canvas and page-exit curtain. Loaded in <head>. */
(() => {
  'use strict';

  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (!reduce) document.documentElement.classList.add('fx-ready');

  const $$ = (s, r = document) => [...r.querySelectorAll(s)];

  const raf = (fn) => {
    let t = false;
    return (...a) => {
      if (t) return;
      t = true;
      requestAnimationFrame(() => {
        t = false;
        fn(...a);
      });
    };
  };


  /* 1. Headline: wrap words in masks */
  function splitHeadline(h) {
    if (h.dataset.split) return;

    h.dataset.split = '1';
    h.setAttribute('aria-label', h.textContent.trim().replace(/\s+/g, ' '));

    let i = 0;

    const walk = (node) => {
      [...node.childNodes].forEach((n) => {

        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();

          n.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;

            if (/^\s+$/.test(part)) {
              frag.append(' ');
              return;
            }

            const w = document.createElement('span');
            w.className = 'w';
            w.setAttribute('aria-hidden', 'true');

            const s = document.createElement('span');
            s.style.setProperty('--i', i++);
            s.textContent = part;

            w.append(s);
            frag.append(w);
          });

          n.replaceWith(frag);

        } else if (n.nodeType === 1) {
          walk(n);
        }
      });
    };

    walk(h);
  }


  /* 2. Scroll reveal with stagger */
  function setupReveal() {
    const groups = new Map();

    $$('.dashboard-header, .stats-grid .stat-card, .content-card, .citation-card, .ai-card, .profile-card, .dashboard-footer, .auth-panel, .auth-lede')
      .forEach((el) => {
        const p = el.parentElement;
        const idx = groups.get(p) || 0;

        groups.set(p, idx + 1);

        el.classList.add('fx-reveal');
        el.style.setProperty('--d', Math.min(idx, 6));
      });

    if (!('IntersectionObserver' in window)) {
      $$('.fx-reveal').forEach((e) => e.classList.add('in'));
      return;
    }

    const io = new IntersectionObserver(
      (es) => es.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('in');
          io.unobserve(e.target);
        }
      }),
      {
        threshold: .1,
        rootMargin: '0px 0px -6% 0px'
      }
    );

    $$('.fx-reveal').forEach((e) => io.observe(e));
  }


  /* 3. Count-up. Real data always wins */
  function setupCountUp() {
    if (reduce) return;

    const parse = (t) => {
      const m = String(t).trim().match(/^(\d+)(%?)$/);
      return m ? { n: +m[1], suf: m[2] } : null;
    };

    $$('.stat-card h2, .progress-summary strong, .rm-kpi strong, .rm-studio-hero-stat strong')
      .forEach((el) => {

        let shown = null;
        let frame = 0;

        const obs = new MutationObserver(() => run());

        const run = () => {
          cancelAnimationFrame(frame);

          const p = parse(el.textContent);

          if (!p) {
            shown = null;
            return;
          }

          const target = p.n + p.suf;

          if (shown === target) return;

          const from = shown !== null ? parse(shown).n : 0;
          const to = p.n;
          const suf = p.suf;

          shown = null;

          if (from === to || to === 0) {
            shown = target;
            return;
          }

          const t0 = performance.now();
          const dur = 900;

          const step = (t) => {
            const k = Math.min(1, (t - t0) / dur);
            const e = 1 - Math.pow(1 - k, 4);

            el.textContent = Math.round(from + (to - from) * e) + suf;

            obs.takeRecords();

            if (k < 1) {
              frame = requestAnimationFrame(step);
            } else {
              shown = target;
            }
          };

          frame = requestAnimationFrame(step);
        };

        obs.observe(el, {
          childList: true,
          characterData: true,
          subtree: true
        });

        run();
      });
  }


  /* 4. Pointer: spotlight, shared parallax vars, delegated glow + tilt */
  const CARD = '.content-card,.project-card,.paper-card,.note-card,.citation-card,.ai-card,.profile-card';
  const GLOW = CARD + ',.stat-card';

  const cssNum = (name, d) => {
    const v = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue(name)
    );

    return isNaN(v) ? d : v;
  };


  function setupPointer() {
    const root = document.documentElement;

    let gx = 0;
    let gy = 0;
    let tgx = 0;
    let tgy = 0;

    if (fine) {
      const spot = document.createElement('div');
      spot.className = 'fx-spot';

      document.body.append(spot);

      let sx = innerWidth / 2;
      let sy = innerHeight / 2;
      let tx = sx;
      let ty = sy;

      addEventListener('pointermove', (e) => {
        tx = e.clientX;
        ty = e.clientY;

        tgx = (e.clientX / innerWidth - .5) * 2;
        tgy = (e.clientY / innerHeight - .5) * 2;

        spot.classList.add('on');
      }, { passive: true });

      document.documentElement.addEventListener('pointerleave', () => {
        spot.classList.remove('on');
        tgx = tgy = 0;
      });

      (function loop() {
        sx += (tx - sx) * .12;
        sy += (ty - sy) * .12;

        spot.style.transform = `translate(${sx}px,${sy}px)`;

        gx += (tgx - gx) * .06;
        gy += (tgy - gy) * .06;

        root.style.setProperty('--gx', gx.toFixed(3));
        root.style.setProperty('--gy', gy.toFixed(3));

        requestAnimationFrame(loop);
      })();
    }

    if (!fine) return;


    /* Delegated: works for cards that scripts create later */
    let cur = null;
    let last = null;
    let pending = false;

    const maxTilt = () => (reduce ? 0 : cssNum('--fx-tilt', 6));

    const release = (el) => {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
      el.style.setProperty('--px', '0');
      el.style.setProperty('--py', '0');

      clearTimeout(el._t);

      el._t = setTimeout(() => {
        el.classList.remove('tilting');
      }, 360);
    };

    const frame = () => {
      pending = false;

      const e = last;

      if (!e || !e.target.closest) return;

      const glowEl = e.target.closest(GLOW);
      const card = e.target.closest(CARD);

      if (glowEl) {
        const r = glowEl.getBoundingClientRect();

        glowEl.style.setProperty('--mx', (e.clientX - r.left) + 'px');
        glowEl.style.setProperty('--my', (e.clientY - r.top) + 'px');
      }

      if (cur && cur !== card) release(cur);

      cur = card;

      if (!card) return;

      const r = card.getBoundingClientRect();

      const flat =
        r.width > 760 ||
        card.querySelector('input,textarea,select,[contenteditable]');

      const px = (e.clientX - r.left) / r.width - .5;
      const py = (e.clientY - r.top) / r.height - .5;

      card.classList.add('fx-tilt');

      if (flat) {
        card.style.setProperty('--px', (px * 2).toFixed(3));
        card.style.setProperty('--py', (py * 2).toFixed(3));
        return;
      }

      const m = maxTilt();

      card.style.setProperty('--ry', (px * 2 * m).toFixed(2) + 'deg');
      card.style.setProperty('--rx', (-py * 2 * m).toFixed(2) + 'deg');

      card.style.setProperty('--px', (px * 2).toFixed(3));
      card.style.setProperty('--py', (py * 2).toFixed(3));

      clearTimeout(card._t);
      card.classList.add('tilting');
    };

    document.addEventListener('pointermove', (e) => {
      last = e;

      if (!pending) {
        pending = true;
        requestAnimationFrame(frame);
      }
    }, { passive: true });

    document.documentElement.addEventListener('pointerleave', () => {
      if (cur) release(cur);
      cur = null;
    });


    /* Paper sheet on auth pages keeps its own stronger tilt */
    $$('.paper-sheet').forEach((el) => {
      const max = Math.max(9, cssNum('--fx-tilt', 6) * 1.6);

      el.addEventListener('pointermove', raf((e) => {
        const r = el.getBoundingClientRect();

        const px = (e.clientX - r.left) / r.width;
        const py = (e.clientY - r.top) / r.height;

        el.style.setProperty('--ry', ((px - .5) * 2 * max).toFixed(2) + 'deg');
        el.style.setProperty('--rx', ((.5 - py) * 2 * max).toFixed(2) + 'deg');

        el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        el.style.setProperty('--my', (py * 100).toFixed(1) + '%');

        el.classList.add('tilting');
      }));

      el.addEventListener('pointerleave', () => {
        el.style.setProperty('--rx', '0deg');
        el.style.setProperty('--ry', '0deg');

        setTimeout(() => el.classList.remove('tilting'), 60);
      });
    });


    /* Magnetic buttons (delegated) */
    const BTN = '.btn-primary,.login-btn';

    document.addEventListener('pointermove', raf((e) => {
      const b = e.target.closest && e.target.closest(BTN);

      if (!b) return;

      const r = b.getBoundingClientRect();

      b.style.setProperty(
        '--tx',
        ((e.clientX - r.left - r.width / 2) * .08).toFixed(1) + 'px'
      );

      b.style.setProperty(
        '--ty',
        ((e.clientY - r.top - r.height / 2) * .2).toFixed(1) + 'px'
      );
    }), { passive: true });

    document.addEventListener('pointerout', (e) => {
      const b = e.target.closest && e.target.closest(BTN);

      if (b && !b.contains(e.relatedTarget)) {
        b.style.setProperty('--tx', '0px');
        b.style.setProperty('--ty', '0px');
      }
    });
  }


  /* 4b. Click ripple (all devices) */
  function setupRipple() {
    if (reduce) return;

    document.addEventListener('pointerdown', (e) => {
      const b = e.target.closest &&
        e.target.closest('.btn,.login-btn,.btn-primary,.cancel-btn,.project-view-btn,.view-paper-btn,.note-action,.rm-prompt,.rm-icon-btn');

      if (!b || b.disabled) return;

      const r = b.getBoundingClientRect();
      const d = Math.max(r.width, r.height) * 2.2;

      const s = document.createElement('span');
      s.className = 'fx-ripple';

      s.style.cssText =
        `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;

      b.append(s);

      setTimeout(() => s.remove(), 700);
    });
  }


  /* 4c. Scroll variable for parallax (--scroll in px) */
  function setupScrollVar() {
    if (reduce) return;

    const root = document.documentElement;
    let t = false;

    const u = () => {
      root.style.setProperty('--scroll', Math.round(scrollY));
      t = false;
    };

    addEventListener('scroll', () => {
      if (!t) {
        t = true;
        requestAnimationFrame(u);
      }
    }, { passive: true });

    u();
  }


  /* 4d. Floating papers and highlighter bars behind the app
     Citation text marks have been removed to keep the Dashboard clean. */
  function setupFloaters() {
    if (reduce || !document.body.classList.contains('dashboard-body')) return;

    const wrap = document.createElement('div');
    wrap.className = 'fx-float';
    wrap.setAttribute('aria-hidden', 'true');

    /* Decorative shapes only: no citation labels or floating text */
    const kinds = [
      'paper', 'paper', 'bar', 'ring',
      'paper', 'bar', 'ring', 'paper',
      'bar', 'paper', 'ring', 'bar',
      'paper', 'ring'
    ];

    kinds.forEach((k) => {
      const el = document.createElement('span');

      el.className = 'fx-shape fx-' + k;

      const d = (.35 + Math.random() * 1.15).toFixed(2);

      el.style.cssText =
        `--x:${(Math.random() * 94).toFixed(1)}%;--y:${(Math.random() * 92).toFixed(1)}%;--d:${d};--o:${(.35 + d * .3).toFixed(2)};` +
        `--w:${k === 'bar' ? 40 + d * 60 : 34 + d * 50}px;--t:${(9 + Math.random() * 10).toFixed(1)}s;--dl:${(-Math.random() * 12).toFixed(1)}s;` +
        `--r0:${(-12 + Math.random() * 24).toFixed(0)}deg;--r1:${(-12 + Math.random() * 24).toFixed(0)}deg`;

      wrap.append(el);
    });

    document.body.prepend(wrap);
  }


  /* 5. Paper-citation network on the auth aside */
  function setupNetwork() {
    const aside = document.querySelector('.auth-aside');

    if (!aside) return;

    const cv = document.createElement('canvas');
    cv.className = 'auth-canvas';
    cv.setAttribute('aria-hidden', 'true');

    aside.prepend(cv);

    const ctx = cv.getContext('2d');

    let W = 0;
    let H = 0;
    let dpr = 1;
    let nodes = [];
    let run = true;

    const mouse = {
      x: -999,
      y: -999
    };

    const build = () => {
      dpr = Math.min(devicePixelRatio || 1, 2);

      W = aside.clientWidth;
      H = aside.clientHeight;

      cv.width = W * dpr;
      cv.height = H * dpr;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const n = Math.max(
        28,
        Math.min(70, Math.round(W * H / 15000))
      );

      nodes = Array.from({ length: n }, (_, i) => ({
        x: Math.random() * W,
        y: Math.random() * H,
        vx: (Math.random() - .5) * .35,
        vy: (Math.random() - .5) * .35,
        r: 1.4 + Math.random() * 2,
        hot: i % 9 === 0,
        ph: Math.random() * 6.28
      }));
    };

    const frame = (t) => {
      ctx.clearRect(0, 0, W, H);

      for (const a of nodes) {
        if (!reduce) {
          a.x += a.vx;
          a.y += a.vy;

          if (a.x < 0 || a.x > W) a.vx *= -1;
          if (a.y < 0 || a.y > H) a.vy *= -1;
        }

        const dx = mouse.x - a.x;
        const dy = mouse.y - a.y;
        const d = Math.hypot(dx, dy);

        if (d < 170 && !reduce) {
          a.x += dx * .004;
          a.y += dy * .004;
        }
      }

      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const a = nodes[i];
          const b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);

          if (d < 130) {
            ctx.strokeStyle = `rgba(169,175,255,${(1 - d / 130) * .38})`;
            ctx.lineWidth = 1;

            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }
      }

      for (const a of nodes) {
        const d = Math.hypot(mouse.x - a.x, mouse.y - a.y);

        if (d < 150) {
          ctx.strokeStyle = `rgba(255,230,109,${(1 - d / 150) * .8})`;

          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(mouse.x, mouse.y);
          ctx.stroke();
        }

        if (a.hot) {
          const p = (Math.sin(t / 700 + a.ph) + 1) / 2;

          ctx.strokeStyle = `rgba(255,230,109,${.5 - p * .4})`;

          ctx.beginPath();
          ctx.arc(a.x, a.y, a.r + 3 + p * 9, 0, 6.28);
          ctx.stroke();

          ctx.fillStyle = '#ffe66d';

        } else {
          ctx.fillStyle = 'rgba(238,240,255,.78)';
        }

        ctx.beginPath();
        ctx.arc(a.x, a.y, a.hot ? a.r + 1.2 : a.r, 0, 6.28);
        ctx.fill();
      }

      if (run && !reduce) requestAnimationFrame(frame);
    };

    build();
    requestAnimationFrame(frame);

    new ResizeObserver(raf(build)).observe(aside);

    aside.addEventListener('pointermove', (e) => {
      const r = aside.getBoundingClientRect();

      mouse.x = e.clientX - r.left;
      mouse.y = e.clientY - r.top;
    });

    aside.addEventListener('pointerleave', () => {
      mouse.x = mouse.y = -999;
    });

    document.addEventListener('visibilitychange', () => {
      const was = run;

      run = !document.hidden;

      if (run && !was && !reduce) {
        requestAnimationFrame(frame);
      }
    });
  }


  /* 6. Page-exit curtain for internal links */
  function setupCurtain() {
    if (reduce) return;

    const c = document.createElement('div');
    c.className = 'fx-curtain';
    c.setAttribute('aria-hidden', 'true');

    document.body.append(c);

    addEventListener('pageshow', (e) => {
      if (e.persisted) c.classList.remove('go');
    });

    document.addEventListener('click', (e) => {
      if (
        e.defaultPrevented ||
        e.button !== 0 ||
        e.metaKey ||
        e.ctrlKey ||
        e.shiftKey ||
        e.altKey
      ) return;

      const a = e.target.closest('a[href]');

      if (
        !a ||
        a.target === '_blank' ||
        a.hasAttribute('download') ||
        a.hasAttribute('data-no-fx')
      ) return;

      const u = new URL(a.href, location.href);

      if (
        u.origin !== location.origin ||
        (u.pathname === location.pathname && u.search === location.search) ||
        !/\.html?$/i.test(u.pathname)
      ) return;

      e.preventDefault();

      c.classList.add('go');

      setTimeout(() => {
        location.href = u.href;
      }, 430);
    });
  }


  /* 7. Sidebar: one highlighter marker that slides between items */
  function setupNavMarker() {
    const nav = document.querySelector('.sidebar-nav');

    if (!nav) return;

    const links = $$('.nav-link', nav);
    const active = nav.querySelector('.nav-link.active');

    const m = document.createElement('span');
    m.className = 'fx-nav-marker';
    m.setAttribute('aria-hidden', 'true');

    nav.prepend(m);
    nav.classList.add('fx-marker-on');

    const place = (l, instant) => {
      if (!l) {
        m.style.opacity = 0;
        return;
      }

      if (instant) m.style.transition = 'none';

      m.style.setProperty('--y', l.offsetTop + 'px');
      m.style.height = l.offsetHeight + 'px';
      m.style.opacity = 1;

      if (instant) {
        m.offsetWidth;
        m.style.transition = '';
      }

      links.forEach((x) => {
        x.classList.toggle('fx-over', x === l);
      });

      nav.classList.toggle('fx-away', !!active && l !== active);
    };

    const home = (instant) => place(active, instant);

    home(true);

    addEventListener('resize', () => home(true));

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => home(true));
    }

    links.forEach((l) => {
      l.addEventListener('pointerenter', () => place(l));
      l.addEventListener('focus', () => place(l));
    });

    nav.addEventListener('pointerleave', () => home());

    nav.addEventListener('focusout', (e) => {
      if (!nav.contains(e.relatedTarget)) home();
    });
  }


  /* 8. Typewriter for plain-text AI results and assistant chat bubbles */
  function typeInto(el, full) {
    if (el._typing) return;

    el._typing = true;
    el.classList.add('fx-typing');

    const total = full.length;
    const step = Math.max(3, Math.ceil(total / 55));

    let i = 0;

    const tick = () => {
      i = Math.min(total, i + step);

      el.textContent = full.slice(0, i);

      const sc = el.closest('.rm-chat-messages');

      if (sc) sc.scrollTop = sc.scrollHeight;

      if (i < total) {
        requestAnimationFrame(tick);

      } else {
        el.textContent = full;
        el.classList.remove('fx-typing');

        setTimeout(() => {
          el._typing = false;
          el._last = full;
        }, 0);
      }
    };

    el.textContent = '';

    requestAnimationFrame(tick);
  }


  function setupTypewriter() {
    if (reduce) return;

    $$('.ai-result').forEach((el) => {
      el._init = el.textContent.trim();

      new MutationObserver(() => {
        if (el._typing) return;

        const t = el.textContent.trim();

        if (
          !t ||
          t === el._init ||
          t === el._last ||
          el.children.length ||
          t.length < 30
        ) return;

        typeInto(el, el.textContent);

      }).observe(el, {
        childList: true,
        characterData: true,
        subtree: true
      });
    });


    $$('.rm-chat-messages').forEach((box) =>
      new MutationObserver((ms) =>
        ms.forEach((m) =>
          m.addedNodes.forEach((n) => {
            if (
              n.nodeType === 1 &&
              n.classList.contains('assistant') &&
              !n.children.length &&
              n.textContent.trim().length > 40 &&
              !n._typing
            ) {
              typeInto(n, n.textContent);
            }
          })
        )
      ).observe(box, { childList: true })
    );
  }


  /* 9. Skeleton shimmer for "Loading..." text */
  function setupSkeleton() {
    const main = document.querySelector('.dashboard-main');

    if (!main) return;

    let t = false;

    const scan = () => {
      t = false;

      main.querySelectorAll('p,span,h5,div,small,h2,h3').forEach((el) => {
        if (el.children.length) return;

        const isL = /^\s*Loading\b/i.test(el.textContent);

        if (isL !== el.classList.contains('fx-skel')) {
          el.classList.toggle('fx-skel', isL);
        }
      });
    };

    new MutationObserver(() => {
      if (!t) {
        t = true;
        requestAnimationFrame(scan);
      }
    }).observe(main, {
      childList: true,
      characterData: true,
      subtree: true
    });

    scan();
  }


  /* 10. Highlighter flash across the top when something succeeds */
  function setupFlash() {
    if (reduce) return;

    new MutationObserver((ms) =>
      ms.forEach((m) =>
        m.addedNodes.forEach((n) => {
          if (
            n.nodeType === 1 &&
            n.classList.contains('rm-toast') &&
            n.dataset.type === 'success'
          ) {
            const f = document.createElement('div');

            f.className = 'fx-flash';

            document.body.append(f);

            setTimeout(() => f.remove(), 1000);
          }
        })
      )
    ).observe(document.body, {
      childList: true,
      subtree: true
    });
  }


  /* Initialize all FX features */
  const boot = () => {
    if (!reduce) {
      $$('.auth-aside h1, .dashboard-header h1').forEach(splitHeadline);
    }

    setupReveal();
    setupCountUp();
    setupScrollVar();
    setupFloaters();
    setupPointer();
    setupRipple();
    setupNetwork();
    setupCurtain();
    setupNavMarker();
    setupTypewriter();
    setupSkeleton();
    setupFlash();
  };


  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

})();
