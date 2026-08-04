/* ===== 预置模拟数据 ===== */
(function (global) {
  'use strict';

  function svg(type, color) {
    return global.Util.svgClothing(type, color);
  }

  // 衣物（固定 id，方便搭配/记录引用）
  function buildItems() {
    return [
      // 上衣
      { id: 'top1', name: '法式条纹长袖', category: 'top', subcategory: '长袖', price: 199, wearCount: 12, image: svg('top'), sizes: { bust: 96, length: 62, shoulder: 38, sleeve: 58 } },
      { id: 'top2', name: '米色针织开衫', category: 'top', subcategory: '外套', price: 259, wearCount: 8, image: svg('top'), sizes: { bust: 100, length: 58, shoulder: 40, sleeve: 56 } },
      { id: 'top3', name: '白色纯棉T恤', category: 'top', subcategory: '短袖', price: 89, wearCount: 25, image: svg('top'), sizes: { bust: 92, length: 60, shoulder: 37, sleeve: 19 } },
      { id: 'top4', name: '雾霾蓝衬衫', category: 'top', subcategory: '长袖', price: 229, wearCount: 5, image: svg('top'), sizes: { bust: 98, length: 70, shoulder: 39, sleeve: 60 } },

      // 下装
      { id: 'bot1', name: '高腰直筒牛仔裤', category: 'bottom', subcategory: '长裤', price: 329, wearCount: 18, image: svg('bottom'), sizes: { waist: 68, hip: 94, pantsLength: 98, thigh: 52 } },
      { id: 'bot2', name: '卡其休闲裤', category: 'bottom', subcategory: '长裤', price: 189, wearCount: 10, image: svg('bottom'), sizes: { waist: 66, hip: 92, pantsLength: 95, thigh: 50 } },
      { id: 'bot3', name: '黑色百褶裙', category: 'bottom', subcategory: '半裙', price: 159, wearCount: 6, image: svg('bottom'), sizes: { waist: 64, hip: 90, pantsLength: 42, thigh: 48 } },
      { id: 'bot4', name: '灰色运动裤', category: 'bottom', subcategory: '长裤', price: 139, wearCount: 14, image: svg('bottom'), sizes: { waist: 70, hip: 96, pantsLength: 96, thigh: 54 } },

      // 鞋子
      { id: 'sho1', name: '白色小白鞋', category: 'shoes', subcategory: '运动鞋', price: 399, wearCount: 30, image: svg('shoes'), sizes: { shoeSize: 38, innerLength: 24.5 } },
      { id: 'sho2', name: '棕色乐福鞋', category: 'shoes', subcategory: '乐福鞋', price: 459, wearCount: 9, image: svg('shoes'), sizes: { shoeSize: 38, innerLength: 24.5 } },
      { id: 'sho3', name: '黑色帆布鞋', category: 'shoes', subcategory: '运动鞋', price: 199, wearCount: 16, image: svg('shoes'), sizes: { shoeSize: 38, innerLength: 24.5 } },
      { id: 'sho4', name: '米色平底单鞋', category: 'shoes', subcategory: '单鞋', price: 299, wearCount: 3, image: svg('shoes'), sizes: { shoeSize: 37, innerLength: 24.0 } },

      // 其他
      { id: 'oth1', name: '焦糖色托特包', category: 'other', subcategory: '包包', price: 599, wearCount: 22, image: svg('other'), sizes: { bagLen: 32, bagWidth: 12, bagHeight: 28 } },
      { id: 'oth2', name: '黑色链条包', category: 'other', subcategory: '包包', price: 899, wearCount: 7, image: svg('other'), sizes: { bagLen: 22, bagWidth: 7, bagHeight: 15 } }
    ];
  }

  // 搭配方案
  function buildOutfits() {
    return [
      { id: 'out1', name: '通勤极简风', image: null, topId: 'top2', bottomId: 'bot1', shoesId: 'sho1' },
      { id: 'out2', name: '周末休闲风', image: null, topId: 'top3', bottomId: 'bot4', shoesId: 'sho3' }
    ];
  }

  // 穿着记录（最近优先）
  function buildRecords() {
    return [
      { id: 'rec1', topId: 'top3', bottomId: 'bot1', shoesId: 'sho1', note: '' },
      { id: 'rec2', topId: 'top2', bottomId: 'bot2', shoesId: 'sho2', note: '' },
      { id: 'rec3', topId: 'top1', bottomId: 'bot4', shoesId: 'sho1', note: '' },
      { id: 'rec4', topId: 'top4', bottomId: 'bot3', shoesId: 'sho4', note: '' },
      { id: 'rec5', topId: 'top3', bottomId: 'bot1', shoesId: 'sho3', note: '' }
    ];
  }

  global.MockData = {
    buildItems: buildItems,
    buildOutfits: buildOutfits,
    buildRecords: buildRecords
  };
})(window);
