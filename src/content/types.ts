// The shapes of the site's content (content/*.ts).

/** A project: a channel on Works, opened full screen in ProjectView. */
export interface Project {
  id: string
  slug: string
  title: string
  category: string
  role: string
  status: string
  summary: string
  /** The channel's paragraph. */
  description: string
  /** What I did, from the repository's own history. */
  contribution: string[]
  /** The team's size and, where a repository exists, my share of its commits as [mine, all]. */
  team: { size: number | null; commits?: [number, number] }
  stack: string[]
  links: { live: string | null; repo: string | null }
  story: { problem: string; architecture: string; impact: string }
  diagram: string[]
  /** Impact figures still to be supplied (nothing is estimated). */
  metrics: string[]
  /** Screenshot URLs (medium copies), the card's first. */
  images: string[]
}

export interface Education {
  years: string
  title: string
  school: string
  place?: string
  detail: string
}

export interface Role {
  id: string
  role: string
  organization: string
  dates: string
  points: string[]
  metrics: string[]
}

/** A certificate (Certificates, CertView). */
export interface Training {
  title: string
  issuer: string
  date: string
  image: string
  category: string
}

/** A document offered for download and shown page by page (DocView). */
export interface Doc {
  id: string
  label: string
  filename: string
  href: string
  pages: number
  images: string[]
}

export interface Skill {
  name: string
  /** (A few have no logo of their own: a plain tile.) */
  icon?: string
}

export interface SkillGroup {
  id: string
  index: string
  title: string
  description: string
  skills: Skill[]
}

export interface WorkflowTool extends Skill {
  kind: string
}
