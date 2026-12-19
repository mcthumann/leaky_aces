# Leaky Aces Premium · plan (draft, 2026-12-19)

**Status:** draft for Cole's review. Nothing here is built yet. Section 2 lists what Cole has decided; everything marked *Recommendation* or *Open question* is a suggestion, not a decision.

## 1. The pitch in one line

**Play well, pay nothing.** For $10–15 a month you get the best solver data and AI hand analysis. Finish in the top 20% of the month's token earners and next month is free. Win a category and you get Leaky Aces merch and gold-rimmed cards.

## 2. Decisions so far (Cole, 2026-12-19)

| Topic | Decision |
| --- | --- |
| Price | One subscription at **$10–15 a month** (exact price still open, see §8). |
| What it bundles | The **best solvers** and **AI hand analysis**. |
| Category winners | Get **free merch** (Leaky Aces logo on a black tee, hat and hoodie) and **gold-rimmed cards** in the app. |
| Top 20% | Players in the **top 20% by tokens** each month get **that month's subscription free**. This is a growth lever, and the 20% is deliberate. |
| Streaks | A **multiplier on tokens** for consecutive days on the site. |
| Tokens | **No cash value.** They can't be bought, sold, transferred or cashed out. |
| Real money | **Out.** No real-money play, staking or paid-entry prize pools. |

## 3. What Premium includes

### 3.1 Best possible solvers

Today the free app labels its strategy source honestly: GTOpen-solved preflop for 6-max 40/100/200 BB heads-up raising lines, pre-solved TexasSolver flops for common heads-up single-raised and 3-bet pots, four full-solve c-bet drill boards, a live WASM solver for eligible heads-up turn and river spots, and authored charts or approximations everywhere else (see [OPEN_SOURCE_SOLVER.md](OPEN_SOURCE_SOLVER.md)).

Premium closes the gaps where the free app falls back to estimates:

- **More preflop coverage:** full ring and short-handed tables, more stack depths, SB first-in, and multiway lines.
- **More pre-solved flops:** every flop for every common heads-up matchup rather than a 200-flop subset, solved to a tighter exploitability target (one-bar accuracy).
- **Turn and river packs:** precomputed turns and rivers for the most common lines, so Premium players don't wait on the live solver or hit its eight-second fallback.
- **Rake-aware solves** for players who want numbers matching a real site's rake.

Where the data comes from, in order of preference:

1. **Self-run open-source solves** (TexasSolver, postflop-solver, GTOpen) on rented cloud compute. Cheapest per spot and fully under our control. The cost is a one-off compute bill per pack, not a per-user cost.
2. **Licensed commercial solutions** for spots the open engines can't cover well (deep-stack 6-max postflop, multiway). Needs a commercial data license. Check the terms before promising any pack.

*Recommendation:* keep today's free coverage free. Premium should add depth, not take away what free players already have, or the free tier stops being a good funnel.

### 3.2 AI hand analysis

The [AI coach eval](AI_COACH_EVAL.md) (2026-11-29) already answers "how much better would a good model be?": Sonnet 5.5 and Opus 5.5 explain solver spots clearly better than the template text, as long as they get the per-combo solver table. Every number they quoted from the data was right; their few errors were poker reasoning added on top.

Premium feature: a **Deep dive** button under each review, plus AI review of imported hand histories.

- **Model:** Sonnet 5.5 by default, Opus 5.5 for flagged hard spots. Not Haiku (shallow, most errors).
- **Cost:** about $0.02–0.04 per explanation with a trimmed combo table (eval list prices). 100 reviews a month costs us roughly $2–4 per subscriber.
- **Guardrail:** check every number in the reply against the solver JSON before showing it, and drop or flag any reply that invents one (eval recommendation 3).
- **Fix first:** the template equity bug and the exploit-frequency issues listed in the eval, or the model spends its words arguing with the app.

*Open question:* monthly cap on Deep dives (suggest 100) or unlimited with fair use? A cap keeps costs predictable.

### 3.3 Other Premium extras (from the brainstorm, not decided)

- Unlimited hand-history imports and AI review of them.
- Deeper leak reports and custom drills built from the player's own leaks.
- Ad-free, if ads ever come to the free tier.

## 4. Tokens

Tokens are the score that drives the top-20% perk and the category boards. They have **no cash value** (decided).

### 4.1 Earning

*Recommendation: earn tokens from skill, not volume.* If tokens come from hands played, the top 20% becomes whoever grinds longest, and a script could farm free months. Base tokens on the scoring the leaderboards already use (`src/leaderboards.js`):

| Action | Tokens (suggested) |
| --- | --- |
| Correct decision | 1 |
| Correct decision with a best-zone size | +2 (fine-zone size +1) |
| Daily puzzle | Its daily score |
| Perfect 50/50 pair | 2 |
| Mistake or ungraded decision | 0 |

*Suggested daily soft cap:* after a set number of tokens in a day, earn at half rate. It protects the board from all-day grinding without punishing normal play.

### 4.2 Streak multiplier

Consecutive days with at least one completed session raise a token multiplier (decided). A day counts in the player's local time zone, and the existing daily-streak logic can supply it.

*Recommendation: cap the multiplier around 2×,* so a long streak can't outrun skill. For example:

| Consecutive days | Multiplier |
| --- | --- |
| 1–2 | 1.0× |
| 3–6 | 1.25× |
| 7–13 | 1.5× |
| 14–29 | 1.75× |
| 30+ | 2.0× (cap) |

*Open questions:* Does a missed day reset to 1× or drop one step? Offer one "streak freeze" a month for subscribers?

### 4.3 Monthly reset

Token totals for the top-20% ranking reset on the 1st of each month (UTC or a fixed time zone, to pick). Lifetime tokens can still show on the profile.

## 5. Top 20% plays free

Each month, players in the top 20% by tokens get the next month's subscription free (decided, 20% kept on purpose as a growth lever).

How it works:

1. At month end, rank eligible players by that month's tokens.
2. Everyone at or above the 80th percentile gets the next month free (a credit, or an extended billing date).
3. Show a live "free-month line" in the app ("You're 140 tokens above the line") so the goal stays visible all month.

*Open question: who is ranked?* Two options came up:

- **Subscribers only** (*recommendation from the chat*). Free players still have a reason to upgrade, and the cost is capped at about 20% of subscriber revenue in the worst month.
- **Everyone.** A free player who makes the top 20% gets a free Premium month, which works as a trial. Bigger growth effect, harder to predict the cost.

*Open question: review point.* Call it a launch perk and review the percentage once Premium passes a set number of members (for example 1,000 paying subscribers), so it can change later without feeling like a broken promise.

*Recommendation:* require a minimum activity level to qualify (for example 10 active days in the month) so the line can't be crossed in one binge, and ban accounts found farming.

## 6. Category winners, merch and gold-rimmed cards

**Categories** (the leaderboards that exist today): Daily, Preflop streak, Postflop streak, 50/50 streak. More can be added later (for example AI-reviewed hand of the month).

**Prizes** (decided): the monthly winner of each category gets

- **Merch:** Leaky Aces logo on a black tee, hat or hoodie (winner picks).
- **Gold-rimmed cards:** the winner's in-game cards get a gold rim. *Open question:* for the next month, or permanently with a badge for the month won?

**Fulfilment:** print-on-demand (Printful, Printify or similar). No stock, no upfront cost; they print and ship per order. Rough cost per item including US shipping is in the $15–45 range depending on item; check current prices before launch. Four categories × one winner a month is about $100–180 a month.

*Open questions:*

- Are categories open to free players too? *Recommendation:* yes. Keeping a free way to win makes the contest clearly a skill contest rather than a paid-entry prize, which is the safer legal footing, and it's good marketing.
- Monthly or weekly winners? Monthly keeps merch costs low and the prize special.
- Sell the merch too, with a Premium member discount?
- International shipping: offer it, or US only at first?

## 7. Legal and platform notes (check with a lawyer before launch)

- **No cash value tokens** keep this out of gambling rules. Keep tokens non-purchasable and non-transferable too.
- **Skill contest with prizes:** awarding merch for leaderboard results is generally treated as a skill contest, but a few US states restrict prize contests that require a purchase. A free entry route (free players can win categories) and short official rules (eligibility, how winners are picked, prize value, void where prohibited) cover most of it.
- **Real money is out** (decided): real-money play or staking needs gambling licenses per state and breaks App Store rules for an app like this.
- **iOS:** a digital subscription sold in the iOS app must go through Apple's in-app purchase. Under the App Store Small Business Program Apple takes 15%. The web app can bill through Stripe directly. Free months must be granted in a way both stores support (promotional offers or offer codes on iOS).
- **AGPL:** the app is AGPL-3.0, and some solver engines are too. Premium can still be paid, but the source of any network-served code must stay available. Premium value should live in the **data** (solver packs, AI calls) served from the account backend, not in hidden client code. Licensed commercial solver data comes with its own terms.
- **Privacy:** AI hand review sends hand data to a model provider. Update [PRIVACY.md](PRIVACY.md) and ask before the first upload. Today hand histories never leave the device.

## 8. Pricing and unit economics (rough)

*Open question:* $10, $12 or $15? A rough look at $12/month:

| Line | Per subscriber per month |
| --- | --- |
| Price | $12.00 |
| Store or payment fee (15% iOS, ~3% Stripe) | −$0.40 to −$1.80 |
| AI analysis (100 Deep dives) | −$2 to −$4 |
| Solver packs | Mostly one-off compute, small per user |
| Top-20% free months (subscribers-only ranking) | Up to −20% of revenue |
| Merch | ~$100–180 a month total, not per user |

At $12 that leaves roughly $5–7 per subscriber after the free-month perk in the worst case. *Recommendation:* also offer an annual plan (for example $99 a year) for a cash buffer and lower churn. Premium solver tools from competitors such as GTO Wizard cost far more per month, so $10–15 with AI included undercuts them clearly (check their current plans before using this in marketing).

## 9. Rollout (suggested)

1. **Groundwork:** Supabase tables for tokens, monthly totals and subscription status; Stripe on the web; fix the template issues the AI eval found.
2. **Tokens and streak multiplier for everyone**, with the live free-month line. No payments yet. This tests whether tokens can be farmed before money depends on them.
3. **Premium launch on web:** AI Deep dive and the first extra solver packs. Top-20% free months and category merch go live the same month.
4. **iOS in-app purchase** once the web version is stable.
5. **Review** after the member milestone: the 20% line, the multiplier cap and the Deep dive cap.

## 10. Open questions, in one list

1. Exact price: $10, $12 or $15? Annual plan?
2. Top 20% ranked among subscribers only, or everyone?
3. Review the 20% perk after a member milestone, and which milestone?
4. Earn tokens from skill only (recommended), and with a daily soft cap?
5. Multiplier cap at 2× (recommended)? What happens on a missed day? Streak freezes?
6. Are categories open to free players (recommended)?
7. Gold rim for one month or permanent?
8. Monthly or weekly category winners? US-only shipping at first?
9. Deep dive cap (100 a month) or unlimited?
10. Which solver packs first: full ring preflop, all heads-up flops, or turn and river packs?

## 11. Preview build (premium-plan branch only)

A clickable preview lives on this branch and is published as a separate preview artifact, not the main Leaky Aces link or GitHub Pages:

- **Token counter** in the sidebar (top of the screen on phones), with the streak multiplier badge and a "+N" flash when a decision earns tokens. Tokens follow §4: skill-based earning, the 1×–2× day-streak ladder, and a monthly reset. Stored on the device only (`leakyaces.premium.v1`).
- **Premium screen** (tap the counter): the $12 paywall, the free-month line, the token rules and streak ladder, and the category prizes with merch mock-ups.
- **Gold-rimmed cards**: a switch on the Premium screen puts the category-winner rim on every face-up card.

What's faked: "Start Premium" takes no payment and only flips a local flag, and the free-month line ranks you against a fixed set of sample players until a shared board exists. Code: `src/premium.js`, `src/premium-ui.js`, `premium.css`, tests in `tests/premium.test.mjs`.
