import pytest
from src.services.scoring import compute_safety_score

def test_safe_document():
    text = "Dear Citizen, This is a routine acknowledgement of your application filed under the Right to Information Act with Ref No: RTI/2026/8891."
    result = compute_safety_score(text)
    assert result["safety_score"] >= 80
    assert result["verdict_band"] in ["Safe", "Caution"]

def test_fraudulent_document():
    text = "URGENT NOTICE from cyber-police-gov.com. Your Aadhaar number and bank account are frozen due to money laundering. Pay INR 50,000 immediately via crypto bitcoin and send OTP and PIN to scammer@gmail.com. Arrest warrant issued within 2 hours. Click http://bit.ly/fake-police-notice"
    result = compute_safety_score(text)
    assert result["safety_score"] < 40
    assert result["verdict_band"] in ["Suspicious", "Likely Fraudulent"]
