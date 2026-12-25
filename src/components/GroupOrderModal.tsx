"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { X, Users, Loader2, ArrowRight } from "lucide-react";
import type { CartView, UserProfile } from "@/types/app";

interface GroupOrderModalProps {
  user: UserProfile;
  cart: CartView | null;
  onClose: () => void;
}

interface RestaurantOption {
  id: string;
  name: string;
  cuisine: string;
  rating: number;
  is_open: boolean;
}

export function GroupOrderModal({ user, cart, onClose }: GroupOrderModalProps) {
  const router = useRouter();
  const [restaurants, setRestaurants] = useState<RestaurantOption[]>([]);
  const [restaurantId, setRestaurantId] = useState(cart?.restaurant?.id ?? "");
  const [title, setTitle] = useState(`${user.name.split(" ")[0]}'s Group Order`);
  const [importCart, setImportCart] = useState(!cart?.is_empty);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/restaurants?city=${encodeURIComponent(user.city)}&open_only=true&limit=20`)
      .then((r) => r.json())
      .then((data) => {
        const list = (data.restaurants ?? []) as RestaurantOption[];
        setRestaurants(list);
        if (!restaurantId && list.length > 0) setRestaurantId(list[0].id);
      })
      .finally(() => setLoading(false));
  }, [user.city, restaurantId]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!restaurantId) return;
    setCreating(true);
    setError(null);
    try {
      const res = await fetch("/api/group-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          restaurant_id: restaurantId,
          title,
          import_cart: importCart && cart?.restaurant?.id === restaurantId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message ?? "Could not create group order.");
        return;
      }
      onClose();
      router.push(data.share_path);
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl w-full max-w-md shadow-2xl border border-stone-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-[#fc8019]" />
            <h2 className="text-base font-bold text-stone-900">Start a Group Order</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-stone-500 mb-4">
          Share one link with friends so everyone adds their own dishes — no login needed for friends!
          When ready, checkout safely runs through your diet &amp; allergen guardrails.
        </p>

        {error && (
          <div className="mb-3 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-3.5">
          <div>
            <label className="text-xs font-medium text-stone-600">Group Order Name</label>
            <input
              required
              maxLength={60}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="text-xs font-medium text-stone-600">
              Restaurant ({user.city} · Open Only)
            </label>
            {loading ? (
              <div className="mt-2 flex items-center gap-2 text-xs text-stone-400">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Loading open restaurants...
              </div>
            ) : (
              <select
                required
                value={restaurantId}
                onChange={(e) => setRestaurantId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-300 px-3 py-2 text-sm bg-white"
              >
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} — {r.cuisine} ({r.rating}★)
                  </option>
                ))}
              </select>
            )}
          </div>

          {cart && !cart.is_empty && cart.restaurant?.id === restaurantId && (
            <label className="flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
              <input
                type="checkbox"
                checked={importCart}
                onChange={(e) => setImportCart(e.target.checked)}
              />
              Include my current cart items from {cart.restaurant.name}
            </label>
          )}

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
              disabled={creating || !restaurantId}
              className="flex-1 py-2.5 rounded-xl bg-[#fc8019] hover:bg-[#e56d0b] disabled:opacity-50 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {creating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowRight className="w-3.5 h-3.5" />}
              Create Share Link
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
