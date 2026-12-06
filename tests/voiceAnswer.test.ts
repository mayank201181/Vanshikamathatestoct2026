import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MIC_BLOCKED_MESSAGE,
  appendSpokenText,
  cleanFinalTranscript,
  getSpeechRecognitionConstructor,
  mapSpeechError,
  shouldHideVoiceAnswer,
} from "../lib/speechText.ts";

test("cleanFinalTranscript capitalises first letter and converts spoken punctuation", () => {
  assert.equal(
    cleanFinalTranscript("sound travels as vibrations full stop"),
    "Sound travels as vibrations.",
  );
  assert.equal(
    cleanFinalTranscript("in solids comma particles are close together full stop"),
    "In solids, particles are close together.",
  );
  assert.equal(
    cleanFinalTranscript("why does pitch depend on frequency question mark"),
    "Why does pitch depend on frequency?",
  );
  assert.equal(
    cleanFinalTranscript("first point full stop second point full stop"),
    "First point. Second point.",
  );
});

test("cleanFinalTranscript never alters subject terms, decimals, or abbreviations", () => {
  assert.equal(
    cleanFinalTranscript("the time period is 0.5 seconds full stop"),
    "The time period is 0.5 seconds.",
  );
  assert.equal(
    cleanFinalTranscript("chlorophyll absorbs light e.g. red and blue full stop"),
    "Chlorophyll absorbs light e.g. red and blue.",
  );
});

test("appendSpokenText appends with a space and never wipes typed text", () => {
  assert.equal(appendSpokenText("", "hello world full stop"), "Hello world.");
  assert.equal(
    appendSpokenText("First sentence.", "second sentence full stop"),
    "First sentence. Second sentence.",
  );
  assert.equal(
    appendSpokenText("First clause", "continues here full stop"),
    "First clause continues here.",
  );
  assert.equal(appendSpokenText("Keep typed text", "   "), "Keep typed text");
});

test("mapSpeechError returns exact blocked message and silences benign codes", () => {
  assert.equal(mapSpeechError("not-allowed"), MIC_BLOCKED_MESSAGE);
  assert.equal(mapSpeechError("service-not-allowed"), MIC_BLOCKED_MESSAGE);
  assert.equal(
    MIC_BLOCKED_MESSAGE,
    "Microphone blocked — allow it in the browser settings, or type your answer.",
  );
  assert.equal(mapSpeechError("no-speech"), null);
  assert.equal(mapSpeechError("aborted"), null);
});

test("getSpeechRecognitionConstructor detects standard, webkit, or unsupported browsers", () => {
  class FakeSpeech {}
  assert.equal(getSpeechRecognitionConstructor({ SpeechRecognition: FakeSpeech }), FakeSpeech);
  assert.equal(getSpeechRecognitionConstructor({ webkitSpeechRecognition: FakeSpeech }), FakeSpeech);
  assert.equal(getSpeechRecognitionConstructor({}), null);
  assert.equal(getSpeechRecognitionConstructor(undefined), null);
});

test("shouldHideVoiceAnswer respects exact/numeric flags and subject modes", () => {
  assert.equal(shouldHideVoiceAnswer({ id: "q1", question: "Explain the causes." }), false);
  assert.equal(shouldHideVoiceAnswer({ id: "q2", exact: true }), true);
  assert.equal(shouldHideVoiceAnswer({ id: "q3", answer: { exact: true } }), true);
  assert.equal(shouldHideVoiceAnswer({ id: "q4", numeric: true }), true);

  // Maths mode: show on prose explanation, hide on pure calculation/algebra
  assert.equal(
    shouldHideVoiceAnswer(
      {
        id: "m1",
        question: "Explain why 1/3 + 1/4 is not equal to 2/7.",
        modelAnswer:
          "You cannot add fractions with different denominators directly because the parts are different sizes; you must first convert both fractions to a common denominator.",
      },
      "maths",
    ),
    false,
  );
  assert.equal(
    shouldHideVoiceAnswer(
      {
        id: "m2",
        question: "Expand and simplify (2x + 1)(x - 3)(x + 5) completely.",
        modelAnswer: "2x^3 + 5x^2 - 28x - 15",
      },
      "maths",
    ),
    true,
  );

  // English mode: show on essay/analysis, hide on SPaG / proofreading / punctuation
  assert.equal(
    shouldHideVoiceAnswer(
      { id: "e1", question: "How does Shakespeare present ambition in Macbeth?" },
      "english",
    ),
    false,
  );
  assert.equal(
    shouldHideVoiceAnswer(
      { id: "spg-qa-1", question: "Explain the difference between a phrase and a clause." },
      "english",
    ),
    true,
  );
  assert.equal(
    shouldHideVoiceAnswer(
      { id: "e2", question: "Find the comma splice in the draft and correct it in two different ways." },
      "english",
    ),
    true,
  );

  // Language mode: show ONLY when English answer is expected
  assert.equal(
    shouldHideVoiceAnswer(
      {
        id: "l1",
        question: "Read the passage and answer in English: 我有两个好朋友。",
        modelAnswer: "She has two good friends who both wear glasses and enjoy reading.",
      },
      "language",
    ),
    false,
  );
  assert.equal(
    shouldHideVoiceAnswer(
      {
        id: "l2",
        question: "Write 3 sentences in Spanish about your favourite sport.",
        modelAnswer: "Mi deporte preferido es el baloncesto porque juego con mis amigos.",
      },
      "language",
    ),
    true,
  );
  assert.equal(
    shouldHideVoiceAnswer(
      {
        id: "l3",
        question: "Translate into Simplified Mandarin: I went to Beijing.",
        modelAnswer: "我去了北京。",
      },
      "language",
    ),
    true,
  );

  // CS mode: show on prose explanation, hide on code/SQL writing
  assert.equal(
    shouldHideVoiceAnswer(
      { id: "c1", question: "Distinguish between validation and verification." },
      "cs",
    ),
    false,
  );
  assert.equal(
    shouldHideVoiceAnswer(
      { id: "c2", question: "Write CIE 0478 pseudocode to search a 1D array." },
      "cs",
    ),
    true,
  );
});
