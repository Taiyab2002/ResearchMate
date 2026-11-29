(() => {
  const STORAGE_KEY = "researchmate-theme";
  const themes = [
    { id: "light", label: "Light" },
    { id: "dark", label: "Dark" },
    { id: "system", label: "System Default" }
  ];

  const media = window.matchMedia("(prefers-color-scheme: dark)");

  function getSavedPreference() {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "hybrid" || !themes.some(theme => theme.id === saved)) {
      return "system";
    }
    return saved;
  }

  function applyTheme(preference) {
    const resolved = preference === "system"
      ? (media.matches ? "dark" : "light")
      : preference;

    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themePreference = preference;

    const select = document.querySelector(".rm-theme-switcher select");
    if (select && select.value !== preference) select.value = preference;
  }

  function addSwitcher() {
    if (document.querySelector(".rm-theme-switcher")) return;

    const wrap = document.createElement("div");
    wrap.className = "rm-theme-switcher";
    wrap.innerHTML = `
      <span class="rm-theme-label">THEME</span>
      <select aria-label="Choose interface theme">
        <option value="light">☼ Light</option>
        <option value="dark">◈ Dark</option>
        <option value="system">◐ System Default</option>
      </select>
    `;

    wrap.querySelector("select").addEventListener("change", event => {
      const preference = event.target.value;
      localStorage.setItem(STORAGE_KEY, preference);
      applyTheme(preference);
    });

    document.body.appendChild(wrap);
    applyTheme(getSavedPreference());
  }

  const initialPreference = getSavedPreference();
  applyTheme(initialPreference);

  media.addEventListener?.("change", () => {
    if (getSavedPreference() === "system") applyTheme("system");
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", addSwitcher);
  } else {
    addSwitcher();
  }
})();
