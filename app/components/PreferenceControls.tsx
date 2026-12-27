"use client";

import { ALLERGENS, type DietType } from "./types";

const DIET_OPTIONS: {
  value: DietType;
  label: string;
  subtitle: string;
  badge: string;
}[] = [
  {
    value: "veg",
    label: "Vegetarian",
    subtitle: "Plant-based & dairy only",
    badge: "VEG",
  },
  {
    value: "jain",
    label: "Jain",
    subtitle: "Strict Jain-friendly dishes",
    badge: "JAIN",
  },
  {
    value: "eggetarian",
    label: "Eggetarian",
    subtitle: "Veg + egg dishes",
    badge: "EGG",
  },
  {
    value: "nonveg",
    label: "Non-Veg",
    subtitle: "All cuisines & proteins",
    badge: "ALL",
  },
];

const BUDGET_PRESETS = [250, 400, 600, 1000, 1500, 2500];

export function DietSelectorCards({
  value,
  onChange,
}: {
  value: DietType;
  onChange: (diet: DietType) => void;
}) {
  return (
    <div className="tg-diet-grid" role="radiogroup" aria-label="Dietary preference">
      {DIET_OPTIONS.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={`tg-diet-card${active ? " active" : ""}`}
          >
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "3px 7px",
                borderRadius: 6,
                background: active ? "var(--accent)" : "var(--surface-3)",
                color: active ? "#fff" : "var(--text-secondary)",
                flexShrink: 0,
                marginTop: 2,
              }}
            >
              {opt.badge}
            </span>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>{opt.label}</div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>{opt.subtitle}</div>
            </div>
          </button>
        );
      })}
    </div>
  );
}

export function AllergenChipSelector({
  selected,
  onChange,
}: {
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const toggle = (allergen: string) => {
    if (selected.includes(allergen)) {
      onChange(selected.filter((a) => a !== allergen));
    } else {
      onChange([...selected, allergen]);
    }
  };

  return (
    <div className="tg-chip-wrap" role="group" aria-label="Allergens to avoid">
      {ALLERGENS.map((a) => {
        const active = selected.includes(a);
        return (
          <button
            key={a}
            type="button"
            aria-pressed={active}
            onClick={() => toggle(a)}
            className={`tg-chip${active ? " active" : ""}`}
          >
            <span style={{ fontSize: 12 }}>{active ? "✓" : "+"}</span>
            <span>{a.replace("_", " ")}</span>
          </button>
        );
      })}
    </div>
  );
}

export function BudgetControl({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (next: number | null) => void;
}) {
  const sliderVal = value ?? 500;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
        }}
      >
        <span style={{ fontSize: 13, color: "var(--text-secondary)", fontWeight: 500 }}>
          Default Budget
        </span>
        <span
          style={{
            fontSize: 14,
            fontWeight: 700,
            color: value ? "var(--accent)" : "var(--muted)",
          }}
        >
          {value ? `₹${value.toLocaleString("en-IN")}` : "No limit"}
        </span>
      </div>

      <input
        type="range"
        className="tg-slider"
        min={100}
        max={3000}
        step={50}
        value={sliderVal}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Budget slider"
      />

      <div className="tg-chip-wrap">
        {BUDGET_PRESETS.map((preset) => {
          const active = value === preset;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => onChange(preset)}
              className={`tg-chip${active ? " active" : ""}`}
              style={{ fontSize: 12, padding: "4px 10px" }}
            >
              ₹{preset.toLocaleString("en-IN")}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onChange(null)}
          className={`tg-chip${value === null ? " active" : ""}`}
          style={{ fontSize: 12, padding: "4px 10px" }}
        >
          Any
        </button>
      </div>
    </div>
  );
}
