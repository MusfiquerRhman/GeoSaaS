// This smoke test can only use locally generated development accounts on loopback.
import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
import { parseEnv } from "node:util";
import { readFileSync, mkdirSync } from "node:fs";
const owners = parseEnv(readFileSync("../.env.owners", "utf8"));
const env = parseEnv(readFileSync("../.env", "utf8"));
const url =
  "http://127.0.0.1:" + Number(process.env.ALOHRIS_WEB_PORT || env.ALOHRIS_WEB_PORT || 3200);
const browser = await chromium.launch({
  headless: true,
  ...(process.platform === "win32" ? { channel: "msedge" } : {}),
});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(e.name));
page.on("response", (r) => {
  if (r.status() >= 400)
    console.log("HTTP", r.status(), new URL(r.url()).pathname.split("/").slice(0, 4).join("/"));
});
async function capture(view) {
  if (!process.argv.includes("--screenshots")) return;
  mkdirSync("../artifacts", { recursive: true });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: "../artifacts/" + view + ".png", animations: "disabled" });
}
async function signIn(letter) {
  assert.equal(await page.locator("form.login-form").getAttribute("method"), "post");
  await page.locator("[name=code]").fill("ALO-" + letter);
  await page.locator("[name=login]").fill("owner");
  await page.locator("[name=password]").fill(owners["ALO_" + letter]);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(url + "/admin/employees");
  await page.getByText("EMP-001", { exact: true }).waitFor();
  await page.getByText("ALO-" + letter, { exact: true }).waitFor();
}
async function signOut() {
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL(url + "/login");
}
try {
  await page.goto(url + "/admin/employees");
  await page.waitForURL(url + "/login");
  await capture("sign-in");
  await signIn("A");
  if (process.argv.includes("--edit-fixture")) {
    await page.getByRole("link", { name: "Add employee" }).click();
    await page.getByRole("button", { name: "Create employee" }).click();
    await page.getByText("Enter a name").waitFor();
    await page.getByRole("link", { name: "Cancel" }).click();
    const row = page.locator("tbody tr").filter({ hasText: "TEST-PHASE2" });
    await row.waitFor();
    const changed = "Sample employee edited";
    const original = "Sample employee";
    const observed = (await row.locator(".person").innerText()).trim();
    if (!observed.endsWith(changed) && !observed.endsWith(original))
      throw Error("Unexpected fixture name");
    for (const next of observed.endsWith(changed) ? [original] : [changed, original]) {
      await row.getByRole("link", { name: "Edit", exact: true }).click();
      const name = page.locator("input[name=name]");
      await name.waitFor();
      assert.equal(await page.locator("input[name=employeeNo]").inputValue(), "TEST-PHASE2");
      await name.fill(next);
      await page.getByRole("button", { name: "Save changes" }).click();
      await page.waitForURL(url + "/admin/employees");
      await row
        .locator(".person")
        .filter({ hasText: new RegExp(next + "$") })
        .waitFor({ timeout: 8000 });
    }
    console.log(
      "Passed form validation, profile update, directory refresh and sample name restoration.",
    );
  }
  await capture("directory");
  await page.getByRole("link", { name: "Edit", exact: true }).first().click();
  await page.locator("input[name=name]").waitFor();
  await capture("profile");
  await page.getByRole("link", { name: "Activity" }).click();
  await page.getByText("Daily employee summary").first().waitFor();
  await capture("activity");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await page.getByRole("link", { name: "Employees", exact: true }).click();
  await page.getByText("EMP-001", { exact: true }).waitFor();
  await capture("directory-compact");
  assert.ok(
    await page.evaluate(() =>
      Array.from(document.querySelectorAll(".table-scroll")).every(
        (el) => el.scrollWidth <= el.clientWidth,
      ),
    ),
  );
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await signOut();
  await capture("sign-in-compact");
  await page.setViewportSize({ width: 1280, height: 810 });
  await signIn("B");
  assert.equal(await page.getByText(/Employee ALO-A/).count(), 0);
  await signOut();
  assert.deepEqual(errors, []);
  console.log(
    "Passed sign-in, directory, edit, activity, compact navigation and switching A to B.",
  );
} finally {
  await browser.close();
}
