export const DEFAULT_SPEECH_LANG = "en-GB";
export const DEFAULT_SILENCE_TIMEOUT_MS = 60_000;
export const MIC_BLOCKED_MESSAGE =
  "Microphone blocked — allow it in the browser settings, or type your answer.";

export type VoiceQuestionMode = "default" | "maths" | "english" | "language" | "cs";

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike | undefined;
}

export interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike | undefined;
}

export interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

export interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  onspeechstart?: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

/** Return the browser's SpeechRecognition constructor, or null if unsupported. */
export function getSpeechRecognitionConstructor(
  win: unknown = typeof window !== "undefined" ? window : undefined,
): SpeechRecognitionCtor | null {
  if (!win || typeof win !== "object") return null;
  const w = win as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  const ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  return typeof ctor === "function" ? (ctor as SpeechRecognitionCtor) : null;
}

/**
 * Light clean-up for a finalised speech chunk only:
 * - convert spoken "full stop", "comma", "question mark" to punctuation
 * - capitalise the first letter (when starting a sentence) and after sentence ends
 * Never rewrites or "corrects" subject vocabulary (e.g. "period" is left alone).
 */
export function cleanFinalTranscript(
  raw: string,
  { capitalizeStart = true }: { capitalizeStart?: boolean } = {},
): string {
  let text = raw.replace(/\s+/g, " ").trim();
  if (!text) return "";

  text = text
    .replace(/[.,?!]?\s*\bfull stop\b[.,?!]?/gi, ".")
    .replace(/[.,?!]?\s*\bcomma\b[.,?!]?/gi, ",")
    .replace(/[.,?!]?\s*\bquestion mark\b[.,?!]?/gi, "?");

  text = text
    .replace(/\s+([.,?])/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

  // Capitalise the next word after a sentence-ending "." or "?", leaving "e.g." / "i.e." intact.
  text = text.replace(
    /(\S*)([.?])(\s+)([a-z])/g,
    (full, word: string, punct: string, space: string, next: string) => {
      if (punct === "." && word.includes(".") && /(?:^|\.)[a-z]$/i.test(word)) {
        return full;
      }
      return `${word}${punct}${space}${next.toUpperCase()}`;
    },
  );

  if (capitalizeStart) {
    text = text.replace(/^([^a-zA-Z0-9]*)([a-z])/, (_, lead: string, ch: string) => `${lead}${ch.toUpperCase()}`);
  }

  return text;
}

/**
 * Append a finalised spoken chunk onto whatever text is already in the answer box.
 * Never wipes existing text; separates with a single space unless starting with punctuation.
 */
export function appendSpokenText(existing: string, spokenRaw: string, maxLength?: number): string {
  const trimmedEnd = existing.trimEnd();
  const capitalizeStart = trimmedEnd.length === 0 || /[.!?\n]$/.test(trimmedEnd);
  const cleaned = cleanFinalTranscript(spokenRaw, { capitalizeStart });
  if (!cleaned) return existing;

  let combined: string;
  if (!existing.trim()) {
    combined = cleaned;
  } else if (/^[.,?]/.test(cleaned)) {
    combined = `${trimmedEnd}${cleaned}`;
  } else if (/\s$/.test(existing)) {
    combined = `${existing}${cleaned}`;
  } else {
    combined = `${existing} ${cleaned}`;
  }

  if (typeof maxLength === "number" && maxLength > 0 && combined.length > maxLength) {
    return combined.slice(0, maxLength);
  }
  return combined;
}

/** Map Web Speech API error codes to short, calm inline messages (or null if silent). */
export function mapSpeechError(errorCode: string): string | null {
  switch (errorCode) {
    case "not-allowed":
    case "service-not-allowed":
      return MIC_BLOCKED_MESSAGE;
    case "audio-capture":
      return "No microphone found — check your device mic, or type your answer.";
    case "network":
      return "Voice input needs an internet connection — please type your answer.";
    case "no-speech":
    case "aborted":
      return null;
    default:
      return "Couldn't start voice input — please type your answer.";
  }
}

const MATHS_PROSE_PROMPT =
  /\b(explain|justify|give a reason|state why|why is|why does|why are|why can|why must|describe|compare|comment|interpret|critique|criticise|discuss|who is right|is [a-z]+ correct|spot the (error|mistake)|find the (error|mistake)|identify (both |the )?(error|mistake|errors|mistakes)|what (error|mistake)|in words|state (one|two|three) (reason|assumption|limitation|advantage|disadvantage)|prove that|show why)\b/i;

const ENGLISH_SPAG_PROMPT =
  /\b(spell|spelling|punctuat|apostroph|semicolon|semi-colon|comma splice|proofread|pace audit|spag|fix (the |five |four |three |two )?(error|mistake|punctuation|grammar|technical|sentence)|correct (the |five |four |three |two )?(error|mistake|punctuation|grammar|spelling|sentence)|rewrite\b[^.?!]{0,80}\b(correct(ly|ing)?|standard english|punctuation|fixing|errors?|flaws?|comma-spliced)|insert\b[^.?!]{0,40}\b(comma|apostrophe|punctuation|speech mark|quotation|colon|semicolon)|missing punctuation|add punctuation|capitalis|homophone|grammatical repair)\b/i;

const CS_CODE_PROMPT =
  /\b(write (a |an |the )?(optimised |complete )?(cie 0478 )?(python|sql|pseudocode|program|function|procedure|algorithm|query|code|script)|trace table|truth table|complete the (table|code|program|sql|pseudocode)|convert\b[^.?!]{0,50}\b(binary|hex|hexadecimal|denary))\b/i;

function isEnglishExpectedInLanguageApp(questionText: string, modelAnswer: string): boolean {
  const qs = questionText.replace(/\s+/g, " ");
  // Any prompt asking to write, translate, complete, conjugate, spell, or correct in the target language -> hide.
  if (/\b(in|into)\s+\**(simplified\s+)?(mandarin|chinese|pinyin|spanish|castilian)\b/i.test(qs)) return false;
  if (
    /\b(write|translate|rewrite|draft|compose|reply|respond|complete|conjugat|spelt|spell)\b[^.?!]{0,70}\b(spanish|chinese|mandarin|pinyin|characters|hanzi|dialogue|preterite|imperfect|subjunctive|verb forms?|tense forms?)\b/i.test(
      qs,
    )
  ) {
    return false;
  }
  if (
    /\b(correct(ed)?|fix|find the (two|three|four)?\s*mistakes?|spot and fix)\b[^.?!]{0,70}\b(spanish|chinese|mandarin|sentence|sentences|mistakes?|errors?|weather description)\b/i.test(
      qs,
    )
  ) {
    return false;
  }
  if (
    /\b(role-?play|blog post|article|artículo|correo|carta|diario|entrevista|informe|folleto|discurso|reseña|ensayo)\b/i.test(
      qs,
    ) &&
    !/\b(in|into)\s+\**english\b/i.test(qs)
  ) {
    return false;
  }
  // If the model answer contains Chinese characters, hide (expects target language).
  if (/[\u4e00-\u9fff]/.test(modelAnswer)) return false;

  const spWords = (
    modelAnswer.match(
      /\b(el|la|los|las|una|que|para|porque|tengo|estoy|muy|también|español|pero|como|con|por|del|al|más|sin|sobre|entre|hasta|desde|cuando|donde|todo|todos|mi|mis|su|sus|nuestro|nuestra|este|esta|estos|estas|hay|son|está|están|fue|era|tiene|tienen|puede|pueden|hacer|hace|hizo|quiero|creo|pienso)\b/gi,
    ) || []
  ).length;
  const enWords = (
    modelAnswer.match(
      /\b(the|and|that|with|for|from|this|they|their|which|because|she|he|her|his|was|were|have|has|had|are|not|but|about|when|where|into|more|than|both|between|uses|means|shows|however|although|while|would|should)\b/gi,
    ) || []
  ).length;
  if (spWords > enWords) return false;

  const asksEnglish =
    /\b(in|into)\s+\**english\b/i.test(qs) ||
    /\banswer\b[^.?!]{0,40}\benglish\b/i.test(qs) ||
    /\bexplain\s+(clearly\s+)?in\s+\**english\b/i.test(qs) ||
    /\btranslate\b[^.?!]{0,40}\binto\s+\**english\b/i.test(qs);
  if (asksEnglish) return true;

  if (
    enWords >= 8 &&
    enWords >= spWords * 3 &&
    /\b(explain|compare|contrast|analyse|analyze|reading|comprehension|difference|distinguish|why does|why is|what does)\b/i.test(
      qs,
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Hide voice input whenever spelling, exact form, numeric/algebraic entry,
 * target-language writing, or code syntax is what's being tested.
 */
export function shouldHideVoiceAnswer(
  question: unknown,
  mode: VoiceQuestionMode = "default",
): boolean {
  if (!question || typeof question !== "object") return false;
  const q = question as {
    id?: unknown;
    topicId?: unknown;
    question?: unknown;
    modelAnswer?: unknown;
    exact?: unknown;
    exactSpelling?: unknown;
    spelling?: unknown;
    numeric?: unknown;
    inputMode?: unknown;
    answerType?: unknown;
    answer?: { exact?: unknown; type?: unknown };
  };

  if (q.exact === true || q.exactSpelling === true || q.spelling === true) return true;
  if (q.answer && typeof q.answer === "object" && q.answer.exact === true) return true;
  if (q.numeric === true) return true;
  if (q.inputMode === "numeric" || q.inputMode === "decimal") return true;
  if (q.answerType === "numeric" || q.answerType === "number") return true;

  const qText = typeof q.question === "string" ? q.question : "";
  const modelText = typeof q.modelAnswer === "string" ? q.modelAnswer : "";
  const qId = typeof q.id === "string" ? q.id : "";
  const topicId = typeof q.topicId === "string" ? q.topicId : "";

  if (mode === "maths") {
    if (!MATHS_PROSE_PROMPT.test(qText)) return true;
    if (modelText) {
      const plain = modelText.replace(/\{\{[^}]+\}\}/g, " ");
      const words = (plain.match(/\b[a-zA-Z]{3,}\b/g) || []).length;
      if (words < 12) return true;
    }
    return false;
  }

  if (mode === "english") {
    if (topicId === "spag" || qId.startsWith("spg-")) return true;
    if (ENGLISH_SPAG_PROMPT.test(qText)) return true;
    return false;
  }

  if (mode === "language") {
    return !isEnglishExpectedInLanguageApp(qText, modelText);
  }

  if (mode === "cs") {
    if (CS_CODE_PROMPT.test(qText)) return true;
    if (/```/.test(modelText)) return true;
    return false;
  }

  return false;
}
