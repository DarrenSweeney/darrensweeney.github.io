/* ============================================================================
   darrensweeney.net — XMB menu content
   ----------------------------------------------------------------------------
   This is the ONLY file you need to edit to change what the menu shows.
   Columns run left → right. Each item has an `action`:

     { type:"link",   href:"…", newTab:true }         open a URL (newTab → new tab)
     { type:"panel",  panel:"info"|"about"|"sysinfo" } open the right-hand panel
     { type:"photo",  src:"…", alt:"…" }               open the fullscreen photo viewer
     { type:"toggle", setting:"sound" }                flip a boolean setting
     { type:"select", setting:"bgMonth", options:[…] } pick from a list

   Optional item fields: `subtitle` (string or function(state) → string),
   `icon` (a PS3 XMB glyph in assets/icons — the file name without `.png`;
   cat-games, cat-photo, cat-music, cat-projects, cat-about, cat-settings,
   i-disc, i-folder, i-gamepad, i-info, i-link, i-palette, i-photo, i-sound,
   i-trophy, i-user), `thumb` / `avatar` (image URL used instead of the icon),
   `placeholder:true` (shows a TODO tag), `badge` (live status JSON, see
   Projects), `info` / `about` (panel content).
   ========================================================================== */

window.XMB_MONTHS = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

window.XMB_MENU = {
  version: "1.2.0",
  built: "2026-08-29",
  defaultColumn: "projects",
  repo: "https://github.com/DarrenSweeney/darrensweeney.github.io",

  columns: [

    /* ---------------------------------------------------------------- Games */
    {
      id: "games", label: "Games", icon: "cat-games",
      preview: "info",   // show the info panel automatically for the selected game
      items: [
        {
          id: "ape-escape", title: "Ape Escape", subtitle: "PlayStation · 1999", icon: "i-disc",
          action: { type: "panel", panel: "info" },
          info: {
            heading: "Ape Escape",
            meta: [["Platform", "PlayStation"], ["Released", "1999"], ["Status", "Playing"]],
            body: [
              "Sony's 1999 platformer, and the first game that made the DualShock's twin analog sticks mandatory. You chase monkeys through time with gadgets you aim and swing on the right stick.",
              "It's also the game I'm decompiling. See the Projects column."
            ]
          }
        },
        {
          id: "placeholder-game-1", title: "Placeholder game", subtitle: "TODO · replace in menu.js",
          icon: "i-disc", placeholder: true,
          action: { type: "panel", panel: "info" },
          info: { heading: "Placeholder game", meta: [["Platform", "TODO"], ["Status", "TODO"]],
                  body: ["Replace me in assets/js/menu.js — title, subtitle, meta rows and this blurb."] }
        },
        {
          id: "placeholder-game-2", title: "Placeholder game", subtitle: "TODO · replace in menu.js",
          icon: "i-disc", placeholder: true,
          action: { type: "panel", panel: "info" },
          info: { heading: "Placeholder game", meta: [["Platform", "TODO"], ["Status", "TODO"]],
                  body: ["Replace me in assets/js/menu.js — or delete this entry."] }
        }
      ]
    },

    /* ---------------------------------------------------------------- Photo */
    {
      id: "photo", label: "Photo", icon: "cat-photo",
      items: [
        { id: "photo-01", title: "Dusk", subtitle: "Placeholder · assets/photos/placeholder-01.svg",
          thumb: "assets/photos/placeholder-01.svg", placeholder: true,
          action: { type: "photo", src: "assets/photos/placeholder-01.svg", alt: "Dusk — abstract gradient placeholder image" } },
        { id: "photo-02", title: "Ocean", subtitle: "Placeholder · assets/photos/placeholder-02.svg",
          thumb: "assets/photos/placeholder-02.svg", placeholder: true,
          action: { type: "photo", src: "assets/photos/placeholder-02.svg", alt: "Ocean — abstract gradient placeholder image" } },
        { id: "photo-03", title: "Forest", subtitle: "Placeholder · assets/photos/placeholder-03.svg",
          thumb: "assets/photos/placeholder-03.svg", placeholder: true,
          action: { type: "photo", src: "assets/photos/placeholder-03.svg", alt: "Forest — abstract gradient placeholder image" } }
      ]
    },

    /* ---------------------------------------------------------------- Music */
    {
      id: "music", label: "Music", icon: "cat-music",
      items: [
        { id: "spotify",    title: "Spotify",    subtitle: "TODO: real URL", icon: "i-link", placeholder: true,
          action: { type: "link", href: "https://open.spotify.com/", newTab: true } },
        { id: "soundcloud", title: "SoundCloud", subtitle: "TODO: real URL", icon: "i-link", placeholder: true,
          action: { type: "link", href: "https://soundcloud.com/", newTab: true } },
        { id: "youtube",    title: "YouTube",    subtitle: "TODO: real URL", icon: "i-link", placeholder: true,
          action: { type: "link", href: "https://www.youtube.com/", newTab: true } },
        { id: "bandcamp",   title: "Bandcamp",   subtitle: "TODO: real URL", icon: "i-link", placeholder: true,
          action: { type: "link", href: "https://bandcamp.com/", newTab: true } }
      ]
    },

    /* ------------------------------------------------------------- Projects */
    {
      id: "projects", label: "Projects", icon: "cat-projects",
      items: [
        {
          id: "apescape", title: "Ape Escape (PS1) decompilation", subtitle: "Live progress dashboard",
          icon: "i-folder",
          action: { type: "link", href: "./apescape/" },
          // Written by the decomp pipeline on every publish; replaces the subtitle when present.
          badge: { url: "./apescape/status.json", refreshMs: 90000 }
        }
      ]
    },

    /* ------------------------------------------------------------- About Me */
    {
      id: "about", label: "About Me", icon: "cat-about",
      items: [
        {
          id: "me", title: "Darren Sweeney", subtitle: "Software engineer", avatar: "assets/avatar.svg",
          action: { type: "panel", panel: "about" },
          about: {
            body: [
              "TODO bio — a couple of sentences about who you are and what you work on.",
              "TODO — what this site is for, and what people should look at first."
            ],
            links: [["GitHub", "https://github.com/DarrenSweeney"]]
          }
        }
      ]
    },

    /* ------------------------------------------------------------- Settings */
    {
      id: "settings", label: "Settings", icon: "cat-settings",
      items: [
        { id: "sound", title: "Sound", icon: "i-sound",
          subtitle: function (state) { return state.settings.sound ? "On" : "Off"; },
          action: { type: "toggle", setting: "sound" } },
        { id: "bg", title: "Background Colour", icon: "i-palette",
          subtitle: function (state) {
            var m = state.settings.bgMonth;
            return m === "auto" ? "Auto (by month)" : window.XMB_MONTHS[m - 1];
          },
          action: { type: "select", setting: "bgMonth",
                    options: [{ value: "auto", label: "Auto (by month)" }].concat(
                      window.XMB_MONTHS.map(function (name, i) { return { value: i + 1, label: name }; })) } },
        { id: "sysinfo", title: "System Information", subtitle: "About this site", icon: "i-info",
          action: { type: "panel", panel: "sysinfo" } }
      ]
    }
  ]
};
