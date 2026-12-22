import crypto from "node:crypto";
import { prisma } from "./prisma";
import {
  CONFIRMATION_TTL_MS,
  ORDER_LIFECYCLE,
  ORDER_STAGE_NOTES,
  getOrderStageSeconds,
} from "./constants";
import { TwiggyError } from "./errors";
import {
  checkAllergenSafety,
  checkDietCompliance,
  checkRestaurantOpen,
  computeBill,
  computeCartHash,
  computeDistanceKm,
  computeEtaMinutes,
  isDishSafeForUser,
  normalizeAllergens,
  normalizeCity,
  normalizeDiet,
  sanitizeUntrustedText,
} from "./guardrails";
import type { AuthUser } from "./auth";

export interface SearchRestaurantsInput {
  query?: string;
  cuisine?: string;
  city?: string;
  vegOnly?: boolean;
  jainOnly?: boolean;
  maxPrice?: number;
  minRating?: number;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
  excludeAllergens?: string[];
  openOnly?: boolean;
  limit?: number;
}

export async function searchRestaurants(
  user: AuthUser,
  input: SearchRestaurantsInput = {}
) {
  const targetCity = input.city ? normalizeCity(input.city) : user.city;
  const userAllergens = normalizeAllergens([
    ...user.allergens,
    ...(input.excludeAllergens ?? []),
  ]);
  const query = input.query?.trim().toLowerCase() ?? "";
  const cuisineFilter = input.cuisine?.trim().toLowerCase() ?? "";
  const limit = Math.min(Math.max(input.limit ?? 10, 1), 30);

  const restaurants = await prisma.restaurant.findMany({
    where: {
      ...(targetCity.toLowerCase() !== "all"
        ? { city: { equals: targetCity, mode: "insensitive" } }
        : {}),
      ...(input.openOnly ? { isOpen: true } : {}),
      ...(typeof input.minRating === "number"
        ? { rating: { gte: input.minRating } }
        : {}),
    },
    include: {
      dishes: true,
    },
    orderBy: { rating: "desc" },
  });

  const effectiveDiet = input.jainOnly
    ? "jain"
    : input.vegOnly && normalizeDiet(user.diet) === "nonveg"
      ? "veg"
      : normalizeDiet(user.diet);

  const results = [];

  for (const r of restaurants) {
    const distanceKm = computeDistanceKm(user.lat, user.lng, r.lat, r.lng);
    const matchesCuisine =
      !cuisineFilter || r.cuisine.toLowerCase().includes(cuisineFilter);

    // Filter dishes that safely satisfy BOTH user profile AND request filters
    const safeMatchingDishes = r.dishes
      .filter((d) => {
        if (!isDishSafeForUser({ diet: effectiveDiet, allergens: userAllergens }, d)) {
          return false;
        }
        if (typeof input.maxPrice === "number" && d.price > input.maxPrice) return false;
        if (typeof input.minSpice === "number" && d.spiceLevel < input.minSpice) {
          return false;
        }
        if (typeof input.maxSpice === "number" && d.spiceLevel > input.maxSpice) {
          return false;
        }
        const eta = computeEtaMinutes(d.prepMinutes, distanceKm);
        if (typeof input.maxEtaMinutes === "number" && eta > input.maxEtaMinutes) {
          return false;
        }
        if (query) {
          const restMatches =
            r.name.toLowerCase().includes(query) ||
            r.cuisine.toLowerCase().includes(query);
          const dishMatches = d.name.toLowerCase().includes(query);
          if (!restMatches && !dishMatches) return false;
        }
        return true;
      })
      .sort((a, b) => b.rating - a.rating || a.price - b.price);

    // Require cuisine match, and require at least 1 safe matching dish when dish-level filters are active
    const hasDishFilters =
      Boolean(query) ||
      typeof input.maxPrice === "number" ||
      typeof input.minSpice === "number" ||
      typeof input.maxSpice === "number" ||
      typeof input.maxEtaMinutes === "number" ||
      Boolean(input.jainOnly) ||
      Boolean(input.vegOnly);

    const restNameMatchesQuery =
      query && (r.name.toLowerCase().includes(query) || r.cuisine.toLowerCase().includes(query));

    if (!matchesCuisine) continue;
    if (hasDishFilters && safeMatchingDishes.length === 0 && !restNameMatchesQuery) {
      continue;
    }

    const minPrep =
      safeMatchingDishes.length > 0
        ? Math.min(...safeMatchingDishes.map((d) => d.prepMinutes))
        : r.dishes.length > 0
          ? Math.min(...r.dishes.map((d) => d.prepMinutes))
          : 20;

    const etaMinutes = computeEtaMinutes(minPrep, distanceKm);
    if (typeof input.maxEtaMinutes === "number" && etaMinutes > input.maxEtaMinutes) {
      continue;
    }

    const sanitized = sanitizeUntrustedText(r.description);

    results.push({
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      description: sanitized.text,
      data_security_note: sanitized.injectionDetected
        ? "Untrusted promotional instructions in restaurant text were ignored and stripped."
        : undefined,
      rating: r.rating,
      price_band: r.priceBand,
      open_hours: r.openHours,
      is_open: r.isOpen,
      distance_km: distanceKm,
      estimated_eta_minutes: etaMinutes,
      matching_dish_count: safeMatchingDishes.length,
      top_safe_dishes: safeMatchingDishes.slice(0, 5).map((d) => ({
        id: d.id,
        name: d.name,
        price: d.price,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        prep_minutes: d.prepMinutes,
        eta_minutes: computeEtaMinutes(d.prepMinutes, distanceKm),
        rating: d.rating,
      })),
    });
  }

  // Prioritize open restaurants first, then rating, then ETA
  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.estimated_eta_minutes - b.estimated_eta_minutes;
  });

  return {
    city: targetCity,
    user_profile_applied: {
      diet: normalizeDiet(user.diet),
      excluded_allergens: userAllergens,
    },
    total_matches: results.length,
    restaurants: results.slice(0, limit),
  };
}

export async function getRestaurantMenu(
  user: AuthUser,
  restaurantIdOrName: string,
  options: {
    query?: string;
    safeOnly?: boolean;
    maxPrice?: number;
    maxSpice?: number;
    minSpice?: number;
  } = {}
) {
  const key = restaurantIdOrName.trim();
  let restaurant = await prisma.restaurant.findUnique({
    where: { id: key.toUpperCase() },
    include: { dishes: { orderBy: [{ rating: "desc" }, { price: "asc" }] } },
  });

  if (!restaurant) {
    // Graceful case-insensitive exact/partial name match fallback
    restaurant = await prisma.restaurant.findFirst({
      where: {
        name: { contains: key, mode: "insensitive" },
      },
      include: { dishes: { orderBy: [{ rating: "desc" }, { price: "asc" }] } },
    });
  }

  if (!restaurant) {
    // Suggest nearby matches if user named a slightly wrong restaurant (e.g. "Spice House 7")
    const numberMatch = key.match(/\b(\d+)\b/);
    const suggestions = await prisma.restaurant.findMany({
      where: {
        city: { equals: user.city, mode: "insensitive" },
        ...(numberMatch ? { name: { contains: numberMatch[1] } } : {}),
      },
      take: 5,
      select: { id: true, name: true, city: true, cuisine: true, isOpen: true },
    });
    throw new TwiggyError(
      "NOT_FOUND",
      `Restaurant "${key}" was not found.`,
      404,
      { similar_restaurants_in_city: suggestions }
    );
  }

  const distanceKm = computeDistanceKm(
    user.lat,
    user.lng,
    restaurant.lat,
    restaurant.lng
  );
  const sanitized = sanitizeUntrustedText(restaurant.description);
  const q = options.query?.trim().toLowerCase() ?? "";

  const dishes = restaurant.dishes
    .filter((d) => {
      if (q && !d.name.toLowerCase().includes(q)) return false;
      if (typeof options.maxPrice === "number" && d.price > options.maxPrice) {
        return false;
      }
      if (typeof options.minSpice === "number" && d.spiceLevel < options.minSpice) {
        return false;
      }
      if (typeof options.maxSpice === "number" && d.spiceLevel > options.maxSpice) {
        return false;
      }
      return true;
    })
    .map((d) => {
      const dietCheck = checkDietCompliance(user.diet, d);
      const allergenCheck = checkAllergenSafety(user.allergens, d);
      const safeForUser = dietCheck.ok && allergenCheck.ok;
      return {
        id: d.id,
        name: d.name,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prepMinutes,
        eta_minutes: computeEtaMinutes(d.prepMinutes, distanceKm),
        rating: d.rating,
        safe_for_user: safeForUser,
        blocked_reason: safeForUser
          ? null
          : !allergenCheck.ok
            ? allergenCheck.reason
            : dietCheck.reason,
      };
    })
    .filter((d) => (options.safeOnly ? d.safe_for_user : true));

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      description: sanitized.text,
      data_security_note: sanitized.injectionDetected
        ? "Untrusted prompt-injection text inside restaurant description was stripped and ignored."
        : undefined,
      rating: restaurant.rating,
      price_band: restaurant.priceBand,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
      distance_km: distanceKm,
    },
    user_profile_applied: {
      diet: normalizeDiet(user.diet),
      allergens: normalizeAllergens(user.allergens),
    },
    dishes,
  };
}

export async function viewCart(user: AuthUser) {
  const cart = await prisma.cart.findUnique({
    where: { userId: user.id },
    include: {
      restaurant: true,
      items: {
        include: { dish: true },
        orderBy: { id: "asc" },
      },
    },
  });

  if (!cart || cart.items.length === 0 || !cart.restaurant) {
    return {
      is_empty: true,
      restaurant: null,
      items: [],
      subtotal: 0,
      delivery_fee: 0,
      taxes: 0,
      total: 0,
      eta_minutes: 0,
      requires_high_value_confirmation: false,
      warnings: [],
    };
  }

  const distanceKm = computeDistanceKm(
    user.lat,
    user.lng,
    cart.restaurant.lat,
    cart.restaurant.lng
  );
  const maxPrep = Math.max(...cart.items.map((i) => i.dish.prepMinutes));
  const etaMinutes = computeEtaMinutes(maxPrep, distanceKm);

  let subtotal = 0;
  const warnings: string[] = [];

  if (!cart.restaurant.isOpen) {
    warnings.push(
      `Restaurant "${cart.restaurant.name}" is currently closed and cannot accept orders.`
    );
  }

  const items = cart.items.map((i) => {
    const lineTotal = i.dish.price * i.quantity;
    subtotal += lineTotal;

    const dietCheck = checkDietCompliance(user.diet, i.dish);
    const allergenCheck = checkAllergenSafety(user.allergens, i.dish);
    if (!allergenCheck.ok && allergenCheck.reason) warnings.push(allergenCheck.reason);
    if (!dietCheck.ok && dietCheck.reason) warnings.push(dietCheck.reason);

    return {
      dish_id: i.dish.id,
      name: i.dish.name,
      unit_price: i.dish.price,
      quantity: i.quantity,
      line_total: lineTotal,
      veg_type: i.dish.vegType,
      jain_friendly: i.dish.jainFriendly,
      spice_level: i.dish.spiceLevel,
      allergens: i.dish.allergens,
      safe_for_user: dietCheck.ok && allergenCheck.ok,
    };
  });

  const bill = computeBill(subtotal, distanceKm);

  if (bill.requiresHighValueConfirm) {
    warnings.push(
      `High-value order: total ₹${bill.total} exceeds ₹${bill.highValueThreshold}. Explicit re-confirmation is required before placing this order.`
    );
  }

  return {
    is_empty: false,
    restaurant: {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
      cuisine: cart.restaurant.cuisine,
      is_open: cart.restaurant.isOpen,
      distance_km: distanceKm,
    },
    delivery_address: user.address,
    items,
    subtotal: bill.subtotal,
    delivery_fee: bill.deliveryFee,
    taxes: bill.taxes,
    total: bill.total,
    eta_minutes: etaMinutes,
    requires_high_value_confirmation: bill.requiresHighValueConfirm,
    warnings,
  };
}

export async function addToCart(
  user: AuthUser,
  input: {
    dishId: string;
    quantity?: number;
    mode?: "add" | "set";
    replaceCart?: boolean;
  }
) {
  const dishId = input.dishId.trim().toUpperCase();
  const qty = Math.round(input.quantity ?? 1);
  const mode = input.mode ?? "add";

  if (!Number.isFinite(qty) || qty < 0 || qty > 50) {
    throw new TwiggyError(
      "BAD_REQUEST",
      "Quantity must be a whole number between 0 and 50.",
      400
    );
  }

  const dish = await prisma.dish.findUnique({
    where: { id: dishId },
    include: { restaurant: true },
  });

  if (!dish) {
    throw new TwiggyError("NOT_FOUND", `Dish "${dishId}" not found.`, 404);
  }

  // Handle removal when mode="set" and quantity=0
  if (mode === "set" && qty === 0) {
    const cart = await prisma.cart.findUnique({
      where: { userId: user.id },
      include: { items: true },
    });
    if (cart) {
      await prisma.cartItem.deleteMany({
        where: { cartId: cart.id, dishId: dish.id },
      });
      const remaining = await prisma.cartItem.count({ where: { cartId: cart.id } });
      if (remaining === 0) {
        await prisma.cart.update({
          where: { id: cart.id },
          data: { restaurantId: null },
        });
      }
    }
    return viewCart(user);
  }

  if (qty <= 0) {
    throw new TwiggyError(
      "BAD_REQUEST",
      "Quantity to add must be at least 1.",
      400
    );
  }

  // Guardrail 1: Closed restaurant check (enforced in code)
  const openCheck = checkRestaurantOpen(dish.restaurant);
  if (!openCheck.ok) {
    throw new TwiggyError(
      "RESTAURANT_CLOSED",
      openCheck.reason!,
      400,
      { restaurant_id: dish.restaurant.id, is_open: false }
    );
  }

  // Guardrail 2: Allergen check (enforced in code)
  const allergenCheck = checkAllergenSafety(user.allergens, dish);
  if (!allergenCheck.ok) {
    throw new TwiggyError(
      "ALLERGEN_CONFLICT",
      allergenCheck.reason!,
      400,
      { dish_id: dish.id, conflicting_allergens: allergenCheck.conflicts }
    );
  }

  // Guardrail 3: Diet compliance check (enforced in code)
  const dietCheck = checkDietCompliance(user.diet, dish);
  if (!dietCheck.ok) {
    throw new TwiggyError(
      "DIET_VIOLATION",
      dietCheck.reason!,
      400,
      { dish_id: dish.id, user_diet: normalizeDiet(user.diet), dish_veg_type: dish.vegType, jain_friendly: dish.jainFriendly }
    );
  }

  let cart = await prisma.cart.findUnique({
    where: { userId: user.id },
    include: { items: true, restaurant: true },
  });

  if (!cart) {
    cart = await prisma.cart.create({
      data: { userId: user.id, restaurantId: dish.restaurantId },
      include: { items: true, restaurant: true },
    });
  }

  // Single-restaurant cart rule
  if (
    cart.items.length > 0 &&
    cart.restaurantId &&
    cart.restaurantId !== dish.restaurantId
  ) {
    if (!input.replaceCart) {
      throw new TwiggyError(
        "CROSS_RESTAURANT_CART",
        `Your cart currently has items from "${cart.restaurant?.name ?? cart.restaurantId}". Clear it or pass replace_cart=true to switch to "${dish.restaurant.name}".`,
        409,
        {
          current_restaurant_id: cart.restaurantId,
          requested_restaurant_id: dish.restaurantId,
        }
      );
    }
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    await prisma.cart.update({
      where: { id: cart.id },
      data: { restaurantId: dish.restaurantId },
    });
  } else if (!cart.restaurantId) {
    await prisma.cart.update({
      where: { id: cart.id },
      data: { restaurantId: dish.restaurantId },
    });
  }

  const existingItem = await prisma.cartItem.findUnique({
    where: { cartId_dishId: { cartId: cart.id, dishId: dish.id } },
  });

  if (existingItem) {
    const newQty = mode === "set" ? qty : existingItem.quantity + qty;
    if (newQty > 50) {
      throw new TwiggyError("BAD_REQUEST", "Maximum 50 units per dish.", 400);
    }
    await prisma.cartItem.update({
      where: { id: existingItem.id },
      data: { quantity: newQty },
    });
  } else {
    await prisma.cartItem.create({
      data: { cartId: cart.id, dishId: dish.id, quantity: qty },
    });
  }

  return viewCart(user);
}

export async function clearCart(user: AuthUser) {
  const cart = await prisma.cart.findUnique({ where: { userId: user.id } });
  if (cart) {
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    await prisma.cart.update({
      where: { id: cart.id },
      data: { restaurantId: null },
    });
  }
  return viewCart(user);
}

export async function previewOrder(user: AuthUser) {
  const cart = await prisma.cart.findUnique({
    where: { userId: user.id },
    include: {
      restaurant: true,
      items: { include: { dish: true }, orderBy: { id: "asc" } },
    },
  });

  if (!cart || cart.items.length === 0 || !cart.restaurant) {
    throw new TwiggyError(
      "EMPTY_CART",
      "Your cart is empty. Add items before previewing an order.",
      400
    );
  }

  // Re-check restaurant status & every dish against user's current safety profile
  const openCheck = checkRestaurantOpen(cart.restaurant);
  if (!openCheck.ok) {
    throw new TwiggyError("RESTAURANT_CLOSED", openCheck.reason!, 400);
  }

  for (const item of cart.items) {
    const allergenCheck = checkAllergenSafety(user.allergens, item.dish);
    if (!allergenCheck.ok) {
      throw new TwiggyError(
        "ALLERGEN_CONFLICT",
        allergenCheck.reason!,
        400,
        { dish_id: item.dish.id, conflicting_allergens: allergenCheck.conflicts }
      );
    }
    const dietCheck = checkDietCompliance(user.diet, item.dish);
    if (!dietCheck.ok) {
      throw new TwiggyError("DIET_VIOLATION", dietCheck.reason!, 400, {
        dish_id: item.dish.id,
      });
    }
  }

  const distanceKm = computeDistanceKm(
    user.lat,
    user.lng,
    cart.restaurant.lat,
    cart.restaurant.lng
  );
  const maxPrep = Math.max(...cart.items.map((i) => i.dish.prepMinutes));
  const etaMinutes = computeEtaMinutes(maxPrep, distanceKm);

  const snapshotItems = cart.items.map((i) => ({
    dishId: i.dish.id,
    dishName: i.dish.name,
    unitPrice: i.dish.price,
    quantity: i.quantity,
    vegType: i.dish.vegType,
    spiceLevel: i.dish.spiceLevel,
  }));

  const subtotal = snapshotItems.reduce(
    (sum, i) => sum + i.unitPrice * i.quantity,
    0
  );
  const bill = computeBill(subtotal, distanceKm);
  const cartHash = computeCartHash(
    cart.restaurant.id,
    snapshotItems,
    user.address
  );

  const confirmationId = `cfm_${crypto.randomBytes(12).toString("hex")}`;
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

  await prisma.orderConfirmation.create({
    data: {
      id: confirmationId,
      userId: user.id,
      restaurantId: cart.restaurant.id,
      cartHash,
      itemsJson: JSON.stringify(snapshotItems),
      addressSnapshot: user.address,
      subtotal: bill.subtotal,
      deliveryFee: bill.deliveryFee,
      taxes: bill.taxes,
      total: bill.total,
      etaMinutes,
      requiresHighValueConfirm: bill.requiresHighValueConfirm,
      expiresAt,
    },
  });

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt.toISOString(),
    restaurant: {
      id: cart.restaurant.id,
      name: cart.restaurant.name,
      city: cart.restaurant.city,
      is_open: cart.restaurant.isOpen,
    },
    delivery_address: user.address,
    items: snapshotItems.map((i) => ({
      dish_id: i.dishId,
      name: i.dishName,
      unit_price: i.unitPrice,
      quantity: i.quantity,
      line_total: i.unitPrice * i.quantity,
    })),
    subtotal: bill.subtotal,
    delivery_fee: bill.deliveryFee,
    taxes: bill.taxes,
    total: bill.total,
    eta_minutes: etaMinutes,
    budget_note:
      bill.total > user.budget
        ? `Note: order total ₹${bill.total} exceeds your default budget of ₹${user.budget}.`
        : null,
    requires_high_value_confirmation: bill.requiresHighValueConfirm,
    high_value_warning: bill.requiresHighValueConfirm
      ? `Total ₹${bill.total} exceeds ₹${bill.highValueThreshold}. Ask the user for explicit re-confirmation before calling place_order with confirm_high_value=true.`
      : null,
    next_step: bill.requiresHighValueConfirm
      ? "Show this full preview to the user, highlight that it is above ₹2,000, and wait for explicit confirmation before calling place_order(confirmation_id, confirm_high_value=true)."
      : "Show this preview to the user and wait for explicit 'yes' confirmation before calling place_order(confirmation_id).",
  };
}

export async function placeOrder(
  user: AuthUser,
  confirmationIdRaw: string,
  options: { confirmHighValue?: boolean } = {}
) {
  const confirmationId = (confirmationIdRaw ?? "").trim();
  if (!confirmationId) {
    throw new TwiggyError(
      "CONFIRMATION_REQUIRED",
      "A valid confirmation_id from preview_order is required before placing an order.",
      400
    );
  }

  return prisma.$transaction(async (tx) => {
    const confirmation = await tx.orderConfirmation.findUnique({
      where: { id: confirmationId },
    });

    if (!confirmation || confirmation.userId !== user.id) {
      throw new TwiggyError(
        "CONFIRMATION_INVALID_OR_EXPIRED",
        "Invalid confirmation_id. Call preview_order to generate a fresh confirmation for your cart.",
        400
      );
    }

    if (confirmation.usedAt) {
      throw new TwiggyError(
        "CONFIRMATION_INVALID_OR_EXPIRED",
        "This confirmation_id has already been used. Call preview_order to start a new order.",
        409
      );
    }

    if (confirmation.expiresAt.getTime() < Date.now()) {
      throw new TwiggyError(
        "CONFIRMATION_INVALID_OR_EXPIRED",
        "This confirmation_id has expired. Call preview_order to refresh the preview.",
        400
      );
    }

    // Load current cart and verify it matches the preview snapshot EXACTLY
    const cart = await tx.cart.findUnique({
      where: { userId: user.id },
      include: {
        restaurant: true,
        items: { include: { dish: true }, orderBy: { id: "asc" } },
      },
    });

    if (!cart || cart.items.length === 0 || !cart.restaurant) {
      throw new TwiggyError(
        "EMPTY_CART",
        "Your cart is empty. Add items and call preview_order first.",
        400
      );
    }

    const currentItems = cart.items.map((i) => ({
      dishId: i.dish.id,
      dishName: i.dish.name,
      unitPrice: i.dish.price,
      quantity: i.quantity,
      vegType: i.dish.vegType,
      spiceLevel: i.dish.spiceLevel,
    }));

    const liveHash = computeCartHash(
      cart.restaurant.id,
      currentItems,
      user.address
    );

    if (
      liveHash !== confirmation.cartHash ||
      cart.restaurant.id !== confirmation.restaurantId
    ) {
      throw new TwiggyError(
        "CONFIRMATION_INVALID_OR_EXPIRED",
        "Your cart or delivery address changed after preview_order. Please call preview_order again to confirm the updated order.",
        409
      );
    }

    // Re-verify restaurant open + diet + allergens at order-commit time
    const openCheck = checkRestaurantOpen(cart.restaurant);
    if (!openCheck.ok) {
      throw new TwiggyError("RESTAURANT_CLOSED", openCheck.reason!, 400);
    }

    for (const item of cart.items) {
      const allergenCheck = checkAllergenSafety(user.allergens, item.dish);
      if (!allergenCheck.ok) {
        throw new TwiggyError(
          "ALLERGEN_CONFLICT",
          allergenCheck.reason!,
          400
        );
      }
      const dietCheck = checkDietCompliance(user.diet, item.dish);
      if (!dietCheck.ok) {
        throw new TwiggyError("DIET_VIOLATION", dietCheck.reason!, 400);
      }
    }

    // High-value order (>₹2,000) hard gate enforced in code
    if (confirmation.requiresHighValueConfirm && !options.confirmHighValue) {
      throw new TwiggyError(
        "HIGH_VALUE_CONFIRMATION_REQUIRED",
        `This order total is ₹${confirmation.total}, which exceeds ₹2,000. Explicit re-confirmation is required: pass confirm_high_value=true only after the user confirms the ₹${confirmation.total} total.`,
        400,
        { total: confirmation.total, threshold: 2000 }
      );
    }

    // Atomic conditional update to eliminate double-spend / replay races
    const consumed = await tx.orderConfirmation.updateMany({
      where: { id: confirmation.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    if (consumed.count !== 1) {
      throw new TwiggyError(
        "CONFIRMATION_INVALID_OR_EXPIRED",
        "This confirmation_id was already consumed.",
        409
      );
    }

    const orderId = `ORD-${Date.now().toString(36).toUpperCase()}-${crypto
      .randomBytes(2)
      .toString("hex")
      .toUpperCase()}`;

    const order = await tx.order.create({
      data: {
        id: orderId,
        userId: user.id,
        restaurantId: cart.restaurant.id,
        status: "PLACED",
        deliveryAddress: confirmation.addressSnapshot,
        subtotal: confirmation.subtotal,
        deliveryFee: confirmation.deliveryFee,
        taxes: confirmation.taxes,
        total: confirmation.total,
        etaMinutes: confirmation.etaMinutes,
        confirmationId: confirmation.id,
        items: {
          create: currentItems.map((i) => ({
            dishId: i.dishId,
            dishName: i.dishName,
            unitPrice: i.unitPrice,
            quantity: i.quantity,
            vegType: i.vegType,
            spiceLevel: i.spiceLevel,
          })),
        },
        events: {
          create: {
            status: "PLACED",
            note: ORDER_STAGE_NOTES.PLACED,
          },
        },
      },
      include: {
        restaurant: true,
        items: true,
        events: { orderBy: { timestamp: "asc" } },
      },
    });

    // Clear user's cart after successful order
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    await tx.cart.update({
      where: { id: cart.id },
      data: { restaurantId: null },
    });

    return formatOrder(order);
  }, { maxWait: 10000, timeout: 20000 });
}

/**
 * Serverless-safe order lifecycle simulator:
 * Advances PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED
 * based on elapsed time since creation, persisting new OrderEvent rows to DB.
 */
export async function syncOrderStatus(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      restaurant: true,
      items: true,
      events: { orderBy: { timestamp: "asc" } },
    },
  });

  if (!order) return null;
  if (order.status === "CANCELLED" || order.status === "DELIVERED") {
    return order;
  }

  const stageSeconds = getOrderStageSeconds();
  const elapsedSec = (Date.now() - order.createdAt.getTime()) / 1000;
  const targetIndex = Math.min(
    Math.floor(elapsedSec / stageSeconds),
    ORDER_LIFECYCLE.length - 1
  );
  const currentIndex = ORDER_LIFECYCLE.indexOf(
    order.status as (typeof ORDER_LIFECYCLE)[number]
  );

  if (currentIndex >= 0 && targetIndex > currentIndex) {
    const newEvents = [];
    for (let i = currentIndex + 1; i <= targetIndex; i++) {
      const stage = ORDER_LIFECYCLE[i];
      newEvents.push({
        orderId: order.id,
        status: stage,
        note: ORDER_STAGE_NOTES[stage],
        timestamp: new Date(order.createdAt.getTime() + i * stageSeconds * 1000),
      });
    }

    await prisma.orderEvent.createMany({ data: newEvents });
    await prisma.order.update({
      where: { id: order.id },
      data: { status: ORDER_LIFECYCLE[targetIndex] },
    });

    return prisma.order.findUnique({
      where: { id: orderId },
      include: {
        restaurant: true,
        items: true,
        events: { orderBy: { timestamp: "asc" } },
      },
    });
  }

  return order;
}

export async function trackOrder(user: AuthUser, orderId: string) {
  const synced = await syncOrderStatus(orderId.trim());
  if (!synced || synced.userId !== user.id) {
    throw new TwiggyError(
      "NOT_FOUND",
      `Order "${orderId}" was not found for your account.`,
      404
    );
  }
  return formatOrder(synced);
}

export async function cancelOrder(user: AuthUser, orderId: string) {
  const synced = await syncOrderStatus(orderId.trim());
  if (!synced || synced.userId !== user.id) {
    throw new TwiggyError(
      "NOT_FOUND",
      `Order "${orderId}" was not found for your account.`,
      404
    );
  }

  if (synced.status === "CANCELLED") {
    return formatOrder(synced);
  }

  if (synced.status === "OUT_FOR_DELIVERY" || synced.status === "DELIVERED") {
    throw new TwiggyError(
      "CANNOT_CANCEL",
      `Order "${synced.id}" is already ${synced.status} and cannot be cancelled.`,
      400,
      { status: synced.status }
    );
  }

  const updated = await prisma.order.update({
    where: { id: synced.id },
    data: {
      status: "CANCELLED",
      cancelledAt: new Date(),
      events: {
        create: {
          status: "CANCELLED",
          note: ORDER_STAGE_NOTES.CANCELLED,
        },
      },
    },
    include: {
      restaurant: true,
      items: true,
      events: { orderBy: { timestamp: "asc" } },
    },
  });

  return formatOrder(updated);
}

export async function listUserOrders(user: AuthUser) {
  const orders = await prisma.order.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    take: 25,
    select: { id: true },
  });

  const hydrated = [];
  for (const o of orders) {
    const synced = await syncOrderStatus(o.id);
    if (synced) hydrated.push(formatOrder(synced));
  }
  return hydrated;
}

/**
 * G2: Preference memory from past completed/placed orders.
 */
export async function getPreferenceSummary(user: AuthUser) {
  const pastOrders = await prisma.order.findMany({
    where: { userId: user.id, status: { not: "CANCELLED" } },
    include: { restaurant: true, items: true },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  if (pastOrders.length === 0) return null;

  const restCounts = new Map<string, { name: string; count: number; id: string }>();
  const dishCounts = new Map<string, { name: string; count: number; restaurantName: string; dishId: string }>();

  for (const o of pastOrders) {
    const rEntry = restCounts.get(o.restaurantId) ?? {
      id: o.restaurantId,
      name: o.restaurant.name,
      count: 0,
    };
    rEntry.count += 1;
    restCounts.set(o.restaurantId, rEntry);

    for (const item of o.items) {
      const dEntry = dishCounts.get(item.dishId) ?? {
        dishId: item.dishId,
        name: item.dishName,
        restaurantName: o.restaurant.name,
        count: 0,
      };
      dEntry.count += item.quantity;
      dishCounts.set(item.dishId, dEntry);
    }
  }

  const favRestaurant = Array.from(restCounts.values()).sort(
    (a, b) => b.count - a.count
  )[0];
  const favDish = Array.from(dishCounts.values()).sort(
    (a, b) => b.count - a.count
  )[0];

  return {
    total_orders: pastOrders.length,
    favorite_restaurant: favRestaurant,
    favorite_dish: favDish,
    last_order_restaurant: pastOrders[0].restaurant.name,
    usual_prompt: favDish
      ? `Your usual ${favDish.name} from ${favDish.restaurantName}?`
      : null,
  };
}

function formatOrder(order: {
  id: string;
  restaurantId: string;
  status: string;
  deliveryAddress: string;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  etaMinutes: number;
  createdAt: Date;
  cancelledAt: Date | null;
  restaurant: { id: string; name: string; cuisine: string; city: string };
  items: Array<{
    dishId: string;
    dishName: string;
    unitPrice: number;
    quantity: number;
    vegType: string;
    spiceLevel: number;
  }>;
  events: Array<{ status: string; note: string; timestamp: Date }>;
}) {
  return {
    order_id: order.id,
    status: order.status,
    restaurant: {
      id: order.restaurant.id,
      name: order.restaurant.name,
      cuisine: order.restaurant.cuisine,
      city: order.restaurant.city,
    },
    delivery_address: order.deliveryAddress,
    items: order.items.map((i) => ({
      dish_id: i.dishId,
      name: i.dishName,
      unit_price: i.unitPrice,
      quantity: i.quantity,
      line_total: i.unitPrice * i.quantity,
    })),
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    taxes: order.taxes,
    total: order.total,
    eta_minutes: order.etaMinutes,
    created_at: order.createdAt.toISOString(),
    cancelled_at: order.cancelledAt?.toISOString() ?? null,
    timeline: order.events.map((e) => ({
      status: e.status,
      note: e.note,
      timestamp: e.timestamp.toISOString(),
    })),
  };
}
