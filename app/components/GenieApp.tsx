"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  getToolOrDynamicToolName,
  isDynamicToolUIPart,
  isTextUIPart,
  isToolUIPart,
  type UIMessage,
} from "ai";

type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  diet: DietType;
  allergens: string[];
  defaultBudget: number | null;
}

interface CartView {
  cartId: string | null;
  restaurant: { id: string; name: string; city: string; isOpen: boolean } | null;
  items: {
    dishId: string;
    dishName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }[];
  subtotal: number;
  itemCount: number;
  estimatedMinutes: number;
}

interface OrderSummary {
  id: string;
  restaurantName: string;
  status: string;
  totalAmount: number;
  deliveryAddress: string;
  estimatedMinutes: number;
  placedAt: string;
  items: { dishId: string; dishName: string; quantity: number; unitPrice: number }[];
}

const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];
const DIETS: DietType[] = ["veg", "jain", "eggetarian", "nonveg"];
const ALLERGENS = ["peanut", "tree_nut", "dairy", "gluten", "soy", "egg", "shellfish"];
const ORDER_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

function ChatWorkspace({
  token,
  user,
  onLogout,
  onProfileUpdated,
}: {
  token: string;
  user: UserProfile;
  onLogout: () => void;
  onProfileUpdated: (u: UserProfile) => void;
}) {
  const [input, setInput] = useState("");
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileCity, setProfileCity] = useState(user.city);
  const [profileAddress, setProfileAddress] = useState(user.address);
  const [profileDiet, setProfileDiet] = useState<DietType>(user.diet);
  const [profileAllergens, setProfileAllergens] = useState<string[]>(user.allergens);
  const [profileBudget, setProfileBudget] = useState(
    user.defaultBudget ? String(user.defaultBudget) : ""
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const refreshSidePanels = useCallback(async () => {
    try {
      const headers = { Authorization: `Bearer ${token}` };
      const [cartRes, ordersRes] = await Promise.all([
        fetch("/api/cart", { headers }),
        fetch("/api/orders", { headers }),
      ]);
      if (cartRes.ok) {
        const data = (await cartRes.json()) as { cart: CartView };
        setCart(data.cart);
      }
      if (ordersRes.ok) {
        const data = (await ordersRes.json()) as { orders: OrderSummary[] };
        setOrders(data.orders);
      }
    } catch {
      // ignore transient network errors
    }
  }, [token]);

  useEffect(() => {
    refreshSidePanels();
  }, [refreshSidePanels]);

  useEffect(() => {
    const hasActive = orders.some(
      (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
    );
    if (!hasActive) return;
    const id = setInterval(refreshSidePanels, 10_000);
    return () => clearInterval(id);
  }, [orders, refreshSidePanels]);

  const transport = useMemo(
    () =>
      new DefaultChatTransport({
        api: "/api/chat",
        headers: { Authorization: `Bearer ${token}` },
      }),
    [token]
  );

  const { messages, sendMessage, status, error } = useChat({
    transport,
    onFinish: () => {
      refreshSidePanels();
    },
  });

  const isBusy = status === "submitted" || status === "streaming";

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isBusy) return;
    setInput("");
    sendMessage({ text: trimmed });
  };

  const handleClearCart = async () => {
    setActionError(null);
    const res = await fetch("/api/cart", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.ok) {
      await refreshSidePanels();
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setActionError(null);
    const res = await fetch(`/api/orders/${orderId}/cancel`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setActionError(data?.error?.message ?? "Failed to cancel order.");
    }
    await refreshSidePanels();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        city: profileCity,
        address: profileAddress,
        diet: profileDiet,
        allergens: profileAllergens,
        defaultBudget: profileBudget ? Number(profileBudget) : null,
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { user: UserProfile };
      onProfileUpdated(data.user);
      setEditingProfile(false);
    } else {
      const data = await res.json().catch(() => ({}));
      setActionError(data?.error?.message ?? "Failed to update profile.");
    }
  };

  return (
    <div style={{ maxWidth: 1280, margin: "0 auto", padding: "16px" }}>
      <header
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          padding: "12px 16px",
          background: "var(--surface)",
          border: "1px solid var(--border)",
          borderRadius: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <strong style={{ fontSize: 18, color: "var(--accent)" }}>
            Twiggy Genie
          </strong>
          <span style={{ marginLeft: 12, color: "var(--muted)", fontSize: 14 }}>
            {user.name} · {user.city} ·{" "}
            <span style={{ color: "var(--text)" }}>{user.diet}</span>
            {user.allergens.length > 0 && (
              <span> · No {user.allergens.join(", ")}</span>
            )}
            {user.defaultBudget ? ` · Budget ₹${user.defaultBudget}` : ""}
          </span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={() => setEditingProfile((v) => !v)}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              background: "var(--surface-2)",
              color: "var(--text)",
              border: "1px solid var(--border)",
            }}
          >
            {editingProfile ? "Close Profile" : "Edit Profile"}
          </button>
          <button
            onClick={onLogout}
            style={{
              padding: "6px 12px",
              borderRadius: 8,
              background: "transparent",
              color: "var(--muted)",
              border: "1px solid var(--border)",
            }}
          >
            Sign Out
          </button>
        </div>
      </header>

      {editingProfile && (
        <form
          onSubmit={handleSaveProfile}
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            padding: 16,
            marginBottom: 16,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 12,
          }}
        >
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
            City
            <select value={profileCity} onChange={(e) => setProfileCity(e.target.value)}>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
            Address
            <input
              value={profileAddress}
              onChange={(e) => setProfileAddress(e.target.value)}
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
            Diet
            <select
              value={profileDiet}
              onChange={(e) => setProfileDiet(e.target.value as DietType)}
            >
              {DIETS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
            Budget (₹)
            <input
              type="number"
              value={profileBudget}
              onChange={(e) => setProfileBudget(e.target.value)}
              placeholder="Optional"
            />
          </label>
          <div style={{ gridColumn: "1 / -1", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <span style={{ fontSize: 13, color: "var(--muted)" }}>Allergens:</span>
            {ALLERGENS.map((a) => {
              const checked = profileAllergens.includes(a);
              return (
                <label key={a} style={{ fontSize: 13, display: "flex", gap: 4, alignItems: "center" }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setProfileAllergens((prev) =>
                        checked ? prev.filter((x) => x !== a) : [...prev, a]
                      )
                    }
                  />
                  {a}
                </label>
              );
            })}
            <button
              type="submit"
              style={{
                marginLeft: "auto",
                padding: "8px 16px",
                borderRadius: 8,
                background: "var(--accent)",
                color: "#fff",
                border: "none",
                fontWeight: 600,
              }}
            >
              Save Profile
            </button>
          </div>
        </form>
      )}

      {actionError && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 8,
            background: "rgba(239,68,68,0.15)",
            border: "1px solid var(--danger)",
            marginBottom: 12,
            fontSize: 14,
          }}
        >
          {actionError}
        </div>
      )}

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.6fr) minmax(300px, 1fr)",
          gap: 16,
          alignItems: "start",
        }}
      >
        {/* Chat + Tool Trace */}
        <section
          style={{
            background: "var(--surface)",
            border: "1px solid var(--border)",
            borderRadius: 12,
            display: "flex",
            flexDirection: "column",
            height: "75vh",
            minHeight: 500,
          }}
        >
          <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
            {messages.length === 0 && (
              <div style={{ color: "var(--muted)", fontSize: 14 }}>
                Ask Genie for food — e.g. &ldquo;order something spicy under 300 that arrives in 30 minutes&rdquo; or &ldquo;show me South Indian places&rdquo;.
              </div>
            )}

            {messages.map((m: UIMessage) => (
              <div
                key={m.id}
                style={{
                  alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                  maxWidth: "88%",
                  background: m.role === "user" ? "var(--accent)" : "var(--surface-2)",
                  color: "#fff",
                  padding: "10px 14px",
                  borderRadius: 12,
                  fontSize: 14,
                }}
              >
                <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 4 }}>
                  {m.role === "user" ? "You" : "Genie"}
                </div>
                {m.parts.map((part, idx) => {
                  if (isTextUIPart(part)) {
                    return (
                      <div key={idx} style={{ whiteSpace: "pre-wrap" }}>
                        {part.text}
                      </div>
                    );
                  }
                  if (isToolUIPart(part) || isDynamicToolUIPart(part)) {
                    const toolName = getToolOrDynamicToolName(part);
                    const p = part as Record<string, unknown>;
                    const state = String(p.state ?? "");
                    const hasOutput = state === "output-available";
                    const hasError = state === "output-error";
                    return (
                      <details
                        key={idx}
                        style={{
                          marginTop: 6,
                          marginBottom: 6,
                          padding: "6px 10px",
                          background: "rgba(0,0,0,0.28)",
                          borderRadius: 8,
                          border: "1px solid var(--border)",
                          fontSize: 12,
                        }}
                      >
                        <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                          Tool: <code>{toolName}</code>{" "}
                          <span style={{ color: hasError ? "var(--danger)" : hasOutput ? "var(--success)" : "var(--warn)" }}>
                            [{state}]
                          </span>
                        </summary>
                        {p.input !== undefined && (
                          <pre style={{ margin: "6px 0 0", overflowX: "auto", fontSize: 11 }}>
                            Input: {JSON.stringify(p.input, null, 2)}
                          </pre>
                        )}
                        {p.output !== undefined && (
                          <pre style={{ margin: "6px 0 0", overflowX: "auto", fontSize: 11, maxHeight: 200 }}>
                            Output: {JSON.stringify(p.output, null, 2)}
                          </pre>
                        )}
                        {p.errorText !== undefined && (
                          <div style={{ color: "var(--danger)", marginTop: 4 }}>
                            {String(p.errorText)}
                          </div>
                        )}
                      </details>
                    );
                  }
                  return null;
                })}
              </div>
            ))}

            {error && (
              <div style={{ color: "var(--danger)", fontSize: 13 }}>
                Chat error: {error.message}
              </div>
            )}
          </div>

          <form
            onSubmit={handleSend}
            style={{
              display: "flex",
              gap: 8,
              padding: 12,
              borderTop: "1px solid var(--border)",
            }}
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={isBusy ? "Genie is thinking..." : "Message Twiggy Genie..."}
              disabled={isBusy}
              style={{ flex: 1 }}
            />
            <button
              type="submit"
              disabled={isBusy || !input.trim()}
              style={{
                padding: "8px 18px",
                borderRadius: 8,
                background: "var(--accent)",
                color: "#fff",
                border: "none",
                fontWeight: 600,
                opacity: isBusy || !input.trim() ? 0.5 : 1,
              }}
            >
              Send
            </button>
          </form>
        </section>

        {/* Right Side: Live Cart + Live Order Status */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              padding: 16,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>Live Cart</h2>
              {cart && cart.items.length > 0 && (
                <button
                  onClick={handleClearCart}
                  style={{
                    fontSize: 12,
                    padding: "4px 8px",
                    borderRadius: 6,
                    background: "transparent",
                    color: "var(--muted)",
                    border: "1px solid var(--border)",
                  }}
                >
                  Clear
                </button>
              )}
            </div>
            {!cart || cart.items.length === 0 ? (
              <div style={{ color: "var(--muted)", fontSize: 14 }}>Cart is empty.</div>
            ) : (
              <div style={{ fontSize: 14 }}>
                <div style={{ fontWeight: 600, marginBottom: 8 }}>
                  {cart.restaurant?.name} ({cart.restaurant?.city})
                </div>
                {cart.items.map((item) => (
                  <div
                    key={item.dishId}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "4px 0",
                      borderBottom: "1px solid var(--border)",
                    }}
                  >
                    <span>
                      {item.quantity}x {item.dishName}
                    </span>
                    <span>₹{item.lineTotal}</span>
                  </div>
                ))}
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    marginTop: 10,
                    fontWeight: 700,
                  }}
                >
                  <span>Subtotal (ETA ~{cart.estimatedMinutes}m)</span>
                  <span>₹{cart.subtotal}</span>
                </div>
              </div>
            )}
          </section>

          <section
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              padding: 16,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <h2 style={{ margin: 0, fontSize: 16 }}>Live Orders</h2>
              <button
                onClick={refreshSidePanels}
                style={{
                  fontSize: 12,
                  padding: "4px 8px",
                  borderRadius: 6,
                  background: "transparent",
                  color: "var(--muted)",
                  border: "1px solid var(--border)",
                }}
              >
                Refresh
              </button>
            </div>
            {orders.length === 0 ? (
              <div style={{ color: "var(--muted)", fontSize: 14 }}>No orders yet.</div>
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
                        padding: 12,
                        background: "var(--surface-2)",
                        borderRadius: 8,
                        border: "1px solid var(--border)",
                        fontSize: 13,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600 }}>
                        <span>{order.restaurantName}</span>
                        <span
                          style={{
                            color:
                              order.status === "CANCELLED"
                                ? "var(--danger)"
                                : order.status === "DELIVERED"
                                ? "var(--success)"
                                : "var(--accent)",
                          }}
                        >
                          {order.status}
                        </span>
                      </div>
                      <div style={{ color: "var(--muted)", fontSize: 12, margin: "4px 0" }}>
                        ₹{order.totalAmount} · {order.deliveryAddress}
                      </div>
                      {order.status !== "CANCELLED" && (
                        <div style={{ display: "flex", gap: 4, marginTop: 6 }}>
                          {ORDER_STEPS.map((s, idx) => (
                            <div
                              key={s}
                              title={s}
                              style={{
                                flex: 1,
                                height: 4,
                                borderRadius: 2,
                                background:
                                  idx <= stepIdx ? "var(--accent)" : "var(--border)",
                              }}
                            />
                          ))}
                        </div>
                      )}
                      {canCancel && (
                        <button
                          onClick={() => handleCancelOrder(order.id)}
                          style={{
                            marginTop: 8,
                            padding: "4px 10px",
                            borderRadius: 6,
                            background: "transparent",
                            color: "var(--danger)",
                            border: "1px solid var(--danger)",
                            fontSize: 12,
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
      </div>
    </div>
  );
}

export default function GenieApp() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [mode, setMode] = useState<"quick" | "login" | "signup">("quick");
  const [authError, setAuthError] = useState<string | null>(null);

  // Quick eval-token / signup / login fields
  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState("500");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("100 MG Road");

  useEffect(() => {
    const saved = localStorage.getItem("twiggy_token");
    if (!saved) return;
    fetch("/api/profile", { headers: { Authorization: `Bearer ${saved}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) {
          setToken(saved);
          setUser(data.user);
        } else {
          localStorage.removeItem("twiggy_token");
        }
      })
      .catch(() => {});
  }, []);

  const finishAuth = (newToken: string, newUser: UserProfile) => {
    localStorage.setItem("twiggy_token", newToken);
    setToken(newToken);
    setUser(newUser);
    setAuthError(null);
  };

  const handleQuickStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch("/api/eval/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        city,
        diet,
        allergens,
        budget: budget ? Number(budget) : undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data?.error?.message ?? "Failed to create session.");
      return;
    }
    const profileRes = await fetch("/api/profile", {
      headers: { Authorization: `Bearer ${data.token}` },
    });
    const profileData = await profileRes.json();
    finishAuth(data.token, profileData.user);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data?.error?.message ?? "Login failed.");
      return;
    }
    finishAuth(data.token, data.user);
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email,
        password,
        name,
        address,
        city,
        diet,
        allergens,
        defaultBudget: budget ? Number(budget) : null,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setAuthError(data?.error?.message ?? "Signup failed.");
      return;
    }
    finishAuth(data.token, data.user);
  };

  const handleLogout = () => {
    localStorage.removeItem("twiggy_token");
    setToken(null);
    setUser(null);
  };

  if (token && user) {
    return (
      <ChatWorkspace
        key={token}
        token={token}
        user={user}
        onLogout={handleLogout}
        onProfileUpdated={setUser}
      />
    );
  }

  return (
    <main style={{ maxWidth: 460, margin: "48px auto", padding: 24, background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12 }}>
      <h1 style={{ marginTop: 0, color: "var(--accent)" }}>Twiggy Genie</h1>
      <p style={{ color: "var(--muted)", fontSize: 14 }}>
        AI food ordering with code-enforced diet, allergen, and confirmation guardrails.
      </p>

      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        {(["quick", "login", "signup"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setMode(tab)}
            style={{
              flex: 1,
              padding: "8px 0",
              borderRadius: 8,
              border: "1px solid var(--border)",
              background: mode === tab ? "var(--accent)" : "var(--surface-2)",
              color: "#fff",
              fontWeight: 600,
              textTransform: "capitalize",
            }}
          >
            {tab === "quick" ? "Quick Demo" : tab}
          </button>
        ))}
      </div>

      {authError && (
        <div style={{ color: "var(--danger)", fontSize: 13, marginBottom: 12 }}>
          {authError}
        </div>
      )}

      {mode === "quick" && (
        <form onSubmit={handleQuickStart} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
            City
            <select value={city} onChange={(e) => setCity(e.target.value)}>
              {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
            Diet
            <select value={diet} onChange={(e) => setDiet(e.target.value as DietType)}>
              {DIETS.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13 }}>
            Budget (₹)
            <input type="number" value={budget} onChange={(e) => setBudget(e.target.value)} />
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {ALLERGENS.map((a) => {
              const checked = allergens.includes(a);
              return (
                <label key={a} style={{ fontSize: 13, display: "flex", gap: 4, alignItems: "center" }}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setAllergens((prev) =>
                        checked ? prev.filter((x) => x !== a) : [...prev, a]
                      )
                    }
                  />
                  {a}
                </label>
              );
            })}
          </div>
          <button type="submit" style={{ marginTop: 8, padding: "10px", borderRadius: 8, background: "var(--accent)", color: "#fff", border: "none", fontWeight: 600 }}>
            Start Ordering
          </button>
        </form>
      )}

      {mode === "login" && (
        <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" required placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} />
          <button type="submit" style={{ marginTop: 8, padding: "10px", borderRadius: 8, background: "var(--accent)", color: "#fff", border: "none", fontWeight: 600 }}>
            Log In
          </button>
        </form>
      )}

      {mode === "signup" && (
        <form onSubmit={handleSignup} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <input required placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input type="password" required minLength={6} placeholder="Password (min 6 chars)" value={password} onChange={(e) => setPassword(e.target.value)} />
          <input required placeholder="Delivery Address" value={address} onChange={(e) => setAddress(e.target.value)} />
          <select value={city} onChange={(e) => setCity(e.target.value)}>
            {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select value={diet} onChange={(e) => setDiet(e.target.value as DietType)}>
            {DIETS.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
          <button type="submit" style={{ marginTop: 8, padding: "10px", borderRadius: 8, background: "var(--accent)", color: "#fff", border: "none", fontWeight: 600 }}>
            Sign Up
          </button>
        </form>
      )}
    </main>
  );
}
