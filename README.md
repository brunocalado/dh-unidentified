# 🔍 Unidentified Items

## for Daggerheart

In Foundry, the moment a player picks up the cursed ring, their sheet shows its real name, its art and its full description, before anyone has rolled a die.

Unidentified Items lets you put a mask on a weapon, armor, loot or consumable: a name, an icon and a description that players see on their sheets instead of the real ones. When a player tries to work out what the item is, you send them an identify roll with the trait and difficulty you choose. On a success the item shows its real name and description; on a failure it keeps the mask.

<p align="center">
  <img width="700" src="docs/preview-player.webp" alt="A player's inventory listing Unidentified Armor, Unidentified Consumable and Unidentified Loot with a question mark icon, next to an item sheet that only shows the masked description">
</p>

[![Buy Me a Coffee](https://img.shields.io/badge/Buy_Me_a_Coffee-Donate-FFDD00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/mestredigital) [![More Modules](https://img.shields.io/badge/Foundry%20VTT-More%20Modules-red?style=for-the-badge&logo=gamepad)](https://mestredigital.online/pages/projetos-en)

## What it does

When you mark an item as unidentified, your players see a placeholder such as *Unidentified Weapon* or *Unidentified Consumable* instead of the real item. You decide what gets revealed and when:

- Give the item a fake name, a fake image, or both.
- Send a specific player an identify roll, with the trait and difficulty you choose.
- On a success, the item shows its true identity as soon as the roll lands.
- On a failure, the item stays masked.
- If you want, keep the whole result between the player who rolled and you.

As the GM, you always see what things really are. Players only see the mask.

Nothing is written over the item itself. The real name, image and description stay in the document at all times, and the mask is only presentation, applied when the sheet is drawn. Turn the module off and every item is back to normal right away.

## How it looks in play

Your players enter a dungeon and find a glowing blade on the floor. In their inventory it appears as "Unidentified Weapon" with a question mark icon. Later, when they try to figure out what it is, you open the **Request Identify Roll** dialog, pick the player, pick the trait (Knowledge, maybe, or Instinct), set a difficulty and send it. The player rolls, and on a success the item reveals itself as "Sword of Eternal Light", with its full description.

### GM view

<p align="center">
  <img width="700" src="docs/preview-gm.webp" alt="The Ring of Unbreakable Resolve before and after it is mystified: the GM's item sheet shows the mask, and a second panel shows the real item data">
</p>

### Identify roll

<p align="center">
  <img width="700" src="docs/preview-identify.webp" alt="The Request Identify Roll dialog with a player, an item, a trait and a difficulty chosen, and the prompt the player receives with a Roll to Identify button">
</p>

## Features

| Feature | Description |
|---|---|
| Mark items as unidentified | Works on weapons, armor, loot and consumables |
| Custom mask | Set a fake name, description and image per item |
| Mask defaults per type | Set them once in **Configure Default Masks**; the mystify dialog then opens already filled in, so mystifying is one click on **Mystify** |
| Identify roll request | Send a roll to any player from one dialog |
| Trait and difficulty control | You pick the trait (Agility, Knowledge and so on) and the difficulty |
| Advantage and Disadvantage | Toggles in the roll request; only one can be on at a time |
| Party sheet items | Items on a shared party actor can be handed to any player to identify |
| Result privacy | Keep the roll, the message and the sound between the roller and you |
| Success and failure sounds | Audio cues when a roll resolves, chosen in **Configure Default Masks** |
| Auto-reveal on success | The item updates by itself when the roll passes |
| GM always sees real data | Look at the true item name and description at any time |
| Masked in the sidebar and chat | The Items sidebar and the chat cards of a masked item show players the mask. You see the real item with a mark on it |
| Locked for players | Players cannot edit, equip or use an unidentified item |
| Daggerheart: Nice Sheets | On that character sheet, unidentified items take the sheet's violet look, and players can still mark them as favorites and store them in containers |

## How to use it

1. Mystify an item. Right-click it in an actor's inventory and choose **Mystify Item**, or open the item's sheet and use the **⋮** header menu. A dialog lets you set the masked name, description and icon the players will see. This works on weapons, armor, loot and consumables.

2. Request an identify roll. When the player wants to examine the item, open **Identify Items** from the Daggerheart Menu, or run `Identify.Open();`. Choose the player, select the item, pick a trait and a difficulty, turn on **Advantage** or **Disadvantage** if the situation calls for it, then click **Send to Player**.

   The player needs a character assigned to their user account. The dialog only lists connected non-GM users who have one.

   The request waits up to 10 minutes for the roll. If the player closes it or doesn't answer, you get a notice and can send it again.

3. Watch the roll. If the player succeeds, the item reveals itself. If they fail, it stays hidden, and you can try again later or simply tell them what it is if the story calls for it.

4. Reveal it by hand, if you want. You can reveal any item at any time, with no roll. Right-click it and choose **Identify Item**, or use the **⋮** menu on its sheet and confirm with **Identify**.

The same steps are inside Foundry: click **Open Module Guide** in the module settings.

## Party sheet items

Unidentified items on a party actor show up in the request dialog next to the selected player's own items, marked with a purple edge and a group icon. That lets you ask any player to identify shared loot, and the item never has to be on their character.

A party actor qualifies when every player owns it: either its default ownership is set to Owner, or each player has an explicit Owner grant.

## Result privacy

The module settings have an **Identify Result Privacy** option, visible only to the GM, that decides who learns the outcome of a roll. With **Public**, the default, the whole table sees the roll and the result message, and everyone hears the sound. With **Private**, the duality roll, the result message and the sound stay between the player who rolled and the GM.

The chat side of privacy is enforced by Foundry itself, so a player really cannot read a result that was not addressed to them. The sound is filtered on each client, which is the same trust model Foundry uses for its own audio broadcasts.

## Legacy cleanup (items from old versions)

If you used this module before version 0.1.0, those versions hid items by changing the item itself. If you still have items from back then, there is an optional cleanup macro, for the GM only, that restores them to their original state. The [Legacy Cleanup guide](https://github.com/brunocalado/dh-unidentified/wiki/Legacy-Cleanup) on the wiki has the macro and the instructions.

## Translations

The module ships in English. To translate it, open an [issue](https://github.com/brunocalado/dh-unidentified/issues) and attach a translated copy of [lang/en.json](lang/en.json), with the code of your language (for example `fr`, `de` or `pt-BR`). I add the file to the module in the next update. To update a translation later, do the same with the new file.

## Installation

It needs Foundry VTT v14 and the Daggerheart system 2.14.1 or later. Install it from the Foundry VTT module browser, or use this manifest link:

```
https://github.com/brunocalado/dh-unidentified/releases/latest/download/module.json
```

## Credits & License

* **Code License:** GNU GPLv3.

* **banner.webp and thumbnail.webp:** [Question mark icons created by Freepik - Flaticon](https://www.flaticon.com/free-icons/question-mark).

* **failure.mp3, success.mp3:** [License](https://pixabay.com/service/license-summary/)

* **This is a fork from:** [Link](https://github.com/jacksands/dh-unidentified)

**Disclaimer:** This module is an independent creation and is not affiliated with Darrington Press.


# 🧰 My Daggerheart Modules

| Module | Description |
| :--- | :--- |
| 💀 [**Adversary Manager**](https://github.com/brunocalado/daggerheart-advmanager) | Scale adversaries instantly and build balanced encounters. |
| 🖼️ [**Art Mapper**](https://github.com/brunocalado/dh-assets) | Automatically assigns artwork to system compendiums, actors, tokens, and custom module content — keeping your visuals organized and up to date. |
| 💥 [**Critical**](https://github.com/brunocalado/daggerheart-critical) | Animated criticals. |
| 💠 [**Custom Stat Tracker**](https://github.com/brunocalado/dh-new-stat-tracker) | Add custom trackers to actors. |
| ☠️ [**Death Moves**](https://github.com/brunocalado/daggerheart-death-moves) | Enhances the Death Move moment with a dramatic interface and full automation. |
| 📏 [**Distances**](https://github.com/brunocalado/daggerheart-distances) | Visualizes combat ranges with customizable rings and hover calculations. |
| 📦 [**Extra Content**](https://github.com/brunocalado/daggerheart-extra-content) | Homebrew content pack. |
| 😱 [**Fear Tracker**](https://github.com/brunocalado/daggerheart-fear-tracker) | Adds an animated slider bar with configurable fear tokens to the UI. |
| 🧟 [**Horde**](https://github.com/brunocalado/dh-horde) | Explode single horde tokens into dozens of individual tokens and manage their movement and stats automatically. |
| 🎁 [**Mystery Box**](https://github.com/brunocalado/dh-mystery-box) | Introduces mystery box mechanics for random loot and surprises. |
| 📝 [**Nice Sheets**](https://github.com/brunocalado/dh-nice-sheets) | An alternative character sheet with a resource sidebar, ranked trait plaques, and the character's art filling the background. |
| ⚡ [**Quick Actions**](https://github.com/brunocalado/daggerheart-quickactions) | Quick access to common mechanics like Falling Damage, Downtime, etc. |
| 📜 [**Quick Rules**](https://github.com/brunocalado/daggerheart-quickrules) | Fast and accessible reference guide for the core rules. |
| 🤖 [**Resource Macros**](https://github.com/brunocalado/daggerheart-fear-macros) | Automatically executes macros when the Fear, Hope, Stress, HP, or Armor resources change. |
| 🎲 [**Stats**](https://github.com/brunocalado/daggerheart-stats) | Tracks dice rolls from GM and Players. |
| 🧠 [**Stats Toolbox**](https://github.com/brunocalado/dh-statblock-importer) | Import actors using a statblock. |
| 🛒 [**Store**](https://github.com/brunocalado/daggerheart-store) | A dynamic, interactive, and fully configurable in-game store. |
| 🔍 [**Unidentified**](https://github.com/brunocalado/dh-unidentified) | Obfuscates item names and descriptions until they are identified by the players. |
| 🌌 [**Void**](https://github.com/brunocalado/the-void-unofficial) | Unofficial module that brings The Void playtesting content — experimental classes, subclasses, ancestries, communities, adversaries, loot, weapons, and more. |

# 🗺️ Adventures

| Adventure | Description |
| :--- | :--- |
| ✨ [**I Wish**](https://github.com/brunocalado/i-wish-daggerheart-adventure) | A wealthy merchant is cursed; one final expedition may be the only hope. |
| 💣 [**Suicide Squad**](https://github.com/brunocalado/suicide-squad-daggerheart-adventure) | Criminals forced to serve a ruthless master in a land on the brink of war. |
