# Sounding Future 3D Audio Space | multichannel

A desktop app for Windows that plays the multichannel works of
[Sounding Future AudioSpace](https://audiospace.soundingfuture.com) on your own speakers:
Ambisonics, quad, octo, 5.1 and more, adapted to the speakers you have.

The app is a window on the AudioSpace website. It adds one thing a browser cannot do: it sends
sound to every output of your audio interface. Everything else (catalogue, sign-in, player,
speaker setup) comes from the website.

**Status:** closed test. Multichannel playback is available to invited testers only.

## Requirements

- Windows 10 or 11, 64 bit
- An audio interface with an ASIO driver (most interfaces for music production have one)
- An AudioSpace account that is enabled for multichannel

## What the app does on your computer

- Opens https://audiospace.soundingfuture.com and the Sounding Future sign-in; every other link
  opens in your normal browser.
- Gives the website the audio output and nothing else: no files, no camera, no microphone.
- Keeps your sign-in and your speaker setup on this computer. Music is never stored.

## Development

```powershell
npm ci
npm start
npm start -- --site=http://localhost:3001   # another AudioSpace, e.g. a local one
npm run dist                                # Windows installer in dist/
```

`src/main.mjs` is the window, `src/preload.cjs` the bridge the website sees (`window.sfAudio`),
`src/audio/` the audio output, a process of its own built on
[audify](https://github.com/almoghamdani/audify) and RtAudio.

## Licence

GPL-3.0-only, see [LICENSE](LICENSE). Copyright (C) 2026 Sounding Future.

ASIO is a trademark and software of Steinberg Media Technologies GmbH. This app uses ASIO under
its GPLv3 licence.
