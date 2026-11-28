import { gsap } from 'gsap'
import { SplitText } from 'gsap/SplitText'
import { CustomEase } from 'gsap/CustomEase'

// One registration point so every module shares the same instance.
gsap.registerPlugin(SplitText, CustomEase)

// The house ease: out fast like a beam snapping on, then a soft settle.
CustomEase.create('crt', 'M0,0 C0.12,0.72 0.24,0.98 0.42,1.012 0.62,1.04 0.8,1 1,1')

export { gsap, SplitText }
