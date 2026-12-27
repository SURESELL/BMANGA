"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";

interface AnswerOption {
  id: string;
  text: string;
  order: number;
}

interface LearnerQuestion {
  id: string;
  code: string | null;
  text: string;
  scenario: string | null;
  answers: AnswerOption[];
}

interface RevealedAnswer {
  id: string;
  isCorrect: boolean;
  explanation: string | null;
  consequence: string | null;
}

/**
 * Lecteur de quiz à correction immédiate (PREUVIA_Claude_Code_5_0.md §4) :
 * une question à l'écran à la fois, verrouillée dès l'envoi, résultat
 * explicite affiché avant de passer à la suivante — jamais de défilement
 * automatique, jamais d'indication sur les questions suivantes.
 */
export function QuizChapterPlayer({
  quizId,
  enrollmentId,
  firstQuestion,
}: {
  quizId: string;
  enrollmentId: string;
  firstQuestion: LearnerQuestion;
}) {
  const router = useRouter();
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [question, setQuestion] = useState<LearnerQuestion>(firstQuestion);
  const [selected, setSelected] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<{ answers: RevealedAnswer[]; isCorrect: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState<{ score: number; passed: boolean } | null>(null);

  async function start() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/quiz/${quizId}/attempt/start`, { method: "POST", body: JSON.stringify({ enrollmentId }) });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Échec du démarrage."); return; }
      setAttemptId(data.attemptId);
      setQuestion(data.question);
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  async function submit() {
    if (!attemptId || !selected) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/quiz/${quizId}/attempt/${attemptId}/answer`, {
        method: "POST",
        body: JSON.stringify({ questionId: question.id, answerId: selected }),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Échec de l'envoi."); return; }
      setRevealed({ answers: data.answers, isCorrect: data.isCorrect });
      if (data.attemptStatus === "COMPLETED") {
        setFinished({ score: data.score, passed: data.passed });
      } else {
        setQuestion(data.nextQuestion);
      }
    } catch {
      setError("Erreur réseau.");
    } finally {
      setLoading(false);
    }
  }

  function next() {
    setRevealed(null);
    setSelected(null);
  }

  if (!attemptId) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-5 text-center">
        <p className="text-sm text-gray-600 mb-3">Ce chapitre se termine par un quiz noté.</p>
        <button onClick={start} disabled={loading} className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-50">
          Commencer le quiz
        </button>
        {error && <p className="text-xs text-red-600 mt-2">{error}</p>}
      </div>
    );
  }

  if (finished) {
    return (
      <div className="bg-white border border-gray-200 rounded-xl p-5 text-center">
        <div className={`w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3 ${finished.passed ? "bg-green-100" : "bg-orange-100"}`}>
          {finished.passed ? <CheckCircle2 className="w-6 h-6 text-green-600" /> : <XCircle className="w-6 h-6 text-orange-600" />}
        </div>
        <p className="font-semibold text-gray-900">{finished.passed ? "Quiz réussi" : "Quiz non validé"}</p>
        <p className="text-sm text-gray-500 mt-1">Score : {Math.round(finished.score)} %</p>
        <button onClick={() => router.refresh()} className="mt-4 text-sm text-[#145B8C] font-medium hover:underline">
          Retour au chapitre
        </button>
      </div>
    );
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
      {question.scenario && <p className="text-sm text-gray-500 italic border-l-2 border-gray-200 pl-3">{question.scenario}</p>}
      <p className="font-medium text-gray-900">{question.text}</p>

      <div className="space-y-2">
        {question.answers.map((answer) => {
          const revealedAnswer = revealed?.answers.find((a) => a.id === answer.id);
          const isSelected = selected === answer.id;
          const showResult = !!revealed;
          return (
            <div key={answer.id}>
              <button
                data-testid="quiz-answer-option"
                onClick={() => !showResult && setSelected(answer.id)}
                disabled={showResult}
                className={`w-full text-left px-4 py-2.5 rounded-lg border text-sm transition-colors ${
                  showResult
                    ? revealedAnswer?.isCorrect
                      ? "border-green-300 bg-green-50 text-green-900"
                      : isSelected
                        ? "border-red-300 bg-red-50 text-red-900"
                        : "border-gray-200 text-gray-400"
                    : isSelected
                      ? "border-[#145B8C] bg-blue-50"
                      : "border-gray-200 hover:border-gray-300"
                }`}
              >
                {answer.text}
              </button>
              {showResult && isSelected && (revealedAnswer?.explanation || revealedAnswer?.consequence) && (
                <p className="text-xs text-gray-500 mt-1 pl-4">{revealedAnswer.explanation ?? revealedAnswer.consequence}</p>
              )}
            </div>
          );
        })}
      </div>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {!revealed ? (
        <button onClick={submit} disabled={!selected || loading} className="bg-[#145B8C] text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-[#0B1F33] transition-colors disabled:opacity-50">
          Valider ma réponse
        </button>
      ) : (
        <button onClick={next} className="border border-gray-300 text-gray-700 px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-50 transition-colors">
          Question suivante
        </button>
      )}
    </div>
  );
}
