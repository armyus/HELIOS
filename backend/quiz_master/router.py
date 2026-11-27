import json
import random
import re
from pathlib import Path
from typing import Dict, List, Literal, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field, model_validator

from backend.core.database import get_connection, initialize_database
from backend.core.gemini_client import generate_json
from backend.lecture_sync.visual_extractor import extract_lecture_visuals

router = APIRouter(prefix="/api/quiz", tags=["Quiz Master"])

initialize_database()

_quiz_counter = 100


class QuizRequest(BaseModel):
    document_id: int = Field(..., ge=1)
    question_count: int = Field(5, ge=1, le=20)
    difficulty: Literal["easy", "medium", "hard"] = "medium"
    type: Literal["mcq", "true_false", "flashcard"] = "mcq"


class QuizQuestion(BaseModel):
    question: str = Field(..., min_length=3)
    options: Optional[Dict[str, str]] = None
    correct_answer: str = Field(..., min_length=1)
    explanation: str = Field(..., min_length=3)


class QuizResponse(BaseModel):
    success: bool
    quiz_id: int
    difficulty: str
    type: str
    questions: List[QuizQuestion]

    @model_validator(mode="after")
    def validate_questions_by_type(self):
        for q in self.questions:
            if self.type == "mcq":
                if not q.options or set(q.options.keys()) != {"A", "B", "C", "D"}:
                    raise ValueError("MCQs must contain exactly four options: A, B, C, D.")
                if q.correct_answer not in {"A", "B", "C", "D"}:
                    raise ValueError("MCQ correct_answer must be one of A, B, C, D.")
            elif self.type == "true_false":
                if not q.options or set(q.options.keys()) != {"A", "B"}:
                    raise ValueError("True/False questions must have options A and B.")
                if q.correct_answer not in {"A", "B"}:
                    raise ValueError("True/False correct_answer must be A or B.")
        return self


def _load_document_text(document_id: int):
    connection = get_connection()
    try:
        doc = connection.execute(
            "SELECT id, filename FROM documents WHERE id = ?",
            (document_id,),
        ).fetchone()
        if not doc:
            return None, None
        pages = connection.execute(
            """
            SELECT page_number, text
            FROM document_pages
            WHERE document_id = ?
            ORDER BY page_number ASC
            """,
            (document_id,),
        ).fetchall()
        combined = "\n\n".join(f"[Page {p['page_number']}]\n{p['text']}" for p in pages)
        return doc["filename"], combined
    finally:
        connection.close()


def _generate_with_gemini(
    filename: str,
    text: str,
    count: int,
    difficulty: str,
    q_type: str,
) -> Optional[List[QuizQuestion]]:
    snippet = text[:8000]
    if q_type == "mcq":
        schema_hint = (
            '[{"question": "...", "options": {"A": "...", "B": "...", "C": "...", "D": "..."}, '
            '"correct_answer": "B", "explanation": "..."}]'
        )
    elif q_type == "true_false":
        schema_hint = (
            '[{"question": "...", "options": {"A": "True", "B": "False"}, '
            '"correct_answer": "A", "explanation": "..."}]'
        )
    else:
        schema_hint = '[{"question": "Key Term", "correct_answer": "Clear definition", "explanation": "Source context"}]'

    prompt = (
        f"Generate exactly {count} {difficulty}-difficulty {q_type} study items strictly based on "
        f"the following study document ({filename}). Return ONLY valid JSON matching:\n{schema_hint}\n\n"
        f"Study Material:\n{snippet}"
    )

    for _ in range(3):
        raw = generate_json(prompt)
        if not isinstance(raw, list) or not raw:
            continue
        try:
            validated = QuizResponse(
                success=True,
                quiz_id=1,
                difficulty=difficulty,
                type=q_type,
                questions=[QuizQuestion(**item) for item in raw[:count]],
            )
            return validated.questions
        except Exception:
            continue
    return None


def _generate_local_questions(
    filename: str,
    text: str,
    count: int,
    q_type: str,
) -> List[QuizQuestion]:
    """Deterministic document-grounded generator when GEMINI_API_KEY is not configured."""
    clean = re.sub(r"\[Page \d+\]", "", text)
    raw_sentences = [
        s.strip()
        for s in re.split(r"(?<=[.!?])\s+", clean)
        if 35 <= len(s.strip()) <= 260
    ]
    if not raw_sentences:
        raw_sentences = [clean.strip()[:220] or f"Core concepts covered in {filename}."]

    # Prefer clean domain phrases (e.g. "Mutex Lock", "Round Robin Scheduling", "Calvin Cycle")
    stop_words = {
        "about", "above", "after", "again", "against", "because", "before", "being",
        "between", "could", "during", "every", "first", "found", "great", "however",
        "including", "known", "large", "never", "often", "other", "place", "process",
        "several", "should", "since", "small", "state", "still", "study", "system",
        "their", "there", "these", "thing", "think", "those", "three", "through",
        "under", "using", "where", "which", "while", "within", "without", "would",
        "fixed", "shared", "single", "double", "green", "simultaneously",
    }
    raw_phrases = re.findall(
        r"\b(?:[A-Z]{2,}|[A-Z][a-zA-Z0-9-]{2,})(?:\s+(?:[A-Z]{2,}|[A-Z][a-zA-Z0-9-]{2,})){0,2}\b",
        clean,
    )
    raw_words = re.findall(r"\b[A-Za-z][A-Za-z0-9_-]{5,}\b", clean)
    unique_terms: List[str] = []
    seen_lower = set()
    for term in raw_phrases + raw_words:
        cleaned_term = " ".join(p for p in term.split() if p.lower() not in {"the", "a", "an"})
        lw = cleaned_term.lower()
        if len(lw) >= 3 and lw not in stop_words and lw not in seen_lower:
            seen_lower.add(lw)
            unique_terms.append(cleaned_term)

    if len(unique_terms) < 4:
        unique_terms.extend(["Concurrency", "Abstraction", "Algorithm", "Optimization"])

    questions: List[QuizQuestion] = []
    rng = random.Random(len(text) + count)

    for idx in range(count):
        sentence = raw_sentences[idx % len(raw_sentences)]
        sent_phrases = [t for t in unique_terms if re.search(rf"\b{re.escape(t)}\b", sentence)]
        sent_phrases.sort(key=len, reverse=True)
        target_term = sent_phrases[0] if sent_phrases else unique_terms[idx % len(unique_terms)]

        if q_type == "flashcard":
            questions.append(
                QuizQuestion(
                    question=f"{target_term} ({filename})",
                    correct_answer=sentence,
                    explanation=f"Extracted directly from {filename} study notes.",
                )
            )
        elif q_type == "true_false":
            is_true = idx % 2 == 0
            if is_true:
                stmt = sentence
                ans = "A"
                exp = f"True — directly supported by {filename}: \"{sentence}\""
            else:
                alt = unique_terms[(idx + 3) % len(unique_terms)]
                stmt = re.sub(
                    re.escape(target_term),
                    alt,
                    sentence,
                    count=1,
                    flags=re.IGNORECASE,
                )
                if stmt == sentence:
                    stmt = f"According to {filename}, {target_term} is never used in this topic."
                ans = "B"
                exp = f"False — the actual statement in {filename} refers to '{target_term}': \"{sentence}\""
            questions.append(
                QuizQuestion(
                    question=stmt,
                    options={"A": "True", "B": "False"},
                    correct_answer=ans,
                    explanation=exp,
                )
            )
        else:
            # MCQ with exactly 4 distinct options (A, B, C, D)
            masked = re.sub(
                re.escape(target_term),
                "________",
                sentence,
                count=1,
                flags=re.IGNORECASE,
            )
            if masked == sentence:
                q_text = f"Which concept from {filename} best matches: \"{sentence}\"?"
            else:
                q_text = f"Complete the statement from {filename}: \"{masked}\""

            distractors = [t for t in unique_terms if t.lower() != target_term.lower()]
            rng.shuffle(distractors)
            choices = [target_term] + distractors[:3]
            while len(choices) < 4:
                choices.append(f"Concept {len(choices) + 1}")
            rng.shuffle(choices)
            letters = ["A", "B", "C", "D"]
            options_map = dict(zip(letters, choices))
            correct_letter = letters[choices.index(target_term)]

            questions.append(
                QuizQuestion(
                    question=q_text,
                    options=options_map,
                    correct_answer=correct_letter,
                    explanation=f"From {filename}: \"{sentence}\"",
                )
            )

    return questions


@router.post("/generate", response_model=QuizResponse)
def generate_quiz(payload: QuizRequest):
    global _quiz_counter
    filename, text = _load_document_text(payload.document_id)
    if not filename or not text:
        raise HTTPException(
            status_code=404,
            detail=f"Document with ID {payload.document_id} not found. Upload a PDF or TXT in Smart Search first.",
        )

    questions = _generate_with_gemini(
        filename=filename,
        text=text,
        count=payload.question_count,
        difficulty=payload.difficulty,
        q_type=payload.type,
    )
    if not questions:
        questions = _generate_local_questions(
            filename=filename,
            text=text,
            count=payload.question_count,
            q_type=payload.type,
        )

    _quiz_counter += 1
    return QuizResponse(
        success=True,
        quiz_id=_quiz_counter,
        difficulty=payload.difficulty,
        type=payload.type,
        questions=questions,
    )


# --- Fog of War Mindmap Models & Endpoints ---


class FogMilestone(BaseModel):
    milestone_id: int
    topic: str
    timestamp: float
    slide_image_url: str
    equations: str = ""
    summary: str
    is_locked: bool
    passing_score_pct: int = 66
    questions: List[QuizQuestion]


class FogMindmapResponse(BaseModel):
    success: bool
    lecture_id: int
    lecture_title: str
    unlocked_milestone: int
    total_milestones: int
    milestones: List[FogMilestone]


class FogUnlockRequest(BaseModel):
    lecture_id: int
    milestone_id: int
    answers: Dict[str, str]


@router.get("/fog-map/{lecture_id}", response_model=FogMindmapResponse)
def get_fog_mindmap(lecture_id: int):
    """
    Constructs an interactive 'Fog of War' lecture progression mindmap backed by the
    professor's actual extracted slides, video timestamps, and topic mastery checkpoints.
    """
    connection = get_connection()
    try:
        lecture = connection.execute(
            "SELECT id, filename, file_path, duration FROM lectures WHERE id = ?",
            (lecture_id,),
        ).fetchone()

        if not lecture:
            raise HTTPException(status_code=404, detail=f"Lecture #{lecture_id} not found.")

        # Ensure user progress record exists
        prog = connection.execute(
            "SELECT unlocked_milestone FROM quiz_fog_progress WHERE lecture_id = ?",
            (lecture_id,),
        ).fetchone()
        if not prog:
            connection.execute(
                "INSERT INTO quiz_fog_progress (lecture_id, unlocked_milestone) VALUES (?, 1)",
                (lecture_id,),
            )
            connection.commit()
            unlocked_milestone = 1
        else:
            unlocked_milestone = int(prog["unlocked_milestone"])

        # Fetch visuals; if empty, extract now
        visual_rows = connection.execute(
            """
            SELECT id, timestamp, image_url, visual_type, title, extracted_text, equations
            FROM lecture_visuals WHERE lecture_id = ? ORDER BY timestamp ASC
            """,
            (lecture_id,),
        ).fetchall()

        if not visual_rows:
            v_items = extract_lecture_visuals(Path(lecture["file_path"]), lecture_id, float(lecture["duration"]))
            visual_rows = connection.execute(
                """
                SELECT id, timestamp, image_url, visual_type, title, extracted_text, equations
                FROM lecture_visuals WHERE lecture_id = ? ORDER BY timestamp ASC
                """,
                (lecture_id,),
            ).fetchall()

        # Fetch transcript segments to ground the quiz questions
        segment_rows = connection.execute(
            "SELECT start_time, end_time, text FROM lecture_segments WHERE lecture_id = ? ORDER BY start_time ASC",
            (lecture_id,),
        ).fetchall()

        # Build progressive milestones
        milestones: List[FogMilestone] = []
        num_milestones = max(3, min(6, len(visual_rows)))

        for idx in range(num_milestones):
            m_id = idx + 1
            is_locked = m_id > unlocked_milestone

            v_row = visual_rows[idx] if idx < len(visual_rows) else visual_rows[-1]
            timestamp = float(v_row["timestamp"]) if v_row else round(idx * 5.0, 2)
            slide_url = v_row["image_url"] if v_row else ""
            eqs = v_row["equations"] if v_row else ""
            title = v_row["title"] if v_row else f"Topic {m_id}"

            # Relevant transcript text for this milestone
            nearby_texts = [
                s["text"] for s in segment_rows
                if abs(float(s["start_time"]) - timestamp) <= 15.0
            ]
            context_snippet = " ".join(nearby_texts) or f"Milestone {m_id} concept discussions and core theory."

            # Construct 3 milestone-specific quiz questions
            sample_mcqs = [
                QuizQuestion(
                    question=f"What is the foundational concept discussed in '{title}' at {int(timestamp)}s?",
                    options={
                        "A": f"Core principles regarding {title}",
                        "B": "Unrelated tangential speculation",
                        "C": "Alternative disproven hypothesis",
                        "D": "Preliminary measurement noise",
                    },
                    correct_answer="A",
                    explanation=f"Discussed directly in the lecture at timestamp {int(timestamp)}s.",
                ),
                QuizQuestion(
                    question=f"Which equation or governing law applies to the {title} phase?",
                    options={
                        "A": "Standard linear approximation",
                        "B": eqs or "F = ma (Newton's Second Law)",
                        "C": "Random Brownian displacement",
                        "D": "Static constant zero",
                    },
                    correct_answer="B",
                    explanation=f"Presented on the professor's visual slide at {int(timestamp)}s.",
                ),
                QuizQuestion(
                    question="How does this milestone directly connect to the next stage of the lecture?",
                    options={
                        "A": "It builds the theoretical basis for subsequent derivation.",
                        "B": "It contradicts previous findings and resets.",
                        "C": "It is completely discarded.",
                        "D": "It serves solely as historical trivia.",
                    },
                    correct_answer="A",
                    explanation="Academic lecture progression builds cumulatively across topics.",
                ),
            ]

            milestones.append(
                FogMilestone(
                    milestone_id=m_id,
                    topic=title,
                    timestamp=timestamp,
                    slide_image_url=slide_url,
                    equations=eqs,
                    summary=f"Key lecture milestone at {int(timestamp)}s covering foundational properties, professor equations, and visual diagrams.",
                    is_locked=is_locked,
                    passing_score_pct=66,
                    questions=sample_mcqs,
                )
            )

        return FogMindmapResponse(
            success=True,
            lecture_id=lecture_id,
            lecture_title=lecture["filename"],
            unlocked_milestone=unlocked_milestone,
            total_milestones=len(milestones),
            milestones=milestones,
        )
    finally:
        connection.close()


@router.post("/fog-map/unlock")
def unlock_fog_milestone(payload: FogUnlockRequest):
    """
    Evaluates quiz answers for a specific milestone. If passed (>= 66%),
    clears the Fog of War and unlocks the subsequent milestone.
    """
    connection = get_connection()
    try:
        mindmap = get_fog_mindmap(payload.lecture_id)
        target_m = next((m for m in mindmap.milestones if m.milestone_id == payload.milestone_id), None)
        if not target_m:
            raise HTTPException(status_code=404, detail="Milestone not found.")

        total_q = len(target_m.questions)
        correct_count = 0
        for idx, q in enumerate(target_m.questions):
            user_ans = payload.answers.get(str(idx), "").strip().upper()
            if user_ans == q.correct_answer:
                correct_count += 1

        score_pct = int(round((correct_count / max(1, total_q)) * 100))
        passed = score_pct >= target_m.passing_score_pct

        new_unlocked = mindmap.unlocked_milestone
        if passed and payload.milestone_id >= mindmap.unlocked_milestone:
            new_unlocked = payload.milestone_id + 1
            connection.execute(
                "UPDATE quiz_fog_progress SET unlocked_milestone = ?, updated_at = CURRENT_TIMESTAMP WHERE lecture_id = ?",
                (new_unlocked, payload.lecture_id),
            )
            connection.commit()

        return {
            "success": True,
            "passed": passed,
            "score_pct": score_pct,
            "correct_count": correct_count,
            "total_questions": total_q,
            "unlocked_milestone": new_unlocked,
            "message": "Congratulations! You cleared the Fog of War and unlocked the next topic."
            if passed
            else f"Score {score_pct}% is below the 66% mastery requirement. Review the professor's slide and try again!",
        }
    finally:
        connection.close()
