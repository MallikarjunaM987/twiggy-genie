"use client";

import { useState } from "react";
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  AlertTriangle,
  Clock,
  CheckCircle2,
  XCircle,
  Loader2,
  Package,
} from "lucide-react";
import { ORDER_LIFECYCLE } from "@/lib/constants";
import type { CartView, OrderPreviewView, OrderView } from "@/types/app";

interface LiveCartPanelProps {
  cart: CartView | null;
  orders: OrderView[];
  onRefreshCart: () => Promise<void>;
  onRefreshOrders: () => Promise<void>;
  onOrderPlaced: (order: OrderView) => void;
}

export function LiveCartPanel({
  cart,
  orders,
  onRefreshCart,
  onRefreshOrders,
  onOrderPlaced,
}: LiveCartPanelProps) {
  const [tab, setTab] = useState<"cart" | "orders">("cart");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<OrderPreviewView | null>(null);
  const [highValueChecked, setHighValueChecked] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "error" | "ok"; text: string } | null>(null);

  async function updateQty(dishId: string, quantity: number) {
    setBusy(true);
    setFeedback(null);
    setPreview(null);
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dish_id: dishId, quantity, mode: "set" }),
      });
      const data = await res.json();
      if (!res.ok) setFeedback({ type: "error", text: data?.error?.message ?? "Failed to update cart." });
      await onRefreshCart();
    } finally {
      setBusy(false);
    }
  }

  async function clearCart() {
    setBusy(true);
    setPreview(null);
    setFeedback(null);
    try {
      await fetch("/api/cart", { method: "DELETE" });
      await onRefreshCart();
    } finally {
      setBusy(false);
    }
  }

  async function handlePreview() {
    setBusy(true);
    setFeedback(null);
    setHighValueChecked(false);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data?.error?.message ?? "Preview failed." });
        return;
      }
      setPreview(data as OrderPreviewView);
    } finally {
      setBusy(false);
    }
  }

  async function handlePlaceOrder() {
    if (!preview) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmation_id: preview.confirmation_id,
          confirm_high_value: preview.requires_high_value_confirmation ? highValueChecked : false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data?.error?.message ?? "Could not place order." });
        return;
      }
      setPreview(null);
      setHighValueChecked(false);
      setFeedback({ type: "ok", text: `Order ${data.order_id} placed!` });
      onOrderPlaced(data as OrderView);
      await Promise.all([onRefreshCart(), onRefreshOrders()]);
      setTab("orders");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel(orderId: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/orders/${orderId}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data?.error?.message ?? "Cannot cancel order." });
        return;
      }
      await onRefreshOrders();
    } finally {
      setBusy(false);
    }
  }

  const itemCount = cart?.items.reduce((sum, i) => sum + i.quantity, 0) ?? 0;

  return (
    <aside className="flex flex-col h-full bg-white border-l border-stone-200">
      {/* Tabs */}
      <div className="p-3 border-b border-stone-200 flex gap-2 bg-stone-50/60">
        <button
          type="button"
          onClick={() => setTab("cart")}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
            tab === "cart"
              ? "bg-white text-stone-900 shadow-sm border border-stone-200"
              : "text-stone-500 hover:text-stone-800"
          }`}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          Live Cart {itemCount > 0 && <span className="bg-[#fc8019] text-white px-1.5 py-0.5 rounded-full text-[10px]">{itemCount}</span>}
        </button>
        <button
          type="button"
          onClick={() => setTab("orders")}
          className={`flex-1 py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
            tab === "orders"
              ? "bg-white text-stone-900 shadow-sm border border-stone-200"
              : "text-stone-500 hover:text-stone-800"
          }`}
        >
          <Package className="w-3.5 h-3.5" />
          Orders {orders.length > 0 && <span className="bg-stone-200 text-stone-700 px-1.5 py-0.5 rounded-full text-[10px]">{orders.length}</span>}
        </button>
      </div>

      {feedback && (
        <div
          className={`mx-3 mt-3 rounded-xl px-3 py-2 text-xs font-medium border ${
            feedback.type === "error"
              ? "bg-red-50 border-red-200 text-red-700"
              : "bg-emerald-50 border-emerald-200 text-emerald-700"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4">
        {tab === "cart" ? (
          !cart || cart.is_empty ? (
            <div className="h-full flex flex-col items-center justify-center text-center text-stone-400 px-4 py-12">
              <ShoppingBag className="w-10 h-10 mb-3 opacity-35" />
              <p className="text-sm font-semibold text-stone-600">Your cart is empty</p>
              <p className="text-xs mt-1">
                Ask Genie for a meal or browse restaurants to add safe dishes.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Restaurant header */}
              <div className="flex items-start justify-between gap-2 pb-3 border-b border-stone-100">
                <div>
                  <h3 className="text-sm font-bold text-stone-900">
                    {cart.restaurant?.name}
                  </h3>
                  <p className="text-xs text-stone-500">
                    {cart.restaurant?.cuisine} · {cart.restaurant?.distance_km} km ·{" "}
                    <span className="inline-flex items-center gap-0.5">
                      <Clock className="w-3 h-3" /> ~{cart.eta_minutes} min
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={clearCart}
                  title="Clear cart"
                  className="p-1.5 text-stone-400 hover:text-red-600 rounded-lg hover:bg-red-50 transition cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>

              {/* Warnings */}
              {cart.warnings.map((w, idx) => (
                <div
                  key={idx}
                  className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-800 flex items-start gap-2"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                  <span>{w}</span>
                </div>
              ))}

              {/* Items */}
              <div className="space-y-2.5">
                {cart.items.map((item) => (
                  <div
                    key={item.dish_id}
                    className="flex items-center justify-between gap-2 bg-stone-50 rounded-xl p-2.5 border border-stone-100"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`inline-block w-2.5 h-2.5 rounded-sm border shrink-0 ${
                            item.veg_type === "veg"
                              ? "border-emerald-600 bg-emerald-500"
                              : item.veg_type === "egg"
                                ? "border-amber-600 bg-amber-400"
                                : "border-red-600 bg-red-500"
                          }`}
                        />
                        <p className="text-xs font-semibold text-stone-900 truncate">
                          {item.name}
                        </p>
                      </div>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        ₹{item.unit_price} each · Spice {item.spice_level}/5
                        {item.jain_friendly && " · Jain"}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateQty(item.dish_id, item.quantity - 1)}
                        className="w-6 h-6 rounded-md border border-stone-200 bg-white flex items-center justify-center hover:bg-stone-100 cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="text-xs font-bold w-5 text-center">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => updateQty(item.dish_id, item.quantity + 1)}
                        className="w-6 h-6 rounded-md border border-stone-200 bg-white flex items-center justify-center hover:bg-stone-100 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Bill summary */}
              <div className="rounded-xl bg-stone-50 border border-stone-200 p-3 text-xs space-y-1.5">
                <div className="flex justify-between text-stone-600">
                  <span>Subtotal</span>
                  <span>₹{cart.subtotal}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Delivery fee</span>
                  <span>{cart.delivery_fee === 0 ? "FREE" : `₹${cart.delivery_fee}`}</span>
                </div>
                <div className="flex justify-between text-stone-600">
                  <span>Taxes (5% GST)</span>
                  <span>₹{cart.taxes}</span>
                </div>
                <div className="flex justify-between font-bold text-stone-900 text-sm pt-1.5 border-t border-stone-200">
                  <span>Total</span>
                  <span>₹{cart.total}</span>
                </div>
              </div>

              {/* Confirmation Preview Gate */}
              {!preview ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handlePreview}
                  className="w-full py-2.5 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Preview Order (Get Confirmation ID)
                </button>
              ) : (
                <div className="rounded-xl border-2 border-orange-300 bg-orange-50/60 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-orange-900 uppercase tracking-wide">
                      Ready to Confirm
                    </span>
                    <span className="text-[10px] font-mono bg-white px-2 py-0.5 rounded border border-orange-200 text-orange-800">
                      {preview.confirmation_id.slice(0, 14)}…
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-700">
                    Deliver to: <strong>{preview.delivery_address}</strong>
                  </p>
                  {preview.requires_high_value_confirmation && (
                    <label className="flex items-start gap-2 rounded-lg bg-amber-100 border border-amber-300 p-2 text-[11px] text-amber-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={highValueChecked}
                        onChange={(e) => setHighValueChecked(e.target.checked)}
                        className="mt-0.5"
                      />
                      <span>
                        <strong>High-value check (&gt; ₹2,000):</strong> I explicitly confirm placing this order for ₹{preview.total}.
                      </span>
                    </label>
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPreview(null)}
                      className="flex-1 py-2 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-stone-700 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={
                        busy ||
                        (preview.requires_high_value_confirmation && !highValueChecked)
                      }
                      onClick={handlePlaceOrder}
                      className="flex-1 py-2 rounded-xl bg-[#fc8019] hover:bg-[#e56d0b] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                    >
                      Place ₹{preview.total}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        ) : orders.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-stone-400 px-4 py-12">
            <Package className="w-10 h-10 mb-3 opacity-35" />
            <p className="text-sm font-semibold text-stone-600">No orders yet</p>
            <p className="text-xs mt-1">
              Placed orders show live SSE status updates here.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => {
              const isCancelled = order.status === "CANCELLED";
              const stageIdx = ORDER_LIFECYCLE.indexOf(
                order.status as (typeof ORDER_LIFECYCLE)[number]
              );
              const canCancel =
                order.status === "PLACED" ||
                order.status === "ACCEPTED" ||
                order.status === "PREPARING";

              return (
                <div
                  key={order.order_id}
                  className="rounded-2xl border border-stone-200 p-3.5 bg-white shadow-sm space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-stone-900">
                        {order.restaurant.name}
                      </p>
                      <p className="text-[10px] font-mono text-stone-500">
                        {order.order_id}
                      </p>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isCancelled
                          ? "bg-red-50 text-red-700"
                          : order.status === "DELIVERED"
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-orange-50 text-orange-700"
                      }`}
                    >
                      {isCancelled ? (
                        <XCircle className="w-3 h-3" />
                      ) : (
                        <CheckCircle2 className="w-3 h-3" />
                      )}
                      {order.status.replace(/_/g, " ")}
                    </span>
                  </div>

                  {/* Live progress bar */}
                  {!isCancelled && (
                    <div className="flex gap-1">
                      {ORDER_LIFECYCLE.map((s, i) => (
                        <div
                          key={s}
                          title={s}
                          className={`h-1.5 flex-1 rounded-full transition-all ${
                            i <= stageIdx ? "bg-[#fc8019]" : "bg-stone-200"
                          }`}
                        />
                      ))}
                    </div>
                  )}

                  <div className="text-[11px] text-stone-600 space-y-0.5">
                    {order.items.map((item) => (
                      <div key={item.dish_id} className="flex justify-between">
                        <span>
                          {item.quantity}× {item.name}
                        </span>
                        <span>₹{item.line_total}</span>
                      </div>
                    ))}
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-stone-100 text-xs">
                    <span className="font-bold text-stone-900">₹{order.total}</span>
                    {canCancel && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleCancel(order.order_id)}
                        className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                      >
                        Cancel Order
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
