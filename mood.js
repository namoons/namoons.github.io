/*!
 * 명세 — 조선 계급 5단계 캐릭터 리액션
 *
 * 계산 결과의 금액·판정에 따라 조선 인물의 계급과 사극 대사가 바뀝니다.
 * 캐릭터는 손그림 PNG(assets/char/, 투명 배경) 한 장씩이고, 화면(SVG 대신 <img>)과
 * PNG 공유 카드(Canvas drawImage)가 같은 그림을 씁니다.
 *
 *   cheers  영의정 등극   — 큰 환급·큰 절세·큰 인상
 *   happy   양반의 품격   — 무난한 이득, 요건 유지
 *   meh     상민의 한숨   — 겨우 엽전 한 닢
 *   sweat   거지꼴 직전   — 한 끗 차이 경계선
 *   broke   짚신 거지 확정 — 추징·탈락·미지급
 */
(function (root) {
  "use strict";

  var BASE = "/assets/char/";

  var TIERS = {
    cheers: {
      key: "cheers", name: "영의정 등극", short: "영의정", hanja: "相", rank: 5,
      color: "#9E2A2B", soft: "#FBEDE9", ink: "#FFFFFF",
      fig: "tier1_minister",
      quote: "천하의 영의정! 국고가 내 곳간으로 쏟아지는구나!"
    },
    happy: {
      key: "happy", name: "양반의 품격", short: "양반", hanja: "班", rank: 4,
      color: "#2E5F9E", soft: "#EAF1FA", ink: "#FFFFFF",
      fig: "tier2_yangban",
      quote: "곳간이 넉넉하니 부채질이 절로 나는도다."
    },
    meh: {
      key: "meh", name: "상민의 한숨", short: "상민", hanja: "民", rank: 3,
      color: "#6E7A33", soft: "#F3F5E7", ink: "#FFFFFF",
      fig: "tier3_sangmin",
      quote: "에게~~ 엽전 한 닢이라니… 주막 국밥 한 그릇도 못 사 먹겠네!"
    },
    sweat: {
      key: "sweat", name: "거지꼴 직전", short: "평민", hanja: "民", rank: 2,
      color: "#B06A16", soft: "#FBF1E1", ink: "#FFFFFF",
      fig: "tier4_peasant",
      quote: "거지꼴 직전! 호패 뺏기고 저잣거리 나앉을 판이오!"
    },
    broke: {
      key: "broke", name: "짚신 거지 확정", short: "거지", hanja: "乞", rank: 1,
      color: "#7C3B2E", soft: "#F6ECE7", ink: "#FFFFFF",
      fig: "tier5_beggar",
      quote: "거지꼴 확정… 털린 것은 내 영혼인가 엽전인가ㅠ"
    }
  };

  var CHARACTER = "김명세";

  function tier(key) { return TIERS[key] || TIERS.meh; }
  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function src(key) { var t = tier(key); return BASE + t.fig + ".png"; }

  /* ---------------- 이미지 캐시 ---------------- */
  var CACHE = {};

  /* 같은 그림은 한 번만 내려받습니다. 화면·공유 카드가 같은 Image 객체를 씁니다. */
  function image(key) {
    var t = tier(key), c = CACHE[t.fig];
    if (c) return c;
    var im = new Image();
    im.decoding = "async";
    im.alt = "";
    im.src = src(t.key);
    CACHE[t.fig] = im;
    CACHE[t.key] = im;
    return im;
  }

  /* PNG 카드를 그리기 전에 그림이 다 도착했는지 기다립니다(실패해도 계속 진행). */
  function preload(keys) {
    var list = [];
    (keys && keys.length ? keys : Object.keys(TIERS)).forEach(function (k) {
      var im = image(k);
      if (list.indexOf(im) < 0) list.push(im);
    });
    if (typeof Promise === "undefined") return null;
    return Promise.all(list.map(function (im) {
      if (im.complete) return null;
      return new Promise(function (res) {
        var done = function () { res(true); };
        im.addEventListener("load", done, { once: true });
        im.addEventListener("error", done, { once: true });
      });
    }));
  }

  /* ---------------- HTML ---------------- */
  /* 판정 카드 안에 들어가는 리액션 블록 */
  function markup(key, quote) {
    var t = tier(key), scale = "", i;
    for (i = 1; i <= 5; i++) scale += '<i class="' + (i <= t.rank ? "on" : "") + '"></i>';
    return '<div class="mood" data-mood="' + t.key + '" style="--mood:' + t.color + ";--mood-soft:" + t.soft + '">' +
      '<div class="mood-fig">' +
        '<img src="' + src(t.key) + '" alt="" width="640" height="640" decoding="async">' +
        '<span class="mood-seal" aria-hidden="true">' + t.hanja + "</span>" +
      "</div>" +
      '<div class="mood-say">' +
        '<div class="mood-top"><span class="mood-tag">' + CHARACTER + " <b>· " + t.name + "</b></span>" +
        '<span class="mood-scale" aria-hidden="true">' + scale + "</span></div>" +
        '<p class="mood-quote">' + esc(quote || t.quote) + "</p>" +
      "</div></div>";
  }

  /* 정적 목업 등 [data-mood-fig="cheers"] 자리를 채웁니다 */
  function figOf(key) {
    var t = tier(key);
    return '<img src="' + src(t.key) + '" alt="" width="640" height="640" decoding="async">';
  }

  function hydrate() {
    var nodes = document.querySelectorAll("[data-mood-fig]");
    for (var i = 0; i < nodes.length; i++) {
      var k = nodes[i].getAttribute("data-mood-fig") || "cheers";
      var t = tier(k);
      nodes[i].innerHTML = figOf(k);
      nodes[i].style.setProperty("--mood", t.color);
    }
  }
  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", hydrate);
    else hydrate();
  }

  /* ---------------- Canvas 렌더러 (PNG 카드용) ---------------- */
  /* 그림이 아직 안 왔으면 false — 부르는 쪽이 preload 뒤에 그립니다. */
  function draw(ctx, key, x, y, size) {
    var im = image(key);
    if (!im.complete || !im.naturalWidth) return false;
    ctx.drawImage(im, x, y, size, size);
    return true;
  }

  root.MyeongseMood = {
    tiers: TIERS,
    character: CHARACTER,
    tier: tier,
    markup: markup,
    fig: figOf,
    image: image,
    preload: preload,
    draw: draw,
    keys: ["cheers", "happy", "meh", "sweat", "broke"]
  };
})(typeof window !== "undefined" ? window : globalThis);
