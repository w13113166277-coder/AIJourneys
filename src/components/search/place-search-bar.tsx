'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { searchPoiCandidates } from '@/lib/api';
import type { PoiCandidate } from '@/lib/types';

interface PlaceSearchBarProps {
  /** 用户选中候选地点：外部负责地图飞行 + 重新加载附近 */
  onPick: (poi: PoiCandidate) => void;
}

/**
 * 顶部「地点搜索定位」条：输入关键词 → 防抖调用高德 POI 搜索 → 候选列表（名称+城市/区/地址）。
 * 未配置 Web 服务 Key / 无结果 / 服务异常均有明确提示。
 */
export function PlaceSearchBar({ onPick }: PlaceSearchBarProps) {
  const [input, setInput] = useState('');
  const [results, setResults] = useState<PoiCandidate[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [configured, setConfigured] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);
  const requestSeq = useRef(0);

  // 防抖 350ms 实时搜索
  useEffect(() => {
    const q = input.trim();
    if (!q) {
      setResults([]);
      setOpen(false);
      setSearched(false);
      setLoading(false);
      setError(null);
      return;
    }
    setLoading(true);
    const timer = setTimeout(() => {
      const seq = ++requestSeq.current;
      searchPoiCandidates(q)
        .then((res) => {
          if (seq !== requestSeq.current) return;
          setConfigured(res.configured);
          setResults(res.results);
          setError(null);
          setSearched(true);
          setOpen(true);
        })
        .catch((e: unknown) => {
          if (seq !== requestSeq.current) return;
          setError(e instanceof Error ? e.message : '搜索失败');
          setResults([]);
          setSearched(true);
          setOpen(true);
        })
        .finally(() => {
          if (seq === requestSeq.current) setLoading(false);
        });
    }, 350);
    return () => clearTimeout(timer);
  }, [input]);

  const pick = (poi: PoiCandidate) => {
    setInput('');
    setResults([]);
    setOpen(false);
    onPick(poi);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (results.length > 0) pick(results[0]);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="relative min-w-0 flex-1">
      <div className="flex items-center gap-1.5 rounded-full bg-white/95 py-2 pl-3.5 pr-1.5 shadow-[0_4px_16px_rgba(15,46,34,0.12)] backdrop-blur">
        {loading ? (
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-mint" />
        ) : (
          <Search className="h-4 w-4 shrink-0 text-mint" />
        )}
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (results.length > 0 || searched) setOpen(true);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder="想去哪里玩？搜城市/景区/地址"
          aria-label="搜索地点"
          className="h-6 min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-[#a9bdb1]"
        />
        {input && (
          <button
            type="button"
            onClick={() => {
              setInput('');
              setOpen(false);
            }}
            aria-label="清空搜索"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-soft active:bg-mint/10"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {open && input.trim() && (
        <div className="absolute inset-x-0 top-full z-[1005] mt-2 overflow-hidden rounded-2xl bg-white shadow-[0_12px_32px_rgba(15,46,34,0.16)]">
          {!configured ? (
            <p className="px-4 py-3.5 text-xs leading-relaxed text-ink-soft">
              地点搜索暂未开放：需要管理员在后台「系统配置」中填写高德 Web 服务 Key 后可用。
            </p>
          ) : error ? (
            <p className="px-4 py-3.5 text-xs leading-relaxed text-ink-soft">{error}，请稍后再试</p>
          ) : results.length === 0 && searched && !loading ? (
            <p className="px-4 py-3.5 text-xs leading-relaxed text-ink-soft">
              没有找到「{input.trim()}」相关的地点，换个关键词试试～
            </p>
          ) : (
            <ul className="max-h-[280px] overflow-y-auto py-1">
              {results.map((poi, i) => (
                <li key={`${poi.name}-${poi.lng}-${poi.lat}-${i}`}>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => pick(poi)}
                    className="flex w-full items-start gap-2.5 px-4 py-2.5 text-left transition active:bg-mint/10"
                  >
                    <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-coral" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-ink">{poi.name}</span>
                      <span className="block truncate text-xs text-ink-soft">
                        {[poi.city, poi.district, poi.address].filter(Boolean).join(' · ') || '暂无地址信息'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
