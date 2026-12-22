/* Drafting, in Khyal's admin page. Notes that link to each other as in Obsidian, articles put together from them, a
   library of sources with citation styles, and ways out: Word, Markdown, LaTeX, Substack, a page to print, or Khyal.

   Everything is kept in data/drafts.json, which the admin page loads and saves beside data/khyal.json. The site never
   reads it, but anyone who opens that file directly can.

   In the text of a note or a paragraph:
     [[A note]]  or  [[A note|shown as]]   links a note, or a published piece by its title
     [@key]  [@key, p. 45]  [see @a, 12; @b]  cites sources from References (the same marks Pandoc uses)
     ^[A note of your own.]   a footnote, which may cite sources too
     *italic*  **bold**  [a link](https://…)  and a paragraph that starts with ## is a heading, with > a quotation

   Citations are set by citeproc-js (vendor/citeproc.js) from Citation Style Language styles (vendor/csl/).

   KhyalDraft.mount(api) is called once by the admin page:
     api = { el, data(), site(), changed(), note(kind, text), openPiece(id), freeId(base, list), slug(text) }
   KhyalDraft.show() when the Drafting tab opens; KhyalDraft.reload() after data/drafts.json loads again. */
(function () {
  'use strict';
  var A, V = { view: 'notes', note: null, art: null, ref: null, graph: 'near', ex: 'substack', editing: false, was: null, ok: 0 };
  var STYLES = [['chicago-notes-bibliography', 'Chicago, notes and bibliography'], ['chicago-author-date', 'Chicago, author-date'], ['apa', 'APA 7'],
    ['modern-language-association', 'MLA 9'], ['harvard-cite-them-right', 'Harvard'], ['nlm-citation-sequence', 'Vancouver']];
  var $ = function (id) { return document.getElementById(id); };
  function D() { return A.data(); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function low(s) { return String(s == null ? '' : s).trim().toLowerCase(); }
  function uid(p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function pieces() { var s = A.site(); return s ? s.pieces : []; }
  function noteById(id) { return D().notes.filter(function (n) { return n.id === id; })[0] || null; }
  function noteByTitle(t) { t = low(t); return D().notes.filter(function (n) { return low(n.title) === t; })[0] || null; }
  function pieceByTitle(t) { t = low(t); return pieces().filter(function (p) { return low(p.title) === t; })[0] || null; }
  function art() { return D().articles.filter(function (a) { return a.id === V.art; })[0] || null; }
  function refs() { var o = {}; D().refs.forEach(function (r) { o[r.id] = r; }); return o; }
  function changed() { A.changed(); }
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many || one + 's'); }

  /* ------------------------------------------------------------------ marks in the text -- */
  function close(t, s) { var d = 0; for (var j = s; j < t.length; j++) { if (t[j] === '[') d++; else if (t[j] === ']' && !--d) return j; } return -1; }
  function wikis(t) {   /* [[target]] and [[target|label]] */
    var out = [], re = /\[\[([^\[\]|\n]+)(?:\|([^\[\]\n]+))?\]\]/g, m;
    while ((m = re.exec(String(t || '')))) out.push({ to: m[1].trim(), label: (m[2] || m[1]).trim() });
    return out;
  }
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
  function plainLinks(t) { return String(t || '').replace(/\[\[([^\[\]|\n]+)(?:\|([^\[\]\n]+))?\]\]/g, function (_, a, b) { return (b || a).trim(); }); }
  function family(r) { var a = (r.author || r.editor || [])[0]; return a ? a.family || a.literal || '' : (r.title || r.id).split(/[:.]/)[0]; }
  function year(r) { var d = r.issued && r.issued['date-parts'] && r.issued['date-parts'][0]; return d && d[0] ? String(d[0]) : (r.issued && r.issued.literal) || 'n.d.'; }
  function short(cl) {   /* how a citation looks in a note while writing: Dhavan 2011, p. 45 */
    var R = refs();
    return cl.map(function (x) { var r = R[x.id]; return (x.prefix || '') + (r ? family(r) + ' ' + year(r) : '@' + x.id + '?') + (x.locator ? (x.label === 'page' ? ', p. ' : ', ' + x.label + ' ') + x.locator : '') + (x.suffix || ''); }).join('; ');
  }

  /* *italic*, **bold** and [links](…) → pieces of text, each with how it is set */
  function tokens(md) {
    var out = [], re = /(\*\*[^*\n]+\*\*|\*[^*\s][^*\n]*\*|\[\[[^\[\]\n]+\]\]|\[[^\[\]\n]+\]\((?:https?:|mailto:)[^)\s]+\))/g, last = 0, m;
    md = String(md || '');
    while ((m = re.exec(md))) {
      if (m.index > last) out.push({ t: md.slice(last, m.index) });
      var s = m[0];
      if (s.slice(0, 2) === '[[') out.push({ t: plainLinks(s) });
      else if (s.slice(0, 2) === '**') out.push({ t: s.slice(2, -2), b: true });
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
  function blocks(text) {   /* a paragraph or a note's block, with what kind of block it is */
    var t = String(text || ''), kind = 'p';
    if (/^#{1,3}\s/.test(t)) { kind = 'h'; t = t.replace(/^#{1,3}\s+/, ''); }
    else if (/^>\s?/.test(t)) { kind = 'q'; t = t.replace(/^>\s?/gm, ''); }
    return { kind: kind, text: t };
  }

  /* a note, for reading: its links are links, its citations short */
  function rich(t) {
    var out = '', buf = '', i = 0;
    function flush() { out += mdHtml(buf); buf = ''; }
    while (i < t.length) {
      if (t[i] === '[' && t[i + 1] === '[') {
        var e = t.indexOf(']]', i), m = e > 0 && /^([^\[\]|\n]+)(?:\|([^\[\]\n]+))?$/.exec(t.slice(i + 2, e));
        if (m) {
          flush(); var to = m[1].trim(), there = noteByTitle(to) || pieceByTitle(to);
          out += '<a href="#" class="wl' + (there ? '' : ' ghost') + '" data-to="' + esc(to) + '"' + (there ? '' : ' title="Not made yet: press to make it"') + '>' + esc((m[2] || m[1]).trim()) + '</a>';
          i = e + 2; continue;
        }
      }
      if (t[i] === '^' && t[i + 1] === '[') { var e1 = close(t, i + 1); if (e1 > 0) { flush(); out += '<span class="fni">' + rich(t.slice(i + 2, e1)) + '</span>'; i = e1 + 1; continue; } }
      if (t[i] === '[') { var e2 = close(t, i), cl = e2 > 0 ? cluster(t.slice(i + 1, e2)) : null; if (cl) { flush(); out += '<span class="ct">' + esc(short(cl)) + '</span>'; i = e2 + 1; continue; } }
      buf += t[i]; i++;
    }
    flush(); return out;
  }
  function readHtml(text) {
    return String(text || '').split(/\n\s*\n/).filter(function (b) { return b.trim(); }).map(function (b) {
      var x = blocks(b), inner = rich(x.text).replace(/\n/g, '<br>');
      return x.kind === 'h' ? '<h3>' + inner + '</h3>' : x.kind === 'q' ? '<blockquote>' + inner + '</blockquote>' : '<p>' + inner + '</p>';
    }).join('');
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
        if (t[i] === '[' && t[i + 1] === '[') { var e = t.indexOf(']]', i); if (e > 0) { buf += t.slice(i, e + 2); i = e + 2; continue; } }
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
  function articleHtml(a, C, withTitle) {   /* the article as HTML, for the preview, Substack and the page to print */
    var h = withTitle ? '<h1>' + esc(a.title || 'Untitled') + '</h1>' : '';
    C.blocks.forEach(function (b) { var in_ = partsHtml(b.parts); h += b.kind === 'h' ? '<h2>' + in_ + '</h2>' : b.kind === 'q' ? '<blockquote><p>' + in_ + '</p></blockquote>' : '<p>' + in_ + '</p>'; });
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
      '<nav class="sub" aria-label="Drafting"><button type="button" data-dv="notes" aria-selected="true">Notes</button><button type="button" data-dv="articles" aria-selected="false">Articles</button><button type="button" data-dv="refs" aria-selected="false">References</button>' +
      '<span class="sub-say">Kept in data/drafts.json: the site never shows it, but anyone who opens that file can read it.</span></nav>' +
      /* notes */
      '<div id="dv-notes" class="dn">' +
        '<aside class="dn-side"><div class="dn-find"><label class="sr" for="n-find">Search notes</label><input type="text" id="n-find" placeholder="Search notes" autocomplete="off"><button type="button" id="n-new">New note</button></div>' +
          '<p class="dn-h">Notes</p><div id="n-list"></div><p class="dn-h">Published on Khyal</p><div id="n-pieces"></div></aside>' +
        '<div class="dn-main"><div id="n-none" class="empty">Press New note to start one.</div><div id="n-one">' +
          '<p class="dn-meta" id="n-meta"></p><label class="sr" for="n-title">Title of the note</label><input type="text" id="n-title" class="dn-title" placeholder="Title" autocomplete="off">' +
          '<div id="n-read" class="dn-read" title="Press to write"></div><label class="sr" for="n-body">The note</label><textarea id="n-body" class="dn-body" rows="14" spellcheck="true"></textarea>' +
          '<p class="dn-hint"><button type="button" class="link" id="n-edit">Write</button> · Type [[ to link a note or a published piece · @ to cite a source · ^[ ] for a footnote of your own</p>' +
          '<section class="dn-back"><h2 class="dn-h">Linked from</h2><div id="n-back"></div></section><button type="button" class="quiet" id="n-del">Delete this note</button></div></div>' +
        '<aside class="dn-graph"><div class="dn-gtop"><h2 class="dn-h">Graph</h2><span class="seg"><button type="button" id="n-g-near" aria-pressed="true">This note</button><button type="button" id="n-g-all" aria-pressed="false">Everything</button></span></div>' +
          '<div id="n-graph" class="dn-gr"></div><p class="dn-key"><span>● note</span><span>○ published piece</span><span>■ source</span><span id="n-gsay"></span></p><h2 class="dn-h">Used in</h2><div id="n-used"></div></aside>' +
      '</div>' +
      /* articles */
      '<div id="dv-articles" class="da" hidden>' +
        '<aside class="da-side"><h2 class="dn-h">Notes</h2><p class="da-help">Drag a note onto the article, or press Add. Its words come in as a first draft, in grey until you rewrite them; its links and sources come with it.</p><div id="a-notes"></div></aside>' +
        '<div class="da-main"><div class="da-top"><label class="sr" for="a-pick">Article</label><select id="a-pick"></select><button type="button" id="a-new">New article</button><span class="grow"></span>' +
          '<label class="sr" for="a-style">Citation style</label><select id="a-style"></select><button type="button" class="primary" id="a-export">Export</button></div>' +
          '<div id="a-none" class="empty">No articles yet. Press New article.</div>' +
          '<div id="a-body"><label class="sr" for="a-title">Title of the article</label><input type="text" id="a-title" class="da-title" placeholder="Title" autocomplete="off"><div id="a-paras"></div>' +
            '<div id="a-drop" class="da-drop">Drop a note here to start a paragraph, or <button type="button" class="link" id="a-blank">write one</button>.</div>' +
            '<section id="a-out" class="da-out" aria-live="polite"></section><button type="button" class="quiet" id="a-del">Delete this article</button></div>' +
          '<div id="a-ex" class="da-ex" hidden><div class="da-exl"><p class="dn-h">Export the article</p><div id="ex-opts"></div><p class="da-help" id="ex-style"></p><button type="button" class="quiet" id="ex-back">Back to the article</button></div>' +
            '<div class="da-exr"><div class="da-exbar"><span id="ex-what"></span><span id="ex-secbox" hidden><label for="ex-sec">Into the section</label> <select id="ex-sec"></select></span><button type="button" class="primary" id="ex-go"></button></div><p class="note" id="ex-note" role="status"></p><div id="ex-prev" class="da-prev"></div></div></div>' +
        '</div>' +
      '</div>' +
      /* references */
      '<div id="dv-refs" class="drf" hidden>' +
        '<div class="drf-main"><div class="drf-add"><label class="sr" for="r-in">Add a source</label><textarea id="r-in" rows="2" placeholder="Paste a DOI, ISBN or link, or BibTeX or RIS from EndNote, Zotero or Google Scholar" spellcheck="false"></textarea><button type="button" class="primary" id="r-add">Add</button></div>' +
          '<p class="drf-tools"><label class="btn" for="r-file">Import a library file (.ris, .bib)</label><input type="file" id="r-file" accept=".ris,.bib,.txt" hidden><button type="button" class="quiet" id="r-bib">Download them all as BibTeX</button><span>A DOI or ISBN fills in the details by itself.</span></p>' +
          '<p class="note" id="r-note" role="status"></p><div class="drf-box"><table id="r-table"><thead><tr><th>Author</th><th>Year</th><th>Title</th><th>Cited in</th></tr></thead><tbody></tbody></table></div>' +
          '<form id="r-form" class="drf-form" autocomplete="off" hidden></form></div>' +
        '<aside class="drf-side"><h2 class="dn-h">Citation style</h2><div id="r-styles"></div>' +
          '<div class="drf-other"><label class="f"><span>Any other style, by its name in the Citation Style Language’s list</span><input type="text" id="r-other" placeholder="for example turabian-fullnote-bibliography" spellcheck="false"></label><button type="button" id="r-load">Use it</button></div>' +
          '<h3 class="dn-h" id="r-citeh">In a footnote</h3><p id="r-cite" class="drf-prev"></p><h3 class="dn-h" id="r-bibh">In the bibliography</h3><p id="r-bibl" class="drf-prev hang"></p>' +
          '<p class="da-help">Pick a source on the left. Changing the style sets every footnote and bibliography in your articles anew.</p></aside>' +
      '</div>' +
      '<div id="sug" class="sug" role="listbox" aria-label="Suggestions" hidden></div>';
  }

  function view(v) {
    V.view = v;
    [].forEach.call(A.el.querySelectorAll('.sub [data-dv]'), function (b) { b.setAttribute('aria-selected', b.getAttribute('data-dv') === v); });
    $('dv-notes').hidden = v !== 'notes'; $('dv-articles').hidden = v !== 'articles'; $('dv-refs').hidden = v !== 'refs';
    hideSug(); draw();
  }
  function draw() {
    if (!A.data()) return;
    if (V.view === 'notes') drawNotes(); else if (V.view === 'articles') drawArticles(); else drawRefs();
  }

  /* ------------------------------------------------------------------ notes -- */
  function linkedFrom(n) {   /* notes whose text links to this one, each with the line where it does */
    var t = low(n.title);
    return t ? D().notes.filter(function (x) { return x !== n && wikis(x.body).some(function (w) { return low(w.to) === t; }); }) : [];
  }
  function usedIn(n) {
    var t = low(n.title), out = [];
    D().articles.forEach(function (a) { a.paras.forEach(function (p, i) { if ((p.from || []).indexOf(n.id) > -1 || (t && wikis(p.text).some(function (w) { return low(w.to) === t; }))) out.push([a, i]); }); });
    return out;
  }
  function excerpt(text, title) {
    var lines = String(text || '').split(/\n+/), t = low(title);
    var l = lines.filter(function (x) { return wikis(x).some(function (w) { return low(w.to) === t; }); })[0] || lines[0] || '';
    return l.length > 180 ? l.slice(0, 177) + '…' : l;
  }
  function openNote(id, write) {
    V.note = id; var n = noteById(id);
    V.editing = !!(write || (n && !String(n.body || '').trim()));
    if (V.view !== 'notes') view('notes'); else drawNotes();
    if (V.editing) $('n-body').focus();
  }
  function newNote(title) {
    var n = { id: uid('n'), title: title || '', body: '' };
    D().notes.push(n); changed(); openNote(n.id, true);
    if (!title) $('n-title').focus();
    return n;
  }
  function goTo(title) {   /* a [[link]] was pressed */
    var n = noteByTitle(title), p = n ? null : pieceByTitle(title);
    if (n) openNote(n.id); else if (p) A.openPiece(p.id); else newNote(title);
  }
  function drawNotes() {
    var q = low($('n-find').value), list = D().notes.slice().sort(function (a, b) { return low(a.title) < low(b.title) ? -1 : 1; });
    if (V.note && !noteById(V.note)) V.note = null;
    if (!V.note && list.length) V.note = list[0].id;
    var shown = list.filter(function (n) { return !q || low(n.title).indexOf(q) > -1 || low(n.body).indexOf(q) > -1; });
    $('n-list').innerHTML = !list.length ? '<p class="empty">No notes yet. Press New note.</p>' : !shown.length ? '<p class="empty">No note has those words.</p>' : shown.map(function (n) {
      var k = wikis(n.body).length + linkedFrom(n).length;
      return '<button type="button" class="pick" data-note="' + esc(n.id) + '" aria-current="' + (n.id === V.note) + '">' + esc(n.title || 'Untitled') + '<small>' + plural(k, 'link') + '</small></button>';
    }).join('');
    $('n-pieces').innerHTML = pieces().map(function (p) { return '<button type="button" class="pick" data-piece="' + esc(p.id) + '">' + esc(p.title) + '</button>'; }).join('') || '<p class="empty">None yet.</p>';
    var n = noteById(V.note);
    $('n-none').hidden = !!n; $('n-one').hidden = !n;
    if (!n) { graph(); return; }
    if (document.activeElement !== $('n-title')) $('n-title').value = n.title;
    if (document.activeElement !== $('n-body')) $('n-body').value = n.body;
    $('n-body').hidden = !V.editing; $('n-read').hidden = V.editing; $('n-edit').textContent = V.editing ? 'Read' : 'Write';
    if (!V.editing) $('n-read').innerHTML = readHtml(n.body) || '<p class="empty">Nothing written yet. Press here to write.</p>';
    var back = linkedFrom(n), out = wikis(n.body), srcs = cited(n.body);
    $('n-meta').textContent = 'Note · links to ' + out.length + ' · linked from ' + back.length + ' · cites ' + plural(srcs.length, 'source');
    $('n-back').innerHTML = back.length ? back.map(function (x) { return '<div class="bl"><a href="#" data-note="' + esc(x.id) + '">' + esc(x.title || 'Untitled') + '</a><p>' + rich(excerpt(x.body, n.title)) + '</p></div>'; }).join('') : '<p class="empty">No note links here yet.</p>';
    var used = usedIn(n);
    $('n-used').innerHTML = used.length ? used.map(function (u) { return '<a href="#" class="used" data-art="' + esc(u[0].id) + '">' + esc(u[0].title || 'Untitled') + ', paragraph ' + (u[1] + 1) + '</a>'; }).join('') : '<p class="empty">In no article yet.</p>';
    graph();
  }

  /* the graph beside a note: the note and what it touches, or everything */
  var G = null;
  function graph() {
    if (!G || $('dv-notes').hidden) return;
    var R = refs(), nodes = {}, links = [], here = noteById(V.note);
    function add(id, name, shape) { if (!nodes[id]) nodes[id] = { id: id, name: name, shape: shape, named: true }; return id; }
    function target(to) { var n = noteByTitle(to), p = n ? null : pieceByTitle(to); return n ? add('n:' + n.id, n.title) : p ? add('p:' + p.id, p.title, 'ring') : add('u:' + low(to), to + ' (not made yet)'); }
    function from(n) {
      var a = add('n:' + n.id, n.title || 'Untitled');
      wikis(n.body).forEach(function (w) { links.push([a, target(w.to)]); });
      cited(n.body).forEach(function (k) { if (R[k]) links.push([a, add('r:' + k, family(R[k]) + ' ' + year(R[k]), 'square')]); });
    }
    if (V.graph === 'all') { D().notes.forEach(from); pieces().forEach(function (p) { add('p:' + p.id, p.title, 'ring'); }); }
    else if (here) { from(here); linkedFrom(here).forEach(function (x) { links.push([add('n:' + x.id, x.title || 'Untitled'), 'n:' + here.id]); }); }
    var seen = {}; links = links.filter(function (l) { var k = [l[0], l[1]].sort().join('|'); if (seen[k] || l[0] === l[1]) return false; seen[k] = 1; return true; });
    G.set(Object.keys(nodes).map(function (k) { var x = nodes[k]; x.here = here && k === 'n:' + here.id; return x; }), links);
    $('n-g-near').setAttribute('aria-pressed', V.graph !== 'all'); $('n-g-all').setAttribute('aria-pressed', V.graph === 'all');
  }
  function pick(node) {
    var k = node.id.slice(2);
    if (node.id[0] === 'n') openNote(k);
    else if (node.id[0] === 'p') A.openPiece(k);
    else if (node.id[0] === 'r') { V.ref = k; view('refs'); }
    else newNote(node.name.replace(/ \(not made yet\)$/, ''));
    return false;
  }

  function rename(from, to) {   /* a note took a new title: the links to it follow */
    if (!from || !to || low(from) === low(to)) return;
    var re = new RegExp('\\[\\[\\s*' + from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*(\\||\\]\\])', 'gi');
    D().notes.forEach(function (n) { n.body = String(n.body || '').replace(re, '[[' + to + '$1'); });
    D().articles.forEach(function (a) { a.paras.forEach(function (p) { p.text = String(p.text || '').replace(re, '[[' + to + '$1'); }); });
  }

  /* ------------------------------------------------------------------ suggestions while typing -- */
  var SUG = { box: null, items: [], at: 0, kind: null, start: 0, field: null, done: null };
  function hideSug() { if (SUG.box) SUG.box.hidden = true; SUG.items = []; SUG.field = null; }
  function suggest(field, done) {
    var v = field.value, c = field.selectionStart, before = v.slice(0, c), m, q, items = [];
    if ((m = /\[\[([^\[\]|\n]*)$/.exec(before))) {
      q = low(m[1]); var self = V.view === 'notes' ? noteById(V.note) : null;
      D().notes.forEach(function (n) { if (n !== self && n.title && low(n.title).indexOf(q) > -1) items.push({ say: n.title, put: '[[' + n.title + ']]', small: 'note' }); });
      pieces().forEach(function (p) { if (low(p.title).indexOf(q) > -1) items.push({ say: p.title, put: '[[' + p.title + ']]', small: 'on Khyal' }); });
      SUG.start = c - m[0].length;
    } else if ((m = /(^|[\s(\[;])@([\w:.\-]*)$/.exec(before)) && D().refs.length) {
      q = low(m[2]); var inside = m[1] === '[';
      D().refs.forEach(function (r) { if (!q || low(r.id).indexOf(q) > -1 || low(family(r)).indexOf(q) > -1 || low(r.title).indexOf(q) > -1) items.push({ say: family(r) + ' ' + year(r), put: inside ? '@' + r.id : '[@' + r.id + ']', small: (r.title || '').slice(0, 60) }); });
      SUG.start = c - m[2].length - 1;
    }
    items = items.slice(0, 8);
    if (!items.length) { hideSug(); return; }
    SUG.items = items; SUG.at = 0; SUG.field = field; SUG.done = done;
    field.insertAdjacentElement('afterend', SUG.box);
    paintSug(); SUG.box.hidden = false;
  }
  function paintSug() {
    SUG.box.innerHTML = SUG.items.map(function (x, i) { return '<button type="button" role="option" class="sug-i" data-i="' + i + '" aria-selected="' + (i === SUG.at) + '">' + esc(x.say) + '<small>' + esc(x.small) + '</small></button>'; }).join('');
  }
  function takeSug(i) {
    var f = SUG.field, x = SUG.items[i]; if (!f || !x) return;
    var v = f.value, c = f.selectionStart, after = v.slice(c);
    if (x.put.slice(0, 2) === '[[' && after.slice(0, 2) === ']]') after = after.slice(2);
    f.value = v.slice(0, SUG.start) + x.put + after;
    var at = SUG.start + x.put.length; f.setSelectionRange(at, at);
    var done = SUG.done; hideSug(); f.focus(); if (done) done();
  }
  function sugKeys(ev) {
    if (!SUG.items.length || SUG.field !== ev.target || SUG.box.hidden) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') { ev.preventDefault(); SUG.at = (SUG.at + (ev.key === 'ArrowDown' ? 1 : SUG.items.length - 1)) % SUG.items.length; paintSug(); }
    else if (ev.key === 'Enter' || ev.key === 'Tab') { ev.preventDefault(); takeSug(SUG.at); }
    else if (ev.key === 'Escape') { ev.preventDefault(); hideSug(); }
  }

  /* ------------------------------------------------------------------ articles -- */
  function drawArticles() {
    var list = D().articles;
    if (V.art && !art()) V.art = null;
    if (!V.art && list.length) V.art = list[0].id;
    $('a-pick').innerHTML = list.map(function (a) { return '<option value="' + esc(a.id) + '"' + (a.id === V.art ? ' selected' : '') + '>' + esc(a.title || 'Untitled') + '</option>'; }).join('');
    $('a-pick').hidden = !list.length;
    styleSelect($('a-style'));
    var a = art();
    $('a-none').hidden = !!a; $('a-body').hidden = !a || !$('a-ex').hidden; $('a-export').disabled = !a;
    $('dv-articles').classList.toggle('exporting', !!a && !$('a-ex').hidden);   /* exporting takes the notes column's room too */
    var used = {};
    if (a) a.paras.forEach(function (p, i) { (p.from || []).forEach(function (id) { (used[id] = used[id] || []).push('¶' + (i + 1)); }); });
    $('a-notes').innerHTML = D().notes.length ? D().notes.slice().sort(function (x, y) { return low(x.title) < low(y.title) ? -1 : 1; }).map(function (n) {
      return '<div class="an" draggable="true" data-note="' + esc(n.id) + '"><span class="an-t">' + esc(n.title || 'Untitled') + '</span><span class="an-u">' + (used[n.id] ? 'in ' + used[n.id].join(', ') : '') + '</span>' +
        (a ? '<button type="button" class="an-add" aria-label="Add ' + esc(n.title || 'the note') + ' as the next paragraph">Add</button>' : '') + '</div>';
    }).join('') : '<p class="empty">No notes yet. Write them under Notes.</p>';
    if (!a) return;
    if (document.activeElement !== $('a-title')) $('a-title').value = a.title;
    var focus = document.activeElement && document.activeElement.closest && document.activeElement.closest('.para');
    if (!focus) {
      $('a-paras').innerHTML = a.paras.map(function (p, i) {
        var from = (p.from || []).map(function (id) { var n = noteById(id); return n ? n.title || 'Untitled' : null; }).filter(Boolean);
        return '<div class="para' + (p.draft ? ' draft' : '') + '" data-i="' + i + '"><span class="pn">¶' + (i + 1) + '</span><div class="pb"><textarea class="pt" rows="3" aria-label="Paragraph ' + (i + 1) + '">' + esc(p.text) + '</textarea>' +
          '<div class="pf"><span class="from">' + (from.length ? 'From ' + esc(from.join(' · ')) : 'Written here') + '</span><span class="pact"><button type="button" class="p-up" aria-label="Move paragraph ' + (i + 1) + ' up"' + (i ? '' : ' disabled') + '>Up</button>' +
          '<button type="button" class="p-down" aria-label="Move paragraph ' + (i + 1) + ' down"' + (i < a.paras.length - 1 ? '' : ' disabled') + '>Down</button><button type="button" class="p-rm" aria-label="Remove paragraph ' + (i + 1) + '">Remove</button></span></div></div></div>';
      }).join('');
      [].forEach.call($('a-paras').querySelectorAll('textarea'), grow);
    }
    preview();
  }
  function grow(t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 2) + 'px'; }
  var later = 0;
  function preview() {
    clearTimeout(later);
    later = setTimeout(function () {
      var a = art(), id = styleId(); if (!a || V.view !== 'articles') return;
      if (!isReady(id)) { $('a-out').innerHTML = '<p class="empty">Loading the citation style…</p>'; ready(id).then(preview, function (e) { $('a-out').innerHTML = '<p class="note err">' + esc(e.message) + '</p>'; }); return; }
      var C = setCitations(a.paras, id);
      $('a-out').innerHTML = '<h2 class="dn-h">How it reads, in ' + esc(styleName(id)) + '</h2><div class="da-read">' + articleHtml(a, C, false) + '</div>';
    }, 120);
  }
  function addNote(a, n, at) {   /* a note into the article: onto paragraph at, or as a new paragraph */
    var words = String(n.body || '').trim(), p = at != null ? a.paras[at] : null;
    if (p) { p.text = (p.text ? p.text.replace(/\s+$/, '') + (words ? ' ' : '') : '') + words; if ((p.from = p.from || []).indexOf(n.id) < 0) p.from.push(n.id); p.draft = true; }
    else a.paras.push({ text: words, from: [n.id], draft: true });
    changed(); drawArticles();
  }
  function newArticle() { var a = { id: uid('a'), title: '', paras: [] }; D().articles.push(a); V.art = a.id; $('a-ex').hidden = true; changed(); drawArticles(); $('a-title').focus(); }
  function styleSelect(sel) {
    var id = styleId(), opts = STYLES.slice();
    if (!builtIn(id)) opts.push([id, styleName(id)]);
    sel.innerHTML = opts.map(function (s) { return '<option value="' + esc(s[0]) + '"' + (s[0] === id ? ' selected' : '') + '>' + esc(s[1]) + '</option>'; }).join('');
  }
  function setStyle(id) { D().style = id; changed(); drawRefs(); if (V.view === 'articles') drawArticles(); }

  /* ------------------------------------------------------------------ export -- */
  var EX = [['substack', 'Substack', 'Copies the article, formatted, with its notes. Open a new Substack post and paste.', 'Copy for Substack'],
    ['word', 'Word document', 'Real Word footnotes and a bibliography, in EB Garamond.', 'Download .docx'],
    ['pdf', 'PDF', 'Opens the article as a page to print or save as PDF, with the notes at the end.', 'Open the page to print'],
    ['md', 'Markdown and BibTeX', 'Plain text with [@key] citations, a .bib of the sources and the style: for Obsidian, Pandoc or Zotero.', 'Download .zip'],
    ['tex', 'LaTeX and BibTeX', 'For Overleaf: \\autocite and a .bib of the sources you cited.', 'Download .zip'],
    ['khyal', 'Publish on Khyal', 'Becomes a piece in the section you pick, with its footnotes and bibliography. The notes behind it stay here.', 'Publish']];
  function drawExport() {
    var a = art(); if (!a) return;
    $('ex-opts').innerHTML = EX.map(function (x) { return '<button type="button" class="ex" data-ex="' + x[0] + '" aria-pressed="' + (x[0] === V.ex) + '"><span>' + x[1] + '</span><small>' + esc(x[2]) + '</small></button>'; }).join('');
    $('ex-style').textContent = 'Citations in ' + styleName(styleId()) + '. Change the style above.';
    var x = EX.filter(function (e) { return e[0] === V.ex; })[0];
    $('ex-go').textContent = x[3]; $('ex-note').textContent = ''; $('ex-secbox').hidden = V.ex !== 'khyal';
    $('ex-what').textContent = { substack: 'What lands in the Substack editor when you paste', word: 'The Word document, as it will read', pdf: 'The page to print', md: 'The Markdown file', tex: 'The LaTeX file', khyal: 'The piece, as the site will hold it' }[V.ex];
    if (V.ex === 'khyal') {
      var s = A.site(), old = pieceByTitle(a.title);
      $('ex-sec').innerHTML = s.sections.map(function (c) { return '<option value="' + esc(c.id) + '"' + ((old ? old.section === c.id : c.id === 'essays') ? ' selected' : '') + '>' + esc(c.name) + '</option>'; }).join('');
    }
    var id = styleId();
    if (!isReady(id)) { $('ex-prev').innerHTML = '<p class="empty">Loading the citation style…</p>'; ready(id).then(drawExport); return; }
    var C = setCitations(a.paras, id);
    if (V.ex === 'md') $('ex-prev').innerHTML = '<pre>' + esc(pandoc(a)) + '</pre>';
    else if (V.ex === 'tex') $('ex-prev').innerHTML = '<pre>' + esc(latex(a)) + '</pre>';
    else if (V.ex === 'khyal') { var old2 = pieceByTitle(a.title); $('ex-prev').innerHTML = '<p class="da-help">' + (old2 ? 'Khyal already has a piece called “' + esc(old2.title) + '”. Publishing puts this article in place of its text and keeps the rest of it (summary, tags, link).' : 'A new piece, with this title.') + ' Then press Save to put it on the site.</p><pre>' + esc(khyalText(C)) + '</pre>'; }
    else $('ex-prev').innerHTML = '<div class="da-read' + (V.ex === 'substack' ? '' : ' page') + '">' + articleHtml(a, C, true) + '</div>';
  }
  function fileName(t, ext) { return (String(t || '').replace(/[^\p{L}\p{N} ._-]+/gu, '').replace(/\s+/g, ' ').trim() || 'Untitled') + ext; }
  function fileSlug(t) { return A.slug(t || 'article'); }
  function download(name, blob) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000); }
  function go() {
    var a = art(), id = styleId(); if (!a) return;
    ready(id).then(function () {
      var C = setCitations(a.paras, id);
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
  function keysOf(a) { var k = []; a.paras.forEach(function (p) { cited(p.text).forEach(function (x) { if (k.indexOf(x) < 0) k.push(x); }); }); return k; }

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
  function khyalText(C) {   /* the article in the site's Markdown: footnotes as [^n], the bibliography at the end */
    function md(parts) { return parts.map(function (x) { return x.md != null ? plainLinks(x.md) : x.fn ? '[^' + x.fn + ']' : htmlMd(x.html); }).join(''); }
    var out = C.blocks.map(function (b) { var t = md(b.parts); return b.kind === 'h' ? '## ' + t : b.kind === 'q' ? '> ' + t : t; });
    if (C.bib.length) out.push('## ' + C.head, C.bib.map(htmlMd).join('\n\n'));
    if (C.notes.length) out.push(C.notes.map(function (p, i) { return '[^' + (i + 1) + ']: ' + md(p); }).join('\n'));
    return out.join('\n\n');
  }
  function publish(a, C) {
    if (!String(a.title || '').trim()) { say('Give the article a title first.', 'err'); return; }
    var s = A.site(), p = pieceByTitle(a.title), sec = $('ex-sec').value;
    if (!p) { p = { id: A.freeId(A.slug(a.title), s.pieces), section: sec, title: a.title.trim(), date: new Date().toISOString().slice(0, 10) }; s.pieces.unshift(p); }
    p.section = sec; p.body = khyalText(C);
    changed(); A.openPiece(p.id);
    A.note('', 'The article is now the piece “' + p.title + '”. Look it over, then press Save to put it on the site.');
  }
  function pandoc(a) {   /* Markdown that Pandoc reads as it is: citations and ^[notes] stay as written */
    return '---\ntitle: "' + String(a.title || 'Untitled').replace(/"/g, '\\"') + '"\nbibliography: ' + fileSlug(a.title) + '.bib\ncsl: ' + styleId() + '.csl\n---\n\n' +
      a.paras.map(function (p) { return plainLinks(p.text).trim(); }).filter(Boolean).join('\n\n') + '\n';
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
        if (t[i] === '[' && t[i + 1] === '[') { var e = t.indexOf(']]', i); if (e > 0) { buf += t.slice(i, e + 2); i = e + 2; continue; } }
        if (top && t[i] === '^' && t[i + 1] === '[') { var e1 = close(t, i + 1); if (e1 > 0) { flush(); out = out.replace(/\s+$/, '') + '\\footnote{' + line(t.slice(i + 2, e1), false) + '}'; i = e1 + 1; continue; } }
        if (t[i] === '[') { var e2 = close(t, i), cl = e2 > 0 ? cluster(t.slice(i + 1, e2)) : null; if (cl) { flush(); out = out.replace(/\s+$/, '') + (format(id) === 'note' && top ? '' : ' ') + cite(cl); i = e2 + 1; continue; } }
        buf += t[i]; i++;
      }
      flush(); return out;
    }
    var body = a.paras.map(function (p) { var b = blocks(p.text), t = line(b.text, true); return b.kind === 'h' ? '\\section*{' + t + '}' : b.kind === 'q' ? '\\begin{quote}\n' + t + '\n\\end{quote}' : t; }).filter(Boolean).join('\n\n');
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
  var FORM = [['type', 'Kind', 'select'], ['id', 'Key, as you cite it', 'text', 'Cite it as @key. Changing it changes it in your notes and articles too.'], ['author', 'Authors', 'names', 'One a line: Family, Given'], ['title', 'Title', 'text'],
    ['container-title', 'In (journal, book or site)', 'text'], ['editor', 'Editors', 'names', 'One a line: Family, Given'], ['publisher', 'Publisher', 'text'], ['publisher-place', 'Place', 'text'],
    ['issued', 'Year (or year-month-day)', 'text'], ['volume', 'Volume', 'text'], ['issue', 'Issue', 'text'], ['page', 'Pages', 'text'], ['edition', 'Edition', 'text'], ['DOI', 'DOI', 'text'], ['ISBN', 'ISBN', 'text'], ['URL', 'Link', 'text']];
  var KINDS = [['book', 'Book'], ['article-journal', 'Journal article'], ['chapter', 'Chapter in a book'], ['thesis', 'Thesis'], ['report', 'Report'], ['paper-conference', 'Conference paper'], ['webpage', 'Web page'], ['manuscript', 'Manuscript'], ['article-newspaper', 'Newspaper article'], ['article-magazine', 'Magazine article'], ['article', 'Other']];
  function citedIn(k) {
    var n = D().notes.filter(function (x) { return cited(x.body).indexOf(k) > -1; }).length, a = D().articles.filter(function (x) { return x.paras.some(function (p) { return cited(p.text).indexOf(k) > -1; }); }).length;
    return [a ? plural(a, 'article') : '', n ? plural(n, 'note') : ''].filter(Boolean).join(', ') || 'not yet';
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
    D().notes.forEach(function (n) { n.body = String(n.body || '').replace(re, '$1@' + to); });
    D().articles.forEach(function (a) { a.paras.forEach(function (p) { p.text = String(p.text || '').replace(re, '$1@' + to); }); });
  }

  /* ------------------------------------------------------------------ wiring -- */
  function wire() {
    SUG.box = $('sug');
    SUG.box.addEventListener('mousedown', function (ev) { ev.preventDefault(); });   /* keep the caret where it is */
    SUG.box.addEventListener('click', function (ev) { var b = ev.target.closest('.sug-i'); if (b) takeSug(+b.getAttribute('data-i')); });
    A.el.querySelector('.sub').addEventListener('click', function (ev) { var b = ev.target.closest('[data-dv]'); if (b) view(b.getAttribute('data-dv')); });
    /* notes */
    $('n-new').onclick = function () { newNote(''); };
    $('n-find').addEventListener('input', drawNotes);
    $('n-list').addEventListener('click', function (ev) { var b = ev.target.closest('[data-note]'); if (b) openNote(b.getAttribute('data-note')); });
    $('n-pieces').addEventListener('click', function (ev) { var b = ev.target.closest('[data-piece]'); if (b) A.openPiece(b.getAttribute('data-piece')); });
    $('n-title').addEventListener('focus', function () { var n = noteById(V.note); V.was = n ? n.title : null; });
    $('n-title').addEventListener('input', function () { var n = noteById(V.note); if (!n) return; n.title = this.value; changed(); drawNotes(); });
    $('n-title').addEventListener('change', function () { var n = noteById(V.note); if (!n) return; rename(V.was, n.title.trim()); n.title = n.title.trim(); V.was = n.title; changed(); drawNotes(); });
    $('n-body').addEventListener('input', function () { var n = noteById(V.note); if (!n) return; n.body = this.value; changed(); suggest(this, function () { n.body = $('n-body').value; changed(); drawNotes(); }); later2(); });
    $('n-body').addEventListener('keydown', sugKeys);
    $('n-body').addEventListener('blur', function () { setTimeout(function () { if (document.activeElement === $('n-body')) return; hideSug(); var n = noteById(V.note); if (n && String(n.body || '').trim()) { V.editing = false; drawNotes(); } }, 0); });
    $('n-read').addEventListener('click', function (ev) {
      var a = ev.target.closest('a.wl');
      if (a) { ev.preventDefault(); goTo(a.getAttribute('data-to')); return; }
      if (ev.target.closest('a')) return;
      V.editing = true; drawNotes(); var t = $('n-body'); t.focus(); t.setSelectionRange(t.value.length, t.value.length);
    });
    $('n-edit').onclick = function () { V.editing = !V.editing; drawNotes(); if (V.editing) $('n-body').focus(); };
    $('n-back').addEventListener('click', function (ev) { var a = ev.target.closest('a[data-note]'); if (a) { ev.preventDefault(); openNote(a.getAttribute('data-note')); return; } var w = ev.target.closest('a.wl'); if (w) { ev.preventDefault(); goTo(w.getAttribute('data-to')); } });
    $('n-used').addEventListener('click', function (ev) { var a = ev.target.closest('[data-art]'); if (a) { ev.preventDefault(); V.art = a.getAttribute('data-art'); $('a-ex').hidden = true; view('articles'); } });
    $('n-del').onclick = function () { var n = noteById(V.note); if (!n || !confirm('Delete the note “' + (n.title || 'Untitled') + '”? Links to it stay, as links to a note not made yet.')) return; D().notes = D().notes.filter(function (x) { return x !== n; }); V.note = null; changed(); drawNotes(); };
    $('n-g-near').onclick = function () { V.graph = 'near'; graph(); };
    $('n-g-all').onclick = function () { V.graph = 'all'; graph(); };
    G = window.KhyalGraph.mount($('n-graph'), { roam: true, say: function (n) { $('n-gsay').textContent = n ? n.name : ''; }, pick: pick });
    $('n-graph').graph = G;
    /* articles */
    $('a-new').onclick = newArticle;
    $('a-pick').onchange = function () { V.art = this.value; drawArticles(); };
    $('a-title').addEventListener('input', function () { var a = art(); if (!a) return; a.title = this.value; changed(); var o = $('a-pick').querySelector('option[value="' + V.art + '"]'); if (o) o.textContent = a.title || 'Untitled'; });
    $('a-style').onchange = function () { setStyle(this.value); };
    $('a-blank').onclick = function () { var a = art(); if (!a) return; a.paras.push({ text: '', from: [] }); changed(); drawArticles(); var t = $('a-paras').querySelectorAll('textarea'); if (t.length) t[t.length - 1].focus(); };
    $('a-del').onclick = function () { var a = art(); if (!a || !confirm('Delete the article “' + (a.title || 'Untitled') + '”? Its notes stay.')) return; D().articles = D().articles.filter(function (x) { return x !== a; }); V.art = null; changed(); drawArticles(); };
    $('a-notes').addEventListener('click', function (ev) { var b = ev.target.closest('.an-add'), a = art(); if (b && a) addNote(a, noteById(b.closest('[data-note]').getAttribute('data-note'))); });
    $('a-paras').addEventListener('input', function (ev) {
      var t = ev.target; if (!t.classList.contains('pt')) return;
      var a = art(), box = t.closest('.para'), p = a && a.paras[+box.getAttribute('data-i')]; if (!p) return;
      p.text = t.value; if (p.draft) { delete p.draft; box.classList.remove('draft'); }
      grow(t); changed(); preview();
      suggest(t, function () { p.text = t.value; changed(); preview(); });
    });
    $('a-paras').addEventListener('keydown', function (ev) { if (ev.target.classList.contains('pt')) sugKeys(ev); });
    $('a-paras').addEventListener('focusout', function () { setTimeout(function () { if (!$('a-paras').contains(document.activeElement)) { hideSug(); drawArticles(); } }, 0); });
    $('a-paras').addEventListener('click', function (ev) {
      var b = ev.target.closest('button'), a = art(); if (!b || !a) return;
      var i = +b.closest('.para').getAttribute('data-i'), ps = a.paras;
      if (b.classList.contains('p-up') && i > 0) ps.splice(i - 1, 0, ps.splice(i, 1)[0]);
      else if (b.classList.contains('p-down') && i < ps.length - 1) ps.splice(i + 1, 0, ps.splice(i, 1)[0]);
      else if (b.classList.contains('p-rm')) { if (String(ps[i].text || '').trim() && !confirm('Remove paragraph ' + (i + 1) + '?')) return; ps.splice(i, 1); }
      else return;
      changed(); b.blur(); drawArticles();
    });
    var dragged = null;
    $('a-notes').addEventListener('dragstart', function (ev) { var n = ev.target.closest('[data-note]'); if (!n) return; dragged = n.getAttribute('data-note'); ev.dataTransfer.effectAllowed = 'copy'; ev.dataTransfer.setData('text/plain', 'note'); });
    $('a-notes').addEventListener('dragend', function () { dragged = null; aim(null); });
    function spot(ev) { return ev.target.closest && (ev.target.closest('.para') || ev.target.closest('#a-drop')); }
    function aim(el) { [].forEach.call(A.el.querySelectorAll('.aim'), function (x) { if (x !== el) x.classList.remove('aim'); }); if (el) el.classList.add('aim'); }
    ['dragenter', 'dragover'].forEach(function (k) { $('a-body').addEventListener(k, function (ev) { var s = dragged && spot(ev); if (!s) return; ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy'; aim(s); }); });
    $('a-body').addEventListener('drop', function (ev) {
      var s = dragged && spot(ev), a = art(), n = noteById(dragged); aim(null); if (!s || !a || !n) return;
      ev.preventDefault(); addNote(a, n, s.classList.contains('para') ? +s.getAttribute('data-i') : null); dragged = null;
    });
    /* export */
    $('a-export').onclick = function () { $('a-ex').hidden = false; $('a-body').hidden = true; $('dv-articles').classList.add('exporting'); drawExport(); };
    $('ex-back').onclick = function () { $('a-ex').hidden = true; drawArticles(); };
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
    $('r-form').addEventListener('click', function (ev) { if (ev.target.id !== 'r-rm') return; var r = refs()[V.ref]; if (!r || !confirm('Take ' + family(r) + ' ' + year(r) + ' out of the library? Citations of it in your notes stay, marked as not found.')) return; D().refs = D().refs.filter(function (x) { return x !== r; }); V.ref = null; changed(); drawRefs(); });
  }
  var g2 = 0; function later2() { clearTimeout(g2); g2 = setTimeout(function () { if (!$('dv-notes').hidden) { var n = noteById(V.note); if (n) { $('n-meta').textContent = 'Note · links to ' + wikis(n.body).length + ' · linked from ' + linkedFrom(n).length + ' · cites ' + plural(cited(n.body).length, 'source'); } graph(); } }, 250); }

  window.KhyalDraft = {
    mount: function (api) { A = api; markup(); wire(); },
    show: function () { if (!A.data()) return; ready(styleId()).catch(function () {}); draw(); setTimeout(graph, 0); },
    reload: function () { V.note = null; V.art = null; V.ref = null; if (!A.el.hidden) draw(); }
  };
})();
