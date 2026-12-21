export interface UserProfile {
  id: string;
  email: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: "veg" | "jain" | "eggetarian" | "nonveg" | string;
  allergens: string[];
  budget: number;
}

export interface CartItemView {
  dish_id: string;
  name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  safe_for_user: boolean;
}

export interface CartView {
  is_empty: boolean;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    distance_km: number;
  } | null;
  delivery_address?: string;
  items: CartItemView[];
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  requires_high_value_confirmation: boolean;
  warnings: string[];
}

export interface OrderPreviewView {
  confirmation_id: string;
  expires_at: string;
  restaurant: { id: string; name: string; city: string; is_open: boolean };
  delivery_address: string;
  items: Array<{
    dish_id: string;
    name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  budget_note: string | null;
  requires_high_value_confirmation: boolean;
  high_value_warning: string | null;
}

export interface OrderView {
  order_id: string;
  status: string;
  restaurant: { id: string; name: string; cuisine: string; city: string };
  delivery_address: string;
  items: Array<{
    dish_id: string;
    name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  created_at: string;
  cancelled_at: string | null;
  timeline: Array<{ status: string; note: string; timestamp: string }>;
}

export interface ToolTrace {
  id: string;
  name: string;
  args: Record<string, unknown>;
  result?: unknown;
  isError?: boolean;
  durationMs?: number;
  running?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolCalls?: ToolTrace[];
  latencyMs?: number;
  costUsd?: number;
}

export interface SuggestionsData {
  contextual: {
    timeSlot: string;
    hourIST: number;
    temperatureC: number | null;
    condition: string;
    headline: string;
    prompts: string[];
  };
  preferences: {
    total_orders: number;
    favorite_restaurant: { id: string; name: string; count: number };
    favorite_dish: { dishId: string; name: string; restaurantName: string; count: number };
    usual_prompt: string | null;
  } | null;
}
