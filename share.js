/*!
 * 명세 — 결과 공유(Web Share API) + 판정 이미지 카드(PNG) 저장
 * 계산 엔진(calc.js)에는 손대지 않고, 화면에 이미 그려진 판정 카드(.verdict)를 읽어
 * 브라우저 기본 공유 시트로 넘기거나 <canvas>로 한 장짜리 리포트를 그립니다.
 * 외부 라이브러리·CDN·서버 없이 동작합니다.
 */
(function () {
  "use strict";

  var BRAND = "명세";
  var SITE = "myeongse.kr";
  /* 공유 링크 표식 — 공유·복사로 나가는 주소에만 붙입니다.
     <link rel="canonical">과 og:url은 그대로 두어 검색 색인에 영향이 없게 합니다. */
  var SHARE_V = "2";
  var FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';

  var CARD_W = 1200;
  var CARD_H = 800;
  var SCALE = 2;

  var SERIF = '"Gowun Batang", "Nanum Myeongjo", "Noto Serif KR", Batang, "바탕", "AppleMyungjo", serif';

  /* 낙관 明 — 사이트 파비콘·머리 낙관과 같은 글리프(64 칸 기준) */
  var MING = "M44.8 17.2V25H34.7V17.2ZM32.1 16V28.6C32.1 36.8 30.8 43.7 23.7 49.1L24.2 49.6C30.7 46 33.2 40.8 34.1 35.4H44.8V45.4C44.8 46.1 44.5 46.3 43.7 46.3C42.7 46.3 37.8 46 37.8 46V46.6C39.9 46.9 41.1 47.2 41.8 47.6C42.4 48 42.7 48.7 42.8 49.5C46.8 49.1 47.3 47.7 47.3 45.7V17.7C48.1 17.5 48.7 17.2 49 16.9L45.7 14.4L44.4 16H35.1L32.1 14.7ZM44.8 26.2V34.3H34.3C34.6 32.4 34.7 30.5 34.7 28.6V26.2ZM17.5 17.8H24.9V26.7H17.5ZM15 16.7V42.8H15.4C16.7 42.8 17.5 42.1 17.5 41.9V38.1H24.9V41.2H25.2C26.1 41.2 27.3 40.6 27.3 40.3V18.4C28.1 18.2 28.8 17.8 29 17.5L25.9 15.1L24.5 16.7H17.9L15 15.5ZM17.5 27.8H24.9V36.9H17.5Z";

  var COLORS = {
    bg1: "#f5ecd8", bg2: "#efe4c9", bg3: "#e9dcbf",
    brand: "#8f2b20", brandDark: "#6f2118",
    ink: "#241d17", ink2: "#3a3026", body: "#4a3b27",
    muted: "#8a7550", muted2: "#6d5b45", line: "#ddcca8",
    green: "#2f6247", red: "#9b2920", amber: "#8a5f14", mint: "#a87928",
    seal: "#9b2920", sealDeep: "#7c2118", sealInk: "#fdf1d8",
    gold: "#a87928", card: "#fdf8ea", track: "#e7dcc0", trackLine: "#d3c19c"
  };

  /* ---------------- 토스트 (각 페이지의 .m-toast 공유) ---------------- */
  function toast(msg) {
    var t = document.getElementById("mToast");
    if (!t) {
      t = document.createElement("div");
      t.id = "mToast";
      t.className = "m-toast";
      t.setAttribute("role", "status");
      t.setAttribute("aria-live", "polite");
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add("is-on");
    clearTimeout(t._hide);
    t._hide = setTimeout(function () { t.classList.remove("is-on"); }, 3200);
  }

  /* ---------------- 공유 ---------------- */
  function canonUrl() {
    var link = document.querySelector('link[rel="canonical"]');
    if (link && link.href) return link.href;
    return location.origin + location.pathname;
  }

  /* 주소에 v=2를 한 번만 붙입니다. 이미 v가 있으면 값만 2로 바꾸고,
     다른 쿼리·해시는 그대로 둡니다. */
  function withVersion(url) {
    if (!url) return url;

    var hash = "";
    var h = String(url).indexOf("#");
    if (h >= 0) { hash = String(url).slice(h); url = String(url).slice(0, h); }

    var q = String(url).indexOf("?");
    var base = q >= 0 ? String(url).slice(0, q) : String(url);
    var parts = q >= 0 ? String(url).slice(q + 1).split("&") : [];
    var out = [];
    var placed = false;

    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) continue;
      var key = p.split("=")[0];
      if (key === "v") {
        if (!placed) { out.push("v=" + SHARE_V); placed = true; }
        continue;
      }
      out.push(p);
    }
    if (!placed) out.unshift("v=" + SHARE_V);

    return base + "?" + out.join("&") + hash;
  }

  /* 공유 주소 — canonical을 기준으로 하되 v=2를 붙입니다. */
  function shareUrl() {
    return withVersion(canonUrl());
  }

  /* 복사할 글 안의 명세 주소에도 같은 표식을 붙입니다(방서 복사 등).
     다른 사이트 주소는 건드리지 않습니다. */
  function versionedText(text) {
    return String(text == null ? "" : text)
      .replace(/(https?:\/\/(?:www\.)?myeongse\.kr(?:\/[^\s<>"'()]*)?)/g, function (m) {
        return withVersion(m);
      });
  }

  function buildPayload(summary) {
    var lines = String(summary || "").split("\n");
    var title = BRAND + " — 세금·보험료 계산기";
    if (lines.length && lines[0].trim()) {
      title = lines[0].replace(/^\[명세\]\s*/, "").trim() || title;
      lines = lines.slice(1);
    }
    var body = lines.filter(function (l) { return l.indexOf("직접 계산:") !== 0; }).join("\n").trim();
    return { title: title, text: body, url: shareUrl() };
  }

  function copyToClipboard(text, cb) {
    function fallback() {
      try {
        var ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.top = "-1000px";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand("copy");
        document.body.removeChild(ta);
        cb(!!ok);
      } catch (e) { cb(false); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { cb(true); }, fallback);
    } else fallback();
  }

  function copyFallback(summary, note) {
    copyToClipboard(versionedText(summary), function (ok) {
      toast(ok ? (note || "이 브라우저에는 소문낼 창이 없어 결과 요약을 복사했소. 톡방에 붙여 보시오.")
        : "붓이 막혔소. 화면의 요약을 길게 눌러 복사해 주세요.");
    });
  }

  function share(summary) {
    var payload = buildPayload(summary);
    if (navigator.share) {
      var p;
      try { p = navigator.share(payload); } catch (e) { p = null; }
      if (p && typeof p.then === "function") {
        p.then(null, function (err) {
          if (err && err.name === "AbortError") return;   // 사용자가 공유창을 닫은 경우
          copyFallback(summary);
        });
        return;
      }
    }
    copyFallback(summary);
  }

  /* ---------------- 판정 카드 읽기 (화면 DOM → 그릴 데이터) ---------------- */
  function txt(el) {
    return el ? String(el.textContent).replace(/\s+/g, " ").trim() : "";
  }
  function pick(sel, root) { return root ? root.querySelector(sel) : null; }
  function widthPct(el) {
    if (!el || !el.style) return 0;
    var w = parseFloat(String(el.style.width).replace("%", ""));
    return isNaN(w) ? 0 : Math.max(0, Math.min(100, w));
  }

  function readCard(btn) {
    var root = btn && btn.closest ? btn.closest(".verdict") : null;
    if (!root) root = pick("#results .verdict") || pick(".verdict");
    if (!root) return null;

    var amountEl = pick(".verdict-amount", root);
    var data = {
      pill: txt(pick(".verdict-pill", root)) || "판정 리포트",
      stamp: txt(pick(".verdict-stamp", root)),
      label: txt(pick(".verdict-label", root)),
      amount: txt(amountEl),
      tone: "ink",
      sentence: txt(pick(".verdict-line", root)),
      meta: [],
      bars: [],
      kind: "none",
      mood: null
    };
    if (amountEl) {
      var cl = amountEl.className || "";
      if (/\bpos\b/.test(cl)) data.tone = "good";
      else if (/\bneg\b/.test(cl)) data.tone = "bad";
      else if (/warn-ink/.test(cl)) data.tone = "warn";
    }

    var metas = root.querySelectorAll(".verdict-meta > *");
    for (var i = 0; i < metas.length; i++) data.meta.push(txt(metas[i]));

    var rows = root.querySelectorAll(".verdict-bars .vbar-row");
    for (var j = 0; j < rows.length; j++) {
      var r = rows[j];
      data.bars.push({
        name: txt(pick(".vbar-name", r)),
        value: txt(pick(".vbar-val", r)),
        pct: widthPct(pick(".vbar-fill", r)),
        best: /\bis-best\b/.test(r.className || ""),
        neg: /\bneg\b/.test((pick(".vbar-fill", r) || {}).className || "")
      });
    }
    if (data.bars.length) data.kind = "bars";

    if (!data.bars.length) {
      var gauges = root.querySelectorAll(".gauge");
      for (var k = 0; k < gauges.length; k++) {
        var g = gauges[k];
        var top = pick(".gauge-top", g);
        var name = top ? txt(top.querySelector("span")) : "";
        var val = top ? txt(top.querySelector("b")) : "";
        var fill = pick(".gauge-fill", g);
        var fcl = fill ? fill.className || "" : "";
        data.bars.push({
          name: name,
          value: val,
          pct: widthPct(fill),
          best: false,
          gauge: true,
          neg: /\bbad\b/.test(fcl),
          warn: /\bwarn\b/.test(fcl)
        });
      }
      if (data.bars.length) data.kind = "bars";
    }

    if (!data.bars.length) {
      var stack = pick(".stack", root);
      if (stack) {
        data.kind = "stack";
        var segs = stack.querySelectorAll("i");
        data.stack = [];
        for (var s = 0; s < segs.length; s++) {
          var sc = segs[s].className || "";
          data.stack.push({ pct: widthPct(segs[s]), kind: /s-tax/.test(sc) ? "tax" : "net" });
        }
        var legend = root.querySelectorAll(".stack-legend > span");
        data.legend = [];
        for (var L = 0; L < legend.length; L++) data.legend.push(txt(legend[L]));
      }
    }

    /* 조선 계급 캐릭터 리액션 (mood.js) */
    var moodEl = pick(".mood", root);
    if (moodEl) {
      var tagEl = pick(".mood-tag", moodEl);
      var nameEl = tagEl ? tagEl.querySelector("b") : null;
      var nameTxt = nameEl ? txt(nameEl).replace(/^[·ㆍ]\s*/, "") : "";
      var whoTxt = tagEl ? txt(tagEl).replace(nameTxt, "").replace(/[·ㆍ]\s*$/, "").trim() : "";
      data.mood = {
        key: moodEl.getAttribute("data-mood") || "meh",
        label: (whoTxt || "김명세") + (nameTxt ? " · " + nameTxt : ""),
        quote: txt(pick(".mood-quote", moodEl))
      };
    }

    return data;
  }

  /* ---------------- 그리기 도우미 ---------------- */
  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  function font(ctx, size, weight) {
    ctx.font = (weight || 700) + " " + size + "px " + FONT;
  }
  function tracking(ctx, px) {
    if ("letterSpacing" in ctx) ctx.letterSpacing = px + "px";
  }
  function text(ctx, str, x, y, size, weight, color, align) {
    font(ctx, size, weight);
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(str, x, y);
  }
  function textS(ctx, str, x, y, size, weight, color, align) {
    ctx.font = (weight || 700) + " " + size + "px " + SERIF;
    ctx.fillStyle = color;
    ctx.textAlign = align || "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText(str, x, y);
  }

  /* 문자 단위 줄바꿈 (한글은 띄어쓰기 단위로 끊고, 한 단어가 넘치면 글자로 끊습니다) */
  function wrap(ctx, str, maxW, maxLines) {
    var words = String(str).split(/\s+/).filter(Boolean);
    var lines = [];
    var cur = "";
    function flush() { if (cur) { lines.push(cur); cur = ""; } }

    for (var i = 0; i < words.length; i++) {
      var w = words[i];
      var test = cur ? cur + " " + w : w;
      if (ctx.measureText(test).width <= maxW) { cur = test; continue; }
      if (cur) { flush(); }
      if (ctx.measureText(w).width <= maxW) { cur = w; continue; }
      /* 한 단어가 폭을 넘음 → 글자 단위로 */
      var piece = "";
      for (var c = 0; c < w.length; c++) {
        var t2 = piece + w.charAt(c);
        if (ctx.measureText(t2).width > maxW && piece) { lines.push(piece); piece = w.charAt(c); }
        else piece = t2;
      }
      cur = piece;
    }
    flush();

    if (lines.length > maxLines) {
      lines = lines.slice(0, maxLines);
      var last = lines[maxLines - 1];
      while (last.length > 1 && ctx.measureText(last + "…").width > maxW) last = last.slice(0, -1);
      lines[maxLines - 1] = last.replace(/[\s,·]+$/, "") + "…";
    }
    return lines;
  }

  function fitSize(ctx, str, maxW, start, weight, min) {
    var size = start;
    while (size > (min || 40)) {
      font(ctx, size, weight);
      if (ctx.measureText(str).width <= maxW) break;
      size -= 2;
    }
    return size;
  }

  /* 낙관 — 붉은 도장 + 흰 明 */
  function drawSeal(ctx, x, y, size) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 64, size / 64);
    roundRect(ctx, 2, 2, 60, 60, 8);
    ctx.fillStyle = COLORS.seal;
    ctx.fill();
    roundRect(ctx, 6.5, 6.5, 51, 51, 5);
    ctx.strokeStyle = "rgba(246,227,189,.55)";
    ctx.lineWidth = 2;
    ctx.stroke();
    if (typeof Path2D !== "undefined") {
      ctx.fillStyle = COLORS.sealInk;
      ctx.fill(new Path2D(MING));
    } else {
      textS(ctx, "明", 32, 45, 34, 700, COLORS.sealInk, "center");
    }
    ctx.restore();
  }

  function drawBackground(ctx) {
    var g = ctx.createLinearGradient(0, 0, CARD_W * 0.35, CARD_H);
    g.addColorStop(0, COLORS.bg1);
    g.addColorStop(0.55, COLORS.bg2);
    g.addColorStop(1, COLORS.bg3);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    var warm = ctx.createRadialGradient(CARD_W * 0.5, -120, 0, CARD_W * 0.5, -120, 860);
    warm.addColorStop(0, "rgba(255,252,242,.85)");
    warm.addColorStop(1, "rgba(255,252,242,0)");
    ctx.fillStyle = warm;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    var shade = ctx.createRadialGradient(CARD_W * 1.02, CARD_H * 1.06, 0, CARD_W * 1.02, CARD_H * 1.06, 900);
    shade.addColorStop(0, "rgba(138,103,56,.20)");
    shade.addColorStop(1, "rgba(138,103,56,0)");
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    /* 한지 결 — 결정적 난수로 점·섬유 */
    var seed = 20261211;
    function rnd() { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }
    for (var i = 0; i < 1500; i++) {
      ctx.fillStyle = "rgba(92,66,30," + (0.02 + rnd() * 0.05).toFixed(3) + ")";
      ctx.fillRect(rnd() * CARD_W, rnd() * CARD_H, 1 + rnd() * 2.6, 0.7 + rnd() * 1.2);
    }
    for (var f = 0; f < 150; f++) {
      var fx = rnd() * CARD_W, fy = rnd() * CARD_H;
      ctx.strokeStyle = "rgba(120,90,48," + (0.025 + rnd() * 0.05).toFixed(3) + ")";
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + 4 + rnd() * 14, fy + (rnd() - 0.5) * 2);
      ctx.stroke();
    }

    /* 이중 먹 테두리 */
    ctx.strokeStyle = "rgba(58,43,26,.5)";
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, CARD_W - 36, CARD_H - 36);
    ctx.strokeStyle = "rgba(155,41,32,.28)";
    ctx.lineWidth = 1;
    ctx.strokeRect(26, 26, CARD_W - 52, CARD_H - 52);
  }

  /* 오른쪽 열: 조선 캐릭터 + 계급 배지 + 대사 (한지 카드 안) */
  var TIER_TONE = { cheers: "#9E2A2B", happy: "#345a48", meh: "#6E7A33", sweat: "#B06A16", broke: "#7C3B2E" };
  function drawMoodColumn(ctx, mood, x, y, w, h) {
    var Mood = window.MyeongseMood;
    var meta = Mood.tier(mood.key);
    var tone = TIER_TONE[mood.key] || meta.color;
    var fig = Math.min(w - 18, 190);
    var mid = x + w / 2;

    /* 구분선 */
    ctx.save();
    ctx.strokeStyle = "#e2d5b8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 12, y + 8);
    ctx.lineTo(x - 12, y + h - 8);
    ctx.stroke();
    ctx.restore();

    /* 한지 빛 무리 */
    var cg = ctx.createRadialGradient(mid, y + fig * 0.46, fig * 0.08, mid, y + fig * 0.46, fig * 0.62);
    cg.addColorStop(0, "rgba(255,247,229,.95)");
    cg.addColorStop(1, "rgba(255,247,229,0)");
    ctx.fillStyle = cg;
    ctx.fillRect(mid - fig * 0.6, y - 8, fig * 1.2, fig + 16);

    if (!Mood.draw(ctx, mood.key, mid - fig / 2, y, fig)) {
      /* 그림이 아직 안 왔을 때의 대비 */
      text(ctx, meta.name, mid, y + fig * 0.55, 22, 800, tone, "center");
    }

    /* 계급 배지 — 관인(官) 낙관 + 계급 이름 */
    font(ctx, 16, 800);
    var label = mood.label || (Mood.character + " · " + meta.name);
    var pw = Math.min(w - 6, ctx.measureText(label).width + 78);
    var chipY = y + fig + 16;
    var pillX = mid - pw / 2 + 12;
    roundRect(ctx, pillX, chipY, pw, 32, 16);
    ctx.fillStyle = tone;
    ctx.fill();
    tracking(ctx, 0);
    text(ctx, label, pillX + pw / 2 + 10, chipY + 21.5, 16, 800, "#ffffff", "center");

    ctx.save();
    ctx.translate(pillX + 2, chipY + 16);
    ctx.rotate(-0.09);
    roundRect(ctx, -15, -15, 30, 30, 5);
    ctx.fillStyle = "#B3261E";
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.72)";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    text(ctx, "官", 0, 6.4, 16, 800, "#fff", "center");
    ctx.restore();

    /* 대사 */
    if (mood.quote) {
      font(ctx, 17, 700);
      var ql = wrap(ctx, mood.quote, w - 6, 4);
      ql.forEach(function (ln, i) {
        text(ctx, ln, mid, chipY + 58 + i * 25, 17, 700, "#3a3026", "center");
      });
    }
  }

  /* ---------------- 카드 렌더링 ---------------- */
  function render(canvas, data) {
    var ctx = canvas.getContext("2d");
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.scale(SCALE, SCALE);

    drawBackground(ctx);

    /* 헤더 */
    drawSeal(ctx, 54, 34, 50);
    tracking(ctx, 0);
    textS(ctx, BRAND, 118, 80, 35, 700, COLORS.ink);
    textS(ctx, SITE, CARD_W - 56, 78, 19, 400, COLORS.muted, "right");
    ctx.fillStyle = "rgba(155,41,32,.5)";
    ctx.fillRect(120, 92, 46, 3);

    /* 흰 리포트 카드 */
    var cx = 56, cy = 120, cw = CARD_W - 112, chh = 620;
    ctx.save();
    ctx.shadowColor = "rgba(60,40,15,.45)";
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 20;
    roundRect(ctx, cx, cy, cw, chh, 10);
    var pg0 = ctx.createLinearGradient(0, cy, 0, cy + chh);
    pg0.addColorStop(0, "#fdf8ea");
    pg0.addColorStop(1, "#f8efd9");
    ctx.fillStyle = pg0;
    ctx.fill();
    ctx.strokeStyle = "#b39d75";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    /* 카드 상단 액센트 (사이트 판정 카드와 같은 브랜드→민트 그라데이션) */
    ctx.save();
    roundRect(ctx, cx, cy, cw, chh, 10);
    ctx.clip();
    var accent = ctx.createLinearGradient(cx, 0, cx + cw, 0);
    accent.addColorStop(0, COLORS.seal);
    accent.addColorStop(0.5, COLORS.gold);
    accent.addColorStop(1, COLORS.seal);
    ctx.fillStyle = accent;
    ctx.fillRect(cx, cy, cw, 4);
    ctx.restore();

    var x0 = cx + 42;
    var x1 = cx + cw - 42;
    var innerW = x1 - x0;
    /* 캐릭터가 있으면 오른쪽 열(232px)을 내어 주고 본문 폭을 줄입니다 */
    var mood = (data.mood && window.MyeongseMood) ? data.mood : null;
    var moodW = mood ? 232 : 0;
    var contentW = innerW - moodW;
    var right = x0 + contentW;

    var fy = cy + chh - 46;              // 푸터 기준선
    var dividerY = fy - 30;
    var contentTop = cy + 40;
    var contentBottom = dividerY - (data.meta.length ? 44 : 24);

    /* ---- 블록 정의 (위에서부터 쌓고, 남는 높이는 사이 간격으로 나눔) ---- */
    var blocks = [];

    blocks.push({
      h: 34, gap: 0,
      draw: function (y) {
        ctx.font = "700 18px " + SERIF;
        var pw = ctx.measureText(data.pill).width + 32;
        var pg = ctx.createLinearGradient(x0, y, x0, y + 34);
        pg.addColorStop(0, "#a33227");
        pg.addColorStop(1, "#8b271e");
        roundRect(ctx, x0, y, pw, 34, 4);
        ctx.fillStyle = pg;
        ctx.fill();
        ctx.strokeStyle = "rgba(255,236,200,.38)";
        ctx.lineWidth = 1;
        roundRect(ctx, x0 + 2.5, y + 2.5, pw - 5, 29, 3);
        ctx.stroke();
        textS(ctx, data.pill, x0 + pw / 2, y + 23.4, 18, 700, COLORS.sealInk, "center");
        if (data.stamp) text(ctx, data.stamp, right, y + 22.4, 17, 600, COLORS.muted, "right");
      }
    });

    if (data.label) {
      blocks.push({
        h: 22, gap: 20,
        draw: function (y) { textS(ctx, data.label, x0, y + 18, 19, 700, COLORS.muted); }
      });
    }

    var amount = data.amount || "";
    var suffix = "";
    var m = amount.match(/^(.*?)(원)$/);
    if (m) { amount = m[1]; suffix = "원"; }
    var toneColor = data.tone === "good" ? COLORS.green
      : data.tone === "bad" ? COLORS.red
      : data.tone === "warn" ? COLORS.amber : COLORS.ink;
    tracking(ctx, -2);
    var size = fitSize(ctx, amount, contentW - (suffix ? 60 : 0), 74, 850, 40);
    var amountH = Math.round(size * 0.84);
    blocks.push({
      h: amountH, gap: data.label ? 8 : 14,
      draw: function (y) {
        tracking(ctx, -2);
        font(ctx, size, 850);
        var aw = ctx.measureText(amount).width;
        ctx.fillStyle = toneColor;
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
        ctx.fillText(amount, x0, y + size * 0.78);
        tracking(ctx, 0);
        if (suffix) {
          text(ctx, suffix, x0 + aw + 8, y + size * 0.78 - 4, Math.round(size * 0.44), 800, COLORS.muted2);
        }
      }
    });
    tracking(ctx, 0);

    if (data.sentence) {
      var sSize = 24;
      font(ctx, sSize, 500);
      var lines = wrap(ctx, data.sentence, contentW, 3);
      blocks.push({
        h: lines.length * 37, gap: 16,
        draw: function (y) {
          font(ctx, sSize, 500);
          ctx.fillStyle = COLORS.body;
          ctx.textAlign = "left";
          lines.forEach(function (ln, i) { ctx.fillText(ln, x0, y + 22 + i * 37); });
        }
      });
    }

    if (data.kind === "bars" && data.bars.length) {
      var rows = data.bars.slice(0, 3);
      var isGauge = !!rows[0].gauge;
      var rowH = isGauge ? 60 : 44;
      blocks.push({
        h: rows.length * rowH, gap: isGauge ? 22 : 26,
        draw: function (y) {
          if (isGauge) {
            rows.forEach(function (r, i) {
              var ry = y + i * rowH;
              text(ctx, r.name, x0, ry + 18, 19, 700, "#46536c");
              var vSize = fitSize(ctx, r.value, contentW * 0.62, 18, 700, 11);
              text(ctx, r.value, right, ry + 18, vSize, 700, COLORS.ink2, "right");
              roundRect(ctx, x0, ry + 30, contentW, 12, 6);
              ctx.fillStyle = COLORS.track;
              ctx.fill();
              ctx.strokeStyle = COLORS.trackLine;
              ctx.lineWidth = 1;
              ctx.stroke();
              var gw = Math.max(3, Math.round(contentW * (r.pct / 100)));
              var gf = ctx.createLinearGradient(x0, 0, x0 + contentW, 0);
              if (r.neg) { gf.addColorStop(0, "#b85547"); gf.addColorStop(1, "#8b241b"); }
              else if (r.warn) { gf.addColorStop(0, "#c9a457"); gf.addColorStop(1, "#8a5f14"); }
              else { gf.addColorStop(0, "#8b7350"); gf.addColorStop(1, "#5c4a30"); }
              roundRect(ctx, x0, ry + 30, gw, 12, 6);
              ctx.fillStyle = gf;
              ctx.fill();
            });
            return;
          }
          var nameW = 168;
          var trackX = x0 + nameW + 14;
          var trackW = contentW - nameW - 14 - 178;
          rows.forEach(function (r, i) {
            var ry = y + i * rowH + 16;
            text(ctx, r.name, x0, ry, 19, 700, r.best ? COLORS.brand : "#4a3b27");
            roundRect(ctx, trackX, ry - 14, trackW, 14, 7);
            ctx.fillStyle = COLORS.track;
            ctx.fill();
            ctx.strokeStyle = COLORS.trackLine;
            ctx.lineWidth = 1;
            ctx.stroke();
            var w = Math.max(3, Math.round(trackW * (r.pct / 100)));
            var fg = ctx.createLinearGradient(trackX, 0, trackX + trackW, 0);
            if (r.best) { fg.addColorStop(0, "#b8362b"); fg.addColorStop(1, "#8b241b"); }
            else if (r.neg) { fg.addColorStop(0, "#c06a5c"); fg.addColorStop(1, "#8b241b"); }
            else if (r.warn) { fg.addColorStop(0, "#c9a457"); fg.addColorStop(1, "#8a5f14"); }
            else { fg.addColorStop(0, "#8b7350"); fg.addColorStop(1, "#5c4a30"); }
            roundRect(ctx, trackX, ry - 14, w, 14, 7);
            ctx.fillStyle = fg;
            ctx.fill();
            text(ctx, r.value, right, ry, 19, 800, COLORS.ink2, "right");
          });
        }
      });
    } else if (data.kind === "stack" && data.stack) {
      blocks.push({
        h: 62, gap: 26,
        draw: function (y) {
          var stackH = 18;
          var sx = x0;
          data.stack.forEach(function (seg) {
            var sw = Math.max(2, (contentW * seg.pct) / 100);
            var sg = ctx.createLinearGradient(sx, 0, sx + sw, 0);
            if (seg.kind === "tax") { sg.addColorStop(0, "#c9a457"); sg.addColorStop(1, "#8a5f14"); }
            else { sg.addColorStop(0, "#4a7c60"); sg.addColorStop(1, "#2f6247"); }
            ctx.fillStyle = sg;
            ctx.fillRect(sx, y + 4, sw, stackH);
            sx += sw;
          });
          if (data.legend && data.legend.length) {
            text(ctx, data.legend.join("     ·     "), x0, y + 52, 19, 600, "#5b4a33");
          }
        }
      });
    }

    /* 블록을 한 덩어리로 보고 카드 안에서 세로 가운데에 놓음 (남는 높이는 간격에 조금만 나눔) */
    var used = 0, gaps = 0;
    blocks.forEach(function (b, i) { used += b.h; if (i) { used += b.gap; gaps++; } });
    var extra = Math.max(0, contentBottom - contentTop - used);
    var add = gaps ? Math.min(24, extra / (gaps * 4)) : 0;
    var topPad = Math.max(0, (extra - add * gaps) / 2);

    var y = contentTop + topPad;
    blocks.forEach(function (b, i) {
      if (i) y += b.gap + add;
      b.draw(Math.round(y));
      y += b.h;
    });

    /* 오른쪽 열 — 조선 캐릭터 표정 + 한 줄 대사 */
    if (mood) {
      var colW = innerW - contentW - 22;
      var colH = Math.min(190 + 16 + 32 + 58 + 75, contentBottom - contentTop - 20);
      var colTop = contentTop + Math.max(6, ((contentBottom - contentTop) - colH) / 2);
      drawMoodColumn(ctx, mood, x0 + contentW + 22, colTop, colW, contentBottom - contentTop - 20);
    }

    /* 보조 수치 — 카드 하단에 고정 */
    if (data.meta.length) {
      var metaText = data.meta.join("     ·     ");
      var mSize = fitSize(ctx, metaText, innerW, 18, 600, 13);
      text(ctx, metaText, x0, dividerY - 18, mSize, 600, COLORS.muted2);
    }

    /* 푸터 */
    ctx.save();
    ctx.strokeStyle = "#cdb992";
    ctx.lineWidth = 1.4;
    if (ctx.setLineDash) ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(x0, dividerY);
    ctx.lineTo(x1, dividerY);
    ctx.stroke();
    ctx.restore();

    textS(ctx, SITE, x0, fy + 4, 19, 700, COLORS.ink);
    ctx.font = "700 19px " + SERIF;
    var siteW = ctx.measureText(SITE).width;
    text(ctx, "2026년 개정 세법 반영 · 입력값은 브라우저에서만 계산", x0 + siteW + 12, fy + 4, 15, 600, COLORS.muted);
    textS(ctx, "무료 · 로그인 없이", x1, fy + 4, 15, 700, COLORS.seal, "right");
  }


  /* ---------------- 저장 ---------------- */
  function fileName(summary) {
    var lines = String(summary || "").split("\n");
    var title = (lines[0] || BRAND).replace(/^\[명세\]\s*/, "").trim();
    var d = new Date();
    var mm = d.getMonth() + 1;
    var dd = d.getDate();
    var stamp = "" + d.getFullYear() + (mm < 10 ? "0" + mm : mm) + (dd < 10 ? "0" + dd : dd);
    var safe = (BRAND + "_" + title + "_" + stamp)
      .replace(/[\\/:*?"<>|]/g, " ")
      .replace(/\s+/g, "_")
      .replace(/_+/g, "_")
      .slice(0, 70);
    return safe + ".png";
  }

  function download(canvas, name) {
    function go(url) {
      var a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.rel = "noopener";
      document.body.appendChild(a);
      a.click();
      setTimeout(function () {
        if (a.parentNode) a.parentNode.removeChild(a);
        if (url.indexOf("blob:") === 0) URL.revokeObjectURL(url);
      }, 4000);
    }
    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (!blob) { go(canvas.toDataURL("image/png")); return; }
        go(URL.createObjectURL(blob));
      }, "image/png");
    } else {
      go(canvas.toDataURL("image/png"));
    }
  }

  function fontsReady() {
    if (!document.fonts || !document.fonts.load) return Promise.resolve();
    var loads = [
      document.fonts.load('850 74px "Pretendard Variable"'),
      document.fonts.load('700 19px "Pretendard Variable"'),
      document.fonts.load('500 24px "Pretendard Variable"')
    ];
    var timeout = new Promise(function (res) { setTimeout(res, 1500); });
    return Promise.race([Promise.all(loads).then(function () {}), timeout]).then(function () {
      if (document.fonts.ready) return Promise.race([document.fonts.ready, timeout]);
    });
  }

  function saveImage(summary, btn) {
    var data = readCard(btn);
    if (!data) {
      toast("판정 카드를 찾지 못했습니다. 화면을 새로고침한 뒤 다시 시도해 주세요.");
      return;
    }
    var canvas = document.createElement("canvas");
    canvas.width = CARD_W * SCALE;
    canvas.height = CARD_H * SCALE;
    /* 캐릭터 그림이 오기 전에 구우면 빈자리가 남으니, 글꼴과 그림을 함께 기다립니다. */
    var figs = (data.mood && window.MyeongseMood) ? window.MyeongseMood.preload([data.mood.key]) : null;
    Promise.all([fontsReady(), figs]).then(function () {
      try {
        render(canvas, data);
        download(canvas, fileName(summary));
        toast("화첩에 저장했소. 사진첩·톡방에 붙여 보시오.");
      } catch (e) {
        toast("화첩을 그리지 못했소. 잠시 후 다시 시도해 주세요.");
      }
    });
  }

  window.MYShare = {
    share: share,
    saveImage: saveImage,
    shareUrl: shareUrl,
    versioned: versionedText,
    copyText: function (summary) { copyFallback(summary, "방서(결과 요약)를 복사했소. 톡방에 붙여 보시오."); }
  };
})();
