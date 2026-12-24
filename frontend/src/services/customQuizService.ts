import { apiClient } from "./apiClient.ts";
import { parseQuestions } from "./studyService.ts";
import { parseCapabilities } from "../features/quiz/quizUtils.ts";
import type { DeckMember } from "../types/api.types.ts";
import type {
    AcceptedCustomQuizShareLink,
    CustomQuizFixedQuestion,
    CustomQuizHistory,
    CustomQuizItem,
    CustomQuizShareLink,
    MultiDeckCapabilities,
    QuizQuestionType,
    TypedQuestion,
    UpsertCustomQuizRequest,
} from "../types/quiz.types.ts";

const BASE = "/custom-quizzes";
const itemUrl = (quizId: string) => `${BASE}/${encodeURIComponent(quizId)}`;

export const fetchCustomQuizzes = async (): Promise<CustomQuizItem[]> =>
    (await apiClient.get<CustomQuizItem[]>(BASE)).data;

export const fetchCustomQuiz = async (quizId: string): Promise<CustomQuizItem> =>
    (await apiClient.get<CustomQuizItem>(itemUrl(quizId))).data;

export const createCustomQuiz = async (body: UpsertCustomQuizRequest): Promise<CustomQuizItem> =>
    (await apiClient.post<CustomQuizItem>(BASE, body)).data;

export const updateCustomQuiz = async (quizId: string, body: UpsertCustomQuizRequest): Promise<CustomQuizItem> =>
    (await apiClient.put<CustomQuizItem>(itemUrl(quizId), body)).data;

export const deleteOrLeaveCustomQuiz = async (quizId: string): Promise<void> => {
    await apiClient.delete(itemUrl(quizId));
};

export const fetchMultiDeckCapabilities = async (sourceDeckIds: string[]): Promise<MultiDeckCapabilities> => {
    const raw = (await apiClient.post(`${BASE}/capabilities`, { sourceDeckIds }, { skipDataChanged: true })).data as Partial<MultiDeckCapabilities> | null;
    const caps = parseCapabilities(raw?.capabilities) ?? {
        meaning: 0,
        kanjiLookalike: 0,
        homophone: 0,
        reading: 0,
        conjugation: 0,
    };
    return {
        totalCards: typeof raw?.totalCards === "number" ? raw.totalCards : 0,
        distinctTerms: typeof raw?.distinctTerms === "number" ? raw.distinctTerms : 0,
        capabilities: caps,
    };
};

export const previewCustomQuizQuestions = async (
    sourceDeckIds: string[],
    questionCount: number,
    questionTypes: QuizQuestionType[]
): Promise<CustomQuizFixedQuestion[]> =>
    (
        await apiClient.post<CustomQuizFixedQuestion[]>(
            `${BASE}/preview-questions`,
            { sourceDeckIds, questionCount, questionTypes },
            { timeout: 60_000 }
        )
    ).data;

export const fetchCustomQuizSamplePreview = async (quizId: string, size = 2): Promise<TypedQuestion[]> =>
    parseQuestions((await apiClient.get(`${itemUrl(quizId)}/sample-preview`, { params: { size } })).data);

// ---------- chia sẻ liên kết /q/:token & email ----------

export const fetchCustomQuizShareLink = async (quizId: string): Promise<CustomQuizShareLink> =>
    (await apiClient.get<CustomQuizShareLink>(`${itemUrl(quizId)}/share-link`)).data;

export const rotateCustomQuizShareLink = async (quizId: string, password?: string): Promise<CustomQuizShareLink> =>
    (
        await apiClient.post<CustomQuizShareLink>(
            `${itemUrl(quizId)}/share-link`,
            password && password.trim() ? { password: password.trim() } : {}
        )
    ).data;

export const revokeCustomQuizShareLink = async (quizId: string): Promise<void> => {
    await apiClient.delete(`${itemUrl(quizId)}/share-link`);
};

export const acceptCustomQuizShareLink = async (
    token: string,
    password?: string
): Promise<AcceptedCustomQuizShareLink> =>
    (
        await apiClient.post<AcceptedCustomQuizShareLink>(
            `${BASE}/share-link/${encodeURIComponent(token)}/accept`,
            password && password.trim() ? { password: password.trim() } : {}
        )
    ).data;

export const fetchCustomQuizShares = async (quizId: string): Promise<DeckMember[]> =>
    (await apiClient.get<DeckMember[]>(`${itemUrl(quizId)}/shares`)).data;

export const shareCustomQuizByEmail = async (quizId: string, email: string): Promise<DeckMember[]> =>
    (await apiClient.put<DeckMember[]>(`${itemUrl(quizId)}/shares`, { email: email.trim() })).data;

export const unshareCustomQuizUser = async (quizId: string, userId: number): Promise<void> => {
    await apiClient.delete(`${itemUrl(quizId)}/shares/${userId}`);
};

// ---------- lịch sử theo đề ----------

export const fetchCustomQuizHistory = async (quizId: string): Promise<CustomQuizHistory> =>
    (await apiClient.get<CustomQuizHistory>(`${itemUrl(quizId)}/results`)).data;
