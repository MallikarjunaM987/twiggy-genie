"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Users,
  Copy,
  Check,
  ArrowLeft,
  Plus,
  Minus,
  ShoppingBag,
  AlertTriangle,
  Loader2,
  Star,
} from "lucide-react";

interface MenuDish {
  id: string;
  name: string;
  price: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  rating: number;
}

interface ParticipantView {
  name: string;
  subtotal: number;
  items: Array<{
    dish_id: string;
    dish_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
    veg_type: string;
  }>;
}

interface GroupOrderData {
  id: string;
  title: string;
  status: string;
  is_host: boolean;
  host: { name: string; diet: string; allergens: string[] };
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    description: string;
    rating: number;
    is_open: boolean;
  };
  menu: MenuDish[];
  participants: ParticipantView[];
  total_items: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  requires_high_value_confirmation: boolean;
}

export function GroupOrderPage({ groupId }: { groupId: string }) {
  const router = useRouter();
  const [data, setData] = useState<GroupOrderData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [friendName, setFriendName] = useState("");
  const [copied, setCopied] = useState(false);
  const [busyDish, setBusyDish] = useState<string | null>(null);
  const [checkingOut, setCheckingOut] = useState(false);
  const [blocked, setBlocked] = useState<Array<{ dish_name: string; reason: string }>>([]);

  useEffect(() => {
    const saved = localStorage.getItem("twiggy_friend_name");
    if (saved) setFriendName(saved);
  }, []);

  const fetchGroup = useCallback(async () => {
    try {
      const res = await fetch(`/api/group-orders/${groupId}`);
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Group order not found.");
        return;
      }
      setData(json as GroupOrderData);
    } catch {
      setError("Failed to load group order.");
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useEffect(() => {
    fetchGroup();
    const interval = setInterval(fetchGroup, 4000);
    return () => clearInterval(interval);
  }, [fetchGroup]);

  function saveName(name: string) {
    setFriendName(name);
    if (name.trim()) localStorage.setItem("twiggy_friend_name", name.trim());
  }

  function getMyQty(dishId: string): number {
    if (!data || !friendName.trim()) return 0;
    const p = data.participants.find(
      (x) => x.name.toLowerCase() === friendName.trim().toLowerCase()
    );
    return p?.items.find((i) => i.dish_id === dishId)?.quantity ?? 0;
  }

  async function updateDish(dishId: string, nextQty: number) {
    const cleanName = friendName.trim();
    if (!cleanName) {
      setError("Enter your name first so everyone knows which items are yours!");
      return;
    }
    setBusyDish(dishId);
    setError(null);
    try {
      const res = await fetch(`/api/group-orders/${groupId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participant_name: cleanName,
          dish_id: dishId,
          quantity: Math.max(0, nextQty),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Could not update item.");
        return;
      }
      await fetchGroup();
    } finally {
      setBusyDish(null);
    }
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  async function handleCheckout() {
    setCheckingOut(true);
    setError(null);
    setBlocked([]);
    try {
      const res = await fetch(`/api/group-orders/${groupId}/checkout`, {
        method: "POST",
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Could not load group order into cart.");
        return;
      }
      if (json.blocked && json.blocked.length > 0) {
        setBlocked(json.blocked);
      } else {
        router.push("/");
      }
    } finally {
      setCheckingOut(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f8f7f4]">
        <Loader2 className="w-6 h-6 animate-spin text-[#fc8019]" />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#f8f7f4] p-6 text-center">
        <p className="text-base font-bold text-stone-800">{error ?? "Group order not found"}</p>
        <Link href="/" className="mt-4 text-sm font-semibold text-orange-600 hover:underline">
          ← Back to Twiggy Genie
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f7f4]">
      <header className="bg-white border-b border-stone-200 px-4 py-3 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2 rounded-xl border border-stone-200 hover:bg-stone-50"
              title="Back to Genie"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div>
              <h1 className="text-sm font-bold text-stone-900 flex items-center gap-2">
                <Users className="w-4 h-4 text-[#fc8019]" />
                {data.title}
                <span className="text-[10px] font-mono bg-orange-50 text-orange-700 border border-orange-200 px-1.5 py-0.5 rounded">
                  {data.id}
                </span>
              </h1>
              <p className="text-xs text-stone-500">
                {data.restaurant.name} · {data.restaurant.city} · Host: {data.host.name}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={copyShareLink}
            className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? "Link Copied!" : "Copy Share Link"}
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 grid lg:grid-cols-[1fr_360px] gap-5">
        {/* Menu */}
        <section className="space-y-4">
          <div className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-stone-900">{data.restaurant.name}</h2>
                <span className="inline-flex items-center gap-0.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg">
                  <Star className="w-3 h-3 fill-current" /> {data.restaurant.rating}
                </span>
                {!data.restaurant.is_open && (
                  <span className="text-[10px] font-bold bg-red-100 text-red-700 px-2 py-0.5 rounded">
                    CLOSED
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 mt-0.5">{data.restaurant.cuisine} · Auto-updates live</p>
            </div>

            <div className="sm:w-56">
              <label className="text-[10px] font-semibold uppercase text-stone-500">Your Name</label>
              <input
                value={friendName}
                onChange={(e) => saveName(e.target.value)}
                placeholder="e.g. Priya"
                className="mt-0.5 w-full rounded-xl border border-stone-300 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs font-medium text-red-700">
              {error}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-3">
            {data.menu.map((dish) => {
              const qty = getMyQty(dish.id);
              return (
                <div
                  key={dish.id}
                  className="bg-white rounded-2xl border border-stone-200 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`inline-block w-2.5 h-2.5 rounded-sm shrink-0 ${
                          dish.veg_type === "veg"
                            ? "bg-emerald-500"
                            : dish.veg_type === "egg"
                              ? "bg-amber-400"
                              : "bg-red-500"
                        }`}
                      />
                      <span className="text-xs font-bold text-stone-900 truncate">{dish.name}</span>
                    </div>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      ₹{dish.price} · Spice {dish.spice_level}/5
                      {dish.jain_friendly ? " · Jain" : ""}
                      {dish.allergens.length > 0 ? ` · ${dish.allergens.join(", ")}` : ""}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {qty === 0 ? (
                      <button
                        type="button"
                        disabled={busyDish === dish.id || !data.restaurant.is_open}
                        onClick={() => updateDish(dish.id, 1)}
                        className="px-3 py-1.5 rounded-xl bg-[#fc8019] hover:bg-[#e56d0b] disabled:opacity-40 text-white text-xs font-semibold cursor-pointer"
                      >
                        {busyDish === dish.id ? "..." : "Add"}
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={busyDish === dish.id}
                          onClick={() => updateDish(dish.id, qty - 1)}
                          className="w-7 h-7 rounded-lg border border-stone-200 flex items-center justify-center hover:bg-stone-50 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-xs font-bold w-5 text-center">{qty}</span>
                        <button
                          type="button"
                          disabled={busyDish === dish.id}
                          onClick={() => updateDish(dish.id, qty + 1)}
                          className="w-7 h-7 rounded-lg border border-stone-200 flex items-center justify-center hover:bg-stone-50 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Live Group Split Panel */}
        <aside className="bg-white rounded-2xl border border-stone-200 p-4 h-fit sticky top-20 space-y-4">
          <div className="flex items-center justify-between pb-2.5 border-b border-stone-100">
            <h3 className="text-sm font-bold text-stone-900 flex items-center gap-1.5">
              <ShoppingBag className="w-4 h-4 text-[#fc8019]" />
              Shared Cart ({data.total_items})
            </h3>
            <span className="text-[11px] text-stone-500">
              {data.participants.length} {data.participants.length === 1 ? "person" : "people"}
            </span>
          </div>

          {data.participants.length === 0 ? (
            <p className="text-xs text-stone-400 text-center py-6">
              No items yet. Enter your name and add a dish!
            </p>
          ) : (
            <div className="space-y-3 max-h-72 overflow-y-auto">
              {data.participants.map((p) => (
                <div key={p.name} className="rounded-xl bg-stone-50 border border-stone-100 p-2.5">
                  <div className="flex justify-between text-xs font-bold text-stone-900 mb-1">
                    <span>{p.name}</span>
                    <span>₹{p.subtotal}</span>
                  </div>
                  <div className="space-y-0.5 text-[11px] text-stone-600">
                    {p.items.map((item) => (
                      <div key={item.dish_id} className="flex justify-between">
                        <span>{item.quantity}× {item.dish_name}</span>
                        <span>₹{item.line_total}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {data.requires_high_value_confirmation && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>Group total exceeds ₹2,000 — host will confirm again before placing.</span>
            </div>
          )}

          {blocked.length > 0 && (
            <div className="rounded-xl bg-red-50 border border-red-200 p-3 space-y-1.5 text-[11px] text-red-800">
              <p className="font-bold">Host safety guardrails blocked {blocked.length} item(s):</p>
              {blocked.map((b, i) => (
                <p key={i}>• <strong>{b.dish_name}:</strong> {b.reason}</p>
              ))}
              <Link href="/" className="inline-block mt-1 font-semibold underline">
                Open safe items in my cart →
              </Link>
            </div>
          )}

          <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 text-xs space-y-1">
            <div className="flex justify-between text-stone-600">
              <span>Subtotal</span><span>₹{data.subtotal}</span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span>Delivery</span><span>{data.delivery_fee === 0 ? "FREE" : `₹${data.delivery_fee}`}</span>
            </div>
            <div className="flex justify-between text-stone-600">
              <span>Taxes (5% GST)</span><span>₹{data.taxes}</span>
            </div>
            <div className="flex justify-between font-bold text-stone-900 text-sm pt-1.5 border-t border-stone-200">
              <span>Total</span><span>₹{data.total}</span>
            </div>
          </div>

          {data.is_host ? (
            <button
              type="button"
              disabled={checkingOut || data.total_items === 0}
              onClick={handleCheckout}
              className="w-full py-2.5 rounded-xl bg-[#fc8019] hover:bg-[#e56d0b] disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              {checkingOut && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Load into My Cart &amp; Checkout
            </button>
          ) : (
            <p className="text-[11px] text-center text-stone-500">
              When everyone is done, <strong>{data.host.name}</strong> will place the order.
            </p>
          )}
        </aside>
      </main>
    </div>
  );
}
