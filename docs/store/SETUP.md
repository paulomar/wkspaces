# Chrome Web Store setup

Steps that need the maintainer's accounts. They are done once; after that, every `v*` tag is submitted
to the store by itself.

## 1. Developer account and first upload

1. Register at the [Developer Dashboard](https://chrome.google.com/webstore/devconsole/) (one-time fee
   of US$ 5) and turn on 2-step verification in the Google account.
2. Build the first package on the computer that has `.keys/` and `.env.local`:
   `pnpm release:store --first-upload`. It writes `.keys/first-upload/openworkspaces-<version>-first-upload.zip`.

   **This file contains the extension's private key.** It makes the store keep the extension ID. Upload
   it only to the Developer Dashboard; never share or commit it.

3. **Add new item** and upload that file. On the **Package** tab, check the item ID:
   `bblpicoebkcelbigkaebbggeonbpogan`.

   **If the ID is different, stop:** do not submit. Google sign-in and existing installations depend on
   it.

4. Fill in the **Store listing**, **Privacy** and **Distribution** tabs with [listing.md](listing.md).
5. **Submit for review**, then delete `.keys/first-upload/`.

## 2. Automatic submission

1. In the [Google Cloud Console](https://console.cloud.google.com/), project `wkspaces`, search
   **Chrome Web Store API** and enable it.
2. **IAM & Admin -> Service accounts -> Create**: name `chrome-web-store`, no roles.
3. In that account, **Keys -> Add key -> JSON**. A file is downloaded: it is a password, keep it out of
   the repository.
4. In the Developer Dashboard, **Account**: add the service account's email address.
5. In the GitHub repository, **Settings -> Environments -> chrome-web-store**: add the secret
   `CWS_SERVICE_ACCOUNT_KEY` (the content of the file) and the variable `CWS_PUBLISHER_ID` (Developer
   Dashboard, **Publisher -> Settings**). Then delete the file.

The environment must accept only deployments from tags `v*`.

To check the connection without sending anything, set both values as environment variables and run
`node scripts/submit-store.mjs --check`.

## 3. Google sign-in for everyone

In **Google Auth Platform -> Audience**, click **Publish app** ("In production"). While the app is in
"Testing", only registered test users can connect, and Google ends their access after 7 days. Do not add
a logo, which starts a brand verification. If Google asks for verification, leave the app in Testing.

## When a submission fails

The `store` job of the `Release` workflow shows the store's message. The GitHub release is not
affected. When the cause is solved (often: the previous version was still in review), start it again
for the same tag: `gh workflow run release.yml --ref v<version>`.
