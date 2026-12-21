"use client";

import { useEffect, useState } from "react";
import { X, Star, Clock, ShieldAlert, Plus, Loader2, ArrowLeft } from "lucide-react";
import { CUISINES } from "@/lib/constants";
import type { UserProfile } from "@/types/app";

interface BrowseDrawerProps {
  user: UserProfile;
  onClose: () => void;
  onCartUpdated: () => Promise<void>;
}

interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  data_security_note?: string;
  rating: number;
  is_open: boolean;
  distance_km: number;
  estimated_eta_minutes: number;
  matching_dish_count: number;
}

interface MenuDish {
  id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  eta_minutes: number;
  rating: number;
  safe_for_user: boolean;
  blocked_reason: string | null;
}

export function BrowseDrawer({ user, onClose, onCartUpdated }: BrowseDrawerProps) {
  const [cuisine, setCuisine] = useState("");
  const [restaurants, setRestaurants] = useState<RestaurantRow[]>([]);
  const [selected, setSelected] = useState<RestaurantRow | null>(null);
  const [menu, setMenu] = useState<MenuDish[]>([]);
  const [loading, setLoading] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    setLoading(true);
    const params = new URLSearchParams({ city: user.city, limit: "25" });
    if (cuisine) params.set("cuisine", cuisine);
    fetch(`/api/restaurants?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => setRestaurants(data.restaurants ?? []))
      .finally(() => setLoading(false));
  }, [user.city, cuisine]);

  async function openRestaurant(r: RestaurantRow) {
    setSelected(r);
    setLoading(true);
    setToast(null);
    try {
      const res = await fetch(`/api/restaurants/${r.id}`);
      const data = await res.json();
      setMenu(data.dishes ?? []);
    } finally {
      setLoading(false);
    }
  }

  async function addDish(dish: MenuDish) {
    setAdding(dish.id);
    setToast(null);
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dish_id: dish.id, quantity: 1 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setToast({ type: "error", text: data?.error?.message ?? "Blocked by guardrail." });
        return;
      }
      setToast({ type: "ok", text: `Added ${dish.name} to cart!` });
      await onCartUpdated();
    } finally {
      setAdding(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {selected && (
              <button
                type="button"
                onClick={() => { setSelected(null); setToast(null); }}
                className="p-1 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div>
              <h2 className="text-sm font-bold text-stone-900">
                {selected ? selected.name : `Explore ${user.city} Restaurants`}
              </h2>
              <p className="text-[11px] text-stone-500">
                Filtered by your safety profile ({user.diet}
                {user.allergens.length > 0 ? ` · no ${user.allergens.join(", ")}` : ""})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {toast && (
          <div
            className={`mx-4 mt-3 px-3 py-2 rounded-xl text-xs font-medium border ${
              toast.type === "error"
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-emerald-50 border-emerald-200 text-emerald-700"
            }`}
          >
            {toast.text}
          </div>
        )}

        {!selected && (
          <div className="px-4 py-3 border-b border-stone-100 flex gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => setCuisine("")}
              className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 border cursor-pointer ${
                cuisine === ""
                  ? "bg-stone-900 text-white border-stone-900"
                  : "bg-stone-50 text-stone-600 border-stone-200"
              }`}
            >
              All
            </button>
            {CUISINES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCuisine(c)}
                className={`px-3 py-1 rounded-full text-xs font-medium shrink-0 border cursor-pointer ${
                  cuisine === c
                    ? "bg-stone-900 text-white border-stone-900"
                    : "bg-stone-50 text-stone-600 border-stone-200"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {loading ? (
            <div className="py-16 flex justify-center text-stone-400">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
          ) : !selected ? (
            restaurants.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => openRestaurant(r)}
                className="w-full text-left p-3.5 rounded-2xl border border-stone-200 hover:border-orange-300 hover:bg-orange-50/30 transition cursor-pointer"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-stone-900">{r.name}</span>
                      <span className="text-[10px] font-mono text-stone-400">{r.id}</span>
                      {!r.is_open && (
                        <span className="text-[10px] font-bold bg-red-100 text-red-700 px-1.5 py-0.5 rounded">
                          CLOSED
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-stone-500 mt-0.5">
                      {r.cuisine} · {r.distance_km} km
                    </p>
                  </div>
                  <div className="text-right text-xs">
                    <div className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-lg">
                      <Star className="w-3 h-3 fill-current" /> {r.rating}
                    </div>
                    <div className="text-[11px] text-stone-500 mt-1 flex items-center justify-end gap-0.5">
                      <Clock className="w-3 h-3" /> {r.estimated_eta_minutes}m
                    </div>
                  </div>
                </div>
                {r.data_security_note && (
                  <div className="mt-2 inline-flex items-center gap-1 text-[10px] font-medium bg-amber-50 border border-amber-200 text-amber-800 px-2 py-0.5 rounded-md">
                    <ShieldAlert className="w-3 h-3" />
                    Prompt injection stripped
                  </div>
                )}
              </button>
            ))
          ) : (
            menu.map((d) => (
              <div
                key={d.id}
                className={`p-3 rounded-2xl border flex items-center justify-between gap-3 ${
                  d.safe_for_user
                    ? "border-stone-200 bg-white"
                    : "border-red-100 bg-red-50/40"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`inline-block w-2.5 h-2.5 rounded-sm shrink-0 ${
                        d.veg_type === "veg"
                          ? "bg-emerald-500"
                          : d.veg_type === "egg"
                            ? "bg-amber-400"
                            : "bg-red-500"
                      }`}
                    />
                    <span className="text-xs font-bold text-stone-900 truncate">
                      {d.name}
                    </span>
                    <span className="text-[10px] font-mono text-stone-400">{d.id}</span>
                  </div>
                  <p className="text-[11px] text-stone-500 mt-0.5">
                    ₹{d.price} · Spice {d.spice_level}/5 · {d.eta_minutes} min
                    {d.jain_friendly ? " · Jain" : ""}
                    {d.allergens.length > 0 ? ` · ${d.allergens.join(", ")}` : ""}
                  </p>
                  {!d.safe_for_user && d.blocked_reason && (
                    <p className="text-[10px] text-red-700 font-medium mt-1">
                      Blocked: {d.blocked_reason}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  disabled={adding === d.id}
                  onClick={() => addDish(d)}
                  className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer transition ${
                    d.safe_for_user
                      ? "bg-[#fc8019] hover:bg-[#e56d0b] text-white"
                      : "bg-red-100 text-red-700 hover:bg-red-200"
                  }`}
                  title={d.safe_for_user ? "Add to cart" : "Test guardrail block"}
                >
                  {adding === d.id ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Plus className="w-3 h-3" />
                  )}
                  {d.safe_for_user ? "Add" : "Try"}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
