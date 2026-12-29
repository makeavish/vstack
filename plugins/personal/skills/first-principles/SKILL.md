---
name: first-principles
description: Rethink a decision or a stuck problem from first principles. Use when the user asks to reason from the ground up, challenge an assumed requirement, or find a way forward after the usual fixes failed. Skip routine implementation, ordinary debugging, and requests to explain or derive a concept from first principles.
---

# First principles

Find the belief that narrows the user's choices. What would they do if it
weren't true?

## Separate the goal from the proposed solution

State the outcome in one sentence without naming a way to achieve it. Who
needs what, by when, and how would they know it worked? Translate words
like “scalable” into something observable. If the user has fixed a tool,
budget or deadline, solve within it. Distinguish a choice they've made from
an idea they're asking you to evaluate.

## Check what the plan depends on

Unpack claims like “we need this” and “everyone does it.” Check the
available records, code or measurements. Separate **facts** from
**assumptions** and say how you know each fact. Keep observations narrow.
“Three customers asked about single sign-on” is a reported observation.
“They won't buy without it” is a guess.

For a consequential decision, use these questions to check the belief
most likely to change the answer. Answer what you can from the evidence.

- What evidence supports it here?
- Where did it come from, and does the original reason still apply?
- Who benefits if we accept it? An incentive alone proves nothing.
- What observation would disprove it?
- If it were false, what option would open up?

Set unchecked claims aside. They may still be true. Keep safeguards and
obligations in force while their purpose or scope is unclear.

## Rebuild from the facts

For a recurring problem, compare a failure with a time things worked.
Ask why each step happened until you reach something you can change or a
gap in the evidence. If several causes fit, look for a way to tell them apart.

What is the smallest version that would still do the job? For a cost or
delay, split it into parts and work out a lower bound. Show the arithmetic
when you can. Check for hidden work like handling exceptions before counting
the gap as savings.

Start with the facts and real constraints. Look for three ways to reach
the goal that work differently. Could a step disappear altogether?
Identify what each option still assumes. If the constraints leave fewer
choices, say why.

Only then compare with the usual approach. What does it protect that you
missed? If it worked elsewhere, check whether the conditions that made it
work there hold here. Keep it if it holds up.

## Give a decision and a test

Lead with the recommendation in plain language. Show which fact or
assumption decided it. If evidence is thin, give a provisional answer.
Pick the cheapest reversible way to test the belief your recommendation
depends on most. Say what result would change your advice and what to do
then.

For a one-page breakdown, fill in the goal, the key beliefs one per line
with their status and evidence, the three options, and the decision and
test. For a narrow question, give just the part requested. A routine,
reversible choice usually needs only a sentence or two.

### Example — does the bakery need a second oven?

The bakery needs 120 rolls baked by 9 a.m. Its oven holds 40 rolls and
each batch takes 20 minutes including changeover. The first dough is
usually ready at 8:15.

**Try an earlier start before buying an oven.** Three batches take an
hour, so the first must go in by 8. We know when the dough is usually
ready. How early could it be ready? Shift prep 20 minutes earlier for one
morning and check when the last batch comes out. If the first batch
can't start by 8, compare renting oven space for one batch with buying
a second oven.
