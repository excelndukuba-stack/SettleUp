export function capitalizeName(value) {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/(^|[\s'’\-\u2010-\u2015])([^\s'’\-\u2010-\u2015]+)/gu, (_, separator, word) => {
      const normalizedWord = word === word.toLocaleUpperCase()
        ? word.toLocaleLowerCase()
        : word;
      return `${separator}${normalizedWord.charAt(0).toLocaleUpperCase()}${normalizedWord.slice(1)}`;
    });
}
