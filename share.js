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
  var FONT = '"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", "Noto Sans KR", system-ui, sans-serif';

  var CARD_W = 1200;
  var CARD_H = 800;
  var SCALE = 2;

  var COLORS = {
    bg1: "#071229", bg2: "#0b1c40", bg3: "#122f74",
    brand: "#2f5bff", brandDark: "#1b3fd1",
    ink: "#0f1a2e", ink2: "#22314e", body: "#33415c",
    muted: "#74809a", muted2: "#5e6b83", line: "#e4e9f3",
    green: "#03855f", red: "#d93a3f", amber: "#b45309", mint: "#00b98a"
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

  function buildPayload(summary) {
    var lines = String(summary || "").split("\n");
    var title = BRAND + " — 세금·보험료 계산기";
    if (lines.length && lines[0].trim()) {
      title = lines[0].replace(/^\[명세\]\s*/, "").trim() || title;
      lines = lines.slice(1);
    }
    var body = lines.filter(function (l) { return l.indexOf("직접 계산:") !== 0; }).join("\n").trim();
    return { title: title, text: body, url: canonUrl() };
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
    copyToClipboard(summary, function (ok) {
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

  /* 로고 마크: 파란 라운드 사각형 + 흰 서류 */
  function drawMark(ctx, x, y, size) {
    var g = ctx.createLinearGradient(x, y, x + size, y + size);
    g.addColorStop(0, "#5b83ff");
    g.addColorStop(1, COLORS.brandDark);
    roundRect(ctx, x, y, size, size, size * 0.29);
    ctx.fillStyle = g;
    ctx.fill();

    var dw = size * 0.44, dh = size * 0.62;
    var dx = x + (size - dw) / 2, dy = y + (size - dh) / 2;
    roundRect(ctx, dx, dy, dw, dh, size * 0.075);
    ctx.fillStyle = "#fff";
    ctx.fill();

    ctx.strokeStyle = COLORS.brand;
    ctx.lineWidth = Math.max(1.4, size * 0.045);
    ctx.lineCap = "round";
    var lx = dx + dw * 0.2;
    var lw = dw * 0.6;
    for (var i = 0; i < 3; i++) {
      var ly = dy + dh * (0.3 + i * 0.2);
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(lx + (i === 2 ? lw * 0.55 : lw), ly);
      ctx.stroke();
    }
  }

  function drawBackground(ctx) {
    var g = ctx.createLinearGradient(0, 0, CARD_W, CARD_H);
    g.addColorStop(0, COLORS.bg1);
    g.addColorStop(0.52, COLORS.bg2);
    g.addColorStop(1, COLORS.bg3);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    var r1 = ctx.createRadialGradient(CARD_W * 0.86, -70, 0, CARD_W * 0.86, -70, 620);
    r1.addColorStop(0, "rgba(64,108,255,.62)");
    r1.addColorStop(1, "rgba(64,108,255,0)");
    ctx.fillStyle = r1;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    var r2 = ctx.createRadialGradient(-50, CARD_H * 1.05, 0, -50, CARD_H * 1.05, 560);
    r2.addColorStop(0, "rgba(0,185,138,.30)");
    r2.addColorStop(1, "rgba(0,185,138,0)");
    ctx.fillStyle = r2;
    ctx.fillRect(0, 0, CARD_W, CARD_H);

    ctx.strokeStyle = "rgba(255,255,255,.045)";
    ctx.lineWidth = 1;
    for (var x = 0; x <= CARD_W; x += 48) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, 210); ctx.stroke();
    }
    for (var y = 0; y <= 210; y += 48) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(CARD_W, y + 0.5); ctx.stroke();
    }
  }


  /* 오른쪽 열: 조선 캐릭터 + 계급 배지 + 대사 (흰 카드 안) */
  function drawMoodColumn(ctx, mood, x, y, w, h) {
    var Mood = window.MyeongseMood;
    var meta = Mood.tier(mood.key);
    var fig = Math.min(w - 18, 190);
    var mid = x + w / 2;

    /* 구분선 */
    ctx.save();
    ctx.strokeStyle = "#eef2fb";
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
      text(ctx, meta.name, mid, y + fig * 0.55, 22, 800, meta.color, "center");
    }

    /* 계급 배지 — 관인(官) 낙관 + 계급 이름 */
    font(ctx, 16, 800);
    var label = mood.label || (Mood.character + " · " + meta.name);
    var pw = Math.min(w - 6, ctx.measureText(label).width + 78);
    var chipY = y + fig + 16;
    var pillX = mid - pw / 2 + 12;
    roundRect(ctx, pillX, chipY, pw, 32, 16);
    ctx.fillStyle = meta.color;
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
        text(ctx, ln, mid, chipY + 58 + i * 25, 17, 700, "#33415c", "center");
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
    drawMark(ctx, 60, 44, 46);
    tracking(ctx, 0);
    text(ctx, BRAND, 120, 79, 32, 850, "#ffffff");
    text(ctx, SITE, CARD_W - 60, 78, 20, 600, "rgba(219,230,255,.66)", "right");

    /* 흰 리포트 카드 */
    var cx = 56, cy = 120, cw = CARD_W - 112, chh = 620;
    ctx.save();
    ctx.shadowColor = "rgba(2,8,26,.55)";
    ctx.shadowBlur = 44;
    ctx.shadowOffsetY = 20;
    roundRect(ctx, cx, cy, cw, chh, 34);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.restore();

    /* 카드 상단 액센트 (사이트 판정 카드와 같은 브랜드→민트 그라데이션) */
    ctx.save();
    roundRect(ctx, cx, cy, cw, chh, 34);
    ctx.clip();
    var accent = ctx.createLinearGradient(cx, 0, cx + cw, 0);
    accent.addColorStop(0, COLORS.brand);
    accent.addColorStop(1, COLORS.mint);
    ctx.fillStyle = accent;
    ctx.fillRect(cx, cy, cw, 5);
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
        font(ctx, 18, 800);
        var pw = ctx.measureText(data.pill).width + 30;
        var pg = ctx.createLinearGradient(x0, y, x0 + pw, y + 34);
        pg.addColorStop(0, "#4d78ff");
        pg.addColorStop(1, COLORS.brandDark);
        roundRect(ctx, x0, y, pw, 34, 17);
        ctx.fillStyle = pg;
        ctx.fill();
        text(ctx, data.pill, x0 + pw / 2, y + 23.4, 18, 800, "#ffffff", "center");
        if (data.stamp) text(ctx, data.stamp, right, y + 22.4, 17, 600, COLORS.muted, "right");
      }
    });

    if (data.label) {
      blocks.push({
        h: 22, gap: 20,
        draw: function (y) { text(ctx, data.label, x0, y + 18, 19, 700, COLORS.muted); }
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
              ctx.fillStyle = "#e8eefc";
              ctx.fill();
              var gw = Math.max(3, Math.round(contentW * (r.pct / 100)));
              var gf = ctx.createLinearGradient(x0, 0, x0 + contentW, 0);
              if (r.neg) { gf.addColorStop(0, "#ff8a8e"); gf.addColorStop(1, "#e5484d"); }
              else if (r.warn) { gf.addColorStop(0, "#ffc46b"); gf.addColorStop(1, "#f59e0b"); }
              else { gf.addColorStop(0, "#7f9dff"); gf.addColorStop(1, COLORS.brand); }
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
            text(ctx, r.name, x0, ry, 19, 700, r.best ? COLORS.green : "#4a5670");
            roundRect(ctx, trackX, ry - 14, trackW, 14, 7);
            ctx.fillStyle = "#e8eefc";
            ctx.fill();
            var w = Math.max(3, Math.round(trackW * (r.pct / 100)));
            var fg = ctx.createLinearGradient(trackX, 0, trackX + trackW, 0);
            if (r.best) { fg.addColorStop(0, "#3ee0b0"); fg.addColorStop(1, "#00a87d"); }
            else if (r.neg) { fg.addColorStop(0, "#ffa0a3"); fg.addColorStop(1, "#e5484d"); }
            else if (r.warn) { fg.addColorStop(0, "#ffc46b"); fg.addColorStop(1, "#f59e0b"); }
            else { fg.addColorStop(0, "#7f9dff"); fg.addColorStop(1, COLORS.brand); }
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
            if (seg.kind === "tax") { sg.addColorStop(0, "#ffd166"); sg.addColorStop(1, "#f59e0b"); }
            else { sg.addColorStop(0, "#3ee0b0"); sg.addColorStop(1, "#00a87d"); }
            ctx.fillStyle = sg;
            ctx.fillRect(sx, y + 4, sw, stackH);
            sx += sw;
          });
          if (data.legend && data.legend.length) {
            text(ctx, data.legend.join("     ·     "), x0, y + 52, 19, 600, "#46536c");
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
    ctx.strokeStyle = "#e2e8f5";
    ctx.lineWidth = 1.4;
    if (ctx.setLineDash) ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(x0, dividerY);
    ctx.lineTo(x1, dividerY);
    ctx.stroke();
    ctx.restore();

    text(ctx, SITE, x0, fy + 4, 19, 800, COLORS.ink);
    font(ctx, 19, 800);
    var siteW = ctx.measureText(SITE).width;
    text(ctx, "2026년 개정 세법 반영 · 입력값은 브라우저에서만 계산", x0 + siteW + 12, fy + 4, 15, 600, COLORS.muted);
    text(ctx, "무료 · 로그인 없이", x1, fy + 4, 15, 700, COLORS.brand, "right");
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
    copyText: function (summary) { copyFallback(summary, "방서(결과 요약)를 복사했소. 톡방에 붙여 보시오."); }
  };
})();
