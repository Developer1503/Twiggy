export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";
export type VegType = "veg" | "egg" | "nonveg";

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  address: string;
  city: string;
  diet: DietType;
  allergens: string[];
  defaultBudget: number | null;
}

export interface RestaurantSummary {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  distanceKm: number;
  etaMinutes: number;
  minDishPrice: number;
}

export interface MenuDish {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[] | null;
  price: number;
  prepMinutes: number;
  etaMinutes: number;
  rating: number;
}

export interface CartView {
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

export interface OrderPreviewView {
  previewId: string;
  restaurant: { id: string; name: string; city: string };
  items: {
    dishId: string;
    dishName: string;
    quantity: number;
    unitPrice: number;
  }[];
  totalAmount: number;
  deliveryAddress: string;
  estimatedMinutes: number;
  expiresAt: string;
  requiresHighValueConfirmation: boolean;
}

export interface OrderSummary {
  id: string;
  restaurantName: string;
  status: string;
  totalAmount: number;
  deliveryAddress: string;
  estimatedMinutes: number;
  placedAt: string;
  items: { dishId: string; dishName: string; quantity: number; unitPrice: number }[];
}

export const CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;

export const ALLERGENS = [
  "peanut",
  "tree_nut",
  "dairy",
  "gluten",
  "soy",
  "egg",
  "shellfish",
] as const;
