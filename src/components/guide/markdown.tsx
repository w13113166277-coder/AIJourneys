'use client';

import React from 'react';

/**
 * 轻量 Markdown 渲染：支持 # 标题 / 列表 / 粗体 / 引用 / 分隔线 / 表格退化段落。
 * 仅渲染受控的 AI 攻略文本（React 转义，无 XSS 风险）。
 */
export function Markdown({ text }: { text: string }): React.ReactElement {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-3 text-[13.5px] leading-relaxed text-ink">
      {blocks.map((block, i) => (
        <Block key={i} block={block} />
      ))}
    </div>
  );
}

function Block({ block }: { block: string }): React.ReactElement {
  const lines = block.split('\n').filter((l) => l.trim() !== '');
  const first = lines[0] ?? '';

  const heading = first.match(/^(#{1,4})\s+(.*)$/);
  if (heading) {
    const level = heading[1].length;
    const content = <Inline text={heading[2]} />;
    const head = level <= 2 ? (
      <h3 className="pt-1 text-[15px] font-bold text-ink">{content}</h3>
    ) : (
      <h4 className="pt-0.5 text-[13.5px] font-bold text-ink">{content}</h4>
    );
    // 标题与正文之间可能只有单个换行（无空行），正文不能丢
    const rest = lines.slice(1);
    if (rest.length === 0) return head;
    return (
      <div className="space-y-3">
        {head}
        <Block block={rest.join('\n')} />
      </div>
    );
  }

  if (/^(-{3,}|\*{3,})$/.test(first.trim())) {
    return <hr className="border-ink/10" />;
  }

  const isList = lines.every((l) => /^\s*([-*•]|\d+[.、)])\s+/.test(l));
  if (isList) {
    const ordered = /^\s*\d+[.、)]/.test(first);
    const items = lines.map((l, idx) => (
      <li key={idx} className="pl-0.5">
        <Inline text={l.replace(/^\s*([-*•]|\d+[.、)])\s+/, '')} />
      </li>
    ));
    return ordered ? (
      <ol className="list-decimal space-y-1 pl-5 marker:text-mint-deep marker:font-semibold">{items}</ol>
    ) : (
      <ul className="list-disc space-y-1 pl-5 marker:text-mint">{items}</ul>
    );
  }

  if (first.startsWith('>')) {
    return (
      <blockquote className="rounded-xl border-l-4 border-mint/50 bg-mint/5 px-3 py-2 text-ink-soft">
        <Inline text={lines.map((l) => l.replace(/^>\s?/, '')).join(' ')} />
      </blockquote>
    );
  }

  return (
    <p className="whitespace-pre-wrap">
      {lines.map((l, idx) => (
        <React.Fragment key={idx}>
          {idx > 0 && <br />}
          <Inline text={l} />
        </React.Fragment>
      ))}
    </p>
  );
}

/** 行内：**粗体** / `代码` */
function Inline({ text }: { text: string }): React.ReactElement {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return (
    <>
      {parts.map((p, i) => {
        if (p.startsWith('**') && p.endsWith('**')) {
          return (
            <strong key={i} className="font-semibold text-ink">
              {p.slice(2, -2)}
            </strong>
          );
        }
        if (p.startsWith('`') && p.endsWith('`')) {
          return (
            <code key={i} className="rounded bg-ink/5 px-1 py-0.5 text-[12px] text-mint-deep">
              {p.slice(1, -1)}
            </code>
          );
        }
        return <React.Fragment key={i}>{p}</React.Fragment>;
      })}
    </>
  );
}
