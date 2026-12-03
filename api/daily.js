// GET /api/daily — 今日每日挑戰（全球同一題）
// 揀題公式同前端本地 fallback 一模一樣，所以伺服器有冇返都係同一題，唔會跳來跳去：
//   前端 dailyKey() = 本地日期 "YYYY-M-D"（月、日唔補零，例如 "2026-12-3"）
//   前端 dailySeed() = FNV-1a 32-bit hash：h=2166136261；逐字 h ^= charCode，h = imul(h,16777619)；回 h>>>0
//   題目 = { food: FOODS[seed % 36], type: seed % 4 }，typeName 係 DAILY_TYPES[type]
// 伺服器用香港日期（hkToday，Asia/Hong_Kong）做同一條公式，月日去零之後先 hash。
// 唔用 KV，只讀部署入面嘅 assets/foods.json（vercel.json 用 includeFiles 打包）。
// 前端接受：{foodId} / {food} / {foodName} + {type} / {typeName}，或者 {seed}——呢度全部俾齊。
import fs from 'node:fs';
import path from 'node:path';
import { cors, sendJson, handleOptions, hkToday } from './_lib.js';

const DAILY_TYPES = ['睇貼士認餸', '認當造季節', '估價錢', '認煮法配搭'];

let cache = null; // warm invocation 唔使次次讀檔

function loadFoods() {
  if (cache) return cache;
  const file = path.join(process.cwd(), 'assets', 'foods.json');
  const doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  const list = Array.isArray(doc) ? doc : doc.foods;
  if (!Array.isArray(list) || list.length === 0) {
    throw new Error('foods.json 冇食材資料');
  }
  cache = list;
  return list;
}

/** 同前端 dailySeed() 一模一樣嘅 FNV-1a 32-bit hash。 */
export function dailySeedFor(key) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** hkToday() 係 "YYYY-MM-DD"（補零）；前端 dailyKey() 係 "YYYY-M-D"（唔補零）。 */
export function dailyKeyFromHk(date) {
  return date.replace(/-0/g, '-');
}

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  }

  try {
    const list = loadFoods();
    const date = hkToday(); // YYYY-MM-DD（香港時區，補零）
    const key = dailyKeyFromHk(date); // 轉做前端格式 YYYY-M-D（唔補零）
    const seed = dailySeedFor(key);
    const food = list[seed % list.length];
    const type = seed % 4;
    return sendJson(res, 200, {
      date,
      seed,
      foodId: food.id,
      food: food.id,
      foodName: food.name,
      type,
      typeName: DAILY_TYPES[type],
    });
  } catch (err) {
    console.error('daily error:', err);
    return sendJson(res, 503, {
      error: 'FOODS_UNAVAILABLE',
      message: '食材資料讀唔到，請檢查部署入面有冇 assets/foods.json。',
    });
  }
}
