import { expect, test } from "@playwright/test";

test("signs up, creates an organization, uploads an invoice, and reviews the case", async ({
  page,
}) => {
  const unique = Date.now().toString(36);
  const email = `e2e-${unique}@example.com`;

  await page.goto("/sign-up");
  await page.getByLabel("Name", { exact: true }).fill("E2E User");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill("correct-horse-battery");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/onboarding/, { timeout: 60_000 });
  await page.getByLabel("Name", { exact: true }).fill("E2E Org");
  await page.getByLabel("Short name").fill(`e2e-${unique}`);
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page).toHaveURL(/\/cases/, { timeout: 60_000 });

  await page.goto("/upload");
  await page.setInputFiles("#invoice-file", "fixtures/invoices/amount-mismatch-ubl.xml");
  const uploadResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/documents") && response.request().method() === "POST",
  );
  const processResponse = page.waitForResponse((response) => response.url().includes("/process"));
  await page.getByRole("button", { name: "Upload and review" }).click();
  expect((await uploadResponse).status()).toBe(201);
  expect((await processResponse).status()).toBe(200);
  await expect(page.getByRole("link", { name: "Go to case list" })).toBeVisible({
    timeout: 30_000,
  });

  await page.getByRole("link", { name: "Go to case list" }).click();
  await expect(page.getByRole("heading", { name: "Exception cases" })).toBeVisible();
  const row = page.locator("tbody tr").first();
  await expect(row).toContainText("Musterliefer GmbH");
  await row.getByRole("link").click();

  await expect(page).toHaveURL(/\/cases\/[0-9a-f-]{36}/);
  await expect(page.getByText("Musterliefer GmbH").first()).toBeVisible();
});

test("redirects unauthenticated visitors to sign-in", async ({ page }) => {
  await page.goto("/cases");
  await expect(page).toHaveURL(/\/sign-in/);
});
