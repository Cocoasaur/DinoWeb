import { PROJECTS } from './projects'
import { TRAINING, DOCUMENTS } from './experience'
import { SKILL_GROUPS, WORKFLOW_TOOLS } from './skills'
import portrait from '../assets/images/profile/me.jpg'

const unique = (list: (string | null | undefined)[]): string[] => [...new Set(list.filter((url): url is string => Boolean(url)))]

/** Every picture and icon on the site, roughly in the order a visitor reaches them (preload.ts). */
export function everything(): string[] {
  return unique([
    ...PROJECTS.map(project => project.images[0]),
    portrait,
    ...[...SKILL_GROUPS.flatMap(group => group.skills), ...WORKFLOW_TOOLS].map(skill => skill.icon),
    ...TRAINING.map(item => item.image),
    ...PROJECTS.flatMap(project => project.images.slice(1)),
    ...DOCUMENTS.flatMap(doc => doc.images),
  ])
}
