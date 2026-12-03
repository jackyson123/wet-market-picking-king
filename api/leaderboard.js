// GET  /api/leaderboard — 頭 50 名（以每日挑戰分數計）
// POST /api/leaderboard — 上傳分數 {name, score, date}
//   前端實際送出 {name, score, date}（name 係暱稱；date 係前端 dailyKey()，
//   格式 YYYY-M-D，月日唔補零，例如 2026-12-3）。
// 儲存喺 KV sorted set jsw:lb（分數做排名，member 係 JSON，保證每次上傳獨立）。
// 前端期望：{entries:[{name, score, date}], total}；每行要有 name、score。
// 每次上傳同時計入統計：暱稱加入 jsw:players（set），完成次數 jsw:completions +1。
import { kv } from '@vercel/kv';
import {
  cors,
  sendJson,
  handleOptions,
  readJsonBody,
  kvReady,
  kvUnavailable,
  rateLimit,
  getClientIp,
  isInt,
  hkToday,
} from './_lib.js';

const KEY = 'jsw:lb';
const PLAYERS_KEY = 'jsw:players';
const COMPLETIONS_KEY = 'jsw:completions';
const MAX_ENTRIES = 50; // 只保留頭 50 名，唔會無限增長
const MAX_SCORE = 100000; // 合理上限：防亂入天文數字

function parseEntry(member) {
  try {
    return JSON.parse(member);
  } catch {
    return null;
  }
}

export default async function handler(req, res) {
  if (handleOptions(req, res)) return;
  cors(res);

  if (!kvReady()) return kvUnavailable(res);

  try {
    if (req.method === 'GET') {
      const members = await kv.zrange(KEY, 0, MAX_ENTRIES - 1, { rev: true });
      const entries = (members || [])
        .map(parseEntry)
        .filter(Boolean)
        .map((e) => ({
          name: e.name,
          nickname: e.name,
          score: e.score,
          date: e.date,
        }));
      const total = await kv.zcard(KEY);
      return sendJson(res, 200, { entries, total });
    }

    if (req.method === 'POST') {
      const ip = getClientIp(req);
      const rl = await rateLimit(ip, 'leaderboard', 10, 60);
      if (!rl.allowed) {
        return sendJson(res, 429, {
          error: 'RATE_LIMITED',
          message: '上傳太密，休息一分鐘再試。',
        });
      }

      let body;
      try {
        body = await readJsonBody(req);
      } catch {
        return sendJson(res, 400, { error: 'BAD_JSON', message: 'JSON 格式唔啱。' });
      }

      const rawName = body.name ?? body.nickname;
      const name = typeof rawName === 'string' ? rawName.trim() : '';
      if (!name || name.length > 20) {
        return sendJson(res, 400, {
          error: 'BAD_NICKNAME',
          message: '暱稱要 1–20 個字。',
        });
      }
      if (!isInt(body.score) || body.score < 0 || body.score > MAX_SCORE) {
        return sendJson(res, 400, {
          error: 'BAD_SCORE',
          message: `分數要係 0–${MAX_SCORE} 嘅整數。`,
        });
      }
      // 前端 date 係 dailyKey()（YYYY-M-D，唔補零）；接受補零／唔補零兩種，
      // 唔啱格式就用返今日香港日期。
      const date =
        typeof body.date === 'string' && /^\d{4}-\d{1,2}-\d{1,2}$/.test(body.date)
          ? body.date
          : hkToday();

      const entry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
        name,
        score: body.score,
        date,
        ts: Date.now(),
      };
      const member = JSON.stringify(entry);
      await kv.zadd(KEY, { score: body.score, member });
      // 只留頭 50 名
      await kv.zremrangebyrank(KEY, 0, -(MAX_ENTRIES + 1));
      // 統計：唔同暱稱數 + 完成次數（每次上榜即係完成一次每日挑戰）
      await kv.sadd(PLAYERS_KEY, name);
      await kv.incr(COMPLETIONS_KEY);
      const rank0 = await kv.zrevrank(KEY, member);
      return sendJson(res, 200, {
        ok: true,
        rank: rank0 == null ? null : rank0 + 1,
      });
    }

    res.setHeader('Allow', 'GET, POST, OPTIONS');
    return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' });
  } catch (err) {
    console.error('leaderboard error:', err);
    return kvUnavailable(res);
  }
}
