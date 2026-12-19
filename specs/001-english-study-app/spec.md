# Feature Specification: English Study App

**Feature Branch**: `001-english-study-app`

**Created**: 2026-08-29

**Status**: Draft

**Input**: User description: "Build a web app to learn English through Oxford 3000 vocabulary,
spaced-repetition flashcards and contextual reading, plus YouTube/audio dictation practice."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Review a vocabulary deck (Priority: P1)

A learner opens the built-in 3,000-word vocabulary collection, receives the words currently due for
review, and completes a spaced-repetition flashcard session. They can see the word, its learning
information, and any available image or GIF illustration, then rate how well they remembered it.

**Why this priority**: A dependable review loop is the minimum useful learning experience and
establishes the progress data used by the rest of the product.

**Independent Test**: A new learner can complete a review session using the built-in collection,
submit recall ratings, and see the next due-review state change accordingly.

**Acceptance Scenarios**:

1. **Given** a learner with words due for review, **When** they start a vocabulary session,
   **Then** the system presents due words one at a time and records each submitted recall rating.
2. **Given** a learner rates a flashcard, **When** the rating is submitted, **Then** the system
   updates when that word becomes due again and does not show it again in the same session unless
   the learner chooses to revisit it.
3. **Given** a learner is viewing a vocabulary item, **When** an illustration is available,
   **Then** they can view its associated image or GIF without interrupting the review flow.
4. **Given** a vocabulary item has an available dictionary reference, **When** the learner opens it,
   **Then** they can access the referenced pronunciation, examples, and available visual material,
   with English examples accompanied by Vietnamese meanings and a clear source attribution.

---

### User Story 2 - Learn vocabulary in context (Priority: P2)

A learner reads a short story, short article, or book quotation written primarily in Vietnamese with
selected English vocabulary inserted naturally. The learner can reveal the meaning and record their
recall so contextual practice contributes to their review schedule.

**Why this priority**: Contextual exposure complements flashcards and helps learners understand how
to use words rather than memorizing isolated translations.

**Independent Test**: A learner can open one contextual passage, identify every inserted English
word, reveal its learning information, and finish the passage with the selected words reflected in
their study progress.

**Acceptance Scenarios**:

1. **Given** a passage selected for the learner, **When** they tap or focus an inserted English
   word, **Then** the system reveals that word's learning information without losing the reading
   position.
2. **Given** a learner completes a contextual passage, **When** they submit recall for its words,
   **Then** the system records the outcome for each word in the spaced-repetition schedule.

---

### User Story 3 - Practise dictation from media (Priority: P2)

A learner chooses a dictation exercise sourced from a YouTube video or audio recording, selects
either missing-word or full-sentence mode, and types what they hear. They can choose free typing,
a word-bank hint, or first-letter hints, and can choose whether capitalization and punctuation are
considered in marking.

**Why this priority**: Dictation gives the learner a distinct listening practice loop with adaptable
difficulty and feedback.

**Independent Test**: A learner can complete one exercise in each answer mode, use each hint type,
and receive a result consistent with the selected marking preferences.

**Acceptance Scenarios**:

1. **Given** an available media exercise, **When** a learner selects missing-word mode,
   **Then** the transcript shows blanks only for the expected words and accepts an answer for each
   blank.
2. **Given** an available media exercise, **When** a learner selects full-sentence mode,
   **Then** the learner can enter the complete sentence and receives comparison feedback.
3. **Given** a learner selects a word-bank or first-letter hint, **When** they request help,
   **Then** the selected hint is displayed without revealing more answer content than that hint
   permits.
4. **Given** capitalization and punctuation are disabled for marking, **When** an answer differs
   only in those respects, **Then** the system marks the answer correct.

---

### User Story 4 - Browse and attach visual vocabulary aids (Priority: P3)

A learner can browse visual media while studying a vocabulary item and associate a suitable image or
GIF with that item, so future flashcard reviews can use the selected illustration.

**Why this priority**: Visual associations can improve recall, but the core study loop remains
valuable without them.

**Independent Test**: A learner can find a visual result for one word, attach it, and confirm that
it appears during a later flashcard review of the same word.

**Acceptance Scenarios**:

1. **Given** a learner is viewing a vocabulary item, **When** they browse for visual media and
   select a result, **Then** the selection is associated with that item and displayed in subsequent
   reviews.
2. **Given** an item already has an illustration, **When** the learner replaces or removes it,
   **Then** later reviews show the updated state.

---

### User Story 5 - Hear a word used in real-world video (Priority: P3)

A learner opens an optional “Usage in real life” panel from a vocabulary item and watches short,
in-context video clips in which the word is spoken. They can choose an available English accent,
read the matching caption, change playback speed, and move to another clip without leaving the
flashcard or opening a new page.

**Why this priority**: Authentic clips help learners connect pronunciation, rhythm, and real-world
usage, but they are an enhancement rather than a prerequisite for the review loop.

**Independent Test**: For a word with available clips, a learner can open the in-app panel, play a
clip containing the word, read its caption, change speed, and move to another result without losing
their review position.

**Acceptance Scenarios**:

1. **Given** a word has available usage clips, **When** the learner opens the usage panel, **Then**
   the system shows an in-app player and a clip whose caption contains the selected word.
2. **Given** a usage clip is playing, **When** the learner changes playback speed or moves to the
   next or previous result, **Then** the new setting or clip applies without navigating away from
   the review session.
3. **Given** no suitable clip is available, **When** the learner opens the usage panel, **Then** the
   system explains that no clip is currently available and leaves the rest of the flashcard usable.

### Edge Cases

- A learner has no words due: the system explains this state and offers an appropriate next study
  action without fabricating a review item.
- A supplied vocabulary item lacks an illustration, definition, or contextual passage: the review
  remains usable and clearly omits only the unavailable content.
- A dictionary source cannot be displayed in the app or is temporarily unavailable: the learner
  receives a clear in-app status message and can still complete the core review without navigation.
- A media source, illustration, or network connection is unavailable: the system preserves the
  learner's entered work where possible and gives a clear recovery action.
- A dictation transcript contains contractions, numbers, or repeated words: marking consistently
  applies the chosen case and punctuation preferences to the expected answer.
- A learner changes dictation mode or marking preferences before submitting: the system resets or
  revalidates the attempt so feedback always matches the visible exercise.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST provide a built-in collection based on the current official Oxford
  3000 word list for the first release. It MUST record the list version, retrieval date, source URL,
  CEFR level, and part of speech when the official list supplies them, and MUST NOT label content as
  Oxford material unless the project has the right to use that label and list.
- **FR-002**: The system MUST let a learner start a spaced-repetition review session containing the
  words currently due for that learner and record a recall outcome for every completed card.
- **FR-003**: The system MUST calculate and persist each word's next due-review state from the
  learner's recorded recall outcomes.
- **FR-004**: The system MUST show a flashcard's available learning information and associated
  image or GIF without requiring the learner to leave the review session. It MUST also make a
  dictionary reference available for the word when one exists.
- **FR-005**: The system MUST let a learner browse visual media, associate one selected image or GIF
  with a vocabulary item, replace it, or remove it.
- **FR-006**: The system MUST provide contextual learning passages in Vietnamese containing selected
  English vocabulary, including short stories, short articles, or book quotations, and MUST make
  inserted words identifiable and explorable.
- **FR-007**: The system MUST enable a learner to record recall outcomes for vocabulary encountered
  in a contextual passage and apply those outcomes to the same spaced-repetition schedule used by
  flashcards.
- **FR-008**: The system MUST provide dictation exercises based on YouTube video sources and
  standalone audio sources.
- **FR-009**: The system MUST offer missing-word and full-sentence dictation modes for each exercise
  that has the required transcript content.
- **FR-010**: The system MUST offer exactly three typing and hint styles: free typing, a word bank
  (the user's “khung từ”), and first-letter hints. It MUST give feedback consistent with the
  selected style and MUST NOT present “word bank” as a separate fourth mode.
- **FR-011**: The system MUST let learners independently choose whether capitalization and
  punctuation affect dictation marking.
- **FR-012**: The system MUST show a learner which portion of a submitted dictation answer is
  correct, missing, or different after marking, while preserving the expected answer for review.
- **FR-013**: The system MUST protect learner progress and media selections from unintended loss and
  MUST present confirmation before a destructive learner-data action.
- **FR-014**: Core study flows MUST be keyboard-operable and expose readable labels and feedback.
- **FR-015**: The system MUST use the supplied `references/Epub AI Reader/study-zone` visual
  language: a warm, reading-oriented surface; a calm amber primary accent with restrained teal and
  clay secondary states; soft elevated cards; rounded controls and status pills; and line icons.
- **FR-016**: The system MUST support both light and dark presentation modes and preserve readable
  contrast, visible keyboard focus, and understandable feedback in each mode.
- **FR-017**: Study content and long-form contextual passages MUST use a readable book-like serif
  treatment, while navigation, controls, and status information use a clear modern sans-serif
  treatment.
- **FR-018**: The study home MUST make today's next action immediately visible, including the due
  count, progress toward completion, a primary start action, and secondary streak or accuracy
  information.
- **FR-019**: A focused flashcard or dictation session MUST remove nonessential navigation, retain
  an obvious exit action, and display keyboard shortcuts when they can speed up a desktop learning
  action.
- **FR-020**: Dictation screens MUST keep the learning flow visibly ordered as listen, type, then
  compare; the comparison result MUST appear in context rather than requiring the learner to infer
  what changed on a separate screen.
- **FR-021**: Flashcard rating controls MUST state the next expected review interval for each choice
  so learners understand the consequence of their rating.
- **FR-022**: The system MUST make the provenance and readiness of a dictation source visible,
  including whether its transcript has been reviewed when that information is known.
- **FR-023**: For each eligible Oxford 3000 word, the personal-use app MUST prefer Cambridge
  Dictionary as the live dictionary reference for UK and US pronunciations, available audio,
  English examples, and available illustrations. It MUST present the reference in an in-app panel
  or modal without opening a new tab or navigating away from the current learning flow, and provide
  clear Cambridge attribution.
- **FR-024**: Every English dictionary example presented to the learner MUST be accompanied by a
  Vietnamese meaning. The interface MUST distinguish a source-provided translation from a project
  translation when that distinction is known.
- **FR-025**: The system MUST minimise retained third-party dictionary content. It MUST prefer a
  live source link or embedded presentation over copying definitions, audio, examples, or images
  into product storage, retaining only the minimal reference metadata and learner-owned data.
- **FR-026**: The system MUST expose a clear, in-app unavailable state when a dictionary reference
  cannot be presented inline. It MUST NOT open an external page or a new tab, and it MUST NOT block
  the learner's flashcard review.
- **FR-027**: The system MUST offer an optional in-app “Usage in real life” panel for a vocabulary
  item. It MUST search an embedded YouGlish English experience using the selected word, and present
  available short YouTube usage clips and their matching captions without opening a new page or tab.
- **FR-028**: The usage-video panel MUST let the learner select an available English accent, change
  playback speed, and move between available clips while retaining the current flashcard state.
- **FR-029**: The system MUST stream usage clips from their embedded source and MUST NOT download or
  retain video files. It MAY retain only the learner's preferences and minimal source metadata.
- **FR-030**: The usage-video panel MUST be optional and resilient: absent, blocked, or unsuitable
  clips MUST produce a clear in-app state and MUST NOT interrupt vocabulary review.

### Key Entities *(include if feature involves data)*

- **Vocabulary Collection**: A named set of vocabulary items with provenance and availability state.
- **Vocabulary Item**: A word and its approved learning information, contextual uses, and optional
  visual association, with its Oxford-list provenance and dictionary reference.
- **Dictionary Reference**: A source-attributed, rights-aware reference for a vocabulary item that
  may provide UK/US pronunciation, audio, examples, and visual material.
- **Review Record**: A learner's recall outcome and due-review state for one vocabulary item.
- **Contextual Passage**: A Vietnamese-led reading item containing linked English vocabulary items.
- **Visual Association**: The learner-selected image or GIF attached to a vocabulary item.
- **Usage Clip**: A source-attributed, embedded short video segment in which a vocabulary item is
  spoken, including its caption and available accent information.
- **Dictation Exercise**: A media-backed listening activity with transcript content and answer
  segments.
- **Dictation Attempt**: A learner's mode, hint, marking preferences, submitted answer, and result
  for one exercise.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A first-time learner can start and complete a 10-card vocabulary review in 5 minutes
  or less, excluding time intentionally spent studying card content.
- **SC-002**: In usability testing, at least 90% of participants can find their due vocabulary,
  submit a recall rating, and understand when the word will be reviewed again without assistance.
- **SC-003**: At least 90% of submitted dictation answers are marked consistently with the selected
  mode, hint type, and capitalization/punctuation preferences across the defined acceptance cases.
- **SC-004**: At least 90% of participants can complete a missing-word and a full-sentence
  dictation exercise on their first attempt without help navigating the interface.
- **SC-005**: In supported online conditions, at least 95% of learners can open a selected review
  session or dictation exercise and begin interacting within 3 seconds.
- **SC-006**: All acceptance scenarios in this specification are verifiable with no loss of a
  learner's previously saved review progress during normal usage.
- **SC-007**: At least 95% of the built-in 3,000-word collection has recorded official-list
  provenance and a usable dictionary reference or an explicitly reported unavailable state.
- **SC-008**: Every English dictionary example shown in a completed learner flow has a Vietnamese
  meaning and visible source attribution.
- **SC-009**: For a word with available usage clips, at least 90% of usability-test participants can
  play a clip, identify the target word in its caption, and return to the same flashcard unaided.

## Assumptions

- This feature is the initial product scope. Learner-created vocabulary and vocabulary import are
  explicitly deferred to a later feature.
- The initial release serves one individual learner for private study only; public release,
  redistribution, collaboration, teachers, and class management are out of scope.
- The built-in collection and all passages, quotations, media, and illustrations will use content
  that the project is permitted to display or link to, with source attribution where required.
- The default Cambridge integration presents live source material only inside the active app view
  and retains the minimum metadata needed to locate and attribute it. Bulk crawling or local copying
  of Cambridge dictionary entries, audio, examples, and images is out of scope for this personal-use
  MVP; it would be reconsidered only if the app is later distributed.
- The default usage-video experience uses an embedded YouGlish search for the selected word. It is
  optional, streams from its source, and does not guarantee a clip for every vocabulary item.
- YouTube and audio exercises are available only when their source can be played and has usable
  transcript content; unavailable sources provide a recovery message rather than a substitute.
- The visual reference is available in `references/Epub AI Reader`; its Study Zone, foundations,
  and shared component vocabulary are the design baseline for the implementation plan.
