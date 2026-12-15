# VocaTale

VocaTale is a static web app for learning TOEFL vocabulary through stories. It can run in local preview mode or use Google sign-in with Firebase Authentication and Cloud Firestore. GitHub Pages hosts the static files; Firebase stores each signed-in learner's settings, vocabulary, review progress, and saved stories so the same Google account can use them on multiple devices.

## Turn on Google sign-in and sync

1. Create a Firebase project and register a **Web app** in Firebase Console. Copy its web config into `js/firebase-config.js` (`apiKey`, `authDomain`, `projectId`, and `appId`). These web config values identify the project; never put a service-account private key in this frontend.
2. In **Authentication → Sign-in method**, enable **Google** and set the support email.
3. In **Authentication → Settings → Authorized domains**, add `localhost` for local development and the GitHub Pages hostname for your account (for example, `your-name.github.io`). Add your own domain too if you use one.
4. Create a **Cloud Firestore Standard** database. In **Firestore → Rules**, publish the rules from `firestore.rules`. The rules scope each signed-in user to their own profile, settings, named vocabulary libraries, words, stories, and study-run records. When the updated app first loads, it creates the default library and assigns existing words to it.
5. Save `js/firebase-config.js`, then deploy the site to GitHub Pages as described below. After setup, the login page shows **使用 Google 帳號登入**. The preview button remains local-only.

The web API key is necessarily visible in a browser app. Restrict it to your deployed web domains in Google Cloud Console. Firestore authorization comes from Authentication and the security rules, not from hiding this key.

## Gemini story generation with your own API key

Open **偏好設定 → Gemini API Key**, paste a key created in Google AI Studio, then choose **測試並儲存**. The test checks model access without generating text. When a personal key is saved, it takes priority and generation uses that key owner's Gemini quota. If no personal key is set, generation goes through the site's Cloudflare Worker using the site's server-side Gemini secret and is subject to rate limits.

The personal key is stored only in this browser: by default for the current browser session, or in this device's local browser storage if **記住在這台裝置** is selected. It is never sent to Firebase or synchronized to other devices. Browser storage is not a secure vault, and a browser-side key can be inspected by scripts running on the page. Personal-key requests go directly from the browser to Google Gemini. Requests using the site's default service send the prompt through the Cloudflare Worker to Google Gemini; the secret itself stays in Cloudflare. The default model is `gemini-3.5-flash-lite`; requests have a 30-second timeout.

In **我的單字庫**, choose **AI 新增 5 個單字** to generate five TOEFL vocabulary entries with Traditional Chinese meanings and examples in the selected library. Existing words in that library are skipped. The feature uses the saved personal key if present; otherwise it uses the site's rate-limited Worker. The page warns when it is using the shared key and links to settings so a learner can enter a personal key if the shared quota is busy.

In **我的單字庫**, create, rename, and switch between named vocabulary libraries. Each library owns its words and spaced-repetition progress, so the same word can exist independently in more than one library. AI suggestions, manual entry, import, and today's study plan use the selected library. Deleting a non-default library also deletes its words and review progress. Existing words are kept in the default **我的單字庫** and migrated automatically at sign-in after publishing the updated Firestore rules.

In **偏好設定 → 故事連載**, enable **所有故事接續同一個系列** to continue the new-word story and each review batch as sequential chapters. The app saves the series title, fixed setting and characters, a short plot summary, open story threads, and chapter count in the learner's settings. Turning continuity off pauses the series without deleting it; turn it on again to continue. Choose **開始新系列** to clear the saved series state so the next generated story starts at chapter 1. Existing archived stories remain unchanged. Publish the updated `firestore.rules` after deploying this feature so Firestore accepts the new preference and chapter metadata.

The floating **VocaTale 小幫手** opens four common operation answers without using AI, including how to change story styles. For an additional question, **詢問 AI** sends only the current question (up to 500 characters) and the current page label to the Worker `/help` route. It does not send the personal API key, vocabulary, stories, or previous chat messages. The Worker uses the operation guide in [`docs/網站操作說明.md`](docs/網站操作說明.md) and directs questions outside that guide to preferences or the site administrator. Help requests use separate limits of 10 per client IP and 60 per Cloudflare edge location per minute, with a 512-token response cap. Help and story generation still consume the same Gemini secret/quota, so these per-minute limits are not a strict daily spending cap.

To add the assistant artwork, create `assets/assistant/` at the repository root and place these PNG files there: `idle.png` (floating button), `thinking.png` (panel open and waiting for a reply; the same image is used for both states), and `reply.png` (after a reply). If an image is missing, the assistant displays a symbol fallback.

Expand **進階故事設定（選填）** in preferences to supply a story world and/or main-character descriptions. These optional notes guide both standalone stories and serialized chapters. In an active series, custom world or character notes take precedence for future chapters.

Available story styles include TOEFL academic, mystery, science-fiction adventure, campus life, isekai, and urban superpowers. Up to three styles can be combined.

### Cloudflare Worker setup and limits

The Worker source is in [`cloudflare-worker/worker.js`](cloudflare-worker/worker.js), with separate rate-limit bindings for article/word generation and assistant help in [`cloudflare-worker/wrangler.toml`](cloudflare-worker/wrangler.toml). Generation allows 20 requests per client IP and 120 requests per Cloudflare edge location per minute. Help allows 10 per IP and 60 per edge location per minute. Generation has a 24,000-character request-body cap, an 18,000-character prompt cap, and 2,048 output tokens; help accepts at most 500 question characters and returns at most 512 tokens. Cloudflare rate-limit counters are per edge location and can exceed the threshold; neither service has a strict daily spending cap.

To deploy the Worker from this folder, install Node.js, open PowerShell in `cloudflare-worker/`, then run:

```powershell
npx wrangler login
npx wrangler secret put GEMINI_API_KEY
npx wrangler deploy
```

Enter the Gemini key only when Wrangler prompts for it. Keep it out of source files and GitHub. The Worker name must match the existing Cloudflare Worker. If deployment reports a rate-limit namespace ID conflict, change the corresponding `namespace_id` in `wrangler.toml` to another unique integer. The frontend uses the Worker URL in `js/modules/geminiService.js`; if the Worker URL changes, update it there too.

The endpoint is publicly callable; CORS is not an access-control mechanism. Per-IP and per-edge rate limits reduce abuse but cannot guarantee a hard cost ceiling. Monitor Cloudflare and Gemini usage. The application does not add a daily global budget or CAPTCHA.

After changing files, publish the updated `firestore.rules` in Firebase Console. The current rules allow each signed-in owner to access their profile, `settings/preferences`, vocabulary, stories, and study-run records. No deployment is performed by this repository checkout.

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

- `users/{uid}`: profile fields copied from Firebase Authentication.
- `users/{uid}/settings/preferences`: learning preferences, selected library, optional story-series state, and `updatedAt`.
- `users/{uid}/vocabLists/{list-id}`: each learner's named vocabulary libraries.
- `users/{uid}/vocab/{list-and-word-id}`: word details, library membership, and library-specific spaced-repetition progress.
- `users/{uid}/stories/{story-id}`: generated learning stories, newest 10 shown.
- `users/{uid}/studyRuns/{run-id}`: pending/completed run state and idempotent SRS completion outcome.

Review dates are kept as Taiwan-local `YYYY-MM-DD` strings because the scheduler compares calendar days. Story creation times are UTC ISO strings. Basic Google profile fields are copied from Firebase Authentication to the owner's profile document.

`firestore.rules` are prototype rules for this app's current data model. Review them in Firebase Rules Playground or the Emulator Suite before broadly sharing the app, especially after changing stored fields. Do not replace them with public read/write rules.
