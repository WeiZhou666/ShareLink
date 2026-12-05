// =====================================================================
// load.js —— k6 正式压测脚本（docs/性能调优全景.md 第九节 方案 A / 场景一②）
//
// 全真链路：守卫/限流/中间件全部开启，与生产规则一致——
//   setup() 登录一次拿 accessToken（signIn 有 @Throttle 20 次/5 分钟/IP 专属限流，
//   绝不能放进 default 让每个 VU 各登录一次），后续请求用 Cookie 头携带
//   （ShareLink 是 cookie-JWT：JwtStrategy 只读 req.cookies.access_token，不识别 Bearer）。
//
// 运行（凭证不落盘，用环境变量传入；目标账号需 isAdmin 才能压 /api/admin/*）：
//   k6 run -e BASE_URL=http://127.0.0.1:3000 \
//          -e ADMIN_EMAIL=你的压测管理员邮箱 -e ADMIN_PASSWORD=你的密码 \
//          scripts/load.js
//
// 恒压版（跳过阶梯，直接 50 并发 2 分钟，适合改动前后 A/B 对比）：
//   k6 run -e BASE_URL=... -e ADMIN_EMAIL=... -e ADMIN_PASSWORD=... -e STAGE=flat scripts/load.js
//
// 前提（方案 A 第 ①② 步）：
//   被测服务已以 NODE_ENV=test 启动（.env.test 的 THROTTLE_LIMIT=9999 生效）；
//   scripts/seed.sql 已造 10 万 loadtest_ 用户。
// =====================================================================
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE = __ENV.BASE_URL || 'http://127.0.0.1:3000';

// 单轮 < 10 分钟：access_token 有效期 15 分钟，超时会批量 401
// （长期压测请改用 refresh cookie 调 POST /api/auth/token 换发）
export const options =
  __ENV.STAGE === 'flat'
    ? {
        // 恒压版：A/B 对比用
        vus: 50,
        duration: '2m',
        thresholds: {
          http_req_failed: ['rate<0.01'], // 错误率 < 1%：429（限流）/401（token 过期）都在这里暴露
          http_req_duration: ['p(95)<500'], // 与全篇统一口径：P95 < 500ms 才算达标
        },
      }
    : {
        // 阶梯版：先找 QPS 拐点，再恒压看稳定性
        stages: [
          { duration: '1m', target: 50 },
          { duration: '2m', target: 50 },
          { duration: '1m', target: 100 },
          { duration: '2m', target: 100 },
          { duration: '30s', target: 0 },
        ],
        thresholds: {
          http_req_failed: ['rate<0.01'],
          http_req_duration: ['p(95)<500'],
        },
      };

// setup() 只执行一次：登录并分发 token 给所有 VU（内存传递，脚本结束即消失，永不落盘）
export function setup() {
  const res = http.post(
    `${BASE}/api/auth/signIn`,
    JSON.stringify({ email: __ENV.ADMIN_EMAIL, password: __ENV.ADMIN_PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  check(res, { '登录成功(200)': (r) => r.status === 200 });
  if (res.status !== 200) {
    throw new Error(
      `登录失败 ${res.status}：检查 ADMIN_EMAIL/ADMIN_PASSWORD，以及账号 isActivated/isAdmin；` +
        `若 429 则 signIn 路由级 @Throttle(20 次/5 分钟) 已触发，等 5 分钟再跑`,
    );
  }
  return { token: res.json('accessToken') };
}

export default function (data) {
  // 目标：管理员用户列表（只读压不坏数据；分页 + count + 可选 keyword 模糊搜索）
  // 基线：纯分页；对照实验：URL 加 &keyword=loadtest_00（看模糊搜索的代价差）
  const res = http.get(`${BASE}/api/admin/users?page=1&pageSize=20`, {
    headers: { Cookie: `access_token=${data.token}` },
    tags: { api: 'admin_users' },
  });
  check(res, {
    '200': (r) => r.status === 200,
    // AdminService.listUsers 返回 { list, total, page, pageSize }——校验响应结构防"200 但数据坏"
    '返回列表结构': (r) =>
      Array.isArray(r.json('list')) && typeof r.json('total') === 'number',
  });
  sleep(0.1); // 模拟真实用户思考间隔；纯极限 QPS 测试可去掉
}
