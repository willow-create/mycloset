/* ===== 图片编辑：压缩 + 裁剪/旋转/翻转（纯前端，无依赖） ===== */
(function () {
  'use strict';

  // 关闭图标（直接读全局 ICONS，不依赖 app.js 的 icon()）
  function closeIcon() {
    var s = (window.ICONS && window.ICONS.close) || '';
    return '<span class="ticon">' + s + '</span>';
  }
  // 工具图标（统一从 ICONS 取，保持 4 个按钮视觉一致）
  function tIcon(name) {
    var s = (window.ICONS && window.ICONS[name]) || '';
    return '<span class="ticon">' + s + '</span>';
  }

  function loadImage(source, cb) {
    var img = new Image();
    img.onload = function () { cb(null, img); };
    img.onerror = function () { cb(new Error('图片加载失败')); };
    if (typeof source === 'string') {
      img.src = source;
    } else if (source && (source instanceof Blob || source instanceof File)) {
      var r = new FileReader();
      r.onload = function (e) { img.src = e.target.result; };
      r.onerror = function () { cb(new Error('读取失败')); };
      r.readAsDataURL(source);
    } else {
      cb(new Error('无效的图片来源'));
    }
  }

  // 生成「旋转 + 翻转」后的整图（自然分辨率）
  function buildBase(img, rotation, flipH, flipV) {
    var w = img.naturalWidth, h = img.naturalHeight;
    var swap = (rotation % 180 !== 0);
    var bw = swap ? h : w, bh = swap ? w : h;
    var c = document.createElement('canvas');
    c.width = bw; c.height = bh;
    var ctx = c.getContext('2d');
    ctx.translate(bw / 2, bh / 2);
    ctx.rotate(rotation * Math.PI / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    return c;
  }

  // 压缩：最长边 maxEdge，JPEG 质量 quality（白色底避免透明区域变黑）
  function compress(dataURL, opts, cb) {
    opts = opts || {};
    var maxEdge = opts.maxEdge || 1000;
    var quality = opts.quality || 0.82;
    var img = new Image();
    img.onload = function () {
      var w = img.naturalWidth, h = img.naturalHeight;
      var scale = Math.min(1, maxEdge / Math.max(w, h));
      var ow = Math.max(1, Math.round(w * scale));
      var oh = Math.max(1, Math.round(h * scale));
      var c = document.createElement('canvas');
      c.width = ow; c.height = oh;
      var ctx = c.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, ow, oh);
      ctx.drawImage(img, 0, 0, ow, oh);
      var out = c.toDataURL('image/jpeg', quality);
      // 兜底：仍过大则降质量重试一次
      if (out.length > 1572864 && quality > 0.7) out = c.toDataURL('image/jpeg', 0.7);
      cb(out);
    };
    img.onerror = function () { cb(dataURL); };
    img.src = dataURL;
  }

  function open(source, cb) {
    loadImage(source, function (err, img) {
      if (err) { try { alert(err.message); } catch (e) {} return; }

      var rotation = 0, flipH = false, flipV = false;
      var aspect = 0;   // 0 = 自由；否则 宽/高
      var zoom = 1;     // 裁剪框占整图比例（1 = 整图）
      var base, containScale, dispW, dispH, imgX, imgY, stageW, stageH;
      var crop = { x: 0, y: 0, w: 0, h: 0 };

      var html = '' +
        '<div class="sheet-head"><h3>编辑图片</h3><button class="x" id="ie-x">' + closeIcon() + '</button></div>' +
        '<div class="ie-stage" id="ie-stage"></div>' +
        '<div class="ie-ratios">' +
          '<button class="ie-ratio on" data-ar="0">自由</button>' +
          '<button class="ie-ratio" data-ar="1">1:1</button>' +
          '<button class="ie-ratio" data-ar="0.75">3:4</button>' +
          '<button class="ie-ratio" data-ar="1.3333">4:3</button>' +
        '</div>' +
        '<div class="ie-tools">' +
          '<button class="ie-tool-btn" id="ie-rotl" title="向左旋转" aria-label="向左旋转">' + tIcon('rotate-left') + '</button>' +
          '<button class="ie-tool-btn" id="ie-rotr" title="向右旋转" aria-label="向右旋转">' + tIcon('rotate-right') + '</button>' +
          '<button class="ie-tool-btn" id="ie-fh" title="水平翻转" aria-label="水平翻转">' + tIcon('flip-h') + '</button>' +
          '<button class="ie-tool-btn" id="ie-fv" title="垂直翻转" aria-label="垂直翻转">' + tIcon('flip-v') + '</button>' +
        '</div>' +
        '<div class="ie-zoom"><span>缩放</span><input type="range" id="ie-zoom" min="0.2" max="1" step="0.01" value="1"></div>' +
        '<button class="btn block" id="ie-ok">确定</button>';

      // 独立挂载到 body，避免覆盖正在打开的其他弹窗（如添加衣物）
      var layer = document.createElement('div');
      layer.className = 'overlay ie-layer';
      layer.innerHTML = '<div class="sheet">' + html + '</div>';
      document.body.appendChild(layer);

      function closeLayer() { if (layer && layer.parentNode) layer.parentNode.removeChild(layer); }
      layer.addEventListener('click', function (e) { if (e.target === layer) closeLayer(); });

      var stage = layer.querySelector('#ie-stage');
      var canvas = document.createElement('canvas');
      canvas.className = 'ie-canvas';
      stage.appendChild(canvas);
      var cropBox = document.createElement('div');
      cropBox.className = 'ie-crop';
      cropBox.innerHTML = '<span class="handle"></span>';
      stage.appendChild(cropBox);

      function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

      function render() {
        base = buildBase(img, rotation, flipH, flipV);
        stageW = stage.clientWidth;
        stageH = stage.clientHeight;
        if (!stageW || !stageH) { requestAnimationFrame(render); return; }
        containScale = Math.min(stageW / base.width, stageH / base.height);
        dispW = base.width * containScale;
        dispH = base.height * containScale;
        imgX = (stageW - dispW) / 2;
        imgY = (stageH - dispH) / 2;
        canvas.width = Math.max(1, Math.round(dispW));
        canvas.height = Math.max(1, Math.round(dispH));
        canvas.style.left = imgX + 'px';
        canvas.style.top = imgY + 'px';
        var ctx = canvas.getContext('2d');
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(base, 0, 0, canvas.width, canvas.height);
        applyCrop();
        positionCrop();
      }

      // 依据 zoom / aspect 计算裁剪框（居中于图片）
      function applyCrop() {
        var cw = dispW * zoom;
        var ch = dispH * zoom;
        if (aspect > 0) {
          if (cw / ch > aspect) cw = ch * aspect; else ch = cw / aspect;
        }
        crop.w = cw; crop.h = ch;
        crop.x = imgX + (dispW - cw) / 2;
        crop.y = imgY + (dispH - ch) / 2;
      }

      function positionCrop() {
        cropBox.style.left = crop.x + 'px';
        cropBox.style.top = crop.y + 'px';
        cropBox.style.width = crop.w + 'px';
        cropBox.style.height = crop.h + 'px';
      }

      // —— 拖拽移动裁剪框 ——
      var moving = false, spx = 0, spy = 0, scx = 0, scy = 0;
      cropBox.addEventListener('pointerdown', function (e) {
        if (e.target.classList.contains('handle')) return;
        e.preventDefault();
        moving = true; spx = e.clientX; spy = e.clientY; scx = crop.x; scy = crop.y;
        try { cropBox.setPointerCapture(e.pointerId); } catch (x) {}
      });
      cropBox.addEventListener('pointermove', function (e) {
        if (!moving) return;
        crop.x = clamp(scx + (e.clientX - spx), imgX, imgX + dispW - crop.w);
        crop.y = clamp(scy + (e.clientY - spy), imgY, imgY + dispH - crop.h);
        positionCrop();
      });
      function endMove(e) { moving = false; try { cropBox.releasePointerCapture(e.pointerId); } catch (x) {} }
      cropBox.addEventListener('pointerup', endMove);
      cropBox.addEventListener('pointercancel', endMove);

      // —— 右下角手柄缩放 ——
      var handle = cropBox.querySelector('.handle');
      var resizing = false, rpx = 0, rpy = 0, rsw = 0, rsh = 0;
      handle.addEventListener('pointerdown', function (e) {
        e.preventDefault(); e.stopPropagation();
        resizing = true; rpx = e.clientX; rpy = e.clientY; rsw = crop.w; rsh = crop.h;
        try { handle.setPointerCapture(e.pointerId); } catch (x) {}
      });
      handle.addEventListener('pointermove', function (e) {
        if (!resizing) return;
        var nw = clamp(rsw + (e.clientX - rpx), 24, imgX + dispW - crop.x);
        var nh = (aspect > 0) ? nw / aspect : clamp(rsh + (e.clientY - rpy), 24, imgY + dispH - crop.y);
        nh = clamp(nh, 24, imgY + dispH - crop.y);
        crop.w = nw; crop.h = nh;
        positionCrop();
      });
      function endResize(e) { resizing = false; try { handle.releasePointerCapture(e.pointerId); } catch (x) {} }
      handle.addEventListener('pointerup', endResize);
      handle.addEventListener('pointercancel', endResize);

      // —— 比例预设 ——
      layer.querySelectorAll('.ie-ratio').forEach(function (b) {
        b.addEventListener('click', function () {
          layer.querySelectorAll('.ie-ratio').forEach(function (x) { x.classList.remove('on'); });
          b.classList.add('on');
          aspect = parseFloat(b.getAttribute('data-ar')) || 0;
          applyCrop(); positionCrop();
        });
      });

      // —— 缩放滑块 ——
      var zoomEl = layer.querySelector('#ie-zoom');
      zoomEl.addEventListener('input', function () {
        zoom = parseFloat(zoomEl.value) || 1;
        applyCrop(); positionCrop();
      });

      // —— 旋转 / 翻转 ——
      layer.querySelector('#ie-rotl').addEventListener('click', function () { rotation = (rotation + 270) % 360; render(); });
      layer.querySelector('#ie-rotr').addEventListener('click', function () { rotation = (rotation + 90) % 360; render(); });
      layer.querySelector('#ie-fh').addEventListener('click', function () { flipH = !flipH; render(); });
      layer.querySelector('#ie-fv').addEventListener('click', function () { flipV = !flipV; render(); });

      layer.querySelector('#ie-x').addEventListener('click', closeLayer);
      layer.querySelector('#ie-ok').addEventListener('click', function () {
        var sx = clamp((crop.x - imgX) / containScale, 0, base.width);
        var sy = clamp((crop.y - imgY) / containScale, 0, base.height);
        var sw = clamp(crop.w / containScale, 1, base.width - sx);
        var sh = clamp(crop.h / containScale, 1, base.height - sy);
        var oc = document.createElement('canvas');
        oc.width = Math.max(1, Math.round(sw));
        oc.height = Math.max(1, Math.round(sh));
        oc.getContext('2d').drawImage(base, sx, sy, sw, sh, 0, 0, oc.width, oc.height);
        compress(oc.toDataURL('image/png'), { maxEdge: 1000, quality: 0.82 }, function (out) {
          closeLayer();
          cb(out);
        });
      });

      requestAnimationFrame(render);
    });
  }

  window.ImageEditor = { open: open, compress: compress };
})();
