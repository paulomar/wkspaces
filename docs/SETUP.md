# Google Drive sync setup

OpenWorkspaces signs in to Google with your own OAuth client, so your data only travels between
your browsers and your Google Drive. This is a one-time setup in the Google Cloud project
(`wkspaces`) and takes about five minutes.

The extension ID is fixed (see README), so its sign-in redirect URL is always:

```
https://bblpicoebkcelbigkaebbggeonbpogan.chromiumapp.org/
```

## 1. Enable the Drive API

1. Open <https://console.cloud.google.com/> and select the `wkspaces` project.
2. **APIs & Services -> Library**, search **Google Drive API**, click **Enable**.

## 2. Configure the consent screen

1. **APIs & Services -> OAuth consent screen** (or **Google Auth Platform -> Branding**).
2. User type **External**; app name `OpenWorkspaces`; your email as support and developer contact.
3. **Data access / Scopes**: add `https://www.googleapis.com/auth/drive.file` (non-sensitive:
   the extension only sees files it created).
4. **Audience**: in **Testing**, only the Google accounts added as **test users** can sign in, and
   Google ends their access after 7 days. **Publish app** ("In production") removes both limits; see
   [store/SETUP.md](store/SETUP.md#3-google-sign-in-for-everyone).

## 3. Create the OAuth client

1. **APIs & Services -> Credentials -> Create credentials -> OAuth client ID**.
2. Application type **Web application** (the "Chrome extension" type only works in Google Chrome;
   the web type works in Chrome, Edge and Brave).
3. **Authorized redirect URIs**: add the redirect URL above (with the trailing slash).
4. Create, then copy the **Client ID** (`....apps.googleusercontent.com`). No client secret is
   used.

## 4. Give the client ID to OpenWorkspaces

Either:

- **Settings page**: open the extension's settings -> **Sync** -> **OAuth client ID**, paste it,
  **Save**; or
- **Build**: copy `.env.example` to `.env.local`, set `WXT_GOOGLE_CLIENT_ID=...`, run
  `pnpm build` and reload the unpacked extension.

Then click **Connect Google Drive** on every browser you want to sync. The first browser creates
the `OpenWorkspaces` folder in your Drive; the others are asked how to combine their workspaces
with it when both have data.

## Troubleshooting

| Symptom                              | Fix                                                                                                                                      |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `redirect_uri_mismatch`              | The redirect URI in step 3 must match exactly, trailing slash included.                                                                  |
| `access_denied` / "app not verified" | Add the account as a test user (step 2.4).                                                                                               |
| "Your Google session expired"        | Click **Sign in again** in settings (tokens last one hour and renew silently; renewal can fail when the browser's Google session ended). |
