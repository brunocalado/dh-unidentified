/*!
 * Daggerheart: Unidentified Items
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

// ============================================================
// dh-unidentified | helpers.js
// Shared helpers used across scripts.
// ============================================================

/**
 * Shows a localized notification with the module prefix.
 * The prefix is the module's name, so it stays out of the translation files.
 * @param {"info"|"warn"|"error"} type
 * @param {string} key  - Key under DH_UNIDENTIFIED.NOTIFY
 * @param {object} [data] - Interpolation values for the string
 * @returns {void}
 */
export function notify(type, key, data) {
  ui.notifications[type](`[DH Unidentified] ${game.i18n.localize(`DH_UNIDENTIFIED.NOTIFY.${key}`, data)}`);
}

/**
 * @param {string} trait - A Daggerheart trait id
 * @returns {string} The trait name as the Daggerheart system translates it.
 */
export function traitLabel(trait) {
  return game.i18n.localize(`DAGGERHEART.CONFIG.Traits.${trait}.name`);
}

/**
 * Shows the masked icon of an unidentified item and replaces its item tooltip with the masked
 * description. Strips data-tooltip* (read by Foundry's TooltipManager) from the img and its
 * immediate wrapper, then uses capture-phase stopImmediatePropagation to block any system-level
 * mouseenter listener registered during sheet render.
 * @param {HTMLImageElement} img
 * @param {HTMLElement} row         - The element standing for the item; never stripped itself.
 * @param {string}      maskedImg
 * @param {string}      maskedDesc
 * @returns {void}
 */
export function maskItemImage(img, row, maskedImg, maskedDesc) {
  img.src = maskedImg;
  img.style.cursor = "default"; // visual cue: icon is not interactive

  if (img.dataset.dhuiTooltipBound) return;
  img.dataset.dhuiTooltipBound = "1";

  [img, img.parentElement].filter(Boolean).forEach(el => {
    if (el === row) return; // never strip from the row element itself
    stripTooltip(el);
  });

  img.addEventListener("mouseenter", (e) => {
    e.stopImmediatePropagation();
    if (maskedDesc) game.tooltip.activate(img, { text: maskedDesc, direction: "RIGHT" });
  }, true);
  img.addEventListener("mouseleave", () => {
    game.tooltip.deactivate();
  }, true);
}

/**
 * Removes every data-tooltip* attribute from an element.
 * @param {HTMLElement} el
 * @returns {void}
 */
export function stripTooltip(el) {
  for (const attr of [...el.attributes]) {
    if (attr.name.startsWith("data-tooltip")) el.removeAttribute(attr.name);
  }
}
