/*!
 * Daggerheart: Unidentified Items
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

// ============================================================
// dh-unidentified | context-menu.js
// Injects Mystify / Identify into the Foundryborne character
// sheet context menus.
//
// Uses the renderHandlebarsApplication hook on the CHARACTER sheet
// and intercepts the contextmenu event on the sheet's root element,
// which survives part re-renders and contains every inventory row
// (and Daggerheart: Nice Sheets container plaques). This avoids
// touching private internals of the CharacterSheet class.
// ============================================================

import { ITEM_ROW_SELECTOR } from "./constants.js";
import { isSupported, isUnidentified, openMystifyDialog, identifyItem } from "./unidentified.js";

/**
 * Called from renderHandlebarsApplication for actor sheets.
 * Attaches a contextmenu listener on the sheet root that appends
 * our GM-only entries to the Foundryborne context menu after it opens.
 *
 * Strategy: listen for the contextmenu event on an item row or plaque,
 * wait one microtask for the DH ContextMenu to render its DOM, then
 * inject our entries into the rendered .context-menu element.
 *
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {HTMLElement} element
 */
export function patchActorSheetContextMenus(app, element) {
  if (!game.user.isGM) return;

  const actor = app.document ?? app.actor ?? app.object;
  if (!(actor instanceof Actor)) return;

  if (actor.type !== "character") return;

  // The root survives part re-renders; any inner list is replaced by them, and the first list
  // in the DOM is the Features tab on both the system and the Nice sheet.
  if (element.dataset.dhuiPatched) return;
  element.dataset.dhuiPatched = "1";

  element.addEventListener("contextmenu", (event) => {
    const row = event.target.closest(ITEM_ROW_SELECTOR);
    if (!row) return;

    const itemUuid = row.dataset.itemUuid;
    const item = actor.items.find(i => i.uuid === itemUuid || i.id === row.dataset.itemId);
    if (!item || !isSupported(item)) return;

    // Wait for DH's ContextMenu to render (it runs synchronously on contextmenu)
    // then inject our entries into the .context-menu DOM element
    requestAnimationFrame(() => {
      const menu = document.querySelector("#context-menu, .context-menu");
      if (!menu) return;
      _injectMenuEntries(menu, item, app);
    });
  }, true); // capture phase — runs before DH's listener
}

/**
 * Injects Mystify or Identify context menu entries for the GM.
 * After identify/mystify, forces a re-render of the actor sheet so inventory
 * rows reflect the new flag state without requiring a manual page refresh.
 * @param {HTMLElement} menu
 * @param {Item} item
 * @param {foundry.applications.api.ApplicationV2} app
 */
function _injectMenuEntries(menu, item, app) {
  // Avoid duplicate injection
  if (menu.querySelector(".dhui-ctx-entry")) return;

  const sep = document.createElement("li");
  sep.className = "dhui-ctx-entry dhui-ctx-sep";
  sep.setAttribute("role", "separator");
  menu.appendChild(sep);

  if (!isUnidentified(item)) {
    // ── Mystify ──
    // Only shown when the item is NOT mystified — prevents double-mystify which
    // would corrupt the masked values by overwriting them with themselves.
    const entryMystify = _makeEntry(
      "fas fa-eye-slash", game.i18n.localize("DH_UNIDENTIFIED.COMMON.mystifyItem"),
      async () => {
        _closeContextMenu(menu);
        await openMystifyDialog(item);
        // Force rerender so inventory rows show masked identity immediately.
        app.render({ force: true });
      }
    );
    menu.appendChild(entryMystify);
  } else {
    // ── Identify ──
    const entryIdentify = _makeEntry(
      "fas fa-eye", game.i18n.localize("DH_UNIDENTIFIED.COMMON.identifyItem"),
      async () => {
        _closeContextMenu(menu);
        await identifyItem(item);
        // Force rerender so inventory rows show real identity immediately.
        // Under the non-destructive model, a rerender is required because the
        // display layer (not document mutation) drives what is visible.
        app.render({ force: true });
      }
    );
    menu.appendChild(entryIdentify);
  }
}

/**
 * @param {string} iconClass
 * @param {string} label
 * @param {Function} onClick
 * @returns {HTMLLIElement}
 */
function _makeEntry(iconClass, label, onClick) {
  const li = document.createElement("li");
  li.className = "context-item dhui-ctx-entry";
  li.innerHTML = `<i class="${iconClass}"></i> ${label}`;
  li.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClick();
  });
  return li;
}

/**
 * Closes the context menu by triggering a mouseleave event and removing the element.
 * @param {HTMLElement} menu
 */
function _closeContextMenu(menu) {
  menu.dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
  menu.remove();
}
