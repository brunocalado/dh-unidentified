/*!
 * Daggerheart: Unidentified Items
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

// ============================================================
// dh-unidentified | identify-roll.js
// The identify roll, from the GM's request to the result.
//
// The GM's client asks the player's client with a User query and
// waits. It keeps the item to itself: the player answers whether
// the roll succeeded, for a roll the GM asked for, and nothing
// else. A message a player could send on their own would let them
// identify any item.
// ============================================================

import { MODULE_ID, IDENTIFY_PRIVACY, RESULT_FLAG } from "./constants.js";
import { getDisplayName, getDisplayImg, identifyItem, _esc } from "./unidentified.js";
import { getSfxSettings, getIdentifyPrivacy } from "./settings.js";
import { IdentifyPromptApp } from "./identify-prompt.js";
import { notify } from "./helpers.js";

const IDENTIFY_QUERY = `${MODULE_ID}.identifyRoll`;
const SOCKET_ID      = `module.${MODULE_ID}`;

/** How long the GM's client waits. Without a limit, a player who leaves with the prompt open
 *  would keep the query pending forever and the GM would never hear about it. */
const ANSWER_TIMEOUT = 10 * 60_000;

/**
 * Registers the handler that shows the prompt on a player's client. Called on init.
 * @returns {void}
 */
export function registerIdentifyQuery() {
  CONFIG.queries[IDENTIFY_QUERY] = (request, { user, timeout }) => {
    // Players hold the permission to query other users too.
    if (!user.isGM) throw new Error("Only a GM can request an identify roll.");
    return IdentifyPromptApp.ask(request, timeout);
  };
}

/**
 * Registers the listener that plays the result sound. Called on ready.
 * @returns {void}
 */
export function registerIdentifySfx() {
  game.socket.on(SOCKET_ID, msg => {
    if (msg?.type === "identifySfx") _playIdentifySfx(msg.success, msg.recipients);
  });
}

/**
 * Asks a player to roll for an unidentified item, then announces the result and identifies the
 * item on a success. GM only.
 * @param {User} user
 * @param {Item} item
 * @param {{ trait: string, difficulty: number, advantage: number }} roll
 * @returns {Promise<void>}
 */
export async function requestIdentifyRoll(user, item, { trait, difficulty, advantage }) {
  let answer;
  try {
    // Masked values only: the prompt must not give the answer away.
    answer = await user.query(IDENTIFY_QUERY, {
      maskedName: getDisplayName(item),
      maskedImg:  getDisplayImg(item),
      trait, difficulty, advantage,
    }, { timeout: ANSWER_TIMEOUT });
  } catch (error) {
    console.warn(`${MODULE_ID} |`, error);
    notify("warn", "requestUnanswered", { name: user.name });
    return;
  }
  if (!answer) {
    notify("info", "requestDismissed", { name: user.name });
    return;
  }
  // The item may have been deleted while the player was rolling.
  if (!item.parent.items.has(item.id)) {
    notify("warn", "itemNotFound");
    return;
  }

  const { success } = answer;
  if (success) await identifyItem(item);

  // One audience drives both channels, so the chat message and the sound can
  // never disagree about who is allowed to learn the outcome.
  const { isPrivate, recipients } = _resolveResultAudience(user.id);
  await _sendIdentifyResultMessage(item, success, isPrivate ? recipients : []);

  // socket.emit never echoes to the sender, so this GM plays its own copy.
  game.socket.emit(SOCKET_ID, { type: "identifySfx", success, recipients });
  _playIdentifySfx(success, recipients);
}

// ── Identify result audience ──────────────────────────────────

/**
 * Resolves who may learn the outcome of an identify roll, per the world privacy setting.
 * Called on the requesting GM only, immediately before the result is dispatched.
 *
 * @param {string} rollerUserId - User id of the player who made the roll.
 * @returns {{ isPrivate: boolean, recipients: string[] }} The mode plus the concrete
 *   user ids allowed to see the chat message and hear the sound.
 */
function _resolveResultAudience(rollerUserId) {
  const isPrivate = getIdentifyPrivacy() === IDENTIFY_PRIVACY.PRIVATE;

  if (!isPrivate) return { isPrivate, recipients: game.users.map(u => u.id) };

  // Every GM, not just the active one, stays in the loop on a private result.
  const ids = new Set(ChatMessage.getWhisperRecipients("GM").map(u => u.id));
  ids.add(rollerUserId);
  return { isPrivate, recipients: [...ids] };
}

/**
 * Plays the success or failure cue, but only when this client is in the audience.
 * Audio has no server-side audience, unlike a whispered ChatMessage, so the filter is here.
 * Called on every client from the identifySfx socket message, and directly by the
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
