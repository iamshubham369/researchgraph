import { expect, test } from "@playwright/test";

test("ask -> compare -> inline artifact; approval card pauses and resumes a run", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto("/workspace");

  // Isolated workspace
  await page.getByRole("button", { name: /New workspace/i }).click();
  await page.getByPlaceholder("e.g. Crop Disease Detection Study").fill("Playwright M4 Chat");
  await page
    .getByPlaceholder(/Can lightweight deep-learning models/i)
    .fill("Can lightweight CNNs improve crop disease detection?");
  await page.getByRole("button", { name: "Create" }).click();

  // 1. Ask to compare papers -> inline comparison_table artifact
  const composer = page.getByLabel("Research conversation input");
  await composer.fill("Compare these papers on crop disease detection");
  await page.getByRole("button", { name: "Send message" }).click();

  await expect(page.getByTestId("artifact-comparison_table").first()).toBeVisible({ timeout: 25_000 });
  await expect(page.getByText(/MobileNetV2/i).first()).toBeVisible();
  await expect(page.getByText(/EfficientNet-Lite0/i).first()).toBeVisible();

  // 2. Ask to reproduce experiment -> pauses and renders Approval Card
  await composer.fill("Reproduce the lightweight CNN experiment from this paper");
  await page.getByRole("button", { name: "Send message" }).click();

  const approvalCard = page.getByRole("region", { name: "Approval required" });
  await expect(approvalCard).toBeVisible({ timeout: 20_000 });

  // 3. Click Approve -> resumes LangGraph run and completes
  await approvalCard.getByRole("button", { name: "Approve" }).click();
  await expect(approvalCard).toBeHidden({ timeout: 30_000 });
  await expect(page.getByText(/completed/i).first()).toBeVisible({ timeout: 60_000 });
});

