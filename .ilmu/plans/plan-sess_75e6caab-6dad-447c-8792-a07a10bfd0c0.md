# Step 1: Landing page

Replace the landing skeleton in `renderLanding()` with the full design from `landing()` in `prototype/index.html`, and add the matching CSS. Only two files change.

## `public/js/app.js`

**`renderLanding()`** - full page, copy the prototype's structure and wording:
- **Hero**: the SVG background exactly as the prototype draws it - dawn-to-night gradient sky, sun glow, rolling ground, the curved road with a dashed amber lane line, and 4 mini scenes along it (kampung, stall, bus, today; the last two with their lights on) using `mini()` from `scenes.js`. On top: kicker "Rooted · 家史 · an AI family historian", the big title "Before the stories are gone.", the sub line, language chips (Hokkien, 广东话, 华语, Bahasa Melayu, தமிழ், English, "Manglish also can"), and the two buttons: **Start your family →** and **See a sample family**.
- **Section 2 "How it works"** ("Three steps, no typing needed"): the 3 cards (Talk / Rooted writes it / The family keeps it) with big numbers, texts and example lines copied from the prototype.
- **Section 3 "Why"** ("Most of us never asked"): the paragraph plus a second **Start your family →** button.
- **Footer**: "Built for ILMUcode: Jom Bina. Please leave out IC numbers, bank and health details." plus a small **Sign in** link (keeps the auth wiring from the last task; hidden when no Supabase keys).
- Button behaviour: "Start your family" (both) keeps the step-3 placeholder toast (the family chat is step 3); "See a sample family" loads the sample and opens `#/home` (already working).

**`renderHome()`** - add the footer link **"What is Rooted?"** that calls `go({ name: 'landing' })`, per the spec's done-when. Boot behaviour is already correct: a visitor with a saved family opens home, and landing stays reachable through this link; Back from landing returns to home.

## `public/css/app.css`

Append a landing block (no restyling of other pages): `.hero` (full-height, centered content over the SVG), `.hero h1` / `p.sub` / `.langs` chips, `.cta`, landing content sections as **`.lsec`** (the prototype's `.sec` name is taken by the foundation's page sections), `.steps3` / `.st3` cards with `.n` numbers and `.demo` example lines, and the footer note style. Media query at 640px: the 3 cards stack to one column, hero title wraps nicely.

## Done-when mapping

- Both Start buttons open the family chat: placeholder toast until step 3 lands (the chat component doesn't exist yet); "See a sample family" opens home with the sample - verified in the browser.
- A user with a family skips landing (boot already does this); "What is Rooted?" on home brings landing back - new link.
- Reads well at 390px - verified in the browser at phone width.
- Plain hyphens only, no en/em dashes - all copy copied from the prototype which already follows this.

## Verification

`npm start` (already running on 3100), check landing at desktop and 390px: hero, chips, three cards, both CTAs, footer; click "See a sample family" → home; "What is Rooted?" → landing; Back → home; `npm test`. Then commit `Add landing page`.