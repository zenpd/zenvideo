# Zen Guide

Zen Guide is an application-independent, deterministic nudge selector. It does
not know about a product's routes, components, jobs, or data model. Each host
application adapts its own state into the shared signal contract, then renders
the selected nudge with its preferred UI.

The core is plain JavaScript with no React, browser, or service dependency.

## Contract

Call `selectNudge` with an application and surface identity and zero or more
semantic signals:

```js
import { selectNudge } from "@zenvideo/zen-guide";

const nudge = selectNudge({
  appId: "my-app",
  surfaceId: "upload-form",
  signals: [
    {
      type: "input",
      key: "missing-destination",
      subject: "Destination",
      detail: "No destination has been selected.",
      recommendation: "Choose a destination before continuing.",
    },
    {
      type: "in_progress",
      subject: "Upload",
    },
  ],
});
```

The result is the highest-priority applicable signal, or `null`:

```js
{
  id: "my-app:upload-form:missing-destination",
  type: "input",
  tone: "correction",
  title: "Check",
  message: "Destination needs an update. No destination has been selected. Choose a destination before continuing."
}
```

## Signal types and priority

| Type | Default priority | Typical use |
|---|---:|---|
| `error` | 100 | A task failed and needs recovery |
| `input` | 90 | A required value is missing or invalid |
| `review` | 80 | The user needs to review a result |
| `expiring` | 75 | An item is nearing a retention deadline |
| `attention` | 70 | A relevant condition deserves attention |
| `queued` | 60 | Work is waiting to start |
| `in_progress` | 50 | Work is underway |
| `completed` | 40 | Work finished and a next step may help |
| `empty` | 30 | A collection or search has no matching results |
| `ready` | 20 | The current task can proceed |

Signals accept `key`, `subject`, `detail`, and `recommendation`. Review signals
can include `count` and `itemLabel`; expiry signals can include `daysRemaining`.
An optional `priority` can adjust ordering for a particular integration. An
optional `action` (`{ label, href }`) gives the host UI a user-controlled link;
the engine never follows it.

## Integration boundary

An application-specific adapter should:

1. Read only the application state it already owns.
2. Map that state to the shared signal types.
3. Supply concise, accurate context and a stable `key`.
4. Call `selectNudge` and render the result in the host application's UI.
5. Keep all actions explicit and user initiated.

The core does not read the DOM, inspect page content, call an AI model, transmit
data, or execute an action. Its result is presentation guidance only.
