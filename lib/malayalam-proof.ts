import proof from "../content/proof.ml.json";
import { makeScenes } from "./proof-scenes";

// These names use only seven consonants and two optional vowel signs.
const shapes = proof.scenes.map(scene => scene.shape);
const consonants = new Set(shapes.filter(shape => /^\p{L}$/u.test(shape)));
const signs = new Set(shapes.filter(shape => /^\p{M}$/u.test(shape)));

export function splitMalayalam(word: string) {
  const units = [];
  for (let i = 0; i < word.length;) {
    const start = i;
    if (!consonants.has(word[i++])) throw new Error("Unexpected letter in " + word);
    if (signs.has(word[i])) i++;
    const native = word.slice(start, i);
    units.push({ native, shapes: [...native] });
  }
  return units;
}

export const { scenes, practice } = makeScenes(proof, splitMalayalam);
export const places = proof.places;
