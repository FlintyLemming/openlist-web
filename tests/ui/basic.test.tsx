import { cleanup, fireEvent, render } from '@solidjs/testing-library'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Button, IconButton } from '~/ui/Button'
import { Badge, InfoBar, ProgressBar, Spinner, StatusDot } from '~/ui/Feedback'
import { Checkbox, Radio, Select, Switch, TextInput } from '~/ui/Field'
import { FileIcon, type FileIconKind } from '~/ui/FileIcon'
import { Icon, iconNames } from '~/ui/Icon'
import { Segmented } from '~/ui/Segmented'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('brief', () => {
  it('Spinner stays hidden for the first 300ms', async () => {
    vi.useFakeTimers(); const { container } = render(() => <Spinner />)
    expect(container.querySelector('.spinner')).toBeNull()
    vi.advanceTimersByTime(300); await Promise.resolve()
    expect(container.querySelector('.spinner')).not.toBeNull()
  })
  it('Segmented reports the clicked value', () => {
    const onChange = vi.fn()
    const { getByText } = render(() => <Segmented value="list" items={[{ value: 'list', label: '列表' }, { value: 'grid', label: '网格' }]} onChange={onChange} />)
    fireEvent.click(getByText('网格')); expect(onChange).toHaveBeenCalledWith('grid')
  })
  it('disabled Button does not fire', () => {
    const onClick = vi.fn(); const { getByRole } = render(() => <Button disabled onClick={onClick}>删除</Button>)
    fireEvent.click(getByRole('button')); expect(onClick).not.toHaveBeenCalled()
  })
  it('FileIcon renders the folder colours', () => {
    const { container } = render(() => <FileIcon kind="folder" />)
    expect(container.innerHTML).toContain('#ffc64a')
  })
})

describe('buttons and segments', () => {
  it('Button fires when enabled', () => {
    const onClick = vi.fn()
    const { getByRole } = render(() => <Button variant="primary" icon="upload" caret onClick={onClick}>上传</Button>)
    fireEvent.click(getByRole('button', { name: '上传' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
  it('IconButton is named by its label', () => {
    const { getByRole } = render(() => <IconButton icon="refresh" label="刷新" />)
    expect(getByRole('button', { name: '刷新' }).title).toBe('刷新')
  })
  it('Segmented marks the current item and names icon-only items', () => {
    const { getByRole } = render(() => (
      <Segmented value="grid" items={[{ value: 'list', icon: 'list', title: '列表' }, { value: 'grid', icon: 'grid', title: '网格' }]} onChange={() => {}} />
    ))
    expect(getByRole('button', { name: '网格' }).getAttribute('aria-pressed')).toBe('true')
    expect(getByRole('button', { name: '列表' }).getAttribute('aria-pressed')).toBe('false')
  })
  it('Segmented shows counts and is named', () => {
    const { getByRole } = render(() => (
      <Segmented
        label="任务筛选"
        value="failed"
        items={[
          { value: 'all', label: '全部', count: 6 },
          { value: 'failed', label: '失败', count: 3 },
        ]}
        onChange={() => {}}
      />
    ))
    expect(getByRole('group', { name: '任务筛选' })).toBeTruthy()
    const btn = getByRole('button', { name: '失败3' })
    expect(btn.querySelector('.n')!.textContent).toBe('3')
  })
})

describe('fields', () => {
  it('TextInput reports typed text', () => {
    const onInput = vi.fn()
    const { getByRole } = render(() => <TextInput value="" onInput={onInput} />)
    const input = getByRole('textbox') as HTMLInputElement
    input.value = 'abc'
    fireEvent.input(input)
    expect(onInput).toHaveBeenCalledWith('abc')
  })
  it('TextInput autofocus works for fields mounted after page load', () => {
    const { getByRole } = render(() => <TextInput value="" onInput={() => {}} autofocus />)
    expect(document.activeElement).toBe(getByRole('textbox'))
  })
  it('Select shows the value and reports changes', () => {
    const onChange = vi.fn()
    const options = [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C' }]
    const { getByRole } = render(() => <Select value="b" options={options} onChange={onChange} />)
    const select = getByRole('combobox') as HTMLSelectElement
    expect(select.value).toBe('b')
    select.value = 'c'
    fireEvent.change(select)
    expect(onChange).toHaveBeenCalledWith('c')
    expect(select.value).toBe('b') // controlled: the parent did not accept the change
  })
  it('Select takes a name', () => {
    const options = [{ value: 'a', label: 'A' }]
    const { getByRole } = render(() => <Select aria-label="临时文件" id="tmp" value="a" options={options} onChange={() => {}} />)
    const sel = getByRole('combobox', { name: '临时文件' })
    expect(sel.id).toBe('tmp')
  })
  it('Checkbox reports the toggle but stays controlled', () => {
    const onChange = vi.fn()
    const { getByRole } = render(() => <Checkbox checked={false} onChange={onChange} label="覆盖同名文件" />)
    const box = getByRole('checkbox', { name: '覆盖同名文件' }) as HTMLInputElement
    fireEvent.click(box)
    expect(onChange).toHaveBeenCalledWith(true)
    expect(box.checked).toBe(false)
  })
  it('Checkbox can be indeterminate', () => {
    const { getByRole } = render(() => <Checkbox checked={false} indeterminate onChange={() => {}} />)
    expect((getByRole('checkbox') as HTMLInputElement).indeterminate).toBe(true)
  })
  it('Radio reports selection', () => {
    const onChange = vi.fn()
    const { getByRole } = render(() => <Radio checked={false} onChange={onChange} label="aria2" />)
    fireEvent.click(getByRole('radio', { name: 'aria2' }))
    expect(onChange).toHaveBeenCalledTimes(1)
  })
  it('Switch reports the new state', () => {
    const onChange = vi.fn()
    const { getByRole } = render(() => <Switch checked onChange={onChange} />)
    fireEvent.click(getByRole('switch'))
    expect(onChange).toHaveBeenCalledWith(false)
  })
})

describe('feedback', () => {
  it('Spinner honours a custom delay', () => {
    vi.useFakeTimers()
    const { container } = render(() => <Spinner delay={1000} />)
    vi.advanceTimersByTime(999)
    expect(container.querySelector('.spinner')).toBeNull()
    vi.advanceTimersByTime(1)
    expect(container.querySelector('.spinner')).not.toBeNull()
  })
  it('Badge hides zero and caps large counts', () => {
    expect(render(() => <Badge n={0} />).container.textContent).toBe('')
    expect(render(() => <Badge n={3} />).container.textContent).toBe('3')
    expect(render(() => <Badge n={120} />).container.textContent).toBe('99+')
  })
  it('ProgressBar clamps its value and applies the tone', () => {
    const { getByRole } = render(() => <ProgressBar value={150} tone="teal" />)
    const bar = getByRole('progressbar')
    expect(bar.getAttribute('aria-valuenow')).toBe('100')
    const fill = bar.firstElementChild as HTMLElement
    expect(fill.style.width).toBe('100%')
    expect(fill.classList.contains('teal')).toBe(true)
  })
  it('InfoBar closes only when closable', () => {
    const onClose = vi.fn()
    const closable = render(() => <InfoBar onClose={onClose}>公告</InfoBar>)
    fireEvent.click(closable.getByRole('button', { name: '关闭' }))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(render(() => <InfoBar>公告</InfoBar>).container.querySelector('button')).toBeNull()
  })
  it('StatusDot reflects on and off', () => {
    expect(render(() => <StatusDot on />).container.querySelector('.dot.off')).toBeNull()
    expect(render(() => <StatusDot on={false} />).container.querySelector('.dot.off')).not.toBeNull()
    expect(render(() => <StatusDot on={false} hollow />).container.querySelector('.dot.hollow')).not.toBeNull()
  })
})

describe('icons', () => {
  it('every interface icon draws with currentColor at the requested size', () => {
    for (const name of iconNames) {
      const svg = render(() => <Icon name={name} />).container.querySelector('svg')!
      expect(svg.getAttribute('stroke'), name).toBe('currentColor')
      expect(svg.getAttribute('width'), name).toBe('16')
      expect(svg.childElementCount, name).toBeGreaterThan(0)
    }
    expect(render(() => <Icon name="search" size={12} />).container.querySelector('svg')!.getAttribute('height')).toBe('12')
  })
  it('file icons use the spec colours at both sizes', () => {
    const colours: Record<FileIconKind, string> = {
      folder: '#e9a823', video: '#8a63e6', audio: '#f2784b', image: '#27ae6b', archive: '#c98a2e',
      pdf: '#e2453c', doc: '#3a86e8', text: '#7d8b99', other: '#7d8b99', nas: '#55687c', cloud: '#3a9bf0',
    }
    for (const [kind, colour] of Object.entries(colours) as [FileIconKind, string][]) {
      expect(render(() => <FileIcon kind={kind} />).container.innerHTML, kind).toContain(colour)
    }
    expect(render(() => <FileIcon kind="video" size={48} />).container.querySelector('svg')!.getAttribute('width')).toBe('48')
  })
})
