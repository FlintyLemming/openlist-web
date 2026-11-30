import { createMemo, createSignal, onCleanup, onMount, Show } from 'solid-js'
import { t } from '~/i18n'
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
  const fromCentre = (e: MouseEvent): Pt => {
    const r = box.getBoundingClientRect()
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }
  }

  const onWheel = (e: WheelEvent) => {
    if (!nat()) return
    e.preventDefault()
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? box.clientHeight : 1
    // Trackpad pinches arrive as small ctrl+wheel steps; mouse wheels as ±100 or so.
    zoomTo(scale() * Math.exp((-e.deltaY * unit) / (e.ctrlKey ? 100 : 400)), fromCentre(e))
  }
  const onPointerDown = (e: PointerEvent & { currentTarget: HTMLDivElement }) => {
    if (e.button !== 0 || !draggable() || dragging()) return // one finger drags; a second one does not start another drag
    e.preventDefault()
    const el = e.currentTarget
    const start = { x: e.clientX, y: e.clientY, p: pan() }
    el.setPointerCapture?.(e.pointerId)
    setDragging(true)
    // Only the finger that started the drag moves or ends it.
    const move = (m: PointerEvent) => {
      if (m.pointerId === e.pointerId) setPan(clamp({ x: start.p.x + m.clientX - start.x, y: start.p.y + m.clientY - start.y }, scale()))
    }
    const end = (u: PointerEvent) => {
      if (u.pointerId !== e.pointerId) return
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('pointercancel', end)
      setDragging(false)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', end)
    el.addEventListener('pointercancel', end)
  }

  onMount(() => {
    const measure = () => setArea({ w: box.clientWidth, h: box.clientHeight })
    measure()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    ro?.observe(box)
    box.addEventListener('wheel', onWheel, { passive: false })
    onCleanup(() => {
      ro?.disconnect()
      box.removeEventListener('wheel', onWheel)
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
        <ToolButton icon="zoom-out" label={t('viewer.zoom_out')} disabled={!nat()} onClick={() => zoomTo(scale() / STEP)} />
        <ToolButton icon="zoom-in" label={t('viewer.zoom_in')} disabled={!nat()} onClick={() => zoomTo(scale() * STEP)} />
        <ToolButton icon="rotate" label={t('viewer.rotate')} disabled={!nat()} onClick={rotate} />
      </Tools>
      <div
        ref={box}
        class="vw-img"
        classList={{ grab: draggable(), grabbing: dragging() }}
        onPointerDown={onPointerDown}
        onDblClick={(e) => (zoom() === null ? zoomTo(1, fromCentre(e)) : fitted())}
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
