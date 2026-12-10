# AI prompts

**How I worked.** I built this with **Claude Code** (an AI coding agent running in my editor) as a pair programmer. It read the brief, proposed designs, wrote most of the code and tests, ran the test suite and a browser, and committed after each module. I set the order, made the calls at each decision point, checked each module before letting it move on, and pushed the history myself. Every architectural choice in `decisions.md` was discussed before it was built. Where the agent proposed something and I changed it, that is noted below.

The prompts are quoted as I typed them, typos included, in the order I used them. Short follow-ups like "okay" or "lemme know when tests finishes" are left out unless they changed something.

## 1. Planning the build

### Prompt
> Go through reame file, check all tasks and verify. Use mern stack and start building the project, We will take things slowly, so build module by module

> Now prepare me a document which will track as we progress through the project

> Before starting module 3, tell me how much we have made and how much we have left, and what all we did

### What I got
A nine-module plan mapped to the ten goals (see `plan.md`), and modules 1–2 built. I also got a tracker document holding each module's status, the goal checklist, a decisions log (what was chosen, what was rejected, why) and a session log. The agent updated the tracker at the end of every module.

### What I corrected
I had started in a separate folder (`project-2`) that had been pushed to GitHub as **one commit with `.env` and `node_modules` included**.
> So i can delete project-2/ ?

We kept the incremental history from the main folder and pushed it over that repository instead. I rotated the JWT secret that had leaked, and added a rule (now in `CLAUDE.md`) that files are always staged by explicit path and `.env` is never committed.

## 2. Getting it running, and a study guide for myself

### Prompt
> Now how do I start the project?

> start the databse, its giving error for me

> Check if this is okay and exactly how you wanted it? Write the architecture and flow of the website till now in the explanation doc, which I will use to study later about this project to prepare for my interview

> create me a flowchart for the same

### What I got
The local MongoDB setup, which needed a single-node replica set because transactions require one. Also a separate study document explaining the architecture, request flows and data model, with a flowchart, which I extended after every module.

### What I corrected
Nothing in the code here. The study guide is how I made sure I can explain each part myself.

## 3. The ledger and the item list (goals 3, 4, 6)

### Prompt
> Hello, lets start with module 3 now

> Good lets continue with module 4 then

### What I got
The movement API and item page, then server-side search, filters, sort and pagination driven by the URL.

### What was wrong, and what I corrected
**The ledger's first draft could go negative under concurrency.** It checked stock inside a transaction, but two transactions could both read "5 available" before either committed. The concurrency test written for module 3 (12 simultaneous issues of 1 against 5 in stock) ended at **−7** before the module was committed. The fix was a per-item lock that every movement takes first: on MongoDB a counter bump that forces a write conflict, and after the Postgres move a real row lock. Now exactly 5 succeed, and the test stays in the suite (`ledger.test.js`, "simultaneous issues can never take a location below zero"). This is decision 4. It's the bug I'm gladdest a test caught, because a manual check would never have found it.

## 4. Look and feel, demo data, sign-up, realtime (extras)

### Prompt
> lets make css more attractive use external libraries for every design

> While clicking on add items in /items it looks like this

> Categories are not there, add some sample data in the database so that it is easy to demonstrate the project

> change the sample locations in areas around Noida, india. Make the database India

> Good, before module 5. Let's start with Making an introduction page adding the sign up feature to add new users, add authentication and lemme know if you need anything.

> Fix this on hover

> Can you check whether the password is being hashed before it is stored in the db

> Now add a notification system that will send popups regarding any update in realtime with change in database, add a synchronization system that will keep everything in sync.

> Make a change so that i can see whether notifications are working

### What I got
A restyle with DaisyUI, lucide icons, sonner toasts and Motion animations. A demo seed: a building-supplies business in Noida with two warehouses, a shop and a construction site. A landing page, sign-up, password change and rate limits. Realtime updates over Socket.IO, with a notification bell.

### What was wrong, and what I corrected
- **The restyle broke the "add item" dialog** (my screenshot: "it looks like this"). The new page-transition animation gave the page a CSS transform, which trapped the fixed-position dialog inside the animated page and clipped it. The fix renders dialogs in a portal outside the page (commit `291ee18`).
- **The account menu's hover highlight clipped its content** ("Fix this on hover"). Fixed in `3be6a28`.
- I asked for proof that passwords were hashed rather than assuming it. They are stored with bcrypt, and the API never returns the hash.
- **I narrowed sign-up.** It always creates *staff* with *no locations*, so a stranger can't make themselves a manager, and a manager decides where they can act.

## 5. Moving from MongoDB to Postgres

### Prompt
> Can we change the db from mongodb to postgres for better and easy deployment. I want to make this project production ready. Lemme know if thats possible, I'll provide you with everything which you require

> How about we use supabase for deployment of the database

> I want you to integrate it directly with supabase.

> Here's the thing, I want to deploy this project on internet using free resources okay, you say that db is in mongodb, I want it in supabase postgres. Now tell whether mongodb deployment will be better or supabase deployment

> Go with Supabase, start with step 2

> start with step 3

### What I got
A comparison of the options, then a migration in three steps: schema, auth and catalogue; then ledger and alerts; then realtime and seeds. The API tests had to pass after every step.

### What I corrected
"Integrate it directly with Supabase" could have meant using Supabase Auth and calling its Data API from the browser. We settled on **Supabase as the database only**: our own API keeps enforcing every rule (decision 2), and row-level security with no policies locks the Data API out. I paste connection strings into `.env` myself; they never went into the chat.

## 6. Timeline, alerts, dashboard, CSV (goals 9, 10, 8, 7)

### Prompt
> alright then start with module 5

> Alright lets start with the next module.

> start with module 7

> start module 8

### What I got
The timeline with notes; alerts with the re-arm rule and nav badge; the dashboard in one SQL statement with a weekly chart; CSV import with per-row reports and stock export.

### What was wrong, and what I corrected
**Full-suite test failures that weren't code bugs.** Several runs failed with statement timeouts on a simple insert. Rather than loosening timeouts, we watched `pg_stat_activity` during a run. The sessions were sitting idle mid-transaction, waiting on the network: 30-second stalls on the link to the (then) Tokyo database. The code was fine, and reruns passed. I recorded it in `CLAUDE.md` so it isn't misdiagnosed again.

## 7. Checking every page, and dark mode

### Prompt
> So now the whole project is ready right?

> I want you to go through every page and every single button and everything, and check whether everything is working properly. Add a dark mode, and that's about it.

### What I got
The honest answer to the first question was "not yet": deployment and these docs were still missing. For the second, the agent drove the app in a real browser, page by page and as both roles, against a throwaway copy of the database, and added a dark theme with a system/light/dark toggle.

### What was wrong, and what I corrected
The click-through found **bugs in code the AI had written earlier**, which had passed lint and the build:
- **Opening "New location" or "Edit" crashed the page**: an icon used but never imported. Lint hadn't caught it because the config had no undefined-name rule, so I added `no-undef` and `react/jsx-no-undef`, and confirmed lint now fails on exactly that bug.
- **"Save" on the item form did nothing** if clicked before the category list had loaded.
- Squashed avatars, amber text too faint to read on white, cards stretching into each other on the import page, a bare "Invalid id" page, and a footer naming the wrong stack.

Lesson: tests covered the API thoroughly but nothing covered the UI. See `SUBMISSION.md`.

## 8. Deployment

### Prompt
> Alright lets move on to final module, i.e. deployment. Tell me what we will use to deploy and what info do you need. You will need a different account to host the website so ask me for the info first

> 1. Yes that is the correct repository to deploy from. 2. yes i have an account on render vercel and supabase. You can ask questions as we complete the project deployment

> Yes yes include demo data for demo accounts.

> There is some error in server check what it is

> I accidentally deleted the supabase project, we need make a new supabase project and configure it with our website

> Can we not work with one supabase project?

> check .env now and confirm if its okay

> Let's continue with whatever region I got auto assigned

### What I got
The Render and Vercel config files and a health check for the uptime pinger. Step-by-step instructions for each dashboard, which I carried out myself: no passwords or keys were ever pasted into the chat. Checks of the live site after each step.

### What was wrong, and what I corrected
- **`.gitignore` didn't cover `.env.production`**, the file first planned for the production connection string. This was caught before the file existed; every `.env.*` except the example is now ignored.
- **My mistake:** I pasted Supabase's *Direct* connection string. It worked from my machine, which has IPv6, but the free tier's direct address is IPv6-only, which Render can't reach. Switched to the Session pooler string.
- **I chose one Supabase project instead of two**, with one schema each for live, dev and tests. I also kept the auto-assigned Sydney region, even though Render's nearest region is Singapore, accepting ~90 ms per query rather than recreating the project. The trade-off is written down in `architecture.md`.
- **Running two seeds at once** through the slow link hit Supabase's 8-second statement timeout. The same query took 0.2 ms on its own. Reran them one at a time.
- **A production-only bug:** the export downloaded as `stock-position.csv` instead of `stock-position-<date>.csv`. Across origins, the browser hides the header carrying the filename unless the API explicitly exposes it; locally, Vite's proxy had hidden the problem. Fixed, with a test (`aefbee9`).

## 9. Redesigning the UI

### Prompt
> Now here's the thing the ui look stoo vibe coded, Use skills.sh to enhance the ui

I then picked the "Warehouse floor" direction, applied to everything: app, landing, sign-in and sign-up, light and dark.

### What I got
Two skills from skills.sh: Anthropic's `frontend-design` for the direction and Vercel's `web-design-guidelines` for an audit. Three directions to choose from, then a full restyle:
- concrete greys with graphite;
- safety yellow kept for one meaning only, low stock;
- one condensed typeface (Archivo) for the headings and big numbers;
- location codes drawn as bin labels;
- stock in and out in the chart's blue and orange.

I reviewed screenshots of every page in light, dark and at phone width, then ran the guidelines audit.

### What was wrong, and what I corrected
- **The old UI's tells:** gradients, glows, floating blobs, bouncing entrances, a shaking bell and monospace labels. All removed. Motion now only answers something the person did.
- **A real bug the screenshots showed:** the item page first drew `0` and "No movements recorded yet", then counted up to the real number. On the slow database that lasted seconds and looked like stock moving. It now shows a loading state until the data is in.
- **The "Low" tag in soft yellow was unreadable on white.** It is now a solid yellow tag with dark text.
- **The CSV templates used location `WH1`, which doesn't exist in the demo data**, so importing the template as-is failed. They now use `WH-N63` and a real category.
- **Audit fixes:**
  - a focus ring for the chart's weeks;
  - a real link for "Import and export";
  - `autocomplete` and `spellcheck` on fields;
  - placeholders that end in "…";
  - a `theme-color` and a proper favicon in place of Vite's.
- **Not taken:** the guideline to put headings and buttons in Title Case. The app uses sentence case throughout, on purpose.

## 10. A richer, animated version

### Prompt
> The ui is too simple now, make it more proffesional but with animations and motions also. It should attractive in a proffesional way too.

### What I got
The same warehouse identity, with more depth and one consistent set of motion:
- a graphite sidebar with a sliding active marker;
- softly raised panels, and icon chips on the dashboard figures;
- hazard tape on the low-stock tile;
- pages that rise in, dashboard figures that count up, chart bars and stock bars that grow;
- skeleton placeholders instead of spinners;
- a landing-page ledger that writes itself line by line, followed by a live alert and an activity pill.

### What was wrong, and what I corrected
- **The landing header overflowed on a phone** (403 px on a 390 px screen) because of the two sign-in buttons. The header "Sign in" is now hidden on phones; the hero has its own.
- **A low-stock card covered the last ledger line** in the hero. Moved it below the card.
- **Screenshots of long pages missed scroll-triggered reveals**, so the review script now scrolls through each page before capturing it.
- **Counting up hides wrong numbers:** figures only count once their real data is in, so the item-page "0 then count up" bug from the previous round stays fixed.
- **Reduced motion:** every animation respects the setting.
