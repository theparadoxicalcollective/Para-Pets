import assert from "node:assert/strict";
import { chromium } from "playwright";

/**
 * Opt-in browser smoke pilot. Uses Vite's local dev server with API responses
 * stubbed in the browser; never connects to Railway or a player account.
 * Expand to authenticated gameplay only with an isolated fixture backend.
 */
const base = process.env.SMOKE_BASE_URL ?? "http://127.0.0.1:4173";
const browser = await chromium.launch({ headless: true });
try {
  // Chromium emulation is not a substitute for Android Chrome/WebView or iOS Safari
  // device testing. Explicit CSS viewport sizes protect small and large layouts.
  const androidUserAgent = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
  for (const { name, width, height, isMobile, hasTouch, deviceScaleFactor, userAgent } of [
    { name: "compact phone", width: 320, height: 568, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    { name: "small Android phone", width: 360, height: 800, isMobile: true, hasTouch: true, deviceScaleFactor: 3, userAgent: androidUserAgent },
    { name: "narrow phone", width: 375, height: 667, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    { name: "iPhone-sized phone", width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
    { name: "large Android phone", width: 412, height: 915, isMobile: true, hasTouch: true, deviceScaleFactor: 2.625, userAgent: androidUserAgent },
    { name: "wide phone", width: 430, height: 932, isMobile: true, hasTouch: true, deviceScaleFactor: 3 },
    { name: "Android phone landscape", width: 800, height: 360, isMobile: true, hasTouch: true, deviceScaleFactor: 3, userAgent: androidUserAgent },
    { name: "Android-sized tablet", width: 800, height: 1280, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: androidUserAgent },
    { name: "tablet", width: 834, height: 1194, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    { name: "tablet landscape", width: 1194, height: 834, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
    { name: "small laptop", width: 1366, height: 768, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
    { name: "desktop", width: 1440, height: 900, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
    { name: "full HD desktop", width: 1920, height: 1080, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
    { name: "large desktop", width: 2560, height: 1440, isMobile: false, hasTouch: false, deviceScaleFactor: 1 },
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile, hasTouch, deviceScaleFactor, ...(userAgent ? { userAgent } : {}) });
    const page = await context.newPage();
    try {
      await page.route("**/api/**", route => {
        if (new URL(route.request().url()).pathname === "/api/privacy-policy") {
          return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ text: "Privacy policy browser smoke fixture." }) });
        }
        return route.fulfill({ status: 401, contentType: "application/json", body: "{}" });
      });
      await page.goto(`${base}/privacy`, { waitUntil: "domcontentloaded" });
      // Mobile/tablet landscape is intentionally blocked: assert the real
      // orientation dialog instead of expecting hidden gameplay content.
      if (isMobile && width > height) {
        const blocker = page.getByTestId("portrait-orientation-blocker");
        await blocker.waitFor({ state: "visible", timeout: 30000 });
        await page.getByText("Rotate to Portrait").waitFor({ state: "visible" });
        assert.equal(await blocker.getAttribute("aria-modal"), "true", `${name}: orientation blocker must be modal`);
        assert.equal(await page.getByText("Privacy policy browser smoke fixture.").isVisible(), false, `${name}: underlying page should not be visible`);
        console.log(`PASS ${name}: landscape correctly requires portrait and hides the underlying page`);
        continue;
      }
      await page.getByText("Privacy policy browser smoke fixture.").waitFor({ timeout: 30000 });
      const result = await page.evaluate(() => ({
        width: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        policyVisible: document.body.innerText.includes("Privacy policy browser smoke fixture."),
      }));
      assert.equal(result.policyVisible, true, `${name}: policy should render`);
      assert.ok(result.scrollWidth <= result.width + 2, `${name}: unexpected horizontal overflow ${JSON.stringify(result)}`);
      // Exercise a real user interaction without requiring an authenticated
      // account or a live backend. Seed a same-origin history entry, then use
      // the existing Privacy Policy back button (mouse/touch as appropriate).
      await page.evaluate(() => {
        history.replaceState(null, "", "/hub");
        history.pushState(null, "", "/privacy");
      });
      const backButton = page.getByTestId("button-back-privacy");
      await backButton.waitFor({ state: "visible" });
      const bounds = await backButton.boundingBox();
      assert.ok(bounds && bounds.width >= 24 && bounds.height >= 24, `${name}: back button must have a usable hit area`);
      if (hasTouch) {
        await backButton.tap();
      } else {
        await backButton.click();
      }
      await page.waitForURL("**/hub", { timeout: 10000 });
      assert.equal(new URL(page.url()).pathname, "/hub", `${name}: back navigation should respond to input`);
      console.log(`PASS ${name}: public route renders, avoids horizontal overflow and back navigation responds`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}

// Keep the public coin-bundle artwork and admin edit regression in the existing
// browser smoke group without requiring a new GitHub Actions workflow change.
console.log("Running coin bundle artwork and admin editor regression");
await import("./coin-bundle-egg-artwork-smoke.mjs");
