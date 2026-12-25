import { SarvamAIClient, type SarvamAI } from "sarvamai";
import type story from "../content/books/koti-chennaya-1.events.json";

export type Part = (typeof story.parts)[number];

export function retellingClient(key: string) {
  return new SarvamAIClient({
    apiSubscriptionKey: key,
    baseUrl: "https://api.sarvam.ai",
    logging: { silent: true },
    maxRetries: 0,
    timeoutInSeconds: 12,
  });
}

export function prismRequest(part: Part, text: string) {
  return {
    model: "sarvam-prism",
    state: `The story: ${part.summary}\n\nWhat the reader remembered: ${text}`,
    questions: Object.fromEntries(part.events.map((event) => [event.id, {
      type: "noul" as const,
      instructions: `Look only at what the reader remembered. Does it include this event, in any words or language, even if names or details are missing? Event: ${event.text}`,
    }])),
  };
}

export function readAnswers(part: Part, answers: SarvamAI.SystemOneResponse["answers"]) {
  const mentioned: string[] = [];
  for (const { id } of part.events) {
    const answer = answers[id];
    if (answer?.type !== "noul" || !Number.isFinite(answer.noul) || answer.noul < 0 || answer.noul > 1) {
      throw new Error("Invalid Prism answer");
    }
    if (answer.noul >= 0.5) mentioned.push(id);
  }
  return mentioned;
}
