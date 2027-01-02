// A word about what was just done, said on the screen the rider goes to next, until they leave it.
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";

export interface Word {
  text: string;
  bad?: boolean;
}
let next: Word | null = null;
export const tell = (word: Word) => void (next = word);
export function useTold() {
  const [word, setWord] = useState<Word | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (next) setWord(next);
      next = null;
      return () => setWord(null);
    }, []),
  );
  return { word, clear: () => setWord(null) };
}
