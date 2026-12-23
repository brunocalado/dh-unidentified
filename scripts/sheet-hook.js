/*!
 * Daggerheart: Unidentified Items
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

// ============================================================
// dh-unidentified | sheet-hook.js
// Intercepts item sheet rendering to apply the display layer.
//
// Architecture: non-destructive model.
// item.name / item.img / system.description are ALWAYS real.
// Masked presentation values come from module flags via display helpers.
//
// GM view (item unidentified):
//   - Banner inside .window-content showing the masked alias
//   - Eye button in .window-header → click to identify item
//
// GM view (item identified):
//   - Eye-slash button in .window-header → click to open mystify dialog
//   - Small "Mystify" shortcut also in the ⋮ header menu (via getHeaderControlsItemSheetV2)
//
// Player view (item unidentified):
//   - Purple "Unidentified" badge inside .window-content
//   - Window title, name, icon and description replaced with the mask
//   - All inputs inside .window-content are disabled
//   - Transparent overlay inside .window-content blocks interaction
//   - .window-header is NOT touched — close (X) button always works
// ============================================================

import {
  isUnidentified, isSupported, openMystifyDialog,
  getDisplayName, getDisplayImg, getDisplayDescription,
} from "./unidentified.js";

// ── Cleanup utilities ─────────────────────────────────────────

/**
 * Remove all DOM nodes previously injected by this module from the frame.
 * Must be called at the top of onRenderItemSheet on every render cycle,
 * because ApplicationV2's render() patches the DOM without clearing dynamic
 * injections — stale banners, toggles, and menu entries would persist otherwise.
 * Called from the renderHandlebarsApplication hook when the item sheet re-renders.
 *
 * @param {HTMLElement} frame - The root application frame element.
 */
function _cleanupInjected(frame) {
  frame.querySelectorAll(".dhui-gm-banner").forEach(el => el.remove());
  frame.querySelectorAll(".dhui-player-badge").forEach(el => el.remove());
  frame.querySelectorAll(".dhui-state-toggle").forEach(el => el.remove());
  // Sits beside the sheet's parts, so no render removes it: a sheet left open while the item
  // is identified would stay locked.
  frame.querySelectorAll(".dhui-lock-overlay").forEach(el => el.remove());
  frame.querySelectorAll(".dhui-menu-sep, .dhui-menu-entry").forEach(el => el.remove());
  frame.classList.remove("dhui-unidentified-player-view");
}

// ── Main entry point ──────────────────────────────────────────

/**
 * Called from renderHandlebarsApplication for every ApplicationV2 render.
 * Applies GM or player display layer when the sheet is for a supported item.
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {HTMLElement} element
 */
export function onRenderItemSheet(app, element) {
  const item = app.document ?? app.item ?? app.object;
  if (!(item instanceof Item)) return;
  if (!isSupported(item)) return;

  const frame = app.element;
  if (!frame) return;

  const controlsMenu = frame.querySelector("menu.controls-dropdown");

  // Clean up all previously injected elements before re-rendering.
  _cleanupInjected(frame);

  const content = frame.querySelector("section.window-content, .window-content");

  // Foundry rewrites a sheet's title only when the document's name changes, and identifying or
  // mystifying changes a flag, so an open sheet would keep the title of its previous state.
  if (!game.user.isGM) {
    const titleEl = frame.querySelector(".window-title");
    if (titleEl) titleEl.textContent = isUnidentified(item) ? getDisplayName(item) : app.title;
  }

  if (isUnidentified(item)) {
    game.user.isGM ? _applyGMViewUnidentified(app, frame, controlsMenu, content, item)
                   : _applyPlayerView(app, frame, content, item);
  } else {
    if (game.user.isGM) {
      _injectGMMystifyEntry(controlsMenu, app, item);
      _injectStateToggleButton(app, frame, item);
    }
  }
}

// ── GM View — item IS unidentified ───────────────────────────

/**
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {HTMLElement} frame
 * @param {HTMLElement|null} controlsMenu
 * @param {HTMLElement|null} content
 * @param {Item} item
 */
function _applyGMViewUnidentified(app, frame, controlsMenu, content, item) {
  if (content) _injectGMBanner(content);
  _injectGMMenuEntries(controlsMenu, app, item, { identified: false });
  _injectStateToggleButton(app, frame, item);
}

/**
 * Injects a banner inside .window-content to signal that the item is currently
 * unidentified. The GM sees the real item sheet below the banner.
 * @param {HTMLElement} content
 */
function _injectGMBanner(content) {
  const banner = document.createElement("div");
  banner.className = "dhui-gm-banner";
  banner.innerHTML = `
    <i class="fas fa-eye-slash dhui-gm-banner__icon"></i>
    <div class="dhui-gm-banner__text">
      <span class="dhui-gm-banner__row">
        <strong>${game.i18n.localize("DH_UNIDENTIFIED.COMMON.unidentified")}</strong>
      </span>
    </div>
  `;

  content.insertBefore(banner, content.firstChild);
}

// ── GM View — item IS identified ─────────────────────────────

/**
 * @param {HTMLElement|null} controlsMenu
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {Item} item
 */
function _injectGMMystifyEntry(controlsMenu, app, item) {
  _injectGMMenuEntries(controlsMenu, app, item, { identified: true });
}

/**
 * No-op: header menu entries are provided natively via getHeaderControlsItemSheetV2
 * registered in scripts/main.js. DOM injection here would create duplicate entries.
 *
 * @param {HTMLElement} _controlsMenu - Unused.
 * @param {foundry.applications.api.ApplicationV2} _app - Unused.
 * @param {Item} _item - Unused.
 * @param {object} _opts - Unused.
 */
function _injectGMMenuEntries(_controlsMenu, _app, _item, _opts) {
  // Header menu entries are provided by getHeaderControlsItemSheetV2 in main.js.
}

// ── GM State Toggle Button ────────────────────────────────────

/**
 * Injects a persistent mystify/identify toggle button into .window-header.
 * Replaces the old view-toggle (which revealed real item data to the GM —
 * now unnecessary since GMs always see real data in the sheet itself).
 *
 * Icon and action flip based on current identified state:
 *   - Unidentified → fa-eye      → click identifies the item immediately
 *   - Identified   → fa-eye-slash → click opens the mystify dialog
 *
 * Called from _applyGMViewUnidentified (unidentified) and onRenderItemSheet
 * else-branch (identified). Only shown to GMs.
 *
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {HTMLElement} frame
 * @param {Item} item
 */
function _injectStateToggleButton(app, frame, item) {
  const header = frame.querySelector(".window-header");
  if (!header) return;

  const unidentified = isUnidentified(item);

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "dhui-state-toggle";
  btn.innerHTML = unidentified
    ? `<i class="fas fa-eye"></i>`
    : `<i class="fas fa-eye-slash"></i>`;
  btn.dataset.tooltip = game.i18n.localize(unidentified ? "DH_UNIDENTIFIED.COMMON.identifyItem" : "DH_UNIDENTIFIED.COMMON.mystifyItem");

  const menuBtn = header.querySelector('[data-action="menu"]')
               ?? header.querySelector(".header-control");
  header.insertBefore(btn, menuBtn ?? null);

  btn.addEventListener("click", async () => {
    // Always open the dialog — the GM decides inside whether to mystify or identify.
    await openMystifyDialog(item);
    app.render({ force: true });
    // Also rerender the owning actor sheet so inventory rows reflect the new state.
    if (item.parent instanceof Actor && item.parent.sheet?.rendered) {
      item.parent.sheet.render({ force: true });
    }
  });
}

function _makeMenuEntry(iconClass, label, onClick) {
  const li = document.createElement("li");
  li.className = "header-control dhui-menu-entry";
  li.innerHTML = `
    <button type="button" class="control">
      <i class="${iconClass}"></i>
      <span class="control-label">${label}</span>
    </button>
  `;
  li.querySelector("button").addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    onClick();
  });
  return li;
}

// ── Player View ───────────────────────────────────────────────

/**
 * Applies the player-facing view for an unidentified item sheet.
 * Because real data is now preserved in item.name / item.img / system.description,
 * we must actively replace all visible identity elements with masked equivalents.
 * Content is then locked to prevent any edits that would reveal canonical fields.
 *
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {HTMLElement} frame
 * @param {HTMLElement|null} content
 * @param {Item} item
 */
function _applyPlayerView(app, frame, content, item) {
  frame.classList.add("dhui-unidentified-player-view");

  // Mask all visible identity elements BEFORE injecting the badge and locking.
  _maskPlayerIdentityElements(app, content, item);

  _injectPlayerBadge(content);
  _lockContent(content);
  _restoreHeaderButtons(app, frame);
}

/**
 * Replaces the name, icon and description inside the sheet with the mask. Without this step
 * players would see the real item, because the document's own fields are always canonical.
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {HTMLElement|null} content
 * @param {Item} item
 */
function _maskPlayerIdentityElements(app, content, item) {
  if (!content) return;

  // The input will be disabled by _lockContent
  const nameInput = content.querySelector("input[name='name']");
  if (nameInput) nameInput.value = getDisplayName(item);

  content.querySelectorAll("img.profile").forEach(img => { img.src = getDisplayImg(item); });

  // The whole tab goes, not only its text: it also credits the artist of the real icon.
  // The mask is free text from a textarea, so it is never parsed as HTML.
  const text = document.createElement("p");
  text.className = "dhui-masked-description";
  text.textContent = getDisplayDescription(item);
  content.querySelector('.tab[data-tab="description"]')?.replaceChildren(text);

  // The other tabs hold the real stats, and the sheet may have been open on one of them when
  // the GM mystified the item.
  if (app.tabGroups.primary !== "description") app.changeTab("description", "primary");
}

/**
 * @param {HTMLElement|null} content
 */
function _injectPlayerBadge(content) {
  if (!content) return;
  const badge = document.createElement("div");
  badge.className = "dhui-player-badge";
  badge.innerHTML = `<i class="fas fa-question-circle"></i> ${game.i18n.localize("DH_UNIDENTIFIED.COMMON.unidentified")}`;
  content.insertBefore(badge, content.firstChild);
}

/**
 * Disables all interactive elements inside .window-content and adds a
 * transparent click-blocker overlay to prevent any user interaction.
 * Tab navigation is blocked to prevent accessing mechanical stats on other tabs.
 * @param {HTMLElement|null} content
 */
function _lockContent(content) {
  if (!content) return;

  content.querySelectorAll("input, select, textarea").forEach(el => {
    el.disabled = true;
    el.readOnly = true;
    el.style.setProperty("pointer-events", "none", "important");
    el.style.setProperty("cursor",          "default", "important");
  });

  content.querySelectorAll("button").forEach(el => {
    el.disabled = true;
    el.style.setProperty("pointer-events", "none", "important");
    el.style.setProperty("cursor",          "default", "important");
  });

  content.querySelectorAll("[contenteditable]").forEach(el => {
    el.setAttribute("contenteditable", "false");
    el.style.setProperty("pointer-events", "none", "important");
  });

  // Block tab navigation — player must not switch to stats/actions tabs
  content.querySelectorAll(".tabs .tab, [data-action='tab'], nav.tabs a, .tab-navigation a").forEach(el => {
    el.style.setProperty("pointer-events", "none", "important");
    el.style.setProperty("cursor", "default", "important");
  });

  // Hide armor/weapon feature descriptions ("Heavy: -1 to Evasion")
  content.querySelectorAll(".item-description-outer-container, .item-description-container").forEach(el => {
    el.style.setProperty("display", "none", "important");
  });

  // Transparent click-blocker overlay inside content only
  if (!content.querySelector(".dhui-lock-overlay")) {
    content.style.position = "relative";
    const overlay = document.createElement("div");
    overlay.className = "dhui-lock-overlay";
    content.appendChild(overlay);
  }
}

/**
 * Restores any header-area buttons that may have been caught by the lock.
 * Safety net — .window-content is the lock target, but this ensures the
 * close button and system-rendered header controls remain functional.
 * @param {foundry.applications.api.ApplicationV2} app
 * @param {HTMLElement} frame
 */
function _restoreHeaderButtons(app, frame) {
  const header = frame.querySelector(".window-header, header");
  if (!header) return;

  header.querySelectorAll("button, a").forEach(btn => {
    btn.disabled = false;
    btn.style.removeProperty("pointer-events");
    btn.style.removeProperty("cursor");
  });

  const closeBtn = header.querySelector("[data-action='close'], .window-close");
  if (closeBtn && !closeBtn.dataset.dhuiRestored) {
    closeBtn.dataset.dhuiRestored = "1";
    closeBtn.addEventListener("click", e => {
      e.stopPropagation();
      app.close();
    });
  }
}

