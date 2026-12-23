/* The slip-box: the Notes side of Drafting (draft.js), after Niklas Luhmann's Zettelkasten.
   A thought is caught in the inbox. Sorting it gives it a number and a place: 1, 1a, 1b, 1a1, 2 … so that a note stands
   behind the one it follows. Then it is linked to others, each link saying why, and it can go on the page of a piece.

   A note, in data/drafts.json:  { id, no, line, body, src, at, links: [{ to, why }], hub }
     no: its number, none while it is in the inbox; src and at: the source it comes from and the page; hub: a starting point

   KhyalNotes.mount(el, api) → { draw(), open(id), add(line), by(id), tidy(), row(note), list(words) }, with
     api = { data(), changed(), esc, uid, grow, tell, remember, suggest, sugKeys, sourceName(key), place(notes), pieceName(), usedIn(note), openPiece(id) } */
(function () {
  'use strict';
  var STOP = ' about after also because been before being between both could does each from have into just like made make many more most much must only other over same should some such than that their them then there these they this those through very want were what when where which while will with would your ';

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
    var V = { id: null, map: false, find: '', link: false, q: '' }, G = null, esc = A.esc;
    var $ = function (id) { return document.getElementById(id); };
    function all() { return A.data().notes; }
    function by(id) { return all().filter(function (n) { return n.id === id; })[0] || null; }
    function filed() { return all().filter(function (n) { return n.no; }).sort(order); }
    function inbox() { return all().filter(function (n) { return !n.no; }); }
    function taken(no) { return all().some(function (n) { return n.no === no; }); }
    function free(no) { while (taken(no)) { var p = parts(no); p.push(step(p.pop())); no = p.join(''); } return no; }
    function fresh() { return String(filed().reduce(function (m, n) { return Math.max(m, +parts(n.no)[0]); }, 0) + 1); }
    function behind(no) {   /* the place for what follows a note: next in its line, or a branch off it when that is taken */
      var p = parts(no), next = p.slice(0, -1).concat(step(p[p.length - 1])).join('');
      return p.length > 1 && !taken(next) ? next : free(no + (/\d$/.test(no) ? 'a' : '1'));
    }
    function tidy() {   /* two devices can give out one number: the later note moves on to the next free one */
      var seen = {}; all().forEach(function (n) { if (n.no && seen[n.no]) n.no = free(n.no); if (n.no) seen[n.no] = 1; });
    }
    function name(n) { return n.line.trim() || 'Untitled'; }
    function row(n) { return (n.no ? '<b>' + esc(n.no) + '</b> ' : '') + '<span>' + esc(name(n)) + '</span>'; }
    function hit(n, q) { return !q || (n.no + ' ' + n.line + ' ' + n.body).toLowerCase().indexOf(q.trim().toLowerCase()) > -1; }

    /* ---- notes that may belong together: they share the less common words */
    function words(n) { var o = {}; ((n.line + ' ' + n.body).toLowerCase().match(/[\p{L}\p{M}]{4,}/gu) || []).forEach(function (w) { if (STOP.indexOf(' ' + w + ' ') < 0) o[w.replace(/s$/, '')] = 1; }); return o; }
    function near(n) {
      var mine = Object.keys(words(n)), list = filed().filter(function (x) { return x !== n && !linked(n, x); }).map(function (x) { return [x, words(x)]; });
      return list.map(function (x) { return [x[0], mine.reduce(function (s, w) { return s + (x[1][w] ? 1 / list.filter(function (y) { return y[1][w]; }).length : 0); }, 0)]; })
        .filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 4).map(function (x) { return x[0]; });
    }
    function linked(a, b) { return a.links.some(function (l) { return l.to === b.id; }) || b.links.some(function (l) { return l.to === a.id; }); }

    el.innerHTML = '<aside id="n-side"><label class="sr" for="n-add">A new thought</label><textarea id="n-add" rows="2" enterkeyhint="done" placeholder="What are you thinking? Enter keeps it."></textarea>' +
      '<div class="n-tools"><label class="sr" for="n-find">Search notes</label><input type="text" id="n-find" placeholder="Search" autocomplete="off"><button type="button" class="quiet" id="n-map" aria-pressed="false">Map</button></div><div id="n-list"></div></aside><div id="n-main"></div>';

    function draw() {
      if (V.id && !by(V.id)) V.id = null;
      el.classList.toggle('open', !!V.id || V.map);
      $('n-map').setAttribute('aria-pressed', V.map);
      drawList(); drawMain();
    }
    function item(n) { return '<button type="button" class="n-row" data-n="open" data-id="' + esc(n.id) + '" aria-current="' + (n.id === V.id && !V.map) + '" style="--deep:' + Math.max(0, parts(n.no).length - 1) + '">' + row(n) + '</button>'; }
    function drawList() {
      var inb = inbox().filter(function (n) { return hit(n, V.find); }), f = filed().filter(function (n) { return hit(n, V.find); }), hubs = f.filter(function (n) { return n.hub; });
      $('n-list').innerHTML = (inb.length ? '<h2 class="dn-h">Inbox, to sort: ' + inb.length + '</h2>' + inb.map(item).join('') : '') + (hubs.length ? '<h2 class="dn-h">Starting points</h2><div class="n-hubs">' + hubs.map(item).join('') + '</div>' : '') +
        (f.length ? '<h2 class="dn-h">Notes</h2>' + f.map(item).join('') : '') + (V.find && !inb.length && !f.length ? '<p class="empty">No note has those words.</p>' : '');
    }
    function act(k, id, say) { return '<button type="button" class="link" data-n="' + k + '"' + (id ? ' data-id="' + esc(id) + '"' : '') + '>' + say + '</button>'; }
    function drawMain() {
      var n = by(V.id), m = $('n-main');
      if (V.map) return drawMap();
      G = null;
      if (!n) {
        m.innerHTML = '<div class="n-start"><h2>' + (all().length ? 'Pick a note' : 'Your slip-box') + '</h2><ol><li><b>Catch it.</b> Write any thought down on the left. It waits in the inbox.</li><li><b>Sort it.</b> Open it, put one idea in your own words, and choose the note it follows.</li><li><b>Link it.</b> Join it to other notes and say why.</li><li><b>Write with it.</b> Put a note, or a whole line of them, on the page under Write.</li></ol></div>';
        return;
      }
      var R = A.data().refs, back = all().filter(function (x) { return x.links.some(function (l) { return l.to === n.id; }); }), used = A.usedIn(n), after = n.no ? filed().filter(function (x) { return under(x.no, n.no); }) : [];
      m.innerHTML = '<p class="n-back">' + act('back', '', 'All notes') + '</p><p class="n-no">' + (n.no ? esc(n.no) + (n.hub ? ', a starting point' : '') : 'In the inbox') + '</p>' +
        '<label class="sr" for="n-line">The idea</label><textarea id="n-line" rows="1" placeholder="One idea, in a line">' + esc(n.line) + '</textarea>' +
        '<label class="sr" for="n-body">The note</label><textarea id="n-body" rows="2" placeholder="Say it in your own words, as if to someone who has not read what you have.">' + esc(n.body) + '</textarea>' +
        '<p class="n-src"><label for="n-from">From</label> <select id="n-from"><option value="">my own thinking</option>' + R.map(function (r) { return '<option value="' + esc(r.id) + '"' + (r.id === n.src ? ' selected' : '') + '>' + esc(A.sourceName(r.id)) + '</option>'; }).join('') + '</select>' +
          (n.src ? ' <label for="n-at">page</label> <input type="text" id="n-at" value="' + esc(n.at) + '" autocomplete="off">' : '') + (R.length ? '' : ' <span>Add books and articles under Sources.</span>') + '</p>' +
        (n.no ? '' : fileBox(n)) +
        (n.no ? '<div class="n-acts"><button type="button" data-n="follow">Write what follows</button><button type="button" data-n="place">Put on the page</button>' + (after.length ? '<button type="button" data-n="placeall">Put this and the ' + after.length + ' after it on the page</button>' : '') + '</div>' +
          '<h3 class="dn-h">Links</h3><div id="n-links">' + n.links.map(function (l, i) { var x = by(l.to); return x ? '<div class="n-link"><button type="button" class="n-row" data-n="open" data-id="' + esc(x.id) + '">' + row(x) + '</button><textarea rows="1" class="why" data-why="' + i + '" placeholder="Why do these belong together?" aria-label="Why it links to ' + esc(name(x)) + '">' + esc(l.why) + '</textarea>' + act('unlink', x.id, 'Remove') + '</div>' : ''; }).join('') +
          back.map(function (x) { var l = x.links.filter(function (y) { return y.to === n.id; })[0]; return '<div class="n-link"><button type="button" class="n-row" data-n="open" data-id="' + esc(x.id) + '">' + row(x) + '</button><p class="n-in">links here' + (l.why ? ': ' + esc(l.why) : '') + '</p></div>'; }).join('') + '</div>' +
          (V.link ? '<div class="n-find2"><label class="sr" for="n-q">Find a note to link</label><input type="text" id="n-q" placeholder="Find a note to link" autocomplete="off" value="' + esc(V.q) + '"><div id="n-hits"></div></div>' : '<button type="button" class="quiet" data-n="link">Link a note</button>') : '') +
        (used.length ? '<h3 class="dn-h">Used in</h3><p class="n-used">' + used.map(function (a) { return '<button type="button" class="link" data-n="piece" data-id="' + esc(a.id) + '">' + esc(a.title || 'Untitled') + '</button>'; }).join(' ') + '</p>' : '') +
        '<p class="n-foot">' + (n.no ? act('hub', '', n.hub ? 'Not a starting point' : 'Make it a starting point') + act('unfile', '', 'Move it') : '') + act('drop', '', 'Delete') + '</p>';
      [].forEach.call(m.querySelectorAll('textarea'), A.grow); hits();
    }
    function fileBox(n) {
      return '<div class="n-file"><h3>Where does it belong?</h3><p class="n-say">Behind the note it answers, supports or argues with. The number is only its address.</p><label class="sr" for="n-q">Find the note it follows</label><input type="text" id="n-q" placeholder="Find the note it follows" autocomplete="off" value="' + esc(V.q) + '"><div id="n-hits"></div><button type="button" data-n="fresh">Start a new line of thought</button></div>';
    }
    function hits() {   /* what the search in the open note finds; with nothing typed, the notes nearest in words */
      var box = $('n-hits'), n = by(V.id); if (!box) return;
      var q = V.q.trim(), other = filed().filter(function (x) { return x !== n && !(n.no && linked(n, x)); }), like = q ? [] : near(n);
      var list = q ? other.filter(function (x) { return hit(x, q); }).slice(0, 8) : like.length ? like : other.slice(0, 4);
      box.innerHTML = (like.length ? '<p class="n-say">These share words with it:</p>' : '') + list.map(function (x) { return '<button type="button" class="n-row" data-n="' + (n.no ? 'join' : 'file') + '" data-id="' + esc(x.id) + '">' + row(x) + '</button>'; }).join('') + (q && !list.length ? '<p class="empty">No note has those words.</p>' : '');
    }
    function drawMap() {
      if (!G) { $('n-main').innerHTML = '<p class="n-back">' + act('back', '', 'All notes') + '</p><div id="n-graph"></div><p class="n-say" id="n-gsay"></p>';
        G = window.KhyalGraph.mount($('n-graph'), { roam: true, say: function (p) { $('n-gsay').textContent = p ? p.name : filed().length ? 'Each dot is a note, joined to the one it follows and to the notes it links. Press one to open it.' : 'Nothing to show until a note is sorted out of the inbox.'; }, pick: function (p) { open(p.id); return false; } }); }
      var f = filed(), links = [];
      f.forEach(function (n) {
        n.links.forEach(function (l) { var x = by(l.to); if (x && x.no) links.push([n.id, l.to]); });
        var p = parts(n.no), last = p.pop(), up = f.filter(function (x) { return x !== n && order(x, n) < 0 && (x.no === p.join('') || (parts(x.no).length === p.length + 1 && under(x.no, p.join('')) && p.length)); }).pop();   /* the one before it in its line, or the one it branches from */
        if (last && up) links.push([up.id, n.id]);
      });
      G.set(f.map(function (n) { return { id: n.id, name: n.no + ' ' + name(n), here: n.id === V.id, named: !!n.hub || f.length < 25 }; }), links);
      if (!$('n-gsay').textContent) $('n-gsay').textContent = f.length ? 'Each dot is a note, joined to the one it follows and to the notes it links. Press one to open it.' : 'Nothing to show until a note is sorted out of the inbox.';
    }
    function open(id, field) { V.id = id; V.map = false; V.link = false; V.q = ''; draw(); if (field) $(field).focus(); else if (id && el.getBoundingClientRect().top < 0) el.scrollIntoView(); }
    function make(line, no) { var n = { id: A.uid('n'), no: no || '', line: line, body: '', links: [] }; all().unshift(n); A.changed(); return n; }
    function done(msg) { A.changed(); V.q = ''; V.link = false; draw(); if (msg) A.tell(msg, true); }

    el.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-n]'); if (!b) return;
      var k = b.getAttribute('data-n'), id = b.getAttribute('data-id'), n = by(V.id), x = by(id);
      if (k === 'open') return open(id);
      if (k === 'back') return open(null);
      if (k === 'piece') return A.openPiece(id);
      if (k === 'link') { V.link = true; drawMain(); return $('n-q').focus(); }
      if (k === 'follow') return open(make('', behind(n.no)).id, 'n-line');
      if (k === 'place') return A.place([n]);
      if (k === 'placeall') return A.place([n].concat(filed().filter(function (y) { return under(y.no, n.no); })));
      A.remember();
      if (k === 'file') { n.no = behind(x.no); return done('Filed as ' + n.no + ', behind ' + x.no + '.'); }
      if (k === 'fresh') { n.no = fresh(); return done('Filed as ' + n.no + ', a new line of thought.'); }
      if (k === 'unfile') { n.no = ''; return done('Back in the inbox. Choose its new place.'); }
      if (k === 'hub') { n.hub = !n.hub; return done(); }
      if (k === 'join') { n.links.push({ to: id, why: '' }); done(); var w = $('n-links').querySelectorAll('.why'); return w[w.length - 1].focus(); }
      if (k === 'unlink') { n.links = n.links.filter(function (l) { return l.to !== id; }); return done('Link removed.'); }
      if (k === 'drop') { A.data().notes = all().filter(function (y) { return y !== n; }); all().forEach(function (y) { y.links = y.links.filter(function (l) { return l.to !== n.id; }); }); V.id = null; return done('Note deleted.'); }
    });
    el.addEventListener('input', function (ev) {
      var e = ev.target, n = by(V.id);
      if (e.tagName === 'TEXTAREA') A.grow(e);
      if (e.id === 'n-find') { V.find = e.value; return drawList(); }
      if (e.id === 'n-q') { V.q = e.value; return hits(); }
      if (e.id === 'n-add' || !n) return;
      if (e.id === 'n-line') n.line = e.value; else if (e.id === 'n-body') { n.body = e.value; A.suggest(e); } else if (e.id === 'n-at') n.at = e.value;
      else if (e.id === 'n-from') { n.src = e.value; if (!n.src) delete n.at; drawMain(); } else if (e.hasAttribute('data-why')) n.links[+e.getAttribute('data-why')].why = e.value; else return;
      A.changed(); if (e.id === 'n-line') drawList();
    });
    el.addEventListener('keydown', function (ev) {
      var e = ev.target; if (ev.isComposing) return;
      A.sugKeys(ev); if (ev.defaultPrevented || ev.key !== 'Enter' || ev.shiftKey) return;
      if (e.id === 'n-add') { ev.preventDefault(); if (e.value.trim()) { make(e.value.trim()); e.value = ''; A.grow(e); drawList(); } }
      else if (e.id === 'n-line') { ev.preventDefault(); $('n-body').focus(); }
      else if (e.id === 'n-q') ev.preventDefault();
    });
    $('n-map').onclick = function () { V.map = !V.map; draw(); };

    return { draw: draw, open: open, add: make, by: by, tidy: tidy, row: row, list: function (q) { return inbox().concat(filed()).filter(function (n) { return hit(n, q); }); } };
  }
  window.KhyalNotes = { mount: mount };
})();
