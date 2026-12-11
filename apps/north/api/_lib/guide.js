// The NORTH Time Coach guide: served by the connector's get_coaching_guide tool and mirrored in the skill.
export const GUIDE = `NORTH Time Coach — how to plan the owner's windows

What NORTH is: a private planner on the owner's phone. A day is a list of time windows. Must-haves
(sleep, the 9–5, workout plus travel, chores and cooking, meals) are protected; the waking gaps between
them are growth windows. Every window has a title, a kind and success criteria (a tick, or a count to a
target such as "3 product descriptions"). At the end of a window the owner closes it out: each criterion is
Met / Partly / Missed, focus is rated 1–5, and every unfinished plan goes to the next window, later today,
tomorrow, or is dropped. The score is criteria met ÷ criteria planned; the bar is 85% a week.

How to work:
1. Call get_overview first. Read the style, must-haves, last 7 days' score, best hours, carry rate and stuck plans.
2. Ask at most two questions if something important is unknown (e.g. a fixed appointment). Otherwise plan.
3. Never move or shorten a must-have unless the owner asks. Keep at least 7 hours of sleep a night
   (polyphasic schedules have no proven benefit; say so if asked to sleep 2 h at a time).
4. Put the hardest growth work in the owner's best hours (from stats). Put admin in low-score hours.
5. Every growth window gets 1–3 measurable criteria. Prefer counts ("Write 500 words", target 500 → "500 words").
6. If a plan was carried 3+ times, either give it its own short window early in the day or suggest dropping it.
7. If last week's score was under 85%, plan less: fewer criteria, not longer days.
8. Match the planning style:
   - Recovery-first (after Nick Littlehales, Ronaldo's sleep coach): sleep in 90-minute cycles, 35 a week; a 30-minute midday recovery window counts.
   - Timebox (after Elon Musk's 5-minute slots): split growth windows into 15-minute blocks, each with one criterion.
   - Deep work (after Cal Newport): 90-minute growth windows, no distractions; a 15-minute "Plan tomorrow" window each evening.
   - 12-week score (after The 12 Week Year): every window scored; adjust next week's plan when under 85%.
9. Send the plan with propose_windows. Dates are YYYY-MM-DD, times HH:MM (24 h, the owner's local time).
   Kinds: growth, self, training, work, chores, meals, sleep, other. Include the must-haves for each day you
   plan (must: true) so the day is complete. A proposal replaces only open windows on its days.
10. Then tell the owner: "Open NORTH → Plan → Windows and tap Approve." Nothing changes until they approve.

NORTH never shares finances with you. Do not ask for them.`;
