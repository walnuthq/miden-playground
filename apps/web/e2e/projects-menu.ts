import { expect, type Page } from "@playwright/test";
import { openWhenReady } from "./settled";
import { TRANSACTION_TIMEOUT } from "./tutorial";

// The sidebar's project switcher: its button names the workspace (the saved
// project's name, the example's title, or "<Network> sandbox").
export const switcher = (page: Page) =>
  page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("button", { name: /Miden Playground/ });

// Opens the sidebar where it's a sheet: on a phone, or a narrow window. Toasts
// show at the top there, over the header and the top of the page, and one under
// the mouse stays, which rests where it last clicked. From here on clicks and
// the mouse go through them, until the next page load: a click would wait for
// each to go (3 s), or time out. They can still be read.
export const toggleSidebar = async (
  page: Page,
  options?: { timeout: number },
) => {
  await page.addStyleTag({
    content:
      "[data-sonner-toaster], [data-sonner-toaster] * { pointer-events: none !important }",
  });
  await page
    .locator("header")
    .getByRole("button", { name: "Toggle Sidebar" })
    .click(options);
};

// Opens one of the sidebar's pages without a reload, which would start the
// Miden client again (README.md, "Moving between pages"). On a phone the sidebar
// is a sheet, opened first; following a link closes it.
export const goToPage = async (
  page: Page,
  title: "Accounts" | "Notes" | "Scripts",
) => {
  const link = page
    .locator('[data-sidebar="sidebar"]')
    .getByRole("link", { name: title, exact: true })
    .filter({ visible: true });
  // A toggle can land while the sheet animates: retried.
  await expect(async () => {
    if ((await link.count()) === 0) {
      await toggleSidebar(page, { timeout: 5_000 });
    }
    await link.first().click({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page).toHaveURL(new RegExp(`/${title.toLowerCase()}$`));
  await expect(
    page.locator('[data-sidebar="sidebar"][data-mobile="true"]'),
  ).toBeHidden();
};

// By its title too: the script page's header has a badge of its own, which stays
// a moment after leaving the page.
export const networkBadge = (page: Page) =>
  page.locator('header [data-slot="badge"][title]');
// The badge on Testnet: what to wait for after a switch to it, since the
// previous network's badge has a block number too.
export const TESTNET_BADGE = /Testnet\s*\|\s*#\d+/;
// Opens `url` and waits for the client's first sync: its badge has a block
// number, or reads `badge`.
export const openSynced = (page: Page, url: string, badge = /#\d+/) =>
  openWhenReady(page, url, (options) =>
    expect(networkBadge(page)).toContainText(badge, options),
  );
// Waits for a switch to Testnet to be over.
export const expectTestnetBadge = (page: Page) =>
  expect(networkBadge(page)).toContainText(TESTNET_BADGE, {
    timeout: TRANSACTION_TIMEOUT,
  });

// A switcher submenu (Projects, Tutorials), named after its trigger. Found by
// name, not as the last menu opened: another submenu can take its place under
// the pointer.
const submenu = (page: Page, name: string) =>
  page.getByRole("menu", { name, exact: true });

// Opens the switcher's `name` submenu and returns it. A submenu can close or
// switch between the trigger's click and the check (seen on prod under 4
// workers: Tutorials opened instead of Projects), so a miss opens it again.
export const openSubmenu = async (page: Page, name: string) => {
  // The app shell's switcher, shown while the client initializes, has no
  // menu: wait for the live badge (a block height) first.
  await expect(networkBadge(page)).toContainText(/#\d+/, {
    timeout: TRANSACTION_TIMEOUT,
  });
  const menu = submenu(page, name);
  // A menu stays visible while it animates out: after a click on one of its
  // items it would pass for open, then vanish. Hence `data-open` below too.
  const closing = page.locator('[role="menu"][data-closed]');
  let retrying = false;
  await expect(async () => {
    // Another submenu can have opened under the pointer. Its overlay then takes
    // the clicks meant for the trigger until the pointer moves, and
    // Playwright's doesn't between two tries: start over from closed menus.
    if (retrying) {
      await page.mouse.move(0, 0);
      await closeMenu(page, { timeout: 2_000 });
    }
    retrying = true;
    await expect(closing).toHaveCount(0, { timeout: 2_000 });
    if (await menu.isVisible()) return;
    if ((await page.getByRole("menu").count()) === 0) {
      await switcher(page).click({ timeout: 5_000 });
    }
    await page
      .getByRole("menuitem", { name, exact: true })
      .click({ timeout: 2_000 });
    await expect(menu).toHaveAttribute("data-open", "", { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  return menu;
};

export const openProjectsMenu = (page: Page) => openSubmenu(page, "Projects");

// Clicks `name` in the Projects submenu. The item can be detached mid-click
// when the submenu switches; the click then never lands, so trying again
// from a reopened submenu can't act twice.
export const clickProjectsItem = async (page: Page, name: string) => {
  await expect(async () => {
    const menu = await openProjectsMenu(page);
    await menu
      .getByRole("menuitem", { name, exact: true })
      .click({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
};

// Saves the workspace under `name` through `item` ("Save" with no active
// project, or "Save as…"), checking the name the dialog proposes first.
export const saveProjectAs = async (
  page: Page,
  { item, proposed, name }: { item: string; proposed: string; name: string },
) => {
  await clickProjectsItem(page, item);
  const dialog = page.getByRole("dialog", { name: /^Save Project/ });
  const input = dialog.getByLabel("Name");
  await expect(input).toHaveValue(proposed);
  await input.fill(name);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Project saved.").last()).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(switcher(page)).toContainText(name);
};

export const closeMenu = async (page: Page, options?: { timeout: number }) => {
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0, options);
};
