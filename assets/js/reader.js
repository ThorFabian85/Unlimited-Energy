// Online reader: reading mode, progress, current chapter, contents drawer, "continue reading".
(() => {
  const root = document.documentElement;
  const body = document.body;
  const lang = body.dataset.lang || 'en';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } },
  };

  // light / dark reading mode (the choice is remembered on this device)
  const themeBtn = document.getElementById('theme');
  const setTheme = (t) => {
    root.dataset.theme = t;
    if (themeBtn) themeBtn.setAttribute('aria-pressed', String(t === 'dark'));
  };
  if (!root.dataset.theme) setTheme(matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  else setTheme(root.dataset.theme);
  if (themeBtn) themeBtn.addEventListener('click', () => {
    const t = root.dataset.theme === 'dark' ? 'light' : 'dark';
    setTheme(t);
    store.set('ue-theme', t);
  });

  // where the reader stopped last time (read before anything new is saved)
  const saved = store.get('ue-pos-' + lang);

  // progress bar and the chapter shown in the top bar
  const bar = document.querySelector('.progress');
  const current = document.querySelector('.rbar .current');
  const langLink = document.getElementById('lang-switch');
  const sections = Array.from(document.querySelectorAll('.chapter, .part'));
  const tocLinks = new Map();
  document.querySelectorAll('.drawer a[href^="#"]').forEach((a) => tocLinks.set(a.getAttribute('href').slice(1), a));
  let active;
  const setActive = (sec) => {
    if (sec === active) return;
    active = sec;
    const id = sec ? sec.id : '';
    if (current) current.textContent = sec ? sec.dataset.title : '';
    if (langLink) langLink.href = langLink.dataset.base + (id ? '#' + id : '');
    tocLinks.forEach((a, k) => a.classList.toggle('here', k === id));
    if (id) store.set('ue-pos-' + lang, id);
  };
  let ticking = false;
  const update = () => {
    ticking = false;
    const h = root.scrollHeight - innerHeight;
    if (bar) bar.style.transform = 'scaleX(' + (h > 0 ? Math.min(1, scrollY / h) : 0) + ')';
    let s = null;
    for (const sec of sections) {
      if (sec.getBoundingClientRect().top < innerHeight * 0.35) s = sec;
      else break;
    }
    setActive(s);
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update);
  update();

  // contents drawer
  const openBtn = document.getElementById('toc-open');
  const drawer = document.getElementById('toc');
  const scrim = document.querySelector('.drawer-scrim');
  if (openBtn && drawer && scrim) {
    const closeBtn = drawer.querySelector('.close');
    const open = () => {
      body.classList.add('drawer-open');
      drawer.removeAttribute('inert');
      drawer.setAttribute('aria-hidden', 'false');
      openBtn.setAttribute('aria-expanded', 'true');
      const here = drawer.querySelector('a.here');
      if (here) here.scrollIntoView({ block: 'center' });
      (here || closeBtn).focus({ preventScroll: true });
    };
    const close = (focusBack) => {
      body.classList.remove('drawer-open');
      drawer.setAttribute('inert', '');
      drawer.setAttribute('aria-hidden', 'true');
      openBtn.setAttribute('aria-expanded', 'false');
      if (focusBack) openBtn.focus();
    };
    openBtn.addEventListener('click', open);
    closeBtn.addEventListener('click', () => close(true));
    scrim.addEventListener('click', () => close(true));
    drawer.addEventListener('click', (e) => { if (e.target.closest('a')) close(false); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && body.classList.contains('drawer-open')) close(true); });
  }

  // offer to continue where the reader stopped
  const resume = document.querySelector('.resume');
  const target = saved && document.getElementById(saved);
  if (resume && target && !location.hash && saved !== 'preface') {
    const link = resume.querySelector('a');
    resume.querySelector('.what').textContent = target.dataset.title;
    link.href = '#' + saved;
    const hide = () => resume.classList.remove('show');
    link.addEventListener('click', hide);
    resume.querySelector('button').addEventListener('click', hide);
    setTimeout(() => resume.classList.add('show'), 700);
    setTimeout(hide, 14000);
  }
})();
