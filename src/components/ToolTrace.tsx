"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight, Wrench, ShieldAlert, CheckCircle2, Loader2 } from "lucide-react";
import type { ToolTrace } from "@/types/app";

export function ToolTraceList({ tools }: { tools: ToolTrace[] }) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (!tools || tools.length === 0) return null;

  return (
    <div className="mb-2.5 flex flex-col gap-1.5">
      <div className="flex flex-wrap gap-1.5">
        {tools.map((tool) => {
          const isOpen = expanded === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => setExpanded(isOpen ? null : tool.id)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono border transition cursor-pointer ${
                tool.running
                  ? "bg-orange-50 border-orange-200 text-orange-700"
                  : tool.isError
                    ? "bg-red-50 border-red-200 text-red-700"
                    : "bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100"
              }`}
            >
              {tool.running ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : tool.isError ? (
                <ShieldAlert className="w-3 h-3 text-red-600" />
              ) : (
                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
              )}
              <Wrench className="w-2.5 h-2.5 opacity-60" />
              <span className="font-semibold">{tool.name}</span>
              {typeof tool.durationMs === "number" && (
                <span className="opacity-60">{tool.durationMs}ms</span>
              )}
              {isOpen ? (
                <ChevronDown className="w-3 h-3 opacity-60" />
              ) : (
                <ChevronRight className="w-3 h-3 opacity-60" />
              )}
            </button>
          );
        })}
      </div>

      {expanded && (() => {
        const selected = tools.find((t) => t.id === expanded);
        if (!selected) return null;
        return (
          <div className="rounded-xl bg-stone-900 text-stone-100 p-3 text-[11px] font-mono overflow-x-auto max-h-56 overflow-y-auto border border-stone-700">
            <div className="text-orange-300 font-semibold mb-1">
              {selected.name} — args
            </div>
            <pre className="whitespace-pre-wrap break-all text-stone-300 mb-2">
              {JSON.stringify(selected.args, null, 2)}
            </pre>
            {selected.result !== undefined && (
              <>
                <div className={`font-semibold mb-1 ${selected.isError ? "text-red-400" : "text-emerald-400"}`}>
                  result {selected.isError ? "(blocked / error)" : "(ok)"}
                </div>
                <pre className="whitespace-pre-wrap break-all text-stone-200">
                  {JSON.stringify(selected.result, null, 2)}
                </pre>
              </>
            )}
          </div>
        );
      })()}
    </div>
  );
}
