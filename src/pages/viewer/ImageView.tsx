import { createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js'
import { t } from '~/i18n'
import { narrow } from '~/state/viewport'
import { Spinner } from '~/ui/Feedback'
import type { ViewCtx } from './context'
import { Failed, ToolButton, Tools } from './parts'

const MIN = 0.1
const MAX = 10
const STEP = 1.25

type Pt = { x: number; y: number }

/**
 * An image fitted to the window (never enlarged). Wheel, + and - zoom (0.1–10×) around the pointer or the centre;
 * double-click switches between 1:1 and fitted; an image larger than the window can be dragged; R turns it 90°.
 */
export function ImageView(props: { ctx: ViewCtx }) {
  const ctx = props.ctx
  let box!: HTMLDivElement
  const [nat, setNat] = createSignal<{ w: number; h: number } | null>(null)
  const [broken, setBroken] = createSignal(false)
  const [area, setArea] = createSignal({ w: 0, h: 0 })
  const [rot, setRot] = createSignal(0)
  /** null: fitted to the window. */
  const [zoom, setZoom] = createSignal<number | null>(null)
  /** Offset of the image centre from the window centre, in screen pixels. */
  const [pan, setPan] = createSignal<Pt>({ x: 0, y: 0 })
  const [dragging, setDragging] = createSignal(false)

  // Width and height as displayed before scaling: swapped while turned sideways.
  const dims = () => {
    const n = nat()
    return n && rot() % 180 ? { w: n.h, h: n.w } : n
  }
  const fit = createMemo(() => {
    const d = dims()
    const a = area()
    return d && a.w && a.h ? Math.min(1, a.w / d.w, a.h / d.h) : 1
  })
  const scale = () => zoom() ?? fit()
  const overflow = (s: number) => {
    const d = dims()
    const a = area()
    return d ? { x: Math.max(0, (d.w * s - a.w) / 2), y: Math.max(0, (d.h * s - a.h) / 2) } : { x: 0, y: 0 }
  }
  const clamp = (p: Pt, s: number): Pt => {
    const o = overflow(s)
    return { x: Math.max(-o.x, Math.min(o.x, p.x)), y: Math.max(-o.y, Math.min(o.y, p.y)) }
  }
  const draggable = () => {
    const o = overflow(scale())
    return o.x > 0.5 || o.y > 0.5
  }

  /** Zooms to `to`, keeping the point `at` (relative to the window centre) where it is. */
  const zoomTo = (to: number, at: Pt = { x: 0, y: 0 }) => {
    const s = scale()
    const n = Math.min(MAX, Math.max(MIN, to))
    const p = pan()
    setZoom(n)
    setPan(clamp({ x: at.x - ((at.x - p.x) * n) / s, y: at.y - ((at.y - p.y) * n) / s }, n))
  }
  const fitted = () => {
    setZoom(null)
    setPan({ x: 0, y: 0 })
  }
  const rotate = () => {
    setRot((r) => (r + 90) % 360)
    fitted()
  }
  const fromCentre = (e: { clientX: number; clientY: number }): Pt => {
    const r = box.getBoundingClientRect()
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }
  }

  const toggleZoom = (pt: { clientX: number; clientY: number }) => (zoom() === null ? zoomTo(1, fromCentre(pt)) : fitted())

  const onWheel = (e: WheelEvent) => {
    if (!nat()) return
    e.preventDefault()
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.clientHeight : 1
    // Trackpad pinches arrive as small ctrl+wheel steps; mouse wheels as ±100 or so.
    zoomTo(scale() * Math.exp((-e.deltaY * unit) / (e.ctrlKey ? 100 : 400)), fromCentre(e))
  }
  // A mouse or one finger drags an image with room to move; two fingers on a touch screen pinch (the box has
  // touch-action: none, so the browser's own pinch never zooms the page instead). Only the pointer that started a drag
  // moves or ends it.
  const touches = new Map<number, Pt>()
  let drag: { id: number; from: Pt; p: Pt } | null = null
  let pinch: { d: number; mid: Pt } | null = null
  let tapDown: { id: number; x: number; y: number; moved: boolean } | null = null
  let lastTap: { t: number; x: number; y: number } | null = null
  let lastTouchDbl = Number.NEGATIVE_INFINITY
  const spread = () => {
    const [a, b] = [...touches.values()] as [Pt, Pt]
    return { d: Math.hypot(b.x - a.x, b.y - a.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  }
  const startDrag = (id: number, at: Pt) => {
    drag = draggable() ? { id, from: at, p: pan() } : null
    setDragging(!!drag)
  }
  const resetPointers = () => {
    touches.clear()
    pinch = null
    drag = null
    tapDown = null
    setDragging(false)
  }
  const onPointerDown = (e: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (e.button !== 0) return
    const at = { x: e.clientX, y: e.clientY }
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, at)
      if (touches.size === 1) tapDown = { id: e.pointerId, x: at.x, y: at.y, moved: false }
      else {
        tapDown = null
        lastTap = null
      }
    }
    const second = touches.size === 2 && !!nat()
    if (!second && (drag || pinch || !draggable())) return
    e.preventDefault()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    if (!second) return startDrag(e.pointerId, at)
    drag = null // a second finger: no more dragging, the two pinch
    setDragging(false)
    pinch = spread()
  }
  const onPointerMove = (e: PointerEvent) => {
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (tapDown && e.pointerId === tapDown.id && Math.hypot(e.clientX - tapDown.x, e.clientY - tapDown.y) >= 12) tapDown.moved = true
    if (pinch && touches.size === 2) {
      const now = spread()
      // Zoom by how far the fingers spread around the point between them, which follows them as they move.
      if (pinch.d > 0 && now.d > 0) zoomTo((scale() * now.d) / pinch.d, fromCentre({ clientX: now.mid.x, clientY: now.mid.y }))
      setPan(clamp({ x: pan().x + now.mid.x - pinch.mid.x, y: pan().y + now.mid.y - pinch.mid.y }, scale()))
      pinch = now
    } else if (drag && e.pointerId === drag.id) {
      setPan(clamp({ x: drag.p.x + e.clientX - drag.from.x, y: drag.p.y + e.clientY - drag.from.y }, scale()))
    }
  }
  const onPointerEnd = (e: PointerEvent) => {
    const singleTouchTap =
      e.type === 'pointerup' &&
      e.pointerType === 'touch' &&
      touches.size === 1 &&
      !pinch &&
      tapDown?.id === e.pointerId &&
      !tapDown.moved &&
      !!nat()
    if (e.type === 'pointercancel') {
      tapDown = null
      lastTap = null
    } else if (tapDown?.id === e.pointerId) {
      tapDown = null
    }
    touches.delete(e.pointerId)
    if (pinch) {
      pinch = touches.size === 2 ? spread() : null
      const rest = touches.size === 1 ? [...touches][0] : undefined
      if (!pinch && rest) startDrag(rest[0], rest[1]) // the finger left pans on
    } else if (drag?.id === e.pointerId) {
      drag = null
      setDragging(false)
    }
    if (singleTouchTap) {
      const now = Date.now()
      if (lastTap && now - lastTap.t < 300 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 24) {
        lastTap = null
        lastTouchDbl = now
        toggleZoom(e)
      } else {
        lastTap = { t: now, x: e.clientX, y: e.clientY }
      }
    }
  }

  onMount(() => {
    const measure = () => setArea({ w: box.clientWidth, h: box.clientHeight })
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(box)
    box.addEventListener('wheel', onWheel, { passive: false })
    const onWinEnd = (e: PointerEvent) => {
      if (touches.has(e.pointerId) || drag?.id === e.pointerId) onPointerEnd(e)
    }
    const onVis = () => {
      if (document.hidden) resetPointers()
    }
    window.addEventListener('pointerup', onWinEnd)
    window.addEventListener('pointercancel', onWinEnd)
    window.addEventListener('blur', resetPointers)
    document.addEventListener('visibilitychange', onVis)
    onCleanup(() => {
      ro?.disconnect()
      box.removeEventListener('wheel', onWheel)
      window.removeEventListener('pointerup', onWinEnd)
      window.removeEventListener('pointercancel', onWinEnd)
      window.removeEventListener('blur', resetPointers)
      document.removeEventListener('visibilitychange', onVis)
    })
  })
  ctx.onKey((e, typing) => {
    if (typing || e.ctrlKey || e.metaKey || e.altKey || !nat()) return false
    if (e.key === '+' || e.key === '=') zoomTo(scale() * STEP)
    else if (e.key === '-' || e.key === '_') zoomTo(scale() / STEP)
    else if (e.key === 'r' || e.key === 'R') rotate()
    else return false
    return true
  })
  onCleanup(() => ctx.onKey(null))

  return (
    <>
      <Tools at={ctx.tools}>
        {/* A phone zooms with two fingers or a double tap: its bar keeps the room for the name. */}
        <Show when={!narrow()}>
          <ToolButton icon="zoom-out" label={t('viewer.zoom_out')} disabled={!nat()} onClick={() => zoomTo(scale() / STEP)} />
          <ToolButton icon="zoom-in" label={t('viewer.zoom_in')} disabled={!nat()} onClick={() => zoomTo(scale() * STEP)} />
        </Show>
        <ToolButton icon="rotate" label={t('viewer.rotate')} disabled={!nat()} onClick={rotate} />
      </Tools>
      <div
        ref={box}
        class="vw-img"
        classList={{ grab: draggable(), grabbing: dragging() }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onDblClick={(e) => {
          if (Date.now() - lastTouchDbl < 400) return
          toggleZoom(e)
        }}
      >
        <Show when={!broken()} fallback={<Failed title={t('viewer.image_failed')} download={ctx.download} />}>
          <img
            src={ctx.data.raw_url}
            alt={ctx.data.name}
            draggable={false}
            referrerpolicy="no-referrer"
            onLoad={(e) => {
              const { naturalWidth: w, naturalHeight: h } = e.currentTarget
              // No natural size (per spec, an SVG with only a viewBox): the window is its box and it scales inside it.
              setNat(w && h ? { w, h } : { w: area().w || 300, h: area().h || 150 })
            }}
            onError={() => setBroken(true)}
            style={
              nat()
                ? {
                    width: `${nat()!.w}px`,
                    height: `${nat()!.h}px`,
                    transform: `translate(-50%, -50%) translate(${pan().x}px, ${pan().y}px) rotate(${rot()}deg) scale(${scale()})`,
                  }
                : { visibility: 'hidden' }
            }
          />
          <Show when={!nat()}>
            <div class="vw-wait">
              <Spinner />
            </div>
          </Show>
        </Show>
      </div>
    </>
  )
}
