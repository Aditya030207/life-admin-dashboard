import { expect, test } from "@playwright/test";

test("overview record shortcuts reset filters after returning through the home link", async ({
  page,
}) => {
  await page.goto("/");
  const homeLink = page.getByRole("link", { name: /^life admin/i });
  await page.getByRole("button", { name: "All records", exact: true }).click();
  await page.getByRole("textbox", { name: "Search records" }).fill("Internet bill");
  await expect(page.getByRole("button", { name: /Internet bill/ })).toBeVisible();

  await homeLink.click();
  await page
    .locator(".type-grid")
    .getByRole("button", { name: /^Contact\b/ })
    .click();
  await expect(page.getByLabel("Filter by type")).toHaveValue("Contact");
  await expect(page.getByRole("textbox", { name: "Search records" })).toHaveValue("");
  await expect(page.getByRole("button", { name: /Alex.*insurance advisor/ })).toBeVisible();

  await homeLink.click();
  await page.getByRole("button", { name: "View all records", exact: true }).click();
  await expect(page.getByLabel("Filter by type")).toHaveValue("All");
  await expect(page.getByRole("button", { name: /Internet bill/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Alex.*insurance advisor/ })).toBeVisible();
});
