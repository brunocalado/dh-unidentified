/*!
 * Daggerheart: Unidentified Items
 * Copyright (c) 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

// ============================================================
// dh-unidentified | constants.js
// Single source of truth for the module ID and other constants
// shared across all scripts. Import MODULE_ID from here instead
// of defining it locally in each file.
// ============================================================

/** @type {string} The module's unique ID as declared in module.json. */
export const MODULE_ID = "dh-unidentified";

/**
 * Audience modes for an identify-roll result — governs both the chat message
 * and the success/failure sound, which always share the same audience.
 * @enum {string}
 */
export const IDENTIFY_PRIVACY = {
  /** Everyone at the table sees the result and hears the sound. */
  PUBLIC:  "public",
  /** Only the player who rolled and the GMs see the result and hear the sound. */
  PRIVATE: "private",
};

/** ChatMessage flag holding the identify-result data each client renders in its own language. */
export const RESULT_FLAG = "identifyResult";

/** ChatMessage flag holding the mask players see on a card made with an unidentified item. */
export const CARD_MASK_FLAG = "cardMask";

/** Elements that stand for one item on an actor sheet: the system's rows (tabs and sidebar)
 *  and the plaque of a Daggerheart: Nice Sheets container. */
export const ITEM_ROW_SELECTOR = "li.inventory-item[data-item-uuid], fieldset.nice-container > legend[data-item-uuid]";

/** Module id of Daggerheart: Nice Sheets; its sheet root carries it as a class. */
export const NICE_SHEETS_ID = "dh-nice-sheets";
