# Telegram bot profile

Everything goes in through [@BotFather](https://t.me/BotFather): send `/mybots` and pick your bot. Button names can differ slightly between Telegram versions.

## 1. Edit Bot

**Edit Name**

```text
Run Rex Run
```

**Edit About** (shown on the profile, and sent along when someone shares the bot)

```text
The classic Dino game, now in 3D
```

**Edit Description** (shown in the empty chat, before someone presses Start)

```text
You are a T-Rex. Run.

🌵 Jump over cacti, rocks and ice
🦅 Duck under pterosaurs
🏜 Cross desert, steppe, forest, mountains and snow
🏆 Beat your friends in the ranking

Tap the right side to jump. Hold the left side to duck.

It's free and there is nothing to install. Turn your sound on and press Play!
```

**Edit Description Picture:** `2-banner-640x360.jpg`

**Edit Botpic:** `1-profile-picture.jpg`

**Edit Commands:** nothing to do. The game's server adds `/play` by itself, so people see it when they type `/` in a group.

## 2. Bot Settings

**Menu Button:** address `https://play.runrexrun.workers.dev`, text:

```text
Play
```

**Configure Mini App:** enabled, with the same address. Here you can also set the **splash screen** (what people see while the game loads):

- Icon: `3-loading-icon.svg` (use the `.png` if it asks for one)
- Background colour, light and dark: `#1a120c`
- Header colour, light and dark: `#1a120c`

**Allow Groups:** on. **Group Privacy:** on too. The bot then sees only what is meant for it, and that is all it needs.

**Direct Link:** a second address for the game, `https://t.me/runrexrunbot/play`. It is optional: the link in step 4 already opens the game everywhere, groups included. If you add it, fill in:

- Title: `Run Rex Run`
- Description: `The classic Dino game, now in 3D`
- Picture: `2-banner-640x360.jpg`
- GIF or video, if it asks: skip it
- Address of the game: `https://play.runrexrun.workers.dev`
- Short name, the last part of the link: `play`

## 3. Previews on the bot's profile

Open the bot's profile in Telegram on your phone, and add these as Mini App previews. Send them as they are, in this order:

1. `preview-video.mp4`
2. `screenshot-1-desert.jpg`
3. `screenshot-2-steppe.jpg`
4. `screenshot-3-forest.jpg`
5. `screenshot-4-mountains.jpg`
6. `screenshot-5-snow.jpg`

## 4. Sharing it

Give people this link. It opens the game straight away:

```text
https://t.me/runrexrunbot?startapp
```

**In groups:** post that link, or add the bot to the group. It shows the banner and a Play button when it joins, and again whenever someone sends `/play`. This link lets people pick a group to add it to:

```text
https://t.me/runrexrunbot?startgroup=play
```

A post for channels and chats, with `banner-large-for-posts.jpg` or `preview-video.mp4`:

```text
Remember the dino game from Chrome? I made it realistic 🦖

You're a T-Rex running through desert, forest, mountains and snow. It's free and opens right in Telegram.

How far can you get? 👇
https://t.me/runrexrunbot?startapp
```
