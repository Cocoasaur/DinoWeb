"""Shared content and single-column styles for the résumé and curriculum vitae."""

from pathlib import Path

from docx import Document
from docx.enum.style import WD_STYLE_TYPE
from docx.opc.constants import RELATIONSHIP_TYPE
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


OUTPUT = Path(__file__).resolve().parents[1] / "src" / "assets" / "resume"
NAME = "John Jessienel Arquesola"
CONTACT = (
    ("Iloilo City, Philippines", None),
    ("cocoasaurjl@gmail.com", "mailto:cocoasaurjl@gmail.com"),
    ("+63 961 557 0380", "tel:+639615570380"),
    ("https://linkedin.com/in/dinoweb", "https://linkedin.com/in/dinoweb"),
    ("https://github.com/Cocoasaur", "https://github.com/Cocoasaur"),
)
SKILLS = (
    ("Programming Languages", "JavaScript, TypeScript, Python, Java, GDScript"),
    ("Web Development", "HTML5, CSS3, React, Three.js, Tailwind CSS, Vite, Node.js"),
    ("Cloud and Databases", "Firebase, Cloud Firestore, Cloud Functions, MySQL, SQLite"),
    ("Development Tools", "Git, GitHub, Postman, Visual Studio Code, Figma, draw.io, Tkinter, Godot Engine"),
)
LEADERSHIP = (
    (
        "Quality Assurance Lead", "Aug 2025 - Present",
        "Judged DevDash Hackathon submissions and audited competing teams' GitHub repositories for compliance.",
        "Established development standards and reviewed code for performance and usability.",
    ),
    (
        "Junior Developer", "Oct 2024 - Aug 2025",
        "Provided setup and on-site technical support for organization events.",
        "Participated in hackathons focused on real-world problems.",
    ),
)
PROJECTS = (
    (
        "Quarto", "Full-Stack Developer", ("Live application", "https://quarto-4d613.web.app"),
        "Built JavaScript and Firebase portals for administrators and tenants to manage rooms, payments, maintenance tickets, and reports.",
        "Implemented Cloud Functions, Firestore transactions, indexed queries, role-based security rules, and audit logs.",
        "Added caching, input validation, and recovery for soft-deleted records.",
    ),
    (
        "DinoWeb", "Full-Stack Developer", ("Live site", "https://cocoasaur.github.io/DinoWeb/"),
        "Built and deployed a responsive portfolio with React, Three.js, real-time 3D navigation, and animation on GitHub Pages.",
        "Implemented asset preloading for the 3D interface.",
    ),
    (
        "Earth Arcade", "Full-Stack Developer",
        ("GitHub repository", "https://github.com/FlimsyOwl12/GAME-ON-Hackathon-Earth-Arcade.git"),
        "Developed interfaces, 2D environments, and gameplay mechanics for a Godot game about climate action.",
        "Implemented scene transitions and coordinated the team's repository structure and version control.",
    ),
    (
        "TIP Airlines", "Full-Stack Developer", None,
        "Developed passenger booking and flight scheduling in a Python and Tkinter desktop application with SQLite storage.",
    ),
    (
        "Pastry Shop Management System", "Front-End Developer", None,
        "Designed the interface for an academic retail-management application built with Java and MySQL.",
        "The application manages inventory and sales transactions and includes charts for sales trends.",
    ),
)
CISCO_TRAINING = (
    ("Python Essentials 1", "Cisco Networking Academy", "Jul 29, 2026"),
    ("Introduction to Data Science", "Cisco Networking Academy", "Oct 30, 2025"),
)
COURSES = (
    ("Code a Joke-Telling Talkbot", "Google for Education", "Jun 2025"),
    ("Getting Started with Microsoft Excel", "Coursera Project Network", "Jun 2025"),
    ("Finding, Sorting, & Filtering Data in Microsoft Excel", "Coursera Project Network", "Jun 2025"),
)
ACTIVITIES = (
    ("National AI Hackathon", "Finalist", "Aug 2025"),
    ("DEVCON Iloilo", "Volunteer Publicity-Material Designer", "Oct 2024"),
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
    result.font.name = "Arial"
    result.font.size = Pt(size)
    result.font.color.rgb = RGBColor(0, 0, 0)
    paragraph = result.paragraph_format
    paragraph.space_before = Pt(before)
    paragraph.space_after = Pt(after)
    paragraph.line_spacing = 1.10
    paragraph.keep_together = True
    return result


def create_document(comprehensive):
    document = Document()
    page = document.sections[0]
    page.page_width = Inches(8.5)
    page.page_height = Inches(11)
    page.left_margin = page.right_margin = Inches(.48)
    page.top_margin = page.bottom_margin = Inches(.55 if comprehensive else .48)
    body_size = 11 if comprehensive else 10.5

    style(document, "Normal", body_size, after=2 if comprehensive else 1)
    title = style(document, "Title", 23 if comprehensive else 22, after=4)
    title.font.bold = True
    title_properties = title.element.get_or_add_pPr()
    border = title_properties.find(qn("w:pBdr"))
    if border is not None:
        title_properties.remove(border)
    title.paragraph_format.keep_with_next = True
    contact = style(document, "Contact Line", 9.15, after=9 if comprehensive else 6)
    contact.paragraph_format.keep_with_next = True
    for level, size, before, after in (
        (1, 13 if comprehensive else 12, 10 if comprehensive else 7, 4 if comprehensive else 2),
        (2, body_size, 5 if comprehensive else 3, 2),
    ):
        heading = style(document, f"Heading {level}", size, before, after)
        heading.font.bold = True
        heading.paragraph_format.keep_with_next = True

    bullets = style(document, "List Bullet", body_size, after=2 if comprehensive else 1)
    bullets.paragraph_format.left_indent = Inches(.16)
    bullets.paragraph_format.first_line_indent = Inches(-.16)
    bullets.paragraph_format.tab_stops.add_tab_stop(Inches(.16))

    document.core_properties.author = NAME
    label = "Curriculum Vitae" if comprehensive else "Resume"
    document.core_properties.title = f"{NAME} | {label}"
    document.core_properties.subject = "Computer science and software development"

    document.add_paragraph(NAME, "Title")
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
    run.append(properties)
    text = OxmlElement("w:t")
    text.text = label
    run.append(text)
    link.append(run)
    paragraph._p.append(link)


def add_bullet(document, text):
    document.add_paragraph(text, "List Bullet")


def add_education(document, comprehensive):
    document.add_heading("Education", 1)
    document.add_heading("University of San Agustin | Iloilo City, Philippines", 2)
    document.add_paragraph("Bachelor of Science in Computer Science | Expected June 2027")
    if comprehensive:
        document.add_paragraph("Academic focus: software development, algorithms, and data structures")
        document.add_paragraph("St. Anthony’s College | Senior High School, STEM | 2021 - 2023")
        document.add_paragraph("Dao Catholic High School, Inc. | Junior High School and Elementary | 2011 - 2020")


def add_skills(document):
    document.add_heading("Technical Skills", 1)
    for category, values in SKILLS:
        paragraph = document.add_paragraph()
        paragraph.add_run(f"{category}: ").bold = True
        paragraph.add_run(values)


def add_leadership(document, comprehensive):
    document.add_heading("Leadership Experience", 1)
    document.add_heading("Augustinian Developer Society | University of San Agustin", 2)
    for role, dates, *bullets in LEADERSHIP:
        paragraph = document.add_paragraph()
        paragraph.add_run(f"{role} | {dates}").bold = True
        paragraph.paragraph_format.keep_with_next = True
        for text in bullets if comprehensive or role == "Quality Assurance Lead" else bullets[:1]:
            add_bullet(document, text)


def add_project(document, project, comprehensive):
    title, role, link, *bullets = project
    paragraph = document.add_heading(f"{title} | {role}", 2)
    if link:
        paragraph.add_run(" | ").bold = False
        hyperlink(paragraph, *link)
    for text in bullets if comprehensive else bullets[:2] if title == "Quarto" else bullets[:1]:
        add_bullet(document, text)


def add_records(document, title, records):
    document.add_heading(title, 1)
    for name, organization, date in records:
        paragraph = document.add_paragraph()
        paragraph.add_run(name).bold = True
        paragraph.add_run(f" | {organization} | {date}")


def build_document(comprehensive=False):
    document = create_document(comprehensive)
    add_education(document, comprehensive)
    add_skills(document)
    add_leadership(document, comprehensive)

    document.add_heading("Projects", 1)
    if comprehensive:
        add_project(document, PROJECTS[0], comprehensive)
        continuation = document.add_heading("Projects (continued)", 1)
        continuation.paragraph_format.page_break_before = True
        for project in PROJECTS[1:]:
            add_project(document, project, comprehensive)
    else:
        for project in PROJECTS[:4]:
            add_project(document, project, comprehensive)

    if comprehensive:
        add_records(document, "Courses and Training", CISCO_TRAINING + COURSES)
        add_records(document, "Activities and Professional Development", ACTIVITIES + EVENTS)
    else:
        add_records(document, "Selected Training", CISCO_TRAINING)
        add_records(document, "Activities", ACTIVITIES)

    filename = "John_Arquesola_Curriculum_Vitae_ATS.docx" if comprehensive else "John_Arquesola_Resume_ATS.docx"
    output = OUTPUT / filename
    document.save(output)
    print(output)
