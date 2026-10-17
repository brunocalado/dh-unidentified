/*!
 * Daggerheart: Unidentified Items
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

// ============================================================
// dh-unidentified | nice-sheet.js
// Masking for the markup Daggerheart: Nice Sheets adds on top of
// the system's item rows, which the shared row code never sees.
//
// Depends on this Nice Sheets markup, which is not API:
// - `.nice-sidebar .inventory-item-compact .item-name` carries a
//   copy of the icon's `#item#` tooltip (set in its _onRender,
//   before our render hook runs).
// - `fieldset.nice-container > legend[data-item-id]` is the
//   container plaque, with `.nice-container-name`,
//   `.nice-container-seal img` and a `triggerContextMenu` button.
// - `.favorites-section .items-sidebar-list` is sorted by the
//   real item name before render.
// ============================================================

import { isUnidentified, getDisplayName, getDisplayImg, getDisplayDescription } from "./unidentified.js";
import { maskItemImage, stripTooltip } from "./helpers.js";

const PLAQUE_SELECTOR = "fieldset.nice-container > legend[data-item-id]";

/**
 * Marks the plaque of each unidentified container like an unidentified row. GM and player.
 * @param {Actor}       actor
 * @param {HTMLElement} element
 * @returns {void}
 */
export function markNiceContainers(actor, element) {
  for (const legend of element.querySelectorAll(PLAQUE_SELECTOR)) {
    if (isUnidentified(actor.items.get(legend.dataset.itemId))) legend.classList.add("dhui-unidentified-row");
  }
}

/**
 * Hides what the Nice Sheet exposes about unidentified items beyond the system rows. Player only;
 * runs after the shared row masking, so rows already carry `dhui-unidentified-row` and masked names.
 * @param {Actor}       actor
 * @param {HTMLElement} element
 * @returns {void}
 */
export function maskNiceSheet(actor, element) {
  // Nice copies the icon's item tooltip onto the sidebar name; strip it from the name too.
  for (const row of element.querySelectorAll(".nice-sidebar li.inventory-item-compact.dhui-unidentified-row")) {
    const name = row.querySelector(".item-name");
    if (name) stripTooltip(name);
    row.querySelectorAll(".item-labels").forEach(el => el.style.setProperty("display", "none", "important"));
  }

  // Container plaque: the legend stands for the container item, outside any system row.
  for (const legend of element.querySelectorAll(`${PLAQUE_SELECTOR}.dhui-unidentified-row`)) {
    const item = actor.items.get(legend.dataset.itemId);
    const name = legend.querySelector(".nice-container-name");
    if (name) name.textContent = getDisplayName(item);
    const img = legend.querySelector(".nice-container-seal img");
    if (img) maskItemImage(img, legend, getDisplayImg(item), getDisplayDescription(item));
    legend.querySelectorAll("[data-action='triggerContextMenu']").forEach(el => {
      el.style.setProperty("display", "none", "important");
    });
  }

  // Favorites are sorted by real name before render, so a masked item's position hints at what it
  // is. Re-sort by the name the player sees, with Nice's own collation.
  const list = element.querySelector(".favorites-section .items-sidebar-list");
  if (!list) return;
  const shownName = li => {
    const item = actor.items.get(li.dataset.itemId);
    return item ? getDisplayName(item) : li.querySelector(".item-name")?.textContent ?? "";
  };
  const rows = [...list.children].sort((a, b) => shownName(a).localeCompare(shownName(b), game.i18n.lang));
  list.append(...rows);
}
