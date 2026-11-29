"""Unicode PDF screening report generator using fpdf2."""

from datetime import datetime
from pathlib import Path
from typing import Any

from fpdf import FPDF


def _find_unicode_font() -> tuple[Path | None, Path | None]:
    """Locate a TTF font supporting Uzbek Latin (o', g') and Cyrillic characters."""
    candidates = [
        (
            Path("C:/Windows/Fonts/arial.ttf"),
            Path("C:/Windows/Fonts/arialbd.ttf"),
        ),
        (
            Path("C:/Windows/Fonts/segoeui.ttf"),
            Path("C:/Windows/Fonts/segoeuib.ttf"),
        ),
        (
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
            Path("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"),
        ),
        (
            Path("/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"),
            Path("/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"),
        ),
    ]
    for regular, bold in candidates:
        if regular.exists():
            return regular, bold if bold.exists() else regular
    return None, None


def _sanitize_ascii(text: str) -> str:
    return text.encode("latin-1", "replace").decode("latin-1")


def generate_session_pdf(
    session_id: str,
    profile_name: str,
    birth_year: int | None,
    uses_glasses: bool | None,
    distance_mm: int | None,
    input_mode: str,
    evaluation: dict[str, Any],
    results_list: list[dict[str, Any]],
) -> bytes:
    """Build a 1-2 page Unicode PDF screening summary report."""
    pdf = FPDF()
    pdf.set_margins(14, 14, 14)
    pdf.set_auto_page_break(auto=True, margin=15)
    pdf.add_page()

    reg_font, bold_font = _find_unicode_font()
    use_unicode = reg_font is not None
    if use_unicode and reg_font and bold_font:
        pdf.add_font("KozimFont", "", str(reg_font))
        pdf.add_font("KozimFont", "B", str(bold_font))
        font_family = "KozimFont"
    else:
        font_family = "Helvetica"

    def txt(value: str) -> str:
        return value if use_unicode else _sanitize_ascii(value)

    def line_cell(h: float, text_val: str) -> None:
        pdf.set_x(pdf.l_margin)
        pdf.cell(pdf.epw, h, txt(text_val), new_x="LMARGIN", new_y="NEXT")

    def para(h: float, text_val: str, fill: bool = False) -> None:
        pdf.set_x(pdf.l_margin)
        pdf.multi_cell(pdf.epw, h, txt(text_val), fill=fill)

    # Header
    pdf.set_fill_color(15, 118, 110)
    pdf.rect(0, 0, 210, 28, style="F")
    pdf.set_text_color(255, 255, 255)
    pdf.set_font(font_family, "B", 17)
    pdf.set_xy(14, 7)
    pdf.cell(pdf.epw, 8, txt("Okulist AI — ko'rish skrining hisoboti"))
    pdf.set_font(font_family, "", 9)
    pdf.set_xy(14, 16)
    pdf.cell(
        pdf.epw,
        6,
        txt(
            f"Hisobot ID: {session_id[:8]}  |  Sana: {datetime.now().strftime('%Y-%m-%d %H:%M')}"
        ),
    )

    pdf.set_text_color(15, 31, 34)
    pdf.set_xy(pdf.l_margin, 34)

    # Disclaimer banner
    pdf.set_fill_color(254, 243, 199)
    pdf.set_font(font_family, "B", 10)
    para(
        6,
        evaluation.get("disclaimer", "Bu tibbiy tashxis emas, dastlabki skrining."),
        fill=True,
    )
    pdf.ln(4)

    # Profile & test conditions
    pdf.set_font(font_family, "B", 11)
    line_cell(7, "Foydalanuvchi va shartlar")
    pdf.set_font(font_family, "", 10)
    glasses_str = (
        "Ha" if uses_glasses else ("Yo'q" if uses_glasses is False else "Ko'rsatilmagan")
    )
    age_str = str(datetime.now().year - birth_year) if birth_year else "Ko'rsatilmagan"
    line_cell(
        6,
        f"Profil: {profile_name or 'Foydalanuvchi'}  |  Yosh: {age_str}  |  Ko'zoynak: {glasses_str}",
    )
    line_cell(6, f"Masofa: {distance_mm or 1000} mm  |  Javob usuli: {input_mode}")
    sess_kind = evaluation.get("session_kind", "combined")
    calib = evaluation.get("calibration_method", "estimated")
    rule_ver = evaluation.get("rule_version", "1.2.0")
    line_cell(6, f"Test turi: {sess_kind}  |  Kalibrlash: {calib}  |  Qoida versiyasi: v{rule_ver}")
    pdf.ln(4)

    # Doctor clinical review if approved
    review = evaluation.get("clinical_review")
    if review:
        pdf.set_fill_color(224, 242, 254)
        pdf.set_font(font_family, "B", 10)
        line_cell(6.5, f"Shifokor qaydi: {review.get('doctor_name', '')} ({review.get('updated_at', '')})")
        pdf.set_font(font_family, "", 9.5)
        para(5.5, f"Holat: {review.get('review_status')} — {review.get('clinical_note', '')}", fill=True)
        pdf.ln(3)

    # Overall summary
    overall = str(evaluation.get("overall", "green")).upper()
    pdf.set_font(font_family, "B", 12)
    line_cell(7, f"Umumiy holat: {overall}")
    pdf.set_font(font_family, "", 10)
    para(6, evaluation.get("summary_text", ""))
    pdf.ln(3)

    # Eye metrics
    eye_metrics = evaluation.get("eye_metrics") or {}
    if eye_metrics:
        pdf.set_font(font_family, "B", 11)
        line_cell(7, "Ko'rish o'tkirligi ko'rsatkichlari")
        pdf.set_font(font_family, "", 10)
        for eye_code, m in eye_metrics.items():
            label = "O'ng ko'z (OD)" if eye_code == "OD" else "Chap ko'z (OS)"
            line_cell(
                6,
                f"• {label}: o'nlik {m.get('decimal')}  |  logMAR {m.get('logmar')}  |  Snellen {m.get('snellen')}",
            )
        pdf.ln(3)

    # Other tests summary
    extra_tests = [r for r in results_list if r.get("test_code") not in ("va", "va_letters")]
    if extra_tests:
        pdf.set_font(font_family, "B", 11)
        line_cell(7, "Qo'shimcha skrining testlari")
        pdf.set_font(font_family, "", 10)
        for r in extra_tests:
            code = r.get("test_code", "")
            sev = r.get("severity") or "-"
            score = r.get("score") or {}
            line_cell(6, f"• {code.upper()} ({r.get('eye', 'OU')}): daraja={sev}, natija={score}")
        pdf.ln(3)

    # Advice cards
    cards = evaluation.get("cards") or []
    if cards:
        pdf.set_font(font_family, "B", 11)
        line_cell(7, "Kamchiliklar va tavsiyalar")
        for c in cards:
            pdf.set_font(font_family, "B", 10)
            para(5.5, f"- {c.get('what_detected', '')}")
            pdf.set_font(font_family, "", 9.5)
            para(5, f"  Mazmuni: {c.get('what_it_could_mean', '')}")
            for act in c.get("actions", []):
                para(5, f"    * {act}")
            line_cell(
                5,
                f"  Muddat: {c.get('timeframe', '')}  |  Mutaxassis: {c.get('specialist', '')}",
            )
            pdf.ln(2)

    return bytes(pdf.output())
