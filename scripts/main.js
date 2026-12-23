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

import { MODULE_ID, IDENTIFY_PRIVACY, RESULT_FLAG, ITEM_ROW_SELECTOR, NICE_SHEETS_ID } from "./constants.js";
import { onRenderItemSheet }           from "./sheet-hook.js";
import { patchActorSheetContextMenus } from "./context-menu.js";
import { markNiceContainers, veilNiceSheet, maskNiceSheet } from "./nice-sheet.js";
import {
  isUnidentified, isSupported, getFlags, identifyItem, openMystifyDialog, _esc,
  getDisplayName, getDisplayImg, getDisplayDescription,
} from "./unidentified.js";
import { registerSettings, getSfxSettings, getIdentifyPrivacy } from "./settings.js";
import { Identify, IdentifyPromptApp } from "./identify-app.js";
import { notify, maskItemImage, stripTooltip } from "./helpers.js";

function log(...args) { console.log(`[${MODULE_ID}]`, ...args); }

// ── init ─────────────────────────────────────────────────────

Hooks.once("init", () => {
  log("init");
  registerSettings();
});

// ── ready ─────────────────────────────────────────────────────

Hooks.once("ready", async () => {
  log("ready");
  _registerHooks();
  _registerSocketHandler();
  game.modules.get(MODULE_ID).api = { isUnidentified, getFlags, Identify, getDisplayName, getDisplayImg };
});

// ── Daggerheart Menu button ───────────────────────────────────
// Registered at module level so it fires before the "ready" hook,
// when DaggerheartMenu is first rendered during Foundry's init phase.

/**
 * Injects an "Identify Items" button into the Daggerheart Menu.
 * Triggered by the `renderDaggerheartMenu` hook.
 * @listens Hooks#renderDaggerheartMenu
 * @param {Application} _app - The DaggerheartMenu application instance.
 * @param {HTMLElement|jQuery} element - The rendered HTML element.
 */
Hooks.on("renderDaggerheartMenu", (_app, element) => {
  if (!game.user.isGM) return;

  // DaggerheartMenu uses AppV1 and may pass a jQuery object; unwrap if needed.
  const html = element instanceof jQuery ? element[0] : element;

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

// ── Socket handler ────────────────────────────────────────────

/**
 * Registers the module socket listener that routes all inter-client messages.
 *   - identifyRequest (GM → Player): GM sends the identify-roll prompt payload;
 *     each player client checks targetUserId and opens IdentifyPromptApp if matched.
 *   - identifyResult  (Player → GM): Player sends roll outcome; active GM
 *     applies identification and posts the result chat message.
 *   - identifySfx     (GM → audience): GM broadcasts the result sound with the
 *     recipient list it resolved, so chat and audio always share one audience.
 * Called once in the "ready" hook.
 */
function _registerSocketHandler() {
  const SOCKET_ID = `module.${MODULE_ID}`;

  // Central socket dispatcher — all module messages arrive here.
  // Message routing is decided by msg.type so both directions share one listener.
  game.socket.on(SOCKET_ID, async (msg) => {

    // ── identifySfx: GM → audience ───────────────────────────────────────────
    // Every client receives this and plays only if the GM listed it. Audio has no
    // server-side audience control (unlike a whispered ChatMessage), so the filter
    // must happen client-side.
    if (msg?.type === "identifySfx") {
      _playIdentifySfx(msg.success, msg.recipients);
      return;
    }

    // ── identifyResult: Player → GM ──────────────────────────────────────────
    // Only the active GM processes the result — identifyItem() and
    // ChatMessage.create() both require GM-level permissions.
    if (msg?.type === "identifyResult") {
      if (game.users.activeGM?.id !== game.user.id) return;

      const { actorId, itemId, success, userId } = msg;
      const actor = game.actors.get(actorId);
      const item  = actor?.items.get(itemId);
      if (!item) return;

      if (success) await identifyItem(item);

      // One audience drives both channels, so the chat message and the sound can
      // never disagree about who is allowed to learn the outcome.
      const { isPrivate, recipients } = _resolveResultAudience(userId);

      await _sendIdentifyResultMessage(item, success, isPrivate ? recipients : []);

      // socket.emit never echoes to the sender, so this GM plays its own copy.
      game.socket.emit(SOCKET_ID, { type: "identifySfx", success, recipients });
      _playIdentifySfx(success, recipients);

      // Rerender the actor sheet so inventory rows reflect the new identified state.
      _rerenderSheetsForItem(item);
      return;
    }

    // ── identifyRequest: GM → Player ─────────────────────────────────────────
    // The GM emits this; every client receives it but only the target player acts.
    // Using socket.emit instead of game.settings.set avoids a pitfall where
    // the updateSetting hook receives a serialised Setting document whose .value
    // may be a raw JSON string rather than a parsed object, causing silent failures.
    if (msg?.type === "identifyRequest") {
      console.log(`[DH Unidentified] socket identifyRequest received — isGM:${game.user.isGM} userId:${game.user.id}`, msg);
      if (game.user.isGM) return;

      const { targetUserId, payload } = msg;
      if (!payload) { console.warn("[DH Unidentified] identifyRequest: payload missing"); return; }
      // Empty targetUserId means "All Players"; otherwise only the target acts.
      if (targetUserId && game.user.id !== targetUserId) {
        console.log(`[DH Unidentified] identifyRequest: not for me (target:${targetUserId} me:${game.user.id})`);
        return;
      }

      console.log("[DH Unidentified] identifyRequest: rendering IdentifyPromptApp for this player", payload);
      // Close any existing identify prompt before showing a new one.
      foundry.applications.instances.get("dhui-identify-prompt")?.close();

      const width = 480;
      new IdentifyPromptApp(payload, {
        position: {
          left: Math.max(0, (window.innerWidth  - width) / 2),
          top:  Math.max(0, (window.innerHeight - 420)   / 2),
        },
      }).render({ force: true });
      return;
    }
  });

  // Expose a global shorthand so GMs can open the dialog with: Identify.open()
  window.Identify = Identify;

  log("identify handler registered.");
}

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
      // Both show the real item to a player: its artwork, and the name of its compendium entry.
      if (isUnidentified(item)) {
        controls.findSplice(c => c.action === "showPortraitArtwork");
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

  // ── Identify-roll integration ─────────────────────────────

  // Confines Daggerheart's own duality-roll message to the same audience as the
  // module's result message. Without this, private mode still leaked the outcome:
  // the module stayed silent, but the system's /dr message posted publicly and every
  // player could read the total against the visible difficulty.
  // preCreate hooks run only on the client initiating the creation — the roller —
  // and _pendingIdentify is not consumed until createChatMessage, so it is still set.
  Hooks.on("preCreateChatMessage", (message, _data, _options, _userId) => {
    const pending = game.modules.get(MODULE_ID)._pendingIdentify;
    if (!pending || Date.now() > pending.expires) return;
    if (message.type !== "dualityRoll") return;

    const { isPrivate, recipients } = _resolveResultAudience(game.user.id);
    if (!isPrivate) return;

    // Server-enforced once written: only these users can read the roll.
    message.updateSource({ whisper: recipients });
  });

  // Detects the /dr roll result on the player's own client (the only client with
  // _pendingIdentify set) and delegates identification to the GM via module socket.
  Hooks.on("createChatMessage", (message) => {
    const pending = game.modules.get(MODULE_ID)._pendingIdentify;
    if (!pending || Date.now() > pending.expires) return;

    // In Daggerheart v14 the ChatMessage system object is schema-validated and no longer
    // carries a top-level `roll` field. The roll result (including `success`) now lives
    // inside message.rolls[0].options.roll, so we read from there instead.
    if (message.type !== "dualityRoll") return;
    const rollOptions = message.rolls?.[0]?.options?.roll;
    if (rollOptions?.success === undefined) return;

    // Consume immediately to prevent a second roll in the TTL window from re-triggering.
    game.modules.get(MODULE_ID)._pendingIdentify = null;

    const success = rollOptions.success === true;

    // The sound is NOT played here. Audience is a GM-owned decision (world setting),
    // so the GM resolves it once and broadcasts identifySfx to exactly those clients —
    // this player included. Playing locally as well would double the sound.
    // Emit to all clients — the GM-side socket listener filters by activeGM.
    game.socket.emit(`module.${MODULE_ID}`, {
      type:    "identifyResult",
      actorId: pending.actorId,
      itemId:  pending.itemId,
      success,
      // Identifies the roller so the GM can whisper the result back in private mode.
      userId:  game.user.id,
    });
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

// The system redraws the panel when effects change, not when their item does.
Hooks.on("updateItem", (_item, changes) => {
  if (game.user.isGM || changes.flags?.[MODULE_ID]?.identified === undefined) return;
  ui.effectsDisplay?.render();
});

// ── Identify result audience ──────────────────────────────────

/**
 * Resolves who may learn the outcome of an identify roll, per the world privacy setting.
 * Called on the active GM only, immediately before the result is dispatched.
 *
 * @param {string} [rollerUserId] - User id of the player who made the roll.
 * @returns {{ isPrivate: boolean, recipients: string[] }} The mode plus the concrete
 *   user ids allowed to see the chat message and hear the sound.
 */
function _resolveResultAudience(rollerUserId) {
  const isPrivate = getIdentifyPrivacy() === IDENTIFY_PRIVACY.PRIVATE;

  if (!isPrivate) return { isPrivate, recipients: game.users.map(u => u.id) };

  // Every GM, not just the active one, stays in the loop on a private result.
  const ids = new Set(ChatMessage.getWhisperRecipients("GM").map(u => u.id));
  if (rollerUserId) ids.add(rollerUserId);
  return { isPrivate, recipients: [...ids] };
}

/**
 * Plays the success or failure cue, but only when this client is in the audience.
 * Called on every client from the identifySfx socket branch, and directly by the
 * GM that emitted it (socket.emit does not echo to its own sender).
 *
 * @param {boolean}  success      - Whether the identify roll succeeded.
 * @param {string[]} [recipients] - User ids allowed to hear it; omitted means everyone.
 * @returns {void}
 */
function _playIdentifySfx(success, recipients) {
  if (Array.isArray(recipients) && !recipients.includes(game.user.id)) return;

  const sfx  = getSfxSettings();
  const path = success ? sfx.successPath : sfx.failurePath;
  if (path) foundry.audio.AudioHelper.play({ src: path, volume: 0.8, loop: false });
}

// ── Identify result chat message ──────────────────────────────

/**
 * Creates a public chat message announcing the outcome of an identify roll.
 * Uses display helpers to derive audience-appropriate name and image:
 *   - On success: identifyItem() has already set identified=true, so
 *     getDisplayName returns item.name (real). Real identity is intentionally revealed.
 *   - On failure: identified=false remains, so getDisplayName returns the masked alias.
 *     True identity is not leaked to chat.
 *
 * @param {Item}     item      - The item (post-update on success, still unidentified on failure)
 * @param {boolean}  success   - Whether the identification roll succeeded
 * @param {string[]} [whisper] - User ids to whisper the message to. Empty (the default)
 *   posts publicly. Unlike the sound, this audience is enforced server-side.
 * @returns {Promise<void>}
 */
async function _sendIdentifyResultMessage(item, success, whisper = []) {
  // After a successful identifyItem(), identified=true → getDisplayName returns item.name.
  // After a failed roll, identified=false → getDisplayName returns the masked alias.
  const result = { success, name: getDisplayName(item), img: getDisplayImg(item) };

  await ChatMessage.create({
    user:    game.user.id,
    speaker: ChatMessage.getSpeaker(),
    // Stored content is in the GM's language. It is what the chat export reads and
    // what shows if the module is disabled; with the module on, each client rebuilds
    // it from the flag in the renderChatMessageHTML hook below.
    content: _buildResultContent(result),
    style:   CONST.CHAT_MESSAGE_STYLES.OTHER,
    whisper,
    flags:   { [MODULE_ID]: { [RESULT_FLAG]: result } },
  });
}

/**
 * Builds the identify-result card in the current user's language.
 * @param {{ success: boolean, name: string, img: string }} result
 * @returns {string} HTML
 */
function _buildResultContent({ success, name, img }) {
  const borderColor = success ? "#C9A060" : "#666666";
  const headerText  = game.i18n.localize(success
    ? "DH_UNIDENTIFIED.RESULT.successHeader"
    : "DH_UNIDENTIFIED.RESULT.failureHeader");
  const bodyText    = game.i18n.localize(success
    ? "DH_UNIDENTIFIED.RESULT.successBody"
    : "DH_UNIDENTIFIED.RESULT.failureBody", { name: _esc(name) });

  return `
  <div style="border:2px solid ${borderColor};border-radius:8px;overflow:hidden;">
    <header style="background:#191919;padding:8px;border-bottom:2px solid ${borderColor};text-align:center;">
      <h3 style="margin:0;font-weight:bold;color:${borderColor};font-family:'Aleo',serif;text-transform:uppercase;letter-spacing:1px;">
        ${headerText}
      </h3>
    </header>
    <div style="background:#111;padding:14px 16px;display:flex;gap:14px;align-items:center;">
      <img src="${_esc(img)}" style="width:54px;height:54px;object-fit:contain;border:none;flex-shrink:0;">
      <span style="color:#ccc;font-family:'Lato',sans-serif;font-size:1em;line-height:1.5;">
        ${bodyText}
      </span>
    </div>
  </div>`;
}

// Registered at module level, not in "ready": the chat log renders its stored
// messages before "ready" fires, and those must be rebuilt too.
Hooks.on("renderChatMessageHTML", (message, html) => {
  const result = message.getFlag(MODULE_ID, RESULT_FLAG);
  if (!result) return;
  const contentEl = html.querySelector(".message-content");
  if (contentEl) contentEl.innerHTML = _buildResultContent(result);
});

// ── Sidebar: unidentified cue in Item Directory ───────────────
//
// Under the non-destructive model, item.name is always the real name.
// For GMs: show real name in the sidebar (as document data) + tooltip showing the masked alias.
// For players: replace the displayed name with the masked alias to prevent leaking real identity.

Hooks.on("renderItemDirectory", (_app, html) => {
  // V14: html may be HTMLElement or jQuery
  const root = html instanceof HTMLElement ? html : html[0];
  if (!root) return;

  root.querySelectorAll("li.directory-item[data-entry-id]").forEach(li => {
    const itemId = li.dataset.entryId;
    const item   = game.items.get(itemId);
    if (!item || !isUnidentified(item)) return;

    const flags      = getFlags(item);
    const maskedName = flags.maskedName ?? "?";

    // Add teal dot visual cue for everyone who can see this entry
    const nameEl = li.querySelector("a.entry-name span, .document-name");
    if (nameEl && !li.querySelector(".dhui-sidebar-dot")) {
      const dot = document.createElement("i");
      dot.className = "dhui-sidebar-dot fas fa-circle";
      li.querySelector("a.entry-name")?.insertBefore(dot, nameEl);
    }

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
      // Non-GM: replace the visible name text with the masked alias so real identity
      // is not leaked through the sidebar. This mirrors the inventory-row masking in
      // _hideUnidentifiedDetails for actor sheets.
      if (nameEl && !nameEl.dataset.dhuiMasked) {
        nameEl.dataset.dhuiMasked = "1";
        nameEl.textContent = maskedName;
      }
    }
  });
});
