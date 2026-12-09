(() => {
  'use strict';
  const STORAGE_KEY='researchmate-theme';
  const themes=[{id:'system',label:'System Default'},{id:'light',label:'Light'},{id:'dark',label:'Dark'}];
  const media=window.matchMedia('(prefers-color-scheme: light)');
  const getPreference=()=>{const saved=localStorage.getItem(STORAGE_KEY);return themes.some(t=>t.id===saved)?saved:'system'};
  function applyTheme(pref){const resolved=pref==='system'?(media.matches?'light':'dark'):pref;document.documentElement.dataset.theme=resolved;document.documentElement.dataset.themePreference=pref;const select=document.querySelector('.rm-theme-switcher select');if(select&&select.value!==pref)select.value=pref;}
  function addSwitcher(){let wrap=document.querySelector('.rm-theme-switcher');if(!wrap){wrap=document.createElement('div');wrap.className='rm-theme-switcher';wrap.innerHTML=`<span class="rm-theme-label">THEME</span><select aria-label="Choose interface theme">${themes.map(t=>`<option value="${t.id}">${t.label}</option>`).join('')}</select>`;wrap.querySelector('select').addEventListener('change',e=>{localStorage.setItem(STORAGE_KEY,e.target.value);applyTheme(e.target.value)});document.body.appendChild(wrap)}applyTheme(getPreference())}
  applyTheme(getPreference());media.addEventListener?.('change',()=>{if(getPreference()==='system')applyTheme('system')});
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',addSwitcher);else addSwitcher();
})();
