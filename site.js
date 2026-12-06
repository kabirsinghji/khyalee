/* Khyal. Reads data/khyal.json and draws the contents page, or one piece when the address ends in ?p=<id>.
   Beside the page it draws the panel (search, the list of sections and pieces, the night switch) and the graph
   (graph.js). Everything on the site is edited from admin.html, which saves that one file. */
(function () {
  var app = document.getElementById('app'), side = document.getElementById('side');
  var q = new URLSearchParams(location.search), previewing = q.has('preview');
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  /* *italic*, **bold** and [text](address). Only web, mail and same-site addresses become links. */
  function inline(s) {
    return esc(s)
      .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:|files\/|\.\/|\?|#)[^)\s]*)\)/g, '<a href="$2">$1</a>')
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/\*(.+?)\*/g, '<i>$1</i>');
  }
  function day(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    return m ? +m[3] + ' ' + MONTHS[+m[2] - 1] + ' ' + m[1] : '';
  }
  function when(p) { return p.when || day(p.date); }
  function host(url) { return /substack\.com/.test(url) ? 'Substack' : ''; }
  function href(id) { return './?p=' + encodeURIComponent(id) + (previewing ? '&preview' : ''); }
  /* the contents page, with one section standing open if it is named */
  function home(sec) { var a = (sec ? ['s=' + encodeURIComponent(sec)] : []).concat(previewing ? ['preview'] : []); return './' + (a.length ? '?' + a.join('&') : ''); }
  /* where a piece leads: its own page if it has text, else its link, else its section on the contents page */
  function leads(p) { return p.body ? href(p.id) : p.link || home(p.section); }
  /* Tags: a piece's own list of words. The same word in any capitals is the same tag; its page is ?t=the-word. */
  function tkey(t) { return String(t).trim().toLowerCase(); }
  function tagged(p) { return (Array.isArray(p.tags) ? p.tags : []).map(function (t) { return String(t).trim(); }).filter(Boolean); }
  function thref(t) { return './?t=' + encodeURIComponent(tkey(t)) + (previewing ? '&preview' : ''); }
  /* every tag on the pieces given, in the order first met: [{ key, name, pieces }] */
  function tagsOn(list) {
    var by = {}, out = [];
    list.forEach(function (p) {
      tagged(p).forEach(function (t) {
        var k = tkey(t);
        if (!by[k]) out.push(by[k] = { key: k, name: t, pieces: [] });
        if (by[k].pieces.indexOf(p) < 0) by[k].pieces.push(p);
      });
    });
    return out;
  }
  function newest(a, b) { return (b.date || '') < (a.date || '') ? -1 : (b.date || '') > (a.date || '') ? 1 : 0; }
  function count(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }
  /* The first letter of a text, set large. It takes an opening quotation mark with it, and a letter keeps the
     marks attached to it (a Gurmukhi vowel sign, an accent). A text that starts with markup has none. */
  function lead(text, rest) {
    var d = /^[“‘"']?[\p{L}\p{N}]\p{M}*/u.exec(text);
    return d ? '<p class="lead"><span class="drop">' + esc(d[0]) + '</span>' + rest(text.slice(d[0].length)) + '</p>' : '<p>' + rest(text) + '</p>';
  }
  /* A picture, a recording, a film or any other file, from "![caption](address)" on a line of its own. */
  function figure(url, cap) {
    var ext = url.split(/[?#]/)[0].split('.').pop().toLowerCase(), u = esc(url), c = cap ? '<figcaption>' + inline(cap) + '</figcaption>' : '';
    if (/^(jpe?g|png|webp|gif|svg|avif)$/.test(ext)) return '<figure><img src="' + u + '" alt="' + esc(cap) + '" loading="lazy">' + c + '</figure>';
    if (/^(mp3|m4a|wav|ogg|oga|flac|aac)$/.test(ext)) return '<figure><audio controls preload="none" src="' + u + '"></audio>' + c + '</figure>';
    if (/^(mp4|webm|mov)$/.test(ext)) return '<figure><video controls preload="metadata" src="' + u + '"></video>' + c + '</figure>';
    return '<p class="out"><a href="' + u + '">' + (cap ? inline(cap) : esc(url.split('/').pop())) + '</a></p>';
  }
  function mark(n) { return '<sup>' + n + '</sup>'; }
  function aside(n, text) { return '<span class="sn"><b>' + n + '</b>' + inline(text) + '</span>'; }

  /* The text of a piece. A blank line ends a paragraph; "## Name" starts a section that folds (closed until it is
     clicked, like the sections of the contents page); "> " starts a
     quotation; [^1] in the text with "[^1]: the note" on a line of its own puts that note in the margin;
     "![caption](files/name)" on a line of its own shows an uploaded picture, recording or file. */
  function body(text) {
    var notes = {}, n = 0, out = '', open = false, first = true;
    text = text.replace(/^\[\^([^\]]+)\]:[ \t]*(.+)$/gm, function (_, k, v) { notes[k] = v; return ''; });
    function run(s) {
      return inline(s).replace(/\[\^([^\]]+)\]/g, function (_, k) { return notes[k] ? mark(++n) + aside(n, notes[k]) : ''; });
    }
    text.split(/\n\s*\n/).forEach(function (b) {
      b = b.trim();
      if (!b) return;
      var h = /^##\s+(.+)$/.exec(b);
      if (h) { out += (open ? '</details>' : '') + '<details><summary>' + inline(h[1]) + '</summary>'; open = true; return; }
      if (b.charAt(0) === '>') { out += '<blockquote><p>' + run(b.replace(/^>\s?/gm, '')).replace(/\n/g, '<br>') + '</p></blockquote>'; return; }
      var f = /^!\[([^\]]*)\]\(((?:https?:\/\/|files\/|\.\/)[^)\s]+)\)$/.exec(b);
      if (f) { out += figure(f[2], f[1]); return; }
      out += first ? lead(b, run) : '<p>' + run(b) + '</p>';
      first = false;
    });
    return out + (open ? '</details>' : '');
  }

  function foot(S, back) {
    var bits = [];
    if (back) bits.push('<a href="./' + (previewing ? '?preview' : '') + '">Contents</a>');
    if (S.email) bits.push(esc(S.email));
    if (S.substack) bits.push('<a href="' + esc(S.substack) + '" rel="noopener">' + esc(S.title) + ' on Substack</a>');
    if (S.authorUrl) bits.push('<a href="' + esc(S.authorUrl) + '">' + esc(S.author) + '</a>');
    bits.push('<a href="admin.html">Admin</a>');
    if (S.signoff) bits.push('<span class="pa" lang="pa">' + esc(S.signoff) + '</span>');
    return '<p class="foot">' + bits.join(' · ') + '</p>';
  }
  function banner() { return previewing ? '<p class="preview">A preview of changes not saved yet. Close this tab and save in the admin page to publish them.</p>' : ''; }

  function contents(D) {
    var S = D.site, n = 0, shown = D.pieces.filter(function (p) { return !p.hidden; });
    var html = banner() + plot(S) + '<header class="head"><h1>' + esc(S.title) + (S.titlePa ? ' <span class="pa" lang="pa">' + esc(S.titlePa) + '</span>' : '') + '</h1>' +
      (S.tagline ? '<p class="desc">' + esc(S.tagline) + '</p>' : '') +
      '<p class="facts">' + esc(D.sections.map(function (s) { return s.name.toLowerCase(); }).join(', ')) + '<br>' +
      'by <a href="' + esc(S.authorUrl) + '">' + esc(S.author) + '</a></p></header><div class="text">';
    if (S.intro) html += lead(S.intro, inline);
    D.sections.forEach(function (sec) {
      var list = shown.filter(function (p) { return p.section === sec.id; }).sort(newest);
      if (!list.length) return;   /* a section with nothing in it yet is left out */
      html += '<details data-sec="' + esc(sec.id) + '"' + (q.get('s') === sec.id ? ' open' : '') + '><summary>' + esc(sec.name) + ' <span class="n">' + list.length + '</span></summary><ul class="list">' + list.map(function (p) {
        var t = esc(p.title), w = [when(p), !p.body && p.link && host(p.link) ? 'on ' + host(p.link) : ''].filter(Boolean).join(', ');
        if (p.body) t = '<a href="' + href(p.id) + '">' + t + '</a>';
        else if (p.link) t = '<a href="' + esc(p.link) + '" rel="noopener">' + t + '</a>';
        var m = p.note ? ++n : 0;   /* the date comes before the note, so on a narrow screen it stays beside the title */
        return '<li>' + t + (m ? mark(m) : '') + (w ? '<span class="d">' + esc(w) + '</span>' : '') + (m ? aside(m, p.note) : '') + '</li>';
      }).join('') + '</ul></details>';
    });
    app.innerHTML = html + foot(S, false) + '</div>';
    document.title = S.title + (S.tagline ? ' — ' + S.tagline : '');
  }

  function piece(D, p) {
    var S = D.site, sec = D.sections.filter(function (s) { return s.id === p.section; })[0];
    var facts = [sec ? sec.name : '', when(p), p.status ? 'status: ' + p.status : '', 'by ' + S.author].filter(Boolean);
    app.innerHTML = banner() + '<p class="crumb"><a href="./' + (previewing ? '?preview' : '') + '">' + esc(S.title) + '</a>' + (S.titlePa ? ' <span class="pa" lang="pa">' + esc(S.titlePa) + '</span>' : '') + '</p>' + plot(S) +
      '<header class="head piece"><h1>' + esc(p.title) + '</h1>' + (p.summary ? '<p class="desc">' + inline(p.summary) + '</p>' : '') +
      '<p class="facts">' + esc(facts.join(' · ')) + (tagged(p).length ? '<br>' + tagged(p).map(function (t) { return '<a href="' + esc(thref(t)) + '">' + esc(t) + '</a>'; }).join(', ') : '') +
      '</p></header><div class="text">' + body(p.body || '') +
      (p.link ? '<p class="out"><a href="' + esc(p.link) + '" rel="noopener">' + esc(p.linkText || (host(p.link) ? 'Read it on ' + host(p.link) : 'Read it')) + '</a></p>' : '') +
      foot(S, true) + '</div>';
    document.title = p.title + ' — ' + S.title;
  }

  /* A tag's page: the pieces that carry it, newest first. */
  function tagPage(D, t) {
    var S = D.site;
    function sec(p) { return (D.sections.filter(function (s) { return s.id === p.section; })[0] || {}).name; }
    app.innerHTML = banner() + '<p class="crumb"><a href="./' + (previewing ? '?preview' : '') + '">' + esc(S.title) + '</a>' + (S.titlePa ? ' <span class="pa" lang="pa">' + esc(S.titlePa) + '</span>' : '') + '</p>' + plot(S) +
      '<header class="head piece"><h1>' + esc(t.name) + '</h1><p class="facts">tag · ' + count(t.pieces.length, 'piece') + '</p></header><div class="text"><ul class="list tagged">' +
      t.pieces.slice().sort(newest).map(function (p) {
        return '<li><a href="' + esc(leads(p)) + '"' + (!p.body && p.link ? ' rel="noopener"' : '') + '>' + esc(p.title) + '</a><span class="d">' + esc([sec(p), when(p)].filter(Boolean).join(', ')) + '</span></li>';
      }).join('') + '</ul>' + foot(S, true) + '</div>';
    document.title = t.name + ' — ' + S.title;
  }

  /* Notes are numbered by what is showing: 1, 2, 3 down the page, skipping any inside a closed section,
     and counted again each time a section opens or closes. */
  function renumber() {
    var marks = app.querySelectorAll('sup'), notes = app.querySelectorAll('.sn > b'), n = 0;
    for (var i = 0; i < marks.length; i++) {
      if (marks[i].closest('details:not([open])')) continue;
      marks[i].textContent = notes[i].textContent = ++n;
    }
  }
  app.addEventListener('toggle', renumber, true);   /* toggle does not bubble, so it is caught on the way down */

  /* ------------------------------------------------------------------ the graph ---- */
  var FORK = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="6" cy="6" r="2.6"/><circle cx="18" cy="6" r="2.6"/><circle cx="12" cy="18" r="2.6"/><path d="M6 8.6v1.4a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8.6M12 12v3.4"/></svg>';
  /* the small graph's place: in the margin beside the head of the page, where the notes go lower down */
  function plot(S) {
    return '<div class="gwrap"><div class="sn gbox"><p class="gtop"><span>Graph</span><button type="button" class="gfull" aria-label="Open the full graph of ' + esc(S.title) + '">' + FORK + '</button></p>' +
      '<div class="gr" id="gr"></div><p class="gsay" id="gsay"></p></div></div>';
  }
  /* Every page and every link between pages: the contents page, each section that has something in it, each
     piece, and a line from a piece to any other piece its text links to, written [words](?p=its-address). */
  function web(D) {
    var shown = D.pieces.filter(function (p) { return !p.hidden; }), pages = [{ id: '', name: D.site.title, href: home(), kind: 'home' }], links = [], known = {};
    D.sections.forEach(function (sec) {
      var list = shown.filter(function (p) { return p.section === sec.id; });
      if (!list.length) return;
      pages.push({ id: 's:' + sec.id, name: sec.name, href: home(sec.id), kind: 'sec', sec: sec.id }); links.push(['', 's:' + sec.id]);
      list.forEach(function (p) { known[p.id] = 1; pages.push({ id: p.id, name: p.title, href: leads(p), kind: 'piece', sec: sec.id }); links.push(['s:' + sec.id, p.id]); });
    });
    shown.forEach(function (p) {
      if (known[p.id]) String(p.body || '').replace(/\]\((?:\.\/)?\?p=([^)&\s]+)/g, function (_, id) {
        try { id = decodeURIComponent(id); } catch (e) {}
        if (known[id] && id !== p.id && !links.some(function (l) { return (l[0] === p.id && l[1] === id) || (l[0] === id && l[1] === p.id); })) links.push([p.id, id]);
      });
    });
    tagsOn(shown.filter(function (p) { return known[p.id]; })).forEach(function (t) {
      pages.push({ id: 't:' + t.key, name: t.name, href: thref(t.key), kind: 'tag' });
      t.pieces.forEach(function (p) { links.push([p.id, 't:' + t.key]); });
    });
    return { pages: pages, links: links };
  }
  /* What the small graph shows: the page being read and the pages joined to it. On the contents page the pieces
     of a section join when the section is opened; their names show when they are pointed at. */
  function around(G, here, open) {
    var keep = {};
    keep[here] = 1;
    G.links.forEach(function (l) { if (l[0] === here) keep[l[1]] = 1; else if (l[1] === here) keep[l[0]] = 1; });
    G.pages.forEach(function (p) { if (p.kind === 'piece' && open[p.sec]) keep[p.id] = 1; });
    return {
      pages: G.pages.filter(function (p) { return keep[p.id]; }).map(function (p) { return { id: p.id, name: p.name, href: p.href, here: p.id === here, open: p.kind === 'tag', named: here !== '' || p.kind !== 'piece' }; }),
      links: G.links.filter(function (l) { return keep[l[0]] && keep[l[1]]; })
    };
  }
  function graphs(D, here) {
    var G = web(D), box = document.getElementById('gr'), say = document.getElementById('gsay'), rest = 'This page and the pages it links to', small = null;
    if (!window.KhyalGraph) return;
    if (box && !G.pages.some(function (p) { return p.id === here; })) { box.parentNode.parentNode.remove(); box = null; }
    function sections() { return [].slice.call(app.querySelectorAll('details[data-sec]')); }
    function fill() {
      var open = {};
      sections().forEach(function (d) { if (d.open) open[d.getAttribute('data-sec')] = 1; });
      var A = around(G, here, open); small.set(A.pages, A.links);
    }
    if (box) {
      small = KhyalGraph.mount(box, {
        say: function (n) { say.textContent = n ? n.name : rest; },
        pick: function (n) {   /* on the contents page a section's dot opens that section where it stands */
          if (here !== '') return true;
          if (n.id === '') return false;
          var d = sections().filter(function (x) { return 's:' + x.getAttribute('data-sec') === n.id; })[0];
          if (d) { d.open = !d.open; return false; }
        }
      });
      box.graph = small; say.textContent = rest; fill();
      app.addEventListener('toggle', fill, true);
    }
    /* the full graph, over the page: every page, each with its name */
    function full() {
      var back = document.activeElement, over = document.createElement('div'), small = window.innerWidth < 640, tags = G.pages.filter(function (p) { return p.kind === 'tag'; }).length;
      var tip = 'Drag a page to move it, or the space between to move them all. ' + (window.matchMedia('(pointer: coarse)').matches ? 'Pinch' : 'Scroll') + ' to come closer' + (small ? ' and see every name.' : '.');
      over.className = 'over'; over.setAttribute('role', 'dialog'); over.setAttribute('aria-modal', 'true'); over.setAttribute('aria-label', 'Graph of ' + D.site.title);
      over.innerHTML = '<div class="over-in"><p class="over-top"><span class="over-name">Graph of ' + esc(D.site.title) + '</span><span class="n">' + count(G.pages.length - tags, 'page') + ', ' + (tags ? count(tags, 'tag') + ', ' : '') + count(G.links.length, 'link') + '</span>' +
        '<button type="button" class="key over-x">Close</button></p><div class="gr"></div><p class="gsay">' + tip + '</p></div>';
      document.body.appendChild(over); document.documentElement.classList.add('held');
      var line = over.querySelector('.gsay'), big = KhyalGraph.mount(over.querySelector('.gr'), { roam: true, say: function (n) { line.textContent = n ? n.name : tip; } });
      over.querySelector('.gr').graph = big;
      /* on a narrow screen the names of pieces and tags wait until the picture is brought closer, or one is pointed at */
      big.set(G.pages.map(function (p) { return { id: p.id, name: p.name, href: p.href, here: p.id === here, open: p.kind === 'tag', named: !small || p.kind === 'home' || p.kind === 'sec' || p.id === here }; }), G.links);
      function key(ev) { if (ev.key === 'Escape') shut(); }
      function shut() { big.end(); over.remove(); document.documentElement.classList.remove('held'); document.removeEventListener('keydown', key); if (back && back.focus) back.focus(); }
      document.addEventListener('keydown', key);
      over.addEventListener('click', function (ev) { if (ev.target === over || ev.target.closest('.over-x')) shut(); });
      over.querySelector('.over-x').focus();
    }
    [].forEach.call(document.querySelectorAll('.gfull'), function (b) { b.addEventListener('click', full); });
  }

  /* ------------------------------------------------------------------ the panel ---- */
  /* Beside the page on a wide screen, folded above it on a narrow one: the name, the night switch, a search of
     everything on the site, and the sections with their pieces. here is '' on the contents page, a piece's id on
     its page. */
  function panel(D, here) {
    var S = D.site, shown = D.pieces.filter(function (p) { return !p.hidden; }), root = document.documentElement;
    function name(id) { return (D.sections.filter(function (s) { return s.id === id; })[0] || {}).name; }
    var tree = D.sections.map(function (sec) {
      var list = shown.filter(function (p) { return p.section === sec.id; }).sort(newest);
      if (!list.length) return '';
      return '<details' + (list.some(function (p) { return p.id === here; }) ? ' open' : '') + '><summary>' + esc(sec.name) + ' <span class="n">' + list.length + '</span></summary><div class="kids">' +
        list.map(function (p) { return '<a href="' + esc(leads(p)) + '"' + (p.id === here ? ' aria-current="page"' : '') + '>' + esc(p.title) + '</a>'; }).join('') + '</div></details>';
    }).join('');
    var tags = tagsOn(shown.filter(function (p) { return name(p.section); }));
    if (tags.length) tree += '<details' + (/^t:/.test(here) ? ' open' : '') + '><summary>Tags <span class="n">' + tags.length + '</span></summary><div class="kids">' +
      tags.map(function (t) { return '<a href="' + esc(thref(t.key)) + '"' + ('t:' + t.key === here ? ' aria-current="page"' : '') + '>' + esc(t.name) + '<span class="n">' + t.pieces.length + '</span></a>'; }).join('') + '</div></details>';
    side.innerHTML = '<div class="side-top"><a class="side-name" href="' + esc(home()) + '">' + esc(S.title) + (S.titlePa ? ' <span class="pa" lang="pa">' + esc(S.titlePa) + '</span>' : '') + '</a>' +
      '<span class="keys"><button type="button" class="key gfull">Graph</button><button type="button" class="key" id="tone"></button></span></div>' +
      '<details class="fold" id="fold"><summary>Contents and search</summary>' +
      '<label for="find">Search</label><input id="find" type="search" placeholder="a page or a heading" autocomplete="off" spellcheck="false">' +
      '<div class="found" id="found" hidden></div>' +
      '<nav id="tree" aria-label="Contents"><a class="tree-top" href="' + esc(home()) + '"' + (here === '' ? ' aria-current="page"' : '') + '>Contents</a>' + tree + '</nav>' +
      '<p class="side-links">' + (S.substack ? '<a href="' + esc(S.substack) + '" rel="noopener">' + esc(S.title) + ' on Substack</a>' : '') +
      (S.authorUrl ? '<a href="' + esc(S.authorUrl) + '">' + esc(S.author) + '</a>' : '') + '<a href="admin.html">Admin</a></p></details>';

    /* open beside the page, closed above it until asked for */
    var fold = document.getElementById('fold'), wide = window.matchMedia('(min-width: 80em)');
    function lay() { fold.open = wide.matches; }
    wide.addEventListener('change', lay); lay();

    /* search: every piece that holds all the words typed, in its title, its lines of description or its text */
    var find = document.getElementById('find'), found = document.getElementById('found'), list = document.getElementById('tree');
    find.addEventListener('input', function () {
      var ws = find.value.toLowerCase().split(/\s+/).filter(Boolean);
      found.hidden = !ws.length; list.hidden = !!ws.length;
      if (!ws.length) return;
      var hits = shown.filter(function (p) {
        var hay = [p.title, p.summary, p.note, p.when, p.status, p.body, name(p.section)].concat(tagged(p)).join(' ').toLowerCase();
        return name(p.section) && ws.every(function (w) { return hay.indexOf(w) >= 0; });
      }).sort(newest);
      found.innerHTML = hits.length
        ? hits.map(function (p) { return '<a href="' + esc(leads(p)) + '">' + esc(p.title) + ' <span class="n">' + esc(name(p.section)) + '</span></a>'; }).join('')
        : '<p>Nothing on ' + esc(S.title) + ' has “' + esc(find.value.trim()) + '”.</p>';
    });

    /* night and day: the reader's choice is kept on this device; until they choose, the device's own setting decides */
    var tone = document.getElementById('tone'), device = window.matchMedia('(prefers-color-scheme: dark)');
    function night() { var t = root.getAttribute('data-theme'); return t ? t === 'dark' : device.matches; }
    function word() { tone.textContent = night() ? 'Day' : 'Night'; tone.setAttribute('aria-label', night() ? 'Switch to the day page' : 'Switch to the night page'); }
    tone.addEventListener('click', function () {
      var t = night() ? 'light' : 'dark';
      root.setAttribute('data-theme', t);
      try { localStorage.setItem('khyalee.theme', t); } catch (e) {}
      word(); window.dispatchEvent(new Event('khyal-tone'));
    });
    device.addEventListener('change', word); word();
  }

  function draw(D) {
    var id = q.get('p'), p = id && D.pieces.filter(function (x) { return x.id === id && !x.hidden; })[0];
    var tk = !id && q.get('t'), sectioned = D.pieces.filter(function (x) { return !x.hidden && D.sections.some(function (s) { return s.id === x.section; }); });
    var t = tk && tagsOn(sectioned).filter(function (x) { return x.key === tkey(tk); })[0], lost = (id && !p) || (tk && !t);
    if (lost) app.innerHTML = '<div class="text"><p>There is ' + (id ? 'no piece' : 'nothing') + ' at this address. <a href="./">Go to the contents</a>.</p></div>';
    else if (p) piece(D, p);
    else if (t) tagPage(D, t);
    else contents(D);
    renumber();
    var here = lost ? null : p ? p.id : t ? 't:' + t.key : '';
    panel(D, here);
    graphs(D, here);
    var asked = here === '' && app.querySelector('details[data-sec][open]');   /* arrived at a section by its address */
    if (asked) asked.scrollIntoView({ block: 'center' });
  }

  var draft = null;
  if (previewing) try { draft = JSON.parse(localStorage.getItem('khyalee.preview')); } catch (e) {}
  if (draft) draw(draft);
  else fetch('data/khyal.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(draw)
    .catch(function () { app.innerHTML = '<div class="text"><p>The contents could not be loaded. Try again in a moment, or read <a href="https://khyalee.substack.com/">Khyal on Substack</a>.</p></div>'; });
})();
