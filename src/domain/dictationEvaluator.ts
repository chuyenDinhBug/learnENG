export type HintMode = 'free' | 'bank' | 'first-letter';
export type DictationOptions = { ignoreCase: boolean; ignorePunctuation: boolean };

function normalize(value: string, options: DictationOptions) {
  let output = value.trim().replace(/\s+/g, ' ');
  if (options.ignoreCase) output = output.toLocaleLowerCase();
  if (options.ignorePunctuation) output = output.replace(/[.,!?;:'"()-]/g, '');
  return output;
}

export function evaluateDictation(input: string, expected: string, options: DictationOptions) {
  const actual = normalize(input, options).split(' ').filter(Boolean);
  const target = normalize(expected, options).split(' ').filter(Boolean);
  const remaining = [...actual];
  const missing = target.filter(word => {
    const index = remaining.indexOf(word);
    if (index < 0) return true;
    remaining.splice(index, 1); return false;
  });
  return { correct: normalize(input, options) === normalize(expected, options), missing, unexpected: remaining, normalizedExpected: target.join(' ') };
}

export function hintForDictation(expected: string, mode: 'word-frame' | 'first-letter') {
  return expected.replace(/[A-Za-z]+/g, (word) => mode === 'word-frame' ? '_'.repeat(word.length) : `${word[0]}${'_'.repeat(Math.max(0, word.length - 1))}`);
}
