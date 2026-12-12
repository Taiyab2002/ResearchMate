/* ResearchMate shared user chip: the signed-in person's picture and name in the sidebar of every
   page, with a profile link and a log-out button. Also exposes ResearchMateAvatar.apply(). */
(function () {
  'use strict';
  var cfg = window.ResearchMateConfig;
  if (!cfg) return;
  var API = cfg.apiBase.replace(/\/$/, '');
  var urlCache = {}; // avatar_url -> object URL

  function token() { return localStorage.getItem('rm_access_token'); }

  function initialsOf(profile) {
    var name = (profile && (profile.full_name || profile.username)) || '';
    var letters = name.split(/\s+/).filter(Boolean).slice(0, 2).map(function (p) { return p[0].toUpperCase(); }).join('');
    return letters || '?';
  }

  async function authed(path, options, retry) {
    options = options || {};
    var headers = Object.assign({}, options.headers, { Authorization: 'Bearer ' + token() });
    var response = await fetch(path, Object.assign({}, options, { headers: headers }));
    if (response.status === 401 && retry !== false) {
      var refresh = localStorage.getItem('rm_refresh_token');
      if (!refresh) return response;
      var r = await fetch(API + '/token/refresh/', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh: refresh }) });
      var data = await r.json().catch(function () { return {}; });
      if (!r.ok || !data.access) return response;
      localStorage.setItem('rm_access_token', data.access);
      if (data.refresh) localStorage.setItem('rm_refresh_token', data.refresh);
      return authed(path, options, false);
    }
    return response;
  }

  /* Show the picture (or initials) inside any element. */
  async function apply(el, profile) {
    if (!el) return;
    var initials = initialsOf(profile);
    var url = profile && profile.avatar_url;
    if (!url) {
      el.classList.remove('has-image');
      el.style.backgroundImage = '';
      el.textContent = initials;
      return;
    }
    try {
      if (!urlCache[url]) {
        var response = await authed(url);
        if (!response.ok) throw new Error('avatar ' + response.status);
        urlCache[url] = URL.createObjectURL(await response.blob());
      }
      el.style.backgroundImage = 'url("' + urlCache[url] + '")';
      el.classList.add('has-image');
      el.textContent = '';
    } catch (e) {
      el.classList.remove('has-image');
      el.style.backgroundImage = '';
      el.textContent = initials;
    }
  }

  async function logout() {
    var refresh = localStorage.getItem('rm_refresh_token');
    try {
      if (refresh) {
        await fetch(API + '/logout/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token() },
          body: JSON.stringify({ refresh: refresh })
        });
      }
    } catch (e) { /* server unreachable: still sign out locally */ }
    localStorage.removeItem('rm_access_token');
    localStorage.removeItem('rm_refresh_token');
    if (window.ResearchMateUI) window.ResearchMateUI.flash("You've been signed out. See you soon.", 'info', 'Logged out');
    window.location.replace('index.html');
  }

  window.ResearchMateAvatar = { apply: apply, initials: initialsOf };
  window.ResearchMateSession = { signOut: logout };

  function build() {
    var bottom = document.querySelector('.sidebar-bottom');
    if (!bottom || !token()) return;

    var chip = document.createElement('div');
    chip.className = 'sidebar-user';
    chip.innerHTML =
      '<a class="sidebar-user-link" href="profile.html" aria-label="Open your profile">' +
        '<span class="profile-avatar sidebar-user-avatar" aria-hidden="true">?</span>' +
        '<span class="sidebar-user-text"><strong></strong><small></small></span>' +
      '</a>' +
      '<button type="button" class="sidebar-signout"><span aria-hidden="true">⎋</span> Sign out</button>';
    bottom.parentNode.insertBefore(chip, bottom);

    var avatar = chip.querySelector('.sidebar-user-avatar');
    var nameEl = chip.querySelector('strong');
    var subEl = chip.querySelector('small');
    chip.querySelector('.sidebar-signout').addEventListener('click', logout);

    function show(profile) {
      nameEl.textContent = profile.full_name || profile.username || 'Your profile';
      subEl.textContent = profile.occupation_type && profile.occupation_type !== 'student' && profile.occupation_title
        ? profile.occupation_title : (profile.university || 'View profile');
      apply(avatar, profile);
    }

    window.addEventListener('rm:profile', function (event) { show(event.detail); });

    authed(API + '/profile/').then(function (r) { return r.ok ? r.json() : null; })
      .then(function (profile) { if (profile) show(profile); })
      .catch(function () { nameEl.textContent = 'Your profile'; });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();
