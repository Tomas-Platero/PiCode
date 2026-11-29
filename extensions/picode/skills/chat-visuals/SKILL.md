---
name: chat-visuals
description: Show figures, comparisons and data in the chat as a drawn card (key numbers, labels, bar charts, tables, expandable details) instead of plain text. Use when an answer compares options or measurements, reports numbers (times, sizes, counts, costs, coverage), or summarises results the user will scan, and when the user asks for a chart, a table or a visual.
---

# Chat visuals

PiCode's chat draws a fenced code block whose language is `picode-visual` as a card in the
theme's own colors. Use it when data reads better as a picture than as sentences: before/after
numbers, a comparison of options, build or test results, sizes, costs. Keep the explanation in
normal text around it; the card is for the numbers.

Do not use it for prose, code, or a single number that fits in a sentence.

## Format

The block holds one JSON object. Every part is optional, but at least one of `metrics`,
`badges`, `bars`, `table` or `details` must be there. Text is plain text (no Markdown, no HTML).

```picode-visual
{
  "title": "Build times after the cache change",
  "metrics": [
    { "label": "Full build", "value": "4m 12s", "change": "-30%", "tone": "good" },
    { "label": "Incremental", "value": "18s", "change": "-5%", "tone": "neutral" }
  ],
  "badges": [ { "label": "All tests pass", "tone": "good" } ],
  "bars": {
    "title": "Time by step",
    "unit": "s",
    "items": [
      { "label": "Compile", "value": 120 },
      { "label": "Bundle", "value": 60, "tone": "warning" }
    ]
  },
  "table": {
    "columns": ["Step", "Before", "After"],
    "rows": [["Compile", "180 s", "120 s"], ["Bundle", "70 s", "60 s"]]
  },
  "details": [ { "summary": "How it was measured", "text": "Five runs each, clean cache." } ]
}
```

- `tone` is one of `good`, `bad`, `warning`, `neutral` (default). Use it for meaning, not decoration:
  green for an improvement or a pass, red for a regression or a failure.
- `bars.items[].value` must be a number; bars are drawn against the largest value. Up to 24 bars.
- `table.rows` are arrays of cells in column order; up to 50 rows.
- Write real numbers you measured or read. Never invent data to fill a chart.
- The JSON must be valid: no comments, no trailing commas. A block that cannot be read is shown as
  plain text.
