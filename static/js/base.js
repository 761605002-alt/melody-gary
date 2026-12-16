/* 屏幕宽度跨过桌面/手机分界时重新加载，确保当前布局和数据渲染状态一致。 */
(function () {
  "use strict";
  var mq = window.matchMedia("(min-width: 900px)");
  var was = mq.matches;
  function onChange(e) {
    if (e.matches !== was) {
      was = e.matches;
      window.location.reload();
    }
  }
  if (mq.addEventListener) mq.addEventListener("change", onChange);
  else if (mq.addListener) mq.addListener(onChange);

  // Keep bottom sheets inside the visible viewport when the mobile keyboard opens.
  var raf = 0;
  function syncViewport() {
    raf = 0;
    var root = document.documentElement;
    var vv = window.visualViewport;
    root.style.setProperty("--tj-vh", (vv ? vv.height : window.innerHeight) + "px");
    root.style.setProperty("--tj-vv-top", (vv ? vv.offsetTop : 0) + "px");
  }
  function scheduleViewport() {
    if (raf) return;
    raf = requestAnimationFrame(syncViewport);
  }
  syncViewport();
  window.addEventListener("resize", scheduleViewport, { passive: true });
  window.addEventListener("orientationchange", scheduleViewport, { passive: true });
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", scheduleViewport, { passive: true });
    window.visualViewport.addEventListener("scroll", scheduleViewport, { passive: true });
  }
  document.addEventListener("focusin", function (e) {
    var target = e.target;
    if (!target || !target.matches || !target.matches("input,textarea,select")) return;
    if (!target.closest || !target.closest("#tjDialog,.tp-form,.form")) return;
    setTimeout(function () {
      if (target.isConnected) {
        try { target.scrollIntoView({ block: "center", inline: "nearest" }); } catch (err) {}
      }
    }, 260);
  });
})();
