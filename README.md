# 管城市 (Expo)

Mobile port of [hong_chiao](https://github.com/hpware/hong_chiao). The web app runs a Next.js server
that proxies the school's YB2K portal. This app scrapes the portal **directly from the phone**
instead, so you don't need a server, Docker or `.env`. The app connects to 臺北城市科技大學 (TPCU). Sign in with your student ID and portal password.

## Run

```bash
pnpm install
pnpm exec expo run:ios       # or pnpm exec expo run:android
```

Use a native build for the full app. The [iOS schedule widget](https://docs.expo.dev/versions/v58.0.0/sdk/widgets/) requires a development build for local testing.

## Native UI

The UI is built from platform components, not a copy of the web design. On iOS, screens are SwiftUI
`Form`s (via `@expo/ui/swift-ui`) with SF Symbols, native tabs, large titles, menus and alerts. On
Android, the same screens render with Jetpack Compose / Material 3 (via `@expo/ui`'s universal
components). Both implementations live in `src/components/native(.ios).tsx` behind one API.

## Captcha auto-fill

The login captcha is read on the device (`src/lib/captcha-ocr.ts`). The portal draws five digits at
fixed positions, so the reader keeps only the tinted digit pixels and matches each glyph against
templates (`captcha-templates.ts`) built from captchas the portal confirmed. It read 20 of 20 unseen
captchas correctly in testing. If the portal still rejects a code, the login screen fetches a new
captcha and retries automatically (up to 3 times). Wrong passwords are never retried: the portal (sw)
limits failed logins, so each password is sent to it only once.

## Features ported

| Web route | App screen |
| --- | --- |
| `/auth/login` | `login` (student ID, auto-filled captcha, login) |
| `/` | 首頁 tab: profile, quick access, 缺曠/操行, leave days, 公布欄 |
| `/tuition` | 學費 screen: per-semester amounts, 繳費 / 繳費證明 |
| `/tuition/bill`, `/tuition/bill-balance` | `bill` (`?kind=balance`, `?year=&semester=`) PDF preview + share |
| `/tuition/proof-of-payment/[id]` | `proof` |
| `/tuition/discount` | `discount` |
| `/credit-application`, `/apply/[id]` | 獎學金 tab, `scholarship/[id]`, `scholarship/document` |
| `/settings` (password) + sidebar theme toggle | 設定 tab (theme, logout), `change-password` |
| `/platform/about` | `about` |
| sidebar session renew (10 min) | `SessionKeepAlive` in `src/providers/session.tsx` |

| — (from [Agora-AI](https://github.com/alaner652/Agora-AI)) | 學業 tab: today's classes, `schedule`, `grades`, `absence`, `leaves`, `leave-new` |

The mobile app also includes 獎懲. It does not include the AI sidebar or chat settings.

## Legacy system (舊系統)

TPCU still serves 課表, 成績, 缺曠 and 請假 from its old system at `https://siw.tpcu.edu.tw/tsint`.
`src/lib/old/*` ports the Agora-AI backend's client and parsers to run on the phone:

- The portal and siw use the same student ID but may have different passwords. The app uses SecureStore to remember credentials for sign-in and renewal. Explicit sign-out clears the saved credentials.
- The parsers are pure functions (`parsers.ts`) and were checked against real pages.
- Leave applications mirror the website's own `go_save()` form (single-day or multi-day requests, multipart upload,
  required attachment for 公假). Fixes over Agora: the form is opened by POST (a GET ignores the
  date), class periods are read from the form's `h_` inputs, leave types and 公假 reasons come
  from the form, and the login check avoids a GET that stalls and drops the session.
- 課表, 成績, 缺曠, 獎懲 and 請假 use native screens. Selected school services, including course enrollment, open in an in-app browser that shares the siw session.
- On Android the legacy server's incomplete TLS certificate chain may be rejected (iOS fetches the
  missing intermediate itself).

## Scholarship applications

`src/lib/api/scholarship.ts` mirrors the portal's YSK11SDetail page: upload each document
(`UploadFile/UploadedFile`, 3 MB max), save a draft and send it (`YSK11_Save`). The web app never
had this; the protocol was read from the portal's own page script.

## Campus network

When a school service is unreachable, the app checks the device address and, when needed, the school speed test and Cloudflare trace. This helps explain when off-campus access may be unavailable.

## Layout

- `src/lib/http.ts`: replaces `chromeFetch`. The native HTTP stack keeps the cookies; redirects are followed by hand so the final URL is always known.
- `src/lib/api/*`: one-to-one ports of `components/px_items/*` and the tRPC procedure mappings.
- `src/components/native*.tsx`: the native form building blocks (rows, sections, fields, pickers).
- `src/providers/*`: session (auth gate + React Query) and the appearance setting.
- `src/app/*`: Expo Router screens.

## Building

```bash
node scripts/bump-version.js [version]   # bump the build number (and version) before each release build
pnpm exec expo prebuild                         # generates ios/ and android/ (gitignored)
```

### Publishing

`.github/workflows/release.yml` builds the APK and the IPA. To publish, bump the version, merge, then
push a tag that matches `expo.version`:

```bash
git tag v0.13.0 && git push origin v0.13.0
```

The APK is signed with the release key (`TPCU_KEYSTORE_BASE64` and `TPCU_KEYSTORE_PASSWORD` in the
`release` environment, which only `v*` tags can use). The IPA has no Apple signature: users sign it
themselves with AltStore, SideStore or a similar tool.

### Android release APK, locally

Android's package name is `tw.yhw.tpcumobile`, the one in the Android Developer Console. iOS keeps
`tw.yhw.hongchiao`.

```bash
export TPCU_KEYSTORE=~/keys/tpcu-release.jks
read -rs TPCU_KEYSTORE_PASSWORD && export TPCU_KEYSTORE_PASSWORD
pnpm exec expo prebuild --platform android --clean
(cd android && ./gradlew --no-daemon :app:assembleRelease -PreactNativeArchitectures=arm64-v8a,armeabi-v7a)
apksigner verify --print-certs android/app/build/outputs/apk/release/app-release.apk
```

Before publishing, check that the last command prints the release key's SHA-256:
`51040352e01759af9bb5b55578737fc563b9aa333edcd429de2d1dbad4a09736`

Without `TPCU_KEYSTORE`, the build is signed with the public debug key instead. Never publish that one.

## License

MIT © 2026 Yuan-Hau Wu — see [LICENSE](LICENSE).

- [hong_chiao](https://github.com/hpware/hong_chiao) (MIT, Yuan-Hau Wu): the web app this ports.
- [Agora-AI](https://github.com/alaner652/Agora-AI) by alaner652: the legacy-system (siw) client
  and parsers in `src/lib/old/` are ported from its backend. That project has no license file;
  its code remains its author's.
- The project started from the Expo app template (MIT, 650 Industries, Inc.).

The app lists every bundled open-source package and its license under 設定 › 關於 › 授權條款
(`node scripts/generate-licenses.js` regenerates the list after dependency changes).

