// Education, leadership, activities and credentials. Mirrors
// scripts/career_documents.py. `metrics` lists impact figures the owner still
// needs to supply; nothing here is estimated.
import aignite from '../assets/certifications/AIgnite.webp';
import courseraExcel from '../assets/certifications/Coursera_Excel.webp';
import courseraExcelData from '../assets/certifications/Coursera_Excel1.webp';
import zuitt from '../assets/certifications/ZUITT_Free_Coding_Bootcamp.webp';
import gdgBacolod from '../assets/certifications/GDG_Bacolod.webp';
import googleForEducation from '../assets/certifications/Google_for_Education.webp';
import ciscoDataScience from '../assets/certifications/Cisco_Data_Science.webp';
import resumePdf from '../assets/resume/John_Arquesola_Resume_ATS.pdf';
import cvPdf from '../assets/resume/John_Arquesola_Curriculum_Vitae_ATS.pdf';

export const EDUCATION = [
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

export const FIELD_LOG = [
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
            'Provided setup and on-site technical support for organization events.',
            'Participated in hackathons focused on real-world problems.',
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

export const TRAINING = [
    { title: 'Python Essentials 1', issuer: 'Cisco Networking Academy', date: 'Jul 29, 2026' },
    { title: 'Introduction to Data Science', issuer: 'Cisco Networking Academy', date: 'Oct 30, 2025', image: ciscoDataScience, category: 'AI & Data' },
    { title: 'Code a Joke-Telling Talkbot', issuer: 'Google for Education', date: 'Jun 2025', image: googleForEducation, category: 'Programming' },
    { title: 'Getting Started with Microsoft Excel', issuer: 'Coursera Project Network', date: 'Jun 2025', image: courseraExcel, category: 'Excel' },
    { title: 'Finding, Sorting, & Filtering Data in Microsoft Excel', issuer: 'Coursera Project Network', date: 'Jun 2025', image: courseraExcelData, category: 'Excel' },
    { title: 'A.IGNITE', issuer: 'NVIDIA AI Academy Philippines', date: 'Mar 2025', image: aignite, category: 'AI & Data' },
    { title: 'Free Coding Bootcamp: Basic Web Development Workshop', issuer: 'Zuitt', date: 'Nov 2023', image: zuitt, category: 'Programming' },
    { title: 'DevFest 2023', issuer: 'Google Developer Groups Bacolod', date: 'Oct 2023', image: gdgBacolod, category: 'Tech Events' },
];

export const DOCUMENTS = [
    { label: 'Résumé', filename: 'John_Arquesola_Resume_ATS.pdf', href: resumePdf, pages: 1 },
    { label: 'Curriculum Vitae', filename: 'John_Arquesola_Curriculum_Vitae_ATS.pdf', href: cvPdf, pages: 2 },
];
