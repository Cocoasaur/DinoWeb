// Unified toolkit. The four groups and their members follow the résumé
// (scripts/career_documents.py). No proficiency scores are invented.
import html5 from '../assets/icons/skills/frontend/HTML5.svg';
import css3 from '../assets/icons/skills/frontend/CSS3.svg';
import javascript from '../assets/icons/skills/frontend/JavaScript.svg';
import typescript from '../assets/icons/skills/frontend/TypeScript.svg';
import tailwind from '../assets/icons/skills/frontend/TailwindCSS.svg';
import tkinter from '../assets/icons/skills/frontend/Tkinter.svg';
import react from '../assets/icons/skills/frontend/React.svg';
import three from '../assets/icons/skills/frontend/Three.js_black.svg';
import vite from '../assets/icons/skills/frontend/Vite.svg';
import python from '../assets/icons/skills/backend/Python.svg';
import java from '../assets/icons/skills/backend/Java.svg';
import node from '../assets/icons/skills/backend/Node.js.svg';
import firebase from '../assets/icons/skills/backend/Firebase.svg';
import sqlite from '../assets/icons/skills/database/SQLite.svg';
import mysql from '../assets/icons/skills/database/MySQL.svg';
import firestore from '../assets/icons/skills/database/Firestore.svg';
import figma from '../assets/icons/skills/tools/Figma.svg';
import canva from '../assets/icons/skills/tools/Canva.svg';
import postman from '../assets/icons/skills/tools/Postman.svg';
import vscode from '../assets/icons/skills/tools/Visual_Studio_Code.svg';
import kimi from '../assets/icons/skills/tools/Kimi.svg';
import claude from '../assets/icons/skills/tools/Claude.svg';
import godot from '../assets/icons/skills/tools/Godot_Engine.svg';
import git from '../assets/icons/skills/tools/Git.svg';
import github from '../assets/icons/skills/tools/Github.svg';
import gsap from '../assets/icons/skills/frontend/GSAP.svg';
import drawio from '../assets/icons/skills/tools/drawio.svg';
import type { SkillGroup, WorkflowTool } from './types';

export const SKILL_GROUPS: SkillGroup[] = [
    {
        id: 'languages', index: '01', title: 'Programming Languages',
        description: 'The languages I write application logic in.',
        skills: [
            { name: 'JavaScript', icon: javascript },
            { name: 'TypeScript', icon: typescript },
            { name: 'Python', icon: python },
            { name: 'Java', icon: java },
            { name: 'GDScript', icon: godot },
        ],
    },
    {
        id: 'web', index: '02', title: 'Web Development',
        description: 'Markup, styling, libraries and build tools for interfaces on the web.',
        skills: [
            { name: 'HTML5', icon: html5 },
            { name: 'CSS3', icon: css3 },
            { name: 'React', icon: react },
            { name: 'Three.js', icon: three },
            { name: 'Tailwind CSS', icon: tailwind },
            { name: 'Vite', icon: vite },
            { name: 'Node.js', icon: node },
            // Added by this redesign; not yet on the résumé.
            { name: 'GSAP', icon: gsap },
        ],
    },
    {
        id: 'cloud-data', index: '03', title: 'Cloud and Databases',
        description: 'Managed services and databases for storing and protecting application data.',
        skills: [
            { name: 'Firebase', icon: firebase },
            { name: 'Cloud Firestore', icon: firestore },
            { name: 'Cloud Functions' },
            { name: 'MySQL', icon: mysql },
            { name: 'SQLite', icon: sqlite },
        ],
    },
    {
        id: 'tools', index: '04', title: 'Development Tools',
        description: 'Version control, design, testing and the environments I build in.',
        skills: [
            { name: 'Git', icon: git },
            { name: 'GitHub', icon: github },
            { name: 'Postman', icon: postman },
            { name: 'Visual Studio Code', icon: vscode },
            { name: 'Figma', icon: figma },
            { name: 'draw.io', icon: drawio },
            { name: 'Tkinter', icon: tkinter },
            { name: 'Godot Engine', icon: godot },
        ],
    },
];

// Site-only tools kept apart from the résumé's core skills.
export const WORKFLOW_TOOLS: WorkflowTool[] = [
    { name: 'Claude', kind: 'AI assistant', icon: claude },
    { name: 'Kimi', kind: 'AI assistant', icon: kimi },
    { name: 'Canva', kind: 'Visual design', icon: canva },
];

export const SKILL_COUNT = SKILL_GROUPS.reduce((total, group) => total + group.skills.length, 0);
