/* ===== 数据层：localForage 持久化（IndexedDB 优先，file:// 自动回退 localStorage）+ 增删改查 + 导入导出 ===== */
/* 设计：内存 `state` 仍为同步模型（UI 同步读取），仅「落盘」改为 localForage 异步写入（fire-and-forget，无竞态）。
   http(s) 下 localForage 用 IndexedDB（容量 50MB+）；file://（iOS 本地开 HTML）下 IndexedDB 被禁用，自动降级 localStorage（5MB）。 */
(function (global) {
  'use strict';

  var KEY = 'mycloset_v1';
  // 数据版本：每当预设字段结构变化，+1 并写对应迁移，老数据会自动补齐
  var VERSION = 3;
  var state = null;

  // localForage 优先；若脚本缺失，回退一个 Promise 化的 localStorage shim，保证 App 任何环境都能跑
  var lf = global.localforage || (function () {
    return {
      ready: function () { return Promise.resolve(); },
      getItem: function (k) { var v = null; try { v = localStorage.getItem(k); } catch (e) {} return Promise.resolve(v); },
      setItem: function (k, v) { return Promise.resolve(localStorage.setItem(k, v)); },
      removeItem: function (k) { return Promise.resolve(localStorage.removeItem(k)); },
      driver: function () { return 'localStorage'; }
    };
  })();

  function loadFromLocalStorage() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {
      console.warn('读取旧 localStorage 数据失败', e);
    }
    return null;
  }

  // 整 blob 异步写回 localForage（同一 key，与旧 localStorage 相同 key 名）
  function persist() {
    if (!state) return Promise.resolve();
    var payload = '';
    try { payload = JSON.stringify(state); } catch (e) {
      console.error('序列化失败', e);
      alert('保存失败：数据过大无法序列化。');
      return Promise.resolve();
    }
    return lf.setItem(KEY, payload).catch(function (e) {
      console.error('保存到本地失败', e);
      var where = (typeof lf.driver === 'function' && lf.driver() === 'localStorage') ? 'localStorage（约 5MB）' : '本地存储（IndexedDB）';
      alert('保存失败：存储空间可能已满（当前为 ' + where + '）。请导出备份后清理部分旧衣物。');
    });
  }

  function seed() {
    state = {
      version: VERSION,
      items: MockData.buildItems(),
      outfits: MockData.buildOutfits(),
      records: MockData.buildRecords()
    };
    return persist();
  }

  // 数据迁移：代码升级后，把老数据缺失的预设字段补齐，避免「看起来像 UI bug」
  function migrate() {
    var v = (state && state.version) || 1;
    if (v >= VERSION) return;
    var seedMap = {};
    MockData.buildItems().forEach(function (s) { seedMap[s.id] = s; });
    (state.items || []).forEach(function (it) {
      var s = seedMap[it.id];
      if (s && s.sizes) {
        it.sizes = it.sizes || {};
        for (var k in s.sizes) {
          if (s.sizes.hasOwnProperty(k) && it.sizes[k] == null) it.sizes[k] = s.sizes[k];
        }
      }
    });
    state.version = VERSION;
    return persist();
  }

  // 启动：从 localForage 读取（含旧 localStorage 迁移），全部异步
  function init() {
    return lf.ready().then(function () {
      return lf.getItem(KEY);
    }).then(function (raw) {
      if (!raw) {
        // 首次运行：尝试从旧 localStorage 迁移（旧版本直接写 KEY）
        var old = loadFromLocalStorage();
        if (old) {
          state = old;
          try { localStorage.removeItem(KEY); } catch (e) {}
          return migrate();
        }
        return seed();
      }
      try {
        state = (typeof raw === 'string') ? JSON.parse(raw) : raw;
      } catch (e) {
        console.error('解析本地数据失败，重置', e);
        state = null;
      }
      if (!state || !state.items) return seed();
      return migrate();
    }).catch(function (e) {
      // 极端兜底：存储完全不可用，用内存种子数据，保证 App 可打开
      console.error('初始化存储失败，使用内存数据', e);
      state = {
        version: VERSION,
        items: MockData.buildItems(),
        outfits: MockData.buildOutfits(),
        records: MockData.buildRecords()
      };
    });
  }

  // ---- 读取（同步，读内存） ----
  function getItems() {
    return state.items.slice().sort(function (a, b) {
      var ta = (a && a.createdAt != null) ? a.createdAt : 0;
      var tb = (b && b.createdAt != null) ? b.createdAt : 0;
      return tb - ta; // 倒序：最新添加的在最前
    });
  }
  function getItem(id) {
    for (var i = 0; i < state.items.length; i++) if (state.items[i].id === id) return state.items[i];
    return null;
  }
  function getOutfits() { return state.outfits.slice(); }
  function getOutfit(id) {
    for (var i = 0; i < state.outfits.length; i++) if (state.outfits[i].id === id) return state.outfits[i];
    return null;
  }
  function getRecords() {
    // 按添加倒序（最新在前）
    return state.records.slice().reverse();
  }

  function getRecord(id) {
    for (var i = 0; i < state.records.length; i++) if (state.records[i].id === id) return state.records[i];
    return null;
  }

  // ---- 写入（同步改内存，persist 异步落盘，fire-and-forget） ----
  function addItem(it) {
    it.id = Util.uid('it');
    if (!it.sizes) it.sizes = {};
    if (it.wearCount == null) it.wearCount = 0;
    // 严格递增的时间戳：保证最新添加的永远排在最前（即便同毫秒连点也成立）
    var maxTs = 0;
    state.items.forEach(function (x) { if (x.createdAt != null && x.createdAt > maxTs) maxTs = x.createdAt; });
    it.createdAt = Math.max(Date.now(), maxTs + 1);
    state.items.push(it);
    persist();
    return it;
  }

  function updateItem(id, patch) {
    var it = getItem(id);
    if (!it) return null;
    for (var k in patch) if (patch.hasOwnProperty(k)) it[k] = patch[k];
    persist();
    return it;
  }

  function deleteItem(id) {
    state.items = state.items.filter(function (x) { return x.id !== id; });
    // 同时清理搭配与记录里的引用
    state.outfits = state.outfits.filter(function (o) {
      return o.topId !== id && o.bottomId !== id && o.shoesId !== id;
    });
    state.records = state.records.filter(function (r) {
      return r.topId !== id && r.bottomId !== id && r.shoesId !== id && r.otherId !== id;
    });
    persist();
  }

  function addOutfit(o) {
    o.id = Util.uid('out');
    state.outfits.push(o);
    persist();
    return o;
  }

  function updateOutfit(id, patch) {
    var o = getOutfit(id);
    if (!o) return null;
    for (var k in patch) if (patch.hasOwnProperty(k)) o[k] = patch[k];
    persist();
    return o;
  }

  function deleteOutfit(id) {
    state.outfits = state.outfits.filter(function (x) { return x.id !== id; });
    persist();
  }

  // 记录一次穿搭：保存记录并增加相关衣物穿着次数
  function addRecord(rec) {
    rec.id = Util.uid('rec');
    state.records.push(rec);
    ['topId', 'bottomId', 'shoesId', 'otherId'].forEach(function (f) {
      var id = rec[f];
      if (id) {
        var it = getItem(id);
        if (it) it.wearCount = (Number(it.wearCount) || 0) + 1;
      }
    });
    persist();
    return rec;
  }

  function deleteRecord(id) {
    var rec = null;
    state.records = state.records.filter(function (x) { if (x.id === id) { rec = x; return false; } return true; });
    if (rec) {
      ['topId', 'bottomId', 'shoesId', 'otherId'].forEach(function (f) {
        var id = rec[f];
        if (id) {
          var it = getItem(id);
          if (it) it.wearCount = Math.max(0, (Number(it.wearCount) || 0) - 1);
        }
      });
    }
    persist();
  }

  // 编辑一条穿搭记录：仅更新字段，不改变添加顺序（展示层统一用 recordsOfItem，不依赖 wearCount）
  function updateRecord(id, patch) {
    var rec = getRecord(id);
    if (!rec) return null;
    for (var k in patch) if (patch.hasOwnProperty(k)) rec[k] = patch[k];
    persist();
    return rec;
  }

  // 该衣物参与过的穿搭（来自今日穿搭记录）
  function recordsOfItem(id) {
    return state.records.filter(function (r) {
      return r.topId === id || r.bottomId === id || r.shoesId === id || r.otherId === id;
    });
  }

  // ---- 导入导出 ----
  function exportData() {
    return JSON.stringify(state, null, 2);
  }

  function importData(jsonStr) {
    var data = JSON.parse(jsonStr);
    if (!data || !Array.isArray(data.items)) throw new Error('文件格式不正确');
    if (!Array.isArray(data.outfits)) data.outfits = [];
    if (!Array.isArray(data.records)) data.records = [];
    state = data;
    persist();
  }

  function resetData() {
    return seed();
  }

  // 存储空间占用（字节）：由于数据存于 IndexedDB/localStorage，无法直接同步读取全量；
  // 以内存 state 序列化长度估算本应用数据体积（UTF-16 → 近似字节 ×2），quota 由页面用 navigator.storage.estimate 动态填充。
  function storageUsage() {
    var app = 0;
    try { app = JSON.stringify(state || {}).length * 2; } catch (e) {}
    return Promise.resolve({ total: app, app: app });
  }

  global.Store = {
    init: init,
    version: VERSION,
    getItems: getItems,
    getItem: getItem,
    getOutfits: getOutfits,
    getOutfit: getOutfit,
    getRecords: getRecords,
    getRecord: getRecord,
    addItem: addItem,
    updateItem: updateItem,
    deleteItem: deleteItem,
    addOutfit: addOutfit,
    updateOutfit: updateOutfit,
    deleteOutfit: deleteOutfit,
    addRecord: addRecord,
    updateRecord: updateRecord,
    deleteRecord: deleteRecord,
    recordsOfItem: recordsOfItem,
    exportData: exportData,
    importData: importData,
    resetData: resetData,
    storageUsage: storageUsage
  };
})(window);
