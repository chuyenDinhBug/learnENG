type PresentableWord = {
  pos: string;
  definition?: string;
  usage?: string;
  context?: string;
};

export function meaningDescription(word: PresentableWord) {
  return word.usage || word.definition || `${word.pos} · giải thích ngắn phục vụ việc nhớ từ.`;
}

export function exampleHeading(_word: PresentableWord) {
  return 'Ví dụ thực tế';
}
