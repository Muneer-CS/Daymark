# Daymark

Daymark syncs monthly and daily checklists, date notes, and notes attached to tasks with Firebase Authentication and Cloud Firestore. Each approved email-and-password account has a private calendar. Choose **System**, **Light**, or **Dark** from the theme menu.

Open [daymarkc.web.app](https://daymarkc.web.app/) on the laptop or phone and sign in to see your tasks and notes. Daymark uses the Firebase project `daymark-calendar-6be191`. Theme preferences are stored in each browser.

**Next 7 Days** follows today while **Important Tasks** follows the month you are viewing. Star an unfinished task to add it to Important Tasks. Open **Missed Tasks** to check off or reschedule overdue daily tasks.

Use **Quick Add** to schedule a task without changing the displayed month, or **Move** to reschedule a task or assign a monthly to-do to a date. **Search** finds task titles, task notes, and daily notes across your account.

Choose **Repeat** on a dated task for a daily, weekly, or monthly schedule. Edits, completions, moves, and skips apply to one occurrence. **Stop future repeats** keeps earlier occurrences. A monthly repeat on the 31st uses the last day in shorter months.

## Add a person

1. In [Firebase Authentication → Users](https://console.firebase.google.com/project/daymark-calendar-6be191/authentication/users), click **Add user**. Enter their email address and a password, then save and copy the **User UID** from the new row.
2. In [Firestore Database → Data](https://console.firebase.google.com/project/daymark-calendar-6be191/firestore/databases/-default-/data), open **daymarkAccounts** and click **Add document**. If the collection does not exist yet, click **Start collection** and enter `daymarkAccounts` as the collection ID.
3. For **Document ID**, paste the User UID. Add a field named `enabled` with type **boolean** and value **true**, then save.
4. Have them sign in at [daymarkc.web.app](https://daymarkc.web.app/) with that email and password. Daymark opens an empty calendar for the new account. Repeat the same steps for future accounts.

The original owner's calendar keeps its existing storage and the original owner account is the only account that can import tasks from the former browser-only version.

## Set up the designated owner on Spark

1. In the [Firebase console](https://console.firebase.google.com/), create or select a project on **Spark**. Leave Cloud Billing unlinked. Create the default **Cloud Firestore** database in **Production mode**. [Firebase pricing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
2. Open **Authentication → Sign-in method** and enable **Email/Password**. Open **Authentication → Users → Add user**, create your owner account, and copy its **User UID**. Keep your password in your password manager. [Firebase email/password setup](https://firebase.google.com/docs/auth/web/password-auth)
3. In **Firestore Database → Data**, create the document `daymarkConfig/owner`. Add one field named `uid` of type **string** with the exact User UID from step 2. Use the Firebase console for this administrative step. The web app cannot grant ownership.
4. In **Firestore Database → Rules**, replace the rules with the contents of `firestore.rules` and click **Publish**. Alternatively, use `npx firebase-tools deploy --only firestore:rules --project YOUR_PROJECT_ID`. Use a dedicated Daymark project because this rules file defines access for the whole default database. [Deploy Firebase Security Rules](https://firebase.google.com/docs/rules/manage-deploy)
5. In **Project settings → General → Your apps**, select or register the Daymark **Web app**. Use its Firebase config values, including the existing `authDomain`, to fill in `.env.hosting.local` from `.env.example`. Set `VITE_DAYMARK_EMULATORS=0`. Administrative credentials and owner passwords belong outside the app and source control. [Add Firebase to a web app](https://firebase.google.com/docs/web/setup)

## Deploy the HTTPS site

The `preferred` Hosting target in `.firebaserc` points to `daymarkc`. The hostname is listed in **Authentication → Settings → Authorized domains**. [Firebase Hosting deployment targets](https://firebase.google.com/docs/cli/targets)

From the app folder, authenticate the CLI with a Google account that can deploy to the selected project, install dependencies, and deploy:

```sh
npx firebase-tools login
npm ci
npx firebase-tools deploy --only "firestore:rules,hosting:preferred" --project daymark-calendar-6be191
```

The predeploy hook builds `dist-hosting` and checks that the web config matches the deployment project with emulators disabled. Verify the build at [daymarkc.web.app](https://daymarkc.web.app/) after deploying.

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
