export const selectQuizCelebration = (correct: number, total: number) => {
    if (correct * 100 >= total * 80) return "quiz-excellent";
    if (correct * 100 >= total * 50) return "quiz-progress";
    return "quiz-try-again";
};

export const selectStudyCelebration = (fullDeck: boolean, repeatedWords: number) => {
    if (fullDeck && repeatedWords === 0) return "deck-perfect";
    if (fullDeck && repeatedWords > 3) return "deck-review";
    return "study-complete";
};
