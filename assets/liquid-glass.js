/**
 * 液态玻璃折射层（WebGL）
 * ─────────────────────────────────────────────────────────
 * 目标：复刻 iOS 26 Liquid Glass 的「背景在玻璃边缘被拉伸扭曲 + 色散」。
 *
 * 为什么必须用 WebGL：
 *   CSS backdrop-filter 只能模糊和调色；SVG feDisplacementMap 虽能作用于
 *   backdrop-filter 的结果（已实测：filter 会作用在 backdrop 合成之后），
 *   但要做出「只在边缘折射、中部不动」需要一张空间化位移图，
 *   用 canvas 生成的 PNG 经 feImage 引入后对齐不可靠（Chrome 下中性区仍被扭曲，
 *   试过 sRGB 色彩空间、feImage 对齐 bbox、收紧 filter region 三招都无效），
 *   而且 900+ 张卡片各跑一次 SVG filter，滚动必然掉帧。
 *
 * 架构：
 *   canvas#lg-bg    2D，画背景（渐变 + 斜纹 + 弧线），作为折射源纹理
 *   canvas#lg-gl    WebGL，画折射后的玻璃层，插在背景与内容之间
 *   玻璃元素本身     背景设为透明，由 WebGL 层负责画「玻璃里的世界」
 *
 * 启用：在任意页面加
 *   <script src="assets/liquid-glass.js"></script>
 *   <script>window.KAOYAN_GL = true;</script>
 * 或 localStorage.setItem('kaoyan.lg', '1')
 *
 * 降级：不支持 WebGL 时保持现有 CSS 玻璃（backdrop-filter），视觉仍然成立。
 */
(function () {
  "use strict";

  var CFG = {
    maxGlasses: 60,      // 一帧最多渲染多少块玻璃（取视口内最靠前的）
    edgeWidth: 34,       // 折射影响范围（像素）
    strength: 26,        // 位移强度（像素）
    chroma: 0.12,        // 色散强度
    gloss: 0.26,         // 边缘高光
    tint: 0.10           // 玻璃的白色调
  };

  function ready(fn) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fn);
    else fn();
  }

  function init() {
    var enabled = window.KAOYAN_GL === true ||
      /[?&]lg=1/.test(location.search) ||
      (function () { try { return localStorage.getItem("kaoyan.lg") === "1"; } catch (e) { return false; } })();
    if (!enabled) return;

    var cv = document.createElement("canvas");
    var gl = cv.getContext("webgl", { alpha: true, premultipliedAlpha: false, antialias: true });
    if (!gl) { console.info("[liquid-glass] WebGL 不可用，保持 CSS 玻璃"); return; }

    var bg = document.createElement("canvas");
    var bctx = bg.getContext("2d");

    /* ---------- 背景：复刻 CSS 那套冷调白 + 淡彩 + 斜纹 ---------- */
    function paintBackground(w, h, dpr) {
      bg.width = Math.ceil(w * dpr);
      bg.height = Math.ceil(h * dpr);
      var c = bctx;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, w, h);

      var g = c.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "#f7f8fc");
      g.addColorStop(0.38, "#eef0f7");
      g.addColorStop(0.7, "#f5f4fa");
      g.addColorStop(1, "#eceff6");
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);

      function blob(x, y, r, col) {
        var rg = c.createRadialGradient(x, y, 0, x, y, r);
        rg.addColorStop(0, col);
        rg.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = rg;
        c.fillRect(0, 0, w, h);
      }
      blob(w * 0.12, -h * 0.04, Math.max(w, h) * 0.52, "rgba(146,186,255,.22)");
      blob(w * 0.88, 0, Math.max(w, h) * 0.48, "rgba(186,156,255,.20)");
      blob(w * 0.8, h * 0.5, Math.max(w, h) * 0.46, "rgba(136,226,206,.16)");
      blob(w * 0.14, h * 0.58, Math.max(w, h) * 0.44, "rgba(255,198,166,.15)");
      blob(w * 0.54, h * 1.04, Math.max(w, h) * 0.5, "rgba(150,158,255,.18)");

      /* 斜纹：给折射提供可辨识的结构 */
      c.save();
      c.globalAlpha = 0.5;
      c.strokeStyle = "rgba(146,162,192,.085)";
      c.lineWidth = 1;
      c.translate(w / 2, h / 2);
      c.rotate((115 * Math.PI) / 180);
      c.translate(-w, -h);
      for (var x = 0; x < w * 2; x += 108) {
        c.beginPath();
        c.moveTo(x, 0);
        c.lineTo(x, h * 2);
        c.stroke();
      }
      c.restore();
    }

    /* ---------- WebGL ---------- */
    var VS = [
      "attribute vec2 aPos;",
      "varying vec2 vUv;",
      "void main(){ vUv = aPos; gl_Position = vec4(aPos*2.0-1.0, 0.0, 1.0); }"
    ].join("\n");

    var FS = [
      "precision highp float;",
      "uniform sampler2D uBg;",
      "uniform vec2 uRes;",
      "uniform vec4 uRect;",
      "uniform float uRadius;",
      "uniform float uEdge;",
      "uniform float uStrength;",
      "uniform float uChroma;",
      "uniform float uGloss;",
      "uniform float uTint;",
      "varying vec2 vUv;",
      "float sdRoundRect(vec2 p, vec2 b, float r){",
      "  vec2 q = abs(p) - b + r;",
      "  return min(max(q.x,q.y),0.0) + length(max(q,0.0)) - r;",
      "}",
      "void main(){",
      "  vec2 half = uRect.zw * 0.5;",
      "  vec2 p = vUv * uRect.zw - half;",
      "  float d = sdRoundRect(p, half, uRadius);",
      "  float s = -d;",
      "  float lens = 1.0 - smoothstep(0.0, uEdge, s);",
      "  vec2 grad = vec2(",
      "    sdRoundRect(p + vec2(1.0,0.0), half, uRadius) - sdRoundRect(p - vec2(1.0,0.0), half, uRadius),",
      "    sdRoundRect(p + vec2(0.0,1.0), half, uRadius) - sdRoundRect(p - vec2(0.0,1.0), half, uRadius));",
      "  vec2 n = length(grad) > 0.0001 ? normalize(grad) : vec2(0.0);",
      "  vec2 off = -n * lens * uStrength;",
      "  vec2 px = uRect.xy + vUv * uRect.zw;",
      "  vec2 uvG = (px + off) / uRes;",
      "  vec2 uvR = (px + off * (1.0 + uChroma)) / uRes;",
      "  vec2 uvB = (px + off * (1.0 - uChroma)) / uRes;",
      "  vec3 col = vec3(texture2D(uBg, uvR).r, texture2D(uBg, uvG).g, texture2D(uBg, uvB).b);",
      "  float edge = 1.0 - smoothstep(0.0, 2.5, s);",
      "  col += vec3(1.0) * edge * uGloss;",
      "  col = mix(col, vec3(1.0), uTint);",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n");

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        console.warn("[liquid-glass] shader:", gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    }

    var vs = compile(gl.VERTEX_SHADER, VS);
    var fs = compile(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return;

    var prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn("[liquid-glass] link:", gl.getProgramInfoLog(prog));
      return;
    }
    gl.useProgram(prog);

    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    var aPos = gl.getAttribLocation(prog, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    var U = {};
    ["uBg", "uRes", "uRect", "uRadius", "uEdge", "uStrength", "uChroma", "uGloss", "uTint"]
      .forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });

    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(U.uBg, 0);

    /* ---------- 页面改造 ---------- */
    document.body.insertBefore(bg, document.body.firstChild);
    document.body.insertBefore(cv, bg.nextSibling);
    bg.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:-3;pointer-events:none";
    cv.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:-2;pointer-events:none";

    /* 玻璃元素：背景透明，让 WebGL 层透出来 */
    var SEL = ".card,.post,.subj,.plat,.notice,.search-box input,.mini,.tip-bar,.table-wrap";
    var style = document.createElement("style");
    style.textContent =
      SEL + "{background:rgba(255,255,255,.14)!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}" +
      ".card::after,.post::after,.subj::after,.plat::after,.notice::after{opacity:0!important}" +
      "body::before{content:none!important}";
    document.head.appendChild(style);

    /* 可见元素缓存：滚动/尺寸变化时才重算。
       否则每帧 querySelectorAll + getBoundingClientRect 会强制同步布局，
       936 个节点足以把帧率拖垮。IntersectionObserver 维护可见集合。 */
    var visible = [];
    var io = null;
    if (window.IntersectionObserver) {
      io = new IntersectionObserver(function (entries) {
        entries.forEach(function (e) {
          var idx = visible.indexOf(e.target);
          if (e.isIntersecting && idx < 0) visible.push(e.target);
          else if (!e.isIntersecting && idx >= 0) visible.splice(idx, 1);
        });
        frame();
      }, { rootMargin: "140px" });
    }

    function collect() {
      var out = [];
      var vh = window.innerHeight;
      var list = io ? visible : document.querySelectorAll(SEL);
      for (var i = 0; i < list.length && out.length < CFG.maxGlasses; i++) {
        var el = list[i];
        var r = el.getBoundingClientRect();
        if (r.bottom < -40 || r.top > vh + 40 || r.width < 8 || r.height < 8) continue;
        out.push({ el: el, r: r });
      }
      return out;
    }

    function observeAll() {
      if (!io) return;
      document.querySelectorAll(SEL).forEach(function (el) { io.observe(el); });
    }

    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var W = 0, H = 0;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth;
      H = window.innerHeight;
      cv.width = Math.ceil(W * dpr);
      cv.height = Math.ceil(H * dpr);
      cv.style.width = W + "px";
      cv.style.height = H + "px";
      paintBackground(W, H, dpr);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bg);
      gl.viewport(0, 0, cv.width, cv.height);
      gl.clearColor(0, 0, 0, 0);
    }

    function draw() {
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(U.uRes, cv.width, cv.height);
      gl.uniform1f(U.uEdge, CFG.edgeWidth * dpr);
      gl.uniform1f(U.uStrength, CFG.strength * dpr);
      gl.uniform1f(U.uChroma, CFG.chroma);
      gl.uniform1f(U.uGloss, CFG.gloss);
      gl.uniform1f(U.uTint, CFG.tint);

      var list = collect();
      for (var i = 0; i < list.length; i++) {
        var r = list[i].r;
        var x = r.left * dpr;
        var y = (window.innerHeight - r.bottom) * dpr;   // WebGL 原点在左下
        var w = r.width * dpr;
        var h = r.height * dpr;
        if (w < 2 || h < 2) continue;

        var radius = parseFloat(getComputedStyle(list[i].el).borderTopLeftRadius) || 16;
        gl.uniform4f(U.uRect, x, y, w, h);
        gl.uniform1f(U.uRadius, radius * dpr);

        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(Math.floor(x), Math.floor(y), Math.ceil(w), Math.ceil(h));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.disable(gl.SCISSOR_TEST);
      }
    }

    var ticking = false;
    function frame() {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(function () {
        ticking = false;
        draw();
      });
    }

    resize();
    observeAll();
    frame();
    window.addEventListener("resize", function () { resize(); frame(); });
    window.addEventListener("scroll", frame, { passive: true });
    document.addEventListener("scroll", frame, { passive: true });
    window.addEventListener("pointermove", frame, { passive: true });

    /* 内容变化（列表翻页、筛选）后重绘 */
    if (window.MutationObserver) {
      var mo = new MutationObserver(function () { frame(); });
      mo.observe(document.body, { childList: true, subtree: true });
        observeAll();
    }

    console.info("[liquid-glass] 已启用：WebGL 折射层");
  }

  ready(init);
})();
