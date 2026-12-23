/*!
 * Daggerheart: Unidentified Items
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

// ============================================================
// dh-unidentified | chat-card.js
// Shows players the mask on the chat cards the GM makes with an
// unidentified item: the item or effect sent to chat, its actions,
// its rolls, and the summary of the effects it applied.
//
// The mask is stored on the message when it is created, because the
// card outlives the item: once the item is deleted, or transferred
// (which deletes it), nothing would tell that the card must stay masked.
// Identifying the item doesn't unmask it either: the log keeps what the
// players saw at the time.
// ============================================================

import { MODULE_ID, CARD_MASK_FLAG } from "./constants.js";
import { isUnidentified, getDisplayName, getDisplayImg, getDisplayDescription } from "./unidentified.js";

/**
 * The unidentified item a message is about, if any.
 * @param {ChatMessage} message
 * @returns {Item|null}
 */
function _getCardItem(message) {
  const { source, origin } = message.system;
  const resolve = uuid => (uuid ? foundry.utils.fromUuidSync(uuid, { strict: false }) : null);

  // Rolls and action cards.
  if (source?.item) {
    const item = resolve(source.actor)?.items?.get(source.item);
    return isUnidentified(item) ? item : null;
  }

  // An item sent to chat from its own sheet.
  const sentFrom = resolve(origin);
  if (sentFrom instanceof Item) return isUnidentified(sentFrom) ? sentFrom : null;

  // Sent from an actor's sheet, the origin is the actor, and the summary of applied effects has no
  // origin at all. Only the card itself says which item or effect it shows.
  const actor = sentFrom instanceof Actor ? sentFrom : message.speakerActor;
  const candidates = actor?.items.filter(isUnidentified) ?? [];
  if (!candidates.length || !message.content) return null;
  const card = document.createElement("template");
  card.innerHTML = message.content;
  const names  = new Set([...card.content.querySelectorAll(".title")].map(el => el.textContent.trim()));
  const images = new Set([...card.content.querySelectorAll("img")].map(el => el.getAttribute("src")));
  const isShown = doc => names.has(doc.name.trim()) && images.has(doc.img);
  return candidates.find(item => isShown(item) || item.effects.some(isShown)) ?? null;
}

Hooks.on("preCreateChatMessage", (message) => {
  const item = _getCardItem(message);
  if (!item) return;
  message.updateSource({
    [`flags.${MODULE_ID}.${CARD_MASK_FLAG}`]: {
      name:        getDisplayName(item),
      img:         getDisplayImg(item),
      description: getDisplayDescription(item),
    },
  });
});

// Registered at module level, not in "ready": the chat log renders its stored
// messages before "ready" fires.
Hooks.on("renderChatMessageHTML", (message, html) => {
  const mask = message.getFlag(MODULE_ID, CARD_MASK_FLAG);
  // A roll hidden from this user already shows "???" in place of its title.
  if (!mask || !message.isContentVisible) return;
  const content = html.querySelector(".message-content");
  if (!content) return;

  const titles = content.querySelectorAll("summary .title, .chat-roll .roll-part-title span");
  if (game.user.isGM) {
    // The GM keeps the real card, with the Items sidebar's mark and what the players see.
    for (const title of titles) {
      const dot = document.createElement("i");
      dot.className = "dhui-sidebar-dot fas fa-circle";
      dot.dataset.tooltipText = game.i18n.localize("DH_UNIDENTIFIED.SIDEBAR.maskedAs", { name: mask.name });
      title.prepend(dot);
    }
    return;
  }

  titles.forEach(el => { el.textContent = mask.name; });
  content.querySelectorAll(".card-img img, .action-img, .effect-img").forEach(el => { el.src = mask.img; });
  // The mask is free text from a textarea, so it is never parsed as HTML.
  content.querySelectorAll("details .description").forEach(el => { el.textContent = mask.description; });
  // The action's name, the stats, the action's text on a roll, and the buttons, which carry the
  // names of the actions and are refused to players anyway.
  content.querySelectorAll(
    "summary .label, summary .tags, .description-section, .ability-card-footer, .action-roll-buttons"
  ).forEach(el => el.remove());
});
