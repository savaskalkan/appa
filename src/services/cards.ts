// A deck can be dropped into the app's Documents folder as cards.json: an array of
// { text, english, casual?, better?, count? }. It is imported once and the file is removed.
import { File, Paths } from 'expo-file-system';
import { StudyCard, importStudyCards } from '../db/store';

const isCard = (c: any): c is StudyCard => typeof c?.text === 'string' && c.text.trim() !== '' && typeof c?.english === 'string' && c.english.trim() !== '';

export function importCardsFile(): number {
  const file = new File(Paths.document, 'cards.json');
  if (!file.exists) return 0;
  try {
    const cards = (JSON.parse(file.textSync()) as unknown[]).filter(isCard);
    importStudyCards(cards);
    file.delete();
    return cards.length;
  } catch (e) {
    console.warn('cards.json could not be imported', e);
    return 0;
  }
}
