"use client";

import { useState } from "react";
import SpecularButton from "./SpecularButton";
import type { CartView, OrderPreviewView, OrderSummary } from "./types";

const ORDER_STEPS = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export function CartAndOrdersPanel({
  token,
  cart,
  orders,
  loading,
  onRefresh,
}: {
  token: string;
  cart: CartView | null;
  orders: OrderSummary[];
  loading: boolean;
  onRefresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<OrderPreviewView | null>(null);
  const [highValueInput, setHighValueInput] = useState("");

  const updateQty = async (dishId: string, quantity: number) => {
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      const res = await fetch("/api/cart", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dishId, quantity }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Failed to update cart.");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update cart.");
    } finally {
      setBusy(false);
    }
  };

  const clearCart = async () => {
    setBusy(true);
    setError(null);
    setPreview(null);
    try {
      await fetch("/api/cart", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setError(null);
    setHighValueInput("");
    try {
      const res = await fetch("/api/orders/preview", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Preview failed.");
      setPreview(data.preview);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed.");
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const payload: { previewId: string; confirmedTotal?: number } = {
        previewId: preview.previewId,
      };
      if (preview.requiresHighValueConfirmation) {
        payload.confirmedTotal = Number(highValueInput);
      }

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Order placement failed.");
      setPreview(null);
      setHighValueInput("");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order placement failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Cancel failed.");
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cancel failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {error && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            background: "var(--danger-soft)",
            border: "1px solid var(--danger)",
            fontSize: 13,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
          }}
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            style={{ background: "transparent", border: "none", color: "#fff" }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Cart & Checkout */}
      <section className="tg-card" style={{ padding: 18 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 16 }}>
            Live Cart {cart && cart.itemCount > 0 ? `(${cart.itemCount})` : ""}
          </h2>
          {cart && cart.items.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={clearCart}
              className="tg-btn-secondary"
              style={{ fontSize: 12, padding: "4px 10px" }}
            >
              Clear
            </button>
          )}
        </div>

        {loading && !cart ? (
          <div className="tg-skeleton" style={{ height: 96 }} />
        ) : !cart || cart.items.length === 0 ? (
          <div
            style={{
              padding: "20px 12px",
              textAlign: "center",
              color: "var(--muted)",
              fontSize: 13,
              background: "var(--surface-2)",
              borderRadius: 10,
            }}
          >
            Your cart is empty. Ask Genie or browse restaurants to add dishes.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: "var(--accent)" }}>
              {cart.restaurant?.name} · {cart.restaurant?.city}
            </div>

            {cart.items.map((item) => (
              <div
                key={item.dishId}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  paddingBottom: 8,
                  borderBottom: "1px solid var(--border)",
                  fontSize: 13,
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>{item.dishName}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)" }}>
                    ₹{item.unitPrice} each
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      border: "1px solid var(--border)",
                      borderRadius: 6,
                      background: "var(--surface-2)",
                    }}
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => updateQty(item.dishId, item.quantity - 1)}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--text)",
                        padding: "2px 8px",
                      }}
                    >
                      −
                    </button>
                    <span style={{ padding: "0 6px", fontWeight: 600 }}>
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => updateQty(item.dishId, item.quantity + 1)}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--text)",
                        padding: "2px 8px",
                      }}
                    >
                      +
                    </button>
                  </div>
                  <strong style={{ minWidth: 52, textAlign: "right" }}>
                    ₹{item.lineTotal}
                  </strong>
                </div>
              </div>
            ))}

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontWeight: 700,
                fontSize: 15,
                paddingTop: 4,
              }}
            >
              <span>Total (ETA ~{cart.estimatedMinutes}m)</span>
              <span>₹{cart.subtotal}</span>
            </div>

            {!preview ? (
              <SpecularButton
                type="button"
                size="md"
                disabled={busy}
                onClick={handlePreview}
                tint="#f97316"
                tintOpacity={0.24}
                lineColor="#fb923c"
                baseColor="#c2410c"
                style={{ width: "100%", marginTop: 4 }}
              >
                {busy ? "Creating Preview..." : "Preview Order"}
              </SpecularButton>
            ) : (
              <div
                style={{
                  marginTop: 6,
                  padding: 12,
                  borderRadius: 10,
                  background: "var(--accent-soft)",
                  border: "1px solid var(--accent)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  fontSize: 13,
                }}
              >
                <div style={{ fontWeight: 700 }}>
                  Checkout Preview Ready (5m expiry)
                </div>
                <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  Deliver to: {preview.deliveryAddress}
                  <br />
                  Preview ID: <code>{preview.previewId.slice(0, 8)}...</code>
                </div>
                {preview.requiresHighValueConfirmation && (
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                    <span style={{ color: "var(--warn)", fontWeight: 600 }}>
                      Order exceeds ₹2,000. Enter exact total ({preview.totalAmount}) to confirm:
                    </span>
                    <input
                      type="number"
                      value={highValueInput}
                      onChange={(e) => setHighValueInput(e.target.value)}
                      placeholder={String(preview.totalAmount)}
                    />
                  </label>
                )}
                <div style={{ display: "flex", gap: 8 }}>
                  <SpecularButton
                    type="button"
                    size="md"
                    disabled={busy}
                    onClick={handlePlaceOrder}
                    tint="#f97316"
                    tintOpacity={0.24}
                    lineColor="#fb923c"
                    baseColor="#c2410c"
                    style={{ flex: 1 }}
                  >
                    {busy ? "Placing..." : `Confirm & Pay ₹${preview.totalAmount}`}
                  </SpecularButton>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPreview(null)}
                    className="tg-btn-secondary"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Live Orders */}
      <section className="tg-card" style={{ padding: 18 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 16 }}>Live Order Tracking</h2>
          <button
            type="button"
            onClick={() => onRefresh()}
            className="tg-btn-secondary"
            style={{ fontSize: 12, padding: "4px 10px" }}
          >
            Refresh
          </button>
        </div>

        {orders.length === 0 ? (
          <div
            style={{
              padding: "20px 12px",
              textAlign: "center",
              color: "var(--muted)",
              fontSize: 13,
              background: "var(--surface-2)",
              borderRadius: 10,
            }}
          >
            No orders yet. Orders progress automatically from PLACED to DELIVERED.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {orders.map((order) => {
              const canCancel =
                order.status === "PLACED" || order.status === "ACCEPTED";
              const stepIdx = ORDER_STEPS.indexOf(order.status);
              return (
                <div
                  key={order.id}
                  style={{
                    padding: 14,
                    background: "var(--surface-2)",
                    borderRadius: 10,
                    border: "1px solid var(--border)",
                    fontSize: 13,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      fontWeight: 700,
                    }}
                  >
                    <span>{order.restaurantName}</span>
                    <span
                      style={{
                        fontSize: 11,
                        padding: "3px 8px",
                        borderRadius: 999,
                        background:
                          order.status === "CANCELLED"
                            ? "var(--danger-soft)"
                            : order.status === "DELIVERED"
                            ? "var(--success-soft)"
                            : "var(--accent-soft)",
                        color:
                          order.status === "CANCELLED"
                            ? "var(--danger)"
                            : order.status === "DELIVERED"
                            ? "var(--success)"
                            : "var(--accent)",
                      }}
                    >
                      {order.status.replace(/_/g, " ")}
                    </span>
                  </div>

                  <div style={{ color: "var(--muted)", fontSize: 12, margin: "6px 0" }}>
                    ₹{order.totalAmount} · ~{order.estimatedMinutes}m · {order.deliveryAddress}
                  </div>

                  <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 8 }}>
                    {order.items.map((i) => `${i.quantity}x ${i.dishName}`).join(", ")}
                  </div>

                  {order.status !== "CANCELLED" && (
                    <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
                      {ORDER_STEPS.map((s, idx) => (
                        <div
                          key={s}
                          title={s}
                          style={{
                            flex: 1,
                            height: 5,
                            borderRadius: 999,
                            background:
                              idx <= stepIdx ? "var(--accent)" : "var(--surface-3)",
                          }}
                        />
                      ))}
                    </div>
                  )}

                  {canCancel && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleCancelOrder(order.id)}
                      style={{
                        marginTop: 10,
                        padding: "5px 12px",
                        borderRadius: 6,
                        background: "transparent",
                        color: "var(--danger)",
                        border: "1px solid var(--danger)",
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      Cancel Order
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
