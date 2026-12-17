# Third-party software

Sounding Future 3D Audio Space | multichannel is licensed under GPL-3.0-only (see LICENSE).
It includes the following software. Their licence texts are in the folder `licenses` of this repository and of the installed app (`resources/app.asar`); Electron and Chromium bring theirs next to the app (`LICENSE.electron.txt`, `LICENSES.chromium.html`).

| Software | Version | Licence | Source |
| --- | --- | --- | --- |
| Electron (with Chromium and Node.js) | 45.7.0 | MIT; Chromium licences in `LICENSES.chromium.html` next to the app | https://github.com/electron/electron |
| audify | 1.10.1 | MIT | https://github.com/almoghamdani/audify |
| RtAudio (inside audify) | as shipped with audify 1.10.1 | RtAudio licence (MIT style), Copyright (c) 2001-2023 Gary P. Scavone | https://github.com/thestk/rtaudio |
| Opus (inside audify) | as shipped with audify 1.10.1 | BSD 3-Clause, Copyright 2001-2023 Xiph.Org and others | https://opus-codec.org |
| ASIO SDK (inside RtAudio) | ASIO 2 interface | GPL-3.0, Steinberg Media Technologies GmbH | https://www.steinberg.net/developers/ |
| bindings | 1.5.0 | MIT | https://github.com/TooTallNate/node-bindings |
| file-uri-to-path | 1.0.0 | MIT | https://github.com/TooTallNate/file-uri-to-path |

ASIO is a trademark and software of Steinberg Media Technologies GmbH. This app uses the ASIO SDK
under its GPLv3 licence.
