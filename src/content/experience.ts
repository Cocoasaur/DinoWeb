// Education, leadership, activities and credentials. Mirrors
// scripts/career_documents.py. `metrics` lists impact figures the owner still
// needs to supply; nothing here is estimated.
import aignite from '../assets/certifications/AIgnite.jpg';
import courseraExcel from '../assets/certifications/Coursera_Excel.jpg';
import courseraExcelData from '../assets/certifications/Coursera_Excel1.jpg';
import zuitt from '../assets/certifications/ZUITT_Free_Coding_Bootcamp.jpg';
import gdgBacolod from '../assets/certifications/GDG_Bacolod.jpg';
import googleForEducation from '../assets/certifications/Google_for_Education.jpg';
import ciscoDataScience from '../assets/certifications/Cisco_Data_Science.jpg';
import ciscoDataScienceDict from '../assets/certifications/Cisco_Data_Science_DICT.jpg';
import ciscoPacketTracer from '../assets/certifications/Cisco_Packet_Tracer.jpg';
import ciscoCybersecurity from '../assets/certifications/Cisco_Cybersecurity.jpg';
import ciscoModernAi from '../assets/certifications/Cisco_Modern_AI.jpg';
import ciscoPython from '../assets/certifications/Cisco_Python_Essentials_1.jpg';
import simplilearnCloud from '../assets/certifications/Simplilearn_Cloud_Computing.jpg';
import resumePdf from '../assets/resume/John_Jessienel_Arquesola_Resume.pdf';
import cvPdf from '../assets/resume/John_Jessienel_Arquesola_Curriculum_Vitae.pdf';
// Each page as an image, for the full-screen viewer (DocView).
import resumePage1 from '../assets/resume/pages/resume-1.jpg';
import cvPage1 from '../assets/resume/pages/cv-1.jpg';
import cvPage2 from '../assets/resume/pages/cv-2.jpg';
import type { Doc, Education, Role, Training } from './types';

export const EDUCATION: Education[] = [
    {
        years: '2023 — Present',
        title: 'Bachelor of Science in Computer Science',
        school: 'University of San Agustin',
        place: 'Iloilo City, Philippines',
        detail: 'Expected June 2027. Academic focus: software development, algorithms, and data structures.',
    },
    {
        years: '2021 — 2023',
        title: 'Senior High School, STEM',
        school: "St. Anthony's College",
        detail: 'Foundation in programming, science, and mathematics.',
    },
    {
        years: '2011 — 2020',
        title: 'Junior High School and Elementary',
        school: 'Dao Catholic High School, Inc.',
        detail: 'Completed elementary and junior high school education.',
    },
];

// Leadership roles and activities, newest first.
export const LEADERSHIP: Role[] = [
    {
        id: 'ads-uiux',
        role: 'UI/UX Lead',
        organization: 'Augustinian Developer Society',
        dates: 'Nov 2026 — Present',
        points: ['Leads the design team designing the Augustinian Developer Society website.'],
        metrics: [],
    },
    {
        id: 'ics-data-science-lead',
        role: 'Data Science Lead',
        organization: 'Institute of Computer Science',
        dates: 'Sep 2026 — Present',
        points: ["Helps facilitate the institute's events and workshops."],
        metrics: [],
    },
    {
        id: 'pcc-hackathon',
        role: '2nd Runner-Up',
        organization: 'Philippine Collegiate Championship (PCC) Hackathon',
        dates: 'Sep 2026',
        points: [],
        metrics: [],
    },
    {
        id: 'ads-qa-lead',
        role: 'Quality Assurance Lead',
        organization: 'Augustinian Developer Society',
        dates: 'Aug 2025 — Present',
        points: [
            "Judges DevDash Hackathon submissions and audits competing teams' GitHub repositories for compliance.",
            'Sets development standards and reviews code for performance and usability.',
        ],
        metrics: ['submissions judged', 'repositories audited'],
    },
    {
        id: 'ads-junior-developer',
        role: 'Junior Developer',
        organization: 'Augustinian Developer Society',
        dates: 'Oct 2024 — Aug 2025',
        points: [
            "Helped maintain the senior developers' outputs for organization events, with setup and on-site technical support.",
            'Joined online hackathons focused on real-world problems.',
        ],
        metrics: [],
    },
    {
        id: 'national-ai-hackathon',
        role: 'Finalist',
        organization: 'National AI Hackathon',
        dates: 'Aug 2025',
        points: [],
        metrics: ['project name', 'teams competing'],
    },
    {
        id: 'devcon-iloilo',
        role: 'Volunteer Publicity-Material Designer',
        organization: 'DEVCON Iloilo',
        dates: 'Oct 2024',
        points: [],
        metrics: ['materials produced'],
    },
];

export const TRAINING: Training[] = [
    { title: 'Introduction to Cloud Computing', issuer: 'Simplilearn SkillUp', date: 'Nov 7, 2026', image: simplilearnCloud, category: 'Cloud' },
    { title: 'Introduction to Modern AI', issuer: 'Cisco Networking Academy', date: 'Nov 7, 2026', image: ciscoModernAi, category: 'AI & Data' },
    { title: 'Introduction to Cybersecurity', issuer: 'Cisco Networking Academy', date: 'Sep 29, 2026', image: ciscoCybersecurity, category: 'Security' },
    { title: 'Getting Started with Cisco Packet Tracer', issuer: 'Cisco Networking Academy', date: 'Sep 18, 2026', image: ciscoPacketTracer, category: 'Networking' },
    { title: 'Introduction to Data Science', issuer: 'Cisco Networking Academy · DICT-ITU DTC Initiative', date: 'Jul 31, 2026', image: ciscoDataScienceDict, category: 'AI & Data' },
    { title: 'Python Essentials 1', issuer: 'Cisco Networking Academy', date: 'Jul 29, 2026', image: ciscoPython, category: 'Programming' },
    { title: 'Introduction to Data Science', issuer: 'Cisco Networking Academy', date: 'Oct 30, 2025', image: ciscoDataScience, category: 'AI & Data' },
    { title: 'Code a Joke-Telling Talkbot', issuer: 'Google for Education', date: 'Jun 2025', image: googleForEducation, category: 'Programming' },
    { title: 'Getting Started with Microsoft Excel', issuer: 'Coursera Project Network', date: 'Jun 2025', image: courseraExcel, category: 'Excel' },
    { title: 'Finding, Sorting, & Filtering Data in Microsoft Excel', issuer: 'Coursera Project Network', date: 'Jun 2025', image: courseraExcelData, category: 'Excel' },
    { title: 'A.IGNITE', issuer: 'NVIDIA AI Academy Philippines', date: 'Mar 2025', image: aignite, category: 'AI & Data' },
    { title: 'Free Coding Bootcamp: Basic Web Development Workshop', issuer: 'Zuitt', date: 'Nov 2023', image: zuitt, category: 'Programming' },
    { title: 'DevFest 2023', issuer: 'Google Developer Groups Bacolod', date: 'Oct 2023', image: gdgBacolod, category: 'Tech Events' },
];

export const DOCUMENTS: Doc[] = [
    { id: 'resume', label: 'Résumé', filename: 'John_Jessienel_Arquesola_Resume.pdf', href: resumePdf, pages: 1, images: [resumePage1] },
    { id: 'cv', label: 'Curriculum Vitae', filename: 'John_Jessienel_Arquesola_Curriculum_Vitae.pdf', href: cvPdf, pages: 2, images: [cvPage1, cvPage2] },
];
