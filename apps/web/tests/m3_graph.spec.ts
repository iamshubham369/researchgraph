import { expect, test } from "@playwright/test";

test("adds demo paper and sees extracted nodes appear in Graph UI", async ({ page }) => {
  await page.goto("/workspace");

  // Create a clean workspace so test is isolated
  await page.getByRole("button", { name: /New workspace/i }).click();
  await page.getByPlaceholder("e.g. Crop Disease Detection Study").fill("Playwright M3 Study");
  await page
    .getByPlaceholder(/Can lightweight deep-learning models/i)
    .fill("Can lightweight CNNs improve crop disease detection?");
  await page.getByRole("button", { name: "Create" }).click();

  // Switch to Sources tab and add the demo paper
  await page.getByRole("tab", { name: /Sources/i }).click();
  await page.getByRole("button", { name: "Add demo paper" }).click();

  // Switches back to Graph tab and renders extracted nodes
  await expect(page.getByTestId("graph-node-paper")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("MobileNetV2", { exact: true }).first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("PlantVillage", { exact: true }).first()).toBeVisible({ timeout: 10_000 });

  // Click node to open inspector drawer with evidence quote
  await page.getByText("MobileNetV2", { exact: true }).first().click();
  await expect(page.getByLabel("Node inspector")).toBeVisible();
  await expect(page.getByText(/Evidence Quotes/i)).toBeVisible();
});

