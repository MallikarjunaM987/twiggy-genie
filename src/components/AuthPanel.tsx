"use client";

import { useState } from "react";
import { ShieldCheck, Sparkles, UtensilsCrossed, Loader2 } from "lucide-react";
import { ALLERGEN_VALUES, CITIES, DIET_VALUES } from "@/lib/constants";
import type { UserProfile } from "@/types/app";

interface AuthPanelProps {
  onAuthenticated: (user: UserProfile) => void;
}

const DEMO_ACCOUNTS = [
  {
    email: "demo.veg@twiggy.app",
    label: "Aarav · Veg · No Peanut",
    city: "Bengaluru",
  },
  {
    email: "demo.jain@twiggy.app",
    label: "Meera · Jain · No Gluten",
    city: "Mumbai",
  },
  {
    email: "demo.nonveg@twiggy.app",
    label: "Rohan · Non-Veg · No Shellfish",
    city: "Hyderabad",
  },
];

export function AuthPanel({ onAuthenticated }: AuthPanelProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [budget, setBudget] = useState(500);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  async function submitAuth(payload: Record<string, unknown>, endpoint: string) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Authentication failed.");
        return;
      }
      onAuthenticated(data.user);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#f8f7f4] flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-2 bg-white rounded-3xl shadow-xl border border-stone-200 overflow-hidden">
        {/* Left brand panel */}
        <div className="bg-gradient-to-br from-[#fc8019] via-[#f97316] to-[#ea580c] text-white p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2.5 bg-white/15 backdrop-blur px-3.5 py-1.5 rounded-full text-sm font-medium mb-6">
              <UtensilsCrossed className="w-4 h-4" />
              Twiggy Genie · MCP Powered
            </div>
            <h1 className="text-3xl font-bold tracking-tight leading-tight">
              Order food with AI — safely, every time.
            </h1>
            <p className="mt-3 text-orange-50 text-sm leading-relaxed">
              Chat naturally in English or Hinglish. Every order passes strict
              server-side guardrails for your diet, allergens, closed restaurants,
              ₹2,000 confirmation gate, and prompt injections.
            </p>
          </div>

          <div className="mt-8 space-y-3 text-sm">
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-5 h-5 shrink-0 mt-0.5 text-orange-100" />
              <span>120 restaurants &amp; 3,000 dishes across 6 Indian cities</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Sparkles className="w-5 h-5 shrink-0 mt-0.5 text-orange-100" />
              <span>Remote Streamable HTTP MCP server at <code>/mcp</code></span>
            </div>
          </div>
        </div>

        {/* Right form panel */}
        <div className="p-7 md:p-8 flex flex-col justify-center">
          <div className="flex rounded-xl bg-stone-100 p-1 mb-5">
            <button
              type="button"
              onClick={() => { setMode("login"); setError(null); }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                mode === "login" ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => { setMode("signup"); setError(null); }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                mode === "signup" ? "bg-white text-stone-900 shadow-sm" : "text-stone-500"
              }`}
            >
              Sign Up
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 font-medium">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (mode === "login") {
                submitAuth({ email, password }, "/api/auth/login");
              } else {
                submitAuth(
                  { email, password, name, city, address, diet, allergens, budget },
                  "/api/auth/signup"
                );
              }
            }}
            className="space-y-3"
          >
            {mode === "signup" && (
              <div>
                <label className="text-xs font-medium text-stone-600">Full Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Priya Sharma"
                  className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                />
              </div>
            )}

            <div>
              <label className="text-xs font-medium text-stone-600">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
            </div>

            <div>
              <label className="text-xs font-medium text-stone-600">Password</label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••"
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
            </div>

            {mode === "signup" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-stone-600">City</label>
                    <select
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
                    >
                      {CITIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-stone-600">Diet</label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-400"
                    >
                      {DIET_VALUES.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="text-xs font-medium text-stone-600">Delivery Address</label>
                    <input
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Indiranagar, Bengaluru"
                      className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-stone-600">Budget (₹)</label>
                    <input
                      type="number"
                      min={100}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-stone-600">Allergens to block</label>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {ALLERGEN_VALUES.map((a) => {
                      const active = allergens.includes(a);
                      return (
                        <button
                          key={a}
                          type="button"
                          onClick={() => toggleAllergen(a)}
                          className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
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
              </>
            )}

            <button
              disabled={loading}
              type="submit"
              className="w-full mt-2 bg-[#fc8019] hover:bg-[#e56d0b] disabled:opacity-60 text-white font-semibold py-2.5 rounded-xl transition flex items-center justify-center gap-2 text-sm cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === "login" ? "Sign in to Twiggy Genie" : "Create Account"}
            </button>
          </form>

          {mode === "login" && (
            <div className="mt-5 pt-4 border-t border-stone-200">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500 mb-2">
                One-Click Demo Logins
              </p>
              <div className="space-y-1.5">
                {DEMO_ACCOUNTS.map((acct) => (
                  <button
                    key={acct.email}
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      submitAuth(
                        { email: acct.email, password: "twiggy-demo-password" },
                        "/api/auth/login"
                      )
                    }
                    className="w-full text-left px-3 py-2 rounded-xl border border-stone-200 hover:border-orange-300 hover:bg-orange-50/60 transition flex items-center justify-between text-xs cursor-pointer"
                  >
                    <span className="font-medium text-stone-800">{acct.label}</span>
                    <span className="text-stone-500">{acct.city}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
