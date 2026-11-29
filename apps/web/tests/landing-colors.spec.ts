import { expect, test, type Page } from "@playwright/test";

async function assertLandingColorsAtViewport(
  page: Page,
  width: number,
  height: number,
  screenshotName: string
) {
  await page.setViewportSize({ width, height });
  await page.goto("/", { waitUntil: "load" });
  await page.waitForTimeout(300);

  const report = await page.evaluate(() => {
    const ALLOWED_RGB = new Set([
      "rgb(247, 245, 237)", // --ivory #F7F5ED
      "rgb(232, 238, 229)", // --sage-pale #E8EEE5
      "rgb(215, 223, 210)", // --sage-support #D7DFD2
      "rgb(82, 107, 88)",   // --forest-muted #526B58
      "rgb(41, 55, 46)",    // --forest-deep #29372E
      "rgb(168, 87, 74)",   // semantic clay #A8574A
      "rgb(169, 130, 47)",  // semantic ochre #A9822F
    ]);

    function parseRgb(str: string): { r: number; g: number; b: number; a: number } | null {
      const m = str.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
      if (!m) return null;
      return {
        r: Number(m[1]),
        g: Number(m[2]),
        b: Number(m[3]),
        a: m[4] === undefined ? 1 : Number(m[4]),
      };
    }

    function relLuminance(r: number, g: number, b: number): number {
      const [rs, gs, bs] = [r, g, b].map((v) => {
        const c = v / 255;
        return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
    }

    function contrastRatio(
      fg: { r: number; g: number; b: number },
      bg: { r: number; g: number; b: number }
    ): number {
      const l1 = relLuminance(fg.r, fg.g, fg.b);
      const l2 = relLuminance(bg.r, bg.g, bg.b);
      const hi = Math.max(l1, l2);
      const lo = Math.min(l1, l2);
      return (hi + 0.05) / (lo + 0.05);
    }

    function getEffectiveBg(el: Element): { r: number; g: number; b: number } {
      let cur: Element | null = el;
      while (cur) {
        const bg = parseRgb(getComputedStyle(cur).backgroundColor);
        if (bg && bg.a >= 0.99) return bg;
        cur = cur.parentElement;
      }
      return { r: 247, g: 245, b: 237 }; // --ivory fallback
    }

    const gradients: string[] = [];
    const backdrops: string[] = [];
    const translucentCards: string[] = [];
    const offPaletteColors: string[] = [];
    const contrastFailures: string[] = [];

    const allEls = Array.from(document.querySelectorAll("*"));
    for (const el of allEls) {
      // Ignore Next.js dev indicator / hidden portal
      if (el.closest("nextjs-portal")) continue;
      const cs = getComputedStyle(el);
      if (cs.display === "none" || cs.visibility === "hidden") continue;

      if (cs.backgroundImage && cs.backgroundImage.toLowerCase().includes("gradient")) {
        gradients.push(`${el.tagName}: ${cs.backgroundImage}`);
      }

      const bf = cs.backdropFilter || (cs as unknown as Record<string, string>).webkitBackdropFilter;
      if (bf && bf !== "none") {
        backdrops.push(`${el.tagName}: ${bf}`);
      }

      // Check card-like containers (border-radius 12px) for alpha < 1
      if (cs.borderRadius === "12px") {
        const bg = parseRgb(cs.backgroundColor);
        if (!bg || bg.a < 1) {
          translucentCards.push(`${el.tagName}.${el.className}: ${cs.backgroundColor}`);
        }
      }

      // Check computed text color & non-transparent background color belong to token set
      const fgParsed = parseRgb(cs.color);
      if (fgParsed && fgParsed.a > 0) {
        const normFg = `rgb(${Math.round(fgParsed.r)}, ${Math.round(fgParsed.g)}, ${Math.round(fgParsed.b)})`;
        if (!ALLOWED_RGB.has(normFg)) {
          offPaletteColors.push(`fg ${normFg} on ${el.tagName}`);
        }
      }

      const bgParsed = parseRgb(cs.backgroundColor);
      if (bgParsed && bgParsed.a > 0) {
        const normBg = `rgb(${Math.round(bgParsed.r)}, ${Math.round(bgParsed.g)}, ${Math.round(bgParsed.b)})`;
        if (!ALLOWED_RGB.has(normBg)) {
          offPaletteColors.push(`bg ${normBg} on ${el.tagName}`);
        }
      }
    }

    // Check every visible text node contrast ratio
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      const text = node.textContent?.trim();
      if (!text) continue;
      const parent = node.parentElement;
      if (!parent || parent.closest("nextjs-portal")) continue;
      const cs = getComputedStyle(parent);
      if (cs.display === "none" || cs.visibility === "hidden") continue;
      const rect = parent.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;

      const fg = parseRgb(cs.color);
      if (!fg) continue;
      const bg = getEffectiveBg(parent);
      const ratio = contrastRatio(fg, bg);
      const fontSize = parseFloat(cs.fontSize);
      const minRatio = fontSize >= 24 ? 3.0 : 4.5;
      if (ratio < minRatio) {
        contrastFailures.push(
          `"${text.slice(0, 30)}" ratio=${ratio.toFixed(2)} (<${minRatio}) fg=${cs.color} bg=rgb(${bg.r},${bg.g},${bg.b})`
        );
      }
    }

    return {
      gradients,
      backdrops,
      translucentCards,
      offPaletteColors,
      contrastFailures,
    };
  });

  expect(report.gradients).toEqual([]);
  expect(report.backdrops).toEqual([]);
  expect(report.translucentCards).toEqual([]);
  expect(report.offPaletteColors).toEqual([]);
  expect(report.contrastFailures).toEqual([]);

  await page.screenshot({ path: `../../docs/ui-fix/landing/${screenshotName}`, fullPage: true });
}

test("Landing page uses flat brand tokens, no gradients/glassmorphism, and passes WCAG AA at 1440x900 and 1024x768", async ({
  page,
}) => {
  await assertLandingColorsAtViewport(page, 1440, 900, "after-1440x900.png");
  await assertLandingColorsAtViewport(page, 1024, 768, "after-1024x768.png");
});
