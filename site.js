/* Khyal. Reads data/khyal.json and draws the contents page, or one piece when the address ends in ?p=<id>.
   Everything on the site is edited from admin.html, which saves that one file. */
(function () {
  var app = document.getElementById('app');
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
    var html = banner() + '<header class="head"><h1>' + esc(S.title) + (S.titlePa ? ' <span class="pa" lang="pa">' + esc(S.titlePa) + '</span>' : '') + '</h1>' +
      (S.tagline ? '<p class="desc">' + esc(S.tagline) + '</p>' : '') +
      '<p class="facts">' + esc(D.sections.map(function (s) { return s.name.toLowerCase(); }).join(', ')) + '<br>' +
      'by <a href="' + esc(S.authorUrl) + '">' + esc(S.author) + '</a></p></header><div class="text">';
    if (S.intro) html += lead(S.intro, inline);
    D.sections.forEach(function (sec) {
      var list = shown.filter(function (p) { return p.section === sec.id; })
        .sort(function (a, b) { return (b.date || '') < (a.date || '') ? -1 : (b.date || '') > (a.date || '') ? 1 : 0; });
      if (!list.length) { html += '<p class="none">' + esc(sec.name) + ' <span class="n">none yet</span></p>'; return; }
      html += '<details><summary>' + esc(sec.name) + ' <span class="n">' + list.length + '</span></summary><ul class="list">' + list.map(function (p) {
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
    app.innerHTML = banner() + '<p class="crumb"><a href="./' + (previewing ? '?preview' : '') + '">' + esc(S.title) + '</a>' + (S.titlePa ? ' <span class="pa" lang="pa">' + esc(S.titlePa) + '</span>' : '') + '</p>' +
      '<header class="head piece"><h1>' + esc(p.title) + '</h1>' + (p.summary ? '<p class="desc">' + inline(p.summary) + '</p>' : '') +
      '<p class="facts">' + esc(facts.join(' · ')) + '</p></header><div class="text">' + body(p.body || '') +
      (p.link ? '<p class="out"><a href="' + esc(p.link) + '" rel="noopener">' + esc(p.linkText || (host(p.link) ? 'Read it on ' + host(p.link) : 'Read it')) + '</a></p>' : '') +
      foot(S, true) + '</div>';
    document.title = p.title + ' — ' + S.title;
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

  function draw(D) {
    var id = q.get('p'), p = id && D.pieces.filter(function (x) { return x.id === id && !x.hidden; })[0];
    if (id && !p) app.innerHTML = '<div class="text"><p>There is no piece at this address. <a href="./">Go to the contents</a>.</p></div>';
    else if (p) piece(D, p);
    else contents(D);
    renumber();
  }

  var draft = null;
  if (previewing) try { draft = JSON.parse(localStorage.getItem('khyalee.preview')); } catch (e) {}
  if (draft) draw(draft);
  else fetch('data/khyal.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(draw)
    .catch(function () { app.innerHTML = '<div class="text"><p>The contents could not be loaded. Try again in a moment, or read <a href="https://khyalee.substack.com/">Khyal on Substack</a>.</p></div>'; });
})();
