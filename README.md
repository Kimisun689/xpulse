# XPulse

开源、纯前端、可直接部署在 GitHub Pages 的 **X (Twitter) 推荐算法学习与账号诊断工具**。

- 在线体验：https://kimisun689.github.io/xpulse/
- 算法依据：[`xai-org/x-algorithm`](https://github.com/xai-org/x-algorithm)（Phoenix / Thunder / Home Mixer / Visibility Filtering）与 [`twitter/the-algorithm`](https://github.com/twitter/the-algorithm)（Heavy Ranker / TweepCred）
- 许可协议：MIT

---

## 评分公式

XPulse 不使用自定义百分制，而是直接按 X 开源代码中的 `weighted_scorer.rs` 与后排序调节器计算**每千次曝光 Phoenix 排序分（`/ 1K`）**：

```text
Phoenix Score (/1K) = (Σ (w_i × c_i) / Views) × 1000 × M_diversity × M_link × M_spam
```

- **行为权重**（源自 `xai-value-model/scoring.rs` 与 `param.rs`）：点赞 `0.708`、转发 `1.0`、引用 `5.0`、评论 `5.0`（互关原帖 `+15.0`，合计 `20.0`）、复制链接分享 `20.0`、关注作者 `4.0`、停留/收藏代理 `0.385`；负向反馈：不感兴趣 `-55.72`、静音 `-58.8`、举报 `-234.0`。
- **后排序乘数**：
  - `Author Diversity`（`author_diversity_scorer.rs`）：`< 2h` 连发按序列位置衰减（`1.00× -> 0.625× -> 0.4375×`）。
  - 正文外链折损：`X Premium 0.70×` / `非认证 0.35×`。
  - 多标签特征（`≥ 3` 个 `#tag`）：`0.75×`。
- **`TweepCred`** 保留开源 `65` 反作弊阈值口径，与单帖 Phoenix 排序分分开展示。

---

## 功能视图

1. **算法教程**
   - 5 阶段 `For You` 推荐管线说明
   - 可拖动概率滑块的 `Σ(w × P)` 交互实验室（含 `Separate Negative Band` 负分区演示）
   - 2026 Phoenix 与 2023 Heavy Ranker 权重对照表
2. **账号评分**
   - 首页直接输入公开 `@username`，通过支持 CORS 的公开接口读取账号资料与近期推文
   - 展示篇均 Phoenix `/ 1K`、完成待办预计值、`TweepCred` 预估、后排序有效乘数及 5 项公式分量拆解
   - 按内容格式（视频 / 图片 / 长文 / 纯文本 / 正文外链）对比相对曝光倍率
3. **帖子体检 & To-Do**
   - 每条帖子下方直接打印 1 行精确计算公式 trace
   - 仅保留单帖 48h 即时动作；跨多帖重复出现的外链、连发、多标签、纯文字无提问问题合并为「习惯与账号级待办」去重计分
   - 勾选任意一项时，调用 `simulateCheckedTodos()` 实时重算其余待办的边际 `/ 1K` 增量（幂等、无百分制硬截断）
4. **Shadowban 检查**
   - 自动信号扫描（曝光/粉丝比、外链占比、突爆/连发、重复句式/标签、关注比与账龄）
   - 4 项无痕搜索探针链接与冷却周期估算
   - 官方 `x.com/i/jf/under_the_hood` JSON 本地解码器（识别 `SPAM_HIGH_RECALL`、`DoNotAmplify`、`SearchBlacklist`、`ReplyDeboost` 等）
   - 6 步恢复检查清单
5. **同量级基准**
   - 按粉丝量级（Seed / Nano / Micro / Mid / Macro）对比中位曝光、曝光互动率（ER by Views）、回复/点赞比、收藏/点赞比与关注比
   - 2025–2026 全量级与内容格式参考表
6. **发帖前检查**
   - 输入草稿实时预测 Phoenix `/ 1K`、正/负贡献项、综合乘数与 `Separate Negative Band` 风险
   - 集成 `author_diversity_scorer.rs` 发帖间隔滑块

> 注：前端直接请求公开 CORS 接口（FxTwitter / VxTwitter），无需登录或 Cookie。免费公开接口有时不返回个人时间线列表，这属于接口访问限制，不代表账号本身被限流。

---

## 本地开发

```bash
npm install
npm run dev
```

运行测试与构建：

```bash
npm test
npm run build
```

---

## GitHub Pages 部署

`vite.config.ts` 已配置相对路径（`base: './'`），可将构建产物 `./dist` 直接发布到 `gh-pages` 分支：

1. 运行 `npm test && npm run build` 生成 `./dist`。
2. 将 `./dist` 内容（附加空 `.nojekyll` 文件）推送至 `gh-pages` 分支。
3. 在仓库 **Settings → Pages → Build and deployment → Source** 中选择 **Deploy from a branch** → `gh-pages` / `/ (root)`。

如希望每次推送 `main` 时通过 GitHub Actions 自动构建部署，可刷新 `workflow` 权限后（`gh auth refresh -h github.com -s workflow`）添加 Pages workflow。

## 可选：Cloudflare Worker 代理

`worker/src/index.ts` 提供单文件 Cloudflare Worker 示例（带边缘缓存与 FxTwitter / VxTwitter 回退），可用 `npx wrangler deploy` 部署。

---

## 免责声明

本项目为独立开源工具，与 X Corp. / xAI 无关。权重与基准值参考公开的 [`xai-org/x-algorithm`](https://github.com/xai-org/x-algorithm) 仓库及行业公开研究，实际线上实验参数可能随平台调整。
