"use client";

import { useState } from "react";
import { X, Loader2, ShieldCheck, KeyRound, Copy, Check } from "lucide-react";
import { ALLERGEN_VALUES, CITIES, DIET_VALUES } from "@/lib/constants";
import type { UserProfile } from "@/types/app";

interface ProfileModalProps {
  user: UserProfile;
  onClose: () => void;
  onSaved: (user: UserProfile) => void;
}

export function ProfileModal({ user, onClose, onSaved }: ProfileModalProps) {
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.budget);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [generatingToken, setGeneratingToken] = useState(false);
  const [copiedField, setCopiedField] = useState<"token" | "config" | null>(null);

  async function generateMcpToken() {
    setGeneratingToken(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/token", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to generate MCP token.");
        return;
      }
      setMcpToken(data.token);
    } finally {
      setGeneratingToken(false);
    }
  }

  async function copyText(text: string, field: "token" | "config") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }

  const mcpUrl =
    typeof window !== "undefined" ? `${window.location.origin}/mcp` : "/mcp";
  const mcpConfigJson = mcpToken
    ? JSON.stringify(
        {
          mcpServers: {
            "twiggy-genie": {
              url: mcpUrl,
              headers: {
                Authorization: `Bearer ${mcpToken}`,
              },
            },
          },
        },
        null,
        2
      )
    : "";

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, city, address, diet, allergens, budget }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Failed to update profile.");
        return;
      }
      onSaved(data.user);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl border border-stone-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-[#fc8019]" />
            <h2 className="text-base font-bold text-stone-900">
              Profile &amp; Safety Guardrails
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={save} className="space-y-3.5">
          <div>
            <label className="text-xs font-medium text-stone-600">Name</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-stone-600">City</label>
              <select
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-medium text-stone-600">Diet Rule</label>
              <select
                value={diet}
                onChange={(e) => setDiet(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
              >
                {DIET_VALUES.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-medium text-stone-600">Delivery Address</label>
            <input
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-stone-600">Default Budget (₹)</label>
            <input
              type="number"
              min={100}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-stone-600">
              Allergens Strictly Blocked in Code
            </label>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ALLERGEN_VALUES.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium border transition cursor-pointer ${
                      active
                        ? "bg-red-50 border-red-300 text-red-700"
                        : "bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100"
                    }`}
                  >
                    {a.replace("_", " ")}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl bg-[#fc8019] hover:bg-[#e56d0b] text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Save Guardrails
            </button>
          </div>
        </form>

        {/* Connect External MCP Client */}
        <div className="mt-5 pt-4 border-t border-stone-200 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-stone-800">
              <KeyRound className="w-3.5 h-3.5 text-[#fc8019]" />
              Connect External MCP Client
            </div>
            <button
              type="button"
              disabled={generatingToken}
              onClick={generateMcpToken}
              className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              {generatingToken && <Loader2 className="w-3 h-3 animate-spin" />}
              {mcpToken ? "Rotate Token" : "Generate Token"}
            </button>
          </div>
          <p className="text-[11px] text-stone-500">
            Use Streamable HTTP at <code className="font-mono text-orange-700">{mcpUrl}</code> in MCP Inspector, Cursor, or Claude Desktop.
          </p>

          {mcpToken && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 rounded-xl bg-stone-50 border border-stone-200 px-2.5 py-1.5">
                <code className="text-[10px] font-mono text-stone-700 truncate flex-1">
                  {mcpToken}
                </code>
                <button
                  type="button"
                  onClick={() => copyText(mcpToken, "token")}
                  className="shrink-0 inline-flex items-center gap-1 text-[10px] font-semibold text-orange-700 hover:text-orange-900 cursor-pointer"
                >
                  {copiedField === "token" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedField === "token" ? "Copied" : "Token"}
                </button>
              </div>
              <div className="relative rounded-xl bg-stone-900 text-stone-200 p-2.5 text-[10px] font-mono">
                <pre className="overflow-x-auto whitespace-pre-wrap break-all">{mcpConfigJson}</pre>
                <button
                  type="button"
                  onClick={() => copyText(mcpConfigJson, "config")}
                  className="absolute top-2 right-2 px-2 py-0.5 rounded bg-stone-700 hover:bg-stone-600 text-white text-[10px] font-sans font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedField === "config" ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copiedField === "config" ? "Copied" : "Copy JSON"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
