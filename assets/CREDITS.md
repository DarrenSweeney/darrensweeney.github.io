# Third-party assets

## assets/icons/ and assets/audio/

PlayStation 3 XMB icons and sound effects, taken from
**JMRDev0/XMB-PS3-Icons-Sounds-Pack** — https://github.com/JMRDev0/XMB-PS3-Icons-Sounds-Pack
(that repository is MIT licensed).

The underlying icon shapes and sound effects originate from Sony's PlayStation 3
system software. They are used here for a non-commercial personal homepage that
pastiches the XMB; Sony retains whatever rights it holds in them.

Mapping from the pack to this site:

| this site                  | pack file                  |
| -------------------------- | -------------------------- |
| `icons/cat-games.png`      | `png/default.png`          |
| `icons/cat-photo.png`      | `png/images.png`           |
| `icons/cat-music.png`      | `png/music.png`            |
| `icons/cat-projects.png`   | `png/folder.png`           |
| `icons/cat-about.png`      | `png/menu_user.png`        |
| `icons/cat-settings.png`   | `png/settings.png`         |
| `icons/i-disc.png`         | `png/disc.png`             |
| `icons/i-link.png`         | `png/menu_updater.png`     |
| `icons/i-sound.png`        | `png/menu_volume_max.png`  |
| `icons/i-palette.png`      | `png/menu_brightness.png`  |
| `icons/i-info.png`         | `png/core-infos.png`       |
| `icons/i-trophy.png`       | `png/menu_achievements.png`|
| `audio/cursor.*`           | `oggs/up.ogg` (identical to `down.ogg`) |
| `audio/ok.*`               | `oggs/ok.ogg`              |
| `audio/cancel.*`           | `oggs/cancel.ogg`          |
| `audio/notice.*`           | `oggs/notice.ogg`          |
| `audio/unlock.*`           | `oggs/unlock.ogg`          |

The two 49 ms clicks ship as WAV (tiny, and no AAC encoder-delay silence in
front of them); the longer cues ship as Ogg Vorbis with an AAC/m4a twin for
Safari. `xmb.js` picks the format at runtime and falls back to its synthesised
tones if neither decodes.

Not shipped from the pack: `oggs/bgm.ogg` (2 min XMB background music, 1.8 MB),
`oggs/launch.ogg` (10 s game-launch sting) and `Icons/systematic/font.ttf`.

## assets/js/vendor/ps3xmbwave/

WebGL2 XMB wave, vendored from linkev/PlayStation-3-XMB (MIT). See its LICENSE.
