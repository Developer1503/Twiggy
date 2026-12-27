"use client";

import { useCallback, useEffect, useState } from "react";
import type { MenuDish, RestaurantSummary } from "./types";

const CUISINES = [
  "All",
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Healthy",
  "Desserts",
  "Seafood",
];

function getCuisineVisual(cuisine: string): {
  gradient: string;
  tag: string;
} {
  switch (cuisine.toLowerCase()) {
    case "south indian":
      return {
        gradient: "linear-gradient(135deg, #7c2d12 0%, #c2410c 60%, #f97316 100%)",
        tag: "Dosa · Idli · Filter Coffee",
      };
    case "biryani":
      return {
        gradient: "linear-gradient(135deg, #713f12 0%, #b45309 60%, #f59e0b 100%)",
        tag: "Dum · Spices · Raita",
      };
    case "chinese":
      return {
        gradient: "linear-gradient(135deg, #7f1d1d 0%, #b91c1c 60%, #ef4444 100%)",
        tag: "Wok · Noodles · Dimsum",
      };
    case "healthy":
      return {
        gradient: "linear-gradient(135deg, #14532d 0%, #15803d 60%, #22c55e 100%)",
        tag: "Bowls · Salads · Fresh",
      };
    case "desserts":
      return {
        gradient: "linear-gradient(135deg, #581c87 0%, #9333ea 60%, #ec4899 100%)",
        tag: "Sweets · Cakes · Gelato",
      };
    case "seafood":
      return {
        gradient: "linear-gradient(135deg, #0c4a6e 0%, #0369a1 60%, #06b6d4 100%)",
        tag: "Coastal · Catch · Curry",
      };
    case "street food":
      return {
        gradient: "linear-gradient(135deg, #78350f 0%, #d97706 60%, #fb923c 100%)",
        tag: "Chaat · Crunch · Tangy",
      };
    default:
      return {
        gradient: "linear-gradient(135deg, #312e81 0%, #4f46e5 60%, #f97316 100%)",
        tag: "Curries · Tandoor · Naan",
      };
  }
}

export function RestaurantExplorer({
  token,
  city,
  onCartChanged,
  onAskGenieAbout,
}: {
  token: string;
  city: string;
  onCartChanged: () => void;
  onAskGenieAbout: (prompt: string) => void;
}) {
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cuisine, setCuisine] = useState("All");
  const [vegOnly, setVegOnly] = useState(false);
  const [query, setQuery] = useState("");

  // Selected restaurant menu state
  const [selectedRest, setSelectedRest] = useState<RestaurantSummary | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDish[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [addFeedback, setAddFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  const loadRestaurants = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      params.set("city", city);
      if (cuisine !== "All") params.set("cuisine", cuisine);
      if (vegOnly) params.set("veg", "true");
      if (query.trim()) params.set("query", query.trim());
      params.set("limit", "18");

      const res = await fetch(`/api/restaurants?${params.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to load restaurants.");
      }
      setRestaurants(data.restaurants ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load restaurants.");
    } finally {
      setLoading(false);
    }
  }, [token, city, cuisine, vegOnly, query]);

  useEffect(() => {
    loadRestaurants();
  }, [loadRestaurants]);

  const openMenu = async (rest: RestaurantSummary) => {
    setSelectedRest(rest);
    setMenuLoading(true);
    setMenuError(null);
    setAddFeedback(null);
    try {
      const res = await fetch(`/api/restaurants/${rest.id}/menu`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to load menu.");
      }
      setMenuDishes(data.dishes ?? []);
    } catch (err) {
      setMenuError(err instanceof Error ? err.message : "Failed to load menu.");
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAddDish = async (dish: MenuDish) => {
    setAddingDishId(dish.id);
    setAddFeedback(null);
    try {
      const res = await fetch("/api/cart", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dishId: dish.id, quantity: 1 }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Could not add dish.");
      }
      setAddFeedback({ type: "ok", text: `Added ${dish.name} to cart.` });
      onCartChanged();
    } catch (err) {
      setAddFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Blocked by guardrail.",
      });
    } finally {
      setAddingDishId(null);
    }
  };

  if (selectedRest) {
    const visual = getCuisineVisual(selectedRest.cuisine);
    return (
      <div className="tg-card" style={{ padding: 18 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            marginBottom: 14,
          }}
        >
          <button
            type="button"
            className="tg-btn-secondary"
            onClick={() => setSelectedRest(null)}
          >
            ← Back to Restaurants
          </button>
          <button
            type="button"
            className="tg-btn-secondary"
            onClick={() =>
              onAskGenieAbout(`Recommend a safe dish from ${selectedRest.name}`)
            }
          >
            Ask Genie about {selectedRest.name}
          </button>
        </div>

        <div
          style={{
            background: visual.gradient,
            borderRadius: 12,
            padding: "18px 20px",
            marginBottom: 16,
          }}
        >
          <div style={{ fontSize: 12, opacity: 0.85, fontWeight: 600 }}>
            {selectedRest.cuisine} · {selectedRest.city}
          </div>
          <h2 style={{ margin: "4px 0 6px", fontSize: 22 }}>{selectedRest.name}</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12, fontSize: 13 }}>
            <span>★ {selectedRest.rating.toFixed(1)}</span>
            <span>~{selectedRest.etaMinutes} min delivery</span>
            <span>{selectedRest.distanceKm} km away</span>
            <span>{"₹".repeat(selectedRest.priceBand)}</span>
          </div>
        </div>

        {addFeedback && (
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 8,
              marginBottom: 12,
              fontSize: 13,
              background:
                addFeedback.type === "ok"
                  ? "var(--success-soft)"
                  : "var(--danger-soft)",
              border: `1px solid ${
                addFeedback.type === "ok" ? "var(--success)" : "var(--danger)"
              }`,
            }}
          >
            {addFeedback.text}
          </div>
        )}

        {menuLoading ? (
          <div style={{ display: "grid", gap: 10 }}>
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="tg-skeleton" style={{ height: 68 }} />
            ))}
          </div>
        ) : menuError ? (
          <div style={{ color: "var(--danger)", fontSize: 14 }}>{menuError}</div>
        ) : (
          <div style={{ display: "grid", gap: 10, maxHeight: "55vh", overflowY: "auto" }}>
            {menuDishes.map((dish) => {
              const dotColor =
                dish.vegType === "veg"
                  ? "#22c55e"
                  : dish.vegType === "egg"
                  ? "#eab308"
                  : "#ef4444";
              return (
                <div
                  key={dish.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    padding: "12px 14px",
                    borderRadius: 10,
                    background: "var(--surface-2)",
                    border: "1px solid var(--border)",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span
                        style={{
                          width: 10,
                          height: 10,
                          borderRadius: "50%",
                          background: dotColor,
                          flexShrink: 0,
                        }}
                        title={dish.vegType}
                      />
                      <strong style={{ fontSize: 14 }}>{dish.name}</strong>
                      {dish.jainFriendly && (
                        <span
                          style={{
                            fontSize: 10,
                            padding: "2px 6px",
                            borderRadius: 4,
                            background: "var(--success-soft)",
                            color: "var(--success)",
                            fontWeight: 700,
                          }}
                        >
                          JAIN
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>
                      ₹{dish.price} · Spice {dish.spiceLevel}/5 · ~{dish.etaMinutes}m · ★{" "}
                      {dish.rating.toFixed(1)}
                      {dish.allergens && dish.allergens.length > 0
                        ? ` · Allergens: ${dish.allergens.join(", ")}`
                        : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="tg-btn-primary"
                    disabled={addingDishId === dish.id}
                    onClick={() => handleAddDish(dish)}
                    style={{ padding: "7px 14px", fontSize: 13, flexShrink: 0 }}
                  >
                    {addingDishId === dish.id ? "Adding..." : "+ Add"}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="tg-card" style={{ padding: 18 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 14,
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: 18 }}>Restaurants in {city}</h2>
          <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--muted)" }}>
            Live ratings, cuisine tags, and distance-based delivery ETAs
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dish or restaurant..."
            style={{ width: 200, padding: "7px 10px", fontSize: 13 }}
          />
          <button
            type="button"
            onClick={() => setVegOnly((v) => !v)}
            className={`tg-chip${vegOnly ? " active" : ""}`}
          >
            Veg Only
          </button>
        </div>
      </div>

      <div className="tg-chip-wrap" style={{ marginBottom: 16 }}>
        {CUISINES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCuisine(c)}
            className={`tg-chip${cuisine === c ? " active" : ""}`}
            style={{ fontSize: 12, padding: "5px 11px" }}
          >
            {c}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="tg-rest-grid">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="tg-skeleton" style={{ height: 196 }} />
          ))}
        </div>
      ) : error ? (
        <div
          style={{
            padding: 16,
            borderRadius: 10,
            background: "var(--danger-soft)",
            border: "1px solid var(--danger)",
            fontSize: 14,
          }}
        >
          {error}{" "}
          <button
            type="button"
            onClick={loadRestaurants}
            style={{
              marginLeft: 8,
              background: "transparent",
              color: "#fff",
              border: "underline",
            }}
          >
            Retry
          </button>
        </div>
      ) : restaurants.length === 0 ? (
        <div style={{ padding: 28, textAlign: "center", color: "var(--muted)" }}>
          No open restaurants matched your filters in {city}. Try clearing filters or asking Genie!
        </div>
      ) : (
        <div className="tg-rest-grid">
          {restaurants.map((r) => {
            const visual = getCuisineVisual(r.cuisine);
            return (
              <div key={r.id} className="tg-rest-card">
                <div
                  style={{
                    height: 92,
                    background: visual.gradient,
                    padding: 12,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    position: "relative",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "3px 8px",
                        borderRadius: 999,
                        background: "rgba(0,0,0,0.45)",
                        color: "#fff",
                      }}
                    >
                      {r.cuisine}
                    </span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 700,
                        padding: "3px 8px",
                        borderRadius: 6,
                        background: "rgba(0,0,0,0.55)",
                        color: "#fde047",
                      }}
                    >
                      ★ {r.rating.toFixed(1)}
                    </span>
                  </div>
                  <div style={{ fontSize: 11, color: "rgba(255,255,255,0.85)", fontWeight: 500 }}>
                    {visual.tag}
                  </div>
                </div>

                <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{r.name}</div>
                  <div style={{ fontSize: 12, color: "var(--muted)", display: "flex", justifyContent: "space-between" }}>
                    <span>~{r.etaMinutes} min · {r.distanceKm} km</span>
                    <span>From ₹{r.minDishPrice}</span>
                  </div>
                  <button
                    type="button"
                    className="tg-btn-secondary"
                    onClick={() => openMenu(r)}
                    style={{ marginTop: "auto", width: "100%", fontSize: 13 }}
                  >
                    View Menu
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
