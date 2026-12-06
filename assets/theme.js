/* 主题切换：浅色 ←→ 深色
   属性写在 <html data-theme>，样式全在 theme.css 里。
   首屏的取值由 <head> 里的内联脚本先写好，避免先渲染浅色再跳到深色。 */
(function () {
  var root = document.documentElement;
  var KEY = "ky-theme";

  function current() {
    return root.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function apply(t) {
    root.setAttribute("data-theme", t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", t === "dark" ? "#0a0b0f" : "#eef1f8");
  }

  window.KYTheme = {
    get: current,
    set: function (t) {
      try { localStorage.setItem(KEY, t); } catch (e) { /* 隐私模式忽略 */ }
      apply(t);
      document.dispatchEvent(new CustomEvent("themechange", { detail: { theme: t } }));
    },
    toggle: function () {
      this.set(current() === "dark" ? "light" : "dark");
    },
  };

  document.addEventListener("click", function (e) {
    var btn = e.target && e.target.closest ? e.target.closest("#themeBtn") : null;
    if (!btn) return;
    e.preventDefault();
    window.KYTheme.toggle();
  });

  // 跟随系统只在用户没手动选过时生效
  try {
    if (!localStorage.getItem(KEY) && window.matchMedia) {
      var mq = window.matchMedia("(prefers-color-scheme: dark)");
      if (mq.matches) apply("dark");
    }
  } catch (e) { /* 忽略 */ }

  apply(current());
})();
