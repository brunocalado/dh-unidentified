/*!
 * Daggerheart: Unidentified Items
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

// ============================================================
// dh-unidentified | nice-sheet.js
// Masking and the veil for the markup Daggerheart: Nice Sheets
// adds on top of the system's item rows, which the shared row
// code never sees. It all lives here rather than in Nice Sheets,
// which has no reason to know this module and ships on its own
// release cycle.
//
// Depends on this Nice Sheets markup, which is not API:
// - `.nice-sidebar .inventory-item-compact .item-name` carries a
//   copy of the icon's `#item#` tooltip (set in its _onRender,
//   before our render hook runs).
// - `fieldset.nice-container > legend[data-item-id]` is the
//   container plaque, with `.nice-container-name`,
//   `.nice-container-seal img` and a `triggerContextMenu` button.
// - `.favorites-section .items-sidebar-list` lists the favorites
//   the user dragged into place first, by the ids in the actor's
//   `favoriteOrder` flag, then the others by their real name.
// - Tab rows get an `a.nice-favorite` star before their menu
//   button, equipped weapons get an `a.nice-damage-roll`, and
//   looping animations are pinned to startTime 0, all in its
//   _onRender.
// - `.nice-party-member .nice-party-weapons img` are a party
//   member's equipped weapons; main.js masks them together with
//   the system's.
// ============================================================

import { NICE_SHEETS_ID } from "./constants.js";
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
 * Dresses unidentified rows and plaques as veiled relics: an eye-slash sigil beside their
 * controls, and the drifting mist pinned in time. GM and player; runs once rows are marked.
 * @param {Actor}       actor
 * @param {HTMLElement} element
 * @returns {void}
 */
export function veilNiceSheet(actor, element) {
  const rows = element.querySelectorAll(`li.dhui-unidentified-row, ${PLAQUE_SELECTOR}.dhui-unidentified-row`);
  if (!rows.length) return;
  for (const row of rows) {
    // Tab rows keep their controls in the header, sidebar rows directly in the row.
    const host = row.matches("legend") ? row : row.querySelector(".inventory-item-header > .controls, :scope > .controls");
    // Parts that were not re-rendered keep the sigil they already have.
    if (!host || host.querySelector(":scope > .dhui-veil-sigil")) continue;
    const sigil = document.createElement("span");
    sigil.className = "dhui-veil-sigil";
    sigil.innerHTML = '<i class="fa-solid fa-eye-slash" inert></i>';
    // Plain text, never HTML: the masked name is free GM input.
    sigil.dataset.tooltipText = game.user.isGM
      ? game.i18n.localize("DH_UNIDENTIFIED.SIDEBAR.maskedAs", { name: getDisplayName(actor.items.get(row.dataset.itemId)) })
      : game.i18n.localize("DH_UNIDENTIFIED.COMMON.unidentified");
    const next = host.querySelector(':scope > .nice-favorite, :scope > [data-action="triggerContextMenu"]');
    if (next) next.before(sigil);
    else host.append(sigil);
  }

  // Nice pins its looping animations to the document timeline in _onRender, before this render
  // hook marks the rows, so the mist needs the same pin or it restarts on every pip click.
  // getAnimations forces a style recalc here instead of before paint, hence only with a veil.
  for (const animation of element.getAnimations({ subtree: true })) {
    if (animation instanceof CSSAnimation && animation.animationName === "dhui-veil-drift") animation.startTime = 0;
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
  }

  // Rolls the weapon's damage without going through the action hook that refuses the use, and the
  // result names the weapon and its dice.
  element.querySelectorAll("li.dhui-unidentified-row .nice-damage-roll").forEach(el => el.remove());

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

  // Favorites the user never placed are sorted by real name before render, so a masked item's
  // position hints at what it is. Re-sort those by the name the player sees, with Nice's own
  // collation. The sort happens in Nice's private context preparation, so the rendered rows are
  // re-ordered instead; appending keeps them after the placed ones.
  const list = element.querySelector(".favorites-section .items-sidebar-list");
  if (!list) return;
  const placed = new Set(actor.getFlag(NICE_SHEETS_ID, "favoriteOrder"));
  const shownName = li => {
    const item = actor.items.get(li.dataset.itemId);
    return item ? getDisplayName(item) : li.querySelector(".item-name")?.textContent ?? "";
  };
  const rows = [...list.children].filter(li => !placed.has(li.dataset.itemId)).sort((a, b) => shownName(a).localeCompare(shownName(b), game.i18n.lang));
  list.append(...rows);
}
