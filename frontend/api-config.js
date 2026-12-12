
/* Central API configuration.
 * Local development uses Django on port 8000.
 * Production uses the deployed Render backend.
 * An explicit window.RESEARCHMATE_API_BASE overrides both.
 */
(() => {
  'use strict';

  const explicit = window.RESEARCHMATE_API_BASE;

  const isLocalPreview = ['localhost', '127.0.0.1']
    .includes(window.location.hostname);

  const fallback = isLocalPreview
    ? 'http://127.0.0.1:8000/api/'
    : 'https://researchmate-nhaw.onrender.com/api/';

  const apiBase = String(explicit || fallback)
    .trim()
    .replace(/\/+$/, '') + '/';

  window.ResearchMateConfig = Object.freeze({ apiBase });
})();
