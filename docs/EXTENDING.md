# Extending Symphony

## Add A Git Provider

Implement a provider adapter with PR creation, PR lookup, branch push compatibility, and merge-state lookup. GitHub through `gh` is the only MVP provider.

## Add A Model Provider

Implement `QualificationModelAdapter` or extend the local LLM HTTP adapter. New providers must return structured JSON and support retry behavior for malformed output.

## Add Validation Policies

Validation is centralized in `ValidationRunner`, `DiffInspector`, and `AcceptanceCriteriaChecker`. Add policy checks there so execution and PR commands share the same behavior.

## Add Notion Properties

Update the schema preset and mapper together. Do not overwrite human-authored fields. Prefer additive fields and comments for auditability.
