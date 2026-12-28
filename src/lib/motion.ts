export const SPRING_SNAPPY = {
  type: 'spring',
  stiffness: 460,
  damping: 34,
  mass: 0.8,
} as const;

export const SPRING_MORPH = {
  type: 'spring',
  stiffness: 360,
  damping: 32,
  mass: 0.9,
} as const;

export const FADE_FAST = {
  duration: 0.22,
  ease: [0.22, 1, 0.36, 1],
} as const;
