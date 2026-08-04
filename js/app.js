/* ===== 应用主逻辑：路由 + 页面 + 弹窗 ===== */
(function () {
  'use strict';

  var app = document.getElementById('app');
  var modalRoot = document.getElementById('modal-root');
  var closetFilter = 'all';
  var closetSub = null; // 二级分类筛选（null = 全部）
  var closetSearch = ''; // 我的衣橱关键词搜索
  var outfitStyle = null; // 穿搭方案风格筛选（null = 全部）

  /* ---------- 通用 UI ---------- */
  function go(hash) { location.hash = hash; }

  // 渲染 TDesign 图标（SVG 已内联，见 js/icons.js）
  function icon(name, cls) {
    var svg = (window.ICONS && window.ICONS[name]) || '';
    return '<span class="ticon' + (cls ? ' ' + cls : '') + '">' + svg + '</span>';
  }

  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  // 字节数 → 友好显示（B / KB / MB）
  function fmtBytes(b) {
    b = Number(b) || 0;
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / 1024 / 1024).toFixed(2) + ' MB';
  }
  // data URL → 估算字节数（按 base64 部分长度 × 3/4）
  function dataUrlBytes(s) {
    if (typeof s !== 'string') return 0;
    var i = s.indexOf(',');
    var b64 = i >= 0 ? s.slice(i + 1) : s;
    return Math.floor(b64.length * 3 / 4);
  }

  function openModal(html) {
    modalRoot.innerHTML = '<div class="overlay"><div class="sheet">' + html + '</div></div>';
    modalRoot.querySelector('.overlay').addEventListener('click', function (e) {
      if (e.target.classList.contains('overlay')) closeModal();
    });
  }
  function closeModal() { modalRoot.innerHTML = ''; }

  // 图片读取统一走 ImageEditor.open（js/image-editor.js），提供压缩 + 裁剪/旋转。

  function thumb(id, cls) {
    var it = Store.getItem(id);
    if (it && it.image) return '<img class="' + (cls || 'tl-thumb') + '" src="' + it.image + '" alt="">';
    return '<div class="' + (cls || 'tl-thumb') + ' empty">无</div>';
  }

  // 可点击进入单品详情的缩略图（用于穿搭列表）
  function linkedThumb(id) {
    var it = Store.getItem(id);
    if (!it) return '';
    var inner = it.image ? '<img class="tl-thumb" src="' + it.image + '" alt="">' : '<div class="tl-thumb empty">无</div>';
    return '<a href="#/item/' + it.id + '" class="dy-thumb-link">' + inner + '</a>';
  }

  // 分类 / 二级分类对应的尺码字段（详情页编辑用）
  // 关键尺码由「一级分类 + 二级分类」共同决定：包包含长 / 宽 / 高
  function sizeFieldsFor(cat, sub) {
    if (cat === 'top') return [{ k: 'bust', l: '胸围 (cm)' }, { k: 'length', l: '衣长 (cm)' }, { k: 'shoulder', l: '肩宽 (cm)' }, { k: 'sleeve', l: '袖长 (cm)' }];
    if (cat === 'bottom') return [{ k: 'waist', l: '腰围 (cm)' }, { k: 'hip', l: '臀围 (cm)' }, { k: 'pantsLength', l: '裤长 (cm)' }, { k: 'thigh', l: '大腿围 (cm)' }];
    if (cat === 'shoes') return [{ k: 'shoeSize', l: '尺码' }, { k: 'innerLength', l: '内长 (cm)' }];
    if (cat === 'other' && sub === '包包') return [{ k: 'bagLen', l: '长 (cm)' }, { k: 'bagWidth', l: '宽 (cm)' }, { k: 'bagHeight', l: '高 (cm)' }];
    return [];
  }

  // 二级分类下拉选项
  function subOptions(cat, sel) {
    var preset = Util.SUBCATS[cat] || [];
    var used = [];
    Store.getItems().forEach(function (i) {
      if (i.category === cat && i.subcategory && used.indexOf(i.subcategory) < 0) used.push(i.subcategory);
    });
    var all = preset.concat(used).filter(function (v, k, arr) { return arr.indexOf(v) === k; });
    return '<option value="">选择二级分类</option>' + all.map(function (s) {
      return '<option value="' + s + '"' + (sel === s ? ' selected' : '') + '>' + s + '</option>';
    }).join('') + '<option value="__custom__"' + (sel === '__custom__' ? ' selected' : '') + '>自定义…</option>';
  }

  // 二级分类字段块（含自定义输入）
  function subWrap(cat) {
    return '<div class="field"><label>二级分类</label>' +
      '<select id="ai-sub" style="width:100%">' + subOptions(cat) + '</select>' +
      '<input id="ai-sub-custom" placeholder="输入自定义分类，如：卫衣、连衣裙" ' +
      'style="display:none;margin-top:8px;width:100%"></div>';
  }

  // 绑定「自定义…」联动显隐；afterChange 在二级分类变化后回调（用于重算尺码区）
  function bindSubToggle(afterChange) {
    var sel = modalRoot.querySelector('#ai-sub');
    if (!sel) return;
    var custom = modalRoot.querySelector('#ai-sub-custom');
    sel.addEventListener('change', function () {
      if (this.value === '__custom__') { custom.style.display = 'block'; custom.focus(); }
      else custom.style.display = 'none';
      if (afterChange) afterChange();
    });
    if (custom) custom.addEventListener('change', function () { if (afterChange) afterChange(); });
  }

  // 尺码对比表定义：每个表通过 match 谓词筛选适用的衣物
  // 除按一级分类外，还支持「其他 · 包包」这类二级分类维度扩展
  var SIZE_TABLES = {
    top: {
      label: '上衣',
      match: function (i) { return i.category === 'top'; },
      cols: [
        { k: 'bust', l: '胸围' },
        { k: 'length', l: '衣长' },
        { k: 'shoulder', l: '肩宽' },
        { k: 'sleeve', l: '袖长' }
      ]
    },
    bottom: {
      label: '下装',
      match: function (i) { return i.category === 'bottom'; },
      cols: [
        { k: 'waist', l: '腰围' },
        { k: 'hip', l: '臀围' },
        { k: 'pantsLength', l: '裤长' },
        { k: 'thigh', l: '大腿围' }
      ]
    },
    shoes: {
      label: '鞋子',
      match: function (i) { return i.category === 'shoes'; },
      cols: [
        { k: 'shoeSize', l: '尺码' },
        { k: 'innerLength', l: '内长' }
      ]
    },
    bag: {
      label: '包包',
      match: function (i) { return i.category === 'other' && i.subcategory === '包包'; },
      cols: [
        { k: 'bagLen', l: '长' },
        { k: 'bagWidth', l: '宽' },
        { k: 'bagHeight', l: '高' }
      ]
    }
  };

  /* ---------- 底部导航 ---------- */
  var TABS = [
    { route: '#/closet', icon: 'shop', label: '我的衣橱' },
    { route: '#/outfits', icon: 'calendar', label: '穿搭方案' },
    { route: '#/stats', icon: 'chart', label: '衣橱分析' }
  ];

  function renderTabbar() {
    var bar = document.getElementById('tabbar');
    if (!bar) {
      bar = document.createElement('nav');
      bar.id = 'tabbar';
      bar.className = 'tabbar';
      document.body.appendChild(bar);
    }
  }

  function updateTabbar(route) {
    var active = '#/closet';
    if (route.indexOf('#/outfits') === 0) active = '#/outfits';
    else if (route.indexOf('#/stats') === 0) active = '#/stats';
    else if (route.indexOf('#/closet') === 0 || route === '#/' || route === '#/sizes' || route.indexOf('#/item/') === 0) active = '#/closet';
    var html = TABS.map(function (t) {
      var on = t.route === active ? ' active' : '';
      return '<a href="' + t.route + '" class="' + on.trim() + '"><span class="ti">' + icon(t.icon) + '</span>' + t.label + '</a>';
    }).join('');
    document.getElementById('tabbar').innerHTML = html;
  }

  /* ---------- 记录穿搭弹窗（分步选择，支持新建 / 预选 / 编辑） ---------- */
  // opts: { editId } 或 { presetCat, presetId }
  function openRecordModal(opts) {
    opts = opts || {};
    var cats = ['top', 'bottom', 'shoes', 'other'];
    var labels = { top: '上衣', bottom: '下装', shoes: '鞋子', other: '其他' };
    var sel = { topId: null, bottomId: null, shoesId: null, otherId: null, style: null };
    var step = 0;
    var isEdit = !!opts.editId;

    if (isEdit) {
      var rec0 = Store.getRecord(opts.editId);
      if (rec0) {
        sel.topId = rec0.topId; sel.bottomId = rec0.bottomId; sel.shoesId = rec0.shoesId; sel.otherId = rec0.otherId;
        sel.style = rec0.style || null;
      }
    } else if (opts.presetCat && opts.presetId) {
      sel[opts.presetCat + 'Id'] = opts.presetId;
      step = cats.indexOf(opts.presetCat);
    }

    function render() {
      var cat = cats[step];
      var items = Store.getItems().filter(function (i) { return i.category === cat; });
      var dots = cats.map(function (c, i) { return '<div class="dot ' + (i <= step ? 'on' : '') + '"></div>'; }).join('');
      var grid = items.length ? '<div class="pick-grid">' + items.map(function (it) {
        var on = sel[cat + 'Id'] === it.id ? ' sel' : '';
        return '<button class="pick' + on + '" data-pick="' + it.id + '"><img src="' + it.image + '"><div class="pn">' + Util.esc(it.name) + '</div></button>';
      }).join('') + '</div>' : '<div class="pick-empty">该分类还没有衣物，先去「我的衣橱」添加吧</div>';

      var isLast = step === cats.length - 1;
      var btn = isLast
        ? '<button class="btn block" id="rec-next">' + (isEdit ? '保存修改' : '确认记录') + '</button>'
        : '<button class="btn block" id="rec-next">下一步：选择' + labels[cats[step + 1]] + '</button>';
      var back = step > 0 ? '<button class="btn ghost" id="rec-back" style="flex:1">上一步</button>' : '';
      var skip = '<button class="btn light" id="rec-skip" style="flex:1">跳过</button>';

      // 风格类型选择（仅最后一步显示）
      var styleSection = '';
      if (isLast) {
        var styleChips = (Util.STYLES || []).map(function (s) {
          return '<button type="button" class="style-chip' + (sel.style === s ? ' on' : '') + '" data-style="' + s + '">' + s + '</button>';
        }).join('');
        styleSection = '<div class="section-title" style="margin:20px 0 8px">风格类型（选填）</div>' +
          '<div class="style-chips">' + styleChips + '</div>';
      }

      var html = '' +
        '<div class="sheet-head"><h3>' + (isEdit ? '编辑穿搭' : '记录穿搭') + '</h3><button class="x" id="rec-x">' + icon('close') + '</button></div>' +
        '<div class="steps">' + dots + '</div>' +
        '<div class="section-title" style="margin:8px 0 12px">第 ' + (step + 1) + ' 步 · 选择' + labels[cat] + '</div>' +
        grid +
        styleSection +
        '<div style="display:flex;gap:10px;margin-top:18px">' + back + skip + '</div>' +
        '<div style="margin-top:10px">' + btn + '</div>';

      openModal(html);
      document.getElementById('rec-x').addEventListener('click', closeModal);

      var pickBtns = modalRoot.querySelectorAll('[data-pick]');
      pickBtns.forEach(function (b) {
        b.addEventListener('click', function () {
          var id = b.getAttribute('data-pick');
          sel[cat + 'Id'] = (sel[cat + 'Id'] === id) ? null : id;
          render();
        });
      });

      // 风格类型选择
      modalRoot.querySelectorAll('[data-style]').forEach(function (b) {
        b.addEventListener('click', function () {
          var s = b.getAttribute('data-style');
          sel.style = (sel.style === s) ? null : s;
          render();
        });
      });

      var next = document.getElementById('rec-next');
      next.addEventListener('click', function () {
        if (isLast) {
          if (!sel.topId && !sel.bottomId && !sel.shoesId && !sel.otherId) { toast('至少选择一件衣物哦'); return; }
          var data = { topId: sel.topId, bottomId: sel.bottomId, shoesId: sel.shoesId, otherId: sel.otherId, note: '', style: sel.style || null };
          if (isEdit) {
            Store.updateRecord(opts.editId, data);
            toast('穿搭已更新');
          } else {
            Store.addRecord(data);
            toast('已保存穿搭');
          }
          closeModal();
          router();
        } else { step++; render(); }
      });

      var backBtn = document.getElementById('rec-back');
      if (backBtn) backBtn.addEventListener('click', function () { step--; render(); });
      document.getElementById('rec-skip').addEventListener('click', function () {
        if (isLast) { next.click(); } else { step++; render(); }
      });
    }
    render();
  }

  /* ---------- 我的衣橱 ---------- */
  // 搜索历史（独立 localStorage，不影响主数据迁移）
  var SEARCH_HISTORY_KEY = 'mycloset_search_history';
  function loadSearchHistory() {
    try { var a = JSON.parse(localStorage.getItem(SEARCH_HISTORY_KEY) || '[]'); return Array.isArray(a) ? a : []; }
    catch (e) { return []; }
  }
  function pushSearchHistory(kw) {
    kw = (kw || '').trim();
    if (!kw) return;
    var h = loadSearchHistory().filter(function (x) { return x !== kw; });
    h.unshift(kw);
    if (h.length > 8) h = h.slice(0, 8);
    try { localStorage.setItem(SEARCH_HISTORY_KEY, JSON.stringify(h)); } catch (e) {}
  }
  function clearSearchHistory() { try { localStorage.removeItem(SEARCH_HISTORY_KEY); } catch (e) {} }

  // 关键词高亮：先转义再包裹，避免 XSS 与标签错乱
  function highlight(text, kw) {
    var t = Util.esc(text == null ? '' : text);
    kw = (kw || '').trim();
    if (!kw) return t;
    var safe = Util.esc(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    try {
      var re = new RegExp('(' + safe + ')', 'gi');
      return t.replace(re, '<mark>$1</mark>');
    } catch (e) { return t; }
  }

  function renderCloset() {
    var allItems = Store.getItems();
    var cats = [['all', '全部'], ['top', '上衣'], ['bottom', '下装'], ['shoes', '鞋子'], ['other', '其他']];
    var chips = cats.map(function (c) {
      var n = c[0] === 'all' ? allItems.length : allItems.filter(function (i) { return i.category === c[0]; }).length;
      return '<button class="chip' + (closetFilter === c[0] ? ' active' : '') + '" data-filter="' + c[0] + '">' + c[1] + '<span class="chip-count">(' + n + ')</span></button>';
    }).join('');

    // 二级分类筛选行（仅在某具体分类下显示）；预设 + 已用过的自定义值合并去重
    var subBar = '';
    if (closetFilter !== 'all') {
      var presetSubs = Util.SUBCATS[closetFilter] || [];
      var usedSubs = [];
      allItems.forEach(function (i) {
        if (i.category === closetFilter && i.subcategory && usedSubs.indexOf(i.subcategory) < 0) usedSubs.push(i.subcategory);
      });
      var subs = presetSubs.concat(usedSubs).filter(function (v, k, arr) { return arr.indexOf(v) === k; });
      var catItems = allItems.filter(function (i) { return i.category === closetFilter; });
      var subCounts = {};
      catItems.forEach(function (i) { if (i.subcategory) subCounts[i.subcategory] = (subCounts[i.subcategory] || 0) + 1; });
      var subChips = ['<button class="chip sm' + (closetSub === null ? ' active' : '') + '" data-sub="">全部<span class="chip-count">(' + catItems.length + ')</span></button>']
        .concat(subs.map(function (s) {
          var cn = subCounts[s] || 0;
          return '<button class="chip sm' + (closetSub === s ? ' active' : '') + '" data-sub="' + s + '">' + s + '<span class="chip-count">(' + cn + ')</span></button>';
        }));
      subBar = '<div class="filter-bar sub">' + subChips.join('') + '</div>';
    }

    return '' +
      '<div class="topbar"><div class="tt"><h1>我的衣橱</h1><span class="sub">共 ' + Store.getItems().length + ' 件</span></div>' +
        '<button class="top-link" id="btn-sizes">' + icon('chart') + '尺码对比</button></div>' +
      '<div class="page">' +
        '<div class="search-wrap">' +
          '<div class="search-bar" id="closet-searchbar">' + icon('search') +
            '<input id="closet-search" type="search" placeholder="搜索衣物名称" value="' + Util.esc(closetSearch) + '" autocomplete="off">' +
            '<button class="search-clear' + (closetSearch ? '' : ' hidden') + '" id="closet-search-clear" type="button" aria-label="清除搜索">' + icon('close') + '</button>' +
          '</div>' +
          '<div class="search-suggest" id="closet-suggest"></div>' +
        '</div>' +
        '<div class="filter-bar">' + chips + '</div>' +
        subBar +
        '<div id="closet-results">' + closetResultsHtml() + '</div>' +
      '</div>' +
      '<button class="fab" id="fab-add" title="添加衣物">' + icon('add') + '</button>';
  }

  // 我的衣橱：分类 + 二级分类 + 关键词 组合筛选
  // 关键词同时匹配：名称 / 二级分类 / 一级分类名 / 价格
  function closetVisibleItems() {
    var items = Store.getItems().slice();
    if (closetFilter !== 'all') items = items.filter(function (i) { return i.category === closetFilter; });
    if (closetSub) items = items.filter(function (i) { return i.subcategory === closetSub; });
    var kw = (closetSearch || '').trim().toLowerCase();
    if (kw) items = items.filter(function (i) { return (i.name || '').toLowerCase().indexOf(kw) >= 0; });
    return items;
  }

  // 结果区（搜索计数 + 列表），整体便于搜索时局部刷新
  function closetResultsHtml() {
    var kw = (closetSearch || '').trim();
    var items = closetVisibleItems();
    var meta = '';
    if (kw) {
      meta = '<div class="search-meta"><span class="search-meta-text">搜索「' + Util.esc(kw) + '」找到 <b>' + items.length + '</b> 件</span>' +
        '<button class="link-clear" type="button" data-clear-search>清除</button></div>';
    }
    return meta + closetGalleryHtml(items, kw);
  }

  // 我的衣橱：列表 HTML（带 id 便于搜索时局部刷新）
  function closetGalleryHtml(items, kw) {
    if (!items.length) {
      if ((closetSearch || '').trim()) {
        return '<div id="closet-gallery" class="search-empty">' + icon('search') +
          '<div class="se-t">未找到与「' + Util.esc(closetSearch.trim()) + '」相关的衣物</div>' +
          '<div class="se-s">换个关键词，或清除搜索查看全部</div>' +
          '<button class="btn ghost sm" type="button" data-clear-search>清除搜索</button></div>';
      }
      return '<div id="closet-gallery" class="search-empty">' + icon('image') +
        '<div class="se-t">这个分类下还没有衣物</div>' +
        '<div class="se-s">点击下方 + 添加你的第一件单品</div></div>';
    }
    return '<div class="gallery" id="closet-gallery">' + items.map(function (it) {
      return '<a class="g-item" href="#/item/' + it.id + '">' +
        '<button class="g-del" data-del="' + it.id + '" aria-label="删除" title="删除">×</button>' +
        '<img class="ph" src="' + it.image + '" alt="">' +
        '<div class="meta"><div class="nm">' + highlight(it.name, kw) + '</div>' +
        '<div class="row"><span class="price">' + Util.money(it.price) + '</span>' +
        '<span class="cnt">搭配 ' + Store.recordsOfItem(it.id).length + ' 次</span></div></div></a>';
    }).join('') + '</div>';
  }

  // 清空搜索关键词（同步输入框与结果区）
  function clearClosetSearch() {
    closetSearch = '';
    var inp = app.querySelector('#closet-search');
    if (inp) inp.value = '';
    var clr = app.querySelector('#closet-search-clear');
    if (clr) clr.classList.add('hidden');
    var box = app.querySelector('#closet-results');
    if (box) box.innerHTML = closetResultsHtml();
    bindClosetDel();
    bindClosetResults();
  }

  // 搜索建议（最近搜索）显隐
  function showSuggest() {
    var box = app.querySelector('#closet-suggest');
    if (!box) return;
    var h = loadSearchHistory();
    if (!h.length) { box.classList.remove('show'); box.innerHTML = ''; return; }
    box.innerHTML = '<div class="ss-head"><span>最近搜索</span>' +
      '<button class="ss-clear" type="button" id="closet-hist-clear">清空</button></div>' +
      '<div class="ss-chips">' + h.map(function (t) {
        return '<button class="ss-chip" type="button" data-kw="' + Util.esc(t) + '">' + Util.esc(t) + '</button>';
      }).join('') + '</div>';
    box.classList.add('show');
  }
  function hideSuggest() {
    var box = app.querySelector('#closet-suggest');
    if (box) box.classList.remove('show');
  }

  // 绑定结果区内的「清除搜索」按钮（局部刷新后需重新绑定）
  function bindClosetResults() {
    app.querySelectorAll('[data-clear-search]').forEach(function (b) {
      b.addEventListener('click', clearClosetSearch);
    });
  }

  function bindCloset() {
    app.querySelectorAll('[data-filter]').forEach(function (b) {
      b.addEventListener('click', function () {
        closetFilter = b.getAttribute('data-filter');
        closetSub = null; // 切换一级分类时重置二级
        app.innerHTML = renderCloset();
        bindCloset();
      });
    });
    app.querySelectorAll('[data-sub]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-sub');
        closetSub = v === '' ? null : v;
        app.innerHTML = renderCloset();
        bindCloset();
      });
    });
    var btnSizes = document.getElementById('btn-sizes');
    if (btnSizes) btnSizes.addEventListener('click', function () { go('#/sizes'); });

    bindClosetDel();

    // 关键词搜索：仅局部刷新结果区，保持滚动位置
    var sb = app.querySelector('#closet-search');
    if (sb) {
      sb.value = closetSearch;
      sb.addEventListener('input', function () {
        closetSearch = sb.value;
        var clr = app.querySelector('#closet-search-clear');
        if (clr) clr.classList.toggle('hidden', !closetSearch);
        var box = app.querySelector('#closet-results');
        if (box) box.innerHTML = closetResultsHtml();
        bindClosetDel();
        bindClosetResults();
        hideSuggest();
      });
      sb.addEventListener('focus', function () {
        if (!closetSearch) showSuggest();
      });
      sb.addEventListener('blur', function () {
        // 延迟以允许点击建议词条；失焦后记录搜索历史
        setTimeout(function () {
          pushSearchHistory(closetSearch);
          hideSuggest();
        }, 150);
      });
      sb.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          if (closetSearch) clearClosetSearch(); else sb.blur();
        } else if (e.key === 'Enter') {
          e.preventDefault(); sb.blur();
        }
      });
    }
    var sc = app.querySelector('#closet-search-clear');
    if (sc) sc.addEventListener('click', function (e) { e.preventDefault(); clearClosetSearch(); });

    // 搜索建议（最近搜索）交互：点击词条填入、点击清空清除历史
    var sugg = app.querySelector('#closet-suggest');
    if (sugg) {
      sugg.addEventListener('click', function (e) {
        var chip = e.target.closest && e.target.closest('.ss-chip');
        if (chip) {
          var kw = chip.getAttribute('data-kw');
          closetSearch = kw;
          var inp = app.querySelector('#closet-search');
          if (inp) inp.value = kw;
          var clr = app.querySelector('#closet-search-clear');
          if (clr) clr.classList.remove('hidden');
          var box = app.querySelector('#closet-results');
          if (box) box.innerHTML = closetResultsHtml();
          bindClosetDel();
          bindClosetResults();
          hideSuggest();
          if (inp) inp.blur();
          return;
        }
        if (e.target.closest && e.target.closest('#closet-hist-clear')) {
          clearSearchHistory();
          hideSuggest();
        }
      });
    }

    bindClosetResults();
    document.getElementById('fab-add').addEventListener('click', openAddItemModal);
  }

  function bindClosetDel() {
    app.querySelectorAll('[data-del]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        var id = b.getAttribute('data-del');
        var it = Store.getItem(id);
        if (confirm('确定删除「' + (it ? it.name : '这件衣物') + '」吗？相关搭配与记录也会清理。')) {
          Store.deleteItem(id);
          app.innerHTML = renderCloset();
          bindCloset();
          toast('已删除');
        }
      });
    });
  }

  /* ---------- 尺码对比 ---------- */
  var sizeState = { cat: 'top' };
  // 每类独立的排序状态
  var sizeSort = {
    top: { key: null, dir: 'asc' },
    bottom: { key: null, dir: 'asc' },
    shoes: { key: null, dir: 'asc' },
    bag: { key: null, dir: 'asc' }
  };
  // 每类独立的参考值输入（不落盘，仅本次会话）
  var sizeRef = { top: {}, bottom: {}, shoes: {}, bag: {} };

  // 计算最相近的衣物 id（参考值与各衣物在共有列上的绝对差之和最小）
  function computeClosest(cat) {
    var cfg = SIZE_TABLES[cat];
    var ref = sizeRef[cat] || {};
    var hasRef = cfg.cols.some(function (c) {
      var v = ref[c.k];
      return v !== '' && v != null && !isNaN(parseFloat(v));
    });
    if (!hasRef) return null;
    var items = Store.getItems().filter(function (i) { return cfg.match(i); });
    var best = null, bestDist = Infinity;
    items.forEach(function (it) {
      var dist = 0, valid = 0;
      cfg.cols.forEach(function (c) {
        var rv = parseFloat(ref[c.k]);
        var iv = it.sizes && it.sizes[c.k] != null ? parseFloat(it.sizes[c.k]) : NaN;
        if (!isNaN(rv) && !isNaN(iv)) { dist += Math.abs(rv - iv); valid++; }
      });
      if (valid > 0 && dist < bestDist) { bestDist = dist; best = it.id; }
    });
    return best;
  }

  function renderSizeRefPanel() {
    var cat = sizeState.cat;
    var cfg = SIZE_TABLES[cat];
    var ref = sizeRef[cat] || {};
    var inputs = cfg.cols.map(function (c) {
      var v = ref[c.k] != null ? ref[c.k] : '';
      return '<div class="rf"><label>' + c.l + '</label>' +
        '<input type="number" step="0.5" data-ref="' + c.k + '" value="' + v + '" placeholder="-"></div>';
    }).join('');
    return '' +
      '<div class="ref-panel">' +
        '<div class="rp-title">参考值 · 填入网店里看到的尺码</div>' +
        '<div class="ref-grid">' + inputs + '</div>' +
        '<div class="ref-hint">系统会自动高亮最相近的现有衣物，帮你判断该买什么码。</div>' +
      '</div>';
  }

  function renderSizeTable() {
    var cat = sizeState.cat;
    var cfg = SIZE_TABLES[cat];
    var s = sizeSort[cat];
    var items = Store.getItems().filter(function (i) { return cfg.match(i); });

    if (s.key) {
      var dir = s.dir === 'asc' ? 1 : -1;
      items = items.slice().sort(function (a, b) {
        var av, bv;
        if (s.key === 'name') { av = a.name; bv = b.name; return av.localeCompare(bv, 'zh') * dir; }
        av = a.sizes && a.sizes[s.key] != null ? parseFloat(a.sizes[s.key]) : null;
        bv = b.sizes && b.sizes[s.key] != null ? parseFloat(b.sizes[s.key]) : null;
        if (av == null && bv == null) return 0;
        if (av == null) return 1;   // 空值永远排最后
        if (bv == null) return -1;
        return (av - bv) * dir;
      });
    }

    var closest = computeClosest(cat);
    var nameArr = s.key === 'name' ? '<span class="arr">' + (s.dir === 'asc' ? '↑' : '↓') + '</span>' : '';
    var colN = cfg.cols.length;
    var gridStyle = 'style="grid-template-columns:repeat(' + colN + ', minmax(0,1fr))"';

    // 表头：图片 / 名称 / 数字列
    var head = '<div class="size-list-head">' +
      '<div class="size-himg">图片</div>' +
      '<div class="size-hname sortable" data-sort="name">名称' + nameArr + '</div>' +
      '<div class="size-hcols" ' + gridStyle + '>' +
        cfg.cols.map(function (c) {
          var arr = s.key === c.k ? '<span class="arr">' + (s.dir === 'asc' ? '↑' : '↓') + '</span>' : '';
          return '<div class="sortable" data-sort="' + c.k + '">' + c.l + arr + '</div>';
        }).join('') +
      '</div>' +
    '</div>';

    // 数据行
    var rows = items.length ? items.map(function (it) {
      var isMatch = it.id === closest;
      var badge = isMatch ? '<span class="match-badge">最相近</span>' : '';
      var dispName = it.name.length > 8 ? it.name.slice(0, 8) + '…' : it.name;
      var allEmpty = cfg.cols.every(function (c) { return !(it.sizes && it.sizes[c.k] != null); });

      var colsHtml;
      if (allEmpty) {
        colsHtml = '<div class="size-rcols" ' + gridStyle + '>' +
          cfg.cols.map(function () { return '<div class="cell empty-cell">—</div>'; }).join('') +
        '</div>';
      } else {
        colsHtml = '<div class="size-rcols" ' + gridStyle + '>' +
          cfg.cols.map(function (c) {
            var v = it.sizes && it.sizes[c.k] != null ? it.sizes[c.k] : '';
            return '<div class="cell' + (v === '' ? ' empty-cell' : '') + '">' + (v === '' ? '—' : v) + '</div>';
          }).join('') +
        '</div>';
      }

      return '<div class="size-row' + (isMatch ? ' match' : '') + '" data-item="' + it.id + '">' +
        '<div class="size-rmg"><img src="' + it.image + '" alt=""></div>' +
        '<div class="size-rname" title="' + Util.esc(it.name) + '">' +
          '<span class="nm-txt">' + Util.esc(dispName) + '</span>' + badge +
        '</div>' +
        colsHtml +
      '</div>';
    }).join('') : '<div class="empty-hint">该分类还没有衣物</div>';

    return '<div class="size-list">' + head + rows + '</div>';
  }

  function renderSizes() {
    var tabs = Object.keys(SIZE_TABLES).map(function (c) {
      return '<button class="size-tab' + (sizeState.cat === c ? ' active' : '') + '" data-size-tab="' + c + '">' + SIZE_TABLES[c].label + '</button>';
    }).join('');
    return '' +
      '<div class="topbar has-back">' +
        '<button class="icon-btn" id="sz-back">' + icon('chevron-left') + '</button>' +
        '<div class="tt"><h1>尺码对比</h1><span class="sub">网购尺码速查</span></div>' +
      '</div>' +
      '<div class="page">' +
        '<div class="size-tabs">' + tabs + '</div>' +
        renderSizeRefPanel() +
        '<div id="size-table-wrap">' + renderSizeTable() + '</div>' +
      '</div>';
  }

  function bindSizeTable() {
    app.querySelectorAll('#size-table-wrap [data-sort]').forEach(function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-sort');
        var s = sizeSort[sizeState.cat];
        if (s.key === key) s.dir = s.dir === 'asc' ? 'desc' : 'asc';
        else { s.key = key; s.dir = 'asc'; }
        var wrap = document.getElementById('size-table-wrap');
        if (wrap) { wrap.innerHTML = renderSizeTable(); bindSizeTable(); }
      });
    });
    app.querySelectorAll('#size-table-wrap [data-item]').forEach(function (tr) {
      tr.addEventListener('click', function () { go('#/item/' + tr.getAttribute('data-item')); });
    });
  }

  function bindSizes() {
    document.getElementById('sz-back').addEventListener('click', function () { go('#/closet'); });

    app.querySelectorAll('[data-size-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        sizeState.cat = b.getAttribute('data-size-tab');
        app.innerHTML = renderSizes();
        bindSizes();
      });
    });

    app.querySelectorAll('[data-ref]').forEach(function (inp) {
      inp.addEventListener('input', function () {
        sizeRef[sizeState.cat][inp.getAttribute('data-ref')] = inp.value;
        var wrap = document.getElementById('size-table-wrap');
        if (wrap) { wrap.innerHTML = renderSizeTable(); bindSizeTable(); }
      });
    });

    bindSizeTable();
  }

  function openAddItemModal(presetCat) {
    var cats = ['top', 'bottom', 'shoes', 'other'];
    var opt = cats.map(function (c) {
      return '<option value="' + c + '"' + (presetCat === c ? ' selected' : '') + '>' + Util.CATEGORY_LABELS[c] + '</option>';
    }).join('');
    var imgData = null;

    function sizeInputs(cat, sub, vals) {
      vals = vals || {};
      return sizeFieldsFor(cat, sub).map(function (f) {
        return '<div class="field" style="flex:1"><label>' + f.l + '</label><input type="number" step="0.5" class="sz-in" data-size="' + f.k + '" value="' + (vals[f.k] != null ? vals[f.k] : '') + '" placeholder="输入"></div>';
      }).join('');
    }

    // 依据当前「分类 + 二级分类」重算关键尺码输入区（包包 → 长/宽/高）
    function refreshSizes() {
      var c = (modalRoot.querySelector('#ai-cat') || {}).value;
      var s = '';
      var sel = modalRoot.querySelector('#ai-sub');
      if (sel) {
        if (sel.value === '__custom__') {
          var cu = modalRoot.querySelector('#ai-sub-custom');
          s = cu ? cu.value.trim() : '';
        } else s = sel.value;
      }
      var box = modalRoot.querySelector('#ai-sizes');
      if (box) box.innerHTML = sizeInputs(c, s);
    }

    function render() {
      var cat = (modalRoot.querySelector('#ai-cat') || {}).value || presetCat || 'top';
      var html = '' +
        '<div class="sheet-head"><h3>添加衣物</h3><button class="x" id="ai-x">' + icon('close') + '</button></div>' +
        '<div class="field"><label>衣物图片 <span class="req">*</span></label>' +
          '<div class="img-pick" id="ai-imgpick">' + (imgData ? '<img src="' + imgData + '">' : icon('image')) + '</div>' +
          '<input type="file" id="ai-file" accept="image/*" style="display:none">' +
          '<p class="muted" style="font-size:12px;margin-top:6px">图片将自动压缩后保存，不占太多空间。</p></div>' +
        '<div class="field"><label>名称</label><input id="ai-name" maxlength="10" placeholder="例如：白色纯棉T恤"></div>' +
        '<div class="field"><label>分类</label><select id="ai-cat">' + opt + '</select></div>' +
        '<div id="ai-sub-wrap">' + subWrap(cat) + '</div>' +
        '<div class="field"><label>购买价格 (¥)</label><input id="ai-price" type="number" step="0.01" placeholder="0" oninput="if(this.value.length>10){this.value=this.value.slice(0,10);}"></div>' +
        '<div class="section-title" style="margin:14px 0 8px">关键尺码（选填）</div>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap" id="ai-sizes">' + sizeInputs(cat, '') + '</div>' +
        '<button class="btn block" id="ai-save" style="margin-top:18px">保存到衣橱</button>';
      openModal(html);
      document.getElementById('ai-x').addEventListener('click', closeModal);
      bindSubToggle(refreshSizes);

      document.getElementById('ai-cat').addEventListener('change', function () {
        var v = this.value;
        // 二级分类选项随分类变化；再按新「分类 + 二级分类」重算尺码区
        modalRoot.querySelector('#ai-sub-wrap').innerHTML = subWrap(v);
        bindSubToggle(refreshSizes);
        refreshSizes();
      });

      document.getElementById('ai-imgpick').addEventListener('click', function () { document.getElementById('ai-file').click(); });
      document.getElementById('ai-file').addEventListener('change', function (e) {
        var f = e.target.files[0];
        if (!f) return;
        ImageEditor.open(f, function (d) {
          imgData = d;
          modalRoot.querySelector('#ai-imgpick').innerHTML = '<img src="' + d + '">';
          toast('图片已压缩：' + fmtBytes(f.size) + ' → ' + fmtBytes(dataUrlBytes(d)));
        });
      });

      document.getElementById('ai-save').addEventListener('click', function () {
        var name = modalRoot.querySelector('#ai-name').value.trim();
        var cat = modalRoot.querySelector('#ai-cat').value;
        var subSel = modalRoot.querySelector('#ai-sub');
        var sub = subSel ? subSel.value : '';
        if (sub === '__custom__') sub = (modalRoot.querySelector('#ai-sub-custom').value || '').trim();
        var price = parseFloat(modalRoot.querySelector('#ai-price').value) || 0;
        if (!name) { toast('请填写名称'); return; }
        if (!imgData) { toast('请上传衣物图片'); return; }
        var sizes = {};
        modalRoot.querySelectorAll('[data-size]').forEach(function (inp) {
          var v = inp.value.trim();
          if (v !== '') sizes[inp.getAttribute('data-size')] = parseFloat(v);
        });
        Store.addItem({ name: name, category: cat, subcategory: sub || undefined, price: price, image: imgData, sizes: sizes, wearCount: 0 });
        closeModal();
        closetFilter = 'all';
        router();
        toast('已添加：' + name);
      });
    }
    render();
  }

  /* ---------- 衣物详情 ---------- */
  function renderItem(id) {
    var it = Store.getItem(id);
    if (!it) return '<div class="page"><div class="empty-hint">衣物不存在</div></div>';
    var recs = Store.recordsOfItem(id);
    var cost = Util.costPerWear(it.price, recs.length);

    var sizeRows = sizeFieldsFor(it.category, it.subcategory).map(function (f) {
      var v = it.sizes && it.sizes[f.k] != null ? it.sizes[f.k] : '';
      return '<div class="kv"><span class="k">' + f.l + '</span>' +
        '<span><input type="number" step="0.5" data-size="' + f.k + '" value="' + v + '" class="v-input"></span></div>';
    }).join('');
    if (!sizeRows) sizeRows = '<div class="kv"><span class="k">尺码</span><span class="muted">该分类无需记录尺码</span></div>';

    var recList = recs.length ? '<div class="card">' + recs.map(function (r) {
      return '<div class="dy-row">' +
        '<div class="dy-thumbs">' + linkedThumb(r.topId) + linkedThumb(r.bottomId) + linkedThumb(r.shoesId) + linkedThumb(r.otherId) + '</div>' +
        '<div class="dy-actions">' +
          '<button class="dy-ib" data-edit-rec="' + r.id + '" title="编辑" aria-label="编辑">' + icon('edit') + '</button>' +
          '<button class="dy-ib" data-del-rec="' + r.id + '" title="删除" aria-label="删除">' + icon('delete') + '</button>' +
        '</div></div>';
    }).join('') + '</div>' : '';

    return '' +
      '<div class="topbar has-back">' +
        '<button class="icon-btn" id="it-back">' + icon('chevron-left') + '</button>' +
        '<div class="tt"><h1>' + Util.esc(it.name) + '</h1><span class="sub">' + Util.CATEGORY_LABELS[it.category] + (it.subcategory ? ' · ' + Util.esc(it.subcategory) : '') + '</span></div>' +
      '</div>' +
      '<div class="page">' +
        '<img class="detail-hero" src="' + it.image + '">' +
        '<button class="btn light" id="it-edit-img" style="margin-top:12px;width:100%">编辑图片</button>' +
        '<div class="detail-grid triple">' +
          '<div class="stat-box"><div class="k">购买价格</div><div class="v"><input type="number" step="0.01" id="it-price" value="' + (it.price || 0) + '" class="price-input"></div></div>' +
          '<div class="stat-box"><div class="k">搭配过</div><div class="v">' + recs.length + ' 次</div></div>' +
          '<div class="stat-box"><div class="k">单次搭配成本</div><div class="v">' + Util.formatCost(cost) + '</div></div>' +
        '</div>' +
        '<div class="field" style="margin-top:18px">' +
          '<select id="it-sub">' + subOptions(it.category, it.subcategory) + '</select>' +
          '<input id="it-sub-custom" placeholder="输入自定义分类，如：卫衣、连衣裙" ' +
          'style="display:none;margin-top:8px;width:100%">' +
        '</div>' +
        '<div class="section-title">关键尺码</div>' +
        '<div class="card">' + sizeRows + '</div>' +
        '<div class="section-title">所属穿搭</div>' +
        (recList || '<div class="card"><div class="empty-hint">这件衣物还没有参与过穿搭</div></div>') +
        '<div style="display:flex;gap:10px;margin-top:18px">' +
          '<button class="btn light" id="it-rec" style="flex:1">用它记录穿搭</button>' +
          '<button class="btn danger" id="it-del" style="flex:1">删除衣物</button>' +
        '</div>' +
      '</div>';
  }

  function bindItem(id) {
    document.getElementById('it-back').addEventListener('click', function () { go('#/closet'); });
    // 二级分类变更即存（含自定义）
    var subSel = document.getElementById('it-sub');
    var subCustom = document.getElementById('it-sub-custom');
    function saveSub() {
      var v = subSel.value;
      if (v === '__custom__') v = (subCustom.value || '').trim();
      Store.updateItem(id, { subcategory: v || undefined });
      toast('已更新分类');
    }
    if (subSel) {
      subSel.addEventListener('change', function () {
        if (subSel.value === '__custom__') {
          subCustom.style.display = 'block';
          subCustom.focus();
        } else {
          subCustom.style.display = 'none';
          saveSub();
        }
      });
      if (subCustom) subCustom.addEventListener('change', saveSub);
    }
    // 购买价格：失焦即存，价格影响单次搭配成本
    var priceInp = document.getElementById('it-price');
    if (priceInp) priceInp.addEventListener('change', function () {
      var v = parseFloat(priceInp.value);
      if (isNaN(v) || v < 0) v = 0;
      Store.updateItem(id, { price: v });
      router();
      toast('价格已更新');
    });
    // 保存尺码（失焦即存）
    app.querySelectorAll('[data-size]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var sizes = {};
        app.querySelectorAll('[data-size]').forEach(function (i) {
          var v = i.value.trim();
          if (v !== '') sizes[i.getAttribute('data-size')] = parseFloat(v);
        });
        Store.updateItem(id, { sizes: sizes });
        toast('尺码已保存');
      });
    });
    // 编辑 / 删除所属穿搭中的某条记录
    app.querySelectorAll('[data-edit-rec]').forEach(function (b) {
      b.addEventListener('click', function () {
        openRecordModal({ editId: b.getAttribute('data-edit-rec') });
      });
    });
    // 重新编辑衣物图片（压缩 + 裁剪/旋转）
    var editImgBtn = document.getElementById('it-edit-img');
    if (editImgBtn) editImgBtn.addEventListener('click', function () {
      var cur = Store.getItem(id);
      if (!cur) return;
      ImageEditor.open(cur.image, function (d) {
        Store.updateItem(id, { image: d });
        router();
        toast('图片已重新压缩（' + fmtBytes(dataUrlBytes(d)) + '）');
      });
    });
    app.querySelectorAll('[data-del-rec]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (confirm('确定删除这条穿搭吗？')) {
          Store.deleteRecord(b.getAttribute('data-del-rec'));
          router();
          toast('已删除');
        }
      });
    });
    document.getElementById('it-rec').addEventListener('click', function () {
      var it = Store.getItem(id);
      // 直接进入记录弹窗并预选该衣物
      openRecordModalPreset(it);
    });
    document.getElementById('it-del').addEventListener('click', function () {
      if (confirm('确定删除「' + Store.getItem(id).name + '」吗？相关搭配与记录也会清理。')) {
        Store.deleteItem(id);
        go('#/closet');
        toast('已删除');
      }
    });
  }

  // 从详情页快速记录，预选某件衣物（委托给 openRecordModal）
  function openRecordModalPreset(preset) {
    if (preset && ['top', 'bottom', 'shoes', 'other'].indexOf(preset.category) >= 0) {
      openRecordModal({ presetCat: preset.category, presetId: preset.id });
    } else {
      openRecordModal();
    }
  }

  /* ---------- 穿搭方案（取今日穿搭记录） ---------- */
  function renderOutfits() {
    var recs = Store.getRecords();
    // 收集已出现的风格类型，生成筛选栏
    var styleList = [];
    recs.forEach(function (r) { if (r.style && styleList.indexOf(r.style) < 0) styleList.push(r.style); });
    var styleBar = styleList.length ? '<div class="filter-bar style">' +
      '<button class="chip' + (outfitStyle === null ? ' active' : '') + '" data-style-filter="">全部</button>' +
      styleList.map(function (s) {
        return '<button class="chip' + (outfitStyle === s ? ' active' : '') + '" data-style-filter="' + s + '">' + Util.esc(s) + '</button>';
      }).join('') + '</div>' : '';
    var shown = outfitStyle ? recs.filter(function (r) { return r.style === outfitStyle; }) : recs;

    var list = shown.length ? '<div class="card">' + shown.map(function (r) {
      return '<div class="dy-row">' +
        '<div class="dy-thumbs">' + linkedThumb(r.topId) + linkedThumb(r.bottomId) + linkedThumb(r.shoesId) + linkedThumb(r.otherId) + '</div>' +
        '<div class="dy-actions">' +
          '<button class="dy-ib" data-edit-rec="' + r.id + '" title="编辑" aria-label="编辑">' + icon('edit') + '</button>' +
          '<button class="dy-ib" data-del-rec="' + r.id + '" title="删除" aria-label="删除">' + icon('delete') + '</button>' +
        '</div></div>';
    }).join('') + '</div>' : '<div class="empty-hint">还没有穿搭记录，点击下方 + 记录第一套吧～</div>';

    return '' +
      '<div class="topbar"><div class="tt"><h1>穿搭方案</h1><span class="sub">共 ' + recs.length + ' 套穿搭</span></div></div>' +
      '<div class="page">' +
        styleBar +
        list +
      '</div>' +
      '<button class="fab" id="fab-rec" title="记录穿搭">' + icon('add') + '</button>';
  }

  function bindOutfits() {
    app.querySelectorAll('[data-edit-rec]').forEach(function (b) {
      b.addEventListener('click', function () {
        openRecordModal({ editId: b.getAttribute('data-edit-rec') });
      });
    });
    app.querySelectorAll('[data-del-rec]').forEach(function (b) {
      b.addEventListener('click', function () {
        if (confirm('确定删除这条穿搭记录吗？')) {
          Store.deleteRecord(b.getAttribute('data-del-rec'));
          router();
          toast('已删除');
        }
      });
    });
    app.querySelectorAll('[data-style-filter]').forEach(function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-style-filter');
        outfitStyle = v === '' ? null : v;
        router();
      });
    });
    document.getElementById('fab-rec').addEventListener('click', openRecordModal);
  }

  /* ---------- 衣橱分析 ---------- */
  function renderStats() {
    var items = Store.getItems();

    // 分类统计
    var catCount = { top: 0, bottom: 0, shoes: 0, other: 0 };
    items.forEach(function (i) { catCount[i.category] = (catCount[i.category] || 0) + 1; });
    var maxCat = Math.max(1, catCount.top, catCount.bottom, catCount.shoes, catCount.other);
    var catRows = ['top', 'bottom', 'shoes', 'other'].map(function (c) {
      return '<div class="cl-row"><div class="cl-name">' + Util.CATEGORY_LABELS[c] + '</div>' +
        '<div class="cl-bar"><span style="width:' + (catCount[c] / maxCat * 100) + '%"></span></div>' +
        '<div class="cl-num">' + catCount[c] + '</div></div>';
    }).join('');

    // 回本率最高 Top5（单次搭配成本最低，按"搭配次数"统计）
    var worn = items.map(function (i) {
      var cnt = Store.recordsOfItem(i.id).length;
      return { it: i, c: Util.costPerWear(i.price, cnt), cnt: cnt };
    }).filter(function (w) { return w.cnt > 0; })
      .sort(function (a, b) { return a.c - b.c; }).slice(0, 5);
    var best = worn.length ? worn.map(function (w) {
      return '<div class="rank-item">' + thumb(w.it.id) +
        '<div><div class="ri-name">' + Util.esc(w.it.name) + '</div>' +
        '<div class="ri-sub">' + w.cnt + ' 次搭配 · 单价 ' + Util.money(w.it.price) + '</div></div>' +
        '<div class="ri-val">' + Util.money(Math.round(w.c * 10) / 10) + '/次</div></div>';
    }).join('') : '<div class="empty-hint">还没有记录过任何搭配</div>';

    return '' +
      '<div class="topbar"><div class="tt"><h1>衣橱分析</h1><span class="sub">你的穿衣小看板</span></div></div>' +
      '<div class="page">' +
        '<div class="section-title">' + icon('combination') + ' 分类统计</div>' +
        '<div class="card cat-list">' + catRows + '</div>' +
        '<div class="section-title">' + icon('diamond') + ' 回本率最高 · 买得最值</div>' +
        '<div class="card">' + best + '</div>' +
        '<div class="section-title">' + icon('storage') + ' 存储空间</div>' +
        '<div class="card">' +
          '<div class="storage-bar"><span id="storage-fill"></span></div>' +
          '<div class="storage-line"><span>已用 <b id="storage-used">…</b></span><span>剩余 <b id="storage-free">…</b></span></div>' +
          '<p class="muted" style="font-size:12px;margin:10px 0 0">浏览器本地容量上限约 <b id="storage-quota">5 MB</b>（IndexedDB 下更高）。本应用数据占 <b id="storage-app">…</b>，图片已自动压缩以节省空间。</p>' +
        '</div>' +
        '<div class="section-title">' + icon('backup') + ' 数据备份与恢复</div>' +
        '<div class="card">' +
          '<div class="warn-box">' + icon('warn') +
            '<div>数据仅保存在你当前的浏览器中。<b>换浏览器、清缓存或使用无痕模式</b>都会导致数据丢失，且不同设备之间不会自动同步。数据不上传任何服务器，请定期导出备份。</div>' +
          '</div>' +
          '<div style="display:flex;gap:10px">' +
            '<button class="btn light" id="ex-export" style="flex:1">' + icon('download') + ' 下载备份文件</button>' +
            '<button class="btn light" id="ex-import" style="flex:1">' + icon('upload') + ' 选择文件恢复</button>' +
          '</div>' +
          '<div class="bk-divider">或：用文本复制 / 粘贴（兼容手机）</div>' +
          '<div class="bk-block">' +
            '<textarea class="bk-text" id="bk-text" readonly>' + Util.esc(Store.exportData()) + '</textarea>' +
            '<div class="bk-actions">' +
              '<button class="btn sm" id="ex-copy">复制备份</button>' +
              '<button class="btn sm" id="ex-restore">从粘贴恢复</button>' +
            '</div>' +
            '<p class="muted" style="font-size:12px;margin:4px 0 10px">复制后文本在<b>系统剪贴板</b>中，请立即粘贴到「备忘录 / 微信 / 文件 App」等长期保存；剪贴板是临时的，复制别的内容会覆盖它。</p>' +
            '<textarea class="bk-text" id="bk-paste" placeholder="把之前复制的备份文本粘贴到这里，再点「从粘贴恢复」"></textarea>' +
          '</div>' +
          '<input type="file" id="ex-file" accept="application/json,.json" style="display:none">' +
          '<p class="muted" style="font-size:12px;margin:12px 0 0">导出为 JSON 文件保存到手机，换机或清缓存后可重新导入，数据不丢失。</p>' +
        '</div>' +
      '</div>';
  }

  // 计算并刷新「存储空间」卡片（已用 / 剩余 / 进度条），配额优先取浏览器估算
  function refreshStorage() {
    var usage = { total: 0, app: 0 };
    var quota = 5 * 1024 * 1024; // localStorage 兜底上限；IndexedDB 下由 estimate 覆盖
    function paint(q) {
      q = q || quota;
      var used = usage.total;
      var free = Math.max(0, q - used);
      var pct = q ? Math.min(100, used / q * 100) : 0;
      var fill = document.getElementById('storage-fill');
      if (fill) fill.style.width = pct.toFixed(1) + '%';
      var u = document.getElementById('storage-used'); if (u) u.textContent = fmtBytes(used);
      var fr = document.getElementById('storage-free'); if (fr) fr.textContent = fmtBytes(free);
      var qd = document.getElementById('storage-quota'); if (qd) qd.textContent = fmtBytes(q);
      var ap = document.getElementById('storage-app'); if (ap) ap.textContent = fmtBytes(usage.app);
    }
    paint(quota);
    Store.storageUsage().then(function (u) { usage = u; paint(quota); }).catch(function () { paint(quota); });
    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage.estimate().then(function (e) { if (e && e.quota) { quota = e.quota; paint(quota); } }).catch(function () {});
    }
  }

  // 复制兜底：iOS/旧浏览器不支持 navigator.clipboard 时用 execCommand
  function copyFallback(text) {
    var t = document.createElement('textarea');
    t.value = text;
    t.style.position = 'fixed';
    t.style.top = '-9999px';
    t.style.opacity = '0';
    document.body.appendChild(t);
    t.focus(); t.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(t);
  }

  function bindStats() {
    refreshStorage();
    document.getElementById('ex-export').addEventListener('click', function () {
      var blob = new Blob([Store.exportData()], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'mycloset-backup.json';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast('已导出备份');
    });
    document.getElementById('ex-import').addEventListener('click', function () { document.getElementById('ex-file').click(); });
    document.getElementById('ex-file').addEventListener('change', function (e) {
      var f = e.target.files[0];
      if (!f) return;
      if (!confirm('导入将覆盖当前所有数据，确定继续吗？')) { e.target.value = ''; return; }
      var r = new FileReader();
      r.onload = function (ev) {
        try {
          Store.importData(ev.target.result);
          router();
          toast('数据已恢复');
        } catch (err) {
          alert('导入失败：' + err.message);
        }
      };
      r.readAsText(f);
    });
    // 复制备份到剪贴板（兼容 iOS 回退）
    document.getElementById('ex-copy').addEventListener('click', function () {
      var text = Store.exportData();
      var done = function () { toast('已复制备份到剪贴板'); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(function () { copyFallback(text); done(); });
      } else { copyFallback(text); done(); }
    });
    // 从粘贴文本恢复
    document.getElementById('ex-restore').addEventListener('click', function () {
      var ta = document.getElementById('bk-paste');
      var text = (ta.value || '').trim();
      if (!text) { toast('请先粘贴备份文本'); return; }
      if (!confirm('导入将覆盖当前所有数据，确定继续吗？')) return;
      try {
        Store.importData(text);
        router();
        toast('数据已恢复');
      } catch (err) {
        alert('导入失败：' + err.message);
      }
    });
  }

  /* ---------- 路由 ---------- */
  function router() {
    var hash = location.hash || '#/';
    renderTabbar();
    updateTabbar(hash);
    var route = hash;
    if (route.indexOf('#/item/') === 0) {
      var id = route.slice('#/item/'.length);
      app.innerHTML = renderItem(id);
      bindItem(id);
    } else if (route === '#/closet') {
      app.innerHTML = renderCloset(); bindCloset();
    } else if (route === '#/sizes') {
      app.innerHTML = renderSizes(); bindSizes();
    } else if (route === '#/outfits') {
      app.innerHTML = renderOutfits(); bindOutfits();
    } else if (route === '#/stats') {
      app.innerHTML = renderStats(); bindStats();
    } else {
      // 默认进入「我的衣橱」
      app.innerHTML = renderCloset(); bindCloset();
    }
    window.scrollTo(0, 0);
  }

  /* ---------- 启动 ---------- */
  // 存储层（localForage）初始化是异步的，必须等 init 完成再首渲，避免读到空 state
  Store.init().then(function () {
    router();
  }).catch(function (e) {
    console.error('初始化失败，仍尝试渲染', e);
    router();
  });
  window.addEventListener('hashchange', router);
})();
