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

  const DEFICITS = {
    gentle: 250,
    standard: 500,
    aggressive: 750
  };

  const MIN_CALORIES = {
    female: 1200,
    male: 1500
  };

  // 食物库：kcal / protein / carbs / fat 均为该基准份量的数值（宏量单位 g），
  // 满足 |4×protein + 4×carbs + 9×fat − kcal| ≤ kcal × 15% 的自洽校验。
  const FOODS = [
    { name: '鸡胸肉', emoji: '🍗', kcal: 165, portion: '100g', tag: '蛋白质', protein: 31, carbs: 0, fat: 3.6 },
    { name: '水煮蛋', emoji: '🥚', kcal: 78, portion: '1 个', tag: '蛋白质', protein: 6.3, carbs: 0.6, fat: 5.3 },
    { name: '三文鱼', emoji: '🐟', kcal: 208, portion: '100g', tag: '蛋白质', protein: 20, carbs: 0, fat: 13 },
    { name: '虾仁', emoji: '🍤', kcal: 99, portion: '100g', tag: '蛋白质', protein: 20.3, carbs: 0.2, fat: 1.3 },
    { name: '无糖酸奶', emoji: '🥛', kcal: 86, portion: '150g', tag: '蛋白质', protein: 5.4, carbs: 7.2, fat: 3.6 },
    { name: '豆腐', emoji: '🍲', kcal: 84, portion: '100g', tag: '蛋白质', protein: 8.1, carbs: 1.9, fat: 4.8 },
    { name: '牛里脊', emoji: '🥩', kcal: 107, portion: '100g', tag: '蛋白质', protein: 22, carbs: 0, fat: 2.4 },
    { name: '瘦猪里脊', emoji: '🍖', kcal: 143, portion: '100g', tag: '蛋白质', protein: 21, carbs: 0, fat: 5.7 },
    { name: '鸡腿肉', emoji: '🍗', kcal: 181, portion: '100g', tag: '蛋白质', protein: 26, carbs: 0, fat: 8.5 },
    { name: '鳕鱼', emoji: '🐠', kcal: 88, portion: '100g', tag: '蛋白质', protein: 19, carbs: 0, fat: 1 },
    { name: '金枪鱼罐头', emoji: '🥫', kcal: 116, portion: '100g', tag: '蛋白质', protein: 25, carbs: 0, fat: 1 },
    { name: '火鸡胸', emoji: '🦃', kcal: 114, portion: '100g', tag: '蛋白质', protein: 24, carbs: 0, fat: 1.7 },
    { name: '蛋白粉', emoji: '🥤', kcal: 120, portion: '30g', tag: '蛋白质', protein: 24, carbs: 1.5, fat: 1.2 },
    { name: '毛豆', emoji: '🫛', kcal: 131, portion: '100g', tag: '蛋白质', protein: 11, carbs: 9, fat: 5.2 },
    { name: '鹰嘴豆', emoji: '🫘', kcal: 164, portion: '100g', tag: '蛋白质', protein: 9, carbs: 27, fat: 2.6 },
    { name: '低脂奶酪', emoji: '🧀', kcal: 72, portion: '30g', tag: '蛋白质', protein: 7, carbs: 1, fat: 4.2 },
    { name: '燕麦片', emoji: '🥣', kcal: 150, portion: '40g', tag: '碳水', protein: 5.4, carbs: 26, fat: 3 },
    { name: '糙米饭', emoji: '🍚', kcal: 116, portion: '100g', tag: '碳水', protein: 2.6, carbs: 24, fat: 0.9 },
    { name: '全麦面包', emoji: '🍞', kcal: 246, portion: '2 片', tag: '碳水', protein: 12, carbs: 41, fat: 3.5 },
    { name: '红薯', emoji: '🍠', kcal: 86, portion: '100g', tag: '碳水', protein: 1.6, carbs: 20.1, fat: 0.1 },
    { name: '玉米', emoji: '🌽', kcal: 112, portion: '1 根', tag: '碳水', protein: 3.9, carbs: 22, fat: 1.5 },
    { name: '意面', emoji: '🍝', kcal: 158, portion: '100g', tag: '碳水', protein: 6, carbs: 30, fat: 1.1 },
    { name: '藜麦', emoji: '🌾', kcal: 120, portion: '100g', tag: '碳水', protein: 4.4, carbs: 21.3, fat: 1.9 },
    { name: '荞麦面', emoji: '🍜', kcal: 99, portion: '100g', tag: '碳水', protein: 5.1, carbs: 21, fat: 0.5 },
    { name: '土豆', emoji: '🥔', kcal: 77, portion: '100g', tag: '碳水', protein: 2, carbs: 17, fat: 0.1 },
    { name: '紫薯', emoji: '🍠', kcal: 82, portion: '100g', tag: '碳水', protein: 1.3, carbs: 17.7, fat: 0.2 },
    { name: '全麦卷饼', emoji: '🌯', kcal: 130, portion: '1 张', tag: '碳水', protein: 4.5, carbs: 20, fat: 3.5 },
    { name: '米粉', emoji: '🍜', kcal: 109, portion: '100g', tag: '碳水', protein: 1.5, carbs: 24.5, fat: 0.2 },
    { name: '贝贝南瓜', emoji: '🎃', kcal: 91, portion: '100g', tag: '碳水', protein: 1.9, carbs: 19.6, fat: 0.4 },
    { name: '杂粮饭', emoji: '🍚', kcal: 118, portion: '100g', tag: '碳水', protein: 3, carbs: 24, fat: 1, alias: '米饭' },
    { name: '西兰花', emoji: '🥦', kcal: 34, portion: '100g', tag: '蔬菜', protein: 2.8, carbs: 5, fat: 0.4 },
    { name: '生菜沙拉', emoji: '🥬', kcal: 52, portion: '1 份', tag: '蔬菜', protein: 1.5, carbs: 6, fat: 2.2 },
    { name: '番茄', emoji: '🍅', kcal: 18, portion: '100g', tag: '蔬菜', protein: 0.9, carbs: 3.5, fat: 0.2 },
    { name: '菠菜', emoji: '🥬', kcal: 23, portion: '100g', tag: '蔬菜', protein: 2.9, carbs: 1.4, fat: 0.4 },
    { name: '胡萝卜', emoji: '🥕', kcal: 41, portion: '100g', tag: '蔬菜', protein: 0.9, carbs: 9.6, fat: 0.2 },
    { name: '黄瓜', emoji: '🥒', kcal: 15, portion: '100g', tag: '蔬菜', protein: 0.7, carbs: 2.6, fat: 0.1 },
    { name: '蘑菇', emoji: '🍄', kcal: 22, portion: '100g', tag: '蔬菜', protein: 3.1, carbs: 1, fat: 0.3 },
    { name: '芦笋', emoji: '🌱', kcal: 20, portion: '100g', tag: '蔬菜', protein: 2.2, carbs: 2, fat: 0.1 },
    { name: '青椒', emoji: '🫑', kcal: 20, portion: '100g', tag: '蔬菜', protein: 0.9, carbs: 3.8, fat: 0.2 },
    { name: '南瓜', emoji: '🎃', kcal: 26, portion: '100g', tag: '蔬菜', protein: 1, carbs: 5.2, fat: 0.1 },
    { name: '紫甘蓝', emoji: '🥬', kcal: 31, portion: '100g', tag: '蔬菜', protein: 1.4, carbs: 6.6, fat: 0.2 },
    { name: '豆芽', emoji: '🌱', kcal: 30, portion: '100g', tag: '蔬菜', protein: 2.1, carbs: 4.5, fat: 0.2 },
    { name: '香蕉', emoji: '🍌', kcal: 93, portion: '1 根', tag: '水果', protein: 1.2, carbs: 21, fat: 0.4 },
    { name: '苹果', emoji: '🍎', kcal: 53, portion: '100g', tag: '水果', protein: 0.3, carbs: 14, fat: 0.2 },
    { name: '蓝莓', emoji: '🫐', kcal: 57, portion: '100g', tag: '水果', protein: 0.7, carbs: 14.5, fat: 0.3 },
    { name: '橙子', emoji: '🍊', kcal: 62, portion: '1 个', tag: '水果', protein: 1.2, carbs: 13.8, fat: 0.2 },
    { name: '猕猴桃', emoji: '🥝', kcal: 42, portion: '1 个', tag: '水果', protein: 0.8, carbs: 9.6, fat: 0.4 },
    { name: '草莓', emoji: '🍓', kcal: 32, portion: '100g', tag: '水果', protein: 0.7, carbs: 7.7, fat: 0.3 },
    { name: '葡萄', emoji: '🍇', kcal: 69, portion: '100g', tag: '水果', protein: 0.7, carbs: 18.1, fat: 0.2 },
    { name: '西瓜', emoji: '🍉', kcal: 30, portion: '100g', tag: '水果', protein: 0.6, carbs: 7, fat: 0.2 },
    { name: '梨', emoji: '🍐', kcal: 101, portion: '1 个', tag: '水果', protein: 0.6, carbs: 24, fat: 0.3 },
    { name: '火龙果', emoji: '🍈', kcal: 60, portion: '100g', tag: '水果', protein: 1.1, carbs: 13.3, fat: 0.4 },
    { name: '芒果', emoji: '🥭', kcal: 60, portion: '100g', tag: '水果', protein: 0.8, carbs: 15, fat: 0.4 },
    { name: '樱桃', emoji: '🍒', kcal: 63, portion: '100g', tag: '水果', protein: 1.1, carbs: 16, fat: 0.2 },
    { name: '牛油果', emoji: '🥑', kcal: 160, portion: '100g', tag: '脂肪', protein: 2, carbs: 8.5, fat: 14.7 },
    { name: '杏仁', emoji: '🥜', kcal: 164, portion: '28g', tag: '脂肪', protein: 6, carbs: 6.1, fat: 14.3 },
    { name: '核桃', emoji: '🌰', kcal: 185, portion: '28g', tag: '脂肪', protein: 4.3, carbs: 3.9, fat: 18.5 },
    { name: '花生酱', emoji: '🥜', kcal: 94, portion: '1 勺', tag: '脂肪', protein: 3.7, carbs: 3.2, fat: 8 },
    { name: '橄榄油', emoji: '🫒', kcal: 119, portion: '1 勺', tag: '脂肪', protein: 0, carbs: 0, fat: 13.2 },
    { name: '亚麻籽', emoji: '🌾', kcal: 53, portion: '10g', tag: '脂肪', protein: 1.8, carbs: 2.9, fat: 4.2 },
    { name: '腰果', emoji: '🌰', kcal: 157, portion: '28g', tag: '脂肪', protein: 5.2, carbs: 8.6, fat: 12.4 },
    { name: '黑芝麻', emoji: '🌰', kcal: 56, portion: '10g', tag: '脂肪', protein: 1.9, carbs: 2.4, fat: 4.6 },
    { name: '黑咖啡', emoji: '☕', kcal: 5, portion: '1 杯', tag: '饮品', protein: 0.5, carbs: 0.5, fat: 0.1 },
    { name: '牛奶', emoji: '🥛', kcal: 134, portion: '250ml', tag: '蛋白质', protein: 8, carbs: 12, fat: 5 },
    { name: '无糖豆浆', emoji: '🥛', kcal: 40, portion: '250ml', tag: '饮品', protein: 3.5, carbs: 1.5, fat: 1.9 },
    { name: '绿茶', emoji: '🍵', kcal: 0, portion: '1 杯', tag: '饮品', protein: 0, carbs: 0, fat: 0 },
    { name: '零度可乐', emoji: '🥤', kcal: 0, portion: '1 罐', tag: '饮品', protein: 0, carbs: 0, fat: 0 },
    { name: '蛋白奶昔', emoji: '🥛', kcal: 160, portion: '1 杯', tag: '饮品', protein: 20, carbs: 10, fat: 3.5 },
    { name: '椰子水', emoji: '🥥', kcal: 45, portion: '250ml', tag: '饮品', protein: 1.7, carbs: 8.9, fat: 0.5 },
    // —— 中式主食 ——
    { name: '白米饭', emoji: '🍚', kcal: 116, portion: '100g', tag: '碳水', protein: 2.6, carbs: 25.9, fat: 0.3 },
    { name: '馒头', emoji: '🍞', kcal: 223, portion: '100g', tag: '碳水', protein: 7, carbs: 47, fat: 1.1 },
    { name: '花卷', emoji: '🥐', kcal: 217, portion: '100g', tag: '碳水', protein: 6.6, carbs: 45.6, fat: 1 },
    { name: '面条', emoji: '🍜', kcal: 110, portion: '100g', tag: '碳水', protein: 3.9, carbs: 22.8, fat: 0.4 },
    { name: '白粥', emoji: '🥣', kcal: 46, portion: '100g', tag: '碳水', protein: 1.1, carbs: 9.9, fat: 0.3 },
    { name: '饺子', emoji: '🥟', kcal: 450, portion: '1 份', tag: '碳水', protein: 16, carbs: 56, fat: 17 },
    { name: '肉包子', emoji: '🥟', kcal: 230, portion: '1 个', tag: '碳水', protein: 8, carbs: 30, fat: 8.5 },
    { name: '油条', emoji: '🥖', kcal: 388, portion: '100g', tag: '碳水', protein: 6.9, carbs: 51, fat: 17.6 },
    { name: '蛋炒饭', emoji: '🍚', kcal: 520, portion: '1 份', tag: '碳水', protein: 13, carbs: 65, fat: 21 },
    // —— 家常菜 ——
    { name: '番茄炒蛋', emoji: '🍅', kcal: 240, portion: '200g', tag: '家常菜', protein: 9, carbs: 12, fat: 16.5 },
    { name: '红烧肉', emoji: '🍖', kcal: 460, portion: '150g', tag: '家常菜', protein: 12, carbs: 10, fat: 41 },
    { name: '麻婆豆腐', emoji: '🌶️', kcal: 220, portion: '200g', tag: '家常菜', protein: 12, carbs: 9, fat: 14.5 },
    { name: '宫保鸡丁', emoji: '🥜', kcal: 340, portion: '220g', tag: '家常菜', protein: 22, carbs: 15, fat: 19.5 },
    { name: '鱼香肉丝', emoji: '🥕', kcal: 250, portion: '200g', tag: '家常菜', protein: 12, carbs: 20, fat: 12.5 },
    { name: '清炒时蔬', emoji: '🥬', kcal: 90, portion: '200g', tag: '家常菜', protein: 3, carbs: 7, fat: 5.5 },
    { name: '可乐鸡翅', emoji: '🍗', kcal: 350, portion: '200g', tag: '家常菜', protein: 20, carbs: 18, fat: 20 },
    { name: '酸辣土豆丝', emoji: '🥔', kcal: 180, portion: '180g', tag: '家常菜', protein: 3.5, carbs: 26, fat: 7 },
    { name: '青椒肉丝', emoji: '🫑', kcal: 240, portion: '200g', tag: '家常菜', protein: 12, carbs: 10, fat: 16 },
    { name: '红烧茄子', emoji: '🍆', kcal: 280, portion: '200g', tag: '家常菜', protein: 5, carbs: 22, fat: 18 },
    { name: '回锅肉', emoji: '🥓', kcal: 430, portion: '180g', tag: '家常菜', protein: 14, carbs: 10, fat: 35 },
    { name: '木须肉', emoji: '🥚', kcal: 280, portion: '220g', tag: '家常菜', protein: 14, carbs: 14, fat: 17 },
    { name: '干煸豆角', emoji: '🫛', kcal: 250, portion: '180g', tag: '家常菜', protein: 6, carbs: 16, fat: 17 },
    // —— 外卖 / 快餐 ——
    { name: '黄焖鸡', emoji: '🍗', kcal: 650, portion: '1 份', tag: '外卖', protein: 35, carbs: 25, fat: 42 },
    { name: '螺蛳粉', emoji: '🍜', kcal: 640, portion: '1 碗', tag: '外卖', protein: 18, carbs: 92, fat: 21 },
    { name: '麻辣烫', emoji: '🍲', kcal: 600, portion: '1 份', tag: '外卖', protein: 25, carbs: 55, fat: 27 },
    { name: '汉堡', emoji: '🍔', kcal: 550, portion: '1 个', tag: '外卖', protein: 25, carbs: 45, fat: 28 },
    { name: '炸鸡', emoji: '🍗', kcal: 350, portion: '1 份', tag: '外卖', protein: 21, carbs: 15, fat: 22.5 },
    { name: '披萨', emoji: '🍕', kcal: 900, portion: '1 份', tag: '外卖', protein: 38, carbs: 98, fat: 38 },
    { name: '酸菜鱼', emoji: '🐟', kcal: 480, portion: '1 份', tag: '外卖', protein: 30, carbs: 18, fat: 30 },
    { name: '兰州拉面', emoji: '🍜', kcal: 550, portion: '1 碗', tag: '外卖', protein: 24, carbs: 75, fat: 15 },
    { name: '猪脚饭', emoji: '🥡', kcal: 750, portion: '1 份', tag: '外卖', protein: 28, carbs: 90, fat: 30 },
    { name: '煎饼果子', emoji: '🌯', kcal: 540, portion: '1 份', tag: '外卖', protein: 15, carbs: 65, fat: 23 },
    { name: '牛肉面', emoji: '🥣', kcal: 600, portion: '1 碗', tag: '外卖', protein: 28, carbs: 80, fat: 17 },
    // —— 饮品 / 零食 ——
    { name: '全糖奶茶', emoji: '🧋', kcal: 340, portion: '1 杯', tag: '饮品', protein: 4, carbs: 55, fat: 10 },
    { name: '少糖奶茶', emoji: '🧋', kcal: 220, portion: '1 杯', tag: '饮品', protein: 4, carbs: 36, fat: 6.5 },
    { name: '拿铁', emoji: '☕', kcal: 180, portion: '1 杯', tag: '饮品', protein: 10, carbs: 15, fat: 8 },
    { name: '美式咖啡', emoji: '☕', kcal: 5, portion: '1 杯', tag: '饮品', protein: 0.5, carbs: 0.5, fat: 0.1 },
    { name: '啤酒', emoji: '🍺', kcal: 60, portion: '1 瓶', tag: '饮品', protein: 1.6, carbs: 14, fat: 0 },
    { name: '薯片', emoji: '🍟', kcal: 548, portion: '100g', tag: '零食', protein: 6, carbs: 53, fat: 34 },
    { name: '夹心饼干', emoji: '🍪', kcal: 480, portion: '100g', tag: '零食', protein: 6, carbs: 68, fat: 20 },
    { name: '奶油蛋糕', emoji: '🍰', kcal: 320, portion: '1 份', tag: '零食', protein: 6, carbs: 40, fat: 15 },
    { name: '巧克力', emoji: '🍫', kcal: 546, portion: '100g', tag: '零食', protein: 6.5, carbs: 58, fat: 31 },
    { name: '冰淇淋', emoji: '🍦', kcal: 207, portion: '1 份', tag: '零食', protein: 3.5, carbs: 26, fat: 9.5 },
    { name: '炒瓜子', emoji: '🌰', kcal: 570, portion: '100g', tag: '零食', protein: 20, carbs: 14, fat: 49 }
  ];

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
  let activityTab = 'cardio';
  let activityPeriod = 'week';
  let exerciseCategoryFilter = '全部';
  let selectedIntensity = 'normal';
  let selectedPace = '6';
  let editingExerciseId = null;
  let selectedTrainingLevel = 'standard';
  let restTimer = { total: 90, remaining: 90, endsAt: 0, label: '组间休息', running: false };
  let restTimerLoop = null;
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

  function normalizeSettings(raw) {
    const source = raw && typeof raw === 'object' ? raw : {};
    const units = source.units && typeof source.units === 'object' ? source.units : {};
    const refundRateRaw = Number(source.refundRate);
    return {
      refundRate: Number.isFinite(refundRateRaw) ? clamp(refundRateRaw, 0, 1) : 0.5,
      trainingLevel: ['beginner', 'standard', 'full'].includes(source.trainingLevel)
        ? source.trainingLevel
        : 'standard',
      units: {
        weight: units.weight === 'lb' ? 'lb' : 'kg',
        length: units.length === 'ft' ? 'ft' : 'cm'
      },
      waterTargetMl: clamp(Number(source.waterTargetMl) || 2000, 500, 8000),
      cupMl: clamp(Number(source.cupMl) || 250, 100, 1000),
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
    const isMaintain = profile.goalType === 'maintain';
    const deficit = isMaintain ? 0 : (DEFICITS[profile.intensity] || 500);
    const floor = safeTargetFloor(profile, bmr);
    const rawTarget = Math.round((tdee - deficit) / 10) * 10;
    const target = Math.max(floor, rawTarget);
    // 缺口被安全下限压缩：真实缺口小于预设缺口，展示与周减重都按实际缺口算。
    const floorCapped = target > rawTarget;
    // 极端情况：按安全下限吃已高于每日总消耗（维持都吃不够）。
    const floorAboveTdee = floor > tdee;
    // 健身频率越高，蛋白质越高、脂肪占比越低；有体脂率时按瘦体重计算蛋白质。
    const trainingKey = TRAINING_FACTORS[profile.training] ? profile.training : 'low';
    const training = TRAINING_FACTORS[trainingKey];
    const protein = Math.round((lbm || weight) * (lbm ? training.proteinLbm : training.protein));
    const fat = Math.round((target * training.fat) / 9);
    const carbs = Math.max(0, Math.round((target - protein * 4 - fat * 9) / 4));
    const weeklyLoss = Math.max(0, ((tdee - target) * 7) / 7700);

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
      goalType: isMaintain ? 'maintain' : 'cut',
      weight,
      weeklyLoss,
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
      favoriteFoods: [],
      foodUsage: {},
      tipIndex: 0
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
      meals: {
        [today]: [
          { id: 'demo-b1', name: '燕麦片', emoji: '🥣', kcal: 150, portion: '40g', mealType: 'breakfast', time: '08:10', protein: 5 },
          { id: 'demo-b2', name: '水煮蛋', emoji: '🥚', kcal: 78, portion: '1 个', mealType: 'breakfast', time: '08:15', protein: 6 },
          { id: 'demo-l1', name: '鸡胸肉', emoji: '🍗', kcal: 133, portion: '100g', mealType: 'lunch', time: '12:20', protein: 31 },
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
      favoriteFoods: ['鸡胸肉', '水煮蛋', '燕麦片'],
      foodUsage: createDemoFoodUsage(),
      tipIndex: 0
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
              favoriteFoods: normalizeFavoriteFoods(demo.favoriteFoods),
              foodUsage: normalizeFoodUsage(demo.foodUsage),
              tipIndex: Number.isFinite(demo.tipIndex) ? demo.tipIndex : 0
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
        favoriteFoods: normalizeFavoriteFoods(parsed.favoriteFoods),
        foodUsage: normalizeFoodUsage(parsed.foodUsage),
        tipIndex: Number.isFinite(parsed.tipIndex) ? parsed.tipIndex : 0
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

  function dailyBudget() {
    return (Number(state.target) || 0) + exerciseRefund();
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
    const budget = target + refund;
    const remain = budget - intake;
    const hasIntake = intake > 0;
    const maintaining = isMaintenanceActive();

    $('#budgetPill').textContent = target
      ? `${maintaining ? '维持预算' : '预算'} ${formatNumber(budget)} kcal`
      : '待设置';
    $('#budgetBreakdown').textContent = target
      ? maintaining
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

    const metrics = state.profile ? computeMetrics(state.profile) : null;
    const protein = totalProtein();
    const proteinGoal = metrics ? metrics.protein : 0;
    $('#homeProtein').textContent = String(protein);
    $('#homeProteinGoal').textContent = proteinGoal ? String(proteinGoal) : '—';
    $('#homeProteinBar').style.width = proteinGoal
      ? `${Math.min(100, (protein / proteinGoal) * 100)}%`
      : '0%';

    const cups = todayWater().filter(Boolean).length;
    const water = waterSetting();
    $('#homeWater').textContent = formatNumber(cups * water.cupMl);
    if ($('#homeWaterGoal')) $('#homeWaterGoal').textContent = formatNumber(water.targetMl);
    $('#homeWaterBar').style.width = `${Math.min(100, (cups / water.cupTarget) * 100)}%`;
    $('#homeWaterAdd').disabled = !target;
    $('#homeWaterRemove').disabled = cups <= 0;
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
    const cups = todayWater().filter(Boolean).length;

    if (!intake) {
      todos.push({ text: '记录第一餐', hint: '今天还没记录饮食', href: 'diet.html' });
    } else if (metrics && protein < metrics.protein) {
      todos.push({
        text: `蛋白质还差 ${Math.round(metrics.protein - protein)} g`,
        hint: '补一份鱼、鸡胸肉或豆制品',
        href: 'diet.html?filter=蛋白质'
      });
    }

    const waterTargetCups = waterSetting().cupTarget;
    if (cups < waterTargetCups) {
      todos.push({ text: `喝水还差 ${waterTargetCups - cups} 杯`, hint: '点一下记一杯', action: 'water' });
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
      const over = target > 0 && day.kcal > target;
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
    for (let offset = 6; offset >= 0; offset -= 1) {
      const key = dateKey(addDays(new Date(), -offset));
      const hasTraining = (Array.isArray(state.exercises[key]) && state.exercises[key].length > 0)
        || Boolean(state.workouts[key] && Object.values(state.workouts[key]).some(Boolean));
      if (hasTraining) trainingDays += 1;
      const water = Array.isArray(state.water[key]) ? state.water[key].filter(Boolean).length : 0;
      if (water >= waterSetting().cupTarget) waterDays += 1;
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

  function addHomeWater() {
    if (guardDemoWrite()) return;
    const cups = todayWater();
    const index = cups.findIndex((active) => !active);
    if (index < 0) cups.push(true);
    else cups[index] = true;
    state.water[dateKey()] = cups;
    saveState();
    renderHomeStatus();
    renderHomeBudget();
    renderHomeTodos();
    renderHomeWeek();
    showToast('已记录 1 杯水');
  }

  function removeHomeWater() {
    if (guardDemoWrite()) return;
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
    renderHomeStatus();
    renderHomeBudget();
    renderHomeTodos();
    renderHomeWeek();
    showToast('已撤销 1 杯水');
  }

  function initHomePage() {
    renderHomeStatus();
    renderHomeBudget();
    renderHomeTodos();
    renderHomeWeek();
    renderHomeTipContextual();
    renderHomeReportBanner();

    $('#homeWaterAdd').addEventListener('click', addHomeWater);
    $('#homeWaterRemove').addEventListener('click', removeHomeWater);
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

  function renderCalcResult(metrics) {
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
      noteEl.textContent = `已按「${TRAINING_LABELS[metrics.training] || TRAINING_LABELS.low}」健身频率调整`;
    }

    const maintain = metrics.goalType === 'maintain';
    const desc = $('#resultDesc');
    if (desc) {
      if (maintain) {
        desc.innerHTML = '维持模式：每日目标按总消耗设定。';
      } else if (metrics.floorCapped) {
        const gap = Math.max(0, metrics.tdee - metrics.target);
        desc.innerHTML = `目标热量已按安全下限设定为 <b>${formatNumber(metrics.target)} kcal</b>，`
          + `实际每日缺口 ${formatNumber(gap)} kcal，预计每周减重约 <b>${formatWeightValue(metrics.weeklyLoss, 2)}</b> ${weightUnit()}。`;
      } else {
        const goal = Number(state.goalWeight);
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
    if (intensityField) intensityField.hidden = maintain;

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
    const preview = () => renderCalcResult(computeMetrics(readCalcForm()));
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
      state.goalWeight = finalGoal;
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

  function renderDiet() {
    const isToday = viewDate === dateKey();
    const intake = dayMacros(viewDate).kcal;
    const refund = refundForDate(viewDate);
    const target = (Number(state.target) || 0) + refund;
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
      budgetNote.textContent = isToday
        ? `今日预算 = 目标 ${formatNumber(Number(state.target) || 0)} + 运动回补 ${formatNumber(refund)}（${refundPercent()}%）`
        : `当日预算 = 目标 ${formatNumber(Number(state.target) || 0)} + 按当天运动回补计算 ${formatNumber(refund)}（${refundPercent()}%）`;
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
    const copyYesterdayBtnEl = $('#copyYesterdayBtn');
    if (copyYesterdayBtnEl) {
      copyYesterdayBtnEl.classList.toggle('is-disabled', !isToday);
      copyYesterdayBtnEl.setAttribute('aria-disabled', String(!isToday));
    }

    const list = $('#mealList');
    list.innerHTML = MEAL_TYPES.map((type) => {
      const items = meals.filter((meal) => inferMealType(meal) === type.key);
      const kcal = items.reduce((sum, meal) => sum + (Number(meal.kcal) || 0), 0);
      const protein = items.reduce((sum, meal) => sum + (Number(meal.protein) || 0), 0);
      const itemHtml = items
        .map(
          (meal) => `
          <li class="meal-item">
            <span class="meal-emoji">${escapeHtml(meal.emoji || '🍽️')}</span>
            <div class="meal-info">
              <strong>${escapeHtml(meal.name)}</strong>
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
          <button class="meal-copy-btn${isToday ? '' : ' is-disabled'}" type="button" data-copy-meal="${type.key}"${isToday ? '' : ' aria-disabled="true"'} aria-label="${isToday ? `复制最近一次${type.name}到今天` : `复制${type.name}（仅在查看今天时可用）`}">复制${type.name}</button>
        </div>
        ${itemHtml ? `<ul class="meal-items">${itemHtml}</ul>` : `<p class="meal-group-empty">还没记${type.name}，点右上「复制${type.name}」或从右边食物库点「+」</p>`}
      </section>`;
    }).join('');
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

  const QUICK_FILTERS = {
    all: { label: '全部' },
    often: { label: '常吃', empty: '多记几次，这里会出现你最常吃的食物' },
    recent: { label: '最近', empty: '多记几次，这里会出现你最近添加的食物' },
    favorite: { label: '收藏', empty: '点食物卡右上角的星标，把常吃的固定在这里' }
  };
  const QUICK_LIMIT = 8;

  // 每次添加食物库里的食物时记一次使用；计数封顶 999，撤销不回滚（记过就算）
  function recordFoodUsage(name) {
    if (!FOODS.some((food) => food.name === name)) return;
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
    if (!FOODS.some((food) => food.name === name)) return;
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

  // 快捷分组的候选集：先取分组（常吃按次数、最近按时间，各取前 8；
  // 收藏按收藏时间倒序且不截断），再由 renderFoodGrid 套搜索与分类 chip 过滤，三者取交集
  function foodQuickCandidates() {
    if (quickFilter === 'favorite') {
      // 数组顺序即收藏顺序，倒序后最新收藏排最前；食物下架/改名时"找不到就不显示"
      return normalizeFavoriteFoods(state.favoriteFoods)
        .slice()
        .reverse()
        .map((name) => FOODS.find((food) => food.name === name))
        .filter(Boolean);
    }
    if (quickFilter !== 'often' && quickFilter !== 'recent') return FOODS;
    const usage = normalizeFoodUsage(state.foodUsage);
    const used = FOODS.filter((food) => usage[food.name] && usage[food.name].count > 0);
    const byLastDesc = (a, b) => String(usage[b.name].last || '').localeCompare(String(usage[a.name].last || ''));
    if (quickFilter === 'recent') {
      return used.sort(byLastDesc).slice(0, QUICK_LIMIT);
    }
    return used
      .sort((a, b) => (usage[b.name].count - usage[a.name].count) || byLastDesc(a, b))
      .slice(0, QUICK_LIMIT);
  }

  function renderFoodGrid() {
    const term = searchTerm.trim().toLowerCase();
    const candidates = foodQuickCandidates();
    const items = candidates.filter((food) => {
      const matchFilter = activeFilter === 'all' || food.tag === activeFilter;
      const matchSearch = !term || food.name.toLowerCase().includes(term)
        || String(food.alias || '').toLowerCase().includes(term);
      return matchFilter && matchSearch;
    });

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
        return `
        <div class="food-item">
          <span class="food-emoji">${food.emoji}</span>
          <div class="food-info">
            <strong>${food.name}</strong>
            <small>${food.portion} · ${food.kcal} kcal</small>
          </div>
          <button class="food-fav${isFav ? ' active' : ''}" type="button" data-name="${food.name}"
            aria-pressed="${isFav}" aria-label="${isFav ? '取消收藏' : '收藏'} ${food.name}">${isFav ? '★' : '☆'}</button>
          <button class="food-add" type="button" data-name="${food.name}"
            aria-label="添加 ${food.name}">+</button>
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
      const syncGrams = () => {
        if (gramsInput && document.activeElement !== gramsInput) {
          gramsInput.value = Math.round(multiplier * baseGrams);
        }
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
          const grams = Number(gramsInput.value);
          if (!Number.isFinite(grams) || grams < 1 || grams > 3000) {
            okButton.disabled = true;
            return;
          }
          multiplier = grams / baseGrams;
          syncChips();
          syncPreview();
          okButton.disabled = false;
        });
      }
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
    // 写入当前查看的日期：今天正常记，历史日期即为补记
    const key = viewDate;
    const list = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const type = MEAL_TYPES.find((mealType) => mealType.key === selectedMealType) || MEAL_TYPES[0];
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
      time: `${pad(now.getHours())}:${pad(now.getMinutes())}`
    });
    state.meals[key] = list;
    recordFoodUsage(item.name);
    saveState();
    renderDiet();
    const dayPrefix = key === dateKey() ? '' : `${shortDateLabel(key)} `;
    showToast(`已添加到${dayPrefix}${type.name}「${item.name}」`, {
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

  // 批量复制：把 sourceKey 那天的记录（mealTypeKey 非空时只复制该餐次）追加到今天，返回写入的 id 数组。
  // 只保留既有字段并生成新 id / time；缺 carbs/fat 的旧记录按 0 复制，不产生 NaN。
  // 批量复用不写 foodUsage——不算"用户主动选了某个食物"，避免污染常吃排序。
  function copyMealsFrom(sourceKey, mealTypeKey = null) {
    if (guardDemoWrite()) return null;
    const source = mealsOnDate(sourceKey).filter((meal) => {
      return !mealTypeKey || inferMealType(meal) === mealTypeKey;
    });
    if (!source.length) return [];
    const key = dateKey();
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
    // 复制类操作固定写今天；正在看历史日期时提示不可用
    if (viewDate !== dateKey()) {
      showToast('复制仅在查看今天时可用');
      return;
    }
    const yesterday = dateKey(addDays(new Date(), -1));
    const items = mealsOnDate(yesterday);
    if (!items.length) {
      showToast('昨天没有记录可复制');
      return;
    }
    const kcal = items.reduce((sum, meal) => sum + (Number(meal.kcal) || 0), 0);
    const confirmed = await showConfirmDialog({
      title: '复制昨天的饮食？',
      message: `昨天有 ${items.length} 条记录，合计 ${formatNumber(kcal)} kcal，将全部复制到今天（追加，不覆盖）。`,
      confirmText: '复制'
    });
    if (!confirmed) return;
    const ids = copyMealsFrom(yesterday);
    if (!ids || !ids.length) return;
    showToast(`已复制 ${ids.length} 条记录到今天`, {
      actionText: '撤销',
      onAction: () => undoCopiedMeals(dateKey(), ids)
    });
  }

  // 「复制这一餐」：从昨天开始倒序找最近一次有该餐次记录的日子，最多回看 7 天
  async function copyMealType(typeKey) {
    const type = MEAL_TYPES.find((item) => item.key === typeKey);
    if (!type) return;
    if (guardDemoWrite()) return;
    // 复制类操作固定写今天；正在看历史日期时提示不可用
    if (viewDate !== dateKey()) {
      showToast('复制仅在查看今天时可用');
      return;
    }
    let source = null;
    for (let i = 1; i <= 7; i += 1) {
      const key = dateKey(addDays(new Date(), -i));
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
    const confirmed = await showConfirmDialog({
      title: `复制${shortDateLabel(source.key)}的${type.name}？`,
      message: `${shortDateLabel(source.key)}的${type.name}有 ${source.items.length} 条记录，合计 ${formatNumber(kcal)} kcal，将复制到今天${type.name}（追加，不覆盖）。`,
      confirmText: '复制'
    });
    if (!confirmed) return;
    const ids = copyMealsFrom(source.key, typeKey);
    if (!ids || !ids.length) return;
    showToast(`已复制 ${ids.length} 条${type.name}记录到今天`, {
      actionText: '撤销',
      onAction: () => undoCopiedMeals(dateKey(), ids)
    });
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
      const button = event.target.closest('.food-add');
      if (!button) return;
      const food = FOODS.find((item) => item.name === button.dataset.name);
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
      const food = FOODS.find((item) => item.name === button.dataset.name);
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
      if (!button) return;
      removeMeal(button.dataset.id);
    });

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

    const addCustom = () => {
      const name = $('#customName').value.trim();
      const kcal = Number($('#customKcal').value);
      if (!name) {
        showToast('请输入食物名称');
        return;
      }
      if (!Number.isFinite(kcal) || kcal <= 0 || kcal > 2000) {
        showToast('请输入 1 - 2000 之间的热量');
        return;
      }
      addMeal({ name, emoji: '🍽️', kcal, portion: '自定义' });
      $('#customName').value = '';
      $('#customKcal').value = '';
    };
    $('#customAddBtn').addEventListener('click', addCustom);
    ['#customName', '#customKcal'].forEach((selector) => {
      $(selector).addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          addCustom();
        }
      });
    });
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

  function addExercise() {
    if (guardDemoWrite()) return;
    const exercise = EXERCISES.find((item) => item.name === selectedExercise);
    if (!exercise) return;
    const minutes = Math.round(Number($('#exerciseMinutes').value));
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 600) {
      showToast('请输入 1 - 600 分钟的运动时长');
      return;
    }
    const key = dateKey();
    const list = Array.isArray(state.exercises[key]) ? state.exercises[key] : [];
    const now = new Date();
    list.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: exercise.name,
      emoji: exercise.emoji,
      met: exercise.met,
      minutes,
      kcal: exerciseCalories(exercise.met, minutes),
      time: `${pad(now.getHours())}:${pad(now.getMinutes())}`
    });
    state.exercises[key] = list;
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

  function openOverlayDialog(innerHtml, dialogClass = '') {
    const overlay = document.createElement('div');
    overlay.className = 'confirm-overlay';
    overlay.innerHTML = `<div class="confirm-dialog ${dialogClass}" role="dialog" aria-modal="true">
      ${innerHtml}
    </div>`;
    document.body.appendChild(overlay);
    document.body.classList.add('modal-open');

    const close = () => {
      overlay.classList.remove('show');
      document.removeEventListener('keydown', onKeyDown);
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
      return params.get('tab') === 'strength' ? 'strength' : 'cardio';
    } catch (error) {
      return 'cardio';
    }
  }

  function setActivityTab(tab, updateUrl = true) {
    activityTab = tab === 'strength' ? 'strength' : 'cardio';
    $$('.activity-tab').forEach((button) => {
      const active = button.dataset.tab === activityTab;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });
    const cardioPanel = $('#cardioPanel');
    const strengthPanel = $('#strengthPanel');
    if (cardioPanel) cardioPanel.hidden = activityTab !== 'cardio';
    if (strengthPanel) strengthPanel.hidden = activityTab !== 'strength';
    if (activityTab === 'strength') renderStrengthPage();
    if (!updateUrl) return;
    try {
      const url = new URL(window.location.href);
      if (activityTab === 'strength') url.searchParams.set('tab', 'strength');
      else url.searchParams.delete('tab');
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

  function renderSteps() {
    const input = $('#stepsInput');
    const estimate = $('#stepsEstimate');
    if (!input || !estimate) return;
    const steps = todaySteps();
    input.value = steps ? String(steps) : '';
    const kcal = Math.round((steps / 8000) * 300);
    estimate.textContent = steps
      ? `约 ${formatNumber(kcal)} kcal 活动消耗 · 仅作参考，不计入运动消耗和预算回补`
      : '8,000 步 ≈ 300 kcal · 仅作参考，不计入运动消耗和预算回补';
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
      <div class="step-row">
        <label for="stepsInput">今日步数</label>
        <div class="step-input-wrap">
          <input id="stepsInput" type="number" min="0" max="150000" inputmode="numeric" placeholder="例如 8320">
          <button class="btn btn-ghost btn-sm" type="button" id="saveStepsBtn">记录</button>
        </div>
        <p id="stepsEstimate">8,000 步 ≈ 300 kcal · 仅作参考，不计入运动消耗和预算回补</p>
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
        ? `计入预算 ${formatNumber(kcal)} kcal（回补 ${refundPercent()}%）`
        : `回补按 ${refundPercent()}% 计入首页预算`;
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
    if ($('#activityDate')) $('#activityDate').textContent = todayLabel();
    if ($('#activityTotalPill')) $('#activityTotalPill').textContent = `累计 ${formatNumber(total)} kcal`;

    if (!list.length) {
      container.innerHTML = '';
      if ($('#emptyExercises')) $('#emptyExercises').classList.remove('hidden');
      return;
    }
    if ($('#emptyExercises')) $('#emptyExercises').classList.add('hidden');

    container.innerHTML = list.map((item) => {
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
            <small class="activity-credit">计入预算 ${formatNumber(item.kcal)} kcal（回补 ${refundPercent()}%）</small>
            ${auto ? `<small class="auto-note">${escapeHtml(item.detail || '由力量训练自动生成')} · 本次训练计入 ${formatNumber(item.kcal)} kcal · 可删除</small>` : ''}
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
    showToast(`已记录「${exercise.name}」${minutes} 分钟 · 计入预算 ${formatNumber(item.kcal)} kcal`);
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

  function todaySession() {
    const session = state.sessions && state.sessions[dateKey()];
    return session && typeof session === 'object' ? session : null;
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

  function syncWorkoutAutoExercise() {
    const date = dateKey();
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
    const day = state.substitutions && state.substitutions[dateKey()];
    return (day && day[key]) || '';
  }

  function setSubstitution(key, name) {
    state.substitutions = state.substitutions || {};
    const day = { ...(state.substitutions[dateKey()] || {}) };
    if (name) day[key] = name;
    else delete day[key];
    state.substitutions[dateKey()] = day;
    saveState();
    renderTrainingPlanV2();
    showToast(name ? `器械被占，改做「${name}」` : '已恢复原动作');
  }

  function openWorkoutEditorV2(key, action) {
    const existing = state.workouts[dateKey()] && state.workouts[dateKey()][key];
    const existingSets = workoutSetEntries(existing);
    const last = workoutLastForKey(key);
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

  function saveWorkoutV2(key, action) {
    const sets = workoutDraft.map((set) => {
      const reps = Math.round(Number(set.reps));
      const weight = workoutDraftUnit === '秒' || workoutDraftUnit === '米'
        ? 0
        : Math.max(0, displayToKg(Number(set.weight) || 0));
      const rpe = Math.round(Number(set.rpe) || 0);
      return {
        weight: Math.round(weight * 10) / 10,
        reps: Math.min(Math.max(reps, 0), 999),
        rpe: clamp(rpe, 0, 10)
      };
    }).filter((set) => set.reps >= 1);
    if (!sets.length) {
      showToast('请至少填写一组有效的重量或次数');
      return;
    }
    const beforePR = workoutPRForKey(key);
    const label = substitutionFor(key) || action.name;
    const log = { ...(state.workouts[dateKey()] || {}) };
    log[key] = {
      sets,
      unit: workoutDraftUnit,
      note: workoutDraftNote.trim().slice(0, 120),
      label,
      updatedAt: Date.now()
    };
    state.workouts[dateKey()] = log;
    saveState();
    const auto = syncWorkoutAutoExercise();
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

  function clearWorkoutV2(key) {
    const log = { ...(state.workouts[dateKey()] || {}) };
    delete log[key];
    state.workouts[dateKey()] = log;
    saveState();
    syncWorkoutAutoExercise();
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
    const plan = todayPlanInfo();
    const log = todayWorkouts();
    const entries = getTrainingActionEntries(selectedBodyPart, selectedTrainingLevel);
    const levelMeta = TRAINING_LEVELS[selectedTrainingLevel] || TRAINING_LEVELS.standard;
    const recommended = plan.parts.includes(selectedBodyPart);
    if ($('#planLabel')) $('#planLabel').textContent = `${part.name}训练`;
    if ($('#planMeta')) {
      $('#planMeta').textContent = `${entries.length} 个动作 · 建议 ${levelMeta.minutes} 分钟`;
    }
    const recPill = $('#trainingPlanPill');
    if (recPill) {
      recPill.textContent = recommended ? '今日计划' : '可选部位';
      recPill.className = recommended ? 'pill pill-green' : 'pill';
    }
    if (!$('#trainingList')) return;
    $('#trainingList').innerHTML = entries.map(({ action, index }) => {
      const key = workoutKey(selectedBodyPart, action.name);
      const entry = log[key];
      const done = workoutIsDone(entry);
      const editing = key === editingWorkoutKey;
      const substituted = substitutionFor(key);
      const summary = done ? workoutSummary(entry) : '';
      const note = entry && entry.note ? entry.note : '';
      const pr = workoutPRForKey(key);
      const advice = progressionAdvice(key, action);
      const volume = workoutVolumeForDate(dateKey(), key);
      return `
        <div class="training-item${done ? ' done' : ''}${editing ? ' editing' : ''}"
          data-key="${escapeHtml(key)}" data-action-index="${index}"
          role="button" tabindex="0" aria-pressed="${done}"
          aria-label="${escapeHtml(action.name)}，${done ? '已完成，点击修改' : '点击记录重量和次数'}">
          <span class="training-index">${pad(index + 1)}</span>
          <div class="training-info">
            <div class="training-title-row">
              <strong>${escapeHtml(substituted || action.name)}</strong>
              <span class="difficulty-tag ${escapeHtml(action.levelClass)}">${escapeHtml(action.level)}</span>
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

  function getTrainingActionEntries(partKey, level = 'standard') {
    const part = TRAINING_PLANS[partKey] || TRAINING_PLANS.chest;
    const all = part.actions.map((action, index) => ({ action, index }));
    if (level === 'full') return all;
    if (level === 'beginner') {
      const preferred = BEGINNER_ACTIONS[partKey] || [];
      const chosen = preferred
        .map((name) => all.find((entry) => entry.action.name === name))
        .filter(Boolean);
      return chosen.length ? chosen : all.slice(0, 4);
    }
    return all.slice(0, 6);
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
    const session = todaySession();
    if (!session || !session.start) {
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
        ${session.feeling ? `<p>“${escapeHtml(session.feeling)}”</p>` : '<p>今天结束了，记得做 5 分钟拉伸。</p>'}
      </div>
      <p class="session-hint">本次训练消耗已按实际时长同步到运动清单。</p>`;
    ensureSessionLoop();
  }

  function startWorkoutSession() {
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
  }

  function finishRestTimer() {
    if (restTimerLoop) {
      clearInterval(restTimerLoop);
      restTimerLoop = null;
    }
    restTimer.running = false;
    restTimer.remaining = 0;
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
    const log = todayWorkouts();
    const plan = todayPlanInfo();
    const recommended = new Set(plan.parts || []);
    container.innerHTML = Object.entries(TRAINING_PLANS).map(([key, part]) => {
      const done = part.actions.filter(
        (action) => workoutIsDone(log[workoutKey(key, action.name)])
      ).length;
      const active = key === selectedBodyPart;
      return `
        <button class="body-part${active ? ' active' : ''}" type="button" data-part="${key}"
          aria-pressed="${active}">
          <span class="body-part-top"><span class="body-emoji">${part.emoji}</span>
            ${recommended.has(key) ? '<span class="reco-tag">计划</span>' : ''}
          </span>
          <span class="body-name">${escapeHtml(part.name)}</span>
          <small>${done}/${part.actions.length} 完成</small>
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
    const entries = getTrainingActionEntries(selectedBodyPart, selectedTrainingLevel);
    const levelMeta = TRAINING_LEVELS[selectedTrainingLevel] || TRAINING_LEVELS.standard;
    if ($('#trainingPartHint')) {
      $('#trainingPartHint').textContent = `${selectedTrainingLevel === 'beginner' ? '新手从 4 个动作开始，不用一次做完所有动作。' : ''}`
        + `当前方案 ${entries.length} 个动作，约 ${levelMeta.minutes} 分钟；组间休息默认大肌群 90-120 秒、孤立动作 60 秒。`;
    }
    const stats = workoutStatsForDate(dateKey());
    const pill = $('#trainingDonePill');
    if (pill) {
      if (stats.actionCount) {
        pill.textContent = `今日完成 ${stats.actionCount} 个动作 · 容量 ${formatTrainingVolume(stats.volume)}`;
        pill.className = 'pill pill-green';
      } else if (plan.parts.length) {
        pill.textContent = `今天练${plan.name} · 约 ${levelMeta.minutes} 分钟`;
        pill.className = 'pill';
      } else {
        pill.textContent = '今天休息 · 恢复也是训练';
        pill.className = 'pill';
      }
    }
    if ($('#trainingDate')) $('#trainingDate').textContent = todayLabel();
    if ($('#planLabel') && !$('#planLabel').textContent) {
      $('#planLabel').textContent = `${part.name}训练`;
    }
  }

  function renderStrengthStatsV2() {
    const container = $('#strengthStatsBody');
    if (!container) return;
    const stats = workoutStatsForDate(dateKey());
    const session = todaySession();
    const sessionMinutes = session && session.minutes
      ? Number(session.minutes)
      : session && session.start && !session.end
        ? Math.round(sessionElapsedMinutes(session))
        : 0;
    const currentStart = startOfWeek(new Date());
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
        <div class="strength-stat"><small>今日动作</small><strong>${stats.actionCount}<span>个</span></strong></div>
        <div class="strength-stat"><small>完成组数</small><strong>${stats.setCount}<span>组</span></strong></div>
        <div class="strength-stat"><small>今日容量</small><strong>${formatTrainingVolume(stats.volume)}</strong></div>
        <div class="strength-stat"><small>本周容量</small><strong>${formatTrainingVolume(currentVolume)}</strong>
          <em class="${delta != null && delta < 0 ? 'down' : 'up'}">${deltaText}</em>
        </div>
      </div>
      <p class="strength-compare">连续训练 ${trainingWeekStreak()} 周 · 本周已练 ${weekSessions} 天`
        + `${sessionMinutes ? ` · 今天计时 ${sessionMinutes} 分钟` : ''}</p>`;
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
      const isToday = entry.date === dateKey();
      const feeling = entry.session && entry.session.feeling
        ? `<p class="history-feeling">“${escapeHtml(entry.session.feeling)}”</p>`
        : '';
      return `
        <div class="history-day">
          <div class="history-day-head">
            <strong>${trainingDateLabel(entry.date)}</strong>
            <span class="pill ${isToday ? 'pill-green' : ''}">容量 ${formatTrainingVolume(entry.volume)}</span>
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

  function renderStrengthPage() {
    if (!$('#planCardContent')) return;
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
          const action = TRAINING_PLANS[partKey]
            && TRAINING_PLANS[partKey].actions.find((item) => item.name === actionName);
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
        const action = TRAINING_PLANS[partKey]
          && TRAINING_PLANS[partKey].actions.find((entry) => entry.name === actionName);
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
        const action = TRAINING_PLANS[partKey]
          && TRAINING_PLANS[partKey].actions.find((entry) => entry.name === actionName);
        if (action) openWorkoutEditorV2(item.dataset.key, action);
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
      const goal = Number(draft.goalWeight);
      if (!Number.isFinite(goal) || goal < 30 || goal > 300) return '请输入 30 - 300 kg 之间的目标体重';
      if (draft.goalType === 'cut' && goal >= Number(draft.weight)) return '减脂目标体重应低于当前体重';
      const profile = setupProfile(draft);
      const safety = goalSafety(profile, goal);
      if (safety.errors.length) return safety.errors[0];
    }
    return '';
  }

  function updateGoalTypeVisibility() {
    const goalInput = $('input[name="setupGoalType"]:checked');
    const maintain = goalInput && goalInput.value === 'maintain';
    $('#goalWeightField').hidden = maintain;
    $('#intensityField').hidden = maintain;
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

    const goal = profile.goalType === 'maintain' ? profile.weight : Number(setupDraft.goalWeight);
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
    const goal = profile.goalType === 'maintain' ? profile.weight : Number(setupDraft.goalWeight);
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
    let finalGoal = profile.goalType === 'maintain' ? profile.weight : Number(setupDraft.goalWeight);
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
    state.goalWeight = profile.goalType === 'maintain'
      ? profile.weight
      : finalGoal || Math.round(profile.weight * 0.95 * 10) / 10;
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

  function reportRange(period) {
    const today = startOfDay(new Date());
    const thisMonday = startOfWeek(today);
    const lastMonday = addDays(thisMonday, -7);
    const start = period === 'month' ? addDays(lastMonday, -21) : lastMonday;
    const end = addDays(lastMonday, 6);
    const days = Math.round((end - start) / 86400000) + 1;
    return {
      start,
      end,
      days,
      prevStart: addDays(start, -days),
      prevEnd: addDays(start, -1)
    };
  }

  function reportDayData(key) {
    const meals = Array.isArray(state.meals[key]) ? state.meals[key] : [];
    const exercises = Array.isArray(state.exercises[key]) ? state.exercises[key] : [];
    const workouts = workoutStatsForDate(key);
    const water = Array.isArray(state.water[key]) ? state.water[key].filter(Boolean).length : 0;
    const weight = state.weights.find((item) => item && item.date === key);
    const measurement = state.measurements && state.measurements[key];
    const intake = meals.reduce((sum, meal) => sum + (Number(meal.kcal) || 0), 0);
    const protein = meals.reduce((sum, meal) => sum + (Number(meal.protein) || 0), 0);
    const budget = Number(state.target || 0) + refundForDate(key);
    const metrics = state.profile ? computeMetrics(state.profile) : null;
    const proteinGoal = metrics ? metrics.protein : 0;
    const hasTraining = exercises.length > 0 || workouts.actionCount > 0;
    const completeParts = [
      meals.length > 0,
      hasTraining,
      Boolean(weight),
      water > 0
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
      water,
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
      waterDays: stats.filter((day) => day.water >= waterSetting().cupTarget).length,
      completeness: stats.reduce((sum, day) => sum + day.completeness, 0) / stats.length,
      weighDays: stats.filter((day) => day.weight != null).length,
      measurementDays: stats.filter((day) => day.measurement).length,
      activeDays: stats.filter((day) => day.active).length,
      weightAvg: weights.length ? weights.reduce((sum, value) => sum + value, 0) / weights.length : null
    };
  }

  function buildReportData(period) {
    const range = reportRange(period);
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
    const subject = period === 'month' ? '近 4 周' : '上周';
    const periodLabel = `${formatMonthDay(range.start)} - ${formatMonthDay(range.end)}`;
    let summary;
    if (stats.weightAvg != null && weightDelta != null) {
      const weightText = Math.abs(weightDelta) < 0.05
        ? '体重周均基本持平'
        : `体重周均${weightDelta < 0 ? '下降' : '上涨'} ${formatWeight(Math.abs(weightDelta))}`;
      summary = `${subject}${weightText}，热量依从 ${stats.adherenceDays}/${stats.days} 天，训练 ${stats.trainingDays} 次。`;
    } else if (stats.weightAvg != null) {
      summary = `${subject}体重周均 ${formatWeight(stats.weightAvg)}，热量依从 ${stats.adherenceDays}/${stats.days} 天，训练 ${stats.trainingDays} 次。`;
    } else {
      summary = `${subject}还没有足够的体重数据；热量依从 ${stats.adherenceDays}/${stats.days} 天，训练 ${stats.trainingDays} 次。`;
    }

    let highlight = '';
    if (weightDelta != null && weightDelta <= -0.1) {
      highlight = `体重周均下降 ${formatWeight(Math.abs(weightDelta))}，趋势在往目标走。`;
    } else if (stats.adherenceDays >= Math.ceil(stats.days * 0.7)) {
      highlight = `热量有 ${stats.adherenceDays} 天守住预算，执行很稳。`;
    } else if (stats.proteinDays >= Math.ceil(stats.days * 0.6)) {
      highlight = `蛋白质有 ${stats.proteinDays} 天达标，饮食结构不错。`;
    } else if (stats.trainingDays >= Math.max(2, Math.ceil(stats.days * 0.3))) {
      highlight = `训练坚持了 ${stats.trainingDays} 次，力量和活动量都在积累。`;
    } else if (stats.activeDays >= Math.ceil(stats.days * 0.6)) {
      highlight = `有 ${stats.activeDays} 天留下了记录，持续本身就是进步。`;
    } else {
      highlight = '愿意回头看这一周，就是改变的开始。';
    }

    let issue = '';
    let suggestion = '';
    if (stats.completeness < 0.5) {
      issue = `记录完整度只有 ${Math.round(stats.completeness * 100)}%，这周数据的参考价值有限，先别急着根据体重下结论。`;
      suggestion = '每天睡前 2 分钟补齐饮食、饮水、运动和体重，先把记录完整度提到 70%。';
    } else if (stats.mealDays < Math.ceil(stats.days * 0.6)) {
      issue = `饮食只记了 ${stats.mealDays} 天，热量依从还无法完整评估。`;
      suggestion = '下周先固定记录早餐和晚餐，周末也不要漏记。';
    } else if (stats.adherenceDays < Math.ceil(stats.days * 0.6)) {
      issue = `有 ${stats.days - stats.adherenceDays} 天没有守住热量预算，周末或晚餐最容易松动。`;
      suggestion = '提前安排周末的一顿主餐，避免临时点外卖时超出预算。';
    } else if (stats.proteinDays < Math.ceil(stats.days * 0.5)) {
      issue = `蛋白质只有 ${stats.proteinDays} 天达标，容易掉肌肉、也更饿。`;
      suggestion = '每天早餐和午餐各加一份蛋白质：鸡蛋、希腊酸奶、鸡胸或豆腐。';
    } else if (weightDelta != null && weightDelta >= 0) {
      issue = '体重周均没有下降，可能和水分、经期、训练量或记录不全有关。';
      suggestion = '每天多走 1,500 步并观察一周，先别急着砍热量。';
    } else if (stats.waterDays < Math.ceil(stats.days * 0.5)) {
      issue = `饮水只有 ${stats.waterDays} 天达标，水肿和食欲都可能受影响。`;
      suggestion = '把水杯放在桌上，上午和下午各完成 4 杯。';
    } else if (stats.trainingDays < Math.max(2, Math.ceil(stats.days * 0.3))) {
      issue = `训练只有 ${stats.trainingDays} 次，消耗端还比较安静。`;
      suggestion = '下周安排 2 次 30 分钟力量训练，优先练大肌群。';
    } else {
      issue = '整体执行不错，但饮食和训练的稳定性还可以再提高一点。';
      suggestion = '保持现在的节奏，下周多睡 1 小时，恢复好更容易坚持。';
    }

    let weightText = '';
    if (stats.weightAvg != null && prevStats.weightAvg != null) {
      const diff = stats.weightAvg - prevStats.weightAvg;
      weightText = `${subject}体重周均 ${formatWeight(stats.weightAvg)}，前一周 ${formatWeight(prevStats.weightAvg)}，${diff < 0 ? '下降' : diff > 0 ? '上涨' : '持平'} ${formatWeight(Math.abs(diff))}。`;
    } else if (stats.weightAvg != null) {
      weightText = `${subject}体重周均 ${formatWeight(stats.weightAvg)}，前一周没有足够数据。`;
    } else {
      weightText = `${subject}没有足够的体重记录。`;
    }
    if (weightDelta != null && plannedLoss > 0) {
      const gap = actualDrop - plannedLoss;
      weightText += gap >= 0
        ? ` 比计划多减 ${formatWeight(Math.abs(gap))}。`
        : ` 比计划少减 ${formatWeight(Math.abs(gap))}。`;
    } else if (plannedLoss === 0) {
      weightText += ' 当前处于维持模式，不做减重比较。';
    }

    return {
      period,
      range,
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
    const data = buildReportData(reportPeriod);
    const label = $('#reportPeriodLabel');
    if (label) label.textContent = `${data.periodLabel} · ${reportPeriod === 'month' ? '月报（4 周汇总）' : '周报'}`;
    if ($('#reportSummary')) $('#reportSummary').textContent = data.summary;
    if ($('#reportGeneratedAt')) $('#reportGeneratedAt').textContent = `生成于 ${todayLabel()}`;
    $$('.report-tab').forEach((button) => {
      const active = button.dataset.period === reportPeriod;
      button.classList.toggle('active', active);
      button.setAttribute('aria-selected', String(active));
    });

    const s = data.stats;
    if ($('#reportDataCards')) {
      $('#reportDataCards').innerHTML = `
        <div class="report-stat">
          <small>周均热量 / 预算</small>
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
        ? `体重周均 ${formatWeight(data.stats.weightAvg)}`
        : '体重数据不足';
    }
    const toggle = $('#shareToggle');
    if (toggle) toggle.checked = false;
  }

  function copyReportText() {
    const data = buildReportData(reportPeriod);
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

  function initWeeklyPage() {
    reportPeriod = 'week';
    renderWeeklyReportPage();
    $$('.report-tab').forEach((button) => {
      button.addEventListener('click', () => {
        reportPeriod = button.dataset.period === 'month' ? 'month' : 'week';
        renderWeeklyReportPage();
      });
    });
    const toggle = $('#shareToggle');
    if (toggle) {
      toggle.addEventListener('change', () => {
        const shareWeight = $('#shareWeight');
        if (shareWeight) shareWeight.hidden = !toggle.checked;
      });
    }
    const copy = $('#shareCopyBtn');
    if (copy) copy.addEventListener('click', copyReportText);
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
    const goalType = state.profile && state.profile.goalType === 'maintain' ? '维持体重' : '减脂';
    const pace = state.profile ? DEFICIT_LABELS[state.profile.intensity] || state.profile.intensity : '—';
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

  function renderMyPreferences() {
    if (!$('#myPrefForm')) return;
    const settings = normalizeSettings(state.settings);
    $('#myWeightUnitSelect').value = settings.units.weight;
    $('#myLengthUnitSelect').value = settings.units.length;
    $('#myWaterTarget').value = settings.waterTargetMl;
    $('#myCupMl').value = settings.cupMl;
    const cups = Math.max(1, Math.round(settings.waterTargetMl / settings.cupMl));
    $('#myWaterSummary').textContent = `每天约 ${cups} 杯 × ${settings.cupMl} ml = ${formatNumber(settings.waterTargetMl)} ml。`;
    $('#myDietPreferences').value = settings.dietPreferences || '';
    $('#myDietAvoids').value = settings.dietAvoids || '';
    $('#myCycleEnabled').checked = Boolean(state.cycle && state.cycle.enabled);
    $('#myPhotoEnabled').checked = settings.photosEnabled;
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
      help.textContent = '仅在页面打开时提醒；关闭页面不会收到通知。安装到桌面并保持打开最稳定。';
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
    const map = {
      weigh: '晨起称重：建议空腹、排便后、用同一个秤。',
      water: `喝水提醒（${time}）：补一杯水。`,
      meal: '记录饮食：今天吃了什么？睡前补齐，数据才可信。',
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
    if (reminders.meal.enabled && reminders.meal.time === time
      && !(Array.isArray(state.meals[today]) && state.meals[today].length)) {
      due.push('meal');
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
    if (!Number.isFinite(waterTarget) || waterTarget < 500 || waterTarget > 8000) {
      showToast('每日饮水目标需要在 500 - 8000 ml 之间');
      return;
    }
    if (!Number.isFinite(cupMl) || cupMl < 100 || cupMl > 1000) {
      showToast('每杯容量需要在 100 - 1000 ml 之间');
      return;
    }
    state.settings = normalizeSettings({
      ...(state.settings || {}),
      units: { weight: weightUnitValue, length: lengthUnitValue },
      waterTargetMl: waterTarget,
      cupMl,
      dietPreferences: $('#myDietPreferences').value.trim(),
      dietAvoids: $('#myDietAvoids').value.trim(),
      photosEnabled: $('#myPhotoEnabled').checked,
      reminders: normalizeSettings(state.settings).reminders
    });
    state.cycle = state.cycle && typeof state.cycle === 'object'
      ? state.cycle
      : { enabled: false, periods: [] };
    state.cycle.enabled = $('#myCycleEnabled').checked;
    saveState();
    renderMyPage();
    const unitsChanged = previousUnits.weight !== weightUnitValue || previousUnits.length !== lengthUnitValue;
    showToast(unitsChanged ? '单位已切换，历史数据会自动换算，不会丢失' : '记录偏好已保存');
  }

  function renderMyPage() {
    if (!$('#myProfileForm')) return;
    renderMyProfile();
    renderMyGoals();
    renderMyPreferences();
    renderMyReminders();
    renderDataOverviewMy();
    renderBackupReminder();
    if ($('#myVersionPill')) $('#myVersionPill').textContent = `leanfit v${APP_VERSION}`;
    if ($('#aboutVersion')) $('#aboutVersion').textContent = `leanfit v${APP_VERSION}`;
  }

  function initMyPage() {
    renderMyPage();
    $('#myProfileForm').addEventListener('submit', saveMyProfile);
    $('#myPrefForm').addEventListener('submit', saveMyPreferences);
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
      meals: raw.meals && typeof raw.meals === 'object' ? raw.meals : {},
      exercises: raw.exercises && typeof raw.exercises === 'object' ? raw.exercises : {},
      workouts: raw.workouts && typeof raw.workouts === 'object' ? raw.workouts : {},
      measurements: raw.measurements && typeof raw.measurements === 'object' ? raw.measurements : {},
      cycle: raw.cycle && typeof raw.cycle === 'object'
        ? { enabled: Boolean(raw.cycle.enabled), periods: Array.isArray(raw.cycle.periods) ? raw.cycle.periods : [] }
        : { enabled: false, periods: [] },
      maintenance: raw.maintenance && typeof raw.maintenance === 'object' ? raw.maintenance : null,
      budgetHistory: Array.isArray(raw.budgetHistory) ? raw.budgetHistory.slice(-10) : [],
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

  function calendarFlagsFor(key) {
    const meals = Array.isArray(state.meals[key]) && state.meals[key].length > 0;
    const training = (Array.isArray(state.exercises[key]) && state.exercises[key].length > 0)
      || Boolean(state.workouts[key] && Object.values(state.workouts[key]).some(Boolean))
      || Boolean(state.sessions && state.sessions[key] && state.sessions[key].start);
    const weight = state.weights.some((item) => item && item.date === key);
    const cups = Array.isArray(state.water[key]) ? state.water[key].filter(Boolean).length : 0;
    const water = cups > 0;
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

  function updateCalendarMealPreview() {
    const foodSelect = $('#calFood');
    const preview = $('#calMealPreview');
    if (!foodSelect || !preview) return;
    const isCustom = foodSelect.value === '__custom__';
    const servingsRow = $('#calServingsRow');
    const customRow = $('#calCustomRow');
    if (servingsRow) servingsRow.hidden = isCustom;
    if (customRow) customRow.hidden = !isCustom;
    if (isCustom) {
      const kcal = Number($('#calCustomKcal') ? $('#calCustomKcal').value : 0);
      const protein = Number($('#calCustomProtein') ? $('#calCustomProtein').value : 0);
      preview.textContent = kcal > 0
        ? `约 ${formatNumber(kcal)} kcal${protein > 0 ? ` · 蛋白 ${Math.round(protein * 10) / 10} g` : ''}`
        : '填写热量后显示';
      return;
    }
    const food = FOODS.find((item) => item.name === foodSelect.value);
    const servings = Number($('#calServings') ? $('#calServings').value : 1);
    if (!food || !(servings > 0)) {
      preview.textContent = '—';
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
      form.innerHTML = `
        <div class="calendar-form-grid">
          <div class="field"><label for="calMealType">餐次</label>
            <select id="calMealType">${MEAL_TYPES.map((type) => `<option value="${type.key}">${type.emoji} ${type.name}</option>`).join('')}</select></div>
          <div class="field"><label for="calFood">食物</label>
            <select id="calFood">${FOODS.map((food) => `<option value="${food.name}">${food.name} · ${food.kcal} kcal</option>`).join('')}<option value="__custom__">✏️ 自定义食物（直接填热量）</option></select></div>
        </div>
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
      updateCalendarMealPreview();
    } else if (calendarFormType === 'exercise') {
      form.innerHTML = `
        <div class="calendar-form-grid">
          <div class="field"><label for="calExercise">运动</label>
            <select id="calExercise">${EXERCISES.map((exercise) => `<option value="${exercise.name}">${exercise.emoji} ${exercise.name}</option>`).join('')}</select></div>
          <div class="field"><label for="calMinutes">时长</label><div class="input-wrap"><input id="calMinutes" type="number" min="1" max="600" value="30" inputmode="numeric"><span>分钟</span></div></div>
        </div>
        <button class="btn btn-primary btn-sm" type="button" data-cal-submit="exercise">加入当天运动</button>`;
    } else if (calendarFormType === 'weight') {
      form.innerHTML = `
        <div class="field"><label for="calWeight">体重（${weightUnit()}）</label><div class="input-wrap"><input id="calWeight" type="number" step="${weightUnit() === 'lb' ? '0.2' : '0.1'}" inputmode="decimal" placeholder="${formatWeightValue(68.4)}"><span>${weightUnit()}</span></div></div>
        <button class="btn btn-primary btn-sm" type="button" data-cal-submit="weight">保存体重</button>`;
    } else if (calendarFormType === 'water') {
      form.innerHTML = `
        <div class="calendar-water-form">
          <p>当前 ${calendarFlagsFor(calendarSelectedDate).cups} / ${waterSetting().cupTarget} 杯</p>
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
      const isCustom = $('#calFood').value === '__custom__';
      let name;
      let emoji;
      let kcal;
      let portion;
      let protein;
      if (isCustom) {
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
        const food = FOODS.find((item) => item.name === $('#calFood').value);
        const servings = Number($('#calServings').value);
        if (!food) return;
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
      const exercise = EXERCISES.find((item) => item.name === $('#calExercise').value);
      const minutes = Math.round(Number($('#calMinutes').value));
      if (!exercise || !(minutes >= 1 && minutes <= 600)) {
        showToast('请输入 1 - 600 分钟');
        return;
      }
      state.exercises[key] = Array.isArray(state.exercises[key]) ? state.exercises[key] : [];
      state.exercises[key].push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: exercise.name,
        emoji: exercise.emoji,
        met: exerciseBaseMet(exercise),
        category: exerciseCategoryOf(exercise),
        intensity: 'normal',
        minutes,
        kcal: calcBurnKcal(exerciseBaseMet(exercise), minutes),
        time: currentClock()
      });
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
      const targetCups = waterSetting().cupTarget;
      const cups = Array.isArray(state.water[key]) ? [...state.water[key]] : [];
      while (cups.length < targetCups) cups.push(false);
      const empty = cups.findIndex((value) => !value);
      if (empty < 0) {
        showToast('当天饮水已达标');
        return;
      }
      cups[empty] = true;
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
      const button = event.target.closest('[data-cal-submit]');
      if (button) writeCalendarRecord(button.dataset.calSubmit);
    });
    $('#calendarForm').addEventListener('input', (event) => {
      if (['calServings', 'calCustomKcal', 'calCustomProtein'].includes(event.target.id)) {
        updateCalendarMealPreview();
      }
    });
    $('#calendarForm').addEventListener('change', (event) => {
      if (event.target.id === 'calFood') updateCalendarMealPreview();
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