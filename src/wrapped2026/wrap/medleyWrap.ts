import * as THREE from 'three'
import type { DisciplineScene, FrameFx } from '../intro/engine'
import type { RaceHandle, RaceTimeline } from '../intro/scenes/race'
import { createSprintWrap, type Checkpoint, type SprintWrap } from './sprintWrap'
import { buildStory } from './story'
import type { WrapEvent } from './events'
import type { WrapStats } from './stats'

/*
 * A combined event as a medley of it, in one go: out of the blocks on the gun, a flight of hurdles in
 * the second half of the straight, then (just short of the line, in a flash) the long jump runway, where
 * the take-off at the board ends it.
 *
 * Two wraps, built as usual (each with its own stadium, gates, ghosts and crowd), share the season's
 * story: the first part of it on the track, the rest on the runway. Out here they look like one: one
 * scene holding both (only the active one drawn), one camera copying the active one's, one timeline
 * with the runway's moments moved after the cut. Before the gun everything is the track's (the start
 * list, the calls, the gun); after it, the end is the runway's (the board, the landing, the title).
 */

/** Of the bar along the bottom: the track's share, the rest is the runway */
const TRACK_SHARE = 0.55
/** How far short of the line the track cuts away */
const CUT_BEFORE_LINE = 0.12

export type MedleyWrap = SprintWrap & {
  /** When the track cuts to the runway (composite time) */
  cutAt: number
}

export function createMedleyWrap(stats: WrapStats, event: WrapEvent): MedleyWrap {
  const jumpEvent = event.medley!
  // The season in calendar order: the first part of it on the track, the rest (and the rival) on the runway
  const chapters = buildStory(stats, 8, 'run')
  const split = Math.max(1, Math.min(chapters.length - 1, Math.ceil(chapters.length * 0.6)))
  const total = chapters.length
  const track = createSprintWrap(stats, { ...event, medley: undefined }, { chapters: chapters.slice(0, split), numbering: { from: 0, total } })
  const runway = createSprintWrap(stats, jumpEvent, { chapters: chapters.slice(split), numbering: { from: split, total } })

  const TA = track.race.timeline
  const TB = runway.race.timeline as RaceTimeline & { land?: number }
  const cut = TA.cross - CUT_BEFORE_LINE
  // The runway picks up at its first stride
  const offset = cut - TB.gun
  const local = (t: number) => t - offset

  const timeline: RaceTimeline & { land?: number } = {
    ...TA,
    cross: TB.cross + offset,
    title: TB.title + offset,
    settled: TB.settled + offset,
    ...(TB.runEnd !== undefined ? { runEnd: TB.runEnd + offset } : {}),
    ...(TB.land !== undefined ? { land: TB.land + offset } : {}),
  }

  const trackFrom = track.race.sAt(TA.gun)
  const trackSpan = Math.max(1, track.race.finishS - trackFrom)
  const runwayFrom = runway.race.sAt(TB.gun)
  const runwaySpan = Math.max(1, runway.race.finishS - runwayFrom)
  const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
  const runwayProgress = (t: number) =>
    runway.race.progressAt ? runway.race.progressAt(t) : clamp01((runway.race.sAt(t) - runwayFrom) / runwaySpan)

  // Far enough along that the footsteps don't count the jump between the two as strides
  const RUNWAY_S = 10000
  const race: RaceHandle = {
    ...track.race,
    timeline,
    finishS: RUNWAY_S + runway.race.finishS,
    sAt: (t) => (t < cut ? track.race.sAt(t) : RUNWAY_S + runway.race.sAt(local(t))),
    timeAtS: (s) => (s < RUNWAY_S ? track.race.timeAtS(s) : runway.race.timeAtS(s - RUNWAY_S) + offset),
    progressAt: (t) =>
      t < cut ? TRACK_SHARE * clamp01((track.race.sAt(t) - trackFrom) / trackSpan) : TRACK_SHARE + (1 - TRACK_SHARE) * runwayProgress(local(t)),
    stations: undefined,
    hurdleAt: undefined,
  }

  const checkpoints: Checkpoint[] = [
    ...track.checkpoints.map((checkpoint) => ({ ...checkpoint, at: TRACK_SHARE * checkpoint.at })),
    ...runway.checkpoints.map((checkpoint) => ({
      ...checkpoint,
      time: checkpoint.time + offset,
      passTime: checkpoint.passTime + offset,
      s: checkpoint.s + RUNWAY_S,
      gateS: checkpoint.gateS + RUNWAY_S,
      at: TRACK_SHARE + (1 - TRACK_SHARE) * checkpoint.at,
    })),
  ]

  // One scene holding both; only the active one is drawn (both stay visible until the first frame, so
  // the player compiles every shader up front and the cut doesn't stall)
  const root = new THREE.Scene()
  root.background = track.scene.scene.background
  root.fog = track.scene.scene.fog
  root.add(track.scene.scene, runway.scene.scene)
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1800)
  let onRunway = false

  /** The active scene's camera, as is */
  function follow(source: THREE.PerspectiveCamera) {
    source.updateMatrixWorld()
    source.matrixWorld.decompose(camera.position, camera.quaternion, camera.scale)
    camera.fov = source.fov
    camera.aspect = source.aspect
    camera.near = source.near
    camera.far = source.far
    camera.projectionMatrix.copy(source.projectionMatrix)
    camera.projectionMatrixInverse.copy(source.projectionMatrixInverse)
    camera.updateMatrixWorld()
  }

  function update(t: number): FrameFx {
    onRunway = t >= cut
    track.scene.scene.visible = !onRunway
    runway.scene.scene.visible = onRunway
    const active = onRunway ? runway.scene : track.scene
    root.background = active.scene.background
    root.fog = active.scene.fog
    const fx = active.update(onRunway ? local(t) : t)
    follow(active.camera)
    // The cut: a white-out as the line rushes up, then the runway out of the glare
    const glare = Math.exp(-Math.abs(t - cut) * (t < cut ? 14 : 7))
    return {
      ...fx,
      flash: Math.min(1, fx.flash + glare * 0.95),
      zoomBlur: fx.zoomBlur + glare * 0.07,
      bloom: fx.bloom + glare * 1.2,
      aberration: fx.aberration + glare * 0.006,
    }
  }

  const scene: DisciplineScene = {
    scene: root,
    camera,
    calls: track.scene.calls,
    titleAt: runway.scene.titleAt + offset,
    duration: runway.scene.duration + offset,
    update,
    resize(width, height) {
      track.scene.resize(width, height)
      runway.scene.resize(width, height)
      camera.aspect = width / height
    },
    dispose() {
      root.remove(track.scene.scene, runway.scene.scene)
      track.scene.dispose()
      runway.scene.dispose()
    },
  }

  return {
    scene,
    race,
    checkpoints,
    cutAt: cut,
    crowdNoise: () => (onRunway ? runway.crowdNoise() : track.crowdNoise()),
    // Nothing to photo-finish: it ends at the board
    setPhotoFinish() {},
    setOutcome: (outcome) => runway.setOutcome(outcome),
    hideRival: () => runway.hideRival(),
  }
}
