/* The graph. Every page of Khyal is a dot with its name under it; a line joins two pages when one links to the
   other; a dot is larger the more lines it has. It moves: dots push each other apart and lines pull like springs,
   so the picture settles when it opens, follows a dot that is dragged, and makes room when pages join it.
   Pointing at a dot darkens it and the pages joined to it and fades the rest. A click opens the page.

   KhyalGraph.mount(box, options) draws into box and returns { set(pages, links), state(), end() }.
     pages    [{ id, name, href, here, named, shape }]   named: its name always shows; otherwise only when pointed at;
              shape: 'ring' or 'square' in place of the dot (the drafting page marks pieces and sources so)
     links    [[id, id], ...]
     options  { roam: the picture can be moved and zoomed (drag the space between, scroll or pinch), and a page
                that is not named shows its name once the picture is close enough; say(page or null): called as
                the pointer moves; pick(page): called on a click; return false to stop the page being opened } */
(function () {
  'use strict';
  var TYPE = '"IBM Plex Mono", ui-monospace, monospace';

  function mount(box, o) {
    o = o || {};
    var cv = document.createElement('canvas'), g = cv.getContext('2d');
    var W = 0, H = 0, ratio = 1, pages = [], lines = [], by = {}, hot = null, held = null, pan = null, heat = 0, frame = 0, touch = {}, pinch = null;
    var view = { x: 0, y: 0, k: 1 }, ink = {}, calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    cv.setAttribute('role', 'img');
    cv.style.display = 'block';
    cv.style.touchAction = o.roam ? 'none' : 'pan-y';
    box.appendChild(cv);

    function colours() {
      var s = getComputedStyle(box), c = function (n, d) { return s.getPropertyValue(n).trim() || d; };
      ink = { ink: c('--ink', '#111'), soft: c('--soft', '#555'), rule: c('--rule', '#ddd'), paper: c('--paper', '#fff') };
    }
    function size() {
      if (!box.offsetWidth || !box.offsetHeight) return;
      W = box.offsetWidth; H = box.offsetHeight;   /* its own size, even while the full graph is still settling into place */
      ratio = window.devicePixelRatio || 1;
      cv.width = Math.round(W * ratio); cv.height = Math.round(H * ratio);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      warm(.4);
    }
    /* how long a line wants to be: shorter the more pages share the space */
    function reach() { return Math.max(40, Math.min(170, Math.sqrt(W * H / Math.max(pages.length, 2)) * .6)); }
    function joined(a, b) { return lines.some(function (l) { return (l.a === a && l.b === b) || (l.a === b && l.b === a); }); }

    /* one moment of the pushing and pulling */
    function step() {
      var L = reach(), i, j, a, b, dx, dy, d, f;
      for (i = 0; i < pages.length; i++) for (j = i + 1; j < pages.length; j++) {
        a = pages[i]; b = pages[j]; dx = a.x - b.x; dy = a.y - b.y; d = Math.sqrt(dx * dx + dy * dy) || .01;
        f = Math.min(L * L * .8 / (dx * dx * .36 + dy * dy + 1), 6) * heat; dx /= d; dy /= d;   /* side by side counts as closer than it is: names are wider than they are tall */
        a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
      }
      lines.forEach(function (l) {
        dx = l.b.x - l.a.x; dy = l.b.y - l.a.y; d = Math.sqrt(dx * dx + dy * dy) || .01;
        f = (d - L) * .03 * heat; dx /= d; dy /= d;
        l.a.vx += dx * f; l.a.vy += dy * f; l.b.vx -= dx * f; l.b.vy -= dy * f;
      });
      var mx = W / 2 - (o.roam ? Math.min(80, W * .2) : 34), top = -H / 2 + 14, low = H / 2 - (o.roam ? 60 : 58);   /* room at the sides and under the lowest dots for their names */
      pages.forEach(function (n) {
        if (held && held.n === n) { n.vx = n.vy = 0; return; }
        var home = (n.here && !o.roam ? .04 : .005) * heat;   /* beside a page, that page keeps the middle */
        n.vx -= n.x * home * (H > W ? 1.5 : H / W); n.vy -= n.y * home * (H > W ? W / H : 1);   /* the picture takes the shape of its box */
        n.vx *= .82; n.vy *= .82; n.x += n.vx; n.y += n.vy;
        if (n.x < -mx) { n.x = -mx; n.vx = 0; } else if (n.x > mx) { n.x = mx; n.vx = 0; }
        if (n.y < top) { n.y = top; n.vy = 0; } else if (n.y > low) { n.y = low; n.vy = 0; }
      });
      heat *= .985;
    }
    /* what is lit and what is faded moves a little toward where it should be each moment; true while still moving */
    function ease() {
      var moving = false;
      pages.forEach(function (n) {
        var near = hot && (n === hot || joined(n, hot));
        var want = { see: 1, dim: hot && !near ? 1 : 0, lit: near || n.here ? 1 : 0, word: n.named || near || (o.roam && view.k >= 1.25) ? 1 : 0, ring: n === hot ? 1 : 0 };
        Object.keys(want).forEach(function (k) {
          var gap = want[k] - n[k];
          if (Math.abs(gap) < .02) n[k] = want[k]; else { n[k] += gap * (calm ? 1 : .22); moving = true; }
        });
      });
      lines.forEach(function (l) {
        var want = hot && (l.a === hot || l.b === hot) ? 1 : 0, gap = want - l.lit;
        if (Math.abs(gap) < .02) l.lit = want; else { l.lit += gap * (calm ? 1 : .22); moving = true; }
      });
      return moving;
    }
    function words(n, max) {   /* a name, in at most four lines */
      var out = [], cur = '';
      n.name.split(' ').forEach(function (w) {
        var next = cur ? cur + ' ' + w : w;
        if (cur && g.measureText(next).width > max) { out.push(cur); cur = w; } else cur = next;
      });
      out.push(cur);
      if (out.length > 4) { out = out.slice(0, 4); out[3] = out[3].replace(/.{2}$/, '') + '…'; }
      return out;
    }
    function draw() {
      if (!W) return;
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.clearRect(0, 0, W, H);
      g.translate(W / 2 + view.x, H / 2 + view.y); g.scale(view.k, view.k);
      var px = 1 / view.k;
      lines.forEach(function (l) {
        var show = Math.min(l.a.see, l.b.see), dim = hot ? 1 - .75 * (1 - l.lit) : 1;
        g.globalAlpha = show * dim;
        g.strokeStyle = l.lit > .5 ? ink.ink : (hot ? ink.soft : ink.rule);
        g.lineWidth = (1 + .6 * l.lit) * px;
        g.beginPath(); g.moveTo(l.a.x, l.a.y); g.lineTo(l.b.x, l.b.y); g.stroke();
      });
      var size = (o.roam ? 11 : 9.5), max = (o.roam ? Math.min(150, W * .36) : 124) * px;
      g.font = (size * px) + 'px ' + TYPE; g.textAlign = 'center'; g.textBaseline = 'top'; g.lineJoin = 'round';
      pages.forEach(function (n) {
        var fade = n.see * (1 - .72 * n.dim), r = n.r + (n.here ? 1.5 : 0);
        g.globalAlpha = fade;
        var tone = n.lit > .5 ? ink.ink : ink.soft;
        g.fillStyle = tone; g.beginPath();
        if (n.shape === 'square') g.rect(n.x - r * .88, n.y - r * .88, r * 1.76, r * 1.76); else g.arc(n.x, n.y, r, 0, 6.2832);
        if (n.shape === 'ring') { g.fillStyle = ink.paper; g.fill(); g.strokeStyle = tone; g.lineWidth = 1.5 * px; g.stroke(); } else g.fill();
        if (n.ring > .05) {
          g.globalAlpha = fade * n.ring; g.strokeStyle = ink.ink; g.lineWidth = 1.2 * px;
          g.beginPath(); g.arc(n.x, n.y, r + 3 * px, 0, 6.2832); g.stroke();
        }
        if (n.word > .05) {
          g.globalAlpha = fade * n.word;
          var rows = words(n, max), x = n.x;
          if (!o.roam) {   /* beside a page the picture cannot be moved, so a name near the edge is kept inside it */
            var half = Math.max.apply(null, rows.map(function (t) { return g.measureText(t).width; })) / 2 + 3;
            x = Math.max(-W / 2 + half, Math.min(W / 2 - half, x));
          }
          rows.forEach(function (line, i) {
            var y = n.y + r + (4 + i * (size + 2)) * px;
            g.strokeStyle = ink.paper; g.lineWidth = 3 * px; g.strokeText(line, x, y);   /* a margin of paper round the letters, so a line behind them does not cut through */
            g.fillStyle = n.lit > .5 ? ink.ink : ink.soft; g.fillText(line, x, y);
          });
        }
      });
      g.globalAlpha = 1;
    }
    function tick() {
      frame = 0;
      if (heat > .02 || held) step();
      var moving = ease();
      draw();
      if (heat > .02 || held || moving) frame = requestAnimationFrame(tick);
    }
    function warm(h) {
      heat = Math.max(heat, h);
      if (calm) { for (var i = 0; i < 400 && heat > .02; i++) step(); ease(); draw(); return; }
      if (!frame) frame = requestAnimationFrame(tick);
    }

    /* where the pointer is, in the picture's own measure, and which dot is under it */
    function at(ev) {
      var r = cv.getBoundingClientRect();
      return { x: (ev.clientX - r.left - W / 2 - view.x) / view.k, y: (ev.clientY - r.top - H / 2 - view.y) / view.k, sx: ev.clientX, sy: ev.clientY };
    }
    function under(p) {
      var best = null, far = Infinity;
      pages.forEach(function (n) {
        var d = Math.sqrt((n.x - p.x) * (n.x - p.x) + (n.y - p.y) * (n.y - p.y));
        if (d < Math.max(n.r + 7, 11) / Math.min(view.k, 1) && d < far) { best = n; far = d; }
      });
      return best;
    }
    function point(n) {
      if (n === hot) return;
      hot = n; cv.style.cursor = n ? 'pointer' : (o.roam ? 'grab' : 'default');
      if (o.say) o.say(n);
      warm(0);
    }
    /* two fingers: the picture comes closer or goes further, about the point between them */
    function fingers() { var k = Object.keys(touch); return k.length === 2 ? [touch[k[0]], touch[k[1]]] : null; }
    function spread(f) { return Math.sqrt((f[0].x - f[1].x) * (f[0].x - f[1].x) + (f[0].y - f[1].y) * (f[0].y - f[1].y)) || 1; }
    function zoom(k, cx, cy) {   /* cx, cy: the point of the box that stays where it is */
      k = Math.max(.5, Math.min(4, k));
      var x = (cx - W / 2 - view.x) / view.k, y = (cy - H / 2 - view.y) / view.k;
      view.x = cx - W / 2 - x * k; view.y = cy - H / 2 - y * k; view.k = k;
      warm(0);
    }
    cv.addEventListener('pointerdown', function (ev) {
      if (o.roam && ev.pointerType === 'touch') {
        touch[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
        var f = fingers();
        if (f) { held = pan = null; pinch = { far: spread(f), k: view.k }; return; }
      }
      var p = at(ev), n = under(p);
      if (n) { held = { n: n, sx: p.sx, sy: p.sy, moved: false }; cv.setPointerCapture(ev.pointerId); point(n); }
      else if (o.roam) { pan = { sx: p.sx, sy: p.sy, x: view.x, y: view.y }; cv.setPointerCapture(ev.pointerId); cv.style.cursor = 'grabbing'; }
    });
    cv.addEventListener('pointermove', function (ev) {
      if (touch[ev.pointerId]) { touch[ev.pointerId] = { x: ev.clientX, y: ev.clientY }; }
      if (pinch) {
        var f = fingers(), r = cv.getBoundingClientRect();
        if (f) zoom(pinch.k * spread(f) / pinch.far, (f[0].x + f[1].x) / 2 - r.left, (f[0].y + f[1].y) / 2 - r.top);
        return;
      }
      var p = at(ev);
      if (held) {
        if (Math.abs(p.sx - held.sx) + Math.abs(p.sy - held.sy) > 4) held.moved = true;
        if (held.moved) { held.n.x = p.x; held.n.y = p.y; warm(.5); }
      } else if (pan) { view.x = pan.x + p.sx - pan.sx; view.y = pan.y + p.sy - pan.sy; warm(0); }
      else if (ev.pointerType !== 'touch') point(under(p));
    });
    function up(ev) {
      delete touch[ev.pointerId];
      if (pinch) { if (!Object.keys(touch).length) pinch = null; return; }
      var h = held; held = null; pan = null;
      if (h && !h.moved && ev.type === 'pointerup') { if (!o.pick || o.pick(h.n) !== false) location.href = h.n.href; }
      if (ev.type !== 'pointerup' || ev.pointerType === 'touch') point(null); else point(under(at(ev)));
      warm(.3);
    }
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('pointerleave', function () { if (!held && !pan) point(null); });
    if (o.roam) cv.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      var r = cv.getBoundingClientRect();
      zoom(view.k * Math.exp(-ev.deltaY * .0015), ev.clientX - r.left, ev.clientY - r.top);
    }, { passive: false });

    function set(list, links) {
      var old = by, first = !pages.length; by = {};
      links = links.filter(function (l) { return l[0] !== l[1]; });
      pages = list.map(function (p, i) {
        var n = old[p.id] || { x: 0, y: 0, vx: 0, vy: 0, see: 0, dim: 0, lit: 0, word: 0, ring: 0, fresh: true };
        n.id = p.id; n.name = p.name; n.href = p.href; n.here = !!p.here; n.named = !!p.named; n.shape = p.shape; n.at = i;
        n.r = 2.6 + .85 * links.filter(function (l) { return l[0] === p.id || l[1] === p.id; }).length;
        by[p.id] = n; return n;
      });
      lines = links.filter(function (l) { return by[l[0]] && by[l[1]]; }).map(function (l) { return { a: by[l[0]], b: by[l[1]], lit: 0 }; });
      pages.forEach(function (n) {   /* a page that joins starts beside a page it is linked to, and springs out from there */
        if (!n.fresh) return;
        var from = null, turn = n.at * 2.39996, far = first ? 10 + 7 * Math.sqrt(n.at) : 12;
        lines.forEach(function (l) { if (l.a === n && !l.b.fresh) from = l.b; else if (l.b === n && !l.a.fresh) from = l.a; });
        n.x = (from ? from.x : 0) + Math.cos(turn) * far; n.y = (from ? from.y : 0) + Math.sin(turn) * far;
      });
      pages.forEach(function (n) { delete n.fresh; });
      if (hot && !by[hot.id]) point(null);
      cv.setAttribute('aria-label', 'Graph: ' + pages.length + (pages.length === 1 ? ' page' : ' pages') + ', ' + lines.length + (lines.length === 1 ? ' link' : ' links') + '. The same pages are listed under Contents.');
      warm(first ? 1 : .8);
    }

    colours(); size();
    var watch = new ResizeObserver(size); watch.observe(box);
    function retone() { colours(); warm(0); }
    window.addEventListener('khyal-tone', retone);
    var dark = window.matchMedia('(prefers-color-scheme: dark)'); dark.addEventListener('change', retone);
    return {
      set: set,
      state: function () { return { heat: heat, hot: hot ? hot.id : null, zoom: view.k, pages: pages.map(function (n) { return { id: n.id, x: Math.round(n.x), y: Math.round(n.y), r: n.r, word: n.word, dim: n.dim }; }), lines: lines.length }; },
      spot: function (id) { var n = by[id], r = cv.getBoundingClientRect(); return n ? { x: r.left + W / 2 + view.x + n.x * view.k, y: r.top + H / 2 + view.y + n.y * view.k } : null; },
      end: function () { if (frame) cancelAnimationFrame(frame); watch.disconnect(); window.removeEventListener('khyal-tone', retone); dark.removeEventListener('change', retone); cv.remove(); }
    };
  }
  window.KhyalGraph = { mount: mount };
})();
