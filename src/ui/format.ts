/** Two-digit counters, as in (01—05). */
export const two = (number: number): string => String(number).padStart(2, '0')

/** The letters in a title's longest word (its size fits that word to its column). */
export const longestWord = (text: string): number => Math.max(...text.split(/\s+/).map(word => word.length))
