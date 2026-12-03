// GET /api/report — 只回報錯總數 {count}（唔公開列出報錯內容）
// POST /api/report — 喺 GitHub 開一個 issue 通知 Jack：{type, note, food}
// type 限：錯價錢 / 錯季節 / 錯煮法 / 其他（同遊戲入面回報表單嘅選項一致）。
// food 係食材名（可以係空字串，代表「其他／唔肯定」）。
// GITHUB_REPO 同 GITHUB_TOKEN 未設定就回 503 清楚講明，唔會 crash；
// 設定咗先會開 issue。有 KV 嗰陣亦會順手將報錯存入 jsw:reports（上限 500 條），
// KV 冇設定唔會阻住開 issue。
import { kv} from '@vercel/kv';
import {
cors,
sendJson,
handleOptions,
readJsonBody,
kvReady,
rateLimit,
getClientIp,
hkToday,
} from './_lib.js';

const KEY = 'jsw:reports';
const MAX_REPORTS = 500;
const TYPES = ['錯價錢', '錯季節', '錯煮法', '其他'];

/**
* 有報錯就喺 GitHub 開一個 issue 通知 Jack。
* 成功回 true；GITHUB_TOKEN／GITHUB_REPO 未設定或者 GitHub 回錯就回 false。
*/
async function createGithubIssue(report) {
const token = process.env.GITHUB_TOKEN;
const repo = process.env.GITHUB_REPO;
if (!token ||!repo) return false;
try {
const title = `${report.type} — ${report.food || '未指定食材'}`;
const body = [
`**類別：** ${report.type}`,
`**食材：** ${report.food || '（未指明）'}`,
report.note? `**補充：** ${report.note}`: null,
`**日期：** ${report.date}`,
'',
'_由街市揀餸王報錯通道自動建立。_',
]
.filter((line) => line!== null)
.join('\n');
const resp = await fetch(`https://api.github.com/repos/${repo}/issues`, {
method: 'POST',
headers: {
Authorization: `Bearer ${token}`,
Accept: 'application/vnd.github+json',
'Content-Type': 'application/json',
'User-Agent': 'jie-shi-jian-song-wang-game',
},
body: JSON.stringify({ title, body, labels: ['報錯']}),
});
return resp.ok;
} catch (err) {
console.error('github issue error:', err);
return false;
}
}

export default async function handler(req, res) {
if (handleOptions(req, res)) return;
cors(res);

try {
if (req.method === 'GET') {
if (!kvReady()) return sendJson(res, 200, { count: 0});
const count = await kv.llen(KEY);
return sendJson(res, 200, { count});
}

if (req.method === 'POST') {
const ip = getClientIp(req);
const rl = await rateLimit(ip, 'report', 5, 60);
if (!rl.allowed) {
return sendJson(res, 429, {
error: 'RATE_LIMITED',
message: '報錯太密，休息一分鐘再試。',
});
}

let body;
try {
body = await readJsonBody(req);
} catch {
return sendJson(res, 400, { error: 'BAD_JSON', message: 'JSON 格式唔啱。'});
}

const type = typeof body.type === 'string'? body.type: '其他';
if (!TYPES.includes(type)) {
return sendJson(res, 400, {
error: 'BAD_TYPE',
message: 'type 只可以係：錯價錢、錯季節、錯煮法、其他。',
});
}
const food =
typeof body.food === 'string'? body.food.trim().slice(0, 100): '';
const note =
typeof body.note === 'string'? body.note.trim().slice(0, 300): '';
const date = hkToday();

// 報錯通道未設定：清楚講明，唔扮成功，唔 crash。
if (!process.env.GITHUB_TOKEN ||!process.env.GITHUB_REPO) {
return sendJson(res, 503, {
error: 'REPORT_NOT_CONFIGURED',
message:
'報錯通道未設定：請喺 Vercel 設定 GITHUB_REPO 同 GITHUB_TOKEN（GitHub Issue 寫入權限）再重新部署。',
});
}

const report = { food, type, note, date, ts: Date.now()};
const issueCreated = await createGithubIssue(report);
if (!issueCreated) {
return sendJson(res, 502, {
error: 'ISSUE_FAILED',
message: '開唔到 GitHub Issue，請檢查 GITHUB_REPO 同 GITHUB_TOKEN 是否正確。',
});
}

// 順手存一份入 KV（有 KV 先做，失敗唔影響回覆）。
if (kvReady()) {
try {
await kv.lpush(KEY, JSON.stringify(report));
await kv.ltrim(KEY, 0, MAX_REPORTS - 1);
} catch (err) {
console.error('report kv store error:', err);
}
}
return sendJson(res, 200, { ok: true, issueCreated: true});
}

res.setHeader('Allow', 'GET, POST, OPTIONS');
return sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED'});
} catch (err) {
console.error('report error:', err);
return sendJson(res, 500, {
error: 'INTERNAL_ERROR',
message: '報錯處理出錯，請遲啲再試。',
});
}
}
