(function () {
  "use strict";

  var D = window.KY;
  if (!D) { document.body.innerHTML = '<p style="padding:40px;text-align:center">数据加载失败：assets/data.js 未找到。</p>'; return; }

  var SCHOOLS = D.schools.schools;
  var SUBJ = D.subjects;
  var POSTS = (D.posts && D.posts.posts) || [];
  var POST_META = (D.posts && D.posts.meta) || { sources: [] };
  var RATIOS = (D.ratios && D.ratios.items) || [];
  var RATIOS_OFFICIAL = (D.ratiosOfficial && D.ratiosOfficial.items) || [];
  var ENTRY = (D.schoolEntry && D.schoolEntry.items) || {};
  var HIST_SCHOOLS = {};
  (D.history && D.history.items || []).forEach(function (x) { HIST_SCHOOLS[x.school] = (HIST_SCHOOLS[x.school] || 0) + 1; });
  var RATIO_SCHOOLS = {};
  (D.ratiosOfficial && D.ratiosOfficial.items || []).forEach(function (x) { RATIO_SCHOOLS[x.school] = (RATIO_SCHOOLS[x.school] || 0) + 1; });

  /* 历年拟录取统计：来自各校研究生院公布的统考拟录取名单 */
  var HISTORY = (D.history && D.history.items) || [];

  /* 官方报录比页面索引：学校 → 研究生院官方统计页 */
  var OFFICIAL = {};
  ((D.officialRatios && D.officialRatios.items) || []).forEach(function (x) { OFFICIAL[x.school] = x.urls; });

  /* 报录比按链接索引，帖子卡片上直接显示 */
  var RATIO_BY_URL = {};
  RATIOS.forEach(function (r) { if (!RATIO_BY_URL[r.url]) RATIO_BY_URL[r.url] = r; });

  /* 院校名 → 详情页 id，用于经验帖回链 */
  var SID = {};
  SCHOOLS.forEach(function (s) { SID[s.name] = s.id; });

  /* ---------- 本地补充数据 ---------- */
  var LOCAL_KEY = "ky.programs.v1";

  function loadLocal() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || "{}"); } catch (e) { return {}; }
  }
  function saveLocal(obj) {
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(obj)); return true; } catch (e) { return false; }
  }
  function localOf(id) {
    var all = loadLocal();
    return Array.isArray(all[id]) ? all[id] : [];
  }
  (function mergeLocal() {
    var all = loadLocal();
    SCHOOLS.forEach(function (s) {
      if (Array.isArray(all[s.id]) && all[s.id].length) {
        s.programs = s.programs.concat(all[s.id].map(function (p) { return Object.assign({}, p, { local: true }); }));
      }
    });
  })();

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var PAGE = 24;

  /* 源站偶尔把图标字体塞进链接文字（如 &#xe77d;），这类私用区编码
     直接渲染出来是一串乱码，进页面前先清掉 */
  function clean(s) {
    return String(s == null ? "" : s)
      .replace(/&#x?[0-9a-fA-F]+;/g, "")
      .replace(/[\uE000-\uF8FF]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  /* 链接文字：栏目名和跳转说明重复时只留一个 */
  function linkText(label, text) {
    var a = clean(label), b = clean(text);
    if (!a) return esc(b || "查看");
    if (!b || a === b) return esc(a);
    return esc(a) + " · " + esc(b);
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function levelClass(lv) {
    return { "985": "lv985", "211": "lv211", "双一流": "lvsy", "双非": "lvsf" }[lv] || "lvsf";
  }

  function scoreClass(n) {
    if (n == null) return "na";
    if (n <= 290) return "low";
    if (n >= 345) return "high";
    return "";
  }

  function minScore(s) {
    var arr = s.programs.map(function (p) { return p.score; }).filter(function (n) { return typeof n === "number"; });
    return arr.length ? Math.min.apply(null, arr) : null;
  }

  function loc(s) {
    return (s.city && s.city !== s.province) ? s.city : s.province;
  }

  /* ================= 首页 ================= */
  function initIndex() {
    var state = { q: "", level: "全部", region: "全部", major: "全部", type: "全部", history: "全部", onlyData: false, sort: "default", shown: PAGE };

    var regions = [];
    SCHOOLS.forEach(function (s) { if (s.province && regions.indexOf(s.province) < 0) regions.push(s.province); });
    regions.sort(function (a, b) { return a.localeCompare(b, "zh"); });

    var levels = ["全部", "985", "211", "双一流", "双非"];
    var majors = ["全部", "408", "数据结构", "其他自命题"];
    var types = ["全部", "高校", "院所"];

    function counts(key, val) {
      return SCHOOLS.filter(function (s) { return key === "level" ? s.level === val : s.type === val; }).length;
    }

    $("#fLevel").innerHTML = levels.map(function (lv) {
      return '<button class="chip' + (lv === "全部" ? " on" : "") + '" data-level="' + esc(lv) + '">' + esc(lv) +
        (lv === "全部" ? "" : '<span class="n">' + counts("level", lv) + "</span>") + "</button>";
    }).join("");

    $("#fRegion").innerHTML = ["全部"].concat(regions).map(function (rg) {
      return '<button class="chip' + (rg === "全部" ? " on" : "") + '" data-region="' + esc(rg) + '">' + esc(rg) + "</button>";
    }).join("");

    $("#fMajor").innerHTML = majors.map(function (mj) {
      return '<button class="chip' + (mj === "全部" ? " on" : "") + '" data-major="' + esc(mj) + '">' + esc(mj) + "</button>";
    }).join("");

    $("#fType").innerHTML = types.map(function (tp) {
      return '<button class="chip' + (tp === "全部" ? " on" : "") + '" data-type="' + esc(tp) + '">' + esc(tp) +
        (tp === "全部" ? "" : '<span class="n">' + counts("type", tp) + "</span>") + "</button>";
    }).join("");

    /* 历年数据筛选：有历年拟录取 / 官方报录比的院校 */
    var histSchools = SCHOOLS.filter(function (s) { return HIST_SCHOOLS[s.name]; }).length;
    var ratioSchools = SCHOOLS.filter(function (s) { return RATIO_SCHOOLS[s.name]; }).length;
    var histOpts = [["全部", SCHOOLS.length], ["有历年拟录取", histSchools], ["有官方报录比", ratioSchools]];
    if ($("#fHistory")) {
      $("#fHistory").innerHTML = histOpts.map(function (o, i) {
        return '<button class="chip' + (i === 0 ? " on" : "") + '" data-history="' + esc(o[0]) + '">' + esc(o[0]) +
          '<span class="n">' + o[1] + "</span></button>";
      }).join("");
    }

    /* 顶部统计 */
    var withData = SCHOOLS.filter(function (s) { return s.programs.length > 0; });
    var totalPrograms = SCHOOLS.reduce(function (a, s) { return a + s.programs.length; }, 0);
    if ($("#statTotal")) $("#statTotal").textContent = SCHOOLS.length;
    if ($("#stat211")) $("#stat211").textContent = SCHOOLS.filter(function (s) { return s.level === "985" || s.level === "211"; }).length;
    if ($("#statData")) $("#statData").textContent = withData.length;
    if ($("#statPrograms")) $("#statPrograms").textContent = totalPrograms;
    if ($("#tipN")) $("#tipN").textContent = withData.length;

    function is408(p) {
      /* 手工数据写 "408"，研招网抓来的是 "408 计算机学科专业基础" */
      return /(^|[^0-9])408([^0-9]|$)/.test(p.major || "");
    }

    function matchMajor(s) {
      if (state.major === "全部") return true;
      return s.programs.some(function (p) {
        if (state.major === "408") return is408(p);
        if (state.major === "数据结构") return /数据结构/.test(p.major || "");
        return !is408(p) && !/数据结构/.test(p.major || "");
      });
    }

    function matchQuery(s) {
      if (!state.q) return true;
      var q = state.q.toLowerCase();
      return (s.name + " " + s.province + " " + (s.city || "") + " " + s.level + " " + (s.authority || "") +
        s.programs.map(function (p) { return p.code + p.name + p.college + (p.major || ""); }).join(" "))
        .toLowerCase().indexOf(q) >= 0;
    }

    function filtered() {
      var list = SCHOOLS.filter(function (s) {
        if (state.level !== "全部" && s.level !== state.level) return false;
        if (state.region !== "全部" && s.province !== state.region) return false;
        if (state.type !== "全部" && s.type !== state.type) return false;
        if (state.onlyData && !s.programs.length) return false;
        if (state.history === "有历年拟录取" && !HIST_SCHOOLS[s.name]) return false;
        if (state.history === "有官方报录比" && !RATIO_SCHOOLS[s.name]) return false;
        if (!matchMajor(s)) return false;
        if (!matchQuery(s)) return false;
        return true;
      });

      if (state.sort === "scoreAsc") {
        list.sort(function (a, b) { var x = minScore(a), y = minScore(b); return (x == null ? 9999 : x) - (y == null ? 9999 : y); });
      } else if (state.sort === "scoreDesc") {
        list.sort(function (a, b) { var x = minScore(a), y = minScore(b); return (y == null ? -1 : y) - (x == null ? -1 : x); });
      } else if (state.sort === "name") {
        list.sort(function (a, b) { return (a.dwdm || "99999").localeCompare(b.dwdm || "99999"); });
      } else {
        var order = { "985": 0, "211": 1, "双一流": 2, "双非": 3 };
        list.sort(function (a, b) {
          if (order[a.level] !== order[b.level]) return order[a.level] - order[b.level];
          var ap = a.programs.length ? 0 : 1, bp = b.programs.length ? 0 : 1;
          if (ap !== bp) return ap - bp;
          return (a.dwdm || "99999").localeCompare(b.dwdm || "99999");
        });
      }
      return list;
    }

    function card(s) {
      var hasData = s.programs.length > 0;
      var tags = s.tags.filter(function (t) { return t !== s.level; })
        .map(function (t) { return '<span class="tag' + (t === "自划线" ? " self" : "") + '">' + esc(t) + "</span>"; }).join("");

      var body;
      if (hasData) {
        var scored = s.programs.filter(function (p) { return p.score != null; })
          .sort(function (a, b) { return a.score - b.score; });
        var minis;

        if (scored.length) {
          minis = scored.slice(0, 2).map(function (p) {
            return '<div class="mini"><div class="k"><span>' + esc(p.code) + " " + esc(p.name) + '</span><span>' + esc(p.degree) + "</span></div>" +
              '<div class="v ' + scoreClass(p.score) + '">' + p.score + '<span class="d">分</span></div></div>';
          }).join("");
        } else {
          /* 只有研招网抓取的数据：没有复试线，就展示统考名额合计，别摆一排空框 */
          var examSum = s.programs.reduce(function (a, p) { return a + (p.enroll && p.enroll.exam ? p.enroll.exam : 0); }, 0);
          minis = '<div class="mini"><div class="k"><span>统考名额</span><span>合计</span></div>' +
            '<div class="v">' + (examSum || "—") + '<span class="d">人</span></div></div>';
        }

        body = '<div class="mini-grid">' + minis +
          '<div class="mini"><div class="k"><span>已收录专业</span></div><div class="v">' + s.programs.length +
          '<span class="d">个</span></div></div></div>';

        /* 有历年拟录取 / 官方报录比的院校加个角标 */
        var histN = HIST_SCHOOLS[s.name] || 0;
        var ratioN = RATIO_SCHOOLS[s.name] || 0;
        if (histN || ratioN) {
          var bits = [];
          if (histN) bits.push(histN + " 条历年拟录取");
          if (ratioN) bits.push(ratioN + " 条报录比");
          body += '<div class="card-extra">📊 ' + esc(bits.join(" · ")) + "</div>";
        }
      } else {
        body = '<div class="no-data"><span class="dot"></span>专业目录未收录，可查看院校基本信息</div>';
      }

      return '<a class="card' + (hasData ? "" : " bare") + '" href="school.html?id=' + encodeURIComponent(s.id) + '">' +
        '<div class="card-top"><div><div class="card-name">' + esc(s.name) +
        "<small>" + esc(loc(s)) + "</small></div>" +
        '<div class="card-meta"><span class="tag ' + levelClass(s.level) + '">' + esc(s.level) + "</span>" + tags + "</div></div></div>" +
        (s.intro ? '<p class="card-intro">' + esc(s.intro) + "</p>" : "") +
        body + "</a>";
    }

    function render(reset) {
      if (reset) state.shown = PAGE;
      var list = filtered();
      var slice = list.slice(0, state.shown);

      $("#count").textContent = list.length;
      $("#shown").textContent = Math.min(state.shown, list.length);

      var html = slice.map(card).join("");
      if (list.length > state.shown) {
        html += '<button class="more-btn" id="moreBtn">加载更多 · 还剩 ' + (list.length - state.shown) + " 所</button>";
      }
      $("#list").innerHTML = html || '<div class="empty">没有匹配的院校。<br>试试放宽筛选条件，或取消「只看已收录专业」。</div>';

      var mb = $("#moreBtn");
      if (mb) mb.addEventListener("click", function () {
        state.shown += PAGE;
        render(false);
      });

      var tb = $("#tipBtn");
      if (tb) tb.textContent = state.onlyData ? "显示全部 →" : "只看这些 →";
    }

    function bindGroup(sel, key, attr) {
      $(sel).addEventListener("click", function (e) {
        var b = e.target.closest("[data-" + attr + "]");
        if (!b) return;
        state[key] = b.dataset[attr];
        $$(".chip", $(sel)).forEach(function (c) { c.classList.toggle("on", c === b); });
        render(true);
      });
    }

    bindGroup("#fLevel", "level", "level");
    bindGroup("#fRegion", "region", "region");
    bindGroup("#fMajor", "major", "major");
    bindGroup("#fType", "type", "type");
    bindGroup("#fHistory", "history", "history");

    var input = $("#q"), timer;
    input.addEventListener("input", function () {
      clearTimeout(timer);
      var v = input.value.trim();
      timer = setTimeout(function () { state.q = v; render(true); }, 130);
    });

    $("#sort").addEventListener("change", function (e) { state.sort = e.target.value; render(true); });
    $("#onlyData").addEventListener("change", function (e) { state.onlyData = e.target.checked; render(true); });

    var tipBtn = $("#tipBtn");
    if (tipBtn) tipBtn.addEventListener("click", function () {
      var cb = $("#onlyData");
      cb.checked = !cb.checked;
      cb.dispatchEvent(new Event("change"));
      window.scrollTo({ top: $("#list").offsetTop - 90, behavior: "smooth" });
    });

    document.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); input.focus(); }
      if (e.key === "Escape" && document.activeElement === input) { input.value = ""; state.q = ""; render(true); input.blur(); }
    });

    render(true);
  }

  /* ================= 补充数据 ================= */
  function supplyBlock(s) {
    var mine = localOf(s.id);
    var list = mine.map(function (p, i) {
      return '<div class="sup-item"><div class="si-main"><b>' + esc(p.code) + " " + esc(p.name) + "</b>" +
        '<span class="si-meta">' + esc(p.degree) + " · " + esc(p.college || "—") + " · " +
        (p.score == null ? "复试线待补" : p.score + " 分") + "</span></div>" +
        '<button class="si-del" data-del="' + i + '" type="button">删除</button></div>';
    }).join("");

    return '<div class="section" id="supply"><details class="sup-fold">' +
      '<summary>补充这所学校的数据</summary>' +
      '<p class="sub">你在研招网或学校官网查到的信息，录进来会立刻出现在上面的表格里。数据存在这台电脑的浏览器本地，不会上传。</p>' +
      '<div class="src-links">' +
      '<a href="https://yz.chsi.com.cn/zsml/" target="_blank" rel="noopener">研招网硕士专业目录 ↗</a>' +
      '<a href="https://www.baidu.com/s?wd=' + encodeURIComponent(s.name + " 硕士研究生招生专业目录") + '" target="_blank" rel="noopener">搜索该校专业目录 ↗</a>' +
      '<a href="https://www.zhihu.com/search?type=content&q=' + encodeURIComponent(s.name + " 考研") + '" target="_blank" rel="noopener">知乎上的评价 ↗</a>' +
      "</div>" +
      (list ? '<div class="sup-list">' + list + "</div>" : "") +
      '<form id="supForm" class="sup-form">' +
      '<div class="sf-row"><label>专业代码<input name="code" placeholder="085404" required maxlength="10"></label>' +
      '<label>专业名称<input name="name" placeholder="计算机技术" required maxlength="30"></label>' +
      '<label>学位<select name="degree"><option value="专硕">专硕</option><option value="学硕">学硕</option></select></label></div>' +
      '<div class="sf-row"><label>学院<input name="college" placeholder="计算机学院" maxlength="30"></label>' +
      '<label>数学<select name="math"><option>数二</option><option>数一</option><option>不考数学</option></select></label>' +
      '<label>外语<select name="english"><option>英二</option><option>英一</option></select></label>' +
      '<label>专业课<input name="major" placeholder="408 或 816 数据结构" maxlength="20"></label></div>' +
      '<div class="sf-row"><label>复试线<input name="score" type="number" placeholder="350" min="0" max="500"></label>' +
      '<label>统考名额<input name="exam" type="number" placeholder="40" min="0"></label>' +
      '<label class="wide">备注<input name="note" placeholder="推免占比、报考限制等" maxlength="60"></label></div>' +
      '<div class="sf-actions"><button type="submit" class="btn-primary">添加到表格</button>' +
      (mine.length ? '<button type="button" id="expBtn" class="btn-ghost">导出 JSON</button>' : "") +
      (mine.length ? '<button type="button" id="clearBtn" class="btn-ghost">清空本校补充</button>' : "") +
      "</div>" +
      '<p class="sf-err" id="sfErr"></p>' +
      "</form></details></div>";
  }

  function bindSupply(s) {
    var form = $("#supForm");
    if (!form) return;

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var fd = new FormData(form);
      var code = String(fd.get("code") || "").trim();
      var name = String(fd.get("name") || "").trim();
      if (!code || !name) { $("#sfErr").textContent = "专业代码和名称必填"; return; }

      var all = loadLocal();
      (all[s.id] = all[s.id] || []).push({
        code: code,
        name: name,
        degree: fd.get("degree"),
        college: String(fd.get("college") || "").trim(),
        year: 2026,
        math: fd.get("math"),
        english: fd.get("english"),
        major: String(fd.get("major") || "—").trim() || "—",
        score: fd.get("score") ? Number(fd.get("score")) : null,
        enroll: { total: null, exempt: null, exam: fd.get("exam") ? Number(fd.get("exam")) : null },
        note: String(fd.get("note") || "").trim()
      });

      if (saveLocal(all)) location.reload();
      else $("#sfErr").textContent = "保存失败：浏览器可能禁用了本地存储（隐私模式）";
    });

    $$("[data-del]").forEach(function (b) {
      b.addEventListener("click", function () {
        var all = loadLocal();
        if (!all[s.id]) return;
        all[s.id].splice(Number(b.dataset.del), 1);
        if (!all[s.id].length) delete all[s.id];
        saveLocal(all);
        location.reload();
      });
    });

    var exp = $("#expBtn");
    if (exp) exp.addEventListener("click", function () {
      var blob = new Blob([JSON.stringify(loadLocal(), null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "kaoyan-supplement.json";
      a.click();
    });

    var clr = $("#clearBtn");
    if (clr) clr.addEventListener("click", function () {
      if (!confirm("清空这所学校的全部补充数据？")) return;
      var all = loadLocal();
      delete all[s.id];
      saveLocal(all);
      location.reload();
    });
  }

  /* ================= 详情页 ================= */
  /* 年份选择器：年份一多，胶囊就铺不下了（浙大 10 个），统一用下拉框。
     数据全量放在 data-all / data-hist 里，选中哪年就画哪年。 */
  function yearPick(years, counts, active, key, unit) {
    var total = 0;
    years.forEach(function (y) { total += Number(counts[y]) || 0; });
    /* 只有一年的时候下拉框没有意义，直接给一行文字 */
    if (years.length <= 1) {
      return '<div class="year-pick"><span class="yp-lab">年份</span>' +
        '<span class="yp-one">' + (years[0] || "—") + ' 年 · ' + total + ' ' + unit + "</span></div>";
    }
    return '<div class="year-pick">' +
      '<span class="yp-lab">年份</span>' +
      '<span class="yp-box"><select class="ypick" aria-label="选择年份" ' +
      'data-active="' + active + '" data-key="' + key + '">' +
      years.map(function (y) {
        return '<option value="' + y + '"' + (String(y) === String(active) ? " selected" : "") + '>' +
          y + ' 年 · ' + (counts[y] || 0) + ' ' + unit + '</option>';
      }).join("") +
      '</select><svg class="yp-caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 10l5 5 5-5"/></svg></span>' +
      '<span class="yp-sum">共 ' + years.length + ' 个年份 · ' + total + ' ' + unit + '</span>' +
      "</div>";
  }

  /* 官方报录比的年份切换：所有年份的数据都在 data-all 里，点哪年画哪年 */
  function bindOfficialRatio() {
    var box = document.querySelector(".oratio-all");
    if (!box) return;
    var all = [];
    try { all = JSON.parse(box.getAttribute("data-all") || "[]"); } catch (e) { return; }
    var section = box.closest(".section");
    if (!section) return;
    var pick = section.querySelector(".year-pick select");
    var table = section.querySelector("table tbody");
    if (!table) return;

    function draw(y) {
      var rows = all.filter(function (r) { return String(r.y) === String(y); })
        .sort(function (a, b) { return (b.rt || 0) - (a.rt || 0); });
      table.innerHTML = rows.map(function (r) {
        var rt = r.rt || (r.a && r.d ? (r.a / r.d).toFixed(1) + ":1" : "—");
        var hi = r.rt && Number(String(r.rt).split(":")[0]) >= 10 ? "high" : "";
        return "<tr>" +
          "<td>" + esc(String(r.y)) + "</td>" +
          "<td>" + esc(r.c || "—") + "</td>" +
          "<td>" + esc(r.n || "—") + "</td>" +
          '<td class="enroll">' + (r.a || "—") + "</td>" +
          '<td class="enroll">' + (r.d || "—") + "</td>" +
          '<td><span class="score ' + hi + '">' + esc(rt) + "</span></td>" +
          '<td class="note">' + (r.s
            ? '<a href="' + esc(r.s) + '" target="_blank" rel="noopener">研招网 ↗</a>'
            : "—") + "</td>" +
          "</tr>";
      }).join("");
    }

    draw(pick ? pick.getAttribute("data-active") : (all[0] || {}).y);
    if (pick) pick.addEventListener("change", function () { draw(pick.value); });
  }

  /* 历年拟录取人数的年份切换 */
  function bindHistoryYear() {
    var box = document.querySelector(".hist-more");
    if (!box) return;
    var all = [];
    try { all = JSON.parse(box.getAttribute("data-hist") || "[]"); } catch (e) { return; }
    var section = box.closest(".section");
    var pick = section && section.querySelector(".year-pick select");
    var table = section && section.querySelector("table tbody");
    if (!table || !pick) return;
    var hasScore = table.querySelector("tr td:nth-child(5)") !== null;

    pick.addEventListener("change", function () {
      var y = pick.value;
      var rows = all.filter(function (r) { return String(r.y) === String(y); });
      rows.sort(function (a, b) { return b.k - a.k; });
      table.innerHTML = rows.map(function (r) {
          return "<tr>" +
            "<td>" + esc(String(r.y)) + "</td>" +
            "<td>" + esc(r.c || "—") + "</td>" +
            "<td>" + esc(r.n || "—") + "</td>" +
            '<td class="enroll"><b>' + r.k + "</b> 人</td>" +
            (hasScore
              ? '<td class="enroll">' + (r.mx || "—") + "</td>" +
                '<td class="enroll">' + (r.mn || "—") + "</td>" +
                '<td class="enroll">' + (r.av || "—") + "</td>"
              : "") +
            "</tr>";
      }).join("");
    });
  }

  function initSchool() {
    var id = new URLSearchParams(location.search).get("id");
    var s = SCHOOLS.filter(function (x) { return x.id === id; })[0];

    if (!s) {
      $("#app").innerHTML = '<div class="empty" style="padding:100px 20px">没有找到这个招生单位。<br><a href="index.html" style="color:var(--brand);text-decoration:underline">返回院校库</a></div>';
      return;
    }

    document.title = s.name + " · 考研数据台";

    var tags = s.tags.filter(function (t) { return t !== s.level; })
      .map(function (t) { return '<span class="tag">' + esc(t) + "</span>"; }).join("");

    var head =
      '<div class="detail-head"><div class="wrap">' +
      '<h1>' + esc(s.name) + "<small>" + esc(loc(s)) + "</small></h1>" +
      '<div class="head-tags"><span class="tag ' + levelClass(s.level) + '">' + esc(s.level) + "</span>" + tags +
      (s.type === "院所" ? '<span class="tag">科研院所</span>' : "") + "</div>" +
      (s.intro ? '<p style="margin:0;color:var(--ink-2);font-size:13.5px;max-width:720px">' + esc(s.intro) + "</p>" : "") +
      '<div class="head-facts">' +
      '<div class="fact"><div class="k">院校代码</div><div class="v" style="font-variant-numeric:tabular-nums">' + esc(s.dwdm || "—") + "</div></div>" +
      '<div class="fact"><div class="k">主管部门</div><div class="v">' + esc(s.authority || "—") + "</div></div>" +
      '<div class="fact"><div class="k">学科评估</div><div class="v">' + esc(s.rank || "—") + "</div></div>" +
      '<div class="fact"><div class="k">研究生院</div><div class="v" style="font-size:12.5px">' +
      (s.phd && s.phd.has && s.phd.list && s.phd.list.length ? "有 · " + s.phd.list.join("、") : (s.grad ? "有" : "—")) + "</div></div>" +
      '<div class="fact"><div class="k">已收录专业</div><div class="v">' + (function () {
        var autoN = s.programs.filter(function (p) { return p.auto; }).length;
        var locN = s.programs.filter(function (p) { return p.local; }).length;
        var handN = s.programs.length - autoN - locN;
        var bits = [];
        if (autoN) bits.push("研招网 " + autoN);
        if (handN) bits.push("核对 " + handN);
        if (locN) bits.push("补充 " + locN);
        return s.programs.length + " 个" +
          (bits.length ? ' <span style="font-size:11.5px;color:var(--ink-3)">' + bits.join(" · ") + "</span>" : "");
      })() + "</div></div>" +
      "</div></div></div>";

    var body = "";

    if (s.friendly) {
      body += '<div class="section"><h2>报考友好度</h2><p class="sub">综合复试规则、初试权重、是否保护一志愿、招生名额得出的主观评分</p>' +
        '<div class="friendly' + (s.friendly.score <= 3 ? " warn" : "") + '">' +
        '<div class="fs">' + s.friendly.score + "<span>/5</span></div><ul>" +
        s.friendly.reasons.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "</ul></div></div>";
    }

    if (s.programs.length) {
      var autoN = s.programs.filter(function (p) { return p.auto; }).length;
      var hasScore = s.programs.some(function (p) { return p.score != null; });
      var tabNote = "点击表头可排序。";
      if (hasScore) tabNote += "复试线为 2026 年数据，标「待核实」表示暂未确认，不做推测。";
      if (autoN) tabNote += "标「研招网」的 " + autoN + " 条来自研招网专业目录，含考试科目、拟招生与推免，不含复试线。";
      body += '<div class="section"><h2>招生目录</h2><p class="sub">' + esc(tabNote) + "</p>" +
        '<div class="table-wrap"><table id="ptable"><thead><tr>' +
        '<th>专业代码</th><th>专业 / 学院</th><th>考试科目</th>' +
        '<th class="sortable" data-k="score">复试线 <span class="ar">↕</span></th>' +
        '<th class="sortable" data-k="exam">统考名额 <span class="ar">↕</span></th>' +
        "<th>说明</th></tr></thead><tbody id=\"pbody\"></tbody></table></div>" +
        (autoN && s.dwdm ? '<p class="more-link"><a href="https://yz.chsi.com.cn/zsml/dw.do?dwdm=' +
          encodeURIComponent(s.dwdm) + '" target="_blank" rel="noopener">在研招网查看该校完整目录 ↗</a>' +
          '<span style="color:var(--ink-4);margin-left:10px">截断的方向以官网为准</span></p>' : "") +
        "</div>";
    } else {
      body += '<div class="section"><h2>招生目录</h2><p class="sub">该校的专业目录尚未收录</p>' +
        '<div class="nodata-box">' +
        "<p><b>这份数据还没录进来。</b>" + (s.grad ? "该校设有研究生院，" : "") +
        "研招网的名录里有它，但具体专业的考试科目、复试线需要逐校整理。</p>" +
        '<p>可以去 <a href="https://yz.chsi.com.cn/sch/schoolInfo--schId-' + encodeURIComponent(s.schId) + '.dhtml" target="_blank" rel="noopener">研招网该校页面</a>' +
        " 或学校研究生院官网查当年的招生专业目录。</p></div></div>";
    }

    /* 官方入口：该校研招网的录取名单 / 报录统计栏目直达链接。
       自动抓取覆盖不到所有学校，这里给出官方入口让用户一键查权威数据。 */
    var ent = ENTRY[s.name];
    /* 每所学校都给出官方入口：抓到的栏目是加分项，抓不到时至少给研招网院校页，
       保证任何一所学校的详情页都能继续往下查，不会走到死路。 */
    body += '<div class="section"><h2>官方数据入口</h2>' +
      '<p class="sub">该校研究生招生网的原始栏目，录取名单与报录统计以这里的官方发布为准</p>' +
      '<div class="src-links">' +
      (ent && ent.links
        ? ent.links.map(function (l) {
            return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' +
              linkText(l.label, l.text) + " ↗</a>";
          }).join("")
        : "") +
      (ent && ent.home ? '<a href="' + esc(ent.home) + '" target="_blank" rel="noopener">研招网首页 ↗</a>' : "") +
      '<a href="https://yz.chsi.com.cn/sch/schoolInfo--schId-' + encodeURIComponent(s.schId) + '.dhtml" target="_blank" rel="noopener">研招网院校页 ↗</a>' +
      "</div></div>";

    /* 报录比：来自用户创作内容与报录比专题文章，标注年份与来源 */
    var myRatios = RATIOS.filter(function (r) { return r.school === s.name; });
    /* 各校研招网公布的官方报录比 / 报考录取统计（优先展示） */
    var offRows = RATIOS_OFFICIAL.filter(function (r) { return r.school === s.name; });
    var official = OFFICIAL[s.name] || [];
    var ratioHead = '<div class="section"><h2>报录比</h2>' +
      '<p class="sub">来自用户创作内容与报录比专题文章，多为往届个人统计，报考前以院校官网当年公布为准</p>';

    if (offRows.length) {
      var oy = {};
      offRows.forEach(function (r) { oy[r.year] = (oy[r.year] || 0) + 1; });
      var oYears = Object.keys(oy).sort(function (a, b) { return b - a; });
      var oLatest = oYears[0];
      // 默认展示最近一年；按报录比降序，热的排前面
      var oShown = offRows.filter(function (r) { return String(r.year) === oLatest; })
        .sort(function (a, b) { return (b.ratio || 0) - (a.ratio || 0); });
      var oOther = offRows.filter(function (r) { return String(r.year) !== oLatest; });

      /* 跨年趋势：同一专业在各年的报录比横排对比 —— 这是这批数据最有用的用法 */
      var trend = {};
      offRows.forEach(function (r) {
        if (!r.code) return;
        var k = r.code + "|" + (r.name || "");
        if (!trend[k]) trend[k] = { code: r.code, name: r.name, college: r.college, byYear: {} };
        trend[k].byYear[r.year] = r.ratio || (r.applicants && r.admitted ? r.applicants / r.admitted : 0);
      });
      var trendRows = Object.keys(trend).map(function (k) { return trend[k]; })
        .filter(function (t) { return Object.keys(t.byYear).length >= 2; })
        .sort(function (a, b) {
          return (b.byYear[oLatest] || 0) - (a.byYear[oLatest] || 0);
        });

      body += '<div class="section" style="margin-top:0"><h2>官方报录比</h2>' +
        '<p class="sub">该校研招网公布的报考录取统计，官方口径' +
        (oYears.length > 1
          ? "；点年份可切换任意一年，当前 " + oLatest + " 年"
          : "；目前只收录 " + oLatest + " 年") +
        "，同一年内按报录比从高到低排列</p>" +
        yearPick(oYears, oy, oLatest, "data-oratio-year", "条") +
        '<div class="table-wrap"><table style="min-width:640px"><thead><tr>' +
        "<th>年份</th><th>学院</th><th>专业</th><th>报考人数</th><th>录取人数</th><th>报录比</th><th>来源</th>" +
        "</tr></thead><tbody></tbody></table></div>" +
        '<div class="oratio-all" data-all="' + esc(JSON.stringify(offRows.map(function (r) {
          return { y: r.year, c: r.college || "",
                   n: (r.code ? r.code + " " : "") + (r.name || ""),
                   a: r.applicants || 0, d: r.admitted || 0, rt: r.ratio || 0,
                   s: r.source || r.url || "" };
        }))) + '"></div>' +
        (trendRows.length
          ? '<h3 class="sub-h">跨年报录比趋势</h3>' +
            '<p class="sub">同一专业在各年的报录比对比。数值越高竞争越激烈，空缺表示该校当年未公布该专业</p>' +
            '<div class="table-wrap"><table style="min-width:' + (150 + oYears.length * 62) + 'px"><thead><tr>' +
            "<th>专业</th>" + oYears.map(function (y) { return "<th>" + y + "</th>"; }).join("") +
            "</tr></thead><tbody>" +
            trendRows.slice(0, 40).map(function (t) {
              return "<tr>" +
                "<td>" + (t.code ? '<span class="code">' + esc(t.code) + "</span> " : "") + esc(t.name || "—") +
                (t.college ? ' <span style="color:var(--ink-4);font-size:11px">' + esc(t.college) + "</span>" : "") +
                "</td>" +
                oYears.map(function (y) {
                  var v = t.byYear[y];
                  if (!v) return '<td class="enroll" style="color:var(--ink-4)">—</td>';
                  var hi = v >= 10 ? "high" : "";
                  return '<td><span class="score ' + hi + '">' + v.toFixed(1) + "</span></td>";
                }).join("") +
                "</tr>";
            }).join("") + "</tbody></table></div>"
          : "") +
        "</div>";
    }

    if (myRatios.length) {
      body += ratioHead +
        '<div class="table-wrap"><table style="min-width:600px"><thead><tr>' +
        "<th>年份</th><th>专业</th><th>报考人数</th><th>录取人数</th><th>报录比</th><th>来源</th>" +
        "</tr></thead><tbody>" +
        myRatios.map(function (r) {
          var ratioTxt = r.ratio || (r.applicants && r.admitted
            ? (r.applicants / r.admitted).toFixed(1) + ":1" : "—");
          return "<tr>" +
            "<td>" + (r.year || "—") + "</td>" +
            "<td>" + esc(r.major || "—") + "</td>" +
            '<td class="enroll">' + (r.applicants || "—") + "</td>" +
            '<td class="enroll">' + (r.admitted || "—") + "</td>" +
            '<td><span class="score ' + (r.ratio && /^\\d+:1$/.test(r.ratio) && Number(r.ratio.split(":")[0]) >= 10 ? "high" : "") + '">' + esc(ratioTxt) + "</span></td>" +
            '<td class="note"><a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.source) +
            (r.confidence === "正文" ? "（正文提及）" : "") + " ↗</a></td>" +
            "</tr>";
        }).join("") + "</tbody></table>" +
        '<div class="src-links" style="margin-top:12px">' +
        (official.length
          ? official.slice(0, 3).map(function (u) {
              return '<a href="' + esc(u) + '" target="_blank" rel="noopener">院校官方报录统计页 ↗</a>';
            }).join("")
          : "") +
        '<a href="https://yz.chsi.com.cn/sch/schoolInfo--schId-' + encodeURIComponent(s.schId) +
        '.dhtml" target="_blank" rel="noopener">研招网院校页 ↗</a>' +
        "</div></div>";
    }

    /* 历年拟录取统计：来自学校研究生院公布的统考拟录取名单，按专业统计 */
    var myCodes = s.programs.map(function (p) { return p.code; });
    var hist = HISTORY.filter(function (h) { return h.school === s.name; });
    var matched = hist.filter(function (h) { return myCodes.indexOf(h.code) >= 0; });
    var histShow = matched.length ? matched : hist;
    if (histShow.length) {
      var yearSum = {};
      histShow.forEach(function (h) { yearSum[h.year] = (yearSum[h.year] || 0) + h.count; });
      var years = Object.keys(yearSum).sort(function (a, b) { return b - a; });
      var hLatest = years[0];
      // 默认只显示最近一年，按录取人数降序；其余年份点胶囊切换
      var hCur = histShow.filter(function (h) { return String(h.year) === hLatest; })
        .sort(function (a, b) { return b.count - a.count; });
      var hasScore = histShow.some(function (h) { return h.initMax; });

      // 跨年录取人数趋势：同一专业在各年实际录取了多少人
      var hTrendMap = {};
      histShow.forEach(function (h) {
        var k = h.code + "|" + (h.name || "");
        if (!hTrendMap[k]) hTrendMap[k] = { code: h.code, name: h.name, college: h.collegeName || "", byYear: {} };
        hTrendMap[k].byYear[h.year] = (hTrendMap[k].byYear[h.year] || 0) + h.count;
      });
      var hTrend = Object.keys(hTrendMap).map(function (k) { return hTrendMap[k]; })
        .filter(function (t) { return Object.keys(t.byYear).length >= 2; })
        .sort(function (a, b) { return (b.byYear[hLatest] || 0) - (a.byYear[hLatest] || 0); });

      body += '<div class="section"><h2>历年拟录取人数</h2>' +
        '<p class="sub">来自该校研究生院公布的统考硕士研究生拟录取名单，按「学院 × 专业」统计实际录取人数（不含推免）' +
        (matched.length ? "，已按本页招生目录的专业筛选" : "") +
        (years.length > 1
          ? "。点年份可看任意一年，当前 " + hLatest + " 年"
          : "。目前只有 " + hLatest + " 年") + "</p>" +
        yearPick(years, yearSum, hLatest, "data-hyear", "人") +
        '<div class="table-wrap"><table style="min-width:640px"><thead><tr>' +
        "<th>年份</th><th>学院</th><th>专业</th><th>录取人数</th>" +
        (hasScore ? "<th>最高分</th><th>最低分</th><th>平均分</th>" : "") +
        "</tr></thead><tbody>" +
        hCur.map(function (h) {
          return "<tr>" +
            "<td>" + h.year + "</td>" +
            "<td>" + esc(h.collegeName || "—") + "</td>" +
            "<td><span class=\"code\">" + esc(h.code) + "</span> " + esc(h.name) + "</td>" +
            '<td class="enroll"><b>' + h.count + "</b> 人</td>" +
            (hasScore
              ? '<td class="enroll">' + (h.initMax || "—") + "</td>" +
                '<td class="enroll">' + (h.initMin || "—") + "</td>" +
                '<td class="enroll">' + (h.initAvg || "—") + "</td>"
              : "") +
            "</tr>";
        }).join("") +
        "</tbody></table></div>" +
        '<div class="hist-more" data-hist=\'' + esc(JSON.stringify(histShow.map(function (h) {
          return { y: h.year, c: h.collegeName || "", n: (h.code ? h.code + " " : "") + (h.name || ""),
                   k: h.count, mx: h.initMax || 0, mn: h.initMin || 0, av: h.initAvg || 0 };
        }))) + "'></div>" +
        (hTrend.length
          ? '<h3 class="sub-h">跨年录取人数趋势</h3>' +
            '<p class="sub">同一专业在各年实际录取的人数。人数突然变少，往往是当年缩招或专业改名；' +
            '连续走高说明扩招。空缺表示该校当年未公布该专业</p>' +
            '<div class="table-wrap"><table style="min-width:' + (150 + years.length * 62) + 'px"><thead><tr>' +
            "<th>专业</th>" + years.map(function (y) { return "<th>" + y + "</th>"; }).join("") +
            "</tr></thead><tbody>" +
            hTrend.slice(0, 40).map(function (t) {
              return "<tr>" +
                "<td>" + (t.code ? '<span class="code">' + esc(t.code) + "</span> " : "") + esc(t.name || "—") +
                (t.college ? ' <span style="color:var(--ink-4);font-size:11px">' + esc(t.college) + "</span>" : "") +
                "</td>" +
                years.map(function (y) {
                  var v = t.byYear[y];
                  if (v == null) return '<td class="enroll" style="color:var(--ink-4)">—</td>';
                  return '<td class="enroll"><b>' + v + "</b></td>";
                }).join("") +
                "</tr>";
            }).join("") + "</tbody></table></div>"
          : "") +
        "</div>";
    } else {
      /* 同上：没有名单数据时也给出版面与解释，保证所有院校的详情页结构一致。
         同时把「计划招生」摆出来 —— 这是每所学校都有的官方数字，
         至少能和「实际录取」形成对照，而不是留一片空白。 */
      var entH = (typeof ENTRY !== "undefined" && ENTRY[s.name]) || null;
      /* 研招网通常只给「拟招生人数」（=统考名额），推免另计。
         推免合计为 0 时说明该校没公布推免拆分，此时不能写「含推免」。 */
      var planSum = 0, examSum = 0, exemptSum = 0, planHas = false, examHas = false;
      (s.programs || []).forEach(function (p) {
        if (!p.enroll) return;
        if (p.enroll.total) { planSum += p.enroll.total; planHas = true; }
        if (p.enroll.exam) { examSum += p.enroll.exam; examHas = true; }
        if (p.enroll.exempt) exemptSum += p.enroll.exempt;
      });
      var showPlan = planHas && exemptSum > 0;
      var hasPlanNumbers = showPlan || examHas;
      var entLinks = (entH && entH.links ? entH.links.slice(0, 3).map(function (l) {
        return '<a href="' + esc(l.url) + '" target="_blank" rel="noopener">' +
          linkText(l.label, l.text) + " ↗</a>";
      }).join("") : "") +
        (entH && entH.home ? '<a href="' + esc(entH.home) + '" target="_blank" rel="noopener">研招网首页 ↗</a>' : "");

      /* 没有拟录取名单就不硬撑一个「历年数据」区块：
         有招生计划数的，换成一个只有真实数字的「招生规模」；
         连计划数都没有的，只留官方入口链接，不写任何「暂无数据」的说明。 */
      if (hasPlanNumbers) {
        body += '<div class="section"><h2>招生规模</h2>' +
          '<p class="sub">来自研招网专业目录的拟招生人数，与实际录取人数无关</p>' +
          '<div class="year-sum" style="margin:0 0 12px">' +
          "<span><b>" + s.programs.length + "</b> 个专业已收录</span>" +
          (showPlan ? "<span><b>" + planSum + "</b> 人计划招生（含推免）</span>" : "") +
          (examHas ? "<span><b>" + examSum + "</b> 人统考名额</span>" : "") +
          "</div></div>";
      } else if (entLinks) {
        body += '<div class="section"><h2>官方入口</h2>' +
          '<div class="src-links" style="margin-top:2px">' + entLinks + "</div></div>";
      }
    }

    /* 经验帖：本校有收录就列卡片，没有就给直达检索入口 */
    var mine = POSTS.filter(function (p) { return p.school === s.name; });
    var kw = s.name + " 考研";
    if (mine.length) {
      body += '<div class="section"><h2>学长学姐怎么说</h2>' +
        '<p class="sub">已收录 ' + mine.length + " 篇提到该校的经验帖，摘要为二次提炼，正文见原文</p>" +
        '<div class="post-list compact">' + mine.map(postCard).join("") + "</div>" +
        '<p class="more-link"><a href="posts.html?q=' + encodeURIComponent(s.name) + '">看全部经验帖 →</a></p></div>';
    }
    /* 没有收录经验帖时不再渲染空区块 —— 一排「去外站搜」的链接算不上内容 */


    body += supplyBlock(s);

    var peers = SCHOOLS.filter(function (x) { return x.id !== s.id && x.level === s.level; })
      .sort(function (a, b) {
        var ap = a.programs.length ? 0 : 1, bp = b.programs.length ? 0 : 1;
        if (ap !== bp) return ap - bp;
        return (a.dwdm || "99999").localeCompare(b.dwdm || "99999");
      }).slice(0, 3);

    if (peers.length) {
      body += '<div class="section"><h2>同层次院校</h2><p class="sub">同为 ' + esc(s.level) + "，优先列出已收录专业的</p>" +
        '<div class="list" id="peers">' + peers.map(function (p) {
          var ms = minScore(p);
          return '<a class="card" href="school.html?id=' + encodeURIComponent(p.id) + '">' +
            '<div class="card-top"><div><div class="card-name">' + esc(p.name) + "<small>" + esc(loc(p)) + "</small></div>" +
            '<div class="card-meta"><span class="tag ' + levelClass(p.level) + '">' + esc(p.level) + "</span>" +
            (ms != null ? '<span class="tag">最低 ' + ms + " 分</span>" : "") +
            "</div></div></div></a>";
        }).join("") + "</div></div>";
    }

    $("#app").innerHTML = head + '<div class="wrap">' + body + "</div>";

    bindSupply(s);
    bindOfficialRatio();
    bindHistoryYear();

    if (s.programs.length) {
      var rows = s.programs.slice(), sortKey = null, sortDir = 1;

      function renderRows() {
        var list = rows.slice();
        if (sortKey === "score") {
          list.sort(function (a, b) { return ((a.score == null ? 9999 : a.score) - (b.score == null ? 9999 : b.score)) * sortDir; });
        } else if (sortKey === "exam") {
          list.sort(function (a, b) {
            var x = a.enroll.exam == null ? 9999 : a.enroll.exam;
            var y = b.enroll.exam == null ? 9999 : b.enroll.exam;
            return (x - y) * sortDir;
          });
        }

        $("#pbody").innerHTML = list.map(function (p) {
          var enrollTxt = p.enroll.exam != null
            ? "<b>" + p.enroll.exam + "</b> 人"
            : (p.enroll.total != null ? "总 " + p.enroll.total + " 人" : "—");
          var subTxt = "";
          if (p.enroll.exempt != null && p.enroll.total != null) {
            subTxt = '<div class="enroll" style="color:var(--ink-4)">推免 ' + p.enroll.exempt + "</div>";
          }
          return "<tr>" +
            '<td><span class="code">' + esc(p.code) + "</span></td>" +
            '<td><div class="pname">' + esc(p.name) + '<span class="deg ' + esc(p.degree) + '">' + esc(p.degree) + "</span>" +
            (p.local ? '<span class="deg local">补充</span>' : "") +
            (p.auto ? '<span class="deg auto">研招网</span>' : "") + "</div>" +
            '<div class="college">' + esc(p.college) + "</div></td>" +
            '<td class="exam"><b>' + esc(p.math) + "</b> · " + esc(p.english) + "<br>" + esc(p.major) + "</td>" +
            '<td><span class="score ' + scoreClass(p.score) + '">' + (p.score == null ? "待核实" : p.score) + "</span></td>" +
            '<td class="enroll">' + enrollTxt + subTxt + "</td>" +
            '<td class="note">' + esc(p.note || "—") + "</td></tr>";
        }).join("");
      }

      $$("#ptable th.sortable").forEach(function (th) {
        th.addEventListener("click", function () {
          var k = th.dataset.k;
          if (sortKey === k) sortDir = -sortDir; else { sortKey = k; sortDir = 1; }
          $$("#ptable th.sortable").forEach(function (t) { t.classList.toggle("on", t === th); });
          renderRows();
        });
      });
      renderRows();
    }
  }

  /* ================= 科目页 ================= */
  function initSubjects() {
    function stars(n) {
      var s = "";
      for (var i = 1; i <= 5; i++) s += '<span' + (i > n ? ' class="off"' : "") + ">★</span>";
      return s;
    }

    $("#subjGrid").innerHTML = SUBJ.subjects.map(function (x) {
      return '<div class="subj">' +
        '<div class="subj-top"><h3>' + esc(x.name) + '</h3><span class="type' + (x.type === "统考" ? " t" : "") + '">' + esc(x.type) + "</span></div>" +
        '<div class="diff"><span class="stars">' + stars(x.difficulty) + "</span><span>难度 " + x.difficulty + "/5</span>" +
        '<span style="margin-left:auto">' + esc(x.hours) + "</span></div>" +
        "<p>" + esc(x.desc) + "</p>" +
        '<div class="parts">' + x.parts.map(function (p) { return "<span>" + esc(p) + "</span>"; }).join("") + "</div>" +
        '<div class="kv"><div><b>适合</b><span>' + esc(x.fit) + "</span></div>" +
        "<div><b>谨慎</b><span>" + esc(x.avoid) + "</span></div></div>" +
        "</div>";
    }).join("");

    $("#mathTable").innerHTML = SUBJ.math.map(function (m) {
      return "<tr><td><b>" + esc(m.name) + "</b></td><td>" + esc(m.scope) + '</td><td class="note" style="max-width:none">' +
        esc(m.extra) + '</td><td class="enroll">' + esc(m.hours) + '</td><td class="note" style="max-width:none">' + esc(m.note) + "</td></tr>";
    }).join("");

    $("#engList").innerHTML = SUBJ.english.map(function (e) {
      return '<div class="mini" style="padding:12px 14px"><div class="k" style="font-size:13px;color:var(--ink);font-weight:550">' +
        esc(e.name) + '</div><div style="font-size:12.5px;color:var(--ink-2);margin-top:3px">' + esc(e.note) + "</div></div>";
    }).join("");
  }

  /* ================= 经验帖 ================= */
  var SRC_CLASS = {
    "知乎": "s-zh", "贴吧": "s-tb", "小红书": "s-xhs", "公众号": "s-wx",
    "B站": "s-bili", "学校官网": "s-edu", "个人博客": "s-blog", "考研网站": "s-site"
  };

  function postCard(p) {
    var sid = SID[p.school];
    var school = !p.school ? "" :
      sid ? '<a class="p-school" href="school.html?id=' + encodeURIComponent(sid) + '">' + esc(p.school) + "</a>"
          : '<span class="p-school">' + esc(p.school) + "</span>";

    var major = p.major ? esc(p.major) + (p.degree ? "（" + esc(p.degree) + "）" : "") : "";
    var tail = [];
    if (p.year) tail.push(p.year + " 年");
    if (p.score) tail.push('<b class="sc">' + p.score + "</b> 分");

    var meta = [school, major].filter(Boolean).join('<span class="sep">·</span>');
    if (tail.length) meta += (meta ? '<span class="sep">·</span>' : "") + tail.join('<span class="sep">/</span>');

    var points = (p.points || []).map(function (t) { return "<li>" + esc(t) + "</li>"; }).join("");
    var tags = (p.tags || []).map(function (t) {
      return '<span class="tag tap" data-tag="' + esc(t) + '">' + esc(t) + "</span>";
    }).join("");
    var by = [p.outlet, p.author].filter(Boolean).join(" · ");

    var rt = RATIO_BY_URL[p.url];
    var ratioLine = "";
    if (rt) {
      var bits = [];
      if (rt.applicants) bits.push("报考 " + rt.applicants + " 人");
      if (rt.admitted) bits.push("录取 " + rt.admitted + " 人");
      if (rt.ratio) bits.push("报录比 " + rt.ratio);
      if (rt.year) bits.push(rt.year + " 年");
      ratioLine = '<div class="p-ratio"><span class="tag bl">报录比</span>' +
        esc(bits.join(" · ")) + (rt.major ? '<span class="p-rmajor">' + esc(rt.major) + "</span>" : "") + "</div>";
    }

    var accessNote = p.access === "index"
      ? '<span class="p-access" title="原平台正文需登录，站内只保留搜索摘要与原文链接">仅摘要</span>' : "";

    return '<article class="post">' +
      '<div class="post-h">' +
        '<span class="src ' + (SRC_CLASS[p.source] || "s-site") + '">' + esc(p.source) + "</span>" +
        '<h3><a href="' + esc(p.url) + '" target="_blank" rel="noopener">' + esc(p.title) + "</a></h3>" +
      "</div>" +
      (meta ? '<div class="post-meta">' + meta + "</div>" : "") +
      (p.undergrad ? '<div class="post-bg">本科：' + esc(p.undergrad) + "</div>" : "") +
      '<p class="post-ex">' + esc(p.excerpt || "") + "</p>" +
      (points ? '<ul class="p-points">' + points + "</ul>" : "") +
      ratioLine +
      '<div class="post-f"><div class="p-tags">' + tags + "</div>" +
        (by ? '<span class="p-by">' + esc(by) + "</span>" : "") + accessNote +
        '<a class="p-read" href="' + esc(p.url) + '" target="_blank" rel="noopener">原文 ↗</a>' +
      "</div></article>";
  }

  function initPosts() {
    var state = { q: "", source: "全部", tag: "全部", sort: "year" };
    var preset = new URLSearchParams(location.search).get("q");
    var presetTag = new URLSearchParams(location.search).get("tag");

    var srcCount = {};
    var tagCount = {};
    var schoolSet = {};
    POSTS.forEach(function (p) {
      srcCount[p.source] = (srcCount[p.source] || 0) + 1;
      if (p.school) schoolSet[p.school] = 1;
      (p.tags || []).forEach(function (t) { tagCount[t] = (tagCount[t] || 0) + 1; });
    });

    var allSources = POST_META.sources.map(function (x) { return x.key; });
    Object.keys(srcCount).forEach(function (k) { if (allSources.indexOf(k) < 0) allSources.push(k); });

    if ($("#statPosts")) $("#statPosts").textContent = POSTS.length;
    if ($("#statSchools")) $("#statSchools").textContent = Object.keys(schoolSet).length;
    if ($("#statSrc")) $("#statSrc").textContent = Object.keys(srcCount).length;

    $("#fSource").innerHTML = ["全部"].concat(allSources).map(function (k) {
      var n = k === "全部" ? POSTS.length : (srcCount[k] || 0);
      return '<button class="chip' + (k === "全部" ? " on" : "") + (n ? "" : " zero") + '" data-source="' + esc(k) + '">' +
        esc(k) + '<span class="n">' + n + "</span></button>";
    }).join("");

    var topTags = Object.keys(tagCount).sort(function (a, b) {
      return tagCount[b] - tagCount[a] || a.localeCompare(b, "zh");
    }).slice(0, 12);

    $("#fTag").innerHTML = ["全部"].concat(topTags).map(function (k) {
      return '<button class="chip' + (k === "全部" ? " on" : "") + '" data-tag="' + esc(k) + '">' + esc(k) +
        (k === "全部" ? "" : '<span class="n">' + tagCount[k] + "</span>") + "</button>";
    }).join("");

    function filtered() {
      var q = state.q.toLowerCase();
      var list = POSTS.filter(function (p) {
        if (state.source !== "全部" && p.source !== state.source) return false;
        if (state.tag !== "全部" && (p.tags || []).indexOf(state.tag) < 0) return false;
        if (!q) return true;
        return [p.title, p.school, p.major, p.code, p.outlet, p.author, p.undergrad, p.excerpt,
          (p.tags || []).join(" "), (p.points || []).join(" ")].join(" ").toLowerCase().indexOf(q) >= 0;
      });

      if (state.sort === "score") {
        list.sort(function (a, b) { return (b.score || 0) - (a.score || 0); });
      } else if (state.sort === "school") {
        list.sort(function (a, b) { return (a.school || "zzz").localeCompare(b.school || "zzz", "zh"); });
      } else {
        list.sort(function (a, b) { return (b.year || 0) - (a.year || 0) || (b.score || 0) - (a.score || 0); });
      }
      return list;
    }

    function platformPanel(keyword) {
      var kw = keyword || "物联网工程 考研 择校";
      var e = encodeURIComponent(kw);
      var links = [
        { k: "知乎", c: "s-zh", d: "问题与专栏回答，搜索「" + kw + "」", u: "https://www.zhihu.com/search?type=content&q=" + e },
        { k: "贴吧", c: "s-tb", d: "按吧内主题帖检索，如「考研吧」", u: "https://tieba.baidu.com/f/search/res?ie=utf-8&qw=" + e },
        { k: "小红书", c: "s-xhs", d: "图文笔记，择校与备考向内容多", u: "https://www.xiaohongshu.com/search_result?keyword=" + e }
      ];
      return '<div class="plat-wrap">' + links.map(function (x) {
        return '<a class="plat" href="' + x.u + '" target="_blank" rel="noopener">' +
          '<div class="plat-h"><span class="src ' + x.c + '">' + x.k + "</span><span class=\"plat-go\">↗</span></div>" +
          '<div class="plat-d">' + esc(x.d) + "</div>" +
          '<div class="plat-n">需登录后阅读，站内不镜像正文</div></a>';
      }).join("") +
        '<a class="plat plat-collect" href="tools/collect.html">' +
        '<div class="plat-h"><span class="src s-blog">采集器</span><span class="plat-go">→</span></div>' +
        '<div class="plat-d">把已登录页面上的帖子收进本站</div>' +
        '<div class="plat-n">复制标题 + 摘要 + 链接，导出后并入数据</div></a>' +
        "</div>";
    }

    function render() {
      var list = filtered();
      $("#pCount").textContent = list.length;

      if (!list.length) {
        var zeroSrc = state.source !== "全部" && !srcCount[state.source];
        $("#postList").innerHTML = zeroSrc
          ? '<div class="empty">' + esc(state.source) + " 的正文需要登录才能加载，站内暂无收录。<br>" +
            "用下面的入口去原平台搜，看到合适的可以用采集器收进来。</div>"
          : '<div class="empty">没有匹配的经验帖。<br>换个关键词，或点「全部」清除筛选。</div>';
      } else {
        $("#postList").innerHTML = list.map(postCard).join("");
      }

      if ($("#platformPanel")) {
        $("#platformPanel").innerHTML =
          '<h2>知乎 / 贴吧 / 小红书：直接去原平台搜</h2>' +
          '<p class="sub">这三个平台的正文在登录态下才加载，服务端请求会被拦（403 / 跳验证）。站内只做入口，不做镜像。</p>' +
          platformPanel($("#pq").value.trim() || (state.q ? state.q : ""));
      }
    }

    function bindChips(sel, key) {
      $(sel).addEventListener("click", function (e) {
        var b = e.target.closest("[data-" + key + "]");
        if (!b) return;
        state[key] = b.dataset[key];
        $$(".chip", $(sel)).forEach(function (c) { c.classList.toggle("on", c === b); });
        render();
      });
    }
    bindChips("#fSource", "source");
    bindChips("#fTag", "tag");

    /* 帖子卡片里的标签也能点，点了同步上方标签筛选 */
    $("#postList").addEventListener("click", function (e) {
      var t = e.target.closest("[data-tag]");
      if (!t) return;
      state.tag = t.dataset.tag;
      $$("#fTag .chip").forEach(function (c) { c.classList.toggle("on", c.dataset.tag === state.tag); });
      render();
      window.scrollTo({ top: $("#postList").offsetTop - 120, behavior: "smooth" });
    });

    var input = $("#pq"), timer;
    if (preset) { state.q = preset; input.value = preset; }
    if (presetTag) {
      state.tag = presetTag;
      $$("#fTag .chip").forEach(function (c) { c.classList.toggle("on", c.dataset.tag === presetTag); });
    }
    input.addEventListener("input", function () {
      clearTimeout(timer);
      timer = setTimeout(function () { state.q = input.value.trim(); render(); }, 140);
    });

    $("#pSort").addEventListener("change", function (e) { state.sort = e.target.value; render(); });

    document.addEventListener("keydown", function (e) {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); input.focus(); }
    });

    render();

    /* 支持 posts.html#platformPanel 这类深链接：内容渲染完再滚，否则锚点落空 */
    if (location.hash) {
      var target = document.getElementById(location.hash.slice(1));
      if (target) setTimeout(function () { target.scrollIntoView({ block: "start" }); }, 60);
    }
  }

  /* 搜索框右侧的放大镜：点它聚焦输入框（⌘K 仍然是快捷键，只是不再显示徽标） */
  document.addEventListener("click", function (e) {
    var btn = e.target.closest && e.target.closest(".search-go");
    if (!btn) return;
    var box = btn.closest(".search-box");
    var inp = box && box.querySelector("input");
    if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
  });

  var page = document.body.dataset.page;
  if (page === "index") initIndex();
  else if (page === "school") initSchool();
  else if (page === "subject") initSubjects();
  else if (page === "posts") initPosts();
})();
