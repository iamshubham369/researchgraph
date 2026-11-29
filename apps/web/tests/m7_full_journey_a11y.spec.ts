import { expect, test } from "@playwright/test";

test("full P0 journey, 1024px layout, keyboard command palette, and export UI", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/workspace");

  // Create fresh workspace
  await page.getByRole("button", { name: /New workspace/i }).click();
  await page.getByPlaceholder("e.g. Crop Disease Detection Study").fill("P0 Full Journey");
  await page
    .getByPlaceholder(/Can lightweight deep-learning models/i)
    .fill("Can lightweight deep-learning models improve crop disease detection?");
  await page.getByRole("button", { name: "Create" }).click();

  // Save workspace toggle
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();

  // Command palette (Ctrl+K)
  await page.keyboard.press("Control+k");
  await expect(page.getByPlaceholder(/Type a command/i)).toBeVisible();
  await page.getByText("Switch to Sources tab").click();

  // Ingest primary paper -> Graph auto-builds in full-space slider
  await page.getByRole("button", { name: "Add demo paper" }).click();
  await expect(page.getByTestId("graph-node-paper")).toBeVisible({ timeout: 20_000 });

  // Close slider back to chat -> compare -> comparison artifact
  await page.getByRole("button", { name: "Back to chat" }).click();
  await page.getByLabel("Research conversation input").fill("Compare these papers");
  await page.getByRole("button", { name: "Send message" }).click();
  await expect(page.getByTestId("artifact-comparison_table").first()).toBeVisible({ timeout: 25_000 });

  // Experiment tab -> baseline failure -> approve fix -> what-if rerun
  await page.getByRole("tab", { name: /Experiment/i }).click();
  await page.getByRole("button", { name: "Run baseline CNN" }).click();
  await expect(page.getByText("Fix Approval Required")).toBeVisible({ timeout: 25_000 });
  await page.getByRole("button", { name: /Approve fix & rerun/i }).click();
  await expect(page.getByText(/Reproduced Results vs Paper Baseline/i)).toBeVisible({ timeout: 60_000 });

  await page.getByRole("button", { name: "Run what-if" }).click();
  await expect(page.getByText("Fix Approval Required")).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: /Approve fix & rerun/i }).click();
  await expect(page.getByText(/What-If: depthwise_cnn_v2/i).first()).toBeVisible({ timeout: 60_000 });

  // Timeline & export tab
  await page.getByRole("tab", { name: /Timeline/i }).click();
  await expect(page.getByRole("button", { name: /Export Markdown/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Export PDF/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /Export project.json/i })).toBeVisible();
});

