/* ITSYOU 제품 정보 자동 추출기
 * 브라우저·Node·Google Apps Script(V8) 어디서나 같은 코드로 돌아간다 (DOM 사용 안 함).
 * extractProduct(url, html) → 정해진 제품 포맷
 * parsePastedText(text, url) → 리코처럼 자동 접속이 막힌 곳: 페이지 글을 복사·붙여넣기 했을 때
 */
var ITSYOU_EXTRACT = (function () {
  var VOID = { area:1, base:1, br:1, col:1, embed:1, hr:1, img:1, input:1, link:1, meta:1, source:1, track:1, wbr:1 };
  var SKIP = { script:1, style:1, noscript:1, svg:1, template:1 };

  function decode(s) {
    if (!s) return '';
    return String(s)
      .replace(/&#x([0-9a-f]+);/gi, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(+d); })
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&ndash;/g, '–').replace(/&mdash;/g, '—')
      .replace(/&times;/g, '×').replace(/&deg;/g, '°').replace(/&rsquo;|&lsquo;/g, "'").replace(/&rdquo;|&ldquo;/g, '"');
  }
  function clean(s) { return decode(s).replace(/[ ㅤ⠀]/g, ' ').replace(/[ \t\r\f\v]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim(); }
  function one(s) { return clean(s).replace(/\s+/g, ' '); }

  /* ---------- 아주 작은 HTML 파서 ---------- */
  function parse(html) {
    var root = { tag: '#root', attrs: {}, kids: [], parent: null };
    var cur = root, re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!doctype[^>]*>|<\/?([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|</gi, m;
    while ((m = re.exec(html))) {
      if (m[3] != null || m[0] === '<') { if (m[0].trim()) cur.kids.push({ text: m[0] }); else if (m[0].length) cur.kids.push({ text: ' ' }); continue; }
      if (!m[1]) continue;
      var tag = m[1].toLowerCase();
      if (m[0][1] === '/') {
        var n = cur; while (n && n.tag !== tag) n = n.parent;
        if (n && n.parent) cur = n.parent;
        continue;
      }
      var attrs = {}, ar = /([^\s=\/]+)(?:\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+)))?/g, a;
      while ((a = ar.exec(m[2] || ''))) attrs[a[1].toLowerCase()] = decode(a[3] != null ? a[3] : a[4] != null ? a[4] : a[5] != null ? a[5] : '');
      var el = { tag: tag, attrs: attrs, kids: [], parent: cur };
      if (SKIP[tag]) {
        var end = new RegExp('</' + tag + '\\s*>', 'ig'); end.lastIndex = re.lastIndex;
        var e = end.exec(html);
        el.raw = html.slice(re.lastIndex, e ? e.index : html.length);
        re.lastIndex = e ? end.lastIndex : html.length;
        cur.kids.push(el); continue;
      }
      // p, li 같은 것은 같은 것이 열리면 앞의 것을 닫는다
      if (/^(p|li|dt|dd|tr|td|th|option)$/.test(tag)) {
        var c = cur; while (c && c !== root && !/^(ul|ol|dl|table|tbody|thead|div|section|article|main|body)$/.test(c.tag)) { if (c.tag === tag || (tag === 'dd' && c.tag === 'dt') || (tag === 'dt' && c.tag === 'dd') || (tag === 'td' && c.tag === 'th') || (tag === 'th' && c.tag === 'td')) { cur = c.parent; break; } c = c.parent; }
      }
      cur.kids.push(el);
      if (!VOID[tag] && m[2].slice(-1) !== '/') cur = el;
    }
    return root;
  }
  function walk(n, fn) { if (fn(n) === false) return; if (n.kids) for (var i = 0; i < n.kids.length; i++) walk(n.kids[i], fn); }
  function all(n, sel) { var out = []; var tags = sel.split(','); walk(n, function (x) { if (x.tag && tags.indexOf(x.tag) >= 0) out.push(x); }); return out; }
  var BLOCK = /^(p|div|li|h[1-6]|br|tr|dt|dd|section|article|ul|ol|table|blockquote|figcaption)$/;
  function text(n) {
    var s = '';
    (function rec(x) {
      if (x.text != null) { s += x.text; return; }
      if (SKIP[x.tag]) return;
      if (x.tag === 'br') { s += '\n'; return; }
      if (x.tag === 'sup') { s += '^'; }
      if (BLOCK.test(x.tag)) s += '\n';
      if (x.kids) x.kids.forEach(rec);
      if (BLOCK.test(x.tag)) s += '\n';
      if (x.tag === 'td' || x.tag === 'th') s += ' ';
    })(n);
    return clean(s.replace(/\^/g, ''));
  }
  function hasAncestor(n, re) { for (var p = n.parent; p; p = p.parent) { if (re.test(p.tag) || re.test((p.attrs && (p.attrs['class'] || '') + ' ' + (p.attrs.id || '')) || '')) return true; } return false; }

  function absUrl(u, base) {
    if (!u) return '';
    u = u.trim();
    if (/^data:/.test(u)) return '';
    if (/^\/\//.test(u)) return 'https:' + u;
    if (/^https?:\/\//i.test(u)) {
      var w = u.match(/^(https?:\/\/[^\/]+)\/https?:\/\//); if (w) u = u.slice(w[1].length + 1);
      return u;
    }
    var mm = base.match(/^(https?:\/\/[^\/]+)(\/[^?#]*)?/); if (!mm) return u;
    if (u[0] === '/') return mm[1] + u;
    var dir = (mm[2] || '/').replace(/[^\/]*$/, '');
    return mm[1] + dir + u;
  }
  // 이미지 최적화 주소(/_vercel/image?url=, /_next/image?url=)는 원본 주소로 돌린다
  function origImg(u, base) {
    var m = u.match(/\/_(?:vercel|next)\/image\?url=([^&]+)/);
    if (m) { var o = decodeURIComponent(m[1]); return absUrl(o[0] === '/' || /^https?:/.test(o) ? o : '/' + o, base); }
    return u;
  }
  function brandOf(url, txt) {
    var h = (url.match(/^https?:\/\/([^\/]+)/i) || [])[1] || '';
    if (/ricoh/i.test(h)) return 'RICOH';
    if (/vulcan/i.test(h)) return 'VULCAN';
    if (/vicut/i.test(h)) return 'VICUT';
    if (/ricoh/i.test(txt)) return 'RICOH';
    if (/vulcan/i.test(txt)) return 'VULCAN';
    if (/vicut/i.test(txt)) return 'VICUT';
    return '';
  }
  function meta(root, key) {
    var v = '';
    walk(root, function (n) { if (n.tag === 'meta' && (n.attrs.property === key || n.attrs.name === key) && !v) v = n.attrs.content || ''; });
    return clean(v);
  }
  function isEnglish(s) { s = s || ''; var ko = (s.match(/[\uac00-\ud7a3]/g) || []).length, en = (s.match(/[A-Za-z]/g) || []).length; return en > 20 && ko < en * 0.1; }

  /* ---------- 표 → 사양 ---------- */
  function tableRows(t) {
    var rows = [];
    all(t, 'tr').forEach(function (tr) {
      var cells = tr.kids.filter(function (k) { return k.tag === 'td' || k.tag === 'th'; }).map(function (c) { return one(text(c)); });
      cells = cells.filter(function (c, i) { return c !== '' || i === 0; });
      if (cells.length && cells.join('').trim()) rows.push(cells);
    });
    return rows;
  }
  function specFromTable(t) {
    var rows = tableRows(t); if (!rows.length) return null;
    var w = 0; rows.forEach(function (r) { if (r.length > w) w = r.length; });
    var out = [], head = null;
    if (w >= 3) { head = rows[0]; rows = rows.slice(1); }
    rows.forEach(function (r) {
      if (r.length === 1) { if (r[0].length < 60) out.push([r[0], '']); return; }
      var k = r[0], v = r.slice(1).join(head ? ' / ' : ' ');
      if (k.length > 80) return;
      out.push([k, v]);
    });
    out = out.filter(function (r) { return r[0] || r[1]; });
    if (out.length < 2) return null;
    var g = { title: '사양', rows: out };
    if (head) g.title = head.slice(1).filter(Boolean).join(' / ') || '사양';
    return g;
  }

  /* ---------- 메인 ---------- */
  function extractProduct(url, html) {
    var root = parse(html || '');
    var P = { brand: '', model: '', subtitle: '', tags: '', keypoints: [], summary: '', video: '', mainImg: '', images: [],
      features: [], specGroups: [], materials: [], apps: '', appImgs: [], faq: [], source: url, lang: 'ko' };

    // JSON-LD
    var ld = [];
    walk(root, function (n) { if (n.tag === 'script' && /ld\+json/i.test(n.attrs.type || '')) { try { var j = JSON.parse(n.raw); (Array.isArray(j) ? j : (j['@graph'] || [j])).forEach(function (x) { ld.push(x); }); } catch (e) {} } });
    var prod = null; ld.forEach(function (x) { if (/Product/i.test(x['@type'] || '')) prod = x; if (/FAQPage/i.test(x['@type'] || '')) (x.mainEntity || []).forEach(function (q) { P.faq.push({ q: one(q.name || ''), a: clean((q.acceptedAnswer || {}).text || '') }); }); });

    // 본문 영역 (머리·꼬리·메뉴 빼기)
    var main = all(root, 'main')[0] || all(root, 'body')[0] || root;
    var junk = /(^|\s|-)(header|footer|nav|menu|breadcrumb|sidebar|cookie|modal|popup|related|share|social|search|copyright)(\s|-|$)/i;
    function ok(n) { if (/^(header|footer|nav|aside|form)$/.test(n.tag)) return false; for (var p = n; p; p = p.parent) { if (/^(header|footer|nav|aside)$/.test(p.tag)) return false; var c = p.attrs ? ((p.attrs['class'] || '') + ' ' + (p.attrs.id || '')) : ''; if (junk.test(c) && p !== main) return false; } return true; }

    var h1 = all(main, 'h1').filter(ok)[0];
    var title = (prod && prod.name) || meta(root, 'og:title') || (h1 && one(text(h1))) || one(text(all(root, 'title')[0] || { kids: [] }));
    title = title.replace(/\s*[—|–-]\s*(Vulcan Europe|Ricoh|RICOH|VICUT|Vicut).*$/i, '').replace(/\s+China$/i, '').trim();
    P.brand = brandOf(url, title + ' ' + (h1 ? text(h1) : ''));
    // 모델명: 영문 대문자+숫자 조합
    var MODEL = '(?:Pro\\s+)?[A-Z][A-Za-z]{0,7}[- ]?\\d{2,5}[A-Z]{0,4}';
    var mm = title.match(new RegExp('(' + MODEL + '(?:\\s*(?:&|\\/)\\s*' + MODEL + ')?)'));
    var hm = h1 ? one(text(h1)) : '';
    P.model = mm ? mm[1].replace(/\s+/g, ' ') : (hm || title);
    P.subtitle = title.replace(P.model, '').replace(P.brand, '').replace(/^[\s,·\-–—]+|[\s,·\-–—]+$/g, '').trim();
    if (!P.subtitle && hm && hm !== P.model) P.subtitle = hm.replace(P.model, '').trim();
    P.summary = (prod && clean(prod.description || '')) || meta(root, 'og:description') || meta(root, 'description');
    if (P.summary.length < 40 || /supplier in china|manufacturer,/i.test(P.summary)) P.summary = '';

    // 동영상
    walk(main, function (n) { if (!P.video && n.tag === 'iframe') { var s = n.attrs.src || n.attrs['data-src'] || ''; var y = s.match(/youtube(?:-nocookie)?\.com\/embed\/([\w-]{6,})/); if (y) P.video = 'https://www.youtube.com/watch?v=' + y[1]; } });
    if (!P.video) { var yy = html.match(/youtu(?:\.be\/|be\.com\/(?:watch\?v=|embed\/))([\w-]{11})/); if (yy) P.video = 'https://www.youtube.com/watch?v=' + yy[1]; }

    // 이미지
    var seen = {};
    function addImg(u, list) {
      u = origImg(absUrl(u, url), url);
      if (!u || seen[u]) return; if (/\.(svg|gif)(\?|$)/i.test(u)) return;
      if (/(logo|icon|favicon|sprite|arrow|bannerline|show_zuo|show_you|sousuo|email\.png|phone\.png|placeholder|flag)/i.test(u)) return;
      seen[u] = 1; list.push(u);
    }
    var og = meta(root, 'og:image'); if (og) addImg(og, P.images);
    if (prod && prod.image) [].concat(prod.image).forEach(function (u) { addImg(typeof u === 'string' ? u : u.url, P.images); });
    var lastH2 = '', APPIMG = /(적용|활용|응용|사례|application|sample|소재|material|working)/i;
    walk(main, function (im) {
      if (/^h[12]$/.test(im.tag)) { lastH2 = one(text(im)); return; }
      if (im.tag !== 'img' || !ok(im)) return;
      var w = +(im.attrs.width || 0), h = +(im.attrs.height || 0); if ((w && w < 120) || (h && h < 90)) return;
      var s = im.attrs['data-src'] || im.attrs['data-original'] || im.attrs['data-lazy-src'] || im.attrs.src || '';
      if (!s && im.attrs.srcset) s = im.attrs.srcset.split(',').pop().trim().split(' ')[0];
      addImg(s, APPIMG.test(lastH2) ? P.appImgs : P.images);
    });
    P.mainImg = P.images[0] || '';

    // 제목(h2/h3)별 묶음
    var heads = all(main, 'h2,h3,h4').filter(ok);
    function blockAfter(h) { // 다음 같은급 이상 제목 전까지의 형제 요소들
      var lvl = +h.tag[1], out = [], p = h.parent, i = p.kids.indexOf(h) + 1;
      for (; i < p.kids.length; i++) { var k = p.kids[i]; if (k.tag && /^h[1-6]$/.test(k.tag) && +k.tag[1] <= lvl) break; out.push(k); }
      if (!out.some(function (k) { return k.tag; }) && p.parent && p.kids.length <= 2) { // 제목만 감싼 div 인 경우 부모의 다음 형제
        var pp = p.parent, j = pp.kids.indexOf(p) + 1; for (; j < pp.kids.length && j < pp.kids.indexOf(p) + 3; j++) out.push(pp.kids[j]);
      }
      return out;
    }
    function textOf(list) { return clean(list.map(function (k) { return k.text != null ? k.text : text(k); }).join('\n')); }
    var FAQ = /(자주\s*묻는|FAQ|질문|question)/i, SPEC = /(사양|스펙|제원|spec|technical|parameter|매개변수)/i,
      MAT = /(소재|재료|material|media|적용\s*가능)/i, APP = /(적용|활용|응용|application|sample|사례|use case)/i,
      FEAT = /(특징|특성|장점|기능|feature|advantage|benefit|highlight|왜)/i;
    var curSec = '';
    heads.forEach(function (h) {
      var t = one(text(h)); if (!t || t.length > 120) return;
      if (h.tag === 'h2') curSec = t;
      var body = blockAfter(h), bt = textOf(body);
      if (h.tag === 'h2') {
        if (SPEC.test(t)) {
          body.forEach(function (b) { if (!b.tag) return; all(b, 'dl').forEach(function (dl) { var rows = [], k = null; dl.kids.forEach(function x(n) { if (n.tag === 'dt') k = one(text(n)); else if (n.tag === 'dd' && k != null) { rows.push([k, one(text(n))]); k = null; } else if (n.kids && n.tag === 'div') n.kids.forEach(x); }); if (rows.length) P.specGroups.push({ title: '사양', rows: rows }); }); });
        } else if (MAT.test(t) && !APP.test(t.replace(/적용\s*가능/, ''))) {
          body.forEach(function (b) { if (b.tag) all(b, 'li').forEach(function (li) { var x = one(text(li)); if (x && x.length < 60) P.materials.push(x); }); });
        } else if (APP.test(t) && !MAT.test(t)) {
          var ps = []; body.forEach(function (b) { if (b.tag) all(b, 'p').forEach(function (p) { var x = one(text(p)); if (x) ps.push(x); }); });
          if (ps.length) P.apps = ps.join('\n');
        }
        return;
      }
      if (MAT.test(t) && !FEAT.test(t)) { body.forEach(function (b) { if (b.tag) all(b, 'li').forEach(function (li) { var x = one(text(li)); if (x && x.length < 60 && P.materials.indexOf(x) < 0) P.materials.push(x); }); }); return; }
      if (/^(활용\s*사례|적용\s*사례|applications?)$/i.test(t)) { if (!P.apps && bt) P.apps = bt; return; }
      if (FAQ.test(curSec) && /[?？]$/.test(t)) { if (!P.faq.some(function (f) { return f.q === t; })) P.faq.push({ q: t, a: bt }); return; }
      if (SPEC.test(curSec) || MAT.test(curSec) && !FEAT.test(curSec)) return;
      if (bt && bt.length > 15 && bt.length < 900 && !/[?？]$/.test(t)) P.features.push({ title: t.replace(/^[-–•·\s]+/, ''), text: bt.split('\n').filter(Boolean).slice(0, 3).join(' ') });
    });

    // 핵심 요약(짧은 글머리표): h1 근처의 첫 ul
    if (h1) {
      var order = [], after = false, stop = false;
      walk(main, function (n) { if (stop) return false; if (n === h1) after = true; else if (after && n.tag === 'h2') { stop = true; return false; } else if (after && n.tag === 'li' && ok(n)) order.push(n); });
      order.slice(0, 8).forEach(function (li) { var x = one(text(li)); if (x && x.length <= 40 && P.keypoints.indexOf(x) < 0) P.keypoints.push(x); });
    }
    if (P.keypoints.some(function (x) { return /^(key features|technical|details|application|packing|tools|사양|특징|문의)/i.test(x); })) P.keypoints = [];
    if (P.keypoints.length > 6) P.keypoints = P.keypoints.slice(0, 6);

    // 표 → 사양
    all(main, 'table').filter(ok).forEach(function (t) { if (hasAncestor(t, /^table$/)) return; var g = specFromTable(t); if (g) P.specGroups.push(g); });
    // dl (제목 없이 있는 경우)
    if (!P.specGroups.length) all(main, 'dl').filter(ok).forEach(function (dl) { var rows = [], k = null; walk(dl, function (n) { if (n.tag === 'dt') k = one(text(n)); else if (n.tag === 'dd' && k != null) { rows.push([k, one(text(n))]); k = null; } }); if (rows.length > 2) P.specGroups.push({ title: '사양', rows: rows }); });

    // 특징이 없으면 본문 문단으로 대신
    if (!P.features.length) {
      var paras = all(main, 'p').filter(ok).map(function (p) { return one(text(p)); }).filter(function (x) { return x.length > 60 && x.length < 700; });
      paras.slice(0, 6).forEach(function (x) { var t = x.split(/(?<=[.!?。])\s/)[0]; P.features.push({ title: t.length < 70 ? t : '', text: t.length < 70 ? x.slice(t.length).trim() || x : x }); });
    }
    if (!P.summary) { var fp = all(main, 'p').filter(ok).map(function (p) { return one(text(p)); }).filter(function (x) { return x.length > 40; })[0]; P.summary = fp || ''; }

    if (!P.keypoints.length && P.specGroups[0]) P.keypoints = P.specGroups[0].rows.filter(function (r) { return r[1] && (r[0] + r[1]).length < 34 && !/model|모델|구성|유형|type/i.test(r[0]); }).slice(0, 4).map(function (r) { return r[0] + ' ' + r[1]; });
    // 이미 쓴 이미지는 갤러리에서 빼기, 너무 많으면 자르기
    P.appImgs = P.appImgs.filter(function (u) { return u !== P.mainImg; }).slice(0, 12);
    P.images = P.images.filter(function (u) { return P.appImgs.indexOf(u) < 0; }).slice(0, 12);
    P.features = P.features.slice(0, 12);
    P.features.forEach(function (f) { if (!f.title) { var m = f.text.match(/^(.{8,70}?[.!?])\s/); if (m) { f.title = m[1].replace(/[.!?]$/, ''); f.text = f.text.slice(m[0].length); } } });
    if (P.model && P.subtitle === '' ) { var rest = title.replace(P.model, '').replace(/\s+/g, ' ').trim(); if (rest && rest.length < 60) P.subtitle = rest; }
    P.lang = isEnglish([P.model + ' ' + P.subtitle, P.summary].concat(P.features.map(function (f) { return f.title + ' ' + f.text; })).join(' ')) ? 'en' : 'ko';
    return P;
  }

  /* ---------- 붙여넣기 글 → 제품 ---------- */
  function parsePastedText(t, url) {
    t = clean(String(t || '').replace(/\r/g, ''));
    var lines = t.split('\n').map(function (x) { return x.trim(); }).filter(Boolean);
    var P = { brand: brandOf(url || '', t), model: '', subtitle: '', tags: '', keypoints: [], summary: '', video: '', mainImg: '', images: [],
      features: [], specGroups: [], materials: [], apps: '', appImgs: [], faq: [], source: url || '', lang: 'ko' };
    var mi = -1;
    for (var i = 0; i < Math.min(lines.length, 40); i++) { var m = lines[i].match(/((?:Pro\s+)?[A-Z]{1,6}[- ]?\d{2,5}[A-Z]{0,4})/); if (m && lines[i].length < 60) { P.model = m[1]; mi = i; break; } }
    if (mi >= 0 && lines[mi + 1] && lines[mi + 1].length < 40) P.subtitle = lines[mi + 1];
    var spec = [], feats = [], key = [], k;
    var specMode = false;
    for (var j = Math.max(mi + 1, 0); j < lines.length; j++) {
      var L = lines[j];
      if (/^(사양|제품\s*사양|스펙|주요\s*사양|specifications?)$/i.test(L)) { specMode = true; continue; }
      var kv = L.match(/^([^:\t]{2,40})\s*[:\t]\s*(.{1,200})$/);
      if (kv) { spec.push([kv[1].trim(), kv[2].trim()]); continue; }
      if (specMode && L.length < 40 && lines[j + 1] && lines[j + 1].length < 160 && !/[.다]$/.test(L)) { spec.push([L, lines[j + 1]]); j++; continue; }
      if (L.length <= 40 && lines[j + 1] && lines[j + 1].length > 40 && !specMode) { feats.push({ title: L, text: lines[j + 1] }); j++; continue; }
      if (L.length <= 30 && key.length < 6 && !feats.length && j < mi + 10) { key.push(L); continue; }
      if (L.length > 60 && !P.summary) P.summary = L;
    }
    P.keypoints = key; P.features = feats.slice(0, 12);
    if (spec.length) P.specGroups.push({ title: '사양', rows: spec });
    P.lang = isEnglish(t.slice(0, 2000)) ? 'en' : 'ko';
    return P;
  }

  /* 번역할 글 모으기 / 되돌려 넣기 (서버에서 LanguageApp 으로 한 번에 번역) */
  function textsOf(P) {
    var a = [P.subtitle, P.summary, P.apps];
    P.keypoints.forEach(function (x) { a.push(x); });
    P.features.forEach(function (f) { a.push(f.title, f.text); });
    P.specGroups.forEach(function (g) { a.push(g.title); g.rows.forEach(function (r) { a.push(r[0], r[1]); }); });
    P.materials.forEach(function (x) { a.push(x); });
    P.faq.forEach(function (f) { a.push(f.q, f.a); });
    return a;
  }
  function putTexts(P, a) {
    var i = 0; function n() { return a[i++]; }
    P.subtitle = n(); P.summary = n(); P.apps = n();
    P.keypoints = P.keypoints.map(n);
    P.features.forEach(function (f) { f.title = n(); f.text = n(); });
    P.specGroups.forEach(function (g) { g.title = n(); g.rows.forEach(function (r) { r[0] = n(); r[1] = n(); }); });
    P.materials = P.materials.map(n);
    P.faq.forEach(function (f) { f.q = n(); f.a = n(); });
    return P;
  }

  return { extractProduct: extractProduct, parsePastedText: parsePastedText, textsOf: textsOf, putTexts: putTexts, parse: parse, text: text };
})();
if (typeof module !== 'undefined') module.exports = ITSYOU_EXTRACT;
