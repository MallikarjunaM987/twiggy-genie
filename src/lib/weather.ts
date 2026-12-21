import { CITY_DEFAULTS } from "./constants";

export interface ContextualSuggestion {
  timeSlot: "breakfast" | "lunch" | "evening" | "dinner" | "late-night";
  hourIST: number;
  temperatureC: number | null;
  condition: string;
  headline: string;
  prompts: string[];
}

function getISTHour(): number {
  const istString = new Date().toLocaleString("en-US", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    hour12: false,
  });
  return Number(istString) % 24;
}

export async function getContextualSuggestions(city: string): Promise<ContextualSuggestion> {
  const hour = getISTHour();
  const coords = CITY_DEFAULTS[city] ?? CITY_DEFAULTS.Bengaluru;

  let temperatureC: number | null = null;
  let weatherCode = 0;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lng}&current=temperature_2m,weather_code`,
      { signal: controller.signal, next: { revalidate: 900 } }
    );
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      temperatureC =
        typeof data?.current?.temperature_2m === "number"
          ? Math.round(data.current.temperature_2m)
          : null;
      weatherCode = Number(data?.current?.weather_code ?? 0);
    }
  } catch {
    // Graceful offline fallback
  }

  const isRainy = weatherCode >= 51 && weatherCode <= 99;
  const condition = isRainy
    ? "Rainy"
    : temperatureC !== null && temperatureC >= 32
      ? "Warm"
      : temperatureC !== null && temperatureC <= 20
        ? "Cool"
        : "Pleasant";

  let timeSlot: ContextualSuggestion["timeSlot"] = "dinner";
  let prompts: string[];
  let headline: string;

  if (hour >= 6 && hour < 11) {
    timeSlot = "breakfast";
    headline = `Good morning in ${city} — crisp South Indian picks`;
    prompts = [
      "Quick breakfast under ₹250 arriving in 30 mins",
      "Idli or dosa, mild spice, safe for my diet",
      "Kuch light nashta chahiye under ₹200",
    ];
  } else if (hour >= 11 && hour < 16) {
    timeSlot = "lunch";
    headline = `Lunchtime in ${city} — fast bowls & thalis`;
    prompts = [
      "Something spicy under ₹300 that arrives in 30 minutes",
      "Light healthy lunch under ₹350",
      "Biryani for two, dikhao pehle confirm karne se pehle",
    ];
  } else if (hour >= 16 && hour < 19) {
    timeSlot = "evening";
    headline = isRainy
      ? `Rainy evening in ${city} — hot street snacks!`
      : `Evening snack time in ${city}`;
    prompts = isRainy
      ? [
          "Hot spicy snacks under ₹200 for rainy weather",
          "Street food under ₹250 arriving fast",
          "Barish ho rahi hai, kuch garam aur chatpata batao",
        ]
      : [
          "Light street food snack under ₹200",
          "Dessert under ₹150 safe for me",
          "Kuch halka evening snack under ₹250",
        ];
  } else if (hour >= 19 && hour < 23) {
    timeSlot = "dinner";
    headline = `Dinner time in ${city}${temperatureC !== null ? ` · ${temperatureC}°C ${condition}` : ""}`;
    prompts = [
      "Comfort dinner under ₹350, safe for my allergies",
      "North Indian dinner for two",
      "Aaj dinner ke liye spicy aur tasty kuch under ₹300",
    ];
  } else {
    timeSlot = "late-night";
    headline = `Late-night cravings in ${city}`;
    prompts = [
      "Open right now, something quick under ₹300",
      "Dessert under ₹150 safe for me",
      "Kuch fast khana chahiye under ₹300",
    ];
  }

  return {
    timeSlot,
    hourIST: hour,
    temperatureC,
    condition,
    headline,
    prompts,
  };
}
