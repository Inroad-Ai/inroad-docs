# ADR 0017: Browser speech recognition for Talk to Inroad

Status: Proposed

## Context

People can talk to Inroad instead of typing: in the Ask panel and when a
founder describes a product. Something has to turn speech into text. Audio is
sensitive personal data, and a server that receives it has to secure it, keep
or delete it, and explain what it does with it.

## Decision

`inroad-web` uses the speech recognition built into the browser (the Web
Speech API). The code is in `hooks/useSpeechInput.ts`, `lib/ask/speech.ts`,
`components/composed/ask/TalkView.tsx` and
`components/composed/onboarding/ProductInputs.tsx`.

- The browser listens and returns text. In Chrome, the Web Speech API sends
  the audio to Google to do this. Other browsers may use their own vendor's
  service.
- Inroad never receives or stores audio. Only the text reaches the API, the
  same way typed text does.
- The microphone is hidden where the browser does not support speech
  recognition. Typing always works.
- The Talk screen and the product form say that the browser does the
  listening or turns speech into words.
- Words are sent only when the person presses a button to send them, and
  anything that changes data still needs a yes on screen.

## Consequences

- Positive: no audio upload, storage or retention to build or secure, and no
  cost per minute.
- Negative: the audio can go to a third party chosen by the browser, under
  that vendor's terms, which Inroad does not control.
- Negative: support and accuracy differ between browsers, and some have no
  voice input at all.

## Alternatives considered

- **A paid speech-to-text API.** More even accuracy across browsers, but it
  costs money for each minute, and the audio would pass through Inroad's
  servers, which would then have to protect it and decide whether to store it.
