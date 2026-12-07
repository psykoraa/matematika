/* Řezy těles — společný kód stránek (tělesa, konstrukce, promítání, ovládání). */
(function(){
  'use strict';

  /* =====================================================================
     VEKTOROVÉ POMŮCKY
     ===================================================================== */
  function add(a,b){ return [a[0]+b[0], a[1]+b[1], a[2]+b[2]]; }
  function sub(a,b){ return [a[0]-b[0], a[1]-b[1], a[2]-b[2]]; }
  function mul(a,k){ return [a[0]*k, a[1]*k, a[2]*k]; }
  function dot(a,b){ return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]; }
  function cross(a,b){ return [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]]; }
  function lerp(a,b,t){ return add(a, mul(sub(b,a), t)); }
  function norm(a){ var l = Math.sqrt(dot(a,a)); return mul(a, 1/l); }

  // průsečík dvou (komplanárních) přímek p1p2 a q1q2
  function meet(p1,p2,q1,q2){
    var d1 = sub(p2,p1), d2 = sub(q2,q1), n = cross(d1,d2);
    var t = dot(cross(sub(q1,p1), d2), n) / dot(n,n);
    return lerp(p1,p2,t);
  }

  var OBL_K = 0.5 * Math.SQRT1_2;   // volné rovnoběžné promítání: q = 1/2, ω = 45°

  /* =====================================================================
     TĚLESA (hrana podstavy = 1, což na papíře odpovídá 4 cm)
     ===================================================================== */
  // kolmý hranol nad mnohoúhelníkem base (n vrcholů): dolní podstava = prvních n písmen,
  // horní podstava = dalších n písmen (ABCD/EFGH, ABC/DEF, …)
  function prism(base, h, names){
    var n = base.length, V = {}, faces = [], bot = [], top = [];
    names = names || 'ABCDEFGHIJKL'.slice(0, 2*n);
    for(var i = 0; i < n; i++){
      V[names[i]] = [base[i][0], base[i][1], 0];
      V[names[n+i]] = [base[i][0], base[i][1], h];
      bot.push(names[i]); top.push(names[n+i]);
    }
    for(i = 0; i < n; i++){
      var j = (i+1) % n;
      faces.push([names[i], names[j], names[n+j], names[n+i]]);
    }
    faces.push(bot, top);
    return {V:V, faces:faces};
  }
  function cube(){ return prism([[0,0],[1,0],[1,1],[0,1]], 1); }
  // pravidelný čtyřboký jehlan s hranou podstavy 1 a výškou h
  function pyramid(h){
    return apexPyramid([[0,0],[1,0],[1,1],[0,1]], [0.5,0.5,h]);
  }
  // obecný jehlan: podstava v rovině z = 0 (vrcholy A, B, C, …), vrchol V
  function apexPyramid(base, apex){
    var V = {}, names = 'ABCDEFGH'.slice(0, base.length).split(''), faces = [];
    names.forEach(function(nm, i){ V[nm] = [base[i][0], base[i][1], 0]; });
    V.V = apex.slice();
    faces.push(names.slice());
    names.forEach(function(nm, i){ faces.push([nm, names[(i+1) % names.length], 'V']); });
    return {V:V, faces:faces};
  }

  /* =====================================================================
     STAVEBNICE ÚLOHY
     Body se zadávají jménem, prvky konstrukce patří ke krokům 0, 1, 2, …
     kind: 'given' (zadaná úsečka/polopřímka), 'proj' (promítací přímka),
           'aux' (pomocná přímka), 'side' (strana řezu), 'point', 'fill'
     role bodu: 'given', 'sec' (vrchol řezu), 'aux' (pomocný bod)
     ===================================================================== */
  function Task(solid){
    this.V = solid.V;
    this.P = {};
    for(var k in solid.V) this.P[k] = solid.V[k].slice();
    this.faces = solid.faces;
    this.els = [];
    this.nudge = {};
  }
  Task.prototype.pt = function(name, p){ this.P[name] = p; return p; };
  Task.prototype.mid = function(a, b){ return lerp(this.P[a], this.P[b], 0.5); };
  Task.prototype.at = function(a, b, t){ return lerp(this.P[a], this.P[b], t); };
  // průsečík přímek ab a cd
  Task.prototype.x = function(a, b, c, d){ var P = this.P; return meet(P[a], P[b], P[c], P[d]); };
  // průsečík rovnoběžky vedené bodem p se směrem ab a přímky cd
  Task.prototype.px = function(p, a, b, c, d){
    var P = this.P; return meet(P[p], add(P[p], sub(P[b], P[a])), P[c], P[d]);
  };
  Task.prototype.point = function(s, name, role){ this.els.push({step:s, kind:'point', name:name, role:role}); };
  Task.prototype.line = function(s, a, b, t0, t1){
    var P = this.P;
    this.els.push({step:s, kind:'aux', seg:[lerp(P[a], P[b], t0), lerp(P[a], P[b], t1)]});
  };
  Task.prototype.seg = function(s, a, b, kind){ this.els.push({step:s, kind:kind, seg:[this.P[a], this.P[b]]}); };
  Task.prototype.side = function(s, a, b){ this.seg(s, a, b, 'side'); };
  // jen popisek (např. přímky) v místě bodu name
  Task.prototype.tag = function(s, name){ this.els.push({step:s, kind:'tag', name:name}); };
  Task.prototype.fill = function(s, names){
    var P = this.P; this.els.push({step:s, kind:'fill', poly:names.map(function(n){ return P[n]; })});
  };

  /* =====================================================================
     SPUŠTĚNÍ STRÁNKY S DANÝMI ÚLOHAMI
     ===================================================================== */
  function start(TASKS){
    /* =====================================================================
       PŘÍPRAVA ÚLOH: hrany, roviny stěn, kontrola výpočtů
       ===================================================================== */
    TASKS.forEach(function(t){
      var names = Object.keys(t.V);
      var c = [0,0,0];
      names.forEach(function(n){ c = add(c, t.V[n]); });
      t.centroid = mul(c, 1/names.length);
      var seen = {};
      t.edges = [];
      t.planes = t.faces.map(function(f){
        for(var i = 0; i < f.length; i++){
          var a = f[i], b = f[(i+1) % f.length], key = [a,b].sort().join('');
          if(!seen[key]){ seen[key] = 1; t.edges.push([a,b]); }
        }
        var p0 = t.V[f[0]], n = norm(cross(sub(t.V[f[1]], p0), sub(t.V[f[2]], p0)));
        if(dot(n, sub(p0, t.centroid)) < 0) n = mul(n, -1);
        return {n:n, d:dot(n, p0), face:f};
      });
      // pro 3D: střed a poloměr kreslené oblasti
      var pts = names.map(function(n){ return t.V[n]; });
      t.els.forEach(function(e){ (e.seg || e.poly || [t.P[e.name]]).forEach(function(p){ pts.push(p); }); });
      var lo = pts[0].slice(), hi = pts[0].slice();
      pts.forEach(function(p){ for(var i = 0; i < 3; i++){ lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } });
      t.center = mul(add(lo, hi), 0.5);
      t.radius = 0;
      pts.forEach(function(p){ var q = sub(p, t.center); t.radius = Math.max(t.radius, Math.sqrt(dot(q,q))); });

      // kontrola: vrcholy řezu leží v rovině zadaných bodů a na svých hranách
      var bad = [];
      var pl = t.check.plane.map(function(n){ return t.P[n]; });
      var pn = cross(sub(pl[1], pl[0]), sub(pl[2], pl[0])), pd = dot(pn, pl[0]);
      t.check.poly.forEach(function(n){
        if(Math.abs(dot(pn, t.P[n]) - pd) > 1e-9) bad.push(n + ' mimo rovinu');
      });
      Object.keys(t.check.on).forEach(function(n){
        var e = t.check.on[n], a = t.V[e[0]], b = t.V[e[1]], d = sub(b,a);
        var s = dot(sub(t.P[n], a), d) / dot(d,d);
        var off = sub(t.P[n], lerp(a,b,s));
        if(s < -1e-9 || s > 1 + 1e-9 || Math.sqrt(dot(off,off)) > 1e-9) bad.push(n + ' není na hraně ' + e);
      });
      t.bad = bad;
      if(bad.length) console.error('Řezy těles, úloha ' + t.id + ':', bad);
    });

    /* =====================================================================
       PROMÍTÁNÍ A VIDITELNOST
       ===================================================================== */
    var paperView = {
      proj: function(p){ return [p[0] + OBL_K*p[1], p[2] + OBL_K*p[1]]; },
      toViewer: norm([OBL_K, -1, OBL_K])
    };

    var DEFAULT_AZ = 0.42, DEFAULT_EL = 0.36;
    var cam = {az:DEFAULT_AZ, el:DEFAULT_EL};
    var task = TASKS[0];
    function spaceView(){
      var ca = Math.cos(cam.az), sa = Math.sin(cam.az), ce = Math.cos(cam.el), se = Math.sin(cam.el);
      var v = [sa*ce, -ca*ce, se];
      var r = [ca, sa, 0];
      var u = cross(v, r);
      var C = task.center;
      return {
        proj: function(p){ var q = sub(p, C); return [dot(q,r), dot(q,u)]; },
        toViewer: v
      };
    }

    // je bod p zakrytý tělesem při pohledu ve směru -v ? (průchod paprsku konvexním tělesem)
    function hidden(p, v){
      var o = add(p, mul(v, 1e-6));
      var tmin = 1e-9, tmax = Infinity;
      for(var i = 0; i < task.planes.length; i++){
        var pl = task.planes[i];
        var den = dot(pl.n, v), num = pl.d - dot(pl.n, o);
        if(Math.abs(den) < 1e-12){
          if(num <= 1e-9) return false;
        }else if(den > 0){
          tmax = Math.min(tmax, num/den);
        }else{
          tmin = Math.max(tmin, num/den);
        }
      }
      return tmax - tmin > 1e-7;
    }

    /* =====================================================================
       KRESLENÍ DO SVG
       ===================================================================== */
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.getElementById('svg');
    var figure = document.getElementById('figure');
    var SCALE = 300;   // px na jednotku (hranu podstavy)

    function el(name, attrs, parent){
      var e = document.createElementNS(NS, name);
      for(var k in attrs) e.setAttribute(k, attrs[k]);
      (parent || svg).appendChild(e);
      return e;
    }
    function fmt(n){ return (Math.round(n*100)/100).toString(); }

    var mode = 'paper';
    var step = 0;
    var vbSide = 600;
    // velikost písma popisků: na úzkém displeji alespoň 13 px
    function labelSize(){
      var w = svg.clientWidth || 600;
      return Math.max(19, 13 * vbSide / w);
    }

    function scr(view, p){ var q = view.proj(p); return [q[0]*SCALE, -q[1]*SCALE]; }

    function splitVisibility(view, a, b, n){
      var runs = [], cur = null;
      for(var i = 0; i < n; i++){
        var t0 = i/n, t1 = (i+1)/n;
        var h = hidden(lerp(a,b,(t0+t1)/2), view.toViewer);
        if(cur && cur.h === h){ cur.t1 = t1; }
        else{ cur = {h:h, t0:t0, t1:t1}; runs.push(cur); }
      }
      return runs.map(function(r){ return {h:r.h, a:lerp(a,b,r.t0), b:lerp(a,b,r.t1)}; });
    }

    function drawLine(view, a, b, style, n, g){
      splitVisibility(view, a, b, n).forEach(function(run){
        var p = scr(view, run.a), q = scr(view, run.b);
        if(style.halo){
          el('line', {x1:fmt(p[0]), y1:fmt(p[1]), x2:fmt(q[0]), y2:fmt(q[1]),
            stroke:style.halo, 'stroke-width':style.w + 7, 'stroke-linecap':'round', 'stroke-opacity':0.22}, g);
        }
        var attrs = {x1:fmt(p[0]), y1:fmt(p[1]), x2:fmt(q[0]), y2:fmt(q[1]),
          stroke:style.c, 'stroke-width':style.w, 'stroke-linecap':'round'};
        if(style.always) attrs['stroke-dasharray'] = style.always;
        else if(run.h) attrs['stroke-dasharray'] = style.dash || '7 6';
        el('line', attrs, g);
      });
    }

    function polyPath(view, pts){
      return pts.map(function(p, i){ var s = scr(view, p); return (i ? 'L' : 'M') + fmt(s[0]) + ' ' + fmt(s[1]); }).join(' ') + ' Z';
    }

    function labelPos(view, name){
      var s = scr(view, task.P[name]);
      var nudge = (mode === 'paper') && task.nudge[name];
      if(nudge) return [s[0] + nudge[0], s[1] + nudge[1]];
      var c = scr(view, task.centroid);
      var d = [s[0]-c[0], s[1]-c[1]], l = Math.hypot(d[0], d[1]) || 1;
      var r = name.indexOf('_') >= 0 ? 24 : 17;
      return [s[0] + d[0]/l*r, s[1] + d[1]/l*r];
    }
    // popisek s dolním indexem (S_AB) a čárkou (K')
    function drawLabel(view, name, cls, g){
      var pos = labelPos(view, name);
      var size = labelSize();
      var t = el('text', {x:fmt(pos[0]), y:fmt(pos[1]), class:'lbl ' + (cls||''),
        'text-anchor':'middle', 'dominant-baseline':'central', 'font-size':fmt(size)}, g);
      var parts = name.split('_');
      t.appendChild(document.createTextNode(parts[0].replace("'", '\u2032')));
      if(parts[1]){
        var ts = el('tspan', {'font-size':fmt(size*0.68), dy:fmt(size*0.28)}, t);
        ts.textContent = parts[1];
      }
    }

    function setViewBox(view){
      if(mode === 'space'){
        var R = (task.radius * 1.08 + 0.12) * SCALE;
        vbSide = 2*R;
        svg.setAttribute('viewBox', [-R, -R, 2*R, 2*R].map(fmt).join(' '));
        return;
      }
      var xs = [], ys = [];
      task.els.forEach(function(e){
        (e.seg || e.poly || [task.P[e.name]]).forEach(function(p){ var s = scr(view, p); xs.push(s[0]); ys.push(s[1]); });
      });
      Object.keys(task.V).forEach(function(k){ var s = scr(view, task.V[k]); xs.push(s[0]); ys.push(s[1]); });
      var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs);
      var y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
      var side = Math.max(x1 - x0, y1 - y0) + 100;
      var cx = (x0 + x1)/2, cy = (y0 + y1)/2;
      vbSide = side;
      svg.setAttribute('viewBox', [cx - side/2, cy - side/2, side, side].map(fmt).join(' '));
    }

    function render(){
      while(svg.firstChild) svg.removeChild(svg.firstChild);
      var paper = (mode === 'paper');
      var view = paper ? paperView : spaceView();
      var LAST = task.steps.length - 1;
      setViewBox(view);

      var C = { edge: paper ? '#2c3136' : '#212b34', aux:'#5d6b76', side:'#c9581f', hi:'#1e6f66' };

      var defs = el('defs', {});
      var pat = el('pattern', {id:'hatch', width:9, height:9, patternUnits:'userSpaceOnUse', patternTransform:'rotate(35)'}, defs);
      el('line', {x1:0, y1:0, x2:0, y2:9, stroke:'#c9581f', 'stroke-width':1.3, 'stroke-opacity':0.55}, pat);

      var gFaces = el('g', {}), gFill = el('g', {}), gFront = el('g', {});
      var gLines = el('g', {}), gPts = el('g', {}), gLbl = el('g', {});

      // 3D: průsvitné stěny (zadní pod řezem, přední nad ním)
      if(!paper){
        task.planes.forEach(function(pl){
          var pts = pl.face.map(function(k){ return task.V[k]; });
          var facing = dot(pl.n, view.toViewer);
          var shade = Math.round(225 + 25*Math.max(0, dot(pl.n, norm([0.3,-0.5,0.8]))));
          el('path', {d:polyPath(view, pts), fill:'rgb(' + shade + ',' + (shade-6) + ',' + (shade-20) + ')',
            'fill-opacity': facing > 0 ? 0.28 : 0.55, stroke:'none'}, facing > 0 ? gFront : gFaces);
        });
      }

      task.edges.forEach(function(e){
        drawLine(view, task.V[e[0]], task.V[e[1]], {c:C.edge, w:paper ? 1.7 : 2, dash:'7 6'}, 1, gLines);
      });

      task.els.forEach(function(e){
        if(e.step > step) return;
        var isNew = (e.step === step && step > 0 && step < LAST);
        if(e.kind === 'fill'){
          el('path', {d:polyPath(view, e.poly), fill: paper ? 'url(#hatch)' : '#c9581f',
            'fill-opacity': paper ? 1 : 0.38, stroke:'none'}, gFill);
          if(paper) el('path', {d:polyPath(view, e.poly), fill:'#c9581f', 'fill-opacity':0.08, stroke:'none'}, gFill);
        }else if(e.kind === 'aux' || e.kind === 'given'){
          drawLine(view, e.seg[0], e.seg[1], {c: isNew ? C.hi : C.aux, w: isNew ? 1.6 : 1.05, dash:'4 5'}, 80, gLines);
        }else if(e.kind === 'proj'){
          drawLine(view, e.seg[0], e.seg[1], {c: isNew ? C.hi : C.aux, w: isNew ? 1.4 : 1, always:'2 4'}, 1, gLines);
        }else if(e.kind === 'side'){
          drawLine(view, e.seg[0], e.seg[1], {c:C.side, w:3.2, dash:'8 6', halo: isNew ? C.hi : null}, 80, gLines);
        }else if(e.kind === 'tag'){
          drawLabel(view, e.name, isNew ? 'hi' : 'aux', gLbl);
        }else if(e.kind === 'point'){
          var s = scr(view, task.P[e.name]);
          var hi = isNew || (step === 0 && e.step === 0 && e.role === 'given');
          var col = hi ? C.hi : (e.role === 'sec' ? C.side : (e.role === 'aux' ? C.aux : C.edge));
          if(hi) el('circle', {cx:fmt(s[0]), cy:fmt(s[1]), r:9, fill:C.hi, 'fill-opacity':0.18}, gPts);
          el('circle', {cx:fmt(s[0]), cy:fmt(s[1]), r: e.role === 'aux' ? 3 : 3.6,
            fill:col, stroke: paper ? '#fff' : '#fbf7ee', 'stroke-width':1.2}, gPts);
          drawLabel(view, e.name, hi ? 'hi' : (e.role === 'sec' ? 'sec' : (e.role === 'aux' ? 'aux' : '')), gLbl);
        }
      });

      Object.keys(task.V).forEach(function(k){ drawLabel(view, k, '', gLbl); });
    }

    /* =====================================================================
       ÚLOHA, KROKY, ZÁPIS
       ===================================================================== */
    var stepsEl = document.getElementById('steps');
    var zapisEl = document.getElementById('zapis');
    var zadaniEl = document.getElementById('zadani');
    var zadaniNoteEl = document.getElementById('zadani-note');
    var btnPrev = document.getElementById('btn-prev');
    var btnNext = document.getElementById('btn-next');
    var counter = document.getElementById('counter');

    function typeset(node){
      if(window.renderMathInElement){
        renderMathInElement(node, {
          delimiters: [{left:'\\(', right:'\\)', display:false}, {left:'\\[', right:'\\]', display:true}]
        });
      }
    }

    function chipLabel(id){ return id.replace(/^(\d)([a-z])$/, '$1 $2)'); }

    function loadTask(t){
      task = t;
      zadaniEl.innerHTML = '<b>' + chipLabel(t.id) + '.</b> ' + t.zadani;
      zadaniNoteEl.innerHTML = t.zadaniNote || '';
      zadaniNoteEl.hidden = !t.zadaniNote;
      stepsEl.innerHTML = '';
      t.steps.forEach(function(s, i){
        var li = document.createElement('li');
        li.className = 'step';
        li.innerHTML = '<span class="step-connector" aria-hidden="true"></span>' +
          '<button class="step-head" type="button" aria-expanded="false">' +
          '<span class="step-num">' + (i+1) + '</span><span class="step-title"></span>' +
          '<span class="step-chevron" aria-hidden="true">▸</span></button>' +
          '<div class="step-body" hidden>' + s.html + '</div>';
        li.querySelector('.step-head').addEventListener('click', function(){ go(i); });
        stepsEl.appendChild(li);
      });
      zapisEl.innerHTML = '';
      t.zapis.forEach(function(z){
        var li = document.createElement('li');
        li.dataset.step = z[0];
        li.innerHTML = '<span>\\(' + z[1] + '\\)</span>' + (z[2] ? '<span class="zapis-note">' + z[2] + '</span>' : '');
        zapisEl.appendChild(li);
      });
      typeset(zadaniEl); typeset(zadaniNoteEl); typeset(stepsEl); typeset(zapisEl);
      document.getElementById('drag-hint').textContent = 'Táhnutím myší (prstem) ' + (t.solidName === 'krychle' ? 'krychli' : t.solidName) + ' otočíte';
      svg.setAttribute('aria-label', 'Obrázek: ' + t.solidName + ' s konstrukcí řezu');
      Array.prototype.forEach.call(document.querySelectorAll('#task-row .chip'), function(b){
        var on = b.dataset.id === t.id;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      cam.az = DEFAULT_AZ; cam.el = DEFAULT_EL;
      go(0);
    }

    function updateSteps(){
      var LAST = task.steps.length - 1;
      Array.prototype.forEach.call(stepsEl.children, function(li, i){
        li.classList.toggle('done', i < step);
        li.classList.toggle('open', i === step);
        li.classList.toggle('locked', i > step);
        li.querySelector('.step-body').hidden = (i !== step);
        li.querySelector('.step-head').setAttribute('aria-expanded', i === step ? 'true' : 'false');
        li.querySelector('.step-title').textContent = (i > step) ? 'Krok ' + (i+1) + ' — zatím skrytý' : task.steps[i].title;
      });
      Array.prototype.forEach.call(zapisEl.children, function(li){
        var k = +li.dataset.step;
        li.hidden = (k > step);
        li.classList.toggle('now', k === step);
      });
      document.getElementById('zapis-empty').hidden = Array.prototype.some.call(zapisEl.children, function(li){ return !li.hidden; });
      btnPrev.disabled = (step === 0);
      btnNext.disabled = (step === LAST);
      counter.textContent = 'krok ' + (step+1) + ' / ' + task.steps.length;
    }

    function go(i){
      step = Math.max(0, Math.min(task.steps.length - 1, i));
      updateSteps();
      render();
    }

    btnPrev.addEventListener('click', function(){ go(step - 1); });
    btnNext.addEventListener('click', function(){ go(step + 1); });
    document.getElementById('btn-all').addEventListener('click', function(){ go(task.steps.length - 1); });
    document.getElementById('btn-restart').addEventListener('click', function(){ go(0); });
    document.addEventListener('keydown', function(e){
      if(e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
      if(e.key === 'ArrowRight'){ go(step + 1); e.preventDefault(); }
      if(e.key === 'ArrowLeft'){ go(step - 1); e.preventDefault(); }
    });

    // výběr úlohy
    var taskRow = document.getElementById('task-row');
    TASKS.forEach(function(t){
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.dataset.id = t.id;
      b.textContent = chipLabel(t.id);
      b.addEventListener('click', function(){
        if(task === t) return;
        try{ history.replaceState(null, '', '?uloha=' + t.id); }catch(err){}
        loadTask(t);
      });
      taskRow.appendChild(b);
    });

    // přepínání zobrazení
    var tabPaper = document.getElementById('tab-paper');
    var tabSpace = document.getElementById('tab-space');
    var btnReset = document.getElementById('btn-reset');
    var dragHint = document.getElementById('drag-hint');
    function setMode(m){
      mode = m;
      tabPaper.classList.toggle('on', m === 'paper');
      tabSpace.classList.toggle('on', m === 'space');
      tabPaper.setAttribute('aria-selected', m === 'paper');
      tabSpace.setAttribute('aria-selected', m === 'space');
      figure.className = 'figure ' + m;
      btnReset.hidden = (m !== 'space');
      dragHint.hidden = (m !== 'space');
      render();
    }
    tabPaper.addEventListener('click', function(){ setMode('paper'); });
    tabSpace.addEventListener('click', function(){ setMode('space'); });
    btnReset.addEventListener('click', function(){ cam.az = DEFAULT_AZ; cam.el = DEFAULT_EL; render(); });

    // otáčení 3D modelu tažením
    var drag = null;
    figure.addEventListener('pointerdown', function(e){
      if(mode !== 'space' || e.target === btnReset) return;
      e.preventDefault();
      drag = {x:e.clientX, y:e.clientY, az:cam.az, el:cam.el};
      figure.setPointerCapture(e.pointerId);
      figure.classList.add('dragging');
    });
    figure.addEventListener('pointermove', function(e){
      if(!drag) return;
      var k = 1.2 * Math.PI / figure.clientWidth;
      cam.az = drag.az - (e.clientX - drag.x) * k;
      cam.el = Math.max(-1.45, Math.min(1.45, drag.el + (e.clientY - drag.y) * k));
      render();
    });
    function endDrag(){ drag = null; figure.classList.remove('dragging'); }
    figure.addEventListener('pointerup', endDrag);
    figure.addEventListener('pointercancel', endDrag);

    window.addEventListener('resize', function(){ render(); });

    var m = /[?&]uloha=([0-9a-z]+)/.exec(window.location.search);
    var start = TASKS.filter(function(t){ return m && t.id === m[1]; })[0] || TASKS[0];
    loadTask(start);

    window.__rezy = {
      TASKS:TASKS, hidden:hidden, go:go, setMode:setMode, cam:cam,
      load:function(id){ loadTask(TASKS.filter(function(t){ return t.id === id; })[0]); }
    };
  }

  window.Rezy = {
    add:add, sub:sub, mul:mul, dot:dot, cross:cross, lerp:lerp, norm:norm, meet:meet, OBL_K:OBL_K,
    prism:prism, cube:cube, pyramid:pyramid, apexPyramid:apexPyramid, Task:Task, start:start
  };
})();
