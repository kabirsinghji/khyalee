/* The Zibaldone: the first side of Drafting (draft.js). One running book in the shape of a mailbox. Compose writes an
   entry: what was found and where, what one thinks of it, a picture (a chain of steps or a sketch), questions left open,
   and other entries to see. Headings gather entries as labels do in mail. An entry worth developing can be given a number
   behind another, as in Luhmann's Zettelkasten: 1, 1a, 1b, 1a1, 2 …

   An entry, in data/drafts.json:  { id, when, line, body, mine, where | src + at, tags, asks: [{ q, done }],
     pic: { steps: [text], ink: [[x, y, x, y …]] }, links: [{ to, why }], no, hub }
     line: the subject; body: what was found; mine: what one thinks; src: a key in the library; ink: strokes on a 600 × 300 sheet

   KhyalNotes.mount(el, api) → { draw(), open(id), add(line), by(id), tidy(), row(entry), name(entry), list(words) }, with
     api = { data(), changed(), esc, uid, grow, tell, remember, suggest, sugKeys, sourceName(key), place(entries, title), usedIn(entry), openPiece(id) } */
(function () {
  'use strict';
  var STOP = ' about after also because been before being between both could does each from have into just like made make many more most much must only other over same should some such than that their them then there these they this those through very want were what when where which while will with would your ';
  var DAYS = { day: 'numeric', month: 'long', year: 'numeric' };

  /* ---- numbers: digits and letters by turns */
  function parts(no) { return String(no || '').match(/\d+|[a-z]+/g) || []; }
  function step(p) {   /* the next one: 3 → 4, b → c, z → aa */
    if (/\d/.test(p)) return String(+p + 1);
    var a = p.split(''), i = a.length - 1;
    while (i >= 0 && a[i] === 'z') a[i--] = 'a';
    if (i < 0) return 'a' + a.join('');
    a[i] = String.fromCharCode(a[i].charCodeAt(0) + 1); return a.join('');
  }
  function order(x, y) {
    var a = parts(x.no), b = parts(y.no);
    for (var i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return /\d/.test(a[i]) ? a[i] - b[i] : a[i].length - b[i].length || (a[i] < b[i] ? -1 : 1);
    return a.length - b.length;
  }
  function under(no, top) { var p = parts(no), t = parts(top); return p.length > t.length && t.every(function (x, i) { return x === p[i]; }); }

  function mount(el, A) {
    /* box: all, asks, numbered, flick, map or a heading as '#name'; id: the open entry; comp: it is open in the compose window */
    var V = { box: 'all', id: null, comp: false, find: '', show: {}, q: '', picked: [], flick: [] }, G = null, esc = A.esc;
    var $ = function (id) { return document.getElementById(id); };
    function all() { return A.data().notes; }
    function by(id) { return all().filter(function (n) { return n.id === id; })[0] || null; }
    function when(n) { return n.when ? new Date(n.when) : new Date(0); }
    function dated() { return all().filter(function (n) { return !blank(n); }).sort(function (a, b) { return when(b) - when(a); }); }
    function filed() { return all().filter(function (n) { return n.no; }).sort(order); }
    function taken(no) { return all().some(function (n) { return n.no === no; }); }
    function free(no) { while (taken(no)) { var p = parts(no); p.push(step(p.pop())); no = p.join(''); } return no; }
    function fresh() { return String(filed().reduce(function (m, n) { return Math.max(m, +parts(n.no)[0]); }, 0) + 1); }
    function behind(no) {   /* the place for what follows an entry: next in its line, or a branch off it when that is taken */
      var p = parts(no), next = p.slice(0, -1).concat(step(p[p.length - 1])).join('');
      return p.length > 1 && !taken(next) ? next : free(no + (/\d$/.test(no) ? 'a' : '1'));
    }
    function tidy() {   /* two devices can give out one number: the later entry moves on to the next free one */
      var seen = {}; all().forEach(function (n) { if (n.no && seen[n.no]) n.no = free(n.no); if (n.no) seen[n.no] = 1; });
    }
    function cut(s, k) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > k ? s.slice(0, k - 1) + '…' : s; }
    function name(n) { return cut(n.line, 200) || cut(n.body, 70) || cut(n.mine, 70) || 'Untitled'; }
    function row(n) { return (n.no ? '<b>' + esc(n.no) + '</b> ' : '') + '<span>' + esc(name(n)) + '</span>'; }
    function from(n) { return n.src ? A.sourceName(n.src) : n.where || ''; }
    function tags(n) { return n.tags || []; }
    function asks(n) { return n.asks || []; }
    function hit(n, q) { return !q || [n.no, n.line, n.body, n.mine, from(n), tags(n).join(' ')].concat(asks(n).map(function (a) { return a.q; })).join(' ').toLowerCase().indexOf(q.trim().toLowerCase()) > -1; }
    function headings() { var o = {}; all().forEach(function (n) { tags(n).forEach(function (t) { o[t] = (o[t] || 0) + 1; }); }); return Object.keys(o).sort(function (a, b) { return a.localeCompare(b); }).map(function (t) { return [t, o[t]]; }); }
    function open_() { return all().reduce(function (s, n) { return s + asks(n).filter(function (a) { return a.q && !a.done; }).length; }, 0); }
    function blank(n) { return !n.line && !n.body && !n.mine && !n.where && !n.src && !tags(n).length && !asks(n).length && !n.links.length && !n.pic && !n.no; }

    /* ---- entries that may belong together: they share a heading or the less common words */
    function words(n) { var o = {}; ((name(n) + ' ' + n.body + ' ' + (n.mine || '') + ' ' + tags(n).join(' ')).toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) || []).forEach(function (w) { if (STOP.indexOf(' ' + w + ' ') < 0) o[w.replace(/s$/, '')] = 1; }); return o; }
    function linked(a, b) { return a.links.some(function (l) { return l.to === b.id; }) || b.links.some(function (l) { return l.to === a.id; }); }
    function near(n, pool) {
      var mine = Object.keys(words(n)), list = pool.map(function (x) { return [x, words(x)]; });
      return list.map(function (x) { return [x[0], mine.reduce(function (s, w) { return s + (x[1][w] ? 1 / list.filter(function (y) { return y[1][w]; }).length : 0); }, 0)]; })
        .filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4).map(function (x) { return x[0]; });
    }

    el.innerHTML = '<nav id="n-nav" aria-label="Zibaldone"></nav><div id="n-main"></div><div id="n-comp" role="dialog" aria-label="New entry" hidden></div>';

    function act(k, id, say, cls) { return '<button type="button" class="' + (cls || 'link') + '" data-n="' + k + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + '>' + say + '</button>'; }
    function draw() {
      if (V.id && !by(V.id)) { V.id = null; V.comp = false; }
      if (V.box[0] === '#' && !headings().some(function (h) { return '#' + h[0] === V.box; }) && !V.id) V.box = 'all';
      V.picked = V.picked.filter(by);
      drawNav();
      var n = by(V.id), c = $('n-comp');
      c.hidden = !V.comp; if (!V.comp) c.innerHTML = '';
      if (!n || V.comp) { if (V.box === 'map') drawMap(); else drawBox(); }
      if (n) drawEntry(n);
    }
    function drawNav() {
      function b(box, say, k) { return '<button type="button" data-box="' + esc(box) + '" aria-current="' + (V.box === box) + '"><span>' + esc(say) + '</span>' + (k ? '<small>' + k + '</small>' : '') + '</button>'; }
      var h = headings();
      $('n-nav').innerHTML = act('compose', '', 'Compose', 'primary n-write') + '<div class="n-boxes">' + b('all', 'Everything', dated().length) + b('asks', 'Open questions', open_()) + b('flick', 'Flick through') + b('numbered', 'Numbered notes', filed().length) + b('map', 'Map') +
        (h.length ? '<p class="dn-h">Headings</p>' + h.map(function (x) { return b('#' + x[0], x[0], x[1]); }).join('') : '') + '</div>';
    }

    /* ---- the lists */
    function day(d) {
      if (!+d) return 'Earlier';
      var t = new Date(), y = new Date(); y.setDate(y.getDate() - 1);
      return d.toDateString() === t.toDateString() ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-GB', DAYS);
    }
    function mailRow(n) {
      var more = cut([n.line ? n.body : '', n.mine].filter(Boolean).join(' '), 160), q = asks(n).filter(function (a) { return !a.done; }).length;
      return '<div class="n-mail"><input type="checkbox" data-pick="' + esc(n.id) + '" aria-label="Pick ' + esc(name(n)) + '"' + (V.picked.indexOf(n.id) > -1 ? ' checked' : '') + '><button type="button" data-n="open" data-id="' + esc(n.id) + '"><span class="who">' + esc(from(n) || 'Me') + '</span><span class="sub"><b>' + esc(name(n)) + '</b>' + (more ? ' <i>' + esc(more) + '</i>' : '') + '</span>' +
        '<span class="tag">' + esc(tags(n).join(', ')) + (q ? ' ' + '?'.repeat(Math.min(q, 3)) : '') + '</span></button></div>';
    }
    function top(say, search) {
      return '<div class="n-top">' + (search ? '<label class="sr" for="n-find">Search</label><input type="text" id="n-find" placeholder="Search" autocomplete="off" value="' + esc(V.find) + '">' : '<h2>' + esc(say) + '</h2>') + '</div><div class="n-bulk" id="n-bulk"></div>';
    }
    function drawBulk() {
      var b = $('n-bulk'); if (!b) return;
      var p = V.picked.length, h = V.box[0] === '#' ? V.box.slice(1) : '';
      b.innerHTML = p ? '<span>' + p + ' picked</span>' + act('place', '', 'Put on the page', 'quiet') + (p === 2 && !linked(by(V.picked[0]), by(V.picked[1])) ? act('pair', '', 'Link these two', 'quiet') : '') + act('unpick', '', 'Clear', 'link') : h ? act('piece', '', 'Start a piece from “' + esc(h) + '”', 'quiet') : '';
    }
    function shown() { return dated().filter(function (n) { return (V.box[0] !== '#' || tags(n).indexOf(V.box.slice(1)) > -1) && hit(n, V.find); }); }
    function drawBox() {
      var m = $('n-main'), k = V.box; G = null;
      if (k === 'asks') {
        var o = [], d = []; dated().forEach(function (n) { asks(n).forEach(function (a, i) { if (a.q) (a.done ? d : o).push('<div class="n-ask"><input type="checkbox" data-done="' + i + '" data-id="' + esc(n.id) + '"' + (a.done ? ' checked' : '') + ' aria-label="Answered"><button type="button" class="n-row" data-n="open" data-id="' + esc(n.id) + '"><span>' + esc(a.q) + '</span> <small>' + esc(name(n)) + '</small></button></div>'); }); });
        m.innerHTML = top('Open questions') + (o.join('') || '<p class="n-say">No open questions. Add one to an entry with Ask a question.</p>') + (d.length ? '<h3 class="dn-h">Answered</h3><div class="n-done">' + d.join('') + '</div>' : ''); return;
      }
      if (k === 'numbered') {
        m.innerHTML = top('Numbered notes') + '<p class="n-say">Ideas worth developing, each standing behind the one it follows. Open an entry and press Give it a number.</p>' + filed().map(function (n) { return '<button type="button" class="n-row" data-n="open" data-id="' + esc(n.id) + '" style="--deep:' + (parts(n.no).length - 1) + '">' + row(n) + (n.hub ? ' <small>starting point</small>' : '') + '</button>'; }).join(''); return;
      }
      if (k === 'flick') {
        V.flick = V.flick.filter(by); if (!V.flick.length) shuffle();
        m.innerHTML = top('Flick through') + '<p class="n-say">Entries from anywhere in the book. If two belong together, pick both and link them.</p>' + V.flick.map(function (id) { var n = by(id); return '<div class="n-card"><input type="checkbox" data-pick="' + esc(id) + '"' + (V.picked.indexOf(id) > -1 ? ' checked' : '') + ' aria-label="Pick ' + esc(name(n)) + '"><div><button type="button" class="n-row" data-n="open" data-id="' + esc(id) + '"><b>' + esc(day(when(n)) + (from(n) ? ', ' + from(n) : '')) + '</b><br><span>' + esc(name(n)) + '</span></button>' + (n.line && n.body ? '<p>' + esc(n.body) + '</p>' : '') + (n.mine ? '<p class="mine">' + esc(n.mine) + '</p>' : '') + picture(n) + '</div></div>'; }).join('') +
          (all().length > 3 ? act('shuffle', '', 'Turn the pages', 'quiet') : all().length ? '' : '<p class="n-say">Nothing here yet.</p>');
        drawBulk(); return;
      }
      m.innerHTML = top('', true) + '<div id="n-list"></div>'; drawList();
    }
    function drawList() {
      var last = '', l = shown();
      $('n-list').innerHTML = l.map(function (n) { var d = day(when(n)), h = d !== last ? '<h3 class="dn-h">' + esc(d) + '</h3>' : ''; last = d; return h + mailRow(n); }).join('') ||
        (all().length ? '<p class="n-say">Nothing has those words.</p>' : '<div class="n-start"><h2>Your Zibaldone</h2><p>One book for everything that catches your mind: a line from a book, something a friend said, a thought on a walk. Press <b>Compose</b> and write what you found. Everything else is optional: where, what you think, a picture, a question, a heading.</p></div>');
      drawBulk();
    }
    function shuffle() { var p = all().slice(), out = []; while (p.length && out.length < 3) out.push(p.splice(Math.floor(Math.random() * p.length), 1)[0].id); V.flick = out; }
    function drawMap() {
      var f = all().filter(function (n) { return n.no || all().some(function (x) { return x !== n && linked(n, x); }); }), links = [], say = f.length ? 'Each dot is an entry, joined to those it links and to the one it follows. Press one to open it.' : 'Nothing to show until two entries are linked, or one has a number.';
      if (!G || !$('n-graph')) { $('n-main').innerHTML = top('Map') + '<div id="n-graph"></div><p class="n-say" id="n-gsay"></p>';
        G = window.KhyalGraph.mount($('n-graph'), { roam: true, say: function (p) { $('n-gsay').textContent = p ? p.name : say; }, pick: function (p) { open(p.id); return false; } }); }
      var num = filed();
      f.forEach(function (n) {
        n.links.forEach(function (l) { if (by(l.to)) links.push([n.id, l.to]); });
        var p = parts(n.no), last = p.pop(), up = last && num.filter(function (x) { return x !== n && order(x, n) < 0 && p.length && (x.no === p.join('') || (parts(x.no).length === p.length + 1 && under(x.no, p.join('')))); }).pop();   /* the one before it in its line, or the one it branches from */
        if (up) links.push([up.id, n.id]);
      });
      G.set(f.map(function (n) { return { id: n.id, name: (n.no ? n.no + ' ' : '') + cut(name(n), 60), named: !!n.hub || f.length < 25 }; }), links);
      $('n-gsay').textContent = say;
    }

    /* ---- pictures */
    function strokes(ink) { return ink.map(function (s) { var d = 'M' + s[0] + ' ' + s[1]; for (var i = 2; i < s.length; i += 2) d += 'L' + s[i] + ' ' + s[i + 1]; return '<path d="' + d + (s.length === 2 ? 'h.1' : '') + '"/>'; }).join(''); }
    function picture(n) {
      var p = n.pic; if (!p) return '';
      return (p.steps && p.steps.length ? '<p class="n-chain">' + p.steps.map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('<i aria-hidden="true">→</i>') + '</p>' : '') + (p.ink && p.ink.length ? '<svg class="n-ink" viewBox="0 0 600 300" role="img" aria-label="Sketch">' + strokes(p.ink) + '</svg>' : '');
    }
    function pen(svg, n) {   /* drawing with a finger or the mouse */
      var s = null;
      function at(ev) { var r = svg.getBoundingClientRect(); return [Math.round((ev.clientX - r.left) / r.width * 600), Math.round((ev.clientY - r.top) / r.height * 300)]; }
      svg.addEventListener('pointerdown', function (ev) { ev.preventDefault(); svg.setPointerCapture(ev.pointerId); s = at(ev); n = by(n.id); n.pic = n.pic || {}; (n.pic.ink = n.pic.ink || []).push(s); svg.innerHTML = strokes(n.pic.ink); });
      svg.addEventListener('pointermove', function (ev) { if (!s) return; var p = at(ev), k = s.length; if (Math.abs(p[0] - s[k - 2]) + Math.abs(p[1] - s[k - 1]) < 4) return; s.push(p[0], p[1]); svg.lastChild.outerHTML = strokes([s]); });
      ['pointerup', 'pointercancel'].forEach(function (e) { svg.addEventListener(e, function () { if (s) { s = null; A.changed(); } }); });
    }

    /* ---- one entry, open or being composed: the same form */
    function drawEntry(n) {
      var R = A.data().refs, S = V.show, back = all().filter(function (x) { return x.links.some(function (l) { return l.to === n.id; }); }), used = A.usedIn(n), box = V.comp ? $('n-comp') : $('n-main');
      var after = n.no ? filed().filter(function (x) { return under(x.no, n.no); }) : [], steps = (n.pic && n.pic.steps) || [], ink = n.pic && n.pic.ink && n.pic.ink.length, pic = S.pic || steps.length || ink;
      if (!V.comp) G = null;
      function link(x, why, rest) { return '<div class="n-link"><button type="button" class="n-row" data-n="open" data-id="' + esc(x.id) + '">' + row(x) + '</button>' + why + rest + '</div>'; }
      box.innerHTML = (V.comp ? '<div class="n-bar"><span>New entry</span>' + act('close', '', 'Close') + '</div>' : '<p class="n-back">' + act('back', '', 'Back') + '<span>' + esc(day(when(n))) + (n.no ? ', number ' + esc(n.no) + (n.hub ? ', a starting point' : '') : '') + '</span></p>') + '<div class="n-form">' +
        '<div class="n-f"><label for="n-where">From</label><input type="text" id="n-where" list="n-srcs" autocomplete="off" placeholder="a book, a friend, a walk, your own head" value="' + esc(from(n)) + '"><datalist id="n-srcs">' + R.map(function (r) { return '<option value="' + esc(A.sourceName(r.id)) + '">' + esc(r.title || '') + '</option>'; }).join('') + '</datalist>' + '<span id="n-pg"' + (n.src ? '' : ' hidden') + '><label for="n-at">page</label><input type="text" id="n-at" value="' + esc(n.at) + '" autocomplete="off"></span></div>' +
        '<div class="n-f"><label for="n-tags">Headings</label><input type="text" id="n-tags" autocomplete="off" placeholder="rehat, discipline" value="' + esc(tags(n).join(', ')) + '"></div><div id="n-offer" class="n-offer"></div>' +
        '<div class="n-f"><label for="n-line">Subject</label><textarea id="n-line" rows="1" placeholder="optional">' + esc(n.line) + '</textarea></div>' +
        '<label class="sr" for="n-body">What you found</label><textarea id="n-body" rows="' + (V.comp ? 4 : 1) + '" placeholder="What did you find? In your own words.">' + esc(n.body) + '</textarea>' +
        '<label class="sr" for="n-mine">What you think</label><textarea id="n-mine" rows="' + (V.comp ? 2 : 1) + '" placeholder="And what do you think?">' + esc(n.mine) + '</textarea>' +
        (pic ? '<section class="n-pic"><h3 class="dn-h">Picture</h3>' + (S.ink || ink ? '<svg class="n-ink" id="n-pen" viewBox="0 0 600 300" role="img" aria-label="Sketch: draw here">' + strokes((n.pic && n.pic.ink) || []) + '</svg><p class="n-tools">' + act('inkback', '', 'Undo a stroke') + act('inkclear', '', 'Clear the sketch') + '</p>' : '') +
          '<div class="n-chain">' + steps.map(function (s, i) { return '<input type="text" data-step="' + i + '" value="' + esc(s) + '" size="' + Math.max(4, s.length) + '" aria-label="Step ' + (i + 1) + '"><i aria-hidden="true">→</i>'; }).join('') + '<input type="text" id="n-step" size="14" placeholder="' + (steps.length ? 'then…' : 'first step…') + '" aria-label="Add a step" enterkeyhint="next" autocomplete="off"></div>' + (S.ink || ink ? '' : act('ink', '', 'Draw it instead')) + '</section>' : '') +
        (asks(n).length ? '<section><h3 class="dn-h">Questions</h3>' + asks(n).map(function (a, i) { return '<div class="n-ask"><input type="checkbox" data-done="' + i + '" data-id="' + esc(n.id) + '"' + (a.done ? ' checked' : '') + ' aria-label="Answered"><textarea rows="1" data-ask="' + i + '" placeholder="What is still open?" aria-label="Question ' + (i + 1) + '">' + esc(a.q) + '</textarea></div>'; }).join('') + '</section>' : '') +
        (n.links.length || back.length || S.link ? '<section><h3 class="dn-h">See also</h3><div id="n-links">' + n.links.map(function (l, i) { var x = by(l.to); return x ? link(x, '<textarea rows="1" class="why" data-why="' + i + '" placeholder="Why do these belong together?" aria-label="Why it links to ' + esc(name(x)) + '">' + esc(l.why) + '</textarea>', act('unlink', x.id, 'Remove')) : ''; }).join('') +
          back.map(function (x) { var l = x.links.filter(function (y) { return y.to === n.id; })[0]; return link(x, l.why ? '<p class="n-in">' + esc(l.why) + '</p>' : '', ''); }).join('') + '</div>' + (S.link ? finder('Find an entry') : '') + '</section>' : '') +
        (S.file ? '<div class="n-file"><h3>Which note does it follow?</h3><p class="n-say">The one it answers, supports or argues with. The number is only its address.</p>' + finder('Find a numbered note') + act('fresh', '', 'Start a new line of thought', 'quiet') + '</div>' : '') +
        '<div class="n-acts">' + (V.comp ? act('close', '', 'Keep', 'primary') : '') + (pic ? '' : act('pic', '', 'Picture it', 'quiet')) + act('ask', '', 'Ask a question', 'quiet') + (S.link ? '' : act('link', '', 'See also', 'quiet')) + (V.comp || n.no || S.file ? '' : act('number', '', 'Give it a number', 'quiet')) + (V.comp ? '' : act('place1', '', 'Put on the page', 'quiet')) +
          (n.no && !V.comp ? act('follow', '', 'Write what follows', 'quiet') + (after.length ? act('placeall', '', 'Put this and the ' + after.length + ' after it on the page', 'quiet') : '') : '') + '</div>' +
        (used.length ? '<h3 class="dn-h">Used in</h3><p class="n-used">' + used.map(function (a) { return act('used', a.id, esc(a.title || 'Untitled')); }).join(' ') + '</p>' : '') +
        '<p class="n-foot">' + (n.no && !V.comp ? act('hub', '', n.hub ? 'Not a starting point' : 'Make it a starting point') + act('unfile', '', 'Take the number off') : '') + act('drop', '', V.comp ? 'Throw away' : 'Delete') + '</p></div>';
      [].forEach.call(box.querySelectorAll('textarea'), A.grow); offer(n); hits();
      if ($('n-pen')) pen($('n-pen'), n);
    }
    function finder(say) { return '<div><label class="sr" for="n-q">' + say + '</label><input type="text" id="n-q" placeholder="' + say + '" autocomplete="off" value="' + esc(V.q) + '"><div id="n-hits"></div></div>'; }
    function hits() {   /* what the search in the open entry finds; with nothing typed, the entries nearest in words */
      var box = $('n-hits'), n = by(V.id); if (!box) return;
      var q = V.q.trim(), other = (V.show.file ? filed() : dated()).filter(function (x) { return x !== n && (V.show.file || !linked(n, x)); }), like = q ? [] : near(n, other);
      var list = q ? other.filter(function (x) { return hit(x, q); }).slice(0, 8) : like.length ? like : other.slice(0, 4);
      box.innerHTML = (like.length ? '<p class="n-say">These share words with it:</p>' : '') + list.map(function (x) { return '<button type="button" class="n-row" data-n="' + (V.show.file ? 'file' : 'join') + '" data-id="' + esc(x.id) + '">' + row(x) + '</button>'; }).join('') + (q && !list.length ? '<p class="n-say">Nothing has those words.</p>' : '');
    }
    function offer(n) {   /* headings already in use, a tap away; while one is being typed, those that match it */
      var typed = $('n-tags').value.split(',').pop().trim().toLowerCase(), has = tags(n), part = typed && has.every(function (t) { return t.toLowerCase() !== typed || !headings().some(function (h) { return h[0] === t && h[1] > 1; }); }) ? typed : '';
      $('n-offer').innerHTML = headings().filter(function (h) { return has.indexOf(h[0]) < 0 && (!part || h[0].toLowerCase().indexOf(part) === 0); }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 8).map(function (h) { return act('tag', h[0], esc(h[0]), 'quiet'); }).join('');
    }
    function readTags(v) {   /* one spelling per heading: the one already in use */
      var known = {}, out = []; all().forEach(function (n) { if (n.id !== V.id) tags(n).forEach(function (t) { known[t.toLowerCase()] = t; }); });
      v.split(',').forEach(function (t) { t = t.trim().replace(/^#/, ''); t = known[t.toLowerCase()] || t; if (t && !out.some(function (x) { return x.toLowerCase() === t.toLowerCase(); })) out.push(t); });
      return out;
    }

    function leave() { var n = by(V.id); if (n && blank(n)) { A.data().notes = all().filter(function (x) { return x !== n; }); A.changed(); } }
    function open(id, field) { leave(); V.id = id; V.comp = false; V.show = {}; V.q = ''; draw(); if (field) $(field).focus(); else if (id && el.getBoundingClientRect().top < 0) el.scrollIntoView(); }
    function make(line, no) { var n = { id: A.uid('n'), when: new Date().toISOString(), no: no || '', line: line, body: '', links: [] }; all().unshift(n); A.changed(); return n; }
    function compose() { leave(); var n = make(''); if (V.box[0] === '#') n.tags = [V.box.slice(1)]; V.id = n.id; V.comp = true; V.show = {}; V.q = ''; draw(); $('n-body').focus(); }
    function done(msg) { A.changed(); V.q = ''; draw(); if (msg) A.tell(msg, true); }

    el.addEventListener('click', function (ev) {
      takeStep();   /* a step typed but not entered */
      var g = ev.target.closest('[data-box]'); if (g) { V.box = g.getAttribute('data-box'); V.find = ''; V.picked = []; if (V.box === 'flick') V.flick = []; return open(null); }
      var b = ev.target.closest('[data-n]'); if (!b) return;
      var k = b.getAttribute('data-n'), id = b.getAttribute('data-id'), n = by(V.id), x = by(id), S = V.show, e;
      if (k === 'compose') return compose();
      if (k === 'open') return open(id);
      if (k === 'back' || k === 'close') { var kept = k === 'close' && !blank(n); open(null); if (kept) A.tell('Kept.'); return; }
      if (k === 'used') return A.openPiece(id);
      if (k === 'shuffle') { shuffle(); V.picked = []; return draw(); }
      if (k === 'unpick') { V.picked = []; return draw(); }
      if (k === 'place') { var p = shownOrder(V.picked); V.picked = []; return A.place(p); }
      if (k === 'piece') return A.place(shown().slice().reverse(), V.box.slice(1).replace(/^./, function (c) { return c.toUpperCase(); }));
      if (k === 'place1') return A.place([n]);
      if (k === 'placeall') return A.place([n].concat(filed().filter(function (y) { return under(y.no, n.no); })));
      if (k === 'follow') { var nx = behind(n.no), tg = tags(n).slice(); return open(make('', nx).id, 'n-body'), by(V.id).tags = tg, draw(), $('n-body').focus(); }
      if (k === 'pic') { S.pic = true; drawEntry(n); return $('n-step').focus(); }
      if (k === 'ink') { S.pic = S.ink = true; return drawEntry(n); }
      if (k === 'link' || k === 'number') { S.link = k === 'link'; S.file = k === 'number'; V.q = ''; drawEntry(n); return $('n-q').focus(); }
      if (k === 'ask') { (n.asks = asks(n)).push({ q: '' }); drawEntry(n); e = el.querySelectorAll('[data-ask]'); return e[e.length - 1].focus(); }
      if (k === 'tag') { n.tags = tags(n).filter(function (t) { return headings().some(function (h) { return h[0] === t && h[1] > 1; }) || $('n-tags').value.split(',').pop().trim().toLowerCase() !== t.toLowerCase(); }).concat(id); $('n-tags').value = n.tags.join(', ') + ', '; A.changed(); drawNav(); offer(n); return $('n-tags').focus(); }
      if (k === 'inkback' || k === 'inkclear') { if (n.pic && n.pic.ink) { if (k === 'inkback') n.pic.ink.pop(); else { A.remember(); n.pic.ink = []; A.tell('Sketch cleared.', true); } S.pic = S.ink = true; A.changed(); drawEntry(n); } return; }
      A.remember();
      if (k === 'pair') { x = by(V.picked[1]); n = by(V.picked[0]); n.links.push({ to: x.id, why: '' }); V.picked = []; A.changed(); open(n.id); e = el.querySelectorAll('.why'); return e[e.length - 1].focus(); }
      if (k === 'file') { n.no = behind(x.no); S.file = false; return done('It is now ' + n.no + ', behind ' + x.no + '.'); }
      if (k === 'fresh') { n.no = fresh(); S.file = false; return done('It is now ' + n.no + ', a new line of thought.'); }
      if (k === 'unfile') { n.no = ''; delete n.hub; return done('The number is off.'); }
      if (k === 'hub') { n.hub = !n.hub; return done(); }
      if (k === 'join') { n.links.push({ to: id, why: '' }); S.link = false; done(); e = el.querySelectorAll('.why'); return e[e.length - 1].focus(); }
      if (k === 'unlink') { n.links = n.links.filter(function (l) { return l.to !== id; }); return done('Link removed.'); }
      if (k === 'drop') { var was = blank(n); A.data().notes = all().filter(function (y) { return y !== n; }); all().forEach(function (y) { y.links = y.links.filter(function (l) { return l.to !== n.id; }); }); V.id = null; V.comp = false; return done(was ? '' : 'Entry deleted.'); }
    });
    function shownOrder(ids) { return dated().reverse().filter(function (n) { return ids.indexOf(n.id) > -1; }); }
    el.addEventListener('change', function (ev) {
      var e = ev.target, p = e.getAttribute('data-pick'), d = e.getAttribute('data-done'), s = e.getAttribute('data-step');
      if (p) { V.picked = V.picked.filter(function (x) { return x !== p; }); if (e.checked) V.picked.push(p); drawBulk(); }
      else if (d) { by(e.getAttribute('data-id')).asks[+d].done = e.checked; A.changed(); drawNav(); if (V.box === 'asks' && !V.id) drawBox(); }
      else if (s && !e.value.trim()) { by(V.id).pic.steps.splice(+s, 1); V.show.pic = true; A.changed(); drawEntry(by(V.id)); }
    });
    function takeStep() { var e = $('n-step'), n = by(V.id), t = e && e.value.trim(); if (!t || !n) return false; n.pic = n.pic || {}; (n.pic.steps = n.pic.steps || []).push(t); e.value = ''; A.changed(); return true; }
    el.addEventListener('input', function (ev) {
      var e = ev.target, n = by(V.id), at = function (k) { return e.getAttribute(k); };
      if (e.tagName === 'TEXTAREA') A.grow(e);
      if (e.id === 'n-find') { V.find = e.value; return drawList(); }
      if (e.id === 'n-q') { V.q = e.value; return hits(); }
      if (!n || e.type === 'checkbox' || e.id === 'n-step') return;
      if (e.id === 'n-line') n.line = e.value.replace(/\n/g, ' '); else if (e.id === 'n-body') { n.body = e.value; A.suggest(e); } else if (e.id === 'n-mine') { n.mine = e.value; A.suggest(e); } else if (e.id === 'n-at') n.at = e.value;
      else if (e.id === 'n-tags') { n.tags = readTags(e.value); offer(n); }
      else if (e.id === 'n-where') { var r = A.data().refs.filter(function (x) { return A.sourceName(x.id).toLowerCase() === e.value.trim().toLowerCase(); })[0]; if (r) { n.src = r.id; delete n.where; } else { n.where = e.value.trim(); delete n.src; delete n.at; } $('n-pg').hidden = !r; }
      else if (at('data-why')) n.links[+at('data-why')].why = e.value; else if (at('data-ask')) { n.asks[+at('data-ask')].q = e.value; } else if (at('data-step')) { n.pic.steps[+at('data-step')] = e.value; e.size = Math.max(4, e.value.length); } else return;
      A.changed();
    });
    el.addEventListener('keydown', function (ev) {
      var e = ev.target; if (ev.isComposing) return;
      A.sugKeys(ev); if (ev.defaultPrevented) return;
      if (V.comp && (ev.key === 'Escape' || (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)))) { ev.preventDefault(); $('n-comp').querySelector('[data-n="close"]').click(); return; }
      if (ev.key !== 'Enter' || ev.shiftKey) return;
      if (e.id === 'n-step') { ev.preventDefault(); if (takeStep()) { drawEntry(by(V.id)); $('n-step').focus(); } }
      else if (/^n-(where|at|tags|line)$/.test(e.id)) { ev.preventDefault(); $({ 'n-where': 'n-tags', 'n-at': 'n-tags', 'n-tags': 'n-line', 'n-line': 'n-body' }[e.id]).focus(); }
      else if (e.id === 'n-q') ev.preventDefault();
    });
    document.addEventListener('keydown', function (ev) {   /* C, as in mail */
      if (ev.key === 'c' && !ev.ctrlKey && !ev.metaKey && !ev.altKey && el.offsetParent && !V.comp && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { ev.preventDefault(); compose(); }
    });
    window.addEventListener('resize', function () { [].forEach.call(el.querySelectorAll('textarea'), A.grow); });

    return { draw: draw, open: open, compose: compose, add: make, by: by, tidy: tidy, row: row, name: name, list: function (q) { return dated().filter(function (n) { return hit(n, q) && !blank(n); }); } };
  }
  window.KhyalNotes = { mount: mount };
})();
