// Selected works as case-study chapters. Facts follow the résumé
// (scripts/career_documents.py). `metrics` lists impact figures the owner
// still needs to supply; nothing here is estimated. Story copy is a draft
// pending the owner's edits.
const shots = import.meta.glob('../assets/projects_screenshots/*/*.webp', { eager: true, query: '?url', import: 'default' });

function gallery(folder, files) {
    return files.map(file => shots[`../assets/projects_screenshots/${folder}/${file}.webp`]);
}

export const PROJECTS = [
    {
        id: '01',
        slug: 'quarto',
        title: 'Quarto',
        category: 'Web application',
        role: 'Full-Stack Developer',
        status: 'Live',
        summary: 'Boarding-house management for administrators and tenants: rooms, payments, maintenance tickets, and reports.',
        stack: ['JavaScript', 'HTML5', 'CSS3', 'Firebase', 'Cloud Firestore', 'Cloud Functions'],
        links: { live: 'https://quarto-4d613.web.app', repo: null },
        story: {
            problem: 'Boarding houses run on paper ledgers and group chats. Who paid, which room is free, which repair is still open?',
            architecture: 'Separate administrator and tenant portals on Firebase. Cloud Functions handle privileged operations, Firestore transactions keep payments and room records consistent, role-based security rules separate what each side can touch, and every change lands in an audit log. Indexed queries drive reports, inputs are validated, and soft-deleted records can be recovered.',
            impact: 'Live in production.',
        },
        // Ordered for the self-drawing diagram in Act III.
        diagram: ['Tenant portal', 'Administrator portal', 'Cloud Functions', 'Cloud Firestore', 'Security rules', 'Audit log'],
        metrics: ['rooms or tenants managed', 'properties using it'],
        images: gallery('quarto', ['Quarto', 'Quarto1', 'Quarto2', 'Quarto3', 'Quarto4', 'Quarto5', 'Quarto6', 'Quarto7']),
    },
    {
        id: '02',
        slug: 'dinoweb',
        title: 'DinoWeb',
        category: 'Web portfolio',
        role: 'Full-Stack Developer',
        status: 'In progress',
        summary: 'This portfolio. First a real-time 3D cube, now a scroll-driven 2.5D story.',
        stack: ['React', 'GSAP', 'Tailwind CSS', 'Vite'],
        links: { live: 'https://cocoasaur.github.io/DinoWeb/', repo: 'https://github.com/Cocoasaur/DinoWeb' },
        story: {
            problem: 'Version one put everything behind a 3D cube. It was memorable, but visitors had to learn the navigation before they could read anything.',
            architecture: 'Version one was React and Three.js with real-time 3D navigation and asset preloading. Version two is a scroll-driven 2.5D story: CSS 3D stages, GSAP pinned chapters, and an installable app on GitHub Pages.',
            impact: 'Version 1.5 scored 100 for Lighthouse performance on desktop and mobile in local runs.',
        },
        diagram: ['Content module', 'React shell', 'CSS 3D stages', 'GSAP ScrollTrigger', 'Service worker', 'GitHub Pages'],
        metrics: ['version two Lighthouse score and LCP after launch'],
        // Screenshots show version one.
        images: gallery('dinoweb', ['DinoWeb1', 'DinoWeb2']),
    },
    {
        id: '03',
        slug: 'earth-arcade',
        title: 'Earth Arcade',
        category: 'Game development',
        role: 'Full-Stack Developer',
        status: 'Complete',
        summary: 'A 2D progressive arcade game that turns eco-friendly habits into mini-games.',
        stack: ['Godot Engine', 'GDScript'],
        links: { live: null, repo: 'https://github.com/FlimsyOwl12/GAME-ON-Hackathon-Earth-Arcade' },
        story: {
            problem: 'Climate lessons are easy to scroll past. The GAME ON Hackathon brief was to make them something you do.',
            architecture: "A progressive 2D arcade where each level is one eco-friendly action, such as throwing trash properly or planting trees. I built the interfaces, 2D environments, gameplay mechanics and scene transitions, and coordinated the team's repository structure and version control.",
            impact: 'Built for the GAME ON Hackathon; the repository is public.',
        },
        diagram: ['Interfaces', '2D environments', 'Mini-game levels', 'Gameplay mechanics', 'Scene transitions'],
        metrics: ['hackathon result', 'number of mini-games', 'team size'],
        images: gallery('earth_arcade', ['Earth_Arcade', 'Earth_Arcade1', 'Earth_Arcade2', 'Earth_Arcade3', 'Earth_Arcade4']),
    },
    {
        id: '04',
        slug: 'tip-airlines',
        title: 'TIP Airlines',
        category: 'Desktop prototype',
        role: 'Full-Stack Developer',
        status: 'Prototype',
        summary: 'A prototype desktop application for passenger booking and flight scheduling.',
        stack: ['Python', 'Tkinter', 'SQLite'],
        links: { live: null, repo: null },
        story: {
            problem: "Model an airline's reservation flow end to end, from passengers booking to staff scheduling flights, as a desktop app.",
            architecture: 'A Tkinter interface over SQLite storage, with passenger booking and flight scheduling modules.',
            impact: 'A working prototype, and my first complete data-backed application.',
        },
        diagram: ['Tkinter screens', 'Booking module', 'Scheduling module', 'SQLite'],
        metrics: ['screens or flows', 'team size'],
        images: gallery('tip_airlines', ['TIP_Airlines1', 'TIP_Airlines2', 'TIP_Airlines3', 'TIP_Airlines']),
    },
    {
        id: '05',
        slug: 'pastry-shop',
        title: 'Pastry Shop Management System',
        category: 'Desktop application',
        role: 'Front-End Developer',
        status: 'Complete',
        summary: 'An academic retail-management application for inventory and sales, with charts for sales trends.',
        stack: ['Java', 'MySQL'],
        links: { live: null, repo: null },
        story: {
            problem: 'An object-oriented programming final: simulate a working retail shop with inventory, sales and administration.',
            architecture: 'A Java interface over MySQL that manages inventory and sales transactions and charts sales trends. I designed the interface.',
            impact: 'Delivered as the final-term project.',
        },
        diagram: ['Java interface', 'Inventory', 'Sales transactions', 'Sales charts', 'MySQL'],
        metrics: ['team size', 'grade or outcome'],
        images: gallery('pastry_shop_management_system', ['Pastry_Shop_Management_System', 'Pastry_Shop_Management_System1', 'Pastry_Shop_Management_System2', 'Pastry_Shop_Management_System3']),
    },
];
