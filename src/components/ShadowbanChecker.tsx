import { Check, ExternalLink, Upload } from 'lucide-react';
import { useState } from 'react';
import { SAMPLE_UNDER_THE_HOOD_JSON, SHADOWBAN_TYPES } from '../data/algorithmData';
import { parseUnderTheHoodJson } from '../engine/analyzer';
import type { AccountAnalysisResult, Lang, UnderTheHoodAudit } from '../types/algorithm';

interface ShadowbanCheckerProps {
  analysis: AccountAnalysisResult;
  lang: Lang;
}

type ProbeResult = 'untested' | 'pass' | 'restricted';

export function ShadowbanChecker({ analysis, lang }: ShadowbanCheckerProps) {
  const handle = analysis.profile.handle;
  const [uthText, setUthText] = useState('');
  const [uthAudit, setUthAudit] = useState<UnderTheHoodAudit | null>(null);
  const [probes, setProbes] = useState<Record<string, ProbeResult>>({
    search_suggestion: 'untested',
    search_ban: 'untested',
    ghost_reply_deboost: 'untested',
    for_you_deamp: 'untested',
  });
  const [recoveryDone, setRecoveryDone] = useState<Record<string, boolean>>({});

  const handleDecodeUth = (input: string) => {
    setUthText(input);
    if (!input.trim()) {
      setUthAudit(null);
      return;
    }
    setUthAudit(parseUnderTheHoodJson(input));
  };

  const handleFileUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      handleDecodeUth(String(reader.result ?? ''));
    };
    reader.readAsText(file);
  };

  const restrictedProbes = Object.entries(probes).filter(([, status]) => status === 'restricted');

  const estimatedCooldown = (() => {
    if (probes.ghost_reply_deboost === 'restricted') {
      return lang === 'zh' ? '预计冷却周期：14 – 30 天（回复降权）' : 'Typical cooldown: 14–30 days (reply deboost)';
    }
    if (probes.for_you_deamp === 'restricted' || uthAudit?.status === 'restricted') {
      return lang === 'zh' ? '预计冷却周期：3 – 14 天（含官方限流标签）' : 'Typical cooldown: 3–14 days (official label)';
    }
    if (probes.search_ban === 'restricted') {
      return lang === 'zh' ? '预计冷却周期：3 – 7 天（搜索屏蔽）' : 'Typical cooldown: 3–7 days (search ban)';
    }
    if (probes.search_suggestion === 'restricted') {
      return lang === 'zh' ? '预计冷却周期：12 – 48 小时（联想屏蔽）' : 'Typical cooldown: 12–48 hours (suggestion ban)';
    }
    return null;
  })();

  const probeUrls: Record<string, string> = {
    search_suggestion: 'https://x.com/explore',
    search_ban: `https://x.com/search?q=from%3A${encodeURIComponent(handle)}&src=typed_query&f=live`,
    ghost_reply_deboost: `https://x.com/search?q=from%3A${encodeURIComponent(handle)}%20filter%3Areplies&src=typed_query&f=live`,
    for_you_deamp: 'https://x.com/i/jf/under_the_hood',
  };

  const recoverySteps = [
    {
      id: 'cooldown',
      title: { zh: '停止发帖、回复和点赞 48–72 小时', en: 'Pause posting, replying, and liking for 48–72 hours' },
      desc: {
        zh: '冷却期内重复同类触发动作会重置倒计时，避免在曝光下滑时加倍高频发帖。',
        en: 'Repeating triggering behavior during cooldown resets the timer back to zero.',
      },
    },
    {
      id: 'cleanup',
      title: { zh: '删除近期外链密集、≥3 标签或句式重复的帖子', en: 'Delete recent link-heavy, multi-hashtag, or repetitive posts' },
      desc: {
        zh: '同时删除在 Under the Hood 报告中被点名的异常帖，保留正常原创历史。',
        en: 'Also delete any posts explicitly flagged in your Under the Hood export.',
      },
    },
    {
      id: 'verify',
      title: { zh: '核实邮箱与手机号已验证，撤销可疑第三方应用授权', en: 'Verify email and phone; revoke suspicious connected apps' },
      desc: {
        zh: '在 Settings -> Security -> Connected Apps 中移除自动化脚本或不再使用的插件。',
        en: 'Remove unused automation tools under Settings -> Security -> Connected Apps.',
      },
    },
    {
      id: 'media_flag',
      title: { zh: '关闭误开的「敏感媒体标记」开关', en: 'Confirm the sensitive media toggle is off' },
      desc: {
        zh: '检查 Settings -> Privacy and safety -> Your posts 是否误勾选了敏感媒体标记。',
        en: 'Check Settings -> Privacy and safety -> Your posts for accidental sensitive flags.',
      },
    },
    {
      id: 'reentry',
      title: { zh: '解冻后前 5 天只发原生内容，0 标签、正文不放外链', en: 'Resume with 5 days of clean native posts (0 tags, no body links)' },
      desc: {
        zh: '每天 1 条原创图文，间隔 ≥4 小时，避免短时间在热门帖下密集留言。',
        en: 'Post once per day spaced 4+ hours apart; avoid rapid replying under viral threads.',
      },
    },
    {
      id: 'retest',
      title: { zh: '第 7 天用未登录无痕窗口重新跑一遍上方 4 项搜索探针', en: 'Retest all 4 probes on Day 7 in an incognito window' },
      desc: {
        zh: 'X 解除限流后不会发送通知，需通过外部未登录视角确认搜索与回复恢复。',
        en: 'X does not notify when filters lift; confirm recovery from a logged-out browser.',
      },
    },
  ];

  return (
    <div className="mx-auto max-w-5xl px-6 py-7 lg:px-9">
      {/* Header */}
      <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-primary">
            {lang === 'zh' ? 'Shadowban 检查' : 'Shadowban check'}
          </h1>
          <p className="mt-1 text-sm text-secondary">
            {lang === 'zh'
              ? `针对 @${handle} 检查账号异常指标、官方可见性过滤标签与未登录搜索结果。`
              : `Inspect automated throttling signals, official visibility labels, and logged-out search for @${handle}.`}
          </p>
        </div>
        <span className="font-mono-num text-xs text-muted">@{handle}</span>
      </div>

      {/* 1. Automated Signals Table */}
      <section className="py-7">
        <h2 className="text-sm font-semibold text-primary">
          {lang === 'zh' ? '自动信号扫描' : 'Automated signal scan'}
        </h2>

        <div className="mt-3 overflow-x-auto border-t border-hairline">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-hairline text-muted">
                <th className="py-2.5 pr-4 font-medium">{lang === 'zh' ? '检查项' : 'Check'}</th>
                <th className="py-2.5 pr-4 font-medium">{lang === 'zh' ? '当前值' : 'Observed'}</th>
                <th className="py-2.5 pr-4 font-medium">{lang === 'zh' ? '状态' : 'Status'}</th>
                <th className="py-2.5 font-medium">{lang === 'zh' ? '说明' : 'Detail'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {analysis.shadowbanSignals.map((sig) => (
                <tr key={sig.id}>
                  <td className="whitespace-nowrap py-3 pr-4 font-medium text-primary">
                    {sig.title[lang]}
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4 font-mono-num text-primary">
                    {sig.metricValue}
                  </td>
                  <td className="whitespace-nowrap py-3 pr-4">
                    {sig.severity === 'risk' ? (
                      <span className="tone-danger font-semibold">
                        {lang === 'zh' ? '高危' : 'High risk'}
                      </span>
                    ) : sig.severity === 'warn' ? (
                      <span className="tone-warn font-medium">
                        {lang === 'zh' ? '注意' : 'Warning'}
                      </span>
                    ) : (
                      <span className="text-muted">{lang === 'zh' ? '正常' : 'Normal'}</span>
                    )}
                  </td>
                  <td className="py-3 leading-relaxed text-secondary">{sig.detail[lang]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 2. Live Probes + Under the Hood Decoder (2-column split separated by hairline) */}
      <section className="grid grid-cols-1 gap-8 border-t border-hairline py-7 lg:grid-cols-2 lg:gap-10">
        {/* Left: 4 Logged-out Probes */}
        <div>
          <h2 className="text-sm font-semibold text-primary">
            {lang === 'zh' ? '无痕搜索实测（4 项）' : 'Logged-out search probes'}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-secondary">
            {lang === 'zh'
              ? '建议右键“在无痕窗口中打开”，核对后勾选对应结果：'
              : 'Open each link in an incognito browser tab and record what you observe:'}
          </p>

          <div className="mt-4 divide-y divide-[var(--border-hairline)] border-t border-hairline">
            {SHADOWBAN_TYPES.map((sb) => {
              const state = probes[sb.id] ?? 'untested';
              return (
                <div key={sb.id} className="py-3.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <div className="text-[13px] font-medium text-primary">{sb.name[lang]}</div>
                    <a
                      href={probeUrls[sb.id]}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 text-xs text-secondary hover:text-primary hover:underline"
                    >
                      <span>{lang === 'zh' ? '打开检查' : 'Open'}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{sb.probeHint[lang]}</p>

                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <div className="inline-flex rounded-md border border-hairline p-0.5 text-[11px]">
                      {(
                        [
                          { id: 'untested', zh: '未测', en: 'Untested' },
                          { id: 'pass', zh: '正常', en: 'Clear' },
                          { id: 'restricted', zh: '受限', en: 'Restricted' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setProbes((prev) => ({ ...prev, [sb.id]: opt.id }))}
                          className={`rounded px-2.5 py-0.5 font-medium transition ${
                            state === opt.id
                              ? opt.id === 'restricted'
                                ? 'box-danger'
                                : 'bg-active text-primary'
                              : 'text-muted hover:text-primary'
                          }`}
                        >
                          {opt[lang]}
                        </button>
                      ))}
                    </div>
                    <span className="font-mono-num text-[11px] text-muted">{sb.typicalDuration[lang]}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {estimatedCooldown && (
            <div className="mt-4 border-l-2 border-red-600 py-1 pl-3 text-xs dark:border-red-400">
              <div className="tone-danger font-semibold">
                {restrictedProbes.length > 0
                  ? lang === 'zh'
                    ? `已标记 ${restrictedProbes.length} 项可见性受限`
                    : `${restrictedProbes.length} restriction(s) marked`
                  : lang === 'zh'
                    ? '官方报告存在受限标签'
                    : 'Official label restriction found'}
              </div>
              <div className="mt-0.5 text-secondary">{estimatedCooldown}</div>
            </div>
          )}
        </div>

        {/* Right: Official Under the Hood JSON Decoder */}
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-primary">
              {lang === 'zh' ? '官方 Under the Hood 报告解码' : 'Under the Hood JSON decoder'}
            </h2>
            <a
              href="https://x.com/i/jf/under_the_hood"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-mono-num text-xs text-secondary hover:text-primary hover:underline"
            >
              <span>x.com/i/jf/under_the_hood</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-secondary">
            {lang === 'zh'
              ? '账号满 1 年且上月发帖 ≥ 10 条可在网页版 X 下载官方 JSON 报告，粘贴或拖入下方解析隐藏标签：'
              : 'Accounts ≥1 year old with ≥10 posts last month can download an official JSON export from X and inspect labels here:'}
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-hairline bg-subtle px-2.5 py-1.5 font-medium text-primary hover-surface">
              <Upload className="h-3.5 w-3.5 text-muted" />
              <span>{lang === 'zh' ? '选择 JSON 文件' : 'Upload JSON'}</span>
              <input
                type="file"
                accept=".json,application/json,text/plain"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileUpload(f);
                }}
              />
            </label>

            <button
              type="button"
              onClick={() => handleDecodeUth(SAMPLE_UNDER_THE_HOOD_JSON)}
              className="rounded-md border border-hairline px-2.5 py-1.5 text-secondary hover-surface hover:text-primary"
            >
              {lang === 'zh' ? '填入受限示例' : 'Load flagged sample'}
            </button>

            <button
              type="button"
              onClick={() =>
                handleDecodeUth(
                  JSON.stringify(
                    {
                      report_period: '2026-11',
                      account_labels: [],
                      post_level_visibility_filtering: [],
                      country_withheld_content: [],
                    },
                    null,
                    2,
                  ),
                )
              }
              className="rounded-md border border-hairline px-2.5 py-1.5 text-secondary hover-surface hover:text-primary"
            >
              {lang === 'zh' ? '填入正常示例' : 'Load clean sample'}
            </button>
          </div>

          <textarea
            value={uthText}
            onChange={(e) => handleDecodeUth(e.target.value)}
            rows={7}
            placeholder={
              lang === 'zh'
                ? '在此粘贴 JSON 内容（自动识别 SPAM_HIGH_RECALL、DoNotAmplify、SearchBlacklist、ReplyDeboost 等标签）'
                : 'Paste JSON content here (detects SPAM_HIGH_RECALL, DoNotAmplify, SearchBlacklist, ReplyDeboost)'
            }
            className="mt-3 w-full rounded-md border border-hairline bg-subtle p-3 font-mono-num text-xs text-primary placeholder:text-muted focus:border-strong focus:outline-none"
          />

          {uthAudit && (
            <div className="mt-4">
              <div
                className={`border-l-2 py-1 pl-3 text-xs leading-relaxed ${
                  uthAudit.status === 'restricted'
                    ? 'border-red-600 text-primary dark:border-red-400'
                    : uthAudit.status === 'unknown'
                      ? 'border-amber-600 text-secondary dark:border-amber-400'
                      : 'border-strong text-secondary'
                }`}
              >
                {uthAudit.summary[lang]}
              </div>

              {uthAudit.findings.length > 0 && (
                <div className="mt-3 divide-y divide-[var(--border-hairline)] border-t border-hairline">
                  {uthAudit.findings.map((f) => (
                    <div key={f.label} className="py-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="tone-danger font-mono-num font-semibold">{f.label}</span>
                        <span className="font-mono-num text-[11px] text-muted">{f.category}</span>
                      </div>
                      <p className="mt-1 text-secondary">{f.explanation[lang]}</p>
                      <p className="mt-1 text-primary">
                        {lang === 'zh' ? '处理：' : 'Fix: '}
                        {f.action[lang]}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* 3. Recovery SOP Checklist (Notion-style clean checklist) */}
      <section className="border-t border-hairline py-7">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-primary">
            {lang === 'zh' ? '解除限流与冷却步骤' : 'Recovery checklist'}
          </h2>
          <span className="text-xs text-muted">
            {lang === 'zh'
              ? '冷却期内再次触发违规会重置计时'
              : 'Repeating infractions during cooldown resets the timer'}
          </span>
        </div>

        <div className="mt-4 divide-y divide-[var(--border-hairline)] border-t border-hairline">
          {recoverySteps.map((step) => {
            const checked = Boolean(recoveryDone[step.id]);
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => setRecoveryDone((prev) => ({ ...prev, [step.id]: !prev[step.id] }))}
                className="hover-surface flex w-full items-start gap-3 py-3 text-left transition-colors"
              >
                <span
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                    checked
                      ? 'border-[var(--ink-primary)] bg-[var(--ink-primary)] text-[var(--bg-canvas)]'
                      : 'border-strong bg-transparent'
                  }`}
                >
                  {checked && <Check className="h-3 w-3" strokeWidth={2.5} />}
                </span>
                <div className="min-w-0">
                  <div
                    className={`text-[13px] font-medium ${
                      checked ? 'text-muted line-through' : 'text-primary'
                    }`}
                  >
                    {step.title[lang]}
                  </div>
                  <p className="mt-0.5 text-xs text-muted">{step.desc[lang]}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
