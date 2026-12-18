# Daymark

Daymark syncs monthly and daily checklists, date notes, and notes attached to tasks with Firebase Authentication and Cloud Firestore. It uses an email-and-password account provisioned by the owner. Choose **System**, **Light**, or **Dark** from the theme menu.

Open [daymarkc.web.app](https://daymarkc.web.app/) on the laptop or phone. The [original Hosting address](https://daymark-calendar-6be191.web.app/) serves the same app for existing bookmarks and home-screen shortcuts. Both use the Firebase project `daymark-calendar-6be191`. Sign in at either address with the same owner account to see the same tasks and notes. Theme preferences and sign-in sessions are stored by browser origin.

To create the owner login during initial setup, use [Authentication → Users](https://console.firebase.google.com/project/daymark-calendar-6be191/authentication/users) in the Firebase Console. Set the password in the console and use the account's User UID for the Firestore owner record described below.

## Set up the designated owner on Spark

1. In the [Firebase console](https://console.firebase.google.com/), create or select a project on **Spark**. Leave Cloud Billing unlinked. Create the default **Cloud Firestore** database in **Production mode**. [Firebase pricing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
2. Open **Authentication → Sign-in method** and enable **Email/Password**. Open **Authentication → Users → Add user**, create your owner account, and copy its **User UID**. Keep your password in your password manager. [Firebase email/password setup](https://firebase.google.com/docs/auth/web/password-auth)
3. In **Firestore Database → Data**, create the document `daymarkConfig/owner`. Add one field named `uid` of type **string** with the exact User UID from step 2. Use the Firebase console for this administrative step. The web app cannot grant ownership.
4. In **Firestore Database → Rules**, replace the rules with the contents of `firestore.rules` and click **Publish**. Alternatively, use `npx firebase-tools deploy --only firestore:rules --project YOUR_PROJECT_ID`. Use a dedicated Daymark project because this rules file defines access for the whole default database. [Deploy Firebase Security Rules](https://firebase.google.com/docs/rules/manage-deploy)
5. In **Project settings → General → Your apps**, select or register the Daymark **Web app**. Use its Firebase config values, including the existing `authDomain`, to fill in `.env.hosting.local` from `.env.example`. Set `VITE_DAYMARK_EMULATORS=0`. Administrative credentials and owner passwords belong outside the app and source control. [Add Firebase to a web app](https://firebase.google.com/docs/web/setup)

## Deploy the HTTPS site

The `preferred` and `original` Hosting targets in `.firebaserc` point to the two live sites in the same project. The short hostname is listed in **Authentication → Settings → Authorized domains**. [Firebase Hosting multisite configuration](https://firebase.google.com/docs/hosting/multisites)

From the app folder, authenticate the CLI with a Google account that can deploy to the selected project, install dependencies, and deploy:

```sh
npx firebase-tools login
npm ci
npx firebase-tools deploy --only firestore:rules,hosting:preferred --project daymark-calendar-6be191
```

The predeploy hook builds `dist-hosting` and checks that the web config matches the deployment project with emulators disabled. After verifying the new build at [daymarkc.web.app](https://daymarkc.web.app/), release the same Hosting content and configuration at the original address:

```sh
npx firebase-tools hosting:clone daymarkc:live daymark-calendar-6be191:live --project daymark-calendar-6be191
```

[Firebase Hosting release cloning](https://firebase.google.com/docs/hosting/manage-hosting-resources)

## Import from the original localhost browser

The hosted HTTPS site uses separate browser storage from the old preview. To migrate tasks saved at `http://localhost:4173/`, serve the **live Hosting build** at that exact origin for the import. Stop the old preview first if it is still occupying port 4173:

```sh
npm run build:hosting
npm run preview -- --mode hosting --outDir dist-hosting --host localhost --port 4173 --strictPort
```

1. In the browser profile that contains the original tasks, open [http://localhost:4173/](http://localhost:4173/) and sign in with your real owner account.
2. Choose **Import browser tasks** and wait for **Import confirmed**.
3. Open the hosted HTTPS URL, sign in with the same account, and check that the imported lists appear there. You can then stop the local preview.

Daymark keeps the original browser copy. It skips task IDs already in Firestore, including tasks deleted there. If the old tasks were saved at another address, such as a Wi-Fi IP, use that exact address, port, and browser profile for the import.

Pending changes are kept in their originating browser until Firestore confirms them. For a failed change, choose **Retry save** or **Discard failed change**. Discarding removes that pending change and shows the Firestore version.

## Local Firebase emulators

Use Java 21 or later. Set `VITE_DAYMARK_EMULATORS=1` in `.env.local`, rebuild, and open the app at `http://localhost:4173/`. Start the emulators from the app folder:

```sh
npx firebase-tools emulators:start --only auth,firestore --project demo-daymark
```

The emulator uses the same Firestore rules and a separate test account and database. To set up fresh emulator accounts in a UI, enable the Emulator Suite UI in `firebase.json` and restart the emulators. Create an account in its Authentication tab and set `daymarkConfig/owner.uid` to that account's UID in its Firestore tab. Use emulator mode only with synthetic data. [Firebase Local Emulator Suite](https://firebase.google.com/docs/emulator-suite)
