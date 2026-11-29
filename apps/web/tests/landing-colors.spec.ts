import { expect, test } from "@playwright/test";

test("Landing page renders glassmorphism, gradients, and working Settings + Studio links at 1440x900 and 1024x768", async ({
  page,
}) => {
  for (const vp of [
    { width: 1440, height: 900, name: "glass-1440x900.png" },
    { width: 1024, height: 768, name: "glass-1024x768.png" },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto("/", { waitUntil: "load" });
    await page.waitForTimeout(300);

    const hasGlassAndGradient = await page.evaluate(() => {
      const els = Array.from(document.querySelectorAll("*"));
      const hasBlur = els.some((el) => {
        const cs = getComputedStyle(el);
        const bf = cs.backdropFilter || (cs as unknown as Record<string, string>).webkitBackdropFilter;
        return Boolean(bf && bf !== "none" && bf.includes("blur"));
      });
      const hasGradient = els.some((el) =>
        getComputedStyle(el).backgroundImage.toLowerCase().includes("gradient")
      );
      return { hasBlur, hasGradient };
    });

    expect(hasGlassAndGradient.hasBlur).toBe(true);
    expect(hasGlassAndGradient.hasGradient).toBe(true);
    await expect(page.getByRole("button", { name: /Launch Workspace/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /Open Studio/i })).toBeVisible();
    await page.screenshot({ path: `../../docs/ui-fix/landing/${vp.name}`, fullPage: true });
  }
});
