"use client";

import { useState } from "react";
import SpecularButton from "./SpecularButton";
import {
  AllergenChipSelector,
  BudgetControl,
  DietSelectorCards,
} from "./PreferenceControls";
import { CITIES, type DietType, type UserProfile } from "./types";

export function LandingAuth({
  onAuthenticated,
}: {
  onAuthenticated: (token: string, user: UserProfile) => void;
}) {
  const [mode, setMode] = useState<"quick" | "login" | "signup">("quick");
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [city, setCity] = useState("Bengaluru");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState<number | null>(500);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [address, setAddress] = useState("100 MG Road");

  const handleQuickStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/eval/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          city,
          diet,
          allergens,
          budget: budget ?? undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error?.message ?? "Failed to create session.");
      }

      const profileRes = await fetch("/api/profile", {
        headers: { Authorization: `Bearer ${data.token}` },
      });
      const profileData = await profileRes.json();
      if (!profileRes.ok) {
        throw new Error(profileData?.error?.message ?? "Failed to load profile.");
      }
      onAuthenticated(data.token, profileData.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Failed to start session.");
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Login failed.");
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Login failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setAuthError(null);
    try {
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
          defaultBudget: budget,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error?.message ?? "Signup failed.");
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Signup failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="tg-landing">
      {/* Left Hero */}
      <div>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "6px 12px",
            borderRadius: 999,
            background: "var(--accent-soft)",
            border: "1px solid var(--accent)",
            color: "var(--accent)",
            fontSize: 12,
            fontWeight: 700,
            marginBottom: 18,
          }}
        >
          MCP-POWERED · CODE-ENFORCED GUARDRAILS
        </div>

        <h1
          style={{
            fontSize: "clamp(2.1rem, 4vw, 3.2rem)",
            lineHeight: 1.12,
            letterSpacing: "-0.03em",
            margin: "0 0 16px",
          }}
        >
          Order Smarter with{" "}
          <span style={{ color: "var(--accent)" }}>Twiggy Genie</span>
        </h1>

        <p
          style={{
            fontSize: 16,
            color: "var(--text-secondary)",
            maxWidth: 500,
            margin: "0 0 28px",
          }}
        >
          Conversational AI food ordering across 120 restaurants and 3,000 dishes—with
          deterministic diet, allergen, and two-step checkout protection built in code.
        </p>

        <div style={{ display: "grid", gap: 12, maxWidth: 480 }}>
          {[
            {
              title: "Zero-Leak Diet & Allergen Guardrails",
              desc: "Every dish is verified against your profile before entering your cart or preview.",
            },
            {
              title: "5-Minute Atomic Checkout Previews",
              desc: "Single-use preview IDs lock your cart, address, and >₹2,000 total confirmation.",
            },
            {
              title: "Live Delivery ETA & Order Tracking",
              desc: "Distance-based travel estimates and real-time order progress from PLACED to DELIVERED.",
            },
          ].map((item) => (
            <div
              key={item.title}
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                background: "var(--surface)",
                border: "1px solid var(--border)",
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 14, color: "#fff" }}>
                {item.title}
              </div>
              <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 2 }}>
                {item.desc}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right Onboarding / Auth Card */}
      <section className="tg-card" style={{ padding: 24 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 1fr)",
            gap: 8,
            marginBottom: 20,
            padding: 4,
            background: "var(--surface-2)",
            borderRadius: 10,
          }}
        >
          {(
            [
              ["quick", "Quick Demo"],
              ["login", "Log In"],
              ["signup", "Sign Up"],
            ] as const
          ).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setMode(tab);
                setAuthError(null);
              }}
              style={{
                padding: "8px 0",
                borderRadius: 8,
                border: "none",
                background: mode === tab ? "var(--accent)" : "transparent",
                color: mode === tab ? "#fff" : "var(--text-secondary)",
                fontWeight: 600,
                fontSize: 13,
              }}
            >
              {label}
            </button>
          ))}
        </div>

        {authError && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              background: "var(--danger-soft)",
              border: "1px solid var(--danger)",
              fontSize: 13,
              marginBottom: 14,
            }}
          >
            {authError}
          </div>
        )}

        {mode === "quick" && (
          <form onSubmit={handleQuickStart} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 500 }}>
              City
              <select value={city} onChange={(e) => setCity(e.target.value)}>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <div>
              <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 8 }}>
                Dietary Preference
              </div>
              <DietSelectorCards value={diet} onChange={setDiet} />
            </div>

            <div>
              <div style={{ fontSize: 13, fontWeight: 500, marginBottom: 8 }}>
                Allergens to Avoid
              </div>
              <AllergenChipSelector selected={allergens} onChange={setAllergens} />
            </div>

            <BudgetControl value={budget} onChange={setBudget} />

            <SpecularButton
              type="submit"
              size="lg"
              disabled={loading}
              tint="#f97316"
              tintOpacity={0.24}
              lineColor="#fb923c"
              baseColor="#c2410c"
              style={{ width: "100%" }}
            >
              {loading ? "Starting Genie..." : "Start Ordering →"}
            </SpecularButton>
          </form>
        )}

        {mode === "login" && (
          <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
              Email
              <input
                type="email"
                required
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
              Password
              <input
                type="password"
                required
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <SpecularButton
              type="submit"
              size="lg"
              disabled={loading}
              tint="#f97316"
              tintOpacity={0.24}
              lineColor="#fb923c"
              baseColor="#c2410c"
              style={{ width: "100%", marginTop: 6 }}
            >
              {loading ? "Logging in..." : "Log In"}
            </SpecularButton>
          </form>
        )}

        {mode === "signup" && (
          <form onSubmit={handleSignup} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <input
                required
                placeholder="Full Name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
              <select value={city} onChange={(e) => setCity(e.target.value)}>
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="email"
              required
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <input
              type="password"
              required
              minLength={6}
              placeholder="Password (min 6 chars)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <input
              required
              placeholder="Delivery Address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
            <DietSelectorCards value={diet} onChange={setDiet} />
            <AllergenChipSelector selected={allergens} onChange={setAllergens} />
            <BudgetControl value={budget} onChange={setBudget} />
            <SpecularButton
              type="submit"
              size="lg"
              disabled={loading}
              tint="#f97316"
              tintOpacity={0.24}
              lineColor="#fb923c"
              baseColor="#c2410c"
              style={{ width: "100%", marginTop: 4 }}
            >
              {loading ? "Creating Account..." : "Create Account"}
            </SpecularButton>
          </form>
        )}
      </section>
    </main>
  );
}
