"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Send,
  UtensilsCrossed,
  ShieldCheck,
  Store,
  LogOut,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  Loader2,
  Sun,
  ShoppingBag,
  X,
  Users,
} from "lucide-react";
import { AuthPanel } from "./AuthPanel";
import { LiveCartPanel } from "./LiveCartPanel";
import { ProfileModal } from "./ProfileModal";
import { BrowseDrawer } from "./BrowseDrawer";
import { GroupOrderModal } from "./GroupOrderModal";
import { ToolTraceList } from "./ToolTrace";
import type {
  CartView,
  ChatMessage,
  OrderView,
  SuggestionsData,
  ToolTrace,
  UserProfile,
} from "@/types/app";

// Minimal markdown-lite renderer for bold, inline code, and line breaks (safe — no innerHTML)
function FormattedText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1 text-sm leading-relaxed">
      {lines.map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1.5" />;
        const segments = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
        return (
          <p key={i} className="whitespace-pre-wrap break-words">
            {segments.map((seg, j) => {
              if (seg.startsWith("**") && seg.endsWith("**")) {
                return (
                  <strong key={j} className="font-semibold text-stone-950">
                    {seg.slice(2, -2)}
                  </strong>
                );
              }
              if (seg.startsWith("`") && seg.endsWith("`")) {
                return (
                  <code
                    key={j}
                    className="px-1 py-0.5 rounded bg-stone-100 text-[12px] font-mono text-orange-700"
                  >
                    {seg.slice(1, -1)}
                  </code>
                );
              }
              return <span key={j}>{seg}</span>;
            })}
          </p>
        );
      })}
    </div>
  );
}

export function TwiggyGenieApp() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionsData | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showBrowse, setShowBrowse] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showMobileCart, setShowMobileCart] = useState(false);

  // Bonus: Voice ordering (Web Speech API)
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const refreshCart = useCallback(async () => {
    const res = await fetch("/api/cart");
    if (res.ok) {
      const data = await res.json();
      setCart(data);
    }
  }, []);

  const refreshOrders = useCallback(async () => {
    const res = await fetch("/api/orders");
    if (res.ok) {
      const data = await res.json();
      setOrders(data.orders ?? []);
    }
  }, []);

  const refreshSuggestions = useCallback(async (city: string) => {
    const res = await fetch(`/api/suggestions?city=${encodeURIComponent(city)}`);
    if (res.ok) {
      const data = await res.json();
      setSuggestions(data);
    }
  }, []);

  // Check existing session cookie on mount
  useEffect(() => {
    fetch("/api/profile")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) {
          setUser(data.user);
        }
      })
      .finally(() => setAuthChecked(true));
  }, []);

  // Load user cart, orders, and contextual suggestions after sign-in
  useEffect(() => {
    if (!user) return;
    refreshCart();
    refreshOrders();
    refreshSuggestions(user.city);
  }, [user, refreshCart, refreshOrders, refreshSuggestions]);

  // G3: Subscribe to SSE live tracking for the most recent active order
  const activeOrderId = orders.find(
    (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
  )?.order_id;

  useEffect(() => {
    if (!user || !activeOrderId) return;
    const source = new EventSource(`/api/orders/${activeOrderId}/stream`);
    source.onmessage = (event) => {
      try {
        const updated: OrderView = JSON.parse(event.data);
        setOrders((prev) =>
          prev.map((o) => (o.order_id === updated.order_id ? updated : o))
        );
      } catch {
        // ignore malformed chunk
      }
    };
    source.onerror = () => {
      source.close();
    };
    return () => source.close();
  }, [user, activeOrderId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  function speak(text: string) {
    if (!speakReplies || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const clean = text.replace(/[*`#]/g, "").slice(0, 320);
    const utt = new SpeechSynthesisUtterance(clean);
    utt.lang = "en-IN";
    window.speechSynthesis.speak(utt);
  }

  function toggleVoice() {
    if (typeof window === "undefined") return;
    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechRec = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Voice input requires a Chromium browser (Chrome/Edge).");
      return;
    }

    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? input).trim();
    if (!text || sending || !user) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: text,
    };
    const assistantId = `a_${Date.now()}`;
    const assistantPlaceholder: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      toolCalls: [],
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, assistantPlaceholder]);
    setInput("");
    setSending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text();
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? { ...m, content: `Something went wrong: ${errText || res.statusText}` }
              : m
          )
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let streamedText = "";
      let tracedTools: ToolTrace[] = [];

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          if (!jsonStr) continue;

          try {
            const evt = JSON.parse(jsonStr);
            if (evt.type === "tool_start") {
              tracedTools = [
                ...tracedTools,
                {
                  id: evt.data.id,
                  name: evt.data.name,
                  args: evt.data.args,
                  running: true,
                },
              ];
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, toolCalls: [...tracedTools] } : m
                )
              );
            } else if (evt.type === "tool_end") {
              tracedTools = tracedTools.map((t) =>
                t.id === evt.data.id ? { ...evt.data, running: false } : t
              );
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, toolCalls: [...tracedTools] } : m
                )
              );
              // Keep live cart & orders synced immediately after MCP mutations
              if (
                evt.data.name === "add_to_cart" ||
                evt.data.name === "place_order" ||
                evt.data.name === "cancel_order"
              ) {
                refreshCart();
                if (evt.data.name !== "add_to_cart") refreshOrders();
              }
            } else if (evt.type === "token") {
              streamedText += evt.data.text ?? "";
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId ? { ...m, content: streamedText } : m
                )
              );
            } else if (evt.type === "done") {
              const finalText = evt.data.reply ?? streamedText;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? {
                        ...m,
                        content: finalText,
                        toolCalls: evt.data.toolCalls ?? tracedTools,
                        latencyMs: evt.data.latencyMs,
                        costUsd: evt.data.usage?.estimatedCostUsd,
                      }
                    : m
                )
              );
              speak(finalText);
              refreshCart();
              refreshOrders();
            } else if (evt.type === "error") {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantId
                    ? { ...m, content: `Error: ${evt.data.message}` }
                    : m
                )
              );
            }
          } catch {
            // ignore partial JSON frame
          }
        }
      }
    } finally {
      setSending(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setMessages([]);
    setCart(null);
    setOrders([]);
  }

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f7f4]">
        <Loader2 className="w-6 h-6 animate-spin text-[#fc8019]" />
      </div>
    );
  }

  if (!user) {
    return <AuthPanel onAuthenticated={(u) => setUser(u)} />;
  }

  return (
    <div className="h-screen flex flex-col bg-[#f8f7f4]">
      {/* Top Bar */}
      <header className="h-14 shrink-0 bg-white border-b border-stone-200 px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#fc8019] text-white flex items-center justify-center shrink-0">
            <UtensilsCrossed className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-stone-900 leading-tight flex items-center gap-2">
              Twiggy Genie
              <span className="hidden sm:inline-block text-[10px] font-mono font-semibold bg-orange-50 text-orange-700 px-1.5 py-0.5 rounded border border-orange-200">
                /mcp
              </span>
            </div>
            <p className="text-[11px] text-stone-500 truncate">
              {user.city} · {user.address}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            title="Profile & safety guardrails"
            className="sm:hidden p-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setShowProfile(true)}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold hover:bg-emerald-100 transition cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {user.diet}
            {user.allergens.length > 0 && ` · no ${user.allergens.join(", ")}`}
          </button>

          <button
            type="button"
            onClick={() => setShowMobileCart(true)}
            className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-orange-50 border border-orange-200 text-orange-700 text-xs font-semibold cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            {cart?.items.reduce((s, i) => s + i.quantity, 0) ?? 0}
          </button>

          <button
            type="button"
            onClick={() => setShowGroupModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-800 transition cursor-pointer"
            title="Start a shareable group order"
          >
            <Users className="w-3.5 h-3.5 text-[#fc8019]" />
            <span className="hidden sm:inline">Group</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBrowse(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-800 transition cursor-pointer"
          >
            <Store className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Browse</span>
          </button>

          <button
            type="button"
            onClick={() => setSpeakReplies((v) => !v)}
            title={speakReplies ? "Mute voice replies" : "Read replies aloud"}
            className={`p-1.5 rounded-xl border transition cursor-pointer ${
              speakReplies
                ? "bg-orange-50 border-orange-300 text-orange-700"
                : "bg-white border-stone-200 text-stone-500 hover:bg-stone-50"
            }`}
          >
            {speakReplies ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            title="Log out"
            className="p-1.5 rounded-xl border border-stone-200 bg-white text-stone-500 hover:text-red-600 hover:border-red-200 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="flex-1 min-h-0 grid lg:grid-cols-[1fr_360px]">
        {/* Chat Column */}
        <main className="flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto px-4 py-6">
            <div className="max-w-3xl mx-auto space-y-5">
              {messages.length === 0 ? (
                <div className="py-10 text-center space-y-5">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-orange-50 border border-orange-200 text-orange-700 text-xs font-semibold">
                    <Sparkles className="w-3.5 h-3.5" />
                    AI Assistant powered by Twiggy MCP tools
                  </div>
                  <h2 className="text-2xl sm:text-3xl font-bold text-stone-900 tracking-tight">
                    What are you craving, {user.name.split(" ")[0]}?
                  </h2>
                  <p className="text-sm text-stone-500 max-w-lg mx-auto">
                    Ask in English or Hinglish. Your diet (<strong>{user.diet}</strong>),
                    allergens (<strong>{user.allergens.length > 0 ? user.allergens.join(", ") : "none"}</strong>),
                    and ₹2,000 confirmation gate are enforced server-side.
                  </p>

                  {/* Contextual time-of-day / weather headline (Bonus) */}
                  {suggestions?.contextual && (
                    <div className="inline-flex items-center gap-1.5 text-xs text-stone-600 bg-white border border-stone-200 px-3 py-1.5 rounded-full shadow-xs">
                      <Sun className="w-3.5 h-3.5 text-amber-500" />
                      {suggestions.contextual.headline}
                    </div>
                  )}

                  {/* Quick Prompt Chips */}
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    {suggestions?.preferences?.usual_prompt && (
                      <button
                        type="button"
                        onClick={() => sendMessage(suggestions.preferences!.usual_prompt!)}
                        className="px-3.5 py-2 rounded-2xl bg-orange-50 border border-orange-300 text-orange-800 text-xs font-semibold hover:bg-orange-100 transition cursor-pointer"
                      >
                        ★ {suggestions.preferences.usual_prompt}
                      </button>
                    )}
                    {(suggestions?.contextual.prompts ?? [
                      "Order something spicy under ₹300 that arrives in 30 minutes",
                      "Light healthy lunch safe for my profile",
                      "Kuch chatpata batao under ₹250",
                    ]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => sendMessage(p)}
                        className="px-3.5 py-2 rounded-2xl bg-white border border-stone-200 hover:border-orange-300 hover:bg-orange-50/40 text-stone-700 text-xs font-medium shadow-xs transition cursor-pointer"
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[88%] sm:max-w-[80%] rounded-2xl px-4 py-3 ${
                        msg.role === "user"
                          ? "bg-[#fc8019] text-white shadow-sm"
                          : "bg-white border border-stone-200 text-stone-800 shadow-xs"
                      }`}
                    >
                      {msg.role === "assistant" && msg.toolCalls && msg.toolCalls.length > 0 && (
                        <ToolTraceList tools={msg.toolCalls} />
                      )}

                      {msg.content ? (
                        msg.role === "user" ? (
                          <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                        ) : (
                          <FormattedText text={msg.content} />
                        )
                      ) : (
                        <div className="flex items-center gap-1 py-1">
                          <span className="w-2 h-2 rounded-full bg-orange-400 typing-dot" />
                          <span className="w-2 h-2 rounded-full bg-orange-400 typing-dot" />
                          <span className="w-2 h-2 rounded-full bg-orange-400 typing-dot" />
                        </div>
                      )}

                      {msg.role === "assistant" && typeof msg.latencyMs === "number" && (
                        <div className="mt-2 pt-1.5 border-t border-stone-100 flex items-center gap-3 text-[10px] text-stone-400 font-mono">
                          <span>{(msg.latencyMs / 1000).toFixed(1)}s</span>
                          {msg.toolCalls && <span>{msg.toolCalls.length} tools</span>}
                          {typeof msg.costUsd === "number" && (
                            <span>${msg.costUsd.toFixed(5)}</span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
              <div ref={bottomRef} />
            </div>
          </div>

          {/* Composer */}
          <div className="border-t border-stone-200 bg-white px-4 py-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="max-w-3xl mx-auto flex items-center gap-2"
            >
              <button
                type="button"
                onClick={toggleVoice}
                title="Voice ordering"
                className={`p-2.5 rounded-xl border transition cursor-pointer shrink-0 ${
                  listening
                    ? "bg-red-50 border-red-300 text-red-600 animate-pulse"
                    : "bg-stone-50 border-stone-200 text-stone-600 hover:bg-stone-100"
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                disabled={sending}
                placeholder='Try: "spicy veg under ₹300 in 30 mins" or "make it two"...'
                className="flex-1 rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400 bg-stone-50/50"
              />

              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="px-4 py-2.5 rounded-xl bg-[#fc8019] hover:bg-[#e56d0b] disabled:opacity-50 text-white font-semibold text-sm flex items-center gap-1.5 transition cursor-pointer shrink-0"
              >
                {sending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </main>

        {/* Live Cart & Orders Sidebar */}
        <div className="hidden lg:block min-h-0">
          <LiveCartPanel
            cart={cart}
            orders={orders}
            onRefreshCart={refreshCart}
            onRefreshOrders={refreshOrders}
            onOrderPlaced={(o) => setOrders((prev) => [o, ...prev])}
          />
        </div>
      </div>

      {showProfile && (
        <ProfileModal
          user={user}
          onClose={() => setShowProfile(false)}
          onSaved={(updated) => {
            setUser(updated);
            refreshCart();
            refreshSuggestions(updated.city);
          }}
        />
      )}

      {showBrowse && (
        <BrowseDrawer
          user={user}
          onClose={() => setShowBrowse(false)}
          onCartUpdated={refreshCart}
        />
      )}

      {showGroupModal && (
        <GroupOrderModal
          user={user}
          cart={cart}
          onClose={() => setShowGroupModal(false)}
        />
      )}

      {showMobileCart && (
        <div className="lg:hidden fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex justify-end">
          <div className="w-full max-w-sm h-full bg-white flex flex-col shadow-2xl">
            <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between">
              <span className="text-sm font-bold text-stone-900">Cart &amp; Orders</span>
              <button
                type="button"
                onClick={() => setShowMobileCart(false)}
                className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">
              <LiveCartPanel
                cart={cart}
                orders={orders}
                onRefreshCart={refreshCart}
                onRefreshOrders={refreshOrders}
                onOrderPlaced={(o) => setOrders((prev) => [o, ...prev])}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
