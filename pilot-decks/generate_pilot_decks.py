"""
Generate the four Atlas pilot handouts from the current PILOT.md walkthrough.

Run from the repository root: python3 pilot-decks/generate_pilot_decks.py
The filenames stay unchanged so existing links continue to open each handout.
"""
from pathlib import Path

from lxml import etree
from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.opc.constants import RELATIONSHIP_TYPE as RT
from pptx.oxml.ns import qn
from pptx.util import Inches, Pt


BLACK = RGBColor(0, 0, 0)
WHITE = RGBColor(255, 255, 255)
GRAY = RGBColor(199, 199, 199)
MUTED = RGBColor(143, 143, 143)
YELLOW = RGBColor(252, 192, 26)
GREEN = RGBColor(129, 188, 54)
HAIRLINE = RGBColor(42, 42, 42)
FONT = "Helvetica Neue"
SLIDE_WIDTH, SLIDE_HEIGHT = Inches(13.333), Inches(7.5)

GUIDES = {
    "pilot": ("Pilot walkthrough", "PILOT.md#walk-through-the-pilot"),
    "setup": ("Workspace setup", "PILOT.md#set-up-the-workspace"),
    "identity": ("Identity setup", "docs/it/auth-and-identity.md"),
    "tiers": ("Tier and permissions", "docs/tiers.md"),
    "navigator": ("Navigator guide", "docs/users/navigator-guide.md"),
    "journey": ("Journey guide", "docs/users/journey-phases.md"),
    "partner": ("Partner guide", "docs/users/partner-guide.md"),
}

# Each step is (heading, where, action, record or boundary to check, guide).
# Walkthrough prompts follow PILOT.md; procedure details follow the linked guides.
DECKS = (
    {
        "file": "Atlas-Pilot-01-Administrator.pptx",
        "role": "Coordinator",
        "key": "t4plus",
        "accent": YELLOW,
        "summary": "Check pilot setup and relationships. Verify changes with the affected person's own sign-in.",
        "steps": (
            (
                "Check active people and enrollments",
                "/app / admin controls",
                "Sign in as the Coordinator. Open admin controls and inspect the active people and enrollments.",
                "Compare the records with the people prepared for this pilot. Directory rows marked is_pilot are not sign-in accounts.",
                "pilot",
            ),
            (
                "Confirm tier standing",
                "admin controls / Admin Directory or person-to-tier matrix",
                "Open the test person's standing. If a change is needed, use the tier editor on that existing person and save.",
                "Staff accounts match t3a, t4 or t4plus. The partner has a partner assignment and organization contact. New sign-ups default to t1, not partner.",
                "tiers",
            ),
            (
                "Check assignment relationships",
                "admin controls / assignment tools",
                "Give the Peer Navigator a test enrollment and add that navigator to the Supervisor's roster. Keep another enrollment outside their scope.",
                "The enrollment-navigator link, supervisor roster and partner contact name the intended people and organization.",
                "setup",
            ),
            (
                "Reload and verify the affected person",
                "Fresh session / affected test account",
                "Reload after each change. Then sign in as the affected person and repeat the relevant walkthrough action.",
                "A saved Coordinator record is a setup check. The affected person's session establishes that person's working access.",
                "pilot",
            ),
            (
                "Check a public referral",
                "/ signed out; then /app / Leads as eligible staff",
                "Submit a synthetic referral. As eligible staff, open Leads and inspect the unowned pickup card before claiming it.",
                "The visitor receives confirmation, not intake history or an enrollment. A partner inquiry is outreach, not an admission lead.",
                "pilot",
            ),
            (
                "Separate access from commissioning",
                "Working session / PILOT.md replay instructions",
                "Record the action, account and outcome. Use the replay only with its four fixed identities and a disposable fixture database.",
                "Warehouse exports are not an end-user surface. Replay covers selected reads, not browser writes, all seven tiers or site commissioning.",
                "pilot",
            ),
        ),
    },
    {
        "file": "Atlas-Pilot-02-Navigator.pptx",
        "role": "Peer Navigator",
        "key": "t3a",
        "accent": GREEN,
        "summary": "Work assigned enrollees, record your own forms and admit eligible leads through the current procedures.",
        "steps": (
            (
                "Inspect your assignments",
                "/app / My Wallet",
                "Open + beside the person circles. Select the assigned test enrollee and inspect that enrollment.",
                "The assigned enrollee is in scope. An unrelated enrollment's clinical record is not. Confirm the second test enrollment stays outside your scope.",
                "navigator",
            ),
            (
                "Record feedback and self-reflection",
                "My Wallet / enrollee and self-reflection cards",
                "After a synthetic encounter, collect Intentional Peer Support Core Competencies (IPSCC) feedback. Complete your self-assessment and reopen both histories.",
                "The ten IPSCC ratings each use 1 to 5. You can see the submission receipt and note, not the raw ratings. Compare saved records, not just a receipt.",
                "navigator",
            ),
            (
                "Pick up and work a lead",
                "Leads / unowned pickup card",
                "Pick up the synthetic lead and confirm the owner. Record contact, notes and authorized coverage before choosing refer for scheduling.",
                "The pickup card is limited. Pickup does not create an enrollment. For a covered plan, save the insurance number and clear the single case agreement; uninsured needs neither.",
                "navigator",
            ),
            (
                "Check regulation separately from review timing",
                "Assigned enrollee / assessments",
                "Open the latest completed Mental Health Self-Care Agency (MH-SCA) and Stress Vulnerability Scale (SVS) results.",
                "Both latest results must pass. With forced review enabled, both also need completion inside the rolling window. A timely failure does not clear regulation; Atlas pass thresholds are placeholders.",
                "journey",
            ),
            (
                "Plan a route and record resolution",
                "Cleared enrollee / route planning",
                "Review partner candidates for the active Z-codes. Assign a station, then use its completion control to record the codes resolved, partner and any note.",
                "Highlighting a candidate does not save an assignment. A parent-code group is complete only when all its active child codes are resolved.",
                "journey",
            ),
            (
                "Record functioning and check scope",
                "Assessments / renewal; then unrelated enrollment",
                "Open renewal and choose the Inventory of Psychosocial Functioning (IPF) or Brief Inventory of Psychosocial Functioning (B-IPF). Answer the prompts, complete the form and reopen history.",
                "The Atlas functioning gate uses a mean of at least 4 on a 0 to 6 scale; the official impairment score is separate. An unrelated clinical record remains outside your scope.",
                "journey",
            ),
        ),
    },
    {
        "file": "Atlas-Pilot-03-Supervisor.pptx",
        "role": "Supervisor",
        "key": "t4",
        "accent": GREEN,
        "summary": "Review peers on your roster and record your side of supervision. The roster defines the supervised work.",
        "steps": (
            (
                "Confirm your roster",
                "/app / My Wallet / assignments",
                "Open the assignments control with + beside the person circles. Find the Peer Navigator prepared for this pilot.",
                "The expected navigator appears on your roster. Compare the scope with an enrollment assigned outside that relationship.",
                "pilot",
            ),
            (
                "Open a review task",
                "My Wallet / review task for the supervised navigator",
                "Open a due review for that navigator. Read the saved self-assessment and the comparisons available to you.",
                "The task belongs to the rostered person. A due row follows configured form timing; it is not necessarily due every Monday.",
                "navigator",
            ),
            (
                "Submit your side of a session",
                "My Wallet / supervision task / session desk",
                "Open the Connect, Recognize, Encourage, Acknowledge, Train, and Empower (C.R.E.A.T.E.) session for the active pairing. Record and submit your own side.",
                "The session identifies both participants. The navigator submits their own side; check the generated reflection against the saved notes.",
                "navigator",
            ),
            (
                "Close and reopen the session",
                "C.R.E.A.T.E. desk / same session",
                "After both sides are submitted, close the session. Reopen the saved session and its reflection history.",
                "The saved session is closed and no longer editable. Name-only historical records do not establish the participant pairing.",
                "navigator",
            ),
            (
                "Check the supervision boundary",
                "Fresh session / records outside your roster",
                "Compare the records you can open with the navigators and enrollments actually assigned to this supervision relationship.",
                "A supervisor title alone does not make every enrollee a supervised case. Report the account and any unexpected record rather than treating a blank list as proof.",
                "pilot",
            ),
        ),
    },
    {
        "file": "Atlas-Pilot-04-Partner.pptx",
        "role": "Partner",
        "key": "partner",
        "accent": YELLOW,
        "summary": "Submit referrals and your organization's capacity survey. Check your station separately from staff workflows.",
        "steps": (
            (
                "Confirm your organization",
                "/app / partner account",
                "Sign in with the account linked to the test organization. Check the displayed organization before opening a partner workflow.",
                "The organization is the intended test site. If it is wrong, have the coordinator check the partner record and contact link before submitting.",
                "partner",
            ),
            (
                "Send a synthetic referral",
                "referral portal / or / signed out",
                "Enter invented referral details and submit. You do not need to unlock my station first.",
                "Receipt is confirmed. Referral does not enroll the person or grant access to the clinical record. Keep the same form open to retry an unconfirmed submission.",
                "partner",
            ),
            (
                "Complete the capacity survey",
                "service capacity / /z-code-surveys#service-capacity",
                "Confirm the contact and organization. Answer the burden survey for services actually provided, then complete the survey.",
                "History shows a completed record under the right organization. Drafts can resume; completed surveys are read-only. Domain-spectrum answers alone do not qualify a station.",
                "partner",
            ),
            (
                "Check station readiness",
                "/app / survey history and my station",
                "Return to the partner workspace and open my station when it is available. Select a specialty coin to inspect its associated codes.",
                "Readiness needs the organization profile and latest completed 2026-z-burden-v2 survey. At least one encountered code needs a numeric score and one child code must score above 6.",
                "partner",
            ),
            (
                "Keep an honest survey outcome",
                "Survey history / same partner session",
                "Reopen the completed survey. If truthful answers do not qualify a specialty, leave the scores as submitted and record that outcome.",
                "A score of 6, all not encountered, or a draft does not unlock my station. Do not change scores to force the menu to appear.",
                "partner",
            ),
            (
                "Check the partner boundary",
                "Partner menus / station timeline when available",
                "Look for the staff caseload and clinical assessments. Where scoped station records exist, select a Z-code marker to read its definition and date.",
                "The partner role grants no staff caseload or clinical assessments. A station marker is not access to an enrollee's clinical record.",
                "pilot",
            ),
        ),
    },
)


def text(slide, value, x, y, width, height, size=16, color=WHITE, bold=False):
    frame = slide.shapes.add_textbox(
        Inches(x), Inches(y), Inches(width), Inches(height)
    ).text_frame
    frame.word_wrap = True
    frame.margin_left = frame.margin_right = 0
    frame.margin_top = frame.margin_bottom = 0
    run = frame.paragraphs[0].add_run()
    run.text = value
    run.font.name = FONT
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color
    return frame


def link(slide, guide, x, y, width=3.6):
    label, target = GUIDES[guide]
    frame = text(slide, "", x, y, width, 0.3, size=12, color=GREEN)
    run = frame.paragraphs[0].add_run()
    run.text = label + " ↗"
    run.font.name = FONT
    run.font.size = Pt(12)
    run.font.color.rgb = GREEN
    run.font.underline = True
    run.hyperlink.address = "../" + target


def base_slide(prs, accent):
    slide = prs.slides.add_slide(prs.slide_layouts[6])
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = BLACK
    stripe = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, 0, 0, Inches(0.15), SLIDE_HEIGHT)
    stripe.fill.solid()
    stripe.fill.fore_color.rgb = accent
    stripe.line.fill.background()
    rule = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, Inches(0.8), Inches(6.68), Inches(11.7), Pt(1)
    )
    rule.fill.solid()
    rule.fill.fore_color.rgb = HAIRLINE
    rule.line.fill.background()
    text(slide, "atlas × lucid living  /  Pilot handout", 0.8, 6.9, 8.2, 0.3, 11, MUTED)
    link(slide, "pilot", 9.4, 6.9)
    return slide


def title_slide(prs, deck):
    slide = base_slide(prs, deck["accent"])
    text(slide, "ATLAS × LUCID LIVING", 0.8, 0.85, 11.7, 0.4, 15, GREEN, True)
    text(slide, deck["role"], 0.8, 1.65, 11.7, 0.95, 48, WHITE, True)
    text(slide, "Role: " + deck["key"], 0.8, 2.75, 11.7, 0.4, 18, deck["accent"], True)
    text(slide, deck["summary"], 0.8, 3.5, 11.4, 0.95, 22, GRAY)
    text(slide, "Use a disposable, non-production project and synthetic people and encounters.",
         0.8, 4.7, 11.5, 0.6, 17, WHITE)
    text(slide, "Sign in with your own test account and a fresh browser session.\nAsk the facilitator for access; this handout contains no credentials.",
         0.8, 5.45, 11.5, 0.9, 17, GRAY)
    link(slide, "setup", 0.8, 6.32, 2.8)
    link(slide, "identity", 3.8, 6.32, 2.8)
    link(slide, "tiers", 6.8, 6.32, 3.0)


def step_slide(prs, deck, index, step):
    heading, where, action, check, guide = step
    slide = base_slide(prs, deck["accent"])
    text(slide, f"{deck['role']}  /  {index} of {len(deck['steps'])}",
         0.8, 0.5, 11.7, 0.35, 13, deck["accent"], True)
    text(slide, heading, 0.8, 1.05, 11.7, 0.85, 30, WHITE, True)
    text(slide, "WHERE", 0.8, 2.1, 1.45, 0.35, 12, GREEN, True)
    text(slide, where, 2.45, 2.05, 10.0, 0.8, 17, GRAY)
    text(slide, "DO", 0.8, 3.1, 1.45, 0.35, 12, WHITE, True)
    text(slide, action, 2.45, 3.05, 10.0, 1.25, 19, WHITE)
    text(slide, "CHECK", 0.8, 4.55, 1.45, 0.35, 12, deck["accent"], True)
    text(slide, check, 2.45, 4.5, 10.0, 1.25, 17, GRAY)
    link(slide, guide, 2.45, 6.1, 5.0)


def closing_slide(prs, deck):
    slide = base_slide(prs, deck["accent"])
    text(slide, "Record what this session showed", 0.8, 0.85, 11.7, 0.8, 32, WHITE, True)
    text(slide, "Reopen saved work with the same account. Record the account, action, expected item and any error.",
         0.8, 2.0, 11.5, 0.85, 20, GRAY)
    text(slide, "A blank list can mean no assignment or a failed read. A menu opening or a Coordinator preview does not prove another person's Row-Level Security (RLS) scope.",
         0.8, 3.1, 11.5, 1.0, 20, WHITE)
    text(slide, "These are exercise steps, not evidence that a site is commissioned. The facilitator verifies the disposable environment separately.",
         0.8, 4.45, 11.5, 0.9, 20, GRAY)
    text(slide, "When finished, tell the facilitator to retire the test logins or discard the disposable environment.",
         0.8, 5.65, 11.5, 0.75, 18, WHITE)


def set_link_colors(prs):
    # Theme hyperlink colors paint blue on black unless the scheme uses the Atlas green.
    theme = prs.slide_masters[0].part.part_related_by(RT.THEME)
    root = etree.fromstring(theme.blob)
    scheme = root.find(qn("a:themeElements")).find(qn("a:clrScheme"))
    scheme.find(qn("a:hlink")).find(qn("a:srgbClr")).set("val", "81BC36")
    scheme.find(qn("a:folHlink")).find(qn("a:srgbClr")).set("val", "81BC36")
    theme._blob = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)


def build():
    for deck in DECKS:
        prs = Presentation()
        prs.slide_width, prs.slide_height = SLIDE_WIDTH, SLIDE_HEIGHT
        set_link_colors(prs)
        title_slide(prs, deck)
        for index, step in enumerate(deck["steps"], 1):
            step_slide(prs, deck, index, step)
        closing_slide(prs, deck)
        path = Path(__file__).resolve().parent / deck["file"]
        prs.save(path)
        print(f"{path.name}: {len(prs.slides)} slides")


if __name__ == "__main__":
    build()
