import { expect, test, type Page } from "@playwright/test";

async function assertGraphLayoutAtViewport(
  page: Page,
  width: number,
  height: number,
  screenshotName: string
) {
  await page.setViewportSize({ width, height });
  // Allow layout + fitView animation (<= 300ms) to settle
  await page.waitForTimeout(500);

  // 1. Canvas height >= 60% of viewport height
  const canvasBox = await page.getByTestId("graph-canvas-container").boundingBox();
  expect(canvasBox).not.toBeNull();
  expect(canvasBox!.height).toBeGreaterThanOrEqual(height * 0.6);

  // 2. No two node bounding boxes intersect
  const nodeBoxes = await page.evaluate(() => {
    const els = Array.from(document.querySelectorAll<HTMLElement>(".react-flow__node"));
    return els.map((el) => {
      const r = el.getBoundingClientRect();
      return {
        id: el.dataset.id || "",
        x: r.left,
        y: r.top,
        width: r.width,
        height: r.height,
      };
    });
  });
  expect(nodeBoxes.length).toBeGreaterThan(1);

  for (let i = 0; i < nodeBoxes.length; i++) {
    for (let j = i + 1; j < nodeBoxes.length; j++) {
      const a = nodeBoxes[i];
      const b = nodeBoxes[j];
      const intersects =
        a.x < b.x + b.width &&
        a.x + a.width > b.x &&
        a.y < b.y + b.height &&
        a.y + a.height > b.y;
      expect(
        intersects,
        `Nodes ${a.id} (${JSON.stringify(a)}) and ${b.id} (${JSON.stringify(b)}) intersect at ${width}x${height}`
      ).toBe(false);
    }
  }

  // 3. No clipped node title, trust badge, or toolbar label (scrollWidth <= clientWidth unless ellipsis+tooltip)
  const clippingIssues = await page.evaluate(() => {
    const issues: string[] = [];

    // Trust badges inside nodes must never clip
    document
      .querySelectorAll<HTMLElement>(".react-flow__node span.rounded-full")
      .forEach((badge) => {
        if (badge.scrollWidth > badge.clientWidth + 1) {
          issues.push(`Badge clipped: "${badge.textContent}" (${badge.scrollWidth} > ${badge.clientWidth})`);
        }
      });

    // Node titles must either fit or have a tooltip attribute
    document
      .querySelectorAll<HTMLElement>(".react-flow__node [title]")
      .forEach((titleEl) => {
        if (titleEl.scrollWidth > titleEl.clientWidth + 1 && !titleEl.getAttribute("title")) {
          issues.push(`Title clipped without tooltip: "${titleEl.textContent}"`);
        }
      });

    // Toolbar buttons/labels
    document
      .querySelectorAll<HTMLElement>(
        'button[aria-label="Filter node types"], button[aria-pressed], div[role="tablist"] button'
      )
      .forEach((btn) => {
        if (btn.scrollWidth > btn.clientWidth + 1) {
          issues.push(`Toolbar button clipped: "${btn.textContent}"`);
        }
      });

    return issues;
  });
  expect(clippingIssues).toEqual([]);

  // 4. MiniMap renders at least one node rectangle
  const miniMapNodeCount = await page.locator(".react-flow__minimap-node").count();
  expect(miniMapNodeCount).toBeGreaterThanOrEqual(1);

  // 5. Every edge's start and end points lie within +/- 4px of a node bounding box
  const edgeEndpointErrors = await page.evaluate(() => {
    const nodeRects = Array.from(document.querySelectorAll<HTMLElement>(".react-flow__node")).map(
      (el) => el.getBoundingClientRect()
    );
    const paths = Array.from(
      document.querySelectorAll<SVGPathElement>(".react-flow__edge-path")
    );
    const errors: string[] = [];

    const nearAnyNode = (pt: DOMPoint) =>
      nodeRects.some(
        (r) =>
          pt.x >= r.left - 4 &&
          pt.x <= r.right + 4 &&
          pt.y >= r.top - 4 &&
          pt.y <= r.bottom + 4
      );

    for (let idx = 0; idx < paths.length; idx++) {
      const p = paths[idx];
      const len = p.getTotalLength();
      if (len <= 0) continue;
      const ctm = p.getScreenCTM();
      if (!ctm) continue;
      const start = p.getPointAtLength(0).matrixTransform(ctm);
      const end = p.getPointAtLength(len).matrixTransform(ctm);
      if (!nearAnyNode(start)) {
        errors.push(`Edge ${idx} start (${start.x.toFixed(1)}, ${start.y.toFixed(1)}) not near any node`);
      }
      if (!nearAnyNode(end)) {
        errors.push(`Edge ${idx} end (${end.x.toFixed(1)}, ${end.y.toFixed(1)}) not near any node`);
      }
    }
    return { edgeCount: paths.length, errors };
  });

  expect(edgeEndpointErrors.edgeCount).toBeGreaterThan(0);
  expect(edgeEndpointErrors.errors).toEqual([]);

  await page.screenshot({ path: `../../docs/ui-fix/${screenshotName}` });
}

test("Graph tab renders cleanly with no overlapping nodes, valid edges, and minimap at 1280x720 and 1024x768", async ({
  page,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => {
    pageErrors.push(err.message + "\n" + (err.stack || ""));
    console.error("PAGEERROR:", err);
  });
  await page.goto("/workspace", { waitUntil: "load" });

  await page.getByRole("button", { name: /New workspace/i }).click();
  await page.getByPlaceholder("e.g. Crop Disease Detection Study").fill("Graph Layout Test");
  await page
    .getByPlaceholder(/Can lightweight deep-learning models/i)
    .fill("Can lightweight CNNs improve crop disease detection?");
  await page.getByRole("button", { name: "Create" }).click();

  await page.getByRole("tab", { name: /Sources/i }).click();
  await page.getByRole("button", { name: "Add demo paper" }).click();

  await expect(page.getByTestId("graph-node-paper")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText("MobileNetV2", { exact: true }).first()).toBeVisible({
    timeout: 10_000,
  });

  // Verify single chat toggle and no duplicate "Chat" button or "explore" badge
  await expect(page.getByRole("button", { name: "Back to chat" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Chat", exact: true })).toHaveCount(0);

  // Verify Filters popover and Show rejected button
  await expect(page.getByRole("button", { name: "Filter node types" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Show rejected" })).toHaveAttribute(
    "aria-pressed",
    "false"
  );

  await assertGraphLayoutAtViewport(page, 1280, 720, "after-1280x720.png");
  await assertGraphLayoutAtViewport(page, 1024, 768, "after-1024x768.png");
});

test("Landing page renders with glassmorphism and Settings modal works in both landing and workspace", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/", { waitUntil: "load" });

  await expect(page.getByRole("heading", { name: /living, reproducible/i })).toBeVisible();
  await page.screenshot({ path: "../../docs/ui-fix/landing-1280x720.png", fullPage: true });

  // Open Settings from landing page
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("dialog", { name: "Workspace settings" })).toBeVisible();
  await page.getByRole("button", { name: "Layered" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("dialog", { name: "Workspace settings" })).toHaveCount(0);

  // Navigate to workspace via Launch Workspace CTA and verify Settings works there too
  await page.getByRole("link", { name: /Launch Workspace/i }).click();
  await expect(page).toHaveURL(/\/workspace/);
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("dialog", { name: "Workspace settings" })).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
});
