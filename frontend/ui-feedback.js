/* Shared, dependency-free UI feedback for every ResearchMate page:
   toasts, a styled confirm dialog, and button loading states. */
(function () {
  'use strict';
  if (window.ResearchMateUI) return;

  var ICONS = { success: '✓', error: '✕', warning: '!', info: 'i' };
  var TITLES = { success: 'Done', error: 'Something went wrong', warning: 'Please check', info: 'Heads up' };
  var DURATION = { success: 4200, info: 4600, warning: 6000, error: 7000 };
  var region, recent = {};

  function ensureRegion() {
    if (region && region.isConnected) return region;
    region = document.querySelector('.rm-toast-region');
    if (!region) {
      region = document.createElement('div');
      region.className = 'rm-toast-region';
      region.setAttribute('aria-live', 'polite');
      region.setAttribute('aria-relevant', 'additions text');
      document.body.appendChild(region);
    }
    return region;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  /* toast(message, type, title) */
  function toast(message, type, title) {
    var kind = ICONS[type] ? type : 'info';
    var text = String(message == null ? '' : message).replace(/\n+/g, ' ').trim();
    var key = kind + '|' + text;
    var now = Date.now();
    if (recent[key] && now - recent[key] < 900) return null; /* ignore accidental double fires */
    recent[key] = now;

    var item = el('section', 'rm-toast');
    item.dataset.type = kind;
    item.setAttribute('role', kind === 'error' ? 'alert' : 'status');

    var icon = el('span', 'rm-toast-icon', ICONS[kind]);
    icon.setAttribute('aria-hidden', 'true');
    var content = el('div', 'rm-toast-content');
    content.append(el('p', 'rm-toast-title', title || TITLES[kind]), el('p', 'rm-toast-message', text));
    var close = el('button', 'rm-toast-close', '×');
    close.type = 'button';
    close.setAttribute('aria-label', 'Dismiss notification');
    var bar = el('span', 'rm-toast-bar');
    var ms = DURATION[kind];
    bar.style.animationDuration = ms + 'ms';
    item.append(icon, content, close, bar);

    var host = ensureRegion();
    host.appendChild(item);
    while (host.children.length > 4) host.firstElementChild.remove();

    var timer = window.setTimeout(dismiss, ms);
    function dismiss() {
      window.clearTimeout(timer);
      if (!item.isConnected || item.classList.contains('rm-toast-out')) return;
      item.classList.add('rm-toast-out');
      window.setTimeout(function () { item.remove(); }, 260);
    }
    item.addEventListener('mouseenter', function () { window.clearTimeout(timer); item.classList.add('rm-toast-paused'); });
    item.addEventListener('mouseleave', function () { item.classList.remove('rm-toast-paused'); timer = window.setTimeout(dismiss, 1800); });
    close.addEventListener('click', dismiss);
    return item;
  }

  /* confirm({title, message, confirmText, cancelText, tone}) -> Promise<boolean> */
  function confirmDialog(options) {
    options = options || {};
    return new Promise(function (resolve) {
      var tone = options.tone === 'danger' || options.danger ? 'danger' : 'default';
      var previous = document.activeElement;
      var backdrop = el('div', 'rm-dialog-backdrop');
      var card = el('section', 'rm-dialog');
      card.dataset.tone = tone;
      card.setAttribute('role', 'alertdialog');
      card.setAttribute('aria-modal', 'true');
      var titleId = 'rm-dialog-title-' + now();
      card.setAttribute('aria-labelledby', titleId);

      var icon = el('span', 'rm-dialog-icon', tone === 'danger' ? '!' : '?');
      icon.setAttribute('aria-hidden', 'true');
      var title = el('h2', 'rm-dialog-title', options.title || 'Are you sure?');
      title.id = titleId;
      var message = el('p', 'rm-dialog-message', options.message || '');
      var actions = el('div', 'rm-dialog-actions');
      var cancel = el('button', 'rm-dialog-btn rm-dialog-cancel', options.cancelText || 'Cancel');
      cancel.type = 'button';
      var ok = el('button', 'rm-dialog-btn rm-dialog-ok', options.confirmText || 'Confirm');
      ok.type = 'button';
      actions.append(cancel, ok);
      card.append(icon, title, message, actions);
      backdrop.append(card);
      document.body.append(backdrop);
      document.body.classList.add('rm-dialog-open');
      requestAnimationFrame(function () { backdrop.classList.add('rm-in'); });
      (tone === 'danger' ? cancel : ok).focus();

      function now() { return Math.random().toString(36).slice(2, 8); }
      function finish(result) {
        document.removeEventListener('keydown', onKey, true);
        backdrop.classList.remove('rm-in');
        document.body.classList.remove('rm-dialog-open');
        window.setTimeout(function () { backdrop.remove(); }, 220);
        if (previous && previous.focus) { try { previous.focus(); } catch (e) { /* element may be gone */ } }
        resolve(result);
      }
      function onKey(event) {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(false); }
        if (event.key === 'Tab') {
          var focusable = [cancel, ok];
          var i = focusable.indexOf(document.activeElement);
          event.preventDefault();
          focusable[(i + (event.shiftKey ? -1 : 1) + 2) % 2].focus();
        }
      }
      document.addEventListener('keydown', onKey, true);
      cancel.addEventListener('click', function () { finish(false); });
      ok.addEventListener('click', function () { finish(true); });
      backdrop.addEventListener('mousedown', function (event) { if (event.target === backdrop) finish(false); });
    });
  }

  function setLoading(button, loading, label) {
    if (!button) return;
    if (loading) {
      if (button.dataset.rmOriginalHtml === undefined) button.dataset.rmOriginalHtml = button.innerHTML;
      if (button.dataset.rmOriginalDisabled === undefined) button.dataset.rmOriginalDisabled = String(button.disabled);
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      button.classList.add('rm-is-loading');
      button.innerHTML = '<span class="rm-button-spinner" aria-hidden="true"></span>' + (label || 'Working…');
    } else if (button.dataset.rmOriginalHtml !== undefined) {
      button.innerHTML = button.dataset.rmOriginalHtml;
      button.disabled = button.dataset.rmOriginalDisabled === 'true';
      button.removeAttribute('aria-busy');
      button.classList.remove('rm-is-loading');
      delete button.dataset.rmOriginalHtml;
      delete button.dataset.rmOriginalDisabled;
    }
  }

  /* flash(): show a toast on the NEXT page (used before redirects such as session expiry or logout). */
  function flash(message, type, title) {
    try { sessionStorage.setItem('rm_flash', JSON.stringify({ message: message, type: type, title: title })); } catch (e) { /* storage unavailable */ }
  }
  function showFlash() {
    try {
      var raw = sessionStorage.getItem('rm_flash');
      if (!raw) return;
      sessionStorage.removeItem('rm_flash');
      var data = JSON.parse(raw);
      window.setTimeout(function () { toast(data.message, data.type, data.title); }, 350);
    } catch (e) { /* ignore malformed flash */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showFlash); else showFlash();

  window.ResearchMateUI = {
    flash: flash,
    toast: toast,
    confirm: confirmDialog,
    setLoading: setLoading,
    success: function (m, t) { return toast(m, 'success', t); },
    error: function (m, t) { return toast(m, 'error', t); },
    warning: function (m, t) { return toast(m, 'warning', t); },
    info: function (m, t) { return toast(m, 'info', t); }
  };

  /* Safety net for any leftover alert(): show it as a toast instead of a blocking box. */
  window.alert = function (message) {
    var text = String(message == null ? '' : message);
    var type = /success|successfully|copied|saved|added|updated|generated|deleted/i.test(text) ? 'success' :
      /error|failed|invalid|unable|does not match|please enter|please select|please fill|expired|already exists/i.test(text) ? 'error' : 'info';
    toast(text, type);
  };

  /* Tactile press feedback only. Pages manage their own loading states. */
  document.addEventListener('click', function (event) {
    var button = event.target.closest && event.target.closest('button, .btn, .login-btn, .project-view-btn, .create-project-btn');
    if (!button || button.disabled || button.type === 'submit') return;
    button.classList.add('rm-pressed');
    window.setTimeout(function () { button.classList.remove('rm-pressed'); }, 180);
  });
})();
