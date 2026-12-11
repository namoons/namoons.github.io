/*!
 * 명세 — 직장인 캐릭터 "김명세 대리" 리액션 (5단계 감정 티어)
 *
 * 계산 결과의 금액·판정에 따라 사원증을 멘 직장인 캐릭터의 표정과 대사가 바뀝니다.
 * 외부 이미지·CDN·폰트 없이 동작하도록, 캐릭터를 '도형 목록(ops)'으로만 정의하고
 * SVG(화면)와 Canvas 2D(PNG 공유 카드) 두 렌더러가 같은 목록을 그립니다.
 * 글자는 그림 안에 넣지 않습니다(SVG를 이미지로 그릴 때 웹폰트가 빠지므로).
 *
 *   cheers  환호   — 큰 환급·큰 절세·큰 인상
 *   happy   무난   — 무난한 이득, 요건 유지
 *   meh     푼돈   — 겨우 커피 한 잔 값
 *   sweat   위기   — 한 끗 차이 경계선
 *   broke   거지꼴 — 추징·탈락·미지급
 */
(function (root) {
  "use strict";

  var P = {
    skin: "#F8CBA6",
    skinShade: "#EFB78E",
    hair: "#22304F",
    hairHi: "#33456A",
    shirt: "#FFFFFF",
    line: "#D9E2F5",
    blazer: "#263A61",
    blazerHi: "#314A78",
    brand: "#2F5BFF",
    ink: "#1B2B45",
    cardLine: "#C7D4EE",
    photo: "#DCE6FA",
    tear: "#7CC3F5",
    blush: "#F9B3AB",
    lip: "#8E3A3F",
    gold: "#FFC94D",
    goldDark: "#E0A52E",
    mint: "#00B98A",
    paper: "#F4F7FE",
    leather: "#8B5E3C",
    leatherDark: "#6E4629",
    leatherLite: "#A9754E",
    cream: "#FBF3E4",
    coffee: "#8B5E3C"
  };

  var TIERS = {
    cheers: { key: "cheers", name: "환호", rank: 5, color: "#009E76", soft: "#E4F8F0",
      quote: "Cheers! 이 정도면 오늘 치킨에 맥주 각!" },
    happy: { key: "happy", name: "무난", rank: 4, color: "#1B63D6", soft: "#E8EFFD",
      quote: "나쁘지 않아. 소소하게 챙겼다!" },
    meh: { key: "meh", name: "푼돈", rank: 3, color: "#B45309", soft: "#FDF3E3",
      quote: "에게~~ 겨우 이거라니… 커피 한 잔 값!" },
    sweat: { key: "sweat", name: "위기", rank: 2, color: "#C2410C", soft: "#FDEDE6",
      quote: "거지꼴 직전! 한 끗만 넘으면 끝장이다!" },
    broke: { key: "broke", name: "거지꼴", rank: 1, color: "#D93A3F", soft: "#FDECEC",
      quote: "거지꼴 확정… 내 월급이 스쳐 지나간다ㅠ" }
  };

  /* ---------------- 도형 도우미 ---------------- */
  function path(d, f, s, sw) { return { k: "path", d: d, f: f, s: s, sw: sw || 0 }; }
  function circ(cx, cy, r, f, s, sw) { return { k: "circle", cx: cx, cy: cy, r: r, f: f, s: s, sw: sw || 0 }; }
  function ell(cx, cy, rx, ry, f, s, sw) { return { k: "ellipse", cx: cx, cy: cy, rx: rx, ry: ry, rot: 0, f: f, s: s, sw: sw || 0 }; }
  function rect(x, y, w, h, r, f, s, sw) { return { k: "rect", x: x, y: y, w: w, h: h, r: r || 0, f: f, s: s, sw: sw || 0 }; }
  function line(x1, y1, x2, y2, s, sw) { return { k: "line", x1: x1, y1: y1, x2: x2, y2: y2, s: s, sw: sw || 4 }; }

  /* 별 모양(반짝임) — 중심(cx,cy), 바깥 반지름 r */
  function star(cx, cy, r, f) {
    var d = "", i, a, rr;
    for (i = 0; i < 8; i++) {
      a = (Math.PI / 4) * i - Math.PI / 2;
      rr = i % 2 === 0 ? r : r * 0.32;
      d += (i ? "L" : "M") + (cx + Math.cos(a) * rr).toFixed(1) + " " + (cy + Math.sin(a) * rr).toFixed(1);
    }
    return path(d + "Z", f);
  }
  /* 땀·눈물 방울 */
  function drop(cx, cy, r, f) {
    return path("M" + cx + " " + (cy - r * 2.1).toFixed(1) +
      " C" + (cx + r * 0.95).toFixed(1) + " " + (cy - r * 0.5).toFixed(1) + " " + (cx + r).toFixed(1) + " " + (cy + r * 0.55).toFixed(1) + " " + cx + " " + (cy + r).toFixed(1) +
      " C" + (cx - r).toFixed(1) + " " + (cy + r * 0.55).toFixed(1) + " " + (cx - r * 0.95).toFixed(1) + " " + (cy - r * 0.5).toFixed(1) + " " + cx + " " + (cy - r * 2.1).toFixed(1) + "Z", f);
  }

  /* ---------------- 머리·몸통 (모든 티어 공통) ---------------- */
  function body() {
    return [
      /* 목 */
      rect(105, 100, 30, 48, 11, P.skin),
      rect(105, 100, 30, 12, 6, P.skinShade),

      /* 귀 */
      circ(83, 90, 8, P.skin),
      circ(157, 90, 8, P.skin),

      /* 얼굴 */
      ell(120, 82, 38, 41, P.skin),

      /* 머리카락 — 짧은 머리, 앞머리는 한쪽으로 쓸어 올림 */
      path("M82 78 C82 46 98 26 120 26 C142 26 158 46 158 78 C157 66 152 57 145 54 C138 63 127 67 117 63 C107 59 100 58 95 64 C88 71 84 72 82 78 Z", P.hair),
      /* 가르마 결 */
      path("M104 38 C113 31 129 31 137 38 C128 35 113 35 104 38 Z", P.hairHi),

      /* 어깨·재킷 */
      path("M50 240 C50 180 78 138 120 138 C162 138 190 180 190 240 Z", P.blazer),
      /* 셔츠 V */
      path("M94 140 C102 164 111 184 120 196 C129 184 138 164 146 140 Z", P.shirt),
      /* 사원증 줄 */
      line(99, 147, 112, 201, P.brand, 5),
      line(141, 147, 128, 201, P.brand, 5),
      /* 사원증 */
      rect(94, 197, 52, 36, 7, P.shirt, P.cardLine, 2),
      path("M94 204 C94 200 97 197 101 197 L139 197 C143 197 146 200 146 204 L146 207 L94 207 Z", P.brand),
      rect(102, 213, 13, 13, 2, P.photo),
      rect(121, 215, 17, 3.2, 1.6, "#BCCBEB"),
      rect(121, 222, 12, 3.2, 1.6, "#BCCBEB")
    ];
  }

  function armDown() {
    return [
      path("M68 174 C61 192 59 210 58 226", null, P.blazerHi, 27),
      circ(57, 228, 11, P.skin)
    ];
  }

  /* ---------------- 티어별 팔·소품 ---------------- */
  function tierArt(key) {
    var a = [];
    if (key === "cheers") {
      /* 오른팔 번쩍, 맥주잔 */
      a.push(path("M168 168 C182 154 192 136 196 120", null, P.blazerHi, 30));
      a.push(path("M190 134 C193 128 195 124 196 119", null, P.shirt, 25));
      a.push(circ(197, 113, 12, P.skin));
      a.push(rect(180, 70, 34, 42, 5, P.gold, P.goldDark, 2.5));
      a.push(path("M214 78 C223 78 223 98 214 98", null, P.goldDark, 5));
      a.push(rect(180, 64, 34, 12, 6, "#FFFFFF", P.goldDark, 2));
      a.push(rect(180, 84, 34, 7, 0, "#F2B32B"));
      a.push(star(56, 52, 11, P.brand));
      a.push(star(198, 50, 8, P.mint));
      a.push(star(64, 104, 6, P.mint));
      a.push(star(216, 152, 7, P.brand));
      return a;
    }
    if (key === "happy") {
      /* 오른팔로 커피 들고 있음 */
      a.push(path("M168 166 C170 182 166 194 158 200", null, P.blazerHi, 27));
      a.push(circ(155, 204, 11, P.skin));
      a.push(rect(150, 178, 26, 28, 4, P.shirt, P.cardLine, 2.5));
      a.push(rect(148, 172, 30, 8, 4, P.coffee));
      a.push(path("M178 184 C185 184 185 196 178 196", null, P.coffee, 4));
      a.push(path("M158 168 C155 163 161 161 159 156", null, "#C3CDE4", 3));
      a.push(path("M169 168 C166 163 172 161 170 156", null, "#C3CDE4", 3));
      a.push(star(70, 58, 8, P.mint));
      a.push(star(194, 82, 6, P.brand));
      return a;
    }
    if (key === "meh") {
      /* 손바닥 위 동전 하나 */
      a.push(path("M168 166 C170 182 166 194 158 202", null, P.blazerHi, 27));
      a.push(path("M162 190 C160 194 158 198 157 201", null, P.shirt, 23));
      a.push(path("M144 208 C144 196 168 196 168 208 C168 214 144 214 144 208 Z", P.skin));
      a.push(path("M144 207 C150 211 162 211 168 207", null, P.skinShade, 3));
      a.push(circ(156, 192, 11, P.gold, P.goldDark, 2.5));
      a.push(circ(156, 192, 5, null, P.goldDark, 2));
      a.push(drop(166, 58, 6, P.tear));
      return a;
    }
    if (key === "sweat") {
      /* 서류를 두 손으로 붙잡고 덜덜 */
      a.push(path("M70 174 C75 189 82 195 88 198", null, P.blazerHi, 26));
      a.push(path("M170 174 C165 189 158 195 152 198", null, P.blazerHi, 26));
      a.push(rect(78, 140, 84, 66, 4, P.paper, P.cardLine, 2.5));
      a.push(rect(88, 152, 64, 5, 2.5, "#C9D5EE"));
      a.push(rect(88, 165, 64, 5, 2.5, "#C9D5EE"));
      a.push(rect(88, 178, 46, 5, 2.5, "#C9D5EE"));
      a.push(rect(88, 191, 54, 5, 2.5, "#DFE7F8"));
      /* 종이를 움켜쥔 두 손 */
      a.push(circ(84, 204, 10, P.skin));
      a.push(circ(156, 204, 10, P.skin));
      /* 땀 */
      a.push(drop(62, 62, 6.5, P.tear));
      a.push(drop(178, 52, 5.5, P.tear));
      a.push(drop(194, 90, 5, P.tear));
      a.push(drop(50, 112, 4.5, P.tear));
      return a;
    }
    /* broke — 텅 빈 지갑을 펼쳐 들고 눈물 */
    a.push(path("M70 174 C74 190 80 200 86 206", null, P.blazerHi, 26));
    a.push(path("M170 174 C166 190 160 200 154 206", null, P.blazerHi, 26));
    a.push(rect(90, 184, 58, 38, 8, P.leather, P.leatherDark, 2.5));
    a.push(rect(95, 189, 48, 27, 5, P.cream));
    a.push(rect(95, 189, 48, 27, 5, null, "#E4D6BC", 1.4));
    /* 카드 한 장 없는 빈 칸 */
    a.push(rect(99, 193, 22, 11, 2.5, null, "#DCCDB0", 1.6));
    a.push(circ(130, 210, 5, "#E4D6BC"));
    a.push(rect(110, 214, 18, 5, 2.5, P.leatherLite));
    a.push(path("M92 190 C92 186 95 183 99 183 L139 183 C143 183 146 186 146 190", null, P.leatherLite, 3));
    a.push(circ(88, 208, 10, P.skin));
    a.push(circ(152, 208, 10, P.skin));
    /* 지갑에서 날아오른 좀벌레 (점선 비행 궤적) */
    a.push(line(160, 152, 166, 144, "#C3CDE4", 2.2));
    a.push(line(166, 154, 172, 146, "#C3CDE4", 2.2));
    a.push(path("M186 124 C180 112 168 114 170 124 C172 132 182 132 186 124 Z", "#E1E8F6", "#C7D4EE", 1.6));
    a.push(path("M186 124 C192 112 204 114 202 124 C200 132 190 132 186 124 Z", "#EDF2FB", "#C7D4EE", 1.6));
    a.push(path("M186 130 C182 136 174 135 174 129 Z", "#E1E8F6", "#C7D4EE", 1.4));
    a.push(path("M186 130 C190 136 198 135 198 129 Z", "#EDF2FB", "#C7D4EE", 1.4));
    a.push(ell(186, 127, 2.6, 7, "#8A9AB8"));
    a.push(path("M184 121 C181 116 178 115 176 116", null, "#8A9AB8", 1.8));
    a.push(path("M188 121 C191 116 194 115 196 116", null, "#8A9AB8", 1.8));
    /* 텅 빈 지갑에서 떨어지는 먼지 */
    a.push(circ(120, 226, 2.2, "#C9D5EE"));
    a.push(circ(130, 231, 1.8, "#C9D5EE"));
    /* 굴러떨어진 동전 */
    a.push(path("M160 226 C164 222 168 221 172 222", null, "#C9D5EE", 2));
    a.push(path("M160 232 C164 228 168 227 172 228", null, "#C9D5EE", 2));
    a.push(circ(178, 226, 9, P.gold, P.goldDark, 2.5));
    a.push(circ(178, 226, 3.4, null, P.goldDark, 1.8));
    return a;
  }

  /* ---------------- 티어별 표정 ---------------- */
  function face(key) {
    var a = [];
    if (key === "cheers") {
      a.push(star(104, 86, 11, P.ink));
      a.push(star(136, 86, 11, P.ink));
      a.push(circ(85, 101, 8, P.blush));
      a.push(circ(155, 101, 8, P.blush));
      a.push(path("M106 104 C112 120 128 120 134 104 Z", P.lip));
      a.push(path("M112 112 C116 117 124 117 128 112 Z", "#E4737A"));
      return a;
    }
    if (key === "happy") {
      a.push(path("M96 88 C101 79 109 79 114 88", null, P.ink, 5));
      a.push(path("M126 88 C131 79 139 79 144 88", null, P.ink, 5));
      a.push(circ(86, 99, 7, P.blush));
      a.push(circ(154, 99, 7, P.blush));
      a.push(path("M108 100 C113 110 127 110 132 100", null, P.ink, 4.5));
      return a;
    }
    if (key === "meh") {
      a.push(line(96, 87, 112, 87, P.ink, 5));
      a.push(line(128, 87, 144, 87, P.ink, 5));
      a.push(line(97, 72, 110, 70, P.ink, 3.2));
      a.push(line(143, 72, 130, 70, P.ink, 3.2));
      a.push(path("M111 111 C117 106 124 106 129 111", null, P.ink, 4));
      return a;
    }
    if (key === "sweat") {
      a.push(circ(104, 88, 6.5, P.ink));
      a.push(circ(136, 88, 6.5, P.ink));
      a.push(circ(106, 86, 2.2, "#FFFFFF"));
      a.push(circ(138, 86, 2.2, "#FFFFFF"));
      a.push(line(95, 71, 111, 66, P.ink, 3.6));
      a.push(line(145, 71, 129, 66, P.ink, 3.6));
      a.push(ell(120, 108, 7, 8.5, P.lip));
      return a;
    }
    /* broke */
    a.push(path("M95 86 C101 96 110 96 114 86", null, P.ink, 4.5));
    a.push(path("M126 86 C130 96 139 96 145 86", null, P.ink, 4.5));
    a.push(path("M95 72 C102 67 110 68 114 72", null, P.ink, 3.5));
    a.push(path("M145 72 C138 67 130 68 126 72", null, P.ink, 3.5));
    a.push(ell(120, 106, 9, 11, P.lip));
    a.push(ell(120, 111, 5, 5, "#E4737A"));
    /* 눈물 */
    a.push(path("M99 98 C97 109 98 119 100 126", null, P.tear, 4.4));
    a.push(path("M141 98 C143 109 142 119 140 126", null, P.tear, 4.4));
    a.push(drop(100, 132, 5, P.tear));
    a.push(drop(140, 132, 5, P.tear));
    return a;
  }

  /* ---------------- 조립 ---------------- */
  var CACHE = {};
  function ops(key) {
    var k = TIERS[key] ? key : "meh";
    if (CACHE[k]) return CACHE[k];
    var list = [];
    /* 왼팔은 몸통 뒤에 깔고, 오른팔·소품은 몸통 위에 */
    if (k === "cheers" || k === "happy" || k === "meh" || k === "sweat") list = list.concat(armDown());
    list = list.concat(body());
    list = list.concat(tierArt(k));
    list = list.concat(face(k));
    CACHE[k] = list;
    return list;
  }

  /* ---------------- SVG 렌더러 ---------------- */
  function num(v) { return Math.round(v * 10) / 10; }
  function svgOf(key) {
    var list = ops(key);
    var out = ['<svg viewBox="0 0 240 240" aria-hidden="true" focusable="false">'];
    for (var i = 0; i < list.length; i++) {
      var o = list[i], at = "";
      if (o.f) at += ' fill="' + o.f + '"'; else at += ' fill="none"';
      if (o.s && o.sw) at += ' stroke="' + o.s + '" stroke-width="' + num(o.sw) + '"';
      if (o.k === "path") {
        out.push('<path d="' + o.d + '"' + at + ' stroke-linecap="round" stroke-linejoin="round"/>');
      } else if (o.k === "circle") {
        out.push('<circle cx="' + num(o.cx) + '" cy="' + num(o.cy) + '" r="' + num(o.r) + '"' + at + "/>");
      } else if (o.k === "ellipse") {
        out.push('<ellipse cx="' + num(o.cx) + '" cy="' + num(o.cy) + '" rx="' + num(o.rx) + '" ry="' + num(o.ry) + '"' + at + "/>");
      } else if (o.k === "rect") {
        out.push('<rect x="' + num(o.x) + '" y="' + num(o.y) + '" width="' + num(o.w) + '" height="' + num(o.h) + '"' +
          (o.r ? ' rx="' + num(o.r) + '"' : "") + at + "/>");
      } else if (o.k === "line") {
        out.push('<line x1="' + num(o.x1) + '" y1="' + num(o.y1) + '" x2="' + num(o.x2) + '" y2="' + num(o.y2) +
          '" stroke="' + (o.s || P.ink) + '" stroke-width="' + num(o.sw) + '" stroke-linecap="round"/>');
      }
    }
    out.push("</svg>");
    return out.join("");
  }

  /* ---------------- Canvas 렌더러 (PNG 카드용) ---------------- */
  function roundRectPath(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    if (!rr) { ctx.rect(x, y, w, h); return; }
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

  function draw(ctx, key, x, y, size) {
    var list = ops(key);
    var sc = size / 240;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(sc, sc);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (var i = 0; i < list.length; i++) {
      var o = list[i];
      if (o.k === "path") {
        var p = new Path2D(o.d);
        if (o.f) { ctx.fillStyle = o.f; ctx.fill(p); }
        if (o.s && o.sw) { ctx.strokeStyle = o.s; ctx.lineWidth = o.sw; ctx.stroke(p); }
        continue;
      }
      ctx.beginPath();
      if (o.k === "circle") ctx.arc(o.cx, o.cy, o.r, 0, Math.PI * 2);
      else if (o.k === "ellipse") ctx.ellipse(o.cx, o.cy, o.rx, o.ry, 0, 0, Math.PI * 2);
      else if (o.k === "rect") roundRectPath(ctx, o.x, o.y, o.w, o.h, o.r);
      else if (o.k === "line") { ctx.moveTo(o.x1, o.y1); ctx.lineTo(o.x2, o.y2); }
      if (o.f) { ctx.fillStyle = o.f; ctx.fill(); }
      if (o.s && o.sw) { ctx.strokeStyle = o.s; ctx.lineWidth = o.sw; ctx.stroke(); }
    }
    ctx.restore();
  }

  /* ---------------- HTML ---------------- */
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  function tier(key) { return TIERS[key] || TIERS.meh; }

  /* 판정 카드 안에 들어가는 리액션 블록 */
  function markup(key, quote) {
    var t = tier(key), scale = "", i;
    for (i = 1; i <= 5; i++) scale += '<i class="' + (i <= t.rank ? "on" : "") + '"></i>';
    return '<div class="mood" data-mood="' + t.key + '" style="--mood:' + t.color + ";--mood-soft:" + t.soft + '">' +
      '<div class="mood-fig">' + svgOf(t.key) + "</div>" +
      '<div class="mood-say">' +
        '<div class="mood-top"><span class="mood-tag">김명세 대리<b>· ' + t.name + '</b></span>' +
        '<span class="mood-scale" aria-hidden="true">' + scale + "</span></div>" +
        '<p class="mood-quote">' + esc(quote || t.quote) + "</p>" +
      "</div></div>";
  }

  /* 정적 목업 등 [data-mood-fig="cheers"] 자리를 채웁니다 */
  function hydrate() {
    var nodes = document.querySelectorAll("[data-mood-fig]");
    for (var i = 0; i < nodes.length; i++) {
      nodes[i].innerHTML = svgOf(nodes[i].getAttribute("data-mood-fig") || "cheers");
    }
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hydrate);
    else hydrate();
  }

  root.MyeongseMood = {
    tiers: TIERS,
    tier: tier,
    markup: markup,
    svg: svgOf,
    draw: draw,
    keys: ["cheers", "happy", "meh", "sweat", "broke"]
  };
})(typeof window !== "undefined" ? window : globalThis);
