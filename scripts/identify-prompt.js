/*!
 * Daggerheart: Unidentified Items
 * 2026 https://github.com/brunocalado
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License version 3.
 */

// ============================================================
// dh-unidentified | identify-prompt.js
// The player's half of an identify roll: the prompt and the roll.
// ============================================================

import { MODULE_ID, IDENTIFY_PRIVACY } from "./constants.js";
import { getIdentifyPrivacy } from "./settings.js";
import { traitLabel } from "./helpers.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/**
 * @typedef {object} IdentifyRollRequest
 * @property {string} maskedName
 * @property {string} maskedImg
 * @property {string} trait       - One of the system's trait ids
 * @property {number} difficulty
 * @property {number} advantage   - 1, 0 or -1, as the system counts it
 */

/** Player-facing prompt for an identify roll the GM asked for. */
export class IdentifyPromptApp extends HandlebarsApplicationMixin(ApplicationV2) {

  /** @type {IdentifyRollRequest} */
  #request;

  /** @type {((answer: { success: boolean }|null) => void)|null} Null once the GM has an answer. */
  #resolve;

  /** Whether the roll dialog has taken the prompt's place. */
  #rolling = false;

  /**
   * @param {IdentifyRollRequest} request
   * @param {(answer: { success: boolean }|null) => void} resolve
   */
  constructor(request, resolve) {
    super();
    this.#request = request;
    this.#resolve = resolve;
  }

  /** @override */
  static DEFAULT_OPTIONS = {
    id:       "dhui-identify-prompt",
    classes:  ["dh-unidentified", "dhui-identify-prompt"],
    window:   { title: "DH_UNIDENTIFIED.PROMPT.title", icon: "fas fa-eye" },
    position: { width: 480 },
    actions:  { roll: IdentifyPromptApp.#onRoll },
  };

  /** @override */
  static PARTS = {
    form: { template: `modules/${MODULE_ID}/templates/identify-prompt.hbs` },
  };

  /**
   * Shows the prompt and waits for the player.
   * @param {IdentifyRollRequest} request
   * @param {number} timeout - Milliseconds after which the GM stops waiting.
   * @returns {Promise<{ success: boolean }|null>} Null when the player closed it without rolling.
   */
  static async ask(request, timeout) {
    // Awaited: both prompts share an id, and the old one leaves the registry as it finishes closing.
    await foundry.applications.instances.get(this.DEFAULT_OPTIONS.id)?.close();
    return new Promise(resolve => {
      const prompt = new this(request, resolve);
      prompt.render({ force: true });
      setTimeout(() => {
        prompt.#answer(null);
        prompt.close();
      }, timeout);
    });
  }

  /** @override */
  async _prepareContext(_options) {
    // Every label is built here so the player reads it in their own language, not in the GM's.
    return { ...this.#request, traitLabel: traitLabel(this.#request.trait) };
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    if (!this.#rolling) this.#answer(null);
  }

  /** @param {{ success: boolean }|null} answer */
  #answer(answer) {
    this.#resolve?.(answer);
    this.#resolve = null;
  }

  /**
   * The prompt gives way to the system's roll dialog, and comes back if that one is cancelled.
   * @this {IdentifyPromptApp}
   */
  static async #onRoll() {
    this.#rolling = true;
    let success = null;
    try {
      await this.close();
      success = await rollIdentify(this.#request);
    } finally {
      this.#rolling = false;
      if (success !== null) this.#answer({ success });
      else if (this.#resolve) this.render({ force: true });
    }
  }
}

/**
 * Rolls the trait with the player's character.
 * @param {IdentifyRollRequest} request
 * @returns {Promise<boolean|null>} Null when the player cancelled the roll dialog.
 */
async function rollIdentify({ trait, difficulty, advantage }) {
  const context = await game.system.api.data.actions.MoveContext.build({
    roll: { type: "trait", trait, difficulty, advantage },
    // Studying an item gives no Hope or Fear.
    skips: { resources: true, triggers: true },
  }, { actor: game.user.character });

  // The roll dialog lets the player pick who sees the roll. In private mode the GM has already
  // decided that: the "gm" mode whispers the message to the GMs and the player who rolled.
  const isPrivate = getIdentifyPrivacy() === IDENTIFY_PRIVACY.PRIVATE;
  const keepPrivate = config => { if (config === context) config.selectedMessageMode = "gm"; };
  if (isPrivate) {
    keepPrivate(context);
    Hooks.on("daggerheart.postRollDuality", keepPrivate);
  }
  try {
    const result = await context.actor.diceRoll(context);
    return result ? result.roll.success : null;
  } finally {
    Hooks.off("daggerheart.postRollDuality", keepPrivate);
  }
}
