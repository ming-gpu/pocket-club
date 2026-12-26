# Pocket Club

Play eight-ball pool against a bot on your phone, tablet or computer. Adjust the bot’s accuracy and preview shots before you take them.

## Run locally

Run `python3 preview.py` and visit [the local preview](http://127.0.0.1:8193/). The game needs no build step. It loads its fonts from the `fonts` directory.

To test on a phone or tablet on the same Wi-Fi network, run `python3 preview.py <local IPv4 address>` on your computer. Open the printed address in the mobile browser.

## Controls

Drag around the white ball to rotate the cue. Release to keep the chosen angle. Tap the left or right arrow to turn the cue by 0.1°. Hold an arrow to keep turning. Pull the gold handle down and release to shoot. Slide back up before releasing to cancel. Each new game shuffles the reds and blues within the triangle. Each player has a 50% chance to break. The tip matches the opening player’s color, the 8 stays in the center and the back corners have opposite colors. The cue ball starts in the same spot every time.

You play red. Hit a red ball first and sink one to continue. Clear the seven reds before shooting the 8. After a foul, the other player can drag the white ball to an open spot. The white ball glows when placement is available.

## Shot preview

Open the gear menu, turn on **Shot preview** and tap **Done**. The browser remembers the setting. The white line shows the cue ball's path and gold dashes show the path of the first ball it hits. Circles mark the stopping positions or pockets. The preview includes cushion rebounds. It ignores all ball collisions after the first contact, so a crowded table can change the outcome.

The preview uses 50% power until you pull the handle. Watch the percentage under You as you pull. Release to shoot at that power or slide back up to cancel.

## Bot accuracy

Current release: **1.1.11**. The version appears discreetly at the bottom-center edge of the screen, away from the table and controls.

## Audio

Sound starts off every time the game is opened or reloaded. Tap the speaker button to turn it on; the choice lasts for that page visit, including new games, until you mute it or reload. Each ball-to-ball and cushion collision plays the Mac Quack. Either player's pocketed balls play the duck-toy sound, and the puppy bark plays once at game end. The two duck clips are trimmed and stored as short mono WAVs. The browser decodes each effect once and plays collisions from memory without cutting off overlapping sounds. Tapping the speaker button to enable sound also unlocks audio and requests the `playback` audio session type where supported, allowing Web Audio to follow media volume and play through the iPhone silent switch; browsers without that API use normal Web Audio fallback. Shot sounds are synthesized. All clips are served from `sounds/`.

Tap the percentage under Bot to choose 80%, 95% or 100%. The default is 95%. The game saves the selection in this browser.

At 100%, the bot aims and executes its best shot exactly. At 80% and 95%, it still chooses the same best aim, but execution adds a small random angular jitter on every shot. The 80% setting uses a wider jitter range than 95%.

The bot compares shots using the same physics as the game. It considers the next cue ball position, shots off one or two cushions, and combinations in which one blue knocks another into a pocket. If it finds no legal pot, it tries to leave the player a difficult shot.

## Checks

Run `node --test tests/*.test.js` for the audio, physics, and bot checks. These cover 1,000 shuffled triangles, how far each ball moves on a strong break, rolling through rebounds, pocket geometry, fouls, and 240 open positions across six pockets and five cut angles. The fixed color order in `tests/fixture.js` provides a repeatable opening break for the tests.

Run `EXTENDED=1 node --test tests/bot.test.js` to measure the three accuracy settings on 2,400 positions from a different random seed. The test verifies a legal pot with a separate reference shot before including each position.

The browser tests require Playwright for Python, Playwright WebKit and Google Chrome. All five scripts open visible windows. Run one at a time.

- `python3 tests/aim.py` checks both arrows at six screen sizes, holding an arrow, releasing or cancelling the press, and drawing the cue over a red ball.
- `python3 tests/preview.py` checks the preview switch, power changes, cancellation, reloads and disabling the preview.
- `python3 tests/opening.py` checks both possible starters in WebKit and Chrome and verifies that the next player gets control after the break.
- `python3 tests/blocked.py` shows the bot playing a combination, a bank, and kicks off one and two cushions.
- `python3 tests/mobile.py` checks ten viewport sizes, accuracy selection, reloads, aiming, shot cancellation, new layouts and bot turns. WebKit uses pointer drags and touch taps. Chrome uses touch events for the drags and tests an interrupted touch.

## License

Pocket Club’s original code and documentation are licensed under [MITNC-1.0](LICENSE) (MIT + NO CLAUDE), a source-available license distinct from standard MIT. Bundled audio is not covered by this license. The Barlow and Lobster fonts retain their own [Barlow](fonts/barlow-LICENSE.txt) and [Lobster](fonts/lobster-LICENSE.txt) licenses.
