/* ITSYOU 홈페이지 — 내용(content)을 받아 화면을 그린다.
 * 내용은 서버(구글 시트)에서 받고, 안 되면 content.json 을 쓴다.
 * 관리자 미리보기: window.SITE_PREVIEW(내용, 주소, 강조할곳)
 */
(function () {
  'use strict';
  var API_URL = window.ITSYOU_API || '';       // Apps Script 웹 앱 주소 (배포 후 index.html 에서 넣는다)
  var PRACTICE_KEY = 'itsyou_practice';        // 연습 모드에서 관리자가 저장한 내용
  var CACHE_KEY = 'itsyou_cache';
  var C = null, ROUTE = '', PREVIEW = /[?&]preview/.test(location.search);
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function br(s) { return esc(s).replace(/\n/g, '<br>'); }
  function img(u, w) {
    if (!u) return '';
    if (/^[\w-]{25,}$/.test(u)) return 'https://drive.google.com/thumbnail?id=' + u + '&sz=w' + (w || 1600);
    return u;
  }
  function href(to) {
    if (!to) return '';
    var m = String(to).match(/^(page|cat|product|url):(.*)$/);
    if (!m) return to;
    if (m[1] === 'url') return m[2];
    if (m[1] === 'page' && m[2] === 'home') return '#/';
    return '#/' + m[1] + '/' + m[2];
  }
  function ext(to) { return /^url:https?:/.test(to || '') || /^https?:/.test(to || ''); }
  function A(to, inner, cls) { if (!to) return ''; return '<a class="' + (cls || '') + '" href="' + esc(href(to)) + '"' + (ext(to) ? ' target="_blank" rel="noopener"' : '') + '>' + inner + '</a>'; }
  function btn(t, to, cls) { return t && to ? A(to, esc(t) + ' <span class="ms">north_east</span>', 'btn ' + (cls || '')) : ''; }
  function ytId(u) { var m = String(u || '').match(/(?:youtu\.be\/|v=|embed\/|shorts\/)([\w-]{11})/); return m ? m[1] : ''; }
  function attr(i) { return ' data-sec="' + i + '"'; }

  /* ---------- 데이터 ---------- */
  function fetchRetry(url, n, wait) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .catch(function (e) { if (n <= 1) throw e; return new Promise(function (ok) { setTimeout(ok, wait); }).then(function () { return fetchRetry(url, n - 1, wait * 1.6); }); });
  }
  function load() {
    if (location.hash === '#admin') { location.replace('admin.html'); return; }
    if (PREVIEW) return; // 미리보기는 관리자가 내용을 밀어 넣는다
    var done = false;
    function show(c) { if (done || !c) return; done = true; C = c; route(); document.documentElement.classList.remove('cwait'); }
    if (!API_URL) {
      var p = null; try { p = JSON.parse(localStorage.getItem(PRACTICE_KEY) || 'null'); } catch (e) {}
      if (p) return show(p);
      return fetchRetry('content.json?v=' + Date.now(), 3, 600).then(show).catch(function () { alert('내용을 불러오지 못했습니다. 새로 고침해 주세요.'); });
    }
    fetchRetry(API_URL + '?action=content&t=' + Date.now(), 4, 600).then(function (j) {
      if (!j || !j.ok || !j.content) throw new Error('bad');
      try { localStorage.setItem(CACHE_KEY, JSON.stringify(j.content)); } catch (e) {}
      show(j.content);
    }).catch(function () {
      var c = null; try { c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) {}
      if (c) show(c); else fetchRetry('content.json', 3, 600).then(show);
    });
    setTimeout(function () { // 3초가 지나도 안 오면 기억해 둔 내용으로
      if (done) return; var c = null; try { c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); } catch (e) {}
      if (c) show(c);
    }, 3000);
  }

  /* ---------- 메뉴 ---------- */
  function catProducts(cat) {
    var ids = (C.order || []).filter(function (id) { return C.products[id]; });
    Object.keys(C.products).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); });
    return ids.filter(function (id) { var p = C.products[id]; return p && !p.hidden && (!cat || p.cat === cat); });
  }
  function kidsOf(item) { // 카테고리 메뉴는 그 카테고리 제품을 자동으로 하위 메뉴로
    var k = (item.kids || []).slice();
    var m = String(item.to || '').match(/^cat:(.+)$/);
    if (m && !k.length && item._depth > 0) k = catProducts(m[1]).map(function (id) { var p = C.products[id]; return { label: (p.brand && p.brand !== 'ANY' ? p.brand + ' ' : '') + p.model + (p.tags && p.brand === 'RICOH' ? ' ' + p.tags : ''), to: 'product:' + id, kids: [] }; });
    return k;
  }
  function drawHeader() {
    var S = C.site || {}, menu = C.menu || [];
    var nav = menu.map(function (m) { return '<li><a href="' + esc(href(m.to)) + '"' + (ext(m.to) ? ' target="_blank" rel="noopener"' : '') + '>' + esc(m.label) + '</a></li>'; }).join('');
    var mega = menu.filter(function (m) { return (m.kids || []).length; }).map(function (m) {
      return '<div class="col"><b>' + esc(m.label) + '</b>' + m.kids.map(function (k) {
        k._depth = 1; var sub = kidsOf(k);
        return '<a class="' + (sub.length ? 'grp' : '') + '" href="' + esc(href(k.to)) + '">' + esc(k.label) + '</a>' + (sub.length ? '<div class="sub">' + sub.map(function (s) { return '<a href="' + esc(href(s.to)) + '">' + esc(s.label) + '</a>'; }).join('') + '</div>' : '');
      }).join('') + '</div>';
    }).join('');
    var mob = menu.map(function (m) {
      if (!(m.kids || []).length) return A(m.to, esc(m.label));
      return '<details><summary>' + esc(m.label) + '<span class="ms">expand_more</span></summary>' + m.kids.map(function (k) { k._depth = 1; var sub = kidsOf(k); return A(k.to, esc(k.label)) + (sub.length ? '<div class="sub">' + sub.map(function (s) { return A(s.to, esc(s.label)); }).join('') + '</div>' : ''); }).join('') + '</details>';
    }).join('');
    $('#hd').innerHTML = '<div class="in"><a class="logo" href="#/"><img src="' + esc(img(S.logo)) + '" alt="' + esc(S.name || 'ITSYOU') + '"></a><ul class="gnb">' + nav + '</ul><div class="tools"><a href="tel:' + esc(S.phone || '') + '" title="전화"><span class="ms">call</span></a><button id="mOpen" aria-label="전체 메뉴"><span class="ms">menu</span></button></div></div><div class="mega"><div class="in">' + mega + '</div></div>';
    $('#mnav').innerHTML = '<div class="top"><img src="' + esc(img(S.logo)) + '" alt=""><button id="mClose" aria-label="닫기"><span class="ms">close</span></button></div>' + mob;
    var hd = $('#hd');
    $('.gnb', hd).addEventListener('mouseenter', function () { hd.classList.add('open'); });
    hd.addEventListener('mouseleave', function () { hd.classList.remove('open'); });
    $('#mOpen').onclick = function () { if (innerWidth > 1024) hd.classList.toggle('open'); else $('#mnav').classList.add('on'); };
    $('#mClose').onclick = function () { $('#mnav').classList.remove('on'); };
    $$('#mnav a').forEach(function (a) { a.addEventListener('click', function () { $('#mnav').classList.remove('on'); }); });
    $$('.mega a', hd).forEach(function (a) { a.addEventListener('click', function () { hd.classList.remove('open'); }); });
  }
  function drawFooter() {
    var S = C.site || {};
    var info = [['주소', S.address], ['상호', S.company], ['사업자 등록번호', S.bizNo], ['대표번호', S.phone], ['팩스', S.fax], ['개인정보 보호 책임자', S.privacy], ['대표 메일', S.email]].filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ' : ' + esc(x[1]); }).join(' &nbsp;|&nbsp; ');
    $('#ft').innerHTML = '<div class="wrap"><div class="in"><div><a class="logo" href="#/"><img src="' + esc(img(S.logo)) + '" alt=""></a><p class="info">' + info + '</p><div class="btns"><a href="#/page/contact">온라인 문의</a>' + (S.catalog ? '<a href="' + esc(img(S.catalog)) + '" target="_blank" rel="noopener">회사소개서 받기</a>' : '<a href="#/page/contact">회사소개서 받기</a>') + '</div></div>' +
      '<div><div class="tel">' + esc(S.phone || '') + '</div><dl>' + [['근무시간', S.hours], ['주차안내', S.parking], ['휴무안내', S.holiday]].filter(function (x) { return x[1]; }).map(function (x) { return '<div><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>'; }).join('') + '</dl>' +
      ((S.family || []).length ? '<select onchange="if(this.value)window.open(this.value)"><option value="">FAMILY SITE</option>' + S.family.map(function (f) { return '<option value="' + esc(f.url) + '">' + esc(f.label) + '</option>'; }).join('') + '</select>' : '') + '</div></div>' +
      '<div class="cp"><span>' + esc(S.copyright || '') + '</span></div></div>';
    $('#float').innerHTML = (S.kakao ? '<a class="kk" href="' + esc(S.kakao) + '" target="_blank" rel="noopener">카카<br>오톡</a>' : '<a class="kk" href="#/page/contact">카카<br>오톡</a>') + '<a class="bz" href="#/page/contact">기업<br>상담</a><button class="up" onclick="scrollTo(0,0)" aria-label="맨 위로"><span class="ms">arrow_upward</span></button>';
  }

  /* ---------- 구역(섹션) 그리기 ---------- */
  var R = {};
  function T(s, extra) { // 가운데 제목
    if (!s.title && !s.text && !s.label) return '';
    return '<div class="ttl">' + (s.label ? '<span class="lb">' + esc(s.label) + '</span>' : '') + (s.title ? '<h2>' + esc(s.title) + '</h2>' : '') + (s.text ? '<p>' + esc(s.text) + '</p>' : '') + (extra || '') + '</div>';
  }
  R.heroVideo = function (s) {
    var id = ytId(s.video), sl = s.slides || [];
    var bg = id ? 'https://i.ytimg.com/vi/' + id + '/maxresdefault.jpg' : img(s.img, 2400);
    return '<section class="hv" style="background-image:url(\'' + esc(bg) + '\')' + (id && s.img ? ',url(\'' + esc(img(s.img, 2400)) + '\')' : '') + '">' +
      (id ? '<iframe src="https://www.youtube.com/embed/' + id + '?autoplay=1&mute=1&loop=1&playlist=' + id + '&controls=0&playsinline=1&rel=0&vq=hd720&iv_load_policy=3&disablekb=1&enablejsapi=1&origin=' + encodeURIComponent(location.origin) + '" id="hvYt" allow="autoplay; encrypted-media; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" title="소개 영상"></iframe>' : '') +
      '<div class="slides">' + sl.map(function (x, i) {
        return '<div class="sl' + (i ? '' : ' on') + '"><div class="wrap">' + (x.small || x.text ? '<small>' + esc(x.small || '') + (x.small && x.text ? ' ' : '') + esc(x.text || '') + '</small>' : '') +
          '<h2>' + br(x.big) + '</h2>' + (x.big2 ? '<p class="b2l">' + br(x.big2) + '</p>' : '') + (x.icon ? '<span class="ms hic">' + esc(x.icon) + '</span>' : '') + (x.btn && x.link ? A(x.link, esc(x.btn), 'hbtn') : '') + '</div></div>';
      }).join('') + '</div>' +
      (sl.length > 1 ? '<div class="dots">' + sl.map(function (x, i) { return '<button aria-label="' + (i + 1) + '번" class="' + (i ? '' : 'on') + '" data-i="' + i + '"></button>'; }).join('') + '</div>' : '') + '</section>';
  };
  R.intro = function (s) { return '<section class="sec"><div class="wrap">' + T(s, s.btn ? '<div style="margin-top:24px">' + btn(s.btn, s.link) + '</div>' : '') + '</div></section>'; };
  R.cards = function (s) {
    var st = s.style || '';
    return '<section class="sec' + (st === '' ? ' cream' : '') + '"><div class="wrap">' + T(s) + '<div class="cards ' + esc(st) + '">' + (s.items || []).map(function (c) {
      var inner = '<div class="im">' + (c.img ? '<img loading="lazy" src="' + esc(img(c.img, 1200)) + '" alt="' + esc(c.title) + '">' : '') + '</div><div class="tx">' + (st === '' && c.btn ? '<span class="more">' + esc(c.btn) + '</span>' : '') + '<h3>' + esc(c.title) + '</h3><p>' + br(c.text) + '</p></div>';
      return c.link ? A(c.link, inner, 'card') : '<div class="card">' + inner + '</div>';
    }).join('') + '</div>' + (s.btn ? '<div class="center" style="margin-top:40px">' + btn(s.btn, s.link, 'dark') + '</div>' : '') + '</div></section>';
  };
  R.iconRow = function (s) {
    if (s.style === 'circle') return '<section class="sec soft"><div class="wrap">' + T(s) + '<div class="circles">' + (s.items || []).map(function (c) { return '<div><span class="ms">' + esc(c.icon || 'star') + '</span><h3>' + esc(c.title) + '</h3><p>' + br(c.text) + '</p></div>'; }).join('') + '</div></div></section>';
    return '<section class="sec cream"><div class="wrap">' + T(s) + '<div class="irow">' + (s.items || []).map(function (c) { return '<div><span class="ms">' + esc(c.icon || 'star') + '</span><h3>' + esc(c.title) + '</h3><p>' + esc(c.text) + '</p>' + btn(c.btn, c.link) + '</div>'; }).join('') + '</div></div></section>';
  };
  R.feature = function (s) {
    return '<section class="feat"><div class="l"><h2>' + br(s.title) + '</h2><hr><p>' + br(s.text) + '</p>' + btn(s.btn, s.link, 'blue') + '</div><div class="r" style="background-image:url(\'' + esc(img(s.img, 1600)) + '\')"><div><h3>' + esc(s.imgTitle) + '</h3><p>' + esc(s.imgText) + '</p></div></div></section>';
  };
  R.stats = function (s) {
    var it = s.items || [];
    if (s.style === 'blue') return '<section class="stats blue" style="--n:' + it.length + '">' + it.map(function (x) { return '<div>' + (x.icon ? '<span class="ms">' + esc(x.icon) + '</span>' : '') + '<b>' + esc(x.num) + '</b><span>' + esc(x.label) + '</span></div>'; }).join('') + '</section>';
    return '<section class="sec tight"><div class="wrap"><div class="stats plain" style="--n:' + it.length + '">' + it.map(function (x) { return '<div><b>' + esc(x.num) + '</b><span>' + esc(x.label) + '</span><p>' + br(x.text) + '</p></div>'; }).join('') + '</div></div></section>';
  };
  R.split = function (s) {
    return '<section class="sec"><div class="wrap split"><div>' + (s.label ? '<span class="lbl">' + esc(s.label) + '</span>' : '') + '<h2>' + esc(s.title) + (s.title2 ? '<em>' + esc(s.title2) + '</em>' : '') + '</h2></div><div>' + (s.subtitle ? '<h4>' + esc(s.subtitle) + '</h4>' : '') + '<p class="pre">' + esc(s.text) + '</p>' + (s.btn ? btn(s.btn, s.link, s.dark ? 'wide' : '') : '') + '</div></div></section>';
  };
  R.infoTable = function (s) {
    return '<section class="sec tight"><div class="wrap itable"><div class="im">' + (s.img ? '<img src="' + esc(img(s.img, 1000)) + '" alt="">' : '') + '</div><div><dl>' + (s.rows || []).map(function (r) { return '<div><dt>' + esc(r.k) + '</dt><dd>' + br(r.v) + '</dd></div>'; }).join('') + '</dl>' + btn(s.btn, s.link, 'blue') + '</div></div></section>';
  };
  R.imageBand = function (s) {
    return '<section class="band' + (s.gray || !s.img ? ' gray' : '') + '" style="' + (s.img ? 'background-image:url(\'' + esc(img(s.img, 2400)) + '\')' : '') + '"><div>' + (s.label ? '<small>' + esc(s.label) + '</small>' : '') + '<h2>' + esc(s.title) + '</h2></div></section>';
  };
  R.numbered = function (s) {
    return '<section class="sec"><div class="wrap">' + T(s) + '<div class="nums">' + (s.items || []).map(function (x, i) { return '<div><b>' + ('0' + (i + 1)).slice(-2) + '</b><h3>' + esc(x.title) + '</h3><h4>' + esc(x.sub) + '</h4><p>' + br(x.text) + '</p></div>'; }).join('') + '</div>' + (s.btn ? '<div style="margin-top:30px">' + btn(s.btn, s.link, 'blue') + '</div>' : '') + '</div></section>';
  };
  R.banner2 = function (s) {
    var box = s.style === 'boxes';
    var inner = '<div class="b2' + (box ? ' boxes' : '') + '">' + (s.items || []).map(function (x) { return '<div><h3>' + esc(x.title) + '</h3><p>' + br(x.text) + '</p>' + btn(x.btn, x.link) + '</div>'; }).join('') + '</div>';
    return box ? '<section class="sec tight"><div class="wrap">' + inner + '</div></section>' : '<section class="sec tight"><div class="wrap">' + inner + '</div></section>';
  };
  R.profile = function (s) {
    return '<section class="sec"><div class="wrap">' + T(s) + '<div class="prof"><div class="im">' + (s.img ? '<img loading="lazy" src="' + esc(img(s.img, 1200)) + '" alt="">' : '') + '</div><div><h3>' + esc(s.heading) + '</h3><div class="body">' + esc(s.body) + '</div>' + (s.sign ? '<p class="sign">' + esc(s.sign) + '</p>' : '') + '</div></div></div></section>';
  };
  R.timeline = function (s) {
    return '<section class="sec"><div class="wrap">' + T(s) + '<div class="tl">' + (s.years || []).map(function (y) { return '<div><h3>' + esc(y.year) + '</h3><ul>' + (y.items || []).map(function (x) { return '<li><b>' + esc(x.m) + '</b><span>' + esc(x.t) + '</span></li>'; }).join('') + '</ul></div>'; }).join('') + '</div></div></section>';
  };
  R.accordion = function (s) {
    var it = s.items || [];
    var groups = [], gl = '';
    it.forEach(function (x) { if (x.group && groups.indexOf(x.group) < 0) groups.push(x.group); });
    var list = it.map(function (x) { return '<details data-g="' + esc(x.group || '') + '"><summary>' + (s.style === 'list' ? '' : '<span class="q">Q</span>') + '<span>' + esc(x.q) + '</span><span class="ms">expand_more</span></summary><div class="a">' + esc(x.a) + '</div></details>'; }).join('');
    if (groups.length > 1) gl = '<div class="chips"><button class="on" data-g="">전체</button>' + groups.map(function (g) { return '<button data-g="' + esc(g) + '">' + esc(g) + '</button>'; }).join('') + '</div>';
    if (s.style === 'side') return '<section class="sec"><div class="wrap acc side"><div class="l">' + (s.label ? '<span class="lbl">' + esc(s.label) + '</span>' : '') + '<h2>' + esc(s.title) + '</h2><p>' + br(s.text) + '</p>' + btn(s.btn, s.link) + '</div><div class="r">' + list + '</div></div></section>';
    return '<section class="sec"><div class="wrap">' + T(s) + gl + '<div class="acc ' + esc(s.style || '') + '" style="border-top:1px solid var(--ink)">' + list + '</div>' + (s.btn ? '<div class="center" style="margin-top:30px">' + btn(s.btn, s.link) + '</div>' : '') + '</div></section>';
  };
  R.steps = function (s) {
    var it = s.items || [];
    return '<section class="sec soft"><div class="wrap split"><div>' + (s.label ? '<span class="lbl">' + esc(s.label) + '</span>' : '') + '<h2>' + esc(s.title) + '</h2></div><div>' + (s.subtitle ? '<h4>' + esc(s.subtitle) + '</h4>' : '') + '<p>' + br(s.text) + '</p></div></div><div class="wrap"><div class="steps">' +
      it.map(function (x, i) { return (i ? '<div class="ar"><span class="ms">chevron_right</span></div>' : '') + '<div><span class="n">' + ('0' + (i + 1)).slice(-2) + '</span><span class="ms">' + esc(x.icon || 'check') + '</span><b>' + esc(x.title) + '</b>' + (x.sub ? '<small>' + esc(x.sub) + '</small>' : '') + '</div>'; }).join('') + '</div></div></section>';
  };
  R.columns = function (s) {
    var cs = s.cols || [];
    return '<section class="sec"><div class="wrap">' + (s.title ? '<div class="split" style="margin-bottom:40px"><div>' + (s.label ? '<span class="lbl">' + esc(s.label) + '</span>' : '') + '<h2>' + esc(s.title) + '</h2></div><div><p>' + br(s.text) + '</p>' + btn(s.btn, s.link) + '</div></div>' : '') +
      '<div class="cols" style="--n:' + Math.min(cs.length, 3) + '">' + cs.map(function (c) { return '<div><h4>' + esc(c.title) + '</h4><div class="box">' + esc(c.lines) + '</div></div>'; }).join('') + '</div></div></section>';
  };
  R.contact = function (s) {
    var S = C.site || {};
    return '<section class="sec"><div class="wrap ct"><div>' + (s.label ? '<span class="lbl">' + esc(s.label) + '</span>' : '') + '<h2>' + esc(s.title) + '</h2><dl><div><dt>주소</dt><dd>' + (s.place ? '<b>' + esc(s.place) + '</b><br>' : '') + esc(S.address) + '<br><small>' + esc(S.addressEn) + '</small></dd></div><div><dt>연락처</dt><dd class="tel">' + esc(S.phone) + '</dd></div><div><dt>대표 이메일</dt><dd>' + esc(S.email) + '</dd></div></dl>' + (s.map ? '<a class="btn map" href="' + esc(s.map) + '" target="_blank" rel="noopener">지도에서 보기 <span class="ms">map</span></a>' : '') + '</div>' +
      '<div class="items">' + (s.items || []).map(function (x) { return '<div><span class="ms">' + esc(x.icon || 'place') + '</span><div><h4>' + esc(x.title) + '</h4><p>' + esc(x.text) + '</p></div></div>'; }).join('') + '</div></div></section>';
  };
  R.form = function (s) {
    var subj = String(s.subjects || '').split('\n').filter(Boolean);
    var pre = (ROUTE.match(/[?&]subject=([^&]+)/) || [])[1];
    pre = pre ? decodeURIComponent(pre) : '';
    return '<section class="sec soft" id="inq"><div class="wrap fm"><div>' + (s.label ? '<span class="lbl">' + esc(s.label) + '</span>' : '') + '<h2>' + esc(s.title) + '</h2><p class="intro pre">' + esc(s.text) + '</p></div>' +
      '<form novalidate data-t="' + Date.now() + '"><label>회사명 / 성함 *<input name="nm" required maxlength="60"></label><label>연락처 *<input name="ph" required maxlength="20" inputmode="tel" placeholder="010-0000-0000"></label>' +
      '<label>이메일<input name="em" type="email" maxlength="80"></label><label>문의 종류<select name="sj">' + subj.map(function (x) { return '<option' + (pre && x === pre ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + (pre && subj.indexOf(pre) < 0 ? '<option selected>' + esc(pre) + '</option>' : '') + '</select></label>' +
      '<label class="full">문의 내용 *<textarea name="ms" required maxlength="2000" placeholder="관심 장비, 사용하실 소재, 원하시는 일정 등을 적어 주세요."></textarea></label>' +
      '<label class="hp" aria-hidden="true">홈페이지<input name="hp" tabindex="-1" autocomplete="off"></label>' +
      '<label class="agree full"><input type="checkbox" name="ag" required><span>[필수] 개인정보 수집·이용 동의 — 수집 항목: 회사명/성함, 연락처, 이메일, 문의 내용 · 목적: 문의 답변 · 보유 기간: 답변 완료 후 1년 · 동의하지 않으실 수 있으며, 이 경우 문의 접수가 되지 않습니다.</span></label>' +
      '<div class="full"><button class="btn dark" type="submit">문의 보내기 <span class="ms">send</span></button></div><p class="msg"></p></form></div></section>';
  };
  R.slider = function (s) {
    return '<section class="sec tight"><div class="wrap"><div class="slider">' + (s.items || []).map(function (x) { return '<a href="' + esc(href(x.link)) + '" style="background-image:url(\'' + esc(img(x.img, 1200)) + '\')"><small>' + esc(x.label) + '</small><h3>' + esc(x.title) + '</h3>' + (x.btn ? '<span class="btn">' + esc(x.btn) + ' <span class="ms">north_east</span></span>' : '') + '</a>'; }).join('') + '</div></div></section>';
  };
  R.awards = function (s) {
    return '<section class="sec"><div class="wrap">' + T(s) + (s.items || []).map(function (x) { return '<div class="awd"><div class="y"><h3>' + esc(x.year) + '</h3><p>' + esc(x.yearText) + '</p></div><div class="c"><div>' + (x.img ? '<img loading="lazy" src="' + esc(img(x.img, 1000)) + '" alt="">' : '') + '</div><div><small>' + esc(x.label) + '</small><h4>' + esc(x.sub) + '</h4><h3>' + esc(x.title) + '</h3><p>' + br(x.text) + '</p></div></div></div>'; }).join('') + '</div></section>';
  };
  R.awardSplit = function (s) {
    return '<section class="sec soft"><div class="wrap aws"><div>' + (s.label ? '<span class="lbl">' + esc(s.label) + '</span>' : '') + (s.badge ? '<span class="badge">' + esc(s.badge) + '</span>' : '') + '<h2>' + esc(s.title) + '<em>' + esc(s.title2) + '</em></h2><ul>' + (s.items || []).map(function (x) { return '<li><span class="ms">' + esc(x.icon || 'star') + '</span><div><h4>' + esc(x.title) + '</h4><p>' + br(x.text) + '</p></div></li>'; }).join('') + '</ul>' + btn(s.btn, s.link, 'dark') + '</div><div class="im" style="background-image:url(\'' + esc(img(s.img, 1400)) + '\')"></div></div></section>';
  };
  R.products = function (s) {
    var ids = catProducts(s.cat || '');
    if (!s.cat) ids = ids.slice().sort(function (a, b) { return String(C.products[b].updated || '').localeCompare(String(C.products[a].updated || '')); });
    ids = ids.slice(0, +s.limit || 8);
    return '<section class="sec"><div class="wrap">' + T(s) + plist(ids) + '</div></section>';
  };
  R.iconList = function (s) {
    return '<section class="sec"><div class="wrap"><div class="split"><div>' + (s.label ? '<span class="lbl">' + esc(s.label) + '</span>' : '') + '<h2>' + esc(s.title) + '</h2></div><div>' + (s.subtitle ? '<h4>' + esc(s.subtitle) + '</h4>' : '') + '<p>' + br(s.text) + '</p></div></div><div class="ilist">' + (s.items || []).map(function (x) { return '<div><span class="ms">' + esc(x.icon || 'star') + '</span><div><h4>' + esc(x.title) + '</h4><p>' + br(x.text) + '</p>' + (x.btn ? A(x.link, esc(x.btn) + ' ↗') : '') + '</div></div>'; }).join('') + '</div></div></section>';
  };
  R.files = function (s) {
    return '<section class="sec tight"><div class="wrap">' + T(s) + '<div class="files">' + (s.items || []).map(function (x) { return '<a href="' + esc(img(x.url)) + '" target="_blank" rel="noopener"><span class="ms">download</span><span>' + esc(x.title) + '</span><small>' + esc(x.note) + '</small></a>'; }).join('') + '</div></div></section>';
  };
  R.text = function (s) { return '<section class="sec"><div class="wrap"><div class="rich">' + (s.title ? '<h2>' + esc(s.title) + '</h2>' : '') + esc(s.text) + '</div></div></section>'; };
  R.video = function (s) { var id = ytId(s.url); return '<section class="sec"><div class="wrap">' + T(s) + (id ? '<div class="vid"><iframe loading="lazy" src="https://www.youtube-nocookie.com/embed/' + id + '" allowfullscreen title="동영상"></iframe></div>' : '') + '</div></section>'; };
  R.gallery = function (s) { return '<section class="sec"><div class="wrap">' + T(s) + '<div class="gal">' + (s.imgs || []).map(function (u) { var x = typeof u === 'string' ? u : u.img; return '<img loading="lazy" data-zoom src="' + esc(img(x, 1000)) + '" alt="">'; }).join('') + '</div></div></section>'; };
  window.ITSYOU_RENDER = R;

  function plist(ids, n) {
    if (!ids.length) return '<div class="empty">등록된 제품을 준비하고 있습니다.</div>';
    return '<div class="plist" style="--n:' + (n || 4) + '">' + ids.map(function (id) {
      var p = C.products[id];
      return '<a class="pcard" href="#/product/' + esc(id) + '"><div class="im">' + (p.mainImg ? '<img loading="lazy" src="' + esc(img(p.mainImg, 900)) + '" alt="' + esc(p.model) + '">' : '<span class="ms" style="font-size:60px;color:#ccc">image</span>') + '</div><div class="tx">' + (p.brand ? '<span class="brand ' + esc(p.brand) + '">' + esc(p.brand) + '</span>' : '') + '<h3>' + esc(p.model) + '</h3><p>' + esc(p.subtitle) + '</p></div></a>';
    }).join('') + '</div>';
  }

  /* ---------- 페이지 ---------- */
  function findMenu(to) { // 메뉴에서 위치 찾기 → 같은 단계 메뉴(탭)
    var hit = null;
    (function rec(list, parent) { list.forEach(function (m) { if (hit) return; if (m.to === to && parent) hit = parent; rec(m.kids || [], m); }); })(C.menu || [], null);
    return hit;
  }
  function tabs(to) {
    var p = findMenu(to); if (!p || (p.kids || []).length < 2) return '';
    var seen = {};
    return '<nav class="tabs">' + p.kids.filter(function (k) { if (seen[k.to]) return false; seen[k.to] = 1; return true; }).map(function (k) { return '<a class="' + (k.to === to ? 'on' : '') + '" href="' + esc(href(k.to)) + '">' + esc(k.label) + '</a>'; }).join('') + '</nav>';
  }
  function subHero(h, to) {
    if (!h) return '';
    return '<section class="sh" style="background-image:url(\'' + esc(img(h.img, 2400)) + '\')"><div><h1>' + esc(h.en || '') + '</h1><p>' + esc(h.sub || '') + '</p></div></section>' + tabs(to);
  }
  function sections(list) {
    return (list || []).map(function (s, i) { if (s.hidden) return ''; var f = R[s.type]; var h = f ? f(s) : ''; return h.replace(/^<(section|div)/, '<$1' + attr(i)); }).join('');
  }
  function pagePage(id) {
    var P = C.pages[id];
    if (!P) return notFound();
    document.title = (id === 'home' ? '' : P.title + ' | ') + ((C.site || {}).seoTitle || 'ITSYOU');
    return (P.hero ? subHero(P.hero, 'page:' + id) : '') + sections(P.sections);
  }
  function catPage(id) {
    var c = C.cats[id]; if (!c) return notFound();
    document.title = c.label + ' | ' + ((C.site || {}).seoTitle || 'ITSYOU');
    return subHero({ en: c.en || c.label, sub: c.sub, img: c.img }, 'cat:' + id) + '<section class="sec"><div class="wrap">' + T({ title: c.label, text: c.intro || '' }) + plist(catProducts(id)) + '</div></section>';
  }
  function productPage(id) {
    var p = C.products[id]; if (!p) return notFound();
    document.title = (p.brand ? p.brand + ' ' : '') + p.model + ' ' + (p.subtitle || '') + ' | ' + ((C.site || {}).seoTitle || 'ITSYOU');
    var vid = ytId(p.video);
    var top = '<div class="pd-top"><div>' + (p.brand ? '<span class="brand ' + esc(p.brand) + '">' + esc(p.brand) + '</span>' : '') + '<h1>' + esc(p.model) + '</h1><div class="st">' + esc(p.subtitle) + '</div><hr><ul>' + (p.keypoints || []).map(function (k) { return '<li>' + esc(k) + '</li>'; }).join('') + '</ul>' + (p.tags ? '<div class="tags">' + esc(p.tags) + '</div>' : '') +
      '<div class="acts"><a class="btn dark" href="#/page/contact?subject=' + encodeURIComponent('견적 문의: ' + (p.brand ? p.brand + ' ' : '') + p.model) + '">견적 문의 <span class="ms">north_east</span></a>' + (p.brochure ? '<a class="btn" href="' + esc(img(p.brochure)) + '" target="_blank" rel="noopener">카탈로그 <span class="ms">download</span></a>' : '') + '</div></div>' +
      '<div class="vis">' + (vid ? '<iframe loading="lazy" src="https://www.youtube-nocookie.com/embed/' + vid + '" allowfullscreen title="' + esc(p.model) + ' 영상"></iframe>' : (p.mainImg ? '<img src="' + esc(img(p.mainImg, 1600)) + '" alt="' + esc(p.model) + '">' : '')) + '</div></div>';
    var h = '<div class="pd"><div class="wrap" data-sec="top">' + top + '</div><div class="wrap">' +
      (vid && p.mainImg ? '<div class="pd-main" data-sec="main"><img src="' + esc(img(p.mainImg, 1800)) + '" alt="' + esc(p.model) + '"></div>' : '') +
      (p.banner ? '<div class="pd-banner" data-sec="banner"><img src="' + esc(img(p.banner, 2400)) + '" alt=""></div>' : '') +
      (p.summary ? '<p class="pd-sum" data-sec="summary">' + esc(p.summary) + '</p>' : '');
    if ((p.features || []).length) h += '<div data-sec="features"><h2 class="h">주요 특징</h2><div class="pd-feat">' + p.features.map(function (f, i) { return '<div><b>' + ('0' + (i + 1)).slice(-2) + '</b><div><h3>' + esc(f.title) + '</h3><p>' + br(f.text) + '</p></div></div>'; }).join('') + '</div></div>';
    if ((p.images || []).length) h += '<div data-sec="images"><h2 class="h">제품 사진</h2><div class="pd-gal">' + p.images.map(function (u) { return '<img loading="lazy" data-zoom src="' + esc(img(u, 1200)) + '" alt="">'; }).join('') + '</div></div>';
    if ((p.specGroups || []).length || (p.specImgs || []).length) {
      h += '<div data-sec="specs"><h2 class="h">사양</h2><div class="pd-spec">' + (p.specGroups || []).map(function (g, gi) {
        return '<details' + (gi < 2 ? ' open' : '') + '><summary><span class="ms">settings</span><span>' + esc(g.title || '사양') + '</span><span class="ms">expand_more</span></summary><table>' + (g.rows || []).map(function (r) { return '<tr><th>' + esc(r[0]) + '</th><td>' + esc(r[1]) + '</td></tr>'; }).join('') + '</table></details>';
      }).join('') + '</div>' + ((p.specImgs || []).length ? '<div class="pd-specimg">' + p.specImgs.map(function (u) { return '<img loading="lazy" src="' + esc(img(u, 1200)) + '" alt="사양">'; }).join('') + '</div>' : '') + '</div>';
    }
    if ((p.materials || []).length || p.apps || (p.appImgs || []).length) {
      h += '<div data-sec="apps"><h2 class="h">적용 소재 · 활용 사례</h2>' + (p.apps ? '<p class="pd-apps">' + esc(p.apps) + '</p>' : '') + ((p.materials || []).length ? '<div class="pd-mat">' + p.materials.map(function (m) { return '<span>' + esc(m) + '</span>'; }).join('') + '</div>' : '') +
        ((p.appImgs || []).length ? '<div class="pd-gal" style="margin-top:22px">' + p.appImgs.map(function (u) { return '<img loading="lazy" data-zoom src="' + esc(img(u, 1200)) + '" alt="">'; }).join('') + '</div>' : '') + '</div>';
    }
    if ((p.faq || []).length) h += '<div data-sec="faq"><h2 class="h">자주 묻는 질문</h2><div class="acc">' + p.faq.map(function (f) { return '<details><summary><span class="q">Q</span><span>' + esc(f.q) + '</span><span class="ms">expand_more</span></summary><div class="a">' + esc(f.a) + '</div></details>'; }).join('') + '</div></div>';
    var rel = catProducts(p.cat).filter(function (x) { return x !== id; }).slice(0, 4);
    if (rel.length) h += '<div><h2 class="h">같은 분류의 제품</h2>' + plist(rel) + '</div>';
    h += '</div><div class="pd-cta"><h3>' + esc(p.model) + ' 도입을 검토 중이신가요?</h3><p>쇼룸 시연, 소재 테스트, 견적까지 전문 엔지니어가 안내해 드립니다.</p><a class="btn" href="#/page/contact?subject=' + encodeURIComponent('견적 문의: ' + (p.brand ? p.brand + ' ' : '') + p.model) + '">견적 문의하기</a><a class="btn" href="tel:' + esc((C.site || {}).phone || '') + '">' + esc((C.site || {}).phone || '') + '</a></div></div>';
    return h;
  }
  function notFound() { return '<section class="sec" style="padding-top:200px"><div class="wrap center"><h2>페이지를 찾을 수 없습니다</h2><p style="margin:16px 0 30px;color:#888">주소가 바뀌었거나 삭제된 페이지입니다.</p><a class="btn" href="#/">홈으로</a></div></section>'; }

  var heroTimer = null;
  function route(target) {
    ROUTE = location.hash.replace(/^#/, '') || '/';
    var path = ROUTE.split('?')[0], m, html, hero = false;
    if (path === '/' || path === '') { html = pagePage('home'); hero = true; }
    else if ((m = path.match(/^\/page\/([\w-]+)/))) { html = pagePage(m[1]); hero = !!(C.pages[m[1]] && C.pages[m[1]].hero); }
    else if ((m = path.match(/^\/cat\/([\w-]+)/))) { html = catPage(m[1]); hero = true; }
    else if ((m = path.match(/^\/product\/([\w-]+)/))) { html = productPage(m[1]); }
    else html = notFound();
    document.body.classList.toggle('nohero', !hero);
    var hd0 = $('#hd'); if (hd0) hd0.classList.remove('open');
    drawHeader(); drawFooter();
    $('#app').innerHTML = html;
    bind();
    if (!target) scrollTo(0, 0);
    else { var el = $('[data-sec="' + target + '"]'); if (el) { el.classList.add('pv-target'); el.scrollIntoView({ block: 'start' }); } }
    onScroll();
  }
  function bind() {
    // 첫 화면 문구 넘기기
    clearInterval(heroTimer);
    var sl = $$('.hv .sl'), dots = $$('.hv .dots button'), cur = 0;
    function go(i) { cur = (i + sl.length) % sl.length; sl.forEach(function (x, k) { x.classList.toggle('on', k === cur); }); dots.forEach(function (x, k) { x.classList.toggle('on', k === cur); }); }
    dots.forEach(function (d) { d.onclick = function () { go(+d.dataset.i); }; });
    if (sl.length > 1) heroTimer = setInterval(function () { go(cur + 1); }, 6000);
    // 메인 영상: 유튜브 재생 버튼이 보이는 처음 몇 초는 가리고, 실제로 재생되고 나서 보여 준다
    var yt = $('#hvYt');
    if (yt) {
      var shown = false, show = function () { if (shown) return; shown = true; setTimeout(function () { yt.classList.add('on'); }, 3500); };
      var hook = function () { try { new YT.Player('hvYt', { events: { onStateChange: function (e) { if (e.data === 1) show(); } } }); } catch (x) {} };
      if (window.YT && YT.Player) hook();
      else { window.onYouTubeIframeAPIReady = hook; if (!document.getElementById('ytApi')) { var sc = document.createElement('script'); sc.id = 'ytApi'; sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc); } }
      setTimeout(show, 7000); // 신호가 안 오면 조금 뒤에라도 보여 줌
    }
    // 자주 묻는 질문 분류
    $$('.chips').forEach(function (ch) { $$('button', ch).forEach(function (b) { b.onclick = function () { $$('button', ch).forEach(function (x) { x.classList.toggle('on', x === b); }); $$('details', ch.nextElementSibling).forEach(function (d) { d.style.display = !b.dataset.g || d.dataset.g === b.dataset.g ? '' : 'none'; }); }; }); });
    // 사진 크게 보기
    $$('[data-zoom]').forEach(function (im) { im.onclick = function () { var z = document.createElement('div'); z.className = 'zoom'; z.innerHTML = '<img src="' + im.src.replace(/sz=w\d+/, 'sz=w2400') + '" alt="">'; z.onclick = function () { z.remove(); }; document.body.appendChild(z); }; });
    // 문의 보내기
    $$('.fm form').forEach(function (f) { f.onsubmit = function (e) { e.preventDefault(); submitForm(f); }; });
  }
  function submitForm(f) {
    var msg = $('.msg', f), d = {}; $$('input,select,textarea', f).forEach(function (x) { d[x.name] = x.type === 'checkbox' ? x.checked : x.value.trim(); });
    msg.className = 'msg';
    if (!d.nm || !d.ph || !d.ms) { msg.textContent = '회사명/성함, 연락처, 문의 내용을 적어 주세요.'; msg.className = 'msg no'; return; }
    if (!/^[0-9+\-() ]{8,20}$/.test(d.ph)) { msg.textContent = '연락처를 숫자로 정확히 적어 주세요.'; msg.className = 'msg no'; return; }
    if (!d.ag) { msg.textContent = '개인정보 수집·이용에 동의해 주세요.'; msg.className = 'msg no'; return; }
    var body = { action: 'inquiry', nm: d.nm, ph: d.ph, em: d.em, sj: d.sj, ms: d.ms, hp: d.hp, t: +f.dataset.t, page: location.href };
    var b = $('button[type=submit]', f); b.disabled = true; msg.textContent = '보내는 중입니다…';
    var done = function () { msg.textContent = '문의가 접수되었습니다. 담당자가 빠르게 연락드리겠습니다.'; msg.className = 'msg ok'; f.reset(); b.disabled = false; };
    if (PREVIEW) { msg.textContent = '(미리보기에서는 보내지지 않습니다)'; b.disabled = false; return; }
    if (!API_URL) { try { var L = JSON.parse(localStorage.getItem('itsyou_practice_inq') || '[]'); body.at = new Date().toISOString(); L.unshift(body); localStorage.setItem('itsyou_practice_inq', JSON.stringify(L)); } catch (e) {} return done(); }
    fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) }).then(function (r) { return r.json(); })
      .then(function (j) { if (j && j.ok) done(); else throw new Error(j && j.error || '오류'); })
      .catch(function (e) { msg.textContent = '보내지 못했습니다(' + e.message + '). 잠시 후 다시 시도하시거나 ' + ((C.site || {}).phone || '') + ' 으로 전화 주세요.'; msg.className = 'msg no'; b.disabled = false; });
  }
  function onScroll() { var hd = $('#hd'); if (hd) hd.classList.toggle('solid', scrollY > 60); }

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('hashchange', function () { if (C) route(); });
  // 관리자 미리보기: 저장 전 내용을 밀어 넣는다
  window.SITE_PREVIEW = function (content, r, target) {
    C = content;
    if (r != null && location.hash !== '#' + r) { history.replaceState(null, '', '#' + r); }
    route(target);
    document.documentElement.classList.remove('cwait');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
})();
