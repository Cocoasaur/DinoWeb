"""Shared content and single-column, ATS-friendly styles for the résumé and curriculum vitae.

Run with python-docx: `python scripts/generate_resume.py` and `python scripts/generate_cv.py`,
then export each .docx to PDF (`soffice --headless --convert-to pdf`)."""

from pathlib import Path

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Mm, Pt, RGBColor


OUTPUT = Path(__file__).resolve().parents[1] / "src" / "assets" / "resume"
NAME = "John Jessienel M. Arquesola"
FONT = "Times New Roman"
CONTACT = (
    ("Iloilo City, Philippines", None),
    ("arquesola.jl@gmail.com", "mailto:arquesola.jl@gmail.com"),
    ("+63 961 557 0380", "tel:+639615570380"),
    ("linkedin.com/in/jl-arquesola", "https://www.linkedin.com/in/jl-arquesola"),
    ("github.com/Cocoasaur", "https://github.com/Cocoasaur"),
)
# Professional summary: built only from facts listed elsewhere in this file.
SUMMARY = (
    "Computer Science student building full-stack applications with JavaScript, React, and Firebase. "
    "Leads UI/UX design for the Augustinian Developer Society and serves as Data Science Lead at the "
    "Institute of Computer Science, University of San Agustin."
)
SKILLS = (
    ("Programming Languages", "JavaScript, TypeScript, Python, Java, GDScript"),
    ("Web Development", "React, HTML5, CSS3, Tailwind CSS, Vite, Node.js, Three.js, GSAP"),
    ("Cloud and Databases", "Firebase, Cloud Firestore, Cloud Functions, MySQL, SQLite"),
    ("UI/UX Design", "User interface design, prototyping, Figma, Canva"),
    ("Developer Tools", "Git, GitHub, Postman, Visual Studio Code, draw.io, Tkinter, Godot Engine"),
)
# (role, organization, dates, bullets...) newest first. Bullets start with an
# action verb; present tense for current roles.
LEADERSHIP = (
    (
        "UI/UX Lead", "Augustinian Developer Society, University of San Agustin", "Nov 2026 - Present",
        "Lead the design team designing the Augustinian Developer Society website.",
    ),
    (
        "Data Science Lead", "Institute of Computer Science, University of San Agustin", "Sep 2026 - Present",
        "Facilitate the institute's events and workshops.",
    ),
    (
        "Quality Assurance Lead", "Augustinian Developer Society, University of San Agustin", "Aug 2025 - Sep 2026",
        "Judge DevDash Hackathon submissions and audit competing teams' GitHub repositories for compliance.",
        "Set development standards and review code for performance and usability.",
    ),
    (
        "Junior Developer", "Augustinian Developer Society, University of San Agustin", "Oct 2024 - Aug 2025",
        "Helped maintain senior developers' outputs for organization events, with setup and on-site technical support.",
        "Joined online hackathons focused on real-world problems.",
    ),
)
# Roles the résumé shows in full (the rest show their first bullet only).
RESUME_FULL_ROLES = ("Junior Developer",)
# (title, role, link, technologies, bullets...)
PROJECTS = (
    (
        "ADS Website 2026", "Augustinian Developer Society",
        ("github.com/randrada-usa/ADS_website_2026", "https://github.com/randrada-usa/ADS_website_2026"),
        "Aug 2026 - Present",
        "Next.js, TypeScript, CSS",
        "Spearheaded the website's visual and UI/UX design.",
        "Built responsive front-end sections for the homepage and department pages.",
        "Refined navigation, activity filters, layouts, and interactive motion across the site.",
    ),
    (
        "ICSLink", "Developer", None,
        "Nov 2026 - Present",
        "Next.js, TypeScript, Tailwind CSS, GSAP",
        "Contributed to the UI/UX design, system flow, and implementation of the Institute of Computer Science website in the ICSLink monorepo.",
        "Implemented the website's Officers and Showcase sections.",
    ),
    (
        "Quarto", "Design Lead and Full-Stack Developer", ("quarto-4d613.web.app", "https://quarto-4d613.web.app"),
        "JavaScript, Firebase, Cloud Functions, Cloud Firestore",
        "Spearheaded product and interface design as part of a four-person team.",
        "Spearheaded full-stack development of administrator and tenant portals for boarding-house management.",
        "Implemented Cloud Functions, Firestore transactions, indexed queries, role-based security rules, and audit logs.",
        "Added caching, input validation, and recovery for soft-deleted records.",
    ),
    (
        "DinoWeb", "Front-End Developer", ("cocoasaur.github.io/DinoWeb", "https://cocoasaur.github.io/DinoWeb/"),
        "React, Vite, GSAP, WebGL, GitHub Pages",
        "Designed the interface and interactions for a responsive static web portfolio.",
        "Built the front end with React, GSAP, and WebGL shaders, then deployed it to GitHub Pages.",
        "Added asset preloading to improve the portfolio's loading experience.",
    ),
    (
        "Earth Arcade", "Full-Stack Game Developer",
        ("github.com/FlimsyOwl12/GAME-ON-Hackathon-Earth-Arcade", "https://github.com/FlimsyOwl12/GAME-ON-Hackathon-Earth-Arcade"),
        "Godot Engine, GDScript",
        "Designed the game interfaces and scene transitions for a climate-action hackathon game.",
        "Built the gameplay logic and supporting backend systems in Godot with GDScript.",
    ),
    (
        "TIP Airlines", "Full-Stack Developer", None,
        "Python, Tkinter, SQLite",
        "Developed passenger-booking and flight-scheduling workflows in a Python desktop application.",
        "Connected the application to SQLite for local data storage.",
    ),
    (
        "Pastry Shop Management System", "Front-End Developer", None,
        "Java, MySQL",
        "Designed front-end screens for inventory and sales management.",
        "Created charts to present sales trends.",
    ),
)
# Projects whose tuple carries its own date after the link.
DATED_PROJECTS = ("ADS Website 2026", "ICSLink")
PROJECT_DATES = {
    "Quarto": "Apr 2026",
    "DinoWeb": "Oct 2026 - Nov 2026",
    "Earth Arcade": "Aug 2025",
}
# (name, issuer, date) newest first.
CERTIFICATIONS = (
    ("Introduction to Cloud Computing", "Simplilearn SkillUp", "Nov 2026"),
    ("Introduction to Modern AI", "Cisco Networking Academy", "Nov 2026"),
    ("Introduction to Cybersecurity", "Cisco Networking Academy", "Sep 2026"),
    ("Getting Started with Cisco Packet Tracer", "Cisco Networking Academy", "Sep 2026"),
    ("Introduction to Data Science", "Cisco Networking Academy, DICT-ITU DTC Initiative", "Jul 2026"),
    ("Python Essentials 1", "Cisco Networking Academy", "Jul 2026"),
    ("Introduction to Data Science", "Cisco Networking Academy", "Oct 2025"),
)
RESUME_CERTIFICATIONS_2026 = tuple(
    (name, issuer, date)
    for name, issuer, date in CERTIFICATIONS
    if date.endswith("2026") and issuer.startswith(("Cisco Networking Academy", "Simplilearn SkillUp"))
)
COURSES = (
    ("Code a Joke-Telling Talkbot", "Google for Education", "Jun 2025"),
    ("Getting Started with Microsoft Excel", "Coursera Project Network", "Jun 2025"),
    ("Finding, Sorting, and Filtering Data in Microsoft Excel", "Coursera Project Network", "Jun 2025"),
)
ACTIVITIES = (
    ("2nd Runner-Up", "Philippine Collegiate Championship (PCC) Hackathon", "Sep 2026"),
    ("Finalist", "National AI Hackathon", "Aug 2025"),
    ("Volunteer Publicity-Material Designer", "DEVCON Iloilo", "Oct 2024"),
)
EVENTS = (
    ("A.IGNITE", "NVIDIA AI Academy Philippines", "Mar 2025"),
    ("Free Coding Bootcamp: Basic Web Development Workshop", "Zuitt", "Nov 2023"),
    ("DevFest 2023", "Google Developer Groups Bacolod", "Oct 2023"),
)


def style(document, name, size, before=0, after=0):
    styles = document.styles
    result = styles[name] if name in styles else styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
    if name != "Normal":
        result.base_style = styles["Normal"]
    result.font.name = FONT
    result.font.size = Pt(size)
    result.font.color.rgb = RGBColor(0, 0, 0)
    paragraph = result.paragraph_format
    paragraph.space_before = Pt(before)
    paragraph.space_after = Pt(after)
    paragraph.line_spacing = 1.10
    paragraph.keep_together = True
    return result


def force_black_text(document):
    """Pin Word's text to Times New Roman and black instead of theme values."""
    def normalize_run_properties(run_properties):
        fonts = run_properties.find(qn("w:rFonts"))
        if fonts is None:
            fonts = OxmlElement("w:rFonts")
            run_properties.insert(0, fonts)
        for font_name in ("ascii", "hAnsi", "eastAsia", "cs"):
            fonts.set(qn(f"w:{font_name}"), FONT)
        for attribute in ("asciiTheme", "hAnsiTheme", "eastAsiaTheme", "cstheme"):
            fonts.attrib.pop(qn(f"w:{attribute}"), None)

        color = run_properties.find(qn("w:color"))
        if color is None:
            color = OxmlElement("w:color")
            run_properties.append(color)
        color.set(qn("w:val"), "000000")
        for attribute in ("themeColor", "themeTint", "themeShade"):
            color.attrib.pop(qn(f"w:{attribute}"), None)

    for style_item in document.styles:
        if not hasattr(style_item, "font"):
            continue
        style_item.font.name = FONT
        style_item.font.color.rgb = RGBColor(0, 0, 0)
        for run_properties in style_item.element.iter(qn("w:rPr")):
            normalize_run_properties(run_properties)
    for run_properties in document.styles.element.iter(qn("w:rPr")):
        normalize_run_properties(run_properties)
    for run_properties in document.element.iter(qn("w:rPr")):
        normalize_run_properties(run_properties)


def create_document(comprehensive):
    document = Document()
    page = document.sections[0]
    page.page_width = Mm(210)
    page.page_height = Mm(297)
    page.left_margin = page.right_margin = Inches(.48)
    page.top_margin = page.bottom_margin = Inches(.55 if comprehensive else .38)
    body_size = 11 if comprehensive else 10.75

    style(document, "Normal", body_size, after=1.5 if comprehensive else 1)
    document.styles["Normal"].paragraph_format.line_spacing = 1.05
    title = style(document, "Title", 23 if comprehensive else 21, after=4 if comprehensive else 3)
    title.font.bold = True
    title.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title_properties = title.element.get_or_add_pPr()
    border = title_properties.find(qn("w:pBdr"))
    if border is not None:
        title_properties.remove(border)
    title.paragraph_format.keep_with_next = True
    contact = style(document, "Contact Line", 9.15 if comprehensive else 9, after=9 if comprehensive else 5)
    contact.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    contact.paragraph_format.keep_with_next = True
    for level, size, before, after in (
        (1, 13 if comprehensive else 12, 8 if comprehensive else 5, 3 if comprehensive else 2),
        (2, body_size, 5 if comprehensive else 3, 2),
    ):
        heading = style(document, f"Heading {level}", size, before, after)
        heading.font.bold = True
        heading.paragraph_format.keep_with_next = True
        if level == 1:
            properties = heading.element.get_or_add_pPr()
            borders = properties.find(qn("w:pBdr"))
            if borders is None:
                borders = OxmlElement("w:pBdr")
                properties.append(borders)
            bottom = OxmlElement("w:bottom")
            bottom.set(qn("w:val"), "single")
            bottom.set(qn("w:sz"), "4")
            bottom.set(qn("w:space"), "3")
            bottom.set(qn("w:color"), "B8C1C8")
            borders.append(bottom)

    style(document, "List Bullet", body_size, after=1 if comprehensive else 0.5)
    for style_name in ("Normal", "Entry Date", "Record"):
        paragraph_style = document.styles[style_name] if style_name in document.styles else style(document, style_name, body_size, after=0)
        paragraph_style.paragraph_format.tab_stops.add_tab_stop(Inches(7.31), WD_TAB_ALIGNMENT.RIGHT)

    force_black_text(document)

    document.core_properties.author = NAME
    label = "Curriculum Vitae" if comprehensive else "Resume"
    document.core_properties.title = f"{NAME} | {label}"
    document.core_properties.subject = "Computer science and software development"

    document.add_paragraph(NAME.upper(), "Title")
    paragraph = document.add_paragraph(style="Contact Line")
    for index, (label, target) in enumerate(CONTACT):
        if index:
            paragraph.add_run(" | ")
        if target:
            hyperlink(paragraph, label, target)
        else:
            paragraph.add_run(label)

    return document


def hyperlink(paragraph, label, target):
    relationship = paragraph.part.relate_to(target, RELATIONSHIP_TYPE.HYPERLINK, is_external=True)
    link = OxmlElement("w:hyperlink")
    link.set(qn("r:id"), relationship)
    run = OxmlElement("w:r")
    properties = OxmlElement("w:rPr")
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    properties.append(underline)
    color = OxmlElement("w:color")
    color.set(qn("w:val"), "000000")
    properties.append(color)
    run.append(properties)
    text = OxmlElement("w:t")
    text.text = label
    run.append(text)
    link.append(run)
    paragraph._p.append(link)


def add_bullet(document, text):
    paragraph = document.add_paragraph()
    paragraph.alignment = WD_ALIGN_PARAGRAPH.LEFT
    paragraph.paragraph_format.left_indent = Inches(.16)
    paragraph.paragraph_format.first_line_indent = Inches(-.16)
    paragraph.paragraph_format.tab_stops.clear_all()
    paragraph.add_run(f"• {text}")


def add_right_date(paragraph, date):
    paragraph.add_run(f"\t{date}")


def add_summary(document):
    document.add_heading("Professional Summary", 1)
    document.add_paragraph(SUMMARY)


def add_education(document, comprehensive):
    document.add_heading("Education", 1)
    line = document.add_paragraph()
    line.add_run("Bachelor of Science in Computer Science").bold = True
    line.add_run(" | University of San Agustin")
    add_right_date(line, "Expected Jun 2027")
    if comprehensive:
        add_bullet(document, "Relevant coursework: software development, algorithms, data structures.")
        senior = document.add_paragraph()
        senior.add_run("Senior High School, STEM").bold = True
        senior.add_run(" | St. Anthony's College")
        add_right_date(senior, "2021 - 2023")
        junior = document.add_paragraph()
        junior.add_run("Junior High School and Elementary").bold = True
        junior.add_run(" | Dao Catholic High School, Inc.")
        add_right_date(junior, "2011 - 2020")


def add_skills(document):
    document.add_heading("Technical Skills", 1)
    for category, values in SKILLS:
        paragraph = document.add_paragraph()
        paragraph.add_run(f"{category}: ").bold = True
        paragraph.add_run(values)


def add_leadership(document, comprehensive):
    document.add_heading("Leadership Experience", 1)
    for role, organization, dates, *bullets in LEADERSHIP:
        paragraph = document.add_paragraph()
        paragraph.add_run(role).bold = True
        paragraph.add_run(f" | {organization}")
        add_right_date(paragraph, dates)
        paragraph.paragraph_format.keep_with_next = True
        for text in bullets if comprehensive or role in RESUME_FULL_ROLES else bullets[:1]:
            add_bullet(document, text)


def add_project(document, project, comprehensive):
    title, role, link, *details = project
    project_date = None
    if title in DATED_PROJECTS:
        project_date, technologies, *bullets = details
    else:
        technologies, *bullets = details
        project_date = PROJECT_DATES.get(title)
    paragraph = document.add_paragraph()
    paragraph.add_run(title).bold = True
    paragraph.add_run(f" | {role}")
    if project_date:
        add_right_date(paragraph, project_date)
    elif link:
        paragraph.add_run(" | ")
        hyperlink(paragraph, *link)
    paragraph.paragraph_format.keep_with_next = True
    technology = document.add_paragraph()
    technology.add_run("Technologies: ").italic = True
    technology.add_run(technologies)
    if project_date and link:
        if title == "ADS Website 2026":
            technology.add_run(" | Role: UI/UX Design and Front-End Development | Repository: ")
        else:
            technology.add_run(" | Link: ")
        hyperlink(technology, *link)
    technology.paragraph_format.keep_with_next = True
    selected_bullets = bullets if comprehensive else bullets[:2]
    for index, text in enumerate(selected_bullets):
        add_bullet(document, text)
        if index < len(selected_bullets) - 1:
            document.paragraphs[-1].paragraph_format.keep_with_next = True


def add_records(document, title, records):
    document.add_heading(title, 1)
    for name, organization, date in records:
        paragraph = document.add_paragraph()
        paragraph.add_run(name).bold = True
        paragraph.add_run(f" | {organization}\t{date}")


def add_certifications_compact(document, records):
    """The résumé's 2026 Cisco and Simplilearn certificates, grouped by issuer."""
    document.add_heading("Certifications", 1)
    issuers = {}
    for name, issuer, date in records:
        key = issuer.split(",")[0]
        issuers.setdefault(key, []).append(f"{name} ({date})")
    for issuer, names in issuers.items():
        paragraph = document.add_paragraph()
        paragraph.add_run(f"{issuer}: ").bold = True
        paragraph.add_run("; ".join(names))


def build_document(comprehensive=False):
    """Writes the résumé (one page) or, comprehensive, the curriculum vitae
    (two pages): one column, standard headings, plain text, no tables, so an
    applicant tracking system reads every line in order."""
    document = create_document(comprehensive)
    add_summary(document)
    add_education(document, comprehensive)
    add_leadership(document, comprehensive)
    document.add_heading("Projects", 1)
    for project in PROJECTS if comprehensive else PROJECTS[:4]:
        add_project(document, project, comprehensive)
    add_skills(document)
    if comprehensive:
        add_records(document, "Certifications", CERTIFICATIONS)
        add_records(document, "Courses", COURSES)
        add_records(document, "Activities", ACTIVITIES)
        add_records(document, "Professional Development", EVENTS)
    else:
        add_certifications_compact(document, RESUME_CERTIFICATIONS_2026)
        # (The résumé keeps the two hackathon results; the CV lists every activity.)
        add_records(document, "Activities", ACTIVITIES[:2])

    force_black_text(document)
    filename = "John_Jessienel_Arquesola_Curriculum_Vitae.docx" if comprehensive else "John_Jessienel_Arquesola_Resume.docx"
    output = OUTPUT / filename
    document.save(output)
    print(output)
