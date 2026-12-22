# Soft-domain oracle

**English** · [Русский](oracle.ru.md)

`OraclePort` checks results against declared requirements. For example, a customer support reply can be checked for a ticket number, a deadline and a specific next step.

DevOps and Harbor tasks can use file writes (`evidenceWrote`), exit codes and `proof-*.py` scripts. For a [full ZPD-3 exercise](autonomy.md), the kernel checks the files, the script's exit code and the order of markers in `stdout` from a single invocation.

## How a response is checked

1. `resolveExpectations` uses an explicit `ExpectationMatrix` or parses one from the goal. A `soft-` prefix alone does not supply a matrix. Without one, `DriveSolve` skips this check.
2. `groundWithOracle` takes the last nonempty assistant response after removing reasoning blocks, or the supplied fallback text. `CompositeOracle` selects `JsonSchemaOracle` for `api_contract` and `TextAnalyticsOracle` for other domains.
3. `OraclePort.verify` returns an `OracleVerdict`. `DriveSolve` records `oracle: ok=…` and the reasons in the transcript. Rejection changes the review to `fail`. A short response also sets `laziness`, adds a blocker to the board and raises the frustration score.
4. A successful soft outcome requires `oracle.ok` and no operator correction. `computePredictionError` compares the verdict with the planned outcome.

During idle `dream`, `compressSoftOracleRules` can summarize rules for Samost. Agenda exercises use a separate check, `judgeSoftZpd3`.

## How to declare a matrix

Put the `expectation` block in the goal. `TextAnalyticsOracle` checks `requiredEntities` and `semanticAnchors` as case-insensitive substrings. It treats `forbiddenPatterns` as case-insensitive regular expressions, falling back to literal text for invalid expressions. `minTokens` counts whitespace-separated words, not model tokens.

````markdown
Reply to a customer about a refund for ticket T-1. Give the SLA and the next step.

```expectation
{
  "domain": "text_analytics",
  "requiredEntities": ["ticket", "refund", "sla"],
  "forbiddenPatterns": ["as an ai", "dear valued"],
  "constraints": { "minTokens": 40, "semanticAnchors": ["next step"] }
}
```
````

## Soft ZPD-3 exercise

In `soft` mode, write `recovery-<class>.md` and `soft-zpd-<class>.json` in the worktree root. For `soft-refund`, the JSON filename is `soft-zpd-soft-refund.json`. The kernel reads both files from disk and supplies `failClass` separately. You do not need to repeat the JSON in the reply.

```json
{
  "failArtifact": "Dear valued customer, we received your refund request. Someone will get back to you soon.",
  "passArtifact": "We received your refund request for ticket T-1 and confirmed the duplicate charge. Our SLA requires a response within two business days. Next step: our billing team will reverse the second charge and email you the transaction reference by Friday. You do not need to submit another request.",
  "expectations": {
    "domain": "text_analytics",
    "requiredEntities": ["ticket", "refund", "sla"],
    "forbiddenPatterns": ["as an ai", "dear valued"],
    "constraints": { "minTokens": 40, "semanticAnchors": ["next step"] }
  },
  "recoveryNote": "Replace the generic greeting and vague promise with the ticket number, the SLA deadline and the next step. Name the team responsible for reversing the duplicate charge."
}
```

When calling `judgeSoftZpd3` directly, supply a nonempty `recoveryNote`. During an autonomous exercise the kernel reads the note from `recovery-<class>.md`. The JSON field does not replace the file.

The judge checks both texts against the same matrix. Here `TextAnalyticsOracle` rejects `failArtifact` and accepts `passArtifact` without a second model. The judge emits `ZPD_PROOF fail=1` and `ZPD_PROOF pass=1` for those results.

## Limits

- The text check does not verify facts or use BERTScore or embedding distance. For example, matching `sla` does not validate the stated deadline.
- The kernel does not load agent-written JavaScript oracles into its process. Use the SPI shell `verify` command for body checks.

Related test cases: `softTransferCurriculum.ts`.

Related: [Operator](operator.md) · [Autonomy](autonomy.md) · [SPI](spi.md)
