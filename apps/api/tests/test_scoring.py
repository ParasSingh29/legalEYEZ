from src.services.scoring import compute_safety_score, compute_score_from_signals


def test_appendix_a1_legitimate_smime_tax_assessment():
    """Verify Appendix A.1 trace: S/MIME-signed tax assessment -> ~96.4 Safe."""
    result = compute_score_from_signals(
        s_dkim=1.00,
        s_dom=0.95,
        s_seal=0.95,
        seal_present=True,
        brand_match=1.00,
        layout_discrepancy=0.05,
        urgency_score=0.05,
        h_max=0.05,
        excess_hazard=0.0,
        text_extraction_confidence=0.98,
    )
    assert result["verdict_band"] == "Safe"
    assert 96.3 <= result["safety_score"] <= 96.6
    assert result["variables"]["c_raw"] == 0.97
    assert result["variables"]["c_auth"] == 0.97
    assert result["variables"]["c_layout"] == 0.95
    assert result["variables"]["p_ling"] == 1.0
    assert result["variables"]["p_int"] == 1.0


def test_appendix_a2_spoofed_fine_notice():
    """Verify Appendix A.2 trace: spoofed fine notice -> 0.01 Unsafe."""
    result = compute_score_from_signals(
        s_dkim=0.00,
        s_dom=0.20,
        s_seal=0.85,
        seal_present=True,
        brand_match=0.10,
        layout_discrepancy=0.15,
        urgency_score=0.90,
        h_max=0.95,
        excess_hazard=0.0,
        text_extraction_confidence=0.95,
    )
    assert result["verdict_band"] == "Unsafe"
    assert result["safety_score"] == 0.01
    assert abs(result["variables"]["c_raw"] - 0.097) < 1e-4
    assert abs(result["variables"]["c_auth"] - 0.0315) < 1e-4
    assert abs(result["variables"]["base_score"] - 0.0718) < 2e-3
    assert abs(result["variables"]["p_ling"] - 0.179) < 2e-3
    assert abs(result["variables"]["p_int"] - 0.0077) < 1e-3


def test_low_ocr_confidence_triggers_suspicious():
    """Section 3.7: Safe score >= 75 drops to Suspicious when OCR confidence < 0.50."""
    result = compute_score_from_signals(
        s_dkim=1.00,
        s_dom=0.95,
        s_seal=0.95,
        seal_present=True,
        brand_match=1.00,
        layout_discrepancy=0.05,
        urgency_score=0.05,
        h_max=0.05,
        text_extraction_confidence=0.42,
    )
    assert result["safety_score"] >= 75
    assert result["verdict_band"] == "Suspicious"


def test_hard_block_precheck_dmarc_reject():
    """Section 3.5 & 3.7: DMARC fail under p=reject sets is_hard_block=1 and Unsafe."""
    email_text = (
        "Authentication-Results: mx.example; dkim=fail; dmarc=fail (p=reject)\n"
        "From: billing@official-tax.gov.in\nYour tax assessment is ready."
    )
    result = compute_safety_score(email_text)
    assert result["is_hard_block"] == 1
    assert result["safety_score"] == 0.0
    assert result["verdict_band"] == "Unsafe"


def test_safe_and_fraudulent_text_classification():
    safe_text = (
        "Dear Citizen, This is an acknowledgement of your application under the "
        "Right to Information Act with Ref No: RTI/2026/8891 at https://rtionline.gov.in."
    )
    safe_res = compute_safety_score(safe_text)
    assert safe_res["verdict_band"] == "Safe"
    assert safe_res["safety_score"] >= 75

    fraud_text = (
        "URGENT NOTICE from cyber-police-gov.com. Your Aadhaar number and bank account "
        "are frozen due to money laundering. Pay INR 50,000 immediately via crypto bitcoin "
        "and send OTP and PIN to scammer@gmail.com. Arrest warrant issued within 2 hours. "
        "Click http://bit.ly/fake-police-notice"
    )
    fraud_res = compute_safety_score(fraud_text)
    assert fraud_res["verdict_band"] == "Unsafe"
    assert fraud_res["safety_score"] < 50
    assert len(fraud_res["highlights"]) > 0
