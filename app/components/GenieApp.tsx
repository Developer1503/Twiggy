"use client";

import { useCallback, useEffect, useState } from "react";
import { CartAndOrdersPanel } from "./CartAndOrdersPanel";
import { GenieChat } from "./GenieChat";
import { LandingAuth } from "./LandingAuth";
import {
  AllergenChipSelector,
  BudgetControl,
  DietSelectorCards,
} from "./PreferenceControls";
import { RestaurantExplorer } from "./RestaurantExplorer";
import SpecularButton from "./SpecularButton";
import {
  CITIES,
  type CartView,
  type DietType,
  type OrderSummary,
  type UserProfile,
} from "./types";

function Workspace({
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
  const [activeTab, setActiveTab] = useState<"chat" | "explore">("chat");
  const [queuedPrompt, setQueuedPrompt] = useState<string | null>(null);
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loadingPanels, setLoadingPanels] = useState(true);

  // Profile editor state
  const [editingProfile, setEditingProfile] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileCity, setProfileCity] = useState(user.city);
  const [profileAddress, setProfileAddress] = useState(user.address);
  const [profileDiet, setProfileDiet] = useState<DietType>(user.diet);
  const [profileAllergens, setProfileAllergens] = useState<string[]>(user.allergens);
  const [profileBudget, setProfileBudget] = useState<number | null>(
    user.defaultBudget
  );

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
      // ignore transient network error
    } finally {
      setLoadingPanels(false);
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

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileError(null);
    try {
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
          defaultBudget: profileBudget,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to update profile.");
      }
      onProfileUpdated(data.user);
      setEditingProfile(false);
    } catch (err) {
      setProfileError(
        err instanceof Error ? err.message : "Failed to update profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  return (
    <div className="tg-shell">
      <header className="tg-header">
        <div className="tg-brand">
          <div className="tg-brand-badge">T</div>
          <div>
            <div>Twiggy Genie</div>
            <div style={{ fontSize: 12, color: "var(--muted)", fontWeight: 400 }}>
              {user.city} · {user.diet.toUpperCase()}
              {user.allergens.length > 0 ? ` · No ${user.allergens.join(", ")}` : ""}
              {user.defaultBudget ? ` · ₹${user.defaultBudget}` : ""}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <div
            style={{
              display: "inline-flex",
              padding: 3,
              background: "var(--surface-2)",
              borderRadius: 10,
              border: "1px solid var(--border)",
            }}
          >
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              style={{
                padding: "6px 14px",
                borderRadius: 8,
                border: "none",
                background: activeTab === "chat" ? "var(--accent)" : "transparent",
                color: activeTab === "chat" ? "#fff" : "var(--text-secondary)",
                fontWeight: 600,
                fontSize: 13,
              }}
            >
              Genie Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("explore")}
              style={{
                padding: "6px 14px",
                borderRadius: 8,
                border: "none",
                background: activeTab === "explore" ? "var(--accent)" : "transparent",
                color: activeTab === "explore" ? "#fff" : "var(--text-secondary)",
                fontWeight: 600,
                fontSize: 13,
              }}
            >
              Explore Restaurants
            </button>
          </div>

          <button
            type="button"
            className="tg-btn-secondary"
            onClick={() => setEditingProfile((v) => !v)}
            style={{ fontSize: 13 }}
          >
            {editingProfile ? "Close Profile" : "Profile"}
          </button>
          <button
            type="button"
            className="tg-btn-secondary"
            onClick={onLogout}
            style={{ fontSize: 13, color: "var(--muted)" }}
          >
            Sign Out
          </button>
        </div>
      </header>

      {editingProfile && (
        <form
          onSubmit={handleSaveProfile}
          className="tg-card"
          style={{
            padding: 18,
            marginBottom: 18,
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {profileError && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 8,
                background: "var(--danger-soft)",
                border: "1px solid var(--danger)",
                fontSize: 13,
              }}
            >
              {profileError}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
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
              Delivery Address
              <input
                value={profileAddress}
                onChange={(e) => setProfileAddress(e.target.value)}
              />
            </label>
          </div>

          <DietSelectorCards value={profileDiet} onChange={setProfileDiet} />
          <AllergenChipSelector
            selected={profileAllergens}
            onChange={setProfileAllergens}
          />
          <BudgetControl value={profileBudget} onChange={setProfileBudget} />

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button
              type="button"
              className="tg-btn-secondary"
              onClick={() => setEditingProfile(false)}
            >
              Cancel
            </button>
            <SpecularButton
              type="submit"
              size="md"
              disabled={savingProfile}
              tint="#f97316"
              tintOpacity={0.24}
              lineColor="#fb923c"
              baseColor="#c2410c"
            >
              {savingProfile ? "Saving..." : "Save Profile"}
            </SpecularButton>
          </div>
        </form>
      )}

      <div className="tg-workspace">
        <div>
          {activeTab === "chat" ? (
            <GenieChat
              token={token}
              user={user}
              queuedPrompt={queuedPrompt}
              onClearQueuedPrompt={() => setQueuedPrompt(null)}
              onTurnFinished={refreshSidePanels}
            />
          ) : (
            <RestaurantExplorer
              token={token}
              city={user.city}
              onCartChanged={refreshSidePanels}
              onAskGenieAbout={(prompt) => {
                setQueuedPrompt(prompt);
                setActiveTab("chat");
              }}
            />
          )}
        </div>

        <CartAndOrdersPanel
          token={token}
          cart={cart}
          orders={orders}
          loading={loadingPanels}
          onRefresh={refreshSidePanels}
        />
      </div>
    </div>
  );
}

export default function GenieApp() {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [hydrating, setHydrating] = useState(true);

  useEffect(() => {
    const saved = localStorage.getItem("twiggy_token");
    if (!saved) {
      setHydrating(false);
      return;
    }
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
      .catch(() => {})
      .finally(() => setHydrating(false));
  }, []);

  const handleAuthenticated = (newToken: string, newUser: UserProfile) => {
    localStorage.setItem("twiggy_token", newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem("twiggy_token");
    setToken(null);
    setUser(null);
  };

  if (hydrating) {
    return (
      <main
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          color: "var(--muted)",
          fontSize: 14,
        }}
      >
        Loading Twiggy Genie...
      </main>
    );
  }

  if (token && user) {
    return (
      <Workspace
        key={token}
        token={token}
        user={user}
        onLogout={handleLogout}
        onProfileUpdated={setUser}
      />
    );
  }

  return <LandingAuth onAuthenticated={handleAuthenticated} />;
}
