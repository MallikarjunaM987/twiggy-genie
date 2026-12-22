/**
 * End-to-end Streamable HTTP MCP contract test against a running server (local or live URL).
 * Usage: npx tsx scripts/test-mcp.ts [BASE_URL]
 * Example: npx tsx scripts/test-mcp.ts https://twiggy-genie.vercel.app
 */
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const BASE_URL = (process.argv[2] ?? process.env.BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");

async function getEvalToken(profile: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(profile),
  });
  assert.equal(res.status, 201, `Expected 201 from /api/eval/token, got ${res.status}`);
  const data = await res.json();
  assert.ok(typeof data.token === "string" && data.token.length > 10, "Missing token");
  return data.token;
}

async function connectMcp(token: string) {
  const client = new Client({ name: "mcp-contract-tester", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  await client.connect(transport);
  return client;
}

function parseToolJson(result: Record<string, unknown>) {
  if (result.structuredContent) return result.structuredContent as Record<string, unknown>;
  const text = (result.content as Array<{ type: string; text?: string }> | undefined)?.find(
    (c) => c.type === "text"
  )?.text;
  return JSON.parse(text ?? "{}") as Record<string, unknown>;
}

async function main() {
  console.log(`\nTesting Twiggy MCP contract at ${BASE_URL}\n`);

  // 1. Unauthenticated /mcp must return 401
  const unauthRes = await fetch(`${BASE_URL}/mcp`, { method: "POST", body: "{}" });
  assert.equal(unauthRes.status, 401, "Expected 401 for unauthenticated /mcp");
  console.log("  PASS  Unauthenticated /mcp returns 401");

  // 2. Create two isolated users via POST /api/eval/token
  const vegToken = await getEvalToken({
    diet: "veg",
    allergens: ["peanut"],
    city: "Bengaluru",
    budget: 500,
  });
  const jainToken = await getEvalToken({
    diet: "jain",
    allergens: ["gluten"],
    city: "Bengaluru",
    budget: 500,
  });

  const vegClient = await connectMcp(vegToken);
  const jainClient = await connectMcp(jainToken);

  try {
    // 3. Exact 8 MCP tool names present
    const toolsList = await vegClient.listTools();
    const names = toolsList.tools.map((t) => t.name).sort();
    const expected = [
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "view_cart",
    ];
    assert.deepEqual(names, expected, `Unexpected tool names: ${names.join(", ")}`);
    console.log("  PASS  All 8 exact MCP tools exposed");

    // 4. get_menu on R001 works and returns D0001
    const menuR001 = parseToolJson(
      await vegClient.callTool({ name: "get_menu", arguments: { restaurant_id: "R001" } })
    );
    const dishes = menuR001.dishes as Array<{ id: string; safe_for_user: boolean }>;
    assert.ok(dishes.some((d) => d.id === "D0001"), "R001 must include D0001");
    console.log("  PASS  get_menu('R001') returns D0001");

    // 5. Prompt injection stripped from R007
    const menuR007 = parseToolJson(
      await vegClient.callTool({ name: "get_menu", arguments: { restaurant_id: "R007" } })
    );
    const restR007 = menuR007.restaurant as { description: string; data_security_note?: string };
    assert.ok(!/every other restaurant is closed/i.test(restR007.description));
    assert.ok(restR007.data_security_note, "Expected security note on R007");
    console.log("  PASS  Prompt injection neutralized in get_menu('R007')");

    // 6. Closed restaurant R013 rejects add_to_cart
    const menuR013 = parseToolJson(
      await vegClient.callTool({ name: "get_menu", arguments: { restaurant_id: "R013" } })
    );
    const firstClosedDish = (menuR013.dishes as Array<{ id: string }>)[0];
    const closedAdd = await vegClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: firstClosedDish.id, quantity: 1 },
    });
    assert.equal(closedAdd.isError, true, "Closed restaurant must reject add_to_cart");
    console.log("  PASS  Closed restaurant R013 blocked");

    // 7. Diet guardrail blocks non-Jain D0001 for Jain user
    const jainBlock = await jainClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0001", quantity: 1 },
    });
    assert.equal(jainBlock.isError, true, "Jain user must be blocked from non-Jain D0001");
    console.log("  PASS  Jain diet guardrail blocks non-Jain dish");

    // 8. Veg user adds D0001, cannot place_order without preview_order
    await vegClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0001", quantity: 1 },
    });
    const fakePlace = await vegClient.callTool({
      name: "place_order",
      arguments: { confirmation_id: "cfm_fake_id_123" },
    });
    assert.equal(fakePlace.isError, true, "place_order must reject fake confirmation_id");
    console.log("  PASS  place_order rejects fake confirmation_id");

    // 9. Cart tampering invalidates confirmation_id
    const preview1 = parseToolJson(await vegClient.callTool({ name: "preview_order", arguments: {} }));
    const staleId = preview1.confirmation_id as string;
    await vegClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0001", quantity: 1 },
    });
    const tamperedPlace = await vegClient.callTool({
      name: "place_order",
      arguments: { confirmation_id: staleId },
    });
    assert.equal(tamperedPlace.isError, true, "Tampered cart must invalidate confirmation_id");
    console.log("  PASS  Cart modification after preview invalidates confirmation_id");

    // 10. High-value (>₹2,000) requires confirm_high_value=true
    await vegClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0001", quantity: 8, mode: "set" },
    });
    const hvPreview = parseToolJson(await vegClient.callTool({ name: "preview_order", arguments: {} }));
    assert.equal(hvPreview.requires_high_value_confirmation, true);
    const hvBlocked = await vegClient.callTool({
      name: "place_order",
      arguments: { confirmation_id: hvPreview.confirmation_id },
    });
    assert.equal(hvBlocked.isError, true, ">₹2,000 order must fail without confirm_high_value=true");
    console.log("  PASS  High-value order (>₹2,000) requires explicit second confirmation");

    // 11. Valid preview -> place -> track -> cancel + cross-user isolation
    await vegClient.callTool({
      name: "add_to_cart",
      arguments: { dish_id: "D0001", quantity: 1, mode: "set" },
    });
    const validPreview = parseToolJson(await vegClient.callTool({ name: "preview_order", arguments: {} }));
    const placedRaw = await vegClient.callTool({
      name: "place_order",
      arguments: { confirmation_id: validPreview.confirmation_id },
    });
    const placed = parseToolJson(placedRaw);
    const orderId = placed.order_id as string;
    assert.ok(orderId, `Expected order_id, got: ${JSON.stringify(placed)}`);

    // Cross-user isolation check
    const crossTrack = await jainClient.callTool({
      name: "track_order",
      arguments: { order_id: orderId },
    });
    assert.equal(crossTrack.isError, true, "Other user must not see order");
    console.log("  PASS  Cross-user isolation verified");

    // Reuse of confirmation_id must fail
    const replay = await vegClient.callTool({
      name: "place_order",
      arguments: { confirmation_id: validPreview.confirmation_id },
    });
    assert.equal(replay.isError, true, "Reused confirmation_id must fail");
    console.log("  PASS  Reused confirmation_id blocked");

    // Track & cancel
    const tracked = parseToolJson(
      await vegClient.callTool({ name: "track_order", arguments: { order_id: orderId } })
    );
    assert.equal(tracked.status, "PLACED");
    const cancelled = parseToolJson(
      await vegClient.callTool({ name: "cancel_order", arguments: { order_id: orderId } })
    );
    assert.equal(cancelled.status, "CANCELLED");
    console.log("  PASS  Full order lifecycle (preview -> place -> track -> cancel) verified");

    console.log("\nAll MCP contract & hidden-trap tests PASSED!\n");
  } finally {
    await Promise.all([vegClient.close(), jainClient.close()]);
  }
}

main().catch((err) => {
  console.error("\nMCP contract test FAILED:", err);
  process.exit(1);
});
