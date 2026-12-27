import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod";
import type { PublicUser } from "@/lib/auth";
import {
  addToCart,
  cancelOrder,
  CommerceError,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from "@/lib/commerce";

const restaurantSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  openHours: z.string(),
  isOpen: z.boolean(),
  priceBand: z.number(),
  distanceKm: z.number(),
  etaMinutes: z.number(),
  minDishPrice: z.number(),
});

const menuDishSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  name: z.string(),
  vegType: z.enum(["veg", "egg", "nonveg"]),
  jainFriendly: z.boolean(),
  spiceLevel: z.number(),
  allergens: z.array(z.string()).nullable(),
  price: z.number(),
  prepMinutes: z.number(),
  etaMinutes: z.number(),
  rating: z.number(),
});

const cartViewSchema = z.object({
  cartId: z.string().nullable(),
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      isOpen: z.boolean(),
    })
    .nullable(),
  items: z.array(
    z.object({
      dishId: z.string(),
      dishName: z.string(),
      quantity: z.number(),
      unitPrice: z.number(),
      lineTotal: z.number(),
      prepMinutes: z.number(),
      vegType: z.enum(["veg", "egg", "nonveg"]),
      jainFriendly: z.boolean(),
      allergens: z.array(z.string()).nullable(),
    })
  ),
  subtotal: z.number(),
  itemCount: z.number(),
  estimatedMinutes: z.number(),
});

const orderSummarySchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  status: z.enum([
    "PLACED",
    "ACCEPTED",
    "PREPARING",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "CANCELLED",
  ]),
  totalAmount: z.number(),
  deliveryAddress: z.string(),
  estimatedMinutes: z.number(),
  placedAt: z.string(),
  cancelledAt: z.string().nullable(),
  items: z.array(
    z.object({
      dishId: z.string(),
      dishName: z.string(),
      quantity: z.number(),
      unitPrice: z.number(),
    })
  ),
});

function toolSuccess(output: Record<string, unknown>) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(output) }],
    structuredContent: output,
  };
}

function toolError(err: unknown) {
  if (err instanceof CommerceError) {
    return {
      isError: true as const,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            code: err.code,
            message: err.message,
            recovery: err.recovery,
          }),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : "Unexpected error";
  return {
    isError: true as const,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({
          code: "INTERNAL_ERROR",
          message,
          recovery: "Check your arguments and try again.",
        }),
      },
    ],
  };
}

export function createTwiggyMcpServer(user: PublicUser): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description:
        "Search open restaurants in the user's city (or specified city) by cuisine, veg availability, max dish price, min rating, max delivery ETA in minutes, or query.",
      inputSchema: z.object({
        city: z.string().optional().describe("City name; defaults to user's city."),
        cuisine: z.string().optional().describe("Cuisine filter, e.g. South Indian, Chinese, Biryani."),
        veg: z.boolean().optional().describe("If true, only return restaurants with vegetarian dishes."),
        maxPrice: z.number().optional().describe("Maximum dish price in rupees."),
        minRating: z.number().optional().describe("Minimum restaurant rating (1-5)."),
        maxEtaMinutes: z.number().optional().describe("Maximum delivery ETA in minutes."),
        query: z.string().optional().describe("Search by restaurant or dish name."),
        limit: z.number().int().positive().max(50).optional().describe("Max results (default 20)."),
      }),
      outputSchema: z.object({
        restaurants: z.array(restaurantSummarySchema),
      }),
    },
    async (args) => {
      try {
        const restaurants = await searchRestaurants(user, args);
        return toolSuccess({ restaurants });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Get a restaurant's details and dishes, optionally filtered by vegOnly, maxPrice, spiceMax (0-5), or dish name query.",
      inputSchema: z.object({
        restaurantId: z.string().describe("Restaurant ID (e.g. R001)."),
        vegOnly: z.boolean().optional().describe("If true, only return vegetarian dishes."),
        maxPrice: z.number().optional().describe("Maximum dish price in rupees."),
        spiceMax: z.number().int().min(0).max(5).optional().describe("Maximum spice level (0-5)."),
        query: z.string().optional().describe("Filter dishes by name."),
      }),
      outputSchema: z.object({
        restaurant: z.object({
          id: z.string(),
          name: z.string(),
          city: z.string(),
          cuisine: z.string(),
          rating: z.number(),
          openHours: z.string(),
          isOpen: z.boolean(),
          priceBand: z.number(),
          distanceKm: z.number(),
          travelMinutes: z.number(),
        }),
        dishes: z.array(menuDishSchema),
      }),
    },
    async ({ restaurantId, ...filters }) => {
      try {
        const menu = await getMenu(user, restaurantId, filters);
        return toolSuccess({ restaurant: menu.restaurant, dishes: menu.dishes });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "add_to_cart",
    {
      title: "Add or Update Dish in Cart",
      description:
        "Add a dish to the user's cart, or set its exact quantity (use setQuantity: true and quantity: 0 to remove an item). Enforces diet, allergen, open-restaurant, and single-restaurant-per-cart guardrails.",
      inputSchema: z.object({
        dishId: z.string().describe("Dish ID (e.g. D0001)."),
        quantity: z.number().int().min(0).default(1).describe("Quantity to add (or exact quantity when setQuantity is true; 0 removes the item)."),
        setQuantity: z
          .boolean()
          .optional()
          .describe("Set true to set exact quantity (e.g. 'make it two' or 0 to remove) instead of adding."),
        replaceIfDifferentRestaurant: z
          .boolean()
          .optional()
          .describe("Set true to replace the existing cart if it belongs to another restaurant."),
      }),
      outputSchema: z.object({
        cart: cartViewSchema,
      }),
    },
    async (args) => {
      try {
        const cart = await addToCart(user, args);
        return toolSuccess({ cart });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description: "View the user's current cart items, subtotal, and estimated delivery time.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        cart: cartViewSchema,
      }),
    },
    async () => {
      try {
        const cart = await viewCart(user);
        return toolSuccess({ cart });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Create a 5-minute single-use confirmation preview bound to the user, current cart snapshot, total, and delivery address.",
      inputSchema: z.object({}),
      outputSchema: z.object({
        preview: z.object({
          previewId: z.string(),
          restaurant: z.object({
            id: z.string(),
            name: z.string(),
            city: z.string(),
          }),
          items: z.array(
            z.object({
              dishId: z.string(),
              dishName: z.string(),
              quantity: z.number(),
              unitPrice: z.number(),
              prepMinutes: z.number(),
              vegType: z.enum(["veg", "egg", "nonveg"]),
              jainFriendly: z.boolean(),
              allergens: z.array(z.string()).nullable(),
            })
          ),
          totalAmount: z.number(),
          deliveryAddress: z.string(),
          estimatedMinutes: z.number(),
          expiresAt: z.string(),
          requiresHighValueConfirmation: z.boolean(),
        }),
      }),
    },
    async () => {
      try {
        const preview = await previewOrder(user);
        return toolSuccess({ preview });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Place an order using a valid previewId from preview_order. For totals above ₹2,000, confirmedTotal must equal the exact preview total.",
      inputSchema: z.object({
        previewId: z.string().describe("Confirmation previewId returned by preview_order."),
        confirmedTotal: z
          .number()
          .optional()
          .describe("Required when totalAmount > 2000; must equal the exact preview total."),
      }),
      outputSchema: z.object({
        order: orderSummarySchema,
      }),
    },
    async (args) => {
      try {
        const order = await placeOrder(user, args);
        return toolSuccess({ order });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Get the current status (PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED, or CANCELLED) and items for an order.",
      inputSchema: z.object({
        orderId: z.string().describe("Order UUID."),
      }),
      outputSchema: z.object({
        order: orderSummarySchema,
      }),
    },
    async ({ orderId }) => {
      try {
        const order = await trackOrder(user.id, orderId);
        return toolSuccess({ order });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description: "Cancel an order. Only allowed while the order is in PLACED or ACCEPTED status.",
      inputSchema: z.object({
        orderId: z.string().describe("Order UUID to cancel."),
      }),
      outputSchema: z.object({
        order: orderSummarySchema,
      }),
    },
    async ({ orderId }) => {
      try {
        const order = await cancelOrder(user.id, orderId);
        return toolSuccess({ order });
      } catch (err) {
        return toolError(err);
      }
    }
  );

  return server;
}
