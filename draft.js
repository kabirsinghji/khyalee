/* Drafting, in Khyal's admin page. The Zibaldone is one running book of entries, laid out like mail (notes.js).
   Write is one page, with those entries beside it. The page is an outline, a draft or the finished text, whichever is asked for: a point is one line, its paragraph, and the sentence that
   connects it to the point before. Then a library of sources with citation styles, and ways out: Word, Markdown, LaTeX,
   Substack, a page to print, or Khyal.

   Everything is kept in data/drafts.json, on the branch named drafts, which the admin page keeps in step between devices. The
   site never reads it, but anyone who opens that file directly can.
     { notes: [entry, see notes.js], articles: [{ id, title, page: [point], loose: [point] }], refs: [CSL-JSON], style }
     a point is { id, line, body, join, head, from }   loose: set aside from this piece; from: the note it came from; join: the connecting sentence; head: its line is a heading in the text

   In the text:
     [@key]  [@key, p. 45]  [see @a, 12; @b]  cites sources from the library (the same marks Pandoc uses)
     ^[A note of your own.]   a footnote, which may cite sources too
     *italic*  **bold**  [a link](https://…)  and a paragraph that starts with > is a quotation

   Citations are set by citeproc-js (vendor/citeproc.js) from Citation Style Language styles (vendor/csl/).

   KhyalDraft.mount(api) is called once by the admin page:
     api = { el, data(), site(), changed(), note(kind, text), openPiece(id), freeId(base, list), slug(text) }
   KhyalDraft.show() when the Drafting tab opens; KhyalDraft.reload() after data/drafts.json
   loads again or another device changed it; KhyalDraft.status(text) says how saving stands. */
(function () {
  'use strict';
  var A, V = { view: 'notes', mode: 'draft', art: null, ghost: null, ref: null, ex: 'substack', open: null, ask: null, find: '', undo: null }, N = null;
  var STYLES = [['chicago-notes-bibliography', 'Chicago, notes and bibliography'], ['chicago-author-date', 'Chicago, author-date'], ['apa', 'APA 7'],
    ['modern-language-association', 'MLA 9'], ['harvard-cite-them-right', 'Harvard'], ['nlm-citation-sequence', 'Vancouver']];
  var $ = function (id) { return document.getElementById(id); };
  function D() { return A.data(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function low(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function pieces() { var s = A.site(); return s ? s.pieces : []; }
  function pieceByTitle(t) { t = low(t); return pieces().filter(function (p) { return low(p.title) === t; })[0] || null; }
  /* The piece being written. Until something is written in a new one it is a blank that is not kept. */
  function blank() { return V.ghost = V.ghost || { id: uid('a'), title: '', page: [], loose: [] }; }
  function art() { var l = D().articles; return l.filter(function (a) { return a.id === V.art; })[0] || (V.ghost || !l.length ? blank() : l[l.length - 1]); }
  function texts(a) { return a.page.concat(a.loose).map(function (t) { return [t.join, t.body].join(' '); }).join(' '); }
  function paras(a, all) {   /* the page as paragraphs, headings among them; with all, also a line for each point not written yet */
    var out = [];
    a.page.forEach(function (t) {
      var line = t.line.trim(), body = String(t.body || '').trim();
      if (t.head && line) out.push({ text: '## ' + line, id: t.id });
      if (body) [String(t.join || '').trim(), body].filter(Boolean).join(' ').split(/\n\s*\n/).forEach(function (p) { out.push({ text: p, id: t.id }); });
      else if (all && !t.head) out.push({ text: 'Not written yet: ' + line, id: t.id, gap: true });
    });
    return out;
  }
  function refs() { var o = {}; D().refs.forEach(function (r) { o[r.id] = r; }); return o; }
  function changed() { var a = V.ghost; if (a && (a.title || a.page.length || a.loose.length)) { D().articles.push(a); V.art = a.id; V.ghost = null; } A.changed(); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }

  /* ------------------------------------------------------------------ marks in the text -- */
  function close(t, s) { var d = 0; for (var j = s; j < t.length; j++) { if (t[j] === '[') d++; else if (t[j] === ']' && !--d) return j; } return -1; }
  var LABELS = { p: 'page', pp: 'page', page: 'page', pages: 'page', chap: 'chapter', chapter: 'chapter', ch: 'chapter', sec: 'section', section: 'section',
    vol: 'volume', volume: 'volume', fol: 'folio', folio: 'folio', n: 'note', note: 'note', para: 'paragraph', l: 'line', line: 'line', fig: 'figure', col: 'column' };
  function cluster(inner) {   /* "see @a, p. 12; @b" → [{ id, prefix, locator, label }, …], or null when it is not a citation */
    var parts = inner.split(';'), out = [];
    for (var i = 0; i < parts.length; i++) {
      var m = /^([\s\S]*?)(-?)@([A-Za-z0-9_][\w:.\-]*)(?:\s*,\s*([\s\S]*))?$/.exec(parts[i].trim());
      if (!m || (m[1] && !/\s$/.test(m[1]))) return null;
      var it = { id: m[3] }, rest = (m[4] || '').trim(), l;
      if (m[1].trim()) it.prefix = m[1].trim() + ' ';
      if (m[2]) it['suppress-author'] = true;
      if (rest) {
        if ((l = /^([a-z]+)\.?\s+([\divxlcdm][\w\-–,\s]*)$/i.exec(rest)) && LABELS[l[1].toLowerCase()]) { it.label = LABELS[l[1].toLowerCase()]; it.locator = l[2].trim(); }
        else if ((l = /^(\d[\d\-–,\s]*)$/.exec(rest))) { it.label = 'page'; it.locator = l[1].trim(); }
        else it.suffix = ', ' + rest;
      }
      out.push(it);
    }
    return out.length ? out : null;
  }
  function cited(t) {   /* every source key the text cites */
    var keys = [], re = /\[([^\[\]]*@[^\[\]]*)\]/g, m;
    while ((m = re.exec(String(t || '')))) (cluster(m[1]) || []).forEach(function (x) { if (keys.indexOf(x.id) < 0) keys.push(x.id); });
    return keys;
  }
  function family(r) { var a = (r.author || r.editor || [])[0]; return a ? a.family || a.literal || '' : (r.title || r.id).split(/[:.]/)[0]; }
  function year(r) { var d = r.issued && r.issued['date-parts'] && r.issued['date-parts'][0]; return d && d[0] ? String(d[0]) : (r.issued && r.issued.literal) || 'n.d.'; }
  /* *italic*, **bold** and [links](…) → pieces of text, each with how it is set */
  function tokens(md) {
    var out = [], re = /(\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*\*|\[[^\[\]\n]+\]\((?:https?:|mailto:)[^)\s]+\))/g, last = 0, m;
    md = String(md || '');
    while ((m = re.exec(md))) {
      if (m.index > last) out.push({ t: md.slice(last, m.index) });
      var s = m[0];
      if (s.slice(0, 2) === '**') out.push({ t: s.slice(2, -2), b: true });
      else if (s[0] === '*') out.push({ t: s.slice(1, -1), i: true });
      else { var k = s.indexOf(']('); out.push({ t: s.slice(1, k), href: s.slice(k + 2, -1) }); }
      last = re.lastIndex;
    }
    if (last < md.length) out.push({ t: md.slice(last) });
    return out;
  }
  function mdHtml(md) {
    return tokens(md).map(function (x) {
      var h = esc(x.t);
      if (x.i) h = '<i>' + h + '</i>'; if (x.b) h = '<b>' + h + '</b>';
      if (x.href) h = '<a href="' + esc(x.href) + '" target="_blank" rel="noopener">' + h + '</a>';
      return h;
    }).join('');
  }
  function blocks(text) {   /* a paragraph, with what kind of block it is */
    var t = String(text || ''), kind = 'p';
    if (/^#{1,3}\s/.test(t)) { kind = 'h'; t = t.replace(/^#{1,3}\s+/, ''); }
    else if (/^>\s?/.test(t)) { kind = 'q'; t = t.replace(/^>\s?/gm, ''); }
    return { kind: kind, text: t };
  }

  /* ------------------------------------------------------------------ the citation engine -- */
  var ENG = { lib: null, xml: {}, locale: null, wait: {} };
  function script(src) { return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { no(new Error('could not load ' + src)); }; document.head.appendChild(s); }); }
  function text(url) { return fetch(url).then(function (r) { if (!r.ok) throw new Error(url + ' answered ' + r.status); return r.text(); }); }
  function builtIn(id) { return STYLES.some(function (s) { return s[0] === id; }); }
  function styleXml(id) {
    if (ENG.xml[id]) return Promise.resolve(ENG.xml[id]);
    if (builtIn(id)) return text('vendor/csl/' + id + '.csl').then(function (x) { return (ENG.xml[id] = x); });
    var kept = null; try { kept = localStorage.getItem('khy.csl.' + id); } catch (e) {}
    if (kept) return Promise.resolve(ENG.xml[id] = kept);
    var base = 'https://raw.githubusercontent.com/citation-style-language/styles/master/';
    return text(base + id + '.csl').catch(function () { return text(base + 'dependent/' + id + '.csl'); }).then(function (x) {
      var parent = /rel="independent-parent"\s+href="[^"]*\/styles\/([\w-]+)"/.exec(x);   /* a style that only renames another: take the other */
      return parent ? styleXml(parent[1]) : x;
    }).then(function (x) { if (!/<style[\s>]/.test(x)) throw new Error('that is not a citation style'); try { localStorage.setItem('khy.csl.' + id, x); } catch (e) {} return (ENG.xml[id] = x); });
  }
  function ready(id) {
    if (!ENG.wait[id]) ENG.wait[id] = Promise.all([
      ENG.lib || (ENG.lib = window.CSL ? Promise.resolve() : script('vendor/citeproc.js')),
      ENG.locale ? Promise.resolve(ENG.locale) : text('vendor/csl/locales-en-US.xml').then(function (x) { return (ENG.locale = x); }),
      styleXml(id)
    ]).then(function () { ENG.ok = ENG.ok || {}; ENG.ok[id] = true; }, function (e) { delete ENG.wait[id]; throw e; });
    return ENG.wait[id];
  }
  function isReady(id) { return !!(ENG.ok && ENG.ok[id] && window.CSL); }
  function styleId() { return D().style || STYLES[0][0]; }
  function styleName(id) { var b = STYLES.filter(function (s) { return s[0] === id; })[0]; if (b) return b[1]; var m = /<title>([^<]+)<\/title>/.exec(ENG.xml[id] || ''); return m ? m[1] : id; }
  function format(id) { var m = /citation-format="([a-z-]+)"/.exec(ENG.xml[id] || ''); return m ? m[1] : 'author-date'; }
  function bibHead(id) { var f = format(id); return f === 'note' ? 'Bibliography' : /modern-language/.test(id) || f === 'author' ? 'Works Cited' : 'References'; }
  function engine(id) {
    var R = refs();
    return new window.CSL.Engine({
      retrieveLocale: function () { return ENG.locale; },
      retrieveItem: function (k) {
        var r = JSON.parse(JSON.stringify(R[k]));
        if (!r['title-short'] && /:/.test(r.title || '')) r['title-short'] = r.title.split(':')[0].trim();   /* the short title of a later note */
        return r;
      }
    }, ENG.xml[id], 'en-US');
  }
  function bibEntries(e) {
    var b = e.makeBibliography();
    return b ? b[1].map(function (h) { return h.replace(/<div class="csl-left-margin">([\s\S]*?)<\/div>\s*<div class="csl-right-inline">([\s\S]*?)<\/div>/, '$1 $2').replace(/<\/?div[^>]*>/g, '').trim(); }) : [];
  }

  /* An article (or any list of paragraphs) with its citations set in a style:
     { note, blocks: [{ kind, parts }], notes: [parts], bib: [html], head }; a part is { md } text, { fn: n } a note mark,
     or { html } a citation as the style sets it. In a notes style each citation is a footnote; ^[…] is one in any style. */
  function setCitations(paras, id) {
    var R = refs(), note = format(id) === 'note', cites = [], notes = [], n = 0;
    function scan(t, top, inNote) {
      var parts = [], buf = '', i = 0;
      function flush() { if (buf) parts.push({ md: buf }); buf = ''; }
      function mark(k) { buf = buf.replace(/\s+$/, ''); var p = /^[.,;:!?]+/.exec(t.slice(i)); if (p) { buf += p[0]; i += p[0].length; } flush(); parts.push({ fn: k }); }
      while (i < t.length) {
        if (top && t[i] === '^' && t[i + 1] === '[') {
          var e1 = close(t, i + 1);
          if (e1 > 0) { var k = ++n, inner = t.slice(i + 2, e1); i = e1 + 1; notes[k - 1] = scan(inner, false, k); mark(k); continue; }
        }
        if (t[i] === '[') {
          var e2 = close(t, i), cl = e2 > 0 ? cluster(t.slice(i + 1, e2)) : null;
          if (cl) {
            var known = cl.filter(function (x) { return R[x.id]; });
            i = e2 + 1;
            if (known.length < cl.length) { buf += '[' + cl.filter(function (x) { return !R[x.id]; }).map(function (x) { return '@' + x.id; }).join('; ') + ': not in References]'; if (!known.length) continue; }
            var cid = 'c' + cites.length;
            if (note && top) { var k2 = ++n; cites.push({ citationID: cid, citationItems: known, properties: { noteIndex: k2 } }); notes[k2 - 1] = [{ cite: cid }]; mark(k2); }
            else { cites.push({ citationID: cid, citationItems: known, properties: { noteIndex: inNote || 0 } }); flush(); parts.push({ cite: cid }); }
            continue;
          }
        }
        buf += t[i]; i++;
      }
      flush(); return parts;
    }
    var bl = paras.map(function (p) { var x = blocks(p.text); return { kind: x.kind, parts: scan(x.text, true, 0) }; });
    var e = engine(id), set = {}, bib = [];
    if (cites.length) { e.rebuildProcessorState(cites, 'html').forEach(function (c) { set[c[0]] = c[2]; }); bib = bibEntries(e); }
    function fill(parts) {
      var out = parts.map(function (x) { return x.cite ? { html: set[x.cite] || '' } : x; });
      for (var j = 0; j < out.length - 1; j++) if (out[j].html != null && out[j + 1].md != null && /\.(<\/[^>]+>)*$/.test(out[j].html) && /^\./.test(out[j + 1].md)) out[j + 1] = { md: out[j + 1].md.slice(1) };   /* a note that ends its citation with a full stop needs no second one */
      return out;
    }
    function noteOf(p) {   /* a footnote that is only a citation begins with a capital: "see McLeod" becomes "See McLeod" */
      var f = fill(p);
      if (f.length === 1 && f[0].html != null) f[0] = { html: f[0].html.replace(/^((?:<[^>]+>)*)([a-z])/, function (_, tags, c) { return tags + c.toUpperCase(); }) };
      return f;
    }
    return { note: note, blocks: bl.map(function (b) { return { kind: b.kind, parts: fill(b.parts) }; }), notes: notes.map(noteOf), bib: bib, head: bibHead(id) };
  }
  function partsHtml(parts) { return parts.map(function (x) { return x.md != null ? mdHtml(x.md) : x.fn ? '<sup>' + x.fn + '</sup>' : x.html; }).join(''); }
  function articleHtml(a, C, withTitle, from) {   /* the piece as HTML, for Read, Substack and the page to print; from: the paragraphs, so that Read can lead back to them */
    var h = withTitle ? '<h1>' + esc(a.title || 'Untitled') + '</h1>' : '';
    C.blocks.forEach(function (b, i) { var in_ = partsHtml(b.parts), at = from ? ' data-go="' + esc(from[i].id) + '"' + (from[i].gap ? ' class="gap"' : '') : ''; h += b.kind === 'h' ? '<h2' + at + '>' + in_ + '</h2>' : b.kind === 'q' ? '<blockquote' + at + '><p>' + in_ + '</p></blockquote>' : '<p' + at + '>' + in_ + '</p>'; });
    if (C.notes.length) h += '<h3>Notes</h3>' + C.notes.map(function (p, i) { return '<p class="fn">' + (i + 1) + '. ' + partsHtml(p) + '</p>'; }).join('');
    if (C.bib.length) h += '<h3>' + C.head + '</h3>' + C.bib.map(function (x) { return '<p class="bib">' + x + '</p>'; }).join('');
    return h;
  }
  function decode(s) { var t = document.createElement('textarea'); t.innerHTML = s; return t.value; }
  function htmlMd(h) {   /* a citation as the style set it, in the site's Markdown */
    return decode(String(h).replace(/<\/?(i|em)>/g, '*').replace(/<\/?(b|strong)>/g, '**').replace(/<[^>]+>/g, ''));
  }

  /* ------------------------------------------------------------------ the page -- */
  function markup() {
    A.el.innerHTML =
      '<div class="w-bar"><span class="seg" id="w-tabs" role="group" aria-label="Drafting"><button type="button" data-v="notes">Zibaldone</button><button type="button" data-v="write">Write</button><button type="button" data-v="refs">Sources</button></span><span class="grow"></span><span id="w-state" role="status"></span></div>' +
      '<div id="dv-notes" class="z"></div>' +
      '<div class="w-bar w-bar2" id="w-bar2"><label class="sr" for="w-pick">Piece</label><select id="w-pick"></select><button type="button" class="quiet" id="w-new">New piece</button>' +
        '<span class="seg" id="w-modes" role="group" aria-label="How the page is shown"><button type="button" data-m="outline">Outline</button><button type="button" data-m="draft">Draft</button><button type="button" data-m="read">Read</button></span>' +
        '<span class="grow"></span><button type="button" class="quiet" id="w-exp">Export</button></div>' +
      /* writing: the notes, and the page */
      '<div id="dv-write" class="w">' +
        '<aside id="w-tray"><label class="sr" for="w-add">A new thought</label><textarea id="w-add" rows="2" enterkeyhint="done" placeholder="A thought for later? Enter puts it in the Zibaldone."></textarea><div id="w-loose"></div><h2>Zibaldone</h2><label class="sr" for="w-find">Search the Zibaldone</label><input type="text" id="w-find" placeholder="Search" autocomplete="off"><div id="w-notes"></div></aside>' +
        '<div id="w-main"><label class="sr" for="w-title">Title</label><textarea id="w-title" rows="1" placeholder="Title"></textarea>' +
          '<p class="w-hint"><span id="w-hint"></span> <label class="sr" for="w-style">Citation style</label><select id="w-style"></select></p><div id="w-page"></div>' +
          '<p class="w-foot"><span id="w-count"></span> <button type="button" class="link" id="w-del">Delete this piece</button></p>' +
          '</div></div>' +
      /* export */
      '<div id="dv-export" class="da-ex" hidden><div class="da-exl"><p class="dn-h">Export the piece</p><div id="ex-opts"></div><p class="da-help"><label for="ex-style">Citation style</label> <select id="ex-style"></select></p></div>' +
        '<div class="da-exr"><div class="da-exbar"><span id="ex-what"></span><span id="ex-secbox" hidden><label for="ex-sec">Into the section</label> <select id="ex-sec"></select></span><button type="button" class="primary" id="ex-go"></button></div><p class="note" id="ex-note" role="status"></p><div id="ex-prev" class="da-prev"></div></div></div>' +
      /* references */
      '<div id="dv-refs" class="drf" hidden>' +
        '<div class="drf-main"><div class="drf-add"><label class="sr" for="r-in">Add a source</label><textarea id="r-in" rows="2" placeholder="Paste a DOI, ISBN or link, or BibTeX or RIS from EndNote, Zotero or Google Scholar" spellcheck="false"></textarea><button type="button" class="primary" id="r-add">Add</button></div>' +
          '<p class="drf-tools"><label class="btn" for="r-file">Import a library file (.ris, .bib)</label><input type="file" id="r-file" accept=".ris,.bib,.txt" hidden><button type="button" class="quiet" id="r-bib">Download them all as BibTeX</button><span>A DOI or ISBN fills in the details by itself.</span></p>' +
          '<p class="note" id="r-note" role="status"></p><div class="drf-box"><table id="r-table"><thead><tr><th>Author</th><th>Year</th><th>Title</th><th>Cited in</th></tr></thead><tbody></tbody></table></div>' +
          '<form id="r-form" class="drf-form" autocomplete="off" hidden></form></div>' +
        '<aside class="drf-side"><h2 class="dn-h">Citation style</h2><div id="r-styles"></div>' +
          '<div class="drf-other"><label class="f"><span>Any other style, by its name in the Citation Style Language’s list</span><input type="text" id="r-other" placeholder="for example turabian-fullnote-bibliography" spellcheck="false"></label><button type="button" id="r-load">Use it</button></div>' +
          '<h3 class="dn-h" id="r-citeh">In a footnote</h3><p id="r-cite" class="drf-prev"></p><h3 class="dn-h" id="r-bibh">In the bibliography</h3><p id="r-bibl" class="drf-prev hang"></p>' +
          '<p class="da-help">Pick a source on the left. Changing the style sets every footnote and bibliography in your writing anew.</p></aside>' +
      '</div>' +
      '<div id="sug" class="sug" role="listbox" aria-label="Suggestions" hidden></div><div id="w-told" role="status" hidden></div>';
  }

  function view(v) {
    V.view = v; hideSug();
    $('dv-notes').hidden = v !== 'notes'; $('w-bar2').hidden = v !== 'write' && v !== 'export'; $('dv-write').hidden = v !== 'write'; $('dv-export').hidden = v !== 'export'; $('dv-refs').hidden = v !== 'refs';
    draw();
  }
  function draw() {
    if (!A.data()) return;
    drawBar();
    if (V.view === 'notes') N.draw(); else if (V.view === 'write') drawWrite(); else if (V.view === 'export') drawExport(); else drawRefs();
  }
  function drawBar() {
    var a = art(), list = D().articles, all = list.indexOf(a) < 0 ? list.concat([a]) : list;
    $('w-pick').innerHTML = all.map(function (x) { return '<option value="' + esc(x.id) + '"' + (x === a ? ' selected' : '') + '>' + esc(x.title || 'Untitled') + '</option>'; }).join('');
    [].forEach.call($('w-modes').children, function (b) { b.setAttribute('aria-pressed', V.view === 'write' && b.getAttribute('data-m') === V.mode); });
    [].forEach.call($('w-tabs').children, function (b) { var v = b.getAttribute('data-v'); b.setAttribute('aria-pressed', v === V.view || (v === 'write' && V.view === 'export')); });
    $('w-exp').setAttribute('aria-pressed', V.view === 'export');
  }

  /* ------------------------------------------------------------------ writing -- */
  var HINT = { outline: 'One point a line. Enter starts the next. Drag to reorder, or drag an entry in.',
    draft: 'Write each point out in full. Between two points, say how one leads to the next. For a page number, type it after the source: [@key, 45].',
    read: 'As a reader would see it. Press a paragraph to go back and change it. Set in' };
  var LINKS = ['But', 'So', 'Because of this,', 'For example,', 'In the same way,', 'To see why,'];
  function field(t, f, cls, ph, label) { return '<textarea rows="1" class="' + cls + '" data-id="' + esc(t.id) + '" data-f="' + f + '" placeholder="' + esc(ph) + '" aria-label="' + esc(label) + '">' + esc(t[f]) + '</textarea>'; }
  function press(a, t, say) { return '<button type="button" class="link" data-a="' + a + '" data-id="' + esc(t.id) + '">' + say + '</button>'; }
  function drawWrite() {
    var a = art(), m = V.mode, page = $('w-page');
    if (document.activeElement !== $('w-title')) $('w-title').value = a.title;
    $('w-hint').textContent = HINT[m]; $('w-style').hidden = m !== 'read'; styleSelect($('w-style'));
    drawTray();
    $('w-loose').innerHTML = (a.loose.length ? '<h2>Set aside from this piece</h2>' : '') + a.loose.map(function (t) {
      var on = V.open === t.id;
      return '<div class="t" draggable="true" data-id="' + esc(t.id) + '">' + field(t, 'line', 'line', 'A thought', 'Thought') + (on ? field(t, 'body', 'more', 'Write as much as you like. It comes with the thought.', 'More of this thought') : t.body ? '<p class="w-more">' + esc(t.body.length > 90 ? t.body.slice(0, 88) + '…' : t.body) + '</p>' : '') +
        '<div class="acts">' + press('place', t, 'Put on the page') + press('open', t, on ? 'Close' : 'Write more') + press('drop', t, 'Delete') + '</div></div>';
    }).join('');
    page.className = m;
    if (m === 'read') drawRead(); else {
      page.innerHTML = a.page.map(function (t, i) {
        var join = m === 'draft' && i ? '<div class="join' + (t.join ? ' ok' : '') + '">' + (t.join || V.ask === t.id ? field(t, 'join', 'jt', 'How does the last point lead here?', 'Connecting sentence') +
          (t.join ? '' : '<div class="chips">' + LINKS.map(function (l) { return '<button type="button" data-a="link" data-id="' + esc(t.id) + '" data-l="' + l + '">' + l + '</button>'; }).join('') + '</div>') : press('ask', t, 'Connect these two')) + '</div>' : '';
        return join + '<div class="it' + (t.head ? ' head' : '') + '" data-id="' + esc(t.id) + '"><span class="grip" draggable="true" title="Drag to move" aria-hidden="true">⠿</span><div class="top">' + field(t, 'line', 'line', 'The point', 'Point ' + (i + 1)) +
          '<span class="acts">' + (m === 'draft' ? press('cite', t, 'Cite') + press('note', t, 'Footnote') : '') + press('up', t, 'Up') + press('down', t, 'Down') + press('head', t, t.head ? 'Not a heading' : 'Heading') + press('aside', t, 'Set aside') + '</span></div>' +
          (m === 'draft' ? field(t, 'body', 'body', 'Say it in full…', 'Paragraph ' + (i + 1)) : '') + '</div>';
      }).join('') + '<div id="w-end">' + (a.page.length ? 'Drop an entry here, or ' : 'Start here: drop an entry, or ') + '<button type="button" class="link" data-a="add">' + (a.page.length ? 'add a point' : 'write your first point') + '</button>.</div>';
    }
    [].forEach.call($('dv-write').querySelectorAll('textarea'), grow);
    tally();
  }
  function drawTray() {   /* the notes that are not on this page yet */
    var on = art().page.concat(art().loose).map(function (t) { return t.from; }), list = N.list(V.find).filter(function (n) { return on.indexOf(n.id) < 0; });
    $('w-notes').innerHTML = list.map(function (n) { return '<div class="t" draggable="true" data-note="' + esc(n.id) + '"><p class="w-n">' + N.row(n) + '</p><div class="acts"><button type="button" class="link" data-a="bring" data-id="' + esc(n.id) + '">Put on the page</button><button type="button" class="link" data-a="see" data-id="' + esc(n.id) + '">Open</button></div></div>'; }).join('') ||
      '<p class="w-say">' + (V.find ? 'Nothing has those words.' : D().notes.length ? 'Every entry is on the page.' : 'What you gather in the Zibaldone shows up here.') + '</p>';
  }
  function drawRead() {
    var a = art(), id = styleId(), page = $('w-page'), list = paras(a, true);
    if (!isReady(id)) { page.innerHTML = '<p class="empty">Loading the citation style…</p>'; ready(id).then(function () { if (V.view === 'write' && V.mode === 'read') drawRead(); }, function (e) { page.innerHTML = '<p class="note err">' + esc(e.message) + '</p>'; }); return; }
    page.innerHTML = list.length ? '<div class="da-read">' + articleHtml(a, setCitations(list, id), false, list) + '</div>' : '<p class="empty">Nothing on the page yet.</p>';
  }
  function tally() {
    var p = art().page, w = p.filter(function (t) { return t.body; }).length, j = p.slice(1).filter(function (t) { return t.join; }).length;
    $('w-count').textContent = p.length ? w + ' of ' + plural(p.length, 'point') + ' written, ' + j + ' of ' + (p.length - 1) + ' connected.' : '';
    $('w-del').hidden = D().articles.indexOf(art()) < 0;
  }
  function grow(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + t.offsetHeight - t.clientHeight + 'px'; }
  function spotIn(t, f) { return $('w-page').querySelector('textarea[data-id="' + t.id + '"][data-f="' + f + '"]'); }
  function into(t, f) { var e = t && spotIn(t, f); if (e) { e.focus(); e.setSelectionRange(e.value.length, e.value.length); } }
  function thought(line) { return { id: uid('t'), line: line, body: '' }; }
  function point(n) {   /* an entry, as a point on the page: its own copy of the words, what one thinks first, then what was found with its source cited */
    var found = String(n.body || '').trim(), mine = String(n.mine || '').trim();
    if (n.src) found += (found ? ' ' : '') + '[@' + n.src + (n.at ? ', ' + n.at : '') + ']';
    return { id: uid('t'), line: n.line || (mine && mine.length < 120 ? mine : N.name(n)), body: [mine, found].filter(Boolean).join(' '), from: n.id };
  }
  function place(notes, title) {   /* entries onto the page of the piece in hand, or of one with this title */
    if (title) { var old = D().articles.filter(function (x) { return low(x.title) === low(title); })[0]; if (old) V.art = old.id; else { V.ghost = V.art = null; blank().title = title; } view('write'); }
    var a = art(), on = a.page.map(function (t) { return t.from; }), go = notes.filter(function (n) { return on.indexOf(n.id) < 0; }), where = a.title ? '“' + a.title + '”' : 'your untitled piece';
    if (!go.length) return tell('Already on the page of ' + where + '.');
    remember(); go.forEach(function (n) { a.page.push(point(n)); });
    changed(); draw(); tell((go.length > 1 ? go.length + ' entries are' : 'It is') + ' now on the page of ' + where + '.', true);
  }
  function find(id) { var a = art(); return a.page.concat(a.loose).filter(function (t) { return t.id === id; })[0]; }
  function move(t, to, at) {   /* a thought to a place on the page or in the pile, from wherever it is */
    var a = art();
    ['page', 'loose'].forEach(function (k) { a[k] = a[k].filter(function (x) { return x !== t; }); });
    a[to].splice(at, 0, t);
  }
  var told = 0;
  function remember() {   /* how things stand, for Undo */
    var id = art().id, a = JSON.stringify(art()), n = JSON.stringify(D().notes);
    V.undo = function () { var x = D().articles.filter(function (y) { return y.id === id; })[0], was = JSON.parse(a); if (x) { x.page = was.page; x.loose = was.loose; } D().notes = JSON.parse(n); };
  }
  function tell(msg, undo) {
    clearTimeout(told); $('w-told').innerHTML = esc(msg) + (undo ? '<button type="button" class="link" id="w-undo">Undo</button>' : ''); $('w-told').hidden = false;
    told = setTimeout(function () { $('w-told').hidden = true; }, 7000);
  }
  function put(e, before, after) {   /* words into a field where the caret is */
    e.setRangeText(before + after, e.selectionStart, e.selectionEnd, 'end');
    e.setSelectionRange(e.selectionStart - after.length, e.selectionStart - after.length);
    e.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function act(k, id, b) {
    var a = art(), t = find(id), i = a.page.indexOf(t);
    if (k === 'bring') return place([N.by(id)]);
    if (k === 'see') { view('notes'); return N.open(id); }
    if (k === 'cite' || k === 'note') {
      var e = document.activeElement; if (!e || e.getAttribute('data-id') !== id || e.getAttribute('data-f') !== 'body') { into(t, 'body'); e = spotIn(t, 'body'); }
      if (k === 'note') return put(e, '^[', ']');
      if (!D().refs.length) return tell('No sources yet. Press Sources to add one.');
      return put(e, (/(^|[\s(\[])$/.test(e.value.slice(0, e.selectionStart)) ? '' : ' ') + '@', '');
    }
    if (k === 'open') { V.open = V.open === id ? null : id; drawWrite(); return; }
    if (k === 'ask') { V.ask = id; drawWrite(); return into(t, 'join'); }
    if (k === 'place' || k === 'aside' || k === 'drop') remember();
    if (k === 'place') move(t, 'page', a.page.length);
    else if (k === 'aside') move(t, 'loose', 0);
    else if (k === 'drop') a.loose = a.loose.filter(function (x) { return x !== t; });
    else if (k === 'up') move(t, 'page', Math.max(0, i - 1));
    else if (k === 'down') move(t, 'page', i + 1);
    else if (k === 'head') t.head = !t.head;
    else if (k === 'link') t.join = b.getAttribute('data-l') + ' ';
    else if (k === 'add') a.page.push(t = thought(''));
    changed(); drawWrite();
    if (k === 'link') into(t, 'join'); if (k === 'add') into(t, 'line');
    if (k === 'place') tell('Added at the end of the page.', true); if (k === 'aside') tell('Set aside, with everything you wrote in it.', true); if (k === 'drop') tell('Thought deleted.', true);
  }

  /* ------------------------------------------------------------------ sources offered while typing @ -- */
  var SUG = { box: null, items: [], at: 0, start: 0, field: null };
  function hideSug() { if (SUG.box) SUG.box.hidden = true; SUG.items = []; SUG.field = null; }
  function suggest(field) {
    var c = field.selectionStart, m = /(^|[\s(\[;])@([\w:.\-]*)$/.exec(field.value.slice(0, c)), items = [];
    if (m) {
      var q = low(m[2]), inside = /\[[^\]]*$/.test(field.value.slice(0, c)) && !/\^\[[^\[\]]*$/.test(field.value.slice(0, c));
      D().refs.forEach(function (r) { if (!q || low(r.id).indexOf(q) > -1 || low(family(r)).indexOf(q) > -1 || low(r.title).indexOf(q) > -1) items.push({ say: family(r) + ' ' + year(r), put: inside ? '@' + r.id : '[@' + r.id + ']', small: (r.title || '').slice(0, 60) }); });
      SUG.start = c - m[2].length - 1;
    }
    if (!items.length) { hideSug(); return; }
    SUG.items = items.slice(0, 8); SUG.at = 0; SUG.field = field;
    field.insertAdjacentElement('afterend', SUG.box);
    paintSug(); SUG.box.hidden = false;
  }
  function paintSug() {
    SUG.box.innerHTML = SUG.items.map(function (x, i) { return '<button type="button" role="option" class="sug-i" data-i="' + i + '" aria-selected="' + (i === SUG.at) + '">' + esc(x.say) + '<small>' + esc(x.small) + '</small></button>'; }).join('');
  }
  function takeSug(i) {
    var f = SUG.field, x = SUG.items[i]; if (!f || !x) return;
    f.setRangeText(x.put, SUG.start, f.selectionStart, 'end'); hideSug(); f.focus();
    f.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function sugKeys(ev) {
    if (!SUG.items.length || SUG.field !== ev.target || SUG.box.hidden) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); SUG.at = (SUG.at + (ev.key === 'ArrowDown' ? 1 : SUG.items.length - 1)) % SUG.items.length; paintSug(); }
    else if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); takeSug(SUG.at); }
    else if (ev.key === 'Escape') { ev.preventDefault(); hideSug(); }
  }

  function styleSelect(sel) {
    var id = styleId(), opts = STYLES.slice();
    if (!builtIn(id)) opts.push([id, styleName(id)]);
    sel.innerHTML = opts.map(function (s) { return '<option value="' + esc(s[0]) + '"' + (s[0] === id ? ' selected' : '') + '>' + esc(s[1]) + '</option>'; }).join('');
  }
  function setStyle(id) { D().style = id; changed(); draw(); }

  /* ------------------------------------------------------------------ export -- */
  var EX = [['substack', 'Substack', 'Copies the piece, formatted, with its notes. Open a new Substack post and paste.', 'Copy for Substack'],
    ['word', 'Word document', 'Real Word footnotes and a bibliography, in EB Garamond.', 'Download .docx'],
    ['pdf', 'PDF', 'Opens the piece as a page to print or save as PDF, with the notes at the end.', 'Open the page to print'],
    ['md', 'Markdown and BibTeX', 'Plain text with [@key] citations, a .bib of the sources and the style: for Obsidian, Pandoc or Zotero.', 'Download .zip'],
    ['tex', 'LaTeX and BibTeX', 'For Overleaf: \\autocite and a .bib of the sources you cited.', 'Download .zip'],
    ['khyal', 'Publish on Khyal', 'Becomes a piece in the section you pick, with its footnotes and bibliography. Your Zibaldone and outline stay here.', 'Publish']];
  function drawExport() {
    var a = art();
    $('ex-opts').innerHTML = EX.map(function (x) { return '<button type="button" class="ex" data-ex="' + x[0] + '" aria-pressed="' + (x[0] === V.ex) + '"><span>' + x[1] + '</span><small>' + esc(x[2]) + '</small></button>'; }).join('');
    styleSelect($('ex-style'));
    var x = EX.filter(function (e) { return e[0] === V.ex; })[0];
    $('ex-go').textContent = x[3]; $('ex-note').textContent = ''; $('ex-secbox').hidden = V.ex !== 'khyal';
    $('ex-what').textContent = { substack: 'What lands in the Substack editor when you paste', word: 'The Word document, as it will read', pdf: 'The page to print', md: 'The Markdown file', tex: 'The LaTeX file', khyal: 'The piece, as the site will hold it' }[V.ex];
    if (V.ex === 'khyal') {
      var s = A.site(), old = pieceByTitle(a.title);
      $('ex-sec').innerHTML = s.sections.map(function (c) { return '<option value="' + esc(c.id) + '"' + ((old ? old.section === c.id : c.id === 'essays') ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('');
    }
    var id = styleId();
    if (!isReady(id)) { $('ex-prev').innerHTML = '<p class="empty">Loading the citation style…</p>'; ready(id).then(function () { if (V.view === 'export') drawExport(); }, function (e) { say(e.message, 'err'); }); return; }
    var C = setCitations(paras(a), id);
    if (V.ex === 'md') $('ex-prev').innerHTML = '<pre>' + esc(pandoc(a)) + '</pre>';
    else if (V.ex === 'tex') $('ex-prev').innerHTML = '<pre>' + esc(latex(a)) + '</pre>';
    else if (V.ex === 'khyal') { var old2 = pieceByTitle(a.title); $('ex-prev').innerHTML = '<p class="da-help">' + (old2 ? 'Khyal already has a piece called “' + esc(old2.title) + '”. Publishing puts this in place of its text and keeps the rest of it (summary, tags, link).' : 'A new piece, with this title.') + ' Then press Save to put it on the site.</p><pre>' + esc(khyalText(C)) + '</pre>'; }
    else $('ex-prev').innerHTML = '<div class="da-read' + (V.ex === 'substack' ? '' : ' page') + '">' + articleHtml(a, C, true) + '</div>';
  }
  function fileName(t, ext) { return (String(t || '').replace(/[^\p{L}\p{N} ._-]+/gu, '').replace(/\s+/g, ' ').trim() || 'Untitled') + ext; }
  function fileSlug(t) { return A.slug(t || 'article'); }
  function download(name, blob) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
  function go() {
    var a = art(), id = styleId();
    ready(id).then(function () {
      var C = setCitations(paras(a), id);
      if (V.ex === 'word') { download(fileName(a.title, '.docx'), docx(a, C)); say('The Word document is downloading.'); }
      else if (V.ex === 'md') { var s = fileSlug(a.title); download(fileName(a.title, '.zip'), zip([{ name: s + '.md', data: pandoc(a) }, { name: s + '.bib', data: bibtex(keysOf(a)) }, { name: id + '.csl', data: ENG.xml[id] }])); say('The Markdown file, its .bib and the style are downloading as one .zip.'); }
      else if (V.ex === 'tex') { var s2 = fileSlug(a.title); download(fileName(a.title, '.zip'), zip([{ name: s2 + '.tex', data: latex(a) }, { name: s2 + '.bib', data: bibtex(keysOf(a)) }])); say('The LaTeX file and its .bib are downloading as one .zip. In Overleaf: New project, Upload project, and pick the .zip.'); }
      else if (V.ex === 'substack') {
        var html = articleHtml(a, C, false), plain = new DOMParser().parseFromString(html, 'text/html').body.innerText;
        navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain], { type: 'text/plain' }) })])
          .then(function () { say('Copied. In Substack, start a new post, type the title, and paste into the body.'); }, function () { say('The browser would not let this page copy. Select the preview below, copy it, and paste it into Substack.', 'err'); });
      }
      else if (V.ex === 'pdf') printPage(a, C);
      else if (V.ex === 'khyal') publish(a, C);
    }, function (e) { say(e.message, 'err'); });
  }
  function say(t, kind) { $('ex-note').className = 'note' + (kind === 'err' ? ' err' : ''); $('ex-note').textContent = t; }
  function keysOf(a) { var k = []; paras(a).forEach(function (p) { cited(p.text).forEach(function (x) { if (k.indexOf(x) < 0) k.push(x); }); }); return k; }

  function printPage(a, C) {
    var w = window.open('', '_blank'); if (!w) { say('The browser stopped the new window. Allow pop-ups for this page and press again.', 'err'); return; }
    var f = function (p) { return new URL('fonts/' + p, location.href).href; };
    w.document.open();
    w.document.write('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>' + esc(a.title || 'Untitled') + '</title><style>' +
      '@font-face{font-family:"EB Garamond 12";src:url("' + f('eb-garamond-12-regular.woff2') + '") format("woff2")}@font-face{font-family:"EB Garamond 12";font-style:italic;src:url("' + f('eb-garamond-12-italic.woff2') + '") format("woff2")}' +
      '@page{size:auto;margin:1in}body{font-family:"EB Garamond 12",Georgia,serif;font-size:12pt;line-height:1.55;max-width:6.5in;margin:0 auto;color:#000}h1{font-size:20pt;font-weight:400;text-align:center;margin:0 0 1.4em}' +
      'h2{font-size:13pt;margin:1.4em 0 .5em}h3{font-size:11pt;font-weight:600;margin:2em 0 .6em}p{margin:0 0 .8em}blockquote{margin:0 0 .8em 2.2em}sup{font-size:.7em;line-height:0}.fn{font-size:10.5pt;margin:0 0 .4em}.bib{padding-left:.5in;text-indent:-.5in;margin:0 0 .5em}</style></head><body>' +
      articleHtml(a, C, true) + '</body></html>');
    w.document.close();
    (w.document.fonts ? w.document.fonts.ready : Promise.resolve()).then(function () { w.focus(); w.print(); });
    say('The page to print opened in a new tab. Pick “Save as PDF” as the printer to keep it as a PDF.');
  }
  function khyalText(C) {   /* the piece in the site's Markdown: footnotes as [^n], the bibliography at the end */
    function md(parts) { return parts.map(function (x) { return x.md != null ? x.md : x.fn ? '[^' + x.fn + ']' : htmlMd(x.html); }).join(''); }
    var out = C.blocks.map(function (b) { var t = md(b.parts); return b.kind === 'h' ? '## ' + t : b.kind === 'q' ? '> ' + t : t; });
    if (C.bib.length) out.push('## ' + C.head, C.bib.map(htmlMd).join('\n\n'));
    if (C.notes.length) out.push(C.notes.map(function (p, i) { return '[^' + (i + 1) + ']: ' + md(p); }).join('\n'));
    return out.join('\n\n');
  }
  function publish(a, C) {
    if (!String(a.title || '').trim()) { say('Give the piece a title first.', 'err'); return; }
    var s = A.site(), p = pieceByTitle(a.title), sec = $('ex-sec').value;
    if (!p) { p = { id: A.freeId(A.slug(a.title), s.pieces), section: sec, title: a.title.trim(), date: new Date().toISOString().slice(0, 10) }; s.pieces.unshift(p); }
    p.section = sec; p.body = khyalText(C);
    changed(); A.openPiece(p.id);
    A.note('', 'Your writing is now the piece “' + p.title + '”. Look it over, then press Save to put it on the site.');
  }
  function pandoc(a) {   /* Markdown that Pandoc reads as it is: citations and ^[notes] stay as written */
    return '---\ntitle: "' + String(a.title || 'Untitled').replace(/"/g, '\\"') + '"\nbibliography: ' + fileSlug(a.title) + '.bib\ncsl: ' + styleId() + '.csl\n---\n\n' +
      paras(a).map(function (p) { return p.text; }).join('\n\n') + '\n';
  }
  function tex(s) { return String(s).replace(/[\\{}&%$#_~^]/g, function (c) { return { '\\': '\\textbackslash{}', '{': '\\{', '}': '\\}', '&': '\\&', '%': '\\%', '$': '\\$', '#': '\\#', '_': '\\_', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}' }[c]; }); }
  function latex(a) {
    var id = styleId(), pkg = { 'chicago-notes-bibliography': '[notes,backend=biber]{biblatex-chicago}', 'chicago-author-date': '[authordate,backend=biber]{biblatex-chicago}', apa: '[style=apa,backend=biber]{biblatex}',
      'modern-language-association': '[style=mla,backend=biber]{biblatex}', 'nlm-citation-sequence': '[style=numeric-comp,sorting=none,backend=biber]{biblatex}' }[id] || '[style=authoryear,backend=biber]{biblatex}';
    function cite(cl) {
      function opt(x) { var post = x.locator ? (x.label === 'page' ? x.locator : ({ chapter: 'chap.', section: 'sec.', volume: 'vol.', folio: 'fol.', note: 'n.', paragraph: 'para.', line: 'l.', figure: 'fig.', column: 'col.' }[x.label] || x.label) + '~' + x.locator) : (x.suffix || '').replace(/^,\s*/, '');
        return (x.prefix ? '[' + tex(x.prefix.trim()) + ']' + '[' + tex(post) + ']' : post ? '[' + tex(post) + ']' : '') + '{' + x.id + '}'; }
      return cl.length === 1 ? '\\autocite' + opt(cl[0]) : '\\autocites' + cl.map(opt).join('');
    }
    function line(t, top) {
      var out = '', buf = '', i = 0;
      function flush() { out += tokens(buf).map(function (x) { var h = tex(x.t); if (x.i) h = '\\emph{' + h + '}'; if (x.b) h = '\\textbf{' + h + '}'; if (x.href) h = '\\href{' + x.href.replace(/[%#\\]/g, '\\$&') + '}{' + h + '}'; return h; }).join(''); buf = ''; }
      while (i < t.length) {
        if (top && t[i] === '^' && t[i + 1] === '[') { var e1 = close(t, i + 1); if (e1 > 0) { flush(); out = out.replace(/\s+$/, '') + '\\footnote{' + line(t.slice(i + 2, e1), false) + '}'; i = e1 + 1; continue; } }
        if (t[i] === '[') { var e2 = close(t, i), cl = e2 > 0 ? cluster(t.slice(i + 1, e2)) : null; if (cl) { flush(); out = out.replace(/\s+$/, '') + (format(id) === 'note' && top ? '' : ' ') + cite(cl); i = e2 + 1; continue; } }
        buf += t[i]; i++;
      }
      flush(); return out;
    }
    var body = paras(a).map(function (p) { var b = blocks(p.text), t = line(b.text, true); return b.kind === 'h' ? '\\section*{' + t + '}' : b.kind === 'q' ? '\\begin{quote}\n' + t + '\n\\end{quote}' : t; }).filter(Boolean).join('\n\n');
    return '% ' + (a.title || 'Untitled') + '\n% From Khyal. Overleaf runs LaTeX, Biber and LaTeX again by itself; elsewhere run them in that order.\n' +
      '\\documentclass[12pt]{article}\n\\usepackage{ebgaramond}\n\\usepackage{csquotes}\n\\usepackage' + pkg + '\n\\usepackage{hyperref}\n\\addbibresource{' + fileSlug(a.title) + '.bib}\n' +
      '\\title{' + tex(a.title || 'Untitled') + '}\n\\author{}\n\\date{}\n\n\\begin{document}\n\\maketitle\n\n' + body + '\n\n\\printbibliography\n\\end{document}\n';
  }

  /* ------------------------------------------------------------------ Word, by hand: a .docx is a .zip of XML -- */
  var CRC = (function () { var t = []; for (var n = 0; n < 256; n++) { var c = n; for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(b) { var c = 0xFFFFFFFF; for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  function zip(files) {   /* stored, not compressed: every program opens it */
    var enc = new TextEncoder(), parts = [], central = [], off = 0, csize = 0;
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, crc = crc32(data);
      var h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(12, 0x21, true);
      h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
      var c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(14, 0x21, true);
      c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      parts.push(h, name, data); central.push(c, name);
      off += 30 + name.length + data.length; csize += 46 + name.length;
    });
    var e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
    return new Blob(parts.concat(central, [e]), { type: 'application/zip' });
  }
  function xesc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ''); }
  function docx(a, C) {
    var W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
    var rels = [], hl = 0;
    function run(t, f) {
      f = f || {}; var pr = (f.i ? '<w:i/>' : '') + (f.b ? '<w:b/>' : '') + (f.sc ? '<w:smallCaps/>' : '') + (f.u ? '<w:u w:val="single"/>' : '') + (f.sup ? '<w:vertAlign w:val="superscript"/>' : '');
      return t ? '<w:r>' + (pr ? '<w:rPr>' + pr + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + xesc(t) + '</w:t></w:r>' : '';
    }
    function htmlRuns(h) {   /* a citation as the style set it: <i>, <b>, <sup>, small capitals */
      var out = '', doc = new DOMParser().parseFromString('<div>' + h + '</div>', 'text/html');
      (function walk(n, f) {
        [].forEach.call(n.childNodes, function (c) {
          if (c.nodeType === 3) { out += run(c.nodeValue, f); return; }
          if (c.nodeType !== 1) return;
          var g = Object.assign({}, f), tag = c.tagName, st = c.getAttribute('style') || '';
          if (tag === 'I' || tag === 'EM' || /font-style:\s*italic/.test(st)) g.i = !f.i;
          if (tag === 'B' || tag === 'STRONG' || /font-weight:\s*bold/.test(st)) g.b = true;
          if (tag === 'SUP') g.sup = true;
          if (/small-caps/.test(st)) g.sc = true;
          walk(c, g);
        });
      })(doc.body.firstChild, {});
      return out;
    }
    function runs(parts, inNote) {
      return parts.map(function (x) {
        if (x.fn) return '<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="' + x.fn + '"/></w:r>';
        if (x.html != null) return htmlRuns(x.html);
        return tokens(x.md).map(function (k) {
          if (k.href && !inNote) { rels.push(k.href); return '<w:hyperlink r:id="rIdL' + (++hl) + '">' + run(k.t, { u: true }) + '</w:hyperlink>'; }
          return run(k.t + (k.href && inNote ? ' (' + k.href + ')' : ''), k);
        }).join('');
      }).join('');
    }
    function para(style, inner) { return '<w:p>' + (style ? '<w:pPr><w:pStyle w:val="' + style + '"/></w:pPr>' : '') + inner + '</w:p>'; }
    var body = para('Title', run(a.title || 'Untitled'));
    C.blocks.forEach(function (b) { body += para(b.kind === 'h' ? 'Heading2' : b.kind === 'q' ? 'Quote' : '', runs(b.parts)); });
    if (C.bib.length) { body += para('Heading2', run(C.head)); C.bib.forEach(function (h) { body += para('Bibliography', htmlRuns(h)); }); }
    var notes = C.notes.map(function (p, i) {
      return '<w:footnote w:id="' + (i + 1) + '"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>' + runs(p, true) + '</w:p></w:footnote>';
    }).join('');
    var sep = '<w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote>' +
      '<w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>';
    var X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', font = 'EB Garamond';
    var styles = X + '<w:styles ' + W + '><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="' + font + '" w:hAnsi="' + font + '" w:cs="' + font + '" w:eastAsia="' + font + '"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="312" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="center"/><w:spacing w:after="480"/></w:pPr><w:rPr><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="360" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:left="720" w:right="720"/></w:pPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="FootnoteText"><w:name w:val="footnote text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="80" w:line="240" w:lineRule="auto"/></w:pPr><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>' +
      '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Bibliography"><w:name w:val="Bibliography"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="720" w:hanging="720"/></w:pPr></w:style></w:styles>';
    var doc = X + '<w:document ' + W + '><w:body>' + body + '<w:sectPr><w:footnotePr><w:numFmt w:val="decimal"/></w:footnotePr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>';
    var R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
    var drels = X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdS" Type="' + R + 'styles" Target="styles.xml"/><Relationship Id="rIdF" Type="' + R + 'footnotes" Target="footnotes.xml"/><Relationship Id="rIdT" Type="' + R + 'settings" Target="settings.xml"/><Relationship Id="rIdN" Type="' + R + 'fontTable" Target="fontTable.xml"/>' +
      rels.map(function (u, i) { return '<Relationship Id="rIdL' + (i + 1) + '" Type="' + R + 'hyperlink" Target="' + xesc(u) + '" TargetMode="External"/>'; }).join('') + '</Relationships>';
    var types = X + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/footnotes.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>' +
      '<Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>';
    var root = X + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="' + R + 'officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>';
    var core = X + '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>' + xesc(a.title || 'Untitled') + '</dc:title>' +
      (A.site().site.author ? '<dc:creator>' + xesc(A.site().site.author) + '</dc:creator>' : '') + '</cp:coreProperties>';
    /* where EB Garamond isn't installed, Word takes Garamond, which comes with Office, or another serif; never a sans */
    var fonts = X + '<w:fonts ' + W + '><w:font w:name="' + font + '"><w:altName w:val="Garamond"/><w:family w:val="roman"/><w:pitch w:val="variable"/></w:font></w:fonts>';
    var settings = X + '<w:settings ' + W + '><w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr></w:settings>';
    return zip([{ name: '[Content_Types].xml', data: types }, { name: '_rels/.rels', data: root }, { name: 'docProps/core.xml', data: core }, { name: 'word/document.xml', data: doc },
      { name: 'word/_rels/document.xml.rels', data: drels }, { name: 'word/styles.xml', data: styles }, { name: 'word/footnotes.xml', data: X + '<w:footnotes ' + W + '>' + sep + notes + '</w:footnotes>' },
      { name: 'word/settings.xml', data: settings }, { name: 'word/fontTable.xml', data: fonts }]);
  }

  /* ------------------------------------------------------------------ references -- */
  function names(list) { return (list || []).map(function (a) { return a.literal || [a.family, a.given].filter(Boolean).join(', '); }).join('\n'); }
  function person(s) {   /* "Dhavan, Purnima" or "Purnima Dhavan" or "Bhai Mani Singh" */
    s = String(s).replace(/[{}]/g, '').trim(); if (!s) return null;
    if (s.indexOf(',') > -1) { var p = s.split(','); return { family: p[0].trim(), given: p.slice(1).join(',').trim() }; }
    var w = s.split(/\s+/); return w.length === 1 ? { literal: s } : { family: w.pop(), given: w.join(' ') };
  }
  function issued(y) { var m = /(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/.exec(String(y || '')); return m ? { 'date-parts': [[+m[1]].concat(m[2] ? [+m[2]] : [], m[3] ? [+m[3]] : [])] } : undefined; }
  function keyFor(r, taken) {
    var base = (low(family(r)).normalize('NFKD').replace(/[^a-z]/g, '') || 'source') + (year(r) === 'n.d.' ? '' : year(r)), k = base, n = 0;
    while (taken[k]) k = base + 'abcdefghijklmnopqrstuvwxyz'[n++];
    return k;
  }
  function clean(r) { Object.keys(r).forEach(function (k) { if (r[k] == null || r[k] === '' || (Array.isArray(r[k]) && !r[k].length)) delete r[k]; }); return r; }
  var ACCENT = { '=': '\u0304', "'": '\u0301', '`': '\u0300', '^': '\u0302', '"': '\u0308', '~': '\u0303', '.': '\u0307', u: '\u0306', v: '\u030C', H: '\u030B', c: '\u0327', d: '\u0323', b: '\u0331', k: '\u0328', r: '\u030A' };
  var LETTER = { ss: 'ß', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł', i: 'ı', j: 'ȷ' };
  function texText(s) {   /* the TeX that BibTeX files carry, to plain text: s{\=a}kh{\=\i}s is sākhīs, \d{t} is ṭ, {\o} is ø */
    function put(_, a, ch) { return ch + ACCENT[a]; }
    return String(s).replace(/\\([&%$#_])/g, '$1')
      .replace(/\\([='`^"~.])\s*(?:\{\s*)?\\?([A-Za-z])(?:\s*\})?/g, put)
      .replace(/\\([uvHcdbkr])(?:\s+|\s*\{\s*)\\?([A-Za-z])(?:\s*\})?/g, put)
      .replace(/\\(ss|ae|AE|oe|OE|aa|AA|[oOlLij])(?![A-Za-z])\s*/g, function (_, w) { return LETTER[w]; })
      .replace(/---/g, '—').replace(/--/g, '–').replace(/\\[a-zA-Z]+\s*/g, '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim().normalize('NFC');
  }
  function fromBibtex(text) {
    var out = [], re = /@(\w+)\s*\{\s*([^,\s]*)\s*,/g, m;
    var TYPE = { article: 'article-journal', book: 'book', inbook: 'chapter', incollection: 'chapter', inproceedings: 'paper-conference', conference: 'paper-conference', phdthesis: 'thesis', mastersthesis: 'thesis', thesis: 'thesis', techreport: 'report', report: 'report', online: 'webpage', unpublished: 'manuscript', manuscript: 'manuscript' };
    while ((m = re.exec(text))) {
      var type = m[1].toLowerCase(); if (type === 'comment' || type === 'string' || type === 'preamble') continue;
      var f = {}, i = re.lastIndex, depth = 1, start = i;
      while (i < text.length && depth) { if (text[i] === '{') depth++; else if (text[i] === '}') depth--; i++; }
      var body = text.slice(start, i - 1), fm, fre = /(\w[\w-]*)\s*=\s*/g;
      while ((fm = fre.exec(body))) {
        var j = fre.lastIndex, v = '';
        if (body[j] === '{') { var d = 0, s = j; do { if (body[j] === '{') d++; else if (body[j] === '}') d--; j++; } while (j < body.length && d); v = body.slice(s + 1, j - 1); }
        else if (body[j] === '"') { var e = body.indexOf('"', j + 1); v = body.slice(j + 1, e); j = e + 1; }
        else { var e2 = /[,\n}]|$/.exec(body.slice(j)); v = body.slice(j, j + e2.index); j += e2.index; }
        f[fm[1].toLowerCase()] = v.trim(); fre.lastIndex = j;
      }
      var r = { id: m[2], type: TYPE[type] || (f.url ? 'webpage' : 'book') };
      if (f.author) r.author = f.author.split(/\s+and\s+/i).map(person).filter(Boolean);
      if (f.editor) r.editor = f.editor.split(/\s+and\s+/i).map(person).filter(Boolean);
      r.title = f.title && texText(f.title);
      r['container-title'] = texText(f.journal || f.journaltitle || f.booktitle || '');
      r.publisher = texText(f.publisher || f.school || f.institution || '');
      r['publisher-place'] = texText(f.address || f.location || '');
      r.issued = issued(f.date || f.year); r.volume = f.volume; r.issue = f.number || f.issue; r.page = (f.pages || '').replace(/\s*-+\s*/g, '-');
      r.edition = f.edition; r.DOI = f.doi; r.URL = f.url; r.ISBN = f.isbn; r['collection-title'] = f.series && texText(f.series); r.genre = f.type;
      out.push(clean(r));
    }
    return out;
  }
  function fromRis(text) {
    var out = [], r = null, TYPE = { BOOK: 'book', EBOOK: 'book', JOUR: 'article-journal', EJOUR: 'article-journal', CHAP: 'chapter', ECHAP: 'chapter', THES: 'thesis', RPRT: 'report', CONF: 'paper-conference', CPAPER: 'paper-conference', ELEC: 'webpage', WEB: 'webpage', MANSCPT: 'manuscript', UNPB: 'manuscript', NEWS: 'article-newspaper', MGZN: 'article-magazine' };
    String(text).split(/\r?\n/).forEach(function (l) {
      var m = /^([A-Z][A-Z0-9])  - ?(.*)$/.exec(l); if (!m) return;
      var k = m[1], v = m[2].trim();
      if (k === 'TY') { r = { type: TYPE[v] || 'book', author: [], editor: [] }; return; }
      if (!r) return;
      if (k === 'ER') { var sp = r._sp, ep = r._ep; delete r._sp; delete r._ep; if (sp) r.page = sp + (ep ? '-' + ep : ''); out.push(clean(r)); r = null; return; }
      if (k === 'AU' || k === 'A1') r.author.push(person(v)); else if (k === 'A2' || k === 'ED') r.editor.push(person(v));
      else if (k === 'TI' || k === 'T1') r.title = v; else if (k === 'T2' || k === 'JO' || k === 'JF' || k === 'BT') r['container-title'] = r['container-title'] || v;
      else if (k === 'PB') r.publisher = v; else if (k === 'CY') r['publisher-place'] = v; else if (k === 'PY' || k === 'Y1' || k === 'DA') r.issued = r.issued || issued(v);
      else if (k === 'VL') r.volume = v; else if (k === 'IS') r.issue = v; else if (k === 'SP') r._sp = v; else if (k === 'EP') r._ep = v;
      else if (k === 'DO') r.DOI = v; else if (k === 'UR') r.URL = r.URL || v; else if (k === 'SN') r.ISBN = v; else if (k === 'ET') r.edition = v;
    });
    return out;
  }
  function fromCrossref(m) {
    var TYPE = { 'journal-article': 'article-journal', book: 'book', 'book-chapter': 'chapter', 'proceedings-article': 'paper-conference', dissertation: 'thesis', report: 'report', 'posted-content': 'article', monograph: 'book', 'edited-book': 'book' };
    var d = m.issued || m['published-print'] || m['published-online'] || {};
    return clean({ type: TYPE[m.type] || 'article', title: (m.title || [])[0], 'container-title': (m['container-title'] || [])[0], author: (m.author || []).map(function (a) { return a.family ? { family: a.family, given: a.given } : { literal: a.name }; }),
      editor: (m.editor || []).map(function (a) { return { family: a.family, given: a.given }; }), volume: m.volume, issue: m.issue, page: m.page, publisher: m.publisher, 'publisher-place': m['publisher-location'],
      issued: d['date-parts'] && d['date-parts'][0] && d['date-parts'][0][0] ? { 'date-parts': [d['date-parts'][0]] } : undefined, DOI: m.DOI, URL: m.URL, ISBN: (m.ISBN || [])[0] });
  }
  function same(a, b) {
    if (a.DOI && b.DOI) return low(a.DOI) === low(b.DOI);
    if (a.ISBN && b.ISBN && a.ISBN.replace(/\D/g, '') === b.ISBN.replace(/\D/g, '')) return true;
    return low(a.title) === low(b.title) && low(family(a)) === low(family(b)) && year(a) === year(b);
  }
  function take(list, from) {   /* new sources into the library; the ones it has are left out */
    var R = refs(), added = [], had = 0;
    list.forEach(function (r) {
      if (!r.title && !r.DOI) return;
      if (D().refs.some(function (x) { return same(x, r); })) { had++; return; }
      if (!r.id || R[r.id] || !/^[A-Za-z0-9_][\w:.\-]*$/.test(r.id)) r.id = keyFor(r, R);
      R[r.id] = r; D().refs.push(r); added.push(r);
    });
    if (added.length) { V.ref = added[added.length - 1].id; changed(); }
    drawRefs();
    noteR(added.length ? (added.length === 1 ? 'Added ' + family(added[0]) + ' ' + year(added[0]) + (from ? ', from ' + from : '') + '. Cite it as @' + added[0].id + '.' : added.length + ' sources added.') + (had ? ' ' + plural(had, 'was', 'were') + ' already in the library.' : '')
      : had ? (had === 1 ? 'That source is already in the library.' : 'Those are already in the library.') : 'Nothing there to add. Paste a DOI, an ISBN, a link, or BibTeX or RIS.', added.length || had ? '' : 'err');
  }
  function noteR(t, kind) { $('r-note').className = 'note' + (kind === 'err' ? ' err' : ''); $('r-note').textContent = t; }
  function addFrom(text) {
    text = String(text || '').trim(); if (!text) return;
    var doi = /10\.\d{4,9}\/[^\s"<>]+/.exec(text), isbn = /^(?:ISBN[-:\s]*)?([0-9][0-9\s-]{8,16}[0-9Xx])$/.exec(text);
    if (/@\w+\s*\{/.test(text)) return take(fromBibtex(text));
    if (/^TY  -/m.test(text)) return take(fromRis(text));
    if (doi && !/\s/.test(text.replace(/^https?:\/\/\S+$/, ''))) {
      noteR('Looking up the DOI…');
      return fetch('https://api.crossref.org/works/' + encodeURIComponent(doi[0].replace(/[.,;]$/, ''))).then(function (r) { if (!r.ok) throw new Error('Crossref does not know that DOI'); return r.json(); })
        .then(function (j) { take([fromCrossref(j.message)], 'Crossref'); }, function (e) { noteR('Not added: ' + e.message + '.', 'err'); });
    }
    if (isbn) {
      var n = isbn[1].replace(/\D|X/gi, function (c) { return /x/i.test(c) ? 'X' : ''; });
      if (n.length === 10 || n.length === 13) {
        noteR('Looking up the ISBN…');
        return fetch('https://openlibrary.org/api/books?bibkeys=ISBN:' + n + '&format=json&jscmd=data').then(function (r) { return r.json(); }).then(function (j) {
          var b = j['ISBN:' + n]; if (!b) throw new Error('Open Library does not know that ISBN');
          take([clean({ type: 'book', title: b.title + (b.subtitle ? ': ' + b.subtitle : ''), author: (b.authors || []).map(function (a) { return person(a.name); }), publisher: ((b.publishers || [])[0] || {}).name,
            'publisher-place': ((b.publish_places || [])[0] || {}).name, issued: issued(b.publish_date), ISBN: n })], 'Open Library');
        }).catch(function (e) { noteR('Not added: ' + e.message + '. Type its details in by hand: paste a link, then fill in the form.', 'err'); });
      }
    }
    if (/^https?:\/\/\S+$/.test(text)) return take([{ type: 'webpage', title: text, URL: text, accessed: issued(new Date().toISOString().slice(0, 10)) }]), noteR('Added the page. Fill in its title and author below; the browser cannot read them from the page.');
    noteR('That is not a DOI, an ISBN, a link, BibTeX or RIS.', 'err');
  }
  function bibtex(keys) {
    var TYPE = { 'article-journal': 'article', chapter: 'incollection', 'paper-conference': 'inproceedings', thesis: 'phdthesis', report: 'techreport', webpage: 'online', manuscript: 'unpublished', book: 'book' };
    var R = refs();
    return (keys || D().refs.map(function (r) { return r.id; })).filter(function (k) { return R[k]; }).map(function (k) {
      var r = R[k], f = [];
      function put(n, v) { if (v) f.push('  ' + (n + '          ').slice(0, 10) + '= {' + v + '}'); }
      put('author', (r.author || []).map(function (a) { return a.literal ? '{' + a.literal + '}' : [a.family, a.given].filter(Boolean).join(', '); }).join(' and '));
      put('editor', (r.editor || []).map(function (a) { return a.literal ? '{' + a.literal + '}' : [a.family, a.given].filter(Boolean).join(', '); }).join(' and '));
      put('title', r.title); put(r.type === 'article-journal' ? 'journal' : 'booktitle', r['container-title']); put('series', r['collection-title']);
      put(r.type === 'thesis' ? 'school' : 'publisher', r.publisher); put('address', r['publisher-place']); put('year', year(r) === 'n.d.' ? '' : year(r));
      put('volume', r.volume); put('number', r.issue); put('pages', (r.page || '').replace(/\s*[-–]+\s*/g, '--')); put('edition', r.edition); put('doi', r.DOI); put('isbn', r.ISBN); put('url', r.URL);
      return '@' + (TYPE[r.type] || 'misc') + '{' + k + ',\n' + f.join(',\n') + '\n}';
    }).join('\n\n') + '\n';
  }
  var FORM = [['type', 'Kind', 'select'], ['id', 'Key, as you cite it', 'text', 'Cite it as @key. Changing it changes it in your writing too.'], ['author', 'Authors', 'names', 'One a line: Family, Given'], ['title', 'Title', 'text'],
    ['container-title', 'In (journal, book or site)', 'text'], ['editor', 'Editors', 'names', 'One a line: Family, Given'], ['publisher', 'Publisher', 'text'], ['publisher-place', 'Place', 'text'],
    ['issued', 'Year (or year-month-day)', 'text'], ['volume', 'Volume', 'text'], ['issue', 'Issue', 'text'], ['page', 'Pages', 'text'], ['edition', 'Edition', 'text'], ['DOI', 'DOI', 'text'], ['ISBN', 'ISBN', 'text'], ['URL', 'Link', 'text']];
  var KINDS = [['book', 'Book'], ['article-journal', 'Journal article'], ['chapter', 'Chapter in a book'], ['thesis', 'Thesis'], ['report', 'Report'], ['paper-conference', 'Conference paper'], ['webpage', 'Web page'], ['manuscript', 'Manuscript'], ['article-newspaper', 'Newspaper article'], ['article-magazine', 'Magazine article'], ['article', 'Other']];
  function citedIn(k) {
    var a = D().articles.filter(function (x) { return cited(texts(x)).indexOf(k) > -1; }).length, n = D().notes.filter(function (x) { return x.src === k || cited(x.body + ' ' + (x.mine || '')).indexOf(k) > -1; }).length;
    return [a ? plural(a, 'piece') : '', n ? plural(n, 'entry', 'entries') : ''].filter(Boolean).join(', ') || 'not yet';
  }
  function drawStyles() {   /* in place where it can be: a button redrawn under the pointer loses its click */
    var id = styleId(), list = STYLES.concat(builtIn(id) ? [] : [[id, styleName(id)]]), box = $('r-styles');
    if (box.children.length !== list.length || list.some(function (s, i) { return box.children[i].getAttribute('data-style') !== s[0]; }))
      box.innerHTML = list.map(function (s) { return '<button type="button" class="sty" data-style="' + esc(s[0]) + '">' + esc(s[1]) + '</button>'; }).join('');
    [].forEach.call(box.children, function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-style') === id); });
  }
  function drawTable() {
    var R = D().refs;
    $('r-table').tBodies[0].innerHTML = R.length ? R.slice().sort(function (a, b) { return low(family(a)) < low(family(b)) ? -1 : 1; }).map(function (r) {
      return '<tr data-ref="' + esc(r.id) + '" class="' + (r.id === V.ref ? 'on' : '') + '"><td><button type="button" class="r-pick">' + esc(names([(r.author || r.editor || [])[0]].filter(Boolean)) || '—') + ((r.author || []).length > 1 ? ' and others' : '') + '</button></td><td>' + esc(year(r)) + '</td><td><i>' + esc(r.title || '') + '</i></td><td>' + esc(citedIn(r.id)) + '</td></tr>';
    }).join('') : '<tr><td colspan="4" class="empty">No sources yet. Paste one above, or import your library.</td></tr>';
  }
  function drawRefs() {
    drawStyles();
    if (V.ref && !refs()[V.ref]) V.ref = null;
    drawTable();
    var r = refs()[V.ref];
    $('r-form').hidden = !r;
    if (r && !$('r-form').contains(document.activeElement)) {
      $('r-form').innerHTML = '<h2 class="dn-h">' + esc(family(r) + ' ' + year(r)) + '</h2>' + FORM.map(function (f) {
        var v = f[0] === 'author' || f[0] === 'editor' ? names(r[f[0]]) : f[0] === 'issued' ? (r.issued && r.issued['date-parts'] ? r.issued['date-parts'][0].join('-') : (r.issued || {}).literal || '') : r[f[0]] || '';
        var input = f[2] === 'select' ? '<select data-f="type">' + KINDS.map(function (k) { return '<option value="' + k[0] + '"' + (k[0] === r.type ? ' selected' : '') + '>' + k[1] + '</option>'; }).join('') + '</select>'
          : f[2] === 'names' ? '<textarea data-f="' + f[0] + '" rows="2">' + esc(v) + '</textarea>' : '<input type="text" data-f="' + f[0] + '" value="' + esc(v) + '" spellcheck="false">';
        return '<label class="f"><span>' + f[1] + '</span>' + input + (f[3] ? '<small>' + f[3] + '</small>' : '') + '</label>';
      }).join('') + '<button type="button" class="quiet" id="r-rm">Take it out of the library</button>';
    }
    refPreview();
  }
  function refPreview() {
    var id = styleId(), r = refs()[V.ref], note = format(id) === 'note';
    $('r-citeh').textContent = note ? 'In a footnote' : 'In the text'; $('r-bibh').textContent = 'In the ' + (/modern-language/.test(id) ? 'works cited' : note ? 'bibliography' : 'reference list');
    if (!r) { $('r-cite').innerHTML = '<span class="empty">Pick a source.</span>'; $('r-bibl').innerHTML = ''; return; }
    if (!isReady(id)) { $('r-cite').innerHTML = '<span class="empty">Loading the style…</span>'; ready(id).then(refPreview, function (e) { noteR(e.message, 'err'); }); return; }
    var e = engine(id), out = e.rebuildProcessorState([{ citationID: 'x', citationItems: [{ id: r.id }], properties: { noteIndex: 1 } }], 'html');
    $('r-cite').innerHTML = out[0] ? out[0][2] : ''; $('r-bibl').innerHTML = bibEntries(e).join('');
    $('r-citeh').textContent = format(id) === 'note' ? 'In a footnote' : 'In the text';
  }
  function rekey(from, to) {   /* a source took a new key: the citations follow */
    var re = new RegExp('(^|[\\s\\[;-])@' + from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\w:.\\-]*[\\w])', 'g');
    D().notes.forEach(function (n) { ['body', 'mine'].forEach(function (f) { if (n[f]) n[f] = n[f].replace(re, '$1@' + to); }); if (n.src === from) n.src = to; });
    D().articles.forEach(function (a) { a.page.concat(a.loose).forEach(function (t) { ['body', 'join'].forEach(function (f) { if (t[f]) t[f] = t[f].replace(re, '$1@' + to); }); }); });
  }

  /* ------------------------------------------------------------------ wiring -- */
  function wire() {
    SUG.box = $('sug');
    SUG.box.addEventListener('mousedown', function (ev) { ev.preventDefault(); });   /* keep the caret where it is */
    SUG.box.addEventListener('click', function (ev) { var b = ev.target.closest('.sug-i'); if (b) takeSug(+b.getAttribute('data-i')); });
    N = window.KhyalNotes.mount($('dv-notes'), { data: D, changed: changed, esc: esc, uid: uid, grow: grow, tell: tell, remember: remember, suggest: suggest, sugKeys: sugKeys, place: place,
      sourceName: function (k) { var r = refs()[k]; return family(r) + ' ' + year(r); },
      usedIn: function (n) { return D().articles.filter(function (a) { return a.page.concat(a.loose).some(function (t) { return t.from === n.id; }); }); },
      openPiece: function (id) { V.art = id; view('write'); } });
    $('dv-notes').addEventListener('focusout', function (ev) { if (ev.target === SUG.field) hideSug(); });
    $('w-tabs').addEventListener('click', function (ev) { var b = ev.target.closest('[data-v]'); if (b) { if (b.getAttribute('data-v') === 'notes' && V.view === 'notes') N.open(null); else view(b.getAttribute('data-v')); } });
    $('w-find').addEventListener('input', function () { V.find = this.value; drawTray(); });
    /* writing */
    $('w-pick').onchange = function () { V.art = this.value; V.open = null; view(V.view); };
    $('w-new').onclick = function () { V.ghost = null; V.art = null; V.open = null; blank(); V.art = V.ghost.id; view('write'); if (V.mode === 'read') { V.mode = 'draft'; draw(); } $('w-title').focus(); };
    $('w-modes').addEventListener('click', function (ev) { var b = ev.target.closest('[data-m]'); if (b) { V.mode = b.getAttribute('data-m'); view('write'); } });
    $('w-exp').onclick = function () { view(V.view === 'export' ? 'write' : 'export'); };
    $('w-style').onchange = $('ex-style').onchange = function () { setStyle(this.value); };
    $('w-del').onclick = function () { var a = art(); if (!confirm('Delete “' + (a.title || 'Untitled') + '” and what is set aside from it? Your Zibaldone stays.')) return; D().articles = D().articles.filter(function (x) { return x !== a; }); V.art = V.ghost = null; changed(); draw(); };
    $('w-told').addEventListener('click', function (ev) { if (ev.target.id !== 'w-undo') return; V.undo(); $('w-told').hidden = true; changed(); draw(); });
    var W = $('dv-write');
    W.addEventListener('mousedown', function (ev) { if (ev.target.closest('[data-a="cite"], [data-a="note"]')) ev.preventDefault(); });   /* keep the caret where it is */
    W.addEventListener('click', function (ev) {
      var b = ev.target.closest('[data-a]'), g = ev.target.closest('[data-go]');
      if (b) act(b.getAttribute('data-a'), b.getAttribute('data-id'), b);
      else if (g && !ev.target.closest('a')) { V.mode = 'draft'; draw(); into(find(g.getAttribute('data-go')), 'body'); }
    });
    W.addEventListener('input', function (ev) {
      var e = ev.target, f = e.getAttribute('data-f'); if (e.tagName !== 'TEXTAREA') return;
      grow(e);
      if (e.id === 'w-title') { if (/\n/.test(e.value)) e.value = e.value.replace(/\s*\n\s*/g, ' '); art().title = e.value; changed(); drawBar(); }
      else if (f) { find(e.getAttribute('data-id'))[f] = e.value; if (f === 'join') e.closest('.join').classList.toggle('ok', !!e.value); changed(); if (f !== 'line') suggest(e); }
      tally();
    });
    W.addEventListener('focusout', function (ev) { if (ev.target === SUG.field) hideSug(); });
    W.addEventListener('keydown', function (ev) {
      var e = ev.target; if (ev.isComposing) return;
      sugKeys(ev); if (ev.defaultPrevented) return;
      if (e.id === 'w-title' && ev.key === 'Enter') { ev.preventDefault(); return; }
      if (e.id === 'w-add' && ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); if (e.value.trim()) { N.add(e.value.trim()); e.value = ''; drawTray(); } return; }
      if (e.getAttribute('data-f') !== 'line') return;
      var a = art(), t = find(e.getAttribute('data-id')), i = a.page.indexOf(t);
      if (ev.key === 'Enter') {
        ev.preventDefault(); if (i < 0) return;
        if (V.mode === 'draft') return into(t, 'body');
        var n = thought(''); a.page.splice(i + 1, 0, n); changed(); drawWrite(); into(n, 'line');
      } else if (i > -1 && ev.key === 'Backspace' && !e.value && !t.body && !t.join) { ev.preventDefault(); a.page.splice(i, 1); changed(); drawWrite(); into(a.page[Math.max(0, i - 1)], 'line'); }
      else if (i > -1 && ev.altKey && /^Arrow(Up|Down)$/.test(ev.key)) { ev.preventDefault(); act(ev.key === 'ArrowUp' ? 'up' : 'down', t.id); into(t, 'line'); }
    });
    window.addEventListener('resize', function () { if (!A.el.hidden && V.view === 'write') [].forEach.call(W.querySelectorAll('textarea'), grow); });
    /* dragging a thought or a point */
    var held = null;
    function spot(ev) {
      var it = ev.target.closest('.it'); if (it) { var r = it.getBoundingClientRect(); return { it: it, after: ev.clientY > r.top + r.height / 2 }; }
      return ev.target.closest('#w-tray') ? { tray: true } : V.mode !== 'read' ? { end: true } : null;
    }
    function aim(s) {
      [].forEach.call(W.querySelectorAll('.aim-a, .aim-b, .aim'), function (x) { x.classList.remove('aim-a', 'aim-b', 'aim'); });
      if (s) (s.it || (s.tray ? $('w-tray') : $('w-end'))).classList.add(s.it ? (s.after ? 'aim-b' : 'aim-a') : 'aim');
    }
    W.addEventListener('dragstart', function (ev) {
      var x = ev.target.closest && ev.target.closest('.t, .grip'); if (!x) return;
      if (x.hasAttribute('data-note')) { held = point(N.by(x.getAttribute('data-note'))); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', held.line); return; }
      var row = x.closest('[data-id]'); held = find(row.getAttribute('data-id')); ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', held.line);
      if (x !== row) ev.dataTransfer.setDragImage(row, 10, 10);
    });
    W.addEventListener('dragover', function (ev) { var s = held && spot(ev); aim(s); if (s) ev.preventDefault(); });
    W.addEventListener('dragend', function () { held = null; aim(null); });
    W.addEventListener('drop', function (ev) {
      var s = held && spot(ev), t = held, a = art(); held = null; aim(null); if (!s) return;
      ev.preventDefault();
      if (s.tray) { if (a.page.indexOf(t) < 0) return; remember(); move(t, 'loose', 0); tell('Set aside, with everything you wrote in it.', true); }
      else if (s.end) move(t, 'page', a.page.length);
      else { var on = find(s.it.getAttribute('data-id')); if (on === t) return; move(t, 'page', a.page.length); a.page.pop(); a.page.splice(a.page.indexOf(on) + (s.after ? 1 : 0), 0, t); }
      changed(); drawWrite();
    });
    /* export */
    $('ex-opts').addEventListener('click', function (ev) { var b = ev.target.closest('[data-ex]'); if (b) { V.ex = b.getAttribute('data-ex'); drawExport(); } });
    $('ex-go').onclick = go;
    /* references */
    $('r-add').onclick = function () { var t = $('r-in').value; $('r-in').value = ''; addFrom(t); };
    $('r-in').addEventListener('keydown', function (ev) { if (ev.key === 'Enter' && !ev.shiftKey && !/\n/.test(this.value)) { ev.preventDefault(); $('r-add').click(); } });
    $('r-file').onchange = function () { var f = this.files[0]; this.value = ''; if (f) f.text().then(addFrom); };
    $('r-bib').onclick = function () { if (!D().refs.length) { noteR('The library is empty.', 'err'); return; } download('Khyal sources.bib', new Blob([bibtex()], { type: 'application/x-bibtex' })); };
    $('r-table').addEventListener('click', function (ev) { var t = ev.target.closest('tr[data-ref]'); if (t) { V.ref = t.getAttribute('data-ref'); drawRefs(); } });
    $('r-styles').addEventListener('click', function (ev) { var b = ev.target.closest('[data-style]'); if (b) setStyle(b.getAttribute('data-style')); });
    $('r-load').onclick = function () {
      var id = $('r-other').value.trim().toLowerCase().replace(/^.*\/styles\//, '').replace(/\.csl$/, '');
      if (!/^[a-z0-9-]+$/.test(id)) { noteR('Type a style’s name as the Citation Style Language lists it, for example turabian-fullnote-bibliography.', 'err'); return; }
      noteR('Fetching the style…');
      ready(id).then(function () { setStyle(id); noteR('Now using ' + styleName(id) + '.'); }, function (e) { noteR('Could not use that style: ' + e.message + '.', 'err'); });
    };
    $('r-form').addEventListener('input', function (ev) {
      var k = ev.target.getAttribute('data-f'), r = refs()[V.ref]; if (!k || !r || k === 'id') return;
      var v = ev.target.value;
      if (k === 'author' || k === 'editor') r[k] = v.split('\n').map(person).filter(Boolean);
      else if (k === 'issued') r.issued = issued(v) || (v.trim() ? { literal: v.trim() } : undefined);
      else r[k] = v;
      clean(r); changed(); refPreview();
      var row = $('r-table').querySelector('tr[data-ref="' + V.ref + '"] i'); if (row && k === 'title') row.textContent = v;
    });
    $('r-form').addEventListener('change', function (ev) {
      var r = refs()[V.ref]; if (!r) return;
      if (ev.target.getAttribute('data-f') === 'id') {
        var to = ev.target.value.trim();
        if (!/^[A-Za-z0-9_][\w:.\-]*$/.test(to) || (to !== r.id && refs()[to])) { noteR('A key is letters and numbers, and no other source may have it.', 'err'); ev.target.value = r.id; return; }
        rekey(r.id, to); r.id = to; V.ref = to; changed(); drawRefs(); return;
      }
      drawTable();
    });
    $('r-form').addEventListener('click', function (ev) { if (ev.target.id !== 'r-rm') return; var r = refs()[V.ref]; if (!r || !confirm('Take ' + family(r) + ' ' + year(r) + ' out of the library? Citations of it in your writing stay, marked as not found.')) return; D().refs = D().refs.filter(function (x) { return x !== r; }); V.ref = null; changed(); drawRefs(); });
  }

  window.KhyalDraft = {
    mount: function (api) { A = api; markup(); wire(); },
    show: function () { if (!A.data()) return; ready(styleId()).catch(function () {}); view(V.view); },
    reload: function () {
      N.tidy(); if (A.el.hidden) return;
      var e = document.activeElement, mine = A.el.contains(e) && /^(TEXTAREA|INPUT)$/.test(e.tagName), at = mine && [e.selectionStart, e.selectionEnd, e.value];   /* keep the place of someone who is writing */
      draw();
      if (!mine || e.isConnected) return;
      var again = e.id ? $(e.id) : A.el.querySelector(e.hasAttribute('data-why') ? '[data-why="' + e.getAttribute('data-why') + '"]' : '[data-id="' + e.getAttribute('data-id') + '"][data-f="' + e.getAttribute('data-f') + '"]');
      if (again) { again.focus(); if (again.value === at[2]) again.setSelectionRange(at[0], at[1]); }
    },
    status: function (t) { $('w-state').textContent = t; }
  };
})();
