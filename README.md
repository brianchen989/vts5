# VocaTale

VocaTale is a static web app for learning TOEFL vocabulary through stories. It can run in local preview mode or use Google sign-in with Firebase Authentication and Cloud Firestore. GitHub Pages hosts the static files; Firebase stores each signed-in learner's settings, vocabulary, review progress, and saved stories so the same Google account can use them on multiple devices.

## Turn on Google sign-in and sync

1. Create a Firebase project and register a **Web app** in Firebase Console. Copy its web config into `js/firebase-config.js` (`apiKey`, `authDomain`, `projectId`, and `appId`). These web config values identify the project; never put a service-account private key in this frontend.
2. In **Authentication → Sign-in method**, enable **Google** and set the support email.
3. In **Authentication → Settings → Authorized domains**, add `localhost` for local development and the GitHub Pages hostname for your account (for example, `your-name.github.io`). Add your own domain too if you use one.
4. Create a **Cloud Firestore Standard** database. In **Firestore → Rules**, publish the rules from `firestore.rules`. The rules allow each authenticated user to read and write only `users/{their-uid}` and that user's `vocab` and `stories` subcollections.
5. Save `js/firebase-config.js`, then deploy the site to GitHub Pages as described below. After setup, the login page shows **使用 Google 帳號登入**. The preview button remains local-only.

The web API key is necessarily visible in a browser app. Restrict it to your deployed web domains in Google Cloud Console. Firestore authorization comes from Authentication and the security rules, not from hiding this key.

## Gemini story generation with your own API key

After signing in, open **偏好設定 → Gemini API Key**, paste a key created in Google AI Studio, then choose **測試並儲存**. The test checks model access without generating text. When a key is saved, new vocabulary cards and stories are generated through Gemini and use that key owner's Gemini quota. Without a saved key, the app stays in clearly labeled local mock mode.

The key is stored only in this browser: by default for the current browser session, or in this device's local browser storage if **記住在這台裝置** is selected. It is never sent to Firebase or synchronized to other devices. Each device needs its own key entry. Browser storage is not a secure vault, and a browser-side key can be inspected by scripts running on the page; use this only if you accept that tradeoff. Google recommends keeping API keys on a server for shared-key production apps. The website sends each generation prompt directly to Google Gemini.

This project uses `gemini-3.5-flash-lite` by default. After changing files, publish the updated `firestore.rules` in Firebase Console so cloud story records can store the optional `generationSource` label.

## Deploy to GitHub Pages

This project has no build step. Put `index.html`, `css/`, and `js/` at the repository root, then push the project to GitHub. In the repository, open **Settings → Pages**, choose **Deploy from a branch**, select your publishing branch (usually `main`) and the root folder `/`, then save. GitHub Pages will publish the site at `https://<your-name>.github.io/<repository>/`.

For a repository named `<your-name>.github.io`, the site is published at `https://<your-name>.github.io/`. In Firebase Authorized domains, enter only the hostname (`<your-name>.github.io`), without `https://` or the repository path. If you later add a custom domain, authorize that hostname too.

## Local preview

Serve the app over HTTP (ES modules and Google sign-in do not work reliably from a `file://` URL):

```powershell
py -m http.server 4173
```

Open `http://localhost:4173`. With Firebase configured, Google sign-in uses the cloud account. **以模擬帳號預覽** is for local-only demo data and does not sync. The sample/mock data already in a browser is not automatically copied to a Google account.

## Data model

- `users/{uid}`: learning preferences only.
- `users/{uid}/vocab/{encoded-word}`: word details and spaced-repetition progress.
- `users/{uid}/stories/{story-id}`: generated learning stories, newest 50 shown.

Review dates are kept as Taiwan-local `YYYY-MM-DD` strings because the scheduler compares calendar days. Story creation times are UTC ISO strings. Google profile details are read from Firebase Authentication and are not copied into Firestore.

`firestore.rules` are prototype rules for this app's current data model. Review them in Firebase Rules Playground or the Emulator Suite before broadly sharing the app, especially after changing stored fields. Do not replace them with public read/write rules.
