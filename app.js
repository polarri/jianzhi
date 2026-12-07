/* ==========================================================================
   leanfit — 多页面交互逻辑
   页面通过 body[data-page] 区分：home / calculator / weight / diet
   ========================================================================== */

(() => {
  'use strict';

  const page = document.body.dataset.page || 'home';
  const STORAGE_KEY = 'leanfit:v1';
  const DEMO_STORAGE_KEY = 'leanfit:demo-session';
  const CUP_COUNT = 8;
  const CUP_ML = 250;
  const APP_VERSION = '2.0.0';
  const BACKUP_VERSION = 2;
  const LB_PER_KG = 2.2046226218;
  const FT_PER_CM = 0.03280839895;
  const DEFAULT_REMINDERS = {
    weigh: { enabled: true, time: '07:00' },
    water: { enabled: true, times: ['10:00', '14:00', '16:00', '20:00'] },
    meal: { enabled: true, time: '20:30' },
    weekly: { enabled: true, time: '09:00' },
    quietStart: '22:00',
    quietEnd: '07:00'
  };

  const ACTIVITY_FACTORS = {
    sedentary: 1.2,
    light: 1.375,
    moderate: 1.55,
    active: 1.725
  };

  // 健身频率用于调整宏量营养分配（不重复计入 TDEE 活动系数）。
  const TRAINING_FACTORS = {
    none: { protein: 1.4, proteinLbm: 1.8, fat: 0.28 },
    low: { protein: 1.6, proteinLbm: 2.0, fat: 0.25 },
    mid: { protein: 1.8, proteinLbm: 2.2, fat: 0.22 },
    high: { protein: 2.0, proteinLbm: 2.4, fat: 0.20 },
    daily: { protein: 2.2, proteinLbm: 2.6, fat: 0.18 }
  };

  const TRAINING_LABELS = {
    none: '不健身',
    low: '每周 1-2 次',
    mid: '每周 3-4 次',
    high: '每周 5-6 次',
    daily: '每天训练'
  };

  // 宏量比例自定义（T-045）：自动模式沿用训练频率算法；自定义按热量占比拆分。
  // 数值为三大营养素占总热量的百分比，合计须为 100。
  const MACRO_PRESETS = {
    balanced: { protein: 25, carbs: 45, fat: 30 },
    highProtein: { protein: 35, carbs: 35, fat: 30 },
    lowCarb: { protein: 30, carbs: 20, fat: 50 }
  };

  const DEFICITS = {
    gentle: 250,
    standard: 500,
    aggressive: 750
  };

  // 目标类型四档（T-044）：减脂 / 维持 / 增肌 / 塑形重组。
  const GOAL_TYPE_LABELS = {
    cut: '减脂',
    maintain: '维持体重',
    bulk: '增肌',
    recomp: '塑形重组'
  };
  // 增肌固定盈余（不做三档）。
  const BULK_SURPLUS = 250;

  const MIN_CALORIES = {
    female: 1200,
    male: 1500
  };

  // 断食方案（T-011，T-052 扩展）：数字为「禁食:进食」小时数，默认进食窗口 12:00 开始。
  // 必须声明在 state 初始化之前，createEmptyState / loadState 会用到。
  // 5:2 不是时间窗，而是每周选 2 天把当日目标热量降到 600 kcal；自定义为 12–23 小时。
  const FASTING_PLANS = {
    '16:8': { label: '16:8', fastHours: 16, eatHours: 8 },
    '14:10': { label: '14:10', fastHours: 14, eatHours: 10 },
    '18:6': { label: '18:6', fastHours: 18, eatHours: 6 },
    '20:4': { label: '20:4', fastHours: 20, eatHours: 4 },
    '5:2': { label: '5:2', fastHours: 0, eatHours: 0, weekly: true },
    custom: { label: '自定义', fastHours: 16, eatHours: 8, custom: true }
  };
  const FASTING_DEFAULT = {
    enabled: false,
    plan: '16:8',
    start: '12:00',
    customFastHours: 16,
    weekdays: [1, 4]
  };
  // T-052 生理阶段提示：只描述常见的生理过程，不作健康结论。
  const FASTING_STAGES = [
    { min: 0, max: 4, label: '消化期', hint: '通常处于餐后消化吸收阶段' },
    { min: 4, max: 12, label: '糖原消耗期', hint: '一般在消耗餐后储存的糖原' },
    { min: 12, max: 16, label: '燃脂上升期', hint: '通常脂肪供能比例开始上升' },
    { min: 16, max: 24, label: '深度燃脂期', hint: '一般以脂肪供能为主' }
  ];

  // 食物库：kcal / protein / carbs / fat 均为该基准份量的数值（宏量单位 g），
  // 满足 |4×protein + 4×carbs + 9×fat − kcal| ≤ kcal × 15% 的自洽校验。
  const FOODS = [
    { name: '鸡胸肉', emoji: '🍗', kcal: 165, portion: '100g', tag: '蛋白质', protein: 31, carbs: 0, fat: 3.6, light: 'green' },
    { name: '水煮蛋', emoji: '🥚', kcal: 78, portion: '1 个', tag: '蛋白质', protein: 6.3, carbs: 0.6, fat: 5.3, light: 'yellow' },
    { name: '三文鱼', emoji: '🐟', kcal: 208, portion: '100g', tag: '蛋白质', protein: 20, carbs: 0, fat: 13, light: 'green' },
    { name: '虾仁', emoji: '🍤', kcal: 99, portion: '100g', tag: '蛋白质', protein: 20.3, carbs: 0.2, fat: 1.3, light: 'green' },
    { name: '无糖酸奶', emoji: '🥛', kcal: 86, portion: '150g', tag: '蛋白质', protein: 5.4, carbs: 7.2, fat: 3.6, light: 'yellow' },
    { name: '豆腐', emoji: '🍲', kcal: 84, portion: '100g', tag: '蛋白质', protein: 8.1, carbs: 1.9, fat: 4.8, light: 'yellow' },
    { name: '牛里脊', emoji: '🥩', kcal: 107, portion: '100g', tag: '蛋白质', protein: 22, carbs: 0, fat: 2.4, light: 'green' },
    { name: '瘦猪里脊', emoji: '🍖', kcal: 143, portion: '100g', tag: '蛋白质', protein: 21, carbs: 0, fat: 5.7, light: 'green' },
    { name: '鸡腿肉', emoji: '🍗', kcal: 181, portion: '100g', tag: '蛋白质', protein: 26, carbs: 0, fat: 8.5, light: 'green' },
    { name: '鳕鱼', emoji: '🐠', kcal: 88, portion: '100g', tag: '蛋白质', protein: 19, carbs: 0, fat: 1, light: 'green' },
    { name: '金枪鱼罐头', emoji: '🥫', kcal: 116, portion: '100g', tag: '蛋白质', protein: 25, carbs: 0, fat: 1, light: 'green' },
    { name: '火鸡胸', emoji: '🦃', kcal: 114, portion: '100g', tag: '蛋白质', protein: 24, carbs: 0, fat: 1.7, light: 'green' },
    { name: '蛋白粉', emoji: '🥤', kcal: 120, portion: '30g', tag: '蛋白质', protein: 24, carbs: 1.5, fat: 1.2, light: 'green' },
    { name: '毛豆', emoji: '🫛', kcal: 131, portion: '100g', tag: '蛋白质', protein: 11, carbs: 9, fat: 5.2, light: 'yellow' },
    { name: '鹰嘴豆', emoji: '🫘', kcal: 164, portion: '100g', tag: '蛋白质', protein: 9, carbs: 27, fat: 2.6, light: 'yellow' },
    { name: '低脂奶酪', emoji: '🧀', kcal: 72, portion: '30g', tag: '蛋白质', protein: 7, carbs: 1, fat: 4.2, light: 'yellow' },
    { name: '燕麦片', emoji: '🥣', kcal: 150, portion: '40g', tag: '碳水', protein: 5.4, carbs: 26, fat: 3, light: 'yellow' },
    { name: '糙米饭', emoji: '🍚', kcal: 116, portion: '100g', tag: '碳水', protein: 2.6, carbs: 24, fat: 0.9, light: 'yellow' },
    { name: '全麦面包', emoji: '🍞', kcal: 246, portion: '2 片', tag: '碳水', protein: 12, carbs: 41, fat: 3.5, light: 'yellow' },
    { name: '红薯', emoji: '🍠', kcal: 86, portion: '100g', tag: '碳水', protein: 1.6, carbs: 20.1, fat: 0.1, light: 'yellow' },
    { name: '玉米', emoji: '🌽', kcal: 112, portion: '1 根', tag: '碳水', protein: 3.9, carbs: 22, fat: 1.5, light: 'yellow' },
    { name: '意面', emoji: '🍝', kcal: 158, portion: '100g', tag: '碳水', protein: 6, carbs: 30, fat: 1.1, light: 'yellow' },
    { name: '藜麦', emoji: '🌾', kcal: 120, portion: '100g', tag: '碳水', protein: 4.4, carbs: 21.3, fat: 1.9, light: 'yellow' },
    { name: '荞麦面', emoji: '🍜', kcal: 99, portion: '100g', tag: '碳水', protein: 5.1, carbs: 21, fat: 0.5, light: 'yellow' },
    { name: '土豆', emoji: '🥔', kcal: 77, portion: '100g', tag: '碳水', protein: 2, carbs: 17, fat: 0.1, light: 'yellow' },
    { name: '紫薯', emoji: '🍠', kcal: 82, portion: '100g', tag: '碳水', protein: 1.3, carbs: 17.7, fat: 0.2, light: 'yellow' },
    { name: '全麦卷饼', emoji: '🌯', kcal: 130, portion: '1 张', tag: '碳水', protein: 4.5, carbs: 20, fat: 3.5, light: 'yellow' },
    { name: '米粉', emoji: '🍜', kcal: 109, portion: '100g', tag: '碳水', protein: 1.5, carbs: 24.5, fat: 0.2, light: 'yellow' },
    { name: '贝贝南瓜', emoji: '🎃', kcal: 91, portion: '100g', tag: '碳水', protein: 1.9, carbs: 19.6, fat: 0.4, light: 'yellow' },
    { name: '杂粮饭', emoji: '🍚', kcal: 118, portion: '100g', tag: '碳水', protein: 3, carbs: 24, fat: 1, alias: '米饭', light: 'yellow' },
    { name: '西兰花', emoji: '🥦', kcal: 34, portion: '100g', tag: '蔬菜', protein: 2.8, carbs: 5, fat: 0.4, light: 'green' },
    { name: '生菜沙拉', emoji: '🥬', kcal: 52, portion: '1 份', tag: '蔬菜', protein: 1.5, carbs: 6, fat: 2.2, light: 'green' },
    { name: '番茄', emoji: '🍅', kcal: 18, portion: '100g', tag: '蔬菜', protein: 0.9, carbs: 3.5, fat: 0.2, light: 'green' },
    { name: '菠菜', emoji: '🥬', kcal: 23, portion: '100g', tag: '蔬菜', protein: 2.9, carbs: 1.4, fat: 0.4, light: 'green' },
    { name: '胡萝卜', emoji: '🥕', kcal: 41, portion: '100g', tag: '蔬菜', protein: 0.9, carbs: 9.6, fat: 0.2, light: 'green' },
    { name: '黄瓜', emoji: '🥒', kcal: 15, portion: '100g', tag: '蔬菜', protein: 0.7, carbs: 2.6, fat: 0.1, light: 'green' },
    { name: '蘑菇', emoji: '🍄', kcal: 22, portion: '100g', tag: '蔬菜', protein: 3.1, carbs: 1, fat: 0.3, light: 'green' },
    { name: '芦笋', emoji: '🌱', kcal: 20, portion: '100g', tag: '蔬菜', protein: 2.2, carbs: 2, fat: 0.1, light: 'green' },
    { name: '青椒', emoji: '🫑', kcal: 20, portion: '100g', tag: '蔬菜', protein: 0.9, carbs: 3.8, fat: 0.2, light: 'green' },
    { name: '南瓜', emoji: '🎃', kcal: 26, portion: '100g', tag: '蔬菜', protein: 1, carbs: 5.2, fat: 0.1, light: 'green' },
    { name: '紫甘蓝', emoji: '🥬', kcal: 31, portion: '100g', tag: '蔬菜', protein: 1.4, carbs: 6.6, fat: 0.2, light: 'green' },
    { name: '豆芽', emoji: '🌱', kcal: 30, portion: '100g', tag: '蔬菜', protein: 2.1, carbs: 4.5, fat: 0.2, light: 'green' },
    { name: '香蕉', emoji: '🍌', kcal: 93, portion: '1 根', tag: '水果', protein: 1.2, carbs: 21, fat: 0.4, light: 'yellow' },
    { name: '苹果', emoji: '🍎', kcal: 53, portion: '100g', tag: '水果', protein: 0.3, carbs: 14, fat: 0.2, light: 'green' },
    { name: '蓝莓', emoji: '🫐', kcal: 57, portion: '100g', tag: '水果', protein: 0.7, carbs: 14.5, fat: 0.3, light: 'green' },
    { name: '橙子', emoji: '🍊', kcal: 62, portion: '1 个', tag: '水果', protein: 1.2, carbs: 13.8, fat: 0.2, light: 'green' },
    { name: '猕猴桃', emoji: '🥝', kcal: 42, portion: '1 个', tag: '水果', protein: 0.8, carbs: 9.6, fat: 0.4, light: 'green' },
    { name: '草莓', emoji: '🍓', kcal: 32, portion: '100g', tag: '水果', protein: 0.7, carbs: 7.7, fat: 0.3, light: 'green' },
    { name: '葡萄', emoji: '🍇', kcal: 69, portion: '100g', tag: '水果', protein: 0.7, carbs: 18.1, fat: 0.2, light: 'yellow' },
    { name: '西瓜', emoji: '🍉', kcal: 30, portion: '100g', tag: '水果', protein: 0.6, carbs: 7, fat: 0.2, light: 'green' },
    { name: '梨', emoji: '🍐', kcal: 101, portion: '1 个', tag: '水果', protein: 0.6, carbs: 24, fat: 0.3, light: 'green' },
    { name: '火龙果', emoji: '🍈', kcal: 60, portion: '100g', tag: '水果', protein: 1.1, carbs: 13.3, fat: 0.4, light: 'green' },
    { name: '芒果', emoji: '🥭', kcal: 60, portion: '100g', tag: '水果', protein: 0.8, carbs: 15, fat: 0.4, light: 'yellow' },
    { name: '樱桃', emoji: '🍒', kcal: 63, portion: '100g', tag: '水果', protein: 1.1, carbs: 16, fat: 0.2, light: 'green' },
    { name: '牛油果', emoji: '🥑', kcal: 160, portion: '100g', tag: '脂肪', protein: 2, carbs: 8.5, fat: 14.7, light: 'yellow' },
    { name: '杏仁', emoji: '🥜', kcal: 164, portion: '28g', tag: '脂肪', protein: 6, carbs: 6.1, fat: 14.3, light: 'yellow' },
    { name: '核桃', emoji: '🌰', kcal: 185, portion: '28g', tag: '脂肪', protein: 4.3, carbs: 3.9, fat: 18.5, light: 'yellow' },
    { name: '花生酱', emoji: '🥜', kcal: 94, portion: '1 勺', tag: '脂肪', protein: 3.7, carbs: 3.2, fat: 8, light: 'yellow' },
    { name: '橄榄油', emoji: '🫒', kcal: 119, portion: '1 勺', tag: '脂肪', protein: 0, carbs: 0, fat: 13.2, light: 'yellow' },
    { name: '亚麻籽', emoji: '🌾', kcal: 53, portion: '10g', tag: '脂肪', protein: 1.8, carbs: 2.9, fat: 4.2, light: 'yellow' },
    { name: '腰果', emoji: '🌰', kcal: 157, portion: '28g', tag: '脂肪', protein: 5.2, carbs: 8.6, fat: 12.4, light: 'yellow' },
    { name: '黑芝麻', emoji: '🌰', kcal: 56, portion: '10g', tag: '脂肪', protein: 1.9, carbs: 2.4, fat: 4.6, light: 'yellow' },
    { name: '黑咖啡', emoji: '☕', kcal: 5, portion: '1 杯', tag: '饮品', protein: 0.5, carbs: 0.5, fat: 0.1, light: 'green' },
    { name: '牛奶', emoji: '🥛', kcal: 134, portion: '250ml', tag: '蛋白质', protein: 8, carbs: 12, fat: 5, light: 'yellow' },
    { name: '无糖豆浆', emoji: '🥛', kcal: 40, portion: '250ml', tag: '饮品', protein: 3.5, carbs: 1.5, fat: 1.9, light: 'green' },
    { name: '绿茶', emoji: '🍵', kcal: 0, portion: '1 杯', tag: '饮品', protein: 0, carbs: 0, fat: 0, light: 'green' },
    { name: '零度可乐', emoji: '🥤', kcal: 0, portion: '1 罐', tag: '饮品', protein: 0, carbs: 0, fat: 0, light: 'green' },
    { name: '蛋白奶昔', emoji: '🥛', kcal: 160, portion: '1 杯', tag: '饮品', protein: 20, carbs: 10, fat: 3.5, light: 'green' },
    { name: '椰子水', emoji: '🥥', kcal: 45, portion: '250ml', tag: '饮品', protein: 1.7, carbs: 8.9, fat: 0.5, light: 'yellow' },
    // —— 中式主食 ——
    { name: '白米饭', emoji: '🍚', kcal: 116, portion: '100g', tag: '碳水', protein: 2.6, carbs: 25.9, fat: 0.3, light: 'yellow' },
    { name: '馒头', emoji: '🍞', kcal: 223, portion: '100g', tag: '碳水', protein: 7, carbs: 47, fat: 1.1, light: 'yellow' },
    { name: '花卷', emoji: '🥐', kcal: 217, portion: '100g', tag: '碳水', protein: 6.6, carbs: 45.6, fat: 1, light: 'yellow' },
    { name: '面条', emoji: '🍜', kcal: 110, portion: '100g', tag: '碳水', protein: 3.9, carbs: 22.8, fat: 0.4, light: 'yellow' },
    { name: '白粥', emoji: '🥣', kcal: 46, portion: '100g', tag: '碳水', protein: 1.1, carbs: 9.9, fat: 0.3, light: 'yellow' },
    { name: '饺子', emoji: '🥟', kcal: 450, portion: '1 份', tag: '碳水', protein: 16, carbs: 56, fat: 17, light: 'yellow' },
    { name: '肉包子', emoji: '🥟', kcal: 230, portion: '1 个', tag: '碳水', protein: 8, carbs: 30, fat: 8.5, light: 'yellow' },
    { name: '油条', emoji: '🥖', kcal: 388, portion: '100g', tag: '碳水', protein: 6.9, carbs: 51, fat: 17.6, light: 'red' },
    { name: '蛋炒饭', emoji: '🍚', kcal: 520, portion: '1 份', tag: '碳水', protein: 13, carbs: 65, fat: 21, light: 'yellow' },
    // —— 家常菜 ——
    { name: '番茄炒蛋', emoji: '🍅', kcal: 240, portion: '200g', tag: '家常菜', protein: 9, carbs: 12, fat: 16.5, light: 'yellow' },
    { name: '红烧肉', emoji: '🍖', kcal: 460, portion: '150g', tag: '家常菜', protein: 12, carbs: 10, fat: 41, light: 'red' },
    { name: '麻婆豆腐', emoji: '🌶️', kcal: 220, portion: '200g', tag: '家常菜', protein: 12, carbs: 9, fat: 14.5, light: 'yellow' },
    { name: '宫保鸡丁', emoji: '🥜', kcal: 340, portion: '220g', tag: '家常菜', protein: 22, carbs: 15, fat: 19.5, light: 'yellow' },
    { name: '鱼香肉丝', emoji: '🥕', kcal: 250, portion: '200g', tag: '家常菜', protein: 12, carbs: 20, fat: 12.5, light: 'yellow' },
    { name: '清炒时蔬', emoji: '🥬', kcal: 90, portion: '200g', tag: '家常菜', protein: 3, carbs: 7, fat: 5.5, light: 'green' },
    { name: '可乐鸡翅', emoji: '🍗', kcal: 350, portion: '200g', tag: '家常菜', protein: 20, carbs: 18, fat: 20, light: 'yellow' },
    { name: '酸辣土豆丝', emoji: '🥔', kcal: 180, portion: '180g', tag: '家常菜', protein: 3.5, carbs: 26, fat: 7, light: 'yellow' },
    { name: '青椒肉丝', emoji: '🫑', kcal: 240, portion: '200g', tag: '家常菜', protein: 12, carbs: 10, fat: 16, light: 'yellow' },
    { name: '红烧茄子', emoji: '🍆', kcal: 280, portion: '200g', tag: '家常菜', protein: 5, carbs: 22, fat: 18, light: 'yellow' },
    { name: '回锅肉', emoji: '🥓', kcal: 430, portion: '180g', tag: '家常菜', protein: 14, carbs: 10, fat: 35, light: 'red' },
    { name: '木须肉', emoji: '🥚', kcal: 280, portion: '220g', tag: '家常菜', protein: 14, carbs: 14, fat: 17, light: 'yellow' },
    { name: '干煸豆角', emoji: '🫛', kcal: 250, portion: '180g', tag: '家常菜', protein: 6, carbs: 16, fat: 17, light: 'yellow' },
    // —— 外卖 / 快餐 ——
    { name: '黄焖鸡', emoji: '🍗', kcal: 650, portion: '1 份', tag: '外卖', protein: 35, carbs: 25, fat: 42, light: 'red', highSodium: true },
    { name: '螺蛳粉', emoji: '🍜', kcal: 640, portion: '1 碗', tag: '外卖', protein: 18, carbs: 92, fat: 21, light: 'red', highSodium: true },
    { name: '麻辣烫', emoji: '🍲', kcal: 600, portion: '1 份', tag: '外卖', protein: 25, carbs: 55, fat: 27, light: 'red', highSodium: true },
    { name: '汉堡', emoji: '🍔', kcal: 550, portion: '1 个', tag: '外卖', protein: 25, carbs: 45, fat: 28, light: 'red' },
    { name: '炸鸡', emoji: '🍗', kcal: 350, portion: '1 份', tag: '外卖', protein: 21, carbs: 15, fat: 22.5, light: 'red' },
    { name: '披萨', emoji: '🍕', kcal: 900, portion: '1 份', tag: '外卖', protein: 38, carbs: 98, fat: 38, light: 'red' },
    { name: '酸菜鱼', emoji: '🐟', kcal: 480, portion: '1 份', tag: '外卖', protein: 30, carbs: 18, fat: 30, light: 'red', highSodium: true },
    { name: '兰州拉面', emoji: '🍜', kcal: 550, portion: '1 碗', tag: '外卖', protein: 24, carbs: 75, fat: 15, light: 'yellow', highSodium: true },
    { name: '猪脚饭', emoji: '🥡', kcal: 750, portion: '1 份', tag: '外卖', protein: 28, carbs: 90, fat: 30, light: 'red' },
    { name: '煎饼果子', emoji: '🌯', kcal: 540, portion: '1 份', tag: '外卖', protein: 15, carbs: 65, fat: 23, light: 'yellow' },
    { name: '牛肉面', emoji: '🥣', kcal: 600, portion: '1 碗', tag: '外卖', protein: 28, carbs: 80, fat: 17, light: 'yellow', highSodium: true },
    // —— 饮品 / 零食 ——
    { name: '全糖奶茶', emoji: '🧋', kcal: 340, portion: '1 杯', tag: '饮品', protein: 4, carbs: 55, fat: 10, light: 'red' },
    { name: '少糖奶茶', emoji: '🧋', kcal: 220, portion: '1 杯', tag: '饮品', protein: 4, carbs: 36, fat: 6.5, light: 'yellow' },
    { name: '拿铁', emoji: '☕', kcal: 180, portion: '1 杯', tag: '饮品', protein: 10, carbs: 15, fat: 8, light: 'yellow' },
    { name: '美式咖啡', emoji: '☕', kcal: 5, portion: '1 杯', tag: '饮品', protein: 0.5, carbs: 0.5, fat: 0.1, light: 'green' },
    { name: '啤酒', emoji: '🍺', kcal: 195, portion: '500ml', tag: '饮品', protein: 1.6, carbs: 14, fat: 0, light: 'red' },
    { name: '薯片', emoji: '🍟', kcal: 548, portion: '100g', tag: '零食', protein: 6, carbs: 53, fat: 34, light: 'red' },
    { name: '夹心饼干', emoji: '🍪', kcal: 480, portion: '100g', tag: '零食', protein: 6, carbs: 68, fat: 20, light: 'red' },
    { name: '奶油蛋糕', emoji: '🍰', kcal: 320, portion: '1 份', tag: '零食', protein: 6, carbs: 40, fat: 15, light: 'red' },
    { name: '巧克力', emoji: '🍫', kcal: 546, portion: '100g', tag: '零食', protein: 6.5, carbs: 58, fat: 31, light: 'red' },
    { name: '冰淇淋', emoji: '🍦', kcal: 207, portion: '1 份', tag: '零食', protein: 3.5, carbs: 26, fat: 9.5, light: 'red' },
    { name: '炒瓜子', emoji: '🌰', kcal: 570, portion: '100g', tag: '零食', protein: 20, carbs: 14, fat: 49, light: 'yellow' }
  ];

  // 食物搜索：拼音首字母表。只覆盖食物名里出现过的汉字（够用即可，不引入完整拼音库、
  // 不请求网络）；未收录的字在生成 initials 时直接跳过，不报错。
  const FOOD_PINYIN = {
    '鸡': 'j', '胸': 'x', '肉': 'r', '水': 's', '煮': 'z', '蛋': 'd', '三': 's', '文': 'w', '鱼': 'y', '虾': 'x', '仁': 'r', '无': 'w', '糖': 't', '酸': 's', '奶': 'n', '豆': 'd', '腐': 'f', '牛': 'n', '里': 'l', '脊': 'j', '瘦': 's', '猪': 'z', '腿': 't', '鳕': 'x', '金': 'j', '枪': 'q', '罐': 'g', '头': 't', '火': 'h', '白': 'b', '粉': 'f', '毛': 'm', '鹰': 'y', '嘴': 'z', '低': 'd', '脂': 'z', '酪': 'l', '燕': 'y', '麦': 'm', '片': 'p', '糙': 'c', '米': 'm', '饭': 'f', '全': 'q', '面': 'm', '包': 'b', '红': 'h', '薯': 's', '玉': 'y', '意': 'y', '藜': 'l', '荞': 'q', '土': 't', '紫': 'z', '卷': 'j', '饼': 'b', '贝': 'b', '南': 'n', '瓜': 'g', '杂': 'z', '粮': 'l', '西': 'x', '兰': 'l', '花': 'h', '生': 's', '菜': 'c', '沙': 's', '拉': 'l', '番': 'f', '茄': 'q', '菠': 'b', '胡': 'h', '萝': 'l', '卜': 'b', '黄': 'h', '蘑': 'm', '菇': 'g', '芦': 'l', '笋': 's', '青': 'q', '椒': 'j', '甘': 'g', '蓝': 'l', '芽': 'y', '香': 'x', '蕉': 'j', '苹': 'p', '果': 'g', '莓': 'm', '橙': 'c', '子': 'z', '猕': 'm', '猴': 'h', '桃': 't', '草': 'c', '葡': 'p', '萄': 't', '梨': 'l', '龙': 'l', '芒': 'm', '樱': 'y', '油': 'y', '杏': 'x', '核': 'h', '酱': 'j', '橄': 'g', '榄': 'l', '亚': 'y', '麻': 'm', '籽': 'z', '腰': 'y', '黑': 'h', '芝': 'z', '咖': 'k', '啡': 'f', '浆': 'j', '绿': 'l', '茶': 'c', '零': 'l', '度': 'd', '可': 'k', '乐': 'l', '昔': 'x', '椰': 'y', '馒': 'm', '条': 't', '粥': 'z', '饺': 'j', '炒': 'c', '烧': 's', '婆': 'p', '宫': 'g', '保': 'b', '丁': 'd', '丝': 's', '清': 'q', '时': 's', '蔬': 's', '翅': 'c', '辣': 'l', '回': 'h', '锅': 'g', '木': 'm', '须': 'x', '干': 'g', '煸': 'b', '角': 'j', '焖': 'm', '螺': 'l', '蛳': 's', '烫': 't', '汉': 'h', '堡': 'b', '炸': 'z', '披': 'p', '萨': 's', '州': 'z', '脚': 'j', '煎': 'j', '少': 's', '拿': 'n', '铁': 't', '美': 'm', '式': 's', '啤': 'p', '酒': 'j', '夹': 'j', '心': 'x', '糕': 'g', '巧': 'q', '克': 'k', '力': 'l', '冰': 'b', '淇': 'q', '淋': 'l'
  };

  // 食物搜索：别名表。别名 → 库内食物名（可一对多，全部对应 FOODS 中真实存在的名称）。
  const FOOD_ALIASES = {
    '西红柿': ['番茄'],
    '地瓜': ['红薯', '紫薯'],
    '番薯': ['红薯', '紫薯'],
    '马铃薯': ['土豆'],
    '鸡胸': ['鸡胸肉'],
    '鸡蛋': ['水煮蛋', '蛋炒饭', '番茄炒蛋'],
    '水煮蛋': ['水煮蛋'],
    '酸奶': ['无糖酸奶'],
    '米饭': ['白米饭', '糙米饭', '杂粮饭'],
    '面': ['面条', '荞麦面', '意面'],
    '汽水': ['零度可乐'],
    '可乐': ['零度可乐'],
    '牛奶': ['牛奶', '无糖豆浆'],
    '奶': ['牛奶', '无糖豆浆'],
    '豆浆': ['无糖豆浆'],
    '芝士': ['低脂奶酪'],
    '奶酪': ['低脂奶酪'],
    '土豆丝': ['酸辣土豆丝'],
    '西红柿炒蛋': ['番茄炒蛋'],
    '番茄炒鸡蛋': ['番茄炒蛋'],
    '咖啡': ['黑咖啡', '美式咖啡', '拿铁'],
    '奶茶': ['全糖奶茶', '少糖奶茶'],
    '花生': ['花生酱'],
    '饺子': ['饺子']
  };

  const MEAL_TYPES = [
    { key: 'breakfast', name: '早餐', emoji: '🌅' },
    { key: 'lunch', name: '午餐', emoji: '☀️' },
    { key: 'dinner', name: '晚餐', emoji: '🌙' },
    { key: 'snack', name: '加餐', emoji: '🍎' }
  ];

  const TIPS = [
    '蛋白质优先：每餐先吃一掌心的优质蛋白，饱腹感更持久，也更有利于保住肌肉。',
    '别把水果当饭吃：水果虽好，但果糖也会累积热量，每天 200 - 300g 刚刚好。',
    '多喝水：有时「饿了」只是身体在提醒你缺水，饭前一杯水能帮你少吃一点。',
    '睡够 7 小时：睡眠不足会推高饥饿素，让你第二天更想吃高热量食物。',
    '力量训练不能少：减脂不等于只做有氧，每周 2 - 3 次力量训练能帮你留住基础代谢。',
    '允许偶尔吃多：一顿大餐不会毁掉进度，重要的是下一顿回到正轨。',
    '细嚼慢咽：大脑接收到「饱」的信号大约需要 20 分钟，吃慢一点更容易控制食量。',
    '关注趋势，不看单日：体重每天都会波动，看一周的平均值才更准确。'
  ];

  // 今日一课：内置减脂知识库，按日期轮换，每天一条；不请求网络。
  const LESSONS = [
    {
      id: 'weight-fluctuation',
      category: '体重与称重',
      title: '体重为什么一天能差 1 公斤',
      body: '早晚体重差 0.5–1.5 公斤很常见，主要来自水分、食物残渣和糖原储备，而不是一天长出的脂肪。1 公斤脂肪约等于 7700 千卡，一天很难吃出这个量，短期上下跳更多是「水在动」。',
      tip: '固定晨起空腹称重，只对比同一时段的数字。'
    },
    {
      id: 'morning-weigh',
      category: '体重与称重',
      title: '称重为什么建议固定在晨起空腹',
      body: '人体一天内的体重会随进食、饮水、排便和出汗变化，所以下午的数字和早上完全没有可比性。把称重固定在起床后、上厕所后、吃早餐前，条件一致，变化才反映真实趋势。',
      tip: '把体重秤放在卫生间，起床顺手称一次。'
    },
    {
      id: 'week-average',
      category: '体重与称重',
      title: '只看周均，不看单日',
      body: '单日体重噪声很大，一周均值能把噪声摊平。如果连续 2–3 周的周均都在下降，说明方向是对的；某一天突然上涨，不用急着改计划，先观察接下来几天的数字。',
      tip: '每周日算一次过去 7 天的平均体重并记下来。'
    },
    {
      id: 'water-sodium',
      category: '体重与称重',
      title: '吃咸了，第二天重一点很正常',
      body: '一顿重口味外卖可能让第二天的体重多出 0.5–1 公斤，这是钠让身体多留了水。多喝水、正常吃钾丰富的蔬菜水果，通常 2–3 天就会回落。它不影响脂肪量，只是把体重数字抬了一下。',
      tip: '吃咸后的第二天多喝水，别急着减少主食。'
    },
    {
      id: 'period-weight',
      category: '体重与称重',
      title: '经期前后体重会波动',
      body: '经期前一周，雌激素和孕激素变化会让身体储水，体重可能上升 0.5–2 公斤，同时食欲也会变强。这段时间的数字不适合用来判断减脂效果，经期结束后通常会自然回落。',
      tip: '经期前记录体重时备注一下周期，看趋势时跳过这几天。'
    },
    {
      id: 'protein-per-meal',
      category: '饮食与营养',
      title: '蛋白质要分到每一餐',
      body: '蛋白质一次吃很多，身体也用不完，多余的会被当作能量消耗掉。把一天的蛋白质分成 3–4 餐，每餐 20–35 克，肌肉合成的效率更高，饱腹感也更均匀。',
      tip: '每餐先安排一份蛋白，再配主食和蔬菜。'
    },
    {
      id: 'protein-amount',
      category: '饮食与营养',
      title: '一天到底要吃多少蛋白质',
      body: '减脂期蛋白质建议每天每公斤体重 1.2–1.6 克，训练量大可以到 1.6–2.0 克。以 60 公斤为例，大约是 72–96 克，相当于 300 克鸡胸肉加 2 个鸡蛋再加一杯牛奶的量。',
      tip: '在饮食页看一眼蛋白质进度，晚餐补足缺口。'
    },
    {
      id: 'carb-choice',
      category: '饮食与营养',
      title: '碳水不是敌人，来源更关键',
      body: '碳水本身不会让人发胖，总量和来源才是关键。同样是 200 千卡，白粥很快饿，糙米、燕麦、红薯更耐饿。把一半精制主食换成全谷物或薯类，血糖更平稳，也更容易控制下一顿的食量。',
      tip: '每餐主食里至少有一份粗粮或薯类。'
    },
    {
      id: 'carb-timing',
      category: '饮食与营养',
      title: '把碳水多安排在训练前后',
      body: '训练前 1–2 小时吃一点碳水，训练时更有力气；训练后补充碳水和蛋白质，帮助恢复。减脂期不必刻意避开碳水，尤其是力量训练日，吃够碳水反而能保住训练质量。',
      tip: '把一天里较多的主食安排在训练前后。'
    },
    {
      id: 'fat-floor',
      category: '饮食与营养',
      title: '脂肪有下限，不能一味压低',
      body: '脂肪参与激素合成和脂溶性维生素吸收，长期吃得太少，容易疲劳、皮肤干、月经紊乱。减脂期脂肪建议不低于每天每公斤体重 0.6 克，优先选择坚果、深海鱼、橄榄油和牛油果。',
      tip: '每天留一小把坚果或一勺烹调油的额度。'
    },
    {
      id: 'fiber',
      category: '饮食与营养',
      title: '膳食纤维是被低估的帮手',
      body: '膳食纤维能增加饱腹感、延缓胃排空，还能帮助排便。成年人每天建议 25–30 克，相当于一斤蔬菜加一份全谷物。突然加太多会胀气，最好在一两周内慢慢加，同时多喝水。',
      tip: '每餐先吃蔬菜，再吃蛋白和主食。'
    },
    {
      id: 'takeout-trap',
      category: '饮食与营养',
      title: '外卖最容易踩的热量陷阱',
      body: '外卖的热量常被低估：一份看似清淡的盖饭，可能因为油、糖和勾芡多出 300–500 千卡。点餐时优先选蒸、煮、烤、炖，少选油炸、红烧、糖醋和干锅。',
      tip: '外卖备注「少油少糖，酱汁另放」。'
    },
    {
      id: 'sauce-calorie',
      category: '饮食与营养',
      title: '酱料可能比菜本身还高热量',
      body: '沙拉酱、芝麻酱、辣椒油、糖醋汁都是热量大户。两勺沙拉酱可能就有 150 千卡，比沙拉本身还高。用醋、柠檬汁、黑胡椒、少量酱油调味，热量能省下一大截。',
      tip: '酱料单独放，蘸着吃而不是浇满。'
    },
    {
      id: 'liquid-calorie',
      category: '饮食与营养',
      title: '喝进去的热量最容易被忽略',
      body: '饮料的热量最容易被忽略，因为它不占肚子。一杯全糖奶茶 400–600 千卡，一瓶果汁也有 200 千卡左右。减脂期优先白水、无糖茶和黑咖啡，想喝甜的就选小杯、少糖。',
      tip: '把含糖饮料换成水或无糖茶，一周能省下上千千卡。'
    },
    {
      id: 'alcohol',
      category: '饮食与营养',
      title: '酒精的热量怎么算',
      body: '酒精每克约 7 千卡，而且身体会优先代谢酒精，暂时搁置脂肪消耗。喝酒还容易让人多吃下酒菜。减脂期不必完全戒，但要有意识地减少频次和量，并把它算进当天热量。',
      tip: '喝酒前先吃些蛋白质和蔬菜，别空腹。'
    },
    {
      id: 'party-strategy',
      category: '饮食与营养',
      title: '聚餐怎么吃才不失控',
      body: '聚餐前别刻意饿一整天，否则更容易吃撑。到场先吃蔬菜和蛋白质，再吃主食和甜点；吃到八分饱就停。一顿吃多不会毁掉进度，第二天回到正常节奏即可。别带着「反正要破戒」的心态提前放弃。',
      tip: '聚餐当天照常吃早饭和午饭，只把晚餐留出空间。'
    },
    {
      id: 'plateau',
      category: '体重与称重',
      title: '平台期该怎么办',
      body: '体重两三周不动，先别急着砍热量。检查记录是否完整、份量是否估小、日常活动是否减少。如果都稳定，可以调整训练结构或安排一次饮食休息，而不是继续压低摄入。',
      tip: '遇到平台期先连续记录 7 天完整饮食，再决定是否调整。'
    },
    {
      id: 'metabolic-adaptation',
      category: '饮食与营养',
      title: '代谢适应不是「代谢坏了」',
      body: '长期低热量饮食后，身体会通过降低活动量、减少非运动消耗来省能量，这就是代谢适应。它不等于「代谢坏了」。适当提高热量、增加力量训练和日常步数，比一直硬扛更可持续。',
      tip: '每减 5% 体重，重新评估一次预算和活动量。'
    },
    {
      id: 'refeed',
      category: '饮食与营养',
      title: '饮食休息：有计划地多吃一点',
      body: '饮食休息是指在计划内把热量短暂提高到维持水平，通常 1–3 天，帮助缓解疲劳、恢复训练状态。它不是放纵，而是在总热量可控的前提下做分配，适合长期减脂的人。',
      tip: '安排饮食休息时，优先多吃主食和蛋白质，少吃油炸甜食。'
    },
    {
      id: 'cheat-meal',
      category: '心理与习惯',
      title: '欺骗餐真的必要吗',
      body: '欺骗餐不是必需品，它的作用主要是心理放松。如果一顿放开的饭让你接下来几天都收不住，不如改成「计划内的加餐」：选一样最想吃的，控制份量，其余照常。',
      tip: '把想吃的食物提前写进记录，吃完不补罚。'
    },
    {
      id: 'neat',
      category: '运动与训练',
      title: 'NEAT：不运动也能消耗的热量',
      body: '非运动性活动消耗（NEAT）包括走路、站立、做家务，一天能差出 200–500 千卡。减脂期最容易发生的是不知不觉少动，所以步数下降往往比饮食更能解释平台期。',
      tip: '每天先定一个 6000–8000 步的下限，忙的时候也尽量走到。'
    },
    {
      id: 'sleep-ghrelin',
      category: '心理与习惯',
      title: '睡不够，第二天更想吃',
      body: '睡眠不足会让饥饿素升高、瘦素下降，第二天更容易饿，也更想吃高糖高油的食物。研究里，睡不够的人往往多吃 200–300 千卡。把睡眠当成减脂计划的一部分，比硬扛食欲有效。',
      tip: '固定上床时间，睡前 1 小时放下手机。'
    },
    {
      id: 'emotional-eating',
      category: '心理与习惯',
      title: '分清真饿还是情绪性进食',
      body: '压力大时想吃东西是正常反应，食物能短暂带来安慰。先停 10 分钟，问问自己是饿还是烦；如果是情绪，试试喝水、散步、打电话。真想吃，就坐下来慢慢吃，别边刷手机边吃。',
      tip: '想吃零食前先喝一杯水，等 10 分钟再决定。'
    },
    {
      id: 'logging-accuracy',
      category: '心理与习惯',
      title: '记录精度比你以为的更重要',
      body: '记录的价值在于发现问题，不在于精确到个位。估份量时宁可用厨房秤称几天，建立手感；外出吃饭用「手掌、拳头、拇指」估算。漏记的零食和饮料，往往比主食更容易让预算失真。',
      tip: '新食物先用秤称一周，之后再目测估算。'
    },
    {
      id: 'portion-estimate',
      category: '饮食与营养',
      title: '没有秤怎么估份量',
      body: '手掌大小约等于一份蛋白质，拳头约等于一份主食，双手捧起约等于一份蔬菜。外卖份量通常比家常菜大，可以先吃一半，剩下的留到下一顿，避免一次吃超。',
      tip: '用拳头和手掌当参照，先估再吃。'
    },
    {
      id: 'satiety',
      category: '饮食与营养',
      title: '同样热量，饱腹感差别很大',
      body: '同样热量的食物，饱腹感差别很大。蛋白质、纤维和水分多的食物更顶饿；精制碳水和高油食物容易吃过量。想控制食量，先保证每餐有蔬菜、蛋白和适量主食。',
      tip: '吃饭顺序改成蔬菜、蛋白、主食，最后再考虑加餐。'
    },
    {
      id: 'adherence',
      category: '心理与习惯',
      title: '能坚持 80% 就够了',
      body: '能坚持 80% 的计划，比完美执行两周然后放弃更有用。给自己留出弹性：一周允许 1–2 次计划内的放松，别因为一顿吃多就全盘放弃。减脂比的是谁走得久，不是谁对自己更狠。',
      tip: '每周只盯三个关键动作：记录、蛋白质、步数。'
    },
    {
      id: 'rate-of-loss',
      category: '体重与称重',
      title: '一周减多少比较合理',
      body: '每周减 0.5–1% 体重比较稳妥。减得太快，肌肉和水分流失更多，反弹风险也更高。如果连续几周掉得过快，可以适当加一点主食，让身体有恢复空间。',
      tip: '每周比较周均，下降 0.3–0.8 公斤属于正常范围。'
    },
    {
      id: 'strength-retention',
      category: '运动与训练',
      title: '减脂期为什么要练力量',
      body: '热量缺口下，身体可能同时消耗脂肪和肌肉。每周 2–3 次力量训练，配合足够蛋白质，能尽量保住肌肉。肌肉保住了，基础代谢才不会明显下降，复食后也更不容易反弹。',
      tip: '每周至少安排两次全身力量训练。'
    },
    {
      id: 'restaurant-menu',
      category: '饮食与营养',
      title: '外食点餐的简单顺序',
      body: '外食点餐可以先看菜单里的蒸、煮、烤类，再配一份蔬菜和一份蛋白质，主食按拳头量。火锅选清汤，多涮肉和菜，少喝汤底和蘸料。不必追求「最健康」，选一个比平时更好的版本就够了。',
      tip: '点餐先定蛋白质和蔬菜，再决定主食和饮料。'
    },
    {
      id: 'scale-anxiety',
      category: '心理与习惯',
      title: '别让体重数字影响情绪',
      body: '每天称重容易让情绪被数字牵着走。如果一次上涨就影响一整天，可以改成每周固定称 2–3 次，或者只看周均。体重只是指标之一，腰围、训练表现和精力同样重要。',
      tip: '情绪受体重影响时，改成每周固定两天称重。'
    },
    {
      id: 'plan-flexibility',
      category: '心理与习惯',
      title: '计划要能适应真实生活',
      body: '计划要能适应真实生活。加班、出差、聚餐都会打乱节奏，与其追求每天完美，不如提前想好「最低完成版」：比如再晚也记录饮食，没时间训练就走路。完成最低版，也比零强。',
      tip: '给自己写一个忙乱时的最低完成清单。'
    },
    {
      id: 'snack-planning',
      category: '饮食与营养',
      title: '零食也可以提前安排',
      body: '零食不是禁区，关键是提前安排。把每天 100–200 千卡留给喜欢的零食，比临时忍不住吃一大包更可控。选择有蛋白质或纤维的零食，比如酸奶、坚果、水果，饱腹感更好。',
      tip: '下午容易饿的话，提前准备一份小份加餐。'
    },
    {
      id: 'goal-weight',
      category: '体重与称重',
      title: '目标体重不是越低越好',
      body: '目标体重不是越低越好。过低的体重难以维持，也容易带来脱发、月经紊乱和疲劳。先设一个阶段性目标，比如先减 5%，达到后再评估身体状态和下一步计划。',
      tip: '把大目标拆成每 2–4 公斤一个阶段。'
    }
  ];

  const EXERCISE_INTENSITIES = {
    easy: { name: '轻松', factor: 0.85 },
    normal: { name: '适中', factor: 1 },
    hard: { name: '吃力', factor: 1.15 }
  };

  const EXERCISES = [
    { name: '快走', emoji: '🚶', met: 4.3, category: '有氧' },
    { name: '散步', emoji: '🚶', met: 3.0, category: '日常' },
    { name: '慢跑', emoji: '🏃', met: 7.0, category: '有氧' },
    {
      name: '跑步',
      emoji: '🏃',
      met: 9.8,
      category: '有氧',
      paces: [
        { id: '8', label: "8'00\"", met: 8.3 },
        { id: '6', label: "6'00\"", met: 9.8 },
        { id: '5', label: "5'00\"", met: 12.0 }
      ]
    },
    { name: '骑行', emoji: '🚴', met: 7.5, category: '有氧' },
    { name: '游泳', emoji: '🏊', met: 8.0, category: '有氧' },
    { name: '跳绳', emoji: '🪢', met: 11.0, category: '有氧' },
    { name: '椭圆机', emoji: '🏃', met: 5.0, category: '有氧' },
    { name: '划船机', emoji: '🚣', met: 7.0, category: '有氧' },
    { name: '爬楼机', emoji: '🪜', met: 9.0, category: '有氧' },
    { name: '有氧操', emoji: '💃', met: 6.5, category: '有氧' },
    { name: '瑜伽', emoji: '🧘', met: 2.5, category: '有氧' },
    { name: '拳击课', emoji: '🥊', met: 8.5, category: '有氧' },
    { name: '羽毛球', emoji: '🏸', met: 5.5, category: '球类' },
    { name: '篮球', emoji: '🏀', met: 8.0, category: '球类' },
    { name: '足球', emoji: '⚽', met: 7.0, category: '球类' },
    { name: '网球', emoji: '🎾', met: 7.3, category: '球类' },
    { name: '乒乓球', emoji: '🏓', met: 4.0, category: '球类' },
    { name: '爬楼梯', emoji: '🪜', met: 8.8, category: '日常' },
    { name: '家务', emoji: '🧹', met: 3.5, category: '日常' }
  ];

  const EXERCISE_CATEGORIES = ['全部', '有氧', '日常', '球类', '我的'];

  // 力量训练按容量与动作难度估算消耗，默认使用中等强度 MET。
  const STRENGTH_MET = 5.5;

  const TRAINING_TEMPLATES = {
    ppl: {
      name: '推 / 拉 / 腿 3 分化',
      hint: '周一推、周三拉、周五腿',
      rotation: ['push', 'pull', 'legs'],
      frequencies: [3, 4, 5]
    },
    upperLower: {
      name: '上下肢分化',
      hint: '上肢 / 下肢交替，适合每周 3-4 练',
      rotation: ['upper', 'lower'],
      frequencies: [3, 4]
    },
    full3: {
      name: '全身 3 练',
      hint: '每个训练日覆盖全身，适合新手',
      rotation: ['full'],
      frequencies: [3, 4]
    },
    five: {
      name: '5 分化',
      hint: '胸 / 背 / 腿 / 肩 / 手臂各一天',
      rotation: ['chest', 'back', 'legs', 'shoulders', 'arms'],
      frequencies: [5]
    }
  };

  const TRAINING_DAY_TYPES = {
    push: { name: '推', label: '推（胸 / 肩 / 三头）', parts: ['chest', 'shoulders', 'arms'], emoji: '💪' },
    pull: { name: '拉', label: '拉（背 / 二头）', parts: ['back', 'arms'], emoji: '🧗' },
    legs: { name: '腿', label: '腿（腿 / 臀 / 核心）', parts: ['legs', 'glutes', 'core'], emoji: '🦵' },
    upper: { name: '上肢', label: '上肢（胸 / 背 / 肩 / 手臂）', parts: ['chest', 'back', 'shoulders', 'arms'], emoji: '🏋️' },
    lower: { name: '下肢', label: '下肢（腿 / 臀 / 核心）', parts: ['legs', 'glutes', 'core'], emoji: '🦵' },
    full: { name: '全身', label: '全身（胸 / 背 / 腿）', parts: ['chest', 'back', 'legs'], emoji: '🔥' },
    chest: { name: '胸', label: '胸（胸 / 三头）', parts: ['chest'], emoji: '🏋️' },
    back: { name: '背', label: '背（背 / 二头）', parts: ['back'], emoji: '🧗' },
    shoulders: { name: '肩', label: '肩（肩 / 斜方）', parts: ['shoulders'], emoji: '🤸' },
    arms: { name: '手臂', label: '手臂（二头 / 三头）', parts: ['arms'], emoji: '💪' },
    rest: { name: '休息', label: '今天休息', parts: [], emoji: '🌿' }
  };

  const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];
  const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

  const TRAINING_LEVELS = {
    beginner: { name: '新手', count: 4, minutes: 30, hint: '4 个动作 · 约 30 分钟' },
    standard: { name: '标准', count: 6, minutes: 45, hint: '6 个动作 · 约 45 分钟' },
    full: { name: '完整', count: 9, minutes: 60, hint: '9 个动作 · 约 60 分钟' }
  };

  // 新手方案优先选动作门槛低、器械要求少的动作。
  const BEGINNER_ACTIONS = {
    chest: ['俯卧撑', '哑铃卧推', '哑铃飞鸟', '器械夹胸'],
    back: ['高位下拉', '单臂哑铃划船', '坐姿绳索划船', '面拉'],
    legs: ['腿举', '箭步蹲', '俯卧腿弯举', '站姿提踵'],
    shoulders: ['哑铃推举', '哑铃侧平举', '俯身反向飞鸟', '器械推肩'],
    arms: ['哑铃弯举', '绳索下压', '锤式弯举', '窄距俯卧撑'],
    core: ['平板支撑', '死虫式', '卷腹', '侧平板支撑'],
    glutes: ['臀桥', '侧卧抬腿', '髋外展', '绳索后踢腿'],
    full: ['高脚杯深蹲', '登山跑', '波比跳', '农夫行走']
  };

  const ACTION_GUIDES = {
    '哑铃卧推': {
      level: '新手', demo: 'push', alternatives: ['俯卧撑', '器械夹胸'],
      points: ['肩胛后收下沉，双脚踩稳地面', '下放至肘约 90°，控制 2 秒', '推起时呼气，肘部不要完全锁死'],
      mistake: '常见错误：耸肩、手腕过度后折、只做半程。'
    },
    '上斜哑铃卧推': {
      level: '新手', demo: 'push', alternatives: ['俯卧撑', '哑铃卧推'],
      points: ['凳面调到约 30°，不要过高', '上胸主动迎向推起的哑铃', '保持脚掌踩稳、臀部贴凳'],
      mistake: '常见错误：角度过高变成推肩、肩部前顶。'
    },
    '俯卧撑': {
      level: '新手', demo: 'push', alternatives: ['跪姿俯卧撑', '哑铃卧推'],
      points: ['头、髋、踝保持一条直线', '肘部外展约 45°，不要完全打开', '胸口接近地面后推回'],
      mistake: '常见错误：塌腰、只低头不沉胸。'
    },
    '引体向上': {
      level: '高阶', demo: 'pull', alternatives: ['高位下拉', '弹力带辅助引体'],
      points: ['先沉肩，再用手肘向下拉', '胸口靠近横杆，不要甩腿借力', '下放时控制到手臂接近伸直'],
      mistake: '常见错误：耸肩、半程、下落完全放松。'
    },
    '杠铃划船': {
      level: '进阶', demo: 'pull', alternatives: ['单臂哑铃划船', '坐姿绳索划船'],
      points: ['髋部后移，背部保持中立', '拉向腹部，肘部贴近身体', '顶端夹紧肩胛，不要耸肩'],
      mistake: '常见错误：腰背弓起、用惯性甩动杠铃。'
    },
    '高位下拉': {
      level: '新手', demo: 'pull', alternatives: ['弹力带下拉', '引体向上'],
      points: ['肩胛先下沉，再屈肘下拉', '拉至锁骨附近即可', '缓慢回放，不要让配重砸回'],
      mistake: '常见错误：身体大幅后仰、拉到颈后。'
    },
    '深蹲': {
      level: '进阶', demo: 'squat', alternatives: ['高脚杯深蹲', '腿举'],
      points: ['双脚与肩同宽，膝盖与脚尖同向', '髋部后移下蹲，保持躯干稳定', '全脚掌发力站起，呼气'],
      mistake: '常见错误：膝盖内扣、脚跟抬起、腰部弯曲。'
    },
    '罗马尼亚硬拉': {
      level: '进阶', demo: 'hinge', alternatives: ['哑铃硬拉', '俯卧腿弯举'],
      points: ['微屈膝，髋部向后推', '杠铃贴近腿部下放', '感受腘绳肌拉伸后夹臀站起'],
      mistake: '常见错误：变成深蹲、弓背、杠铃远离身体。'
    },
    '箭步蹲': {
      level: '新手', demo: 'squat', alternatives: ['徒手箭步蹲', '台阶登阶'],
      points: ['前脚踩稳，前膝对准脚尖', '下蹲时后膝轻触地面附近', '前脚发力站起，保持骨盆稳定'],
      mistake: '常见错误：前膝内扣、身体左右晃动。'
    },
    '腿举': {
      level: '新手', demo: 'squat', alternatives: ['徒手深蹲', '高脚杯深蹲'],
      points: ['腰背贴紧靠垫', '下放至膝角约 90°', '蹬起时不要锁死膝盖'],
      mistake: '常见错误：臀部离开靠垫、膝盖内扣。'
    },
    '哑铃推举': {
      level: '新手', demo: 'push', alternatives: ['器械推肩', '哑铃侧平举'],
      points: ['核心收紧，肋骨不要外翻', '哑铃从耳侧向上推', '下放时控制，不要耸肩'],
      mistake: '常见错误：腰部过度反弓、耸肩借力。'
    },
    '哑铃侧平举': {
      level: '新手', demo: 'raise', alternatives: ['绳索侧平举', '器械侧平举'],
      points: ['小重量，肘部微屈固定', '用肩部带动手臂外展', '抬至肩高即可，控制下放'],
      mistake: '常见错误：甩动身体、耸肩、抬得过高。'
    },
    '杠铃臀推': {
      level: '进阶', demo: 'hinge', alternatives: ['臀桥', '单腿臀桥'],
      points: ['下巴微收，视线看向前方', '脚跟发力顶髋', '顶峰夹紧臀部 1 秒'],
      mistake: '常见错误：用腰代偿、膝盖内扣。'
    },
    '臀桥': {
      level: '新手', demo: 'hinge', alternatives: ['单腿臀桥', '杠铃臀推'],
      points: ['脚掌踩稳，膝盖对准脚尖', '脚跟发力把髋顶起', '顶峰收紧臀部，不要用腰顶'],
      mistake: '常见错误：顶得过高、腰部酸痛。'
    },
    '哑铃弯举': {
      level: '新手', demo: 'arms', alternatives: ['锤式弯举', '绳索弯举'],
      points: ['大臂固定在体侧', '弯举时呼气，控制下放', '肩膀放松，不要前后晃'],
      mistake: '常见错误：甩动借力、大臂前移。'
    },
    '绳索下压': {
      level: '新手', demo: 'arms', alternatives: ['窄距俯卧撑', '哑铃颈后臂屈伸'],
      points: ['肘部夹紧体侧，不要外张', '下压至手臂伸直', '回放时控制，保持大臂不动'],
      mistake: '常见错误：耸肩、身体前倾借力。'
    },
    '平板支撑': {
      level: '新手', demo: 'core', alternatives: ['死虫式', '侧平板支撑'],
      points: ['头、肩、髋、踝成一条直线', '腹部持续收紧，正常呼吸', '感到腰部代偿就提前结束'],
      mistake: '常见错误：塌腰、撅臀、憋气。'
    },
    '死虫式': {
      level: '新手', demo: 'core', alternatives: ['平板支撑', '仰卧抬腿'],
      points: ['腰背贴地，腹部收紧', '对侧手脚缓慢伸展', '呼气伸展，吸气回位'],
      mistake: '常见错误：腰部拱起、动作过快。'
    },
    '壶铃摆动': {
      level: '高阶', demo: 'hinge', alternatives: ['哑铃硬拉', '臀桥'],
      points: ['髋部铰链发力，不是用手臂抬', '壶铃摆至胸高，核心收紧', '站直时夹臀，保持背部中立'],
      mistake: '常见错误：深蹲式摆动、腰部反弓。'
    },
    '波比跳': {
      level: '进阶', demo: 'full', alternatives: ['登山跑', '开合跳'],
      points: ['落地时屈膝缓冲', '撑地时核心收紧，避免塌腰', '按自己的节奏完成，不追求速度'],
      mistake: '常见错误：落地砸膝、撑地塌腰。'
    },
    '站姿提踵': {
      level: '新手', demo: 'raise', alternatives: ['腿举机提踵', '坐姿提踵'],
      points: ['前脚掌踩稳，膝盖自然伸展', '顶峰收缩停 1 秒', '缓慢下放到小腿有拉伸感'],
      mistake: '常见错误：弹震借力、幅度过小。'
    }
  };

  const WARMUP_ACTIONS = [
    { name: '原地快走', emoji: '🚶', duration: '3 分钟', seconds: 180, tip: '摆臂抬腿，逐渐提高心率。' },
    { name: '开合跳', emoji: '🤸', duration: '2 组 × 30 秒', seconds: 60, tip: '落地缓冲，肩髋充分打开。' },
    { name: '肩关节环绕', emoji: '🔄', duration: '前后各 10 次', seconds: 45, tip: '小幅度开始，逐渐加大绕环。' },
    { name: '髋关节环绕', emoji: '🌀', duration: '前后各 10 次', seconds: 45, tip: '扶墙保持平衡，缓慢可控。' },
    { name: '动态弓步转体', emoji: '🧘', duration: '每侧 8 次', seconds: 60, tip: '弓步下蹲同时转体，激活髋部与核心。' },
    { name: '手臂绕环', emoji: '💪', duration: '前后各 10 次', seconds: 45, tip: '双臂伸直，由小到大绕环。' }
  ];

  const COOLDOWN_ACTIONS = [
    { name: '胸部门框拉伸', emoji: '🚪', seconds: 60, tip: '前臂贴门框，身体轻转，拉伸胸肌。' },
    { name: '背阔肌拉伸', emoji: '🧗', seconds: 60, tip: '双手扶墙，髋部后移，感受背侧拉伸。' },
    { name: '大腿前侧拉伸', emoji: '🦵', seconds: 60, tip: '单脚站立，握住脚踝贴近臀部。' },
    { name: '腘绳肌拉伸', emoji: '🧘', seconds: 60, tip: '屈髋向前，背部保持平直。' },
    { name: '婴儿式放松', emoji: '🌿', seconds: 60, tip: '跪坐后身体前趴，深呼吸放松肩背。' }
  ];

  const TRAINING_PLANS = {
    chest: {
      name: '胸部',
      emoji: '🏋️',
      minutes: 55,
      actions: [
        { name: '哑铃卧推', equipment: '哑铃', scheme: '4 组 × 10-12 次', tip: '肩胛骨收紧，控制下放，胸部发力推起。', muscles: ['chest', 'triceps'] },
        { name: '上斜哑铃卧推', equipment: '哑铃', scheme: '3 组 × 10-12 次', tip: '凳面约 30°，重点刺激上胸。', muscles: ['chest', 'frontDelts'] },
        { name: '俯卧撑', equipment: '徒手', scheme: '3 组 × 12-15 次', tip: '身体成直线，核心收紧，肘部外展约 45°。', muscles: ['chest', 'triceps', 'abs'] },
        { name: '哑铃飞鸟', equipment: '哑铃', scheme: '3 组 × 12-15 次', tip: '手肘微屈固定，感受胸肌拉伸与收缩。', muscles: ['chest'] },
        { name: '双杠臂屈伸', equipment: '器械', scheme: '3 组 × 8-12 次', tip: '身体略前倾，下放至肩部舒适的深度。', muscles: ['chest', 'triceps'] },
        { name: '器械夹胸', equipment: '器械', scheme: '3 组 × 12-15 次', tip: '肘部保持微屈，顶峰停顿 1 秒。', muscles: ['chest'] },
        { name: '下斜哑铃卧推', equipment: '哑铃', scheme: '3 组 × 10-12 次', tip: '凳面下斜约 15°，重点刺激下胸。', muscles: ['chest', 'triceps'] },
        { name: '哑铃仰卧上拉', equipment: '哑铃', scheme: '3 组 × 12-15 次', tip: '保持微屈肘，感受胸廓充分伸展。', muscles: ['chest', 'lats'] },
        { name: '宽距俯卧撑', equipment: '徒手', scheme: '3 组 × 10-15 次', tip: '双手略宽于肩，控制下放速度。', muscles: ['chest', 'frontDelts'] }
      ]
    },
    back: {
      name: '背部',
      emoji: '🧗',
      minutes: 55,
      actions: [
        { name: '引体向上', equipment: '徒手', scheme: '4 组 × 6-10 次', tip: '先沉肩再拉，避免耸肩借力。', muscles: ['lats', 'biceps', 'forearms'] },
        { name: '杠铃划船', equipment: '杠铃', scheme: '4 组 × 8-12 次', tip: '背角约 45°，拉向腹部，保持脊柱中立。', muscles: ['lats', 'traps', 'lowerBack'] },
        { name: '单臂哑铃划船', equipment: '哑铃', scheme: '3 组 × 10-12 次/侧', tip: '手撑凳面，肘部贴近身体向后拉。', muscles: ['lats', 'biceps'] },
        { name: '高位下拉', equipment: '器械', scheme: '3 组 × 10-12 次', tip: '肩胛先下沉，拉至锁骨附近。', muscles: ['lats', 'biceps'] },
        { name: '面拉', equipment: '绳索', scheme: '3 组 × 12-15 次', tip: '拉向面部，肩胛后缩，强化上背与后束。', muscles: ['rearDelts', 'traps'] },
        { name: '坐姿绳索划船', equipment: '绳索', scheme: '3 组 × 10-12 次', tip: '挺胸收腹，肘部向后拉，肩胛夹紧。', muscles: ['lats', 'traps'] },
        { name: 'T 杠划船', equipment: '杠铃', scheme: '4 组 × 8-12 次', tip: '胸部贴垫，拉起时避免耸肩。', muscles: ['lats', 'traps'] },
        { name: '直臂下压', equipment: '绳索', scheme: '3 组 × 12-15 次', tip: '肘部微屈固定，感受背阔肌发力下压。', muscles: ['lats', 'triceps'] },
        { name: '反向飞鸟', equipment: '哑铃', scheme: '3 组 × 12-15 次', tip: '俯身稳定躯干，肩胛后缩抬起双臂。', muscles: ['rearDelts', 'traps'] }
      ]
    },
    legs: {
      name: '腿部',
      emoji: '🦵',
      minutes: 60,
      actions: [
        { name: '深蹲', equipment: '杠铃', scheme: '4 组 × 8-12 次', tip: '膝盖与脚尖同向，蹲至大腿接近平行。', muscles: ['quads', 'glutes', 'abs'] },
        { name: '罗马尼亚硬拉', equipment: '杠铃', scheme: '4 组 × 8-12 次', tip: '髋部后移，杠铃贴腿，感受腘绳肌拉伸。', muscles: ['hamstrings', 'glutes', 'lowerBack'] },
        { name: '箭步蹲', equipment: '哑铃', scheme: '3 组 × 10-12 次/侧', tip: '前膝对准脚尖，后膝轻触地面。', muscles: ['quads', 'glutes'] },
        { name: '腿举', equipment: '器械', scheme: '3 组 × 10-15 次', tip: '下放至膝角约 90°，不要锁死膝盖。', muscles: ['quads', 'glutes'] },
        { name: '站姿提踵', equipment: '哑铃', scheme: '4 组 × 15-20 次', tip: '顶峰收缩，缓慢下放，充分伸展小腿。', muscles: ['calves'] },
        { name: '腿屈伸', equipment: '器械', scheme: '3 组 × 12-15 次', tip: '顶峰停顿，缓慢下放，避免惯性甩动。', muscles: ['quads'] },
        { name: '俯卧腿弯举', equipment: '器械', scheme: '3 组 × 12-15 次', tip: '髋部贴垫，收紧腘绳肌完成弯举。', muscles: ['hamstrings'] },
        { name: '颈前深蹲', equipment: '杠铃', scheme: '4 组 × 8-10 次', tip: '杠铃置于锁骨前，保持躯干直立。', muscles: ['quads', 'abs'] },
        { name: '相扑深蹲', equipment: '哑铃', scheme: '3 组 × 10-12 次', tip: '站距宽、脚尖外展，髋部下沉。', muscles: ['quads', 'glutes'] }
      ]
    },
    shoulders: {
      name: '肩部',
      emoji: '🤸',
      minutes: 45,
      actions: [
        { name: '哑铃推举', equipment: '哑铃', scheme: '4 组 × 8-12 次', tip: '核心收紧，推起时不要耸肩。', muscles: ['frontDelts', 'triceps'] },
        { name: '哑铃侧平举', equipment: '哑铃', scheme: '4 组 × 12-15 次', tip: '小重量，肘部微屈，抬至肩高即可。', muscles: ['sideDelts'] },
        { name: '俯身反向飞鸟', equipment: '哑铃', scheme: '3 组 × 12-15 次', tip: '俯身保持背部平直，肩胛后缩。', muscles: ['rearDelts', 'traps'] },
        { name: '哑铃前平举', equipment: '哑铃', scheme: '3 组 × 12-15 次', tip: '交替上抬，控制下放，避免甩动。', muscles: ['frontDelts'] },
        { name: '杠铃耸肩', equipment: '杠铃', scheme: '3 组 × 12-15 次', tip: '肩部垂直上提，顶峰停一拍。', muscles: ['traps'] },
        { name: '阿诺德推举', equipment: '哑铃', scheme: '3 组 × 10-12 次', tip: '旋转手腕由前推向上，控制离心。', muscles: ['frontDelts', 'sideDelts'] },
        { name: '绳索侧平举', equipment: '绳索', scheme: '3 组 × 12-15 次', tip: '身体稳定，用肩部带动手臂外展。', muscles: ['sideDelts'] },
        { name: '面拉', equipment: '绳索', scheme: '3 组 × 12-15 次', tip: '拉向面部，肩胛后缩，强化后束。', muscles: ['rearDelts', 'traps'] },
        { name: '器械推肩', equipment: '器械', scheme: '3 组 × 10-12 次', tip: '背部贴垫，推至手臂接近伸直。', muscles: ['frontDelts', 'triceps'] }
      ]
    },
    arms: {
      name: '手臂',
      emoji: '💪',
      minutes: 45,
      actions: [
        { name: '哑铃弯举', equipment: '哑铃', scheme: '4 组 × 10-12 次', tip: '固定大臂，控制下放，二头肌发力。', muscles: ['biceps', 'forearms'] },
        { name: '锤式弯举', equipment: '哑铃', scheme: '3 组 × 10-12 次', tip: '掌心相对，兼顾肱桡肌与前臂。', muscles: ['biceps', 'forearms'] },
        { name: '绳索下压', equipment: '绳索', scheme: '4 组 × 10-12 次', tip: '肘部夹紧体侧，下压至手臂伸直。', muscles: ['triceps'] },
        { name: '仰卧臂屈伸', equipment: '哑铃', scheme: '3 组 × 10-12 次', tip: '大臂固定，下放到额头上方。', muscles: ['triceps'] },
        { name: '窄距俯卧撑', equipment: '徒手', scheme: '3 组 × 8-12 次', tip: '双手略窄于肩，肘部贴近身体。', muscles: ['triceps', 'chest'] },
        { name: '集中弯举', equipment: '哑铃', scheme: '3 组 × 10-12 次', tip: '肘部抵住大腿内侧，孤立二头肌。', muscles: ['biceps'] },
        { name: '牧师凳弯举', equipment: '器械', scheme: '3 组 × 10-12 次', tip: '大臂贴垫，控制下放，避免甩动。', muscles: ['biceps'] },
        { name: '过顶绳索臂屈伸', equipment: '绳索', scheme: '3 组 × 10-12 次', tip: '大臂贴近耳侧，充分伸展三头肌。', muscles: ['triceps'] },
        { name: '反握弯举', equipment: '杠铃', scheme: '3 组 × 12-15 次', tip: '掌心向下握杠，强化前臂与肱桡肌。', muscles: ['forearms', 'biceps'] }
      ]
    },
    core: {
      name: '核心',
      emoji: '🧘',
      minutes: 35,
      actions: [
        { name: '平板支撑', equipment: '徒手', scheme: '3 组 × 30-60 秒', tip: '头、肩、髋、踝成直线，核心持续收紧。', muscles: ['abs', 'obliques'] },
        { name: '死虫式', equipment: '徒手', scheme: '3 组 × 10-12 次/侧', tip: '腰背贴地，对侧手脚缓慢伸展。', muscles: ['abs'] },
        { name: '卷腹', equipment: '徒手', scheme: '3 组 × 15-20 次', tip: '下背贴地，呼气时卷起上背。', muscles: ['abs'] },
        { name: '俄罗斯转体', equipment: '徒手', scheme: '3 组 × 15-20 次', tip: '转动来自躯干，不要只甩手臂。', muscles: ['abs', 'obliques'] },
        { name: '悬垂举腿', equipment: '器械', scheme: '3 组 × 8-12 次', tip: '避免摆动，骨盆后倾卷起双腿。', muscles: ['abs', 'hips'] },
        { name: '侧平板支撑', equipment: '徒手', scheme: '3 组 × 30 秒/侧', tip: '身体成直线，髋部不要下沉。', muscles: ['abs', 'obliques'] },
        { name: '自行车卷腹', equipment: '徒手', scheme: '3 组 × 12-16 次/侧', tip: '对侧肘膝相触，控制节奏。', muscles: ['abs', 'obliques'] },
        { name: '健腹轮', equipment: '器械', scheme: '3 组 × 8-12 次', tip: '收紧核心，避免塌腰，缓慢推出。', muscles: ['abs'] },
        { name: '仰卧抬腿', equipment: '徒手', scheme: '3 组 × 12-15 次', tip: '下背贴地，缓慢抬放双腿。', muscles: ['abs', 'hips'] }
      ]
    },
    glutes: {
      name: '臀部',
      emoji: '🍑',
      minutes: 50,
      actions: [
        { name: '臀桥', equipment: '徒手', scheme: '4 组 × 12-15 次', tip: '脚跟发力顶髋，顶峰夹紧臀部。', muscles: ['glutes'] },
        { name: '杠铃臀推', equipment: '杠铃', scheme: '4 组 × 8-12 次', tip: '下巴微收，髋部顶至躯干与大腿成直线。', muscles: ['glutes', 'hamstrings'] },
        { name: '保加利亚分腿蹲', equipment: '哑铃', scheme: '3 组 × 8-12 次/侧', tip: '重心落在前腿，下蹲时保持躯干稳定。', muscles: ['glutes', 'quads'] },
        { name: '侧卧抬腿', equipment: '徒手', scheme: '3 组 × 15-20 次/侧', tip: '脚尖朝前，缓慢上抬，避免髋部翻转。', muscles: ['glutes'] },
        { name: '相扑硬拉', equipment: '杠铃', scheme: '4 组 × 8-10 次', tip: '站距略宽，膝盖外展，髋部发力站起。', muscles: ['glutes', 'hamstrings'] },
        { name: '绳索后踢腿', equipment: '绳索', scheme: '3 组 × 12-15 次/侧', tip: '身体稳定，用臀部发力向后踢腿。', muscles: ['glutes'] },
        { name: '髋外展', equipment: '器械', scheme: '3 组 × 15-20 次', tip: '上身稳定，控制外展与回收。', muscles: ['glutes'] },
        { name: '单腿臀桥', equipment: '徒手', scheme: '3 组 × 10-12 次/侧', tip: '骨盆保持水平，单侧臀部发力顶髋。', muscles: ['glutes', 'hamstrings'] },
        { name: '台阶登阶', equipment: '哑铃', scheme: '3 组 × 10-12 次/侧', tip: '全脚掌踩实台阶，髋部发力站起。', muscles: ['glutes', 'quads'] }
      ]
    },
    full: {
      name: '全身',
      emoji: '🔥',
      minutes: 40,
      actions: [
        { name: '波比跳', equipment: '徒手', scheme: '3 组 × 10-12 次', tip: '落地缓冲，动作连贯，保持呼吸节奏。', muscles: ['chest', 'quads', 'glutes', 'abs'] },
        { name: '壶铃摆动', equipment: '壶铃', scheme: '3 组 × 15-20 次', tip: '髋部铰链发力，壶铃摆至胸高。', muscles: ['glutes', 'hamstrings', 'lowerBack'] },
        { name: '高脚杯深蹲', equipment: '哑铃', scheme: '3 组 × 10-12 次', tip: '双手抱铃贴胸，保持躯干直立。', muscles: ['quads', 'glutes', 'abs'] },
        { name: '登山跑', equipment: '徒手', scheme: '3 组 × 30 秒', tip: '肩部稳定，交替提膝，核心收紧。', muscles: ['abs', 'quads'] },
        { name: '战绳', equipment: '器械', scheme: '3 组 × 30 秒', tip: '膝微屈，核心稳定，双臂快速交替甩绳。', muscles: ['frontDelts', 'abs'] },
        { name: '土耳其起立', equipment: '壶铃', scheme: '3 组 × 3-5 次/侧', tip: '动作分步完成，始终保持壶铃稳定。', muscles: ['frontDelts', 'abs', 'glutes'] },
        { name: '农夫行走', equipment: '哑铃', scheme: '3 组 × 30-40 米', tip: '挺胸收腹，小步稳定前行，不要耸肩。', muscles: ['forearms', 'traps', 'abs'] },
        { name: '药球砸地', equipment: '药球', scheme: '3 组 × 10-12 次', tip: '举过头顶后快速下砸，核心收紧。', muscles: ['abs', 'frontDelts'] },
        { name: '跳箱', equipment: '徒手', scheme: '3 组 × 8-10 次', tip: '轻落地，膝盖缓冲，逐步增加箱高。', muscles: ['quads', 'glutes', 'calves'] }
      ]
    }
  };

  function inferActionDemo(name) {
    if (/卧推|推举|俯卧撑|臂屈伸|双杠|推肩/.test(name)) return 'push';
    if (/划船|下拉|引体|面拉|飞鸟|平举|下压/.test(name)) return 'pull';
    if (/深蹲|腿举|箭步|登阶|跳箱|腿屈伸/.test(name)) return 'squat';
    if (/硬拉|臀推|臀桥|后踢|外展|壶铃摆/.test(name)) return 'hinge';
    if (/弯举|下压|臂屈伸/.test(name)) return 'arms';
    if (/提踵|抬腿|侧平举/.test(name)) return 'raise';
    if (/平板|卷腹|抬腿|死虫|转体|登山|波比|战绳/.test(name)) return 'core';
    return 'full';
  }

  function inferActionAlternatives(action) {
    const rules = [
      [/卧推|推胸|夹胸/, ['俯卧撑', '器械夹胸', '哑铃飞鸟']],
      [/飞鸟|平举/, ['器械夹胸', '绳索侧平举', '哑铃推举']],
      [/划船|下拉|引体/, ['高位下拉', '单臂哑铃划船', '坐姿绳索划船']],
      [/深蹲|腿举|箭步|登阶/, ['徒手深蹲', '腿举', '箭步蹲']],
      [/硬拉|臀推|臀桥|后踢|外展/, ['臀桥', '保加利亚分腿蹲', '俯卧腿弯举']],
      [/弯举/, ['锤式弯举', '绳索弯举', '集中弯举']],
      [/下压|臂屈伸/, ['窄距俯卧撑', '绳索下压', '哑铃卧推']],
      [/推举|推肩/, ['哑铃推举', '器械推肩', '哑铃侧平举']],
      [/提踵/, ['腿举机提踵', '坐姿提踵', '站姿提踵']],
      [/平板|卷腹|抬腿|死虫|转体|登山/, ['平板支撑', '死虫式', '仰卧抬腿']]
    ];
    const names = [];
    rules.forEach(([pattern, options]) => {
      if (pattern.test(action.name)) options.forEach((name) => names.push(name));
    });
    const fallback = action.equipment === '徒手'
      ? ['徒手深蹲', '俯卧撑', '平板支撑']
      : ['徒手深蹲', '俯卧撑', '高位下拉'];
    return [...new Set([...names, ...fallback])]
      .filter((name) => name !== action.name)
      .slice(0, 3);
  }

  function inferActionPoints(action) {
    const name = action.name;
    if (/卧推|推举|俯卧撑|推肩|臂屈伸/.test(name)) {
      return ['肩胛后收下沉，保持躯干稳定', '下放 2 秒，推起时呼气', '肘部不要完全锁死，保持可控'];
    }
    if (/划船|下拉|引体|面拉/.test(name)) {
      return ['先沉肩，再用背部和手肘发力', '拉向身体，顶端夹紧肩胛', '回放时控制，不要被重量拉走'];
    }
    if (/深蹲|腿举|箭步|登阶/.test(name)) {
      return ['膝盖与脚尖同向，避免内扣', '核心收紧，保持背部中立', '全脚掌发力，控制离心'];
    }
    if (/硬拉|臀推|臀桥|后踢|外展/.test(name)) {
      return ['用髋部铰链，不要用腰代偿', '顶端夹紧臀部停 1 秒', '保持脊柱中立，重量可控'];
    }
    if (/弯举|下压|臂屈伸/.test(name)) {
      return ['大臂固定，只让前臂移动', '控制下放 2-3 秒', '肩膀放松，不要甩动借力'];
    }
    if (/平板|卷腹|抬腿|死虫|转体|登山/.test(name)) {
      return ['腰背保持稳定，正常呼吸', '动作缓慢可控，不追求次数', '感到腰部代偿就减幅度或停止'];
    }
    if (/提踵/.test(name)) {
      return ['前脚掌踩稳，顶峰停 1 秒', '全幅度完成，缓慢下放', '保持身体稳定，不要弹震'];
    }
    return ['动作全程可控，保留 1-2 次余力', '呼吸顺畅，不要憋气', '出现疼痛立即停止并调整'];
  }

  function inferActionMistake(action) {
    if (/卧推|推举|俯卧撑|推肩/.test(action.name)) return '常见错误：耸肩、手腕后折、下放失控。';
    if (/划船|下拉|引体/.test(action.name)) return '常见错误：耸肩、用惯性甩动、只做半程。';
    if (/深蹲|腿举|箭步/.test(action.name)) return '常见错误：膝盖内扣、脚跟离地、弓背。';
    if (/硬拉|臀推|臀桥/.test(action.name)) return '常见错误：腰部反弓或用腰代替髋部发力。';
    if (/弯举|下压|臂屈伸/.test(action.name)) return '常见错误：甩动借力、大臂前后晃动。';
    if (/平板|卷腹|抬腿|死虫|转体/.test(action.name)) return '常见错误：塌腰、憋气、动作过快。';
    if (/提踵/.test(action.name)) return '常见错误：弹震借力、幅度过小。';
    return '常见错误：重量过大导致动作变形，或忽略热身直接上强度。';
  }

  function enrichTrainingPlans() {
    Object.entries(TRAINING_PLANS).forEach(([partKey, part]) => {
      part.actions.forEach((action, index) => {
        const guide = ACTION_GUIDES[action.name] || {};
        const hard = /引体|双杠|土耳其|颈前|保加利亚|健腹轮|壶铃摆动|杠铃臀推|跳箱|波比跳|战绳/.test(action.name);
        action.level = action.level || guide.level || (hard ? '高阶' : action.equipment === '杠铃' ? '进阶' : index >= 6 ? '进阶' : '新手');
        action.levelClass = action.level === '高阶' ? 'advanced' : action.level === '进阶' ? 'intermediate' : 'beginner';
        action.demo = action.demo || guide.demo || inferActionDemo(action.name);
        action.alternatives = action.alternatives || guide.alternatives || inferActionAlternatives(action);
        action.points = action.points || guide.points || inferActionPoints(action);
        action.mistake = action.mistake || guide.mistake || inferActionMistake(action);
        const compound = /深蹲|硬拉|卧推|划船|推举|引体|臀推|双杠/.test(action.name);
        const isolation = /侧平举|前平举|飞鸟|弯举|下压|臂屈伸|腿屈伸|腿弯举|提踵|后踢|外展|面拉|卷腹|平板|抬腿|死虫|转体/.test(action.name);
        action.rest = action.rest || (compound ? 120 : isolation || partKey === 'arms' || partKey === 'core' ? 60 : 90);
      });
    });
  }

  enrichTrainingPlans();

  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

  let state = loadState();
  let activeRange = '30';
  let weightChartMode = 'average';
  let photoRevealStage = 0;
  let reportPeriod = 'week';
  // 周报/月报期次偏移：0 = 最近一个完整周期，越大越早
  let reportOffset = 0;
  let pendingImport = null;
  let reminderLoop = null;
  let activeFilter = 'all';
  let searchTerm = '';
  let selectedMealType = 'lunch';
  // 食物库快捷分组：all 全部 / often 常吃 / recent 最近（与搜索词、分类 chip 三者取交集）
  let quickFilter = 'all';
  let pendingRecalc = null;
  let editingWorkoutKey = null;
  let workoutDraft = [];
  let workoutDraftUnit = '次';
  // 力量训练当前查看的日期（T-025）：默认今天，可切到过去补记；与饮食页 viewDate 各自独立。
  let workoutViewDate = dateKey();
  let activityTab = 'cardio';
  // 动作库筛选状态：部位 / 器械 / 难度 + 搜索词取交集，与饮食页筛选口径一致；
  // favorite 是独立的收藏开关（T-027），与其它筛选取交集
  const libraryFilter = { part: 'all', equipment: 'all', level: 'all', term: '', favorite: false };
  let actionLibraryCache = null;
  let activityPeriod = 'week';
  let exerciseCategoryFilter = '全部';
  let selectedIntensity = 'normal';
  let selectedPace = '6';
  let editingExerciseId = null;
  let selectedTrainingLevel = 'standard';
  let restTimer = { total: 90, remaining: 90, endsAt: 0, label: '组间休息', running: false };
  let restTimerLoop = null;
  // 跟练会话只放内存：{ key, action, partKey, totalSets, cursor(下一组 1-based), phase }；落盘的只有组次记录。
  let followState = null;
  let followDialog = null;
  let sessionLoop = null;
  let cooldownOpen = false;
  let planEditorOpen = false;
  let planDraft = { template: 'ppl', frequency: 3 };
  let workoutDraftNote = '';
  let workoutLastCache = null;
  let toastTimer = null;
  let resizeTimer = null;

  /* ------------------------------------------------------------------------
     工具函数
     ------------------------------------------------------------------------ */

  function pad(value) {
    return String(value).padStart(2, '0');
  }

  function dateKey(date = new Date()) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }

  function parseDateKey(key) {
    const parts = key.split('-').map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function addDays(date, days) {
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    next.setDate(next.getDate() + days);
    return next;
  }

  function clamp(value, min, max) {
    const number = Number(value);
    if (!Number.isFinite(number)) return min;
    return Math.min(Math.max(number, min), max);
  }

  function numOr(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) && number > 0 ? number : fallback;
  }

  function formatNumber(value) {
    return Math.round(value).toLocaleString('zh-CN');
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => {
      const map = {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      };
      return map[character];
    });
  }

  function validTime(value, fallback) {
    return /^\d{2}:\d{2}$/.test(String(value || '')) ? String(value) : fallback;
  }

  function normalizeReminders(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const waterTimes = Array.isArray(source.water && source.water.times)
      ? source.water.times.map((time, index) => validTime(time, DEFAULT_REMINDERS.water.times[index] || '10:00')).slice(0, 4)
      : [...DEFAULT_REMINDERS.water.times];
    while (waterTimes.length < 4) waterTimes.push(DEFAULT_REMINDERS.water.times[waterTimes.length]);
    return {
      weigh: {
        enabled: source.weigh ? source.weigh.enabled !== false : DEFAULT_REMINDERS.weigh.enabled,
        time: validTime(source.weigh && source.weigh.time, DEFAULT_REMINDERS.weigh.time)
      },
      water: {
        enabled: source.water ? source.water.enabled !== false : DEFAULT_REMINDERS.water.enabled,
        times: waterTimes
      },
      meal: {
        enabled: source.meal ? source.meal.enabled !== false : DEFAULT_REMINDERS.meal.enabled,
        time: validTime(source.meal && source.meal.time, DEFAULT_REMINDERS.meal.time)
      },
      weekly: {
        enabled: source.weekly ? source.weekly.enabled !== false : DEFAULT_REMINDERS.weekly.enabled,
        time: validTime(source.weekly && source.weekly.time, DEFAULT_REMINDERS.weekly.time)
      },
      quietStart: validTime(source.quietStart, DEFAULT_REMINDERS.quietStart),
      quietEnd: validTime(source.quietEnd, DEFAULT_REMINDERS.quietEnd)
    };
  }

  function normalizeMacroPercents(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const pick = (value) => clamp(Math.round(Number(value)) || 0, 0, 100);
    return { protein: pick(source.protein), carbs: pick(source.carbs), fat: pick(source.fat) };
  }

  function normalizeSettings(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const units = source.units && typeof source.units === 'object' ? source.units : {};
    const refundRateRaw = Number(source.refundRate);
    const macroMode = source.macroMode === 'custom' ? 'custom' : 'auto';
    const macroPreset = ['balanced', 'highProtein', 'lowCarb', 'manual'].includes(source.macroPreset)
      ? source.macroPreset
      : 'balanced';
    const macroPercents = macroPreset === 'manual'
      ? normalizeMacroPercents(source.macroPercents)
      : { ...MACRO_PRESETS[macroPreset] };
    // 周末热量银行：默认关闭；工作日下调量默认 100 kcal（0–300 可调）
    const weekendBankRaw = source.weekendBank && typeof source.weekendBank === 'object'
      ? source.weekendBank
      : {};
    const weekendCutRaw = Number(weekendBankRaw.weekdayCut);
    // 阶段里程碑步长（2–5 kg，默认 3）；休息周（可选，默认关，每 6–16 周安排 1 周，默认 10）。
    const restWeekRaw = source.restWeek && typeof source.restWeek === 'object' ? source.restWeek : {};
    const restIntervalRaw = Number(restWeekRaw.intervalWeeks);
    const milestoneStepRaw = Number(source.milestoneStep);
    return {
      refundRate: Number.isFinite(refundRateRaw) ? clamp(refundRateRaw, 0, 1) : 0.5,
      trainingLevel: ['beginner', 'standard', 'full'].includes(source.trainingLevel)
        ? source.trainingLevel
        : 'standard',
      weekendBank: {
        enabled: weekendBankRaw.enabled === true,
        weekdayCut: Number.isFinite(weekendCutRaw) ? clamp(Math.round(weekendCutRaw), 0, 300) : 100
      },
      restWeek: {
        enabled: restWeekRaw.enabled === true,
        intervalWeeks: Number.isFinite(restIntervalRaw) ? clamp(Math.round(restIntervalRaw), 6, 16) : 10
      },
      milestoneStep: Number.isFinite(milestoneStepRaw) ? clamp(Math.round(milestoneStepRaw), 2, 5) : 3,
      macroMode,
      macroPreset,
      macroPercents,
      units: {
        weight: units.weight === 'lb' ? 'lb' : 'kg',
        length: units.length === 'ft' ? 'ft' : 'cm'
      },
      waterTargetMl: clamp(Number(source.waterTargetMl) || 2000, 500, 8000),
      cupMl: clamp(Number(source.cupMl) || 250, 100, 1000),
      stepsTarget: clamp(Math.round(Number(source.stepsTarget)) || 8000, 1000, 30000),
      photosEnabled: source.photosEnabled !== false,
      dietPreferences: String(source.dietPreferences || '').slice(0, 120),
      dietAvoids: String(source.dietAvoids || '').slice(0, 120),
      reminders: normalizeReminders(source.reminders)
    };
  }

  function unitSettings() {
    return normalizeSettings(state.settings).units;
  }

  function weightUnit() {
    return unitSettings().weight;
  }

  function lengthUnit() {
    return unitSettings().length;
  }

  function kgToDisplay(kg) {
    const value = Number(kg);
    if (!Number.isFinite(value)) return 0;
    return weightUnit() === 'lb' ? value * LB_PER_KG : value;
  }

  function displayToKg(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return weightUnit() === 'lb' ? number / LB_PER_KG : number;
  }

  function cmToDisplay(cm) {
    const value = Number(cm);
    if (!Number.isFinite(value)) return 0;
    return lengthUnit() === 'ft' ? value * FT_PER_CM : value;
  }

  function displayToCm(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return 0;
    return lengthUnit() === 'ft' ? number / FT_PER_CM : number;
  }

  function formatWeightValue(kg, digits = 1) {
    const value = kgToDisplay(kg);
    return Number(value.toFixed(digits)).toString();
  }

  function formatWeight(kg, digits = 1) {
    return `${formatWeightValue(kg, digits)} ${weightUnit()}`;
  }

  function formatWeightDelta(kg, digits = 1) {
    const value = Number(kg) || 0;
    const display = weightUnit() === 'lb' ? value * LB_PER_KG : value;
    return `${display > 0 ? '+' : ''}${Number(display.toFixed(digits))} ${weightUnit()}`;
  }

  function formatLengthValue(cm, digits = null) {
    if (lengthUnit() === 'ft') return Number(cmToDisplay(cm).toFixed(digits == null ? 2 : digits)).toString();
    return Number(Number(cm).toFixed(digits == null ? 1 : digits)).toString();
  }

  function formatLength(cm, digits = null) {
    return `${formatLengthValue(cm, digits)} ${lengthUnit()}`;
  }

  function formatHeightValue(cm) {
    return formatLengthValue(cm, lengthUnit() === 'ft' ? 2 : 0);
  }

  function formatTrainingVolume(volumeKg) {
    const display = kgToDisplay(volumeKg);
    return `${formatNumber(display)} ${weightUnit()}`;
  }

  function waterSetting() {
    const settings = normalizeSettings(state.settings);
    return {
      targetMl: settings.waterTargetMl,
      cupMl: settings.cupMl,
      cupTarget: Math.max(1, Math.round(settings.waterTargetMl / settings.cupMl))
    };
  }

  // 当前体重来源：最新体重记录优先，旧数据缺记录时回退身体数据。
  function currentWeightKg() {
    const latest = latestWeightPoint();
    if (latest && Number(latest.value) > 0) return Number(latest.value);
    const profileWeight = Number(state.profile && state.profile.weight);
    return Number.isFinite(profileWeight) && profileWeight > 0 ? profileWeight : 0;
  }

  // 建议饮水量：体重 × 35 ml，四舍五入到 100 ml；运动日额外 +500 ml。
  function suggestedWaterMl() {
    const weight = currentWeightKg();
    if (!(weight > 0)) return null;
    const base = Math.round((weight * 35) / 100) * 100;
    return { base, exerciseBonus: 500, withExercise: base + 500, weight };
  }

  function hasExerciseOn(key) {
    const exercises = state.exercises[key];
    if (Array.isArray(exercises) && exercises.length > 0) return true;
    const workouts = state.workouts[key];
    return Boolean(workouts && Object.values(workouts).some(Boolean));
  }

  // 某天饮水目标 = 设置目标 + 运动日加量；历史日期也按当天运动记录计算。
  function waterGoalForDate(key) {
    const setting = waterSetting();
    const bonus = hasExerciseOn(key) ? 500 : 0;
    const targetMl = setting.targetMl + bonus;
    return {
      targetMl,
      cupMl: setting.cupMl,
      cupTarget: Math.max(1, Math.round(targetMl / setting.cupMl)),
      bonus
    };
  }

  function formatWaterWeight(kg) {
    const value = Math.round(Number(kg) * 10) / 10;
    return Number.isInteger(value) ? String(value) : value.toFixed(1);
  }

  function syncProfileWeightFromRecords() {
    if (!state.profile) return false;
    const latest = latestWeightPoint();
    if (!latest || !(Number(latest.value) > 0)) return false;
    if (Math.abs(Number(state.profile.weight) - Number(latest.value)) < 0.001) return false;
    // 唯一来源：最新体重记录。这里只同步身体数据，不自动改预算；预算重算仍由用户确认。
    state.profile = { ...state.profile, weight: Number(latest.value) };
    return true;
  }

  function upsertWeightRecordForToday(weightKg) {
    const value = Math.round(Number(weightKg) * 10) / 10;
    if (!(value > 0) || !Array.isArray(state.weights)) return;
    const today = dateKey();
    const existing = state.weights.find((item) => item && item.date === today);
    if (existing) existing.value = value;
    else state.weights.push({ date: today, value });
    state.weights.sort((a, b) => a.date.localeCompare(b.date));
    syncProfileWeightFromRecords();
  }

  function showToast(message, options = {}) {
    const toast = $('#toast');
    if (!toast) return;
    const actionText = options.actionText ? String(options.actionText) : '';
    const onAction = typeof options.onAction === 'function' ? options.onAction : null;
    const canAct = Boolean(actionText && onAction);
    toast.classList.toggle('has-action', canAct);
    // toast 现在用 innerHTML 渲染，message 可能含用户输入（如自定义食物名），必须转义
    if (canAct) {
      toast.innerHTML = `${escapeHtml(message)}<button class="toast-action" type="button">${escapeHtml(actionText)}</button>`;
      toast.querySelector('.toast-action').addEventListener('click', () => {
        toast.classList.remove('show');
        clearTimeout(toastTimer);
        onAction();
      });
    } else {
      toast.textContent = message;
    }
    toast.classList.add('show');
    clearTimeout(toastTimer);
    // 带操作按钮的提示停留 5 秒，给用户足够的撤销窗口
    toastTimer = setTimeout(() => toast.classList.remove('show'), canAct ? 5000 : 2400);
  }

  function todayLabel() {
    const now = new Date();
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    return `${now.getMonth() + 1}月${now.getDate()}日 · 周${weekdays[now.getDay()]}`;
  }

  // 任意日期键的标题文案：今天带「今天」前缀；跨年日期带年份，避免只看「1月3日」不知道是哪年
  function dayLabel(key) {
    const date = parseDateKey(key);
    const now = new Date();
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    const monthDay = `${date.getMonth() + 1}月${date.getDate()}日`;
    const weekday = `周${weekdays[date.getDay()]}`;
    if (key === dateKey(now)) return `今天 · ${monthDay} · ${weekday}`;
    if (date.getFullYear() !== now.getFullYear()) return `${date.getFullYear()}年${monthDay} · ${weekday}`;
    return `${monthDay} · ${weekday}`;
  }

  /* ------------------------------------------------------------------------
     数据与存储
     ------------------------------------------------------------------------ */

  // 热量安全下限的单一真相源：不低于性别最低摄入，且不低于 BMR 的 1.1 倍。
  // computeMetrics 与 goalSafety 都从这里取值，保证「算出来的目标」和「安全门槛」永远一致。
  function safeTargetFloor(profile, bmr) {
    const base = MIN_CALORIES[profile.sex] || 1200;
    return Math.max(base, Math.round((bmr * 1.1) / 10) * 10);
  }

  function computeMetrics(profile) {
    const weight = clamp(profile.weight, 30, 300);
    const height = clamp(profile.height, 120, 220);
    const age = clamp(profile.age, 16, 80);
    const bodyFatRaw = Number(profile.bodyFat);
    const hasBodyFat = Number.isFinite(bodyFatRaw) && bodyFatRaw > 0;
    const bodyFat = hasBodyFat ? clamp(bodyFatRaw, 3, 60) : null;
    const lbm = bodyFat ? weight * (1 - bodyFat / 100) : null;

    // 有体脂率时用 Katch-McArdle（基于瘦体重），没有则用 Mifflin-St Jeor。
    const bmr = bodyFat
      ? 370 + 21.6 * lbm
      : 10 * weight + 6.25 * height - 5 * age + (profile.sex === 'male' ? 5 : -161);
    const tdee = bmr * (ACTIVITY_FACTORS[profile.activity] || 1.375);
    const goalType = Object.prototype.hasOwnProperty.call(GOAL_TYPE_LABELS, profile.goalType)
      ? profile.goalType
      : 'cut';
    const isCut = goalType === 'cut';
    const isBulk = goalType === 'bulk';
    // 只有减脂扣缺口；增肌加固定盈余；维持/塑形重组按总消耗。
    const deficit = isCut ? (DEFICITS[profile.intensity] || 500) : 0;
    const surplus = isBulk ? BULK_SURPLUS : 0;
    const floor = safeTargetFloor(profile, bmr);
    const rawTarget = Math.round((tdee - deficit + surplus) / 10) * 10;
    const target = Math.max(floor, rawTarget);
    // 缺口被安全下限压缩：真实缺口小于预设缺口，展示与周减重都按实际缺口算。
    const floorCapped = target > rawTarget;
    // 极端情况：按安全下限吃已高于每日总消耗（维持都吃不够）。
    const floorAboveTdee = floor > tdee;
    // 健身频率越高，蛋白质越高、脂肪占比越低；有体脂率时按瘦体重计算蛋白质。
    const trainingKey = TRAINING_FACTORS[profile.training] ? profile.training : 'low';
    const training = TRAINING_FACTORS[trainingKey];
    // 宏量比例自定义（T-045）：自定义模式按热量占比拆分，自动模式沿用训练频率算法。
    // 内联读取设置（不依赖 normalizeSettings），保持 computeMetrics 可被单测独立提取。
    const rawSettings = (typeof state !== 'undefined' && state && state.settings && typeof state.settings === 'object')
      ? state.settings
      : {};
    const macroMode = rawSettings.macroMode === 'custom' ? 'custom' : 'auto';
    let protein;
    let fat;
    let carbs;
    let macroPercentsUsed = null;
    if (macroMode === 'custom') {
      const presetMap = {
        balanced: { protein: 25, carbs: 45, fat: 30 },
        highProtein: { protein: 35, carbs: 35, fat: 30 },
        lowCarb: { protein: 30, carbs: 20, fat: 50 }
      };
      const source = (rawSettings.macroPercents && typeof rawSettings.macroPercents === 'object')
        ? rawSettings.macroPercents
        : (presetMap[rawSettings.macroPreset] || presetMap.balanced);
      const pct = (value) => {
        const num = Number(value);
        return Number.isFinite(num) ? Math.min(100, Math.max(0, num)) : 0;
      };
      const percents = { protein: pct(source.protein), carbs: pct(source.carbs), fat: pct(source.fat) };
      protein = Math.round((target * percents.protein) / 100 / 4);
      carbs = Math.round((target * percents.carbs) / 100 / 4);
      fat = Math.round((target * percents.fat) / 100 / 9);
      macroPercentsUsed = { ...percents };
    } else {
      // 增肌 / 塑形重组：蛋白抬到训练频率高档下限（无体脂 1.8、有体脂 2.0 g/kg），保证增肌蛋白够。
      const gainGoal = isBulk || goalType === 'recomp';
      const baseProteinFactor = lbm ? training.proteinLbm : training.protein;
      const proteinFactor = gainGoal
        ? Math.max(baseProteinFactor, lbm ? 2.0 : 1.8)
        : baseProteinFactor;
      protein = Math.round((lbm || weight) * proteinFactor);
      fat = Math.round((target * training.fat) / 9);
      carbs = Math.max(0, Math.round((target - protein * 4 - fat * 9) / 4));
    }
    const weeklyLoss = Math.max(0, ((tdee - target) * 7) / 7700);
    // 带符号的每周体重变化（正=增重），供增肌/塑形文案使用；减脂时与实际缺口一致。
    const weeklyChange = ((target - tdee) * 7) / 7700;

    return {
      bmr: Math.round(bmr),
      tdee: Math.round(tdee),
      target,
      floor,
      floorCapped,
      floorAboveTdee,
      protein,
      fat,
      carbs,
      training: trainingKey,
      goalType,
      weight,
      macroMode,
      macroPercents: macroPercentsUsed,
      weeklyLoss,
      weeklyChange,
      bodyFat,
      lbm: lbm ? Math.round(lbm * 10) / 10 : null
    };
  }

  function bmiFor(weight, height) {
    const meters = Number(height) / 100;
    if (!(meters > 0)) return 0;
    return Number(weight) / (meters * meters);
  }

  function goalSafety(profile, goalWeight) {
    const errors = [];
    const warnings = [];
    const bmi = bmiFor(profile.weight, profile.height);
    if (Number(profile.age) < 18) {
      errors.push('本工具仅面向 18 岁以上成年人，请先咨询医生或营养师');
    }
    if (profile.goalType === 'cut') {
      if (bmi > 0 && bmi < 18.5) {
        errors.push('你当前 BMI 已低于 18.5，本工具不提供减脂目标，可以改用维持体重');
      }
      const targetBmi = bmiFor(goalWeight, profile.height);
      if (targetBmi > 0 && targetBmi < 18.5) {
        warnings.push(
          `目标体重 ${Number(goalWeight).toFixed(1)} kg 对应 BMI ${targetBmi.toFixed(1)}，低于健康下限 18.5`
        );
      }
    }
    const metrics = computeMetrics(profile);
    // target 已由 computeMetrics 按 safeTargetFloor 抬底，不会再出现「低于安全下限」的死路；
    // 仅标记极端情况：安全下限高于 TDEE（维持都吃不够），由保存入口弹窗给出「按安全下限设定」出路。
    const floorAboveTdee = profile.goalType === 'cut' && metrics.floorAboveTdee;
    if (profile.goalType === 'cut' && metrics.weeklyLoss > profile.weight * 0.01) {
      warnings.push(`每周约 −${metrics.weeklyLoss.toFixed(2)} kg，超过体重的 1%，建议选择更温和的节奏`);
    }
    return { errors, warnings, metrics, bmi, floorAboveTdee };
  }

  function recordBudgetChange(oldTarget, newTarget, reason, weight) {
    const oldValue = Number(oldTarget);
    const newValue = Number(newTarget);
    if (!Number.isFinite(newValue)) return;
    state.budgetHistory = Array.isArray(state.budgetHistory) ? state.budgetHistory : [];
    state.budgetHistory.push({
      date: dateKey(),
      old: Number.isFinite(oldValue) ? oldValue : null,
      new: newValue,
      reason,
      weight: Number(weight) || null
    });
    state.budgetHistory = state.budgetHistory.slice(-10);
    state.lastBudgetWeight = Number(weight) || state.lastBudgetWeight || null;
    state.lastBudgetDate = dateKey();
  }

  function safeGoalWeight(height) {
    const meters = Number(height) / 100;
    if (!(meters > 0)) return null;
    return Math.round(18.5 * meters * meters * 10) / 10;
  }

  function buildGoalRisks(profile, goal, safety) {
    const risks = [];
    const targetBmi = bmiFor(goal, profile.height);
    const safeWeight = safeGoalWeight(profile.height);
    if (targetBmi > 0 && targetBmi < 18.5) {
      risks.push({
        type: 'bmi',
        label: 'BMI 偏低',
        text: `目标 ${Number(goal).toFixed(1)} kg，BMI ${targetBmi.toFixed(1)}。按你的身高，BMI 18.5 对应 ${safeWeight ? safeWeight.toFixed(1) : '—'} kg。`
      });
    }
    if (safety.warnings.some((message) => message.includes('1%'))) {
      risks.push({
        type: 'rate',
        label: '速度偏快',
        text: `当前节奏每周约 −${safety.metrics.weeklyLoss.toFixed(2)} kg，超过体重的 1%。`
      });
    }
    if (!risks.length && safety.warnings.length) {
      risks.push({ type: 'general', label: '提醒', text: safety.warnings.join('；') });
    }
    return risks;
  }

  async function confirmGoalWarnings(profile, goal, safety, title) {
    const risks = buildGoalRisks(profile, goal, safety);
    const safeWeight = safeGoalWeight(profile.height);
    const hasBmi = risks.some((risk) => risk.type === 'bmi');
    const action = await showConfirmDialog({
      title,
      risks,
      confirmText: '仍要保存',
      alternativeText: hasBmi && safeWeight ? `改用 ${safeWeight.toFixed(1)} kg` : ''
    });
    return { action, safeWeight, risks };
  }

  function recordGoalAck(goalWeight) {
    if (!state.profile) return;
    const bmi = bmiFor(goalWeight, state.profile.height);
    state.goalRiskAcks = Array.isArray(state.goalRiskAcks) ? state.goalRiskAcks : [];
    state.goalRiskAcks.push({
      date: dateKey(),
      goalWeight: Math.round(Number(goalWeight) * 10) / 10,
      bmi: Math.round(bmi * 10) / 10
    });
    state.goalRiskAcks = state.goalRiskAcks.slice(-20);
  }

  function createDemoWeights() {
    const values = [
      70.2, 70.1, 70.3, 69.9, 69.8, 69.6, 69.7,
      69.3, 69.2, 69.4, 69.0, 68.8, 68.9, 68.4
    ];
    const today = new Date();
    return values.map((value, index) => ({
      date: dateKey(addDays(today, index - values.length + 1)),
      value,
      demo: true
    }));
  }

  // 示例模式的食物使用统计：让「常吃 / 最近」分组在演示数据下也有内容
  function createDemoFoodUsage() {
    const at = (dayOffset, hour, minute) => {
      const date = new Date();
      date.setDate(date.getDate() - dayOffset);
      date.setHours(hour, minute, 0, 0);
      return date.toISOString();
    };
    return {
      鸡胸肉: { count: 6, last: at(0, 12, 20) },
      燕麦片: { count: 5, last: at(0, 8, 10) },
      水煮蛋: { count: 4, last: at(1, 8, 15) },
      糙米饭: { count: 3, last: at(0, 12, 25) },
      西兰花: { count: 2, last: at(2, 12, 30) },
      三文鱼: { count: 1, last: at(1, 18, 30) },
      苹果: { count: 1, last: at(0, 15, 30) }
    };
  }

  function defaultProfile() {
    return {
      sex: 'female',
      age: 28,
      height: 162,
      weight: 68.4,
      bodyFat: null,
      activity: 'light',
      training: 'low',
      goalType: 'cut',
      intensity: 'standard'
    };
  }

  function createOnboarding(overrides = {}) {
    return {
      done: false,
      demo: false,
      step: 0,
      draft: null,
      clearedDemo: false,
      ...overrides
    };
  }

  function createEmptyState() {
    return {
      onboarding: createOnboarding(),
      profile: null,
      target: null,
      goalWeight: null,
      startWeight: null,
      weights: [],
      water: {},
      waterMl: {},
      caffeine: {},
      meals: {},
      exercises: {},
      workouts: {},
      trainingPlan: null,
      customExercises: [],
      steps: {},
      painLogs: [],
      sessions: {},
      workoutOverrides: {},
      substitutions: {},
      planNotices: {},
      measurements: {},
      cycle: { enabled: false, periods: [] },
      maintenance: null,
      settings: normalizeSettings({}),
      lastBackupAt: null,
      reminderSent: {},
      budgetHistory: [],
      lastBudgetWeight: null,
      lastBudgetDate: null,
      recalcDismissedWeight: null,
      goalRiskAcks: [],
      customFoods: [],
      favoriteFoods: [],
      extraActions: {},
      favoriteActions: [],
      foodUsage: {},
      mealSets: [],
      fasting: { ...FASTING_DEFAULT },
      lessonRead: {},
      achievements: {},
      tipIndex: 0,
      milestonesNotified: [],
      planStartDate: null,
      restWeekSkip: null
    };
  }

  function createDemoState() {
    const profile = defaultProfile();
    const metrics = computeMetrics(profile);
    const today = dateKey();
    return {
      onboarding: createOnboarding({ demo: true }),
      profile,
      target: metrics.target,
      goalWeight: 62,
      startWeight: 70.2,
      weights: createDemoWeights(),
      water: { [today]: Array.from({ length: CUP_COUNT }, (_, index) => index < 3) },
      waterMl: {},
      caffeine: {},
      meals: {
        [today]: [
          { id: 'demo-b1', name: '燕麦片', emoji: '🥣', kcal: 150, portion: '40g', mealType: 'breakfast', time: '08:10', protein: 5 },
          { id: 'demo-b2', name: '水煮蛋', emoji: '🥚', kcal: 78, portion: '1 个', mealType: 'breakfast', time: '08:15', protein: 6 },
          { id: 'demo-l1', name: '鸡胸肉', emoji: '🍗', kcal: 165, portion: '100g', mealType: 'lunch', time: '12:20', protein: 31 },
          { id: 'demo-l2', name: '糙米饭', emoji: '🍚', kcal: 116, portion: '100g', mealType: 'lunch', time: '12:25', protein: 3 },
          { id: 'demo-l3', name: '西兰花', emoji: '🥦', kcal: 34, portion: '100g', mealType: 'lunch', time: '12:30', protein: 3 },
          { id: 'demo-d1', name: '三文鱼', emoji: '🐟', kcal: 208, portion: '100g', mealType: 'dinner', time: '18:30', protein: 20 },
          { id: 'demo-s1', name: '苹果', emoji: '🍎', kcal: 53, portion: '100g', mealType: 'snack', time: '15:30', protein: 0 }
        ]
      },
      exercises: {
        [today]: [
          { id: 'demo-e1', name: '慢跑', emoji: '🏃', met: 7, category: '有氧', intensity: 'normal', minutes: 30, kcal: 251, time: '07:30' },
          {
            id: 'demo-e2', name: '力量训练', emoji: '🏋️', met: 5.5, category: '力量', intensity: 'normal',
            minutes: 35, kcal: 225, time: '19:10', auto: true, source: 'workout',
            detail: '1 个动作 · 3 组 · 容量 900 kg'
          }
        ]
      },
      workouts: {
        [today]: {
          'chest:哑铃卧推': {
            sets: [
              { weight: 30, reps: 12 },
              { weight: 30, reps: 10 },
              { weight: 30, reps: 8 }
            ],
            note: '今天状态不错'
          }
        }
      },
      trainingPlan: { template: 'ppl', frequency: 3, schedule: { 1: 'push', 3: 'pull', 5: 'legs' }, createdAt: today },
      customExercises: [],
      steps: { [today]: 8320 },
      painLogs: [],
      sessions: {
        [today]: {
          start: new Date(new Date().setHours(19, 0, 0, 0)).toISOString(),
          end: new Date(new Date().setHours(19, 35, 0, 0)).toISOString(),
          minutes: 35,
          feeling: '今天状态不错'
        }
      },
      workoutOverrides: {},
      substitutions: {},
      planNotices: {},
      measurements: {
        [today]: { waist: 74.2, hip: 96, thigh: 54, arm: 28, bodyFat: 27.5 }
      },
      cycle: { enabled: false, periods: [] },
      maintenance: null,
      settings: normalizeSettings({}),
      lastBackupAt: today,
      reminderSent: {},
      budgetHistory: [],
      lastBudgetWeight: 70.2,
      lastBudgetDate: today,
      recalcDismissedWeight: null,
      goalRiskAcks: [],
      customFoods: [],
      favoriteFoods: ['鸡胸肉', '水煮蛋', '燕麦片'],
      extraActions: {},
      favoriteActions: [],
      foodUsage: createDemoFoodUsage(),
      mealSets: [],
      fasting: { ...FASTING_DEFAULT },
      lessonRead: {},
      achievements: {},
      tipIndex: 0,
      milestonesNotified: [],
      planStartDate: null,
      restWeekSkip: null
    };
  }

  function loadState() {
    try {
      // 示例模式保存在会话存储中，不覆盖真实数据，关闭标签页即丢弃。
      const demoRaw = sessionStorage.getItem(DEMO_STORAGE_KEY);
      if (demoRaw) {
        try {
          const demo = JSON.parse(demoRaw);
          if (demo && demo.onboarding && demo.onboarding.demo) {
            return {
              onboarding: createOnboarding({ demo: true, ...demo.onboarding }),
              profile: demo.profile ? { ...defaultProfile(), ...demo.profile } : null,
              target: Number(demo.target) || null,
              goalWeight: Number(demo.goalWeight) || null,
              startWeight: Number(demo.startWeight) || null,
              weights: Array.isArray(demo.weights) ? demo.weights : [],
              water: demo.water && typeof demo.water === 'object' ? demo.water : {},
              waterMl: normalizeWaterMl(demo.waterMl),
              caffeine: normalizeCaffeine(demo.caffeine),
              meals: demo.meals && typeof demo.meals === 'object' ? demo.meals : {},
              exercises: demo.exercises && typeof demo.exercises === 'object' ? demo.exercises : {},
              workouts: demo.workouts && typeof demo.workouts === 'object' ? demo.workouts : {},
              trainingPlan: demo.trainingPlan && typeof demo.trainingPlan === 'object' ? demo.trainingPlan : null,
              customExercises: Array.isArray(demo.customExercises) ? demo.customExercises.slice(0, 30) : [],
              steps: demo.steps && typeof demo.steps === 'object' ? demo.steps : {},
              painLogs: Array.isArray(demo.painLogs) ? demo.painLogs.slice(-30) : [],
              sessions: demo.sessions && typeof demo.sessions === 'object' ? demo.sessions : {},
              workoutOverrides: demo.workoutOverrides && typeof demo.workoutOverrides === 'object' ? demo.workoutOverrides : {},
              substitutions: demo.substitutions && typeof demo.substitutions === 'object' ? demo.substitutions : {},
              planNotices: demo.planNotices && typeof demo.planNotices === 'object' ? demo.planNotices : {},
              measurements: demo.measurements && typeof demo.measurements === 'object' ? demo.measurements : {},
              cycle: demo.cycle && typeof demo.cycle === 'object'
                ? { enabled: Boolean(demo.cycle.enabled), periods: Array.isArray(demo.cycle.periods) ? demo.cycle.periods : [] }
                : { enabled: false, periods: [] },
              maintenance: demo.maintenance && typeof demo.maintenance === 'object' ? demo.maintenance : null,
              settings: normalizeSettings(demo.settings),
              lastBackupAt: demo.lastBackupAt || null,
              reminderSent: demo.reminderSent && typeof demo.reminderSent === 'object' ? demo.reminderSent : {},
              budgetHistory: Array.isArray(demo.budgetHistory) ? demo.budgetHistory.slice(-10) : [],
              lastBudgetWeight: Number(demo.lastBudgetWeight) || null,
              lastBudgetDate: demo.lastBudgetDate || null,
              recalcDismissedWeight: Number(demo.recalcDismissedWeight) || null,
              goalRiskAcks: Array.isArray(demo.goalRiskAcks) ? demo.goalRiskAcks.slice(-20) : [],
              customFoods: normalizeCustomFoods(demo.customFoods),
              favoriteFoods: normalizeFavoriteFoods(demo.favoriteFoods),
              extraActions: normalizeExtraActions(demo.extraActions),
              favoriteActions: normalizeFavoriteActions(demo.favoriteActions),
              foodUsage: normalizeFoodUsage(demo.foodUsage),
              mealSets: normalizeMealSets(demo.mealSets),
              fasting: normalizeFasting(demo.fasting),
              lessonRead: normalizeLessonRead(demo.lessonRead),
              achievements: normalizeAchievements(demo.achievements),
              tipIndex: Number.isFinite(demo.tipIndex) ? demo.tipIndex : 0,
              milestonesNotified: Array.isArray(demo.milestonesNotified) ? demo.milestonesNotified.slice(-50) : [],
              planStartDate: typeof demo.planStartDate === 'string' ? demo.planStartDate : null,
              restWeekSkip: typeof demo.restWeekSkip === 'string' ? demo.restWeekSkip : null
            };
          }
        } catch (error) {
          sessionStorage.removeItem(DEMO_STORAGE_KEY);
        }
      }

      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createEmptyState();
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return createEmptyState();

      const parsedOnboarding = parsed.onboarding && typeof parsed.onboarding === 'object'
        ? parsed.onboarding
        : null;
      let onboarding;
      if (parsedOnboarding) {
        onboarding = createOnboarding({
          done: Boolean(parsedOnboarding.done),
          demo: Boolean(parsedOnboarding.demo),
          step: Number.isFinite(Number(parsedOnboarding.step)) ? Number(parsedOnboarding.step) : 0,
          draft: parsedOnboarding.draft && typeof parsedOnboarding.draft === 'object'
            ? parsedOnboarding.draft
            : null,
          clearedDemo: Boolean(parsedOnboarding.clearedDemo)
        });
      } else if (parsed.profile && Number(parsed.target) > 0) {
        // 旧版本数据视为已完成设置，直接迁移。
        onboarding = createOnboarding({ done: true, step: 3 });
      } else {
        onboarding = createOnboarding();
      }

      const profile = parsed.profile && typeof parsed.profile === 'object'
        ? { ...defaultProfile(), ...parsed.profile }
        : null;
      const weights = Array.isArray(parsed.weights) ? parsed.weights : [];
      const sorted = [...weights]
        .filter((item) => item && item.date && Number.isFinite(Number(item.value)))
        .sort((a, b) => a.date.localeCompare(b.date));
      const startWeight = Number(parsed.startWeight)
        || (sorted[0] && Number(sorted[0].value))
        || (profile && Number(profile.weight))
        || null;

      return {
        onboarding,
        profile,
        target: Number(parsed.target) || (profile ? computeMetrics(profile).target : null),
        goalWeight: Number(parsed.goalWeight) || null,
        startWeight,
        weights,
        water: parsed.water && typeof parsed.water === 'object' ? parsed.water : {},
        waterMl: normalizeWaterMl(parsed.waterMl),
        caffeine: normalizeCaffeine(parsed.caffeine),
        meals: parsed.meals && typeof parsed.meals === 'object' ? parsed.meals : {},
        exercises: parsed.exercises && typeof parsed.exercises === 'object' ? parsed.exercises : {},
        workouts: parsed.workouts && typeof parsed.workouts === 'object' ? parsed.workouts : {},
        trainingPlan: parsed.trainingPlan && typeof parsed.trainingPlan === 'object' ? parsed.trainingPlan : null,
        customExercises: Array.isArray(parsed.customExercises) ? parsed.customExercises.slice(0, 30) : [],
        steps: parsed.steps && typeof parsed.steps === 'object' ? parsed.steps : {},
        painLogs: Array.isArray(parsed.painLogs) ? parsed.painLogs.slice(-30) : [],
        sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {},
        workoutOverrides: parsed.workoutOverrides && typeof parsed.workoutOverrides === 'object' ? parsed.workoutOverrides : {},
        substitutions: parsed.substitutions && typeof parsed.substitutions === 'object' ? parsed.substitutions : {},
        planNotices: parsed.planNotices && typeof parsed.planNotices === 'object' ? parsed.planNotices : {},
        measurements: parsed.measurements && typeof parsed.measurements === 'object' ? parsed.measurements : {},
        cycle: parsed.cycle && typeof parsed.cycle === 'object'
          ? { enabled: Boolean(parsed.cycle.enabled), periods: Array.isArray(parsed.cycle.periods) ? parsed.cycle.periods : [] }
          : { enabled: false, periods: [] },
        maintenance: parsed.maintenance && typeof parsed.maintenance === 'object' ? parsed.maintenance : null,
        settings: normalizeSettings(parsed.settings),
        lastBackupAt: parsed.lastBackupAt || null,
        reminderSent: parsed.reminderSent && typeof parsed.reminderSent === 'object' ? parsed.reminderSent : {},
        budgetHistory: Array.isArray(parsed.budgetHistory) ? parsed.budgetHistory.slice(-10) : [],
        lastBudgetWeight: Number(parsed.lastBudgetWeight) || (profile && Number(profile.weight)) || null,
        lastBudgetDate: parsed.lastBudgetDate || (profile ? dateKey() : null),
        recalcDismissedWeight: Number(parsed.recalcDismissedWeight) || null,
        goalRiskAcks: Array.isArray(parsed.goalRiskAcks) ? parsed.goalRiskAcks.slice(-20) : [],
        customFoods: normalizeCustomFoods(parsed.customFoods),
        favoriteFoods: normalizeFavoriteFoods(parsed.favoriteFoods),
        extraActions: normalizeExtraActions(parsed.extraActions),
        favoriteActions: normalizeFavoriteActions(parsed.favoriteActions),
        foodUsage: normalizeFoodUsage(parsed.foodUsage),
        mealSets: normalizeMealSets(parsed.mealSets),
        fasting: normalizeFasting(parsed.fasting),
        lessonRead: normalizeLessonRead(parsed.lessonRead),
        achievements: normalizeAchievements(parsed.achievements),
        tipIndex: Number.isFinite(parsed.tipIndex) ? parsed.tipIndex : 0,
        milestonesNotified: Array.isArray(parsed.milestonesNotified) ? parsed.milestonesNotified.slice(-50) : [],
        planStartDate: typeof parsed.planStartDate === 'string' ? parsed.planStartDate : null,
        restWeekSkip: typeof parsed.restWeekSkip === 'string' ? parsed.restWeekSkip : null
      };
    } catch (error) {
      return createEmptyState();
    }
  }

  function saveState() {
    try {
      if (isDemoMode()) {
        sessionStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
        return;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      /* 本地存储不可用时，页面仍然可以正常使用 */
    }
  }

  function sortedWeights() {
    return [...state.weights]
      .filter((item) => item && item.date && Number.isFinite(Number(item.value)))
      .sort((a, b) => a.date.localeCompare(b.date));
  }

  function todayMeals() {
    const list = state.meals[dateKey()];
    return Array.isArray(list) ? list : [];
  }

  function currentMealType() {
    const hour = new Date().getHours();
    if (hour < 10) return 'breakfast';
    if (hour < 15) return 'lunch';
    if (hour < 21) return 'dinner';
    return 'snack';
  }

  function inferMealType(meal) {
    const type = meal && meal.mealType;
    if (MEAL_TYPES.some((item) => item.key === type)) return type;
    const hour = Number(String((meal && meal.time) || '').split(':')[0]);
    if (!Number.isFinite(hour)) return 'snack';
    if (hour < 10) return 'breakfast';
    if (hour < 15) return 'lunch';
    if (hour < 21) return 'dinner';
    return 'snack';
  }

  function todayExercises() {
    const list = state.exercises[dateKey()];
    return Array.isArray(list) ? list : [];
  }

  function todayWorkouts() {
    const log = state.workouts[dateKey()];
    return log && typeof log === 'object' ? log : {};
  }

  function todayWater() {
    const cupsTarget = waterSetting().cupTarget;
    const saved = state.water[dateKey()];
    if (!Array.isArray(saved) || !saved.length) return Array(cupsTarget).fill(false);
    const cups = saved.map(Boolean);
    while (cups.length < cupsTarget) cups.push(false);
    return cups;
  }

  // 某天累计饮水量（ml）= 布尔杯数组 × 杯量 + 独立毫升记录之和；旧数据缺 waterMl 时按 0 处理。
  function waterMlForDate(key) {
    const cups = Array.isArray(state.water[key]) ? state.water[key].filter(Boolean).length : 0;
    const list = state.waterMl && Array.isArray(state.waterMl[key]) ? state.waterMl[key] : [];
    const mlSum = list.reduce((sum, value) => sum + (Number(value) || 0), 0);
    return cups * waterSetting().cupMl + mlSum;
  }

  // 某天饮水是否达标：累计毫升 >= 当日目标毫升（运动日目标已含 +500）。统一供待办、周报、日历判断。
  function waterMetOn(key) {
    return waterMlForDate(key) >= waterGoalForDate(key).targetMl;
  }

  // 汇总某天的宏量摄入；旧记录缺 carbs/fat 字段时按 0 处理，不产生 NaN。
  // 饮食页、首页、周报统一从这里取数，避免三处各算一遍。
  function dayMacros(key) {
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const sum = list.reduce(
      (acc, meal) => {
        acc.kcal += Number(meal.kcal) || 0;
        acc.protein += Number(meal.protein) || 0;
        acc.carbs += Number(meal.carbs) || 0;
        acc.fat += Number(meal.fat) || 0;
        return acc;
      },
      { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    );
    return {
      kcal: Math.round(sum.kcal * 10) / 10,
      protein: Math.round(sum.protein * 10) / 10,
      carbs: Math.round(sum.carbs * 10) / 10,
      fat: Math.round(sum.fat * 10) / 10
    };
  }

  // 克数展示：整数不带小数位，非整数保留 1 位。
  function formatGrams(value) {
    const rounded = Math.round((Number(value) || 0) * 10) / 10;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
  }

  function totalIntake() {
    return dayMacros(dateKey()).kcal;
  }

  function totalProtein() {
    return dayMacros(dateKey()).protein;
  }

  function todayBurned() {
    return exerciseBurnedOn(dateKey());
  }

  // 某天运动记录的总消耗：饮食页补记历史日期时按当天回补，其他页面仍取今天
  function exerciseBurnedOn(key) {
    const list = state.exercises[key];
    return (Array.isArray(list) ? list : []).reduce((sum, item) => sum + (Number(item.kcal) || 0), 0);
  }

  function refundForDate(key) {
    const rateRaw = Number(state.settings && state.settings.refundRate);
    const rate = Number.isFinite(rateRaw) ? clamp(rateRaw, 0, 1) : 0.5;
    return Math.round((exerciseBurnedOn(key) * rate) / 10) * 10;
  }

  function exerciseRefund() {
    return refundForDate(dateKey());
  }

  function refundPercent() {
    const rateRaw = Number(state.settings && state.settings.refundRate);
    const rate = Number.isFinite(rateRaw) ? clamp(rateRaw, 0, 1) : 0.5;
    return Math.round(rate * 100);
  }

  // 周末热量银行：工作日下调、周末上调，一周总额不变。返回某天相对基础目标的调整量。
  // 周一~周五每天 −weekdayCut；周六/周日合计 +5×weekdayCut（四舍五入到周六，余数给周日，保证一周总额精确等于 7×目标）。
  function weekendBankAdjustment(key) {
    const bank = normalizeSettings(state.settings).weekendBank;
    if (!bank.enabled || bank.weekdayCut <= 0) return 0;
    const day = parseDateKey(key).getDay();
    if (day >= 1 && day <= 5) return -bank.weekdayCut;
    const half = (bank.weekdayCut * 5) / 2;
    return day === 6 ? Math.ceil(half) : Math.floor(half);
  }

  // 周额度（开启周末银行时的本周总热量目标）= 7 × 基础目标
  function weekBankTotal() {
    return (Number(state.target) || 0) * 7;
  }

  // 本周（周一至周日）已记录的饮食热量合计，供首页「本周已用 / 周额度」展示
  function weekBankUsed() {
    const monday = startOfWeek(new Date());
    let sum = 0;
    for (let index = 0; index < 7; index += 1) {
      const key = dateKey(addDays(monday, index));
      const meals = Array.isArray(state.meals[key]) ? state.meals[key] : [];
      sum += meals.reduce((acc, meal) => acc + (Number(meal.kcal) || 0), 0);
    }
    return sum;
  }

  // 休息周配置：默认关，每 intervalWeeks 周的最后一周安排 1 周休息（目标按维持热量）。
  function restWeekConfig() {
    return normalizeSettings(state.settings).restWeek;
  }

  // 减脂计划起算周（周一）：优先 planStartDate，其次最早体重记录日期，最后今天。
  function planStartWeekStart() {
    let base = null;
    if (state.planStartDate) {
      const parsed = parseDateKey(state.planStartDate);
      if (parsed && !Number.isNaN(parsed.getTime())) base = parsed;
    }
    if (!base) {
      const weights = sortedWeights();
      if (weights.length) base = parseDateKey(weights[0].date);
    }
    if (!base) base = new Date();
    return startOfWeek(base);
  }

  // 判断某天是否处于休息周：仅减脂目标生效；每 intervalWeeks 周为 1 个休息周；本周被手动提前结束后不再算。
  function restWeekInfo(key) {
    const cfg = restWeekConfig();
    const goalType = (state.profile && state.profile.goalType) || 'cut';
    if (!cfg.enabled || goalType !== 'cut') return { active: false };
    const start = planStartWeekStart();
    const weekStart = startOfWeek(parseDateKey(key));
    const diffWeeks = Math.round((weekStart - start) / (7 * 86400000));
    if (diffWeeks < 0) return { active: false };
    const weekNumber = diffWeeks + 1;
    if (cfg.intervalWeeks <= 0 || weekNumber % cfg.intervalWeeks !== 0) {
      return { active: false, weekNumber };
    }
    const weekKey = dateKey(weekStart);
    if (state.restWeekSkip === weekKey) return { active: false, weekNumber };
    return { active: true, weekNumber };
  }

  function isRestWeekDate(key) {
    return restWeekInfo(key).active;
  }

  // 休息周的基础热量目标 = TDEE（维持热量），否则用减脂目标。
  function baseTargetForDate(key) {
    if (isRestWeekDate(key) && state.profile) {
      return computeMetrics(state.profile).tdee;
    }
    return Number(state.target) || 0;
  }

  // 提前结束当前休息周：仅跳过本周，下周按原节奏自动恢复。
  function endRestWeekEarly() {
    const info = restWeekInfo(dateKey());
    if (!info.active) return;
    state.restWeekSkip = dateKey(startOfWeek(new Date()));
    saveState();
    renderHomeBudget();
    showToast('已提前结束休息周，恢复减脂目标');
  }

  // 某天的每日预算 = 基础目标（休息周为维持热量）+ 周末银行调整 + 当天运动回补；热量卡、周速览、周报依从统一走这里。
  function budgetForDate(key) {
    return baseTargetForDate(key) + weekendBankAdjustment(key) + refundForDate(key);
  }

  function dailyBudget() {
    return budgetForDate(dateKey());
  }

  // 展示口径：单次消耗按回补比例计入预算，取整方式与 exerciseRefund() 一致
  function refundCreditAmount(kcal) {
    const rateRaw = Number(state.settings && state.settings.refundRate);
    const rate = Number.isFinite(rateRaw) ? clamp(rateRaw, 0, 1) : 0.5;
    return Math.round(((Number(kcal) || 0) * rate) / 10) * 10;
  }

  // 回补 0% 时统一显示「不计入预算」，避免出现「计入预算 250 kcal（回补 0%）」
  function refundCreditText(amount, withPercent) {
    const percent = refundPercent();
    if (!percent) return '不计入预算（回补 0%）';
    return withPercent === false
      ? `计入预算 ${formatNumber(amount)} kcal`
      : `计入预算 ${formatNumber(amount)} kcal（回补 ${percent}%）`;
  }

  // 多条记录按顺序分摊今日回补，保证逐条相加严格等于 exerciseRefund()
  function exerciseCreditsFor(list) {
    const rateRaw = Number(state.settings && state.settings.refundRate);
    const rate = Number.isFinite(rateRaw) ? clamp(rateRaw, 0, 1) : 0.5;
    let cumulativeKcal = 0;
    let credited = 0;
    return list.map((item) => {
      cumulativeKcal += Number(item.kcal) || 0;
      const total = Math.round((cumulativeKcal * rate) / 10) * 10;
      const credit = total - credited;
      credited = total;
      return credit;
    });
  }

  function hasAnyRecord(date) {
    const meals = state.meals[date];
    if (Array.isArray(meals) && meals.length) return true;
    const exercises = state.exercises[date];
    if (Array.isArray(exercises) && exercises.length) return true;
    const workouts = state.workouts[date];
    if (workouts && Object.values(workouts).some(Boolean)) return true;
    const water = state.water[date];
    if (Array.isArray(water) && water.some(Boolean)) return true;
    return state.weights.some((item) => item && item.date === date);
  }

  function recordStreak() {
    let cursor = new Date();
    if (!hasAnyRecord(dateKey(cursor))) cursor = addDays(cursor, -1);
    let streak = 0;
    while (hasAnyRecord(dateKey(cursor))) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  function recordCompleteness() {
    const today = dateKey();
    const items = {
      meals: Array.isArray(state.meals[today]) && state.meals[today].length > 0,
      exercise: (Array.isArray(state.exercises[today]) && state.exercises[today].length > 0)
        || Boolean(state.workouts[today] && Object.values(state.workouts[today]).some(Boolean)),
      weight: state.weights.some((item) => item && item.date === today),
      water: Array.isArray(state.water[today]) && state.water[today].some(Boolean)
    };
    return { items, done: Object.values(items).filter(Boolean).length, total: 4 };
  }

  function isDemoMode() {
    return Boolean(state.onboarding && state.onboarding.demo);
  }

  function isSetupRequired() {
    return Boolean(state.onboarding && !state.onboarding.done && !state.onboarding.demo);
  }

  // 示例模式只读，避免用户把演示数据当成自己的记录。
  function guardDemoWrite() {
    if (!isDemoMode()) return false;
    showToast('示例模式仅供浏览，完成设置后才能记录');
    return true;
  }

  function exportBackup() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `leanfit-backup-${dateKey()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('备份已导出');
  }

  function showConfirmDialog(options = {}) {
    return new Promise((resolve) => {
      const tone = options.tone === 'danger' ? 'danger' : 'warning';
      const risks = Array.isArray(options.risks) ? options.risks : [];
      const bodyHtml = risks.length
        ? `<div class="confirm-risks">${risks.map((risk) => `
            <div class="confirm-risk">
              <span class="confirm-risk-label ${escapeHtml(risk.type || 'general')}">${escapeHtml(risk.label || '提醒')}</span>
              <p>${escapeHtml(risk.text || '')}</p>
            </div>`).join('')}</div>`
        : `<p class="confirm-message">${escapeHtml(options.message || '')}</p>`;
      const overlay = document.createElement('div');
      overlay.className = 'confirm-overlay';
      overlay.innerHTML = `
        <div class="confirm-dialog${tone === 'danger' ? ' danger' : ''}"
          role="dialog" aria-modal="true" aria-labelledby="confirmDialogTitle"
          aria-describedby="confirmDialogContent">
          <span class="confirm-icon" aria-hidden="true">!</span>
          <div class="confirm-body" id="confirmDialogContent">
            <h2 id="confirmDialogTitle">${escapeHtml(options.title || '请确认')}</h2>
            ${bodyHtml}
          </div>
          <div class="confirm-actions">
            <button class="btn btn-ghost" type="button" data-confirm-cancel>${escapeHtml(options.cancelText || '取消')}</button>
            ${options.alternativeText ? `<button class="btn btn-ghost" type="button" data-confirm-alternative>${escapeHtml(options.alternativeText)}</button>` : ''}
            <button class="btn ${tone === 'danger' ? 'btn-danger' : 'btn-primary'}" type="button" data-confirm-ok>${escapeHtml(options.confirmText || '确认')}</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      document.body.classList.add('modal-open');

      let settled = false;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        overlay.classList.remove('show');
        document.removeEventListener('keydown', onKeyDown);
        setTimeout(() => {
          overlay.remove();
          document.body.classList.remove('modal-open');
        }, 180);
        resolve(value);
      };
      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          finish(false);
        }
        if (event.key === 'Tab') {
          const focusables = overlay.querySelectorAll('button');
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      };

      overlay.querySelector('[data-confirm-cancel]').addEventListener('click', () => finish(false));
      overlay.querySelector('[data-confirm-ok]').addEventListener('click', () => finish(true));
      const alternative = overlay.querySelector('[data-confirm-alternative]');
      if (alternative) alternative.addEventListener('click', () => finish('alternative'));
      overlay.addEventListener('click', (event) => {
        if (event.target === overlay) finish(false);
      });
      document.addEventListener('keydown', onKeyDown);
      requestAnimationFrame(() => {
        overlay.classList.add('show');
        const cancel = overlay.querySelector('[data-confirm-cancel]');
        if (cancel) cancel.focus();
      });
    });
  }

  function initDemoBanner() {
    if (!isDemoMode()) return;
    document.body.classList.add('demo-mode');
    const banner = document.createElement('div');
    banner.className = 'demo-banner';
    banner.innerHTML = `
      <div class="container demo-banner-inner">
        <span><b>示例数据</b> · 仅供浏览，完成设置后即可记录</span>
        <span class="demo-banner-actions">
          <a class="demo-banner-link" href="setup.html">去设置</a>
          <button class="demo-banner-clear" type="button" data-demo-clear>清除示例</button>
        </span>
      </div>`;
    document.body.prepend(banner);
    const clearButton = banner.querySelector('[data-demo-clear]');
    if (clearButton) {
      clearButton.addEventListener('click', () => {
        state = createEmptyState();
        sessionStorage.removeItem(DEMO_STORAGE_KEY);
        window.location.replace('setup.html');
      });
    }
  }

  function calcStreak(weights) {
    if (!weights.length) return 0;
    const dates = new Set(weights.map((item) => item.date));
    let cursor = new Date();
    if (!dates.has(dateKey(cursor))) {
      const latest = weights[weights.length - 1];
      cursor = parseDateKey(latest.date);
    }
    let streak = 0;
    while (dates.has(dateKey(cursor))) {
      streak += 1;
      cursor = addDays(cursor, -1);
    }
    return streak;
  }

  /* ------------------------------------------------------------------------
     首页 — Hero / 概览 / 饮水 / 贴士
     ------------------------------------------------------------------------ */

  function renderHomeHero() {
    const intake = totalIntake();
    const target = state.target;
    const remaining = target - intake;
    const ratio = target > 0 ? Math.min(intake / target, 1) : 0;
    const circumference = 2 * Math.PI * 118;

    $('#heroIntake').textContent = formatNumber(intake);
    $('#heroRemaining').textContent = formatNumber(Math.max(remaining, 0));
    $('#heroRingNote').textContent =
      remaining < 0 ? `已超出 ${formatNumber(-remaining)} kcal` : `目标 ${formatNumber(target)} kcal`;
    const ring = $('#heroRing');
    ring.style.strokeDashoffset = String(circumference * (1 - ratio));
    ring.style.opacity = ratio <= 0 ? '0' : '1';

    const weights = sortedWeights();
    const latest = weights[weights.length - 1];
    const first = weights[0];
    const lost = weights.length > 1 ? Math.max(0, first.value - latest.value) : 0;

    $('#statStreak').innerHTML = `${calcStreak(weights)}<span class="unit">天</span>`;
    $('#statLost').innerHTML = `${lost.toFixed(1)}<span class="unit">kg</span>`;
    $('#statBudget').innerHTML = `${formatNumber(target)}<span class="unit">kcal</span>`;
    $('#heroWater').textContent = String(todayWater().filter(Boolean).length);
  }

  function renderHomeWeight() {
    const weights = sortedWeights();
    const latest = weights[weights.length - 1];
    const first = weights[0];
    const goal = state.goalWeight;
    const currentText = $('#currentWeight');
    const deltaPill = $('#weightDeltaPill');
    const percentText = $('#goalPercent');
    const bar = $('#weightBar');

    $('#goalWeightText').textContent = goal.toFixed(1);

    if (!latest) {
      currentText.textContent = '—';
      deltaPill.textContent = '待记录';
      deltaPill.className = 'pill';
      percentText.textContent = '0%';
      bar.style.width = '0%';
      return;
    }

    currentText.textContent = latest.value.toFixed(1);

    if (weights.length > 1) {
      const diff = latest.value - first.value;
      deltaPill.textContent = `较首条 ${diff > 0 ? '+' : ''}${diff.toFixed(1)} kg`;
      deltaPill.className = `pill ${diff <= 0 ? 'pill-green' : 'pill-red'}`;
    } else {
      deltaPill.textContent = '已开始记录';
      deltaPill.className = 'pill pill-green';
    }

    const total = first.value - goal;
    const done = first.value - latest.value;
    let percent = 0;
    if (total > 0) {
      percent = Math.min(Math.max(done / total, 0), 1) * 100;
    } else if (latest.value <= goal) {
      percent = 100;
    }

    percentText.textContent = `${Math.round(percent)}%`;
    bar.style.width = `${percent}%`;
  }

  function renderHomeCalorie() {
    const intake = totalIntake();
    const target = state.target;
    const remain = target - intake;
    const status = $('#calorieStatus');
    const bar = $('#calorieBar');
    const percent = target > 0 ? Math.min(100, (intake / target) * 100) : 0;

    $('#todayIntake').textContent = formatNumber(intake);
    $('#todayTarget').textContent = formatNumber(target);
    bar.style.width = `${percent}%`;
    bar.classList.toggle('over', intake > target);

    if (intake === 0) {
      status.textContent = '尚未记录';
      status.className = 'pill';
    } else if (intake > target) {
      status.textContent = `超出 ${formatNumber(intake - target)}`;
      status.className = 'pill pill-red';
    } else if (intake >= target * 0.9) {
      status.textContent = '接近预算';
      status.className = 'pill pill-amber';
    } else {
      status.textContent = '预算充足';
      status.className = 'pill pill-green';
    }

    const label = $('#todayRemainLabel');
    label.innerHTML = remain >= 0
      ? `剩余 <b>${formatNumber(remain)}</b> kcal`
      : `超出 <b>${formatNumber(-remain)}</b> kcal`;
  }

  function renderHomeWater() {
    const cups = todayWater();
    const count = cups.filter(Boolean).length;
    const container = $('#waterCups');

    container.innerHTML = cups
      .map(
        (active, index) => `
        <button class="water-cup${active ? ' active' : ''}" type="button"
          data-index="${index}" aria-pressed="${active}" aria-label="第 ${index + 1} 杯水">
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 3.2s5.6 5.9 5.6 10.1a5.6 5.6 0 1 1-11.2 0C6.4 9.1 12 3.2 12 3.2Z"
              stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
          </svg>
        </button>`
      )
      .join('');

    $('#waterCount').textContent = `${count} / ${CUP_COUNT} 杯`;
    $('#waterMl').textContent = formatNumber(count * CUP_ML);
    $('#heroWater').textContent = String(count);
  }

  // 只保留有效课卡：缺 id / 标题 / 正文的条目跳过，标题重复的只留第一条。
  function lessonPool() {
    const seen = new Set();
    return LESSONS.filter((lesson) => {
      if (!lesson || typeof lesson !== 'object') return false;
      const id = String(lesson.id || '').trim();
      const title = String(lesson.title || '').trim();
      const body = String(lesson.body || '').trim();
      if (!id || !title || !body) return false;
      if (seen.has(title)) return false;
      seen.add(title);
      return true;
    });
  }

  // 距 2026-01-01 的本地天数差，避免时区与夏令时误差。
  function lessonDayIndex(date = new Date()) {
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const epoch = new Date(2026, 0, 1);
    return Math.round((start - epoch) / 86400000);
  }

  function lessonForDate(date = new Date()) {
    const pool = lessonPool();
    if (!pool.length) return null;
    const days = lessonDayIndex(date);
    return pool[((days % pool.length) + pool.length) % pool.length];
  }

  // 已读记录按日期保存，只保留最近 30 天，旧数据缺失时安全兜底。
  // 知识库分类的固定展示顺序。
  const LESSON_CATEGORIES = ['体重与称重', '饮食与营养', '运动与训练', '心理与习惯'];

  // 已读记录按课程 id 保存（{ [lessonId]: 'YYYY-MM-DD' }），只保留最近 30 天；
  // 兼容旧结构（{ 'YYYY-MM-DD': lessonId }），迁移为按课程 id 记录。
  function normalizeLessonRead(raw) {
    const result = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
    const cutoff = dateKey(addDays(new Date(), -30));
    const isDate = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value);
    Object.keys(raw).forEach((key) => {
      const value = raw[key];
      if (typeof value !== 'string' || !value.trim()) return;
      const trimmed = value.trim();
      // 新结构：key 为课程 id，value 为日期
      if (isDate(trimmed) && !isDate(key)) {
        if (trimmed < cutoff) return;
        result[key] = trimmed;
        return;
      }
      // 旧结构：key 为日期，value 为课程 id——迁移为按课程 id 记录，保留较新日期
      if (isDate(key)) {
        if (key < cutoff) return;
        if (!result[trimmed] || key > result[trimmed]) result[trimmed] = key;
      }
    });
    return result;
  }

  function isLessonRead(lessonId, readMap) {
    const map = readMap || (state.lessonRead && typeof state.lessonRead === 'object' ? state.lessonRead : {});
    return Boolean(lessonId && map[lessonId]);
  }

  function renderHomeLesson() {
    const card = $('#homeLesson');
    const body = $('#lessonBody');
    if (!card || !body) return;
    const lesson = lessonForDate();
    if (!lesson) {
      card.hidden = true;
      body.innerHTML = '';
      return;
    }
    card.hidden = false;
    const readMap = state.lessonRead && typeof state.lessonRead === 'object' ? state.lessonRead : {};
    if (isLessonRead(lesson.id, readMap)) {
      card.classList.add('is-done');
      body.innerHTML = `
        <div class="lesson-done">
          <span class="lesson-done-check" aria-hidden="true">✓</span>
          <span>今日一课已完成 · 明天见</span>
        </div>`;
      return;
    }
    card.classList.remove('is-done');
    body.innerHTML = `
      <h3 class="lesson-title">${escapeHtml(lesson.title)}</h3>
      <p class="lesson-body">${escapeHtml(lesson.body)}</p>
      ${lesson.tip ? `<p class="lesson-tip"><span class="lesson-tip-label">今天可以这样做</span>${escapeHtml(lesson.tip)}</p>` : ''}
      <div class="lesson-foot">
        <button class="btn btn-primary btn-sm" type="button" data-lesson-done>知道了</button>
      </div>`;
  }

  function completeHomeLesson() {
    if (guardDemoWrite()) return;
    const lesson = lessonForDate();
    if (!lesson) return;
    if (!state.lessonRead || typeof state.lessonRead !== 'object') state.lessonRead = {};
    state.lessonRead[lesson.id] = dateKey();
    state.lessonRead = normalizeLessonRead(state.lessonRead);
    saveState();
    renderHomeLesson();
    showToast('明天见，今天继续按计划来');
  }

  // 匹配标题/正文/建议关键词（不区分大小写，空格分词取交集）。
  function lessonMatchesTerm(lesson, term) {
    const terms = String(term || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
    if (!terms.length) return true;
    const haystack = `${lesson.title} ${lesson.body} ${lesson.tip || ''}`.toLowerCase();
    return terms.every((word) => haystack.includes(word));
  }

  function lessonSummary(text, max = 40) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    return clean.length > max ? `${clean.slice(0, max)}…` : clean;
  }

  function markLessonRead(lesson) {
    if (!lesson) return;
    if (guardDemoWrite()) return;
    if (!state.lessonRead || typeof state.lessonRead !== 'object') state.lessonRead = {};
    state.lessonRead[lesson.id] = dateKey();
    state.lessonRead = normalizeLessonRead(state.lessonRead);
    saveState();
    renderHomeLesson();
    showToast('已标记为已读');
  }

  // 知识库面板：与首页当日课卡共用 LESSONS 数据与 lessonRead 已读状态。
  function openLessonLibrary() {
    const pool = lessonPool();
    if (!pool.length) return;
    const categories = LESSON_CATEGORIES.filter((cat) => pool.some((lesson) => lesson.category === cat));
    const libState = { term: '', category: '全部', openId: null };

    const chipsHtml = ['全部', ...categories].map((cat) =>
      `<button class="lesson-lib-chip${cat === '全部' ? ' active' : ''}" type="button" data-lesson-cat="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
    ).join('');

    const bodyHtml = `
      <div class="lesson-lib-head">
        <div class="lesson-lib-title">
          <strong>知识库</strong>
          <small>共 ${pool.length} 条减脂知识</small>
        </div>
        <button class="lesson-lib-close" type="button" data-lesson-lib-close aria-label="关闭">✕</button>
      </div>
      <input class="lesson-lib-search" type="search" placeholder="搜索标题或正文，空格分词" data-lesson-lib-search aria-label="搜索知识库">
      <div class="lesson-lib-chips" data-lesson-lib-chips>${chipsHtml}</div>
      <div class="lesson-lib-list" data-lesson-lib-list></div>`;

    const { overlay, close } = openOverlayDialog(bodyHtml, 'lesson-lib-dialog');
    overlay.classList.add('lesson-lib-overlay');
    const listEl = overlay.querySelector('[data-lesson-lib-list]');
    const searchEl = overlay.querySelector('[data-lesson-lib-search]');
    const chipsEl = overlay.querySelector('[data-lesson-lib-chips]');

    const readMap = () => (state.lessonRead && typeof state.lessonRead === 'object' ? state.lessonRead : {});

    const renderList = () => {
      const map = readMap();
      const filtered = pool.filter((lesson) =>
        (libState.category === '全部' || lesson.category === libState.category) &&
        lessonMatchesTerm(lesson, libState.term)
      );
      if (!filtered.length) {
        listEl.innerHTML = '<div class="lesson-lib-empty">没有找到相关内容</div>';
        return;
      }
      listEl.innerHTML = filtered.map((lesson) => {
        const read = Boolean(map[lesson.id]);
        const open = libState.openId === lesson.id;
        return `
          <div class="lesson-lib-item${open ? ' open' : ''}" data-lesson-item="${escapeHtml(lesson.id)}">
            <div class="lesson-lib-item-head" data-lesson-toggle="${escapeHtml(lesson.id)}" role="button" tabindex="0">
              <div class="lesson-lib-item-main">
                <div class="lesson-lib-item-meta">
                  <span class="lesson-lib-cat">${escapeHtml(lesson.category || '未分类')}</span>
                  ${read ? '<span class="lesson-lib-read">已读</span>' : ''}
                </div>
                <strong class="lesson-lib-item-title">${escapeHtml(lesson.title)}</strong>
                ${open ? '' : `<p class="lesson-lib-item-summary">${escapeHtml(lessonSummary(lesson.body))}</p>`}
              </div>
              <span class="lesson-lib-arrow" aria-hidden="true">${open ? '▾' : '›'}</span>
            </div>
            ${open ? `
              <div class="lesson-lib-detail">
                <p class="lesson-lib-detail-body">${escapeHtml(lesson.body)}</p>
                ${lesson.tip ? `<p class="lesson-lib-detail-tip"><span>今天可以这样做</span>${escapeHtml(lesson.tip)}</p>` : ''}
                <div class="lesson-lib-detail-foot">
                  ${read
                    ? '<span class="lesson-lib-done">✓ 已读</span>'
                    : `<button class="btn btn-primary btn-sm" type="button" data-lesson-mark="${escapeHtml(lesson.id)}">知道了</button>`}
                </div>
              </div>` : ''}
          </div>`;
      }).join('');
    };

    const toggleItem = (id) => {
      libState.openId = libState.openId === id ? null : id;
      renderList();
    };

    overlay.addEventListener('click', (event) => {
      if (event.target.closest('[data-lesson-lib-close]')) { close(); return; }
      const chip = event.target.closest('[data-lesson-cat]');
      if (chip) {
        libState.category = chip.getAttribute('data-lesson-cat');
        libState.openId = null;
        chipsEl.querySelectorAll('[data-lesson-cat]').forEach((el) => el.classList.toggle('active', el === chip));
        renderList();
        return;
      }
      const markBtn = event.target.closest('[data-lesson-mark]');
      if (markBtn) {
        const lesson = pool.find((item) => item.id === markBtn.getAttribute('data-lesson-mark'));
        markLessonRead(lesson);
        renderList();
        return;
      }
      const toggle = event.target.closest('[data-lesson-toggle]');
      if (toggle) toggleItem(toggle.getAttribute('data-lesson-toggle'));
    });

    overlay.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const toggle = event.target.closest('[data-lesson-toggle]');
      if (!toggle) return;
      event.preventDefault();
      toggleItem(toggle.getAttribute('data-lesson-toggle'));
    });

    if (searchEl) {
      searchEl.addEventListener('input', () => {
        libState.term = searchEl.value;
        libState.openId = null;
        renderList();
      });
    }

    renderList();
    if (searchEl) requestAnimationFrame(() => searchEl.focus());
  }

  function renderHomeTip() {
    const index = ((state.tipIndex % TIPS.length) + TIPS.length) % TIPS.length;
    $('#tipText').textContent = TIPS[index];
  }

  function renderHomeStatus() {
    $('#homeDate').textContent = todayLabel();
    const completeness = recordCompleteness();
    const recordPill = $('#recordPill');
    recordPill.textContent = `今天 ${completeness.done}/4 项已记录`;
    recordPill.className = completeness.done === 4 ? 'pill pill-green' : 'pill';
    $('#streakPill').textContent = `连续 ${recordStreak()} 天`;

    const planPill = $('#homePlanPill');
    if (planPill) {
      const plan = todayPlanInfo();
      if (!plan || plan.type === 'unset') {
        planPill.textContent = '还没设置周计划';
        planPill.className = 'pill';
      } else if (plan.type === 'rest') {
        planPill.textContent = '今天休息';
        planPill.className = 'pill';
      } else {
        planPill.textContent = `今天：${plan.name}`;
        planPill.className = 'pill pill-green';
      }
    }
  }

  function renderHomeBudget() {
    const intake = totalIntake();
    const target = Number(state.target) || 0;
    const refund = exerciseRefund();
    const bank = normalizeSettings(state.settings).weekendBank;
    const restActive = isRestWeekDate(dateKey());
    const baseTarget = restActive ? baseTargetForDate(dateKey()) : target;
    const budget = baseTarget + weekendBankAdjustment(dateKey()) + refund;
    const remain = budget - intake;
    const hasIntake = intake > 0;
    const maintaining = isMaintenanceActive();

    $('#budgetPill').textContent = target
      ? `${restActive ? '休息周' : maintaining ? '维持预算' : '预算'} ${formatNumber(budget)} kcal`
      : '待设置';
    $('#budgetBreakdown').textContent = target
      ? restActive
        ? `休息周 · 目标按维持热量 ${formatNumber(baseTarget)} kcal + 运动回补 ${formatNumber(refund)} kcal（${refundPercent()}%）`
        : bank.enabled
          ? `今日预算 ${formatNumber(budget)} kcal（含周末银行：工作日 −${bank.weekdayCut} / 周末 +${Math.round((bank.weekdayCut * 5) / 2)}）`
          : maintaining
            ? `维持热量 ${formatNumber(target)} kcal + 运动回补 ${formatNumber(refund)} kcal（${refundPercent()}%）`
            : `目标 ${formatNumber(target)} kcal + 运动回补 ${formatNumber(refund)} kcal（${refundPercent()}%）`
      : '完成设置后生成每日预算';
    $('#homeIntake').textContent = hasIntake ? formatNumber(intake) : '—';
    $('#homeBudget').textContent = target ? formatNumber(budget) : '—';
    $('#homeRemain').textContent = !target
      ? '完成设置后开始记录'
      : maintaining
        ? (hasIntake ? (remain >= 0 ? '今天在目标范围内' : `超出 ${formatNumber(-remain)} kcal`) : '今天还没记录')
        : hasIntake
          ? (remain >= 0 ? `剩余 ${formatNumber(remain)} kcal` : `超出 ${formatNumber(-remain)} kcal`)
          : '今天还没记录';
    const budgetMain = $('.home-budget-main');
    if (budgetMain) budgetMain.classList.toggle('empty', !hasIntake);
    $('#homeFirstMealBtn').hidden = !target;
    $('#homeFirstMealBtn').textContent = hasIntake ? '继续记录' : '记录第一餐';

    // 周末银行开启时，预算卡下方显示本周额度使用情况
    const weekBankEl = $('#homeWeekBank');
    if (weekBankEl) {
      if (bank.enabled && target > 0) {
        const weekTotal = weekBankTotal();
        const weekUsed = weekBankUsed();
        weekBankEl.hidden = false;
        weekBankEl.textContent = `本周已用 ${formatNumber(weekUsed)} / 周额度 ${formatNumber(weekTotal)} kcal（还剩 ${formatNumber(weekTotal - weekUsed)}）`;
      } else {
        weekBankEl.hidden = true;
      }
    }

    // 休息周：预算卡显示标记，并提供「提前结束休息周」按钮。
    const restNote = $('#homeRestNote');
    if (restNote) {
      restNote.hidden = !restActive;
      if (restActive) restNote.textContent = `休息周进行中 · 目标按维持热量 ${formatNumber(baseTarget)} kcal`;
    }
    const endRestBtn = $('#homeEndRestBtn');
    if (endRestBtn) endRestBtn.hidden = !restActive;

    const metrics = state.profile ? computeMetrics(state.profile) : null;
    const macros = dayMacros(dateKey());
    const homeMacroRows = [
      { value: '#homeProtein', goal: '#homeProteinGoal', bar: '#homeProteinBar', metric: '#homeMetricProtein', got: macros.protein, goalValue: metrics ? metrics.protein : 0 },
      { value: '#homeCarbs', goal: '#homeCarbsGoal', bar: '#homeCarbsBar', metric: '#homeMetricCarbs', got: macros.carbs, goalValue: metrics ? metrics.carbs : 0 },
      { value: '#homeFat', goal: '#homeFatGoal', bar: '#homeFatBar', metric: '#homeMetricFat', got: macros.fat, goalValue: metrics ? metrics.fat : 0 }
    ];
    homeMacroRows.forEach((item) => {
      const bar = $(item.bar);
      if (!bar) return;
      $(item.value).textContent = formatGrams(item.got);
      $(item.goal).textContent = item.goalValue ? String(item.goalValue) : '—';
      bar.style.width = item.goalValue > 0
        ? `${Math.min(100, (item.got / item.goalValue) * 100)}%`
        : '0%';
      const over = item.goalValue > 0 && item.got > item.goalValue;
      bar.classList.toggle('over', over);
      const metric = item.metric ? $(item.metric) : null;
      if (metric) metric.classList.toggle('is-over', over);
    });

    const cups = todayWater().filter(Boolean).length;
    const todayKey = dateKey();
    const waterMlList = state.waterMl && Array.isArray(state.waterMl[todayKey]) ? state.waterMl[todayKey] : [];
    const water = waterSetting();
    const waterGoal = waterGoalForDate(todayKey);
    const suggestion = suggestedWaterMl();
    const totalWaterMl = waterMlForDate(todayKey);
    $('#homeWater').textContent = formatNumber(totalWaterMl);
    if ($('#homeWaterGoal')) $('#homeWaterGoal').textContent = formatNumber(waterGoal.targetMl);
    $('#homeWaterBar').style.width = `${Math.min(100, (totalWaterMl / waterGoal.targetMl) * 100)}%`;

    const waterAdvice = $('#homeWaterAdvice');
    const waterSuggestText = $('#homeWaterSuggest');
    const waterAdopt = $('#homeWaterAdopt');
    if (waterAdvice && waterSuggestText && waterAdopt) {
      if (suggestion) {
        waterAdvice.hidden = false;
        waterSuggestText.textContent = `建议 ${formatNumber(suggestion.base)} ml（按体重 ${formatWaterWeight(suggestion.weight)} kg × 35）`;
        waterAdopt.hidden = Math.abs(water.targetMl - suggestion.base) < 300;
      } else {
        waterAdvice.hidden = true;
        waterAdopt.hidden = true;
      }
    }
    const waterExercise = $('#homeWaterExercise');
    if (waterExercise) waterExercise.hidden = waterGoal.bonus <= 0;

    $('#homeWaterAdd').disabled = !target;
    const volumeToggle = $('#homeWaterVolumeToggle');
    if (volumeToggle) volumeToggle.disabled = !target;
    const caffeineBtn = $('#homeWaterCaffeine');
    if (caffeineBtn) caffeineBtn.disabled = !target;
    $('#homeWaterRemove').disabled = cups <= 0 && !waterMlList.length;

    const caffeineCount = Number(state.caffeine && state.caffeine[todayKey]) || 0;
    const caffeineTip = $('#homeCaffeineTip');
    if (caffeineTip) {
      const lateEnough = new Date().getHours() >= 17;
      caffeineTip.hidden = !(caffeineCount > 0 && lateEnough);
    }

    $('#homeExercise').textContent = formatNumber(todayBurned());
  }

  function buildHomeTodos() {
    const todos = [];
    const metrics = state.profile ? computeMetrics(state.profile) : null;
    const intake = totalIntake();
    const protein = totalProtein();
    const today = dateKey();
    const hasWeight = state.weights.some((item) => item && item.date === today);
    const hasExercise = (Array.isArray(state.exercises[today]) && state.exercises[today].length > 0)
      || Boolean(state.workouts[today] && Object.values(state.workouts[today]).some(Boolean));


    if (!intake) {
      todos.push({ text: '记录第一餐', hint: '今天还没记录饮食', href: 'diet.html' });
    } else if (metrics && protein < metrics.protein) {
      todos.push({
        text: `蛋白质还差 ${Math.round(metrics.protein - protein)} g`,
        hint: '补一份鱼、鸡胸肉或豆制品',
        href: 'diet.html?filter=蛋白质'
      });
    }

    // 待办按总毫升判断达标（含按容量记录），差值按剩余毫升显示
    const todayWaterMl = waterMlForDate(today);
    const todayWaterGoal = waterGoalForDate(today);
    if (todayWaterMl < todayWaterGoal.targetMl) {
      const remainMl = Math.round(todayWaterGoal.targetMl - todayWaterMl);
      todos.push({ text: `喝水还差 ${formatNumber(remainMl)} ml`, hint: '点一下记一杯，或按容量记录', action: 'water' });
    }

    const trainingPlan = todayPlanInfo();
    const isRestDay = trainingPlan && trainingPlan.type === 'rest';
    if (!hasExercise && !isRestDay) {
      const partNames = trainingPlan && trainingPlan.parts.length
        ? trainingPlan.parts.map((key) => (TRAINING_PLANS[key] ? TRAINING_PLANS[key].name : key)).join(' / ')
        : '从第 1 个动作开始';
      todos.push({
        text: trainingPlan && trainingPlan.parts.length ? `今天练${trainingPlan.name}` : '今天还没训练',
        hint: trainingPlan && trainingPlan.parts.length ? `${partNames} · 点击开始` : partNames,
        href: 'activity.html?tab=strength'
      });
    }

    if (!hasWeight) {
      todos.push({ text: '还没称重', hint: '记录第一次体重', href: 'weight.html' });
    }

    return todos.slice(0, 4);
  }

  function renderHomeTodos() {
    const todos = buildHomeTodos();
    $('#homeTodoCount').textContent = todos.length ? `${todos.length} 项` : '全部完成';
    if (!todos.length) {
      $('#homeTodos').innerHTML = '<div class="home-todos-done"><span>✓</span><p>今天都完成了，明天见。</p></div>';
      return;
    }
    $('#homeTodos').innerHTML = todos.map((todo) => {
      const inner = `<span class="home-todo-dot"></span>
        <span class="home-todo-text"><strong>${escapeHtml(todo.text)}</strong><small>${escapeHtml(todo.hint)}</small></span>
        <span class="home-todo-arrow">→</span>`;
      return todo.href
        ? `<a class="home-todo" href="${todo.href}">${inner}</a>`
        : `<button class="home-todo" type="button" data-todo-action="${todo.action}">${inner}</button>`;
    }).join('');
  }

  function renderHomeWeek() {
    const days = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = addDays(new Date(), -offset);
      const key = dateKey(date);
      const meals = Array.isArray(state.meals[key]) ? state.meals[key] : [];
      days.push({
        key,
        kcal: meals.reduce((sum, meal) => sum + (Number(meal.kcal) || 0), 0),
        weekday: ['日', '一', '二', '三', '四', '五', '六'][date.getDay()]
      });
    }
    const target = Number(state.target) || 0;
    const max = Math.max(...days.map((day) => day.kcal), target, 1);
    $('#weekHeat').innerHTML = days.map((day) => {
      const height = Math.max(3, Math.round((day.kcal / max) * 100));
      const over = target > 0 && day.kcal > budgetForDate(day.key);
      return `<div class="week-bar-wrap" title="${day.key} · ${formatNumber(day.kcal)} kcal">
        <span class="week-bar-value">${day.kcal ? formatNumber(day.kcal) : ''}</span>
        <span class="week-bar${over ? ' over' : ''}" style="height:${height}%"></span>
        <small>${day.weekday}</small>
      </div>`;
    }).join('');

    const sorted = sortedWeights();
    const latest = sorted[sorted.length - 1];
    const weekStart = addDays(new Date(), -6);
    const recent = sorted.filter((item) => parseDateKey(item.date) >= weekStart);
    if (!recent.length) {
      $('#weekWeight').innerHTML = '<p class="week-empty">还没称过体重</p><a class="text-link" href="weight.html">称第一次体重 →</a>';
    } else if (recent.length === 1) {
      $('#weekWeight').innerHTML = `<p class="week-empty">当前 <b>${formatWeight(recent[0].value)}</b></p><a class="text-link" href="weight.html">继续记录 →</a>`;
    } else {
      const width = 240;
      const height = 74;
      const values = recent.map((item) => Number(item.value));
      const min = Math.min(...values) - 0.3;
      const max = Math.max(...values) + 0.3;
      const range = max - min || 1;
      const points = recent.map((item, index) => {
        const x = (index / (recent.length - 1)) * width;
        const y = height - ((Number(item.value) - min) / range) * height;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      }).join(' ');
      $('#weekWeight').innerHTML = `
        <p class="week-empty">体重 <b>${formatWeight(latest.value)}</b></p>
        <svg class="week-weight-chart" viewBox="0 0 ${width} ${height}" aria-hidden="true">
          <polyline points="${points}" fill="none" stroke="#248a3d" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>`;
    }

    let trainingDays = 0;
    let waterDays = 0;
    const waterTrend = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = addDays(new Date(), -offset);
      const key = dateKey(date);
      const hasTraining = hasExerciseOn(key);
      if (hasTraining) trainingDays += 1;
      const goal = waterGoalForDate(key);
      const dayMl = waterMlForDate(key);
      const met = dayMl >= goal.targetMl;
      if (met) waterDays += 1;
      const ratio = goal.targetMl > 0 ? Math.min(1, dayMl / goal.targetMl) : 0;
      waterTrend.push({
        key,
        weekday: ['日', '一', '二', '三', '四', '五', '六'][date.getDay()],
        count: goal.cupMl > 0 ? Math.round(dayMl / goal.cupMl) : 0,
        cupTarget: goal.cupTarget,
        met,
        logged: dayMl > 0,
        height: Math.max(8, Math.round(ratio * 100))
      });
    }

    const waterTrendBox = $('#weekWater');
    if (waterTrendBox) {
      waterTrendBox.innerHTML = `
        <div class="week-water-head"><span>饮水趋势</span><small>已喝 / 目标杯数</small></div>
        <div class="week-water-bars">${waterTrend.map((day) => `
          <div class="week-water-col" title="${day.key} · ${day.count} / ${day.cupTarget} 杯">
            <span class="week-water-bar${day.met ? ' met' : ''}${day.logged ? '' : ' empty'}"
              style="height:${day.logged ? day.height : 100}%"></span>
            <small>${day.weekday}</small>
          </div>`).join('')}
        </div>`;
    }

    const start = Number(state.startWeight);
    const delta = start && latest ? latest.value - start : null;
    const deltaClass = delta == null ? '' : (delta <= 0 ? ' good' : ' warn');
    $('#weekStats').innerHTML = `
      <span>训练 ${trainingDays} 次</span>
      <span>饮水达标 ${waterDays} 天</span>
      <span class="week-delta${deltaClass}">${delta == null ? '较起始 —' : `较起始 ${formatWeightDelta(delta)}`}</span>`;
  }

  function renderHomeTipContextual() {
    const metrics = state.profile ? computeMetrics(state.profile) : null;
    const protein = totalProtein();
    const intake = totalIntake();
    const budget = dailyBudget();
    const cups = todayWater().filter(Boolean).length;
    const sorted = sortedWeights();
    let message = '';

    if (metrics && intake > 0 && protein < metrics.protein * 0.8) {
      message = `今天蛋白质还差 ${Math.round(metrics.protein - protein)} g，晚餐补一份鱼、鸡胸肉或豆腐。`;
    } else if (intake > 0 && budget - intake > 900) {
      message = `今天热量缺口还有 ${formatNumber(budget - intake)} kcal，偏大，建议加一餐，别硬扛。`;
    } else if (cups < 4) {
      message = '今天喝水还偏少，先补一杯水，再继续记录。';
    } else if (sorted.length >= 2) {
      const latest = sorted[sorted.length - 1];
      const weekAgo = sorted.find((item) => parseDateKey(item.date) >= addDays(new Date(), -7));
      if (weekAgo && Math.abs(latest.value - weekAgo.value) < 0.1) {
        message = '这周体重没怎么动，别急，趋势看一周平均，也看看饮食和训练是否稳定。';
      }
    }

    if (!message) {
      const index = ((state.tipIndex % TIPS.length) + TIPS.length) % TIPS.length;
      message = TIPS[index];
    }
    $('#tipText').textContent = message;
  }

  function refreshHomeWater() {
    renderHomeStatus();
    renderHomeBudget();
    renderHomeTodos();
    renderHomeWeek();
  }

  function addHomeWater() {
    if (guardDemoWrite()) return;
    const cups = todayWater();
    const index = cups.findIndex((active) => !active);
    if (index < 0) cups.push(true);
    else cups[index] = true;
    state.water[dateKey()] = cups;
    saveState();
    if (typeof page !== 'undefined' && page === 'home') refreshHomeWater();
    showToast('已记录 1 杯水');
  }

  function removeHomeWater() {
    if (guardDemoWrite()) return;
    const key = dateKey();
    const mlList = state.waterMl && Array.isArray(state.waterMl[key]) ? state.waterMl[key] : [];
    // 优先撤销容量记录，毫升数组清空后再按「−1 杯」撤布尔杯。
    if (mlList.length) {
      const removedMl = mlList.pop();
      state.waterMl[key] = mlList;
      saveState();
      refreshHomeWater();
      showToast(`已撤销 ${formatNumber(removedMl)} ml 容量记录`);
      return;
    }
    const cups = todayWater();
    const index = cups.lastIndexOf(true);
    if (index < 0) {
      showToast('今天还没有饮水记录');
      return;
    }
    cups[index] = false;
    const cupsTarget = waterSetting().cupTarget;
    while (cups.length > cupsTarget && !cups[cups.length - 1]) cups.pop();
    state.water[dateKey()] = cups;
    saveState();
    refreshHomeWater();
    showToast('已撤销 1 杯水');
  }

  // T-040 按容量记录饮水：写入独立的 waterMl 数组，不动旧的布尔杯结构。
  function addHomeWaterVolume(ml) {
    if (guardDemoWrite()) return;
    const amount = Math.round(Number(ml));
    if (!(Number.isFinite(amount) && amount >= 50 && amount <= 2000)) {
      showToast('请输入 50–2000 ml 的容量');
      return;
    }
    const key = dateKey();
    if (!state.waterMl || typeof state.waterMl !== 'object') state.waterMl = {};
    const list = Array.isArray(state.waterMl[key]) ? state.waterMl[key].slice() : [];
    list.push(amount);
    state.waterMl[key] = list;
    saveState();
    refreshHomeWater();
    showToast(`已记录 ${formatNumber(amount)} ml 水`, {
      actionText: '撤销',
      onAction: () => undoHomeWaterVolume()
    });
  }

  function undoHomeWaterVolume() {
    if (guardDemoWrite()) return;
    const key = dateKey();
    const list = state.waterMl && Array.isArray(state.waterMl[key]) ? state.waterMl[key] : [];
    if (!list.length) return;
    list.pop();
    state.waterMl[key] = list;
    saveState();
    refreshHomeWater();
    showToast('已撤销容量记录');
  }

  // T-040 咖啡因：点击一次记一次，旧数据缺字段按 0。
  function addHomeCaffeine() {
    if (guardDemoWrite()) return;
    const key = dateKey();
    if (!state.caffeine || typeof state.caffeine !== 'object') state.caffeine = {};
    const current = Number(state.caffeine[key]) || 0;
    state.caffeine[key] = current + 1;
    saveState();
    refreshHomeWater();
    showToast('已记录 1 次咖啡因');
  }

  function toggleWaterVolumePanel() {
    const panel = $('#homeWaterVolumePanel');
    const toggle = $('#homeWaterVolumeToggle');
    if (!panel) return;
    const willShow = panel.hidden;
    panel.hidden = !willShow;
    if (toggle) toggle.setAttribute('aria-expanded', willShow ? 'true' : 'false');
  }

  function handleWaterVolumeClick(event) {
    const chip = event.target.closest('[data-water-ml]');
    if (chip) {
      addHomeWaterVolume(Number(chip.getAttribute('data-water-ml')));
      return;
    }
    if (event.target.closest('#homeWaterCustomAdd')) {
      const input = $('#homeWaterCustomInput');
      const value = input ? Number(input.value) : NaN;
      if (!(Number.isFinite(value) && value >= 50 && value <= 2000)) {
        showToast('请输入 50–2000 ml 的容量');
        if (input) input.focus();
        return;
      }
      addHomeWaterVolume(value);
      if (input) input.value = '';
    }
  }

  // 只在用户点击时采用建议值，不自动覆盖现有饮水设置。
  function adoptSuggestedWater() {
    if (guardDemoWrite()) return;
    const suggestion = suggestedWaterMl();
    if (!suggestion) return;
    state.settings = normalizeSettings({
      ...(state.settings || {}),
      waterTargetMl: suggestion.base
    });
    saveState();
    renderHomeStatus();
    renderHomeBudget();
    renderHomeTodos();
    renderHomeWeek();
    showToast(`饮水目标已改为 ${formatNumber(suggestion.base)} ml`);
  }

  function initHomePage() {
    renderHomeStatus();
    renderHomeBudget();
    renderHomeTodos();
    renderHomeWeek();
    renderHomeTipContextual();
    renderHomeLesson();
    renderHomeReportBanner();

    $('#homeWaterAdd').addEventListener('click', addHomeWater);
    $('#homeWaterRemove').addEventListener('click', removeHomeWater);
    const endRestBtn = $('#homeEndRestBtn');
    if (endRestBtn) endRestBtn.addEventListener('click', endRestWeekEarly);
    const waterVolumeToggle = $('#homeWaterVolumeToggle');
    if (waterVolumeToggle) waterVolumeToggle.addEventListener('click', toggleWaterVolumePanel);
    const waterVolumePanel = $('#homeWaterVolumePanel');
    if (waterVolumePanel) waterVolumePanel.addEventListener('click', handleWaterVolumeClick);
    const waterCaffeine = $('#homeWaterCaffeine');
    if (waterCaffeine) waterCaffeine.addEventListener('click', addHomeCaffeine);
    const adoptWaterBtn = $('#homeWaterAdopt');
    if (adoptWaterBtn) adoptWaterBtn.addEventListener('click', adoptSuggestedWater);
    $('#lessonBody').addEventListener('click', (event) => {
      if (event.target.closest('[data-lesson-done]')) completeHomeLesson();
    });
    const lessonLibOpen = $('#lessonLibOpen');
    if (lessonLibOpen) lessonLibOpen.addEventListener('click', openLessonLibrary);
    $('#homeTodos').addEventListener('click', (event) => {
      const button = event.target.closest('[data-todo-action="water"]');
      if (button) addHomeWater();
    });
    $('#moreToolsBtn').addEventListener('click', () => {
      const panel = $('#moreTools');
      const hidden = panel.hidden;
      panel.hidden = !hidden;
      $('#moreToolsBtn').textContent = hidden ? '收起工具 ↑' : '更多工具 ↓';
    });
    $('#exportDataBtn').addEventListener('click', () => exportJsonBackup(false));
    $('#nextTipBtn').addEventListener('click', () => {
      state.tipIndex = (state.tipIndex + 1) % TIPS.length;
      saveState();
      renderHomeTipContextual();
    });
  }

  /* ------------------------------------------------------------------------
     热量计算页
     ------------------------------------------------------------------------ */

  function readCalcForm() {
    const sexInput = $('input[name="sex"]:checked');
    const intensityInput = $('input[name="intensity"]:checked');
    const goalTypeInput = $('input[name="goalType"]:checked');
    const bodyFatValue = Number($('#bodyFat').value);
    return {
      sex: sexInput ? sexInput.value : 'female',
      age: numOr($('#age').value, 28),
      height: displayToCm(numOr($('#height').value, Number(formatHeightValue(162)))),
      weight: displayToKg(numOr($('#calcWeight').value, Number(formatWeightValue(68.4)))),
      bodyFat: Number.isFinite(bodyFatValue) && bodyFatValue > 0 ? bodyFatValue : null,
      goalWeight: displayToKg(Number($('#calcGoalWeight').value)),
      activity: $('#activity').value || 'light',
      training: $('#training').value || 'low',
      goalType: goalTypeInput ? goalTypeInput.value : 'cut',
      intensity: intensityInput ? intensityInput.value : 'standard',
      refundRate: Number($('#refundRate').value)
    };
  }

  function fillCalcForm(profile) {
    const sexInput = $(`input[name="sex"][value="${profile.sex}"]`);
    if (sexInput) sexInput.checked = true;
    $('#age').value = profile.age;
    $('#height').value = formatHeightValue(profile.height);
    $('#calcWeight').value = formatWeightValue(profile.weight);
    $('#calcGoalWeight').value = state.goalWeight == null ? '' : formatWeightValue(state.goalWeight);
    const heightLabel = document.querySelector('label[for="height"]');
    if (heightLabel) heightLabel.textContent = `身高（${lengthUnit()}）`;
    const weightLabel = document.querySelector('label[for="calcWeight"]');
    if (weightLabel) weightLabel.textContent = `体重（${weightUnit()}）`;
    const goalLabel = document.querySelector('label[for="calcGoalWeight"]');
    if (goalLabel) goalLabel.textContent = `目标体重（${weightUnit()}）`;
    const heightUnitEl = $('#heightUnit');
    if (heightUnitEl) heightUnitEl.textContent = lengthUnit();
    const weightUnitEl = $('#calcWeightUnit');
    if (weightUnitEl) weightUnitEl.textContent = weightUnit();
    const goalUnitEl = $('#calcGoalWeightUnit');
    if (goalUnitEl) goalUnitEl.textContent = weightUnit();
    $('#bodyFat').value = profile.bodyFat == null ? '' : profile.bodyFat;
    $('#activity').value = profile.activity;
    $('#training').value = profile.training || 'low';
    const goalTypeInput = $(`input[name="goalType"][value="${profile.goalType || 'cut'}"]`);
    if (goalTypeInput) goalTypeInput.checked = true;
    const refundRate = state.settings && Number.isFinite(Number(state.settings.refundRate))
      ? Number(state.settings.refundRate)
      : 0.5;
    $('#refundRate').value = String(refundRate);
    const intensityInput = $(`input[name="intensity"][value="${profile.intensity}"]`);
    if (intensityInput) intensityInput.checked = true;
  }

  function renderCalcResult(metrics, goalWeightOverride) {
    $('#resultCalories').textContent = formatNumber(metrics.target);
    $('#resultProtein').textContent = String(metrics.protein);
    $('#resultCarbs').textContent = String(metrics.carbs);
    $('#resultFat').textContent = String(metrics.fat);
    $('#resultBmr').textContent = formatNumber(metrics.bmr);
    $('#resultTdee').textContent = formatNumber(metrics.tdee);
    const lbmEl = $('#resultLbm');
    if (lbmEl) {
      lbmEl.textContent = metrics.lbm ? formatWeight(metrics.lbm) : '—';
    }
    const noteEl = $('#macroNote');
    if (noteEl) {
      if (metrics.macroMode === 'custom' && metrics.macroPercents) {
        const p = metrics.macroPercents;
        noteEl.textContent = `自定义比例：蛋白 ${p.protein}% · 碳水 ${p.carbs}% · 脂肪 ${p.fat}%`;
      } else {
        noteEl.textContent = `已按「${TRAINING_LABELS[metrics.training] || TRAINING_LABELS.low}」健身频率调整`;
      }
    }
    const badgeEl = $('#calcMacroModeBadge');
    if (badgeEl) badgeEl.hidden = metrics.macroMode !== 'custom';

    const goalType = metrics.goalType;
    const isCut = goalType === 'cut';
    const desc = $('#resultDesc');
    if (desc) {
      if (goalType === 'maintain') {
        desc.innerHTML = '维持模式：每日目标按总消耗设定。';
      } else if (goalType === 'bulk') {
        desc.innerHTML = `增肌模式：每日目标 = 总消耗 + ${formatNumber(BULK_SURPLUS)} kcal 盈余，`
          + `预计每周约 +${formatWeightValue(metrics.weeklyChange, 1)} ${weightUnit()}。`;
      } else if (goalType === 'recomp') {
        desc.innerHTML = '塑形重组：每日目标按总消耗设定，体重基本不变，重点放在训练与饮食结构。';
      } else if (metrics.floorCapped) {
        const gap = Math.max(0, metrics.tdee - metrics.target);
        desc.innerHTML = `目标热量已按安全下限设定为 <b>${formatNumber(metrics.target)} kcal</b>，`
          + `实际每日缺口 ${formatNumber(gap)} kcal，预计每周减重约 <b>${formatWeightValue(metrics.weeklyLoss, 2)}</b> ${weightUnit()}。`;
      } else {
        const goal = goalWeightOverride === undefined
          ? Number(state.goalWeight)
          : Number(goalWeightOverride);
        let goalDate = '';
        if (goal && metrics.weight > goal && metrics.weeklyLoss > 0.01) {
          const weeks = (metrics.weight - goal) / metrics.weeklyLoss;
          const date = addDays(new Date(), Math.round(weeks * 7));
          goalDate = `，预计 ${date.getMonth() + 1} 月 ${date.getDate()} 日达成`;
        }
        desc.innerHTML = `按当前节奏，预计每周减重约 <b>${formatWeightValue(metrics.weeklyLoss, 2)}</b> ${weightUnit()}${goalDate}。`;
      }
    }
    const intensityField = $('#intensityField');
    if (intensityField) intensityField.hidden = !isCut;
    const goalWeightField = $('#calcGoalWeightField');
    if (goalWeightField) goalWeightField.hidden = (goalType === 'bulk' || goalType === 'recomp');

    const compare = $('#budgetCompare');
    if (compare) {
      const current = Number(state.target);
      const rateInput = Number($('#refundRate').value);
      const nextRate = Number.isFinite(rateInput) ? clamp(rateInput, 0, 1) : 0.5;
      const nextRefund = Math.round((todayBurned() * nextRate) / 10) * 10;
      const currentBudget = current + exerciseRefund();
      const nextBudget = metrics.target + nextRefund;
      if (!current) {
        compare.textContent = `预算 — → ${formatNumber(nextBudget)} kcal`;
      } else if (currentBudget === nextBudget) {
        compare.textContent = `预算不变：${formatNumber(nextBudget)} kcal`;
      } else {
        const diff = nextBudget - currentBudget;
        compare.textContent = `预算 ${formatNumber(currentBudget)} → ${formatNumber(nextBudget)} kcal（${diff > 0 ? '+' : ''}${formatNumber(diff)}）`;
      }
    }
  }

  // 宏量比例自定义控件（T-045）：计算页与「我的 → 记录偏好」共用同一套标记与交互。
  function macroControlsMarkup(prefix) {
    return `
      <div class="my-subhead macro-custom-head">
        <span class="macro-custom-title">宏量比例</span>
        <span class="pill macro-badge" id="${prefix}MacroModeBadge" hidden>自定义</span>
      </div>
      <div class="field">
        <label for="${prefix}MacroMode">宏量比例模式</label>
        <select id="${prefix}MacroMode">
          <option value="auto">自动（按训练频率）</option>
          <option value="custom">自定义</option>
        </select>
      </div>
      <div id="${prefix}MacroFields" hidden>
        <div class="macro-preset-btns">
          <button type="button" class="btn btn-ghost btn-sm" data-macro-preset="balanced">均衡 25/45/30</button>
          <button type="button" class="btn btn-ghost btn-sm" data-macro-preset="highProtein">高蛋白 35/35/30</button>
          <button type="button" class="btn btn-ghost btn-sm" data-macro-preset="lowCarb">低碳 30/20/50</button>
        </div>
        <div class="field-row field-row-3">
          <div class="field">
            <label for="${prefix}MacroProtein">蛋白质 %</label>
            <div class="input-wrap"><input id="${prefix}MacroProtein" type="number" min="0" max="100" step="1" inputmode="numeric"><span>%</span></div>
          </div>
          <div class="field">
            <label for="${prefix}MacroCarbs">碳水 %</label>
            <div class="input-wrap"><input id="${prefix}MacroCarbs" type="number" min="0" max="100" step="1" inputmode="numeric"><span>%</span></div>
          </div>
          <div class="field">
            <label for="${prefix}MacroFat">脂肪 %</label>
            <div class="input-wrap"><input id="${prefix}MacroFat" type="number" min="0" max="100" step="1" inputmode="numeric"><span>%</span></div>
          </div>
        </div>
        <p class="my-hint macro-sum-hint" id="${prefix}MacroSum">合计 100%</p>
        <button type="button" class="btn btn-primary btn-sm" id="${prefix}MacroApply">应用自定义比例</button>
      </div>`;
  }

  function macroPresetForPercents(percents) {
    const hit = Object.keys(MACRO_PRESETS).find((key) => {
      const preset = MACRO_PRESETS[key];
      return preset.protein === percents.protein
        && preset.carbs === percents.carbs
        && preset.fat === percents.fat;
    });
    return hit || 'manual';
  }

  // 初始化宏量控件：渲染当前设置、绑定模式切换 / 预设 / 应用。
  // options.getMetrics 用于计算碳水是否过低（<50g）提示；options.onChange 在保存后回调刷新展示。
  function setupMacroControls(prefix, options) {
    const opts = options || {};
    const modeEl = $(`#${prefix}MacroMode`);
    if (!modeEl) return;
    const fields = $(`#${prefix}MacroFields`);
    const protEl = $(`#${prefix}MacroProtein`);
    const carbEl = $(`#${prefix}MacroCarbs`);
    const fatEl = $(`#${prefix}MacroFat`);
    const sumEl = $(`#${prefix}MacroSum`);
    const badge = $(`#${prefix}MacroModeBadge`);

    const readPercents = () => ({
      protein: clamp(Math.round(Number(protEl && protEl.value)) || 0, 0, 100),
      carbs: clamp(Math.round(Number(carbEl && carbEl.value)) || 0, 0, 100),
      fat: clamp(Math.round(Number(fatEl && fatEl.value)) || 0, 0, 100)
    });
    const updateSum = () => {
      const p = readPercents();
      const total = p.protein + p.carbs + p.fat;
      if (sumEl) {
        sumEl.textContent = `合计 ${total}%（需等于 100%）`;
        sumEl.classList.toggle('macro-sum-bad', total !== 100);
        sumEl.style.color = total !== 100 ? '#e5533d' : '';
      }
      return total;
    };
    const fill = () => {
      const settings = normalizeSettings(state.settings);
      modeEl.value = settings.macroMode;
      if (fields) fields.hidden = settings.macroMode !== 'custom';
      if (badge) badge.hidden = settings.macroMode !== 'custom';
      const p = settings.macroPercents;
      if (protEl) protEl.value = p.protein;
      if (carbEl) carbEl.value = p.carbs;
      if (fatEl) fatEl.value = p.fat;
      updateSum();
    };

    modeEl.addEventListener('change', () => {
      const custom = modeEl.value === 'custom';
      if (fields) fields.hidden = !custom;
      if (!custom) {
        state.settings = normalizeSettings({ ...(state.settings || {}), macroMode: 'auto' });
        saveState();
        if (badge) badge.hidden = true;
        if (opts.onChange) opts.onChange();
        showToast('已切回自动宏量（按训练频率）');
      }
    });
    [protEl, carbEl, fatEl].forEach((el) => el && el.addEventListener('input', updateSum));
    $$(`#${prefix}MacroFields [data-macro-preset]`).forEach((button) => {
      button.addEventListener('click', () => {
        const preset = MACRO_PRESETS[button.dataset.macroPreset];
        if (!preset) return;
        if (protEl) protEl.value = preset.protein;
        if (carbEl) carbEl.value = preset.carbs;
        if (fatEl) fatEl.value = preset.fat;
        updateSum();
      });
    });
    const applyBtn = $(`#${prefix}MacroApply`);
    if (applyBtn) {
      applyBtn.addEventListener('click', () => {
        const total = updateSum();
        if (total !== 100) {
          showToast('蛋白质 / 碳水 / 脂肪三项百分比合计需等于 100%');
          return;
        }
        const percents = readPercents();
        state.settings = normalizeSettings({
          ...(state.settings || {}),
          macroMode: 'custom',
          macroPreset: macroPresetForPercents(percents),
          macroPercents: percents
        });
        saveState();
        if (badge) badge.hidden = false;
        if (opts.onChange) opts.onChange();
        const metrics = opts.getMetrics ? opts.getMetrics() : null;
        if (metrics && metrics.carbs < 50) {
          showToast('碳水过低可能影响训练状态与情绪，请确认');
        } else {
          showToast('宏量比例已保存');
        }
      });
    }
    fill();
    return { refresh: fill };
  }

  function renderBudgetHistory() {
    const wrap = $('#budgetHistoryWrap');
    if (!wrap) return;
    const history = Array.isArray(state.budgetHistory) ? [...state.budgetHistory].slice(-10).reverse() : [];
    wrap.hidden = !history.length;
    const list = $('#budgetHistory');
    if (!list) return;
    list.innerHTML = history.map((item) => `
      <div class="budget-history-row">
        <span>${escapeHtml(item.date || '')}</span>
        <span>${item.old != null ? `${formatNumber(item.old)} → ` : ''}${formatNumber(item.new)} kcal</span>
        <small>${escapeHtml(item.reason || '调整')}</small>
      </div>`).join('');
  }

  function initCalculatorPage() {
    fillCalcForm(state.profile);
    renderCalcResult(computeMetrics(state.profile));
    renderBudgetHistory();

    const form = $('#calcForm');
    const preview = () => {
      const data = readCalcForm();
      renderCalcResult(computeMetrics(data), data.goalWeight);
    };
    if ($('#calcMacroSection')) {
      $('#calcMacroSection').innerHTML = macroControlsMarkup('calc');
      setupMacroControls('calc', {
        getMetrics: () => computeMetrics(readCalcForm()),
        onChange: preview
      });
    }
    form.addEventListener('input', preview);
    form.addEventListener('change', preview);
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const formData = readCalcForm();
      const refundRate = clamp(Number(formData.refundRate), 0, 1);
      delete formData.refundRate;
      const goalWeightValue = Number(formData.goalWeight);
      delete formData.goalWeight;
      const profile = formData;
      const goal = Number.isFinite(goalWeightValue) && goalWeightValue > 0
        ? goalWeightValue
        : (Number(state.goalWeight) || Math.round(profile.weight * 0.95 * 10) / 10);
      const safety = goalSafety(profile, goal);
if (safety.errors.some((message) => message.includes('BMI 已低于 18.5'))) {
        const switched = await showConfirmDialog({
          title: '当前 BMI 低于 18.5',
          message: '本工具不提供减脂目标，可以改用维持体重。',
          confirmText: '切换为维持',
          cancelText: '取消'
        });
        if (!switched) return;
        const maintainProfile = { ...profile, goalType: 'maintain' };
        const maintainRadio = $('input[name="goalType"][value="maintain"]');
        if (maintainRadio) maintainRadio.checked = true;
        const maintainMetrics = computeMetrics(maintainProfile);
        const oldTarget = Number(state.target);
        state.profile = maintainProfile;
        state.target = maintainMetrics.target;
        state.goalWeight = maintainProfile.weight;
        state.settings = normalizeSettings({ ...(state.settings || {}), refundRate });
        recordBudgetChange(oldTarget, maintainMetrics.target, '进入维持期', maintainProfile.weight);
        saveState();
        renderCalcResult(maintainMetrics);
        renderBudgetHistory();
        showToast('已切换为维持体重');
        return;
      }
      if (safety.errors.length) {
        showToast(safety.errors[0]);
        return;
      }
      if (safety.floorAboveTdee) {
        const proceed = await showConfirmDialog({
          title: '安全下限高于每日总消耗',
          message: `按安全下限每日需摄入 ${formatNumber(safety.metrics.floor)} kcal，`
            + `已高于你的每日总消耗 ${formatNumber(safety.metrics.tdee)} kcal（处于维持/盈余）。`
            + '建议提高日常活动量，或选择维持体重。',
          confirmText: '按安全下限设定',
          cancelText: '返回修改'
        });
        if (!proceed) return;
      }

      let finalGoal = goal;
      let riskConfirmed = false;
      if (safety.warnings.length) {
        const { action, safeWeight } = await confirmGoalWarnings(
          profile, goal, safety, '请确认保存这个目标'
        );
        if (action === false) return;
        if (action === 'alternative') finalGoal = safeWeight;
        if (action === true) riskConfirmed = true;
      }

      const metrics = safety.metrics;
      const oldTarget = Number(state.target);
      const previousProfileWeight = Number(state.profile && state.profile.weight);
      const weightChanged = !Number.isFinite(previousProfileWeight)
        || Math.abs(previousProfileWeight - Number(profile.weight)) >= 0.05;
      state.profile = profile;
      if (weightChanged) upsertWeightRecordForToday(profile.weight);
      state.target = metrics.target;
      // 增肌 / 塑形重组没有独立目标体重概念，统一按当前体重记录，避免体重页做无意义的减重预测。
      state.goalWeight = (profile.goalType === 'bulk' || profile.goalType === 'recomp')
        ? profile.weight
        : finalGoal;
      if (riskConfirmed) recordGoalAck(finalGoal);
      state.settings = normalizeSettings({ ...(state.settings || {}), refundRate });
      if (state.startWeight == null) state.startWeight = profile.weight;
      if (!oldTarget || oldTarget !== metrics.target) {
        recordBudgetChange(oldTarget, metrics.target, oldTarget ? '手动调整' : '初设', profile.weight);
      } else {
        state.lastBudgetWeight = profile.weight;
        state.lastBudgetDate = dateKey();
      }
      saveState();
      renderCalcResult(metrics);
      renderBudgetHistory();
      showToast(oldTarget && oldTarget !== metrics.target
        ? `每日目标已更新：${formatNumber(oldTarget)} → ${formatNumber(metrics.target)} kcal`
        : `每日目标已保存：${formatNumber(metrics.target)} kcal`);
    });

    $('#calcResetBtn').addEventListener('click', () => {
      fillCalcForm(state.profile);
      renderCalcResult(computeMetrics(state.profile));
      showToast('已恢复当前设置');
    });
  }

  /* ------------------------------------------------------------------------
     体重页 — 图表 / BMI / 目标
     ------------------------------------------------------------------------ */

  function getFilteredWeights(range) {
    const all = sortedWeights();
    if (range === 'all') return all;
    const days = Number(range) || 30;
    const start = addDays(new Date(), -(days - 1));
    return all.filter((item) => parseDateKey(item.date) >= start);
  }

  function smoothPath(points) {
    if (points.length < 2) return '';
    let path = `M ${points[0].x.toFixed(2)} ${points[0].y.toFixed(2)}`;
    for (let index = 0; index < points.length - 1; index += 1) {
      const p0 = points[index - 1] || points[index];
      const p1 = points[index];
      const p2 = points[index + 1];
      const p3 = points[index + 2] || p2;
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      path += ` C ${cp1x.toFixed(2)} ${cp1y.toFixed(2)}, ${cp2x.toFixed(2)} ${cp2y.toFixed(2)}, ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`;
    }
    return path;
  }

  function hideChartTooltip() {
    const tooltip = $('#chartTooltip');
    if (tooltip) tooltip.hidden = true;
  }

  function bindChartTooltips(container) {
    const tooltip = $('#chartTooltip');
    const wrap = $('#weightChart').parentElement;
    $$('.chart-point-hit', container).forEach((point) => {
      point.addEventListener('mouseenter', () => {
        const wrapRect = wrap.getBoundingClientRect();
        const pointRect = point.getBoundingClientRect();
        const date = parseDateKey(point.dataset.date);
        const value = Number(point.dataset.value);
        tooltip.innerHTML = `${date.getMonth() + 1}月${date.getDate()}日 · <b>${formatWeight(value)}</b>`;
        tooltip.style.left = `${pointRect.left - wrapRect.left + pointRect.width / 2}px`;
        tooltip.style.top = `${pointRect.top - wrapRect.top + pointRect.height / 2}px`;
        tooltip.hidden = false;
      });
      point.addEventListener('mouseleave', hideChartTooltip);
    });
  }

  function renderChart() {
    const svg = $('#weightChart');
    if (!svg) return;
    const wrap = svg.parentElement;
    const width = Math.max(wrap.clientWidth, 320);
    const height = wrap.clientHeight || 316;
    const points = getFilteredWeights(activeRange);
    const goal = state.goalWeight;
    const demoNote = $('#demoNote');

    if (demoNote) demoNote.hidden = !state.weights.some((item) => item.demo);

    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    $('#chartGoal').textContent = `${goal.toFixed(1)} kg`;
    $('#chartChange').style.color = '';

    if (!points.length) {
      svg.innerHTML = `
        <text x="${width / 2}" y="${height / 2}" text-anchor="middle"
          fill="#a1a1a6" font-size="13">记录第一条体重，就能看到趋势</text>`;
      $('#chartCurrent').textContent = '—';
      $('#chartChange').textContent = '—';
      return;
    }

    const values = points.map((item) => item.value);
    const latest = points[points.length - 1];
    const first = points[0];
    const change = latest.value - first.value;

    $('#chartCurrent').textContent = `${latest.value.toFixed(1)} kg`;
    if (points.length > 1) {
      $('#chartChange').textContent = `${change > 0 ? '+' : ''}${change.toFixed(1)} kg`;
      $('#chartChange').style.color = change <= 0 ? 'var(--green)' : 'var(--red)';
    } else {
      $('#chartChange').textContent = '—';
    }

    const padding = { top: 28, right: 54, bottom: 34, left: 12 };
    const innerW = width - padding.left - padding.right;
    const innerH = height - padding.top - padding.bottom;
    let min = Math.min(...values, goal);
    let max = Math.max(...values, goal);
    if (max - min < 2) {
      const middle = (max + min) / 2;
      min = middle - 1;
      max = middle + 1;
    }
    const span = max - min;
    min -= span * 0.12;
    max += span * 0.12;

    const xOf = (index) =>
      padding.left + (points.length === 1 ? innerW / 2 : (index / (points.length - 1)) * innerW);
    const yOf = (value) =>
      padding.top + ((max - value) / (max - min)) * innerH;

    let grid = '';
    for (let index = 0; index <= 4; index += 1) {
      const value = max - ((max - min) / 4) * index;
      const y = padding.top + (innerH / 4) * index;
      grid += `<line x1="${padding.left}" y1="${y}" x2="${width - padding.right}" y2="${y}"
        stroke="#f0f0f2" stroke-width="1" ${index === 0 ? '' : 'stroke-dasharray="3 6"'}/>`;
      grid += `<text x="${width - padding.right + 10}" y="${y + 4}"
        fill="#a1a1a6" font-size="10.5">${value.toFixed(1)}</text>`;
    }

    const goalY = yOf(goal);
    const goalLine = `
      <line x1="${padding.left}" y1="${goalY}" x2="${width - padding.right}" y2="${goalY}"
        stroke="#34c759" stroke-width="1.2" stroke-dasharray="5 6" opacity="0.55"/>
      <text x="${padding.left + 4}" y="${goalY - 6}"
        fill="#248a3d" font-size="10.5">目标 ${goal.toFixed(1)}kg</text>`;

    const labelCount = Math.min(4, points.length);
    const labelIndexes = new Set();
    if (labelCount === 1) {
      labelIndexes.add(0);
    } else {
      for (let index = 0; index < labelCount; index += 1) {
        labelIndexes.add(Math.round((index / (labelCount - 1)) * (points.length - 1)));
      }
    }

    let xLabels = '';
    points.forEach((item, index) => {
      if (!labelIndexes.has(index)) return;
      const date = parseDateKey(item.date);
      xLabels += `<text x="${xOf(index)}" y="${height - 10}" fill="#a1a1a6"
        font-size="10.5" text-anchor="middle">${date.getMonth() + 1}/${date.getDate()}</text>`;
    });

    const coords = points.map((item, index) => ({
      x: xOf(index),
      y: yOf(item.value),
      item
    }));

    const line = smoothPath(coords);
    const baseY = padding.top + innerH;
    const area = line
      ? `${line} L ${coords[coords.length - 1].x.toFixed(2)} ${baseY}
        L ${coords[0].x.toFixed(2)} ${baseY} Z`
      : '';

    let dots = '';
    coords.forEach((point, index) => {
      const isLast = index === coords.length - 1;
      if (isLast) {
        dots += `<circle cx="${point.x}" cy="${point.y}" r="10" fill="rgba(52,199,89,0.12)"/>`;
      }
      dots += `<circle cx="${point.x}" cy="${point.y}" r="${isLast ? 5 : 3.6}"
        fill="${isLast ? '#248a3d' : '#ffffff'}" stroke="#248a3d" stroke-width="${isLast ? 2.5 : 2}"/>`;
      dots += `<circle class="chart-point-hit" cx="${point.x}" cy="${point.y}" r="14"
        fill="transparent" data-date="${point.item.date}" data-value="${point.item.value}"
        style="cursor:pointer"/>`;
    });

    svg.innerHTML = `
      <defs>
        <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#34c759" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="#34c759" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${grid}
      ${goalLine}
      ${area ? `<path d="${area}" fill="url(#areaGradient)"/>` : ''}
      ${line ? `<path d="${line}" fill="none" stroke="#248a3d" stroke-width="2.4"
        stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${dots}
      ${xLabels}
    `;

    bindChartTooltips(svg);
  }

  function renderBmi() {
    const weights = sortedWeights();
    const latest = weights[weights.length - 1];
    const height = numOr(state.profile.height, 162);
    const pill = $('#bmiPill');

    if (!latest) {
      $('#bmiValue').textContent = '—';
      pill.textContent = '待记录';
      pill.className = 'pill';
      $('#bmiMarker').style.left = '0%';
      return;
    }

    const bmi = latest.value / ((height / 100) ** 2);
    $('#bmiValue').textContent = bmi.toFixed(1);

    let label = '正常';
    let className = 'pill pill-green';
    if (bmi < 18.5) {
      label = '偏瘦';
      className = 'pill';
    } else if (bmi < 24) {
      label = '正常';
      className = 'pill pill-green';
    } else if (bmi < 28) {
      label = '超重';
      className = 'pill pill-amber';
    } else {
      label = '肥胖';
      className = 'pill pill-red';
    }

    pill.textContent = label;
    pill.className = className;
    const position = Math.min(Math.max(((bmi - 15) / 20) * 100, 2), 98);
    $('#bmiMarker').style.left = `${position}%`;
  }

  function updateGoalInput() {
    const input = $('#goalInput');
    if (input) input.value = state.goalWeight == null ? '' : formatWeightValue(state.goalWeight);
    const note = $('#goalRiskNote');
    if (!note) return;
    const acks = Array.isArray(state.goalRiskAcks) ? state.goalRiskAcks : [];
    const ack = [...acks].reverse().find(
      (item) => Math.abs(Number(item.goalWeight) - Number(state.goalWeight)) < 0.05
    );
    const bmi = state.profile && Number.isFinite(Number(state.goalWeight))
      ? bmiFor(state.goalWeight, state.profile.height)
      : 0;
    const show = Boolean(ack) && bmi > 0 && bmi < 18.5;
    note.hidden = !show;
    if (show) note.textContent = `目标 BMI ${bmi.toFixed(1)}，低于健康下限，已确认`;
  }

  function renderWeightPage() {
    renderChart();
    renderBmi();
    updateGoalInput();
    renderRecalcPrompt();
  }

  function renderRecalcPrompt() {
    const banner = $('#recalcBanner');
    if (!banner) return;
    pendingRecalc = null;
    if (isDemoMode() || !state.profile || !state.onboarding.done) {
      banner.hidden = true;
      return;
    }

    const weights = sortedWeights();
    const latest = weights[weights.length - 1];
    const lastWeight = Number(state.lastBudgetWeight);
    if (!latest || !lastWeight) {
      banner.hidden = true;
      return;
    }
    if (state.recalcDismissedWeight && Math.abs(latest.value - Number(state.recalcDismissedWeight)) < 0.01) {
      banner.hidden = true;
      return;
    }

    const lastDate = state.lastBudgetDate ? parseDateKey(state.lastBudgetDate) : null;
    const today = parseDateKey(dateKey());
    const days = lastDate ? Math.round((today - lastDate) / 86400000) : Infinity;
    const weightDiff = Math.abs(latest.value - lastWeight);
    if (weightDiff < 1 && days < 14) {
      banner.hidden = true;
      return;
    }

    const nextProfile = { ...state.profile, weight: latest.value };
    const nextMetrics = computeMetrics(nextProfile);
    const oldTarget = Number(state.target);
    if (!oldTarget || nextMetrics.target === oldTarget) {
      banner.hidden = true;
      return;
    }

    pendingRecalc = { profile: nextProfile, metrics: nextMetrics, weight: latest.value };
    const detail = $('#recalcDetail');
    if (detail) {
      const diff = nextMetrics.target - oldTarget;
      detail.textContent = `体重 ${lastWeight.toFixed(1)} → ${latest.value.toFixed(1)} kg，预算 ${formatNumber(oldTarget)} → ${formatNumber(nextMetrics.target)} kcal（${diff > 0 ? '+' : ''}${formatNumber(diff)}）`;
    }
    banner.hidden = false;
  }

  function setRecordDate() {
    const input = $('#recordDate');
    input.value = dateKey();
    input.max = dateKey();
  }

  function initWeightPage() {
    setRecordDate();
    renderWeightPage();

    $('#recalcApplyBtn').addEventListener('click', () => {
      if (!pendingRecalc) return;
      const oldTarget = Number(state.target);
      state.profile = pendingRecalc.profile;
      state.target = pendingRecalc.metrics.target;
      recordBudgetChange(oldTarget, pendingRecalc.metrics.target, '体重重算', pendingRecalc.weight);
      saveState();
      pendingRecalc = null;
      renderWeightPage();
      showToast(`预算已按体重更新为 ${formatNumber(state.target)} kcal`);
    });

    $('#recalcLaterBtn').addEventListener('click', () => {
      if (!pendingRecalc) return;
      state.recalcDismissedWeight = pendingRecalc.weight;
      saveState();
      pendingRecalc = null;
      $('#recalcBanner').hidden = true;
    });

    $('#weightForm').addEventListener('submit', (event) => {
      event.preventDefault();
      if (guardDemoWrite()) return;
      const dateValue = $('#recordDate').value || dateKey();
      const weightValue = Number($('#recordWeight').value);

      if (!Number.isFinite(weightValue) || weightValue < 30 || weightValue > 300) {
        showToast('请输入 30 - 300 kg 之间的体重');
        return;
      }

      if (state.weights.some((item) => item.demo)) {
        state.weights = state.weights.filter((item) => !item.demo);
      }

      const existing = state.weights.find((item) => item.date === dateValue);
      if (existing) {
        existing.value = Math.round(weightValue * 10) / 10;
      } else {
        state.weights.push({
          date: dateValue,
          value: Math.round(weightValue * 10) / 10
        });
      }

      state.weights.sort((a, b) => a.date.localeCompare(b.date));
      saveState();
      renderWeightPage();
      $('#recordWeight').value = '';
      showToast('体重已记录，继续保持');
    });

const saveGoal = async () => {
      if (guardDemoWrite()) return;
      const value = Number($('#goalInput').value);

      if (!Number.isFinite(value) || value < 30 || value > 300) {
        showToast('请输入 30 - 300 kg 之间的目标体重');
        return;
      }
      const profile = state.profile;
      if (!profile) return;
      const goal = Math.round(value * 10) / 10;
      const safety = goalSafety(profile, goal);
      const hardErrors = safety.errors.filter((message) => !message.includes('安全下限'));

      if (hardErrors.some((message) => message.includes('BMI 已低于 18.5'))) {
        const switched = await showConfirmDialog({
          title: '当前 BMI 低于 18.5',
          message: '本工具不提供减脂目标，可以改用维持体重。',
          confirmText: '切换为维持',
          cancelText: '取消'
        });
        if (!switched) return;
        const oldTarget = Number(state.target);
        state.profile = { ...state.profile, goalType: 'maintain' };
        const metrics = computeMetrics(state.profile);
        state.target = metrics.target;
        state.goalWeight = state.profile.weight;
        recordBudgetChange(oldTarget, metrics.target, '进入维持期', state.profile.weight);
        saveState();
        renderWeightPage();
        showToast('已切换为维持体重');
        return;
      }

      if (hardErrors.length) {
        showToast(hardErrors[0]);
        return;
      }

      let finalGoal = goal;
      let riskConfirmed = false;
      if (safety.warnings.length) {
        const { action, safeWeight } = await confirmGoalWarnings(
          profile, goal, safety, '请确认这个目标体重'
        );
        if (action === false) return;
        if (action === 'alternative') finalGoal = safeWeight;
        if (action === true) riskConfirmed = true;
      }

      state.goalWeight = finalGoal;
      if (riskConfirmed) recordGoalAck(finalGoal);
      saveState();
      renderWeightPage();
      showToast(
        riskConfirmed
          ? `目标体重已更新为 ${state.goalWeight.toFixed(1)} kg`
          : `已改用安全目标 ${state.goalWeight.toFixed(1)} kg`
      );
    };
    $('#saveGoalBtn').addEventListener('click', saveGoal);
    $('#goalInput').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        saveGoal();
      }
    });

    $('#rangeTabs').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-range]');
      if (!button) return;
      activeRange = button.dataset.range;
      $$('#rangeTabs button').forEach((item) => {
        item.classList.toggle('active', item === button);
      });
      renderChart();
    });

    $('#resetDataBtn').addEventListener('click', async () => {
      const confirmed = await showConfirmDialog({
        title: '清空全部本地数据？',
        message: '体重、饮食、运动、训练和饮水记录都会被删除。\n此操作无法撤销。',
        confirmText: '确认清空',
        tone: 'danger'
      });
      if (!confirmed) return;
      state = createEmptyState();
      saveState();
      window.location.replace('setup.html');
    });

    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(renderChart, 150);
    });
  }

  /* ------------------------------------------------------------------------
     饮食页
     ------------------------------------------------------------------------ */

  // 当前查看的日期（YYYY-MM-DD）：默认今天，可切到任意过去日期补记（T-008）
  let viewDate = dateKey();

  // diet.html?date= 参数：格式合法且不晚于今天才生效，其余一律回落今天
  function normalizeViewDate(value) {
    const today = dateKey();
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return today;
    const parsed = parseDateKey(value);
    if (dateKey(parsed) !== value) return today;
    return value > today ? today : value;
  }

  // 切换查看日期；未来日期回落今天并提示。切走时丢弃待弹出的份量面板计时，避免写错日期
  function setViewDate(key) {
    const today = dateKey();
    if (key > today) {
      viewDate = today;
      showToast('不能查看未来日期');
    } else {
      viewDate = key;
    }
    if (quickAddTimer) {
      clearTimeout(quickAddTimer);
      quickAddTimer = null;
      quickAddFood = null;
    }
    if (longPressTimer) {
      clearTimeout(longPressTimer);
      longPressTimer = null;
    }
    renderDiet();
  }

  // T-011 断食窗口：配置兜底 + 时间计算。所有时间统一转成当天分钟数比较，
  // 跨午夜用「窗口结束分钟数 < 开始分钟数」判定，避免直接用 Date 比较踩坑。
  function normalizeFasting(value) {
    const source = value && typeof value === 'object' ? value : {};
    const plan = Object.prototype.hasOwnProperty.call(FASTING_PLANS, source.plan)
      ? source.plan
      : FASTING_DEFAULT.plan;
    const rawStart = String(source.start || '');
    const start = /^([01]\d|2[0-3]):[0-5]\d$/.test(rawStart) ? rawStart : FASTING_DEFAULT.start;
    const customHours = Number(source.customFastHours);
    const customFastHours = Number.isFinite(customHours)
      ? clamp(Math.round(customHours), 12, 23)
      : FASTING_DEFAULT.customFastHours;
    return {
      enabled: Boolean(source.enabled),
      plan,
      start,
      customFastHours,
      weekdays: normalizeFastingWeekdays(source.weekdays),
      log: normalizeFastingLog(source.log)
    };
  }

  // T-052 5:2 的断食日：1=周一 … 7=周日；只接受 1–2 天，缺省回落到默认周一、周四。
  function normalizeFastingWeekdays(raw) {
    if (!Array.isArray(raw)) return FASTING_DEFAULT.weekdays.slice();
    const list = [];
    raw.forEach((value) => {
      const day = Math.round(Number(value));
      if (day >= 1 && day <= 7 && !list.includes(day)) list.push(day);
    });
    return list.length >= 1 && list.length <= 2 ? list : FASTING_DEFAULT.weekdays.slice();
  }

  // T-052 手动断食记录：{ 'YYYY-MM-DD': { startMinutes, endMinutes|null, targetHours, earlyEnd } }
  // 只保留当天分钟数与目标小时数，跨午夜由「结束 < 开始」判定。
  function normalizeFastingLog(raw) {
    const result = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
    Object.entries(raw).forEach(([key, entry]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !entry || typeof entry !== 'object') return;
      const startMinutes = Math.round(Number(entry.startMinutes));
      if (!Number.isFinite(startMinutes) || startMinutes < 0 || startMinutes >= 1440) return;
      const endRaw = Number(entry.endMinutes);
      const endMinutes = entry.endMinutes !== null && Number.isFinite(endRaw)
        && endRaw >= 0 && endRaw < 1440
        ? Math.round(endRaw)
        : null;
      const targetRaw = Number(entry.targetHours);
      const targetHours = Number.isFinite(targetRaw)
        ? clamp(Math.round(targetRaw), 1, 23)
        : 16;
      result[key] = {
        startMinutes,
        endMinutes,
        targetHours,
        earlyEnd: Boolean(entry.earlyEnd)
      };
    });
    return result;
  }

  // T-040 按容量记水：{ 'YYYY-MM-DD': [350, 500, ...] }，单位 ml，只接受 50–2000 的整数。
  function normalizeWaterMl(raw) {
    const result = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
    Object.entries(raw).forEach(([key, list]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || !Array.isArray(list)) return;
      const cleaned = list
        .map((value) => Math.round(Number(value)))
        .filter((value) => Number.isFinite(value) && value >= 50 && value <= 2000);
      if (cleaned.length) result[key] = cleaned;
    });
    return result;
  }

  // T-040 咖啡因：{ 'YYYY-MM-DD': 次数 }，旧数据缺字段按 0；只接受正整数。
  function normalizeCaffeine(raw) {
    const result = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
    Object.entries(raw).forEach(([key, value]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
      const count = Math.floor(Number(value));
      if (Number.isFinite(count) && count > 0) result[key] = count;
    });
    return result;
  }

  function clockMinutes(value) {
    const parts = String(value || '').split(':');
    const hour = Number(parts[0]);
    const minute = Number(parts[1]);
    if (!Number.isFinite(hour) || !Number.isFinite(minute)) return 0;
    return ((Math.round(hour * 60 + minute) % 1440) + 1440) % 1440;
  }

  function minutesToClock(total) {
    const norm = ((Math.round(total) % 1440) + 1440) % 1440;
    return `${pad(Math.floor(norm / 60))}:${pad(norm % 60)}`;
  }

  // T-052 解析方案：自定义方案把 12–23 小时折成「禁食:进食」，其余方案原样返回。
  function fastingPlanOf(planKey, customFastHours = FASTING_DEFAULT.customFastHours) {
    const base = FASTING_PLANS[planKey] || FASTING_PLANS[FASTING_DEFAULT.plan];
    if (!base.custom) return base;
    const fastHours = clamp(Math.round(Number(customFastHours)), 12, 23);
    return {
      ...base,
      fastHours,
      eatHours: 24 - fastHours,
      label: `自定义 ${fastHours}:${24 - fastHours}`
    };
  }

  // start 是进食窗口开始时间；方案决定进食时长，结束时间自动推算（可能跨午夜）
  function fastingWindow(planKey, start, customFastHours = FASTING_DEFAULT.customFastHours) {
    const plan = fastingPlanOf(planKey, customFastHours);
    const startMinutes = clockMinutes(start);
    const eatMinutes = plan.eatHours * 60;
    return {
      plan,
      startMinutes,
      endMinutes: (startMinutes + eatMinutes) % 1440,
      start: minutesToClock(startMinutes),
      end: minutesToClock(startMinutes + eatMinutes),
      crossMidnight: startMinutes + eatMinutes >= 1440
    };
  }

  // T-052 分钟制星期：1=周一 … 7=周日。
  function isoWeekday(date = new Date()) {
    const day = date.getDay();
    return day === 0 ? 7 : day;
  }

  function fastingWeekdayName(day) {
    return ['周一', '周二', '周三', '周四', '周五', '周六', '周日'][day - 1] || '周一';
  }

  // T-052 生理阶段：0–4 消化 / 4–12 糖原消耗 / 12–16 燃脂上升 / 16+ 深度燃脂。
  function fastingStageAt(minutes) {
    const hours = Math.max(0, Number(minutes) || 0) / 60;
    const stage = FASTING_STAGES.find((item) => hours < item.max)
      || FASTING_STAGES[FASTING_STAGES.length - 1];
    return { ...stage, hours };
  }

  // T-052 某天的手动断食实际时长：提前结束用记录的结束分钟；历史日期未结束时按计划完成。
  function fastingActualMinutes(log, key, now = new Date()) {
    if (!log || !Number.isFinite(log.startMinutes)) return 0;
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    let end;
    if (log.endMinutes !== null && Number.isFinite(log.endMinutes)) {
      end = log.endMinutes;
    } else if (key === dateKey(now)) {
      end = nowMinutes;
    } else {
      end = log.startMinutes + log.targetHours * 60;
    }
    let actual = end - log.startMinutes;
    if (actual < 0) actual += 1440;
    return Math.min(1440, Math.max(0, actual));
  }

  // T-052 达标统计：时间窗方案按「实际禁食 ≥ 设定时长 80%」；5:2 按断食日热量 ≤ 600。
  function fastingAdherenceRange(config, days, now = new Date()) {
    if (!config || !config.enabled) return 0;
    let count = 0;
    for (let index = 0; index < days; index += 1) {
      const day = addDays(now, -index);
      const key = dateKey(day);
      if (config.plan === '5:2') {
        if (!config.weekdays.includes(isoWeekday(day))) continue;
        const kcal = typeof dayMacros === 'function' ? dayMacros(key).kcal : 0;
        if (Number.isFinite(kcal) && kcal > 0 && kcal <= 600) count += 1;
        continue;
      }
      const log = config.log[key];
      if (!log) continue;
      if (fastingActualMinutes(log, key, now) >= log.targetHours * 60 * 0.8) count += 1;
    }
    return count;
  }

  // T-052 手动点「现在开始断食」：只影响今天，写入当天记录。
  function startFastingNow(date = new Date()) {
    const config = normalizeFasting(state.fasting);
    if (!config.enabled || config.plan === '5:2') return null;
    const plan = fastingPlanOf(config.plan, config.customFastHours);
    const key = dateKey(date);
    const entry = {
      startMinutes: date.getHours() * 60 + date.getMinutes(),
      endMinutes: null,
      targetHours: plan.fastHours,
      earlyEnd: false
    };
    state.fasting = normalizeFasting({
      ...config,
      log: { ...config.log, [key]: entry }
    });
    return entry;
  }

  // T-052 手动点「提前结束断食」：回到进食状态，并按实际时长写回当天记录。
  function endFastingEarly(date = new Date()) {
    const config = normalizeFasting(state.fasting);
    if (!config.enabled || config.plan === '5:2') return null;
    const key = dateKey(date);
    const plan = fastingPlanOf(config.plan, config.customFastHours);
    const existing = config.log[key];
    const win = fastingWindow(config.plan, config.start, config.customFastHours);
    const entry = {
      startMinutes: existing ? existing.startMinutes : win.endMinutes,
      endMinutes: date.getHours() * 60 + date.getMinutes(),
      targetHours: existing ? existing.targetHours : plan.fastHours,
      earlyEnd: true
    };
    state.fasting = normalizeFasting({
      ...config,
      log: { ...config.log, [key]: entry }
    });
    return fastingActualMinutes(entry, key, date);
  }

  // 当前状态：是否开启、进食中/禁食中、距下一个节点的剩余分钟与当前阶段进度
  function fastingStatusAt(date = new Date()) {
    const config = normalizeFasting(state.fasting);
    if (!config.enabled) return { enabled: false, config };
    const nowMinutes = date.getHours() * 60 + date.getMinutes();
    const todayKey = dateKey(date);

    if (config.plan === '5:2') {
      const fastDay = config.weekdays.includes(isoWeekday(date));
      return {
        enabled: true,
        config,
        window: null,
        weekly: true,
        fastDay,
        fasting: fastDay,
        status: fastDay ? '断食日' : '正常日',
        nextClock: '',
        nextLabel: '',
        remain: 0,
        progress: 0,
        stage: null,
        elapsed: 0,
        manual: false,
        done: false
      };
    }

    const win = fastingWindow(config.plan, config.start, config.customFastHours);
    const log = config.log[todayKey];

    // 手动记录优先：未结束 → 禁食中；已结束 → 进食中（含提前结束）。
    if (log) {
      const elapsed = ((nowMinutes - log.startMinutes) % 1440 + 1440) % 1440;
      const target = log.targetHours * 60;
      if (log.endMinutes === null && elapsed < target) {
        return {
          enabled: true,
          config,
          window: win,
          fasting: true,
          status: '禁食中',
          nextClock: minutesToClock(log.startMinutes + target),
          nextLabel: '结束',
          remain: target - elapsed,
          progress: Math.min(100, Math.max(0, (elapsed / target) * 100)),
          stage: fastingStageAt(elapsed),
          elapsed,
          manual: true,
          done: false
        };
      }
      if (log.endMinutes === null) {
        return {
          enabled: true,
          config,
          window: win,
          fasting: false,
          status: '禁食达标',
          nextClock: win.start,
          nextLabel: '开始',
          remain: (((win.startMinutes - nowMinutes) % 1440) + 1440) % 1440 || 1440,
          progress: 100,
          stage: null,
          elapsed,
          manual: true,
          done: true
        };
      }
      return {
        enabled: true,
        config,
        window: win,
        fasting: false,
        status: '进食中',
        nextClock: win.start,
        nextLabel: '开始',
        remain: (((win.startMinutes - nowMinutes) % 1440) + 1440) % 1440 || 1440,
        progress: 0,
        stage: null,
        elapsed: 0,
        manual: true,
        done: false,
        earlyEnd: Boolean(log.earlyEnd)
      };
    }

    const inWindow = win.crossMidnight
      ? nowMinutes >= win.startMinutes || nowMinutes < win.endMinutes
      : nowMinutes >= win.startMinutes && nowMinutes < win.endMinutes;
    const nextMinutes = inWindow ? win.endMinutes : win.startMinutes;
    const remain = (((nextMinutes - nowMinutes) % 1440) + 1440) % 1440 || 1440;
    const phaseTotal = (inWindow ? win.plan.eatHours : win.plan.fastHours) * 60;
    const fastElapsed = inWindow ? 0 : (((nowMinutes - win.endMinutes) % 1440) + 1440) % 1440;
    return {
      enabled: true,
      config,
      window: win,
      fasting: !inWindow,
      status: inWindow ? '进食中' : '禁食中',
      nextClock: inWindow ? win.end : win.start,
      nextLabel: inWindow ? '结束' : '开始',
      remain,
      progress: phaseTotal > 0
        ? Math.min(100, Math.max(0, ((phaseTotal - remain) / phaseTotal) * 100))
        : 0,
      stage: inWindow ? null : fastingStageAt(fastElapsed),
      elapsed: fastElapsed,
      manual: false,
      done: false
    };
  }

  function fastingRemainText(minutes) {
    const total = Math.max(0, Math.round(minutes));
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    if (hours <= 0) return `${rest} 分钟`;
    return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分`;
  }

  // 只刷新断食卡片，不整页重绘，避免每分钟刷新时清掉清单里的动画与焦点
  function renderFasting() {
    const block = $('#fastingBlock');
    if (!block) return;
    const info = fastingStatusAt();
    const statusEl = $('#fastingStatus');
    const planLine = $('#fastingPlanLine');
    const detail = $('#fastingDetail');
    const pill = $('#fastingStatePill');
    const progressWrap = $('#fastingProgressWrap');
    const bar = $('#fastingBar');
    const stageEl = $('#fastingStage');
    const actions = $('#fastingActions');
    const startNowBtn = $('#fastingStartNowBtn');
    const endNowBtn = $('#fastingEndNowBtn');
    const statsEl = $('#fastingStats');

    const updateStats = () => {
      if (!statsEl) return;
      const week = fastingAdherenceRange(info.config, 7);
      const month = fastingAdherenceRange(info.config, 30);
      statsEl.textContent = `近 7 天达标 ${week} 天 / 近 30 天达标 ${month} 天`;
      statsEl.hidden = false;
    };

    if (!info.enabled) {
      if (statusEl) statusEl.textContent = '断食计划未开启';
      if (planLine) {
        planLine.textContent = '';
        planLine.hidden = true;
      }
      if (detail) {
        detail.textContent = '';
        detail.hidden = true;
      }
      if (pill) pill.hidden = true;
      if (progressWrap) progressWrap.hidden = true;
      if (stageEl) stageEl.hidden = true;
      if (actions) actions.hidden = true;
      if (statsEl) statsEl.hidden = true;
      block.classList.remove('is-fasting');
      return;
    }

    // 5:2：不是时间窗，只展示今天是不是断食日与所选两天。
    if (info.weekly) {
      if (statusEl) statusEl.textContent = info.status;
      if (planLine) {
        planLine.textContent = `5:2 · 每周断食 ${info.config.weekdays.map(fastingWeekdayName).join('、')}`;
        planLine.hidden = false;
      }
      if (detail) {
        detail.textContent = info.fastDay
          ? '今天是断食日，当日目标热量 600 kcal，优先清淡高蛋白。'
          : '今天正常饮食，按日常热量目标记录即可。';
        detail.hidden = false;
      }
      if (pill) {
        pill.textContent = '5:2';
        pill.className = `pill fasting-state-pill ${info.fastDay ? 'pill-amber' : 'pill-green'}`;
        pill.hidden = false;
      }
      if (progressWrap) progressWrap.hidden = true;
      if (stageEl) stageEl.hidden = true;
      if (actions) actions.hidden = true;
      block.classList.toggle('is-fasting', info.fastDay);
      updateStats();
      return;
    }

    const win = info.window;
    if (statusEl) statusEl.textContent = info.status;
    if (planLine) {
      planLine.textContent = `${win.plan.label} · 进食窗口 ${win.start}–${win.crossMidnight ? '次日 ' : ''}${win.end}`;
      planLine.hidden = false;
    }
    if (detail) {
      detail.textContent = info.done
        ? `今日禁食已完成 · 距窗口开始 ${info.nextClock} 还有 ${fastingRemainText(info.remain)}`
        : `距${info.nextLabel} ${info.nextClock} 还有 ${fastingRemainText(info.remain)}`;
      detail.hidden = false;
    }
    if (pill) {
      pill.textContent = win.plan.label;
      pill.className = `pill fasting-state-pill ${info.fasting ? 'pill-amber' : 'pill-green'}`;
      pill.hidden = false;
    }
    if (bar) bar.style.width = `${info.progress}%`;
    if (progressWrap) progressWrap.hidden = false;
    if (stageEl) {
      if (info.fasting && info.stage) {
        stageEl.textContent = `断食第 ${Math.floor(info.elapsed / 60)} 小时 · ${info.stage.label}：${info.stage.hint}。`;
        stageEl.hidden = false;
      } else {
        stageEl.hidden = true;
      }
    }
    if (actions) {
      actions.hidden = false;
      if (startNowBtn) startNowBtn.hidden = info.fasting;
      if (endNowBtn) endNowBtn.hidden = !info.fasting;
    }
    updateStats();
    block.classList.toggle('is-fasting', info.fasting);
  }

  function renderDiet() {
    const isToday = viewDate === dateKey();
    const intake = dayMacros(viewDate).kcal;
    const refund = refundForDate(viewDate);
    const target = budgetForDate(viewDate);
    const metrics = computeMetrics(state.profile);
    const macros = dayMacros(viewDate);
    const macroRows = [
      { row: '#macroRowProtein', value: '#dietProtein', goal: '#dietProteinGoal', bar: '#dietProteinBar', got: macros.protein, goalValue: metrics.protein },
      { row: '#macroRowCarbs', value: '#dietCarbs', goal: '#dietCarbsGoal', bar: '#dietCarbsBar', got: macros.carbs, goalValue: metrics.carbs },
      { row: '#macroRowFat', value: '#dietFat', goal: '#dietFatGoal', bar: '#dietFatBar', got: macros.fat, goalValue: metrics.fat }
    ];
    macroRows.forEach((item) => {
      if (!$(item.row)) return;
      $(item.value).textContent = formatGrams(item.got);
      $(item.goal).textContent = item.goalValue ? String(item.goalValue) : '—';
      $(item.bar).style.width = item.goalValue > 0
        ? `${Math.min(100, (item.got / item.goalValue) * 100)}%`
        : '0%';
      $(item.row).classList.toggle('over', item.goalValue > 0 && item.got > item.goalValue);
    });
    const remain = target - intake;
    const percent = target > 0 ? Math.min(100, (intake / target) * 100) : 0;
    const meals = mealsOnDate(viewDate);

    $('#dietIntake').textContent = formatNumber(intake);
    $('#dietTarget').textContent = formatNumber(target);
    const budgetNote = $('#dietBudgetNote');
    if (budgetNote) {
      const restActive = isRestWeekDate(viewDate);
      const bank = normalizeSettings(state.settings).weekendBank;
      if (restActive) {
        const prefix = isToday ? '今日' : '当日';
        budgetNote.textContent = `${prefix}为休息周 · 目标按维持热量 ${formatNumber(baseTargetForDate(viewDate))} kcal + 运动回补 ${formatNumber(refund)}（${refundPercent()}%）`;
      } else if (bank.enabled) {
        const prefix = isToday ? '今日预算' : '当日预算';
        budgetNote.textContent = `${prefix} ${formatNumber(target)} kcal（含周末银行：工作日 −${bank.weekdayCut} / 周末 +${Math.round((bank.weekdayCut * 5) / 2)}）`;
      } else {
        budgetNote.textContent = isToday
          ? `今日预算 = 目标 ${formatNumber(Number(state.target) || 0)} + 运动回补 ${formatNumber(refund)}（${refundPercent()}%）`
          : `当日预算 = 目标 ${formatNumber(Number(state.target) || 0)} + 按当天运动回补计算 ${formatNumber(refund)}（${refundPercent()}%）`;
      }
    }
    $('#dietPercent').textContent = `${Math.round(percent)}%`;
    $('#dietBar').style.width = `${percent}%`;
    $('#dietBar').classList.toggle('over', intake > target);

    const pill = $('#dietRemainPill');
    if (remain >= 0) {
      pill.textContent = `剩余 ${formatNumber(remain)} kcal`;
      pill.className = 'pill pill-green';
    } else {
      pill.textContent = `超出 ${formatNumber(-remain)} kcal`;
      pill.className = 'pill pill-red';
    }

    // 日期导航状态：今天时隐藏补记栏、禁用「›」；历史日期显示补记中标记
    const dietDateEl = $('#dietDate');
    if (dietDateEl) dietDateEl.textContent = dayLabel(viewDate);
    const nextDayBtn = $('#dietNextDay');
    if (nextDayBtn) nextDayBtn.disabled = isToday;
    const backfillBar = $('#dietBackfill');
    if (backfillBar) backfillBar.hidden = isToday;
    const datePickerEl = $('#dietDatePicker');
    if (datePickerEl && datePickerEl.value !== viewDate) datePickerEl.value = viewDate;
    // 「复制昨天」在历史日期也可用（补记场景），不再随日期置灰
    const copyYesterdayBtnEl = $('#copyYesterdayBtn');
    if (copyYesterdayBtnEl) {
      copyYesterdayBtnEl.classList.remove('is-disabled');
      copyYesterdayBtnEl.setAttribute('aria-disabled', 'false');
    }
    const mealPlanBtnEl = $('#mealPlanBtn');
    if (mealPlanBtnEl) {
      mealPlanBtnEl.classList.toggle('is-disabled', !isToday);
      mealPlanBtnEl.setAttribute('aria-disabled', String(!isToday));
    }

    const list = $('#mealList');
    list.innerHTML = MEAL_TYPES.map((type) => {
      const items = meals.filter((meal) => inferMealType(meal) === type.key);
      const kcal = items.reduce((sum, meal) => sum + (Number(meal.kcal) || 0), 0);
      const protein = items.reduce((sum, meal) => sum + (Number(meal.protein) || 0), 0);
      const itemHtml = items
        .map(
          (meal) => `
          <li class="meal-item" data-id="${escapeHtml(meal.id)}" title="点击可编辑这条记录">
            <span class="meal-emoji">${escapeHtml(meal.emoji || '🍽️')}</span>
            <div class="meal-info">
              <strong>${escapeHtml(meal.name)}${meal.fasting ? '<span class="meal-fasting-tag" title="这条记录是在禁食窗口内添加的">窗口内</span>' : ''}${meal.estimate ? '<span class="meal-estimate-tag" title="按就餐场景的区间中位值估算">估算</span>' : ''}</strong>
              <small>${escapeHtml(meal.portion || '1 份')} · ${escapeHtml(meal.time || '刚刚')}</small>
            </div>
            <span class="meal-kcal">${formatNumber(meal.kcal)}<span>kcal</span></span>
            <button class="meal-remove" type="button" data-id="${escapeHtml(meal.id)}"
              aria-label="删除 ${escapeHtml(meal.name)}">×</button>
          </li>`
        )
        .join('');
      return `
      <section class="meal-group">
        <div class="meal-group-head">
          <div class="meal-group-head-main">
            <span class="meal-group-name">${type.emoji} ${type.name}</span>
            <small>${items.length ? `${items.length} 项 · ${formatNumber(kcal)} kcal · 蛋白 ${formatGrams(protein)} g` : '暂无记录'}</small>
          </div>
          <button class="meal-copy-btn" type="button" data-copy-meal="${type.key}" aria-label="复制最近一次${type.name}到当前查看日期">复制${type.name}</button>
        </div>
        ${itemHtml ? `<ul class="meal-items">${itemHtml}</ul>` : `<p class="meal-group-empty">还没记${type.name}，点右上「复制${type.name}」或从右边食物库点「+」</p>`}
      </section>`;
    }).join('');
    renderFasting();
    renderDietStructure();
  }

  // —— 饮食结构分析（T-014）——
  // 三大宏量供能比按 4/4/9 计算，四舍五入到整数并保证三者合计 100%：
  // 差额集中到能量占比最大的那一项，避免出现 99% / 101%。
  function sharePercentages(proteinEnergy, carbsEnergy, fatEnergy) {
    const energies = [proteinEnergy, carbsEnergy, fatEnergy];
    const total = energies.reduce((sum, value) => sum + value, 0);
    if (!(total > 0)) return null;
    const raw = energies.map((value) => (value / total) * 100);
    const rounded = raw.map((value) => Math.round(value));
    const diff = 100 - rounded.reduce((sum, value) => sum + value, 0);
    if (diff !== 0) {
      let largest = 0;
      for (let i = 1; i < raw.length; i += 1) if (raw[i] > raw[largest]) largest = i;
      rounded[largest] += diff;
    }
    return { protein: rounded[0], carbs: rounded[1], fat: rounded[2] };
  }

  // 蔬果份数按「条目数」统计：用记录名字反查食物库 tag，命中「蔬菜 / 水果」才计一条。
  // 自定义食物 tag 是「我的」，自然不计入；找不到对应食物（脏数据）时也不计入。
  function veggieFruitCount(meals) {
    return meals.reduce((count, meal) => {
      const food = findFood(meal.name);
      if (food && (food.tag === '蔬菜' || food.tag === '水果')) return count + 1;
      return count;
    }, 0);
  }

  // 计算某天的饮食结构：供能比、目标供能比、蔬果份数与一句提示。
  function computeDietStructure(key) {
    const meals = mealsOnDate(key);
    const macros = dayMacros(key);
    const proteinEnergy = macros.protein * 4;
    const carbsEnergy = macros.carbs * 4;
    const fatEnergy = macros.fat * 9;
    const vegCount = veggieFruitCount(meals);
    if (!meals.length) return { empty: true };
    const own = sharePercentages(proteinEnergy, carbsEnergy, fatEnergy);
    const metrics = computeMetrics(state.profile);
    const goal = sharePercentages(metrics.protein * 4, metrics.carbs * 4, metrics.fat * 9)
      || { protein: 0, carbs: 0, fat: 0 };
    let tip;
    if (!own) {
      // 有记录但宏量全为 0（旧记录缺字段）：无法判断结构，给保守提示
      tip = '部分记录缺少宏量数据，结构仅供参考';
    } else if (own.fat > 35) {
      tip = '脂肪占比偏高，注意烹调油、坚果和酱料';
    } else if (own.protein < 15) {
      tip = '蛋白占比偏低，下一餐优先补一份蛋白质';
    } else if (vegCount === 0) {
      tip = '今天还没吃蔬菜或水果';
    } else {
      tip = '结构接近目标，继续保持';
    }
    return { empty: false, own, goal, vegCount, tip };
  }

  function renderDietStructure() {
    const body = $('#dietStructureBody');
    if (!body) return;
    const data = computeDietStructure(viewDate);
    if (data.empty) {
      body.innerHTML = '<p class="structure-empty">记录后查看饮食结构</p>';
      return;
    }
    const vegRow = `
      <div class="structure-veg">
        <span class="structure-name">蔬果</span>
        <span class="structure-veg-count"><b>${data.vegCount}</b> / 5 份</span>
        <span class="structure-veg-hint">约一碗蔬菜 / 一个水果</span>
      </div>`;
    if (!data.own) {
      // 宏量全为 0 时不渲染三条 0% 进度条，只保留蔬果与提示
      body.innerHTML = `${vegRow}<p class="structure-tip">${escapeHtml(data.tip)}</p>`;
      return;
    }
    const rows = [
      { cls: 'is-protein', name: '蛋白质', pct: data.own.protein, goal: data.goal.protein },
      { cls: 'is-carbs', name: '碳水', pct: data.own.carbs, goal: data.goal.carbs },
      { cls: 'is-fat', name: '脂肪', pct: data.own.fat, goal: data.goal.fat }
    ];
    const energyHtml = rows.map((row) => `
        <div class="structure-row ${row.cls}">
          <span class="structure-name">${row.name}</span>
          <span class="structure-track"><span class="structure-fill" style="width:${row.pct}%"></span></span>
          <span class="structure-pct"><b>${row.pct}%</b><i>目标 ${row.goal}%</i></span>
        </div>`).join('');
    body.innerHTML = `
      <div class="structure-energy">${energyHtml}</div>
      ${vegRow}
      <p class="structure-tip">${escapeHtml(data.tip)}</p>`;
  }

  // foodUsage 兜底：形如 { 名字: { count, last } }，非法条目直接丢弃，计数封顶 999
  function normalizeFoodUsage(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const usage = {};
    Object.keys(value).forEach((name) => {
      const entry = value[name];
      if (!entry || typeof entry !== 'object') return;
      const count = Number(entry.count);
      if (!Number.isFinite(count) || count <= 0) return;
      usage[name] = { count: Math.min(Math.round(count), 999), last: String(entry.last || '') };
    });
    return usage;
  }

  // 收藏名单兜底：只存食物名字符串数组，非字符串元素直接丢弃、去重保序、剔除空白项，
  // 封顶 200 条防脏数据膨胀；食物改名/下架时由渲染层"找不到就不显示"，这里不按 FOODS 过滤
  function normalizeFavoriteFoods(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const list = [];
    value.forEach((name) => {
      if (typeof name !== 'string') return;
      const key = name.trim();
      if (!key || seen.has(key)) return;
      seen.add(key);
      list.push(key);
    });
    return list.slice(0, 200);
  }

  // 动作库收藏（T-027）：只存动作名字符串，与食物收藏同一套去重、剔空、封顶口径；
  // 动作改名/下架时由渲染层「找不到就不显示」，这里不按动作库过滤
  function normalizeFavoriteActions(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    const list = [];
    value.forEach((name) => {
      if (typeof name !== 'string') return;
      const key = name.trim();
      if (!key || seen.has(key)) return;
      seen.add(key);
      list.push(key);
    });
    return list.slice(0, 200);
  }

  // 自选动作（T-027）：形如 { 'YYYY-MM-DD': [{ partKey, name, scheme, tip, muscles }] }，
  // 只影响力量训练列表渲染，不写入 TRAINING_PLANS；非法日期/部位/条目直接丢弃，按日期去重
  function normalizeExtraActions(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    const result = {};
    Object.entries(value).forEach(([date, list]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Array.isArray(list)) return;
      const seen = new Set();
      const cleaned = [];
      list.forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const name = typeof item.name === 'string' ? item.name.trim() : '';
        const partKey = typeof item.partKey === 'string' ? item.partKey : '';
        if (!name || !TRAINING_PLANS[partKey]) return;
        const dedupeKey = `${partKey}:${name}`;
        if (seen.has(dedupeKey)) return;
        seen.add(dedupeKey);
        cleaned.push({
          partKey,
          name,
          scheme: typeof item.scheme === 'string' ? item.scheme : '',
          tip: typeof item.tip === 'string' ? item.tip : '',
          muscles: Array.isArray(item.muscles)
            ? item.muscles.filter((muscle) => typeof muscle === 'string').slice(0, 12)
            : []
        });
      });
      if (cleaned.length) result[date] = cleaned.slice(0, 30);
    });
    return result;
  }

  // 「我的」自定义食物兜底：结构与 FOODS 一致，非法条目直接丢弃，tag 固定「我的」，
  // 封顶 30 条防存储膨胀；旧数据没有 customFoods 字段时按空数组处理，不报错
  function normalizeCustomFoods(value) {
    if (!Array.isArray(value)) return [];
    const list = [];
    value.forEach((food) => {
      if (!food || typeof food !== 'object') return;
      const name = String(food.name || '').trim();
      const kcal = Number(food.kcal);
      if (!name || !Number.isFinite(kcal) || kcal <= 0) return;
      list.push({
        name,
        emoji: String(food.emoji || '🍽️'),
        kcal: Math.round(kcal),
        portion: String(food.portion || '').trim() || '1 份',
        tag: '我的',
        protein: Math.max(0, Math.round((Number(food.protein) || 0) * 10) / 10),
        carbs: Math.max(0, Math.round((Number(food.carbs) || 0) * 10) / 10),
        fat: Math.max(0, Math.round((Number(food.fat) || 0) * 10) / 10),
        // 自定义食物默认黄灯（用户自填热量，无从判定，按「适量」兜底）
        light: 'yellow'
      });
    });
    return list.slice(0, 30);
  }

  // 我的套餐（T-049）：形如 [{ id, name, items: [{ name, multiplier }], createdAt }]。
  // 只存食物名与份数，不存整条食物对象；食物改名/下架时由添加与渲染层查找后跳过。
  // 非法条目丢弃，套餐封顶 20 个、每个封顶 20 项，同套餐内食物名去重（保留首次份数）。
  function normalizeMealSets(value) {
    if (!Array.isArray(value)) return [];
    const list = [];
    const seenIds = new Set();
    value.forEach((set) => {
      if (!set || typeof set !== 'object') return;
      const name = String(set.name || '').trim();
      if (!name) return;
      const items = [];
      const seenNames = new Set();
      (Array.isArray(set.items) ? set.items : []).forEach((item) => {
        if (!item || typeof item !== 'object') return;
        const foodName = String(item.name || '').trim();
        const multiplier = Number(item.multiplier);
        if (!foodName || !Number.isFinite(multiplier) || multiplier <= 0) return;
        if (seenNames.has(foodName)) return;
        seenNames.add(foodName);
        items.push({
          name: foodName,
          multiplier: Math.min(20, Math.round(multiplier * 100) / 100)
        });
      });
      if (!items.length) return;
      let id = typeof set.id === 'string' ? set.id.trim() : '';
      if (!id || seenIds.has(id)) {
        id = `set-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      }
      seenIds.add(id);
      list.push({
        id,
        name: name.slice(0, 20),
        items: items.slice(0, 20),
        createdAt: typeof set.createdAt === 'string' ? set.createdAt : ''
      });
    });
    return list.slice(0, 20);
  }

  const QUICK_FILTERS = {
    all: { label: '全部' },
    often: { label: '常吃', empty: '多记几次，这里会出现你最常吃的食物' },
    recent: { label: '最近', empty: '多记几次，这里会出现你最近添加的食物' },
    favorite: { label: '收藏', empty: '点食物卡右上角的星标，把常吃的固定在这里' }
  };
  const QUICK_LIMIT = 8;

  // 食物库 + 「我的」自定义食物的合并视图：搜索、分类筛选、收藏、常吃/最近都基于它，
  // 避免两套渲染；重名保护在保存时做（findFood 只按名字精确匹配）
  function allFoods() {
    return FOODS.concat(normalizeCustomFoods(state.customFoods));
  }

  // 食物搜索索引：一次性为每条食物算出 { initials, aliases }（initials=名称各字首字母拼接，
  // aliases=指向该食物的所有别名 + 食物自身 alias 字段）。数据不变时复用缓存，避免每次输入都遍历全表。
  let foodSearchCache = null;
  let foodSearchCacheKey = '';

  function buildInitials(name) {
    let out = '';
    for (const ch of String(name)) {
      if (FOOD_PINYIN[ch]) out += FOOD_PINYIN[ch];
    }
    return out;
  }

  function foodSearchIndex() {
    const foods = allFoods();
    // 数据签名：以食物名序列判断是否需重算（增删/改名自定义食物时缓存失效重算）
    const key = foods.map((food) => food.name).join('\u0001');
    if (foodSearchCache && foodSearchCacheKey === key) return foodSearchCache;
    const map = new Map();
    foods.forEach((food) => {
      const aliases = new Set();
      Object.keys(FOOD_ALIASES).forEach((alias) => {
        if (FOOD_ALIASES[alias].includes(food.name)) aliases.add(alias);
      });
      if (food.alias) aliases.add(String(food.alias).toLowerCase());
      map.set(food.name, { initials: buildInitials(food.name), aliases });
    });
    foodSearchCache = map;
    foodSearchCacheKey = key;
    return map;
  }

  // 搜索命中档位（越小越优先，-1 表示不命中）：
  // 名称完全相等 0 / 名称前缀 1 / 名称包含 2 / 别名命中 3 / 拼音首字母命中 4
  function foodSearchRank(food, term, index) {
    const name = food.name.toLowerCase();
    if (name === term) return 0;
    if (name.startsWith(term)) return 1;
    if (name.includes(term)) return 2;
    for (const alias of index.aliases) {
      // 关键词包含别名即算命中（支持「西红柿炒蛋」这类组合词、也支持单字别名「奶」）；
      // 不用「别名包含关键词」的宽松方向，避免单字「鸡」误命中别名「鸡蛋」而破坏名称包含的原行为。
      if (alias && term.includes(alias)) return 3;
    }
    if (/^[a-z]{2,}$/.test(term) && index.initials && index.initials.includes(term)) return 4;
    return -1;
  }

  function findFood(name) {
    return allFoods().find((food) => food.name === name) || null;
  }

  // 每次添加食物库里的食物时记一次使用；计数封顶 999，撤销不回滚（记过就算）
  function recordFoodUsage(name) {
    if (!allFoods().some((food) => food.name === name)) return;
    state.foodUsage = normalizeFoodUsage(state.foodUsage);
    const entry = state.foodUsage[name] || { count: 0 };
    state.foodUsage[name] = {
      count: Math.min(Number(entry.count) || 0, 998) + 1,
      last: new Date().toISOString()
    };
  }

  // 切换食物收藏：只存名字不存整条对象；示例模式下与记录一样拦截写入
  function toggleFavoriteFood(name) {
    if (guardDemoWrite()) return;
    if (!findFood(name)) return;
    state.favoriteFoods = normalizeFavoriteFoods(state.favoriteFoods);
    const index = state.favoriteFoods.indexOf(name);
    if (index >= 0) {
      state.favoriteFoods.splice(index, 1);
      showToast(`已取消收藏 ${name}`);
    } else {
      state.favoriteFoods.push(name);
      showToast(`已收藏 ${name}`);
    }
    saveState();
    renderFoodGrid();
  }

  // 删除「我的」自定义食物：只从库里移除；已记录的条目存的是副本数据，不受影响
  async function deleteCustomFood(name) {
    if (guardDemoWrite()) return;
    const list = normalizeCustomFoods(state.customFoods);
    const index = list.findIndex((food) => food.name === name);
    if (index < 0) return;
    const confirmed = await showConfirmDialog({
      title: `删除「${name}」？`,
      message: '只从「我的」食物库移除这条自定义食物，之前记录的饮食条目不受影响。',
      confirmText: '删除'
    });
    if (!confirmed) return;
    list.splice(index, 1);
    state.customFoods = list;
    saveState();
    renderFoodGrid();
    showToast(`已删除自定义食物 ${name}`);
  }

  // 快捷分组的候选集：先取分组（常吃按次数、最近按时间，各取前 8；
  // 收藏按收藏时间倒序且不截断），再由 renderFoodGrid 套搜索与分类 chip 过滤，三者取交集
  function foodQuickCandidates() {
    const foods = allFoods();
    if (quickFilter === 'favorite') {
      // 数组顺序即收藏顺序，倒序后最新收藏排最前；食物下架/改名时"找不到就不显示"
      return normalizeFavoriteFoods(state.favoriteFoods)
        .slice()
        .reverse()
        .map((name) => foods.find((food) => food.name === name))
        .filter(Boolean);
    }
    if (quickFilter !== 'often' && quickFilter !== 'recent') return foods;
    const usage = normalizeFoodUsage(state.foodUsage);
    const used = foods.filter((food) => usage[food.name] && usage[food.name].count > 0);
    const byLastDesc = (a, b) => String(usage[b.name].last || '').localeCompare(String(usage[a.name].last || ''));
    if (quickFilter === 'recent') {
      return used.sort(byLastDesc).slice(0, QUICK_LIMIT);
    }
    return used
      .sort((a, b) => (usage[b.name].count - usage[a.name].count) || byLastDesc(a, b))
      .slice(0, QUICK_LIMIT);
  }

  // 食物红黄绿灯评级（T-050）：green=适合减脂 / yellow=适量 / red=热量偏高，减脂期谨慎。
  // 灯色数据在 FOODS 每条 light 字段与自定义食物默认黄灯；缺字段或非法值一律按黄灯兜底。
  const FOOD_LIGHT_TITLES = { green: '适合减脂', yellow: '适量', red: '热量偏高，减脂期谨慎' };
  function foodLightLevel(food) {
    const light = food && food.light;
    return light === 'green' || light === 'yellow' || light === 'red' ? light : 'yellow';
  }

  function renderFoodGrid() {
    const term = searchTerm.trim().toLowerCase();
    const candidates = foodQuickCandidates();
    const indexMap = foodSearchIndex();
    const ranked = [];
    candidates.forEach((food, order) => {
      if (activeFilter !== 'all' && food.tag !== activeFilter) return;
      if (!term) {
        ranked.push({ food, rank: 0, order });
        return;
      }
      const index = indexMap.get(food.name) || { initials: '', aliases: [] };
      const rank = foodSearchRank(food, term, index);
      if (rank >= 0) ranked.push({ food, rank, order });
    });
    // 同档内按食物库原顺序（order）稳定排序；无搜索词时 rank 全为 0，保持原顺序
    ranked.sort((a, b) => (a.rank - b.rank) || (a.order - b.order));
    const items = ranked.map((entry) => entry.food);

    const grid = $('#foodGrid');
    if (!items.length) {
      // 分组本身没有数据（如新用户看「常吃」）给引导；有数据但被搜索/分类过滤光沿用原提示
      const emptyText = candidates.length
        ? '没有找到相关食物，试试下面的自定义添加。'
        : QUICK_FILTERS[quickFilter].empty;
      grid.innerHTML = `<p class="food-empty">${escapeHtml(emptyText)}</p>`;
      return;
    }

    const favSet = new Set(normalizeFavoriteFoods(state.favoriteFoods));
    grid.innerHTML = items
      .map((food) => {
        const isFav = favSet.has(food.name);
        const name = escapeHtml(food.name);
        // 红黄绿灯点（左上角）+ 高钠「钠」小标（可与任意灯叠加），hover 有 title 提示
        const light = foodLightLevel(food);
        const lightTitle = FOOD_LIGHT_TITLES[light];
        const sodiumTag = food.highSodium
          ? '<span class="food-sodium" title="钠含量偏高，易水肿">钠</span>'
          : '';
        // 「我的」自定义食物多一个删除入口（二次确认在 deleteCustomFood 里）；星标、份量面板、常吃/最近计数与库内食物一致
        const delButton = food.tag === '我的'
          ? `<button class="food-del" type="button" data-name="${name}"
              aria-label="删除自定义食物 ${name}">×</button>`
          : '';
        return `
        <div class="food-item">
          <span class="food-light food-light-${light}" title="${lightTitle}" aria-label="${lightTitle}"></span>
          <span class="food-emoji">${escapeHtml(food.emoji)}</span>
          <div class="food-info">
            <strong>${name}</strong>
            <small>${escapeHtml(food.portion)} · ${food.kcal} kcal${sodiumTag}</small>
          </div>
          <button class="food-fav${isFav ? ' active' : ''}" type="button" data-name="${name}"
            aria-pressed="${isFav}" aria-label="${isFav ? '取消收藏' : '收藏'} ${name}">${isFav ? '★' : '☆'}</button>
          <button class="food-add" type="button" data-name="${name}"
            aria-label="添加 ${name}">+</button>
          ${delButton}
        </div>`;
      })
      .join('');
  }

  /* 份量面板：份数快捷档位 */
  const PORTION_PRESETS = [0.5, 1, 1.5, 2];
  let quickAddTimer = null;
  let quickAddFood = null;
  let longPressTimer = null;

  // 从基准份量文案解析克数（'100g' / '150g' / '250ml' / '30克'），无克数语义返回 null
  // 生重/熟重换算（T-051）：只覆盖约定俗成的生熟主食，系数 = 生重 1g 煮熟后的克数。
  // 基准数据（FOODS 里的热量）视为按「生重」计；用户切换「熟重」时先把克数折回生重再换算份数。
  const COOKED_FACTORS = {
    '白米饭': 2.5,
    '糙米饭': 2.5,
    '杂粮饭': 2.5,
    '面条': 2,
    '荞麦面': 2,
    '燕麦片': 2,
    '意面': 2.2,
    '米粉': 2
  };

  // 份量参照（T-051）：按食物名/类别给一句「拳头/掌心」参照，点击可直接填克数。
  // cooked: true 表示该参照说的是熟重，点击后自动切到「熟重」模式。
  const PORTION_REF_RICE = ['白米饭', '糙米饭', '杂粮饭'];
  const PORTION_REF_NOODLES = ['面条', '荞麦面', '意面', '米粉'];
  const PORTION_REF_NUTS = ['杏仁', '核桃', '腰果', '炒瓜子', '黑芝麻', '亚麻籽'];
  const PORTION_REF_OIL = ['橄榄油'];

  function portionReferencesFor(food) {
    const name = String(food && food.name || '');
    const tag = String(food && food.tag || '');
    const refs = [];
    if (PORTION_REF_RICE.includes(name)) {
      refs.push({ text: '1 拳头 ≈ 150g 熟饭', grams: 150, cooked: true });
    } else if (PORTION_REF_NOODLES.includes(name)) {
      refs.push({ text: '1 拳头 ≈ 150g 熟面', grams: 150, cooked: true });
    }
    if (name === '花生酱') {
      refs.push({ text: '1 拇指 ≈ 15g 花生酱', grams: 15 });
    } else if (PORTION_REF_OIL.includes(name)) {
      refs.push({ text: '1 拇指 ≈ 1 勺油 ≈ 10g', grams: 10 });
    } else if (PORTION_REF_NUTS.includes(name)) {
      refs.push({ text: '1 小把 ≈ 20g 坚果', grams: 20 });
    }
    if (!refs.length && tag === '蛋白质') {
      refs.push({ text: '1 掌心 ≈ 100g 肉/鱼', grams: 100 });
    }
    if (tag === '蔬菜') {
      refs.push({ text: '双手一捧 ≈ 100g 蔬菜', grams: 100 });
    }
    if (tag === '水果') {
      refs.push({ text: '1 拳头 ≈ 150g 水果', grams: 150 });
    }
    return refs;
  }

  function parsePortionGrams(portion) {
    const match = /^(\d+(?:\.\d+)?)(g|ml|克|毫升)$/i.exec(String(portion || '').trim());
    if (!match) return null;
    const value = Number(match[1]);
    return value > 0 ? value : null;
  }

  function formatMultiplier(value) {
    return String(Math.round(Number(value) * 100) / 100);
  }

  // 份数换算的单一真相源：热量取整、宏量保留 1 位小数；面板预览与写入值都从这里出
  function scaleNutrition(base, multiplier) {
    return {
      kcal: Math.round((Number(base.kcal) || 0) * multiplier),
      protein: Math.round((Number(base.protein) || 0) * multiplier * 10) / 10,
      carbs: Math.round((Number(base.carbs) || 0) * multiplier * 10) / 10,
      fat: Math.round((Number(base.fat) || 0) * multiplier * 10) / 10
    };
  }

  function formatPortionText(multiplier, basePortion, baseGrams) {
    const grams = Number.isFinite(baseGrams) && baseGrams > 0;
    const head = `${formatMultiplier(multiplier)} 份`;
    return grams ? `${head} · ${Math.round(multiplier * baseGrams)}g` : head;
  }

  function openPortionPanel(food) {
    const baseGrams = parsePortionGrams(food.portion);
    const hasGrams = baseGrams > 0;
    const cookedFactor = COOKED_FACTORS[food.name] || 0;
    const refs = hasGrams ? portionReferencesFor(food) : [];
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'confirm-overlay portion-overlay';
      overlay.innerHTML = `
        <div class="confirm-dialog portion-dialog" role="dialog" aria-modal="true"
          aria-label="调整${escapeHtml(food.name)}的份量">
          <div class="portion-head">
            <span class="portion-emoji" aria-hidden="true">${food.emoji}</span>
            <div class="portion-title">
              <strong>${escapeHtml(food.name)}</strong>
              <small>每份 ${escapeHtml(food.portion)} · ${formatNumber(food.kcal)} kcal</small>
            </div>
          </div>
          <div class="portion-chips" role="group" aria-label="选择份数">
            ${PORTION_PRESETS.map((value) => `
              <button class="portion-chip" type="button"
                data-multiplier="${value}">${formatMultiplier(value)} 份</button>
            `).join('')}
          </div>
          ${hasGrams ? `
          <label class="portion-grams">
            <span>克数</span>
            <input type="number" min="1" max="3000" step="1" inputmode="numeric"
              value="${Math.round(baseGrams)}" data-portion-grams aria-label="按克数调整，自动换算份数">
            <small>改克数自动换算份数</small>
          </label>` : ''}
          ${hasGrams && cookedFactor ? `
          <div class="portion-mode" role="group" aria-label="选择生重或熟重">
            <button class="portion-mode-btn active" type="button" data-portion-mode="raw">生重</button>
            <button class="portion-mode-btn" type="button" data-portion-mode="cooked">熟重</button>
          </div>
          <p class="portion-mode-hint" data-portion-mode-hint>生重 ${Math.round(baseGrams)}g ≈ 熟重 ${Math.round(baseGrams * cookedFactor)}g；按熟重填时自动折算回生重计热量</p>` : ''}
          ${refs.length ? `
          <details class="portion-refs" data-portion-refs>
            <summary>份量参照</summary>
            <div class="portion-refs-list">
              ${refs.map((ref, index) => `
                <button class="portion-ref" type="button" data-portion-ref="${index}">${escapeHtml(ref.text)}</button>
              `).join('')}
            </div>
          </details>` : ''}
          <p class="portion-preview" data-portion-preview aria-live="polite"></p>
          <div class="confirm-actions">
            <button class="btn btn-ghost" type="button" data-portion-cancel>取消</button>
            <button class="btn btn-primary" type="button" data-portion-ok>添加</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
      document.body.classList.add('modal-open');

      const gramsInput = overlay.querySelector('[data-portion-grams]');
      const preview = overlay.querySelector('[data-portion-preview]');
      const okButton = overlay.querySelector('[data-portion-ok]');
      let multiplier = 1;
      let settled = false;
      let cooked = false;

      const gramsMultiplier = (grams) => {
        const effectiveGrams = cooked && cookedFactor ? grams / cookedFactor : grams;
        return effectiveGrams / baseGrams;
      };

      const syncPreview = () => {
        const scaled = scaleNutrition(food, multiplier);
        preview.textContent =
          `${scaled.kcal} kcal · 蛋白 ${scaled.protein} g · 碳水 ${scaled.carbs} g · 脂肪 ${scaled.fat} g`;
      };
      const syncChips = () => {
        overlay.querySelectorAll('.portion-chip').forEach((chip) => {
          chip.classList.toggle('active', Math.abs(Number(chip.dataset.multiplier) - multiplier) < 0.001);
        });
      };
      const syncMode = () => {
        overlay.querySelectorAll('[data-portion-mode]').forEach((button) => {
          button.classList.toggle('active', (button.dataset.portionMode === 'cooked') === cooked);
        });
      };
      const syncGrams = () => {
        if (gramsInput && document.activeElement !== gramsInput) {
          const shown = cooked && cookedFactor ? multiplier * baseGrams * cookedFactor : multiplier * baseGrams;
          gramsInput.value = Math.round(shown);
        }
      };
      const applyGrams = (grams) => {
        if (!Number.isFinite(grams) || grams < 1 || grams > 3000) {
          okButton.disabled = true;
          return;
        }
        multiplier = gramsMultiplier(grams);
        syncChips();
        syncPreview();
        okButton.disabled = false;
      };

      const finish = (value) => {
        if (settled) return;
        settled = true;
        overlay.classList.remove('show');
        document.removeEventListener('keydown', onKeyDown);
        setTimeout(() => {
          overlay.remove();
          document.body.classList.remove('modal-open');
        }, 180);
        resolve(value);
      };
      const onKeyDown = (event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          finish(null);
        }
        if (event.key === 'Tab') {
          const focusables = overlay.querySelectorAll('button, input');
          const first = focusables[0];
          const last = focusables[focusables.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
          }
        }
      };

      overlay.querySelectorAll('.portion-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
          multiplier = Number(chip.dataset.multiplier) || 1;
          syncChips();
          syncGrams();
          syncPreview();
          okButton.disabled = false;
        });
      });
      if (gramsInput) {
        gramsInput.addEventListener('input', () => {
          applyGrams(Number(gramsInput.value));
        });
      }
      overlay.querySelectorAll('[data-portion-mode]').forEach((button) => {
        button.addEventListener('click', () => {
          cooked = button.dataset.portionMode === 'cooked';
          syncMode();
          if (gramsInput) applyGrams(Number(gramsInput.value));
          else syncPreview();
        });
      });
      overlay.querySelectorAll('[data-portion-ref]').forEach((button) => {
        button.addEventListener('click', () => {
          const ref = refs[Number(button.dataset.portionRef)];
          if (!ref || !gramsInput) return;
          if (ref.cooked && cookedFactor) {
            cooked = true;
            syncMode();
          }
          gramsInput.value = String(ref.grams);
          applyGrams(ref.grams);
        });
      });
      overlay.querySelector('[data-portion-cancel]').addEventListener('click', () => finish(null));
      okButton.addEventListener('click', () => {
        finish({
          multiplier,
          portionText: formatPortionText(multiplier, food.portion, baseGrams)
        });
      });
      overlay.addEventListener('click', (event) => {
        if (event.target === overlay) finish(null);
      });
      document.addEventListener('keydown', onKeyDown);

      requestAnimationFrame(() => {
        overlay.classList.add('show');
        syncChips();
        syncPreview();
        const cancel = overlay.querySelector('[data-portion-cancel]');
        if (cancel) cancel.focus();
      });
    });
  }

  // 高频路径：双击或长按「+」直接加 1 份，不弹面板
  function addQuickMeal(food) {
    addMeal(food, {
      multiplier: 1,
      portionText: formatPortionText(1, food.portion, parsePortionGrams(food.portion))
    });
  }

  function addMeal(item, options = {}) {
    if (guardDemoWrite()) return null;
    // 写入日期：默认当前查看的日期（今天正常记，历史日期即为补记）；
    // 全局快捷记录会显式传入今天与当前餐次，保证在任何页面记的都是今天。
    const key = options.dateKey || viewDate;
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const mealTypeKey = options.mealType || selectedMealType;
    const type = MEAL_TYPES.find((mealType) => mealType.key === mealTypeKey) || MEAL_TYPES[0];
    const now = new Date();
    const base = {
      kcal: Number(item.kcal) || 0,
      protein: Number(item.protein) || 0,
      carbs: Number(item.carbs) || 0,
      fat: Number(item.fat) || 0
    };
    const multiplier = Number(options.multiplier);
    const hasMultiplier = Number.isFinite(multiplier) && multiplier > 0;
    const scaled = hasMultiplier ? scaleNutrition(base, multiplier) : {
      kcal: Math.round(base.kcal),
      protein: Math.round(base.protein * 10) / 10,
      carbs: Math.round(base.carbs * 10) / 10,
      fat: Math.round(base.fat * 10) / 10
    };
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    // 只在记录「今天」时按当前时间判断是否处于禁食窗口；历史补记不追加标记
    const fastingNow = key === dateKey() ? fastingStatusAt() : null;
    const inFastingWindow = Boolean(fastingNow && fastingNow.enabled && fastingNow.fasting);
    list.push({
      id,
      name: item.name,
      emoji: item.emoji,
      ...(hasMultiplier ? {
        baseKcal: base.kcal,
        baseProtein: base.protein,
        baseCarbs: base.carbs,
        baseFat: base.fat,
        multiplier
      } : {}),
      kcal: scaled.kcal,
      protein: scaled.protein,
      carbs: scaled.carbs,
      fat: scaled.fat,
      portion: options.portionText || item.portion || '1 份',
      mealType: type.key,
      ...(inFastingWindow ? { fasting: true } : {}),
      time: `${pad(now.getHours())}:${pad(now.getMinutes())}`
    });
    state.meals[key] = list;
    recordFoodUsage(item.name);
    saveState();
    // 全局快捷记录可能在非饮食页触发，只有饮食页才需要重渲染列表。
    if (typeof page !== 'undefined' && page === 'diet') renderDiet();
    const dayPrefix = key === dateKey() ? '' : `${shortDateLabel(key)} `;
    const fastWarning = inFastingWindow ? '当前在禁食窗口内，稍后再吃？' : '';
    showToast(`已添加到${dayPrefix}${type.name}「${item.name}」${fastWarning ? `。${fastWarning}` : ''}`, {
      actionText: '撤销',
      onAction: () => undoMeal(key, id)
    });
    return id;
  }

  function removeMeal(id) {
    // 删除的也是当前查看日期的记录，不是固定删今天
    const key = viewDate;
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    state.meals[key] = list.filter((meal) => meal.id !== id);
    saveState();
    renderDiet();
    showToast('已删除该记录');
  }

  // —— T-024 编辑饮食记录 ——
  // 只改既有字段（含 addMeal 已写入的 base/multiplier），id 保持不变，不新增记录。
  const MEAL_TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
  let mealEditState = null;

  function findMealById(id) {
    return mealsOnDate(viewDate).find((meal) => meal && meal.id === id) || null;
  }

  function updateMeal(id, patch) {
    if (guardDemoWrite()) return false;
    const key = viewDate;
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const index = list.findIndex((meal) => meal && meal.id === id);
    if (index < 0) return false;
    list[index] = { ...list[index], ...patch };
    state.meals[key] = list;
    saveState();
    renderDiet();
    return true;
  }

  // 从「1.5 份 · 150g」这类份量文案反推每份克数：总克数 / 当前份数。
  function parseMealBaseGrams(meal, multiplier) {
    const text = String((meal && meal.portion) || '');
    const gramsMatch = /([0-9]+(?:\.[0-9]+)?)\s*(?:g|克|ml|毫升)/i.exec(text);
    const total = gramsMatch ? Number(gramsMatch[1]) : parsePortionGrams(text);
    const count = Number(multiplier);
    if (!(total > 0) || !(count > 0)) return null;
    return Math.round((total / count) * 100) / 100;
  }

  function mealEditTimeFallback(meal) {
    const saved = String((meal && meal.time) || '');
    if (MEAL_TIME_PATTERN.test(saved)) return saved;
    if (viewDate !== dateKey()) return '12:00';
    const now = new Date();
    return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }

  function mealEditTypeChips(typeKey) {
    return MEAL_TYPES.map((type) => {
      const active = type.key === typeKey;
      return `<button class="chip${active ? ' active' : ''}" type="button"
        data-edit-type="${type.key}" aria-pressed="${active}">${type.name}</button>`;
    }).join('');
  }

  function mealEditPortionHtml(meal) {
    if (mealEditState && mealEditState.hasBase) {
      const multiplier = mealEditState.multiplier;
      const baseGrams = mealEditState.baseGrams;
      return `
        <div class="portion-chips meal-edit-chips" role="group" aria-label="选择份数">
          ${PORTION_PRESETS.map((value) => `
            <button class="portion-chip${Math.abs(value - multiplier) < 0.001 ? ' active' : ''}" type="button"
              data-edit-multiplier="${value}">${formatMultiplier(value)} 份</button>`).join('')}
        </div>
        ${baseGrams ? `
        <label class="portion-grams meal-edit-grams">
          <span>克数</span>
          <input type="number" min="1" max="3000" step="1" inputmode="numeric"
            value="${Math.round(multiplier * baseGrams)}" data-edit-grams aria-label="按克数调整份量">
          <small>改克数自动换算份数</small>
        </label>` : ''}`;
    }
    return `
      <label class="meal-edit-kcal">
        <span>当前热量</span>
        <input type="number" min="1" max="9999" step="1" inputmode="numeric"
          value="${Math.round(Number(meal.kcal) || 0)}" data-edit-kcal aria-label="修改热量，宏量按比例换算">
        <small>kcal · 宏量按比例换算</small>
      </label>`;
  }

  function buildMealEditHtml(meal) {
    const typeKey = inferMealType(meal);
    const time = mealEditTimeFallback(meal);
    return `
      <div class="meal-edit-head">
        <span class="portion-emoji" aria-hidden="true">${escapeHtml(meal.emoji || '🍽️')}</span>
        <div class="meal-edit-title">
          <strong>${escapeHtml(meal.name)}</strong>
          <small>编辑这条记录</small>
        </div>
      </div>
      <div class="meal-edit-section">
        <span class="meal-edit-label">份量</span>
        ${mealEditPortionHtml(meal)}
      </div>
      <div class="meal-edit-section">
        <span class="meal-edit-label">餐次</span>
        <div class="filter-chips meal-edit-types" role="group" aria-label="修改餐次">${mealEditTypeChips(typeKey)}</div>
      </div>
      <label class="meal-edit-section meal-edit-time-row">
        <span class="meal-edit-label">时间</span>
        <input type="text" inputmode="numeric" maxlength="5" value="${escapeHtml(time)}"
          data-edit-time placeholder="HH:MM" aria-label="修改记录时间，格式 HH:MM">
        <small>24 小时制，如 07:30</small>
      </label>
      <p class="portion-preview meal-edit-preview" data-edit-preview aria-live="polite"></p>
      <div class="confirm-actions meal-edit-actions">
        <button class="btn btn-ghost" type="button" data-edit-cancel>取消</button>
        <button class="btn btn-primary" type="button" data-edit-save>保存</button>
      </div>`;
  }

  // 当前编辑状态对应的营养值：有基准值走份数换算，旧记录按「新热量 / 原热量」等比缩放宏量。
  function mealEditNutrition() {
    if (!mealEditState) return null;
    const { meal, hasBase, multiplier } = mealEditState;
    if (hasBase) {
      return scaleNutrition({
        kcal: Number(meal.baseKcal) || 0,
        protein: Number(meal.baseProtein) || 0,
        carbs: Number(meal.baseCarbs) || 0,
        fat: Number(meal.baseFat) || 0
      }, multiplier);
    }
    const overlay = $('#mealEditOverlay');
    const input = overlay ? overlay.querySelector('[data-edit-kcal]') : null;
    const nextKcal = Number(input ? input.value : meal.kcal);
    if (!Number.isFinite(nextKcal) || nextKcal < 1 || nextKcal > 9999) return null;
    const oldKcal = Number(meal.kcal) || 0;
    const ratio = oldKcal > 0 ? nextKcal / oldKcal : 0;
    return {
      kcal: Math.round(nextKcal),
      protein: Math.round((Number(meal.protein) || 0) * ratio * 10) / 10,
      carbs: Math.round((Number(meal.carbs) || 0) * ratio * 10) / 10,
      fat: Math.round((Number(meal.fat) || 0) * ratio * 10) / 10
    };
  }

  function syncMealEditPreview() {
    if (!mealEditState) return;
    const overlay = $('#mealEditOverlay');
    if (!overlay) return;
    const nutrition = mealEditNutrition();
    const preview = overlay.querySelector('[data-edit-preview]');
    if (preview) {
      preview.textContent = nutrition
        ? `${formatNumber(nutrition.kcal)} kcal · 蛋白 ${formatGrams(nutrition.protein)} g · 碳水 ${formatGrams(nutrition.carbs)} g · 脂肪 ${formatGrams(nutrition.fat)} g`
        : '请输入 1 - 9999 之间的热量';
    }
    overlay.querySelectorAll('[data-edit-multiplier]').forEach((chip) => {
      chip.classList.toggle('active', Math.abs(Number(chip.dataset.editMultiplier) - mealEditState.multiplier) < 0.001);
    });
    const gramsInput = overlay.querySelector('[data-edit-grams]');
    if (gramsInput && mealEditState.baseGrams && document.activeElement !== gramsInput) {
      gramsInput.value = String(Math.round(mealEditState.multiplier * mealEditState.baseGrams));
    }
    const saveButton = overlay.querySelector('[data-edit-save]');
    if (saveButton) saveButton.disabled = !nutrition;
  }

  function onMealEditKeyDown(event) {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    closeMealEdit();
  }

  function closeMealEdit() {
    const overlay = $('#mealEditOverlay');
    if (overlay) {
      overlay.classList.remove('show');
      overlay.hidden = true;
    }
    document.body.classList.remove('modal-open');
    document.removeEventListener('keydown', onMealEditKeyDown);
    mealEditState = null;
  }

  function openMealEdit(id) {
    const meal = findMealById(id);
    const overlay = $('#mealEditOverlay');
    if (!meal || !overlay) return;
    const hasBase = Number.isFinite(Number(meal.baseKcal));
    const multiplier = hasBase ? Math.max(0.01, Number(meal.multiplier) || 1) : 1;
    mealEditState = {
      id,
      meal,
      hasBase,
      multiplier,
      baseGrams: hasBase ? parseMealBaseGrams(meal, multiplier) : null,
      mealType: inferMealType(meal)
    };
    const dialog = overlay.querySelector('.confirm-dialog');
    if (dialog) dialog.innerHTML = buildMealEditHtml(meal);
    overlay.hidden = false;
    document.body.classList.add('modal-open');
    document.addEventListener('keydown', onMealEditKeyDown);
    syncMealEditPreview();
    requestAnimationFrame(() => {
      overlay.classList.add('show');
      const cancel = overlay.querySelector('[data-edit-cancel]');
      if (cancel) cancel.focus();
    });
  }

  function saveMealEdit() {
    if (!mealEditState) return;
    const overlay = $('#mealEditOverlay');
    if (!overlay) return;
    const timeInput = overlay.querySelector('[data-edit-time]');
    const time = String(timeInput ? timeInput.value : '').trim();
    if (!MEAL_TIME_PATTERN.test(time)) {
      showToast('时间格式不对，请按 HH:MM 填写，例如 07:30');
      if (timeInput) timeInput.focus();
      return;
    }
    const nutrition = mealEditNutrition();
    if (!nutrition) {
      showToast('请填写 1 - 9999 之间的热量');
      return;
    }
    const patch = {
      mealType: mealEditState.mealType,
      time,
      kcal: nutrition.kcal,
      protein: nutrition.protein,
      carbs: nutrition.carbs,
      fat: nutrition.fat
    };
    if (mealEditState.hasBase) {
      patch.multiplier = mealEditState.multiplier;
      patch.portion = formatPortionText(mealEditState.multiplier, mealEditState.meal.portion, mealEditState.baseGrams);
    }
    if (!updateMeal(mealEditState.id, patch)) {
      closeMealEdit();
      return;
    }
    closeMealEdit();
    showToast('已保存修改');
  }

  // 撤销刚添加的一条记录：用 addMeal 时记住的日期键，跨日也只删那一条
  function undoMeal(key, id) {
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const next = list.filter((meal) => meal.id !== id);
    if (next.length === list.length) return;
    state.meals[key] = next;
    saveState();
    renderDiet();
    showToast('已撤销这条记录');
  }

  function mealsOnDate(key) {
    const list = state.meals[key];
    return Array.isArray(list) ? list.filter(Boolean) : [];
  }

  function shortDateLabel(key) {
    const date = parseDateKey(key);
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }

  // 批量复制：把 sourceKey 那天的记录（mealTypeKey 非空时只复制该餐次）追加到当前查看日期，返回写入的 id 数组。
  // 只保留既有字段并生成新 id / time；缺 carbs/fat 的旧记录按 0 复制，不产生 NaN。
  // 批量复用不写 foodUsage——不算"用户主动选了某个食物"，避免污染常吃排序。
  function copyMealsFrom(sourceKey, mealTypeKey = null) {
    if (guardDemoWrite()) return null;
    const source = mealsOnDate(sourceKey).filter((meal) => {
      return !mealTypeKey || inferMealType(meal) === mealTypeKey;
    });
    if (!source.length) return [];
    const key = viewDate;
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const now = new Date();
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const ids = [];
    source.forEach((meal) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      ids.push(id);
      list.push({
        id,
        name: meal.name,
        emoji: meal.emoji,
        kcal: Math.round(Number(meal.kcal) || 0),
        protein: Math.round((Number(meal.protein) || 0) * 10) / 10,
        carbs: Math.round((Number(meal.carbs) || 0) * 10) / 10,
        fat: Math.round((Number(meal.fat) || 0) * 10) / 10,
        portion: meal.portion || '1 份',
        mealType: mealTypeKey || inferMealType(meal),
        time
      });
    });
    state.meals[key] = list;
    saveState();
    renderDiet();
    return ids;
  }

  // 撤销本次复制：按复制时记录的 id 数组一次整批删除，不逐条撤
  function undoCopiedMeals(key, ids) {
    if (!Array.isArray(ids) || !ids.length) return;
    const idSet = new Set(ids);
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const next = list.filter((meal) => !idSet.has(meal.id));
    if (next.length === list.length) return;
    state.meals[key] = next;
    saveState();
    renderDiet();
    showToast('已撤销本次复制');
  }

  async function copyYesterdayMeals() {
    if (guardDemoWrite()) return;
    // 复制写入当前查看的日期（今天或补记的历史日期）；「昨天」即查看日期的前一天
    const isTodayView = viewDate === dateKey();
    const targetKey = viewDate;
    const sourceKey = dateKey(addDays(parseDateKey(targetKey), -1));
    const items = mealsOnDate(sourceKey);
    if (!items.length) {
      showToast(`${isTodayView ? '昨天' : shortDateLabel(sourceKey)}没有记录可复制`);
      return;
    }
    const kcal = items.reduce((sum, meal) => sum + (Number(meal.kcal) || 0), 0);
    const targetWord = isTodayView ? '今天' : shortDateLabel(targetKey);
    const sourceWord = isTodayView ? '昨天' : shortDateLabel(sourceKey);
    const confirmed = await showConfirmDialog({
      title: isTodayView ? '复制昨天的饮食？' : `复制${shortDateLabel(sourceKey)}的饮食？`,
      message: `${sourceWord}有 ${items.length} 条记录，合计 ${formatNumber(kcal)} kcal，将全部复制到${targetWord}（追加，不覆盖）。`,
      confirmText: '复制'
    });
    if (!confirmed) return;
    const ids = copyMealsFrom(sourceKey);
    if (!ids || !ids.length) return;
    showToast(`已复制 ${ids.length} 条记录到${targetWord}`, {
      actionText: '撤销',
      onAction: () => undoCopiedMeals(targetKey, ids)
    });
  }

  // 「复制这一餐」：从查看日期的前一天开始倒序找最近一次有该餐次记录的日子，最多回看 7 天
  async function copyMealType(typeKey) {
    const type = MEAL_TYPES.find((item) => item.key === typeKey);
    if (!type) return;
    if (guardDemoWrite()) return;
    // 复制写入当前查看的日期（今天或补记的历史日期）
    const isTodayView = viewDate === dateKey();
    const targetKey = viewDate;
    const base = parseDateKey(targetKey);
    let source = null;
    for (let i = 1; i <= 7; i += 1) {
      const key = dateKey(addDays(base, -i));
      const items = mealsOnDate(key).filter((meal) => inferMealType(meal) === typeKey);
      if (items.length) {
        source = { key, items };
        break;
      }
    }
    if (!source) {
      showToast(`最近 7 天没有${type.name}记录可复制`);
      return;
    }
    const kcal = source.items.reduce((sum, meal) => sum + (Number(meal.kcal) || 0), 0);
    const targetWord = isTodayView ? '今天' : shortDateLabel(targetKey);
    const confirmed = await showConfirmDialog({
      title: `复制${shortDateLabel(source.key)}的${type.name}？`,
      message: `${shortDateLabel(source.key)}的${type.name}有 ${source.items.length} 条记录，合计 ${formatNumber(kcal)} kcal，将复制到${targetWord}${type.name}（追加，不覆盖）。`,
      confirmText: '复制'
    });
    if (!confirmed) return;
    const ids = copyMealsFrom(source.key, typeKey);
    if (!ids || !ids.length) return;
    showToast(`已复制 ${ids.length} 条${type.name}记录到${targetWord}`, {
      actionText: '撤销',
      onAction: () => undoCopiedMeals(targetKey, ids)
    });
  }

  /* ------------------------------------------------------------------------
     我的套餐（T-049）：把常吃的组合存成条目，一键按保存的份数加入当前查看日期与餐次。
     只存食物名+份数，不存整条食物对象；添加时查食物库，找不到的项跳过并提示。
     添加口径与批量复制/今日推荐一致：不写 foodUsage，避免污染常吃排序。
     ------------------------------------------------------------------------ */

  const MEAL_SET_LIMIT = 20;
  const MEAL_SET_ITEM_LIMIT = 20;
  let mealSetState = null; // { name, search, selected: [{ name, multiplier }] }
  let mealSetEscHandler = null;
  let mealSetCloseTimer = null;

  // 新建套餐的候选食物：常吃优先（次数降序、最近优先、原库顺序兜底）；
  // 有搜索词时复用食物搜索索引（名称 / 别名 / 拼音首字母）与档位排序。
  function mealSetCandidates(term) {
    const usage = normalizeFoodUsage(state.foodUsage);
    const needle = String(term || '').trim().toLowerCase();
    const entries = allFoods().map((food, order) => {
      const entry = usage[food.name];
      return {
        food,
        order,
        count: entry ? Number(entry.count) || 0 : 0,
        last: entry ? String(entry.last || '') : ''
      };
    });
    if (!needle) {
      entries.sort((a, b) => (b.count - a.count)
        || String(b.last).localeCompare(String(a.last))
        || (a.order - b.order));
      return entries.slice(0, 40).map((entry) => entry.food);
    }
    const indexMap = foodSearchIndex();
    const ranked = [];
    entries.forEach((entry) => {
      const index = indexMap.get(entry.food.name) || { initials: '', aliases: [] };
      const rank = foodSearchRank(entry.food, needle, index);
      if (rank >= 0) ranked.push({ food: entry.food, order: entry.order, count: entry.count, rank });
    });
    ranked.sort((a, b) => (a.rank - b.rank) || (b.count - a.count) || (a.order - b.order));
    return ranked.slice(0, 40).map((entry) => entry.food);
  }

  // 已选食物（或套餐条目）的合计：每项按份数走 scaleNutrition，与份量面板同口径。
  // 库中已不存在的食物不计入合计（添加时会被跳过）。
  function mealSetTotals(items) {
    const totals = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    (Array.isArray(items) ? items : []).forEach((item) => {
      const food = findFood(item.name);
      if (!food) return;
      const scaled = scaleNutrition(food, Number(item.multiplier) || 1);
      totals.kcal += scaled.kcal;
      totals.protein += scaled.protein;
      totals.carbs += scaled.carbs;
      totals.fat += scaled.fat;
    });
    return {
      kcal: Math.round(totals.kcal),
      protein: Math.round(totals.protein * 10) / 10,
      carbs: Math.round(totals.carbs * 10) / 10,
      fat: Math.round(totals.fat * 10) / 10
    };
  }

  function mealSetCandidateHtml(term, selectedNames) {
    const candidates = mealSetCandidates(term);
    if (!candidates.length) return '<p class="meal-set-pick-empty">没有找到相关食物，换个搜索词试试</p>';
    return candidates.map((food) => {
      const on = selectedNames.has(food.name);
      return `<button class="meal-set-pick${on ? ' active' : ''}" type="button"
        data-meal-set-pick="${escapeHtml(food.name)}" aria-pressed="${on}">
        <span class="meal-set-pick-name">${escapeHtml(food.emoji || '🍽️')} ${escapeHtml(food.name)}</span>
        <small>${formatNumber(food.kcal)} kcal</small>
        <b>${on ? '✓' : '+'}</b>
      </button>`;
    }).join('');
  }

  function mealSetSelectedNames() {
    return new Set((mealSetState ? mealSetState.selected : []).map((item) => item.name));
  }

  // 搜索只刷新候选区，不重建整个面板，避免输入框失焦与光标跳动。
  function renderMealSetCandidatesOnly() {
    const overlay = $('#mealSetOverlay');
    if (!overlay || !mealSetState) return;
    const picks = overlay.querySelector('.meal-set-picks');
    if (!picks) return;
    picks.innerHTML = mealSetCandidateHtml(mealSetState.search, mealSetSelectedNames());
  }

  function renderMealSetPanel() {
    const overlay = $('#mealSetOverlay');
    const dialog = overlay && overlay.querySelector('.meal-set-dialog');
    if (!dialog) return;
    const sets = normalizeMealSets(state.mealSets);
    const draft = mealSetState || { name: '', search: '', selected: [] };
    const selected = Array.isArray(draft.selected) ? draft.selected : [];
    const selectedNames = new Set(selected.map((item) => item.name));
    const draftTotals = mealSetTotals(selected);
    const mealType = MEAL_TYPES.some((type) => type.key === selectedMealType)
      ? MEAL_TYPES.find((type) => type.key === selectedMealType)
      : MEAL_TYPES[0];

    const setsHtml = sets.length
      ? sets.map((set) => {
        const totals = mealSetTotals(set.items);
        const itemsHtml = set.items.map((item) => {
          const food = findFood(item.name);
          const kcalText = food
            ? `${formatNumber(scaleNutrition(food, item.multiplier).kcal)} kcal`
            : '已不在库中';
          return `<li class="meal-set-item${food ? '' : ' is-missing'}">
            <span class="meal-set-item-name">${escapeHtml(item.name)}</span>
            <small>${formatMultiplier(item.multiplier)} 份</small>
            <b>${kcalText}</b>
          </li>`;
        }).join('');
        return `
        <div class="meal-set-card" data-meal-set-id="${escapeHtml(set.id)}">
          <div class="meal-set-card-head">
            <strong>${escapeHtml(set.name)}</strong>
            <span class="meal-set-card-kcal">${formatNumber(totals.kcal)}<i>kcal</i></span>
            <div class="meal-set-card-actions">
              <button class="meal-set-add" type="button" data-meal-set-add="${escapeHtml(set.id)}">添加</button>
              <button class="meal-set-del" type="button" data-meal-set-del="${escapeHtml(set.id)}"
                aria-label="删除套餐 ${escapeHtml(set.name)}">删除</button>
            </div>
          </div>
          <ul class="meal-set-items">${itemsHtml}</ul>
        </div>`;
      }).join('')
      : '<p class="meal-set-empty">保存一套常吃的组合，下次一键添加。</p>';

    const pickedHtml = selected.length
      ? selected.map((item) => `
        <li class="meal-set-picked" data-meal-set-picked="${escapeHtml(item.name)}">
          <div class="meal-set-picked-head">
            <strong>${escapeHtml(item.name)}</strong>
            <button class="meal-set-remove" type="button" data-meal-set-remove="${escapeHtml(item.name)}"
              aria-label="从套餐移除 ${escapeHtml(item.name)}">×</button>
          </div>
          <div class="portion-chips meal-set-chips" role="group" aria-label="${escapeHtml(item.name)} 的份数">
            ${PORTION_PRESETS.map((value) => `
              <button class="portion-chip${Math.abs(value - item.multiplier) < 0.001 ? ' active' : ''}" type="button"
                data-meal-set-item="${escapeHtml(item.name)}" data-multiplier="${value}">${formatMultiplier(value)} 份</button>`).join('')}
          </div>
        </li>`).join('')
      : '<li class="meal-set-picked-empty">从上面点食物加入，默认 1 份</li>';

    dialog.innerHTML = `
      <div class="meal-set-head">
        <div class="meal-set-title">
          <strong>我的套餐</strong>
          <small>把常吃的组合存起来，下次一键加入</small>
        </div>
        <button class="mealplan-close" type="button" data-meal-set-close aria-label="关闭我的套餐">×</button>
      </div>
      <section class="meal-set-saved">
        <div class="meal-set-section-head">
          <span>已保存</span><small>${sets.length ? `${sets.length} 个套餐` : '还没有套餐'}</small>
        </div>
        <div class="meal-set-cards">${setsHtml}</div>
      </section>
      <section class="meal-set-create">
        <div class="meal-set-section-head">
          <span>新建套餐</span><small>至少选 1 样</small>
        </div>
        <input class="meal-set-name" id="mealSetName" type="text" maxlength="20"
          placeholder="套餐名称，如「早餐套餐」" value="${escapeHtml(draft.name)}" autocomplete="off">
        <div class="search-wrap meal-set-search">
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="7" cy="7" r="4.6" stroke="currentColor" stroke-width="1.5"/><path d="m10.6 10.6 3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          <input id="mealSetSearch" type="search" placeholder="搜索食物或拼音首字母，如 jxr"
            value="${escapeHtml(draft.search)}" autocomplete="off">
        </div>
        <div class="meal-set-picks" role="group" aria-label="选择套餐食物">
          ${mealSetCandidateHtml(draft.search, selectedNames)}
        </div>
        <ul class="meal-set-picked-list">${pickedHtml}</ul>
        <div class="meal-set-footer">
          <p class="portion-preview meal-set-preview" aria-live="polite">
            合计 ${formatNumber(draftTotals.kcal)} kcal · 蛋白 ${formatGrams(draftTotals.protein)} g
            · 碳水 ${formatGrams(draftTotals.carbs)} g · 脂肪 ${formatGrams(draftTotals.fat)} g
          </p>
          <p class="meal-set-target">添加到 ${escapeHtml(dayLabel(viewDate))} · ${mealType.emoji} ${escapeHtml(mealType.name)}</p>
          <div class="confirm-actions">
            <button class="btn btn-ghost" type="button" data-meal-set-close>取消</button>
            <button class="btn btn-primary" type="button" data-meal-set-save>保存套餐</button>
          </div>
        </div>
      </section>`;
  }

  function showMealSetOverlay() {
    const overlay = $('#mealSetOverlay');
    if (!overlay) return;
    if (mealSetCloseTimer) {
      clearTimeout(mealSetCloseTimer);
      mealSetCloseTimer = null;
    }
    overlay.hidden = false;
    document.body.classList.add('modal-open');
    mealSetEscHandler = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMealSetPanel();
      }
    };
    document.addEventListener('keydown', mealSetEscHandler);
    requestAnimationFrame(() => overlay.classList.add('show'));
  }

  // 关闭面板：未保存的草稿随面板丢弃，不写任何记录
  function closeMealSetPanel() {
    const overlay = $('#mealSetOverlay');
    if (!overlay) return;
    mealSetState = null;
    overlay.classList.remove('show');
    if (mealSetEscHandler) {
      document.removeEventListener('keydown', mealSetEscHandler);
      mealSetEscHandler = null;
    }
    document.body.classList.remove('modal-open');
    if (mealSetCloseTimer) clearTimeout(mealSetCloseTimer);
    mealSetCloseTimer = setTimeout(() => { overlay.hidden = true; }, 180);
  }

  function openMealSetPanel() {
    const overlay = $('#mealSetOverlay');
    if (!overlay) return;
    mealSetState = { name: '', search: '', selected: [] };
    renderMealSetPanel();
    showMealSetOverlay();
  }

  function toggleMealSetDraftItem(name) {
    if (!mealSetState || !findFood(name)) return;
    const index = mealSetState.selected.findIndex((item) => item.name === name);
    if (index >= 0) {
      mealSetState.selected.splice(index, 1);
    } else {
      if (mealSetState.selected.length >= MEAL_SET_ITEM_LIMIT) {
        showToast('一个套餐最多 20 样食物');
        return;
      }
      mealSetState.selected.push({ name, multiplier: 1 });
    }
    renderMealSetPanel();
  }

  function removeMealSetDraftItem(name) {
    if (!mealSetState) return;
    mealSetState.selected = mealSetState.selected.filter((item) => item.name !== name);
    renderMealSetPanel();
  }

  function setMealSetDraftMultiplier(name, multiplier) {
    if (!mealSetState) return;
    const value = Number(multiplier);
    if (!Number.isFinite(value) || value <= 0) return;
    const item = mealSetState.selected.find((entry) => entry.name === name);
    if (!item) return;
    item.multiplier = value;
    renderMealSetPanel();
  }

  function saveMealSetFromDraft() {
    if (guardDemoWrite()) return;
    if (!mealSetState) return;
    const name = String(mealSetState.name || '').trim();
    const selected = mealSetState.selected || [];
    if (!name) {
      showToast('先给套餐起个名字');
      const nameInput = $('#mealSetName');
      if (nameInput) nameInput.focus();
      return;
    }
    if (!selected.length) {
      showToast('至少选一样食物再保存');
      return;
    }
    const sets = normalizeMealSets(state.mealSets);
    if (sets.length >= MEAL_SET_LIMIT) {
      showToast(`套餐最多 ${MEAL_SET_LIMIT} 个，先删掉不用的`);
      return;
    }
    if (sets.some((set) => set.name === name)) {
      showToast('已有同名套餐，换个名字');
      return;
    }
    sets.push({
      id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      items: selected.map((item) => ({ name: item.name, multiplier: item.multiplier })),
      createdAt: new Date().toISOString()
    });
    state.mealSets = normalizeMealSets(sets);
    saveState();
    mealSetState = { name: '', search: '', selected: [] };
    renderMealSetPanel();
    showToast(`已保存套餐「${name}」`);
  }

  // 添加套餐：按保存的份数把每一项写入当前查看日期与当前餐次，整批撤销。
  // 库中已不存在的食物跳过，并在 toast 里列出被跳过的食物名。
  function applyMealSet(setId) {
    if (guardDemoWrite()) return null;
    const set = normalizeMealSets(state.mealSets).find((item) => item.id === setId);
    if (!set) return null;
    const key = viewDate;
    const mealType = MEAL_TYPES.some((type) => type.key === selectedMealType)
      ? selectedMealType
      : currentMealType();
    const type = MEAL_TYPES.find((item) => item.key === mealType) || MEAL_TYPES[0];
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const now = new Date();
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const ids = [];
    const skipped = [];
    set.items.forEach((item) => {
      const food = findFood(item.name);
      if (!food) {
        skipped.push(item.name);
        return;
      }
      const multiplier = Number(item.multiplier) || 1;
      const baseGrams = parsePortionGrams(food.portion);
      const scaled = scaleNutrition(food, multiplier);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      ids.push(id);
      list.push({
        id,
        name: food.name,
        emoji: food.emoji,
        baseKcal: Number(food.kcal) || 0,
        baseProtein: Number(food.protein) || 0,
        baseCarbs: Number(food.carbs) || 0,
        baseFat: Number(food.fat) || 0,
        multiplier,
        kcal: scaled.kcal,
        protein: scaled.protein,
        carbs: scaled.carbs,
        fat: scaled.fat,
        portion: formatPortionText(multiplier, food.portion, baseGrams),
        mealType: type.key,
        time
      });
    });
    if (!ids.length) {
      showToast(`套餐「${set.name}」里的食物都已不可用，未能添加`);
      return null;
    }
    state.meals[key] = list;
    saveState();
    renderDiet();
    const dayPrefix = key === dateKey() ? '' : `${shortDateLabel(key)} `;
    const skipNote = skipped.length ? `，套餐中 ${skipped.join('、')} 已不可用，已跳过` : '';
    showToast(`已添加套餐「${set.name}」${ids.length} 条到${dayPrefix}${type.name}${skipNote}`, {
      actionText: '撤销',
      onAction: () => undoMealSetMeals(key, ids)
    });
    return ids;
  }

  // 撤销本次添加：按 id 数组整批删除（与批量复制/餐单同一手法）
  function undoMealSetMeals(key, ids) {
    if (!Array.isArray(ids) || !ids.length) return;
    const idSet = new Set(ids);
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const next = list.filter((meal) => !idSet.has(meal.id));
    if (next.length === list.length) return;
    state.meals[key] = next;
    saveState();
    renderDiet();
    showToast('已撤销本次添加');
  }

  // 删除套餐：二次确认后只删套餐本身，历史饮食条目不受影响
  async function deleteMealSet(setId) {
    if (guardDemoWrite()) return;
    const sets = normalizeMealSets(state.mealSets);
    const set = sets.find((item) => item.id === setId);
    if (!set) return;
    const confirmed = await showConfirmDialog({
      title: `删除套餐「${set.name}」？`,
      message: '只删除这条套餐，之前用它记录的饮食条目不受影响。',
      confirmText: '删除',
      tone: 'danger'
    });
    if (!confirmed) return;
    state.mealSets = sets.filter((item) => item.id !== setId);
    saveState();
    renderMealSetPanel();
    showToast(`已删除套餐「${set.name}」`);
  }

  /* ------------------------------------------------------------------------
     今日推荐餐单（T-010）：按目标热量与蛋白目标自动配一日四餐。
     随机直接走 Math.random，测试用固定种子替换全局即可复现；
     生成不写库，只有「加入」按钮落盘，关闭面板零写入。
     ------------------------------------------------------------------------ */

  // 热量与蛋白的餐段分配比例（按目标值，不含运动回补）
  const MEAL_PLAN_RATIOS = {
    breakfast: { kcal: 0.25, protein: 0.25 },
    lunch: { kcal: 0.35, protein: 0.3 },
    dinner: { kcal: 0.3, protein: 0.3 },
    snack: { kcal: 0.1, protein: 0.15 }
  };
  // 总账指标：热量偏差 ≤10%、蛋白 ≥85%；重试仍不达标放宽到 15% 并在面板标注「估算方案」
  const MEAL_PLAN_STRICT_KCAL = 0.1;
  const MEAL_PLAN_LOOSE_KCAL = 0.15;
  const MEAL_PLAN_PROTEIN_RATE = 0.85;
  const MEAL_PLAN_TRIES = 20;

  /* ------------------------------------------------------------------------
     忌口过滤（T-022）：从「我的 → 记录偏好」的 dietAvoids 解析忌口关键词，
     只在今日推荐候选池剔除命中食物；不改食物库、不改搜索与手动记录。
     ------------------------------------------------------------------------ */

  const DIET_AVOID_PREFIX = /^(不能吃|不可以吃|不吃|忌口|忌吃|忌用|过敏于|忌)/;
  const DIET_AVOID_SUFFIX = /(过敏|不耐)$/;

  // 关键词归一化：去掉空白与标点，再去掉「不吃 / 过敏 / 不耐」等前后缀。
  function normalizeDietAvoidKeyword(value) {
    let text = String(value || '').trim();
    text = text.replace(/[\s\u3000、，,／/。.!！?？()（）\[\]【】]/g, '');
    text = text.replace(DIET_AVOID_PREFIX, '');
    text = text.replace(DIET_AVOID_SUFFIX, '');
    return text;
  }

  // 素食可保留的「蛋白质」类食物：蛋、奶、豆制品与蛋白粉。
  const VEGETARIAN_KEEP = new Set([
    '水煮蛋', '无糖酸奶', '豆腐', '蛋白粉', '毛豆', '鹰嘴豆', '低脂奶酪', '牛奶', '蛋白奶昔'
  ]);

  // 忌口关键词 → 食物名。test 接收归一化关键词；未命中任何规则的词走名称包含兜底。
  const DIET_AVOID_RULES = [
    {
      label: '乳糖不耐',
      test: (key) => key.includes('乳糖') || key.includes('牛奶') || key.includes('乳制品') || key === '奶',
      foods: ['牛奶', '无糖酸奶', '低脂奶酪', '蛋白奶昔']
    },
    {
      label: '鱼 / 海鲜',
      test: (key) => key.includes('鱼') || key.includes('海鲜') || key.includes('虾') || key.includes('蟹'),
      foods: ['三文鱼', '鳕鱼', '金枪鱼罐头', '虾仁', '酸菜鱼']
    },
    {
      label: '牛肉',
      test: (key) => key === '牛' || key.includes('牛肉'),
      foods: ['牛里脊', '牛肉面']
    },
    {
      label: '猪肉',
      test: (key) => key.includes('猪'),
      foods: ['瘦猪里脊', '红烧肉', '猪脚饭', '肉包子', '回锅肉']
    },
    {
      label: '素食',
      test: (key) => key.includes('素'),
      vegetarian: true
    },
    {
      label: '清真',
      test: (key) => key.includes('清真') || key.includes('穆斯林'),
      foods: ['瘦猪里脊', '红烧肉', '猪脚饭', '肉包子', '回锅肉']
    },
    {
      label: '花生过敏',
      test: (key) => key.includes('花生') || key.includes('坚果'),
      foods: ['花生酱', '杏仁', '核桃', '腰果']
    },
    {
      // 蛋类：单字「蛋」也命中（鸡蛋 / 蛋类 / 鸡蛋白 / 蛋 / 忌口蛋都涵盖）。
      // 除卡片点名的水煮蛋、蛋白奶昔、蛋白粉，另把食物库中含蛋的主食/家常菜/甜点一并剔除。
      label: '鸡蛋 / 蛋类',
      test: (key) => key.includes('蛋'),
      foods: ['水煮蛋', '蛋白粉', '蛋白奶昔', '蛋炒饭', '番茄炒蛋', '木须肉', '奶油蛋糕']
    },
    {
      label: '麸质 / 小麦',
      test: (key) => key.includes('麸质') || key.includes('小麦') || key.includes('面筋'),
      foods: ['全麦面包', '全麦卷饼', '意面', '荞麦面']
    },
    {
      label: '大豆 / 豆类',
      // 精确匹配常见说法，避免 includes('豆') 误伤「土豆」等非豆类忌口。
      test: (key) => key.includes('大豆') || key.includes('豆类') || key.includes('黄豆') || key === '豆',
      foods: ['豆腐', '无糖豆浆', '毛豆', '鹰嘴豆', '豆芽']
    },
    {
      label: '芝麻',
      test: (key) => key.includes('芝麻'),
      foods: ['黑芝麻']
    }
  ];

  function parseDietAvoidEntries(raw) {
    const text = String(raw || '').trim();
    if (!text) return [];
    return text
      .split(/[、，,／/\s]+/)
      .map((token) => token.trim())
      .filter(Boolean)
      .map((label) => ({ label, key: normalizeDietAvoidKeyword(label) }))
      .filter((entry) => entry.key);
  }

  function buildDietAvoidSet(raw, foods) {
    const entries = parseDietAvoidEntries(raw);
    const lib = Array.isArray(foods) ? foods : allFoods();
    const blocked = new Set();
    const labels = [];
    for (const entry of entries) {
      let matched = false;
      for (const rule of DIET_AVOID_RULES) {
        if (!rule.test(entry.key)) continue;
        matched = true;
        (rule.foods || []).forEach((name) => blocked.add(name));
        if (rule.vegetarian) {
          lib.forEach((food) => {
            if (food.tag === '蛋白质' && !VEGETARIAN_KEEP.has(food.name)) blocked.add(food.name);
          });
        }
      }
      if (!matched) {
        // 无法识别的关键词：退化为「食物名包含关键词就剔除」。
        lib.forEach((food) => {
          if (food.name.includes(entry.key)) blocked.add(food.name);
        });
      }
      labels.push(entry.label);
    }
    return { blocked, labels: [...new Set(labels)] };
  }

  function buildMealPlanShortage(blocked) {
    const foods = allFoods().filter((food) => !blocked.has(food.name));
    const groups = [
      { label: '蛋白质类', test: (food) => food.tag === '蛋白质', suggestion: '建议在食物库补充植物蛋白' },
      { label: '碳水类', test: (food) => food.tag === '碳水', suggestion: '建议在食物库补充主食' },
      { label: '蔬菜或水果', test: (food) => food.tag === '蔬菜' || food.tag === '水果', suggestion: '建议在食物库补充蔬菜或水果' },
      { label: '脂肪类', test: (food) => food.tag === '脂肪', suggestion: '建议在食物库补充脂肪' }
    ];
    const missing = groups.filter((group) => !foods.some(group.test));
    if (!missing.length) return '按你的忌口，当前食物库无法组成完整餐单';
    return `按你的忌口，${missing.map((group) => group.label).join('、')}不足，${missing[0].suggestion}`;
  }

  let mealPlanState = null;
  let mealPlanEscHandler = null;
  let mealPlanCloseTimer = null;
  // T-053：餐单面板视图状态——日/周 tab、一周 7 天方案、采购清单（勾选仅内存）
  let mealPlanView = 'day';
  let mealPlanWeek = null;
  let mealPlanShopping = null;

  function mealPlanRandomPick(pool, rng) {
    return pool[Math.floor(rng() * pool.length)];
  }

  // 蛋白类抽取：蛋白高、脂肪低的权重更大，保证全天蛋白够得着目标
  function mealPlanPickProtein(pool, rng) {
    const weights = pool.map((food) => Math.max(0.2, (Number(food.protein) || 0) - (Number(food.fat) || 0)));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    let roll = rng() * total;
    for (let i = 0; i < pool.length; i += 1) {
      roll -= weights[i];
      if (roll <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  // 按四类结构拼一版方案；主餐凑不齐类时返回 null（视为无法生成）。
  // 主餐固定「蛋白质 / 碳水 / 蔬菜或水果 / 脂肪」各 1 项，加餐 1-2 项；全天同一食物最多出现 1 次。
  function buildMealPlanOnce(target, proteinGoal, rng, blockedFoods) {
    const blocked = blockedFoods instanceof Set ? blockedFoods : new Set();
    const foods = allFoods().filter((food) => !blocked.has(food.name));
    const pools = {
      protein: foods.filter((food) => food.tag === '蛋白质'),
      carb: foods.filter((food) => food.tag === '碳水'),
      veg: foods.filter((food) => food.tag === '蔬菜' || food.tag === '水果'),
      fat: foods.filter((food) => food.tag === '脂肪')
    };
    const used = new Set();
    const meals = [];
    for (const type of MEAL_TYPES) {
      const ratio = MEAL_PLAN_RATIOS[type.key];
      const items = [];
      if (type.key !== 'snack') {
        const groups = [
          { pool: pools.protein.filter((food) => !used.has(food.name)), pick: mealPlanPickProtein },
          { pool: pools.carb.filter((food) => !used.has(food.name)), pick: mealPlanRandomPick },
          { pool: pools.veg.filter((food) => !used.has(food.name)), pick: mealPlanRandomPick },
          { pool: pools.fat.filter((food) => !used.has(food.name)), pick: mealPlanRandomPick }
        ];
        for (const group of groups) {
          if (!group.pool.length) return null;
          const food = group.pick(group.pool, rng);
          used.add(food.name);
          items.push(food);
        }
      } else {
        // 加餐固定 2 项（验收「每段 2–4 项」）：第一项限在餐段预算 7 成内给第二项留空间，
        // 第二项只要求不与全天重复，热量偏差由总账重试兜底
        const snackPool = [...pools.veg, ...pools.fat, ...pools.protein]
          .filter((food) => !used.has(food.name));
        const snackBudget = target * ratio.kcal;
        const firstPool = snackPool.filter((food) => (Number(food.kcal) || 0) <= snackBudget * 0.7);
        if (!firstPool.length || snackPool.length < 2) return null;
        const first = mealPlanRandomPick(firstPool, rng);
        used.add(first.name);
        items.push(first);
        const secondPool = snackPool.filter((food) => food.name !== first.name);
        const second = mealPlanRandomPick(secondPool, rng);
        used.add(second.name);
        items.push(second);
      }
      meals.push({ key: type.key, items });
    }
    const totals = meals.reduce((acc, meal) => {
      meal.items.forEach((food) => {
        acc.kcal += Number(food.kcal) || 0;
        acc.protein += Number(food.protein) || 0;
        acc.carbs += Number(food.carbs) || 0;
        acc.fat += Number(food.fat) || 0;
      });
      return acc;
    }, { kcal: 0, protein: 0, carbs: 0, fat: 0 });
    return {
      meals,
      kcal: Math.round(totals.kcal),
      protein: Math.round(totals.protein * 10) / 10,
      carbs: Math.round(totals.carbs * 10) / 10,
      fat: Math.round(totals.fat * 10) / 10
    };
  }

  // 评分：蛋白缺口权重更高，其次热量偏差；分低者优先
  function mealPlanScore(plan, target, proteinGoal) {
    const kcalDev = Math.abs(plan.kcal - target) / target;
    const proteinFloor = proteinGoal * MEAL_PLAN_PROTEIN_RATE;
    const proteinGap = Math.max(0, proteinFloor - plan.protein) / proteinFloor;
    return kcalDev + proteinGap * 2;
  }

  // 先算总账，不达标重抽（最多 20 次）取最优；loose=true 时面板标注「估算方案」
  function generateMealPlan() {
    const target = Number(state.target) || 0;
    const metrics = computeMetrics(state.profile);
    const proteinGoal = metrics ? metrics.protein : 0;
    if (!(target > 0) || !(proteinGoal > 0)) return null;
    // 忌口为空时返回空集合，候选池与改动前完全一致。
    const avoid = buildDietAvoidSet(state.settings && state.settings.dietAvoids);
    let best = null;
    let bestScore = Infinity;
    for (let attempt = 0; attempt < MEAL_PLAN_TRIES; attempt += 1) {
      const plan = buildMealPlanOnce(target, proteinGoal, Math.random, avoid.blocked);
      if (!plan) {
        // 忌口导致某类候选被剔空时给可操作提示；否则保持原「无法组成餐单」行为。
        if (avoid.blocked.size) {
          return { shortage: buildMealPlanShortage(avoid.blocked), avoidLabels: avoid.labels };
        }
        return null; // 类结构凑不出，重试也无意义
      }
      const score = mealPlanScore(plan, target, proteinGoal);
      const kcalDev = Math.abs(plan.kcal - target) / target;
      if (score < bestScore) {
        best = plan;
        bestScore = score;
      }
      if (kcalDev <= MEAL_PLAN_STRICT_KCAL
        && plan.protein >= proteinGoal * MEAL_PLAN_PROTEIN_RATE) {
        best = plan;
        break;
      }
    }
    if (!best) return null;
    const kcalDev = Math.abs(best.kcal - target) / target;
    const proteinOk = best.protein >= proteinGoal * MEAL_PLAN_PROTEIN_RATE;
    return {
      plan: best,
      target,
      proteinGoal,
      loose: !(kcalDev <= MEAL_PLAN_STRICT_KCAL && proteinOk),
      avoidLabels: avoid.labels
    };
  }

  // 换一换的方案签名：按食物名多重集合比较，忽略顺序
  function mealPlanFoodSignature(plan) {
    return plan.meals
      .flatMap((meal) => meal.items.map((food) => food.name))
      .sort()
      .join('|');
  }

  // 采购清单（T-053）：把一份或多份方案的食物按名称合并、累加份量，按食物库顺序排序
  function buildMealPlanShoppingList(plans) {
    const orderMap = new Map();
    allFoods().forEach((food, index) => {
      if (!orderMap.has(food.name)) orderMap.set(food.name, index);
    });
    const merged = new Map();
    (plans || []).forEach((entry) => {
      const plan = entry && entry.plan;
      if (!plan) return;
      plan.meals.forEach((meal) => {
        meal.items.forEach((food) => {
          if (!merged.has(food.name)) {
            merged.set(food.name, { name: food.name, emoji: food.emoji || '🍽️', count: 0 });
          }
          merged.get(food.name).count += 1;
        });
      });
    });
    return [...merged.values()].sort((a, b) => {
      const ai = orderMap.has(a.name) ? orderMap.get(a.name) : Infinity;
      const bi = orderMap.has(b.name) ? orderMap.get(b.name) : Infinity;
      return ai - bi;
    });
  }

  // 一周 7 天方案：首次进入一周 tab 时生成，之后复用；第 1 天与「今天」共用同一份方案
  function ensureMealPlanWeek() {
    if (Array.isArray(mealPlanWeek) && mealPlanWeek.length === 7) return mealPlanWeek;
    const week = [];
    for (let i = 0; i < 7; i += 1) {
      if (i === 0 && mealPlanState && !mealPlanState.shortage) {
        week.push(mealPlanState);
      } else {
        week.push(generateMealPlan());
      }
    }
    mealPlanWeek = week;
    return week;
  }

  function mealPlanWeekDateLabel(index) {
    const date = new Date();
    date.setDate(date.getDate() + index);
    return `${date.getMonth() + 1}/${date.getDate()}`;
  }

  function renderMealPlanHead(subtitle, showLoose) {
    return `
      <div class="mealplan-head">
        <div class="mealplan-title" id="mealPlanTitle">
          <strong>今日推荐</strong>
          <small>${escapeHtml(subtitle)}</small>
        </div>
        ${showLoose ? '<span class="pill pill-amber">估算方案</span>' : ''}
        <button class="mealplan-close" type="button" data-mealplan-close aria-label="关闭今日推荐">×</button>
      </div>`;
  }

  function buildDayPlanBody(result) {
    if (!result) {
      return `
        <div class="mealplan-empty">当前食物库无法组成完整餐单</div>
        <div class="confirm-actions">
          <button class="btn btn-ghost" type="button" data-mealplan-close>关闭</button>
        </div>`;
    }
    // 忌口把某类候选剔空：不生成残缺方案，只给可操作提示（T-022）。
    if (result.shortage) {
      const labels = result.avoidLabels || [];
      return `
        <div class="mealplan-summary">
          ${labels.length ? `<div class="mealplan-summary-row"><b>已避开：${escapeHtml(labels.join('、'))}</b></div>` : ''}
          <div class="mealplan-summary-row">
            <span>提示</span>
            <b>${escapeHtml(result.shortage)}</b>
          </div>
        </div>`;
    }
    const plan = result.plan;
    return `
      <div class="mealplan-summary">
        ${(result.avoidLabels || []).length ? `<div class="mealplan-summary-row"><b>已避开：${escapeHtml(result.avoidLabels.join('、'))}</b></div>` : ''}
        <div class="mealplan-summary-row">
          <span>目标</span>
          <b>${formatNumber(result.target)} kcal · 蛋白 ${formatGrams(result.proteinGoal)} g</b>
        </div>
        <div class="mealplan-summary-row">
          <span>方案合计</span>
          <b>${formatNumber(plan.kcal)} kcal · 蛋白 ${formatGrams(plan.protein)} g · 碳水 ${formatGrams(plan.carbs)} g · 脂肪 ${formatGrams(plan.fat)} g</b>
        </div>
      </div>
      ${MEAL_TYPES.map((type) => {
        const section = plan.meals.find((meal) => meal.key === type.key) || { items: [] };
        const kcal = section.items.reduce((sum, food) => sum + (Number(food.kcal) || 0), 0);
        return `
        <section class="mealplan-section">
          <div class="mealplan-section-head">
            <span class="mealplan-section-name">${type.emoji} ${type.name}</span>
            <small>${formatNumber(kcal)} kcal</small>
            <button class="mealplan-add-one" type="button" data-mealplan-add="${type.key}">只加入这一餐</button>
          </div>
          <ul class="mealplan-items">
            ${section.items.map((food) => `
              <li>
                <span class="mealplan-item-emoji" aria-hidden="true">${escapeHtml(food.emoji || '🍽️')}</span>
                <strong>${escapeHtml(food.name)}</strong>
                <small>${escapeHtml(food.portion || '1 份')}</small>
                <b>${formatNumber(food.kcal)}<i>kcal</i></b>
              </li>`).join('')}
          </ul>
        </section>`;
      }).join('')}
      <div class="confirm-actions">
        <button class="btn btn-ghost" type="button" data-mealplan-shopping>生成采购清单</button>
        <button class="btn btn-ghost" type="button" data-mealplan-reroll>换一换</button>
        <button class="btn btn-primary" type="button" data-mealplan-add-all>全部加入今日</button>
      </div>`;
  }

  function buildWeekPlanBody() {
    const week = ensureMealPlanWeek();
    const usable = week.filter((entry) => entry && entry.plan).length;
    if (!usable) {
      return `
        <div class="mealplan-empty">当前食物库无法组成一周餐单</div>
        <div class="confirm-actions">
          <button class="btn btn-ghost" type="button" data-mealplan-close>关闭</button>
        </div>`;
    }
    const days = week.map((entry, index) => {
      const dayLabel = index === 0 ? '今天' : (index === 1 ? '明天' : `第 ${index + 1} 天`);
      const date = mealPlanWeekDateLabel(index);
      if (!entry || !entry.plan) {
        const reason = entry && entry.shortage ? entry.shortage : '无法组成完整餐单';
        return `
          <section class="mealplan-week-day">
            <div class="mealplan-week-day-head">
              <b>${dayLabel}</b>
              <small>${date}</small>
            </div>
            <p class="mealplan-week-empty">${escapeHtml(reason)}</p>
          </section>`;
      }
      const plan = entry.plan;
      const mealsHtml = MEAL_TYPES.map((type) => {
        const section = plan.meals.find((meal) => meal.key === type.key) || { items: [] };
        return `<li><span class="mealplan-week-meal-name">${type.emoji} ${type.name}</span><em>${section.items.map((food) => escapeHtml(food.name)).join('、')}</em></li>`;
      }).join('');
      return `
        <section class="mealplan-week-day">
          <div class="mealplan-week-day-head">
            <b>${dayLabel}</b>
            <small>${date} · ${formatNumber(plan.kcal)} kcal</small>
            <button class="mealplan-week-btn" type="button" data-mealplan-week-reroll="${index}">换一换</button>
            ${index === 0 ? `<button class="mealplan-week-btn mealplan-week-addbtn" type="button" data-mealplan-week-add="0">加入今天</button>` : ''}
          </div>
          <ul class="mealplan-week-meals">${mealsHtml}</ul>
        </section>`;
    }).join('');
    return `
      <p class="mealplan-week-hint">每天方案可单独「换一换」，仅第 1 天（今天）可加入记录；暂不支持一键全部加入。</p>
      <div class="mealplan-week-list">${days}</div>
      <div class="confirm-actions">
        <button class="btn btn-ghost" type="button" data-mealplan-shopping>生成采购清单</button>
        <button class="btn btn-ghost" type="button" data-mealplan-view="day">返回今天</button>
      </div>`;
  }

  function buildShoppingHtml() {
    const shop = mealPlanShopping || { source: 'day', items: [], checked: new Set() };
    const items = shop.items || [];
    const rows = items.length
      ? items.map((item, index) => `
          <li class="shopping-item${shop.checked.has(item.name) ? ' is-checked' : ''}" data-shopping-index="${index}">
            <span class="shopping-check" aria-hidden="true">${shop.checked.has(item.name) ? '✓' : ''}</span>
            <span class="shopping-item-emoji" aria-hidden="true">${escapeHtml(item.emoji || '🍽️')}</span>
            <span class="shopping-item-name">${escapeHtml(item.name)}</span>
            <span class="shopping-item-count">×${item.count} 份</span>
          </li>`).join('')
      : '<li class="shopping-empty">清单为空</li>';
    return `
      <div class="mealplan-head">
        <div class="mealplan-title">
          <strong>采购清单</strong>
          <small>${shop.source === 'week' ? '一周' : '今天'} · 共 ${items.length} 项</small>
        </div>
        <button class="mealplan-back" type="button" data-mealplan-shopping-back aria-label="返回餐单">返回</button>
      </div>
      <ul class="shopping-list">${rows}</ul>
      <div class="confirm-actions">
        <button class="btn btn-ghost" type="button" data-mealplan-shopping-back>返回餐单</button>
        <button class="btn btn-primary" type="button" data-shopping-copy>复制清单文本</button>
      </div>`;
  }

  function renderMealPlanPanel(result) {
    if (result) mealPlanState = result;
    const overlay = $('#mealPlanOverlay');
    const dialog = overlay && overlay.querySelector('.mealplan-dialog');
    if (!dialog) return;
    if (mealPlanShopping) {
      dialog.innerHTML = buildShoppingHtml();
      return;
    }
    const tabs = `
      <div class="mealplan-tabs">
        <button class="mealplan-tab${mealPlanView === 'day' ? ' is-active' : ''}" type="button" data-mealplan-view="day">今天</button>
        <button class="mealplan-tab${mealPlanView === 'week' ? ' is-active' : ''}" type="button" data-mealplan-view="week">一周</button>
      </div>`;
    let subtitle = '按你的目标自动搭配 · 份量统一 1 份';
    let showLoose = false;
    if (mealPlanView === 'week') {
      subtitle = '未来 7 天，每天可单独换一换';
    } else if (!mealPlanState) {
      subtitle = '当前食物库无法组成完整餐单';
    } else if (mealPlanState.shortage) {
      subtitle = '按你的忌口，无法组成完整餐单';
    } else {
      showLoose = !!mealPlanState.loose;
    }
    dialog.innerHTML = `${renderMealPlanHead(subtitle, showLoose)}${tabs}${mealPlanView === 'week' ? buildWeekPlanBody() : buildDayPlanBody(mealPlanState)}`;
  }

  function switchMealPlanView(view) {
    if (view === 'week') {
      ensureMealPlanWeek();
      if (mealPlanWeek && mealPlanWeek[0] && !mealPlanWeek[0].shortage) mealPlanState = mealPlanWeek[0];
    }
    mealPlanView = view === 'week' ? 'week' : 'day';
    mealPlanShopping = null;
    renderMealPlanPanel();
  }

  function openMealPlanShopping() {
    let source = 'day';
    let plans;
    if (mealPlanView === 'week') {
      const week = ensureMealPlanWeek();
      plans = week.filter((entry) => entry && entry.plan);
      source = 'week';
    } else {
      if (!mealPlanState || !mealPlanState.plan) {
        showToast('当前没有可用方案');
        return;
      }
      plans = [mealPlanState];
    }
    mealPlanShopping = {
      source,
      items: buildMealPlanShoppingList(plans),
      checked: new Set()
    };
    renderMealPlanPanel();
  }

  function rerollMealPlanWeekDay(index) {
    if (!Array.isArray(mealPlanWeek) || index < 0 || index >= mealPlanWeek.length) return;
    const current = mealPlanWeek[index];
    const before = current && current.plan ? mealPlanFoodSignature(current.plan) : null;
    for (let attempt = 0; attempt < MEAL_PLAN_TRIES; attempt += 1) {
      const next = generateMealPlan();
      if (!next) {
        showToast('当前食物库无法组成完整餐单');
        return;
      }
      if (!next.plan || !before || mealPlanFoodSignature(next.plan) !== before) {
        mealPlanWeek[index] = next;
        if (index === 0) mealPlanState = next;
        renderMealPlanPanel();
        return;
      }
    }
    showToast('食物库组合有限，换不出不同方案');
  }

  function mealPlanShoppingText() {
    return ((mealPlanShopping && mealPlanShopping.items) || [])
      .map((item) => `- ${item.name} ×${item.count}`)
      .join('\n');
  }

  function copyMealPlanShopping() {
    if (!mealPlanShopping) return;
    const list = mealPlanShopping.items || [];
    if (!list.length) {
      showToast('采购清单为空');
      return;
    }
    const text = mealPlanShoppingText();
    const done = () => showToast(`已复制 ${list.length} 项采购清单`);
    const fallback = () => {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.top = '-9999px';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(area);
        if (ok) done();
        else showToast('复制失败，请手动选择文本');
      } catch (error) {
        showToast('复制失败，请手动选择文本');
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(fallback);
    } else {
      fallback();
    }
  }

  function showMealPlanOverlay() {
    const overlay = $('#mealPlanOverlay');
    if (!overlay) return;
    if (mealPlanCloseTimer) {
      clearTimeout(mealPlanCloseTimer);
      mealPlanCloseTimer = null;
    }
    overlay.hidden = false;
    document.body.classList.add('modal-open');
    mealPlanEscHandler = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeMealPlanPanel();
      }
    };
    document.addEventListener('keydown', mealPlanEscHandler);
    requestAnimationFrame(() => overlay.classList.add('show'));
  }

  // 关闭面板：不写入任何记录；未加入的方案只在内存里，随面板一起丢弃
  function closeMealPlanPanel() {
    const overlay = $('#mealPlanOverlay');
    if (!overlay) return;
    mealPlanState = null;
    mealPlanView = 'day';
    mealPlanWeek = null;
    mealPlanShopping = null;
    overlay.classList.remove('show');
    if (mealPlanEscHandler) {
      document.removeEventListener('keydown', mealPlanEscHandler);
      mealPlanEscHandler = null;
    }
    document.body.classList.remove('modal-open');
    if (mealPlanCloseTimer) clearTimeout(mealPlanCloseTimer);
    mealPlanCloseTimer = setTimeout(() => { overlay.hidden = true; }, 180);
  }

  function openMealPlanPanel() {
    if (guardDemoWrite()) return;
    if (viewDate !== dateKey()) {
      showToast('今日推荐仅在查看今天时可用');
      return;
    }
    if (!allFoods().length) {
      showToast('食物库为空，无法生成');
      return;
    }
    const result = generateMealPlan();
    if (!result) {
      showToast('当前食物库无法组成完整餐单');
      return;
    }
    // 忌口导致缺类时也打开面板，由面板给出具体提示，不生成残缺方案。
    mealPlanState = result;
    mealPlanView = 'day';
    mealPlanWeek = null;
    mealPlanShopping = null;
    renderMealPlanPanel(result);
    showMealPlanOverlay();
  }

  function rerollMealPlan() {
    if (!mealPlanState || mealPlanState.shortage) return;
    const before = mealPlanFoodSignature(mealPlanState.plan);
    for (let attempt = 0; attempt < MEAL_PLAN_TRIES; attempt += 1) {
      const next = generateMealPlan();
      if (!next) {
        showToast('当前食物库无法组成完整餐单');
        return;
      }
      if (mealPlanFoodSignature(next.plan) !== before) {
        mealPlanState = next;
        if (Array.isArray(mealPlanWeek) && mealPlanWeek.length === 7) mealPlanWeek[0] = next;
        renderMealPlanPanel(next);
        return;
      }
    }
    showToast('食物库组合有限，换不出不同方案');
  }

  // 把方案（或其中一个餐段）写入今天；追加不覆盖，返回写入的 id 数组。
  // 口径与批量复制一致：不写 foodUsage，避免污染常吃排序。
  function applyMealPlan(result, typeKey = null) {
    if (!result || !result.plan) return null;
    if (guardDemoWrite()) return null;
    if (viewDate !== dateKey()) {
      showToast('今日推荐仅在查看今天时可用');
      return null;
    }
    const key = dateKey();
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const now = new Date();
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const ids = [];
    const sections = typeKey
      ? result.plan.meals.filter((meal) => meal.key === typeKey)
      : result.plan.meals;
    sections.forEach((meal) => {
      meal.items.forEach((food) => {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        ids.push(id);
        list.push({
          id,
          name: food.name,
          emoji: food.emoji,
          kcal: Math.round(Number(food.kcal) || 0),
          protein: Math.round((Number(food.protein) || 0) * 10) / 10,
          carbs: Math.round((Number(food.carbs) || 0) * 10) / 10,
          fat: Math.round((Number(food.fat) || 0) * 10) / 10,
          portion: food.portion || '1 份',
          mealType: meal.key,
          time
        });
      });
    });
    if (!ids.length) return null;
    state.meals[key] = list;
    saveState();
    renderDiet();
    return ids;
  }

  // 撤销本次加入：按 id 数组整批删除（与批量复制同一手法，文案区分场景）
  function undoPlanMeals(key, ids) {
    if (!Array.isArray(ids) || !ids.length) return;
    const idSet = new Set(ids);
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const next = list.filter((meal) => !idSet.has(meal.id));
    if (next.length === list.length) return;
    state.meals[key] = next;
    saveState();
    renderDiet();
    showToast('已撤销本次加入');
  }

  function addMealPlanSection(typeKey) {
    if (!mealPlanState) return;
    const ids = applyMealPlan(mealPlanState, typeKey);
    if (!ids || !ids.length) return;
    const type = MEAL_TYPES.find((item) => item.key === typeKey);
    closeMealPlanPanel();
    showToast(`已加入 ${ids.length} 条${type ? type.name : ''}记录`, {
      actionText: '撤销',
      onAction: () => undoPlanMeals(dateKey(), ids)
    });
  }

  function addMealPlanAll() {
    if (!mealPlanState) return;
    const ids = applyMealPlan(mealPlanState, null);
    if (!ids || !ids.length) return;
    closeMealPlanPanel();
    showToast(`已加入 ${ids.length} 条记录`, {
      actionText: '撤销',
      onAction: () => undoPlanMeals(dateKey(), ids)
    });
  }

  /* ------------------------------------------------------------------------
     估算一顿（T-016）：外卖 / 快餐 / 火锅 / 烧烤 / 聚餐 / 自助。
     数据全部内置，不联网、不写 FOODS、不进常吃/最近/收藏统计；
     写入记录带 estimate: true，清单显示「估算」标记。
     每道菜：name / emoji / unit / kcalLow / kcalHigh / protein / carbs / fat（按 1 份）；
     低/高值围绕中位值上下浮动（约 ±15%），跨度在 ±25% 内。
     ------------------------------------------------------------------------ */

  const ESTIMATE_SCENES = {
    takeout: {
      label: '外卖',
      items: [
        { name: '黄焖鸡米饭', emoji: '🍗', unit: '1 份', kcalLow: 510, kcalHigh: 690, protein: 32, carbs: 65, fat: 22 },
        { name: '麻辣香锅', emoji: '🌶️', unit: '1 份', kcalLow: 595, kcalHigh: 805, protein: 28, carbs: 55, fat: 36 },
        { name: '螺蛳粉', emoji: '🍜', unit: '1 碗', kcalLow: 558, kcalHigh: 722, protein: 21, carbs: 88, fat: 22 },
        { name: '炸鸡桶', emoji: '🍗', unit: '1 份', kcalLow: 408, kcalHigh: 552, protein: 26, carbs: 20, fat: 32 },
        { name: '麻辣烫', emoji: '🍲', unit: '1 碗', kcalLow: 537, kcalHigh: 663, protein: 31, carbs: 50, fat: 30 },
        { name: '黄焖排骨饭', emoji: '🍖', unit: '1 份', kcalLow: 553, kcalHigh: 747, protein: 28, carbs: 62, fat: 30 },
        { name: '卤肉饭', emoji: '🍚', unit: '1 份', kcalLow: 442, kcalHigh: 598, protein: 20, carbs: 65, fat: 20 },
        { name: '酸菜鱼米饭', emoji: '🐟', unit: '1 份', kcalLow: 493, kcalHigh: 667, protein: 34, carbs: 58, fat: 20 },
        { name: '奶茶（大杯）', emoji: '🥤', unit: '1 杯', kcalLow: 357, kcalHigh: 483, protein: 6, carbs: 70, fat: 12 }
      ]
    },
    fastfood: {
      label: '快餐',
      items: [
        { name: '汉堡套餐', emoji: '🍔', unit: '1 份', kcalLow: 638, kcalHigh: 862, protein: 28, carbs: 90, fat: 30 },
        { name: '炸鸡腿堡', emoji: '🍔', unit: '1 个', kcalLow: 425, kcalHigh: 575, protein: 24, carbs: 45, fat: 24 },
        { name: '薯条（中份）', emoji: '🍟', unit: '1 份', kcalLow: 272, kcalHigh: 368, protein: 4, carbs: 42, fat: 15 },
        { name: '可乐（中杯）', emoji: '🥤', unit: '1 杯', kcalLow: 153, kcalHigh: 207, protein: 0, carbs: 45, fat: 0 },
        { name: '鸡肉卷', emoji: '🌯', unit: '1 个', kcalLow: 323, kcalHigh: 437, protein: 18, carbs: 40, fat: 15 },
        { name: '鸡块（6 块）', emoji: '🍗', unit: '1 份', kcalLow: 238, kcalHigh: 322, protein: 15, carbs: 18, fat: 16 },
        { name: '牛肉汉堡', emoji: '🍔', unit: '1 个', kcalLow: 442, kcalHigh: 598, protein: 26, carbs: 48, fat: 24 },
        { name: '鸡米花（中份）', emoji: '🍗', unit: '1 份', kcalLow: 298, kcalHigh: 402, protein: 18, carbs: 25, fat: 20 },
        { name: '蛋挞', emoji: '🥧', unit: '1 个', kcalLow: 170, kcalHigh: 230, protein: 4, carbs: 22, fat: 11 }
      ]
    },
    hotpot: {
      label: '火锅',
      items: [
        { name: '麻辣锅底（一人份）', emoji: '🌶️', unit: '1 份', kcalLow: 298, kcalHigh: 402, protein: 6, carbs: 10, fat: 33 },
        { name: '毛肚', emoji: '🍢', unit: '1 盘', kcalLow: 102, kcalHigh: 138, protein: 18, carbs: 3, fat: 4 },
        { name: '肥牛卷', emoji: '🥩', unit: '1 盘', kcalLow: 255, kcalHigh: 345, protein: 20, carbs: 2, fat: 24 },
        { name: '虾滑', emoji: '🦐', unit: '1 份', kcalLow: 153, kcalHigh: 207, protein: 18, carbs: 8, fat: 8 },
        { name: '鸭血', emoji: '🍢', unit: '1 盘', kcalLow: 77, kcalHigh: 103, protein: 12, carbs: 2, fat: 3 },
        { name: '宽粉', emoji: '🍜', unit: '1 份', kcalLow: 187, kcalHigh: 253, protein: 2, carbs: 48, fat: 1 },
        { name: '菌菇拼盘', emoji: '🍄', unit: '1 盘', kcalLow: 85, kcalHigh: 115, protein: 4, carbs: 16, fat: 2 },
        { name: '麻酱蘸料', emoji: '🥣', unit: '1 碗', kcalLow: 204, kcalHigh: 276, protein: 5, carbs: 8, fat: 22 },
        { name: '肥羊卷', emoji: '🥩', unit: '1 盘', kcalLow: 272, kcalHigh: 368, protein: 19, carbs: 2, fat: 26 }
      ]
    },
    bbq: {
      label: '烧烤',
      items: [
        { name: '羊肉串（5 串）', emoji: '🍢', unit: '1 份', kcalLow: 255, kcalHigh: 345, protein: 25, carbs: 3, fat: 21 },
        { name: '烤鸡翅（3 个）', emoji: '🍗', unit: '1 份', kcalLow: 221, kcalHigh: 299, protein: 21, carbs: 2, fat: 18 },
        { name: '烤茄子', emoji: '🍆', unit: '1 份', kcalLow: 187, kcalHigh: 253, protein: 4, carbs: 18, fat: 15 },
        { name: '烤韭菜', emoji: '🌿', unit: '1 份', kcalLow: 77, kcalHigh: 103, protein: 5, carbs: 8, fat: 5 },
        { name: '烤生蚝（3 个）', emoji: '🦪', unit: '1 份', kcalLow: 128, kcalHigh: 172, protein: 14, carbs: 4, fat: 8 },
        { name: '烤玉米', emoji: '🌽', unit: '1 根', kcalLow: 153, kcalHigh: 207, protein: 4, carbs: 34, fat: 3 },
        { name: '烤鱼（半条）', emoji: '🐟', unit: '1 份', kcalLow: 357, kcalHigh: 483, protein: 40, carbs: 6, fat: 26 },
        { name: '烤五花肉', emoji: '🥓', unit: '1 份', kcalLow: 323, kcalHigh: 437, protein: 18, carbs: 2, fat: 33 },
        { name: '烤馒头片（4 片）', emoji: '🍞', unit: '1 份', kcalLow: 170, kcalHigh: 230, protein: 6, carbs: 30, fat: 6 }
      ]
    },
    gathering: {
      label: '聚餐',
      items: [
        { name: '红烧肉', emoji: '🥩', unit: '1 份', kcalLow: 403, kcalHigh: 517, protein: 18, carbs: 10, fat: 39 },
        { name: '糖醋里脊', emoji: '🍖', unit: '1 份', kcalLow: 281, kcalHigh: 379, protein: 18, carbs: 28, fat: 16 },
        { name: '清蒸鱼', emoji: '🐟', unit: '1 份', kcalLow: 187, kcalHigh: 253, protein: 30, carbs: 2, fat: 10 },
        { name: '宫保鸡丁', emoji: '🍗', unit: '1 份', kcalLow: 298, kcalHigh: 382, protein: 24, carbs: 15, fat: 21 },
        { name: '干煸豆角', emoji: '🥬', unit: '1 份', kcalLow: 223, kcalHigh: 277, protein: 7, carbs: 17, fat: 17 },
        { name: '米饭（1 碗）', emoji: '🍚', unit: '1 碗', kcalLow: 196, kcalHigh: 264, protein: 5, carbs: 50, fat: 1 },
        { name: '酸辣汤', emoji: '🥣', unit: '1 碗', kcalLow: 85, kcalHigh: 115, protein: 5, carbs: 10, fat: 4 },
        { name: '水煮牛肉', emoji: '🌶️', unit: '1 份', kcalLow: 357, kcalHigh: 483, protein: 30, carbs: 12, fat: 28 },
        { name: '蒜蓉西兰花', emoji: '🥦', unit: '1 份', kcalLow: 77, kcalHigh: 103, protein: 5, carbs: 7, fat: 5 }
      ]
    },
    buffet: {
      label: '自助',
      items: [
        { name: '自助餐一盘（综合）', emoji: '🍽️', unit: '1 盘', kcalLow: 595, kcalHigh: 805, protein: 35, carbs: 60, fat: 33 },
        { name: '烤肉拼盘', emoji: '🥩', unit: '1 盘', kcalLow: 408, kcalHigh: 552, protein: 35, carbs: 5, fat: 36 },
        { name: '生鱼片', emoji: '🐟', unit: '1 盘', kcalLow: 153, kcalHigh: 207, protein: 28, carbs: 6, fat: 4 },
        { name: '披萨（2 块）', emoji: '🍕', unit: '1 份', kcalLow: 425, kcalHigh: 575, protein: 20, carbs: 55, fat: 22 },
        { name: '意面', emoji: '🍝', unit: '1 份', kcalLow: 357, kcalHigh: 483, protein: 14, carbs: 70, fat: 10 },
        { name: '甜品蛋糕', emoji: '🍰', unit: '1 块', kcalLow: 272, kcalHigh: 368, protein: 4, carbs: 40, fat: 15 },
        { name: '冰淇淋（2 球）', emoji: '🍦', unit: '1 份', kcalLow: 204, kcalHigh: 276, protein: 4, carbs: 28, fat: 12 },
        { name: '水果拼盘', emoji: '🍉', unit: '1 盘', kcalLow: 102, kcalHigh: 138, protein: 2, carbs: 28, fat: 1 },
        { name: '蔬菜沙拉', emoji: '🥗', unit: '1 碗', kcalLow: 128, kcalHigh: 172, protein: 6, carbs: 12, fat: 8 }
      ]
    }
  };

  const ESTIMATE_PORTIONS = [0.5, 1, 1.5, 2];

  let estimateState = null;
  let estimateEscHandler = null;
  let estimateCloseTimer = null;

  function estimateScene(key) {
    return ESTIMATE_SCENES[key] || ESTIMATE_SCENES.takeout;
  }

  // 中位热量：区间低高值的中间点，四舍五入到个位；面板与写入共用这一口径
  function estimateMidKcal(item) {
    return Math.round((Number(item.kcalLow) + Number(item.kcalHigh)) / 2);
  }

  // unit 形如「1 份」「1 碗」，份量文案里去掉前面的「1」
  function estimateUnitText(item) {
    return String(item.unit || '1 份').replace(/^1\s*/, '') || '份';
  }

  function estimateRound1(value) {
    return Math.round((Number(value) || 0) * 10) / 10;
  }

  // 选中菜品 × 份量的合计。热量逐项取整后求和（与写入的每条记录同值），
  // 保证「记录热量之和 = 面板中位热量」，不会出现取整误差累积。
  function estimateTotals() {
    const scene = estimateScene(estimateState.scene);
    const total = { count: 0, low: 0, mid: 0, high: 0, protein: 0, carbs: 0, fat: 0 };
    scene.items.forEach((item) => {
      const portion = Number(estimateState.selected[item.name]) || 0;
      if (!(portion > 0)) return;
      total.count += 1;
      total.low += Math.round(Number(item.kcalLow) * portion);
      total.mid += Math.round(estimateMidKcal(item) * portion);
      total.high += Math.round(Number(item.kcalHigh) * portion);
      total.protein += estimateRound1(Number(item.protein) * portion);
      total.carbs += estimateRound1(Number(item.carbs) * portion);
      total.fat += estimateRound1(Number(item.fat) * portion);
    });
    total.protein = estimateRound1(total.protein);
    total.carbs = estimateRound1(total.carbs);
    total.fat = estimateRound1(total.fat);
    return total;
  }

  function renderEstimatePanel() {
    const overlay = $('#estimateOverlay');
    const dialog = overlay && overlay.querySelector('.estimate-dialog');
    if (!dialog || !estimateState) return;
    const scene = estimateScene(estimateState.scene);
    const selected = estimateState.selected;
    const totals = estimateTotals();
    const scrollTop = dialog.scrollTop;
    const scenesHtml = Object.keys(ESTIMATE_SCENES).map((key) => `
      <button class="chip${key === estimateState.scene ? ' active' : ''}" type="button"
        data-estimate-scene="${key}">${ESTIMATE_SCENES[key].label}</button>`).join('');
    const itemsHtml = scene.items.map((item) => {
      const portion = Number(selected[item.name]) || 0;
      const on = portion > 0;
      const name = escapeHtml(item.name);
      return `
        <div class="estimate-item${on ? ' is-selected' : ''}">
          <button class="estimate-item-main" type="button" data-estimate-toggle="${name}"
            aria-pressed="${on}" aria-label="${on ? '取消选择' : '选择'}${name}">
            <span class="estimate-emoji" aria-hidden="true">${escapeHtml(item.emoji || '🍽️')}</span>
            <span class="estimate-item-info">
              <strong>${name}</strong>
              <small>约 ${formatNumber(estimateMidKcal(item))} kcal · ${escapeHtml(item.unit || '1 份')}</small>
            </span>
            <span class="estimate-check" aria-hidden="true">${on ? '✓' : ''}</span>
          </button>
          <div class="estimate-portions" role="group" aria-label="${name}份量">
            ${ESTIMATE_PORTIONS.map((value) => `
              <button class="estimate-portion${on && portion === value ? ' active' : ''}" type="button"
                data-estimate-portion="${name}" data-portion="${value}"
                aria-pressed="${on && portion === value}">${formatMultiplier(value)}</button>`).join('')}
          </div>
        </div>`;
    }).join('');
    const summaryHtml = totals.count
      ? `
        <div class="estimate-summary-row">
          <span>热量区间</span>
          <b>${formatNumber(totals.low)} – ${formatNumber(totals.high)} kcal</b>
        </div>
        <div class="estimate-summary-row">
          <span>中位热量</span>
          <b>${formatNumber(totals.mid)} kcal</b>
        </div>
        <div class="estimate-summary-row">
          <span>宏量估算</span>
          <b>蛋白 ${formatGrams(totals.protein)} g · 碳水 ${formatGrams(totals.carbs)} g
            · 脂肪 ${formatGrams(totals.fat)} g</b>
        </div>
        <small class="estimate-summary-note">已选 ${totals.count} 道 · 按区间中位值记录，实际热量会有波动</small>`
      : '<p class="estimate-summary-empty">还没选菜品。点菜名选中，再调份量。</p>';
    dialog.innerHTML = `
      <div class="estimate-head">
        <div class="estimate-title" id="estimateTitle">
          <strong>估算一顿</strong>
          <small>按就餐场景取区间中位值，记下大致热量</small>
        </div>
        <button class="mealplan-close" type="button" data-estimate-close aria-label="关闭估算一顿">×</button>
      </div>
      <div class="filter-chips estimate-scenes" role="group" aria-label="选择就餐场景">${scenesHtml}</div>
      <div class="estimate-items">${itemsHtml}</div>
      <div class="estimate-summary" aria-live="polite">${summaryHtml}</div>
      <div class="estimate-footer">
        <span class="estimate-footer-label">记录到</span>
        <div class="filter-chips estimate-meal-chips" role="group" aria-label="选择餐次">
          ${MEAL_TYPES.map((type) => `
            <button class="chip${estimateState.mealType === type.key ? ' active' : ''}" type="button"
              data-estimate-meal="${type.key}">${type.name}</button>`).join('')}
        </div>
      </div>
      <div class="confirm-actions">
        <button class="btn btn-ghost" type="button" data-estimate-cancel>取消</button>
        <button class="btn btn-primary" type="button" data-estimate-add>加入记录</button>
      </div>`;
    dialog.scrollTop = scrollTop;
  }

  function showEstimateOverlay() {
    const overlay = $('#estimateOverlay');
    if (!overlay) return;
    if (estimateCloseTimer) {
      clearTimeout(estimateCloseTimer);
      estimateCloseTimer = null;
    }
    overlay.hidden = false;
    document.body.classList.add('modal-open');
    estimateEscHandler = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeEstimatePanel();
      }
    };
    document.addEventListener('keydown', estimateEscHandler);
    requestAnimationFrame(() => overlay.classList.add('show'));
  }

  // 关闭面板：不写入任何记录；未点「加入记录」的选择随面板丢弃
  function closeEstimatePanel() {
    const overlay = $('#estimateOverlay');
    if (!overlay) return;
    estimateState = null;
    overlay.classList.remove('show');
    if (estimateEscHandler) {
      document.removeEventListener('keydown', estimateEscHandler);
      estimateEscHandler = null;
    }
    document.body.classList.remove('modal-open');
    if (estimateCloseTimer) clearTimeout(estimateCloseTimer);
    estimateCloseTimer = setTimeout(() => { overlay.hidden = true; }, 180);
  }

  function openEstimatePanel() {
    if (guardDemoWrite()) return;
    const overlay = $('#estimateOverlay');
    if (!overlay) return;
    estimateState = {
      scene: Object.keys(ESTIMATE_SCENES)[0],
      selected: {},
      mealType: currentMealType()
    };
    renderEstimatePanel();
    showEstimateOverlay();
  }

  // 加入记录：写入当前查看日期（今天或历史补记），每条菜一道记录；
  // 不调用 recordFoodUsage——估算菜不进入常吃/最近统计。
  function applyEstimateMeals() {
    if (guardDemoWrite()) return null;
    if (!estimateState) return null;
    const scene = estimateScene(estimateState.scene);
    const picks = scene.items.filter((item) => (Number(estimateState.selected[item.name]) || 0) > 0);
    if (!picks.length) {
      showToast('先选至少一道菜');
      return null;
    }
    const key = viewDate;
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const now = new Date();
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const mealType = MEAL_TYPES.some((type) => type.key === estimateState.mealType)
      ? estimateState.mealType
      : currentMealType();
    const ids = [];
    picks.forEach((item) => {
      const portion = Number(estimateState.selected[item.name]) || 1;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      ids.push(id);
      list.push({
        id,
        name: `${scene.label} · ${item.name}`,
        emoji: item.emoji,
        kcal: Math.round(estimateMidKcal(item) * portion),
        protein: estimateRound1(Number(item.protein) * portion),
        carbs: estimateRound1(Number(item.carbs) * portion),
        fat: estimateRound1(Number(item.fat) * portion),
        portion: `约 ${formatMultiplier(portion)} ${estimateUnitText(item)}`,
        mealType,
        estimate: true,
        time
      });
    });
    state.meals[key] = list;
    saveState();
    renderDiet();
    closeEstimatePanel();
    const type = MEAL_TYPES.find((item) => item.key === mealType);
    const dayPrefix = key === dateKey() ? '' : `${shortDateLabel(key)} `;
    showToast(`已按估算加入${dayPrefix}${type ? type.name : ''} ${ids.length} 条记录`, {
      actionText: '撤销',
      onAction: () => undoEstimateMeals(key, ids)
    });
    return ids;
  }

  // 撤销本次估算：按 id 数组整批删除（与批量复制/餐单同一手法）
  function undoEstimateMeals(key, ids) {
    if (!Array.isArray(ids) || !ids.length) return;
    const idSet = new Set(ids);
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const next = list.filter((meal) => !idSet.has(meal.id));
    if (next.length === list.length) return;
    state.meals[key] = next;
    saveState();
    renderDiet();
    showToast('已撤销本次估算');
  }

  function initDietPage() {
    // 支持 diet.html?date=YYYY-MM-DD 直接定位到该日；未带参数默认今天
    viewDate = normalizeViewDate(new URLSearchParams(window.location.search).get('date'));
    selectedMealType = currentMealType();
    $$('#mealTabs .chip').forEach((chip) => {
      chip.classList.toggle('active', chip.dataset.meal === selectedMealType);
    });
    const initialFilter = new URLSearchParams(window.location.search).get('filter');
    if (initialFilter && ['蛋白质', '碳水', '蔬菜', '水果', '脂肪', '饮品'].includes(initialFilter)) {
      activeFilter = initialFilter;
      $$('#filterChips .chip').forEach((chip) => {
        chip.classList.toggle('active', chip.dataset.filter === initialFilter);
      });
    }
    renderDiet();
    renderFoodGrid();

    // T-011 断食窗口卡片：折叠状态条 + 内联设置面板；每 30 秒刷新状态，页面不可见时停掉
    const fastingPanel = $('#fastingPanel');
    const fastingSetupBtn = $('#fastingSetupBtn');
    const updateFastingEndHint = () => {
      const startInput = $('#fastingStart');
      const activeChip = $('#fastingPlanChips .chip.active');
      const planKey = activeChip ? activeChip.dataset.fastingPlan : FASTING_DEFAULT.plan;
      const hoursInput = $('#fastingCustomHours');
      const customHours = hoursInput ? hoursInput.value : FASTING_DEFAULT.customFastHours;
      const customHint = $('#fastingCustomHint');
      if (customHint) {
        const customPlan = fastingPlanOf('custom', customHours);
        customHint.textContent = `进食 ${customPlan.eatHours} 小时`;
      }
      const hint = $('#fastingEndHint');
      if (!hint) return;
      if (planKey === '5:2') {
        hint.textContent = '5:2 不设进食窗口';
        return;
      }
      const win = fastingWindow(planKey, startInput ? startInput.value : FASTING_DEFAULT.start, customHours);
      hint.textContent = `结束时间 ${win.end}${win.crossMidnight ? '（次日）' : ''}`;
    };
    const updateFastingRows = () => {
      const activeChip = $('#fastingPlanChips .chip.active');
      const planKey = activeChip ? activeChip.dataset.fastingPlan : FASTING_DEFAULT.plan;
      const customRow = $('#fastingCustomRow');
      const weeklyRow = $('#fastingWeeklyRow');
      const startRow = $('#fastingStartRow');
      if (customRow) customRow.hidden = planKey !== 'custom';
      if (weeklyRow) weeklyRow.hidden = planKey !== '5:2';
      if (startRow) startRow.hidden = planKey === '5:2';
      updateFastingEndHint();
    };
    const syncFastingForm = () => {
      const config = normalizeFasting(state.fasting);
      if ($('#fastingEnabled')) $('#fastingEnabled').checked = config.enabled;
      if ($('#fastingStart')) $('#fastingStart').value = config.start;
      if ($('#fastingCustomHours')) $('#fastingCustomHours').value = String(config.customFastHours);
      $$('#fastingPlanChips .chip').forEach((chip) => {
        chip.classList.toggle('active', chip.dataset.fastingPlan === config.plan);
      });
      $$('#fastingWeekdayChips .chip').forEach((chip) => {
        chip.classList.toggle('active', config.weekdays.includes(Number(chip.dataset.fastWeekday)));
      });
      updateFastingRows();
    };
    const setFastingPanelOpen = (open) => {
      if (!fastingPanel) return;
      fastingPanel.hidden = !open;
      if (fastingSetupBtn) fastingSetupBtn.setAttribute('aria-expanded', String(Boolean(open)));
      if (open) syncFastingForm();
    };
    const saveFasting = () => {
      if (guardDemoWrite()) return;
      const startInput = $('#fastingStart');
      const start = startInput ? String(startInput.value || '') : FASTING_DEFAULT.start;
      const activeChip = $('#fastingPlanChips .chip.active');
      const plan = activeChip && FASTING_PLANS[activeChip.dataset.fastingPlan]
        ? activeChip.dataset.fastingPlan
        : FASTING_DEFAULT.plan;
      if (plan !== '5:2' && !/^([01]\d|2[0-3]):[0-5]\d$/.test(start)) {
        showToast('请选择有效的窗口开始时间');
        return;
      }
      const enabledInput = $('#fastingEnabled');
      const hoursInput = $('#fastingCustomHours');
      const customFastHours = clamp(
        Math.round(Number(hoursInput && hoursInput.value)) || FASTING_DEFAULT.customFastHours,
        12,
        23
      );
      const weekdays = $$('#fastingWeekdayChips .chip.active')
        .map((chip) => Number(chip.dataset.fastWeekday))
        .filter((day) => day >= 1 && day <= 7)
        .slice(0, 2);
      state.fasting = normalizeFasting({
        ...state.fasting,
        enabled: Boolean(enabledInput && enabledInput.checked),
        plan,
        start,
        customFastHours,
        weekdays
      });
      saveState();
      renderFasting();
      setFastingPanelOpen(false);
      const win = fastingWindow(state.fasting.plan, state.fasting.start, state.fasting.customFastHours);
      if (!state.fasting.enabled) {
        showToast('断食计划已关闭');
      } else if (state.fasting.plan === '5:2') {
        const days = state.fasting.weekdays.map(fastingWeekdayName).join('、');
        showToast(`断食计划已开启：5:2，断食日 ${days}（当日目标 600 kcal）`);
      } else {
        showToast(`断食计划已开启：${win.plan.label}，进食窗口 ${win.start}–${win.crossMidnight ? '次日 ' : ''}${win.end}`);
      }
    };
    const fastingBlock = $('#fastingBlock');
    if (fastingBlock) {
      fastingBlock.addEventListener('click', (event) => {
        if (event.target.closest('#fastingSetupBtn')) {
          setFastingPanelOpen(Boolean(fastingPanel && fastingPanel.hidden));
          return;
        }
        if (event.target.closest('#fastingCancelBtn')) {
          setFastingPanelOpen(false);
          return;
        }
        if (event.target.closest('#fastingSaveBtn')) {
          saveFasting();
          return;
        }
        if (event.target.closest('#fastingStartNowBtn')) {
          if (guardDemoWrite()) return;
          const entry = startFastingNow();
          if (entry) {
            saveState();
            renderFasting();
            showToast(`已从现在开始断食，目标 ${entry.targetHours} 小时`);
          }
          return;
        }
        if (event.target.closest('#fastingEndNowBtn')) {
          if (guardDemoWrite()) return;
          const actual = endFastingEarly();
          if (actual !== null) {
            saveState();
            renderFasting();
            showToast(`已提前结束断食，今日实际禁食 ${fastingRemainText(actual)}`);
          }
          return;
        }
        const planChip = event.target.closest('#fastingPlanChips .chip');
        if (planChip) {
          $$('#fastingPlanChips .chip').forEach((chip) => chip.classList.toggle('active', chip === planChip));
          updateFastingRows();
          return;
        }
        const weekdayChip = event.target.closest('#fastingWeekdayChips .chip');
        if (weekdayChip) {
          const selected = $$('#fastingWeekdayChips .chip.active');
          if (!weekdayChip.classList.contains('active') && selected.length >= 2) {
            showToast('5:2 每周只能选 2 个断食日');
            return;
          }
          weekdayChip.classList.toggle('active');
        }
      });
    }
    const fastingStartInput = $('#fastingStart');
    if (fastingStartInput) {
      fastingStartInput.addEventListener('input', updateFastingEndHint);
      fastingStartInput.addEventListener('change', updateFastingEndHint);
    }
    const fastingHoursInput = $('#fastingCustomHours');
    if (fastingHoursInput) {
      fastingHoursInput.addEventListener('input', updateFastingEndHint);
      fastingHoursInput.addEventListener('change', updateFastingEndHint);
    }

    let fastingTimer = null;
    const startFastingTimer = () => {
      if (fastingTimer) return;
      fastingTimer = setInterval(renderFasting, 30000);
    };
    const stopFastingTimer = () => {
      if (!fastingTimer) return;
      clearInterval(fastingTimer);
      fastingTimer = null;
    };
    renderFasting();
    if (!document.hidden) startFastingTimer();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopFastingTimer();
      } else {
        renderFasting();
        startFastingTimer();
      }
    });

    $('#mealTabs').addEventListener('click', (event) => {
      const chip = event.target.closest('.chip');
      if (!chip || !chip.dataset.meal) return;
      selectedMealType = chip.dataset.meal;
      $$('#mealTabs .chip').forEach((item) => item.classList.toggle('active', item === chip));
    });

    $('#foodSearch').addEventListener('input', (event) => {
      searchTerm = event.target.value;
      renderFoodGrid();
    });

    $('#filterChips').addEventListener('click', (event) => {
      const chip = event.target.closest('.chip');
      if (!chip) return;
      activeFilter = chip.dataset.filter;
      $$('#filterChips .chip').forEach((item) => {
        item.classList.toggle('active', item === chip);
      });
      renderFoodGrid();
    });

    // 快捷筛选（全部 / 常吃 / 最近）：只切分组，不清空正在输入的搜索词
    $('#quickChips').addEventListener('click', (event) => {
      const chip = event.target.closest('.chip');
      if (!chip || !QUICK_FILTERS[chip.dataset.quick]) return;
      quickFilter = chip.dataset.quick;
      $$('#quickChips .chip').forEach((item) => {
        item.classList.toggle('active', item === chip);
      });
      renderFoodGrid();
    });

    const foodGrid = $('#foodGrid');
    // 单击弹份量面板；240ms 内再次点击同一食物视为双击，直接加 1 份不弹面板
    foodGrid.addEventListener('click', (event) => {
      // 星标只切换收藏状态，不能触发添加食物
      const favButton = event.target.closest('.food-fav');
      if (favButton) {
        toggleFavoriteFood(favButton.dataset.name);
        return;
      }
      // 「我的」自定义食物的删除入口：二次确认后从库中移除，已记录条目不受影响
      const delButton = event.target.closest('.food-del');
      if (delButton) {
        deleteCustomFood(delButton.dataset.name);
        return;
      }
      const button = event.target.closest('.food-add');
      if (!button) return;
      const food = findFood(button.dataset.name);
      if (!food) return;
      if (button.dataset.longPress === '1') {
        delete button.dataset.longPress;
        return;
      }
      if (quickAddTimer && quickAddFood === food) {
        clearTimeout(quickAddTimer);
        quickAddTimer = null;
        quickAddFood = null;
        addQuickMeal(food);
        return;
      }
      if (quickAddTimer) {
        clearTimeout(quickAddTimer);
        quickAddTimer = null;
      }
      quickAddFood = food;
      quickAddTimer = setTimeout(() => {
        const target = quickAddFood;
        quickAddTimer = null;
        quickAddFood = null;
        if (!target) return;
        openPortionPanel(target).then((result) => {
          if (!result) return;
          addMeal(target, result);
        });
      }, 240);
    });
    // 长按（按住 500ms 不松手）直接加 1 份；防止移动端长按弹出系统菜单
    foodGrid.addEventListener('pointerdown', (event) => {
      const button = event.target.closest('.food-add');
      if (!button) return;
      const food = findFood(button.dataset.name);
      if (!food) return;
      clearTimeout(longPressTimer);
      longPressTimer = setTimeout(() => {
        longPressTimer = null;
        if (quickAddTimer) {
          clearTimeout(quickAddTimer);
          quickAddTimer = null;
          quickAddFood = null;
        }
        button.dataset.longPress = '1';
        addQuickMeal(food);
      }, 500);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((type) => {
      foodGrid.addEventListener(type, () => {
        if (longPressTimer) {
          clearTimeout(longPressTimer);
          longPressTimer = null;
        }
      });
    });
    foodGrid.addEventListener('contextmenu', (event) => {
      if (event.target.closest('.food-add')) event.preventDefault();
    });

    $('#mealList').addEventListener('click', async (event) => {
      // 餐次标题的「复制」按钮：只复制该餐次，stopPropagation 避免触发其他行内交互
      const copyButton = event.target.closest('.meal-copy-btn');
      if (copyButton) {
        event.stopPropagation();
        await copyMealType(copyButton.dataset.copyMeal);
        return;
      }
      const button = event.target.closest('.meal-remove');
      if (button) {
        removeMeal(button.dataset.id);
        return;
      }
      // 点击删除按钮以外的记录区域：打开编辑弹层
      const item = event.target.closest('.meal-item');
      if (item && item.dataset.id) openMealEdit(item.dataset.id);
    });

    // 编辑弹层：内容动态生成，事件统一委托到弹层容器
    const mealEditOverlay = $('#mealEditOverlay');
    if (mealEditOverlay) {
      mealEditOverlay.addEventListener('click', (event) => {
        if (event.target === mealEditOverlay) {
          closeMealEdit();
          return;
        }
        if (event.target.closest('[data-edit-cancel]')) {
          closeMealEdit();
          return;
        }
        if (event.target.closest('[data-edit-save]')) {
          saveMealEdit();
          return;
        }
        const typeChip = event.target.closest('[data-edit-type]');
        if (typeChip && mealEditState && MEAL_TYPES.some((type) => type.key === typeChip.dataset.editType)) {
          mealEditState.mealType = typeChip.dataset.editType;
          mealEditOverlay.querySelectorAll('[data-edit-type]').forEach((chip) => {
            const active = chip === typeChip;
            chip.classList.toggle('active', active);
            chip.setAttribute('aria-pressed', String(active));
          });
          return;
        }
        const multiplierChip = event.target.closest('[data-edit-multiplier]');
        if (multiplierChip && mealEditState) {
          mealEditState.multiplier = Number(multiplierChip.dataset.editMultiplier) || 1;
          syncMealEditPreview();
        }
      });
      mealEditOverlay.addEventListener('input', (event) => {
        if (!mealEditState) return;
        if (event.target.closest('[data-edit-grams]') && mealEditState.baseGrams) {
          const grams = Number(event.target.value);
          if (Number.isFinite(grams) && grams >= 1 && grams <= 3000) {
            mealEditState.multiplier = grams / mealEditState.baseGrams;
          }
          syncMealEditPreview();
          return;
        }
        if (event.target.closest('[data-edit-kcal]')) syncMealEditPreview();
      });
    }

    const copyYesterdayBtn = $('#copyYesterdayBtn');
    if (copyYesterdayBtn) copyYesterdayBtn.addEventListener('click', copyYesterdayMeals);

    // 日期切换：‹ 前一天 / › 后一天（今天时禁用）/ 点日期文字弹原生日期选择器 / 回到今天
    const prevDayBtn = $('#dietPrevDay');
    if (prevDayBtn) {
      prevDayBtn.addEventListener('click', () => {
        setViewDate(dateKey(addDays(parseDateKey(viewDate), -1)));
      });
    }
    const nextDayBtn = $('#dietNextDay');
    if (nextDayBtn) {
      nextDayBtn.addEventListener('click', () => {
        setViewDate(dateKey(addDays(parseDateKey(viewDate), 1)));
      });
    }
    const backToTodayBtn = $('#dietBackToToday');
    if (backToTodayBtn) backToTodayBtn.addEventListener('click', () => setViewDate(dateKey()));
    const dateNavBtn = $('#dietDateBtn');
    const datePicker = $('#dietDatePicker');
    if (dateNavBtn && datePicker) {
      datePicker.max = dateKey();
      dateNavBtn.addEventListener('click', () => {
        try {
          if (typeof datePicker.showPicker === 'function') datePicker.showPicker();
          else datePicker.focus();
        } catch (error) {
          datePicker.focus();
        }
      });
      datePicker.addEventListener('change', () => {
        if (!datePicker.value) return;
        setViewDate(normalizeViewDate(datePicker.value));
      });
    }

    // 读取并校验自定义食物表单；非法时给出具体提示并返回 null
    const readCustomForm = () => {
      const name = $('#customName').value.trim();
      const kcal = Number($('#customKcal').value);
      const protein = $('#customProtein').value.trim() === '' ? 0 : Number($('#customProtein').value);
      const carbs = $('#customCarbs').value.trim() === '' ? 0 : Number($('#customCarbs').value);
      const fat = $('#customFat').value.trim() === '' ? 0 : Number($('#customFat').value);
      const portion = $('#customPortion').value.trim() || '1 份';
      if (!name) {
        showToast('请输入食物名称');
        return null;
      }
      if (!Number.isFinite(kcal) || kcal < 1 || kcal > 2000) {
        showToast('请输入 1 - 2000 之间的热量');
        return null;
      }
      const macroValue = (value, label) => {
        if (!Number.isFinite(value) || value < 0 || value > 500) {
          showToast(`${label}请填 0 - 500 之间的数值，留空按 0 计`);
          return null;
        }
        return Math.round(value * 10) / 10;
      };
      const proteinValue = macroValue(protein, '蛋白质');
      if (proteinValue === null) return null;
      const carbsValue = macroValue(carbs, '碳水');
      if (carbsValue === null) return null;
      const fatValue = macroValue(fat, '脂肪');
      if (fatValue === null) return null;
      return {
        name,
        emoji: '🍽️',
        kcal: Math.round(kcal),
        portion,
        tag: '我的',
        protein: proteinValue,
        carbs: carbsValue,
        fat: fatValue
      };
    };
    const clearCustomForm = () => {
      ['#customName', '#customKcal', '#customProtein', '#customCarbs', '#customFat', '#customPortion']
        .forEach((selector) => { $(selector).value = ''; });
    };
    // 「只加这一次」：行为同旧版「添加」，直接写入当天记录，不进「我的」食物库
    const addCustomOnce = () => {
      const food = readCustomForm();
      if (!food) return;
      addMeal(food);
      clearCustomForm();
    };
    // 「保存并添加」：重名校验 → 存入 state.customFoods → 写入当天记录 → 刷新「我的」分组
    const saveAndAddCustom = () => {
      const food = readCustomForm();
      if (!food) return;
      if (findFood(food.name)) {
        showToast('已有同名食物，换个名字或直接使用它');
        return;
      }
      if (guardDemoWrite()) return;
      const list = normalizeCustomFoods(state.customFoods);
      if (list.length >= 30) {
        showToast('自定义食物最多 30 条，先删掉不用的再保存');
        return;
      }
      list.push(food);
      state.customFoods = list;
      saveState();
      renderFoodGrid();
      addMeal(food);
      clearCustomForm();
    };
    $('#customAddOnceBtn').addEventListener('click', addCustomOnce);
    $('#customSaveAddBtn').addEventListener('click', saveAndAddCustom);
    // Enter 触发「只加这一次」，与旧版「添加」的回车行为保持一致
    $$('.custom-food input').forEach((input) => {
      input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          addCustomOnce();
        }
      });
    });

    // T-010 今日推荐餐单：标题栏按钮开面板；面板内走事件委托（关闭 / 换一换 / 加入）
    const mealPlanBtn = $('#mealPlanBtn');
    if (mealPlanBtn) mealPlanBtn.addEventListener('click', openMealPlanPanel);
    const mealPlanOverlay = $('#mealPlanOverlay');
    if (mealPlanOverlay) {
      mealPlanOverlay.addEventListener('click', (event) => {
        if (event.target.closest('[data-mealplan-close]') || event.target === mealPlanOverlay) {
          closeMealPlanPanel();
          return;
        }
        if (event.target.closest('[data-mealplan-shopping-back]')) {
          mealPlanShopping = null;
          renderMealPlanPanel();
          return;
        }
        if (event.target.closest('[data-mealplan-shopping]')) {
          openMealPlanShopping();
          return;
        }
        if (event.target.closest('[data-shopping-copy]')) {
          copyMealPlanShopping();
          return;
        }
        const shopToggle = event.target.closest('[data-shopping-index]');
        if (shopToggle) {
          if (!mealPlanShopping) return;
          const item = mealPlanShopping.items[Number(shopToggle.dataset.shoppingIndex)];
          if (!item) return;
          if (mealPlanShopping.checked.has(item.name)) mealPlanShopping.checked.delete(item.name);
          else mealPlanShopping.checked.add(item.name);
          renderMealPlanPanel();
          return;
        }
        const viewBtn = event.target.closest('[data-mealplan-view]');
        if (viewBtn) {
          switchMealPlanView(viewBtn.dataset.mealplanView);
          return;
        }
        const weekReroll = event.target.closest('[data-mealplan-week-reroll]');
        if (weekReroll) {
          rerollMealPlanWeekDay(Number(weekReroll.dataset.mealplanWeekReroll));
          return;
        }
        if (event.target.closest('[data-mealplan-week-add]')) {
          addMealPlanAll();
          return;
        }
        if (event.target.closest('[data-mealplan-reroll]')) {
          rerollMealPlan();
          return;
        }
        const addOne = event.target.closest('[data-mealplan-add]');
        if (addOne) {
          addMealPlanSection(addOne.dataset.mealplanAdd);
          return;
        }
        if (event.target.closest('[data-mealplan-add-all]')) {
          addMealPlanAll();
        }
      });
    }

    // T-016 估算一顿：标题栏按钮开面板；面板内全部走事件委托
    const estimateBtn = $('#estimateBtn');
    if (estimateBtn) estimateBtn.addEventListener('click', openEstimatePanel);
    const estimateOverlay = $('#estimateOverlay');
    if (estimateOverlay) {
      estimateOverlay.addEventListener('click', (event) => {
        if (event.target.closest('[data-estimate-close]')
          || event.target.closest('[data-estimate-cancel]')
          || event.target === estimateOverlay) {
          closeEstimatePanel();
          return;
        }
        const sceneChip = event.target.closest('[data-estimate-scene]');
        if (sceneChip) {
          if (!ESTIMATE_SCENES[sceneChip.dataset.estimateScene] || !estimateState) return;
          estimateState.scene = sceneChip.dataset.estimateScene;
          estimateState.selected = {};
          renderEstimatePanel();
          return;
        }
        const toggle = event.target.closest('[data-estimate-toggle]');
        if (toggle) {
          if (!estimateState) return;
          const name = toggle.dataset.estimateToggle;
          if (estimateState.selected[name]) delete estimateState.selected[name];
          else estimateState.selected[name] = 1;
          renderEstimatePanel();
          return;
        }
        const portionChip = event.target.closest('[data-estimate-portion]');
        if (portionChip) {
          if (!estimateState) return;
          const portion = Number(portionChip.dataset.portion);
          if (ESTIMATE_PORTIONS.includes(portion)) {
            estimateState.selected[portionChip.dataset.estimatePortion] = portion;
          }
          renderEstimatePanel();
          return;
        }
        const mealChip = event.target.closest('[data-estimate-meal]');
        if (mealChip) {
          if (!estimateState) return;
          estimateState.mealType = mealChip.dataset.estimateMeal;
          renderEstimatePanel();
          return;
        }
        if (event.target.closest('[data-estimate-add]')) applyEstimateMeals();
      });
    }

    // T-049 我的套餐：标题栏入口开面板；面板内全部走事件委托
    const mealSetBtn = $('#mealSetBtn');
    if (mealSetBtn) mealSetBtn.addEventListener('click', openMealSetPanel);
    const mealSetOverlay = $('#mealSetOverlay');
    if (mealSetOverlay) {
      mealSetOverlay.addEventListener('input', (event) => {
        if (!mealSetState) return;
        if (event.target.id === 'mealSetName') {
          mealSetState.name = event.target.value;
          return;
        }
        if (event.target.id === 'mealSetSearch') {
          mealSetState.search = event.target.value;
          renderMealSetCandidatesOnly();
        }
      });
      mealSetOverlay.addEventListener('click', (event) => {
        if (event.target.closest('[data-meal-set-close]') || event.target === mealSetOverlay) {
          closeMealSetPanel();
          return;
        }
        const pick = event.target.closest('[data-meal-set-pick]');
        if (pick) {
          toggleMealSetDraftItem(pick.dataset.mealSetPick);
          return;
        }
        const remove = event.target.closest('[data-meal-set-remove]');
        if (remove) {
          removeMealSetDraftItem(remove.dataset.mealSetRemove);
          return;
        }
        const multiplierChip = event.target.closest('[data-meal-set-item]');
        if (multiplierChip) {
          setMealSetDraftMultiplier(multiplierChip.dataset.mealSetItem, Number(multiplierChip.dataset.multiplier));
          return;
        }
        const addButton = event.target.closest('[data-meal-set-add]');
        if (addButton) {
          applyMealSet(addButton.dataset.mealSetAdd);
          return;
        }
        const deleteButton = event.target.closest('[data-meal-set-del]');
        if (deleteButton) {
          deleteMealSet(deleteButton.dataset.mealSetDel);
          return;
        }
        if (event.target.closest('[data-meal-set-save]')) saveMealSetFromDraft();
      });
    }
  }

  /* ------------------------------------------------------------------------
     运动页
     ------------------------------------------------------------------------ */

  let selectedExercise = EXERCISES[0].name;

  function exerciseCalories(met, minutes) {
    const weight = clamp(state.profile.weight, 30, 300);
    return Math.round((met * 3.5 * weight * minutes) / 200);
  }

  function renderExercisePicker() {
    const picker = $('#exercisePicker');
    if (!picker) return;
    picker.innerHTML = EXERCISES.map(
      (exercise) => `
      <button class="exercise-option${exercise.name === selectedExercise ? ' selected' : ''}"
        type="button" data-name="${escapeHtml(exercise.name)}"
        aria-pressed="${exercise.name === selectedExercise}">
        <span class="exercise-emoji">${exercise.emoji}</span>
        <span class="exercise-name">${escapeHtml(exercise.name)}</span>
      </button>`
    ).join('');
  }

  function updateExercisePreview() {
    const exercise = EXERCISES.find((item) => item.name === selectedExercise);
    const minutes = Number($('#exerciseMinutes').value);
    const valid = Number.isFinite(minutes) && minutes >= 1 && minutes <= 600;
    const kcal = exercise && valid ? exerciseCalories(exercise.met, minutes) : 0;
    $('#exercisePreview').textContent = formatNumber(kcal);
  }

  function renderActivity() {
    const metrics = computeMetrics(state.profile);
    const list = todayExercises();
    const total = list.reduce((sum, item) => sum + (Number(item.kcal) || 0), 0);

    $('#restCalories').textContent = formatNumber(metrics.bmr);
    $('#exerciseCalories').textContent = formatNumber(total);
    $('#refundCalories').textContent = formatNumber(exerciseRefund());
    $('#refundPercentPill').textContent = `回补 ${refundPercent()}%`;
    $('#exerciseCountPill').textContent = `${list.length} 次`;
    $('#activityTotalPill').textContent = `累计 ${formatNumber(total)} kcal`;

    const container = $('#exerciseList');
    if (list.length) {
      container.innerHTML = list
        .map(
          (item) => `
          <li class="meal-item">
            <span class="meal-emoji">${escapeHtml(item.emoji || '🏃')}</span>
            <div class="meal-info">
              <strong>${escapeHtml(item.name)}</strong>
              <small>${formatNumber(item.minutes)} 分钟 · ${escapeHtml(item.time || '刚刚')}</small>
            </div>
            <span class="meal-kcal">${formatNumber(item.kcal)}<span>kcal</span></span>
            <button class="meal-remove" type="button" data-id="${escapeHtml(item.id)}"
              aria-label="删除 ${escapeHtml(item.name)}">×</button>
          </li>`
        )
        .join('');
    } else {
      container.innerHTML = '';
    }

    $('#emptyExercises').classList.toggle('hidden', list.length > 0);
  }

  // 运动写入核心：活动页表单与全局快捷记录共用，保证「消耗 = exerciseCalories(met, 分钟)」口径一致。
  // 只负责写 state.exercises，不触发任何页面渲染，供跨页调用方自行决定刷新哪个页面。
  function pushExerciseRecord(exercise, minutes, options = {}) {
    if (!exercise) return null;
    const duration = Math.round(Number(minutes));
    if (!Number.isFinite(duration) || duration < 1 || duration > 600) return null;
    const key = options.dateKey || dateKey();
    const list = Array.isArray(state.exercises[key]) ? state.exercises[key] : [];
    const now = new Date();
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    list.push({
      id,
      name: exercise.name,
      emoji: exercise.emoji,
      met: exercise.met,
      minutes: duration,
      kcal: exerciseCalories(exercise.met, duration),
      time: `${pad(now.getHours())}:${pad(now.getMinutes())}`
    });
    state.exercises[key] = list;
    return { id, key };
  }

  function addExercise() {
    if (guardDemoWrite()) return;
    const exercise = EXERCISES.find((item) => item.name === selectedExercise);
    if (!exercise) return;
    const minutes = Math.round(Number($('#exerciseMinutes').value));
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
      showToast('请输入 1 - 600 分钟的运动时长');
      return;
    }
    const result = pushExerciseRecord(exercise, minutes);
    if (!result) return;
    saveState();
    renderActivity();
    updateExercisePreview();
    showToast(`已记录「${exercise.name}」${minutes} 分钟`);
  }

  function removeExercise(id) {
    const key = dateKey();
    const list = Array.isArray(state.exercises[key]) ? state.exercises[key] : [];
    state.exercises[key] = list.filter((item) => item.id !== id);
    saveState();
    renderActivity();
    showToast('已删除该运动记录');
  }

  function initActivityPage() {
    $('#activityDate').textContent = todayLabel();
    renderExercisePicker();
    renderActivity();
    updateExercisePreview();

    $('#exercisePicker').addEventListener('click', (event) => {
      const button = event.target.closest('.exercise-option');
      if (!button) return;
      selectedExercise = button.dataset.name;
      renderExercisePicker();
      updateExercisePreview();
    });

    $('#exerciseMinutes').addEventListener('input', updateExercisePreview);
    $('#exerciseMinutes').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        addExercise();
      }
    });

    $('#addExerciseBtn').addEventListener('click', addExercise);

    $('#exerciseList').addEventListener('click', (event) => {
      const button = event.target.closest('.meal-remove');
      if (!button) return;
      removeExercise(button.dataset.id);
    });
  }

  /* ------------------------------------------------------------------------
     健身计划页
     ------------------------------------------------------------------------ */

  let selectedBodyPart = 'chest';

  function workoutKey(partKey, actionName) {
    return `${partKey}:${actionName}`;
  }

  function muscleMapSvg(muscles = []) {
    const on = new Set(muscles);
    const cls = (id) => `muscle${on.has(id) ? ' on' : ''}`;
    const outline = `
      <circle cx="22" cy="9" r="5.5"/>
      <rect x="19.5" y="14" width="5" height="4" rx="1.5"/>
      <path d="M12 19 Q22 16 32 19 L30.5 38 Q29 46 26.5 49 L17.5 49 Q15 46 13.5 38 Z"/>
      <rect x="7" y="20" width="5.5" height="25" rx="2.75"/>
      <rect x="31.5" y="20" width="5.5" height="25" rx="2.75"/>
      <rect x="5.5" y="43" width="4.5" height="18" rx="2.25"/>
      <rect x="34" y="43" width="4.5" height="18" rx="2.25"/>
      <rect x="14" y="48" width="7" height="36" rx="3.5"/>
      <rect x="23" y="48" width="7" height="36" rx="3.5"/>`;

    return `
    <svg class="muscle-svg" viewBox="0 0 92 104" aria-hidden="true" focusable="false">
      <g class="body-shape">${outline}</g>
      <path class="${cls('chest')}" d="M14.5 22 Q19 20 21.5 23 L21.5 28 Q18 29.5 15 27 Z"/>
      <path class="${cls('chest')}" d="M29.5 22 Q25 20 22.5 23 L22.5 28 Q26 29.5 29 27 Z"/>
      <circle class="${cls('frontDelts')}" cx="13" cy="20.5" r="2.6"/>
      <circle class="${cls('frontDelts')}" cx="31" cy="20.5" r="2.6"/>
      <circle class="${cls('sideDelts')}" cx="9.2" cy="21.5" r="2.6"/>
      <circle class="${cls('sideDelts')}" cx="34.8" cy="21.5" r="2.6"/>
      <rect class="${cls('biceps')}" x="7.6" y="27" width="4.3" height="9" rx="2.1"/>
      <rect class="${cls('biceps')}" x="32.1" y="27" width="4.3" height="9" rx="2.1"/>
      <rect class="${cls('forearms')}" x="6" y="44" width="3.6" height="10" rx="1.8"/>
      <rect class="${cls('forearms')}" x="34.4" y="44" width="3.6" height="10" rx="1.8"/>
      <rect class="${cls('abs')}" x="18.5" y="29" width="7" height="13" rx="2"/>
      <path class="${cls('obliques')}" d="M15.5 30 L17 30 L17 41 L15.5 39 Z"/>
      <path class="${cls('obliques')}" d="M28.5 30 L27 30 L27 41 L28.5 39 Z"/>
      <rect class="${cls('hips')}" x="16.5" y="45" width="11" height="4" rx="2"/>
      <rect class="${cls('quads')}" x="14.6" y="52" width="5.8" height="17" rx="2.9"/>
      <rect class="${cls('quads')}" x="23.6" y="52" width="5.8" height="17" rx="2.9"/>
      <rect class="${cls('calves')}" x="15" y="72" width="5" height="12" rx="2.5"/>
      <rect class="${cls('calves')}" x="24" y="72" width="5" height="12" rx="2.5"/>
      <g transform="translate(46 0)">
        <g class="body-shape">${outline}</g>
        <path class="${cls('traps')}" d="M16 19 L28 19 L26 31 L22 34 L18 31 Z"/>
        <circle class="${cls('rearDelts')}" cx="10.5" cy="21" r="2.8"/>
        <circle class="${cls('rearDelts')}" cx="33.5" cy="21" r="2.8"/>
        <path class="${cls('lats')}" d="M13.5 26 L18 29 L18 41 L14.5 39 Z"/>
        <path class="${cls('lats')}" d="M30.5 26 L26 29 L26 41 L29.5 39 Z"/>
        <rect class="${cls('triceps')}" x="7.6" y="27" width="4.3" height="9" rx="2.1"/>
        <rect class="${cls('triceps')}" x="32.1" y="27" width="4.3" height="9" rx="2.1"/>
        <rect class="${cls('lowerBack')}" x="18.5" y="41" width="7" height="7" rx="2"/>
        <rect class="${cls('glutes')}" x="15.5" y="47" width="6" height="7" rx="3"/>
        <rect class="${cls('glutes')}" x="22.5" y="47" width="6" height="7" rx="3"/>
        <rect class="${cls('hamstrings')}" x="14.8" y="56" width="5.6" height="13" rx="2.8"/>
        <rect class="${cls('hamstrings')}" x="23.6" y="56" width="5.6" height="13" rx="2.8"/>
        <rect class="${cls('calves')}" x="15" y="72" width="5" height="12" rx="2.5"/>
        <rect class="${cls('calves')}" x="24" y="72" width="5" height="12" rx="2.5"/>
      </g>
    </svg>`;
  }

  function workoutSets(entry) {
    if (entry && Array.isArray(entry.sets)) {
      return entry.sets.map(Number).filter((value) => Number.isFinite(value) && value > 0);
    }
    return null;
  }

  function isWorkoutDone(entry) {
    if (entry === true) return true;
    return Boolean(entry && Array.isArray(entry.sets) && entry.sets.length);
  }

  function workoutUnit(scheme) {
    return /秒/.test(String(scheme || '')) ? '秒' : '次';
  }

  function parseScheme(scheme) {
    const match = /(\d+)\s*组\s*×\s*(\d+)(?:\s*-\s*(\d+))?/.exec(String(scheme || ''));
    if (!match) return { sets: 3, value: 10, unit: workoutUnit(scheme) };
    const groups = clamp(Number(match[1]), 1, 10);
    const low = Number(match[2]);
    const high = match[3] ? Number(match[3]) : low;
    return { sets: groups, value: Math.round((low + high) / 2), unit: workoutUnit(scheme) };
  }

  function openWorkoutEditor(key, action) {
    const sets = workoutSets(todayWorkouts()[key]);
    const preset = parseScheme(action.scheme);
    editingWorkoutKey = key;
    workoutDraft = sets && sets.length ? [...sets] : Array.from({ length: preset.sets }, () => preset.value);
    workoutDraftUnit = preset.unit;
    renderTrainingPlan();
  }

  function addWorkoutSet() {
    if (workoutDraft.length >= 10) {
      showToast('最多记录 10 组');
      return;
    }
    const last = Number(workoutDraft[workoutDraft.length - 1]);
    workoutDraft.push(Number.isFinite(last) && last > 0 ? last : 10);
    renderTrainingPlan();
  }

  function removeWorkoutSet(index) {
    if (workoutDraft.length <= 1) return;
    workoutDraft.splice(index, 1);
    renderTrainingPlan();
  }

  function saveWorkout(key) {
    if (guardDemoWrite()) return;
    const sets = workoutDraft
      .map((value) => Math.round(Number(value)))
      .filter((value) => Number.isFinite(value) && value >= 1)
      .map((value) => Math.min(value, 999));
    if (!sets.length) {
      showToast('请至少填写一组有效次数');
      return;
    }
    const log = { ...todayWorkouts() };
    log[key] = { sets };
    state.workouts[dateKey()] = log;
    saveState();
    editingWorkoutKey = null;
    workoutDraft = [];
    renderTrainingPage();
    showToast(`已记录 ${sets.length} 组`);
  }

  function clearWorkout(key) {
    const log = { ...todayWorkouts() };
    delete log[key];
    state.workouts[dateKey()] = log;
    saveState();
    editingWorkoutKey = null;
    workoutDraft = [];
    renderTrainingPage();
    showToast('已取消记录');
  }

  function workoutEditorHtml(action, key, done) {
    const unit = workoutDraftUnit;
    return `
    <div class="set-editor" data-key="${escapeHtml(key)}">
      <div class="set-editor-head">
        <span>记录组次 · ${escapeHtml(action.name)}</span>
        <small>${workoutDraft.length} 组</small>
      </div>
      <div class="set-rows">
        ${workoutDraft.map((value, index) => {
          const number = Number(value);
          return `
          <div class="set-row">
            <span class="set-index">第 ${index + 1} 组</span>
            <div class="input-wrap set-input">
              <input type="number" min="1" max="999" inputmode="numeric"
                value="${Number.isFinite(number) && number > 0 ? number : ''}"
                data-set-index="${index}" aria-label="第 ${index + 1} 组${unit}">
              <span>${unit}</span>
            </div>
            ${workoutDraft.length > 1
              ? `<button class="set-remove" type="button" data-action="remove-set" data-set-index="${index}" aria-label="删除第 ${index + 1} 组">×</button>`
              : ''}
          </div>`;
        }).join('')}
      </div>
      <div class="set-editor-actions">
        <button class="btn btn-ghost btn-sm" type="button" data-action="add-set">+ 添加一组</button>
        ${done ? '<button class="btn btn-ghost btn-sm" type="button" data-action="clear">取消记录</button>' : ''}
        <button class="btn btn-primary btn-sm" type="button" data-action="save">保存记录</button>
      </div>
    </div>`;
  }

  function renderWarmup() {
    const container = $('#warmupList');
    if (!container) return;
    container.innerHTML = WARMUP_ACTIONS.map(
      (action) => `
      <div class="warmup-item">
        <span class="warmup-emoji">${action.emoji}</span>
        <div class="warmup-info">
          <strong>${escapeHtml(action.name)}</strong>
          <small>${escapeHtml(action.duration)}</small>
          <p>${escapeHtml(action.tip)}</p>
        </div>
      </div>`
    ).join('');
  }

  function renderBodyParts() {
    const log = todayWorkouts();
    $('#bodyParts').innerHTML = Object.keys(TRAINING_PLANS)
      .map((key) => {
        const part = TRAINING_PLANS[key];
        const done = part.actions.filter((action) => isWorkoutDone(log[workoutKey(key, action.name)])).length;
        const active = key === selectedBodyPart;
        return `
        <button class="body-part${active ? ' active' : ''}" type="button" data-part="${key}"
          aria-pressed="${active}">
          <span class="body-emoji">${part.emoji}</span>
          <span class="body-name">${escapeHtml(part.name)}</span>
          <small>${done}/${part.actions.length} 完成</small>
        </button>`;
      })
      .join('');
  }

  function renderTrainingPlan() {
    const part = TRAINING_PLANS[selectedBodyPart] || TRAINING_PLANS.chest;
    const log = todayWorkouts();
    $('#planLabel').textContent = `${part.name}训练`;
    $('#planMeta').textContent = `${part.actions.length} 个动作 · 建议 ${part.minutes} 分钟`;
    $('#trainingList').innerHTML = part.actions
      .map((action, index) => {
        const key = workoutKey(selectedBodyPart, action.name);
        const entry = log[key];
        const done = isWorkoutDone(entry);
        const sets = workoutSets(entry);
        const unit = workoutUnit(action.scheme);
        const editing = key === editingWorkoutKey;
        const summary = sets && sets.length
          ? `${sets.length} 组 · ${sets.join(' / ')} ${unit}`
          : done ? '已完成 · 未记录组次' : '';
        return `
        <div class="training-item${done ? ' done' : ''}${editing ? ' editing' : ''}"
          data-key="${escapeHtml(key)}" data-action-index="${index}"
          role="button" tabindex="0" aria-pressed="${done}"
          aria-label="${escapeHtml(action.name)}，${done ? '已完成，点击修改组次' : '点击记录组次'}">
          <span class="training-index">${pad(index + 1)}</span>
          <div class="training-info">
            <strong>${escapeHtml(action.name)}</strong>
            <small>${escapeHtml(action.equipment)} · ${escapeHtml(action.scheme)}</small>
            <p>${escapeHtml(action.tip)}</p>
            ${summary ? `<small class="training-sets">${escapeHtml(summary)}</small>` : ''}
          </div>
          <div class="muscle-map" title="高亮部分为目标肌肉">${muscleMapSvg(action.muscles)}</div>
          <span class="training-check${done ? ' done' : ''}" aria-hidden="true">✓</span>
        </div>
        ${editing ? workoutEditorHtml(action, key, done) : ''}`;
      })
      .join('');
  }

  function renderTrainingStats() {
    const done = Object.values(todayWorkouts()).filter(isWorkoutDone).length;
    const part = TRAINING_PLANS[selectedBodyPart] || TRAINING_PLANS.chest;
    const pill = $('#trainingDonePill');
    pill.textContent = done
      ? `今日完成 ${done} 个`
      : `今天练${part.name} · ${part.actions.length} 个动作约 ${part.minutes} 分钟`;
    pill.className = done ? 'pill pill-green' : 'pill';
  }

  function trainingDateLabel(key) {
    const date = parseDateKey(key);
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    const prefix = key === dateKey() ? '今天 · ' : '';
    return `${prefix}${date.getMonth() + 1}月${date.getDate()}日 · 周${weekdays[date.getDay()]}`;
  }

  function renderTrainingHistory() {
    const container = $('#trainingHistory');
    if (!container) return;

    const entries = Object.entries(state.workouts || {})
      .map(([date, log]) => {
        const names = log && typeof log === 'object'
          ? Object.keys(log)
              .filter((key) => isWorkoutDone(log[key]))
              .map((key) => {
                const parts = key.split(':');
                const name = parts.length > 1 ? parts.slice(1).join(':') : key;
                const sets = workoutSets(log[key]);
                return sets && sets.length ? `${name} ${sets.join('/')}` : name;
              })
          : [];
        return { date, names: [...new Set(names)] };
      })
      .filter((entry) => entry.names.length > 0)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 7);

    if (!entries.length) {
      container.innerHTML = '<p class="history-empty">最近 7 天还没有训练记录，完成动作打卡后会显示在这里。</p>';
      return;
    }

    container.innerHTML = entries
      .map((entry) => {
        const isToday = entry.date === dateKey();
        const visible = entry.names.slice(0, 8);
        const chips = visible
          .map((name) => `<span class="history-chip">${escapeHtml(name)}</span>`)
          .join('');
        const more = entry.names.length > visible.length
          ? `<span class="history-chip history-chip-more">+${entry.names.length - visible.length}</span>`
          : '';
        return `
        <div class="history-day">
          <div class="history-day-head">
            <strong>${trainingDateLabel(entry.date)}</strong>
            <span class="pill ${isToday ? 'pill-green' : ''}">${entry.names.length} 个动作</span>
          </div>
          <div class="history-actions">${chips}${more}</div>
        </div>`;
      })
      .join('');
  }

  function renderTrainingPage() {
    renderBodyParts();
    renderTrainingPlan();
    renderTrainingStats();
    renderTrainingHistory();
  }

  function initTrainingPage() {
    selectedBodyPart = 'chest';
    editingWorkoutKey = null;
    workoutDraft = [];
    $('#trainingDate').textContent = todayLabel();
    renderWarmup();
    renderTrainingPage();

    $('#bodyParts').addEventListener('click', (event) => {
      const button = event.target.closest('.body-part');
      if (!button || !TRAINING_PLANS[button.dataset.part]) return;
      selectedBodyPart = button.dataset.part;
      editingWorkoutKey = null;
      workoutDraft = [];
      renderTrainingPage();
    });

    $('#trainingList').addEventListener('click', (event) => {
      const actionButton = event.target.closest('[data-action]');
      if (actionButton) {
        const editor = actionButton.closest('.set-editor');
        if (!editor) return;
        const key = editor.dataset.key;
        const action = actionButton.dataset.action;
        if (action === 'add-set') addWorkoutSet();
        else if (action === 'remove-set') removeWorkoutSet(Number(actionButton.dataset.setIndex));
        else if (action === 'save') saveWorkout(key);
        else if (action === 'clear') clearWorkout(key);
        return;
      }

      const item = event.target.closest('.training-item');
      if (!item || !item.dataset.key) return;
      if (item.dataset.key === editingWorkoutKey) {
        editingWorkoutKey = null;
        workoutDraft = [];
        renderTrainingPlan();
        return;
      }
      const action = TRAINING_PLANS[selectedBodyPart].actions[Number(item.dataset.actionIndex)];
      if (action) openWorkoutEditor(item.dataset.key, action);
    });

    $('#trainingList').addEventListener('input', (event) => {
      const input = event.target.closest('.set-input input');
      if (!input) return;
      workoutDraft[Number(input.dataset.setIndex)] = input.value;
    });

    $('#trainingList').addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const item = event.target.closest('.training-item');
      if (!item || !item.dataset.key) return;
      event.preventDefault();
      const action = TRAINING_PLANS[selectedBodyPart].actions[Number(item.dataset.actionIndex)];
      if (action) openWorkoutEditor(item.dataset.key, action);
    });
  }

  /* ------------------------------------------------------------------------
     运动与训练 v2 — 数据口径、周计划与有氧记录
     ------------------------------------------------------------------------ */

  function currentProfileSafe() {
    return state.profile || defaultProfile();
  }

  function currentWeightKg() {
    return clamp(Number(currentProfileSafe().weight) || 68, 30, 300);
  }

  function calcBurnKcal(met, minutes) {
    return Math.round((Number(met) * 3.5 * currentWeightKg() * Number(minutes)) / 200);
  }

  function currentClock() {
    const now = new Date();
    return `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  }

  function startOfWeek(date = new Date()) {
    const cursor = new Date(date.getFullYear(), date.getMonth(), date.getDate());
    const offset = (cursor.getDay() + 6) % 7;
    cursor.setDate(cursor.getDate() - offset);
    return cursor;
  }

  function planInfoFor(date = new Date()) {
    const key = dateKey(date);
    const override = state.workoutOverrides && state.workoutOverrides[key];
    if (override && TRAINING_DAY_TYPES[override]) {
      return { type: override, ...TRAINING_DAY_TYPES[override], override: true };
    }
    if (!state.trainingPlan || !state.trainingPlan.schedule) {
      return { type: 'unset', name: '未设置', label: '还没设置周计划', parts: [], emoji: '📋' };
    }
    const type = state.trainingPlan.schedule[date.getDay()];
    if (!type || !TRAINING_DAY_TYPES[type]) {
      return { type: 'rest', ...TRAINING_DAY_TYPES.rest };
    }
    return { type, ...TRAINING_DAY_TYPES[type] };
  }

  function todayPlanInfo() {
    return planInfoFor(new Date());
  }

  function plannedPartName(key) {
    return TRAINING_PLANS[key] ? TRAINING_PLANS[key].name : key;
  }

  function buildPlanSchedule(templateKey, frequency) {
    const template = TRAINING_TEMPLATES[templateKey] || TRAINING_TEMPLATES.ppl;
    const freq = template.frequencies.includes(Number(frequency))
      ? Number(frequency)
      : template.frequencies[0];
    const weekdays = freq === 3 ? [1, 3, 5] : freq === 4 ? [1, 2, 4, 5] : [1, 2, 3, 5, 6];
    const schedule = {};
    weekdays.forEach((weekday, index) => {
      schedule[weekday] = template.rotation[index % template.rotation.length];
    });
    return schedule;
  }

  function planPartsForWeek() {
    if (!state.trainingPlan || !state.trainingPlan.schedule) return [];
    const parts = [];
    Object.values(state.trainingPlan.schedule).forEach((type) => {
      const day = TRAINING_DAY_TYPES[type];
      if (day) day.parts.forEach((part) => parts.push(part));
    });
    return [...new Set(parts)];
  }

  function saveTrainingPlanFromEditor() {
    const template = planDraft.template;
    const frequency = planDraft.frequency;
    const schedule = buildPlanSchedule(template, frequency);
    state.trainingPlan = {
      template,
      frequency: TRAINING_TEMPLATES[template].frequencies.includes(Number(frequency))
        ? Number(frequency)
        : TRAINING_TEMPLATES[template].frequencies[0],
      schedule,
      createdAt: dateKey()
    };
    planEditorOpen = false;
    saveState();
    const plan = todayPlanInfo();
    if (plan.parts.length && !plan.parts.includes(selectedBodyPart)) {
      selectedBodyPart = plan.parts[0];
    }
    renderStrengthPage();
    showToast('周计划已生成，首页待办会跟着调整');
  }

  function applyPlanOverride(type) {
    if (!type) return;
    state.workoutOverrides = state.workoutOverrides || {};
    state.workoutOverrides[dateKey()] = type;
    saveState();
    const plan = todayPlanInfo();
    if (plan.parts.length) selectedBodyPart = plan.parts[0];
    renderStrengthPage();
    renderHomePlanSafe();
    showToast(type === 'rest' ? '今天改成休息，周计划不变' : `今天临时改练${plan.name}，只影响今天`);
  }

  function restorePlanOverride() {
    if (state.workoutOverrides) delete state.workoutOverrides[dateKey()];
    saveState();
    renderStrengthPage();
    renderHomePlanSafe();
    showToast('已恢复本周计划');
  }

  function renderHomePlanSafe() {
    if (page === 'home') {
      renderHomeStatus();
      renderHomeTodos();
    }
  }

  function exerciseCategoryOf(item) {
    if (item && item.category) return item.category;
    if (item && (item.auto || item.source === 'workout' || /力量/.test(item.name || ''))) return '力量';
    if (/球|羽毛|篮球|足球|网球|乒乓/.test(item && item.name || '')) return '球类';
    if (/家务|散步|爬楼梯|日常/.test(item && item.name || '')) return '日常';
    return '有氧';
  }

  function allExerciseOptions() {
    return [
      ...EXERCISES,
      ...(Array.isArray(state.customExercises) ? state.customExercises : [])
    ];
  }

  function findExerciseOption(name) {
    return allExerciseOptions().find((item) => item.name === name);
  }

  function intensityMeta(key) {
    return EXERCISE_INTENSITIES[key] || EXERCISE_INTENSITIES.normal;
  }

  function exerciseBaseMet(exercise, paceId = selectedPace) {
    if (!exercise) return 0;
    if (Array.isArray(exercise.paces) && exercise.paces.length) {
      const pace = exercise.paces.find((item) => item.id === paceId) || exercise.paces[0];
      return Number(pace.met) || Number(exercise.met) || 0;
    }
    return Number(exercise.met) || 0;
  }

  function recordKcal(item, minutes, intensityKey) {
    const base = Number(item.met) || 0;
    return calcBurnKcal(base * intensityMeta(intensityKey).factor, minutes);
  }

  function openOverlayDialog(innerHtml, dialogClass = '', onClose = null) {
    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';
    overlay.innerHTML = `<div class="confirm-dialog ${dialogClass}" role="dialog" aria-modal="true">
      ${innerHtml}
    </div>`;
    document.body.appendChild(overlay);
    document.body.classList.add('modal-open');

    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      overlay.classList.remove('show');
      document.removeEventListener('keydown', onKeyDown);
      if (typeof onClose === 'function') onClose();
      setTimeout(() => {
        overlay.remove();
        document.body.classList.remove('modal-open');
      }, 180);
    };
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      }
      if (event.key === 'Tab') {
        const focusables = Array.from(overlay.querySelectorAll(
          'button, input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )).filter((element) => !element.disabled);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    overlay.addEventListener('click', (event) => {
      if (event.target === overlay) close();
    });
    document.addEventListener('keydown', onKeyDown);
    requestAnimationFrame(() => {
      overlay.classList.add('show');
      const focusTarget = overlay.querySelector('[data-close], [data-pain-cancel], button');
      if (focusTarget) focusTarget.focus();
    });
    return { overlay, close };
  }

  function activityTabFromUrl() {
    try {
      const params = new URLSearchParams(window.location.search);
      const tab = params.get('tab');
      return tab === 'strength' || tab === 'library' ? tab : 'cardio';
    } catch (error) {
      return 'cardio';
    }
  }

  function setActivityTab(tab, updateUrl = true) {
    activityTab = tab === 'strength' || tab === 'library' ? tab : 'cardio';
    $$('.activity-tab').forEach((button) => {
      const active = button.dataset.tab === activityTab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    const cardioPanel = $('#cardioPanel');
    const strengthPanel = $('#strengthPanel');
    const libraryPanel = $('#libraryPanel');
    if (cardioPanel) cardioPanel.hidden = activityTab !== 'cardio';
    if (strengthPanel) strengthPanel.hidden = activityTab !== 'strength';
    if (libraryPanel) libraryPanel.hidden = activityTab !== 'library';
    if (activityTab === 'strength') renderStrengthPage();
    if (activityTab === 'library') renderLibrary();
    if (!updateUrl) return;
    try {
      const url = new URL(window.location.href);
      if (activityTab === 'cardio') url.searchParams.delete('tab');
      else url.searchParams.set('tab', activityTab);
      window.history.replaceState(null, '', url.toString());
    } catch (error) {
      /* file:// 下也可正常切换，不依赖地址栏 */
    }
  }

  function renderActivityOverview() {
    if (!$('#restCalories')) return;
    const metrics = computeMetrics(currentProfileSafe());
    const total = todayBurned();
    const list = todayExercises();
    $('#restCalories').textContent = formatNumber(metrics.bmr);
    $('#exerciseCalories').textContent = formatNumber(total);
    $('#refundCalories').textContent = formatNumber(exerciseRefund());
    $('#refundPercentPill').textContent = `回补 ${refundPercent()}%`;
    $('#exerciseCountPill').textContent = `${list.length} 次`;
  }

  function periodBounds(period) {
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    let start;
    if (period === 'month') {
      start = new Date(end.getFullYear(), end.getMonth(), 1);
    } else {
      start = addDays(end, -6);
      start.setHours(0, 0, 0, 0);
    }
    return { start, end };
  }

  function collectPeriodStats(period) {
    const { start, end } = periodBounds(period);
    const result = {
      count: 0,
      minutes: 0,
      kcal: 0,
      categories: { 有氧: 0, 力量: 0, 球类: 0, 日常: 0 }
    };
    const cursor = new Date(start);
    while (cursor <= end) {
      const list = state.exercises[dateKey(cursor)];
      if (Array.isArray(list)) {
        list.forEach((item) => {
          result.count += 1;
          result.minutes += Number(item.minutes) || 0;
          result.kcal += Number(item.kcal) || 0;
          const category = exerciseCategoryOf(item);
          result.categories[category] = (result.categories[category] || 0) + 1;
        });
      }
      cursor.setDate(cursor.getDate() + 1);
    }
    return result;
  }

  function hasTrainingBetween(start, end) {
    const cursor = new Date(start);
    while (cursor <= end) {
      const key = dateKey(cursor);
      const exercises = state.exercises[key];
      if (Array.isArray(exercises) && exercises.length) return true;
      const log = state.workouts[key];
      if (log && typeof log === 'object'
        && Object.values(log).some((entry) => workoutSetEntries(entry).length)) return true;
      cursor.setDate(cursor.getDate() + 1);
    }
    return false;
  }

  function trainingWeekStreak() {
    let cursor = startOfWeek(new Date());
    if (!hasTrainingBetween(cursor, addDays(cursor, 6))) {
      cursor = addDays(cursor, -7);
    }
    let streak = 0;
    while (streak < 104) {
      if (!hasTrainingBetween(cursor, addDays(cursor, 6))) break;
      streak += 1;
      cursor = addDays(cursor, -7);
    }
    return streak;
  }

  function todaySteps() {
    const value = Number(state.steps && state.steps[dateKey()]);
    return Number.isFinite(value) && value >= 0 ? Math.round(value) : 0;
  }

  function stepsTarget() {
    return normalizeSettings(state.settings).stepsTarget;
  }

  function renderSteps() {
    const input = $('#stepsInput');
    const estimate = $('#stepsEstimate');
    if (!input || !estimate) return;
    const steps = todaySteps();
    const target = stepsTarget();
    input.value = steps ? String(steps) : '';
    const ratio = target > 0 ? Math.min(1, steps / target) : 0;
    const met = steps >= target;
    const bar = $('#stepsProgressBar');
    if (bar) {
      bar.style.width = `${Math.round(ratio * 100)}%`;
      bar.classList.toggle('met', met);
    }
    const progressText = $('#stepsProgressText');
    if (progressText) progressText.textContent = `${formatNumber(steps)} / ${formatNumber(target)} 步`;
    const kcal = Math.round((steps / 8000) * 300);
    estimate.textContent = steps
      ? `约 ${formatNumber(kcal)} kcal 活动消耗 · 仅作参考，不计入运动消耗和预算回补`
      : '8,000 步 ≈ 300 kcal · 仅作参考，不计入运动消耗和预算回补';
    renderStepsTrend();
  }

  function renderStepsTrend() {
    const box = $('#stepsTrend');
    if (!box) return;
    const target = stepsTarget();
    const days = [];
    for (let offset = 6; offset >= 0; offset -= 1) {
      const date = addDays(new Date(), -offset);
      const key = dateKey(date);
      const raw = Number(state.steps && state.steps[key]);
      const has = Number.isFinite(raw) && raw > 0;
      const value = has ? Math.round(raw) : 0;
      const ratio = target > 0 ? Math.min(1, value / target) : 0;
      days.push({
        key,
        weekday: ['日', '一', '二', '三', '四', '五', '六'][date.getDay()],
        has,
        value,
        met: has && value >= target,
        height: Math.max(8, Math.round(ratio * 100))
      });
    }
    box.innerHTML = `
      <div class="week-water-head"><span>近 7 天步数</span><small>步数 / 目标 ${formatNumber(target)}</small></div>
      <div class="step-trend-bars">${days.map((day) => `
        <div class="step-trend-col" title="${day.key} · ${day.has ? `${formatNumber(day.value)} / ${formatNumber(target)} 步` : '无记录'}">
          <span class="step-trend-bar${day.met ? ' met' : ''}${day.has ? '' : ' empty'}"
            style="height:${day.has ? day.height : 100}%"></span>
          <small>${day.weekday}</small>
        </div>`).join('')}
      </div>`;
  }

  function saveSteps() {
    const input = $('#stepsInput');
    if (!input) return;
    const raw = input.value.trim();
    const steps = Math.round(Number(raw));
    if (raw === '') {
      delete state.steps[dateKey()];
    } else if (!Number.isFinite(steps) || steps < 0 || steps > 150000) {
      showToast('请输入 0 - 150,000 之间的步数');
      return;
    } else {
      state.steps = state.steps || {};
      state.steps[dateKey()] = steps;
    }
    saveState();
    renderSteps();
    showToast('步数已记录（不计入运动消耗）');
  }

  function renderActivityStats() {
    const body = $('#activityStatsBody');
    if (!body) return;
    const stats = collectPeriodStats(activityPeriod);
    const streak = trainingWeekStreak();
    $$('.period-btn').forEach((button) => {
      const active = button.dataset.period === activityPeriod;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const periodLabel = $('#activityPeriodLabel');
    if (periodLabel) periodLabel.textContent = activityPeriod === 'month' ? '本月' : '最近 7 天';

    body.innerHTML = `
      <div class="activity-stat-grid">
        <div class="activity-stat"><small>运动次数</small><strong>${stats.count}<span>次</span></strong></div>
        <div class="activity-stat"><small>总时长</small><strong>${formatNumber(stats.minutes)}<span>分钟</span></strong></div>
        <div class="activity-stat"><small>总消耗</small><strong>${formatNumber(stats.kcal)}<span>kcal</span></strong></div>
        <div class="activity-stat"><small>连续训练</small><strong>${streak}<span>周</span></strong></div>
      </div>
      <div class="category-bars">
        ${['有氧', '力量', '球类', '日常'].map((category) => {
          const count = stats.categories[category] || 0;
          const percent = stats.count ? Math.round((count / stats.count) * 100) : 0;
          const tone = category === '力量' ? 'strength'
            : category === '球类' ? 'ball' : category === '日常' ? 'daily' : 'cardio';
          return `<div class="category-bar-row">
            <span>${category}</span>
            <div class="category-bar"><i class="bar-${tone}" style="width:${percent}%"></i></div>
            <b>${count} 次</b>
          </div>`;
        }).join('')}
      </div>
      <div class="step-card">
        <div class="step-row">
          <div class="step-head">
            <label for="stepsInput">今日步数</label>
            <span class="step-progress-text" id="stepsProgressText">0 / 8,000 步</span>
          </div>
          <div class="step-progress"><i id="stepsProgressBar"></i></div>
          <div class="step-input-wrap">
            <input id="stepsInput" type="number" min="0" max="150000" inputmode="numeric" placeholder="例如 8320">
            <button class="btn btn-ghost btn-sm" type="button" id="saveStepsBtn">记录</button>
          </div>
          <p id="stepsEstimate">8,000 步 ≈ 300 kcal · 仅作参考，不计入运动消耗和预算回补</p>
        </div>
        <div class="step-trend" id="stepsTrend"></div>
      </div>`;
    renderSteps();
  }

  function visibleExerciseOptions() {
    const list = allExerciseOptions();
    if (exerciseCategoryFilter === '我的') {
      return list.filter((item) => item.custom);
    }
    if (exerciseCategoryFilter === '全部') return list;
    return list.filter((item) => exerciseCategoryOf(item) === exerciseCategoryFilter);
  }

  function selectExerciseByName(name) {
    const exercise = findExerciseOption(name);
    if (!exercise) return;
    selectedExercise = exercise.name;
    if (exercise.custom) {
      selectedIntensity = exercise.defaultIntensity || 'normal';
      const minutesInput = $('#exerciseMinutes');
      if (minutesInput && exercise.defaultMinutes) minutesInput.value = String(exercise.defaultMinutes);
    }
    if (Array.isArray(exercise.paces) && exercise.paces.length
      && !exercise.paces.some((item) => item.id === selectedPace)) {
      selectedPace = exercise.paces[0].id;
    }
    renderExercisePicker();
    updateActivityPreview();
  }

  function renderExercisePicker() {
    const picker = $('#exercisePicker');
    const chips = $('#exerciseCategoryChips');
    if (!picker || !chips) return;
    chips.innerHTML = EXERCISE_CATEGORIES.map((category) => `
      <button class="filter-chip${category === exerciseCategoryFilter ? ' active' : ''}"
        type="button" data-category="${escapeHtml(category)}"
        aria-pressed="${category === exerciseCategoryFilter}">${escapeHtml(category)}</button>
    `).join('');
    const list = visibleExerciseOptions();
    picker.innerHTML = list.map((exercise) => `
      <button class="exercise-option${exercise.name === selectedExercise ? ' selected' : ''}"
        type="button" data-name="${escapeHtml(exercise.name)}"
        aria-pressed="${exercise.name === selectedExercise}">
        <span class="exercise-emoji">${exercise.emoji || '⚡'}</span>
        <span class="exercise-name">${escapeHtml(exercise.name)}</span>
        ${exercise.custom ? '<small class="custom-tag">我的</small>' : ''}
      </button>
    `).join('');
  }

  function currentExerciseOption() {
    return findExerciseOption(selectedExercise) || visibleExerciseOptions()[0] || EXERCISES[0];
  }

  function updateActivityPreview() {
    const exercise = currentExerciseOption();
    if (!exercise) return;
    selectedExercise = exercise.name;
    const minutesRaw = $('#exerciseMinutes') ? Number($('#exerciseMinutes').value) : 0;
    const minutes = Number.isFinite(minutesRaw) ? minutesRaw : 0;
    const factor = intensityMeta(selectedIntensity).factor;
    const met = exerciseBaseMet(exercise) * factor;
    const kcal = minutes > 0 ? calcBurnKcal(met, minutes) : 0;

    $$('#intensityRow [data-intensity]').forEach((button) => {
      const active = button.dataset.intensity === selectedIntensity;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    const paceRow = $('#paceRow');
    if (paceRow) {
      const hasPaces = Array.isArray(exercise.paces) && exercise.paces.length > 0;
      paceRow.hidden = !hasPaces;
      if (hasPaces) {
        $$('#paceRow [data-pace]').forEach((button) => {
          const active = button.dataset.pace === selectedPace;
          button.classList.toggle('active', active);
          button.setAttribute('aria-pressed', String(active));
        });
      }
    }

    if ($('#exercisePreview')) $('#exercisePreview').textContent = formatNumber(kcal);
    if ($('#exerciseRefundPreview')) {
      $('#exerciseRefundPreview').textContent = kcal > 0
        ? `约消耗 ${formatNumber(kcal)} kcal · ${refundCreditText(refundCreditAmount(kcal))}`
        : (refundPercent() > 0
          ? `回补按 ${refundPercent()}% 计入首页预算`
          : '不计入预算（回补 0%）');
    }
  }

  function exerciseDisplayDetail(item) {
    const parts = [
      `${formatNumber(item.minutes)} 分钟`,
      intensityMeta(item.intensity).name,
      item.time || '刚刚'
    ];
    if (item.pace) {
      const option = findExerciseOption(item.name);
      const pace = option && Array.isArray(option.paces)
        ? option.paces.find((entry) => entry.id === item.pace)
        : null;
      if (pace) parts.push(`${pace.label} 配速`);
    }
    if (item.category) parts.push(item.category);
    return parts.join(' · ');
  }

  function renderExerciseList() {
    const container = $('#exerciseList');
    if (!container) return;
    const list = todayExercises();
    const total = list.reduce((sum, item) => sum + (Number(item.kcal) || 0), 0);
    const credits = exerciseCreditsFor(list);
    if ($('#activityDate')) $('#activityDate').textContent = todayLabel();
    if ($('#activityTotalPill')) $('#activityTotalPill').textContent = `累计 ${formatNumber(total)} kcal`;

    if (!list.length) {
      container.innerHTML = '';
      if ($('#emptyExercises')) $('#emptyExercises').classList.remove('hidden');
      return;
    }
    if ($('#emptyExercises')) $('#emptyExercises').classList.add('hidden');

    container.innerHTML = list.map((item, index) => {
      const auto = Boolean(item.auto || item.source === 'workout');
      const editing = editingExerciseId === item.id;
      const label = auto ? '力量训练（自动）' : item.name;
      const editor = editing ? `
        <div class="exercise-inline-editor" data-edit-id="${escapeHtml(item.id)}">
          <label>时长
            <span class="inline-input"><input type="number" min="1" max="600" inputmode="numeric"
              data-edit-field="minutes" value="${Number(item.minutes) || 0}"><em>分钟</em></span>
          </label>
          <label>时间
            <input type="time" data-edit-field="time" value="${escapeHtml(item.time || currentClock())}">
          </label>
          <label>强度
            <select data-edit-field="intensity">
              ${Object.entries(EXERCISE_INTENSITIES).map(([key, meta]) => `
                <option value="${key}"${(item.intensity || 'normal') === key ? ' selected' : ''}>
                  ${meta.name}
                </option>`).join('')}
            </select>
          </label>
          <div class="exercise-edit-actions">
            <button class="btn btn-primary btn-sm" type="button" data-exercise-action="save">保存</button>
            <button class="btn btn-ghost btn-sm" type="button" data-exercise-action="cancel">取消</button>
          </div>
        </div>` : '';
      return `
        <li class="activity-item${auto ? ' auto' : ''}">
          <span class="meal-emoji">${escapeHtml(item.emoji || '🏃')}</span>
          <div class="meal-info activity-info">
            <strong>${escapeHtml(label)}</strong>
            <small>${escapeHtml(exerciseDisplayDetail(item))}</small>
            <small class="activity-credit">${refundCreditText(credits[index])}</small>
            ${auto ? `<small class="auto-note">${escapeHtml(item.detail || '由力量训练自动生成')} · 本次训练消耗 ${formatNumber(item.kcal)} kcal · 可删除</small>` : ''}
            ${editor}
          </div>
          <span class="meal-kcal">${formatNumber(item.kcal)}<span>kcal</span></span>
          <div class="activity-item-actions">
            <button class="mini-action" type="button" data-exercise-action="edit"
              data-id="${escapeHtml(item.id)}" aria-label="编辑 ${escapeHtml(label)}">编辑</button>
            <button class="meal-remove" type="button" data-exercise-action="remove"
              data-id="${escapeHtml(item.id)}" aria-label="删除 ${escapeHtml(label)}">×</button>
          </div>
        </li>`;
    }).join('');
  }

  function addExerciseRecord() {
    if (exerciseCategoryFilter === '我的' && !visibleExerciseOptions().length) {
      showToast('还没有自定义运动，先在下方保存一个');
      return;
    }
    const exercise = currentExerciseOption();
    if (!exercise) return;
    const minutesInput = $('#exerciseMinutes');
    const minutes = Math.round(Number(minutesInput && minutesInput.value));
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
      showToast('请输入 1 - 600 分钟的运动时长');
      return;
    }
    const baseMet = exerciseBaseMet(exercise);
    if (!(baseMet > 0)) {
      showToast('这个运动缺少 MET 数据，请重新选择');
      return;
    }
    const category = exerciseCategoryOf(exercise);
    const item = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: exercise.name,
      emoji: exercise.emoji || '🏃',
      met: baseMet,
      category,
      intensity: selectedIntensity,
      minutes,
      kcal: calcBurnKcal(baseMet * intensityMeta(selectedIntensity).factor, minutes),
      time: currentClock()
    };
    if (Array.isArray(exercise.paces) && exercise.paces.length) item.pace = selectedPace;
    const key = dateKey();
    state.exercises[key] = [...todayExercises(), item];
    saveState();
    renderExerciseList();
    renderActivityOverview();
    renderActivityStats();
    showToast(`已记录「${exercise.name}」${minutes} 分钟 · ${refundCreditText(refundCreditAmount(item.kcal), false)}`);
  }

  function removeExerciseRecord(id) {
    const key = dateKey();
    const target = todayExercises().find((item) => item.id === id);
    state.exercises[key] = todayExercises().filter((item) => item.id !== id);
    saveState();
    editingExerciseId = null;
    renderExerciseList();
    renderActivityOverview();
    renderActivityStats();
    if (target && (target.auto || target.source === 'workout')) {
      showToast('已删除自动记录；下次保存力量训练时会重新生成');
    } else {
      showToast('已删除该运动记录');
    }
  }

  function saveExerciseEdit(id) {
    const editor = $(`.exercise-inline-editor[data-edit-id="${id}"]`);
    if (!editor) return;
    const minutes = Math.round(Number(editor.querySelector('[data-edit-field="minutes"]').value));
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
      showToast('请输入 1 - 600 分钟');
      return;
    }
    const timeValue = editor.querySelector('[data-edit-field="time"]').value || currentClock();
    const intensity = editor.querySelector('[data-edit-field="intensity"]').value;
    const list = todayExercises().map((item) => {
      if (item.id !== id) return item;
      return {
        ...item,
        minutes,
        time: timeValue,
        intensity,
        kcal: recordKcal(item, minutes, intensity)
      };
    });
    state.exercises[dateKey()] = list;
    saveState();
    editingExerciseId = null;
    renderExerciseList();
    renderActivityOverview();
    renderActivityStats();
    showToast('运动记录已更新');
  }

  function renderCustomExercises() {
    const container = $('#customExerciseList');
    if (!container) return;
    const list = Array.isArray(state.customExercises) ? state.customExercises : [];
    if (!list.length) {
      container.innerHTML = '';
      return;
    }
    container.innerHTML = `<span class="custom-list-label">我的运动</span>${list.map((item) => `
      <span class="custom-exercise-chip">
        ${escapeHtml(item.name)}
        <button type="button" data-custom-remove="${escapeHtml(item.id)}"
          aria-label="删除自定义运动 ${escapeHtml(item.name)}">×</button>
      </span>`).join('')}`;
  }

  function saveCustomExerciseFromForm() {
    const nameInput = $('#customName');
    const categoryInput = $('#customCategory');
    const intensityInput = $('#customIntensity');
    const minutesInput = $('#customMinutes');
    if (!nameInput || !categoryInput) return;
    const name = nameInput.value.trim().slice(0, 16);
    if (!name) {
      showToast('先给自定义运动起个名字');
      nameInput.focus();
      return;
    }
    if (allExerciseOptions().some((item) => item.name === name)) {
      showToast('已经有同名运动了');
      return;
    }
    const category = categoryInput.value;
    const minutes = Math.round(Number(minutesInput && minutesInput.value));
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
      showToast('常用时长需要在 1 - 600 分钟之间');
      return;
    }
    const baseByCategory = { 有氧: 6.5, 日常: 3.5, 球类: 6.5, 力量: 6.0 };
    state.customExercises = Array.isArray(state.customExercises) ? state.customExercises : [];
    state.customExercises.push({
      id: `custom-${Date.now()}`,
      name,
      emoji: category === '球类' ? '🏸' : category === '力量' ? '🏋️' : '⚡',
      category,
      met: baseByCategory[category] || 6.0,
      defaultIntensity: intensityInput ? intensityInput.value : 'normal',
      defaultMinutes: minutes,
      custom: true
    });
    saveState();
    nameInput.value = '';
    exerciseCategoryFilter = '我的';
    selectExerciseByName(name);
    renderCustomExercises();
    showToast(`已保存「${name}」，以后可以直接复用`);
  }

  function removeCustomExercise(id) {
    const target = (state.customExercises || []).find((item) => item.id === id);
    state.customExercises = (state.customExercises || []).filter((item) => item.id !== id);
    saveState();
    if (target && selectedExercise === target.name) selectedExercise = '快走';
    renderExercisePicker();
    renderCustomExercises();
    updateActivityPreview();
    showToast('已删除自定义运动');
  }

  function renderActivityPage() {
    renderActivityOverview();
    renderActivityStats();
    renderExercisePicker();
    renderExerciseList();
    renderCustomExercises();
    updateActivityPreview();
    if (activityTab === 'strength') renderStrengthPage();
    if (activityTab === 'library') renderLibrary();
  }

  /* ------------------------------------------------------------------------
     运动与训练 v2 — 力量记录、自动消耗与周计划
     ------------------------------------------------------------------------ */

  function workoutSetEntries(entry) {
    if (!entry || entry === true) return [];
    const raw = Array.isArray(entry.sets) ? entry.sets : [];
    return raw.map((set) => {
      if (typeof set === 'number') {
        return { weight: 0, reps: Math.max(0, Math.round(set)), rpe: 0 };
      }
      return {
        weight: Math.max(0, Number(set && set.weight) || 0),
        reps: Math.max(0, Math.round(Number(set && set.reps) || 0)),
        rpe: clamp(Math.round(Number(set && set.rpe) || 0), 0, 10)
      };
    }).filter((set) => set.reps > 0);
  }

  function workoutIsDone(entry) {
    if (entry === true) return true;
    return workoutSetEntries(entry).length > 0;
  }

  function workoutEntryLabel(entry, key) {
    if (entry && entry.label) return entry.label;
    const parts = String(key || '').split(':');
    return parts.length > 1 ? parts.slice(1).join(':') : String(key || '');
  }

  // 所选日期的力量训练记录：均匀返回对象，避免各处重复判空。
  function workoutLogForDate(date) {
    const log = state.workouts && state.workouts[date];
    return log && typeof log === 'object' ? log : {};
  }

  function workoutViewIsToday() {
    return workoutViewDate === dateKey();
  }

  // 力量训练日期切换（T-025）：未来日期回落今天并提示；切日期时丢弃未保存草稿。
  function setWorkoutViewDate(key) {
    const today = dateKey();
    if (typeof key !== 'string'
      || !/^\d{4}-\d{2}-\d{2}$/.test(key)
      || dateKey(parseDateKey(key)) !== key) {
      workoutViewDate = today;
      showToast('日期无效，已回到今天');
    } else if (key > today) {
      workoutViewDate = today;
      showToast('不能补记未来日期');
    } else {
      workoutViewDate = key;
    }
    editingWorkoutKey = null;
    workoutDraft = [];
    workoutLastCache = null;
    workoutDraftNote = '';
    renderStrengthPage();
  }

  function workoutStatsForDate(date) {
    const log = state.workouts[date];
    const stats = { actionCount: 0, setCount: 0, volume: 0, parts: new Set(), actions: [] };
    if (!log || typeof log !== 'object') return stats;
    Object.entries(log).forEach(([key, entry]) => {
      const sets = workoutSetEntries(entry);
      if (!sets.length) return;
      const part = key.split(':')[0];
      stats.actionCount += 1;
      stats.setCount += sets.length;
      stats.parts.add(part);
      stats.volume += sets.reduce(
        (sum, set) => sum + (Number(set.weight) || 0) * (Number(set.reps) || 0),
        0
      );
      stats.actions.push({ key, entry, sets });
    });
    return stats;
  }

  function workoutSessionForDate(date) {
    const session = state.sessions && state.sessions[date];
    return session && typeof session === 'object' ? session : null;
  }

  function todaySession() {
    return workoutSessionForDate(dateKey());
  }

  function sessionElapsedMinutes(session) {
    if (!session || !session.start) return 0;
    const start = new Date(session.start).getTime();
    const end = session.end ? new Date(session.end).getTime() : Date.now();
    if (!Number.isFinite(start) || !Number.isFinite(end)) return 0;
    return Math.max(0, (end - start) / 60000);
  }

  function estimateWorkoutMinutes(stats, date = dateKey()) {
    if (!stats.actionCount) return 0;
    const session = state.sessions && state.sessions[date];
    const estimated = 8 + stats.setCount * 2.5 + stats.parts.size * 4;
    let live = 0;
    if (session && session.start) {
      live = session.end && Number(session.minutes)
        ? Number(session.minutes)
        : sessionElapsedMinutes(session);
    }
    const minutes = session && session.end && Number(session.minutes)
      ? live
      : Math.max(estimated, live);
    return clamp(Math.round(minutes), 10, 180);
  }

  function timeFromIso(iso) {
    const date = new Date(iso);
    if (!iso || Number.isNaN(date.getTime())) return currentClock();
    return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  }

  function syncWorkoutAutoExercise(date = dateKey()) {
    const stats = workoutStatsForDate(date);
    const list = Array.isArray(state.exercises[date]) ? [...state.exercises[date]] : [];
    const autoEntry = list.find((item) => item.auto || item.source === 'workout') || null;
    if (!stats.actionCount) {
      if (autoEntry) {
        state.exercises[date] = list.filter((item) => item !== autoEntry);
        saveState();
      }
      return null;
    }
    // 旧版本允许手动记「力量训练」，同步时合并成一条自动记录，避免重复计入。
    const manualStrength = list.find(
      (item) => !item.auto && item.source !== 'workout' && item.name === '力量训练'
    ) || null;
    const cleaned = list.filter((item) => item !== autoEntry && item !== manualStrength);
    const minutes = estimateWorkoutMinutes(stats, date);
    const kcal = calcBurnKcal(STRENGTH_MET, minutes);
    const session = state.sessions && state.sessions[date];
    const previous = autoEntry || manualStrength;
    const record = {
      id: `auto-workout-${date}`,
      auto: true,
      source: 'workout',
      name: '力量训练',
      emoji: '🏋️',
      met: STRENGTH_MET,
      category: '力量',
      intensity: 'normal',
      minutes,
      kcal,
      time: session && session.end ? timeFromIso(session.end) : (previous && previous.time) || currentClock(),
      detail: `${stats.actionCount} 个动作 · ${stats.setCount} 组`
        + (stats.volume > 0 ? ` · 容量 ${formatTrainingVolume(stats.volume)}` : '')
    };
    state.exercises[date] = [...cleaned, record];
    saveState();
    return record;
  }

  function workoutLastForKey(key, beforeDate = dateKey()) {
    const dates = Object.keys(state.workouts || {})
      .filter((date) => date < beforeDate)
      .sort((a, b) => b.localeCompare(a));
    for (const date of dates) {
      const entry = state.workouts[date] && state.workouts[date][key];
      const sets = workoutSetEntries(entry);
      if (sets.length) return { date, sets, entry };
    }
    return null;
  }

  function workoutPRForKey(key) {
    let maxWeight = 0;
    let maxReps = 0;
    let bestSet = null;
    Object.values(state.workouts || {}).forEach((log) => {
      if (!log || typeof log !== 'object') return;
      workoutSetEntries(log[key]).forEach((set) => {
        if (set.weight > maxWeight
          || (set.weight === maxWeight && set.reps > (bestSet ? bestSet.reps : 0))) {
          maxWeight = set.weight;
          bestSet = set;
        }
        maxReps = Math.max(maxReps, set.reps);
      });
    });
    return { maxWeight, maxReps, bestSet };
  }

  function workoutVolumeForDate(date, key) {
    const entry = state.workouts[date] && state.workouts[date][key];
    return workoutSetEntries(entry).reduce(
      (sum, set) => sum + (Number(set.weight) || 0) * (Number(set.reps) || 0),
      0
    );
  }

  function volumeBetween(start, end) {
    let total = 0;
    const cursor = new Date(start);
    while (cursor <= end) {
      const stats = workoutStatsForDate(dateKey(cursor));
      total += stats.volume;
      cursor.setDate(cursor.getDate() + 1);
    }
    return Math.round(total);
  }

  function parseSchemeDetail(scheme) {
    const source = String(scheme || '');
    const match = /(\d+)\s*组\s*×\s*(\d+)(?:\s*-\s*(\d+))?\s*(次|秒|米)?/.exec(source);
    const inferredUnit = /秒/.test(source) ? '秒' : /米/.test(source) ? '米' : '次';
    if (!match) {
      return { sets: 3, low: 8, high: 12, target: 10, unit: inferredUnit };
    }
    const low = Number(match[2]);
    const high = match[3] ? Number(match[3]) : low;
    return {
      sets: clamp(Number(match[1]), 1, 10),
      low,
      high,
      target: Math.round((low + high) / 2),
      unit: match[4] || inferredUnit
    };
  }

  function trimNumber(value) {
    const number = Number(value) || 0;
    return Number.isInteger(number) ? String(number) : number.toFixed(1);
  }

  function nextWeight(value) {
    const weight = Number(value) || 0;
    if (weight >= 60) return weight + 5;
    if (weight >= 20) return weight + 2.5;
    return weight + 1;
  }

  function workoutSummary(entry) {
    const sets = workoutSetEntries(entry);
    if (!sets.length) return '已完成 · 未记录组次';
    const unit = (entry && entry.unit) || '次';
    const hasWeight = unit !== '秒' && unit !== '米' && sets.some((set) => set.weight > 0);
    return sets.map((set) => {
      if (hasWeight) return `${formatWeight(set.weight)} × ${set.reps}`;
      return `${set.reps} ${unit}`;
    }).join(' / ');
  }

  function progressionAdvice(key, action) {
    const preset = parseSchemeDetail(action.scheme);
    const target = preset.high;
    if (!(target > 0)) return '';
    const dates = Object.keys(state.workouts || {})
      .filter((date) => workoutSetEntries(state.workouts[date] && state.workouts[date][key]).length)
      .sort((a, b) => b.localeCompare(a));
    if (dates.length < 2) return '';
    const latestSets = workoutSetEntries(state.workouts[dates[0]][key]);
    const weight = Math.max(...latestSets.map((set) => set.weight));
    if (!(weight > 0)) return '';
    const atWeight = latestSets.filter((set) => set.weight === weight);
    const latestDone = atWeight.length >= 2 && atWeight.every((set) => set.reps >= target);
    const prevSets = workoutSetEntries(state.workouts[dates[1]][key]);
    const previousDone = prevSets.some((set) => set.weight === weight && set.reps >= target);
    if (!latestDone || !previousDone) return '';
    return `连续两次在 ${formatWeight(weight)} 完成 ${target} 次，可以试试 ${formatWeight(nextWeight(weight))}`;
  }

  function substitutionFor(key) {
    const day = state.substitutions && state.substitutions[workoutViewDate];
    return (day && day[key]) || '';
  }

  function setSubstitution(key, name) {
    state.substitutions = state.substitutions || {};
    const day = { ...(state.substitutions[workoutViewDate] || {}) };
    if (name) day[key] = name;
    else delete day[key];
    state.substitutions[workoutViewDate] = day;
    saveState();
    renderTrainingPlanV2();
    showToast(name ? `器械被占，改做「${name}」` : '已恢复原动作');
  }

  function openWorkoutEditorV2(key, action) {
    const targetDate = workoutViewDate;
    const existing = state.workouts[targetDate] && state.workouts[targetDate][key];
    const existingSets = workoutSetEntries(existing);
    // 补记历史日期时，「上次」应取该日期之前最近一次，而不是今天之前（否则会带出更晚的记录）。
    const last = workoutLastForKey(key, targetDate);
    const preset = parseSchemeDetail(action.scheme);
    editingWorkoutKey = key;
    workoutLastCache = last;
    workoutDraftUnit = preset.unit;
    workoutDraftNote = (existing && existing.note) || '';
    if (existingSets.length) {
      workoutDraft = existingSets.map((set) => ({
        weight: set.weight ? formatWeightValue(set.weight) : '',
        reps: String(set.reps),
        rpe: set.rpe ? String(set.rpe) : ''
      }));
    } else if (last) {
      workoutDraft = last.sets.map((set) => ({
        weight: set.weight ? formatWeightValue(set.weight) : '',
        reps: String(set.reps),
        rpe: set.rpe ? String(set.rpe) : ''
      }));
    } else {
      workoutDraft = Array.from({ length: preset.sets }, () => ({
        weight: '',
        reps: String(preset.target),
        rpe: ''
      }));
    }
    renderTrainingPlanV2();
  }

  function addWorkoutSetV2() {
    if (workoutDraft.length >= 10) {
      showToast('最多记录 10 组');
      return;
    }
    const last = workoutDraft[workoutDraft.length - 1] || { weight: '', reps: '10', rpe: '' };
    workoutDraft.push({ ...last });
    renderTrainingPlanV2();
  }

  function removeWorkoutSetV2(index) {
    if (workoutDraft.length <= 1) return;
    workoutDraft.splice(index, 1);
    renderTrainingPlanV2();
  }

  function inheritLastWorkout() {
    if (!workoutLastCache || !workoutLastCache.sets.length) {
      showToast('还没有上次数据可以沿用');
      return;
    }
    workoutDraft = workoutLastCache.sets.map((set) => ({
      weight: set.weight ? formatWeightValue(set.weight) : '',
      reps: String(set.reps),
      rpe: set.rpe ? String(set.rpe) : ''
    }));
    renderTrainingPlanV2();
    showToast('已带入上次的重量与次数');
  }

  function updateWorkoutDraft(index, field, value) {
    if (!workoutDraft[index]) return;
    workoutDraft[index][field] = value;
  }

  // 单组数据归一化：手动编辑与跟练共用同一套换算口径（单位、小数位、取值范围）。
  function normalizeWorkoutSetV2(set, unit) {
    const reps = Math.round(Number(set && set.reps));
    const weight = unit === '秒' || unit === '米'
      ? 0
      : Math.max(0, displayToKg(Number(set && set.weight) || 0));
    const rpe = Math.round(Number(set && set.rpe) || 0);
    return {
      weight: Math.round(weight * 10) / 10,
      reps: Math.min(Math.max(reps, 0), 999),
      rpe: clamp(rpe, 0, 10)
    };
  }

  function saveWorkoutV2(key, action) {
    const targetDate = workoutViewDate;
    const sets = workoutDraft
      .map((set) => normalizeWorkoutSetV2(set, workoutDraftUnit))
      .filter((set) => set.reps >= 1);
    if (!sets.length) {
      showToast('请至少填写一组有效的重量或次数');
      return;
    }
    const beforePR = workoutPRForKey(key);
    const label = substitutionFor(key) || action.name;
    const log = { ...(state.workouts[targetDate] || {}) };
    log[key] = {
      sets,
      unit: workoutDraftUnit,
      note: workoutDraftNote.trim().slice(0, 120),
      label,
      updatedAt: Date.now()
    };
    state.workouts[targetDate] = log;
    saveState();
    const auto = syncWorkoutAutoExercise(targetDate);
    editingWorkoutKey = null;
    workoutDraft = [];
    workoutLastCache = null;
    workoutDraftNote = '';
    renderStrengthPage();
    renderAfterWorkoutChange(auto);
    const afterPR = workoutPRForKey(key);
    const unit = workoutDraftUnit === '秒' ? '秒' : '次';
    if (afterPR.maxWeight > beforePR.maxWeight && afterPR.maxWeight > 0) {
      showToast(`新 PR：${label} ${formatWeight(afterPR.maxWeight)} × ${afterPR.bestSet.reps} ${unit}`);
    } else if (afterPR.maxReps > beforePR.maxReps) {
      showToast(`新 PR：${label} ${afterPR.maxReps} ${unit}`);
    } else {
      showToast(`已记录 ${sets.length} 组${auto ? ` · 自动计入 ${formatNumber(auto.kcal)} kcal` : ''}`);
    }
  }

  // 跟练追加一组：写入结构与手动保存一致，保留已有组次与备注，避免出现第二套数据。
  function appendWorkoutSetV2(key, action, rawSet, unit) {
    const normalized = normalizeWorkoutSetV2(rawSet, unit);
    if (normalized.reps < 1) return null;
    const targetDate = workoutViewDate;
    const entry = state.workouts[targetDate] && state.workouts[targetDate][key];
    const sets = [...workoutSetEntries(entry), normalized];
    const label = substitutionFor(key) || action.name;
    const log = { ...(state.workouts[targetDate] || {}) };
    log[key] = {
      ...(entry && entry !== true ? entry : {}),
      sets,
      unit,
      note: (entry && entry !== true && entry.note) || '',
      label,
      updatedAt: Date.now()
    };
    state.workouts[targetDate] = log;
    saveState();
    const auto = syncWorkoutAutoExercise(targetDate);
    renderAfterWorkoutChange(auto);
    return { sets, auto };
  }

  function clearWorkoutV2(key) {
    const targetDate = workoutViewDate;
    const log = { ...(state.workouts[targetDate] || {}) };
    delete log[key];
    state.workouts[targetDate] = log;
    saveState();
    syncWorkoutAutoExercise(targetDate);
    editingWorkoutKey = null;
    workoutDraft = [];
    workoutLastCache = null;
    workoutDraftNote = '';
    renderStrengthPage();
    renderAfterWorkoutChange();
    showToast('已取消该动作记录');
  }

  function renderAfterWorkoutChange(autoRecord) {
    renderActivityOverview();
    renderActivityStats();
    renderExerciseList();
    if (autoRecord && page === 'activity' && activityTab === 'cardio') {
      /* 自动记录已在运动清单中展示，这里只更新统计。 */
    }
  }

  function renderWorkoutEditorV2(action, key, done) {
    const last = workoutLastCache;
    const advice = progressionAdvice(key, action);
    const lastText = last
      ? `上次 ${formatWeight(last.sets[0].weight)} × ${last.sets[0].reps}（${trainingDateLabel(last.date)}）`
      : '第一次记录这个动作，先保留 1-2 次余力';
    const unit = workoutDraftUnit;
    const showWeight = unit !== '秒' && unit !== '米';
    const substitution = substitutionFor(key);
    return `
      <div class="set-editor" data-key="${escapeHtml(key)}">
        <div class="set-editor-head">
          <span>记录重量 × 次数 · ${escapeHtml(substitution || action.name)}</span>
          <small>${escapeHtml(action.level)} · 组间休息 ${action.rest} 秒</small>
        </div>
        <div class="last-hint">
          <span>${escapeHtml(lastText)}</span>
          ${last ? '<button type="button" data-workout-action="inherit-last">一键沿用</button>' : ''}
        </div>
        ${advice ? `<div class="progress-advice">${escapeHtml(advice)}</div>` : ''}
        <div class="set-rows">
          ${workoutDraft.map((set, index) => `
            <div class="set-row weight-row">
              <span class="set-index">第 ${index + 1} 组</span>
              ${showWeight ? `<div class="set-input">
                <input type="number" min="0" max="500" step="0.5" inputmode="decimal"
                  value="${escapeHtml(set.weight)}" data-set-field="weight" data-set-index="${index}"
                  placeholder="${action.equipment === '徒手' ? '负重' : '重量'}"
                  aria-label="第 ${index + 1} 组重量">
                <span>${weightUnit()}</span>
              </div>` : ''}
              <div class="set-input">
                <input type="number" min="1" max="999" inputmode="numeric"
                  value="${escapeHtml(set.reps)}" data-set-field="reps" data-set-index="${index}"
                  aria-label="第 ${index + 1} 组${unit}">
                <span>${unit}</span>
              </div>
              <div class="set-input set-rpe">
                <input type="number" min="1" max="10" inputmode="numeric"
                  value="${escapeHtml(set.rpe)}" data-set-field="rpe" data-set-index="${index}"
                  placeholder="可选" aria-label="第 ${index + 1} 组 RPE">
                <span>RPE</span>
              </div>
              <button class="finish-set-btn" type="button" data-workout-action="finish-set"
                data-set-index="${index}">完成本组</button>
              ${workoutDraft.length > 1
                ? `<button class="set-remove" type="button" data-workout-action="remove-set"
                  data-set-index="${index}" aria-label="删除第 ${index + 1} 组">×</button>`
                : ''}
            </div>`).join('')}
        </div>
        <div class="set-note-row">
          <input type="text" maxlength="120" data-workout-field="note"
            value="${escapeHtml(workoutDraftNote)}" placeholder="备注：例如今天肩不舒服，或动作感受">
        </div>
        <div class="substitute-row">
          <span>器械被占？</span>
          ${action.alternatives.map((name) => `
            <button type="button" data-workout-sub="${escapeHtml(name)}">${escapeHtml(name)}</button>
          `).join('')}
          ${substitution ? '<button type="button" class="restore" data-workout-sub="">恢复原动作</button>' : ''}
        </div>
        <div class="set-editor-actions">
          <button class="btn btn-ghost btn-sm" type="button" data-workout-action="add-set">+ 添加一组</button>
          ${done ? '<button class="btn btn-ghost btn-sm" type="button" data-workout-action="clear">取消记录</button>' : ''}
          <button class="btn btn-primary btn-sm" type="button" data-workout-action="save">保存记录</button>
        </div>
      </div>`;
  }

  function renderTrainingPlanV2() {
    const part = TRAINING_PLANS[selectedBodyPart] || TRAINING_PLANS.chest;
    const plan = planInfoFor(parseDateKey(workoutViewDate));
    const log = workoutLogForDate(workoutViewDate);
    const canFollow = workoutViewIsToday();
    const entries = getTrainingActionEntries(selectedBodyPart, selectedTrainingLevel, workoutViewDate);
    const levelMeta = TRAINING_LEVELS[selectedTrainingLevel] || TRAINING_LEVELS.standard;
    const recommended = plan.parts.includes(selectedBodyPart);
    if ($('#planLabel')) $('#planLabel').textContent = `${part.name}训练`;
    if ($('#planMeta')) {
      $('#planMeta').textContent = `${entries.length} 个动作 · 建议 ${levelMeta.minutes} 分钟`;
    }
    const recPill = $('#trainingPlanPill');
    if (recPill) {
      recPill.textContent = recommended
        ? (canFollow ? '今日计划' : '当日计划')
        : '可选部位';
      recPill.className = recommended ? 'pill pill-green' : 'pill';
    }
    if (!$('#trainingList')) return;
    $('#trainingList').innerHTML = entries.map(({ action, index, extra }, position) => {
      const key = workoutKey(selectedBodyPart, action.name);
      const entry = log[key];
      const done = workoutIsDone(entry);
      const editing = key === editingWorkoutKey;
      const substituted = substitutionFor(key);
      const summary = done ? workoutSummary(entry) : '';
      const note = entry && entry.note ? entry.note : '';
      const pr = workoutPRForKey(key);
      const advice = progressionAdvice(key, action);
      const volume = workoutVolumeForDate(workoutViewDate, key);
      return `
        <div class="training-item${done ? ' done' : ''}${editing ? ' editing' : ''}${extra ? ' self-added' : ''}"
          data-key="${escapeHtml(key)}" data-action-index="${index}"
          role="button" tabindex="0" aria-pressed="${done}"
          aria-label="${escapeHtml(action.name)}，${done ? '已完成，点击修改' : '点击记录重量和次数'}">
          <span class="training-index">${pad(position + 1)}</span>
          <div class="training-info">
            <div class="training-title-row">
              <strong>${escapeHtml(substituted || action.name)}</strong>
              <span class="difficulty-tag ${escapeHtml(action.levelClass)}">${escapeHtml(action.level)}</span>
              ${extra ? '<span class="self-tag">自选</span>' : ''}
              ${done ? '<span class="done-tag">已完成</span>' : ''}
            </div>
            <small>${escapeHtml(action.equipment)} · ${escapeHtml(action.scheme)}</small>
            <p>${escapeHtml(action.tip)}</p>
            ${summary ? `<div class="training-sets">${escapeHtml(summary)}</div>` : ''}
            <div class="training-meta-row">
              ${volume > 0 ? `<span class="meta-chip">容量 ${formatTrainingVolume(volume)}</span>` : ''}
              ${pr.maxWeight > 0
                ? `<span class="meta-chip">PR ${formatWeight(pr.maxWeight)} / ${pr.maxReps} 次</span>`
                : (pr.maxReps > 0 ? `<span class="meta-chip">PR ${pr.maxReps} 次</span>` : '')}
              ${advice ? '<span class="meta-chip green">可以加重量了</span>' : ''}
            </div>
            ${note ? `<small class="training-note">备注：${escapeHtml(note)}</small>` : ''}
            <div class="training-action-row">
              <button class="text-mini follow-entry${canFollow ? '' : ' is-disabled'}" type="button"
                data-workout-follow aria-disabled="${canFollow ? 'false' : 'true'}">跟练</button>
              <button class="text-mini" type="button" data-workout-demo="${escapeHtml(action.name)}">演示</button>
              ${action.alternatives.slice(0, 2).map((name) => `
                <button class="text-mini" type="button" data-workout-sub="${escapeHtml(name)}">换${escapeHtml(name)}</button>
              `).join('')}
              ${substituted ? '<button class="text-mini restore" type="button" data-workout-sub="">恢复</button>' : ''}
            </div>
          </div>
          <div class="muscle-map" title="高亮部分为目标肌肉">${muscleMapSvg(action.muscles)}</div>
          <span class="training-check${done ? ' done' : ''}" aria-hidden="true">✓</span>
        </div>
        ${editing ? renderWorkoutEditorV2(action, key, done) : ''}`;
    }).join('');
  }

  function getTrainingActionEntries(partKey, level = 'standard', date = workoutViewDate) {
    const part = TRAINING_PLANS[partKey] || TRAINING_PLANS.chest;
    const all = part.actions.map((action, index) => ({ action, index }));
    let templateEntries;
    if (level === 'full') templateEntries = all;
    else if (level === 'beginner') {
      const preferred = BEGINNER_ACTIONS[partKey] || [];
      const chosen = preferred
        .map((name) => all.find((entry) => entry.action.name === name))
        .filter(Boolean);
      templateEntries = chosen.length ? chosen : all.slice(0, 4);
    } else {
      templateEntries = all.slice(0, 6);
    }
    // 自选动作追加在模板动作之后，标 extra 供渲染「自选」标签；
    // 只与「当前级别实际显示的动作」去重，当前级别未展示的模板动作仍可自选加入
    const shownNames = new Set(templateEntries.map((entry) => entry.action.name));
    const extras = extraActionsForDate(date)
      .filter((item) => item.partKey === partKey && !shownNames.has(item.name))
      .map((item, offset) => ({
        action: hydrateExtraAction(item),
        index: all.length + offset,
        extra: true
      }));
    return [...templateEntries, ...extras];
  }

  function renderPlanCard() {
    const container = $('#planCardContent');
    if (!container) return;
    const plan = todayPlanInfo();
    const hasPlan = Boolean(state.trainingPlan);

    if (!hasPlan || planEditorOpen) {
      const templateKey = TRAINING_TEMPLATES[planDraft.template]
        ? planDraft.template
        : 'ppl';
      const template = TRAINING_TEMPLATES[templateKey];
      const frequency = template.frequencies.includes(Number(planDraft.frequency))
        ? Number(planDraft.frequency)
        : template.frequencies[0];
      planDraft = { template: templateKey, frequency };
      container.innerHTML = `
        <div class="card-top">
          <div>
            <span class="card-label">周计划</span>
            <p class="card-title-sm">先排计划，再决定今天练什么</p>
          </div>
          ${hasPlan ? '<button class="text-link" type="button" data-plan-action="cancel-edit">取消调整</button>' : '<span class="pill">设置一次</span>'}
        </div>
        <h2 class="plan-editor-title">把训练排进一周</h2>
        <p class="plan-editor-sub">选一个模板和每周训练次数，系统会生成周一至周日的安排；临时换课只影响当天。</p>
        <div class="plan-template-grid">
          ${Object.entries(TRAINING_TEMPLATES).map(([key, item]) => `
            <button class="plan-template${key === templateKey ? ' active' : ''}" type="button" data-template="${key}">
              <strong>${escapeHtml(item.name)}</strong>
              <span>${escapeHtml(item.hint)}</span>
            </button>`).join('')}
        </div>
        <div class="plan-frequency-row">
          <span>每周训练</span>
          ${template.frequencies.map((count) => `
            <button class="plan-frequency${count === frequency ? ' active' : ''}" type="button"
              data-frequency="${count}">${count} 次</button>`).join('')}
        </div>
        <div class="plan-editor-actions">
          <button class="btn btn-primary" type="button" data-plan-action="save">生成周计划</button>
        </div>
        <p class="plan-editor-note">之后可在同一张卡片里调整计划，或为今天临时换课。</p>`;
      return;
    }

    const template = TRAINING_TEMPLATES[state.trainingPlan.template] || TRAINING_TEMPLATES.ppl;
    const schedule = state.trainingPlan.schedule || {};
    const isTrainingDay = plan.parts.length > 0;
    const override = Boolean(plan.override);
    const monday = startOfWeek(new Date());
    const weekHtml = WEEKDAY_ORDER.map((weekday) => {
      const type = schedule[weekday] || 'rest';
      const info = TRAINING_DAY_TYPES[type] || TRAINING_DAY_TYPES.rest;
      const offset = (weekday + 6) % 7;
      const date = addDays(monday, offset);
      const key = dateKey(date);
      const isToday = key === dateKey();
      const done = workoutStatsForDate(key).actionCount > 0;
      return `
        <div class="week-plan-day${isToday ? ' today' : ''}${type === 'rest' ? ' rest' : ''}${done ? ' done' : ''}">
          <span>周${WEEKDAY_NAMES[weekday]}</span>
          <strong>${type === 'rest' ? '休' : escapeHtml(info.name)}</strong>
          <small>${done ? '✓ 已练' : type === 'rest' ? '恢复' : `${date.getMonth() + 1}/${date.getDate()}`}</small>
        </div>`;
    }).join('');

    container.innerHTML = `
      <div class="card-top">
        <div>
          <span class="card-label">本周计划</span>
          <p class="card-title-sm">${escapeHtml(template.name)} · 每周 ${state.trainingPlan.frequency || 3} 次</p>
        </div>
        <button class="text-link" type="button" data-plan-action="edit">调整计划</button>
      </div>
      <div class="plan-today${isTrainingDay ? '' : ' rest'}">
        <span class="plan-today-emoji">${plan.emoji || '📋'}</span>
        <div class="plan-today-info">
          <small>${isTrainingDay ? '今天练什么' : '今天怎么安排'}</small>
          <h2>${isTrainingDay ? `今天：${escapeHtml(plan.name)}` : '今天休息'}</h2>
          <p>${escapeHtml(plan.label)}</p>
          <div class="plan-parts">
            ${plan.parts.map((key) => `<span>${escapeHtml(plannedPartName(key))}</span>`).join('')}
            ${override ? '<span class="override-tag">临时换课</span>' : ''}
          </div>
        </div>
        ${isTrainingDay
          ? `<button class="btn btn-primary btn-sm" type="button" data-plan-action="start-today">开始练${escapeHtml(plan.name)}</button>`
          : '<span class="rest-note">散步、拉伸或轻松活动<br>恢复也是训练的一部分</span>'}
      </div>
      <div class="week-plan-strip">${weekHtml}</div>
      <div class="plan-tools">
        <label for="planOverrideSelect">临时换课</label>
        <select id="planOverrideSelect">
          ${Object.entries(TRAINING_DAY_TYPES).map(([key, info]) => `
            <option value="${key}"${plan.override && plan.type === key ? ' selected' : ''}>
              ${key === 'rest' ? '改成休息' : escapeHtml(info.label)}
            </option>`).join('')}
        </select>
        <button class="btn btn-ghost btn-sm" type="button" data-plan-action="apply-override">应用</button>
        ${override ? '<button class="btn btn-ghost btn-sm" type="button" data-plan-action="restore-override">恢复原计划</button>' : ''}
      </div>
      <p class="plan-editor-note">连续两周跳过某个部位时，这里会提醒一次；休息日首页不会再出现「今天还没训练」。</p>`;
  }

  function selectTrainingPart(partKey) {
    if (!TRAINING_PLANS[partKey]) return;
    selectedBodyPart = partKey;
    editingWorkoutKey = null;
    workoutDraft = [];
    workoutLastCache = null;
    workoutDraftNote = '';
    renderTrainingBodyPartsV2();
    renderTrainingPlanV2();
    renderStrengthNotices();
  }

  function formatSessionClock(seconds) {
    const total = Math.max(0, Math.round(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(secs)}`;
    return `${pad(minutes)}:${pad(secs)}`;
  }

  function updateSessionElapsedText() {
    const el = $('#sessionElapsed');
    const session = todaySession();
    if (!el || !session || !session.start || session.end) return;
    el.textContent = formatSessionClock(sessionElapsedMinutes(session) * 60);
  }

  function ensureSessionLoop() {
    if (sessionLoop) {
      clearInterval(sessionLoop);
      sessionLoop = null;
    }
    const session = todaySession();
    if (session && session.start && !session.end) {
      sessionLoop = setInterval(updateSessionElapsedText, 1000);
      updateSessionElapsedText();
    }
  }

  function renderSessionCard() {
    const body = $('#sessionBody');
    const pill = $('#sessionPill');
    if (!body || !pill) return;
    const session = workoutSessionForDate(workoutViewDate);
    const isToday = workoutViewIsToday();
    if (!session || !session.start) {
      if (!isToday) {
        pill.textContent = '补记日';
        pill.className = 'pill';
        body.innerHTML = `
          <p class="session-hint">计时只记录今天的真实训练时长；补记历史请直接记录组次，不计时。</p>`;
        ensureSessionLoop();
        return;
      }
      pill.textContent = '未开始';
      pill.className = 'pill';
      body.innerHTML = `
        <p class="session-hint">开始后按实际时长更新力量消耗；不开始也能凭组数估算。</p>
        <button class="btn btn-primary btn-sm" type="button" data-session-action="start">开始训练计时</button>`;
      ensureSessionLoop();
      return;
    }
    if (!session.end) {
      pill.textContent = '进行中';
      pill.className = 'pill pill-green';
      body.innerHTML = `
        <div class="session-live">
          <strong id="sessionElapsed">${formatSessionClock(sessionElapsedMinutes(session) * 60)}</strong>
          <span>已训练时长</span>
        </div>
        <p class="session-hint">组间休息计时器在页面右下角，切换 tab 不会中断。</p>
        <button class="btn btn-ghost btn-sm" type="button" data-session-action="finish">结束训练</button>`;
      ensureSessionLoop();
      return;
    }
    const minutes = Number(session.minutes) || Math.round(sessionElapsedMinutes(session));
    pill.textContent = `已完成 ${minutes} 分钟`;
    pill.className = 'pill pill-green';
    body.innerHTML = `
      <div class="session-done">
        <strong>${minutes}<span>分钟</span></strong>
        ${session.feeling
          ? `<p>“${escapeHtml(session.feeling)}”</p>`
          : `<p>${isToday ? '今天结束了，记得做 5 分钟拉伸。' : '当日训练已结束。'}</p>`}
      </div>
      <p class="session-hint">本次训练消耗已按实际时长同步到运动清单。</p>`;
    ensureSessionLoop();
  }

  function startWorkoutSession() {
    if (!workoutViewIsToday()) {
      showToast('计时仅限今天');
      return;
    }
    const session = todaySession();
    if (session && session.start && !session.end) {
      showToast('训练计时已经在进行');
      return;
    }
    state.sessions = state.sessions || {};
    state.sessions[dateKey()] = {
      start: new Date().toISOString(),
      end: null,
      minutes: null,
      feeling: ''
    };
    saveState();
    renderSessionCard();
    showToast('开始计时，结束后自动更新力量消耗');
  }

  function finishWorkoutSession() {
    const session = todaySession();
    if (!session || !session.start || session.end) return;
    const end = new Date();
    const minutes = Math.max(1, Math.round(sessionElapsedMinutes({
      start: session.start,
      end: end.toISOString()
    })));
    const feelingInput = $('#sessionFeeling');
    session.end = end.toISOString();
    session.minutes = minutes;
    session.feeling = feelingInput ? feelingInput.value.trim().slice(0, 80) : '';
    state.sessions[dateKey()] = session;
    saveState();
    syncWorkoutAutoExercise();
    const wrap = $('#sessionFeelingWrap');
    if (wrap) wrap.hidden = true;
    renderStrengthPage();
    renderAfterWorkoutChange();
    showToast(`本次训练 ${minutes} 分钟，消耗已更新`);
  }

  function renderRestTimer() {
    const timer = $('#restTimer');
    if (!timer) return;
    timer.hidden = !restTimer.visible;
    if (!restTimer.visible) return;
    const time = $('#restTimerTime');
    const label = $('#restTimerLabel');
    const bar = $('#restTimerBar');
    if (time) time.textContent = formatSessionClock(restTimer.remaining);
    if (label) label.textContent = restTimer.running ? restTimer.label : '休息结束';
    if (bar) {
      const percent = restTimer.total > 0
        ? Math.max(0, Math.min(100, (restTimer.remaining / restTimer.total) * 100))
        : 0;
      bar.style.width = `${percent}%`;
    }
    timer.classList.toggle('running', restTimer.running);
    renderFollowRest();
  }

  function finishRestTimer() {
    if (restTimerLoop) {
      clearInterval(restTimerLoop);
      restTimerLoop = null;
    }
    restTimer.running = false;
    restTimer.remaining = 0;
    // 跟练休息结束：复用同一个计时器驱动弹层进入下一组，不再另起一套计时。
    if (followState && followState.phase === 'rest') {
      followState.phase = 'work';
      restTimer.visible = false;
      renderRestTimer();
      renderFollowOverlay();
      return;
    }
    renderRestTimer();
    showToast(`${restTimer.label}结束，开始下一组`);
  }

  function tickRestTimer() {
    if (!restTimer.running) return;
    const remaining = Math.max(0, Math.ceil((restTimer.endsAt - Date.now()) / 1000));
    restTimer.remaining = remaining;
    if (remaining <= 0) {
      finishRestTimer();
      return;
    }
    renderRestTimer();
  }

  function startRestTimer(seconds, label = '组间休息') {
    if (restTimerLoop) clearInterval(restTimerLoop);
    const total = clamp(Math.round(Number(seconds) || 90), 10, 900);
    restTimer = {
      total,
      remaining: total,
      endsAt: Date.now() + total * 1000,
      label,
      running: true,
      visible: true
    };
    renderRestTimer();
    restTimerLoop = setInterval(tickRestTimer, 250);
  }

  function adjustRestTimer(delta) {
    if (!restTimer.visible) return;
    const next = clamp(restTimer.remaining + delta, 0, 900);
    restTimer.remaining = next;
    restTimer.total = Math.max(restTimer.total, next);
    if (next <= 0) {
      finishRestTimer();
      return;
    }
    if (restTimer.running) restTimer.endsAt = Date.now() + next * 1000;
    renderRestTimer();
  }

  function closeRestTimer() {
    if (restTimerLoop) {
      clearInterval(restTimerLoop);
      restTimerLoop = null;
    }
    restTimer.running = false;
    restTimer.visible = false;
    renderRestTimer();
    // 跟练休息阶段被手动跳过/关闭：同样推进到下一组。
    if (followState && followState.phase === 'rest') {
      followState.phase = 'work';
      renderFollowOverlay();
    }
  }

  /* 跟练模式：一次只显示当前动作与当前组，写入复用 appendWorkoutSetV2，休息复用 restTimer。 */

  function followPrefill() {
    if (!followState) return { weight: '', reps: '' };
    const key = followState.key;
    const preset = parseSchemeDetail(followState.action.scheme);
    const todayEntry = state.workouts[dateKey()] && state.workouts[dateKey()][key];
    const todaySets = workoutSetEntries(todayEntry);
    const last = workoutLastForKey(key);
    // 今日已记录的组优先（手动记录或中途退出后再进），其次上次训练，最后用目标次数下限。
    const reference = todaySets.length
      ? todaySets[todaySets.length - 1]
      : (last && last.sets.length ? last.sets[last.sets.length - 1] : null);
    return {
      weight: reference && reference.weight > 0 ? formatWeightValue(reference.weight) : '',
      reps: reference && reference.reps > 0 ? String(reference.reps) : String(preset.low)
    };
  }

  function renderFollowRest() {
    if (!followState || followState.phase !== 'rest' || !followDialog) return;
    const overlay = followDialog.overlay;
    const time = overlay.querySelector('[data-follow-rest-time]');
    const bar = overlay.querySelector('[data-follow-rest-bar]');
    if (time) time.textContent = formatSessionClock(restTimer.remaining);
    if (bar) {
      const percent = restTimer.total > 0
        ? Math.max(0, Math.min(100, (restTimer.remaining / restTimer.total) * 100))
        : 0;
      bar.style.width = `${percent}%`;
    }
  }

  function renderFollowOverlay() {
    if (!followState || !followDialog) return;
    const overlay = followDialog.overlay;
    const head = overlay.querySelector('[data-follow-head]');
    const body = overlay.querySelector('[data-follow-body]');
    const foot = overlay.querySelector('[data-follow-foot]');
    if (!head || !body || !foot) return;
    const action = followState.action;
    const preset = parseSchemeDetail(action.scheme);
    const showWeight = preset.unit !== '秒' && preset.unit !== '米';
    const cursor = followState.phase === 'complete'
      ? followState.totalSets
      : Math.min(followState.cursor, followState.totalSets);
    const label = substitutionFor(followState.key) || action.name;

    head.innerHTML = `
      <div class="follow-head-main">
        <span class="card-label">跟练模式</span>
        <h2>${escapeHtml(label)}</h2>
        <p>${escapeHtml(action.equipment)} · ${escapeHtml(action.scheme)} · 组间休息 ${action.rest} 秒</p>
      </div>
      <div class="follow-progress"><strong>第 ${cursor}</strong> / ${followState.totalSets} 组</div>`;

    if (followState.phase === 'complete') {
      body.innerHTML = `
        <div class="follow-complete">
          <span class="follow-complete-emoji" aria-hidden="true">🎉</span>
          <h3>完成 · 共 ${followState.totalSets} 组</h3>
          <p>本次组次与容量已计入今日训练，关闭后列表会标记为已完成。</p>
        </div>`;
      foot.innerHTML = `
        <div class="follow-actions">
          <button class="btn btn-primary" type="button" data-follow-action="done">关闭</button>
        </div>
        <div class="follow-sub-actions">
          <button class="text-mini" type="button" data-follow-action="skip-action">跳过这个动作</button>
        </div>`;
      return;
    }

    if (followState.phase === 'rest') {
      const percent = restTimer.total > 0
        ? Math.max(0, Math.min(100, (restTimer.remaining / restTimer.total) * 100))
        : 0;
      const next = Math.min(cursor + 1, followState.totalSets);
      body.innerHTML = `
        <div class="follow-rest">
          <span class="follow-rest-label">组间休息</span>
          <strong class="follow-rest-time" data-follow-rest-time>${formatSessionClock(restTimer.remaining)}</strong>
          <div class="rest-timer-track"><i data-follow-rest-bar style="width:${percent}%"></i></div>
          <p>休息结束后自动进入第 ${next} 组</p>
        </div>`;
      foot.innerHTML = `
        <div class="follow-actions">
          <button class="btn btn-ghost" type="button" data-follow-action="skip-rest">跳过休息</button>
        </div>
        <div class="follow-sub-actions">
          <button class="text-mini" type="button" data-follow-action="skip-action">跳过这个动作</button>
          <button class="text-mini" type="button" data-follow-action="exit">退出</button>
        </div>`;
      return;
    }

    const prefill = followPrefill();
    const repsLabel = preset.unit === '次' ? '次数' : preset.unit === '秒' ? '时长' : '距离';
    body.innerHTML = `
      <div class="follow-target">
        <div class="follow-target-row">
          <span>本组目标</span>
          <strong>${escapeHtml(action.scheme)}</strong>
        </div>
        <p>${escapeHtml(action.tip)}</p>
      </div>
      <div class="follow-inputs${showWeight ? '' : ' single'}">
        ${showWeight ? `<label class="follow-field">
          <span>重量</span>
          <i>
            <input type="number" min="0" max="500" step="0.5" inputmode="decimal"
              value="${escapeHtml(prefill.weight)}" data-follow-field="weight"
              placeholder="${action.equipment === '徒手' ? '负重' : '重量'}" aria-label="本组重量">
            <em>${weightUnit()}</em>
          </i>
        </label>` : ''}
        <label class="follow-field">
          <span>${repsLabel}</span>
          <i>
            <input type="number" min="1" max="999" inputmode="numeric"
              value="${escapeHtml(prefill.reps)}" data-follow-field="reps" aria-label="本组${preset.unit}">
            <em>${preset.unit}</em>
          </i>
        </label>
      </div>
      <p class="follow-hint">点「完成这一组」后自动开始 ${action.rest} 秒组间休息。</p>`;
    foot.innerHTML = `
      <div class="follow-actions">
        <button class="btn btn-primary" type="button" data-follow-action="complete">完成这一组</button>
      </div>
      <div class="follow-sub-actions">
        <button class="text-mini" type="button" data-follow-action="skip-action">跳过这个动作</button>
        <button class="text-mini" type="button" data-follow-action="exit">退出</button>
      </div>`;
  }

  function endFollowRest() {
    if (!followState || followState.phase !== 'rest') return;
    followState.phase = 'work';
    closeRestTimer();
    renderFollowOverlay();
  }

  function completeFollowSet() {
    if (!followState || followState.phase !== 'work' || !followDialog) return;
    const { action, key } = followState;
    const preset = parseSchemeDetail(action.scheme);
    const overlay = followDialog.overlay;
    const weightField = overlay.querySelector('[data-follow-field="weight"]');
    const repsField = overlay.querySelector('[data-follow-field="reps"]');
    const reps = Math.round(Number(repsField && repsField.value));
    if (!(reps >= 1)) {
      showToast('请填写本组次数');
      if (repsField) repsField.focus();
      return;
    }
    const result = appendWorkoutSetV2(key, action, {
      weight: weightField ? weightField.value : '',
      reps,
      rpe: ''
    }, preset.unit);
    if (!result) {
      showToast('请填写本组次数');
      if (repsField) repsField.focus();
      return;
    }
    followState.cursor += 1;
    if (followState.cursor > followState.totalSets) {
      followState.phase = 'complete';
      renderFollowOverlay();
      showToast(`「${substitutionFor(key) || action.name}」完成 ${followState.totalSets} 组`);
      return;
    }
    followState.phase = 'rest';
    startRestTimer(action.rest, `休息 · ${substitutionFor(key) || action.name}`);
    renderFollowOverlay();
    renderFollowRest();
  }

  function followFollowClosed() {
    const wasResting = followState && followState.phase === 'rest';
    followState = null;
    followDialog = null;
    if (wasResting && restTimer.visible) closeRestTimer();
    if (page === 'activity' && activityTab === 'strength') {
      renderTrainingPlanV2();
      renderStrengthStatsV2();
      renderTrainingHistoryV2();
    }
  }

  function closeFollowMode() {
    if (followDialog) followDialog.close();
    else followFollowClosed();
  }

  function bindFollowDialogEvents() {
    if (!followDialog) return;
    const overlay = followDialog.overlay;
    overlay.addEventListener('click', (event) => {
      const button = event.target.closest('[data-follow-action]');
      if (!button) return;
      const type = button.dataset.followAction;
      if (type === 'complete') completeFollowSet();
      else if (type === 'skip-rest') endFollowRest();
      else if (type === 'skip-action') closeFollowMode();
      else if (type === 'exit') closeFollowMode();
      else if (type === 'done') closeFollowMode();
    });
    overlay.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter') return;
      const field = event.target.closest('[data-follow-field]');
      if (!field) return;
      event.preventDefault();
      completeFollowSet();
    });
  }

  function openFollowMode(key, action) {
    if (followDialog) closeFollowMode();
    const preset = parseSchemeDetail(action.scheme);
    const todayEntry = state.workouts[dateKey()] && state.workouts[dateKey()][key];
    const doneCount = workoutSetEntries(todayEntry).length;
    followState = {
      key,
      action,
      partKey: key.split(':')[0] || selectedBodyPart,
      totalSets: preset.sets,
      cursor: Math.min(doneCount + 1, preset.sets + 1),
      phase: doneCount >= preset.sets ? 'complete' : 'work'
    };
    followDialog = openOverlayDialog(`
      <div class="follow-head" data-follow-head></div>
      <div class="follow-body" data-follow-body></div>
      <div class="follow-foot" data-follow-foot></div>`, 'follow-dialog', followFollowClosed);
    bindFollowDialogEvents();
    renderFollowOverlay();
  }

  function renderWarmupList() {
    const container = $('#warmupList');
    if (!container) return;
    container.innerHTML = WARMUP_ACTIONS.map((action) => `
      <div class="warmup-item">
        <span class="warmup-emoji">${action.emoji}</span>
        <div class="warmup-info">
          <strong>${escapeHtml(action.name)}</strong>
          <small>${escapeHtml(action.duration)}</small>
          <p>${escapeHtml(action.tip)}</p>
          <button class="text-mini" type="button" data-timer-seconds="${action.seconds}"
            data-timer-label="${escapeHtml(action.name)}">开始 ${formatSessionClock(action.seconds)}</button>
        </div>
      </div>`).join('');
  }

  function renderCooldownList() {
    const container = $('#cooldownList');
    const toggle = $('#cooldownToggle');
    if (!container || !toggle) return;
    container.hidden = !cooldownOpen;
    toggle.setAttribute('aria-expanded', String(cooldownOpen));
    toggle.innerHTML = `训练后 5 分钟拉伸 <span>${cooldownOpen ? '收起 ↑' : '展开 ↓'}</span>`;
    container.innerHTML = COOLDOWN_ACTIONS.map((action) => `
      <div class="cooldown-item">
        <span>${action.emoji}</span>
        <div>
          <strong>${escapeHtml(action.name)}</strong>
          <small>${escapeHtml(action.tip)}</small>
        </div>
        <button class="text-mini" type="button" data-timer-seconds="${action.seconds}"
          data-timer-label="${escapeHtml(action.name)}">开始 1:00</button>
      </div>`).join('');
  }

  function lastTrainedDateForPart(partKey) {
    const dates = Object.keys(state.workouts || {}).filter((date) => {
      const log = state.workouts[date];
      return log && typeof log === 'object'
        && Object.entries(log).some(([key, entry]) => key.startsWith(`${partKey}:`) && workoutIsDone(entry));
    });
    return dates.sort((a, b) => b.localeCompare(a))[0] || null;
  }

  function dayDiffFromToday(key) {
    if (!key) return null;
    const target = parseDateKey(key);
    const today = parseDateKey(dateKey());
    return Math.floor((today - target) / 86400000);
  }

  function renderStrengthNotices() {
    const container = $('#strengthNotices');
    if (!container) return;
    const messages = [];
    const today = dateKey();
    const partKey = selectedBodyPart;
    const part = TRAINING_PLANS[partKey];
    const lastPartDate = lastTrainedDateForPart(partKey);
    const hoursSince = lastPartDate
      ? (Date.now() - parseDateKey(lastPartDate).getTime()) / 3600000
      : null;
    if (lastPartDate && lastPartDate !== today && hoursSince != null && hoursSince < 48) {
      messages.push({
        tone: 'warn',
        text: `${part.name}在 ${Math.max(1, Math.round(hoursSince))} 小时前刚练过。同一肌群建议间隔 48 小时，今天可改练其他部位或降低强度。`
      });
    }

    const plannedParts = planPartsForWeek();
    const skipped = [];
    plannedParts.forEach((key) => {
      const last = lastTrainedDateForPart(key);
      const days = dayDiffFromToday(last);
      if (last && days != null && days >= 14) {
        skipped.push({ key, days });
      }
    });
    if (skipped.length) {
      messages.push({
        tone: 'warn',
        text: skipped.map((item) => `${plannedPartName(item.key)}已经 ${item.days} 天没练`).join('；')
          + '。今天可以优先补上，或调整周计划。'
      });
      const shown = Array.isArray(state.planNotices[today]) ? state.planNotices[today] : [];
      const fresh = skipped.filter((item) => !shown.includes(`skip:${item.key}`));
      if (fresh.length) {
        state.planNotices[today] = [...shown, ...fresh.map((item) => `skip:${item.key}`)];
        saveState();
        setTimeout(() => {
          showToast(`${fresh.map((item) => `${plannedPartName(item.key)}已 ${item.days} 天没练`).join('，')}，今天优先补上？`);
        }, 350);
      }
    }

    const pains = Array.isArray(state.painLogs)
      ? state.painLogs.filter((item) => item && item.date === today)
      : [];
    pains.forEach((item) => {
      messages.push({
        tone: 'danger',
        text: `已记录${item.area || '身体'}不适${item.note ? `：${item.note}` : ''}。今天建议休息，持续、加重或伴随肿胀麻木请及时就医。`
      });
    });

    if (!messages.length) {
      container.innerHTML = '<p class="notices-empty">没有异常提示。训练中如出现疼痛请立即停止，不要硬撑。</p>';
      return;
    }
    container.innerHTML = messages.map((item) => `
      <div class="safety-notice ${item.tone}">${escapeHtml(item.text)}</div>`).join('');
  }

  function openPainDialog() {
    const dialog = openOverlayDialog(`
      <span class="confirm-icon" aria-hidden="true">🩹</span>
      <div class="confirm-body">
        <h2>记录疼痛 / 不适</h2>
        <p>疼痛不是需要「克服」的信号。出现疼痛时先停止训练；持续或加重请就医。</p>
        <label class="pain-field">部位
          <select id="painArea">
            ${['肩', '肘', '腕', '腰', '髋', '膝', '踝', '其他'].map((area) => `<option value="${area}">${area}</option>`).join('')}
          </select>
        </label>
        <label class="pain-field">具体感受（可选）
          <textarea id="painNote" maxlength="160" rows="3" placeholder="例如：右肩推举到底时刺痛"></textarea>
        </label>
      </div>
      <div class="confirm-actions">
        <button class="btn btn-ghost" type="button" data-pain-cancel>取消</button>
        <button class="btn btn-primary" type="button" data-pain-save>保存记录</button>
      </div>`, 'pain-dialog');
    const { overlay, close } = dialog;
    overlay.querySelector('[data-pain-cancel]').addEventListener('click', close);
    overlay.querySelector('[data-pain-save]').addEventListener('click', () => {
      const area = overlay.querySelector('#painArea').value || '其他';
      const note = overlay.querySelector('#painNote').value.trim().slice(0, 160);
      state.painLogs = Array.isArray(state.painLogs) ? state.painLogs : [];
      state.painLogs.push({
        date: dateKey(),
        area,
        note,
        at: new Date().toISOString()
      });
      state.painLogs = state.painLogs.slice(-30);
      saveState();
      close();
      renderStrengthNotices();
      showToast(`${area}不适已记录：今天建议休息，持续或加重请就医`);
    });
  }

  function findTrainingAction(name) {
    for (const part of Object.values(TRAINING_PLANS)) {
      const action = part.actions.find((item) => item.name === name);
      if (action) return action;
    }
    return null;
  }

  // 自选动作（T-027）：只影响渲染，不改 TRAINING_PLANS；数据缺失时从动作库同名条目补全，
  // 保证肌肉图、难度、组间休息、替代动作与模板动作行为一致
  function extraActionsForDate(date) {
    const list = state.extraActions && state.extraActions[date];
    return Array.isArray(list) ? list : [];
  }

  function hydrateExtraAction(extra) {
    const base = findTrainingAction(extra.name);
    const action = base
      ? { ...base, muscles: Array.isArray(base.muscles) ? base.muscles.slice() : [] }
      : {
        name: extra.name,
        equipment: '徒手',
        scheme: '3 组 × 10-12 次',
        tip: '',
        muscles: [],
        level: '新手',
        levelClass: 'beginner',
        rest: 90,
        demo: inferActionDemo(extra.name),
        alternatives: [],
        points: [],
        mistake: ''
      };
    action.name = extra.name;
    if (extra.scheme) action.scheme = extra.scheme;
    if (extra.tip) action.tip = extra.tip;
    if (Array.isArray(extra.muscles) && extra.muscles.length) {
      action.muscles = extra.muscles.slice();
    }
    return action;
  }

  // 统一解析训练动作：先查模板，再查该日期的自选动作；渲染、记录、跟练、替换共用
  function resolveTrainingAction(partKey, name, date = workoutViewDate) {
    const part = TRAINING_PLANS[partKey];
    if (part) {
      const template = part.actions.find((item) => item.name === name);
      if (template) return template;
    }
    const extra = extraActionsForDate(date).find(
      (item) => item.partKey === partKey && item.name === name
    );
    return extra ? hydrateExtraAction(extra) : null;
  }

  function openActionDemo(name) {
    const action = findTrainingAction(name);
    if (!action) return;
    const planPart = Object.entries(TRAINING_PLANS)
      .find(([, part]) => part.actions.some((item) => item.name === name));
    const partName = planPart ? TRAINING_PLANS[planPart[0]].name : '';
    const dialog = openOverlayDialog(`
      <div class="demo-dialog-head">
        <div>
          <span class="card-label">动作演示</span>
          <h2>${escapeHtml(action.name)}</h2>
          <p>${escapeHtml(partName)} · ${escapeHtml(action.equipment)} · ${escapeHtml(action.scheme)}</p>
        </div>
        <button class="demo-close" type="button" data-close aria-label="关闭演示">×</button>
      </div>
      <div class="demo-stage demo-motion-${escapeHtml(action.demo)}">
        <div class="demo-figure" aria-hidden="true">
          <span class="demo-head"></span>
          <span class="demo-torso"></span>
          <span class="demo-arm"></span>
          <span class="demo-leg"></span>
        </div>
        <span class="demo-loop">15 秒循环示意</span>
      </div>
      <div class="demo-tags">
        <span class="difficulty-tag ${escapeHtml(action.levelClass)}">${escapeHtml(action.level)}</span>
        <span class="meta-chip">休息 ${action.rest} 秒</span>
        <span class="meta-chip">${escapeHtml(action.equipment)}</span>
      </div>
      <div class="demo-section">
        <h3>动作要点</h3>
        <ul>${action.points.map((point) => `<li>${escapeHtml(point)}</li>`).join('')}</ul>
      </div>
      <div class="demo-section demo-mistake">
        <h3>常见错误</h3>
        <p>${escapeHtml(action.mistake)}</p>
      </div>
      <div class="demo-section">
        <h3>器械被占时</h3>
        <p>${action.alternatives.map((item) => escapeHtml(item)).join(' · ')}</p>
      </div>
      <div class="demo-actions">
        <button class="btn btn-primary" type="button" data-close>知道了</button>
      </div>
      <p class="demo-note">动画为动作轨迹示意，不替代教练指导；出现疼痛请停止。</p>`, 'demo-dialog');
    dialog.overlay.querySelectorAll('[data-close]').forEach((button) => {
      button.addEventListener('click', dialog.close);
    });
  }

  function renderTrainingBodyPartsV2() {
    const container = $('#bodyParts');
    if (!container) return;
    const log = workoutLogForDate(workoutViewDate);
    const plan = planInfoFor(parseDateKey(workoutViewDate));
    const recommended = new Set(plan.parts || []);
    container.innerHTML = Object.entries(TRAINING_PLANS).map(([key, part]) => {
      // 计数与训练列表同口径：当前训练级别显示的动作 + 今日自选动作
      const entries = getTrainingActionEntries(key, selectedTrainingLevel, workoutViewDate);
      const done = entries.filter(
        (entry) => workoutIsDone(log[workoutKey(key, entry.action.name)])
      ).length;
      const total = entries.length;
      const active = key === selectedBodyPart;
      return `
        <button class="body-part${active ? ' active' : ''}" type="button" data-part="${key}"
          aria-pressed="${active}">
          <span class="body-part-top"><span class="body-emoji">${part.emoji}</span>
            ${recommended.has(key) ? '<span class="reco-tag">计划</span>' : ''}
          </span>
          <span class="body-name">${escapeHtml(part.name)}</span>
          <small>${done}/${total} 完成</small>
        </button>`;
    }).join('');

    const levelSwitch = $('#trainingLevelSwitch');
    if (levelSwitch) {
      levelSwitch.innerHTML = Object.entries(TRAINING_LEVELS).map(([key, meta]) => `
        <button class="level-option${key === selectedTrainingLevel ? ' active' : ''}" type="button"
          data-level="${key}" aria-pressed="${key === selectedTrainingLevel}">
          <strong>${meta.name}</strong>
          <small>${meta.hint}</small>
        </button>`).join('');
    }

    const part = TRAINING_PLANS[selectedBodyPart] || TRAINING_PLANS.chest;
    const entries = getTrainingActionEntries(selectedBodyPart, selectedTrainingLevel, workoutViewDate);
    const levelMeta = TRAINING_LEVELS[selectedTrainingLevel] || TRAINING_LEVELS.standard;
    if ($('#trainingPartHint')) {
      $('#trainingPartHint').textContent = `${selectedTrainingLevel === 'beginner' ? '新手从 4 个动作开始，不用一次做完所有动作。' : ''}`
        + `当前方案 ${entries.length} 个动作，约 ${levelMeta.minutes} 分钟；组间休息默认大肌群 90-120 秒、孤立动作 60 秒。`;
    }
    const stats = workoutStatsForDate(workoutViewDate);
    const isToday = workoutViewIsToday();
    const pill = $('#trainingDonePill');
    if (pill) {
      if (stats.actionCount) {
        pill.textContent = `${isToday ? '今日' : '当日'}完成 ${stats.actionCount} 个动作 · 容量 ${formatTrainingVolume(stats.volume)}`;
        pill.className = 'pill pill-green';
      } else if (plan.parts.length) {
        pill.textContent = `${isToday ? '今天' : '当日'}练${plan.name} · 约 ${levelMeta.minutes} 分钟`;
        pill.className = 'pill';
      } else {
        pill.textContent = isToday ? '今天休息 · 恢复也是训练' : '当日没有训练计划';
        pill.className = 'pill';
      }
    }
    if ($('#trainingDate')) $('#trainingDate').textContent = dayLabel(workoutViewDate);
    if ($('#planLabel') && !$('#planLabel').textContent) {
      $('#planLabel').textContent = `${part.name}训练`;
    }
  }

  function renderStrengthStatsV2() {
    const container = $('#strengthStatsBody');
    if (!container) return;
    const isToday = workoutViewIsToday();
    const stats = workoutStatsForDate(workoutViewDate);
    const session = workoutSessionForDate(workoutViewDate);
    const sessionMinutes = session && session.minutes
      ? Number(session.minutes)
      : session && session.start && !session.end
        ? Math.round(sessionElapsedMinutes(session))
        : 0;
    // 「本周容量」按所选日期所在周计算，补记历史时不会误显示今天的周数据。
    const currentStart = startOfWeek(parseDateKey(workoutViewDate));
    const currentEnd = addDays(currentStart, 6);
    const prevStart = addDays(currentStart, -7);
    const prevEnd = addDays(currentStart, -1);
    const currentVolume = volumeBetween(currentStart, currentEnd);
    const prevVolume = volumeBetween(prevStart, prevEnd);
    const delta = prevVolume > 0
      ? Math.round(((currentVolume - prevVolume) / prevVolume) * 100)
      : null;
    let weekSessions = 0;
    for (let offset = 0; offset < 7; offset += 1) {
      if (workoutStatsForDate(dateKey(addDays(currentStart, offset))).actionCount > 0) {
        weekSessions += 1;
      }
    }
    const deltaText = delta == null
      ? (currentVolume ? '上周还没有可对比的容量' : '完成动作后开始统计')
      : `较上周 ${delta > 0 ? '+' : ''}${delta}%`;
    container.innerHTML = `
      <div class="strength-stat-grid">
        <div class="strength-stat"><small>${isToday ? '今日' : '当日'}动作</small><strong>${stats.actionCount}<span>个</span></strong></div>
        <div class="strength-stat"><small>完成组数</small><strong>${stats.setCount}<span>组</span></strong></div>
        <div class="strength-stat"><small>${isToday ? '今日' : '当日'}容量</small><strong>${formatTrainingVolume(stats.volume)}</strong></div>
        <div class="strength-stat"><small>本周容量</small><strong>${formatTrainingVolume(currentVolume)}</strong>
          <em class="${delta != null && delta < 0 ? 'down' : 'up'}">${deltaText}</em>
        </div>
      </div>
      <p class="strength-compare">连续训练 ${trainingWeekStreak()} 周 · 本周已练 ${weekSessions} 天`
        + `${sessionMinutes ? ` · ${isToday ? '今天' : '当日'}计时 ${sessionMinutes} 分钟` : ''}</p>`;
  }

  function renderTrainingHistoryV2() {
    const container = $('#trainingHistoryList');
    if (!container) return;
    const entries = Object.entries(state.workouts || {})
      .map(([date, log]) => {
        if (!log || typeof log !== 'object') return null;
        const actions = Object.entries(log)
          .filter(([, entry]) => workoutIsDone(entry))
          .map(([key, entry]) => {
            const label = workoutEntryLabel(entry, key);
            const sets = workoutSetEntries(entry);
            const volume = sets.reduce(
              (sum, set) => sum + (Number(set.weight) || 0) * (Number(set.reps) || 0),
              0
            );
            const pr = workoutPRForKey(key);
            return {
              key,
              label,
              sets,
              unit: entry.unit || '次',
              volume,
              pr,
              note: entry.note || ''
            };
          });
        if (!actions.length) return null;
        const stats = workoutStatsForDate(date);
        const session = state.sessions && state.sessions[date];
        return { date, actions, volume: stats.volume, session };
      })
      .filter(Boolean)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 10);

    if (!entries.length) {
      container.innerHTML = '<p class="history-empty">还没有力量训练记录。完成一组重量 × 次数后，这里会显示容量、PR 和历史对比。</p>';
      return;
    }

    container.innerHTML = entries.map((entry) => {
      const isSelected = entry.date === workoutViewDate;
      const feeling = entry.session && entry.session.feeling
        ? `<p class="history-feeling">“${escapeHtml(entry.session.feeling)}”</p>`
        : '';
      return `
        <div class="history-day${isSelected ? ' selected' : ''}">
          <div class="history-day-head">
            <strong>${trainingDateLabel(entry.date)}</strong>
            <span class="pill ${isSelected ? 'pill-green' : ''}">容量 ${formatTrainingVolume(entry.volume)}</span>
          </div>
          <div class="history-rows">
            ${entry.actions.map((action) => `
              <div class="history-row">
                <div class="history-row-main">
                  <strong>${escapeHtml(action.label)}</strong>
                  <small>${escapeHtml(workoutSummary({ sets: action.sets, unit: action.unit }))}</small>
                </div>
                <div class="history-row-meta">
                  ${action.volume > 0 ? `<span>容量 ${formatTrainingVolume(action.volume)}</span>` : ''}
                  ${action.pr.maxWeight > 0
                    ? `<span class="pr-tag">PR ${formatWeight(action.pr.maxWeight)} / ${action.pr.maxReps} 次</span>`
                    : (action.pr.maxReps > 0 ? `<span class="pr-tag">PR ${action.pr.maxReps} 次</span>` : '')}
                </div>
                ${action.note ? `<small class="history-note">备注：${escapeHtml(action.note)}</small>` : ''}
              </div>`).join('')}
          </div>
          ${feeling}
        </div>`;
    }).join('');
  }

  /* ------------------------------------------------------------------------
     动作库（T-020）：把现有 TRAINING_PLANS 整理成可按部位、器械、难度筛选的只读列表
     ------------------------------------------------------------------------ */

  const LIBRARY_PART_OPTIONS = [
    { key: 'all', label: '全部' },
    { key: 'chest', label: '胸' },
    { key: 'back', label: '背' },
    { key: 'legs', label: '腿' },
    { key: 'shoulders', label: '肩' },
    { key: 'arms', label: '手臂' },
    { key: 'core', label: '核心' },
    { key: 'glutes', label: '臀' },
    { key: 'full', label: '全身' }
  ];
  const LIBRARY_EQUIPMENT_OPTIONS = ['全部', '徒手', '哑铃', '杠铃', '器械', '绳索', '壶铃', '药球'];
  const LIBRARY_LEVEL_OPTIONS = ['全部', '新手', '进阶', '高阶'];

  function buildActionLibrary() {
    if (actionLibraryCache) return actionLibraryCache;
    const map = new Map();
    Object.entries(TRAINING_PLANS).forEach(([partKey, part]) => {
      (part.actions || []).forEach((action) => {
        const existing = map.get(action.name);
        if (existing) {
          if (!existing.partKeys.includes(partKey)) existing.partKeys.push(partKey);
          if (!existing.partNames.includes(part.name)) existing.partNames.push(part.name);
          if (action.scheme && existing.scheme && action.scheme !== existing.scheme) {
            existing.schemeDiff = true;
          }
          return;
        }
        map.set(action.name, {
          name: action.name,
          partKeys: [partKey],
          partNames: [part.name],
          equipment: action.equipment || '',
          level: action.level || '',
          levelClass: action.levelClass || '',
          scheme: action.scheme || '',
          tip: action.tip || '',
          points: Array.isArray(action.points) ? action.points.slice() : [],
          alternatives: Array.isArray(action.alternatives) ? action.alternatives.slice() : [],
          muscles: Array.isArray(action.muscles) ? action.muscles.slice() : [],
          schemeDiff: false
        });
      });
    });
    actionLibraryCache = Array.from(map.values());
    return actionLibraryCache;
  }

  function actionLibraryEntry(name) {
    return buildActionLibrary().find((action) => action.name === name) || null;
  }

  function isFavoriteAction(name) {
    return normalizeFavoriteActions(state.favoriteActions).includes(name);
  }

  // 加入今日训练（T-027）：只追加到 state.extraActions[今天]，不改 TRAINING_PLANS 与周计划模板
  function addActionToToday(partKey, name) {
    if (guardDemoWrite()) return;
    const part = TRAINING_PLANS[partKey];
    const library = actionLibraryEntry(name);
    if (!part || !library) return;
    const today = dateKey();
    state.extraActions = normalizeExtraActions(state.extraActions);
    const list = Array.isArray(state.extraActions[today]) ? state.extraActions[today] : [];
    // 去重口径以「今日训练列表当前显示的动作」为准：当前级别没展示的模板动作仍可加入，
    // 已在列表里的（模板当前方案或更早加入的自选）才提示已存在
    const visibleNames = new Set(
      getTrainingActionEntries(partKey, selectedTrainingLevel, today).map((entry) => entry.action.name)
    );
    const existing = list.some((item) => item.name === name);
    if (visibleNames.has(name) || existing) {
      showToast('已在今日训练中');
      return;
    }
    const base = findTrainingAction(name) || library;
    const muscles = Array.isArray(library.muscles) && library.muscles.length
      ? library.muscles
      : (Array.isArray(base.muscles) ? base.muscles : []);
    list.push({
      partKey,
      name,
      scheme: library.scheme || base.scheme || '',
      tip: library.tip || base.tip || '',
      muscles: muscles.slice()
    });
    state.extraActions[today] = list;
    saveState();
    showToast(`已加入${part.name}今日训练，切到「力量训练」即可记录组次`);
  }

  // 从动作库卡片加入：筛选到具体部位时归到该部位，否则归到动作的第一个部位
  function addActionFromLibrary(name) {
    const entry = actionLibraryEntry(name);
    if (!entry || !entry.partKeys.length) return;
    const partKey = libraryFilter.part !== 'all' && entry.partKeys.includes(libraryFilter.part)
      ? libraryFilter.part
      : entry.partKeys[0];
    addActionToToday(partKey, name);
  }

  function toggleFavoriteAction(name) {
    if (guardDemoWrite()) return;
    if (!actionLibraryEntry(name)) return;
    state.favoriteActions = normalizeFavoriteActions(state.favoriteActions);
    const index = state.favoriteActions.indexOf(name);
    if (index >= 0) {
      state.favoriteActions.splice(index, 1);
      showToast(`已取消收藏 ${name}`);
    } else {
      state.favoriteActions.push(name);
      showToast(`已收藏 ${name}`);
    }
    saveState();
    renderLibraryGrid();
  }

  function filterActionLibrary() {
    const term = libraryFilter.term.trim();
    return buildActionLibrary().filter((action) => {
      if (libraryFilter.favorite && !isFavoriteAction(action.name)) return false;
      if (libraryFilter.part !== 'all' && !action.partKeys.includes(libraryFilter.part)) return false;
      if (libraryFilter.equipment !== 'all' && action.equipment !== libraryFilter.equipment) return false;
      if (libraryFilter.level !== 'all' && action.level !== libraryFilter.level) return false;
      if (term && !action.name.includes(term)) return false;
      return true;
    });
  }

  function renderLibraryFilters() {
    const container = $('#actionLibraryFilters');
    if (!container) return;
    const renderGroup = (label, groupKey, options, current) => `
      <div class="action-library-filter-row">
        <span class="action-library-filter-label">${label}</span>
        <div class="filter-chips">
          ${options.map((option) => {
            const value = typeof option === 'string' ? option : option.key;
            const text = typeof option === 'string' ? option : option.label;
            const active = value === current;
            return `<button class="chip${active ? ' active' : ''}" type="button"
              data-lib-group="${groupKey}" data-lib-value="${escapeHtml(value)}"
              aria-pressed="${active}">${escapeHtml(text)}</button>`;
          }).join('')}
        </div>
      </div>`;
    container.innerHTML = [
      `<div class="action-library-filter-row">
        <span class="action-library-filter-label">收藏</span>
        <div class="filter-chips">
          <button class="chip${libraryFilter.favorite ? ' active' : ''}" type="button"
            data-lib-favorite="1" aria-pressed="${libraryFilter.favorite}">★ 收藏</button>
        </div>
      </div>`,
      renderGroup('部位', 'part', LIBRARY_PART_OPTIONS, libraryFilter.part),
      renderGroup('器械', 'equipment', LIBRARY_EQUIPMENT_OPTIONS, libraryFilter.equipment),
      renderGroup('难度', 'level', LIBRARY_LEVEL_OPTIONS, libraryFilter.level)
    ].join('');
  }

  function renderLibraryGrid() {
    const grid = $('#actionLibraryGrid');
    const empty = $('#actionLibraryEmpty');
    const countPill = $('#actionLibraryCount');
    if (!grid) return;
    const list = filterActionLibrary();
    if (countPill) countPill.textContent = `${list.length} 个动作`;
    if (!list.length) {
      grid.innerHTML = '';
      if (empty) {
        empty.hidden = false;
        const icon = empty.querySelector('.empty-icon');
        const text = empty.querySelector('p');
        if (libraryFilter.favorite && !normalizeFavoriteActions(state.favoriteActions).length) {
          if (icon) icon.textContent = '⭐';
          if (text) text.textContent = '还没有收藏动作，点动作卡右上角 ☆ 收藏常练的动作';
        } else if (libraryFilter.favorite) {
          if (icon) icon.textContent = '🔍';
          if (text) text.textContent = '收藏里没有符合当前筛选的动作，试试放宽筛选';
        } else {
          if (icon) icon.textContent = '🔍';
          if (text) text.textContent = '没有符合条件的动作，试试放宽筛选';
        }
      }
      return;
    }
    if (empty) empty.hidden = true;
    const favorites = normalizeFavoriteActions(state.favoriteActions);
    grid.innerHTML = list.map((action) => {
      const parts = action.partNames.join(' / ');
      const altText = action.alternatives.length ? action.alternatives.join('、') : '暂无推荐';
      const favorited = favorites.includes(action.name);
      return `
        <article class="action-card" data-action-name="${escapeHtml(action.name)}"
          data-expanded="false" tabindex="0" role="button" aria-expanded="false">
          <div class="action-card-head">
            <div class="action-card-title">
              <strong>${escapeHtml(action.name)}</strong>
              <div class="action-card-tags">
                <span class="action-tag action-tag-equipment">${escapeHtml(action.equipment || '—')}</span>
                <span class="action-tag action-tag-level ${escapeHtml(action.levelClass || '')}">${escapeHtml(action.level || '—')}</span>
              </div>
            </div>
            <div class="action-card-side">
              <span class="action-card-scheme">${escapeHtml(action.scheme || '—')}</span>
              <button class="action-star${favorited ? ' active' : ''}" type="button"
                data-lib-fav="${escapeHtml(action.name)}" aria-pressed="${favorited}"
                aria-label="${favorited ? '取消收藏' : '收藏'}${escapeHtml(action.name)}">${favorited ? '★' : '☆'}</button>
            </div>
          </div>
          <p class="action-card-parts">${escapeHtml(parts)}</p>
          <p class="action-card-tip">${escapeHtml(action.tip || '')}</p>
          <div class="action-card-actions">
            <button class="action-add-btn" type="button" data-lib-add="${escapeHtml(action.name)}">＋ 加入今日训练</button>
          </div>
          <div class="action-card-detail" hidden>
            <ul class="action-points">
              ${action.points.map((point) => `<li>${escapeHtml(point)}</li>`).join('')}
            </ul>
            <p class="action-alts"><span>替代动作</span>${escapeHtml(altText)}</p>
            ${action.schemeDiff ? '<p class="action-scheme-note">不同部位下组次可能不同，此处按第一个部位展示。</p>' : ''}
          </div>
        </article>`;
    }).join('');
  }

  function renderLibrary() {
    renderLibraryFilters();
    renderLibraryGrid();
  }

  function renderStrengthDateNav() {
    const label = $('#strengthDateLabel');
    if (label) label.textContent = dayLabel(workoutViewDate);
    const next = $('#strengthNextDay');
    if (next) next.disabled = workoutViewIsToday();
    const backfill = $('#strengthBackfill');
    if (backfill) backfill.hidden = workoutViewIsToday();
    const picker = $('#strengthDatePicker');
    if (picker && picker.value !== workoutViewDate) picker.value = workoutViewDate;
  }

  function renderStrengthPage() {
    if (!$('#planCardContent')) return;
    renderStrengthDateNav();
    renderPlanCard();
    renderSessionCard();
    renderStrengthNotices();
    renderWarmupList();
    renderCooldownList();
    renderTrainingBodyPartsV2();
    renderTrainingPlanV2();
    renderStrengthStatsV2();
    renderTrainingHistoryV2();
  }

  function initActivityPage() {
    workoutViewDate = dateKey();
    selectedTrainingLevel = ['beginner', 'standard', 'full'].includes(
      state.settings && state.settings.trainingLevel
    ) ? state.settings.trainingLevel : 'standard';
    const plan = todayPlanInfo();
    if (plan.parts.length && !plan.parts.includes(selectedBodyPart)) {
      selectedBodyPart = plan.parts[0];
    }
    planDraft = {
      template: state.trainingPlan && TRAINING_TEMPLATES[state.trainingPlan.template]
        ? state.trainingPlan.template
        : 'ppl',
      frequency: state.trainingPlan && state.trainingPlan.frequency
        ? state.trainingPlan.frequency
        : 3
    };
    editingExerciseId = null;
    editingWorkoutKey = null;
    workoutDraft = [];
    workoutLastCache = null;
    workoutDraftNote = '';
    activityTab = activityTabFromUrl();
    // 力量训练日期导航（T-025）：‹ 前一天 / 点日期弹原生选择器 / › 后一天（今天时禁用）/ 回到今天
    const strengthPrev = $('#strengthPrevDay');
    if (strengthPrev) {
      strengthPrev.addEventListener('click', () => {
        setWorkoutViewDate(dateKey(addDays(parseDateKey(workoutViewDate), -1)));
      });
    }
    const strengthNext = $('#strengthNextDay');
    if (strengthNext) {
      strengthNext.addEventListener('click', () => {
        setWorkoutViewDate(dateKey(addDays(parseDateKey(workoutViewDate), 1)));
      });
    }
    const strengthBack = $('#strengthBackToToday');
    if (strengthBack) {
      strengthBack.addEventListener('click', () => setWorkoutViewDate(dateKey()));
    }
    const strengthDateBtn = $('#strengthDateBtn');
    const strengthPicker = $('#strengthDatePicker');
    if (strengthPicker) strengthPicker.max = dateKey();
    if (strengthDateBtn && strengthPicker) {
      strengthDateBtn.addEventListener('click', () => {
        try {
          if (typeof strengthPicker.showPicker === 'function') strengthPicker.showPicker();
          else strengthPicker.focus();
        } catch (error) {
          strengthPicker.focus();
        }
      });
      strengthPicker.addEventListener('change', () => {
        if (!strengthPicker.value) return;
        setWorkoutViewDate(strengthPicker.value);
      });
    }
    renderActivityPage();
    setActivityTab(activityTab, false);

    const tabs = $('.activity-tabs');
    if (tabs) {
      tabs.addEventListener('click', (event) => {
        const button = event.target.closest('.activity-tab');
        if (!button) return;
        setActivityTab(button.dataset.tab);
      });
    }

    const periodToggle = $('#activityPeriodToggle');
    if (periodToggle) {
      periodToggle.addEventListener('click', (event) => {
        const button = event.target.closest('.period-btn');
        if (!button) return;
        activityPeriod = button.dataset.period === 'month' ? 'month' : 'week';
        renderActivityStats();
      });
    }

    const statsBody = $('#activityStatsBody');
    if (statsBody) {
      statsBody.addEventListener('click', (event) => {
        if (event.target.closest('#saveStepsBtn')) saveSteps();
      });
      statsBody.addEventListener('keydown', (event) => {
        if (event.target.closest('#stepsInput') && event.key === 'Enter') {
          event.preventDefault();
          saveSteps();
        }
      });
    }

    const categoryChips = $('#exerciseCategoryChips');
    if (categoryChips) {
      categoryChips.addEventListener('click', (event) => {
        const button = event.target.closest('[data-category]');
        if (!button) return;
        exerciseCategoryFilter = button.dataset.category;
        const visible = visibleExerciseOptions();
        if (!visible.some((item) => item.name === selectedExercise)) {
          selectedExercise = visible.length ? visible[0].name : '快走';
        }
        renderExercisePicker();
        updateActivityPreview();
      });
    }

    const exercisePicker = $('#exercisePicker');
    if (exercisePicker) {
      exercisePicker.addEventListener('click', (event) => {
        const button = event.target.closest('[data-name]');
        if (!button) return;
        selectExerciseByName(button.dataset.name);
      });
    }

    const intensityRow = $('#intensityRow');
    if (intensityRow) {
      intensityRow.addEventListener('click', (event) => {
        const button = event.target.closest('[data-intensity]');
        if (!button) return;
        selectedIntensity = button.dataset.intensity;
        updateActivityPreview();
      });
    }

    const paceRow = $('#paceRow');
    if (paceRow) {
      paceRow.addEventListener('click', (event) => {
        const button = event.target.closest('[data-pace]');
        if (!button) return;
        selectedPace = button.dataset.pace;
        updateActivityPreview();
      });
    }

    const minutesInput = $('#exerciseMinutes');
    if (minutesInput) minutesInput.addEventListener('input', updateActivityPreview);
    if (minutesInput) {
      minutesInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          addExerciseRecord();
        }
      });
    }

    const addExerciseBtn = $('#addExerciseBtn');
    if (addExerciseBtn) addExerciseBtn.addEventListener('click', addExerciseRecord);

    const customToggle = $('#toggleCustomForm');
    if (customToggle) {
      customToggle.addEventListener('click', () => {
        const form = $('#customForm');
        if (!form) return;
        form.hidden = !form.hidden;
        customToggle.setAttribute('aria-expanded', String(!form.hidden));
        if (!form.hidden) {
          const minutesField = $('#customMinutes');
          if (minutesField && minutesInput) minutesField.value = minutesInput.value || '30';
        }
      });
    }

    const saveCustomBtn = $('#saveCustomExerciseBtn');
    if (saveCustomBtn) saveCustomBtn.addEventListener('click', saveCustomExerciseFromForm);

    const customList = $('#customExerciseList');
    if (customList) {
      customList.addEventListener('click', (event) => {
        const button = event.target.closest('[data-custom-remove]');
        if (button) removeCustomExercise(button.dataset.customRemove);
      });
    }

    const exerciseList = $('#exerciseList');
    if (exerciseList) {
      exerciseList.addEventListener('click', (event) => {
        const button = event.target.closest('[data-exercise-action]');
        if (!button) return;
        const action = button.dataset.exerciseAction;
        const id = button.dataset.id
          || (button.closest('.exercise-inline-editor') && button.closest('.exercise-inline-editor').dataset.editId);
        if (action === 'edit') {
          editingExerciseId = id;
          renderExerciseList();
        } else if (action === 'remove') {
          removeExerciseRecord(id);
        } else if (action === 'save') {
          saveExerciseEdit(id);
        } else if (action === 'cancel') {
          editingExerciseId = null;
          renderExerciseList();
        }
      });
    }

    const planCard = $('#planCardContent');
    if (planCard) {
      planCard.addEventListener('click', (event) => {
        const templateButton = event.target.closest('[data-template]');
        if (templateButton) {
          planDraft.template = templateButton.dataset.template;
          const template = TRAINING_TEMPLATES[planDraft.template];
          if (template && !template.frequencies.includes(Number(planDraft.frequency))) {
            planDraft.frequency = template.frequencies[0];
          }
          renderPlanCard();
          return;
        }
        const frequencyButton = event.target.closest('[data-frequency]');
        if (frequencyButton) {
          planDraft.frequency = Number(frequencyButton.dataset.frequency);
          renderPlanCard();
          return;
        }
        const planButton = event.target.closest('[data-plan-action]');
        if (!planButton) return;
        const action = planButton.dataset.planAction;
        if (action === 'save') {
          saveTrainingPlanFromEditor();
        } else if (action === 'edit') {
          planEditorOpen = true;
          planDraft = {
            template: state.trainingPlan && state.trainingPlan.template
              ? state.trainingPlan.template
              : 'ppl',
            frequency: state.trainingPlan && state.trainingPlan.frequency
              ? state.trainingPlan.frequency
              : 3
          };
          renderPlanCard();
        } else if (action === 'cancel-edit') {
          planEditorOpen = false;
          renderPlanCard();
        } else if (action === 'start-today') {
          const todayPlan = todayPlanInfo();
          if (todayPlan.parts.length) {
            selectTrainingPart(todayPlan.parts[0]);
            const target = $('.training-plan');
            if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        } else if (action === 'apply-override') {
          const select = $('#planOverrideSelect');
          if (select) applyPlanOverride(select.value);
        } else if (action === 'restore-override') {
          restorePlanOverride();
        }
      });
    }

    const sessionBody = $('#sessionBody');
    if (sessionBody) {
      sessionBody.addEventListener('click', (event) => {
        const button = event.target.closest('[data-session-action]');
        if (!button) return;
        if (button.dataset.sessionAction === 'start') startWorkoutSession();
        if (button.dataset.sessionAction === 'finish') {
          const wrap = $('#sessionFeelingWrap');
          if (wrap) {
            wrap.hidden = false;
            const feeling = $('#sessionFeeling');
            if (feeling) feeling.focus();
          }
        }
      });
    }
    const confirmFinish = $('#confirmFinishBtn');
    if (confirmFinish) confirmFinish.addEventListener('click', finishWorkoutSession);
    const cancelFinish = $('#cancelFinishBtn');
    if (cancelFinish) {
      cancelFinish.addEventListener('click', () => {
        const wrap = $('#sessionFeelingWrap');
        if (wrap) wrap.hidden = true;
      });
    }

    const painBtn = $('#painBtn');
    if (painBtn) painBtn.addEventListener('click', openPainDialog);

    const restTimerEl = $('#restTimer');
    if (restTimerEl) {
      restTimerEl.addEventListener('click', (event) => {
        const button = event.target.closest('[data-timer-action]');
        if (!button) return;
        const action = button.dataset.timerAction;
        if (action === 'minus') adjustRestTimer(-15);
        else if (action === 'plus') adjustRestTimer(15);
        else if (action === 'skip' || action === 'close') closeRestTimer();
      });
    }

    $$('#warmupList, #cooldownList').forEach((container) => {
      container.addEventListener('click', (event) => {
        const button = event.target.closest('[data-timer-seconds]');
        if (!button) return;
        startRestTimer(Number(button.dataset.timerSeconds), button.dataset.timerLabel || '计时');
      });
    });

    const cooldownToggle = $('#cooldownToggle');
    if (cooldownToggle) {
      cooldownToggle.addEventListener('click', () => {
        cooldownOpen = !cooldownOpen;
        renderCooldownList();
      });
    }

    const levelSwitch = $('#trainingLevelSwitch');
    if (levelSwitch) {
      levelSwitch.addEventListener('click', (event) => {
        const button = event.target.closest('[data-level]');
        if (!button) return;
        selectedTrainingLevel = button.dataset.level;
        state.settings = state.settings || {};
        state.settings.trainingLevel = selectedTrainingLevel;
        saveState();
        editingWorkoutKey = null;
        workoutDraft = [];
        renderTrainingBodyPartsV2();
        renderTrainingPlanV2();
      });
    }

    const bodyParts = $('#bodyParts');
    if (bodyParts) {
      bodyParts.addEventListener('click', (event) => {
        const button = event.target.closest('[data-part]');
        if (!button) return;
        selectTrainingPart(button.dataset.part);
      });
    }

    const trainingList = $('#trainingList');
    if (trainingList) {
      trainingList.addEventListener('click', (event) => {
        const followButton = event.target.closest('[data-workout-follow]');
        if (followButton) {
          if (!workoutViewIsToday()) {
            showToast('跟练仅限今天');
            return;
          }
          const followItem = followButton.closest('.training-item');
          if (!followItem || !followItem.dataset.key) return;
          const [partKey, ...rest] = followItem.dataset.key.split(':');
          const actionName = rest.join(':');
          const action = resolveTrainingAction(partKey, actionName);
          if (action) openFollowMode(followItem.dataset.key, action);
          return;
        }
        const subButton = event.target.closest('[data-workout-sub]');
        if (subButton) {
          const owner = subButton.closest('.training-item, .set-editor');
          if (owner && owner.dataset.key) {
            setSubstitution(owner.dataset.key, subButton.dataset.workoutSub || '');
          }
          return;
        }
        const demoButton = event.target.closest('[data-workout-demo]');
        if (demoButton) {
          openActionDemo(demoButton.dataset.workoutDemo);
          return;
        }
        const actionButton = event.target.closest('[data-workout-action]');
        if (actionButton) {
          const editor = actionButton.closest('.set-editor');
          if (!editor) return;
          const key = editor.dataset.key;
          const [partKey, ...rest] = key.split(':');
          const actionName = rest.join(':');
          const action = resolveTrainingAction(partKey, actionName);
          const type = actionButton.dataset.workoutAction;
          if (type === 'add-set') addWorkoutSetV2();
          else if (type === 'remove-set') removeWorkoutSetV2(Number(actionButton.dataset.setIndex));
          else if (type === 'inherit-last') inheritLastWorkout();
          else if (type === 'save' && action) saveWorkoutV2(key, action);
          else if (type === 'clear') clearWorkoutV2(key);
          else if (type === 'finish-set' && action) {
            const index = Number(actionButton.dataset.setIndex);
            const row = actionButton.closest('.set-row');
            if (row) {
              row.querySelectorAll('[data-set-field]').forEach((input) => {
                updateWorkoutDraft(index, input.dataset.setField, input.value);
              });
              row.classList.add('finished');
            }
            startRestTimer(action.rest, `休息 · ${action.name}`);
            showToast(`第 ${index + 1} 组完成，休息 ${action.rest} 秒`);
          }
          return;
        }

        const item = event.target.closest('.training-item');
        if (!item || !item.dataset.key) return;
        if (item.dataset.key === editingWorkoutKey) {
          editingWorkoutKey = null;
          workoutDraft = [];
          workoutLastCache = null;
          renderTrainingPlanV2();
          return;
        }
        const [partKey, ...rest] = item.dataset.key.split(':');
        const actionName = rest.join(':');
        const action = resolveTrainingAction(partKey, actionName);
        if (action) openWorkoutEditorV2(item.dataset.key, action);
      });

      trainingList.addEventListener('input', (event) => {
        const setField = event.target.closest('[data-set-field]');
        if (setField) {
          updateWorkoutDraft(
            Number(setField.dataset.setIndex),
            setField.dataset.setField,
            setField.value
          );
          return;
        }
        const noteField = event.target.closest('[data-workout-field="note"]');
        if (noteField) workoutDraftNote = noteField.value;
      });

      trainingList.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const item = event.target.closest('.training-item');
        if (!item || !item.dataset.key) return;
        if (event.target.closest('input, textarea, select, button, .set-editor')) return;
        event.preventDefault();
        const [partKey, ...rest] = item.dataset.key.split(':');
        const actionName = rest.join(':');
        const action = resolveTrainingAction(partKey, actionName);
        if (action) openWorkoutEditorV2(item.dataset.key, action);
      });
    }

    const libFilters = $('#actionLibraryFilters');
    if (libFilters) {
      libFilters.addEventListener('click', (event) => {
        const favoriteChip = event.target.closest('[data-lib-favorite]');
        if (favoriteChip) {
          libraryFilter.favorite = !libraryFilter.favorite;
          renderLibrary();
          return;
        }
        const chip = event.target.closest('[data-lib-group]');
        if (!chip) return;
        libraryFilter[chip.dataset.libGroup] = chip.dataset.libValue;
        renderLibrary();
      });
    }

    const libSearch = $('#actionLibrarySearch');
    if (libSearch) {
      libSearch.addEventListener('input', () => {
        libraryFilter.term = libSearch.value.trim();
        renderLibraryGrid();
      });
    }

    const libGrid = $('#actionLibraryGrid');
    if (libGrid) {
      const toggleCard = (card) => {
        if (!card) return;
        const expanded = card.dataset.expanded === 'true';
        const detail = card.querySelector('.action-card-detail');
        card.dataset.expanded = expanded ? 'false' : 'true';
        card.classList.toggle('expanded', !expanded);
        card.setAttribute('aria-expanded', String(!expanded));
        if (detail) detail.hidden = expanded;
      };
      libGrid.addEventListener('click', (event) => {
        const favButton = event.target.closest('[data-lib-fav]');
        if (favButton) {
          toggleFavoriteAction(favButton.dataset.libFav);
          return;
        }
        const addButton = event.target.closest('[data-lib-add]');
        if (addButton) {
          addActionFromLibrary(addButton.dataset.libAdd);
          return;
        }
        toggleCard(event.target.closest('.action-card'));
      });
      libGrid.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        if (event.target.closest('button')) return;
        const card = event.target.closest('.action-card');
        if (!card) return;
        event.preventDefault();
        toggleCard(card);
      });
    }

    ensureSessionLoop();
  }

  // 旧入口兼容：健身计划已经并入运动与训练页的力量 tab。
  function initTrainingPage() {
    window.location.replace('activity.html?tab=strength');
  }

  /* ------------------------------------------------------------------------
     导航与入场动画
     ------------------------------------------------------------------------ */

  // 兼容旧缓存页面：主导航或页脚缺少新增功能入口时自动补齐。
  function ensureNavLink(container, href, label, beforeHref, isNav) {
    if (!container || container.querySelector(`a[href="${href}"]`)) return;
    const reference = container.querySelector(`a[href="${beforeHref}"]`);
    const link = document.createElement('a');
    link.href = href;
    link.textContent = label;
    if (isNav) link.className = 'nav-link';
    if (reference) container.insertBefore(link, reference);
    else container.appendChild(link);
  }

  function ensureNavLinks() {
    const nav = $('#nav');
    if (nav) {
      nav.querySelectorAll('a[href="training.html"]').forEach((link) => link.remove());
      const activityLink = nav.querySelector('a[href="activity.html"]');
      if (activityLink) activityLink.textContent = '运动与训练';
      ensureNavLink(nav, 'activity.html', '运动与训练', 'weight.html', true);
      ensureNavLink(nav, 'weekly.html', '周报', 'diet.html', true);
      ensureNavLink(nav, 'my.html', '我的', null, true);
    }

    const footer = $('.footer-links');
    if (footer) {
      footer.querySelectorAll('a[href="training.html"]').forEach((link) => link.remove());
      const activityLink = footer.querySelector('a[href="activity.html"]');
      if (activityLink) activityLink.textContent = '运动与训练';
      ensureNavLink(footer, 'activity.html', '运动与训练', 'weight.html', false);
      ensureNavLink(footer, 'weekly.html', '周报', 'diet.html', false);
      ensureNavLink(footer, 'my.html', '我的', null, false);
    }
  }

  function initHeader() {
    const header = $('#siteHeader');
    if (!header) return;

    ensureNavLinks();

    const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    const menuButton = $('#menuBtn');
    const nav = $('#nav');
    if (!menuButton || !nav) return;

    menuButton.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      menuButton.classList.toggle('open', open);
      menuButton.setAttribute('aria-expanded', String(open));
    });

    $$('.nav-link').forEach((link) => {
      link.addEventListener('click', () => {
        nav.classList.remove('open');
        menuButton.classList.remove('open');
        menuButton.setAttribute('aria-expanded', 'false');
      });
    });
  }

  /* ------------------------------------------------------------------------
     全局快捷记录（T-043）
     任意页面右下角悬浮「+」，快速记一餐 / 一杯水 / 一次体重 / 一次运动。
     写入复用各页既有函数（addMeal / addHomeWater / upsertWeightRecordForToday /
     pushExerciseRecord），不写第二套口径；面板在 body 级动态挂载，避免逐页手写与重复创建。
     ------------------------------------------------------------------------ */
  let quickPanelMounted = false;
  let quickPanelView = 'home';
  let quickPanelEatTerm = '';
  const quickPanelDone = { eat: false, drink: false, weigh: false, train: false };

  function initQuickPanel() {
    if (page === 'setup') return;
    if (quickPanelMounted || $('#quickPanelRoot')) return;
    quickPanelMounted = true;
    const root = document.createElement('div');
    root.className = 'quick-panel-root';
    root.id = 'quickPanelRoot';
    root.innerHTML = `
      <div class="quick-panel-overlay" data-qp-close hidden></div>
      <div class="quick-panel" id="quickPanelPanel" role="dialog" aria-modal="true" aria-labelledby="quickPanelTitle" hidden>
        <div class="quick-panel-head">
          <strong id="quickPanelTitle">快速记录</strong>
          <button class="quick-panel-close" type="button" data-qp-close aria-label="关闭快捷记录">×</button>
        </div>
        <div class="quick-panel-views" id="quickPanelViews"></div>
      </div>
      <button class="quick-panel-fab" id="quickPanelFab" type="button" aria-label="快捷记录" aria-expanded="false" aria-controls="quickPanelPanel">+</button>`;
    document.body.appendChild(root);
    bindQuickPanelEvents(root);
    renderQuickPanel();
  }

  function bindQuickPanelEvents(root) {
    const fab = root.querySelector('#quickPanelFab');
    if (fab) fab.addEventListener('click', toggleQuickPanel);
    root.addEventListener('click', (event) => {
      if (event.target.closest('[data-qp-close]')) { closeQuickPanel(); return; }
      const entry = event.target.closest('[data-qp-entry]');
      if (entry) { openQuickPanelView(entry.dataset.qpEntry); return; }
      if (event.target.closest('[data-qp-back]')) { quickPanelView = 'home'; renderQuickPanel(); return; }
      if (event.target.closest('[data-qp-drink-more]')) { quickPanelDrink(); return; }
      const food = event.target.closest('[data-qp-food]');
      if (food) { quickPanelEat(food.dataset.qpFood); return; }
      const train = event.target.closest('[data-qp-train]');
      if (train) { quickPanelTrain(train.dataset.qpTrain); return; }
      if (event.target.closest('[data-qp-weigh-save]')) { quickPanelWeigh(); return; }
    });
    root.addEventListener('input', (event) => {
      if (event.target.id === 'qpEatSearch') {
        quickPanelEatTerm = event.target.value;
        renderQuickPanelEatResults();
      }
    });
    root.addEventListener('keydown', (event) => {
      if (event.target.id === 'qpEatSearch' && event.key === 'Enter') {
        event.preventDefault();
        const list = quickPanelFoodCandidates(quickPanelEatTerm);
        if (list.length) quickPanelEat(list[0].name);
      }
      if (event.target.id === 'qpWeighInput' && event.key === 'Enter') {
        event.preventDefault();
        quickPanelWeigh();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && isQuickPanelOpen()) {
        event.preventDefault();
        closeQuickPanel();
      }
    });
  }

  function isQuickPanelOpen() {
    const panel = $('#quickPanelPanel');
    return Boolean(panel && !panel.hidden);
  }

  function openQuickPanel() {
    quickPanelView = 'home';
    renderQuickPanel();
    const overlay = $('.quick-panel-overlay');
    const panel = $('#quickPanelPanel');
    const fab = $('#quickPanelFab');
    if (overlay) overlay.hidden = false;
    if (panel) panel.hidden = false;
    if (fab) { fab.classList.add('open'); fab.setAttribute('aria-expanded', 'true'); }
    document.body.classList.add('quick-panel-open');
    const focusTarget = $('#quickPanelViews button');
    if (focusTarget) focusTarget.focus();
  }

  function closeQuickPanel() {
    const overlay = $('.quick-panel-overlay');
    const panel = $('#quickPanelPanel');
    const fab = $('#quickPanelFab');
    if (panel) panel.hidden = true;
    if (overlay) overlay.hidden = true;
    if (fab) { fab.classList.remove('open'); fab.setAttribute('aria-expanded', 'false'); }
    document.body.classList.remove('quick-panel-open');
    quickPanelView = 'home';
    quickPanelEatTerm = '';
  }

  function toggleQuickPanel() {
    if (isQuickPanelOpen()) closeQuickPanel();
    else openQuickPanel();
  }

  function openQuickPanelView(view) {
    quickPanelView = view;
    if (view === 'eat') quickPanelEatTerm = '';
    if (view === 'drink') {
      // 「喝了」入口点击即 +1 杯；示例模式由 guardDemoWrite 拦截并提示。
      if (guardDemoWrite()) { renderQuickPanel(); return; }
      addHomeWater();
      quickPanelDone.drink = true;
    }
    renderQuickPanel();
    const focusId = view === 'eat' ? 'qpEatSearch' : (view === 'weigh' ? 'qpWeighInput' : '');
    const input = focusId ? $('#' + focusId) : null;
    if (input) input.focus();
  }

  function quickPanelDrink() {
    if (guardDemoWrite()) return;
    addHomeWater();
    quickPanelDone.drink = true;
    renderQuickPanel();
  }

  function renderQuickPanel() {
    const box = $('#quickPanelViews');
    if (!box) return;
    if (quickPanelView === 'eat') { box.innerHTML = quickPanelEatViewHtml(); renderQuickPanelEatResults(); return; }
    if (quickPanelView === 'drink') { box.innerHTML = quickPanelDrinkViewHtml(); return; }
    if (quickPanelView === 'weigh') { box.innerHTML = quickPanelWeighViewHtml(); return; }
    if (quickPanelView === 'train') { box.innerHTML = quickPanelTrainViewHtml(); return; }
    box.innerHTML = quickPanelHomeHtml();
  }

  function quickPanelHomeHtml() {
    const entries = [
      { key: 'eat', icon: '🍽️', label: '吃了' },
      { key: 'drink', icon: '💧', label: '喝了' },
      { key: 'weigh', icon: '⚖️', label: '称了' },
      { key: 'train', icon: '🏃', label: '练了' }
    ];
    return `
      <div class="quick-panel-entries">
        ${entries.map((entry) => `
          <button class="quick-panel-entry${quickPanelDone[entry.key] ? ' done' : ''}" type="button" data-qp-entry="${entry.key}">
            <span class="quick-panel-entry-icon" aria-hidden="true">${entry.icon}</span>
            <span class="quick-panel-entry-label">${entry.label}</span>
            ${quickPanelDone[entry.key] ? '<span class="quick-panel-entry-check" aria-hidden="true">✓</span>' : ''}
          </button>`).join('')}
      </div>
      <p class="quick-panel-hint">快捷记录默认 1 份 / 30 分钟，需要调整可去对应页面。</p>`;
  }

  function quickPanelEatViewHtml() {
    return `
      <div class="quick-panel-view">
        <button class="quick-panel-back" type="button" data-qp-back>← 返回</button>
        <label class="quick-panel-search">
          <input id="qpEatSearch" type="search" autocomplete="off" placeholder="搜索食物，如 鸡胸 / jxr" value="${escapeHtml(quickPanelEatTerm)}">
        </label>
        <div class="quick-panel-results" id="qpEatResults"></div>
        <a class="quick-panel-golink" href="diet.html">需要调份量？去饮食页 →</a>
      </div>`;
  }

  function renderQuickPanelEatResults() {
    const box = $('#qpEatResults');
    if (!box) return;
    const list = quickPanelFoodCandidates(quickPanelEatTerm).slice(0, 8);
    if (!list.length) {
      box.innerHTML = '<p class="quick-panel-empty">没有找到相关食物，去饮食页搜索更多。</p>';
      return;
    }
    box.innerHTML = list.map((food) => `
      <button class="quick-panel-row" type="button" data-qp-food="${escapeHtml(food.name)}">
        <span class="quick-panel-row-emoji" aria-hidden="true">${escapeHtml(food.emoji || '🍽️')}</span>
        <span class="quick-panel-row-info">
          <strong>${escapeHtml(food.name)}</strong>
          <small>${escapeHtml(food.portion || '1 份')} · ${formatNumber(food.kcal)} kcal</small>
        </span>
        <span class="quick-panel-row-plus" aria-hidden="true">+</span>
      </button>`).join('');
  }

  function quickPanelDrinkViewHtml() {
    const ml = waterMlForDate(dateKey());
    const goal = waterGoalForDate(dateKey()).targetMl;
    return `
      <div class="quick-panel-view quick-panel-drink">
        <button class="quick-panel-back" type="button" data-qp-back>← 返回</button>
        <p class="quick-panel-drink-label">今天已喝</p>
        <strong class="quick-panel-drink-count">${formatNumber(ml)} <span>ml</span></strong>
        <p class="quick-panel-drink-goal">今日目标 ${formatNumber(goal)} ml</p>
        <button class="btn btn-primary btn-block" type="button" data-qp-drink-more>再喝一杯（${formatNumber(waterSetting().cupMl)} ml）</button>
      </div>`;
  }

  function quickPanelWeighViewHtml() {
    const latest = latestWeightPoint();
    const current = latest && Number(latest.value) > 0 ? Number(latest.value) : currentWeightKg();
    return `
      <div class="quick-panel-view">
        <button class="quick-panel-back" type="button" data-qp-back>← 返回</button>
        <label class="quick-panel-weigh-label">今天体重（${escapeHtml(weightUnit())}）
          <input id="qpWeighInput" type="number" inputmode="decimal" step="0.1" min="0"
            placeholder="${formatWeightValue(68.4)}" value="${current ? escapeHtml(formatWeightValue(current)) : ''}">
        </label>
        <button class="btn btn-primary btn-block" type="button" data-qp-weigh-save>保存今天体重</button>
      </div>`;
  }

  function quickPanelTrainViewHtml() {
    const list = quickPanelTrainCandidates();
    return `
      <div class="quick-panel-view">
        <button class="quick-panel-back" type="button" data-qp-back>← 返回</button>
        <p class="quick-panel-sub">点一下记录 30 分钟 · 适中强度</p>
        <div class="quick-panel-train-list">
          ${list.map((exercise) => `
            <button class="quick-panel-row" type="button" data-qp-train="${escapeHtml(exercise.name)}">
              <span class="quick-panel-row-emoji" aria-hidden="true">${escapeHtml(exercise.emoji || '🏃')}</span>
              <span class="quick-panel-row-info"><strong>${escapeHtml(exercise.name)}</strong><small>30 分钟</small></span>
              <span class="quick-panel-row-plus" aria-hidden="true">+</span>
            </button>`).join('')}
        </div>
      </div>`;
  }

  // 食物候选：无关键词时按「最近吃过」倒序（没有历史则取库内前几条）；
  // 有关键词时复用饮食页的搜索索引与排序（名称/别名/拼音首字母），与饮食页口径一致。
  function quickPanelFoodCandidates(term) {
    const foods = allFoods();
    const raw = String(term || '').trim().toLowerCase();
    if (!raw) {
      const usage = normalizeFoodUsage(state.foodUsage);
      const used = foods.filter((food) => usage[food.name] && usage[food.name].count > 0);
      if (used.length) {
        return used.sort((a, b) => String(usage[b.name].last || '').localeCompare(String(usage[a.name].last || '')));
      }
      return foods.slice(0, QUICK_LIMIT);
    }
    const indexMap = foodSearchIndex();
    const ranked = [];
    foods.forEach((food, order) => {
      const index = indexMap.get(food.name) || { initials: '', aliases: [] };
      const rank = foodSearchRank(food, raw, index);
      if (rank >= 0) ranked.push({ food, rank, order });
    });
    ranked.sort((a, b) => (a.rank - b.rank) || (a.order - b.order));
    return ranked.map((entry) => entry.food);
  }

  // 运动候选：先按最近运动记录倒序，再补足常用动作，复用运动页动作数据（含自定义运动）。
  function quickPanelTrainCandidates() {
    const all = allExerciseOptions();
    const seen = new Set();
    const result = [];
    const keys = Object.keys(state.exercises || {}).sort((a, b) => b.localeCompare(a));
    for (const key of keys) {
      const list = Array.isArray(state.exercises[key]) ? state.exercises[key] : [];
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const name = list[i] && list[i].name;
        if (!name || seen.has(name)) continue;
        seen.add(name);
        const found = all.find((item) => item.name === name);
        if (found) result.push(found);
        if (result.length >= 8) break;
      }
      if (result.length >= 8) break;
    }
    for (const exercise of all) {
      if (result.length >= 8) break;
      if (!seen.has(exercise.name)) { seen.add(exercise.name); result.push(exercise); }
    }
    return result;
  }

  function quickPanelEat(name) {
    if (guardDemoWrite()) return;
    const food = findFood(name);
    if (!food) return;
    // 快捷记录固定写今天；若正在饮食页查看历史日期，顺手切回今天以看到刚写入的记录。
    if (page === 'diet' && viewDate !== dateKey()) viewDate = dateKey();
    const added = addMeal(food, { multiplier: 1, mealType: currentMealType(), dateKey: dateKey() });
    if (!added) return;
    if (typeof page !== 'undefined' && page === 'home') refreshHomeWater();
    quickPanelDone.eat = true;
    quickPanelView = 'home';
    renderQuickPanel();
  }

  function quickPanelWeigh() {
    if (guardDemoWrite()) return;
    const input = $('#qpWeighInput');
    const display = Number(input ? input.value : NaN);
    const invalid = () => {
      showToast(`请输入 ${formatWeight(30)} - ${formatWeight(300)} 之间的体重`);
      if (input) input.focus();
    };
    if (!Number.isFinite(display)) { invalid(); return; }
    const kg = displayToKg(display);
    if (!(kg >= 30 && kg <= 300)) { invalid(); return; }
    upsertWeightRecordForToday(kg);
    saveState();
    if (page === 'weight') renderWeightPageV2();
    if (page === 'home') refreshHomeWater();
    quickPanelDone.weigh = true;
    quickPanelView = 'home';
    renderQuickPanel();
    showToast(`已记录今天体重 ${formatWeight(kg)}`);
  }

  function quickPanelTrain(name) {
    if (guardDemoWrite()) return;
    const exercise = findExerciseOption(name);
    if (!exercise) return;
    const result = pushExerciseRecord(exercise, 30, { dateKey: dateKey() });
    if (!result) return;
    saveState();
    if (page === 'activity') { renderActivity(); updateExercisePreview(); }
    if (page === 'home') refreshHomeWater();
    quickPanelDone.train = true;
    quickPanelView = 'home';
    renderQuickPanel();
    showToast(`已记录「${exercise.name}」30 分钟`);
  }

  function initReveal() {
    const elements = $$('.reveal');
    if (!('IntersectionObserver' in window)) {
      elements.forEach((element) => element.classList.add('visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('visible');
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.1, rootMargin: '0px 0px -36px 0px' }
    );

    elements.forEach((element) => observer.observe(element));
  }

  /* ------------------------------------------------------------------------
     新手引导
     ------------------------------------------------------------------------ */

  let setupStep = 0;
  let setupDraft = null;

  function setupDraftFromState() {
    const base = state.profile || defaultProfile();
    const weight = Number(base.weight) || 68.4;
    return {
      sex: base.sex || 'female',
      age: base.age || 28,
      height: base.height || 162,
      weight,
      bodyFat: base.bodyFat == null ? '' : String(base.bodyFat),
      activity: base.activity || 'light',
      training: base.training || 'low',
      goalType: (state.profile && state.profile.goalType) || 'cut',
      goalWeight: state.goalWeight || Math.round(weight * 0.95 * 10) / 10,
      intensity: state.profile ? (base.intensity || 'standard') : 'gentle',
      disclaimer: Boolean(state.disclaimerAccepted)
    };
  }

  function setupProfile(draft) {
    return {
      sex: draft.sex,
      age: Number(draft.age),
      height: Number(draft.height),
      weight: Number(draft.weight),
      bodyFat: Number(draft.bodyFat) > 0 ? Number(draft.bodyFat) : null,
      activity: draft.activity,
      training: draft.training,
      goalType: draft.goalType,
      intensity: draft.intensity
    };
  }

  function readSetupForm() {
    const sexInput = $('input[name="setupSex"]:checked');
    const goalInput = $('input[name="setupGoalType"]:checked');
    const intensityInput = $('input[name="setupIntensity"]:checked');
    return {
      sex: sexInput ? sexInput.value : 'female',
      age: $('#setupAge').value,
      height: $('#setupHeight').value,
      weight: $('#setupWeight').value,
      bodyFat: $('#setupBodyFat').value,
      activity: $('#setupActivity').value,
      training: $('#setupTraining').value,
      goalType: goalInput ? goalInput.value : 'cut',
      goalWeight: $('#setupGoalWeight').value,
      intensity: intensityInput ? intensityInput.value : 'standard',
      disclaimer: $('#setupDisclaimer').checked
    };
  }

  function saveSetupDraft() {
    if (setupStep === 0 || !state.onboarding) return;
    state.onboarding.draft = { ...setupDraft };
    state.onboarding.step = setupStep;
    saveState();
  }

  function showSetupError(message) {
    const box = $('#setupError');
    if (!box) return;
    box.textContent = message || '';
    box.classList.toggle('show', Boolean(message));
  }

  function updateSetupStep() {
    $$('.setup-step').forEach((section) => {
      section.hidden = Number(section.dataset.step) !== setupStep;
    });
    $$('#setupDots i').forEach((dot, index) => {
      dot.classList.toggle('active', index <= setupStep);
    });
    const label = $('#setupProgressText');
    if (label) label.textContent = setupStep === 0 ? '准备开始' : `第 ${setupStep} 步 / 共 3 步`;
    $('#setupPrevBtn').hidden = setupStep === 0 || setupStep === 3;
    $('#setupNextBtn').hidden = setupStep === 0 || setupStep === 3;
    $('#setupFinishBtn').hidden = setupStep !== 3;
    if (setupStep === 1) $('#setupNextBtn').textContent = '下一步';
    if (setupStep === 2) $('#setupNextBtn').textContent = '查看结果';
    showSetupError('');
  }

  function validateSetupStep(step) {
    const draft = readSetupForm();
    if (step === 1) {
      const age = Number(draft.age);
      const height = Number(draft.height);
      const weight = Number(draft.weight);
      if (!Number.isFinite(age) || age < 18 || age > 80) return '本工具仅面向 18 - 80 岁成年人';
      if (!Number.isFinite(height) || height < 120 || height > 220) return '请输入 120 - 220 cm 之间的身高';
      if (!Number.isFinite(weight) || weight < 30 || weight > 300) return '请输入 30 - 300 kg 之间的体重';
      if (draft.bodyFat !== '' && (!Number.isFinite(Number(draft.bodyFat)) || Number(draft.bodyFat) < 3 || Number(draft.bodyFat) > 60)) {
        return '体脂率请在 3 - 60% 之间，或留空';
      }
    }
    if (step === 2) {
      const needGoalWeight = draft.goalType === 'cut' || draft.goalType === 'maintain';
      const goal = needGoalWeight ? Number(draft.goalWeight) : Number(draft.weight);
      if (needGoalWeight && (!Number.isFinite(goal) || goal < 30 || goal > 300)) {
        return '请输入 30 - 300 kg 之间的目标体重';
      }
      if (draft.goalType === 'cut' && goal >= Number(draft.weight)) return '减脂目标体重应低于当前体重';
      const profile = setupProfile(draft);
      const safety = goalSafety(profile, goal);
      if (safety.errors.length) return safety.errors[0];
    }
    return '';
  }

  function updateGoalTypeVisibility() {
    const goalInput = $('input[name="setupGoalType"]:checked');
    const type = goalInput ? goalInput.value : 'cut';
    // 只有减脂需要「目标体重」与「减脂节奏」；维持/增肌/塑形重组都隐藏。
    const hideGoalFields = type !== 'cut';
    $('#goalWeightField').hidden = hideGoalFields;
    $('#intensityField').hidden = hideGoalFields;
  }

  function updateGoalPreview() {
    if (!$('#goalPreview')) return;
    setupDraft = readSetupForm();
    const preview = $('#goalPreview');
    const profile = setupProfile(setupDraft);
    if (!Number.isFinite(profile.age) || !Number.isFinite(profile.height) || !Number.isFinite(profile.weight)) {
      preview.textContent = '填写后显示预计进度';
      return;
    }
    if (setupDraft.goalType === 'maintain') {
      const safety = goalSafety(profile, profile.weight);
      preview.textContent = `维持体重：目标热量按每日总消耗设定。${safety.errors[0] || ''}`;
      return;
    }
    if (setupDraft.goalType === 'bulk') {
      const bulkMetrics = computeMetrics(profile);
      preview.textContent = `增肌：目标热量 ${formatNumber(bulkMetrics.target)} kcal（总消耗 + ${formatNumber(BULK_SURPLUS)}），`
        + `预计每周约 +${formatWeightValue(bulkMetrics.weeklyChange, 1)} ${weightUnit()}。`;
      return;
    }
    if (setupDraft.goalType === 'recomp') {
      const recompMetrics = computeMetrics(profile);
      preview.textContent = `塑形重组：目标热量 ${formatNumber(recompMetrics.target)} kcal（按每日总消耗），体重基本不变。`;
      return;
    }
    const metrics = computeMetrics(profile);
    const delta = Number(setupDraft.weight) - Number(setupDraft.goalWeight);
    if (!Number.isFinite(delta) || delta <= 0) {
      preview.textContent = '目标体重需低于当前体重';
      return;
    }
    // 缺口被安全下限压缩：如实展示实际缺口与周减重，不再提示「换节奏」这种走不通的出路。
    if (metrics.floorCapped) {
      const gap = Math.max(0, metrics.tdee - metrics.target);
      preview.textContent = `目标热量 ${formatNumber(metrics.target)} kcal，`
        + `按安全下限实际每日缺口 ${formatNumber(gap)} kcal，预计每周 −${metrics.weeklyLoss.toFixed(2)} kg`;
      return;
    }
    if (metrics.weeklyLoss <= 0.01) {
      preview.textContent = '当前热量缺口不足，建议选择更积极的节奏';
      return;
    }
    const safety = goalSafety(profile, Number(setupDraft.goalWeight));
    const weeks = delta / metrics.weeklyLoss;
    const date = addDays(new Date(), Math.round(weeks * 7));
    const warning = safety.errors[0] || safety.warnings[0] || '';
    preview.textContent = `每周约 −${metrics.weeklyLoss.toFixed(2)} kg，预计 ${date.getMonth() + 1} 月 ${date.getDate()} 日达成${warning ? `。${warning}` : ''}`;
  }

  function fillSetupForm() {
    $('#setupAge').value = setupDraft.age;
    $('#setupHeight').value = setupDraft.height;
    $('#setupWeight').value = setupDraft.weight;
    $('#setupBodyFat').value = setupDraft.bodyFat;
    $('#setupActivity').value = setupDraft.activity;
    $('#setupTraining').value = setupDraft.training || 'low';
    $('#setupGoalWeight').value = setupDraft.goalWeight;
    const sex = $(`input[name="setupSex"][value="${setupDraft.sex}"]`);
    if (sex) sex.checked = true;
    const goalType = $(`input[name="setupGoalType"][value="${setupDraft.goalType}"]`);
    if (goalType) goalType.checked = true;
    const intensity = $(`input[name="setupIntensity"][value="${setupDraft.intensity}"]`);
    if (intensity) intensity.checked = true;
    $('#setupDisclaimer').checked = Boolean(setupDraft.disclaimer);
  }

  function renderSetupConfirm() {
    const profile = setupProfile(setupDraft);
    const metrics = computeMetrics(profile);
    $('#confirmBmr').textContent = `${formatNumber(metrics.bmr)} kcal`;
    $('#confirmTdee').textContent = `${formatNumber(metrics.tdee)} kcal`;
    $('#confirmTarget').textContent = `${formatNumber(metrics.target)} kcal`;
    $('#confirmProtein').textContent = `${metrics.protein} g`;
    $('#confirmCarbs').textContent = `${metrics.carbs} g`;
    $('#confirmFat').textContent = `${metrics.fat} g`;
    const confirmBadge = $('#confirmMacroBadge');
    if (confirmBadge) confirmBadge.hidden = metrics.macroMode !== 'custom';

    const goal = profile.goalType === 'cut' ? Number(setupDraft.goalWeight) : profile.weight;
    const safety = goalSafety(profile, goal);
    const risks = safety.warnings.length ? buildGoalRisks(profile, goal, safety) : [];
    if (safety.floorAboveTdee) {
      risks.push({
        type: 'floor',
        label: '安全下限',
        text: `按安全下限每日需摄入 ${formatNumber(metrics.floor)} kcal，已高于你的每日总消耗 `
          + `${formatNumber(metrics.tdee)} kcal（处于维持/盈余）。保存时需确认「按安全下限设定」，`
          + '建议先考虑提高日常活动量，或返回改选维持体重。'
      });
    }
    const bar = $('#setupRiskBar');
    if (bar) {
      bar.hidden = !risks.length;
      const list = $('#setupRiskList');
      if (list) {
        list.innerHTML = risks.map((risk) => `
          <div class="confirm-risk">
            <span class="confirm-risk-label ${escapeHtml(risk.type)}">${escapeHtml(risk.label)}</span>
            <p>${escapeHtml(risk.text)}</p>
          </div>`).join('');
      }
    }
  }

  function goSetupStep(step) {
    const message = validateSetupStep(setupStep);
    if (step > setupStep && message) {
      showSetupError(message);
      return;
    }
    if (setupStep > 0) setupDraft = readSetupForm();
    setupStep = step;
    if (setupStep === 3) renderSetupConfirm();
    if (setupStep > 0) saveSetupDraft();
    updateSetupStep();
    updateGoalTypeVisibility();
    if (setupStep === 2) updateGoalPreview();
  }

  function enterDemoMode() {
    if (setupStep > 0) setupDraft = readSetupForm();
    const demo = createDemoState();
    if (setupDraft) demo.onboarding.draft = { ...setupDraft };
    state = demo;
    saveState();
    window.location.replace('index.html');
  }

  async function finishSetup() {
    const message = validateSetupStep(2);
    if (message) {
      showSetupError(message);
      return;
    }
    setupDraft = readSetupForm();
    const profile = setupProfile(setupDraft);
    const goal = profile.goalType === 'cut' ? Number(setupDraft.goalWeight) : profile.weight;
    const safety = goalSafety(profile, goal);
    if (safety.errors.length) {
      showSetupError(safety.errors[0]);
      return;
    }
    if (safety.floorAboveTdee) {
      const proceed = await showConfirmDialog({
        title: '安全下限高于每日总消耗',
        message: `按安全下限每日需摄入 ${formatNumber(safety.metrics.floor)} kcal，`
          + `已高于你的每日总消耗 ${formatNumber(safety.metrics.tdee)} kcal（处于维持/盈余）。`
          + '建议提高日常活动量，或返回选择维持体重。',
        confirmText: '按安全下限设定',
        cancelText: '返回修改'
      });
      if (!proceed) return;
    }
    let finalGoal = profile.goalType === 'cut' ? Number(setupDraft.goalWeight) : profile.weight;
    let riskConfirmed = false;
    if (safety.warnings.length) {
      const { action, safeWeight } = await confirmGoalWarnings(
        profile, finalGoal, safety, '请确认使用这个目标'
      );
      if (action === false) return;
      if (action === 'alternative') finalGoal = safeWeight;
      if (action === true) riskConfirmed = true;
    }
    const metrics = safety.metrics;
    const wasDemo = isDemoMode();
    const previousTarget = state.target;
    const hadProfile = Boolean(state.profile);
    state = createEmptyState();
    state.onboarding = { done: true, demo: false, step: 3, draft: null, clearedDemo: wasDemo };
    state.profile = profile;
    state.target = metrics.target;
    state.goalWeight = profile.goalType === 'cut'
      ? (finalGoal || Math.round(profile.weight * 0.95 * 10) / 10)
      : profile.weight;
    if (riskConfirmed) recordGoalAck(finalGoal);
    state.startWeight = profile.weight;
    state.disclaimerAccepted = Boolean(setupDraft.disclaimer);
    sessionStorage.removeItem(DEMO_STORAGE_KEY);
    recordBudgetChange(previousTarget, metrics.target, hadProfile ? '手动调整' : '初设', profile.weight);
    saveState();
    if (wasDemo) sessionStorage.setItem('leanfit:demo-cleared', '1');
    window.location.replace('index.html');
  }

  function initSetupPage() {
    setupDraft = { ...setupDraftFromState(), ...(state.onboarding.draft || {}) };
    setupStep = state.onboarding.draft && state.onboarding.step > 0
      ? Math.min(state.onboarding.step, 3)
      : 0;
    fillSetupForm();
    updateGoalTypeVisibility();
    updateSetupStep();
    if (setupStep === 3) renderSetupConfirm();
    $('#setupDemoNote').hidden = !isDemoMode();

    $('#startSetupBtn').addEventListener('click', () => {
      setupDraft = readSetupForm();
      goSetupStep(1);
    });
    $('#demoBtn').addEventListener('click', enterDemoMode);
    $('#setupPrevBtn').addEventListener('click', () => goSetupStep(Math.max(setupStep - 1, 0)));
    $('#setupNextBtn').addEventListener('click', () => goSetupStep(Math.min(setupStep + 1, 3)));
    $('#setupFinishBtn').addEventListener('click', finishSetup);

    $$('.setup-step input, .setup-step select').forEach((input) => {
      const onChange = () => {
        setupDraft = readSetupForm();
        updateGoalTypeVisibility();
        if (setupStep === 2) updateGoalPreview();
        if (setupStep > 0) saveSetupDraft();
      };
      input.addEventListener('input', onChange);
      input.addEventListener('change', onChange);
    });

    $('#suggestFive').addEventListener('click', () => {
      const weight = Number($('#setupWeight').value) || 68.4;
      $('#setupGoalWeight').value = (Math.round(weight * 0.95 * 10) / 10).toFixed(1);
      updateGoalPreview();
      saveSetupDraft();
    });
    $('#suggestBmi').addEventListener('click', () => {
      const height = Number($('#setupHeight').value) || 162;
      const bmiWeight = Math.round(((height / 100) ** 2 * 22) * 10) / 10;
      $('#setupGoalWeight').value = bmiWeight.toFixed(1);
      updateGoalPreview();
      saveSetupDraft();
    });
  }

  /* ------------------------------------------------------------------------
     体重趋势 v2 — 周均、预测、平台期与身体数据
     ------------------------------------------------------------------------ */

  function startOfDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function isMaintenanceActive() {
    return Boolean(state.maintenance && state.maintenance.active);
  }

  function maintenanceInfo() {
    if (!isMaintenanceActive() || !state.profile) return null;
    const metrics = computeMetrics({ ...state.profile, goalType: 'maintain' });
    const started = parseDateKey(state.maintenance.startDate || dateKey());
    const today = startOfDay(new Date());
    const days = Math.max(0, Math.round((today - started) / 86400000));
    const weeks = Math.floor(days / 7);
    const reverseStage = weeks < 4 ? 0 : Math.min(4, Math.floor((weeks - 4) / 2) + 1);
    const target = metrics.target + reverseStage * 125;
    return {
      tdee: metrics.target,
      weeks,
      stage: reverseStage,
      phase: weeks < 4 ? 'maintenance' : 'reverse',
      target,
      stable: Boolean(state.maintenance.stable)
    };
  }

  function syncMaintenanceTarget() {
    const info = maintenanceInfo();
    if (!info) return;
    state.maintenance.step = info.stage;
    if (info.stable) {
      saveState();
      return;
    }
    const oldTarget = Number(state.target);
    if (oldTarget !== info.target) {
      state.target = info.target;
      recordBudgetChange(
        oldTarget,
        info.target,
        info.phase === 'reverse' ? '反向饮食加餐' : '维持期',
        latestWeightPoint() ? latestWeightPoint().value : state.profile.weight
      );
      saveState();
    }
  }

  function latestWeightPoint() {
    const list = sortedWeights();
    return list.length ? list[list.length - 1] : null;
  }

  function weeklyAverageBetween(start, end) {
    const startKey = dateKey(start);
    const endKey = dateKey(end);
    const values = state.weights
      .filter((item) => item && item.date >= startKey && item.date <= endKey)
      .map((item) => Number(item.value))
      .filter((value) => Number.isFinite(value));
    if (!values.length) return null;
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  function weeklyChangeComparison() {
    const today = startOfDay(new Date());
    const currentStart = startOfWeek(today);
    let current = weeklyAverageBetween(currentStart, today);
    let previous = weeklyAverageBetween(addDays(currentStart, -7), addDays(currentStart, -1));
    let label = '本周周均 vs 上周';
    let fallback = false;
    if (current == null || previous == null) {
      current = weeklyAverageBetween(addDays(today, -6), today);
      previous = weeklyAverageBetween(addDays(today, -13), addDays(today, -7));
      label = '近 7 天 vs 前 7 天';
      fallback = true;
    }
    return {
      current,
      previous,
      delta: current != null && previous != null ? current - previous : null,
      label,
      fallback
    };
  }

  function dayCompletenessOn(key) {
    const items = [
      Array.isArray(state.meals[key]) && state.meals[key].length > 0,
      (Array.isArray(state.exercises[key]) && state.exercises[key].length > 0)
        || Boolean(state.workouts[key] && Object.values(state.workouts[key]).some(Boolean)),
      state.weights.some((item) => item && item.date === key),
      Array.isArray(state.water[key]) && state.water[key].some(Boolean)
    ];
    return items.filter(Boolean).length / 4;
  }

  function completenessBetween(start, end) {
    let total = 0;
    let days = 0;
    const cursor = startOfDay(start);
    while (cursor <= end) {
      total += dayCompletenessOn(dateKey(cursor));
      days += 1;
      cursor.setDate(cursor.getDate() + 1);
    }
    return days ? total / days : 0;
  }

  function actualWeeklyRate14() {
    const today = startOfDay(new Date());
    const start = addDays(today, -13);
    const points = state.weights
      .filter((item) => item && item.date >= dateKey(start))
      .map((item) => ({
        x: (parseDateKey(item.date) - start) / 86400000,
        y: Number(item.value)
      }))
      .filter((item) => Number.isFinite(item.y))
      .sort((a, b) => a.x - b.x);
    if (points.length < 2) return null;
    if (points[points.length - 1].x - points[0].x < 3) return null;
    const meanX = points.reduce((sum, item) => sum + item.x, 0) / points.length;
    const meanY = points.reduce((sum, item) => sum + item.y, 0) / points.length;
    let numerator = 0;
    let denominator = 0;
    points.forEach((point) => {
      numerator += (point.x - meanX) * (point.y - meanY);
      denominator += (point.x - meanX) ** 2;
    });
    if (denominator <= 0) return null;
    // 转为“每周减少 kg”，与 metrics.weeklyLoss 的正负方向保持一致。
    return -((numerator / denominator) * 7);
  }

  function formatMonthDay(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '—';
    return `${date.getMonth() + 1}月${date.getDate()}日`;
  }

  function formatEtaDate(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '—';
    const currentYear = new Date().getFullYear();
    if (date.getFullYear() === currentYear) {
      return `${date.getMonth() + 1}月${date.getDate()}日`;
    }
    return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`;
  }

  function goalReached() {
    const latest = latestWeightPoint();
    const goal = Number(state.goalWeight);
    return Boolean(latest && goal > 0 && latest.value <= goal + 0.05);
  }

  // 阶段里程碑：从起始体重到目标体重，每 step kg 一站（递减），末尾补目标值。
  // 例：80→60、step 3 => [77,74,71,68,65,62,60]（共 7 个）。
  function buildMilestones(start, goal, step) {
    const list = [];
    const from = Number(start);
    const to = Number(goal);
    const size = Number(step);
    if (!Number.isFinite(from) || !Number.isFinite(to) || !Number.isFinite(size) || size <= 0 || from <= to) {
      return list;
    }
    const round1 = (value) => Math.round(value * 10) / 10;
    let value = from - size;
    while (value > to + 0.001) {
      list.push(round1(value));
      value -= size;
    }
    const last = list[list.length - 1];
    if (last == null || Math.abs(last - to) > 0.05) {
      list.push(round1(to));
    }
    return list;
  }

  // 每个已到达里程碑的到达日期：最早一次体重 <= 里程碑 + 0.05 的记录日期。
  function milestoneReachedDates(milestones) {
    const weights = sortedWeights();
    const map = {};
    milestones.forEach((m) => {
      const hit = weights.find((item) => Number(item.value) <= m + 0.05);
      map[m] = hit ? hit.date : null;
    });
    return map;
  }

  function milestoneContext() {
    const goal = Number(state.goalWeight);
    const latest = latestWeightPoint();
    const weights = sortedWeights();
    const start = Number(state.startWeight)
      || (weights[0] && Number(weights[0].value))
      || (latest && Number(latest.value))
      || 0;
    const goalType = (state.profile && state.profile.goalType) || 'cut';
    const step = normalizeSettings(state.settings).milestoneStep;
    if (!goal || !latest || goalType !== 'cut' || !(start > goal)) return null;
    const milestones = buildMilestones(start, goal, step);
    if (!milestones.length) return null;
    return { goal, latest, start, step, milestones, current: Number(latest.value) };
  }

  // 记录体重后：把新到达的里程碑各提示一次，已提示的持久化避免刷新重复。
  function checkMilestoneToasts() {
    const ctx = milestoneContext();
    if (!ctx) return;
    const notified = Array.isArray(state.milestonesNotified) ? state.milestonesNotified.slice() : [];
    const isNotified = (m) => notified.some((v) => Math.abs(Number(v) - m) < 0.05);
    const newly = [];
    ctx.milestones.forEach((m) => {
      if (ctx.current <= m + 0.05 && !isNotified(m)) {
        notified.push(m);
        newly.push(m);
      }
    });
    if (!newly.length) return;
    state.milestonesNotified = notified;
    saveState();
    const hit = Math.min(...newly);
    showToast(`🎉 完成里程碑：${formatWeight(hit)}`);
  }

  function renderMilestones() {
    const box = $('#milestoneBox');
    if (!box) return;
    const ctx = milestoneContext();
    if (!ctx) {
      box.hidden = true;
      box.innerHTML = '';
      return;
    }
    box.hidden = false;
    const dates = milestoneReachedDates(ctx.milestones);
    const current = ctx.current;
    let currentTarget = null;
    for (let i = 0; i < ctx.milestones.length; i += 1) {
      const m = ctx.milestones[i];
      if (current > m + 0.05) { currentTarget = m; break; }
    }
    const items = ctx.milestones.map((m) => {
      const reached = current <= m + 0.05;
      const isCurrent = !reached && m === currentTarget;
      const date = dates[m];
      let right = '';
      if (reached) {
        right = `<span class="milestone-date">${date ? formatMonthDay(parseDateKey(date)) : '已到达'}</span>`;
      } else if (isCurrent) {
        right = `<span class="milestone-gap">距下一里程碑还差 ${formatWeightValue(current - m, 1)} ${weightUnit()}</span>`;
      }
      return `<li class="milestone-item${reached ? ' reached' : ''}${isCurrent ? ' current' : ''}">`
        + '<span class="milestone-dot" aria-hidden="true"></span>'
        + `<span class="milestone-value">${formatWeight(m)}</span>`
        + `${right}</li>`;
    }).join('');
    box.innerHTML = `
      <div class="milestone-head">
        <strong>阶段里程碑</strong>
        <small>每 ${ctx.step} kg 一站，小步快跑更容易坚持</small>
      </div>
      <ul class="milestone-list">${items}</ul>`;
  }

  function renderGoalPrediction() {
    const status = $('#goalStatusPill');
    if (!status) return;
    const latest = latestWeightPoint();
    const goal = Number(state.goalWeight);
    const maintenance = maintenanceInfo();
    const planEta = $('#planEta');
    const actualEta = $('#actualEta');
    const planEtaLabel = $('#planEtaLabel');
    const actualEtaLabel = $('#actualEtaLabel');
    const progressBar = $('#goalProgressBar');
    const progressText = $('#goalProgressText');
    const lagNote = $('#planLagNote');
    const checklist = $('#lagChecklist');
    const maintenanceBox = $('#maintenanceBox');
    if (maintenanceBox) maintenanceBox.hidden = true;
    if (checklist) checklist.hidden = true;
    if (!latest || !goal) {
      status.textContent = '待记录';
      status.className = 'pill';
      progressText.textContent = '记录体重后显示目标进度';
      if (progressBar) progressBar.style.width = '0%';
      if (planEta) planEta.textContent = '—';
      if (actualEta) actualEta.textContent = '—';
      return;
    }

    const weights = sortedWeights();
    const start = Number(state.startWeight) || Number(weights[0] && weights[0].value) || latest.value;
    const totalLoss = start - goal;
    const lost = start - latest.value;
    const reached = latest.value <= goal + 0.05;

    if (maintenance) {
      status.textContent = maintenance.phase === 'maintenance' ? '维持期' : '反向饮食';
      status.className = 'pill pill-green';
      const percent = 100;
      if (progressBar) progressBar.style.width = `${percent}%`;
      progressText.textContent = `已达成目标 · 维持第 ${Math.min(4, maintenance.weeks + 1)}/4 周`;
      if (planEta) planEta.textContent = `${formatNumber(maintenance.tdee)} kcal`;
      if (actualEta) {
        actualEta.textContent = maintenance.phase === 'maintenance'
          ? '4 周后'
          : `+${maintenance.stage * 125} kcal`;
      }
      if (planEtaLabel) planEtaLabel.textContent = '维持热量';
      if (actualEtaLabel) actualEtaLabel.textContent = '反向饮食';
      lagNote.textContent = maintenance.phase === 'maintenance'
        ? '先用 4 周验证体重是否稳定，不急着继续加餐。'
        : `每 2 周增加 100–150 kcal；当前第 ${maintenance.stage} 档，体重连续上涨时回退一档。`;
      lagNote.className = 'plan-lag-note good';
      return;
    }

    const metrics = state.profile ? computeMetrics(state.profile) : null;
    const plannedRate = metrics && metrics.goalType === 'cut' ? metrics.weeklyLoss : 0;
    const actualRate = actualWeeklyRate14();
    const remaining = Math.max(0, latest.value - goal);
    const plannedDate = plannedRate > 0 && remaining > 0
      ? addDays(new Date(), Math.ceil((remaining / plannedRate) * 7))
      : null;
    const actualDate = actualRate > 0 && remaining > 0
      ? addDays(new Date(), Math.ceil((remaining / actualRate) * 7))
      : null;
    const lowActualRate = actualRate != null && plannedRate > 0 && actualRate < plannedRate * 0.8;

    const percent = totalLoss > 0 ? clamp((lost / totalLoss) * 100, 0, 100) : (reached ? 100 : 0);
    if (progressBar) progressBar.style.width = `${percent.toFixed(1)}%`;
    if (reached) {
      status.textContent = '目标达成';
      status.className = 'pill pill-green';
      progressText.textContent = `已减 ${formatWeightValue(Math.max(0, lost))} / 目标 ${formatWeight(totalLoss)}（100%）`;
      if (planEta) planEta.textContent = '已达成';
      if (actualEta) actualEta.textContent = '已达成';
      if (planEtaLabel) planEtaLabel.textContent = '按计划';
      if (actualEtaLabel) actualEtaLabel.textContent = '按实际';
      lagNote.textContent = '目标达成后建议进入 4 周维持期，先把成果稳住。';
      lagNote.className = 'plan-lag-note good';
      if (maintenanceBox) maintenanceBox.hidden = false;
      return;
    }

    status.textContent = percent >= 100 ? '接近目标' : '进行中';
    status.className = percent >= 100 ? 'pill pill-green' : 'pill';
    progressText.textContent = `已减 ${formatWeightValue(Math.max(0, lost))} / 目标 ${formatWeight(Math.max(0, totalLoss))}（${Math.round(percent)}%）`;
    if (planEta) planEta.textContent = plannedDate ? formatEtaDate(plannedDate) : '—';
    if (actualEta) actualEta.textContent = actualDate ? formatEtaDate(actualDate) : '暂不可估';
    if (planEtaLabel) planEtaLabel.textContent = '按计划速率';
    if (actualEtaLabel) actualEtaLabel.textContent = '按近 14 天实际';

    let note = '';
    let tone = 'good';
    let showChecklist = false;
    if (!plannedDate) {
      note = '目标速率不适用，请检查目标设置。';
      tone = 'muted';
    } else if (!actualDate) {
      note = actualRate == null
        ? '记录满 7 天后，才能按实际趋势预测达成日期。'
        : '过去 14 天没有下降趋势，先按清单排查记录、周末热量和水分波动。';
      tone = actualRate == null ? 'muted' : 'warn';
    } else {
      const diffDays = Math.round((actualDate - plannedDate) / 86400000);
      if (diffDays > 120) {
        note = `按过去 14 天趋势，预计比计划晚约 ${Math.round(diffDays / 30)} 个月，先排查记录与周末热量，不必急着砍热量。`;
        tone = 'warn';
      } else if (diffDays > 2) {
        note = `比计划慢 ${diffDays} 天，先排查记录与周末热量，不必急着砍热量。`;
        tone = 'warn';
      } else if (diffDays < -2) {
        note = `比计划快 ${Math.abs(diffDays)} 天，保持当前节奏，注意不要过度追求速度。`;
        tone = 'good';
      } else {
        note = '与计划基本一致，按当前节奏继续走。';
      }
    }
    showChecklist = lowActualRate;
    lagNote.textContent = note;
    lagNote.className = `plan-lag-note ${tone}`;
    if (checklist) checklist.hidden = !showChecklist;
  }

  function enterMaintenanceMode() {
    if (!state.profile) return;
    const latest = latestWeightPoint();
    if (!latest) {
      showToast('先记录一次体重');
      return;
    }
    const oldTarget = Number(state.target);
    state.profile = { ...state.profile, goalType: 'maintain' };
    const metrics = computeMetrics(state.profile);
    state.target = metrics.target;
    state.maintenance = {
      active: true,
      startDate: dateKey(),
      step: 0,
      stable: false
    };
    recordBudgetChange(oldTarget, metrics.target, '进入维持期', latest.value);
    saveState();
    renderWeightPageV2();
    showToast(`已进入维持期：目标热量 ${formatNumber(metrics.target)} kcal`);
  }

  function renderPlateauCard() {
    const body = $('#plateauBody');
    if (!body) return;
    const today = startOfDay(new Date());
    const start = addDays(today, -13);
    const firstStart = start;
    const firstEnd = addDays(today, -7);
    const secondStart = addDays(today, -6);
    const secondEnd = today;
    const firstAvg = weeklyAverageBetween(firstStart, firstEnd);
    const secondAvg = weeklyAverageBetween(secondStart, secondEnd);
    const completeness = completenessBetween(start, today);
    const weightsCount = state.weights.filter(
      (item) => item.date >= dateKey(start) && item.date <= dateKey(today)
    ).length;

    if (weightsCount < 2 || firstAvg == null || secondAvg == null) {
      body.innerHTML = `
        <p class="plateau-muted">过去 14 天记录不足，暂时无法判断平台期。连续记录两周后会自动判断。</p>`;
      return;
    }
    const delta = secondAvg - firstAvg;
    if (Math.abs(delta) < 0.2 && completeness >= 0.7) {
      body.innerHTML = `
        <div class="plateau-alert">
          <div>
            <strong>可能进入平台期</strong>
            <p>过去 14 天周均变化 ${formatWeightDelta(delta, 2)}，记录完整度 ${Math.round(completeness * 100)}%。先别急着砍热量，按下面三步排查。</p>
          </div>
          <span class="pill pill-amber">14 天停滞</span>
        </div>
        <div class="plateau-actions">
          <div><b>1</b><span><strong>先检查记录</strong><small>很多人只是少记了；把饮食和称重补全再看一周。</small></span></div>
          <div><b>2</b><span><strong>增加日常活动</strong><small>每天多走 1,500–2,000 步，先别加高强度有氧。</small></span></div>
          <div><b>3</b><span><strong>检查睡眠与训练</strong><small>连续两周疲劳、睡不好也会停滞；先恢复再谈减脂。</small></span></div>
        </div>`;
      return;
    }
    if (Math.abs(delta) < 0.2 && completeness < 0.7) {
      body.innerHTML = `
        <div class="plateau-alert incomplete">
          <div>
            <strong>周均变化不大，但记录还不完整</strong>
            <p>过去 14 天周均变化 ${formatWeightDelta(delta, 2)}，记录完整度只有 ${Math.round(completeness * 100)}%。现在更像“数据不够”，不是平台期。</p>
          </div>
          <span class="pill">先补记录</span>
        </div>
        <p class="plateau-tip">先把饮食、饮水、运动和称重记录到 70% 以上，再根据周均判断。</p>`;
      return;
    }
    body.innerHTML = `
      <div class="plateau-normal">
        <span class="plateau-check">✓</span>
        <div>
          <strong>暂未发现平台期</strong>
          <p>过去 14 天周均变化 ${formatWeightDelta(delta, 2)}，记录完整度 ${Math.round(completeness * 100)}%。继续保持记录。</p>
        </div>
      </div>`;
  }

  function renderWeightQuality() {
    const note = $('#weightQualityNote');
    if (!note) return;
    const list = sortedWeights();
    if (list.length < 2) {
      note.hidden = true;
      return;
    }
    const last = list[list.length - 1];
    const previous = list[list.length - 2];
    const diff = last.value - previous.value;
    const gapDays = Math.abs((parseDateKey(last.date) - parseDateKey(previous.date)) / 86400000);
    if (Math.abs(diff) > 1.5 && gapDays <= 1) {
      note.hidden = false;
      note.textContent = `单次变化 ${formatWeightDelta(diff)}，可能是水分或称重差异，建议看周均。`;
      note.className = 'weight-quality-note warn';
    } else {
      note.hidden = true;
    }
  }

  function cycleWindowForDate(key) {
    if (!state.cycle || !state.cycle.enabled) return null;
    const target = parseDateKey(key);
    const periods = Array.isArray(state.cycle.periods) ? state.cycle.periods : [];
    for (const period of periods) {
      if (!period || !period.start) continue;
      const start = parseDateKey(period.start);
      const end = period.end ? parseDateKey(period.end) : start;
      const from = addDays(start, -3);
      const to = addDays(start, 2);
      if (target >= from && target <= to) {
        return { period, dayFromStart: Math.round((target - start) / 86400000) };
      }
      if (target >= start && target <= end) {
        return { period, dayFromStart: Math.round((target - start) / 86400000) };
      }
    }
    return null;
  }

  function cycleWaterStatus() {
    const latest = latestWeightPoint();
    if (!latest) return null;
    const window = cycleWindowForDate(latest.date);
    if (!window) return null;
    const list = sortedWeights();
    const previous = list[list.length - 2];
    const diff = previous ? latest.value - previous.value : 0;
    return {
      window,
      diff,
      isWater: diff >= 0.5 && diff <= 1.2
    };
  }

  function renderCycleWaterNote() {
    const note = $('#cycleChartNote');
    if (!note) return;
    if (!state.cycle || !state.cycle.enabled) {
      note.hidden = true;
      return;
    }
    const status = cycleWaterStatus();
    if (!status) {
      note.hidden = true;
      return;
    }
    note.hidden = false;
    note.textContent = status.isWater
      ? `经期前水分波动：体重上涨 ${status.diff.toFixed(1)} kg 属正常，不当作变胖，建议看周均。`
      : '当前处于经期及前后窗口，体重波动会比平时大，建议看周均。';
  }

  function renderBmiContext() {
    const context = $('#bmiContext');
    if (!context) return;
    const latest = latestWeightPoint();
    if (!latest || !state.profile) {
      context.textContent = 'BMI 只看身高体重，不区分肌肉和脂肪，建议结合体脂率与腰围一起看。';
      return;
    }
    const bmi = bmiFor(latest.value, state.profile.height);
    const measurement = latestMeasurement();
    const bodyFat = measurement && Number(measurement.bodyFat)
      ? Number(measurement.bodyFat)
      : Number(state.profile.bodyFat) || null;
    const waist = measurement && Number(measurement.waist) ? Number(measurement.waist) : null;
    const lowBodyFat = bodyFat != null && bodyFat <= (state.profile.sex === 'male' ? 20 : 28);
    const pill = $('#bmiPill');
    if (bmi >= 24 && lowBodyFat && pill) {
      pill.textContent = 'BMI 仅供参照';
      pill.className = 'pill';
    }
    if (lowBodyFat) {
      context.textContent = `你的体脂率 ${bodyFat.toFixed(1)}%${waist ? `、腰围 ${formatLength(waist)}` : ''}，BMI ${bmi.toFixed(1)} 可能受肌肉量影响。BMI 只能当参考，围度和体脂更能说明体型变化。`;
    } else if (bodyFat != null) {
      context.textContent = `BMI ${bmi.toFixed(1)}，体脂率 ${bodyFat.toFixed(1)}%${waist ? `、腰围 ${formatLength(waist)}` : ''}。三个指标一起看，比单看 BMI 更可靠。`;
    } else {
      context.textContent = `BMI ${bmi.toFixed(1)} 只看身高体重，不区分肌肉和脂肪。${waist ? `你的腰围 ${formatLength(waist)}，` : ''}建议补充体脂率，或每两周量一次围度。`;
    }
  }

  function renderWeightTrendChart() {
    const svg = $('#weightChart');
    if (!svg) return;
    const wrap = svg.parentElement;
    const width = Math.max(wrap.clientWidth, 320);
    const height = wrap.clientHeight || 330;
    const today = startOfDay(new Date());
    const all = sortedWeights();
    let start;
    let end = today;
    if (activeRange === 'all') {
      start = all.length ? parseDateKey(all[0].date) : addDays(today, -29);
    } else {
      start = addDays(today, -(Number(activeRange) - 1));
    }
    if (all.length && parseDateKey(all[all.length - 1].date) > end) {
      end = parseDateKey(all[all.length - 1].date);
    }
    const raw = all
      .filter((item) => {
        const date = parseDateKey(item.date);
        return date >= start && date <= end;
      })
      .map((item) => ({ date: item.date, value: Number(item.value) }));
    const latest = all.length ? all[all.length - 1] : null;
    const goal = Number(state.goalWeight);
    const demoNote = $('#demoNote');
    if (demoNote) demoNote.hidden = !state.weights.some((item) => item.demo);

    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    if ($('#chartGoal')) $('#chartGoal').textContent = goal ? formatWeight(goal) : '—';

    const comparison = weeklyChangeComparison();
    const water = cycleWaterStatus();
    if ($('#chartChange')) {
      if (comparison.delta == null) {
        $('#chartChange').textContent = '—';
        $('#chartChange').style.color = '';
      } else {
        $('#chartChange').textContent = formatWeightDelta(comparison.delta);
        $('#chartChange').style.color = comparison.delta <= 0
          ? 'var(--green)'
          : (water && water.isWater ? 'var(--amber)' : 'var(--red)');
      }
    }
    if ($('#chartChangeLabel')) $('#chartChangeLabel').textContent = comparison.label;
    if ($('#chartCurrent')) {
      $('#chartCurrent').textContent = latest ? formatWeight(latest.value) : '—';
    }

    if (!raw.length) {
      svg.innerHTML = `<text x="${width / 2}" y="${height / 2}" text-anchor="middle"
        fill="#a1a1a6" font-size="13">记录第一条体重，就能看到趋势</text>`;
      if ($('#chartRawNote')) $('#chartRawNote').hidden = true;
      return;
    }

    const averageSeries = raw.map((point) => {
      const date = parseDateKey(point.date);
      const values = all
        .filter((item) => {
          const itemDate = parseDateKey(item.date);
          return itemDate >= addDays(date, -6) && itemDate <= date;
        })
        .map((item) => Number(item.value))
        .filter(Number.isFinite);
      return {
        date: point.date,
        value: values.reduce((sum, value) => sum + value, 0) / values.length,
        count: values.length
      };
    });

    const values = [
      ...raw.map((item) => item.value),
      ...averageSeries.map((item) => item.value),
      ...(goal ? [goal] : [])
    ];
    let min = Math.min(...values);
    let max = Math.max(...values);
    if (max - min < 2) {
      const middle = (max + min) / 2;
      min = middle - 1;
      max = middle + 1;
    }
    const span = max - min;
    min -= span * 0.12;
    max += span * 0.12;

    const padding = { top: 34, right: 56, bottom: 38, left: 14 };
    const innerW = width - padding.left - padding.right;
    const innerH = height - padding.top - padding.bottom;
    const startMs = start.getTime();
    const endMs = Math.max(end.getTime(), startMs + 86400000);
    const xOf = (key) => {
      const date = parseDateKey(key);
      return padding.left + ((date.getTime() - startMs) / (endMs - startMs)) * innerW;
    };
    const yOf = (value) => padding.top + ((max - value) / (max - min)) * innerH;

    let grid = '';
    for (let index = 0; index <= 4; index += 1) {
      const value = max - ((max - min) / 4) * index;
      const y = padding.top + (innerH / 4) * index;
      grid += `<line x1="${padding.left}" y1="${y}" x2="${width - padding.right}" y2="${y}"
        stroke="#f0f0f2" stroke-width="1" ${index === 0 ? '' : 'stroke-dasharray="3 6"'}/>`;
      grid += `<text x="${width - padding.right + 10}" y="${y + 4}"
        fill="#a1a1a6" font-size="10.5">${formatWeightValue(value)}</text>`;
    }

    let weekLines = '';
    let cursor = startOfWeek(start);
    if (cursor < start) cursor = addDays(cursor, 7);
    while (cursor <= end) {
      const x = xOf(dateKey(cursor));
      weekLines += `<line x1="${x}" y1="${padding.top}" x2="${x}" y2="${padding.top + innerH}"
        stroke="#dcdce1" stroke-width="1" stroke-dasharray="2 7"/>`;
      weekLines += `<text x="${x}" y="${padding.top - 9}" fill="#a1a1a6"
        font-size="9.5" text-anchor="middle">${cursor.getMonth() + 1}/${cursor.getDate()}</text>`;
      cursor = addDays(cursor, 7);
    }

    let cycleBands = '';
    if (state.cycle && state.cycle.enabled) {
      (state.cycle.periods || []).forEach((period) => {
        if (!period || !period.start) return;
        const cycleStart = parseDateKey(period.start);
        const cycleEnd = period.end ? parseDateKey(period.end) : cycleStart;
        if (cycleEnd < start || cycleStart > end) return;
        const from = new Date(Math.max(cycleStart.getTime(), start.getTime()));
        const to = new Date(Math.min(cycleEnd.getTime(), end.getTime()));
        const x1 = xOf(dateKey(from));
        const x2 = xOf(dateKey(to));
        cycleBands += `<rect x="${x1}" y="${padding.top}" width="${Math.max(4, x2 - x1)}"
          height="${innerH}" fill="rgba(232, 140, 166, 0.12)"/>`;
        cycleBands += `<text x="${x1 + 5}" y="${padding.top + 13}" fill="#b76a82"
          font-size="9.5">经期</text>`;
      });
    }

    let budgetMarks = '';
    (state.budgetHistory || []).forEach((item) => {
      if (!item || !item.date) return;
      const date = parseDateKey(item.date);
      if (date < start || date > end) return;
      const x = xOf(item.date);
      budgetMarks += `<line x1="${x}" y1="${padding.top}" x2="${x}" y2="${padding.top + innerH}"
        stroke="#d6a24a" stroke-width="1" stroke-dasharray="3 5" opacity="0.55">
        <title>预算调整 ${item.old != null ? formatNumber(item.old) + ' → ' : ''}${formatNumber(item.new)} kcal</title>
      </line>`;
      budgetMarks += `<circle cx="${x}" cy="${padding.top - 2}" r="3.5" fill="#b7791f"/>`;
    });

    const rawCoords = raw.map((item) => ({ x: xOf(item.date), y: yOf(item.value), item }));
    const avgCoords = averageSeries.map((item) => ({ x: xOf(item.date), y: yOf(item.value), item }));
    const goalLine = goal
      ? `<line x1="${padding.left}" y1="${yOf(goal)}" x2="${width - padding.right}" y2="${yOf(goal)}"
          stroke="#34c759" stroke-width="1.2" stroke-dasharray="5 6" opacity="0.55"/>
        <text x="${padding.left + 4}" y="${yOf(goal) - 6}" fill="#248a3d"
          font-size="10.5">目标 ${formatWeight(goal)}</text>`
      : '';
    const rawLine = rawCoords.length > 1
      ? `<path d="${smoothPath(rawCoords)}" fill="none" stroke="#a9b4ac" stroke-width="1.3"
          stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/>`
      : '';
    const avgLine = avgCoords.length > 1
      ? `<path d="${smoothPath(avgCoords)}" fill="none" stroke="#248a3d" stroke-width="2.8"
          stroke-linecap="round" stroke-linejoin="round"/>`
      : '';
    const rawDots = rawCoords.map((point, index) => {
      const isLast = index === rawCoords.length - 1;
      return `<circle cx="${point.x}" cy="${point.y}" r="${isLast ? 4.5 : 2.8}"
        fill="${isLast ? '#248a3d' : '#ffffff'}" stroke="#248a3d"
        stroke-width="${isLast ? 2 : 1.4}" opacity="${isLast ? 1 : 0.65}"/>
        <circle class="chart-point-hit" cx="${point.x}" cy="${point.y}" r="13" fill="transparent"
          data-date="${point.item.date}" data-value="${point.item.value}" style="cursor:pointer"/>`;
    }).join('');
    const avgDots = avgCoords.map((point) => `
      <circle cx="${point.x}" cy="${point.y}" r="2.2" fill="#248a3d" opacity="0.35"/>`).join('');

    let labels = '';
    if (rawCoords.length === 1) {
      labels = `<text x="${rawCoords[0].x}" y="${height - 10}" fill="#a1a1a6"
        font-size="10.5" text-anchor="middle">${formatMonthDay(parseDateKey(raw[0].date))}</text>`;
    } else {
      const labelCount = Math.min(4, raw.length);
      const indexes = new Set();
      for (let index = 0; index < labelCount; index += 1) {
        indexes.add(Math.round((index / Math.max(1, labelCount - 1)) * (raw.length - 1)));
      }
      raw.forEach((item, index) => {
        if (!indexes.has(index)) return;
        labels += `<text x="${xOf(item.date)}" y="${height - 10}" fill="#a1a1a6"
          font-size="10.5" text-anchor="middle">${formatMonthDay(parseDateKey(item.date))}</text>`;
      });
    }

    const showAverage = weightChartMode !== 'raw';
    const showRawLine = weightChartMode !== 'average';
    svg.innerHTML = `
      <defs>
        <linearGradient id="areaGradient" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#34c759" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="#34c759" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${cycleBands}
      ${grid}
      ${weekLines}
      ${budgetMarks}
      ${goalLine}
      ${showAverage && avgLine ? `<path d="${avgLine}" fill="none" stroke="#248a3d" stroke-width="2.8"
        stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${showRawLine && rawLine ? rawLine : ''}
      ${weightChartMode !== 'raw' ? avgDots : ''}
      ${rawDots}
${labels}
      <text x="${width - padding.right + 10}" y="${padding.top - 14}"
        fill="#a1a1a6" font-size="9.5" text-anchor="start">${weightUnit()}</text>
    `;
    bindChartTooltips(svg);

    if ($('#chartRawNote')) {
      if (raw.length > 1) {
        const rawChange = raw[raw.length - 1].value - raw[0].value;
        $('#chartRawNote').hidden = false;
        $('#chartRawNote').textContent = `原始首末差 ${formatWeightDelta(rawChange)}（仅参考，不作为期间变化）`;
      } else {
        $('#chartRawNote').hidden = true;
      }
    }
    renderCycleWaterNote();
  }

  function latestMeasurement() {
    const store = state.measurements && typeof state.measurements === 'object' ? state.measurements : {};
    const dates = Object.keys(store).filter((key) => key <= dateKey()).sort();
    if (!dates.length) return null;
    const date = dates[dates.length - 1];
    return { date, ...store[date] };
  }

  function measurementSummaryHtml() {
    const latest = latestMeasurement();
    if (!latest) {
      return '<p class="measurement-empty">还没有围度记录。每两周量一次，和体重一起看更有说服力。</p>';
    }
    const items = [
      ['腰围', latest.waist, lengthUnit()],
      ['臀围', latest.hip, lengthUnit()],
      ['大腿', latest.thigh, lengthUnit()],
      ['手臂', latest.arm, lengthUnit()],
      ['体脂率', latest.bodyFat, '%']
    ].filter((item) => Number(item[1]) > 0);
    return `<div class="measurement-chips">${items.map(([label, value, unit]) => {
      const display = unit === '%' ? Number(value).toFixed(1) : formatLengthValue(value);
      return `<span class="measurement-chip"><small>${label}</small><strong>${display}<em>${unit}</em></strong></span>`;
    }).join('')}</div>
    <p class="measurement-date">最近测量：${trainingDateLabel(latest.date)}</p>`;
  }

  function renderMeasurements() {
    const summary = $('#measurementSummary');
    if (summary) summary.innerHTML = measurementSummaryHtml();
    const reminder = $('#measureReminder');
    const reminderInline = $('#measureReminderInline');
    if (reminder) {
      const latest = latestMeasurement();
      let text = '建议每两周量一次围度，和称重放在同一天。';
      let className = 'measure-reminder due';
      if (latest) {
        const days = Math.max(0, Math.round((startOfDay(new Date()) - parseDateKey(latest.date)) / 86400000));
        if (days >= 14) {
          text = `距上次围度记录 ${days} 天，该量一次了。`;
          className = 'measure-reminder due';
        } else {
          text = `上次围度记录 ${days} 天前，保持每两周一次的节奏。`;
          className = 'measure-reminder';
        }
      }
      reminder.textContent = text;
      reminder.className = className;
      if (reminderInline) {
        reminderInline.textContent = text;
        reminderInline.className = className;
      }
    }

    renderCompositionChart();
  }

  function renderCompositionChart() {
    const svg = $('#compositionChart');
    if (!svg) return;
    const wrap = svg.parentElement;
    const width = Math.max(wrap.clientWidth, 300);
    const height = wrap.clientHeight || 220;
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    const store = state.measurements && typeof state.measurements === 'object' ? state.measurements : {};
    const dates = Object.keys(store)
      .filter((key) => key <= dateKey() && Number(store[key].waist) > 0)
      .sort()
      .slice(-14);
    const points = dates.map((key) => {
      const measurement = store[key];
      const weightList = sortedWeights()
        .filter((item) => item.date <= key)
        .sort((a, b) => b.date.localeCompare(a.date));
      const weight = weightList[0];
      const weightDays = weight
        ? Math.abs((parseDateKey(key) - parseDateKey(weight.date)) / 86400000)
        : Infinity;
      return {
        date: key,
        waist: Number(measurement.waist),
        weight: weightDays <= 7 ? Number(weight.value) : null
      };
    }).filter((item) => item.waist > 0);
    if (points.length < 2) {
      svg.innerHTML = `<text x="${width / 2}" y="${height / 2}" text-anchor="middle"
        fill="#a1a1a6" font-size="12">再记录一次腰围，就能看到围度趋势</text>`;
      return;
    }
    const validWeight = points.map((item) => item.weight).filter((value) => value != null);
    const waistValues = points.map((item) => item.waist);
    if (!validWeight.length) {
      svg.innerHTML = `<text x="${width / 2}" y="${height / 2}" text-anchor="middle"
        fill="#a1a1a6" font-size="12">需要和体重同期的腰围数据</text>`;
      return;
    }
    let waistMin = Math.min(...waistValues);
    let waistMax = Math.max(...waistValues);
    let weightMin = Math.min(...validWeight);
    let weightMax = Math.max(...validWeight);
    if (waistMax - waistMin < 2) {
      waistMin -= 1;
      waistMax += 1;
    }
    if (weightMax - weightMin < 1) {
      weightMin -= 0.5;
      weightMax += 0.5;
    }
    const padding = { top: 24, right: 48, bottom: 28, left: 40 };
    const innerW = width - padding.left - padding.right;
    const innerH = height - padding.top - padding.bottom;
    const xOf = (index) => padding.left + (index / (points.length - 1)) * innerW;
    const waistY = (value) => padding.top + ((waistMax - value) / (waistMax - waistMin)) * innerH;
    const weightY = (value) => padding.top + ((weightMax - value) / (weightMax - weightMin)) * innerH;
    const waistLine = smoothPath(points.map((item, index) => ({ x: xOf(index), y: waistY(item.waist) })));
    const weightPoints = points
      .map((item, index) => (item.weight != null ? { x: xOf(index), y: weightY(item.weight) } : null))
      .filter(Boolean);
    const weightLine = smoothPath(weightPoints);
    let labels = '';
    [0, Math.floor((points.length - 1) / 2), points.length - 1].forEach((index, order) => {
      if (order > 0 && index === 0) return;
      labels += `<text x="${xOf(index)}" y="${height - 8}" fill="#a1a1a6"
        font-size="9.5" text-anchor="middle">${formatMonthDay(parseDateKey(points[index].date))}</text>`;
    });
    svg.innerHTML = `
      <text x="${padding.left}" y="${padding.top - 10}" fill="#248a3d" font-size="9.5">腰围 ${lengthUnit()}</text>
      <text x="${width - padding.right}" y="${padding.top - 10}" fill="#b7791f"
        font-size="9.5" text-anchor="end">体重 ${weightUnit()}</text>
      <line x1="${padding.left}" y1="${padding.top}" x2="${padding.left}" y2="${padding.top + innerH}"
        stroke="#edf0ed" stroke-width="1"/>
      <line x1="${width - padding.right}" y1="${padding.top}" x2="${width - padding.right}"
        y2="${padding.top + innerH}" stroke="#edf0ed" stroke-width="1"/>
      ${waistLine ? `<path d="${waistLine}" fill="none" stroke="#248a3d" stroke-width="2.2"
        stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${weightLine ? `<path d="${weightLine}" fill="none" stroke="#c28a2e" stroke-width="1.8"
        stroke-dasharray="5 5" stroke-linecap="round" stroke-linejoin="round"/>` : ''}
      ${points.map((item, index) => `<circle cx="${xOf(index)}" cy="${waistY(item.waist)}"
        r="3.5" fill="#fff" stroke="#248a3d" stroke-width="2"/>`).join('')}
      ${points.map((item, index) => item.weight == null ? '' : `<circle cx="${xOf(index)}"
        cy="${weightY(item.weight)}" r="3" fill="#fff" stroke="#c28a2e" stroke-width="1.8"/>`).join('')}
      ${labels}
      <text x="${padding.left}" y="${height - 8}" fill="#a1a1a6" font-size="9">${formatLengthValue(waistMin)}</text>
      <text x="${width - padding.right}" y="${height - 8}" fill="#a1a1a6"
        font-size="9" text-anchor="end">${formatWeightValue(weightMin)}</text>`;
  }

  function renderCycleSettings() {
    const toggle = $('#cycleToggle');
    const body = $('#cycleBody');
    if (!toggle || !body) return;
    const cycle = state.cycle && typeof state.cycle === 'object'
      ? state.cycle
      : { enabled: false, periods: [] };
    toggle.checked = Boolean(cycle.enabled);
    body.hidden = !cycle.enabled;
    if (!cycle.enabled) return;
    const list = $('#cycleList');
    if (list) {
      const periods = [...(cycle.periods || [])].sort((a, b) => b.start.localeCompare(a.start));
      list.innerHTML = periods.length ? periods.map((period) => `
        <div class="cycle-item">
          <span>${formatMonthDay(parseDateKey(period.start))} – ${period.end ? formatMonthDay(parseDateKey(period.end)) : '—'}</span>
          <button type="button" data-cycle-delete="${escapeHtml(period.id || period.start)}"
            aria-label="删除这条经期记录">×</button>
        </div>`).join('') : '<p class="cycle-empty">还没有经期记录。记录开始和结束日期后，曲线会自动加浅色底色。</p>';
    }
    const startInput = $('#cycleStart');
    const endInput = $('#cycleEnd');
    if (startInput && !startInput.value) startInput.value = dateKey(addDays(new Date(), -4));
    if (endInput && !endInput.value) endInput.value = dateKey();
  }

  function addCyclePeriod() {
    const start = $('#cycleStart') ? $('#cycleStart').value : '';
    const end = $('#cycleEnd') ? $('#cycleEnd').value : '';
    if (!start) {
      showToast('请选择经期开始日期');
      return;
    }
    if (end && end < start) {
      showToast('结束日期不能早于开始日期');
      return;
    }
    state.cycle = state.cycle || { enabled: false, periods: [] };
    state.cycle.periods = Array.isArray(state.cycle.periods) ? state.cycle.periods : [];
    state.cycle.periods.push({
      id: `cycle-${Date.now()}`,
      start,
      end: end || start
    });
    state.cycle.periods = state.cycle.periods.slice(-24);
    saveState();
    renderCycleSettings();
    renderWeightTrendChart();
    showToast('经期记录已保存，曲线已标注');
  }

  function deleteCyclePeriod(id) {
    if (!state.cycle) return;
    state.cycle.periods = (state.cycle.periods || []).filter(
      (period) => (period.id || period.start) !== id
    );
    saveState();
    renderCycleSettings();
    renderWeightTrendChart();
    showToast('已删除经期记录');
  }

  const PHOTO_STORAGE_KEY = 'leanfit:photos:v1';

  function photoStorage() {
    return isDemoMode() ? sessionStorage : localStorage;
  }

  function readPhotos() {
    try {
      const raw = photoStorage().getItem(PHOTO_STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list : [];
    } catch (error) {
      return [];
    }
  }

  function writePhotos(list) {
    try {
      photoStorage().setItem(PHOTO_STORAGE_KEY, JSON.stringify(list.slice(-12)));
      return true;
    } catch (error) {
      showToast('照片太大，本地空间不足；可删除旧照片后再试');
      return false;
    }
  }

  function renderPhotoGallery() {
    const list = readPhotos().slice(-12);
    const count = $('#photoCount');
    if (count) count.textContent = list.length ? `${list.length} 张照片` : '还没有照片';
    const gallery = $('#photoGallery');
    if (!gallery) return;
    if (!list.length) {
      gallery.innerHTML = '<p class="photo-empty">还没有体型照片。每次记录后可以上传一张，默认隐藏，只有你点击后才显示。</p>';
      return;
    }
    const sorted = [...list].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const first = sorted[0];
    const last = sorted[sorted.length - 1];
    const beforeLabel = first.date ? `${formatMonthDay(parseDateKey(first.date))}` : '之前';
    const afterLabel = last.date ? `${formatMonthDay(parseDateKey(last.date))}` : '最近';
    const figure = (photo, label, caption) => `
      <figure class="photo-figure">
        <img src="${photo.data}" alt="${escapeHtml(caption)}体型照片">
        <figcaption>${label}${photo.note ? ` · ${escapeHtml(photo.note)}` : ''}</figcaption>
      </figure>`;
    const compare = first.id === last.id
      ? figure(last, afterLabel, '最近')
      : `${figure(first, beforeLabel, '之前')}${figure(last, afterLabel, '最近')}`;
    gallery.innerHTML = `
      <div class="photo-pair">${compare}</div>
      <div class="photo-list">
        ${sorted.map((photo) => `
          <span class="photo-thumb">
            <img src="${photo.data}" alt="体型照片缩略图">
            <button type="button" data-photo-delete="${escapeHtml(photo.id)}"
              aria-label="删除这张照片">×</button>
          </span>`).join('')}
      </div>
      <p class="photo-note">照片只保存在本设备的浏览器中，不会上传。对比图默认使用最早和最近两张。</p>`;
  }

  function renderPhotos() {
    const reveal = $('#photoRevealBtn');
    const privacy = $('#photoPrivacy');
    const gallery = $('#photoGallery');
    if (!reveal || !privacy || !gallery) return;
    const enabled = normalizeSettings(state.settings).photosEnabled;
    const toggle = $('#photoEnabledToggle');
    const hint = $('#photoDisabledHint');
    const upload = document.querySelector('.photo-upload');
    const footnote = document.querySelector('.photo-footnote');
    if (toggle) toggle.checked = enabled;
    if (hint) hint.hidden = enabled;
    if (!enabled) {
      reveal.hidden = true;
      privacy.hidden = true;
      gallery.hidden = true;
      if (upload) upload.hidden = true;
      if (footnote) footnote.hidden = true;
      return;
    }
    reveal.hidden = false;
    if (upload) upload.hidden = false;
    if (footnote) footnote.hidden = false;
    if (photoRevealStage === 0) {
      privacy.hidden = true;
      gallery.hidden = true;
      reveal.textContent = '查看体型照片（默认隐藏）';
    } else if (photoRevealStage === 1) {
      privacy.hidden = false;
      gallery.hidden = true;
      reveal.textContent = '继续保持隐藏';
    } else {
      privacy.hidden = true;
      gallery.hidden = false;
      reveal.textContent = '收起照片';
      renderPhotoGallery();
    }
    const count = $('#photoCount');
    if (count && photoRevealStage === 0) {
      const photos = readPhotos();
      count.textContent = photos.length ? `${photos.length} 张·默认隐藏` : '还没有照片';
    }
  }

  function compressPhoto(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = reject;
      reader.onload = () => {
        const image = new Image();
        image.onerror = reject;
        image.onload = () => {
          const maxSide = 720;
          const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(image.width * scale));
          canvas.height = Math.max(1, Math.round(image.height * scale));
          const context = canvas.getContext('2d');
          if (!context) {
            reject(new Error('无法处理图片'));
            return;
          }
          context.drawImage(image, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.72));
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function handlePhotoFile(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
      showToast('请选择图片文件');
      return;
    }
    try {
      const data = await compressPhoto(file);
      const list = readPhotos();
      list.push({
        id: `photo-${Date.now()}`,
        date: $('#photoDate') ? $('#photoDate').value || dateKey() : dateKey(),
        pose: $('#photoPose') ? $('#photoPose').value : '正面',
        note: $('#photoPose') ? $('#photoPose').value : '',
        data
      });
      if (!writePhotos(list)) return;
      photoRevealStage = 2;
      renderPhotos();
      showToast('照片已保存在本设备');
    } catch (error) {
      showToast('照片读取失败，换一张试试');
    }
  }

  function deletePhoto(id) {
    const list = readPhotos().filter((photo) => photo.id !== id);
    writePhotos(list);
    renderPhotos();
    showToast('照片已删除');
  }

  function openMeasureFields() {
    const fields = $('#measureFields');
    if (!fields) return;
    fields.hidden = false;
    const latest = latestMeasurement();
    if (latest) {
      ['waist', 'hip', 'thigh', 'arm', 'bodyFat'].forEach((field) => {
        const input = $(`#measure${field.charAt(0).toUpperCase()}${field.slice(1)}`);
        if (!input || input.value || !(Number(latest[field]) > 0)) return;
        input.value = field === 'bodyFat'
          ? String(latest[field])
          : formatLengthValue(latest[field], 2);
      });
    }
    const toggle = $('#measureToggle');
    if (toggle) toggle.textContent = '收起围度与体脂';
    const first = $('#measureWaist');
    if (first) first.focus();
  }

  function renderUnitLabels() {
    const wUnit = weightUnit();
    const lUnit = lengthUnit();
    const weightLabel = document.querySelector('label[for="recordWeight"]');
    if (weightLabel) weightLabel.textContent = `体重（${wUnit}）`;
    const goalLabel = document.querySelector('label[for="goalInput"]');
    if (goalLabel) goalLabel.textContent = `目标体重（${wUnit}）`;
    const weightInput = $('#recordWeight');
    if (weightInput) {
      weightInput.placeholder = `例如 ${formatWeightValue(68.4)}`;
      weightInput.min = formatWeightValue(30);
      weightInput.max = formatWeightValue(300);
      weightInput.step = wUnit === 'lb' ? '0.2' : '0.1';
    }
    const goalInput = $('#goalInput');
    if (goalInput) {
      goalInput.min = formatWeightValue(30);
      goalInput.max = formatWeightValue(300);
      goalInput.step = wUnit === 'lb' ? '0.2' : '0.1';
    }
    const specs = {
      measureWaist: { min: 30, max: 200, fallback: 74 },
      measureHip: { min: 30, max: 200, fallback: 96 },
      measureThigh: { min: 20, max: 120, fallback: 54 },
      measureArm: { min: 10, max: 80, fallback: 28 }
    };
    Object.entries(specs).forEach(([id, spec]) => {
      const input = $(`#${id}`);
      if (!input) return;
      input.placeholder = formatLengthValue(spec.fallback);
      input.min = formatLengthValue(spec.min, 2);
      input.max = formatLengthValue(spec.max, 2);
      input.step = lUnit === 'ft' ? '0.01' : '0.1';
      const unitSpan = input.closest('.input-wrap') && input.closest('.input-wrap').querySelector('span');
      if (unitSpan) unitSpan.textContent = lUnit;
    });
    const bodyFatInput = $('#measureBodyFat');
    if (bodyFatInput) {
      bodyFatInput.placeholder = '27.5';
      const unitSpan = bodyFatInput.closest('.input-wrap') && bodyFatInput.closest('.input-wrap').querySelector('span');
      if (unitSpan) unitSpan.textContent = '%';
    }
    const plateauRule = $('#plateauRuleNote');
    if (plateauRule) {
      plateauRule.textContent = `连续 14 天周均变化 < ${formatWeight(0.2)} 且记录完整度 ≥ 70%`;
    }
  }

  function renderWeightPageV2() {
    renderUnitLabels();
    renderWeightTrendChart();
    renderBmi();
    renderBmiContext();
    updateGoalInput();
    renderRecalcPrompt();
    renderGoalPrediction();
    renderMilestones();
    renderPlateauCard();
    renderMeasurements();
    renderWeightQuality();
    renderCycleSettings();
    renderPhotos();
  }

  async function saveGoalWeight() {
    const displayValue = Number($('#goalInput').value);
    const value = displayToKg(displayValue);
    if (!Number.isFinite(value) || value < 30 || value > 300) {
      showToast(`请输入 ${formatWeight(30)} - ${formatWeight(300)} 之间的目标体重`);
      return;
    }
    const profile = state.profile;
    if (!profile) return;
    const goal = Math.round(value * 10) / 10;
    const safety = goalSafety(profile, goal);
    const hardErrors = safety.errors.filter((message) => !message.includes('安全下限'));
    if (hardErrors.some((message) => message.includes('BMI 已低于 18.5'))) {
      const switched = await showConfirmDialog({
        title: '当前 BMI 低于 18.5',
        message: '本工具不提供减脂目标，可以改用维持体重。',
        confirmText: '切换为维持',
        cancelText: '取消'
      });
      if (!switched) return;
      await enterMaintenanceMode();
      return;
    }
    if (hardErrors.length) {
      showToast(hardErrors[0]);
      return;
    }
    let finalGoal = goal;
    let riskConfirmed = false;
    if (safety.warnings.length) {
      const { action, safeWeight } = await confirmGoalWarnings(
        profile, goal, safety, '请确认这个目标体重'
      );
      if (action === false) return;
      if (action === 'alternative') finalGoal = safeWeight;
      if (action === true) riskConfirmed = true;
    }
    state.goalWeight = finalGoal;
    if (riskConfirmed) recordGoalAck(finalGoal);
    saveState();
    renderWeightPageV2();
    showToast(
      riskConfirmed
        ? `目标体重已更新为 ${formatWeight(state.goalWeight)}`
        : `已改用安全目标 ${formatWeight(state.goalWeight)}`
    );
  }

  function initWeightPageV2() {
    setRecordDate();
    const photoDate = $('#photoDate');
    if (photoDate) {
      photoDate.value = dateKey();
      photoDate.max = dateKey();
    }
    const cycleStart = $('#cycleStart');
    const cycleEnd = $('#cycleEnd');
    if (cycleStart) cycleStart.max = dateKey();
    if (cycleEnd) cycleEnd.max = dateKey();
    renderWeightPageV2();

    $('#recalcApplyBtn').addEventListener('click', () => {
      if (!pendingRecalc) return;
      const oldTarget = Number(state.target);
      state.profile = pendingRecalc.profile;
      state.target = pendingRecalc.metrics.target;
      recordBudgetChange(oldTarget, pendingRecalc.metrics.target, '体重重算', pendingRecalc.weight);
      saveState();
      pendingRecalc = null;
      renderWeightPageV2();
      showToast(`预算已按体重更新为 ${formatNumber(state.target)} kcal`);
    });
    $('#recalcLaterBtn').addEventListener('click', () => {
      if (!pendingRecalc) return;
      state.recalcDismissedWeight = pendingRecalc.weight;
      saveState();
      pendingRecalc = null;
      $('#recalcBanner').hidden = true;
    });

    $('#measureToggle').addEventListener('click', () => {
      const fields = $('#measureFields');
      fields.hidden = !fields.hidden;
      $('#measureToggle').textContent = fields.hidden ? '记录围度与体脂（每两周）' : '收起围度与体脂';
    });
    $('#measureNowBtn').addEventListener('click', openMeasureFields);

    $('#weightForm').addEventListener('submit', (event) => {
      event.preventDefault();
      if (guardDemoWrite()) return;
      const dateValue = $('#recordDate').value || dateKey();
      if (dateValue > dateKey()) {
        showToast('不能记录未来日期');
        return;
      }
      const weightRaw = $('#recordWeight').value.trim();
      const weightValue = weightRaw === '' ? null : displayToKg(Number(weightRaw));
      if (weightRaw !== '' && (!Number.isFinite(weightValue) || weightValue < 30 || weightValue > 300)) {
        showToast(`请输入 ${formatWeight(30)} - ${formatWeight(300)} 之间的体重`);
        return;
      }
      const fields = {
        waist: displayToCm(Number($('#measureWaist').value)),
        hip: displayToCm(Number($('#measureHip').value)),
        thigh: displayToCm(Number($('#measureThigh').value)),
        arm: displayToCm(Number($('#measureArm').value)),
        bodyFat: Number($('#measureBodyFat').value)
      };
      const hasMeasurement = Object.values(fields).some((value) => Number.isFinite(value) && value > 0);
      if (weightValue == null && !hasMeasurement) {
        showToast('体重和围度至少填一项');
        return;
      }
      if (hasMeasurement && fields.bodyFat > 0 && (fields.bodyFat < 3 || fields.bodyFat > 60)) {
        showToast('体脂率请输入 3% - 60%');
        return;
      }
      const priorWeights = state.weights
        .filter((item) => item && item.date < dateValue && Number.isFinite(Number(item.value)))
        .sort((a, b) => a.date.localeCompare(b.date));
      const priorWeight = priorWeights[priorWeights.length - 1];
      if (state.weights.some((item) => item.demo)) {
        state.weights = state.weights.filter((item) => !item.demo);
      }
      if (weightValue != null) {
        const existing = state.weights.find((item) => item.date === dateValue);
        if (existing) {
          existing.value = Math.round(weightValue * 10) / 10;
        } else {
          state.weights.push({ date: dateValue, value: Math.round(weightValue * 10) / 10 });
        }
        state.weights.sort((a, b) => a.date.localeCompare(b.date));
      }
      if (hasMeasurement) {
        state.measurements = state.measurements && typeof state.measurements === 'object'
          ? state.measurements
          : {};
        const entered = {};
        Object.entries(fields).forEach(([key, value]) => {
          if (Number.isFinite(value) && value > 0) entered[key] = Math.round(value * 10) / 10;
        });
        state.measurements[dateValue] = {
          ...(state.measurements[dateValue] || {}),
          ...entered
        };
        if (entered.bodyFat) {
          state.profile = { ...state.profile, bodyFat: entered.bodyFat };
        }
      }
      syncProfileWeightFromRecords();
      saveState();
      renderWeightPageV2();
      $('#recordWeight').value = '';
      ['#measureWaist', '#measureHip', '#measureThigh', '#measureArm', '#measureBodyFat']
        .forEach((selector) => { if ($(selector)) $(selector).value = ''; });
      let qualityMessage = '';
      if (weightValue != null && priorWeight) {
        const gap = Math.abs((parseDateKey(dateValue) - parseDateKey(priorWeight.date)) / 86400000);
        const diff = Math.round((weightValue - Number(priorWeight.value)) * 10) / 10;
        if (Math.abs(diff) > 1.5 && gap <= 1) {
          qualityMessage = ` · 单次变化 ${formatWeightDelta(diff)}，建议看周均`;
        }
      }
      showToast(`记录已保存${hasMeasurement ? '（含围度/体脂）' : ''}${qualityMessage}`);
      checkMilestoneToasts();
    });

    $('#saveGoalBtn').addEventListener('click', saveGoalWeight);
    $('#goalInput').addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        saveGoalWeight();
      }
    });

    $('#rangeTabs').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-range]');
      if (!button) return;
      activeRange = button.dataset.range;
      $$('#rangeTabs button').forEach((item) => {
        item.classList.toggle('active', item === button);
      });
      renderWeightTrendChart();
    });

    $('#curveModeTabs').addEventListener('click', (event) => {
      const button = event.target.closest('button[data-mode]');
      if (!button) return;
      weightChartMode = button.dataset.mode;
      $$('#curveModeTabs button').forEach((item) => {
        item.classList.toggle('active', item === button);
      });
      renderWeightTrendChart();
    });

    $('#maintenanceCta').addEventListener('click', enterMaintenanceMode);

    $('#cycleToggle').addEventListener('change', (event) => {
      state.cycle = state.cycle || { enabled: false, periods: [] };
      state.cycle.enabled = event.target.checked;
      saveState();
      renderCycleSettings();
      renderWeightTrendChart();
      showToast(state.cycle.enabled ? '已开启经期标注' : '已关闭经期标注');
    });
    $('#cycleSaveBtn').addEventListener('click', addCyclePeriod);
    $('#cycleList').addEventListener('click', (event) => {
      const button = event.target.closest('[data-cycle-delete]');
      if (button) deleteCyclePeriod(button.dataset.cycleDelete);
    });

    $('#photoRevealBtn').addEventListener('click', () => {
      photoRevealStage = photoRevealStage === 0 ? 1 : 0;
      renderPhotos();
    });
    $('#photoConfirmBtn').addEventListener('click', () => {
      photoRevealStage = 2;
      renderPhotos();
    });
    $('#photoUploadBtn').addEventListener('click', () => {
      $('#photoInput').click();
    });
    $('#photoInput').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      handlePhotoFile(file);
      event.target.value = '';
    });
    $('#photoGallery').addEventListener('click', (event) => {
      const button = event.target.closest('[data-photo-delete]');
      if (button) deletePhoto(button.dataset.photoDelete);
    });

    $('#photoEnabledToggle').addEventListener('change', (event) => {
      state.settings = normalizeSettings({
        ...(state.settings || {}),
        photosEnabled: event.target.checked
      });
      saveState();
      renderPhotos();
      showToast(event.target.checked ? '照片功能已开启' : '照片功能已关闭，已有照片仍保存在本机');
    });

    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        renderWeightTrendChart();
        renderCompositionChart();
      }, 150);
    });
  }

  /* ------------------------------------------------------------------------
     周报 / 月报
     ------------------------------------------------------------------------ */

  function refundForDate(key) {
    const list = Array.isArray(state.exercises[key]) ? state.exercises[key] : [];
    const total = list.reduce((sum, item) => sum + (Number(item.kcal) || 0), 0);
    const rateRaw = Number(state.settings && state.settings.refundRate);
    const rate = Number.isFinite(rateRaw) ? clamp(rateRaw, 0, 1) : 0.5;
    return Math.round((total * rate) / 10) * 10;
  }

  function reportMaxOffset(period) {
    // 周报最多回看 12 期、月报 6 期；offset 0 已占一期，故上限为 n - 1
    return period === 'month' ? 5 : 11;
  }

  const REPORT_WEEK_ANCHOR = new Date(2026, 0, 1);

  function reportWeekNumber(date) {
    const days = Math.round((startOfDay(date) - REPORT_WEEK_ANCHOR) / 86400000);
    return Math.max(1, Math.floor(days / 7) + 1);
  }

  function reportPeriodText(period, range) {
    const fmt = (date) => `${pad(date.getMonth() + 1)}/${pad(date.getDate())}`;
    const rangeText = `${fmt(range.start)} – ${fmt(range.end)}`;
    if (period === 'month') {
      return `${rangeText} · ${range.offset === 0 ? '近 4 周' : '4 周汇总'}`;
    }
    return `${rangeText} · 第 ${reportWeekNumber(range.start)} 周`;
  }

  function reportRange(period, offset = 0) {
    const span = period === 'month' ? 28 : 7;
    const safeOffset = clamp(Math.round(Number(offset) || 0), 0, reportMaxOffset(period));
    const today = startOfDay(new Date());
    const thisMonday = startOfWeek(today);
    const lastMonday = addDays(thisMonday, -7);
    const baseStart = period === 'month' ? addDays(lastMonday, -21) : lastMonday;
    const start = addDays(baseStart, -safeOffset * span);
    const end = addDays(start, span - 1);
    return {
      start,
      end,
      days: span,
      offset: safeOffset,
      prevStart: addDays(start, -span),
      prevEnd: addDays(start, -1)
    };
  }

  function reportDayData(key) {
    const meals = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const exercises = Array.isArray(state.exercises[key]) ? state.exercises[key] : [];
    const workouts = workoutStatsForDate(key);
    const waterMl = waterMlForDate(key);
    const stepsRaw = Number(state.steps && state.steps[key]);
    const steps = Number.isFinite(stepsRaw) && stepsRaw > 0 ? Math.round(stepsRaw) : 0;
    const weight = state.weights.find((item) => item && item.date === key);
    const measurement = state.measurements && state.measurements[key];
    const intake = meals.reduce((sum, meal) => sum + (Number(meal.kcal) || 0), 0);
    const protein = meals.reduce((sum, meal) => sum + (Number(meal.protein) || 0), 0);
    const budget = budgetForDate(key);
    const metrics = state.profile ? computeMetrics(state.profile) : null;
    const proteinGoal = metrics ? metrics.protein : 0;
    const hasTraining = exercises.length > 0 || workouts.actionCount > 0;
    const completeParts = [
      meals.length > 0,
      hasTraining,
      Boolean(weight),
      waterMl > 0
    ];
    return {
      key,
      intake,
      protein,
      budget,
      proteinGoal,
      hasMeals: meals.length > 0,
      adherence: meals.length > 0 && intake <= budget,
      proteinHit: meals.length > 0 && proteinGoal > 0 && protein >= proteinGoal,
      hasTraining,
      volume: workouts.volume,
      water: waterMl,
      steps,
      weight: weight ? Number(weight.value) : null,
      measurement: Boolean(measurement),
      completeness: completeParts.filter(Boolean).length / 4,
      active: completeParts.some(Boolean) || Boolean(measurement)
    };
  }

  function reportRangeStats(range) {
    const stats = [];
    const cursor = startOfDay(range.start);
    while (cursor <= range.end) {
      stats.push(reportDayData(dateKey(cursor)));
      cursor.setDate(cursor.getDate() + 1);
    }
    const mealDays = stats.filter((day) => day.hasMeals);
    const avgIntake = mealDays.length
      ? mealDays.reduce((sum, day) => sum + day.intake, 0) / mealDays.length
      : null;
    const budgets = stats.map((day) => day.budget).filter((value) => value > 0);
    const avgBudget = budgets.length
      ? budgets.reduce((sum, value) => sum + value, 0) / budgets.length
      : null;
    const weights = stats.map((day) => day.weight).filter((value) => value != null);
    const targetSteps = stepsTarget();
    return {
      days: stats.length,
      mealDays: mealDays.length,
      avgIntake,
      avgBudget,
      adherenceDays: stats.filter((day) => day.adherence).length,
      proteinDays: stats.filter((day) => day.proteinHit).length,
      proteinGoal: stats[0] ? stats[0].proteinGoal : 0,
      trainingDays: stats.filter((day) => day.hasTraining).length,
      trainingVolume: stats.reduce((sum, day) => sum + day.volume, 0),
      waterDays: stats.filter((day) => waterMetOn(day.key)).length,
      stepsDays: stats.filter((day) => day.steps >= targetSteps).length,
      stepsTarget: targetSteps,
      completeness: stats.reduce((sum, day) => sum + day.completeness, 0) / stats.length,
      weighDays: stats.filter((day) => day.weight != null).length,
      measurementDays: stats.filter((day) => day.measurement).length,
      activeDays: stats.filter((day) => day.active).length,
      weightAvg: weights.length ? weights.reduce((sum, value) => sum + value, 0) / weights.length : null
    };
  }

  function buildReportData(period, offset = 0) {
    const range = reportRange(period, offset);
    const isMonth = period === 'month';
    const avgWord = isMonth ? '月均' : '周均';
    const nextWord = isMonth ? '下月' : '下周';
    const prevWord = isMonth ? '前 4 周' : '前一周';
    const stats = reportRangeStats(range);
    const prevStats = reportRangeStats({ start: range.prevStart, end: range.prevEnd, days: range.days });
    const metrics = state.profile ? computeMetrics(state.profile) : null;
    const plannedRate = metrics && metrics.goalType === 'cut' ? metrics.weeklyLoss : 0;
    const weeks = range.days / 7;
    const plannedLoss = plannedRate * weeks;
    const weightDelta = stats.weightAvg != null && prevStats.weightAvg != null
      ? stats.weightAvg - prevStats.weightAvg
      : null;
    const actualDrop = weightDelta != null ? -weightDelta : null;
    const subject = period === 'month'
      ? (range.offset === 0 ? '近 4 周' : '该 4 周')
      : (range.offset === 0 ? '上周' : '该周');
    const periodLabel = `${formatMonthDay(range.start)} - ${formatMonthDay(range.end)}`;
    let summary;
    if (stats.weightAvg != null && weightDelta != null) {
      const weightText = Math.abs(weightDelta) < 0.05
        ? `体重${avgWord}基本持平`
        : `体重${avgWord}${weightDelta < 0 ? '下降' : '上涨'} ${formatWeight(Math.abs(weightDelta))}`;
      summary = `${subject}${weightText}，热量依从 ${stats.adherenceDays}/${stats.days} 天，训练 ${stats.trainingDays} 次。`;
    } else if (stats.weightAvg != null) {
      summary = `${subject}体重${avgWord} ${formatWeight(stats.weightAvg)}，热量依从 ${stats.adherenceDays}/${stats.days} 天，训练 ${stats.trainingDays} 次。`;
    } else {
      summary = `${subject}还没有足够的体重数据；热量依从 ${stats.adherenceDays}/${stats.days} 天，训练 ${stats.trainingDays} 次。`;
    }

    let highlight = '';
    if (weightDelta != null && weightDelta <= -0.1) {
      highlight = `体重${avgWord}下降 ${formatWeight(Math.abs(weightDelta))}，趋势在往目标走。`;
    } else if (stats.adherenceDays >= Math.ceil(stats.days * 0.7)) {
      highlight = `热量有 ${stats.adherenceDays} 天守住预算，执行很稳。`;
    } else if (stats.proteinDays >= Math.ceil(stats.days * 0.6)) {
      highlight = `蛋白质有 ${stats.proteinDays} 天达标，饮食结构不错。`;
    } else if (stats.trainingDays >= Math.max(2, Math.ceil(stats.days * 0.3))) {
      highlight = `训练坚持了 ${stats.trainingDays} 次，力量和活动量都在积累。`;
    } else if (stats.activeDays >= Math.ceil(stats.days * 0.6)) {
      highlight = `有 ${stats.activeDays} 天留下了记录，持续本身就是进步。`;
    } else {
      highlight = isMonth ? '愿意回头盘点这一个月，就是改变的开始。' : '愿意回头看这一周，就是改变的开始。';
    }

    let issue = '';
    let suggestion = '';
    if (stats.completeness < 0.5) {
      issue = `记录完整度只有 ${Math.round(stats.completeness * 100)}%，${isMonth ? '本月' : '本周'}数据的参考价值有限，先别急着根据体重下结论。`;
      suggestion = `${nextWord}先固定记录早餐和晚餐，周末也不要漏记。`;
    } else if (stats.mealDays < Math.ceil(stats.days * 0.6)) {
      issue = `饮食只记了 ${stats.mealDays} 天，热量依从还无法完整评估。`;
      suggestion = `${nextWord}先固定记录早餐和晚餐，周末也不要漏记。`;
    } else if (stats.adherenceDays < Math.ceil(stats.days * 0.6)) {
      issue = `有 ${stats.days - stats.adherenceDays} 天没有守住热量预算，周末或晚餐最容易松动。`;
      suggestion = '提前安排周末的一顿主餐，避免临时点外卖时超出预算。';
    } else if (stats.proteinDays < Math.ceil(stats.days * 0.5)) {
      issue = `蛋白质只有 ${stats.proteinDays} 天达标，容易掉肌肉、也更饿。`;
      suggestion = '每天早餐和午餐各加一份蛋白质：鸡蛋、希腊酸奶、鸡胸或豆腐。';
    } else if (weightDelta != null && weightDelta >= 0) {
      issue = `体重${avgWord}没有下降，可能和水分、经期、训练量或记录不全有关。`;
      suggestion = '每天多走 1,500 步并观察一周，先别急着砍热量。';
    } else if (stats.waterDays < Math.ceil(stats.days * 0.5)) {
      issue = `饮水只有 ${stats.waterDays} 天达标，水肿和食欲都可能受影响。`;
      suggestion = '把水杯放在桌上，上午和下午各完成 4 杯。';
    } else if (stats.trainingDays < Math.max(2, Math.ceil(stats.days * 0.3))) {
      issue = `训练只有 ${stats.trainingDays} 次，消耗端还比较安静。`;
      suggestion = `${nextWord}安排 2 次 30 分钟力量训练，优先练大肌群。`;
    } else {
      issue = '整体执行不错，但饮食和训练的稳定性还可以再提高一点。';
      suggestion = `保持现在的节奏，${nextWord}多睡 1 小时，恢复好更容易坚持。`;
    }

    let weightText = '';
    if (stats.weightAvg != null && prevStats.weightAvg != null) {
      const diff = stats.weightAvg - prevStats.weightAvg;
      weightText = `${subject}体重${avgWord} ${formatWeight(stats.weightAvg)}，${prevWord} ${formatWeight(prevStats.weightAvg)}，${diff < 0 ? '下降' : diff > 0 ? '上涨' : '持平'} ${formatWeight(Math.abs(diff))}。`;
    } else if (stats.weightAvg != null) {
      weightText = `${subject}体重${avgWord} ${formatWeight(stats.weightAvg)}，${prevWord}没有足够数据。`;
    } else {
      weightText = `${subject}没有足够数据，无法做体重对比。`;
    }
    if (weightDelta != null && plannedLoss > 0) {
      const gap = actualDrop - plannedLoss;
      weightText += gap >= 0
        ? ` 比计划多减 ${formatWeight(Math.abs(gap))}。`
        : ` 比计划少减 ${formatWeight(Math.abs(gap))}。`;
    } else if (plannedLoss === 0) {
      const gtype = (state.profile && state.profile.goalType) || 'cut';
      if (gtype === 'bulk') weightText += ' 当前处于增肌期，不做减重比较。';
      else if (gtype === 'recomp') weightText += ' 当前处于塑形期，不做减重比较。';
      else weightText += ' 当前处于维持模式，不做减重比较。';
    }

    return {
      period,
      range,
      restWeek: period === 'week' ? isRestWeekDate(dateKey(range.start)) : false,
      subject,
      periodLabel,
      stats,
      prevStats,
      plannedLoss,
      weightDelta,
      summary,
      highlight,
      issue,
      suggestion,
      weightText
    };
  }

  function renderWeeklyReportPage() {
    const data = buildReportData(reportPeriod, reportOffset);
    const label = $('#reportPeriodLabel');
    if (label) label.textContent = reportPeriodText(reportPeriod, data.range) + (data.restWeek ? ' · 休息周' : '');
    const prevBtn = $('#reportPrevBtn');
    const nextBtn = $('#reportNextBtn');
    if (prevBtn) prevBtn.disabled = data.range.offset >= reportMaxOffset(reportPeriod);
    if (nextBtn) nextBtn.disabled = data.range.offset <= 0;
    if ($('#reportSummary')) $('#reportSummary').textContent = data.summary;
    if ($('#reportGeneratedAt')) $('#reportGeneratedAt').textContent = `生成于 ${todayLabel()}`;
    $$('.report-tab').forEach((button) => {
      const active = button.dataset.period === reportPeriod;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });

    const isMonth = data.period === 'month';
    const weightSub = $('#reportWeightSub');
    if (weightSub) weightSub.textContent = isMonth ? '月均对比，不看单日' : '周均对比，不看单日';
    const highlightLabel = $('#reportHighlightLabel');
    if (highlightLabel) highlightLabel.textContent = isMonth ? '本月亮点' : '本周亮点';
    const suggestionLabel = $('#reportSuggestionLabel');
    if (suggestionLabel) suggestionLabel.textContent = isMonth ? '下月建议' : '下周建议';

    const s = data.stats;
    if ($('#reportDataCards')) {
      $('#reportDataCards').innerHTML = `
        <div class="report-stat">
          <small>${data.period === 'month' ? '月均' : '周均'}热量 / 预算</small>
          <strong>${s.avgIntake == null ? '—' : formatNumber(Math.round(s.avgIntake))}<span> / ${s.avgBudget == null ? '—' : formatNumber(Math.round(s.avgBudget))}</span></strong>
          <em>记录饮食 ${s.mealDays}/${s.days} 天</em>
        </div>
        <div class="report-stat">
          <small>蛋白质达标</small>
          <strong>${s.proteinDays}<span> / ${s.days} 天</span></strong>
          <em>每日目标 ${s.proteinGoal} g</em>
        </div>
        <div class="report-stat">
          <small>训练次数</small>
          <strong>${s.trainingDays}<span> 次</span></strong>
          <em>总容量 ${formatTrainingVolume(s.trainingVolume)}</em>
        </div>
        <div class="report-stat">
          <small>饮水达标</small>
          <strong>${s.waterDays}<span> / ${s.days} 天</span></strong>
          <em>每天 ${waterSetting().cupTarget} 杯 · ${formatNumber(waterSetting().targetMl)} ml</em>
        </div>
        <div class="report-stat">
          <small>步数达标</small>
          <strong>${s.stepsDays}<span> / ${s.days} 天</span></strong>
          <em>每天目标 ${formatNumber(s.stepsTarget)} 步</em>
        </div>
        <div class="report-stat">
          <small>记录完整度</small>
          <strong>${Math.round(s.completeness * 100)}<span>%</span></strong>
          <em>饮食 · 运动 · 体重 · 饮水</em>
        </div>
        <div class="report-stat">
          <small>称重 / 围度</small>
          <strong>${s.weighDays} / ${s.measurementDays}<span> 次</span></strong>
          <em>体重 / 围度记录</em>
        </div>`;
    }
    if ($('#reportWeight')) $('#reportWeight').textContent = data.weightText;
    if ($('#reportHighlight')) $('#reportHighlight').textContent = data.highlight;
    if ($('#reportIssue')) $('#reportIssue').textContent = data.issue;
    if ($('#reportSuggestion')) $('#reportSuggestion').textContent = data.suggestion;

    const shareTrend = $('#shareTrend');
    if (shareTrend) {
      shareTrend.textContent = data.weightDelta == null
        ? (data.stats.weightAvg != null ? '体重趋势：暂无对比数据' : '体重趋势：记录不足')
        : Math.abs(data.weightDelta) < 0.05
          ? '体重趋势：基本持平'
          : `体重趋势：${data.weightDelta < 0 ? '下降' : '上涨'} ${formatWeight(Math.abs(data.weightDelta))}`;
    }
    if ($('#shareStats')) {
      $('#shareStats').textContent = `记录 ${Math.round(s.completeness * 100)}% · 训练 ${s.trainingDays} 次 · 有记录 ${s.activeDays}/${s.days} 天`;
    }
    const shareWeight = $('#shareWeight');
    if (shareWeight) {
      shareWeight.hidden = true;
      shareWeight.textContent = data.stats.weightAvg != null
        ? `体重${data.period === 'month' ? '月均' : '周均'} ${formatWeight(data.stats.weightAvg)}`
        : '体重数据不足';
    }
    const toggle = $('#shareToggle');
    if (toggle) toggle.checked = false;
  }

  function copyReportText() {
    const data = buildReportData(reportPeriod, reportOffset);
    const s = data.stats;
    const text = [
      `leanfit ${reportPeriod === 'month' ? '月报' : '周报'} · ${data.periodLabel}`,
      data.summary,
      `记录完整度 ${Math.round(s.completeness * 100)}%，训练 ${s.trainingDays} 次。`,
      data.suggestion
    ].join('\n');
    const done = () => showToast('分享文案已复制');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done).catch(() => showToast(text));
    } else {
      showToast(text);
    }
  }

  // 周报导出图片的文本内容。拆成纯函数，保证与页面展示、buildReportData 同一口径。
  function reportImageSections(data, showAbsolute) {
    const s = data.stats;
    const range = data.range;
    const two = (value) => pad(value);
    const startText = `${two(range.start.getMonth() + 1)}/${two(range.start.getDate())}`;
    const endText = `${two(range.end.getMonth() + 1)}/${two(range.end.getDate())}`;
    const periodText = `${startText} – ${endText}`;
    const heading = data.period === 'month'
      ? '近 4 周月报'
      : `第 ${reportWeekNumber(range.start)} 期周报`;
    const isMonth = data.period === 'month';
    const avgWord = isMonth ? '月均' : '周均';
    const prevShort = isMonth ? '较上月' : '较上周';
    const deltaText = (delta) => {
      const value = Number(delta);
      if (Math.abs(value) < 0.05) return `${prevShort}基本持平`;
      return `${prevShort} ${value < 0 ? '−' : '+'}${formatWeightValue(Math.abs(value))} ${weightUnit()}`;
    };
    const hasAvg = s.weightAvg != null;
    const hasDelta = data.weightDelta != null;
    let weightLine;
    if (!hasAvg && !hasDelta) {
      weightLine = '体重数据不足';
    } else if (showAbsolute) {
      if (hasAvg && hasDelta) {
        weightLine = `${avgWord} ${formatWeight(s.weightAvg)} · ${deltaText(data.weightDelta)}`;
      } else if (hasAvg) {
        weightLine = `${avgWord} ${formatWeight(s.weightAvg)} · ${prevShort}暂无对比`;
      } else {
        weightLine = deltaText(data.weightDelta);
      }
    } else {
      weightLine = hasDelta ? deltaText(data.weightDelta) : `${prevShort}暂无对比`;
    }
    return {
      brand: 'leanfit',
      heading,
      periodText,
      stats: [
        { label: '热量依从', value: `${s.adherenceDays}/${s.days} 天` },
        { label: '训练', value: `${s.trainingDays} 次` },
        { label: '饮水达标', value: `${s.waterDays} 天` },
        { label: '蛋白达标', value: `${s.proteinDays} 天` }
      ],
      weightLine,
      highlight: data.highlight,
      footLine: '慢一点，也是在向前。',
      dateLine: `导出于 ${dateKey()}`
    };
  }

  // 用离屏 canvas 绘制周报图片。返回 canvas；环境不支持返回 null。
  function buildReportImageCanvas(data, showAbsolute) {
    const sections = reportImageSections(data, showAbsolute);
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const WIDTH = 900;
    const HEIGHT = 1200;
    const SCALE = 2;
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH * SCALE;
    canvas.height = HEIGHT * SCALE;
    const ctx = canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) return null;
    ctx.scale(SCALE, SCALE);

    const GREEN = '#248a3d';
    const GREEN_DEEP = '#1a6e2f';
    const GREEN_BRIGHT = '#34c759';
    const GREEN_SOFT = '#eef8f1';
    const INK = '#1f2a24';
    const MUTED = '#6b7a72';
    const LINE = '#e3efe7';
    const PAD = 72;
    const INNER_W = WIDTH - PAD * 2;
    const FONTS = '"PingFang SC", "Microsoft YaHei", "Hiragino Sans GB", sans-serif';

    const setFont = (weight, size) => {
      ctx.font = `${weight} ${size}px ${FONTS}`;
    };
    const roundRect = (x, y, w, h, r) => {
      const radius = Math.min(r, w / 2, h / 2);
      ctx.beginPath();
      ctx.moveTo(x + radius, y);
      ctx.lineTo(x + w - radius, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
      ctx.lineTo(x + w, y + h - radius);
      ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
      ctx.lineTo(x + radius, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.closePath();
    };
    const wrapText = (value, maxWidth) => {
      const lines = [];
      let current = '';
      Array.from(String(value)).forEach((character) => {
        const next = current + character;
        if (ctx.measureText(next).width > maxWidth && current) {
          lines.push(current);
          current = character;
        } else {
          current = next;
        }
      });
      if (current) lines.push(current);
      return lines;
    };

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // 顶部品牌区
    const bannerHeight = 236;
    const bannerGradient = ctx.createLinearGradient(0, 0, WIDTH, bannerHeight);
    bannerGradient.addColorStop(0, GREEN_DEEP);
    bannerGradient.addColorStop(1, GREEN);
    ctx.fillStyle = bannerGradient;
    ctx.fillRect(0, 0, WIDTH, bannerHeight);

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    setFont('700', 54);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sections.brand, PAD, 106);
    const brandWidth = ctx.measureText(sections.brand).width;
    ctx.fillStyle = GREEN_BRIGHT;
    ctx.fillText('.', PAD + brandWidth, 106);

    setFont('500', 28);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.fillText('把坚持，留成一张图', PAD, 158);

    // 期次胶囊（右上）
    setFont('600', 26);
    const headingWidth = ctx.measureText(sections.heading).width;
    const pillPadX = 22;
    const pillW = headingWidth + pillPadX * 2;
    const pillH = 52;
    const pillX = WIDTH - PAD - pillW;
    const pillY = 64;
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    roundRect(pillX, pillY, pillW, pillH, pillH / 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(sections.heading, pillX + pillW / 2, pillY + pillH / 2 + 9);
    ctx.textAlign = 'left';

    // 周期
    setFont('600', 38);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sections.periodText, PAD, 210);

    // 核心数据 2×2
    const gridTop = 292;
    const gap = 26;
    const cardW = (INNER_W - gap) / 2;
    const cardH = 150;
    sections.stats.forEach((item, index) => {
      const col = index % 2;
      const row = Math.floor(index / 2);
      const x = PAD + col * (cardW + gap);
      const y = gridTop + row * (cardH + gap);
      ctx.fillStyle = GREEN_SOFT;
      roundRect(x, y, cardW, cardH, 26);
      ctx.fill();
      ctx.fillStyle = MUTED;
      setFont('500', 24);
      ctx.fillText(item.label, x + 32, y + 54);
      ctx.fillStyle = GREEN;
      setFont('700', 50);
      ctx.fillText(item.value, x + 32, y + 112);
    });

    // 体重
    const weightTop = gridTop + 2 * cardH + gap + 30;
    const weightH = 108;
    ctx.fillStyle = '#f6faf7';
    roundRect(PAD, weightTop, INNER_W, weightH, 24);
    ctx.fill();
    ctx.fillStyle = GREEN;
    ctx.beginPath();
    ctx.arc(PAD + 44, weightTop + weightH / 2, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = MUTED;
    setFont('500', 24);
    ctx.fillText('体重', PAD + 68, weightTop + 46);
    ctx.fillStyle = INK;
    setFont('700', 32);
    ctx.fillText(sections.weightLine, PAD + 68, weightTop + 84);

    // 本周亮点
    const highlightTop = weightTop + weightH + 58;
    ctx.fillStyle = GREEN;
    setFont('600', 26);
    ctx.fillText(data.period === 'month' ? '✨ 本月亮点' : '✨ 本周亮点', PAD, highlightTop);
    ctx.fillStyle = INK;
    setFont('500', 28);
    wrapText(sections.highlight, INNER_W).slice(0, 4).forEach((lineText, index) => {
      ctx.fillText(lineText, PAD, highlightTop + 48 + index * 42);
    });

    // 底部
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(PAD, HEIGHT - 148);
    ctx.lineTo(WIDTH - PAD, HEIGHT - 148);
    ctx.stroke();

    ctx.fillStyle = GREEN;
    setFont('700', 32);
    ctx.fillText(sections.footLine, PAD, HEIGHT - 92);

    ctx.fillStyle = MUTED;
    setFont('400', 22);
    ctx.textAlign = 'right';
    ctx.fillText(sections.dateLine, WIDTH - PAD, HEIGHT - 92);
    ctx.textAlign = 'left';

    return canvas;
  }

  // 导出当前查看期次的周报图片为 PNG。
  let reportImageBusy = false;
  function exportReportImage() {
    if (reportImageBusy) return;
    const button = $('#shareImageBtn');
    const toggle = $('#shareToggle');
    const showAbsolute = Boolean(toggle && toggle.checked);
    const data = buildReportData(reportPeriod, reportOffset);
    let canvas = null;
    try {
      canvas = buildReportImageCanvas(data, showAbsolute);
    } catch (error) {
      canvas = null;
    }
    if (!canvas || typeof canvas.toBlob !== 'function') {
      showToast('当前浏览器不支持图片导出');
      return;
    }
    reportImageBusy = true;
    if (button) button.disabled = true;
    const finish = () => {
      reportImageBusy = false;
      if (button) button.disabled = false;
    };
    const fail = () => {
      finish();
      showToast('当前浏览器不支持图片导出');
    };
    const filename = `leanfit-${data.period === 'month' ? '月报' : '周报'}-${dateKey()}.png`;
    try {
      canvas.toBlob((blob) => {
        if (!blob) {
          fail();
          return;
        }
        try {
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = filename;
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
          finish();
          showToast(`${data.period === 'month' ? '月报' : '周报'}图片已保存`);
        } catch (error) {
          fail();
        }
      }, 'image/png');
    } catch (error) {
      fail();
    }
  }

  function initWeeklyPage() {
    reportPeriod = 'week';
    reportOffset = 0;
    renderWeeklyReportPage();
    $$('.report-tab').forEach((button) => {
      button.addEventListener('click', () => {
        reportPeriod = button.dataset.period === 'month' ? 'month' : 'week';
        reportOffset = 0;
        renderWeeklyReportPage();
      });
    });
    const prevBtn = $('#reportPrevBtn');
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        if (reportOffset >= reportMaxOffset(reportPeriod)) return;
        reportOffset += 1;
        renderWeeklyReportPage();
      });
    }
    const nextBtn = $('#reportNextBtn');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (reportOffset <= 0) return;
        reportOffset -= 1;
        renderWeeklyReportPage();
      });
    }
    const toggle = $('#shareToggle');
    if (toggle) {
      toggle.addEventListener('change', () => {
        const shareWeight = $('#shareWeight');
        if (shareWeight) shareWeight.hidden = !toggle.checked;
      });
    }
    const copy = $('#shareCopyBtn');
    if (copy) copy.addEventListener('click', copyReportText);
    const imageBtn = $('#shareImageBtn');
    if (imageBtn) imageBtn.addEventListener('click', exportReportImage);
  }

  function renderHomeReportBanner() {
    const banner = $('#homeReportBanner');
    if (!banner) return;
    const isMonday = new Date().getDay() === 1;
    if (!isMonday || !state.profile) {
      banner.hidden = true;
      return;
    }
    const report = buildReportData('week');
    const title = $('#homeReportTitle');
    const summary = $('#homeReportSummary');
    if (title) title.textContent = '上周周报已生成';
    if (summary) summary.textContent = report.summary;
    banner.hidden = false;
  }

  /* ------------------------------------------------------------------------
     我的：设置、提醒与数据管理
     ------------------------------------------------------------------------ */

  const DEFICIT_LABELS = { gentle: '温和', standard: '标准', aggressive: '进阶' };

  function renderMyProfile() {
    if (!$('#myProfileForm')) return;
    const profile = state.profile || defaultProfile();
    $('#mySex').value = profile.sex === 'male' ? 'male' : 'female';
    $('#myAge').value = profile.age;
    $('#myWeightUnit').textContent = weightUnit();
    $('#myHeightUnit').textContent = lengthUnit();
    $('#myWeight').value = formatWeightValue(profile.weight);
    $('#myHeight').value = formatHeightValue(profile.height);
    $('#myWeight').min = formatWeightValue(30);
    $('#myWeight').max = formatWeightValue(300);
    $('#myWeight').step = weightUnit() === 'lb' ? '0.2' : '0.1';
    $('#myHeight').min = formatLengthValue(120, lengthUnit() === 'ft' ? 2 : 0);
    $('#myHeight').max = formatLengthValue(220, lengthUnit() === 'ft' ? 2 : 0);
    $('#myHeight').step = lengthUnit() === 'ft' ? '0.01' : '0.1';
    $('#myBodyFat').value = profile.bodyFat == null ? '' : String(profile.bodyFat);
    const bmi = bmiFor(profile.weight, profile.height);
    const pill = $('#myBmiPill');
    if (pill) {
      pill.textContent = `BMI ${bmi.toFixed(1)}`;
      pill.className = bmi >= 24 ? 'pill pill-amber' : 'pill pill-green';
    }
    if ($('#myVersionPill')) $('#myVersionPill').textContent = `leanfit v${APP_VERSION}`;
    if ($('#aboutVersion')) $('#aboutVersion').textContent = `leanfit v${APP_VERSION}`;
  }

  function renderMyGoals() {
    if (!$('#myGoalSummary')) return;
    const metrics = state.profile ? computeMetrics(state.profile) : null;
    const gtype = state.profile && GOAL_TYPE_LABELS[state.profile.goalType]
      ? state.profile.goalType
      : 'cut';
    const goalType = GOAL_TYPE_LABELS[gtype];
    let pace = '—';
    if (state.profile) {
      if (gtype === 'cut') pace = DEFICIT_LABELS[state.profile.intensity] || state.profile.intensity;
      else if (gtype === 'bulk') pace = `盈余 +${BULK_SURPLUS} kcal`;
      else if (gtype === 'recomp') pace = '热量持平';
      else pace = '维持热量';
    }
    const maintenance = maintenanceInfo();
    $('#myGoalSummary').innerHTML = `
      <span class="goal-chip"><small>目标类型</small><strong>${goalType}</strong></span>
      <span class="goal-chip"><small>目标体重</small><strong>${state.goalWeight ? formatWeight(state.goalWeight) : '—'}</strong></span>
      <span class="goal-chip"><small>节奏</small><strong>${escapeHtml(pace)}</strong></span>
      <span class="goal-chip"><small>每日目标</small><strong>${Number(state.target) ? formatNumber(state.target) + ' kcal' : '—'}</strong></span>
      ${maintenance ? `<span class="goal-chip"><small>维持期</small><strong>第 ${Math.min(4, maintenance.weeks + 1)}/4 周</strong></span>` : ''}
    `;
    const refund = refundPercent();
    if ($('#myRefundRange')) $('#myRefundRange').value = String(refund);
    if ($('#myRefundValue')) $('#myRefundValue').textContent = `${refund}%`;
    const history = Array.isArray(state.budgetHistory) ? [...state.budgetHistory].slice(-10).reverse() : [];
    $('#myBudgetHistory').innerHTML = history.length
      ? history.map((item) => `
        <div class="budget-history-row">
          <span>${escapeHtml(item.date || '')}</span>
          <span>${item.old != null ? `${formatNumber(item.old)} → ` : ''}${formatNumber(item.new)} kcal</span>
          <small>${escapeHtml(item.reason || '调整')}${item.weight ? ` · ${formatWeight(item.weight)}` : ''}</small>
        </div>`).join('')
      : '<p class="my-hint">还没有预算调整记录。</p>';
  }

  let myMacroController = null;

  function ensureMyMacroControls() {
    if ($('#myMacroMode')) return;
    const form = $('#myPrefForm');
    if (!form) return;
    const wrap = document.createElement('div');
    wrap.id = 'myMacroSection';
    wrap.className = 'macro-custom';
    wrap.innerHTML = macroControlsMarkup('my');
    const submitBtn = form.querySelector('button[type="submit"]');
    form.insertBefore(wrap, submitBtn || null);
    // 「我的」页由「保存偏好」统一提交，隐藏独立的「应用」按钮避免重复操作。
    const applyBtn = wrap.querySelector('#myMacroApply');
    if (applyBtn) applyBtn.hidden = true;
    myMacroController = setupMacroControls('my', {
      getMetrics: () => (state.profile ? computeMetrics(state.profile) : null)
    });
  }

  // 周末银行开关切换时，联动显示工作日减量输入与提示
  function syncWeekendBankControls(bank) {
    const enabled = Boolean(bank && bank.enabled);
    const field = $('#myWeekendBankCutField');
    const hint = $('#myWeekendBankHint');
    if (field) field.hidden = !enabled;
    if (hint) hint.hidden = !enabled;
    if (hint && enabled) {
      const cut = clamp(Math.round(Number(bank.weekdayCut)) || 0, 0, 300);
      const bonus = Math.round((cut * 5) / 2);
      hint.textContent = `工作日 −${cut} / 周末 +${bonus} kcal，一周总额不变。`;
    }
  }

  function syncRestWeekControls(rest) {
    const enabled = Boolean(rest && rest.enabled);
    const field = $('#myRestWeekIntervalField');
    if (field) field.hidden = !enabled;
  }

  function renderMyPreferences() {
    if (!$('#myPrefForm')) return;
    ensureMyMacroControls();
    const settings = normalizeSettings(state.settings);
    $('#myWeightUnitSelect').value = settings.units.weight;
    $('#myLengthUnitSelect').value = settings.units.length;
    $('#myWaterTarget').value = settings.waterTargetMl;
    $('#myCupMl').value = settings.cupMl;
    $('#myStepsTarget').value = settings.stepsTarget;
    const cups = Math.max(1, Math.round(settings.waterTargetMl / settings.cupMl));
    $('#myWaterSummary').textContent = `每天约 ${cups} 杯 × ${settings.cupMl} ml = ${formatNumber(settings.waterTargetMl)} ml。`;
    $('#myDietPreferences').value = settings.dietPreferences || '';
    $('#myDietAvoids').value = settings.dietAvoids || '';
    $('#myCycleEnabled').checked = Boolean(state.cycle && state.cycle.enabled);
    $('#myPhotoEnabled').checked = settings.photosEnabled;
    if ($('#myWeekendBankEnabled')) $('#myWeekendBankEnabled').checked = settings.weekendBank.enabled;
    if ($('#myWeekendBankCut')) $('#myWeekendBankCut').value = settings.weekendBank.weekdayCut;
    if ($('#myMilestoneStep')) $('#myMilestoneStep').value = String(settings.milestoneStep);
    if ($('#myRestWeekEnabled')) $('#myRestWeekEnabled').checked = settings.restWeek.enabled;
    if ($('#myRestWeekInterval')) $('#myRestWeekInterval').value = String(settings.restWeek.intervalWeeks);
    syncRestWeekControls(settings.restWeek);
    syncWeekendBankControls(settings.weekendBank);
    if (myMacroController) myMacroController.refresh();
  }

  function renderMyReminders() {
    if (!$('#myReminderTitle')) return;
    const reminders = normalizeSettings(state.settings).reminders;
    $('#remindWeigh').checked = reminders.weigh.enabled;
    $('#remindWeighTime').value = reminders.weigh.time;
    $('#remindWater').checked = reminders.water.enabled;
    $$('#remindWaterTimes input').forEach((input, index) => {
      input.value = reminders.water.times[index] || '';
    });
    $('#remindMeal').checked = reminders.meal.enabled;
    $('#remindMealTime').value = reminders.meal.time;
    $('#remindWeekly').checked = reminders.weekly.enabled;
    $('#remindWeeklyTime').value = reminders.weekly.time;
    $('#quietStart').value = reminders.quietStart;
    $('#quietEnd').value = reminders.quietEnd;
    renderNotifyStatus();
  }

  function renderNotifyStatus() {
    const status = $('#notifyStatus');
    const help = $('#notifyHelp');
    if (!status || !help) return;
    if (!('Notification' in window)) {
      status.textContent = '不支持通知';
      status.className = 'pill pill-amber';
      help.textContent = '当前浏览器不支持通知，仍可在应用内看到提醒状态。';
      return;
    }
    if (Notification.permission === 'granted') {
      status.textContent = '已授权';
      status.className = 'pill pill-green';
      help.textContent = '仅在页面打开时发送提醒；关闭页面后不会收到。建议晚间打开本页记录饮食，提醒更准时。';
    } else if (Notification.permission === 'denied') {
      status.textContent = '已拒绝';
      status.className = 'pill pill-red';
      help.textContent = '浏览器已拒绝通知。请在浏览器网站设置中允许通知，然后刷新本页。';
    } else {
      status.textContent = '未开启';
      status.className = 'pill';
      help.textContent = '需要点击按钮并允许通知；未授权时不会静默失败，会在这里显示原因。仅在页面打开时提醒，关闭页面不会收到通知。';
    }
  }

  async function requestNotifications() {
    if (!('Notification' in window)) {
      showToast('当前浏览器不支持通知');
      renderNotifyStatus();
      return;
    }
    if (Notification.permission === 'denied') {
      showToast('通知已被拒绝，请在浏览器网站设置中允许通知');
      renderNotifyStatus();
      return;
    }
    if (Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      renderNotifyStatus();
      if (permission !== 'granted') {
        showToast('未获得通知授权，提醒不会静默发送');
        return;
      }
    }
    showToast('浏览器通知已开启');
    if (Notification.permission === 'granted') {
      new Notification('leanfit', { body: '通知已开启，提醒会按设置发送。' });
    }
    startReminderScheduler();
  }

  function saveMyReminders() {
    const reminders = normalizeSettings(state.settings).reminders;
    reminders.weigh = {
      enabled: $('#remindWeigh').checked,
      time: validTime($('#remindWeighTime').value, '07:00')
    };
    reminders.water = {
      enabled: $('#remindWater').checked,
      times: $$('#remindWaterTimes input').map((input, index) => validTime(input.value, DEFAULT_REMINDERS.water.times[index]))
    };
    reminders.meal = {
      enabled: $('#remindMeal').checked,
      time: validTime($('#remindMealTime').value, '20:30')
    };
    reminders.weekly = {
      enabled: $('#remindWeekly').checked,
      time: validTime($('#remindWeeklyTime').value, '09:00')
    };
    reminders.quietStart = validTime($('#quietStart').value, '22:00');
    reminders.quietEnd = validTime($('#quietEnd').value, '07:00');
    state.settings = normalizeSettings({ ...(state.settings || {}), reminders });
    saveState();
    renderMyReminders();
    startReminderScheduler();
    const enabledCount = [
      reminders.weigh.enabled,
      reminders.water.enabled,
      reminders.meal.enabled,
      reminders.weekly.enabled
    ].filter(Boolean).length;
    if (enabledCount && 'Notification' in window && Notification.permission !== 'granted') {
      showToast('提醒已保存；需要开启浏览器通知才能收到');
    } else {
      showToast('提醒设置已保存');
    }
  }

  function minutesOfTime(value) {
    const parts = String(value || '').split(':').map(Number);
    return parts.length === 2 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])
      ? parts[0] * 60 + parts[1]
      : null;
  }

  function isQuietNow(now, start, end) {
    const current = now.getHours() * 60 + now.getMinutes();
    const startMinutes = minutesOfTime(start);
    const endMinutes = minutesOfTime(end);
    if (startMinutes == null || endMinutes == null || startMinutes === endMinutes) return false;
    if (startMinutes < endMinutes) {
      return current >= startMinutes && current < endMinutes;
    }
    return current >= startMinutes || current < endMinutes;
  }

  function reminderBody(type, time) {
    if (type === 'meal') {
      const list = Array.isArray(state.meals[dateKey()]) ? state.meals[dateKey()].filter(Boolean) : [];
      return list.length ? '今天的午/晚餐还没记，睡前补上' : '今天还没记饮食';
    }
    const map = {
      weigh: '晨起称重：建议空腹、排便后、用同一个秤。',
      water: `喝水提醒（${time}）：补一杯水。`,
      weekly: '上周周报已生成：打开「周报」复盘一周。'
    };
    return map[type] || 'leanfit 提醒';
  }

  function checkReminders() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reminders = normalizeSettings(state.settings).reminders;
    const now = new Date();
    if (isQuietNow(now, reminders.quietStart, reminders.quietEnd)) return;
    const time = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const today = dateKey();
    state.reminderSent = state.reminderSent && typeof state.reminderSent === 'object'
      ? state.reminderSent
      : {};
    const due = [];
    if (reminders.weigh.enabled && reminders.weigh.time === time
      && !state.weights.some((item) => item.date === today)) {
      due.push('weigh');
    }
    if (reminders.water.enabled && reminders.water.times.includes(time)
      && todayWater().filter(Boolean).length < waterSetting().cupTarget) {
      due.push('water');
    }
    if (reminders.meal.enabled && reminders.meal.time === time) {
      const todayMealList = Array.isArray(state.meals[today]) ? state.meals[today].filter(Boolean) : [];
      const hasMealType = { breakfast: false, lunch: false, dinner: false, snack: false };
      todayMealList.forEach((meal) => { hasMealType[inferMealType(meal)] = true; });
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const allMainRecorded = hasMealType.lunch && hasMealType.dinner;
      const lunchDue = !hasMealType.lunch && nowMinutes >= 14 * 60;
      const dinnerDue = !hasMealType.dinner && nowMinutes >= 18 * 60 + 30;
      const nothingRecorded = todayMealList.length === 0;
      if (!allMainRecorded && (nothingRecorded || lunchDue || dinnerDue)) {
        due.push('meal');
      }
    }
    if (reminders.weekly.enabled && reminders.weekly.time === time && now.getDay() === 1) {
      due.push('weekly');
    }
    let changed = false;
    due.forEach((type) => {
      const key = `${today}:${type}:${time}`;
      if (state.reminderSent[key]) return;
      state.reminderSent[key] = true;
      changed = true;
      try {
        new Notification('leanfit 提醒', {
          body: reminderBody(type, time),
          tag: key
        });
      } catch (error) { /* 浏览器通知不可用时页面内 toast 仍可见 */ }
      showToast(reminderBody(type, time));
    });
    if (changed) {
      Object.keys(state.reminderSent).forEach((key) => {
        if (!key.startsWith(today)) delete state.reminderSent[key];
      });
      saveState();
    }
  }

  function startReminderScheduler() {
    if (reminderLoop) {
      clearInterval(reminderLoop);
      reminderLoop = null;
    }
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const reminders = normalizeSettings(state.settings).reminders;
    const anyEnabled = reminders.weigh.enabled || reminders.water.enabled
      || reminders.meal.enabled || reminders.weekly.enabled;
    if (!anyEnabled) return;
    reminderLoop = setInterval(checkReminders, 30000);
    checkReminders();
  }

  async function saveMyProfile(event) {
    event.preventDefault();
    if (!state.profile) return;
    const sex = $('#mySex').value === 'male' ? 'male' : 'female';
    const age = Math.round(Number($('#myAge').value));
    const height = displayToCm(Number($('#myHeight').value));
    const weight = displayToKg(Number($('#myWeight').value));
    const bodyFatRaw = Number($('#myBodyFat').value);
    const bodyFat = Number.isFinite(bodyFatRaw) && bodyFatRaw > 0 ? bodyFatRaw : null;
    if (!Number.isFinite(age) || age < 18 || age > 80) {
      showToast('年龄需要在 18 - 80 岁之间');
      return;
    }
    if (!Number.isFinite(height) || height < 120 || height > 220) {
      showToast(`身高需要在 ${formatLengthValue(120)} - ${formatLength(220)} 之间`);
      return;
    }
    if (!Number.isFinite(weight) || weight < 30 || weight > 300) {
      showToast(`体重需要在 ${formatWeight(30)} - ${formatWeight(300)} 之间`);
      return;
    }
    if (bodyFat != null && (bodyFat < 3 || bodyFat > 60)) {
      showToast('体脂率需要在 3% - 60% 之间');
      return;
    }
    let nextProfile = {
      ...state.profile,
      sex,
      age,
      height: Math.round(height * 10) / 10,
      weight: Math.round(weight * 10) / 10,
      bodyFat: bodyFat == null ? null : Math.round(bodyFat * 10) / 10
    };
    let switchedToMaintain = false;
    const currentBmi = bmiFor(nextProfile.weight, nextProfile.height);
    if (nextProfile.goalType === 'cut' && currentBmi < 18.5) {
      const switched = await showConfirmDialog({
        title: '当前 BMI 低于 18.5',
        message: '本工具不提供减脂目标，可以改用维持体重。保存后会切换为维持模式。',
        confirmText: '切换为维持',
        cancelText: '取消'
      });
      if (!switched) return;
      nextProfile = { ...nextProfile, goalType: 'maintain' };
      switchedToMaintain = true;
    }
    const safety = goalSafety(nextProfile, Number(state.goalWeight) || nextProfile.weight);
    const safetyWarnings = safety.warnings.filter((message) => !message.includes('安全下限'));
    if (safetyWarnings.length && !switchedToMaintain) {
      const confirmed = await showConfirmDialog({
        title: '更新身体数据前确认',
        message: safetyWarnings.join('\n'),
        confirmText: '仍然保存',
        cancelText: '返回修改'
      });
      if (!confirmed) return;
    }
    const oldTarget = Number(state.target);
    const weightChanged = !state.profile
      || Math.abs(Number(state.profile.weight) - Number(nextProfile.weight)) >= 0.05;
    state.profile = nextProfile;
    if (weightChanged) upsertWeightRecordForToday(nextProfile.weight);
    if (state.startWeight == null) state.startWeight = nextProfile.weight;
    if (switchedToMaintain) {
      const metrics = computeMetrics(nextProfile);
      state.target = metrics.target;
      state.goalWeight = nextProfile.weight;
      state.maintenance = { active: true, startDate: dateKey(), step: 0, stable: false };
      recordBudgetChange(oldTarget, metrics.target, '进入维持期', nextProfile.weight);
    }
    // 普通身体数据修改只更新“当前体重”来源，不自动改预算；预算重算由用户确认。
    saveState();
    renderMyProfile();
    renderMyGoals();
    renderDataOverviewMy();
    showToast(switchedToMaintain ? '已切换为维持模式并更新预算' : '个人信息已保存');
  }

  async function saveMyPreferences(event) {
    event.preventDefault();
    const previousUnits = unitSettings();
    const weightUnitValue = $('#myWeightUnitSelect').value === 'lb' ? 'lb' : 'kg';
    const lengthUnitValue = $('#myLengthUnitSelect').value === 'ft' ? 'ft' : 'cm';
    const waterTarget = Math.round(Number($('#myWaterTarget').value));
    const cupMl = Math.round(Number($('#myCupMl').value));
    const stepTarget = Math.round(Number($('#myStepsTarget').value));
    if (!Number.isFinite(waterTarget) || waterTarget < 500 || waterTarget > 8000) {
      showToast('每日饮水目标需要在 500 - 8000 ml 之间');
      return;
    }
    if (!Number.isFinite(cupMl) || cupMl < 100 || cupMl > 1000) {
      showToast('每杯容量需要在 100 - 1000 ml 之间');
      return;
    }
    if (!Number.isFinite(stepTarget) || stepTarget < 1000 || stepTarget > 30000) {
      showToast('每日步数目标需要在 1,000 - 30,000 步之间');
      return;
    }
    const weekendCutRaw = Math.round(Number($('#myWeekendBankCut') && $('#myWeekendBankCut').value));
    const weekendBankEnabled = Boolean($('#myWeekendBankEnabled') && $('#myWeekendBankEnabled').checked);
    if (weekendBankEnabled && (!Number.isFinite(weekendCutRaw) || weekendCutRaw < 0 || weekendCutRaw > 300)) {
      showToast('工作日减量需要在 0 - 300 kcal 之间');
      return;
    }
    const weekendCut = Number.isFinite(weekendCutRaw) ? clamp(weekendCutRaw, 0, 300) : 100;
    const milestoneStepRaw = Math.round(Number($('#myMilestoneStep') && $('#myMilestoneStep').value));
    const milestoneStep = Number.isFinite(milestoneStepRaw) ? clamp(milestoneStepRaw, 2, 5) : 3;
    const restWeekEnabled = Boolean($('#myRestWeekEnabled') && $('#myRestWeekEnabled').checked);
    const restIntervalRaw = Math.round(Number($('#myRestWeekInterval') && $('#myRestWeekInterval').value));
    const restInterval = Number.isFinite(restIntervalRaw) ? clamp(restIntervalRaw, 6, 16) : 10;
    // 宏量比例自定义（T-045）：从记录偏好控件读取；合计 ≠100% 时不保存。
    const macroModeEl = $('#myMacroMode');
    let macroMode = state.settings && state.settings.macroMode === 'custom' ? 'custom' : 'auto';
    let macroPreset = state.settings && state.settings.macroPreset ? state.settings.macroPreset : 'balanced';
    let macroPercents = state.settings && state.settings.macroPercents
      ? state.settings.macroPercents
      : { ...MACRO_PRESETS.balanced };
    if (macroModeEl && macroModeEl.value === 'custom') {
      const percents = {
        protein: clamp(Math.round(Number($('#myMacroProtein') && $('#myMacroProtein').value)) || 0, 0, 100),
        carbs: clamp(Math.round(Number($('#myMacroCarbs') && $('#myMacroCarbs').value)) || 0, 0, 100),
        fat: clamp(Math.round(Number($('#myMacroFat') && $('#myMacroFat').value)) || 0, 0, 100)
      };
      if (percents.protein + percents.carbs + percents.fat !== 100) {
        showToast('蛋白质 / 碳水 / 脂肪三项百分比合计需等于 100%');
        return;
      }
      macroMode = 'custom';

      macroPreset = macroPresetForPercents(percents);
      macroPercents = percents;
    } else if (macroModeEl) {
      macroMode = 'auto';
    }
    state.settings = normalizeSettings({
      ...(state.settings || {}),
      units: { weight: weightUnitValue, length: lengthUnitValue },
      waterTargetMl: waterTarget,
      cupMl,
      stepsTarget: stepTarget,
      dietPreferences: $('#myDietPreferences').value.trim(),
      dietAvoids: $('#myDietAvoids').value.trim(),
      photosEnabled: $('#myPhotoEnabled').checked,
      macroMode,
      macroPreset,
      macroPercents,
      weekendBank: { enabled: weekendBankEnabled, weekdayCut: weekendCut },
      restWeek: { enabled: restWeekEnabled, intervalWeeks: restInterval },
      milestoneStep,
      reminders: normalizeSettings(state.settings).reminders
    });
    state.cycle = state.cycle && typeof state.cycle === 'object'
      ? state.cycle
      : { enabled: false, periods: [] };
    state.cycle.enabled = $('#myCycleEnabled').checked;
    saveState();
    renderMyPage();
    const unitsChanged = previousUnits.weight !== weightUnitValue || previousUnits.length !== lengthUnitValue;
    const macroMetrics = macroMode === 'custom' && state.profile ? computeMetrics(state.profile) : null;
    if (macroMetrics && macroMetrics.carbs < 50) {
      showToast('碳水过低可能影响训练状态与情绪，请确认');
    } else {
      showToast(unitsChanged ? '单位已切换，历史数据会自动换算，不会丢失' : '记录偏好已保存');
    }
  }

  function renderMyPage() {
    if (!$('#myProfileForm')) return;
    renderMyProfile();
    renderMyGoals();
    renderMyPreferences();
    renderMyReminders();
    renderDataOverviewMy();
    renderAchievementsMy();
    renderBackupReminder();
    if ($('#myVersionPill')) $('#myVersionPill').textContent = `leanfit v${APP_VERSION}`;
    if ($('#aboutVersion')) $('#aboutVersion').textContent = `leanfit v${APP_VERSION}`;
  }

  function initMyPage() {
    renderMyPage();
    $('#myProfileForm').addEventListener('submit', saveMyProfile);
    $('#myPrefForm').addEventListener('submit', saveMyPreferences);
    if ($('#myWeekendBankEnabled')) {
      $('#myWeekendBankEnabled').addEventListener('change', () => {
        const cut = Number($('#myWeekendBankCut') && $('#myWeekendBankCut').value);
        syncWeekendBankControls({
          enabled: $('#myWeekendBankEnabled').checked,
          weekdayCut: Number.isFinite(cut) ? cut : 100
        });
      });
    }
    if ($('#myRestWeekEnabled')) {
      $('#myRestWeekEnabled').addEventListener('change', () => {
        syncRestWeekControls({
          enabled: $('#myRestWeekEnabled').checked,
          intervalWeeks: Number($('#myRestWeekInterval') && $('#myRestWeekInterval').value) || 10
        });
      });
    }
    $('#myRefundRange').addEventListener('input', () => {
      $('#myRefundValue').textContent = `${$('#myRefundRange').value}%`;
    });
    $('#myRefundRange').addEventListener('change', () => {
      state.settings = normalizeSettings({ ...(state.settings || {}), refundRate: Number($('#myRefundRange').value) / 100 });
      saveState();
      showToast('运动回补比例已同步');
    });
    $('#notifyBtn').addEventListener('click', requestNotifications);
    $('#saveRemindersBtn').addEventListener('click', saveMyReminders);
    $('#exportJsonBtn').addEventListener('click', () => exportJsonBackup($('#exportPhotos').checked));
    $$('[data-export-csv]').forEach((button) => {
      button.addEventListener('click', () => exportCsv(button.dataset.exportCsv));
    });
    $('#importBtn').addEventListener('click', () => $('#importFile').click());
    $('#importFile').addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      if (file) previewImport(file);
      event.target.value = '';
    });
    $$('[data-clear-section]').forEach((button) => {
      button.addEventListener('click', () => openClearDialog(button.dataset.clearSection));
    });
    $('#feedbackBtn').addEventListener('click', openFeedbackDialog);
  }

  function recordDatesForOverview() {
    const dates = new Set();
    state.weights.forEach((item) => { if (item && item.date) dates.add(item.date); });
    Object.entries(state.meals || {}).forEach(([key, list]) => {
      if (Array.isArray(list) && list.length) dates.add(key);
    });
    Object.entries(state.exercises || {}).forEach(([key, list]) => {
      if (Array.isArray(list) && list.length) dates.add(key);
    });
    Object.entries(state.workouts || {}).forEach(([key, log]) => {
      if (log && Object.values(log).some(Boolean)) dates.add(key);
    });
    Object.entries(state.water || {}).forEach(([key, cups]) => {
      if (Array.isArray(cups) && cups.some(Boolean)) dates.add(key);
    });
    Object.entries(state.steps || {}).forEach(([key, value]) => {
      if (Number(value) > 0) dates.add(key);
    });
    Object.keys(state.measurements || {}).forEach((key) => dates.add(key));
    Object.keys(state.sessions || {}).forEach((key) => dates.add(key));
    return [...dates].sort();
  }

  // 成就徽章：条件全部从现有 state 计算，不新增记录字段。
  const ACHIEVEMENTS = [
    {
      id: 'start', icon: '🌱', name: '开始记录',
      desc: '任意一天有吃、练、称、喝记录', goal: 1, unit: '天',
      value: (ctx) => ctx.recordDays
    },
    {
      id: 'streak7', icon: '🔥', name: '连续 7 天',
      desc: '连续记录 7 天', goal: 7, unit: '天',
      value: (ctx) => ctx.streak
    },
    {
      id: 'streak30', icon: '🏅', name: '连续 30 天',
      desc: '连续记录 30 天', goal: 30, unit: '天',
      value: (ctx) => ctx.streak
    },
    {
      id: 'total30', icon: '📅', name: '累计 30 天',
      desc: '累计记录满 30 天', goal: 30, unit: '天',
      value: (ctx) => ctx.totalDays
    },
    {
      id: 'weight5', icon: '⚖️', name: '体重 −5%',
      desc: '最新体重比起始低 5%', goal: 5, unit: '%',
      value: (ctx) => ctx.lostPercent
    },
    {
      id: 'training20', icon: '🏋️', name: '训练 20 次',
      desc: '累计 20 天有训练记录', goal: 20, unit: '天',
      value: (ctx) => ctx.trainingDays
    },
    {
      id: 'protein10', icon: '🥩', name: '蛋白达标 10 天',
      desc: '10 天蛋白摄入达到目标', goal: 10, unit: '天',
      value: (ctx) => ctx.proteinDays
    },
    {
      id: 'meals100', icon: '🍱', name: '记录 100 条饮食',
      desc: '累计记录 100 条饮食', goal: 100, unit: '条',
      value: (ctx) => ctx.mealItems
    }
  ];

  // 解锁记录只接受 { 徽章id: 'YYYY-MM-DD' }；旧数据缺字段或格式非法时按空处理。
  function normalizeAchievements(raw) {
    const result = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return result;
    Object.keys(raw).forEach((key) => {
      const value = raw[key];
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(key)) return;
      if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return;
      result[key] = value;
    });
    return result;
  }

  function achievementContext() {
    const dates = recordDatesForOverview();
    const recordDays = dates.filter((key) => hasAnyRecord(key)).length;
    const sorted = sortedWeights();
    const latest = sorted.length ? sorted[sorted.length - 1] : null;
    const start = Number(state.startWeight)
      || (sorted[0] ? Number(sorted[0].value) : 0)
      || 0;
    const lostPercent = start > 0 && latest
      ? Math.max(0, ((start - Number(latest.value)) / start) * 100)
      : 0;
    const metrics = state.profile ? computeMetrics(state.profile) : null;
    const proteinGoal = metrics ? metrics.protein : 0;
    let proteinDays = 0;
    let mealItems = 0;
    Object.entries(state.meals || {}).forEach(([key, list]) => {
      if (!Array.isArray(list) || !list.length) return;
      mealItems += list.length;
      if (proteinGoal > 0 && dayMacros(key).protein >= proteinGoal) proteinDays += 1;
    });
    const trainingDays = dates.filter((key) => {
      const exercises = state.exercises[key];
      const workouts = state.workouts[key];
      return (Array.isArray(exercises) && exercises.length > 0)
        || (workouts && Object.values(workouts).some(Boolean));
    }).length;
    return {
      recordDays,
      totalDays: dates.length,
      streak: recordStreak(),
      lostPercent,
      trainingDays,
      proteinDays,
      mealItems
    };
  }

  // 解锁判定幂等：先查 state.achievements，没有才写入；多条同时解锁合并成一句提示。
  function renderAchievementsMy() {
    const container = $('#achievements');
    if (!container) return;
    const ctx = achievementContext();
    const earned = state.achievements && typeof state.achievements === 'object'
      ? state.achievements
      : {};
    const nextEarned = { ...earned };
    const today = dateKey();
    const newlyUnlocked = [];

    const cards = ACHIEVEMENTS.map((badge) => {
      const value = Math.max(0, Number(badge.value(ctx)) || 0);
      if (value >= badge.goal) {
        if (!nextEarned[badge.id] && !isDemoMode()) {
          nextEarned[badge.id] = today;
          newlyUnlocked.push(badge.name);
        }
        const date = nextEarned[badge.id] || '';
        return `
          <div class="achievement-card is-earned">
            <span class="achievement-icon" aria-hidden="true">${badge.icon}</span>
            <div class="achievement-body">
              <strong class="achievement-name">${escapeHtml(badge.name)}</strong>
              <small class="achievement-desc">${escapeHtml(badge.desc)}</small>
              <em class="achievement-state">${date ? `解锁于 ${escapeHtml(shortDateLabel(date))}` : '已解锁'}</em>
            </div>
          </div>`;
      }
      return `
        <div class="achievement-card">
          <span class="achievement-icon" aria-hidden="true">${badge.icon}</span>
          <div class="achievement-body">
            <strong class="achievement-name">${escapeHtml(badge.name)}</strong>
            <small class="achievement-desc">${escapeHtml(badge.desc)}</small>
            <em class="achievement-state">${formatGrams(value)} / ${badge.goal} ${badge.unit}</em>
          </div>
        </div>`;
    }).join('');

    container.innerHTML = `
      <div class="my-subhead"><span>成就</span><small>坚持会留下徽章</small></div>
      <div class="achievement-grid">${cards}</div>`;

    if (newlyUnlocked.length) {
      state.achievements = nextEarned;
      saveState();
      showToast(`解锁成就：${newlyUnlocked.join('、')}`);
    }
  }

  function storageEstimateMy() {
    const stateBytes = new Blob([JSON.stringify(state)]).size;
    const photos = readPhotos();
    const photoBytes = photos.reduce(
      (sum, photo) => sum + Math.ceil((photo.data || '').length * 0.75),
      0
    );
    return {
      stateBytes,
      photoBytes,
      totalBytes: stateBytes + photoBytes,
      photoCount: photos.length
    };
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  }

  function renderDataOverviewMy() {
    const container = $('#dataOverview');
    if (!container) return;
    const dates = recordDatesForOverview();
    const start = dates[0] || null;
    const totalDays = dates.length;
    const mealItems = Object.values(state.meals || {})
      .reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
    const trainingDays = dates.filter((key) => {
      const exercises = state.exercises[key];
      const workouts = state.workouts[key];
      return (Array.isArray(exercises) && exercises.length)
        || (workouts && Object.values(workouts).some(Boolean));
    }).length;
    const usage = storageEstimateMy();
    const nearLimit = usage.totalBytes > 4 * 1024 * 1024;
    container.innerHTML = `
      <div class="my-subhead"><span>数据概览</span><small>你积累的每一条记录</small></div>
      <div class="data-overview-grid">
        <div><small>开始记录</small><strong>${start ? trainingDateLabel(start) : '还没有记录'}</strong></div>
        <div><small>累计记录</small><strong>${totalDays} 天</strong></div>
        <div><small>连续记录</small><strong>${recordStreak()} 天</strong></div>
        <div><small>体重记录</small><strong>${state.weights.length} 条</strong></div>
        <div><small>饮食条目</small><strong>${mealItems} 条</strong></div>
        <div><small>训练天数</small><strong>${trainingDays} 天</strong></div>
        <div><small>照片占用</small><strong>${usage.photoCount} 张 · ${formatBytes(usage.photoBytes)}</strong></div>
        <div><small>存储占用</small><strong>${formatBytes(usage.totalBytes)}</strong></div>
      </div>
      ${nearLimit
        ? '<p class="storage-warning">本地存储接近上限，建议导出备份并清理旧照片。</p>'
        : '<p class="my-hint">估算包含当前数据与本地照片；浏览器通常提供约 5 MB。</p>'}`;
  }

  function renderBackupReminder() {
    if (!$('#backupReminder')) return;
    const pill = $('#backupPill');
    const reminder = $('#backupReminder');
    const last = state.lastBackupAt ? parseDateKey(state.lastBackupAt) : null;
    const days = last
      ? Math.max(0, Math.round((startOfDay(new Date()) - startOfDay(last)) / 86400000))
      : null;
    if (days == null) {
      pill.textContent = '未备份';
      pill.className = 'pill pill-amber';
      reminder.textContent = '本地数据只在这台设备上，建议今天导出一次备份。';
    } else if (days > 30) {
      pill.textContent = '该备份了';
      pill.className = 'pill pill-amber';
      reminder.textContent = `已经 ${days} 天没有导出备份。换设备或清浏览器缓存都可能丢失，建议现在导出一份。`;
    } else {
      pill.textContent = '已备份';
      pill.className = 'pill pill-green';
      reminder.textContent = days === 0 ? '今天已导出备份。' : `最近备份：${days} 天前。`;
    }
  }

  function downloadTextFile(filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function convertStateUnits(source, units, toCanonical) {
    const copy = JSON.parse(JSON.stringify(source));
    const weightUnitChoice = units && units.weight === 'lb' ? 'lb' : 'kg';
    const lengthUnitChoice = units && units.length === 'ft' ? 'ft' : 'cm';
    const weightFactor = weightUnitChoice === 'lb' ? LB_PER_KG : 1;
    const lengthFactor = lengthUnitChoice === 'ft' ? FT_PER_CM : 1;
    const applyWeight = (value) => {
      const number = Number(value);
      if (!Number.isFinite(number)) return value;
      return Math.round((toCanonical ? number / weightFactor : number * weightFactor) * 10) / 10;
    };
    const applyLength = (value) => {
      const number = Number(value);
      if (!Number.isFinite(number)) return value;
      return Math.round((toCanonical ? number / lengthFactor : number * lengthFactor) * 100) / 100;
    };
    if (copy.profile) {
      if (copy.profile.weight != null) copy.profile.weight = applyWeight(copy.profile.weight);
      if (copy.profile.height != null) copy.profile.height = applyLength(copy.profile.height);
    }
    ['startWeight', 'goalWeight', 'lastBudgetWeight'].forEach((key) => {
      if (copy[key] != null) copy[key] = applyWeight(copy[key]);
    });
    if (Array.isArray(copy.weights)) {
      copy.weights.forEach((item) => {
        if (item && item.value != null) item.value = applyWeight(item.value);
      });
    }
    if (copy.measurements && typeof copy.measurements === 'object') {
      Object.values(copy.measurements).forEach((measurement) => {
        ['waist', 'hip', 'thigh', 'arm'].forEach((field) => {
          if (measurement && measurement[field] != null) measurement[field] = applyLength(measurement[field]);
        });
      });
    }
    if (Array.isArray(copy.budgetHistory)) {
      copy.budgetHistory.forEach((item) => {
        if (item && item.weight != null) item.weight = applyWeight(item.weight);
      });
    }
    if (copy.workouts && typeof copy.workouts === 'object') {
      Object.values(copy.workouts).forEach((log) => {
        if (!log || typeof log !== 'object') return;
        Object.values(log).forEach((entry) => {
          if (!entry || !Array.isArray(entry.sets)) return;
          entry.sets.forEach((set) => {
            if (set && set.weight != null) set.weight = applyWeight(set.weight);
          });
        });
      });
    }
    return copy;
  }

  function exportJsonBackup(includePhotos) {
    const units = unitSettings();
    const exported = convertStateUnits(state, units, false);
    const payload = {
      format: 'leanfit-backup',
      version: BACKUP_VERSION,
      appVersion: APP_VERSION,
      exportedAt: new Date().toISOString(),
      units,
      data: exported,
      photos: includePhotos ? readPhotos() : []
    };
    downloadTextFile(
      `leanfit-backup-${dateKey()}.json`,
      JSON.stringify(payload, null, 2),
      'application/json'
    );
    state.lastBackupAt = dateKey();
    saveState();
    renderBackupReminder();
    renderDataOverviewMy();
    showToast(includePhotos ? '完整备份（含照片）已导出' : '完整备份已导出');
    return true;
  }

  function csvEscape(value) {
    const text = String(value == null ? '' : value);
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }

  function exportCsv(kind) {
    const rows = [];
    const weightHeader = `体重(${weightUnit()})`;
    const lengthHeader = `长度(${lengthUnit()})`;
    if (kind === 'weights') {
      rows.push(['日期', weightHeader, '体脂率(%)', `腰围(${lengthUnit()})`, `臀围(${lengthUnit()})`, `大腿(${lengthUnit()})`, `手臂(${lengthUnit()})`]);
      const dates = new Set([
        ...state.weights.map((item) => item.date),
        ...Object.keys(state.measurements || {})
      ]);
      [...dates].sort().forEach((key) => {
        const weight = state.weights.find((item) => item.date === key);
        const measurement = state.measurements && state.measurements[key];
        rows.push([
          key,
          weight ? formatWeightValue(weight.value) : '',
          measurement && measurement.bodyFat ? measurement.bodyFat : '',
          measurement && measurement.waist ? formatLengthValue(measurement.waist) : '',
          measurement && measurement.hip ? formatLengthValue(measurement.hip) : '',
          measurement && measurement.thigh ? formatLengthValue(measurement.thigh) : '',
          measurement && measurement.arm ? formatLengthValue(measurement.arm) : ''
        ]);
      });
    } else if (kind === 'diet') {
      rows.push(['日期', '餐次', '食物', '份量', '热量(kcal)', '蛋白质(g)', '时间']);
      Object.entries(state.meals || {}).sort(([a], [b]) => a.localeCompare(b)).forEach(([key, list]) => {
        (Array.isArray(list) ? list : []).forEach((meal) => {
          rows.push([
            key,
            (MEAL_TYPES.find((type) => type.key === inferMealType(meal)) || {}).name || '',
            meal.name,
            meal.portion || '',
            meal.kcal,
            meal.protein == null ? '' : meal.protein,
            meal.time || ''
          ]);
        });
      });
    } else if (kind === 'exercise') {
      rows.push(['日期', '运动', '分类', '强度', '时长(分钟)', '消耗(kcal)', '时间']);
      Object.entries(state.exercises || {}).sort(([a], [b]) => a.localeCompare(b)).forEach(([key, list]) => {
        (Array.isArray(list) ? list : []).forEach((item) => {
          rows.push([
            key,
            item.name,
            exerciseCategoryOf(item),
            intensityMeta(item.intensity).name,
            item.minutes,
            item.kcal,
            item.time || ''
          ]);
        });
      });
    } else if (kind === 'training') {
      rows.push(['日期', '动作', '组', `重量(${weightUnit()})`, '次数', 'RPE', '备注']);
      Object.entries(state.workouts || {}).sort(([a], [b]) => a.localeCompare(b)).forEach(([key, log]) => {
        if (!log || typeof log !== 'object') return;
        Object.entries(log).forEach(([actionKey, entry]) => {
          const sets = workoutSetEntries(entry);
          const [part, ...nameParts] = actionKey.split(':');
          const label = workoutEntryLabel(entry, actionKey);
          sets.forEach((set, index) => {
            rows.push([
              key,
              label || nameParts.join(':') || part,
              index + 1,
              set.weight ? formatWeightValue(set.weight) : '',
              set.reps,
              set.rpe || '',
              entry.note || ''
            ]);
          });
        });
      });
    }
    const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\r\n');
    downloadTextFile(
      `leanfit-${kind}-${dateKey()}.csv`,
      `\uFEFF${csv}`,
      'text/csv;charset=utf-8'
    );
    showToast('CSV 已导出，可用 Excel 打开');
  }

  function parseImportPayload(text) {
    let payload;
    try {
      payload = JSON.parse(text);
    } catch (error) {
      return { error: '文件不是有效的 JSON' };
    }
    const isPackaged = payload && payload.format === 'leanfit-backup' && payload.data;
    const raw = isPackaged ? payload.data : payload;
    if (!raw || typeof raw !== 'object' || !raw.profile) {
      return { error: '备份文件缺少个人信息，无法安全导入' };
    }
    const units = isPackaged
      ? (payload.units || { weight: 'kg', length: 'cm' })
      : { weight: 'kg', length: 'cm' };
    const converted = isPackaged
      ? convertStateUnits(raw, units, true)
      : raw;
    const dates = new Set();
    (converted.weights || []).forEach((item) => { if (item && item.date) dates.add(item.date); });
    ['meals', 'exercises', 'workouts', 'water', 'steps', 'measurements', 'sessions'].forEach((field) => {
      Object.keys(converted[field] || {}).forEach((key) => dates.add(key));
    });
    const sorted = [...dates].sort();
    const mealsCount = Object.values(converted.meals || {})
      .reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
    const exerciseCount = Object.values(converted.exercises || {})
      .reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
    let trainingSets = 0;
    Object.values(converted.workouts || {}).forEach((log) => {
      Object.values(log || {}).forEach((entry) => { trainingSets += workoutSetEntries(entry).length; });
    });
    const currentWeightDates = new Set((state.weights || []).map((item) => item.date));
    const currentMealIds = new Set();
    const currentExerciseIds = new Set();
    Object.entries(state.meals || {}).forEach(([date, list]) => {
      (Array.isArray(list) ? list : []).forEach((item) => currentMealIds.add(`${date}:${item.id}`));
    });
    Object.entries(state.exercises || {}).forEach(([date, list]) => {
      (Array.isArray(list) ? list : []).forEach((item) => currentExerciseIds.add(`${date}:${item.id}`));
    });
    const conflicts = {
      weights: (converted.weights || []).filter((item) => currentWeightDates.has(item.date)).length,
      meals: Object.entries(converted.meals || {}).reduce((sum, [date, list]) => sum
        + (Array.isArray(list) ? list.filter((item) => currentMealIds.has(`${date}:${item.id}`)).length : 0), 0),
      exercises: Object.entries(converted.exercises || {}).reduce((sum, [date, list]) => sum
        + (Array.isArray(list) ? list.filter((item) => currentExerciseIds.has(`${date}:${item.id}`)).length : 0), 0),
      workouts: Object.entries(converted.workouts || {}).reduce((sum, [date, log]) => sum
        + Object.keys(log || {}).filter((key) => state.workouts[date] && state.workouts[date][key]).length, 0),
      measurements: Object.keys(converted.measurements || {})
        .filter((date) => state.measurements && state.measurements[date]).length,
      photos: (isPackaged && Array.isArray(payload.photos) ? payload.photos : [])
        .filter((photo) => readPhotos().some((item) => item.id === photo.id)).length
    };
    return {
      isPackaged,
      version: payload && payload.version ? payload.version : '旧版（未标记）',
      appVersion: payload && payload.appVersion ? payload.appVersion : '—',
      units,
      data: converted,
      photos: isPackaged && Array.isArray(payload.photos) ? payload.photos : [],
      conflicts,
      preview: {
        recordCount: (converted.weights || []).length + mealsCount + exerciseCount + trainingSets,
        weightCount: (converted.weights || []).length,
        mealCount: mealsCount,
        exerciseCount,
        trainingSets,
        dateRange: sorted.length ? `${sorted[0]} 至 ${sorted[sorted.length - 1]}` : '无记录'
      }
    };
  }

  function sanitizeImportedState(raw) {
    const base = createEmptyState();
    return {
      ...base,
      ...raw,
      onboarding: createOnboarding({ done: true, demo: false, step: 3 }),
      profile: raw.profile ? { ...defaultProfile(), ...raw.profile } : base.profile,
      settings: normalizeSettings(raw.settings),
      weights: Array.isArray(raw.weights) ? raw.weights.filter((item) => item && item.date) : [],
      water: raw.water && typeof raw.water === 'object' ? raw.water : {},
      waterMl: normalizeWaterMl(raw.waterMl),
      caffeine: normalizeCaffeine(raw.caffeine),
      meals: raw.meals && typeof raw.meals === 'object' ? raw.meals : {},
      exercises: raw.exercises && typeof raw.exercises === 'object' ? raw.exercises : {},
      workouts: raw.workouts && typeof raw.workouts === 'object' ? raw.workouts : {},
      measurements: raw.measurements && typeof raw.measurements === 'object' ? raw.measurements : {},
      cycle: raw.cycle && typeof raw.cycle === 'object'
        ? { enabled: Boolean(raw.cycle.enabled), periods: Array.isArray(raw.cycle.periods) ? raw.cycle.periods : [] }
        : { enabled: false, periods: [] },
      maintenance: raw.maintenance && typeof raw.maintenance === 'object' ? raw.maintenance : null,
      budgetHistory: Array.isArray(raw.budgetHistory) ? raw.budgetHistory.slice(-10) : [],
      customFoods: normalizeCustomFoods(raw.customFoods),
      favoriteFoods: normalizeFavoriteFoods(raw.favoriteFoods),
      achievements: normalizeAchievements(raw.achievements),
      milestonesNotified: Array.isArray(raw.milestonesNotified) ? raw.milestonesNotified.slice(-50) : [],
      planStartDate: typeof raw.planStartDate === 'string' ? raw.planStartDate : null,
      restWeekSkip: typeof raw.restWeekSkip === 'string' ? raw.restWeekSkip : null,
      reminderSent: {},
      lastBackupAt: raw.lastBackupAt || null
    };
  }

  function previewImport(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => showToast('文件读取失败');
    reader.onload = () => {
      const parsed = parseImportPayload(String(reader.result || ''));
      if (parsed.error) {
        showToast(parsed.error);
        return;
      }
      pendingImport = parsed;
      const overlay = openOverlayDialog(`
        <span class="confirm-icon" aria-hidden="true">📥</span>
        <div class="confirm-body">
          <h2>导入预览</h2>
          <p>文件：${escapeHtml(file.name)}<br>
            版本：${escapeHtml(String(parsed.version))} · 应用版本 ${escapeHtml(String(parsed.appVersion))}<br>
            记录：${parsed.preview.recordCount} 条（${parsed.preview.weightCount} 体重 · ${parsed.preview.mealCount} 饮食 · ${parsed.preview.exerciseCount} 运动 · ${parsed.preview.trainingSets} 训练组）<br>
            日期范围：${escapeHtml(parsed.preview.dateRange)}</p>
          <div class="import-conflicts">
            <div><span>体重</span><b>${parsed.conflicts.weights} 条冲突</b><small>同日期以文件为准</small></div>
            <div><span>饮食</span><b>${parsed.conflicts.meals} 条冲突</b><small>同条目以文件为准，其余追加</small></div>
            <div><span>运动</span><b>${parsed.conflicts.exercises} 条冲突</b><small>同条目以文件为准，其余追加</small></div>
            <div><span>训练</span><b>${parsed.conflicts.workouts} 条冲突</b><small>同日同动作以文件为准，其余追加</small></div>
            <div><span>围度</span><b>${parsed.conflicts.measurements} 天冲突</b><small>同日以文件为准</small></div>
            <div><span>照片</span><b>${parsed.conflicts.photos} 张冲突</b><small>同 id 以文件为准，其余追加</small></div>
          </div>
          <div class="import-modes">
            <label class="import-mode"><input type="radio" name="importMode" value="merge" checked>
              <span><strong>合并</strong><small>保留当前资料、目标与设置；同日期体重以导入文件为准</small></span></label>
            <label class="import-mode"><input type="radio" name="importMode" value="overwrite">
              <span><strong>覆盖</strong><small>用文件替换当前全部数据；请确认已备份当前数据</small></span></label>
          </div>
          <p class="my-hint">合并只补缺失与较新的条目，不删除现有记录；冲突按上表分类处理。</p>
        </div>
        <div class="confirm-actions">
          <button class="btn btn-ghost" type="button" data-import-cancel>取消</button>
          <button class="btn btn-primary" type="button" data-import-confirm>开始导入</button>
        </div>`, 'import-dialog');
      const { overlay: modal, close } = overlay;
      modal.querySelector('[data-import-cancel]').addEventListener('click', close);
      modal.querySelector('[data-import-confirm]').addEventListener('click', () => {
        const mode = modal.querySelector('input[name="importMode"]:checked').value;
        const importedState = sanitizeImportedState(parsed.data);
        if (!importedState.profile) {
          showToast('文件缺少个人信息，未导入');
          return;
        }
        if (mode === 'overwrite') {
          state = importedState;
          if (parsed.photos.length) writePhotos(parsed.photos);
        } else {
          state = mergeImportedState(state, importedState);
          if (parsed.photos.length) {
            const byId = new Map(readPhotos().map((photo) => [photo.id, photo]));
            parsed.photos.forEach((photo) => { if (photo && photo.id) byId.set(photo.id, photo); });
            writePhotos([...byId.values()]);
          }
        }
        saveState();
        close();
        renderMyPage();
        showToast(`已${mode === 'overwrite' ? '覆盖' : '合并'}导入 ${parsed.preview.recordCount} 条记录`);
        if (mode === 'overwrite' && !state.profile) {
          window.location.replace('setup.html');
        }
      });
    };
    reader.readAsText(file);
  }

  function mergeImportedState(current, incoming) {
    const merged = JSON.parse(JSON.stringify(current));
    const weightMap = new Map((merged.weights || []).map((item) => [item.date, item]));
    (incoming.weights || []).forEach((item) => weightMap.set(item.date, item));
    merged.weights = [...weightMap.values()].sort((a, b) => a.date.localeCompare(b.date));
    ['meals', 'exercises'].forEach((field) => {
      const target = { ...(merged[field] || {}) };
      Object.entries(incoming[field] || {}).forEach(([key, list]) => {
        const map = new Map((Array.isArray(target[key]) ? target[key] : []).map((item) => [item.id, item]));
        (Array.isArray(list) ? list : []).forEach((item) => map.set(item.id, item));
        target[key] = [...map.values()];
      });
      merged[field] = target;
    });
    const workoutTarget = { ...(merged.workouts || {}) };
    Object.entries(incoming.workouts || {}).forEach(([key, log]) => {
      workoutTarget[key] = { ...(workoutTarget[key] || {}), ...(log || {}) };
    });
    merged.workouts = workoutTarget;
    ['water', 'steps', 'sessions', 'measurements'].forEach((field) => {
      merged[field] = { ...(merged[field] || {}), ...(incoming[field] || {}) };
    });
    const customMap = new Map((merged.customExercises || []).map((item) => [item.id || item.name, item]));
    (incoming.customExercises || []).forEach((item) => customMap.set(item.id || item.name, item));
    merged.customExercises = [...customMap.values()].slice(0, 30);
    const painMap = new Map();
    [...(merged.painLogs || []), ...(incoming.painLogs || [])].forEach((item, index) => {
      painMap.set(item && (item.at || item.id) || `${index}`, item);
    });
    merged.painLogs = [...painMap.values()].slice(-30);
    const historyKeys = new Set();
    merged.budgetHistory = [...(merged.budgetHistory || []), ...(incoming.budgetHistory || [])]
      .filter((item) => {
        const key = `${item.date}:${item.new}:${item.reason}`;
        if (historyKeys.has(key)) return false;
        historyKeys.add(key);
        return true;
      })
      .sort((a, b) => String(a.date).localeCompare(String(b.date)))
      .slice(-10);
    // 自定义食物：按名称去重合并，当前缺少的补入，同名保留当前的，合并后仍封顶 30 条
    const customFoodNames = new Set(
      (merged.customFoods || []).map((item) => item && item.name).filter(Boolean)
    );
    const mergedCustomFoods = [...(merged.customFoods || [])];
    (incoming.customFoods || []).forEach((item) => {
      if (!item || !item.name || customFoodNames.has(item.name)) return;
      customFoodNames.add(item.name);
      mergedCustomFoods.push(item);
    });
    merged.customFoods = mergedCustomFoods.slice(0, 30);
    // 收藏食物：并集去重（当前在前，导入补齐，封顶 200 由归一化统一处理）
    merged.favoriteFoods = normalizeFavoriteFoods([
      ...(merged.favoriteFoods || []),
      ...(incoming.favoriteFoods || [])
    ]);
    // 经期：导入有而当前没有的补入（按 start 去重），按日期升序，保留最近 24 段
    const currentCycle = merged.cycle && typeof merged.cycle === 'object'
      ? merged.cycle
      : { enabled: false, periods: [] };
    const incomingCycle = incoming.cycle && typeof incoming.cycle === 'object'
      ? incoming.cycle
      : { enabled: false, periods: [] };
    const cycleStarts = new Set(
      (currentCycle.periods || []).map((period) => period && period.start).filter(Boolean)
    );
    const mergedPeriods = [...(currentCycle.periods || [])];
    (incomingCycle.periods || []).forEach((period) => {
      if (!period || !period.start || cycleStarts.has(period.start)) return;
      cycleStarts.add(period.start);
      mergedPeriods.push(period);
    });
    mergedPeriods.sort((a, b) => String(a.start).localeCompare(String(b.start)));
    merged.cycle = {
      enabled: Boolean(currentCycle.enabled || incomingCycle.enabled),
      periods: mergedPeriods.slice(-24)
    };
    // 成就徽章：已解锁的并集，同名保留较早的解锁日期
    const mergedAchievements = { ...(merged.achievements || {}) };
    Object.entries(incoming.achievements || {}).forEach(([key, value]) => {
      if (!value) return;
      const existing = mergedAchievements[key];
      if (!existing || String(value) < String(existing)) mergedAchievements[key] = value;
    });
    merged.achievements = mergedAchievements;
    return merged;
  }

  const CLEAR_LABELS = {
    photos: '照片',
    meals: '饮食',
    training: '训练',
    all: '全部数据'
  };

  function openClearDialog(section) {
    if (!CLEAR_LABELS[section]) return;
    const label = CLEAR_LABELS[section];
    const dialog = openOverlayDialog(`
      <span class="confirm-icon" aria-hidden="true">!</span>
      <div class="confirm-body">
        <h2>清除${label}？</h2>
        <p>此操作无法撤销。${section === 'all' ? '个人资料、目标、预算与所有记录都会被删除。' : '建议先导出备份，再执行清除。'}</p>
        <div class="clear-warning" id="clearBackupHint">还没有导出本次备份。</div>
        <button class="btn btn-ghost btn-sm" type="button" data-clear-export>先导出备份</button>
        <label class="clear-confirm-label">输入「删除」两个字确认
          <input id="clearConfirmInput" type="text" autocomplete="off" placeholder="删除">
        </label>
      </div>
      <div class="confirm-actions">
        <button class="btn btn-ghost" type="button" data-clear-cancel>取消</button>
        <button class="btn btn-danger" type="button" data-clear-confirm disabled>确认清除</button>
      </div>`, 'danger clear-dialog');
    const { overlay, close } = dialog;
    const input = overlay.querySelector('#clearConfirmInput');
    const confirm = overlay.querySelector('[data-clear-confirm]');
    overlay.querySelector('[data-clear-cancel]').addEventListener('click', close);
    input.addEventListener('input', () => {
      confirm.disabled = input.value.trim() !== '删除';
    });
    overlay.querySelector('[data-clear-export]').addEventListener('click', () => {
      exportJsonBackup(false);
      const hint = overlay.querySelector('#clearBackupHint');
      if (hint) hint.textContent = '已导出备份；确认后仍会删除当前数据。';
    });
    confirm.addEventListener('click', () => {
      if (input.value.trim() !== '删除') return;
      close();
      executeClearSection(section);
    });
  }

  function executeClearSection(section) {
    if (section === 'photos') {
      try { localStorage.removeItem(PHOTO_STORAGE_KEY); } catch (error) { /* ignore */ }
      try { sessionStorage.removeItem(PHOTO_STORAGE_KEY); } catch (error) { /* ignore */ }
      photoRevealStage = 0;
    } else if (section === 'meals') {
      state.meals = {};
    } else if (section === 'training') {
      state.workouts = {};
      state.sessions = {};
      state.trainingPlan = null;
      state.workoutOverrides = {};
      state.substitutions = {};
      // 同时清除由训练自动生成的当日力量消耗记录（来源 workout），手动记录的其他运动保留；
      // 运动回补与首页预算都由 exercises 实时计算，记录删掉后自动归零。
      Object.keys(state.exercises || {}).forEach((date) => {
        const list = state.exercises[date];
        if (!Array.isArray(list)) return;
        const kept = list.filter((item) => !(item && (item.auto || item.source === 'workout')));
        if (kept.length) state.exercises[date] = kept;
        else delete state.exercises[date];
      });
    } else if (section === 'all') {
      try { localStorage.removeItem(PHOTO_STORAGE_KEY); } catch (error) { /* ignore */ }
      try { sessionStorage.removeItem(PHOTO_STORAGE_KEY); } catch (error) { /* ignore */ }
      state = createEmptyState();
      saveState();
      window.location.replace('setup.html');
      return;
    }
    saveState();
    renderMyPage();
    showToast(`${CLEAR_LABELS[section]}已清除`);
  }

  function openFeedbackDialog() {
    const dialog = openOverlayDialog(`
      <span class="confirm-icon" aria-hidden="true">✉️</span>
      <div class="confirm-body">
        <h2>反馈</h2>
        <p>这是一个本地工具，没有服务器接收反馈。你可以复制下面的诊断信息，通过你信任的渠道发送给维护者。</p>
        <textarea id="feedbackText" class="feedback-text" rows="5" readonly>leanfit v${APP_VERSION}\n页面：${page}\n数据仅保存在本机</textarea>
        <p class="my-hint">请描述你遇到问题的页面、操作步骤和期望结果。</p>
      </div>
      <div class="confirm-actions">
        <button class="btn btn-ghost" type="button" data-close>关闭</button>
        <button class="btn btn-primary" type="button" data-feedback-copy>复制反馈文本</button>
      </div>`, 'feedback-dialog');
    const { overlay, close } = dialog;
    overlay.querySelector('[data-feedback-copy]').addEventListener('click', () => {
      const text = overlay.querySelector('#feedbackText').value;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(() => showToast('反馈文本已复制')).catch(() => showToast(text));
      } else {
        showToast('浏览器不支持剪贴板，请手动复制');
      }
    });
    overlay.querySelectorAll('[data-close]').forEach((button) => button.addEventListener('click', close));
  }

  /* ------------------------------------------------------------------------
     记录日历
     ------------------------------------------------------------------------ */

  let calendarCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let calendarSelectedDate = dateKey();
  let calendarFormType = '';
  // 日历「+吃」可搜索食物选择：当前选中的食物名 + 是否切到「直接填热量」模式
  let calendarMealPick = '';
  let calendarMealCustom = false;
  // 日历「+练」：当前运动名、强度档、配速档（与运动页记录结构一致）
  let calendarExerciseName = EXERCISES[0] ? EXERCISES[0].name : '';
  let calendarExerciseIntensity = 'normal';
  let calendarExercisePace = '6';

  function calendarFlagsFor(key) {
    const meals = Array.isArray(state.meals[key]) && state.meals[key].length > 0;
    const training = (Array.isArray(state.exercises[key]) && state.exercises[key].length > 0)
      || Boolean(state.workouts[key] && Object.values(state.workouts[key]).some(Boolean))
      || Boolean(state.sessions && state.sessions[key] && state.sessions[key].start);
    const weight = state.weights.some((item) => item && item.date === key);
    const cups = Array.isArray(state.water[key]) ? state.water[key].filter(Boolean).length : 0;
    // 水格点亮：当天有任意饮水记录（布尔杯或按容量记录的毫升）即算
    const water = waterMlForDate(key) > 0;
    return {
      meal: meals,
      training,
      weight,
      water,
      cups,
      complete: [meals, training, weight, water].filter(Boolean).length
    };
  }

  function renderRecordCalendar() {
    if (!$('#calendarGrid')) return;
    const year = calendarCursor.getFullYear();
    const month = calendarCursor.getMonth();
    $('#calendarMonth').textContent = `${year} 年 ${month + 1} 月`;
    const first = new Date(year, month, 1);
    const leading = (first.getDay() + 6) % 7;
    const days = new Date(year, month + 1, 0).getDate();
    const today = dateKey();
    let completeDays = 0;
    let activeDays = 0;
    let cells = '';
    for (let index = 0; index < leading; index += 1) {
      cells += '<span class="calendar-empty" aria-hidden="true"></span>';
    }
    for (let day = 1; day <= days; day += 1) {
      const key = dateKey(new Date(year, month, day));
      const flags = calendarFlagsFor(key);
      const isFuture = key > today;
      if (flags.complete === 4) completeDays += 1;
      if (flags.complete > 0) activeDays += 1;
      cells += `
        <button class="calendar-day${key === today ? ' today' : ''}${key === calendarSelectedDate ? ' selected' : ''}${flags.complete === 4 ? ' complete' : ''}${isFuture ? ' future' : ''}"
          type="button" data-cal-date="${key}" aria-label="${key}，${isFuture ? '未来日期，不可补记' : `${flags.complete}/4 项记录`}"${isFuture ? ' disabled aria-disabled="true"' : ''}>
          <span class="calendar-day-number">${day}</span>
          <span class="calendar-dots">
            <i class="dot-meal${flags.meal ? ' on' : ''}" title="吃"></i>
            <i class="dot-training${flags.training ? ' on' : ''}" title="练"></i>
            <i class="dot-weight${flags.weight ? ' on' : ''}" title="称"></i>
            <i class="dot-water${flags.water ? ' on' : ''}" title="水"></i>
          </span>
        </button>`;
    }
    const total = leading + days;
    const trailing = (7 - (total % 7)) % 7;
    for (let index = 0; index < trailing; index += 1) {
      cells += '<span class="calendar-empty" aria-hidden="true"></span>';
    }
    $('#calendarGrid').innerHTML = cells;
    $('#calendarSummary').textContent = `本月有记录 ${activeDays} 天 · 四项完整 ${completeDays} 天`;
    renderCalendarPanel();
  }

  function renderCalendarPanel() {
    if (!$('#calendarDayStats')) return;
    const key = calendarSelectedDate;
    const flags = calendarFlagsFor(key);
    const date = parseDateKey(key);
    $('#calendarSelectedDate').textContent = `${date.getMonth() + 1} 月 ${date.getDate()} 日 · 周${WEEKDAY_NAMES[date.getDay()]}`;
    const pill = $('#calendarDayPill');
    pill.textContent = flags.complete === 4 ? '四项完整' : `${flags.complete}/4 项`;
    pill.className = flags.complete === 4 ? 'pill pill-green' : 'pill';
    $('#calendarDayStats').innerHTML = `
      <span class="${flags.meal ? 'on' : ''}">吃<small>${flags.meal ? '已记录' : '未记录'}</small></span>
      <span class="${flags.training ? 'on' : ''}">练<small>${flags.training ? '已记录' : '未记录'}</small></span>
      <span class="${flags.weight ? 'on' : ''}">称<small>${flags.weight ? '已记录' : '未记录'}</small></span>
      <span class="${flags.water ? 'on' : ''}">水<small>${flags.cups} 杯</small></span>`;
    renderCalendarRecords();
    renderCalendarForm();
  }

  function renderCalendarRecords() {
    const wrap = $('#calendarDayRecords');
    if (!wrap) return;
    const key = calendarSelectedDate;
    const meals = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const exercises = Array.isArray(state.exercises[key]) ? state.exercises[key] : [];
    const weights = state.weights.filter((item) => item && item.date === key);
    const cups = Array.isArray(state.water[key]) ? state.water[key].filter(Boolean).length : 0;
    const hasWorkout = Boolean(
      (state.workouts[key] && Object.values(state.workouts[key]).some(Boolean))
      || (state.sessions && state.sessions[key] && state.sessions[key].start)
    );
    const rows = [];
    meals.forEach((meal) => {
      const type = MEAL_TYPES.find((item) => item.key === inferMealType(meal)) || MEAL_TYPES[0];
      rows.push(`
        <li class="calendar-record">
          <span class="calendar-record-main"><b>${type.emoji} ${type.name}</b> · ${escapeHtml(meal.name)}${meal.portion ? `（${escapeHtml(meal.portion)}）` : ''}</span>
          <span class="calendar-record-kcal">${formatNumber(meal.kcal)} kcal</span>
          <button class="calendar-record-remove" type="button" data-cal-delete="meal" data-cal-id="${escapeHtml(meal.id)}" aria-label="删除 ${escapeHtml(meal.name)}">×</button>
        </li>`);
    });
    exercises.forEach((item) => {
      rows.push(`
        <li class="calendar-record">
          <span class="calendar-record-main"><b>🏃 运动</b> · ${escapeHtml(item.name)} · ${formatNumber(item.minutes)} 分钟</span>
          <span class="calendar-record-kcal">${formatNumber(item.kcal)} kcal</span>
          <button class="calendar-record-remove" type="button" data-cal-delete="exercise" data-cal-id="${escapeHtml(item.id)}" aria-label="删除 ${escapeHtml(item.name)}">×</button>
        </li>`);
    });
    weights.forEach((item) => {
      rows.push(`
        <li class="calendar-record">
          <span class="calendar-record-main"><b>⚖️ 体重</b> · ${formatWeight(item.value)}</span>
          <span class="calendar-record-kcal">当日记录</span>
          <button class="calendar-record-remove" type="button" data-cal-delete="weight" aria-label="删除当日体重">×</button>
        </li>`);
    });
    if (cups > 0) {
      rows.push(`
        <li class="calendar-record">
          <span class="calendar-record-main"><b>💧 饮水</b> · ${cups} 杯</span>
          <span class="calendar-record-kcal">${formatNumber(cups * waterSetting().cupMl)} ml</span>
          <button class="calendar-record-remove" type="button" data-cal-delete="water" aria-label="撤销 1 杯水">−1</button>
        </li>`);
    }
    if (hasWorkout) {
      rows.push(`
        <li class="calendar-record calendar-record-readonly">
          <span class="calendar-record-main"><b>🏋️ 力量训练</b> · 请在运动与训练页管理</span>
        </li>`);
    }
    wrap.innerHTML = rows.length
      ? `<ul class="calendar-record-list">${rows.join('')}</ul>`
      : '<p class="calendar-record-empty">当天还没有记录，用下方按钮补记。</p>';
  }

  // 日历「+吃」搜索候选：空词取前 40 条，有词用与饮食页一致的排名（名称/别名/拼音首字母），最多 40 条
  function calendarFoodMatches(term) {
    const foods = allFoods();
    const q = String(term || '').trim().toLowerCase();
    if (!q) return foods.slice(0, 40);
    const indexMap = foodSearchIndex();
    const ranked = [];
    foods.forEach((food, order) => {
      const index = indexMap.get(food.name) || { initials: '', aliases: [] };
      const rank = foodSearchRank(food, q, index);
      if (rank >= 0) ranked.push({ food, rank, order });
    });
    ranked.sort((a, b) => (a.rank - b.rank) || (a.order - b.order));
    return ranked.map((entry) => entry.food).slice(0, 40);
  }

  function renderCalendarFoodResults() {
    const results = $('#calFoodResults');
    if (!results) return;
    const input = $('#calFoodSearch');
    const items = calendarFoodMatches(input ? input.value : '');
    results.hidden = false;
    if (!items.length) {
      results.innerHTML = '<p class="calendar-food-empty" style="padding:10px;color:#888;">没有找到相关食物，换个关键词或直接填热量。</p>';
      return;
    }
    results.innerHTML = items.map((food) => {
      const active = food.name === calendarMealPick;
      const bg = active ? '#e8f4ec' : 'transparent';
      return `<button class="calendar-food-option" type="button" data-cal-food="${escapeHtml(food.name)}"
        style="display:flex;gap:8px;align-items:center;width:100%;text-align:left;padding:8px 10px;border:0;cursor:pointer;border-radius:8px;background:${bg};">
        <span>${escapeHtml(food.emoji)}</span>
        <span style="flex:1;">${escapeHtml(food.name)}</span>
        <span style="color:#888;font-size:12px;">${formatNumber(food.kcal)} kcal / 份</span>
      </button>`;
    }).join('');
  }

  function selectCalendarFood(name) {
    calendarMealPick = name;
    calendarMealCustom = false;
    const food = findFood(name);
    const selected = $('#calFoodSelected');
    const results = $('#calFoodResults');
    const search = $('#calFoodSearch');
    const servingsRow = $('#calServingsRow');
    const customRow = $('#calCustomRow');
    const toggleBtn = $('[data-cal-custom-toggle]');
    if (selected) {
      selected.hidden = false;
      selected.style.cssText = 'margin-top:6px;padding:8px 10px;border:1px solid #d7e4dc;border-radius:10px;background:#f4faf5;display:flex;align-items:center;gap:8px;';
      selected.innerHTML = food
        ? `<span style="flex:1;">${escapeHtml(food.emoji)} ${escapeHtml(food.name)} · ${escapeHtml(food.portion)} · ${formatNumber(food.kcal)} kcal</span>
           <button type="button" data-cal-food-clear aria-label="重新选择食物" style="border:0;background:transparent;cursor:pointer;font-size:16px;color:#888;">×</button>`
        : '';
    }
    if (results) results.hidden = true;
    if (search) search.value = '';
    if (servingsRow) servingsRow.hidden = false;
    if (customRow) customRow.hidden = true;
    if (toggleBtn) toggleBtn.textContent = '✏️ 自定义食物（直接填热量）';
    updateCalendarMealPreview();
  }

  function reselectCalendarFood() {
    calendarMealPick = '';
    const selected = $('#calFoodSelected');
    const servingsRow = $('#calServingsRow');
    if (selected) {
      selected.hidden = true;
      selected.style.cssText = '';
      selected.innerHTML = '';
    }
    if (servingsRow) servingsRow.hidden = false;
    renderCalendarFoodResults();
    updateCalendarMealPreview();
  }

  function toggleCalendarMealCustom() {
    calendarMealCustom = !calendarMealCustom;
    calendarMealPick = '';
    const search = $('#calFoodSearch');
    const results = $('#calFoodResults');
    const selected = $('#calFoodSelected');
    const servingsRow = $('#calServingsRow');
    const customRow = $('#calCustomRow');
    const toggleBtn = $('[data-cal-custom-toggle]');
    if (search) search.hidden = calendarMealCustom;
    if (results) results.hidden = calendarMealCustom;
    if (selected) selected.hidden = calendarMealCustom;
    if (servingsRow) servingsRow.hidden = calendarMealCustom;
    if (customRow) customRow.hidden = !calendarMealCustom;
    if (toggleBtn) {
      toggleBtn.textContent = calendarMealCustom
        ? '← 返回食物搜索'
        : '✏️ 自定义食物（直接填热量）';
    }
    updateCalendarMealPreview();
  }

  // 日历「+练」：当前运动选项（含自定义运动）
  function calendarExerciseOption() {
    return findExerciseOption(calendarExerciseName) || allExerciseOptions()[0] || EXERCISES[0];
  }

  function updateCalendarExercisePreview() {
    const preview = $('#calExercisePreview');
    if (!preview) return;
    const exercise = calendarExerciseOption();
    const minutesRaw = $('#calMinutes') ? Number($('#calMinutes').value) : 0;
    const minutes = Number.isFinite(minutesRaw) ? minutesRaw : 0;
    const met = exerciseBaseMet(exercise, calendarExercisePace) * intensityMeta(calendarExerciseIntensity).factor;
    const kcal = minutes > 0 ? calcBurnKcal(met, minutes) : 0;
    preview.textContent = formatNumber(kcal);
  }

  function renderCalendarExerciseDetail() {
    const exercise = calendarExerciseOption();
    if (!exercise) return;
    calendarExerciseName = exercise.name;
    const hasPaces = Array.isArray(exercise.paces) && exercise.paces.length > 0;
    if (hasPaces && !exercise.paces.some((pace) => pace.id === calendarExercisePace)) {
      calendarExercisePace = exercise.paces[0].id;
    }
    $$('#calIntensityRow [data-cal-intensity]').forEach((button) => {
      const active = button.dataset.calIntensity === calendarExerciseIntensity;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
    });
    const paceRow = $('#calPaceRow');
    if (paceRow) {
      paceRow.hidden = !hasPaces;
      const box = $('#calPaceButtons');
      if (box) {
        box.innerHTML = hasPaces
          ? exercise.paces.map((pace) => (
            `<button type="button" data-cal-pace="${pace.id}" class="${pace.id === calendarExercisePace ? 'active' : ''}" aria-pressed="${pace.id === calendarExercisePace}">${pace.label}</button>`
          )).join('')
          : '';
      }
    }
    updateCalendarExercisePreview();
  }

  function updateCalendarMealPreview() {
    const preview = $('#calMealPreview');
    if (!preview) return;
    if (calendarMealCustom) {
      const kcal = Number($('#calCustomKcal') ? $('#calCustomKcal').value : 0);
      const protein = Number($('#calCustomProtein') ? $('#calCustomProtein').value : 0);
      preview.textContent = kcal > 0
        ? `约 ${formatNumber(kcal)} kcal${protein > 0 ? ` · 蛋白 ${Math.round(protein * 10) / 10} g` : ''}`
        : '填写热量后显示';
      return;
    }
    const food = calendarMealPick ? findFood(calendarMealPick) : null;
    const servings = Number($('#calServings') ? $('#calServings').value : 1);
    if (!food || !(servings > 0)) {
      preview.textContent = '请选择食物';
      return;
    }
    const kcal = Math.round(food.kcal * servings);
    const protein = Math.round((food.protein || 0) * servings * 10) / 10;
    preview.textContent = `约 ${formatNumber(kcal)} kcal · 蛋白 ${protein} g`;
  }

  function deleteCalendarRecord(type, id) {
    const key = calendarSelectedDate;
    if (guardDemoWrite()) return;
    if (isDemoMode()) {
      showToast('示例模式下不能修改记录，请先完成设置');
      return;
    }
    if (key > dateKey()) return;
    if (type === 'meal') {
      state.meals[key] = (Array.isArray(state.meals[key]) ? state.meals[key] : [])
        .filter((item) => item.id !== id);
      refreshAfterCalendarWrite('已删除该饮食记录');
    } else if (type === 'exercise') {
      state.exercises[key] = (Array.isArray(state.exercises[key]) ? state.exercises[key] : [])
        .filter((item) => item.id !== id);
      refreshAfterCalendarWrite('已删除该运动记录');
    } else if (type === 'weight') {
      state.weights = state.weights.filter((item) => !(item && item.date === key));
      syncProfileWeightFromRecords();
      refreshAfterCalendarWrite('已删除当日体重');
    } else if (type === 'water') {
      const cups = Array.isArray(state.water[key]) ? [...state.water[key]] : [];
      const index = cups.lastIndexOf(true);
      if (index < 0) return;
      cups[index] = false;
      state.water[key] = cups;
      refreshAfterCalendarWrite('已撤销 1 杯水');
    }
  }

  function renderCalendarForm() {
    const form = $('#calendarForm');
    if (!form) return;
    if (!calendarFormType) {
      form.hidden = true;
      return;
    }
    form.hidden = false;
    if (calendarFormType === 'meal') {
      // 每次进入「+吃」重置选择状态，避免沿用上一次的食物或自定义模式
      calendarMealPick = '';
      calendarMealCustom = false;
      form.innerHTML = `
        <div class="calendar-form-grid">
          <div class="field"><label for="calMealType">餐次</label>
            <select id="calMealType">${MEAL_TYPES.map((type) => `<option value="${type.key}">${type.emoji} ${type.name}</option>`).join('')}</select></div>
          <div class="field"><label for="calFoodSearch">食物</label>
            <div class="calendar-food-picker">
              <input id="calFoodSearch" type="text" autocomplete="off" placeholder="搜索食物名 / 拼音首字母">
              <div id="calFoodSelected" class="calendar-food-selected" hidden></div>
              <div id="calFoodResults" class="calendar-food-results" role="listbox" aria-label="食物候选"
                style="max-height:240px;overflow-y:auto;margin-top:6px;border:1px solid #e2e8e4;border-radius:10px;"></div>
            </div>
          </div>
        </div>
        <button class="btn btn-ghost btn-sm calendar-custom-toggle" type="button" data-cal-custom-toggle>✏️ 自定义食物（直接填热量）</button>
        <div class="calendar-form-grid" id="calServingsRow">
          <div class="field"><label for="calServings">份量（份）</label>
            <div class="calendar-servings">
              <input id="calServings" type="number" min="0.25" max="10" step="0.25" value="1" inputmode="decimal">
              <button class="calendar-servings-btn" type="button" data-cal-servings="0.5">0.5</button>
              <button class="calendar-servings-btn" type="button" data-cal-servings="1">1</button>
              <button class="calendar-servings-btn" type="button" data-cal-servings="1.5">1.5</button>
              <button class="calendar-servings-btn" type="button" data-cal-servings="2">2</button>
            </div>
          </div>
          <div class="field"><label>合计</label><div class="calendar-meal-preview" id="calMealPreview">—</div></div>
        </div>
        <div class="calendar-form-grid" id="calCustomRow" hidden>
          <div class="field"><label for="calCustomName">食物名称</label><input id="calCustomName" type="text" autocomplete="off" placeholder="如：牛肉面"></div>
          <div class="field"><label for="calCustomPortion">份量描述（可选）</label><input id="calCustomPortion" type="text" autocomplete="off" placeholder="如：1 碗"></div>
          <div class="field"><label for="calCustomKcal">热量（kcal）</label><input id="calCustomKcal" type="number" min="1" max="2000" inputmode="numeric" placeholder="500"></div>
          <div class="field"><label for="calCustomProtein">蛋白质（g，可选）</label><input id="calCustomProtein" type="number" min="0" max="200" step="0.1" inputmode="decimal" placeholder="20"></div>
        </div>
        <button class="btn btn-primary btn-sm" type="button" data-cal-submit="meal">加入当天饮食</button>`;
      if (calendarSelectedDate === dateKey()) $('#calMealType').value = currentMealType();
      renderCalendarFoodResults();
      updateCalendarMealPreview();
    } else if (calendarFormType === 'exercise') {
      // 重置运动/强度/配速状态：默认第一个运动、适中强度、默认配速 6'
      calendarExerciseName = EXERCISES[0] ? EXERCISES[0].name : '';
      calendarExerciseIntensity = 'normal';
      calendarExercisePace = '6';
      form.innerHTML = `
        <div class="calendar-form-grid">
          <div class="field"><label for="calExercise">运动</label>
            <select id="calExercise">${allExerciseOptions().map((exercise) => `<option value="${escapeHtml(exercise.name)}">${escapeHtml(exercise.emoji || '⚡')} ${escapeHtml(exercise.name)}${exercise.custom ? '（我的）' : ''}</option>`).join('')}</select></div>
          <div class="field"><label for="calMinutes">时长</label><div class="input-wrap"><input id="calMinutes" type="number" min="1" max="600" value="30" inputmode="numeric"><span>分钟</span></div></div>
        </div>
        <div class="setting-row" id="calIntensityRow" role="group" aria-label="运动强度">
          <span class="setting-label">强度</span>
          <div class="segmented">
            ${Object.entries(EXERCISE_INTENSITIES).map(([key, meta]) => (
              `<button type="button" data-cal-intensity="${key}" class="${key === calendarExerciseIntensity ? 'active' : ''}" aria-pressed="${key === calendarExerciseIntensity}">${meta.name}</button>`
            )).join('')}
          </div>
        </div>
        <div class="setting-row" id="calPaceRow" role="group" aria-label="跑步配速" hidden>
          <span class="setting-label">配速</span>
          <div class="segmented" id="calPaceButtons"></div>
        </div>
        <div class="exercise-preview"><span>预计消耗</span><strong><span id="calExercisePreview">0</span> kcal</strong></div>
        <button class="btn btn-primary btn-sm" type="button" data-cal-submit="exercise">加入当天运动</button>`;
      renderCalendarExerciseDetail();
    } else if (calendarFormType === 'weight') {
      form.innerHTML = `
        <div class="field"><label for="calWeight">体重（${weightUnit()}）</label><div class="input-wrap"><input id="calWeight" type="number" step="${weightUnit() === 'lb' ? '0.2' : '0.1'}" inputmode="decimal" placeholder="${formatWeightValue(68.4)}"><span>${weightUnit()}</span></div></div>
        <button class="btn btn-primary btn-sm" type="button" data-cal-submit="weight">保存体重</button>`;
    } else if (calendarFormType === 'water') {
      form.innerHTML = `
        <div class="calendar-water-form">
          <p>当前 ${calendarFlagsFor(calendarSelectedDate).cups} / ${waterGoalForDate(calendarSelectedDate).cupTarget} 杯</p>
          <button class="btn btn-primary btn-sm" type="button" data-cal-submit="water">＋1 杯（${waterSetting().cupMl} ml）</button>
        </div>`;
    }
  }

  function refreshAfterCalendarWrite(message) {
    saveState();
    renderRecordCalendar();
    showToast(message);
  }

  function writeCalendarRecord(type) {
    const key = calendarSelectedDate;
    if (guardDemoWrite()) return;
    if (isDemoMode()) {
      showToast('示例模式下不能补记，请先完成设置');
      return;
    }
    if (key > dateKey()) {
      showToast('不能给未来日期补记');
      return;
    }
    if (type === 'meal') {
      let name;
      let emoji;
      let kcal;
      let portion;
      let protein;
      if (calendarMealCustom) {
        name = $('#calCustomName').value.trim();
        emoji = '🍽️';
        kcal = Math.round(Number($('#calCustomKcal').value));
        portion = $('#calCustomPortion').value.trim() || '1 份';
        protein = Math.round((Number($('#calCustomProtein').value) || 0) * 10) / 10;
        if (!name) {
          showToast('请输入食物名称');
          return;
        }
        if (!Number.isFinite(kcal) || kcal < 1 || kcal > 2000) {
          showToast('请输入 1 - 2000 kcal 之间的热量');
          return;
        }
        if (!(protein >= 0 && protein <= 200)) {
          showToast('蛋白质请输入 0 - 200 g');
          return;
        }
      } else {
        const food = calendarMealPick ? findFood(calendarMealPick) : null;
        if (!food) {
          showToast('请先搜索并选择食物');
          return;
        }
        const servings = Number($('#calServings').value);
        if (!Number.isFinite(servings) || servings < 0.25 || servings > 10) {
          showToast('份量请输入 0.25 - 10 份');
          return;
        }
        name = food.name;
        emoji = food.emoji;
        kcal = Math.round(food.kcal * servings);
        portion = servings === 1 ? food.portion : `${servings} × ${food.portion}`;
        protein = Math.round((food.protein || 0) * servings * 10) / 10;
      }
      state.meals[key] = Array.isArray(state.meals[key]) ? state.meals[key] : [];
      state.meals[key].push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name,
        emoji,
        kcal,
        portion,
        protein,
        mealType: $('#calMealType').value,
        time: currentClock()
      });
      refreshAfterCalendarWrite(`已补记${name}`);
    } else if (type === 'exercise') {
      const exercise = findExerciseOption(calendarExerciseName) || allExerciseOptions()[0];
      const minutes = Math.round(Number($('#calMinutes').value));
      if (!exercise) return;
      if (!(minutes >= 1 && minutes <= 600)) {
        showToast('请输入 1 - 600 分钟');
        return;
      }
      const baseMet = exerciseBaseMet(exercise, calendarExercisePace);
      if (!(baseMet > 0)) {
        showToast('这个运动缺少 MET 数据，请重新选择');
        return;
      }
      const intensity = calendarExerciseIntensity;
      const record = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: exercise.name,
        emoji: exercise.emoji || '🏃',
        met: baseMet,
        category: exerciseCategoryOf(exercise),
        intensity,
        minutes,
        kcal: calcBurnKcal(baseMet * intensityMeta(intensity).factor, minutes),
        time: currentClock()
      };
      if (Array.isArray(exercise.paces) && exercise.paces.length) record.pace = calendarExercisePace;
      state.exercises[key] = Array.isArray(state.exercises[key]) ? state.exercises[key] : [];
      state.exercises[key].push(record);
      refreshAfterCalendarWrite(`已补记${exercise.name} ${minutes} 分钟`);
    } else if (type === 'weight') {
      const weightValue = displayToKg(Number($('#calWeight').value));
      if (!(weightValue >= 30 && weightValue <= 300)) {
        showToast(`请输入 ${formatWeight(30)} - ${formatWeight(300)}`);
        return;
      }
      const existing = state.weights.find((item) => item.date === key);
      if (existing) existing.value = Math.round(weightValue * 10) / 10;
      else state.weights.push({ date: key, value: Math.round(weightValue * 10) / 10 });
      state.weights.sort((a, b) => a.date.localeCompare(b.date));
      syncProfileWeightFromRecords();
      refreshAfterCalendarWrite('体重已补记');
    } else if (type === 'water') {
      // 达标以总毫升判断（含按容量记录的 waterMl），不再只看布尔杯数组
      if (waterMetOn(key)) {
        showToast('当天饮水已达标');
        return;
      }
      const targetCups = waterGoalForDate(key).cupTarget;
      const cups = Array.isArray(state.water[key]) ? [...state.water[key]] : [];
      while (cups.length < targetCups) cups.push(false);
      const empty = cups.findIndex((value) => !value);
      if (empty < 0) cups.push(true);
      else cups[empty] = true;
      state.water[key] = cups;
      refreshAfterCalendarWrite('已补 1 杯水');
    }
  }

  function initCalendarPage() {
    calendarCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    calendarSelectedDate = dateKey();
    renderRecordCalendar();
    $('#calendarPrev').addEventListener('click', () => {
      calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() - 1, 1);
      renderRecordCalendar();
    });
    $('#calendarNext').addEventListener('click', () => {
      calendarCursor = new Date(calendarCursor.getFullYear(), calendarCursor.getMonth() + 1, 1);
      renderRecordCalendar();
    });
    $('#calendarToday').addEventListener('click', () => {
      calendarCursor = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
      calendarSelectedDate = dateKey();
      renderRecordCalendar();
    });
    $('#calendarGrid').addEventListener('click', (event) => {
      const button = event.target.closest('[data-cal-date]');
      if (!button || button.disabled) return;
      calendarSelectedDate = button.dataset.calDate;
      calendarFormType = '';
      renderRecordCalendar();
    });
    $('#calendarDayRecords').addEventListener('click', (event) => {
      const button = event.target.closest('[data-cal-delete]');
      if (!button) return;
      deleteCalendarRecord(button.dataset.calDelete, button.dataset.calId || '');
    });
    $('.calendar-actions').addEventListener('click', (event) => {
      const button = event.target.closest('[data-cal-form]');
      if (!button) return;
      calendarFormType = button.dataset.calForm;
      renderCalendarForm();
    });
    $('#calendarForm').addEventListener('click', (event) => {
      const servingsButton = event.target.closest('[data-cal-servings]');
      if (servingsButton) {
        const input = $('#calServings');
        if (input) {
          input.value = servingsButton.dataset.calServings;
          updateCalendarMealPreview();
        }
        return;
      }
      const foodOption = event.target.closest('[data-cal-food]');
      if (foodOption) {
        selectCalendarFood(foodOption.dataset.calFood);
        return;
      }
      const foodClear = event.target.closest('[data-cal-food-clear]');
      if (foodClear) {
        reselectCalendarFood();
        return;
      }
      const customToggle = event.target.closest('[data-cal-custom-toggle]');
      if (customToggle) {
        toggleCalendarMealCustom();
        return;
      }
      const intensityButton = event.target.closest('[data-cal-intensity]');
      if (intensityButton) {
        calendarExerciseIntensity = intensityButton.dataset.calIntensity;
        renderCalendarExerciseDetail();
        return;
      }
      const paceButton = event.target.closest('[data-cal-pace]');
      if (paceButton) {
        calendarExercisePace = paceButton.dataset.calPace;
        renderCalendarExerciseDetail();
        return;
      }
      const button = event.target.closest('[data-cal-submit]');
      if (button) writeCalendarRecord(button.dataset.calSubmit);
    });
    $('#calendarForm').addEventListener('input', (event) => {
      if (event.target.id === 'calFoodSearch') {
        renderCalendarFoodResults();
        return;
      }
      if (['calServings', 'calCustomKcal', 'calCustomProtein'].includes(event.target.id)) {
        updateCalendarMealPreview();
      } else if (event.target.id === 'calMinutes') {
        updateCalendarExercisePreview();
      }
    });
    $('#calendarForm').addEventListener('change', (event) => {
      if (event.target.id === 'calExercise') {
        calendarExerciseName = event.target.value;
        const exercise = findExerciseOption(calendarExerciseName);
        if (exercise && exercise.custom) {
          calendarExerciseIntensity = exercise.defaultIntensity || 'normal';
          const minutesInput = $('#calMinutes');
          if (minutesInput && exercise.defaultMinutes) minutesInput.value = String(exercise.defaultMinutes);
        }
        renderCalendarExerciseDetail();
      }
    });
  }

  /* ------------------------------------------------------------------------
     初始化
     ------------------------------------------------------------------------ */

  function init() {
    if (page !== 'setup' && isSetupRequired()) {
      window.location.replace('setup.html');
      return;
    }

    if (page !== 'setup') {
      syncProfileWeightFromRecords();
      syncMaintenanceTarget();
    }
    document.body.classList.add('js-anim');
    initHeader();
    if (page !== 'setup') initQuickPanel();
    if (page !== 'setup') initDemoBanner();
    initReveal();

    const initializers = {
      home: initHomePage,
      calculator: initCalculatorPage,
      activity: initActivityPage,
      training: initTrainingPage,
      weight: initWeightPageV2,
      weekly: initWeeklyPage,
      my: initMyPage,
      calendar: initCalendarPage,
      diet: initDietPage,
      setup: initSetupPage
    };

    if (initializers[page]) initializers[page]();
    if (page !== 'setup') startReminderScheduler();

    if (page === 'home' && sessionStorage.getItem('leanfit:demo-cleared')) {
      sessionStorage.removeItem('leanfit:demo-cleared');
      setTimeout(() => showToast('示例数据已清除，开始记录你的真实数据'), 500);
    }
    saveState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();