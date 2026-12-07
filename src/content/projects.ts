// Selected works as case-study chapters. Facts follow the résumé
// (scripts/career_documents.py). `metrics` lists impact figures the owner
// still needs to supply; nothing here is estimated. Story copy is a draft
// pending the owner's edits.
// `description` is the channel's paragraph; `contribution` is what I did,
// read from each repository's own commit history (no teammate is named, and
// private repositories stay unlinked); `team` gives the team's size and, where
// a repository exists, my share of its commits as [mine, all].
// (The medium copies: each also has a .full.jpg, for the full-screen view:
// content/full.js.)
import type { Project } from './types'

const shots = import.meta.glob<string>(['../assets/projects_screenshots/*/*.jpg', '!**/*.full.jpg'], { eager: true, query: '?url', import: 'default' });

function gallery(folder: string, files: string[]): string[] {
    return files.map(file => shots[`../assets/projects_screenshots/${folder}/${file}.jpg`]);
}

export const PROJECTS: Project[] = [
    {
        id: '01',
        slug: 'quarto',
        title: 'Quarto',
        category: 'Web application',
        role: 'Full-Stack Developer',
        status: 'Live',
        summary: 'Boarding-house management for administrators and tenants: rooms, payments, maintenance tickets, and reports.',
        description: "Quarto runs a boarding house from two sides. Administrators manage rooms, tenants, payments, maintenance tickets and reports; tenants see their own bills, announcements and requests. It is built on Firebase, with privileged work kept in Cloud Functions and every change written to an audit log.",
        contribution: [
            "Built most of the system: 58 of its 68 commits",
            "Cut Firestore reads by replacing always-on live listeners with fetches and short-lived caches",
            "Tenant soft delete with 30-day retention, plus the database migration for it",
            "Email notifications with dynamic content, sent the moment a payment is marked paid",
            "Audit-log export, and refresh controls across the admin and tenant pages",
            "Shared phone-number validation across the tenant forms, and standard error handling across modules",
        ],
        team: { size: 2, commits: [58, 68] },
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
        // Screens first; 'Quarto' is the logo card.
        images: gallery('quarto', ['Quarto1', 'Quarto2', 'Quarto3', 'Quarto4', 'Quarto5', 'Quarto6', 'Quarto7', 'Quarto']),
    },
    {
        id: '02',
        slug: 'dinoweb',
        title: 'DinoWeb',
        category: 'Web portfolio',
        role: 'Frontend Developer',
        status: 'In progress',
        summary: 'This portfolio. First a real-time 3D cube, now one scrolling page seen through a fisheye lens.',
        description: "My portfolio, built twice. Version one was a real-time 3D cube you rotated to reach each page; this version lays every section out on a board seen through a curved CRT screen, with a free-roaming camera and textures drawn on the glass.",
        contribution: [
            "Designed and built it alone: 325 commits on version one",
            "The 3D cube scene, its navigation and palette wipes, rendered in a worker with a fallback scene",
            "Asset preloading with retries, a boot screen, and an inline CV viewer",
            "End-to-end tests for the scene, cursor, grids and boot sequence",
        ],
        team: { size: 1, commits: [325, 325] },
        stack: ['React', 'GSAP', 'Tailwind CSS', 'Vite'],
        links: { live: 'https://cocoasaur.github.io/DinoWeb/', repo: 'https://github.com/Cocoasaur/DinoWeb' },
        story: {
            problem: 'Version one put everything behind a 3D cube. It was memorable, but visitors had to learn the navigation before they could read anything.',
            architecture: 'Version one was React and Three.js with real-time 3D navigation and asset preloading. Version two is a single scrolling page in React; a GSAP-driven lens bends every block towards the rim of a rounded glass, as an installable app on GitHub Pages.',
            impact: 'Version 1.5 scored 100 for Lighthouse performance on desktop and mobile in local runs.',
        },
        diagram: ['Content module', 'React shell', 'GSAP lens', 'Service worker', 'GitHub Pages'],
        metrics: ['version two Lighthouse score and LCP after launch'],
        // Screenshots show version one.
        images: gallery('dinoweb', ['DinoWeb1', 'DinoWeb2']),
    },
    {
        id: '03',
        slug: 'earth-arcade',
        title: 'Earth Arcade',
        category: 'Game development',
        role: 'Frontend Developer',
        status: 'Complete',
        summary: 'A 2D progressive arcade game that turns eco-friendly habits into mini-games.',
        description: "Earth Arcade is a hackathon game where each level is one eco-friendly habit, such as sorting trash or planting trees. Finish the mini-games and the Earth heals in front of you.",
        contribution: [
            "Top contributor on a team of three: 20 of 37 commits",
            "The main menu, reworked into a single menu script with a live SFX volume preview",
            "Scene transitions through a shared fade manager, and audio fades for the cutscenes",
            "Minigame 1's assets and the Earth's progression animation",
            "Merges, conflict resolution and keeping the repository tidy",
        ],
        team: { size: 3, commits: [20, 37] },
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
        role: 'Frontend Developer',
        status: 'Prototype',
        summary: 'A prototype desktop application for passenger booking and flight scheduling.',
        description: "TIP Airlines is a desktop booking system written entirely in Python. Passengers search and book flights; staff schedule and manage them. Each side keeps its own SQLite database behind a Tkinter interface.",
        contribution: [
            "Shared the most commits on a team of six: 19 of 59",
            "Took the main program through versions 1.0, 4.0 and 7.0, with its booking and flight-management databases",
            "Drew the system diagram, and maintained the repository and its README",
        ],
        team: { size: 6, commits: [19, 59] },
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
        description: "A pastry shop simulated end to end for an object-oriented programming final: stock, sales transactions and administration, with charts that show how sales are trending.",
        contribution: [
            "Designed the application's interface",
            "Built the front end over the shared Java and MySQL code",
        ],
        team: { size: null },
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
    {
        id: '06',
        slug: 'pungolay-sa-panay',
        title: 'Pungolay sa Panay',
        category: 'Game development',
        role: 'Developer',
        status: 'Academic · 2D Game Development',
        summary: 'A 2D boxing game played with your body in front of a webcam, across seven Panay locations.',
        description: "Pungolay sa Panay is a boxing game you play with your body in front of a webcam. Step left and right to move, punch the air to throw punches, raise both hands to guard, and raise both arms to get up. Seven opponents wait across seven places in Panay, from a gym in Iloilo City to the airport.",
        contribution: [
            "Built most of the game: 47 of its 53 commits",
            "Webcam pose tracking: punch detection with a torso-following boundary, side-stance calibration and deliberate-movement detection",
            "Camera capture decoupled from inference, so tracking never holds up a frame",
            "The fight HUD redesign, compact arena overlays and the camera preview",
            "Sprite sheets for idle, guard, walk, charged attacks, falls and recovery, with a worker-backed animation cache",
            "Replay and benchmark tests for tracking and hardware acceptance",
        ],
        team: { size: 2, commits: [47, 53] },
        stack: ['Python', 'Pygame CE', 'OpenCV', 'MediaPipe'],
        links: { live: null, repo: 'https://github.com/Cocoasaur/Pungolay_sa_Panay' },
        story: {
            problem: 'A 2D Game Development course project: make a game you play with your whole body instead of a controller.',
            architecture: 'Python and Pygame CE for the game, with OpenCV and MediaPipe estimating your pose from the webcam every frame: step left and right to move, punch the air to throw punches, raise both hands to guard. Seven opponents across seven Panay locations, from the Black 22 gym in Iloilo City to the Iloilo International Airport; a keyboard mode when there is no camera.',
            impact: 'Built for the 2D Game Development subject; the repository is public.',
        },
        diagram: ['Webcam', 'Pose estimation', 'Gesture detection', 'Fight scene', 'Seven locations'],
        metrics: ['team size', 'grade or outcome'],
        images: gallery('pungolay', ['Pungolay1', 'Pungolay2', 'Pungolay3', 'Pungolay4', 'Pungolay5', 'Pungolay6']),
    },
    {
        id: '07',
        slug: 'icslink',
        title: 'ICSLink',
        category: 'Web application',
        role: 'Developer',
        status: 'In progress',
        summary: "The Institute of Computer Science's website, built inside the ICSLink monorepo beside its event hub.",
        description: "ICSLink is the Institute of Computer Science's event hub at the University of San Agustin. One monorepo now holds two apps: the hub itself, and the institute's public website, which introduces the organization, shows what its members have done, and introduces its officers.",
        contribution: [
            "Contributed to the website's UI/UX design and system flow",
            "Implemented the Officers section: the president, the executive board and committee heads behind a Show more",
            "Implemented the Showcase section: workshops and student achievements",
            "Built in a separate repository; a teammate carried the work into the monorepo, so the commits carry their name",
        ],
        team: { size: null },
        stack: ['Next.js', 'TypeScript', 'Tailwind CSS', 'GSAP'],
        // (The repository is private.)
        links: { live: null, repo: null },
        story: {
            problem: 'The institute had an event hub for members but no public face: nowhere to say who it is, what it has done and who runs it.',
            architecture: 'An npm-workspaces monorepo with two apps: the ICSLink event hub and a static Next.js website with GSAP scroll motion and light and dark themes. I designed and built the Officers and Showcase sections of the website.',
            impact: 'In progress for the institute.',
        },
        diagram: ['Navbar', 'Hero', 'About', 'Showcase', 'Officers', 'Contact'],
        metrics: [],
        // The ICSLink event hub, in its demo mode (fictional accounts): home,
        // an event, creating one, the scanner, members and reports.
        images: gallery('icslink', ['ICSLink1', 'ICSLink2', 'ICSLink3', 'ICSLink4', 'ICSLink5', 'ICSLink6']),
    },
];
