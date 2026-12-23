/*!
 * Daggerheart: Unidentified Items
 * Copyright (c) 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

// ============================================================
// dh-unidentified | main.js
// Module entry point.
// ============================================================

import { MODULE_ID, ITEM_ROW_SELECTOR, NICE_SHEETS_ID } from "./constants.js";
import { onRenderItemSheet }           from "./sheet-hook.js";
import { patchActorSheetContextMenus } from "./context-menu.js";
import { markNiceContainers, veilNiceSheet, maskNiceSheet } from "./nice-sheet.js";
import {
  isUnidentified, isSupported, getFlags, openMystifyDialog, _esc,
  getDisplayName, getDisplayImg, getDisplayDescription,
} from "./unidentified.js";
import { registerSettings } from "./settings.js";
import { Identify } from "./identify-app.js";
import { registerIdentifyQuery, registerIdentifySfx } from "./identify-roll.js";
import { notify, maskItemImage, stripTooltip } from "./helpers.js";
import "./chat-card.js";

function log(...args) { console.log(`[${MODULE_ID}]`, ...args); }

// ── init ─────────────────────────────────────────────────────

Hooks.once("init", () => {
  log("init");
  registerSettings();
  registerIdentifyQuery();
});

// ── ready ─────────────────────────────────────────────────────

Hooks.once("ready", async () => {
  log("ready");
  _registerHooks();
  registerIdentifySfx();
  game.modules.get(MODULE_ID).api = { isUnidentified, getFlags, Identify, getDisplayName, getDisplayImg };
  // Shorthand for macros and the console: Identify.Open()
  window.Identify = Identify;
});

// ── Daggerheart Menu button ───────────────────────────────────
// Registered at module level so it fires before the "ready" hook,
// when DaggerheartMenu is first rendered during Foundry's init phase.

/**
 * Injects an "Identify Items" button into the Daggerheart Menu.
 * Triggered by the `renderDaggerheartMenu` hook.
 * @listens Hooks#renderDaggerheartMenu
 * @param {Application} _app - The DaggerheartMenu application instance.
 * @param {HTMLElement} html - The rendered HTML element.
 */
Hooks.on("renderDaggerheartMenu", (_app, html) => {
  if (!game.user.isGM) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.innerHTML = `<i class="fas fa-eye"></i> ${_esc(game.i18n.localize("DH_UNIDENTIFIED.MENU.identifyItems"))}`;
  btn.classList.add("dh-custom-btn");
  btn.style.marginTop = "0px";
  btn.style.width = "100%";

  btn.onclick = () => Identify.Open();

  const fieldset = html.querySelector("fieldset");
  if (fieldset) {
    const newFieldset = document.createElement("fieldset");
    const legend = document.createElement("legend");
    legend.innerText = game.i18n.localize("DH_UNIDENTIFIED.COMMON.unidentified");
    newFieldset.appendChild(legend);
    newFieldset.appendChild(btn);
    fieldset.after(newFieldset);
  } else {
    html.appendChild(btn);
  }
});

// ── Hotbar ────────────────────────────────────────────────────

// A macro made from a row takes the item's real name and icon, and its tooltip shows the item.
// Registered at module level: the system adds its own listener when it builds the hotbar, and
// that one returns false for items, so a listener added later would never run.
Hooks.on("hotbarDrop", (_bar, data) => {
  if (game.user.isGM || data.type !== "Item") return true;
  if (!isUnidentified(foundry.utils.fromUuidSync(data.uuid, { strict: false }))) return true;
  notify("warn", "noUse");
  return false;
});

// ── Runtime hooks ─────────────────────────────────────────────

function _registerHooks() {

  // ── Block right-click context menu for non-GM on unidentified items ──
  // Registered on document in capture phase so it fires before every other handler,
  // regardless of where DH attaches its own contextmenu listener in the DOM.
  // stopImmediatePropagation in document-capture prevents the event from ever
  // reaching any child element, so the DH context menu is never rendered.
  if (!game.user.isGM) {
    // Shared helper: parse the embedded-document UUID on an item row (or Nice container
    // plaque) and return the unidentified item, or null if the row doesn't represent one.
    // Expected UUID format: "Actor.{actorId}.{DocumentType}.{docId}"
    const _getUnidentifiedItemFromRow = (row) => {
      const uuid = row?.dataset.itemUuid;
      if (!uuid) return null;
      const parts = uuid.split(".");
      if (parts[0] !== "Actor" || parts.length < 4) return null;
      // Action sub-rows share the same li class but are embedded inside items.
      if (parts[2] === "Action") return null;
      const actor = game.actors.get(parts[1]);
      if (!actor) return null;
      const item = actor.items.get(parts[3]);
      if (!item || !isSupported(item) || !isUnidentified(item)) return null;
      return item;
    };

    // Block right-click context menu — DH's listener never sees the event.
    document.addEventListener("contextmenu", (event) => {
      if (!_getUnidentifiedItemFromRow(event.target.closest(ITEM_ROW_SELECTOR))) return;
      event.stopImmediatePropagation();
      event.preventDefault();
    }, true);

    // Block clicks on the item's portrait, which uses the item or sends it to chat. The action
    // sits on the .img-portrait around the image, so its edges count too.
    document.addEventListener("click", (event) => {
      if (!event.target.closest("img, .img-portrait")) return;
      if (!_getUnidentifiedItemFromRow(event.target.closest(ITEM_ROW_SELECTOR))) return;
      event.stopImmediatePropagation();
      event.preventDefault();
    }, true);
  }

  Hooks.on("renderHandlebarsApplication", (app, element) => {
    onRenderItemSheet(app, element);
    _handleActorSheetRender(app, element);
  });

  // ── Header ⋮ menu: Mystify / Identify buttons on item sheets ──
  // getHeaderControlsItemSheetV2 fires for every class that extends
  // ItemSheetV2, including all Daggerheart item sheets (ArmorSheet,
  // WeaponSheet, ConsumableSheet, LootSheet, etc.).
  Hooks.on("getHeaderControlsItemSheetV2", (app, controls) => {
    const item = app.document ?? app.item ?? app.object;
    if (!(item instanceof Item)) return;
    if (!isSupported(item)) return;

    if (!game.user.isGM) {
      // These show the real item to a player: its artwork, its source book, and the name of its
      // compendium entry.
      if (isUnidentified(item)) {
        controls.findSplice(c => c.action === "showPortraitArtwork");
        controls.findSplice(c => c.action === "editAttribution");
        controls.findSplice(c => c.action === "refreshFromCompendium");
      }
      return;
    }

    if (isUnidentified(item)) {
      controls.push({
        icon: "fa-solid fa-eye",
        label: "DH_UNIDENTIFIED.COMMON.identifyItem",
        action: "dhuiidentify",
      });
      app.options.actions ??= {};
      // Opens the dialog so the GM can inspect the mask and choose to identify
      // or re-mystify, rather than identifying immediately without confirmation.
      app.options.actions["dhuiidentify"] = async () => {
        await openMystifyDialog(item);
        app.render({ force: true });
        _rerenderSheetsForItem(item);
      };
    } else {
      controls.push({
        icon: "fa-solid fa-eye-slash",
        label: "DH_UNIDENTIFIED.COMMON.mystifyItem",
        action: "dhuimystify",
      });
      app.options.actions ??= {};
      app.options.actions["dhuimystify"] = async () => {
        await openMystifyDialog(item);
        app.render({ force: true });
        _rerenderSheetsForItem(item);
      };
    }
  });

  // Data-layer guard: block non-GM edits on unidentified items.
  // Because real data lives in the document, this guard is still needed to
  // prevent players from editing (and inadvertently seeing) canonical fields.
  Hooks.on("preUpdateItem", (item, changes, _options, _userId) => {
    if (game.user.isGM) return true;
    if (!isUnidentified(item)) return true;
    // Daggerheart: Nice Sheets keeps favorites and container membership in its own flags. They
    // reveal nothing about the item, and refusing them breaks its star and drag-and-drop. Hiding
    // the star instead would take a harmless feature from players and still refuse the drops.
    if (_onlyTouchesNiceSheetsFlags(changes)) return true;
    const touchesEquip = changes?.system?.equipped !== undefined;
    notify("warn", touchesEquip ? "onlyGMEquip" : "noEdit");
    return false;
  });

  // Blocks usage of actions on unidentified items (player only).
  // daggerheart.preUseAction fires for Generic, Attack, Damage, Macro, and any future action.
  // `action.parent` is the item's system data, not the item. `action.item` is null for an
  // actor's own attack.
  Hooks.on("daggerheart.preUseAction", (action) => {
    if (game.user.isGM || !isUnidentified(action.item)) return true;
    notify("warn", "noUse");
    return false;
  });

  log("hooks registered.");
}

/**
 * Whether an item update writes nothing but Daggerheart: Nice Sheets flags. Matched on the
 * flattened path with its trailing dot, so this module's own flags (an `identified: true` would
 * identify the item) and any lookalike scope do not pass. A removal arrives as a ForcedDeletion
 * leaf, which flattenObject keeps whole.
 * @param {object} changes  The differential update, as preUpdateItem receives it.
 * @returns {boolean}
 */
function _onlyTouchesNiceSheetsFlags(changes) {
  const keys = Object.keys(foundry.utils.flattenObject(changes)).filter(k => k !== "_id");
  return keys.length > 0 && keys.every(k => k.startsWith(`flags.${NICE_SHEETS_ID}.`));
}

// ── Rerender helper ───────────────────────────────────────────

/**
 * Forces a rerender of any open actor sheet that owns this item and any open
 * item sheet for the item itself. Called after identify/mystify so the display
 * layer reflects the new flag state immediately without requiring a manual refresh.
 * @param {Item} item
 * @returns {void}
 */
function _rerenderSheetsForItem(item) {
  // Rerender the item's own sheet if it is open
  if (item.sheet?.rendered) item.sheet.render({ force: true });

  // Rerender the owning actor's sheet so inventory rows update
  if (item.parent instanceof Actor && item.parent.sheet?.rendered) {
    item.parent.sheet.render({ force: true });
  }
}

// ── Actor sheet ───────────────────────────────────────────────

function _handleActorSheetRender(app, element) {
  const actor = app.document ?? app.actor ?? app.object;
  if (!(actor instanceof Actor)) return;

  // GM-only context menu injection (Mystify / Identify entries)
  patchActorSheetContextMenus(app, element);

  // Daggerheart: Nice Sheets draws extra markup the system rows don't cover; it is told apart
  // by what was rendered, since a sheet can be opened by class whatever the default setting,
  // and its class is built inside its init hook and never exported.
  const isNice = element.classList.contains(NICE_SHEETS_ID);

  // Teal outline on unidentified rows — visible to BOTH GM and player
  _markUnidentifiedRows(actor, element);
  if (isNice) markNiceContainers(actor, element);

  // Hide mechanical details and mask identity — player only
  if (!game.user.isGM) {
    _hideUnidentifiedDetails(actor, element);
    if (actor.type === "party") _maskPartyWeapons(element);
    if (isNice) maskNiceSheet(actor, element);
  }

  // Last: re-sorting the player's favorites moves rows, which restarts their animations.
  if (isNice) veilNiceSheet(actor, element);
}

// ── Teal outline (GM + player) ────────────────────────────────

/**
 * Adds the dhui-unidentified-row CSS class to inventory list items for
 * unidentified items. Pure visual cue; no data reads required.
 * @param {Actor}       actor
 * @param {HTMLElement} element
 */
function _markUnidentifiedRows(actor, element) {
  element.querySelectorAll("li.inventory-item[data-item-id]").forEach(li => {
    const item = actor.items.get(li.dataset.itemId);
    if (!item || !isUnidentified(item)) return;
    li.classList.add("dhui-unidentified-row");
  });
}

// ── Hide details and mask identity (player only) ──────────────

/** What a row shows about its item besides the name and icon, and the controls that act on it. */
const ROW_DETAILS_SELECTOR = [
  ".inventory-item-content",  // expandable description
  ".expanded-icon",           // pointless with the content hidden
  ".item-tags",               // base score, thresholds, damage dice
  ".item-labels",             // the same on the compact rows of the sidebar
  ".item-resource",           // quantity, which must not reveal the stack size
  ".item-buttons",            // the item's actions
  "[data-action='triggerContextMenu']",
  "[data-action='toggleEquipItem']",
  "[data-action='toggleVersatileWeapon']",
  "[data-action='toggleEffect']",
  "[data-action='editDoc']",  // party sheet
  // Only the anchors: the .img-portrait can carry toChat too, and hiding it collapses the row.
  "a[data-action='toChat']",
  "a[data-action='deleteDoc']",  // party sheet; its confirmation names the real item
].join(", ");

/**
 * Masks the rows of the actor's unidentified items, and the rows of the effects those items carry.
 * @param {Actor}       actor
 * @param {HTMLElement} element
 */
function _hideUnidentifiedDetails(actor, element) {
  element.querySelectorAll("li.inventory-item[data-item-id]").forEach(li => {
    const item = li.dataset.type === "effect"
      ? _getEffectItem(li.dataset.itemUuid)
      : actor.items.get(li.dataset.itemId);
    if (isUnidentified(item)) _maskRow(li, item);
  });
}

/**
 * The item an effect belongs to, if any.
 * @param {string} uuid
 * @returns {Item|null}
 */
function _getEffectItem(uuid) {
  const parent = foundry.utils.fromUuidSync(uuid, { strict: false })?.parent;
  return parent instanceof Item ? parent : null;
}

/**
 * Replaces the name and icon of a row with the mask, since item.name and item.img are always
 * real, and hides everything in it that describes the item or acts on it.
 * @param {HTMLElement} li
 * @param {Item}        item - The unidentified item the row stands for, or that its effect is from.
 */
function _maskRow(li, item) {
  // The dice the system fades in over the icon mean "click to roll", which is refused here.
  li.querySelectorAll(".roll-img").forEach(el => el.remove());

  // The icon's tooltip is replaced too, or hovering it would show the real item.
  const maskedImg  = getDisplayImg(item);
  const maskedDesc = getDisplayDescription(item);
  li.querySelectorAll("img").forEach(img => maskItemImage(img, li, maskedImg, maskedDesc));

  // Item name — target common DH inventory row name selectors
  const nameEl = li.querySelector(
    ".item-name, .inventory-item-name, [class*='item-name'], " +
    ".inventory-item-header span, .inventory-item-header a"
  );
  if (nameEl) nameEl.textContent = getDisplayName(item);

  li.querySelectorAll(ROW_DETAILS_SELECTOR).forEach(el => {
    el.style.setProperty("display", "none", "important");
  });

  // Remove toggleExtended so clicking the row header does nothing
  const header = li.querySelector(".inventory-item-header[data-action='toggleExtended']");
  if (header) header.removeAttribute("data-action");
}

/**
 * Masks the equipped weapons on the member cards of a party sheet, the system's or Nice Sheets'.
 * Those images carry no id, so each is matched by the real icon and name it was drawn with.
 * @param {HTMLElement} element
 */
function _maskPartyWeapons(element) {
  element.querySelectorAll(".equipped-weapons img, .nice-party-weapons img").forEach(img => {
    const card   = img.closest("li.actor-resources, .nice-party-member");
    const member = foundry.utils.fromUuidSync(card?.querySelector('[data-action="openDocument"]')?.dataset.uuid ?? "");
    const name   = img.dataset.tooltip ?? img.dataset.tooltipText;
    const weapon = member?.items.find(i =>
      i.system.equipped && i.name === name && i.img === img.getAttribute("src") && isUnidentified(i));
    if (!weapon) return;
    img.src = getDisplayImg(weapon);
    stripTooltip(img);
    img.dataset.tooltipText = getDisplayName(weapon);
  });
}

// ── Tag Team dialog (player only) ─────────────────────────────
// It offers the rolls of every member's items, grouped under the item's name. The options are
// relabeled and not removed: the GM may have picked one, and the form would send back a blank.

Hooks.on("renderTagTeamDialog", (_app, element) => {
  if (game.user.isGM) return;
  element.querySelectorAll('select[name$=".rollChoice"] option').forEach(option => {
    const item = option.value ? foundry.utils.fromUuidSync(option.value, { strict: false })?.item : null;
    if (!isUnidentified(item)) return;
    option.textContent = getDisplayName(item);
    if (option.parentElement instanceof HTMLOptGroupElement) option.parentElement.label = getDisplayName(item);
  });
});

// ── Effects panel (player only) ───────────────────────────────
// The panel beside the sidebar shows the icon of each active effect, with its name, text and
// origin in the tooltip.

Hooks.on("renderDhEffectsDisplay", (_app, element) => {
  if (game.user.isGM) return;
  element.querySelectorAll(".effect-container[data-uuid]").forEach(el => {
    const item = _getEffectItem(el.dataset.uuid);
    if (!isUnidentified(item)) return;
    const img = el.querySelector("img");
    if (img) img.src = getDisplayImg(item);
    stripTooltip(el);
    el.dataset.tooltipText = getDisplayName(item);
  });
});

// Nothing redraws the panel or the Items sidebar when only an item's flags change.
Hooks.on("updateItem", (item, changes) => {
  if (changes.flags?.[MODULE_ID]?.identified === undefined) return;
  if (!item.isEmbedded) ui.items.render();
  else if (!game.user.isGM) ui.effectsDisplay?.render();
});

// ── Sidebar: unidentified cue in Item Directory ───────────────
//
// Under the non-destructive model, item.name is always the real name.
// For GMs: show real name in the sidebar (as document data) + tooltip showing the masked alias.
// For players: replace the displayed name with the masked alias to prevent leaking real identity.

Hooks.on("renderItemDirectory", (_app, html) => {
  html.querySelectorAll("li.directory-item[data-entry-id]").forEach(li => {
    const itemId = li.dataset.entryId;
    const item   = game.items.get(itemId);
    if (!item || !isUnidentified(item)) return;

    const maskedName = getDisplayName(item);

    // Add teal dot visual cue for everyone who can see this entry
    const nameEl = li.querySelector(".entry-name");
    if (!nameEl || nameEl.querySelector(".dhui-sidebar-dot")) return;
    const dot = document.createElement("i");
    dot.className = "dhui-sidebar-dot fas fa-circle";

    if (game.user.isGM) {
      // GM sees real name (item.name) but gets a tooltip showing the masked alias.
      // "Real name" tooltip label is gone — item.name IS the real name now.
      if (!li.dataset.dhuiTooltipBound) {
        li.dataset.dhuiTooltipBound = "1";
        li.addEventListener("mouseenter", () => {
          game.tooltip.activate(li, {
            text: game.i18n.localize("DH_UNIDENTIFIED.SIDEBAR.maskedAs", { name: maskedName }),
            direction: "RIGHT",
          });
        });
        li.addEventListener("mouseleave", () => {
          game.tooltip.deactivate();
        });
      }
    } else {
      // Non-GM: show the mask instead, as _hideUnidentifiedDetails does on actor sheets.
      nameEl.textContent = maskedName;
      const thumbnail = li.querySelector(".thumbnail");
      if (thumbnail) {
        thumbnail.src = getDisplayImg(item);
        thumbnail.alt = maskedName;
      }
    }
    nameEl.prepend(dot);
  });
});
