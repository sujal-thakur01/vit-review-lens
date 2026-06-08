"""
VIT Review Lens — Flask Backend
================================
Exposes two endpoints:
  POST /predict   → sentiment analysis + fake detection + aspects + first-person
  GET  /health    → health-check for the popup status indicator

Uses a trained BiLSTM model (best_model.pth) for real inference.
Falls back to dummy output if model files are missing.
"""

import os
import re
import pickle
import logging

import torch
from flask import Flask, request, jsonify
from flask_cors import CORS

from model import BiLSTMSentiment

from transformers import pipeline

sentiment_pipeline = pipeline(
  "sentiment-analysis",
  model="cardiffnlp/twitter-roberta-base-sentiment-latest"
)

def predict_sentiment(text, *args, **kwargs):
  try:
    result = sentiment_pipeline(text[:512])[0]
    label_map = {"positive": "Positive", "negative": "Negative", "neutral": "Mixed"}
    label = label_map.get(result['label'].lower(), "Mixed")
    # Return a dict to maintain compatibility with the rest of app.py
    return {"label": label, "confidence": round(result['score'], 4)}
  except:
    return {"label": "Mixed", "confidence": 0.5}

app = Flask(__name__)

CORS(app, origins="*")

logger = logging.getLogger(__name__)


BASE_DIR     = os.path.dirname(os.path.abspath(__file__))
MODEL_PATH   = os.path.join(BASE_DIR, "best_model.pth")
VOCAB_PATH   = os.path.join(BASE_DIR, "vocab.pkl")

model  = None
vocab  = None
device = None
MODEL_READY = False


def _load_model():
    """Load vocab + BiLSTM weights once.  Sets MODULE_READY flag."""
    global model, vocab, device, MODEL_READY

    if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        device = torch.device("mps")
    elif torch.cuda.is_available():
        device = torch.device("cuda")
    else:
        device = torch.device("cpu")
    logger.info(f"Using device: {device}")

    if not os.path.exists(VOCAB_PATH):
        logger.warning(f"Vocab file not found at {VOCAB_PATH} — running in dummy mode.")
        return
    with open(VOCAB_PATH, "rb") as f:
        vocab = pickle.load(f)
    logger.info(f"Vocab loaded ({len(vocab)} tokens)")

    if not os.path.exists(MODEL_PATH):
        logger.warning(f"Model file not found at {MODEL_PATH} — running in dummy mode.")
        return

    model = BiLSTMSentiment(
        vocab_size=len(vocab),
        embed_dim=128,
        hidden_dim=256,
        num_layers=2,
        num_classes=2,
        dropout=0.3,
        pad_idx=0,
    )
    state_dict = torch.load(MODEL_PATH, map_location=device, weights_only=False)
    model.load_state_dict(state_dict)
    model.to(device)
    model.eval()
    MODEL_READY = True
    logger.info("BiLSTM model loaded and ready.")


try:
    _load_model()
except Exception as e:
    logger.error(f"Failed to load model: {e}")
    MODEL_READY = False



POSITIVE_KEYWORDS = {
    "faculty": "strong faculty experience",
    "placement": "good placement opportunities",
    "campus": "positive campus life",
    "infrastructure": "well-rated infrastructure",
    "labs": "quality lab facilities",
    "fest": "vibrant college culture",
    "hostel": "comfortable hostel experience",
    "library": "good library resources",
    "canteen": "decent campus food",
    "management": "appreciates college management",
    "sports": "active sports culture",
    "research": "research-oriented environment",
}

NEGATIVE_KEYWORDS = {
    "faculty": "concerns about faculty quality",
    "placement": "placement opportunities are lacking",
    "campus": "negative campus experience",
    "infrastructure": "infrastructure needs improvement",
    "labs": "lab facilities are inadequate",
    "hostel": "hostel conditions are poor",
    "management": "management issues flagged",
    "fees": "concerns about fee structure",
    "attendance": "strict attendance policy criticized",
    "canteen": "food quality is unsatisfactory",
}

VIT_KEYWORDS = ["vit", "vishwakarma", "bibwewadi", "vit pune"]



def generate_opinion(text: str, label: str, confidence: float) -> str:
    text_lower = text.lower()

    is_vit = any(kw in text_lower for kw in VIT_KEYWORDS)
    college_ref = "VIT Pune" if is_vit else "this college"

    keyword_map = POSITIVE_KEYWORDS if label == "Positive" else NEGATIVE_KEYWORDS
    matched_context = None
    for keyword, context in keyword_map.items():
        if keyword in text_lower:
            matched_context = context
            break

    if confidence >= 0.85:
        strength = "strongly"
    elif confidence >= 0.65:
        strength = "moderately"
    else:
        strength = "slightly"

    if label == "Positive":
        if matched_context:
            return f"This review {strength} recommends {college_ref} — highlights {matched_context}."
        return f"This review {strength} reflects a positive experience at {college_ref}."

    elif label == "Negative":
        if matched_context:
            return f"This review raises concerns about {college_ref} — specifically {matched_context}."
        return f"This review {strength} reflects a negative experience at {college_ref}."

    else:
        return f"This review has mixed opinions about {college_ref} — consider reading it fully before deciding."


def generate_chunk_opinions(chunks: list) -> list:
    """Attach opinion to each chunk."""
    result = []
    for chunk in chunks:
        chunk["opinion"] = generate_opinion(
            chunk["text"], chunk["label"], chunk["confidence"]
        )
        result.append(chunk)
    return result



def split_into_chunks(text: str) -> list[str]:
    """
    Split text at sentence boundaries (. ! ?) and return chunks
    that are at least 4 words long.
    """
    raw_chunks = re.split(r'[.!?]+', text)
    return [
        c.strip()
        for c in raw_chunks
        if len(c.strip().split()) >= 4
    ]



SPECIFICITY_INDICATORS = re.compile(
    r'\d|VIT|Pune|Bibwewadi|professor|Dr\.|placement|hostel|canteen|'
    r'library|lab|semester|year|batch|department|branch|engineering|'
    r'computer|mechanical|civil|MBA|BBA|campus',
    re.IGNORECASE
)

PROPER_NOUN_PATTERN = re.compile(r'(?<!\. )(?<!\n)(?<=\s)[A-Z][a-z]{2,}')


def detect_fake_review(text: str, label: str, confidence: float,
                       rating: float = None) -> tuple[str, str]:
    """
    Detect if a review is likely fake/suspicious/generic.

    Returns:
        (fake_flag, fake_reason) where fake_flag is one of:
        "genuine", "suspicious", "generic", "vague"
    """
    text_lower = text.lower()

    if rating is not None:
        if rating >= 4 and label == "Negative" and confidence > 0.70:
            return ("suspicious", "High rating but negative text")
        if rating <= 2 and label == "Positive" and confidence > 0.70:
            return ("suspicious", "Low rating but positive text")

    if len(text) < 80 and confidence > 0.90:
        return ("generic", "Too short and generic to be genuine")

    has_numbers = bool(re.search(r'\d', text))
    has_proper_nouns = bool(PROPER_NOUN_PATTERN.search(text))
    has_specifics = bool(SPECIFICITY_INDICATORS.search(text))

    if not has_numbers and not has_proper_nouns and not has_specifics:
        return ("vague", "No specific details found — may be generic")

    return ("genuine", "")



ASPECT_KEYWORDS = {
    "Faculty": ["faculty", "professor", "teacher", "sir", "ma'am", "teaching",
                "lecture", "mentor", "staff", "hod"],
    "Placements": ["placement", "recruit", "job", "salary", "package",
                   "company", "lpa", "hired", "internship", "offer"],
    "Infrastructure": ["infrastructure", "lab", "library", "building",
                       "campus", "canteen", "hostel", "wifi", "internet",
                       "facility", "classroom", "equipment"],
    "Fees": ["fee", "fees", "tuition", "expensive", "cost", "scholarship",
             "payment", "charges"],
    "Campus Life": ["fest", "event", "sports", "club", "culture", "activity",
                    "atmosphere", "vibe", "crowd", "student life"],
    "Management": ["management", "admin", "administration", "rule", "policy",
                   "attendance", "strict", "principal", "dean"],
}


def extract_aspects(text: str) -> list[dict]:
    """
    Find which aspects are mentioned in the text, then run per-aspect
    sentiment analysis on the relevant sentences.

    Returns list of:
        { "name": "Faculty", "sentiment": "Positive", "confidence": 0.91 }
    """
    text_lower = text.lower()
    sentences = re.split(r'[.!?]+', text)
    aspects = []

    for aspect_name, keywords in ASPECT_KEYWORDS.items():
        matching_sents = []
        for sent in sentences:
            sent_lower = sent.lower()
            if any(kw in sent_lower for kw in keywords):
                stripped = sent.strip()
                if len(stripped) > 5:
                    matching_sents.append(stripped)

        if not matching_sents:
            continue

        aspect_text = ". ".join(matching_sents)
        if MODEL_READY:
            try:
                result = predict_sentiment(aspect_text, model, vocab, device)
                aspects.append({
                    "name": aspect_name,
                    "sentiment": result["label"],
                    "confidence": round(result["confidence"], 4),
                })
            except Exception:
                aspects.append({
                    "name": aspect_name,
                    "sentiment": "Mixed",
                    "confidence": 0.5,
                })
        else:
            aspects.append({
                "name": aspect_name,
                "sentiment": "Positive",
                "confidence": 0.5,
            })

    return aspects



STRONG_FIRST_PERSON = [
    "i studied", "i graduated", "i am a student", "i was a student",
    "during my", "in my first year", "i joined", "i completed",
    "as a student of", "i passed out", "alumnus", "alumni",
    "i am currently", "i'm currently studying",
]

WEAK_SECONDHAND = [
    "i heard", "apparently", "they say", "people say", "i think",
    "i believe", "someone told", "according to",
]


def is_first_person(text: str) -> bool:
    """
    Check if the review is a first-person experience account.
    Returns True only if strong indicators are present and not overridden
    by secondhand/weak indicators alone.
    """
    text_lower = text.lower()

    has_strong = any(ind in text_lower for ind in STRONG_FIRST_PERSON)
    has_weak   = any(ind in text_lower for ind in WEAK_SECONDHAND)

    if has_strong:
        return True

    return False


def apply_college_domain_correction(text, label, confidence):
    """
    Override model predictions for college-specific patterns 
    that SST-2 trained model gets wrong.
    """
    text_lower = text.lower()
    
    # Strong positive indicators - statistical achievements
    positive_patterns = [
        r'\d+\s*percent\s*(of\s*students\s*)?(get|are|were|got)\s*(placed|hired|recruited)',
        r'(highest|average|median)\s*package\s*(of|is|was|offered)?\s*\d+\s*(lpa|lakh|crore)',
        r'\d+\s*(lpa|lakh)\s*(package|salary|ctc)',
        r'(microsoft|google|amazon|nvidia|infosys|tcs|wipro|accenture|cognizant)',
        r'(modern|state.of.the.art|well.equipped|spacious|smart)\s*(labs?|classrooms?|library|facilities)',
        r'(5000|5,000|\d{4,})\s*(books|journals|resources)',
        r'\d+\s*mbps\s*(wi.fi|wifi|internet)',
        r'(ibm|nvidia|microsoft)\s*(center|lab|facility)',
        r'top\s*(roles?|companies|recruiters)',
        r'(70|80|90|95|98|99|100)\s*percent\s*(placement|placed|hired)',
    ]
    
    # Strong negative indicators
    negative_patterns = [
        r'(worst|terrible|horrible|pathetic|awful|disgusting)',
        r'(waste|scam|fraud|corrupt|useless)',
        r'(fees|tuition).{0,30}(expensive|high|too much|waste)',
        r'(poor|bad|worst)\s*(management|administration|faculty|placement)',
        r'not\s*(worth|good|recommended)',
        r'(avoid|stay away|do not join|don\'t join)',
    ]
    
    import re
    
    # Check positive overrides
    for pattern in positive_patterns:
        if re.search(pattern, text_lower):
            if label == 'Negative' and confidence > 0.6:
                return 'Positive', round(confidence * 0.75, 4)
    
    # Check negative overrides  
    for pattern in negative_patterns:
        if re.search(pattern, text_lower):
            if label == 'Positive' and confidence > 0.6:
                return 'Negative', round(confidence * 0.75, 4)
    
    return label, confidence


@app.route("/predict", methods=["POST"])
def predict():
    data = request.get_json(silent=True)
    if not data or "text" not in data:
        return jsonify({"error": "Missing 'text' field"}), 400

    review_text = data["text"].strip()
    if not review_text:
        return jsonify({"error": "Empty text"}), 400

    rating = data.get("rating")

    if MODEL_READY:
        try:
            result = predict_sentiment(review_text, model, vocab, device)
            full_label      = result["label"]
            full_confidence = result["confidence"]
            full_label, full_confidence = apply_college_domain_correction(review_text, full_label, full_confidence)

            chunk_texts = split_into_chunks(review_text)
            chunks = []
            if len(chunk_texts) >= 2:
                chunk_labels = set()
                for ct in chunk_texts:
                    cr = predict_sentiment(ct, model, vocab, device)
                    chunk_label, chunk_conf = apply_college_domain_correction(ct, cr["label"], cr["confidence"])
                    chunks.append({
                        "text":       ct,
                        "label":      chunk_label,
                        "confidence": chunk_conf,
                    })
                    chunk_labels.add(chunk_label)

                if "Positive" in chunk_labels and "Negative" in chunk_labels:
                    full_label = "Mixed"

        except Exception as e:
            logger.error(f"Inference failed: {e}")
            full_label      = "Mixed"
            full_confidence = 0.5
            chunks          = []
    else:
        logger.warning("Model not loaded — returning dummy output.")
        full_label      = "Positive"
        full_confidence = 0.88
        chunks          = []

    opinion = generate_opinion(review_text, full_label, full_confidence)
    chunks_with_opinions = generate_chunk_opinions(chunks) if chunks else []

    fake_flag, fake_reason = detect_fake_review(
        review_text, full_label, full_confidence, rating
    )

    aspects = extract_aspects(review_text)

    first_person = is_first_person(review_text)

    return jsonify({
        "label":          full_label,
        "confidence":     round(float(full_confidence), 4),
        "opinion":        opinion,
        "chunks":         chunks_with_opinions,
        "fake_flag":      fake_flag,
        "fake_reason":    fake_reason,
        "aspects":        aspects,
        "is_first_person": first_person,
    })


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "model_loaded": MODEL_READY}), 200


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
