import proof from "../content/proof.kn.json";
import { tokenize } from "./akshara";
import { readablePercent } from "./order";
import { syllables } from "./pages";
import { makeScenes } from "./proof-scenes";

export const { scenes, practice } = makeScenes(proof, word => tokenize(word).map(token => {
  if (token.type !== "syllable") throw new Error("Invalid story syllable in " + word);
  return token.syllable;
}));

export const places = proof.places;

const proofShapes = new Set(scenes.map(scene => scene.shape));

export function proofPagePercent(text: string, learned: ReadonlySet<string> = proofShapes) {
  return readablePercent(syllables(tokenize(text)), learned);
}
