// Single source for identity and contact details. Mirrors
// scripts/career_documents.py; the phone number stays résumé-only.
export const PROFILE = {
    name: 'John Jessienel M. Arquesola',
    shortName: 'John Jessienel Arquesola',
    initials: 'JL',
    brand: 'DinoWeb',
    den: "JL's Dev Den",
    versionTag: 'NOT_A_FOSSIL_YET',
    role: 'Frontend Developer',
    study: 'BS Computer Science',
    school: 'University of San Agustin',
    graduation: 'Expected June 2027',
    location: 'Iloilo City, Philippines',
    coordinates: { lat: 10.7202, lng: 122.5621, label: '10.72°N 122.56°E' },
    timeZone: 'Asia/Manila',
    languages: ['English', 'Filipino'],
    availability: 'Busy with academics and projects, but open to offers and collaborations.',
    replyTime: 'Usually within 24–48 hours',
    tagline: 'Logic meets imagination.',
    note: 'A work in progress. Always moving forward.',
    intro: [
        "Hi, I'm John Jessienel M. Arquesola, a computer science student exploring programming and design. I experiment with new tools and find fresh ways to blend logic with imagination.",
        'From sketching a design to debugging a tricky line of code, I learn by taking on challenges. Each one is a chance to create something meaningful, elegant, and lasting.',
    ],
};

export const CONTACT = {
    email: 'arquesola.jl@gmail.com',
    socials: [
        { label: 'GitHub', detail: 'Code & experiments', href: 'https://github.com/Cocoasaur' },
        { label: 'LinkedIn', detail: 'Work & connections', href: 'https://www.linkedin.com/in/jl-arquesola' },
        { label: 'Stack Overflow', detail: 'Questions & answers', href: 'https://stackoverflow.com/users/24706411/jlkoko' },
    ],
};

// Act II. Draft copy pending the owner's edits.
export const MANIFESTO = {
    lead: 'Logic meets imagination.',
    intro: "I'm John Jessienel Arquesola (JL), a computer science student in Iloilo City who learns by shipping.",
    principles: [
        {
            index: '01',
            title: 'Start with the person.',
            body: 'Software is for someone: a tenant paying rent, a passenger booking a seat, a kid learning where trash goes. I design the screen they touch first, then build what has to be true behind it.',
        },
        {
            index: '02',
            title: 'Put the rules where the data lives.',
            body: "Transactions, security rules and audit logs do the remembering, so people don't have to.",
        },
        {
            index: '03',
            title: 'Review it like someone else wrote it.',
            body: 'I audit hackathon repositories and set development standards for my org. My own code gets the same checklist: does it work, is it fast, can the next person read it?',
        },
        {
            index: '04',
            title: 'Stay unfinished.',
            body: "Every project here taught me a tool I didn't know when I started. A work in progress. Always moving forward.",
        },
    ],
};
