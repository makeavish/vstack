# Evaluating writing

Use the same prompt and model settings for every version. Start a fresh session for each draft. Give the writer only the prompt from [evals.json](evals.json) and the assigned skill text. Leave out the skill text for the baseline. Keep the original prompts and drafts unchanged.

## Run a blind comparison

Run the following from this directory with Python 3.10 or newer. The script prepares files and checks results locally. You choose and run the model.

1. Make a new run directory outside the repository. Put each response in `answers/<eval id>/<variant>.md`, for example `answers/9/previous.md`, `answers/9/revised.md` and `answers/9/none.md`. Use the same variants for every prompt.
2. Run `python3 evaluate.py prepare "$RUN" --paired`. Each packet gets anonymous labels. The second pass reverses the order and changes the labels.
3. Give each file in `$RUN/packets/` to a separate judge in a fresh session. Keep the answer key, other files and prior ratings private. Save only the returned JSON in `$RUN/results/` under the same stem, for example `facts-9-1.json`.
4. Run `python3 evaluate.py score "$RUN"`. Missing judgments, changed drafts and excerpts that cannot be found in the source or answer stop scoring. Inspect the cited evidence in `scores.json` before accepting a verdict.

## Interpret the results

- **Facts.** Test boundaries, omissions, scope, causes and new commitments. If the source says “10 minutes or less,” try exactly 10. If a runbook says to check lag, the measurement alone cannot establish the address a customer currently sees.
- **Usefulness.** Check whether this reader can use the answer as requested. A draft announcement with an empty contact field still needs work.
- **Prose.** Each judge considers just one of clarity, rhythm, vocabulary or economy. Equally effective drafts can tie. A field name can be ideal for an engineer and useless to a customer.

A draft is ready only when every fact and reader check passes in every review. A missing required term or unanimous failure on any one check blocks it. Other uncertainties go to review. Keep the evidence for disputed calls. Resolve them against the source before publishing.

`comparison.json` counts ready, blocked and disputed drafts. Its style comparisons are diagnostic. Compare eligible drafts using `both_ready`. A rule preference requires agreement across orders. A shared tie and a split decision are different outcomes. Never use style points to offset a changed fact.

## Check the judge

Run `python3 evaluate.py controls "$TRIAL"` with a fresh directory. Judge the packets and run `python3 evaluate.py score "$TRIAL"` as above. Scoring reports any disagreement with [controls.json](controls.json) and exits unsuccessfully. Each substitution gives the old text, replacement and optionally the name of another variant to start from.

The 34 examples test known failure modes, including valid paraphrases. They are constructed checks. To measure real-world accuracy, ask an editor to label unseen examples before judging and report missed errors, false alarms and uncertain cases separately. When changing a rubric, keep both sets of results and regrade the same drafts.

Run the local tests with `python3 -B -m unittest discover -v`.

The method draws on [DocWriter’s rule comparisons](https://github.com/docwriter-org/plain-writing-skill/tree/7bd9f882262a242433fd8fb8a32bc9189fe1dc0a/evals) and [Shreya Shankar and Hamel Husain’s evaluator guidance](https://github.com/ai-evals-course/evals-skills). The reference checks use the [PostgreSQL monitoring documentation](https://www.postgresql.org/docs/current/monitoring-stats.html#MONITORING-PG-STAT-REPLICATION-VIEW) and the [NIST definition of the median](https://www.itl.nist.gov/div898/handbook/eda/section3/eda351.htm).
