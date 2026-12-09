# Changelog

## 0.73.0 (2026-12-09)

- **A real Xbox controller** in Settings › Controls. It's drawn to the Xbox Series controller's real shape and layout: textured grips, offset sticks, the round hybrid D-pad, coloured A/B/X/Y letters, View, Share and Menu, and bumpers with triggers behind them. It shows your controller live, so buttons light up, the sticks move and the triggers fill as you squeeze. The Xbox button shows your own logo from the brand folder.
- **Xbox icons throughout**, from Microsoft's Fluent UI set:
  - Achievements: gold trophies, ribbons and medals; padlocks on locked ones; a star ribbon for rare unlocks.
  - Controller hints: real A, B, X and Y buttons in their colours, plus bumpers, triggers, View and Menu.
  - The rest: console and controller icons, a controller-with-battery indicator, and icons on the Home, Games and Friends tabs and section titles.

## 0.72.1 (2026-12-09)

- **Games** is just your games: the console from Home, a search box and the covers. No console picker, storage bar, apps tab or sort menu.
- **Friends** and **Messages** lose their filter buttons. Online friends and unread messages already come first, and messages refresh by themselves.

## 0.72.0 (2026-12-09)

**A much simpler app.** Everything the app can work out for itself is now automatic, and the options for it are gone.

- **Three places: Home, Games and Friends.** Search, Settings and your profile are icons at the top right. Captures are on your profile.
- **Home** is your console and one big **Play**. Switch to another console, or restart and turn it off, right there. Notes about your setup appear only when something needs you, and each warning can be dismissed.
- **Stream settings are automatic.** The app picks the highest picture tier at home and steadier settings away from home, from how your last stream went. Streaming profiles, resolution, codec, bitrate, graphics card, audio device, console language, network options, recording, reconnection and overlay settings no longer need choosing.
- **Settings has five short sections**: General (friend notifications, start with Windows, night mode, phone as a second screen), Controls (vibration, mouse sensitivity, invert look, with button and key remapping folded away), Account, Help (check my connection, report a problem) and About (updates, moving to another PC, your data).
- **First run** is two steps: sign in, then play.
- **Updates** now download by themselves and install when you close the app (or press Restart to update).
- Your keyboard layout (on foot or driving) is remembered for each game by itself.
- The Picture, Network, Consoles and Keyboard & mouse pages are gone; what they did now happens automatically or lives in the places above.

## 0.71.0 (2026-12-09)

- **Only the game while you stream.** No messages, banners, tips or statistics appear over the stream, and the top bar is gone. The stream always fills the screen.
- The toolbar stays hidden until you move the mouse to the bottom edge, and hides again by itself. It now has just what you might want: achievements, switch game, volume, screenshot, save the last moments, statistics and the mini player.
- Things the app handles on its own are no longer buttons: stream settings, latency details, controller checks, the picture A/B and fullscreen. Restarting a stream that started at 720p now happens silently.
- Click anywhere on the game to play with mouse & keyboard. The hint only shows while you move the mouse.

## 0.70.1 (2026-12-09)

- The shortcut tiles on Home (Keyboard & mouse, Picture, Network, Consoles) keep their text readable on light photos too.

## 0.70.0 (2026-12-09)

- **Phone as a second screen**: turn it on in Settings › General and scan the QR code with your phone. Your phone then shows the game you're streaming, live latency, frame rate, resolution and bitrate, and the next achievements to go for, updating every second. It works over your home Wi-Fi, needs no app on the phone, and is read-only. The link has a secret key that changes every time you turn it on (or press **New link**), so old links stop working.
- When Windows reserves the usual port (Hyper-V and WSL do this), the phone page now simply uses another one.

## 0.69.0 (2026-12-09)

- **Playing away from home?** (Network Lab): run it on the network you'll stream from, like a friend's house, a hotel or another country. It checks whether that network lets your PC reach your Xbox directly or only through Microsoft's relay (it finds the network's NAT type), how far away Xbox is from there, and whether IPv6 works. Then it tells you in plain words what to expect, with the profile to use and a one-click switch. It also reminds you to run Test remote play on the Xbox for the home side.

## 0.68.0 (2026-12-09)

- **Auto sharpness**: while you stream, the app looks at the picture every few seconds (how detailed it is, how much compression shows, how far it's stretched to your screen) and picks a sharpening strength for that game. It refines it over your next sessions, so each game ends up with its own. Smooth-looking games get more, busy and detailed ones less, and blocky low-bitrate pictures less again so blocks aren't amplified.
- **A/B**: in Stream settings, flip between **A · Auto** and **B · Profile** to compare on the real game. In Picture, compare your strength with what auto picks for the test scene, use it with one click, and see (and forget) what's been learned for each game.
- Turn it off in Stream settings or Picture; your profile's strength is used then.

## 0.67.0 (2026-12-09)

- **Fix for 720p starts**: sometimes the Xbox starts a stream at 720p and stays there, even on a fast connection where the next stream gets 1080p (seen in your diagnostics: same profile, same network, the console reporting 1080p, the whole session at 720p). The app now notices within about 15 seconds and, when your connection is healthy, starts a fresh stream once by itself. If it happens again soon after, you get a **Reconnect for 1080p** button instead. It never fights a struggling network. Turn it off in Settings › General › Fix low-resolution starts.
- The log now notes what the console decided at the start of each stream (first frame size, the size the console reports, connection type and latency), and Network Lab explains sessions that were restarted for resolution.

## 0.66.0 (2026-12-09)

- **Messages**: your Xbox inbox in the app, read-only. Each conversation's newest message with who sent it and when, unread ones marked, filters for unread, players and Xbox, and the links Xbox sends. Reply on your Xbox, phone or xbox.com. Find it on the Friends page, the Messages button on Home (with an unread count) or search (Ctrl K).
- **Head to head**: pick a friend to see both Gamerscores, who leads in the games you both play, the closest race and where to catch up. Each opens that game's page. A message from a friend has a **Compare games** button too.
- The friend faces on "Popular with your friends" now overlap in a row as designed.
- Signing out now also clears your profile, friends and messages from the app's memory straight away.

## 0.65.0 (2026-12-09)

- **Report a problem**: describe what went wrong and the app opens a GitHub issue with your words, app version, PC and last session filled in, ready for you to check before posting. A full diagnostics file is saved to Documents › Arnav Xbox Streaming › Reports for you to attach. It's in Settings › About, Network Lab, search (Ctrl K) and on the stream error screen.
- **Achievement guides**: click any locked achievement on a game page for **Watch a guide** (YouTube) or **Read tips** (TrueAchievements), searched for that exact game and achievement.
- Diagnostics files now also hide Xbox user IDs inside service addresses and console IDs (found in a diagnostic report).

## 0.64.2 (2026-12-09)

- New picture slot `xbox-button`: put an Xbox button logo you're allowed to use into the brand folder (Settings › Display › Custom console and brand images) and the on-screen controller and controller diagrams show it on the Xbox button.

## 0.64.1 (2026-12-09)

- The first launch of the day is about a second faster to fill in your friends and games: refreshing your Microsoft sign-in no longer throws away Xbox Live sign-in tokens that are still valid (found in a diagnostic report).

## 0.64.0 (2026-12-08)

- **Tips on Home**: one short tip at a time about features you might not have found yet (the mini player, search, typing with a controller, Record that and more). "Next tip" moves on, and the × turns tips off.

## 0.63.1 (2026-12-08)

- While you stream, the app no longer checks your friends list in the background, so all of your connection goes to the game.

## 0.63.0 (2026-12-08)

- **This week on Xbox** (Profile): how long you've actually played on your Xbox this week, and on which games. Xbox Live only keeps all-time totals, so the app notes those totals once a day and compares them; the first numbers appear a day after you update.

## 0.62.0 (2026-12-08)

- **Setup check** (Consoles): the app checks everything Remote Play needs (your sign-in, Xbox Live's status, each console's remote features and whether it can be woken, and this PC's network) and tells you exactly what to change on the Xbox when something isn't right. It stays folded away when everything is fine.

## 0.61.0 (2026-12-08)

- The **Achievements** panel during a stream lists achievements the same way as game pages: the likeliest next unlocks first, with Rare and Ultra rare marked, and anything you unlock during the stream is labelled **New**.

## 0.60.1 (2026-12-08)

- Search (Ctrl+K) can switch more settings directly: game network mode, keep running in the background, your Xbox colour as the accent, and friend notifications.

## 0.60.0 (2026-12-08)

- **What's new after many updates**: one line of highlights per version, with the full notes a click away, instead of a long wall of text.
- Fixed dialogs moving keyboard focus (and scrolling their contents) every time the screen updated behind them.

## 0.59.1 (2026-12-08)

- The session share card includes the achievements you unlocked while playing.

## 0.59.0 (2026-12-08)

**Uses less memory**
- The picture-enhancement engine is now shared by the whole app instead of being created again for every stream and every visit to Picture, and it releases its graphics memory as soon as you leave. In testing, graphics memory levels off about 65 MB lower, and the Picture page and streams start their enhancement a little faster.
- Game pages load their large background pictures as they're needed rather than all at once.

## 0.58.0 (2026-12-08)

- **Unlocked this session**: after you stream, the summary on Home lists the achievements you unlocked while playing and the Gamerscore they earned. It checks again a little later, because Xbox Live can take a moment to record new unlocks.
- Short sessions show their length in seconds instead of "0 min".

## 0.57.0 (2026-12-08)

**Xbox Live status**
- When Xbox Live itself has problems with sign-in, remote play, or devices and networking, Home says so at the top, with a link to Microsoft's status page, so you don't spend time troubleshooting your own network.
- If a stream can't start during such a problem, the error screen mentions it.
- Network Lab shows Xbox Live's status next to your connection test.

## 0.56.0 (2026-12-08)

- **Friends who play this** (game pages): which friends have played the game, when, and how far they've got, next to your own progress.
- Home's console tiles show what each console is running.

## 0.55.0 (2026-12-08)

- **Popular with your friends** (Friends page): the games your friends played most in the last 30 days, with their pictures and when they last played. Select one to open its page.

## 0.54.0 (2026-12-08)

- **Consoles** shows what each console is running right now, with the game's own status line (for example "Minecraft · Playing in Survival Mode"). When two switched-on consoles are the same model family, Xbox Live can't tell which is which, so nothing is guessed.

## 0.53.0 (2026-12-08)

**Keep running in the background** (Settings › General, off by default)
- Closing the window keeps the app in the notification area, so friend notifications keep coming. Select its icon to open the app again; right-click it to start Remote Play on a console or to quit.
- Closing while streaming ends the stream first, so your console is free.
- **Start with Windows**: the app starts quietly in the notification area when you sign in to Windows.

## 0.52.0 (2026-12-08)

- **Find friends from search**: press Ctrl+K (or Y on a controller), type part of a gamertag or the game they're playing, and press Enter to open that friend.
- **Clock in the stream toolbar**: the time and how long you've been playing, like the Xbox guide shows.

## 0.51.0 (2026-12-08)

**Next Gamerscore milestone** (Profile)
- Under your Gamerscore: how far you are from the next round number (for example "492 G to 25,000"), with a progress bar, and how much Gamerscore your Easy wins are worth.

## 0.50.0 (2026-12-08)

**Share a session**
- After you stream, the summary on Home has a **Share** button: it makes a picture of the session (the game's art, how long you played, the picture quality, round trip and stability) and copies it, ready to paste. Your console's name isn't included.
- Short times now read in seconds ("45 s") instead of "0 m".

## 0.49.0 (2026-12-08)

**Share card** (Profile)
- One click makes a picture of your Xbox stats: gamerpic, Gamerscore, hours played, achievements and your three most-played games with your progress. It's saved to Captures and copied, so you can paste it straight into a chat or post (Ctrl+V).

**Fixes**
- Games whose art comes from Xbox Live (rather than the Store) now get their colour theme too. The app asked Xbox Live's image service for a size it rejects.

## 0.48.0 (2026-12-08)

**Library**
- Each installed game you've played recently shows your achievement progress and how long you've played it on Xbox.
- Two new ways to sort: **Most played** and **Achievement progress**.

## 0.47.0 (2026-12-08)

**What each game supports**
- Game pages have a new **On Xbox** section showing what the game supports, straight from Xbox: Optimized for Xbox Series X|S, 4K, up to 120 fps, HDR, ray tracing, Dolby Atmos, couch co-op and split screen, online multiplayer with player counts, cross-platform play, Play Anywhere and cloud saves.
- For 120 fps games, a note explains that Remote Play streams at up to 60 fps while the console itself runs the game at full speed.

## 0.46.1 (2026-12-08)

- The accessibility audit now also covers the stream screen and all its panels, the on-screen controller and keyboard, search and What's new: no issues left on any of the 26 screens and states it checks.
- Red text and buttons (such as Disconnect) are a little brighter so they read clearly on dark panels.

## 0.46.0 (2026-12-08)

**Accessibility**
- Every main screen now passes an automated accessibility audit (axe-core) with no issues. Before, it found 53 problems across 15 screens.
- Easier to read: green "Active" and "On" badges, keyboard key labels, and text drawn in a game's own colour on its page (dark game colours are now lightened for text).
- Screen readers and voice control: game tiles, library items, captures and friends' games are announced by what they show, so "click Forza Horizon 5" works with voice control. Card headings are in the right order, and info icons are proper buttons.

## 0.45.0 (2026-12-08)

**Easy wins** (Profile)
- The locked achievements in your recent games that most players already have: the quickest Gamerscore you can pick up. At most two per game, so there's variety. Select one to open that game's page and its full achievement list.

## 0.44.0 (2026-12-08)

**Type with your controller**
- Press **A** on any search box to open an on-screen keyboard. Move with the D-pad and press A to type, **X** deletes, **Y** adds a space, and **B** (or Done) closes it. Results update as you type.
- Works everywhere you can type: search (Y), Library, Friends, achievements and Settings.

## 0.43.0 (2026-12-08)

**Opens instantly**
- The window now appears straight away (about a quarter of a second after launch here, instead of half a second; more after an update, when Windows checks the new files) with the app's logo while it gets ready. Before, nothing appeared until the graphics card had fully started.

## 0.42.0 (2026-12-08)

**Your Xbox colour**
- New in Settings › Display: **Accent colour**. Choose **My Xbox colour** and buttons, switches, sliders and highlights take the colour from your Xbox profile, like the console's own dashboard.
- Every Xbox profile colour is adjusted where needed so text stays easy to read (for example, the standard blue is darkened slightly so white text on buttons reaches the accessibility standard).
- Fixed an outdated hint: the statistics overlay cycles with F2.

## 0.41.0 (2026-12-08)

**Friend notifications**
- Get a Windows notification when a friend comes online or starts a game, so you know when to jump in. Select it to see that friend in the app.
- Choose Favorites (the default), All friends or Off in Settings › General.
- Never while you're streaming, and not while the app is in front (Home already shows who's online). Friends are checked every two minutes.

## 0.40.0 (2026-12-08)

**Recent unlocks** (Profile)
- A timeline of your newest achievements across your recent games, grouped by day, with the time you unlocked each one.
- How many achievements and how much Gamerscore you've earned this month.
- Profile's achievement sections now show instantly from the last visit and refresh in the background.

## 0.39.0 (2026-12-08)

**Faster start**
- The app used to ask Xbox's sign-in service for the same token five times at once every time it opened. It now asks once, and keeps the token (encrypted, like your sign-in) so the next start needn't ask at all.
- Your console now appears about 1.4 seconds after opening the app instead of about 4 seconds, and your games arrive sooner too (measured with a real account).
- If Xbox stops accepting a saved token (for example after a password change), the app gets a new one by itself instead of asking you to sign in again.

## 0.38.0 (2026-12-08)

**Mini player**
- Press **F3** (or the new toolbar button) while streaming to shrink the game into a small window that stays on top in the corner of your screen. Handy for waiting in a matchmaking queue, a long download or a cutscene while you do something else.
- Drag it by its top edge. Hover it for mute, disconnect and a button to go back. Double-click it or press F3 again to return to exactly the window you had before, including full screen.
- The stream keeps playing at full quality; notifications and overlays stay out of the small window.

## 0.37.1 (2026-12-08)

- Fixed the stream toolbar's game title and the in-stream Achievements panel, which 0.37.0's new Home and game-page designs had restyled by mistake.

## 0.37.0 (2026-12-08)

**Starts instantly**
- Your games, profile, friends and consoles appear immediately when the app opens, then refresh in the background. On this PC with a real account, the first game tile went from 4.9 seconds to 0.17 seconds.
- Screens no longer ask Xbox Live for the same thing several times at once.

**What's running on your Xbox**
- Home shows the game running on your console right now, with what you're doing in it (the game's own status line, such as the mission you're on), and the Play button becomes **Resume**.

**Achievement hunter** (on every game page)
- All of a game's achievements, with **Easiest next** (the locked ones most players already have), **Most Gamerscore**, **Recently unlocked** and **Rarest unlocked**, plus search.
- Rare and ultra-rare achievements are marked, and the side panel shows your four likeliest next unlocks.

**Friends page**
- Everyone on your friends list, with filters for online, playing and favourites, and search by gamertag or game.
- Select a friend to see their Gamerscore, when you became friends, their recent games, and your progress next to theirs in the games you both play. Select a game to open its page.
- "Last seen 1276d ago" now reads "Last seen 3y ago".

**Fixes**
- Game pages showed every Store screenshot twice.
- Rarity percentages look the same everywhere, and a rare achievement no longer reads "10%".

## 0.36.0 (2026-12-08)

**Profile numbers are now right** (checked game by game against Xbox Live)
- Achievements per game come from the Xbox achievements service. Before, most games showed 0 because Xbox's title list often leaves those numbers out (it showed "2 of 487"; the real figure is 396 achievements unlocked across your recent games). Xbox 360 games are included.
- Progress uses Gamerscore, like the Xbox app.
- **Rarest achievements** works: rarity is now requested from Xbox Live.
- **Play time on Xbox**: your real hours per game (for example Forza Horizon 5: 248 h). The time streamed with this app is now in its own clearly labelled section, so it isn't mistaken for your Xbox playtime.
- Achievement icons, friends' pictures and older games' art show correctly. The Xbox Live image service rejected the size the app asked for, so those pictures were broken.
- Game pages no longer show "9998" for games without a release date.

**On-screen controller**
- Fixed buttons jumping around when pressed. The D-pad's down button shared a name with the "pressed" state, so pressing anything moved it. All 13 buttons were checked: none move, and each press and release reaches the console.

## 0.35.0 (2026-12-08)

**On-screen controller fixes**
- With keyboard & mouse on, a click on the stream used to capture and hide the mouse, so you couldn't reach the on-screen controller. Now opening the controller frees the mouse, and clicks on the stream won't capture it until you close the controller.
- **Drag it anywhere** by the handle at the top, so it doesn't cover the game's own button hints. It remembers where you put it.
- Pressed buttons now light up clearly, and every press and release was checked arriving at a console.

**Library fixes**
- Games are recognised correctly. They could all appear under Apps (for example "Games 0"); now the Store's own classification is used too.
- Built-in apps like YouTube, Media Player and Movies & TV now show their pictures.
- The console's placeholder "played" date for apps you've never opened (the same date on every app) is no longer shown.

## 0.34.0 (2026-12-08)

**Feels like a console**
- **Gliding focus**: when you move around with a controller or the keyboard, one bright outline springs smoothly from item to item, like the Xbox dashboard, instead of jumping.
- **3D tilt**: game art, library tiles, the Home tiles, screenshots and captures lean gently toward your mouse with a soft light sheen.
- Both switch off with Reduce motion; tilt follows a mouse only, never touch or a controller.

## 0.33.0 (2026-12-08)

**Game Network Mode** (on by default; Settings › General or the stream's Stream settings panel)
- While you stream, Wi-Fi switches to Windows' **media streaming mode** and stops background network scanning, a common cause of regular lag spikes on Wi-Fi. Windows' power mode goes to **Best performance** and the app gets priority on your PC.
- Everything is put back the moment the stream ends. The Wi-Fi changes are undone by Windows itself as soon as the app lets go of them.

**Latency Lab**
- New **Latency** button in the stream toolbar: the total delay from your input to the picture (for example "≈ 41 ms") with a plain verdict, and where it goes: input and network, the console's encoding, the smoothing buffer, decoding and drawing on your PC, and your display. Measured live every second. Only the console's encoding time is an estimate (marked as such), because the console doesn't report it.

## 0.32.0 (2026-12-08)

**Your console's library**
- New **Library** tab: every game and app installed on your Xbox, with Store art, sizes and when you last played. Search, sort by recently played, name or size, switch between Games and Apps, and see how full the console is. Press Play on a game to start it from here.

**Game pages**
- Select a game (in Library, or any game except "Jump back in" on Home) to open its page: big Store artwork that slowly cycles through the game's screenshots, the description, developer and release date, a screenshot gallery, **your progress** with the achievements most likely to come next, **friends playing it right now**, and how long you've streamed it.
- Each page takes its colour from the game's art.

**Smooth transitions**
- The game's picture glides from the tile into the game page and back again. Reduce motion turns this off.

## 0.31.0 (2026-12-08)

**On-screen controller**
- New **On-screen controller** button in the stream toolbar: a clickable D-pad, A/B/X/Y, LB/RB, View, Menu and the Xbox button. Hold a button with the mouse (or your finger on a touch screen) to press it on the console, handy for game menus when you're playing with keyboard & mouse or without a controller.
- Buttons are always released when you let go, even if the pointer leaves the button or the window loses focus, so nothing gets stuck.

## 0.30.0 (2026-12-08)

**Move your whole setup to another PC**
- New **Settings › Other PCs**: **Export** saves everything to one `.axsetup` file (settings, streaming profiles, keyboard & mouse keys, per-game and per-network setups, and if you like your console pictures and play history). On the other PC, **Import** shows what the file contains before changing anything.
- Your sign-in is never put in the file: sign in on each PC with your Microsoft account. Each PC keeps its own graphics card choice, audio devices and overlay position, and profiles you made there are kept.
- Also in search: type "export" or "import".

## 0.29.0 (2026-12-08)

**Connection advisor**
- After each session, Home tells you in plain words how it went and what would make it better, for example "Most of this session came through at 720p" or "Wi-Fi delivered the stream unevenly", with a one-click fix when there is one (like switching to the 1080p HQ or Long Distance profile).

**A profile for each network**
- In Network › This PC, choose a **Profile on this network**. Whenever this PC is on that Wi-Fi (or wired), streams start with that profile, for example Competitive at home and Long Distance when you're away. Your Wi-Fi name is never stored, only a private fingerprint of it.

**Controller battery**
- Wireless Xbox controllers show their battery level in the top bar, and you get one heads-up when a battery runs low.

**Fixes**
- The selected tab in the top bar was invisible after leaving a full-screen stream.

## 0.28.0 (2026-12-08)

**Your profile and stats** (select your picture in the top bar)
- Your gamerpic and **Gamerscore**, with how many achievements and completed games you have across your recent games.
- **Closest to 100%**: the games you're nearest to completing, with progress rings. Select one to play it.
- **Rarest achievements**: your rarest unlocks and the share of players who have them.
- **Play stats**: time played, this week, how much of it was in 1080p, your typical latency and stability, a 14-day chart and your most played games.
- **Completion** for every recent game with achievements.

## 0.27.0 (2026-12-08)

**Themed by your game**
- Home now takes on the game you last played, like the Xbox dashboard: its art becomes a slow, softly blurred **moving background**, and its colour tints the interface (progress bars, the glow under your console, achievement bars).
- The colour is chosen to stay readable on the dark interface. The green Play buttons stay Xbox green.
- Turn it off in Settings › Display › Theme from your game. The motion stops with Reduce motion.

## 0.26.0 (2026-12-08)

**Game-specific setups**
- In the stream's **Stream settings** panel, turn on **Remember for <game>**: the profile and keyboard layout you're using are saved for that game. Next time it starts they switch in automatically, and your usual setup comes back when you leave the game.

**Live quality badge**
- The stream toolbar shows what you're actually receiving, like **1080p · 60**. If the console drops to a lower resolution the badge turns amber and explains why when you hover it.

**Less distraction while playing**
- Moving the mouse no longer pops up the toolbar; move to the bottom edge to bring it up. The cursor hides itself after a moment.
- The "click to play with mouse & keyboard" prompt shrinks to a small pill after a few seconds.
- The keyboard & mouse quick-start card appears only for your first few streams (and never again once you close it). F1 still shows every key.

## 0.25.0 (2026-12-08)

- **Your GPU choice now really applies.** On laptops with two GPUs, Windows decides which one an app uses, so the "High performance" setting was being ignored and streams ran on the integrated GPU. The app now sets the Windows graphics preference for itself. Restart the app once after updating (Settings › Graphics shows a Restart button when it's needed).
- **Back on the Xbox Home screen**, the stream toolbar stops showing the last game, and new screenshots and clips are no longer named after it.
- Fewer requests to Xbox Live while streaming: titles it doesn't know are looked up only once.

## 0.24.0 (2026-12-08)

- **Quick settings in search**: type "night", "record" or "sounds" in Ctrl+K (or press Y on a controller) to turn Night mode, Record that or navigation sounds on and off, and reset the interface size, without opening Settings.
- What's new no longer appears after installing an older version.

## 0.23.0 (2026-12-08)

- **Live console status**: Home and Consoles quietly refresh every 45 seconds while you're looking at them, so a console that just went to sleep or turned on shows up correctly without pressing Refresh. Nothing is polled during a stream or while the app is minimised.

## 0.22.0 (2026-12-08)

- **What's new covers every update you skipped**: if you update across several versions at once, the note after updating lists each of them (newest first) instead of only the latest.

## 0.21.0 (2026-12-08)

- **Smoother input tester and overlay**: the controller diagram and the statistics overlay now update their existing elements instead of rebuilding them on every frame or second, which saves work while you test a controller or stream with the overlay on.

## 0.20.0 (2026-12-08)

- **Fixed:** the round-trip and jitter-buffer graphs in the Engineering overlay stayed empty; they now draw live.
- The first-time keyboard & mouse cheat sheet moved to the top-right so it no longer covers the statistics overlay.

## 0.19.0 (2026-12-08)

- **Fixed:** the stream toolbar lost keyboard and controller focus about once a second, so Tab and the controller menu could not move through its buttons. Focus now stays put.
- **Quieter streams:** the Adaptive Engine adjusts silently. Its notes appear only when the statistics overlay is set to Detailed or Engineering, and they replace each other instead of piling up. Problems that need you (a resolution recommendation, no video) still show.
- The controller menu's button hints sit in the top-right corner, clear of the toolbar at any window size.

## 0.18.0 (2026-12-08)

- During a stream, **notifications appear at the top** so they never cover the stream controls.
- The statistics overlay shows the video profile (for example "H264 Main") without a level, because the level it showed was what this PC accepts, not what the console sends.
- Game tiles in the Switch game panel all line up, even for games without artwork.

## 0.17.0 (2026-12-08)

- **Screenshots feel like the console**: a quick flash and a thumbnail card in the corner (with the game's name) instead of a text notification.

## 0.16.0 (2026-12-08)

- **Clearer reconnecting**: instead of technical codes, the screen says what happened ("Connection lost", "Couldn't reach your console") and shows the attempt, for example "attempt 2 of 5".
- The **error screen** now sits on your console's photo with a frosted card, matching the connecting screen.

## 0.15.0 (2026-12-08)

**Important fix**
- **Streams in full screen could show a blank screen.** Since the 0.4 redesign, when a stream entered full screen (the default) the picture area collapsed to zero height, so the connecting screen and the video were invisible. Fixed; please update.

**New**
- Starting a game from Recently played or search now shows **that game's art** on the connecting screen, with the game's name and the console it's starting on.

## 0.14.0 (2026-12-08)

**Record that**
- Missed the moment? Turn on **Record that** in Settings › General and the app keeps the last 30 to 60 seconds of your stream ready. Press **F6** (or the Save button in the stream toolbar, which shows how many seconds are ready) to save it to Captures, named after the game.
- It is off by default because it keeps your GPU's video encoder busy while you play.

## 0.13.0 (2026-12-08)

- **Captures are organised by game.** New screenshots and clips are named after the game you were playing (for example `Forza Horizon 5 2026-12-08 14-03-22.png`), and the Captures page has a chip for each game so you can filter to one.
- Capture file names now use your local time instead of UTC.

## 0.12.0 (2026-12-08)

- **Night mode** for audio (stream Audio panel or Settings › Audio): evens out loud and quiet sounds, so explosions are quieter and voices clearer. Good for late nights and laptop speakers.
- **Easier to read**: secondary text is brighter and now meets the WCAG AA contrast minimum on every surface.
- Screen readers announce game tiles by name, last played time and achievement progress.

## 0.11.0 (2026-12-08)

- **Restart to update**: when an update has downloaded, a button in the top bar (and in search) installs it right away instead of waiting for the next launch.
- Home shows **how much you played this week** and your most played game.
- The Home hero photo slowly drifts, like the console's dynamic backgrounds (off with Reduce motion).

## 0.10.0 (2026-12-08)

- **Jump back in**: your most recent game gets a wide featured tile at the start of Recently played.
- **Copy screenshots** to the clipboard from the Captures viewer (Copy button or Ctrl+C) and paste them straight into chats.
- **Shortcuts sheet**: press **?** (or search "shortcuts") to see every keyboard and controller shortcut in one place.
- **F11** now toggles full screen everywhere, not only while streaming (needed if you open the app in full screen).

## 0.9.0 (2026-12-08)

**Achievements**
- New **Achievements** button in the stream toolbar for the game you're playing: progress and Gamerscore, then **Up next** (the most commonly earned locked achievements first, so the likely next ones are at the top) and **Unlocked** (newest first). Secret achievements stay secret.
- **Recently played** tiles show your achievement progress for each game.

**Couch play**
- **Hold LB + RB + View** during a stream to open the stream menu with your controller. The D-pad moves, A selects, B goes back, and the game receives no input while the menu is open (the button that closes it never reaches the game).
- Navigation sounds stay silent during a stream.

## 0.8.0 (2026-12-08)

**Friends**
- A **Friends** row on Home shows who is online and what they are playing, players first, favourites starred. It refreshes every minute. Friend details are only displayed; they are never logged or saved.

**Faster to play**
- Search (Ctrl+K, or Y on a controller) now lists your **recent games**: type a name and press Enter to open it on your Xbox and start streaming.
- **Taskbar jump list**: right-click the app's taskbar icon for "Play on <your console>" and Captures, even when the app is closed.

## 0.7.0 (2026-12-08)

**Open games from the app**
- Selecting a game in **Recently played** now asks your Xbox to open it while the stream connects (the console needs to be on, with Remote features enabled).
- New **Switch game** button in the stream toolbar: pick another recent game and your Xbox opens it without leaving the stream.

**Made for the couch**
- **Controller button hints** appear at the bottom of the screen whenever you use a controller: A Select, B Back, Y Search, LB/RB Switch tab, right stick Scroll.
- **Y** opens search, the **right stick** scrolls, and each new page starts with its first item selected.
- Soft **navigation sounds** when moving with a controller (Settings › Accessibility; never during a stream).
- **Open the app in full screen** option for TV setups (Settings › Display).

**Comfort**
- **Text and interface size** from 90% to 140% (Settings › Accessibility), or Ctrl + plus / minus anywhere; Ctrl + 0 resets. Streams always play at 100%.
- The window remembers its size, position and maximized state.

**Fixes**
- LB/RB no longer skip a tab when a page changes while the button is held.
- The Caps Lock key on the keyboard map no longer shows a stray dot.
- Pages always open scrolled to the top; the top bar no longer wraps at larger text sizes.

## 0.6.0 (2026-12-08)

**Your games**
- **Recently played** on Home: the games you last played on Xbox, with box art. Select one to connect to your console, then open the game from Home on the Xbox.
- While you play, the top bar shows **what you're playing**, and the game name is saved with the session.

**Captures**
- **Record clips** with F7 (or the Record button). Clips are saved as MP4 with game audio to Videos › Arnav Xbox Streaming.
- Screenshots (F8) now go to Pictures › Arnav Xbox Streaming.
- A new **Captures** page shows every screenshot and clip: filter, view full size, play clips, show in folder or move to the Recycle Bin.

## 0.5.0 (2026-12-08)

**Finishing the redesign**
- **Consoles** now shows each Xbox as a large card with its picture, status, storage and actions.
- A cinematic **connecting screen**: your console fills the screen while a segmented progress bar shows each step.
- **Onboarding** sits on your console photo with a frosted panel; **Settings** uses pill navigation.
- Toasts are compact and centred at the bottom; dialogs and pages animate in smoothly.

**New**
- **Ctrl+K command palette**: type to play on a console, wake it, switch profile, change the overlay or keyboard mode, jump to any page or setting, check for updates or export a report.
- **Session summary**: when you finish playing, Home shows how it went (time played, round trip, picture received, stability) with Play again.
- **What's new**: after each update, a short note like this one.
- A sliding tab indicator, staggered tile entrances and shimmering placeholders while loading. All motion turns off with Settings › Accessibility › Reduce motion.

## 0.4.0 (2026-12-08)

**New name: Arnav Xbox Streaming.** Sign-in, settings, history and brand images carry over automatically (the data folder keeps its original name). The app is independent and not affiliated with Microsoft.

**Redesigned interface**
- Console-style look: neutral black canvas, a single top bar with pill tabs, full-bleed product photography on Home, image tiles, bold type, and a white focus outline for keyboard and controller navigation.
- Much less clutter: no icon beside every heading, fewer boxes and helper text, one green for the main action.

**Keyboard & mouse made easy**
- New **Keyboard & mouse** page: a visual keyboard showing what every key does, the mouse map, and a practice area with a live controller diagram.
- Three layouts: **On foot**, **Driving** (W accelerates, S brakes, Space handbrake; made for games like GTA) and **Menus**. Switch while playing with **Caps Lock**; a small on-screen chip shows the current layout.
- A quick-start card appears when you begin playing with keyboard & mouse; F1 still shows every key.

## 0.3.1 (2026-12-08)

**Toward 1080p streams**
- Second real-console report: both the 1080p and 1080p HQ tiers decoded at 1280×720 (about 6 Mb/s) while the console reported a 1920×1080 stream. NEXUS now advertises **H.264 level 4.2** (1080p60) for receiving instead of Chromium's default level 3.1, which limits a sender to 720p. This is permitted by `level-asymmetry-allowed` (RFC 6184). If Chromium or the console refuses the offer, NEXUS retries automatically with the stock offer. Toggle: Settings › Advanced.
- Each session now records the offered H.264 levels and the console's answer, so the next diagnostic report shows whether the change took effect.

**Brand images**
- Brand images you are licensed to use can live in `%APPDATA%/NEXUS/brand` (Settings › Display › Custom console and brand images › Open folder). Files there are served through a locked-down internal protocol, survive updates and never enter the repository. The bundled slot folder `src/renderer/public/brand/` is git-ignored.
- Console images now size correctly inside cards; the hero backdrop is dimmed and blurred so it doesn't compete with the console image.

## 0.3.0 (2026-12-08)

**Play without a controller: full keyboard & mouse support**
- New **Auto** mode (default): keyboard & mouse switch on whenever no controller is connected, and pause when one is plugged in. **Always on** merges both; **Off** disables it.
- Rebuilt mouse look: raw high-rate mouse input (`pointerrawupdate`, unaccelerated when Windows allows), motion accumulated between polls so nothing is lost, velocity smoothing, response curve and an anti-deadzone so slow aiming registers past games' stick deadzones. Sensitivity, vertical ratio, invert Y, curve and smoothing are adjustable.
- All mouse buttons, both side buttons and the wheel are remappable (wheel ticks become short button presses).
- New default key layout following PC conventions (WASD, Space/Enter = A, Ctrl/C/Backspace = B, E/R = X, F = Y, Q/G = bumpers, Shift = sprint, V = melee, Alt = walk, 1–4 = D-pad, Tab/M = View, P = Menu); several keys can drive one control; Ctrl and Alt work as game keys.
- In-stream "Click to play with mouse & keyboard" prompt, Esc releases the mouse, **F1** shows a key guide generated from your bindings.
- Test area in Settings › Controller: capture the mouse and watch the live controller diagram respond.

**Changed shortcuts** (so they never collide with game keys): F1 key guide, F2 statistics, F8 screenshot, F9 mute, F10 keyframe, F11 fullscreen, **Ctrl+Alt+Q** disconnect.

**Fixes**
- Removed the default application menu, whose hidden shortcuts (Ctrl+W close, Ctrl+R reload) could fire while holding Ctrl to crouch.
- The toolbar no longer pops up from mouse-look movement while the mouse is captured.
- Release workflow creates one release per version (no more duplicates).

Settings from earlier versions are migrated automatically (keyboard & mouse "on" stays on; sensitivity is kept).

## 0.2.0 (2026-12-08)

First release after a real-console test (sign-in, console discovery and a LAN session with an Xbox Series X all worked).

**Fixes from the first real session**
- Sign-in is now remembered between launches. Credentials were read before Windows DPAPI was ready, so the saved sign-in was ignored at startup.
- Keyboard & mouse: mouse capture (pointer lock) was blocked by the permission policy; it is now allowed and uses raw, unaccelerated mouse input where Windows supports it.
- Touch-layout messages from the console are ignored silently instead of being logged.
- Diagnostic reports now also mask console IDs and Wi-Fi network names.

**Visuals**
- Redesigned Home: full-width console hero, live status, request chips, stats strip (last session, round trip, resolution received, stability) and recent sessions with RTT sparklines.
- Console cards with large visuals, storage bars and status badges; grouped sidebar with a one-click console status card.
- Connecting screen with the console visual and pulse animation (respects reduced motion).
- Live interactive controller diagram in the input tester and onboarding.
- New original console illustrations, ambient lighting and refined card surfaces.
- Brand-asset slots: licensed official product images and logos can be dropped into `src/renderer/public/brand/` (see docs/BRAND_ASSETS.md); original artwork is used otherwise.

**Diagnostics**
- Sessions now record the requested resolution tier, every resolution actually received (with time spent at each) and the size reported by the console. Network Lab explains when the console sent less than requested.

## 0.1.0 (2026-12-08)

First public release.

**Streaming**
- Xbox Remote Play (xHome) over LAN and internet: WebRTC video (hardware-decoded H.264), stereo Opus audio, controller input with rumble, console message dialogs.
- Automatic reconnection with backoff; neutral input on any interruption; sleep/resume handling; keyframe recovery.
- Four tuned profiles (Competitive, Balanced, Cinematic, Long Distance) plus custom profiles with import/export.
- NEXUS Adaptive: jitter-buffer control, keyframe recovery and GPU-load management with explanations.

**Image**
- WebGPU enhancement: FSR 1 (EASU + RCAS), CAS, Lanczos, debanding, artifact reduction, colour controls, output up to 4K, before/after split, measured GPU cost. Full chain costs 0.36 ms at 1080p and 1.76 ms at 4K on an RTX 4060 Laptop GPU.

**Tools**
- Performance overlay (Minimal / Detailed / Engineering), Network Lab, input tester, controller remapping, keyboard & mouse mapping, diagnostics export with redaction.

**App**
- Microsoft sign-in (browser or device code), DPAPI-encrypted credentials, console power controls, onboarding, searchable settings, controller-navigable UI, auto-update from GitHub Releases.

**Known limitations**: not yet verified against a real console; unsigned build. See KNOWN_LIMITATIONS.md.
