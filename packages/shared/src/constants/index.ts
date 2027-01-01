export const TICK_RATE = 30
export const TICK_DT = 1 / TICK_RATE
export const CMD_RATE = 60
export const CMD_DT = 1 / CMD_RATE
export const INTERP_DELAY = 0.1
export const MAX_REWIND = 0.4
export const MAX_HP = 100
/** Out of trouble for a while, a wounded player recovers a part. The rest takes a medical kit. Not in Search and Destroy. */
export const RECOVERY = { after: 6, perSecond: 10, upTo: 60 }
export const PROTOCOL_VERSION = 4

export const Btn = {
  FIRE: 1, AIM: 2, RELOAD: 4, JUMP: 8, CROUCH: 16, PRONE: 32, SPRINT: 64, WALK: 128,
  LEAN_L: 256, LEAN_R: 512, USE: 1024, LIGHT: 2048, GRENADE: 4096,
} as const

export const Stance = { STAND: 0, CROUCH: 1, PRONE: 2 } as const
export const STANCE_HEIGHT = [1.78, 1.2, 0.68]
/** Eye (camera) height; chest-worn, so clearly below the top of the head. */
export const STANCE_EYE = [1.58, 1.04, 0.42]
export const PLAYER_RADIUS = 0.3

export const MOVE = {
  walk: 3.1, run: 4.4, sprint: 6.0, crouch: 1.9, prone: 0.8, adsFactor: 0.62,
  accel: 38, decel: 30, airAccel: 6, gravity: 16.5, jump: 5.1,
  /** A slide: push at the start, seconds, body height, pause before the next one. */
  slideBoost: 1.22, slideTime: 0.85, slideHeight: 1.05, slideCool: 0.7, staminaSlide: 0.15,
  staminaDrain: 0.13, staminaRegen: 0.16, staminaJump: 0.12,
}
export const USE_RANGE = 2.2
export const BUILD_TEAM_NAMES = ['VANGUARD', 'HOLLOW'] as const
