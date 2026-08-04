/* ===== 通用工具函数 ===== */
(function (global) {
  'use strict';

  // 生成唯一 id
  function uid(prefix) {
    prefix = prefix || 'id';
    return prefix + '_' + Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
  }

  // 分类中文名
  var CATEGORY_LABELS = {
    top: '上衣',
    bottom: '下装',
    shoes: '鞋子',
    other: '其他'
  };

  // 各分类的二级分类（用于衣橱筛选与添加衣物）
  var SUBCATS = {
    top: ['无袖', '短袖', '长袖', '外套'],
    bottom: ['长裤', '短裤', '半裙', '打底裤'],
    shoes: ['运动鞋', '乐福鞋', '靴子', '单鞋', '凉鞋'],
    other: ['帽子', '围巾', '包包', '配饰']
  };

  // 穿搭方案可选的风格类型（记录穿搭时打标签，列表按此筛选/区分）
  var STYLES = ['通勤', '休闲', '运动', '甜美', '复古', '极简', '街头', '度假'];

  // 根据分类生成一件衣物的 SVG 插画（返回 data URI），无需外部图片
  // 黑白灰主题：忽略传入颜色，按类型用不同灰度区分（整体去色）
  function svgClothing(type, color) {
    var bg = '#ececec';
    var grays = { top: '#9a9a9a', bottom: '#7c7c7c', shoes: '#b4b4b4', other: '#6a6a6a' };
    var fill = grays[type] || '#8a8a8a';
    var shape = '';
    if (type === 'top') {
      shape = "<path d='M28 22 L40 16 Q50 27 60 16 L72 22 L86 36 L75 47 L69 41 L69 86 L31 86 L31 41 L25 47 L14 36 Z' fill='" + fill + "'/>";
    } else if (type === 'bottom') {
      shape = "<path d='M31 14 L69 14 L72 86 L55 86 L50 46 L45 86 L28 86 Z' fill='" + fill + "'/>";
    } else if (type === 'shoes') {
      shape = "<path d='M14 58 Q14 48 30 48 L46 48 Q62 48 78 64 L88 70 L88 82 L14 82 Z' fill='" + fill + "'/><rect x='14' y='80' width='74' height='5' fill='#00000022'/>";
    } else {
      shape = "<path d='M30 36 L70 36 L76 86 L24 86 Z' fill='" + fill + "'/><path d='M38 36 Q38 20 50 20 Q62 20 62 36' stroke='" + fill + "' stroke-width='5' fill='none'/>";
    }
    var svg = "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='" + bg + "'/>" + shape + "</svg>";
    return 'data:image/svg+xml,' + encodeURIComponent(svg);
  }

  // 今日日期字符串 YYYY-MM-DD（本地时区）
  function todayStr() {
    var d = new Date();
    return ymd(d);
  }

  // 友好格式：8月3日 · 周一
  function formatTodayLong() {
    var d = new Date();
    var w = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];
    return (d.getMonth() + 1) + '月' + d.getDate() + '日 · 周' + w;
  }

  function ymd(d) {
    var y = d.getFullYear();
    var m = ('0' + (d.getMonth() + 1)).slice(-2);
    var day = ('0' + d.getDate()).slice(-2);
    return y + '-' + m + '-' + day;
  }

  // 解析 YYYY-MM-DD 为日期（避免时区偏移，用本地午夜）
  function parseDate(s) {
    var p = s.split('-');
    return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
  }

  // 两个日期相差天数（绝对值）
  function daysBetween(a, b) {
    var ms = parseDate(a).getTime() - parseDate(b).getTime();
    return Math.floor(Math.abs(ms) / 86400000);
  }

  // 价格格式化
  function money(n) {
    n = Number(n) || 0;
    return '¥' + n.toLocaleString('zh-CN');
  }

  // 单次穿着成本
  function costPerWear(price, wearCount) {
    wearCount = Number(wearCount) || 0;
    if (wearCount <= 0) return null;
    return price / wearCount;
  }

  function formatCost(n) {
    if (n == null) return '尚未穿着';
    return money(Math.round(n * 10) / 10);
  }

  // 简单转义，防止 HTML 注入
  function esc(s) {
    if (s == null) return '';
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  global.Util = {
    uid: uid,
    CATEGORY_LABELS: CATEGORY_LABELS,
    SUBCATS: SUBCATS,
    STYLES: STYLES,
    svgClothing: svgClothing,
    todayStr: todayStr,
    formatTodayLong: formatTodayLong,
    ymd: ymd,
    parseDate: parseDate,
    daysBetween: daysBetween,
    money: money,
    costPerWear: costPerWear,
    formatCost: formatCost,
    esc: esc
  };
})(window);
