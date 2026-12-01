import studyComplete from "@/assets/celebrations/study-complete.png";
import quizExcellent from "@/assets/celebrations/quiz-excellent.png";
import quizProgress from "@/assets/celebrations/quiz-progress.png";
import quizTryAgain from "@/assets/celebrations/quiz-try-again.png";
import deckReview from "@/assets/celebrations/deck-review.png";
import deckPerfect from "@/assets/celebrations/deck-perfect.png";
import studyStreak from "@/assets/celebrations/study-streak.png";

const celebrations = {
    "study-complete": {
        image: studyComplete,
        title: "Bạn làm tốt lắm!",
        message: "Tiếp tục phát huy nhé.",
    },
    "quiz-excellent": {
        image: quizExcellent,
        title: "Tuyệt vời!",
        message: "Hãy tiếp tục chăm chỉ nhé.",
    },
    "quiz-progress": {
        image: quizProgress,
        title: "Khá ổn rồi!",
        message: "Hãy ôn tập để cải thiện hơn nhé.",
    },
    "quiz-try-again": {
        image: quizTryAgain,
        title: "Không sao cả!",
        message: "Cố gắng ôn tập nhiều hơn nhé.",
    },
    "deck-review": {
        image: deckReview,
        title: "Tuyệt vời!",
        message: "Hãy ôn lại những từ hay quên nhé.",
    },
    "deck-perfect": {
        image: deckPerfect,
        title: <span lang="ja">すごいね！</span>,
        message: "Hãy tiếp tục phát huy nhé!",
    },
};

type CelebrationProps =
    | { kind: keyof typeof celebrations }
    | { kind: "study-streak"; days: number };

export function HiyokoCelebration(props: CelebrationProps) {
    const isStreak = props.kind === "study-streak";
    const { image, title, message } = isStreak
        ? {
            image: studyStreak,
            title: <><strong className="tabular-nums">{props.days} ngày</strong> học liên tiếp rồi!</>,
            message: "Đừng để mất chuỗi nhé, mình buồn lắm đó!",
        }
        : celebrations[props.kind];

    return (
        <div
            aria-live="polite"
            className={`flex w-full items-center gap-3 rounded-2xl border border-teal-100 bg-teal-50/70 px-3 py-2 text-left sm:gap-4 sm:px-4 ${isStreak ? "" : "max-w-md mx-auto"}`}
        >
            <img
                src={image}
                width={96}
                height={96}
                alt=""
                className={`shrink-0 object-contain ${isStreak ? "size-16 sm:size-20" : "size-20 sm:size-24"}`}
            />
            <div className="min-w-0">
                <p className="font-headline text-base font-bold leading-snug text-slate-900 sm:text-lg">
                    {title}
                </p>
                <p className="mt-0.5 text-sm leading-snug text-slate-700">{message}</p>
            </div>
        </div>
    );
}
