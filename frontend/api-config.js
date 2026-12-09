/* Central API configuration.
 * For split deployments, define window.RESEARCHMATE_API_BASE before this file loads.
 * Same-origin deployments use /api/; local Live Server uses Django on port 8000.
 */
(() => {
  'use strict';
  const explicit = window.RESEARCHMATE_API_BASE;
  const isLocalPreview = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  const fallback = isLocalPreview
    ? 'http://127.0.0.1:8000/api/'
    : `${window.location.origin}/api/`;
  const apiBase = String(explicit || fallback).trim().replace(/\/+$/, '') + '/';
  window.ResearchMateConfig = Object.freeze({ apiBase });
})();
