import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

type RawRestaurant = {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
};

type RawDish = {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
};

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

async function seedCatalog() {
  const dataDir = path.join(process.cwd(), "data");
  const restaurants: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf-8")
  );
  const dishes: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf-8")
  );

  console.log(`Seeding ${restaurants.length} restaurants...`);
  for (const r of restaurants) {
    await prisma.restaurant.upsert({
      where: { id: r.id },
      update: {
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      },
      create: {
        id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        description: r.description,
        lat: r.lat,
        lng: r.lng,
        rating: r.rating,
        openHours: r.open_hours,
        isOpen: r.is_open,
        priceBand: r.price_band,
      },
    });
  }

  console.log(`Seeding ${dishes.length} dishes in batches...`);
  const existingDishIds = new Set(
    (await prisma.dish.findMany({ select: { id: true } })).map((d) => d.id)
  );
  const newDishes = dishes.filter((d) => !existingDishIds.has(d.id));

  if (newDishes.length > 0) {
    const batchSize = 250;
    for (let i = 0; i < newDishes.length; i += batchSize) {
      const batch = newDishes.slice(i, i + batchSize);
      await prisma.dish.createMany({
        data: batch.map((d) => ({
          id: d.id,
          restaurantId: d.restaurant_id,
          name: d.name,
          vegType: d.veg_type,
          jainFriendly: Boolean(d.jain_friendly),
          spiceLevel: d.spice_level,
          allergens: (d.allergens ?? []).map((a) => a.toLowerCase().trim()),
          price: d.price,
          prepMinutes: d.prep_minutes,
          rating: d.rating,
        })),
        skipDuplicates: true,
      });
    }
    console.log(`Inserted ${newDishes.length} new dishes.`);
  } else {
    console.log("All 3,000 dishes already exist — skipping insert.");
  }
}

async function seedDemoUsers() {
  const demoUsers = [
    {
      email: "demo.veg@twiggy.app",
      name: "Aarav (Veg · No Peanut)",
      password: "twiggy-demo-password",
      city: "Bengaluru",
      address: "100 Feet Road, Indiranagar, Bengaluru",
      lat: 12.9716,
      lng: 77.6412,
      diet: "veg",
      allergens: ["peanut"],
      budget: 500,
    },
    {
      email: "demo.jain@twiggy.app",
      name: "Meera (Jain · No Gluten)",
      password: "twiggy-demo-password",
      city: "Mumbai",
      address: "Linking Road, Bandra West, Mumbai",
      lat: 19.0596,
      lng: 72.8295,
      diet: "jain",
      allergens: ["gluten"],
      budget: 600,
    },
    {
      email: "demo.nonveg@twiggy.app",
      name: "Rohan (Non-Veg · No Shellfish)",
      password: "twiggy-demo-password",
      city: "Hyderabad",
      address: "Jubilee Hills, Hyderabad",
      lat: 17.4319,
      lng: 78.4073,
      diet: "nonveg",
      allergens: ["shellfish"],
      budget: 800,
    },
  ];

  for (const u of demoUsers) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {
        name: u.name,
        city: u.city,
        address: u.address,
        lat: u.lat,
        lng: u.lng,
        diet: u.diet,
        allergens: u.allergens,
        budget: u.budget,
      },
      create: {
        email: u.email,
        name: u.name,
        passwordHash: hashPassword(u.password),
        city: u.city,
        address: u.address,
        lat: u.lat,
        lng: u.lng,
        diet: u.diet,
        allergens: u.allergens,
        budget: u.budget,
      },
    });
  }
  console.log(`Seeded ${demoUsers.length} demo accounts (password: twiggy-demo-password).`);
}

async function main() {
  await seedCatalog();
  await seedDemoUsers();

  const [rCount, dCount, uCount] = await Promise.all([
    prisma.restaurant.count(),
    prisma.dish.count(),
    prisma.user.count(),
  ]);
  console.log(`Done! DB has ${rCount} restaurants, ${dCount} dishes, ${uCount} users.`);
}

main()
  .catch((err) => {
    console.error("Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
